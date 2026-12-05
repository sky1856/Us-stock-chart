-- STAGE ONLY: after the canonical replay accounts schema. Creates no accounts or balances.
begin;
create table ckq_replay_private.qa_identity (
  auth_uid uuid primary key,
  account_id uuid not null unique references ckq_replay_private.accounts(id)
);
create table ckq_replay_private.qa_spends (
  account_id uuid not null references ckq_replay_private.accounts(id),
  request_id uuid not null,
  feature text not null check (feature in ('replay','auction','funding')),
  subject_id uuid not null,
  cents bigint not null check (cents between 1 and 1000000000000),
  balance_after bigint not null check (balance_after>=0),
  primary key(account_id,request_id)
);
alter table ckq_replay_private.qa_identity enable row level security;
alter table ckq_replay_private.qa_spends enable row level security;
revoke all on table ckq_replay_private.qa_identity,ckq_replay_private.qa_spends from public,anon,authenticated,service_role;
create function ckq_replay_private.qa_current_account()
returns uuid language sql stable set search_path='' as $$
  select b.account_id from ckq_replay_private.qa_identity b
  join auth.sessions s on s.user_id=b.auth_uid
  where b.auth_uid=auth.uid()
    and auth.jwt()->>'is_anonymous'='false'
    and s.id::text=auth.jwt()->>'session_id'
    and (s.not_after is null or s.not_after>statement_timestamp())
$$;
revoke all on function ckq_replay_private.qa_current_account() from public,anon,authenticated,service_role;
create function public.ckq_qa_game_wallet()
returns bigint language sql stable security definer set search_path='' as $$
 select a.game_cents from ckq_replay_private.accounts a where a.id=ckq_replay_private.qa_current_account()
$$;
revoke all on function public.ckq_qa_game_wallet() from public,anon,authenticated,service_role;
grant execute on function public.ckq_qa_game_wallet() to authenticated;

-- Internal only: call after the module locks and authorizes its own target and calculates
-- the price on the server. Keep receipt + feature state in the same database transaction.
-- This is a debit primitive only, not a replacement for feature escrow/payout/transfer.
create function ckq_replay_private.qa_spend(p_feature text,p_subject uuid,p_request uuid,p_cents bigint)
returns jsonb language plpgsql set search_path='' as $$
declare acct uuid:=ckq_replay_private.qa_current_account();
  old ckq_replay_private.qa_spends%rowtype; bal bigint;
begin
  if acct is null then raise exception 'wallet_not_authorized'; end if;
  if p_feature is null or p_feature not in ('replay','auction','funding') or
     p_subject is null or p_request is null or p_cents is null or p_cents not between 1 and 1000000000000
  then raise exception 'invalid_spend'; end if;
  -- Every module serializes cash against this same account row.
  select a.game_cents into strict bal from ckq_replay_private.accounts a where a.id=acct for update;
  select * into old from ckq_replay_private.qa_spends x where x.account_id=acct and x.request_id=p_request;
  if found then
    if (old.feature,old.subject_id,old.cents) is distinct from (p_feature,p_subject,p_cents)
      then raise exception 'wallet_request_conflict'; end if;
    return jsonb_build_object('status','already_paid','receipt_balance_after',old.balance_after);
  end if;
  if bal<p_cents then raise exception 'insufficient_game_cash'; end if;
  update ckq_replay_private.accounts set game_cents=game_cents-p_cents where id=acct returning game_cents into bal;
  insert into ckq_replay_private.qa_spends values(acct,p_request,p_feature,p_subject,p_cents,bal);
  return jsonb_build_object('status','paid','receipt_balance_after',bal);
end
$$;
revoke all on function ckq_replay_private.qa_spend(text,uuid,uuid,bigint) from public,anon,authenticated,service_role;
commit;