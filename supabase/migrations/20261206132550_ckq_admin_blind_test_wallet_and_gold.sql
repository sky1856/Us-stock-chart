-- Isolated administrator rehearsal wallet; no change to any existing account.
create table ckq_game_round_private.admin_blind_wallet (
  slot text primary key check(slot='admin_pilot'),
  enrollment_hash text not null check(enrollment_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  initial_cents bigint not null check(initial_cents in (0,10000)),
  character_id uuid not null default gen_random_uuid() unique,
  device_hash text unique check(device_hash ~ '^[a-f0-9]{64}$'),
  account_id uuid unique references ckq_replay_private.accounts(id),
  check ((device_hash is null)=(account_id is null))
);
alter table ckq_game_round_private.admin_blind_wallet enable row level security;
revoke all on ckq_game_round_private.admin_blind_wallet from public,anon,authenticated,service_role;

-- The pre-issued, expiring code can initialize the wallet once on the admin's device.
create function public.ckq_connect_admin_blind_wallet(p_device_hash text,p_code_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a ckq_game_round_private.admin_blind_wallet%rowtype;
  fresh_id uuid;
  balance bigint;
  quota jsonb;
begin
  if p_device_hash is null or p_device_hash !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('status','not_authorized');
  end if;
  select * into a from ckq_game_round_private.admin_blind_wallet where slot='admin_pilot' for update;
  if not found then return jsonb_build_object('status','not_authorized');end if;
  if a.account_id is null then
    if a.expires_at<=clock_timestamp() or p_code_hash is distinct from a.enrollment_hash then
      return jsonb_build_object('status','not_authorized');end if;
    fresh_id:=gen_random_uuid();
    insert into ckq_replay_private.accounts(id,game_cents) values(fresh_id,a.initial_cents);
    update ckq_game_round_private.admin_blind_wallet set device_hash=p_device_hash,account_id=fresh_id
      where slot='admin_pilot' returning * into a;
  elsif a.device_hash is distinct from p_device_hash then
    return jsonb_build_object('status','not_authorized');
  end if;
  quota:=ckq_game_round_private.use_paper_buy_budget(a.account_id,null,null);
  select game_cents into strict balance from ckq_replay_private.accounts where id=a.account_id;
  return jsonb_build_object('status','linked','character_id',a.character_id,'game_cents',balance,
     'cap_cents',quota->'cap_cents','remaining_cents',quota->'remaining_cents');
end;
$$;
revoke all on function public.ckq_connect_admin_blind_wallet(text,text) from public,anon,authenticated,service_role;
grant execute on function public.ckq_connect_admin_blind_wallet(text,text) to service_role;

create or replace function public.ckq_device_blind_orders(p_digest text,p_character uuid,p_season uuid,p_action text,p_req uuid,p_alias text,p_side text,p_qty integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 acct uuid; s uuid; begin_at timestamptz; payload jsonb; pub boolean; tick int; i int; quota jsonb; existing ckq_game_round_private.blind_live_orders%rowtype;
 outcome text:='ready';
begin
 if p_action is null or p_action not in ('status','submit','cancel') then return jsonb_build_object('status','invalid_input');end if;
 select game_account_id into acct from ckq_game_round_private.device_guest_wallets where device_hash=p_digest and character_id=p_character;
 if not found then
   select account_id into acct from ckq_game_round_private.admin_blind_wallet where device_hash=p_digest and character_id=p_character;
 end if;
 if acct is null then return jsonb_build_object('status','unavailable');end if;
 select t.starts_at,m.payload,m.published into begin_at,payload,pub from ckq_game_round_private.market_rounds m join ckq_game_round_private.seasons t using(season_id)
 where m.season_id=p_season;
 if not found then return jsonb_build_object('status','unavailable');end if;
 perform 1 from ckq_replay_private.accounts where id=acct for update;
 select id into s from ckq_game_round_private.blind_live_sessions where season_id=p_season and account_id=acct;
 if s is not null then perform ckq_game_round_private.blind_live_process(s);end if;
 tick:=floor(extract(epoch from clock_timestamp()-begin_at)/30)::int;
 if p_action='submit' then
   if p_req is null or p_alias is null or p_alias !~ '^[A-J]$' or p_side is null or p_side not in ('buy','sell') or p_qty is null or p_qty not between 1 and 100000
     then return jsonb_build_object('status','invalid_input');end if;
   i:=ascii(p_alias)-65;
   if s is not null then select * into existing from ckq_game_round_private.blind_live_orders where sid=s and rid=p_req;end if;
   if existing.rid is not null then
    if (existing.alias,existing.side,existing.qty) is distinct from (i,p_side,p_qty) then return jsonb_build_object('status','request_conflict');end if;
    outcome:='submitted';
   elsif not pub or tick<0 or tick>=19 then outcome:='orders_closed';
   else
    if s is null then insert into ckq_game_round_private.blind_live_sessions(season_id,account_id) values(p_season,acct) returning id into s;end if;
    if (select count(*) from ckq_game_round_private.blind_live_orders where sid=s)>=240 then outcome:='order_limit';
    elsif p_side='sell' and p_qty>coalesce((select qty from ckq_game_round_private.blind_live_holdings where sid=s and alias=i),0)
      - coalesce((select sum(qty) from ckq_game_round_private.blind_live_orders where sid=s and alias=i and side='sell' and state='queued'),0)
      then outcome:='insufficient_shares';
    else
     insert into ckq_game_round_private.blind_live_orders(sid,rid,alias,side,qty,target) values(s,p_req,i,p_side,p_qty,tick+1);
     outcome:='submitted';
    end if;
   end if;
 elsif p_action='cancel' then
   update ckq_game_round_private.blind_live_orders set state='cancelled' where sid=s and rid=p_req and state='queued';
   if found then outcome:='cancelled'; else outcome:='cannot_cancel';end if;
 end if;
 quota:=ckq_game_round_private.use_paper_buy_budget(acct,null,null);
 return jsonb_build_object('status',outcome,'season_id',p_season,'game_cents',(select game_cents from ckq_replay_private.accounts where id=acct),
  'remaining_cents',quota->'remaining_cents','cap_cents',quota->'cap_cents','order_open',pub and tick between 0 and 18,
  'holdings',coalesce((select jsonb_agg(jsonb_build_object('alias',chr(alias+65),'qty',qty,'basis',basis) order by alias)
     from ckq_game_round_private.blind_live_holdings where sid=s),'[]'::jsonb),
  'orders',coalesce((select jsonb_agg(jsonb_build_object('id',rid,'alias',chr(alias+65),'qty',qty,'side',side,'day',target+1,'state',state,'reason',reason,'fill_cents',fill_cents) order by seq desc)
     from (select * from ckq_game_round_private.blind_live_orders where sid=s order by seq desc limit 40) o),'[]'::jsonb));
end;
$$;
revoke all on function public.ckq_device_blind_orders(text,uuid,uuid,text,uuid,text,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.ckq_device_blind_orders(text,uuid,uuid,text,uuid,text,text,integer) to service_role;


-- Developer-only balance increase, with receipt deduplication and no change to today's cap.
create table ckq_game_round_private.admin_blind_credit_receipts (
  account_id uuid not null references ckq_replay_private.accounts(id) on delete cascade,
  request_id uuid not null,
  credited_at timestamptz not null default clock_timestamp(),
  primary key(account_id,request_id)
);
alter table ckq_game_round_private.admin_blind_credit_receipts enable row level security;
revoke all on ckq_game_round_private.admin_blind_credit_receipts from public,anon,authenticated,service_role;
create function public.ckq_admin_blind_add_test_gold(p_device_hash text,p_character uuid,p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  acct uuid; bal bigint; quota jsonb; add_amount constant bigint:=100000000;
begin
  if p_request is null then return jsonb_build_object('status','not_authorized');end if;
  select account_id into acct from ckq_game_round_private.admin_blind_wallet
    where device_hash=p_device_hash and character_id=p_character;
  if acct is null then return jsonb_build_object('status','not_authorized');end if;
  select game_cents into strict bal from ckq_replay_private.accounts where id=acct for update;
  quota:=ckq_game_round_private.use_paper_buy_budget(acct,null,null);
  if not exists(select 1 from ckq_game_round_private.admin_blind_credit_receipts where account_id=acct and request_id=p_request) then
   if bal>100000000000-add_amount then return jsonb_build_object('status','balance_limit');end if;
   insert into ckq_game_round_private.admin_blind_credit_receipts(account_id,request_id) values(acct,p_request);
   update ckq_replay_private.accounts set game_cents=game_cents+add_amount where id=acct returning game_cents into strict bal;
  end if;
  return jsonb_build_object('status','credited','character_id',p_character,'game_cents',bal,
   'cap_cents',quota->'cap_cents','remaining_cents',quota->'remaining_cents');
end;
$$;
revoke all on function public.ckq_admin_blind_add_test_gold(text,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ckq_admin_blind_add_test_gold(text,uuid,uuid) to service_role;
