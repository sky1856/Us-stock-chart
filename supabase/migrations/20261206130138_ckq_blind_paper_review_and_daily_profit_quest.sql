-- Only completed, server-settled G practice rounds may earn a reflection reward.
-- No earnings are based on the size or sign of trade P&L. Notes are not retained.
create table ckq_game_round_private.paper_review_claims (
  account_id uuid not null references ckq_replay_private.accounts(id) on delete cascade,
  kst_day date not null,
  run_id uuid not null unique references ckq_replay_private.settlements(run_id),
  primary key(account_id,kst_day)
);
alter table ckq_game_round_private.paper_review_claims enable row level security;
revoke all on table ckq_game_round_private.paper_review_claims from public,anon,authenticated,service_role;
create function public.ckq_device_daily_paper_review(p_device_hash text,p_character uuid,p_run uuid,p_review text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  acct uuid;
  now_at timestamptz;
  day_kst date;
  have bigint;
  eligible uuid;
  reward constant bigint := 2000;
begin
  if (p_run is null)<>(p_review is null) then return jsonb_build_object('status','invalid_review'); end if;
  select game_account_id into acct from ckq_game_round_private.device_guest_wallets
    where device_hash=p_device_hash and character_id=p_character;
  if not found then return jsonb_build_object('status','unavailable'); end if;
  if p_run is null then
    select game_cents into strict have from ckq_replay_private.accounts where id=acct;
  else
    select game_cents into strict have from ckq_replay_private.accounts where id=acct for update;
  end if;
  now_at:=clock_timestamp();
  day_kst:=(now_at at time zone 'Asia/Seoul')::date;
  if exists(select 1 from ckq_game_round_private.paper_review_claims where account_id=acct and kst_day=day_kst) then
    return jsonb_build_object('status','claimed','reward_cents',reward,'game_cents',have,'applied',false);
  end if;
  if p_run is not null and (length(p_review)>280 or length(regexp_replace(p_review,'[[:space:]]','','g'))<10) then
    return jsonb_build_object('status','invalid_review');
  end if;
  select s.run_id into eligible from ckq_replay_private.settlements s
    where s.account_id=acct and s.paid_at is not null and s.paid_at<=now_at
      and s.verified_credit_cents is not null and s.paid_at>=(day_kst::timestamp at time zone 'Asia/Seoul')
      and exists(select 1 from ckq_game_round_private.market_rounds m where m.season_id=s.season_id)
      and (p_run is null or s.run_id=p_run)
      and not exists(select 1 from ckq_game_round_private.paper_review_claims c where c.run_id=s.run_id)
    order by s.paid_at desc,s.run_id limit 1;
  if eligible is null then return jsonb_build_object('status','ineligible'); end if;
  if p_run is null then
    return jsonb_build_object('status','ready','run_id',eligible,'reward_cents',reward);
  end if;
  insert into ckq_game_round_private.paper_review_claims values(acct,day_kst,eligible);
  update ckq_replay_private.accounts set game_cents=game_cents+reward where id=acct returning game_cents into strict have;
  return jsonb_build_object('status','claimed','reward_cents',reward,'game_cents',have,'applied',true);
end;
$$;
revoke all on function public.ckq_device_daily_paper_review(text,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.ckq_device_daily_paper_review(text,uuid,uuid,text) to service_role;

-- Authoritative execution path writes once only when the entire position is closed.
-- Partial sells and mark-to-market gains must never write a qualifying row here.
-- Use immutable instrument keys, never a round-specific blind alias.
create table ckq_game_round_private.paper_closed_positions (
  run_id uuid not null references ckq_replay_private.settlements(run_id),
  position_id uuid not null,
  asset_key text not null check (asset_key ~ '^[A-Z0-9.^-]{1,20}$'),
  closed_at timestamptz not null default clock_timestamp(),
  net_pnl_cents bigint not null,
  primary key(run_id,position_id)
);
create index ckq_paper_closed_positions_time on ckq_game_round_private.paper_closed_positions(closed_at,run_id);
create table ckq_game_round_private.paper_profit_quest_claims (
  account_id uuid not null references ckq_replay_private.accounts(id) on delete cascade,
  kst_day date not null,
  primary key(account_id,kst_day)
);
alter table ckq_game_round_private.paper_closed_positions enable row level security;
alter table ckq_game_round_private.paper_profit_quest_claims enable row level security;
revoke all on table ckq_game_round_private.paper_closed_positions,ckq_game_round_private.paper_profit_quest_claims from public,anon,authenticated,service_role;

create function public.ckq_device_daily_paper_profit_quest(p_device_hash text,p_character uuid,p_claim boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  acct uuid;
  now_at timestamptz;
  day_kst date;
  have bigint;
  wins bigint;
  closes bigint;
  done boolean;
  reward constant bigint:=2000;
begin
  select game_account_id into acct from ckq_game_round_private.device_guest_wallets
    where device_hash=p_device_hash and character_id=p_character;
  if not found then return jsonb_build_object('status','unavailable'); end if;
  if p_claim is true then
    select game_cents into strict have from ckq_replay_private.accounts where id=acct for update;
  else
    select game_cents into strict have from ckq_replay_private.accounts where id=acct;
  end if;
  now_at:=clock_timestamp(); day_kst:=(now_at at time zone 'Asia/Seoul')::date;
  select count(*),count(distinct pos.asset_key) filter(where pos.net_pnl_cents>0) into closes,wins
    from ckq_game_round_private.paper_closed_positions pos
    join ckq_replay_private.settlements s on s.run_id=pos.run_id and s.account_id=acct
    where pos.closed_at<=now_at and pos.closed_at>=(day_kst::timestamp at time zone 'Asia/Seoul')
      and exists (select 1 from ckq_game_round_private.market_rounds m where m.season_id=s.season_id);
  select exists(select 1 from ckq_game_round_private.paper_profit_quest_claims where account_id=acct and kst_day=day_kst) into done;
  if not done and closes=0 and not exists(
    select 1 from ckq_replay_private.settlements s join ckq_game_round_private.market_rounds m using(season_id)
      where s.account_id=acct and m.published and s.paid_at is null and s.due_at>now_at
  ) then return jsonb_build_object('status','ineligible'); end if;
  if not done and p_claim is true and wins>=3 then
    insert into ckq_game_round_private.paper_profit_quest_claims values(acct,day_kst);
    update ckq_replay_private.accounts set game_cents=game_cents+reward where id=acct returning game_cents into strict have;
    return jsonb_build_object('status','claimed','wins',wins,'reward_cents',reward,'game_cents',have,'applied',true);
  end if;
  return jsonb_build_object('status',case when done then 'claimed' when wins>=3 then 'ready' else 'tracking' end,
    'wins',wins,'reward_cents',reward,'game_cents',have,'applied',false);
end;
$$;
revoke all on function public.ckq_device_daily_paper_profit_quest(text,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.ckq_device_daily_paper_profit_quest(text,uuid,boolean) to service_role;
