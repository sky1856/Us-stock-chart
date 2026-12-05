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