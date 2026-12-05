-- Staged only. No challenge data, account binding, transfer, or enablement.
-- Depends on Supabase migration ckq_game_replay_and_room_paper_ledgers.
create schema ckq_blind_private;
revoke all on schema ckq_blind_private from public, anon, authenticated;
grant usage on schema ckq_blind_private to authenticated;

-- Admin-curated, immutable while any enrollment exists. No symbols or dates are returned.
create table ckq_blind_private.challenges (
  id text primary key check (id ~ '^[a-z0-9_-]{1,48}$'),
  season_id uuid not null,
  stake_cents bigint not null check (stake_cents between 1 and 100000000),
  bars jsonb not null check (jsonb_typeof(bars)='array' and jsonb_array_length(bars) between 2 and 500)
);
-- Enrollment is explicit and unique per challenge/account. No name or browser-provided mapping.
create table ckq_blind_private.bindings (
  user_id uuid primary key references auth.users(id),
  account_id uuid not null unique references ckq_replay_private.accounts(id)
);
create table ckq_blind_private.enrollments (
  user_id uuid not null references ckq_blind_private.bindings(user_id),
  challenge_id text not null references ckq_blind_private.challenges(id),
  primary key(user_id,challenge_id)
);
create table ckq_blind_private.runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  challenge_id text not null,
  account_id uuid not null references ckq_replay_private.accounts(id),
  bars jsonb not null,
  -- Always store integer cents, prices in cents, and whole virtual units.
  cash_cents bigint not null check (cash_cents >= 0),
  units bigint not null default 0 check (units >= 0),
  cursor integer not null default 0,
  trade_count integer not null default 0,
  last_action text,
  unique(user_id, challenge_id),
  foreign key(user_id,challenge_id) references ckq_blind_private.enrollments(user_id,challenge_id)
);
alter table ckq_blind_private.challenges enable row level security;
alter table ckq_blind_private.bindings enable row level security;
alter table ckq_blind_private.enrollments enable row level security;
alter table ckq_blind_private.runs enable row level security;
revoke all on all tables in schema ckq_blind_private from public, anon, authenticated;

create function ckq_blind_private.player() returns uuid
language plpgsql stable set search_path='' as $$
declare uid uuid;
begin
  uid := auth.uid();
  if uid is null or coalesce(auth.jwt()->>'is_anonymous','true') <> 'false' then
    raise exception 'replay_sign_in_required' using errcode='28000';
  end if;
  return uid;
end;
$$;

create function ckq_blind_private.bar(p_bar jsonb) returns jsonb
language plpgsql immutable strict set search_path='' as $$
declare o numeric; h numeric; l numeric; c numeric;
begin
  o := (p_bar->>'open')::numeric; h := (p_bar->>'high')::numeric;
  l := (p_bar->>'low')::numeric; c := (p_bar->>'close')::numeric;
  if o is null or c is null or h is null or l is null
    or l not between 1 and 100000000 or h not between l and 100000000
    or o not between l and h or c not between l and h
    or trunc(l) <> l or trunc(h) <> h or trunc(o) <> o or trunc(c) <> c
  then raise exception 'replay_invalid_dataset'; end if;
  -- No embedded metadata from the source bar reaches the replay UI.
  return jsonb_build_object('open',o/100,'high',h/100,'low',l/100,'close',c/100);
end;
$$;

create function ckq_blind_private.state(r ckq_blind_private.runs) returns jsonb
language sql stable strict set search_path='' as $$
  select jsonb_build_object(
    'session_id',r.id,'cursor',r.cursor,'total_bars',jsonb_array_length(r.bars),
    'bar',ckq_blind_private.bar(r.bars->r.cursor),'position_open',r.units>0,
    'trade_count',r.trade_count,'done',r.cursor=jsonb_array_length(r.bars)-1);
$$;

create function ckq_blind_private.start(p_challenge text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid uuid := ckq_blind_private.player();
  account uuid;
  e ckq_blind_private.enrollments%rowtype;
  c ckq_blind_private.challenges%rowtype;
  r ckq_blind_private.runs%rowtype;
  b jsonb;
begin
  -- Serialize start retries and only for this authenticated enrollment.
  select * into e from ckq_blind_private.enrollments
    where user_id=uid and challenge_id=p_challenge for update;
  if not found then raise exception 'replay_not_available' using errcode='42501'; end if;
  select * into r from ckq_blind_private.runs where user_id=uid and challenge_id=p_challenge;
  if found then return ckq_blind_private.state(r); end if;
  select account_id into strict account from ckq_blind_private.bindings where user_id=uid;
  select * into strict c from ckq_blind_private.challenges where id=p_challenge;
  -- Before reserving: fail closed if any private input is invalid.
  for b in select value from jsonb_array_elements(c.bars) loop
    perform ckq_blind_private.bar(b);
  end loop;
  insert into ckq_blind_private.runs(user_id,challenge_id,account_id,bars,cash_cents)
    values(uid,c.id,account,c.bars,c.stake_cents) returning * into r;
  if not public.ckq_replay_reserve(account,c.season_id,r.id,c.stake_cents,statement_timestamp()+interval '1 second') then
    raise exception 'replay_reservation_unavailable' using errcode='42501';
  end if;
  return ckq_blind_private.state(r);
end;
$$;

create function ckq_blind_private.step(p_session_id uuid,p_expected_cursor integer,p_action text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid uuid := ckq_blind_private.player();
  r ckq_blind_private.runs%rowtype;
  next_open bigint;
  new_units bigint;
begin
  if p_action is null or p_action not in ('hold','buy','sell') or p_expected_cursor is null then
    raise exception 'replay_invalid_action' using errcode='22023';
  end if;
  select * into r from ckq_blind_private.runs where id=p_session_id and user_id=uid for update;
  if not found then raise exception 'replay_not_available' using errcode='42501'; end if;
  if r.cursor-1=p_expected_cursor and r.last_action=p_action then
    return ckq_blind_private.state(r);
  end if;
  if r.cursor<>p_expected_cursor or r.cursor>=jsonb_array_length(r.bars)-1 then
    raise exception 'replay_refresh_required' using errcode='22023';
  end if;
  next_open := (r.bars->(r.cursor+1)->>'open')::numeric::bigint;
  if p_action='buy' and r.units=0 then
    new_units := r.cash_cents/next_open;
    r.cash_cents := r.cash_cents-new_units*next_open;
    r.units := new_units;
    if new_units>0 then r.trade_count:=r.trade_count+1; end if;
  elsif p_action='sell' and r.units>0 then
    r.cash_cents:=least(1000000000,r.cash_cents+r.units*next_open);
    r.units:=0;
    r.trade_count:=r.trade_count+1;
  end if;
  update ckq_blind_private.runs set cursor=r.cursor+1,cash_cents=r.cash_cents,units=r.units,
    trade_count=r.trade_count,last_action=p_action where id=r.id returning * into r;
  return ckq_blind_private.state(r);
end;
$$;

create function ckq_blind_private.settle(p_session_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid uuid := ckq_blind_private.player();
  r ckq_blind_private.runs%rowtype;
  p bigint;
  result jsonb;
  bal bigint;
begin
  select * into r from ckq_blind_private.runs where id=p_session_id and user_id=uid for update;
  if not found then raise exception 'replay_not_available' using errcode='42501'; end if;
  if r.cursor<>jsonb_array_length(r.bars)-1 then raise exception 'replay_not_finished' using errcode='22023'; end if;
  -- Stake was debited on reserve; credit final equity, with the existing ledger hard cap.
  p:=least(1000000000,r.cash_cents+r.units*(r.bars->r.cursor->>'close')::numeric::bigint);
  result:=public.ckq_replay_finalize(r.account_id,r.id,p);
  if coalesce(result->>'status','') not in ('paid','already_paid') then
    raise exception 'replay_settlement_unavailable' using errcode='22023';
  end if;
  select game_cents into strict bal from ckq_replay_private.accounts where id=r.account_id;
  return jsonb_build_object('session_id',r.id,'credited_cents',(result->>'credit_cents')::bigint,
     'wallet_balance_cents',bal);
end;
$$;

-- PostgREST route wrappers run as the authenticated role. Only internal narrow helpers are privileged.
create function public.hq_replay_start(p_challenge text) returns jsonb
language sql security invoker set search_path='' as $$ select ckq_blind_private.start(p_challenge); $$;
create function public.hq_replay_step(p_session_id uuid,p_expected_cursor integer,p_action text) returns jsonb
language sql security invoker set search_path='' as $$ select ckq_blind_private.step(p_session_id,p_expected_cursor,p_action); $$;
create function public.hq_replay_settle(p_session_id uuid) returns jsonb
language sql security invoker set search_path='' as $$ select ckq_blind_private.settle(p_session_id); $$;

revoke execute on all functions in schema ckq_blind_private from public, anon, authenticated;
revoke all on function public.hq_replay_start(text),public.hq_replay_step(uuid,integer,text),
 public.hq_replay_settle(uuid) from public, anon, authenticated;
grant execute on function ckq_blind_private.start(text),ckq_blind_private.step(uuid,integer,text),
 ckq_blind_private.settle(uuid),public.hq_replay_start(text),public.hq_replay_step(uuid,integer,text),
 public.hq_replay_settle(uuid) to authenticated;