-- Disposable database fixture tables only, followed by exact deployed game-wallet procedures.
create schema ckq_replay_private;
create table ckq_replay_private.accounts(id uuid primary key,game_cents bigint not null check(game_cents>=0));
create table ckq_replay_private.settlements(run_id uuid primary key,account_id uuid not null references ckq_replay_private.accounts(id),season_id uuid not null,stake_cents bigint not null,due_at timestamptz not null,verified_credit_cents bigint,paid_at timestamptz,unique(account_id,season_id));
CREATE OR REPLACE FUNCTION public.ckq_replay_finalize(p_account uuid, p_run uuid, p_verified_credit_cents bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s ckq_replay_private.settlements%rowtype;
begin
  -- Match lock order in reserve to avoid deadlocks across same-account requests.
  perform 1 from ckq_replay_private.accounts where id=p_account for update;
  if not found then return null; end if;
  select * into s from ckq_replay_private.settlements
   where run_id=p_run and account_id=p_account for update;
  if not found then return null; end if;
  if s.paid_at is not null then
    return jsonb_build_object('status','already_paid','credit_cents',s.verified_credit_cents);
  end if;
  if statement_timestamp()<s.due_at then
    return jsonb_build_object('status','not_finished');
  end if;
  if p_verified_credit_cents is null or p_verified_credit_cents not between 0 and 1000000000
  then return null; end if;
  update ckq_replay_private.accounts set game_cents=game_cents+p_verified_credit_cents
    where id=p_account;
  update ckq_replay_private.settlements
    set verified_credit_cents=p_verified_credit_cents,paid_at=statement_timestamp()
    where run_id=p_run;
  return jsonb_build_object('status','paid','credit_cents',p_verified_credit_cents);
end;
$function$;
CREATE OR REPLACE FUNCTION public.ckq_replay_reserve(p_account uuid, p_season uuid, p_run uuid, p_stake_cents bigint, p_due_at timestamp with time zone)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare n integer;
begin
  if p_account is null or p_season is null or p_run is null
     or p_stake_cents is null or p_stake_cents not between 1 and 100000000
     or p_due_at is null or p_due_at <= statement_timestamp()
  then return false; end if;
  perform 1 from ckq_replay_private.accounts where id=p_account for update;
  if not found or exists(select 1 from ckq_replay_private.settlements
      where account_id=p_account and season_id=p_season) then return false; end if;
  update ckq_replay_private.accounts set game_cents=game_cents-p_stake_cents
  where id=p_account and game_cents>=p_stake_cents;
  get diagnostics n=row_count;
  if n<>1 then return false; end if;
  insert into ckq_replay_private.settlements(run_id,account_id,season_id,stake_cents,due_at)
  values(p_run,p_account,p_season,p_stake_cents,p_due_at);
  return true;
end;
$function$;
-- Exact first-purchase stage migration, copied only as test dependency.
-- Game-only replay ledger: optional first accessory from an already paid run.
-- Install only after the replay accounts/reserve/finalize migration.
-- Caller must resolve the account from a verified guest capability on the server.
-- Never pass a browser-provided account id to these service-role-only functions.
begin;
create table ckq_replay_private.shop_ownership (
  account_id uuid not null references ckq_replay_private.accounts(id),
  sku text not null check (sku = 'acc:sun'),
  purchase_run_id uuid not null references ckq_replay_private.settlements(run_id),
  price_cents bigint not null check (price_cents = 14000),
  purchased_at timestamptz not null default statement_timestamp(),
  primary key (account_id, sku)
);
alter table ckq_replay_private.shop_ownership enable row level security;
revoke all on table ckq_replay_private.shop_ownership from public, anon, authenticated, service_role;

create function public.ckq_replay_buy_first(p_account uuid, p_run uuid, p_sku text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare balance bigint; settled boolean; price constant bigint := 14000;
begin
  if p_account is null or p_run is null or p_sku is distinct from 'acc:sun' then
    return jsonb_build_object('status','invalid_request');
  end if;
  -- Same account-first lock order as reserve/finalize; it serializes every debit for this account.
  select a.game_cents into balance from ckq_replay_private.accounts a where a.id=p_account for update;
  if not found then return jsonb_build_object('status','no_account'); end if;
  if exists(select 1 from ckq_replay_private.shop_ownership o where o.account_id=p_account and o.sku=p_sku) then
    return jsonb_build_object('status','already_owned','sku',p_sku,'game_cents',balance);
  end if;
  select (s.paid_at is not null and coalesce(s.verified_credit_cents,0)>0) into settled
  from ckq_replay_private.settlements s where s.run_id=p_run and s.account_id=p_account for update;
  if settled is distinct from true then return jsonb_build_object('status','no_verified_reward'); end if;
  if balance<price then return jsonb_build_object('status','insufficient_game_balance'); end if;
  update ckq_replay_private.accounts a set game_cents=a.game_cents-price
  where a.id=p_account returning a.game_cents into balance;
  insert into ckq_replay_private.shop_ownership(account_id,sku,purchase_run_id,price_cents)
  values (p_account,p_sku,p_run,price);
  return jsonb_build_object('status','purchased','sku',p_sku,'game_cents',balance);
end;
$$;
revoke all on function public.ckq_replay_buy_first(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.ckq_replay_buy_first(uuid,uuid,text) to service_role;

create function public.ckq_replay_shop_state(p_account uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('game_cents',a.game_cents,'owned',
    coalesce((select jsonb_agg(o.sku order by o.sku) from ckq_replay_private.shop_ownership o
             where o.account_id=a.id),'[]'::jsonb))
  from ckq_replay_private.accounts a where a.id=p_account;
$$;
revoke all on function public.ckq_replay_shop_state(uuid) from public, anon, authenticated;
grant execute on function public.ckq_replay_shop_state(uuid) to service_role;
commit;