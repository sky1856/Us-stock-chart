-- Board-only publication reset. Existing paper fills, sources, balances and rankings remain intact.
create schema if not exists ckq_room_board_admin_private;
revoke all on schema ckq_room_board_admin_private from public,anon,authenticated,service_role;
create table ckq_room_board_admin_private.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table ckq_room_board_admin_private.release_state (
  id boolean primary key default true check (id),
  generation bigint not null default 0 check (generation>=0),
  cutoff timestamptz not null default '-infinity'
);
insert into ckq_room_board_admin_private.release_state(id) values(true);
create table ckq_room_board_admin_private.reset_intents (
  actor uuid primary key references ckq_room_board_admin_private.admins(user_id) on delete cascade,
  challenge uuid not null unique,
  generation bigint not null,
  expires_at timestamptz not null
);
create table ckq_room_board_admin_private.reset_audit (
  generation bigint primary key,
  actor uuid not null,
  old_cutoff timestamptz not null,
  new_cutoff timestamptz not null,
  change_at timestamptz not null
);
alter table ckq_room_board_admin_private.admins enable row level security;
alter table ckq_room_board_admin_private.release_state enable row level security;
alter table ckq_room_board_admin_private.reset_intents enable row level security;
alter table ckq_room_board_admin_private.reset_audit enable row level security;
revoke all on all tables in schema ckq_room_board_admin_private from public,anon,authenticated,service_role;

create function ckq_room_board_admin_private.is_admin()
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(auth.jwt()->>'is_anonymous','true') = 'false' and exists(
    select 1 from ckq_room_board_admin_private.admins a where a.user_id=auth.uid())
$$;
revoke all on function ckq_room_board_admin_private.is_admin() from public,anon,authenticated,service_role;

create function public.ckq_invest_board_admin_status()
returns boolean language sql stable security definer set search_path='' as $$
  select ckq_room_board_admin_private.is_admin()
$$;

create function public.ckq_invest_board_prepare_reset()
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid:=auth.uid();
  seq bigint;
  token uuid:=gen_random_uuid();
  deadline timestamptz:=clock_timestamp()+interval '2 minutes';
begin
  if not ckq_room_board_admin_private.is_admin() then
    raise exception 'board_admin_required' using errcode='42501';
  end if;
  select generation into strict seq from ckq_room_board_admin_private.release_state where id=true;
  insert into ckq_room_board_admin_private.reset_intents(actor,challenge,generation,expires_at)
    values(who,token,seq,deadline)
    on conflict(actor) do update set challenge=excluded.challenge,generation=excluded.generation,expires_at=excluded.expires_at;
  return jsonb_build_object('challenge',token,'expires_at',deadline);
end;
$$;

create function public.ckq_invest_board_confirm_reset(p_challenge uuid,p_phrase text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid:=auth.uid();
  current_state ckq_room_board_admin_private.release_state%rowtype;
  intent ckq_room_board_admin_private.reset_intents%rowtype;
  cut timestamptz;
begin
  if not ckq_room_board_admin_private.is_admin() then
    raise exception 'board_admin_required' using errcode='42501';
  end if;
  if p_challenge is null or p_phrase is distinct from '기록 초기화' then
    raise exception 'board_confirmation_required' using errcode='22023';
  end if;
  select * into strict current_state from ckq_room_board_admin_private.release_state where id=true for update;
  select * into intent from ckq_room_board_admin_private.reset_intents i where i.actor=who for update;
  cut:=clock_timestamp();
  if not found or intent.challenge<>p_challenge or intent.generation<>current_state.generation or intent.expires_at<cut then
    raise exception 'board_challenge_expired' using errcode='22023';
  end if;
  delete from ckq_room_board_admin_private.reset_intents i where i.actor=who;
  update ckq_room_board_admin_private.release_state
    set cutoff=greatest(current_state.cutoff,cut),generation=current_state.generation+1 where id=true;
  insert into ckq_room_board_admin_private.reset_audit(generation,actor,old_cutoff,new_cutoff,change_at)
    values(current_state.generation+1,who,current_state.cutoff,greatest(current_state.cutoff,cut),cut);
  return jsonb_build_object('reset',true,'generation',current_state.generation+1,'visible_after',greatest(current_state.cutoff,cut));
end;
$$;

revoke all on function public.ckq_invest_board_admin_status(),public.ckq_invest_board_prepare_reset(),
  public.ckq_invest_board_confirm_reset(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.ckq_invest_board_admin_status(),public.ckq_invest_board_prepare_reset(),
  public.ckq_invest_board_confirm_reset(uuid,text) to authenticated;

create or replace function public.ckq_public_room_fills(p_limit integer default 30)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by r.market_date desc,r.recorded_at desc),'[]'::jsonb)
  from (
    select f.market_date,f.recorded_at,f.mode,f.role,f.ticker,f.side,f.currency,f.price,f.units,f.fee,f.realized_pnl
    from ckq_room_paper_private.fills f
    cross join ckq_room_board_admin_private.release_state s
    where s.id=true and f.origin='room_paper' and f.recorded_at>s.cutoff
    order by f.market_date desc,f.recorded_at desc,f.id desc limit least(greatest(coalesce(p_limit,30),1),60)
  ) r
$$;
-- The owner allowlist is intentionally empty. A privileged Reviewed SQL setup must add only a verified Auth UID.
