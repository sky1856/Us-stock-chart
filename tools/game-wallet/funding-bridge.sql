-- STAGE ONLY: install after the funding, auction/store, shared-wallet overlay and identity pilot.
-- No seed accounts or money. Legacy funding balances remain constrained to zero by the overlay.
begin;
create table ckq_game_funding_private.qa_ai_enrollment (
  account_id uuid primary key references ckq_replay_private.accounts(id)
);
alter table ckq_game_funding_private.qa_ai_enrollment enable row level security;
revoke all on table ckq_game_funding_private.qa_ai_enrollment from public,anon,authenticated,service_role;

create function ckq_game_funding_private.qa_enrolled(w ckq_game_funding_private.wallets)
returns boolean language sql stable set search_path='' as $$
 select case when w.is_ai then exists(
    select 1 from ckq_game_funding_private.qa_ai_enrollment a where a.account_id=w.id)
  else exists(select 1 from ckq_replay_private.qa_identity a where a.account_id=w.id and a.auth_uid=w.owner_uid)
  end
$$;
revoke all on function ckq_game_funding_private.qa_enrolled(ckq_game_funding_private.wallets)
 from public,anon,authenticated,service_role;

create or replace function public.ckq_game_present_funding(
 p_offer uuid,p_issuer uuid,p_recipient uuid,p_representative uuid,p_cents bigint,p_bps integer,p_max bigint default null
) returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare i ckq_game_funding_private.wallets%rowtype; b ckq_game_funding_private.wallets%rowtype;
 t timestamptz:=clock_timestamp(); shortfall bigint; minimum bigint; maximum bigint;
begin
  -- Match the metadata-before-cash order already used by auction and store.
  perform id from ckq_game_funding_private.wallets where id in(p_issuer,p_recipient) order by id for update;
  select * into i from ckq_game_funding_private.wallets where id=p_issuer;
  select * into b from ckq_game_funding_private.wallets where id=p_recipient;
  perform ckq_game_funding_private.lock_game_cash(p_issuer,p_recipient);
  t:=clock_timestamp();
  if i.id is null or b.id is null or i.id=b.id or not i.active_company or not b.active_company or b.is_ai
    or not ckq_game_funding_private.qa_enrolled(i) or not ckq_game_funding_private.qa_enrolled(b)
    or p_offer is null or p_cents is null or p_cents<1 or p_cents>1000000000000
    or p_bps is null or p_bps<1 or i.issued_bps+p_bps::bigint>10000
    then raise exception 'invalid_offer'; end if;
  maximum:=coalesce(p_max,p_cents);
  if maximum<p_cents or maximum>1000000000000
    or i.issued_bps+floor(maximum::numeric*p_bps/p_cents)>10000
    then raise exception 'invalid_offer_bounds';end if;
  minimum:=p_cents;
  if i.is_ai then
    if p_representative is not null or i.financials_verified_at>t or i.financials_verified_at<t-interval '1 day'
      then raise exception 'unverified_ai_company'; end if;
    shortfall:=i.obligations_3d_cents-ckq_game_funding_private.game_cash(i.id)-i.withdrawable_cents;
    if shortfall<=0 or p_cents<shortfall or p_cents>shortfall+i.day4_reserve_cents then raise exception 'not_in_distress';end if;
    minimum:=shortfall;
    if floor(minimum::numeric*p_bps/p_cents)<1 then raise exception 'invalid_offer_rate';end if;
  elsif p_representative is distinct from i.owner_uid or not i.secretary_hired or not i.advisor_hired
    or i.staff_confirmed_at is null or i.staff_confirmed_at>t or i.staff_confirmed_at<t-interval '1 day' then
    raise exception 'both_staff_required';
  end if;
  update ckq_game_funding_private.offers set status='expired' where issuer=i.id and status='pending' and expires_at<=t;
  insert into ckq_game_funding_private.offers(id,issuer,recipient,expires_at,cents,bps,min_cents,max_cents,operating_gap_cents,reserve_requested_cents)
    values(p_offer,i.id,b.id,t+interval '24 hours',p_cents,p_bps,minimum,maximum,
      case when i.is_ai then least(p_cents,shortfall) else null end,
      case when i.is_ai then greatest(0,p_cents-shortfall) else 0 end);
  return p_offer;
end$$;
revoke all on function public.ckq_game_present_funding(uuid,uuid,uuid,uuid,bigint,integer,bigint) from public,anon,authenticated;
grant execute on function public.ckq_game_present_funding(uuid,uuid,uuid,uuid,bigint,integer,bigint) to service_role;

create or replace function public.ckq_game_review_funding()
returns table(offer_id uuid,issuer_id uuid,amount_game_cents bigint,offered_bps integer,expires_at timestamptz,operating_gap_cents bigint,reserve_game_cents bigint,min_game_cents bigint,max_game_cents bigint)
language sql stable security definer set search_path=pg_catalog as $$
 select o.id,o.issuer,o.cents,o.bps,o.expires_at,o.operating_gap_cents,o.reserve_requested_cents,o.min_cents,o.max_cents
 from ckq_game_funding_private.offers o join ckq_game_funding_private.wallets w on w.id=o.recipient
 where w.id=ckq_replay_private.qa_current_account() and w.owner_uid=auth.uid()
   and w.active_company and not w.is_ai
   and o.status='pending' and o.expires_at>now()
 order by o.created_at desc limit 20
$$;
revoke all on function public.ckq_game_review_funding() from public,anon;
grant execute on function public.ckq_game_review_funding() to authenticated;

create or replace function public.ckq_game_respond_funding(p_offer uuid,p_accept boolean,p_invest_cents bigint default null,p_confirm_bps integer default null)
returns text language plpgsql security definer set search_path=pg_catalog as $$
declare o ckq_game_funding_private.offers%rowtype;
  i ckq_game_funding_private.wallets%rowtype; b ckq_game_funding_private.wallets%rowtype;
  actor uuid:=auth.uid(); acct uuid:=ckq_replay_private.qa_current_account(); ts timestamptz:=clock_timestamp(); chosen bigint; exact_bps integer;
begin
  if actor is null or acct is null or p_accept is null then raise exception 'not_authorized';end if;
  select * into o from ckq_game_funding_private.offers where id=p_offer;
  if o.id is null or o.recipient is distinct from acct then raise exception 'not_authorized';end if;
  -- All mutations take wallet locks before offer locks; stable account order prevents deadlocks.
  perform id from ckq_game_funding_private.wallets where id in(o.recipient,o.issuer) order by id for update;
  perform ckq_game_funding_private.lock_game_cash(o.recipient,o.issuer);
  select * into b from ckq_game_funding_private.wallets where id=o.recipient;
  if b.owner_uid is distinct from actor or not b.active_company or b.is_ai then raise exception 'not_authorized';end if;
  select * into o from ckq_game_funding_private.offers where id=p_offer for update;
  ts:=clock_timestamp();
  if o.status='accepted' then
    if p_accept and p_invest_cents=o.accepted_cents and p_confirm_bps=o.accepted_bps then
      return 'already_accepted';else raise exception 'offer_not_available';end if;
  end if;
  if o.status<>'pending' or o.expires_at<=ts then raise exception 'offer_not_available';end if;
  if not p_accept then
    update ckq_game_funding_private.offers set status='declined' where id=o.id;
    return 'declined';
  end if;
  chosen:=p_invest_cents;
  if chosen is null or chosen<o.min_cents or chosen>o.max_cents then raise exception 'amount_outside_offer';end if;
  exact_bps:=floor(chosen::numeric*o.bps/o.cents)::integer;
  if p_confirm_bps is distinct from exact_bps then raise exception 'stake_confirmation_mismatch';end if;
  select * into i from ckq_game_funding_private.wallets where id=o.issuer;
  if not i.active_company or not ckq_game_funding_private.qa_enrolled(i) then raise exception 'issuer_not_available';end if;
  if i.is_ai and (i.financials_verified_at>ts or i.financials_verified_at<ts-interval '1 day'
    or i.obligations_3d_cents-ckq_game_funding_private.game_cash(i.id)-i.withdrawable_cents<=0
    or i.obligations_3d_cents-ckq_game_funding_private.game_cash(i.id)-i.withdrawable_cents>o.min_cents) then raise exception 'issuer_not_in_distress';end if;
  if i.issued_bps+exact_bps>10000 then raise exception 'insufficient_equity';end if;
  if ckq_game_funding_private.game_cash(b.id)<chosen then raise exception 'insufficient_game_cash';end if;
  -- Debit, credit, terms and ownership commit together. Never debit with qa_spend as well.
  perform ckq_game_funding_private.move_game_cash(b.id,-chosen);
  perform ckq_game_funding_private.move_game_cash(i.id,chosen);
  update ckq_game_funding_private.wallets set issued_bps=issued_bps+exact_bps where id=i.id;
  insert into ckq_game_funding_private.positions(holder,issuer,bps) values(b.id,i.id,exact_bps)
    on conflict(holder,issuer) do update set bps=positions.bps+excluded.bps;
  update ckq_game_funding_private.offers set status='accepted',accepted_at=ts,accepted_cents=chosen,accepted_bps=exact_bps where id=o.id;
  return 'accepted';
end$$;
revoke all on function public.ckq_game_respond_funding(uuid,boolean,bigint,integer) from public,anon;
grant execute on function public.ckq_game_respond_funding(uuid,boolean,bigint,integer) to authenticated;
commit;