-- STAGE ONLY. Install after tools/game-wallet/pilot.sql and the existing canonical replay RPCs.
-- No tables or balances are seeded. Keep all routines inaccessible to browser roles.
begin;
create function ckq_replay_private.qa_replay_reserve(
 p_season uuid,p_run uuid,p_stake bigint,p_due_at timestamptz
) returns text language plpgsql set search_path='' as $$
declare acct uuid:=ckq_replay_private.qa_current_account();
  old ckq_replay_private.settlements%rowtype;
begin
  if acct is null then raise exception 'wallet_not_authorized'; end if;
  if p_season is null or p_run is null or p_due_at is null or
     p_stake is null or p_stake not between 1 and 100000000 then
    raise exception 'invalid_reservation';
  end if;
  -- The established replay RPC uses this same account-first lock.
  perform 1 from ckq_replay_private.accounts a where a.id=acct for update;
  select * into old from ckq_replay_private.settlements s
    where s.account_id=acct and s.season_id=p_season;
  if found then
    if (old.run_id,old.stake_cents,old.due_at) is distinct from (p_run,p_stake,p_due_at) then
      raise exception 'replay_reservation_conflict';
    end if;
    return 'already_reserved';
  end if;
  -- This RPC performs the ONLY debit. Do not call qa_spend for the same reservation.
  if public.ckq_replay_reserve(acct,p_season,p_run,p_stake,p_due_at)
    then return 'reserved'; end if;
  return 'reservation_rejected';
end
$$;

create function ckq_replay_private.qa_replay_finalize(p_run uuid,p_verified_credit bigint)
returns jsonb language plpgsql set search_path='' as $$
declare acct uuid:=ckq_replay_private.qa_current_account(); receipt jsonb;
begin
  if acct is null then raise exception 'wallet_not_authorized'; end if;
  if p_run is null or p_verified_credit is null or p_verified_credit not between 0 and 1000000000 then
    raise exception 'invalid_replay_credit';
  end if;
  -- Only the trusted server may supply an independently calculated credit. The old
  -- RPC validates account ownership, due time and run uniqueness; it owns the credit.
  receipt:=public.ckq_replay_finalize(acct,p_run,p_verified_credit);
  if receipt->>'status'='already_paid' and
     (receipt->>'credit_cents')::bigint is distinct from p_verified_credit then
    raise exception 'replay_credit_conflict';
  end if;
  return receipt;
end
$$;
revoke all on function ckq_replay_private.qa_replay_reserve(uuid,uuid,bigint,timestamptz)
  from public,anon,authenticated,service_role;
revoke all on function ckq_replay_private.qa_replay_finalize(uuid,bigint)
  from public,anon,authenticated,service_role;
commit;