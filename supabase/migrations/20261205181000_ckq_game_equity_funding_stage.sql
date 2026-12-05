begin;
-- Staging: closed game-money ledger only. No legacy wallet, mail, leaderboard, or real investment integration.
create schema ckq_game_funding_private;
revoke all on schema ckq_game_funding_private from public, anon, authenticated;
create table ckq_game_funding_private.wallets(
  id uuid primary key, owner_uid uuid unique, is_ai boolean not null,
  active_company boolean not null default false,
  cash_cents bigint not null check(cash_cents between 0 and 1000000000000),
  withdrawable_cents bigint not null check(withdrawable_cents between 0 and 1000000000000),
  obligations_3d_cents bigint not null check(obligations_3d_cents between 0 and 1000000000000),
  day4_reserve_cents bigint not null default 0 check(day4_reserve_cents between 0 and 1000000000000),
  staff_confirmed_at timestamptz, secretary_hired boolean not null, advisor_hired boolean not null,
  financials_verified_at timestamptz not null, issued_bps integer not null default 0 check(issued_bps between 0 and 10000),
  check ((is_ai and owner_uid is null) or (not is_ai and owner_uid is not null))
);
create table ckq_game_funding_private.offers(
  id uuid primary key,
  issuer uuid not null references ckq_game_funding_private.wallets,
  recipient uuid not null references ckq_game_funding_private.wallets,
  created_at timestamptz not null default clock_timestamp(), expires_at timestamptz not null,
  cents bigint not null check(cents between 1 and 1000000000000),
  bps integer not null check(bps between 1 and 10000),
  min_cents bigint not null check(min_cents between 1 and 1000000000000),
  max_cents bigint not null check(max_cents between 1 and 1000000000000),
  check(min_cents<=cents and cents<=max_cents),
  accepted_cents bigint, accepted_bps integer,
  operating_gap_cents bigint check(operating_gap_cents>=0),
  reserve_requested_cents bigint not null default 0 check(reserve_requested_cents>=0),
  check(operating_gap_cents is null or operating_gap_cents + reserve_requested_cents = cents),
  status text not null default 'pending' check(status in('pending','accepted','declined','expired')),
  accepted_at timestamptz,
  check(issuer<>recipient), check(expires_at>created_at)
);
create unique index ckq_game_funding_one_open_per_issuer on ckq_game_funding_private.offers(issuer) where status='pending';
create table ckq_game_funding_private.positions(
  holder uuid not null references ckq_game_funding_private.wallets,
  issuer uuid not null references ckq_game_funding_private.wallets,
  bps integer not null check(bps between 1 and 10000),
  primary key(holder,issuer),check(holder<>issuer)
);
revoke all on all tables in schema ckq_game_funding_private from public,anon,authenticated;

-- Called by a trusted in-game representative action only. Not a scheduler or an auto-message.
create function public.ckq_game_present_funding(
 p_offer uuid,p_issuer uuid,p_recipient uuid,p_representative uuid,p_cents bigint,p_bps integer,p_max bigint default null
) returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare i ckq_game_funding_private.wallets%rowtype; b ckq_game_funding_private.wallets%rowtype;
 t timestamptz:=clock_timestamp(); shortfall bigint; minimum bigint; maximum bigint;
begin
  select * into i from ckq_game_funding_private.wallets where id=p_issuer for update;
  select * into b from ckq_game_funding_private.wallets where id=p_recipient;
  t:=clock_timestamp();
  if i.id is null or b.id is null or i.id=b.id or not i.active_company or not b.active_company or b.is_ai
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
    shortfall:=i.obligations_3d_cents-i.cash_cents-i.withdrawable_cents;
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

create function public.ckq_game_review_funding()
returns table(offer_id uuid,issuer_id uuid,amount_game_cents bigint,offered_bps integer,expires_at timestamptz,operating_gap_cents bigint,reserve_game_cents bigint,min_game_cents bigint,max_game_cents bigint)
language sql stable security definer set search_path=pg_catalog as $$
 select o.id,o.issuer,o.cents,o.bps,o.expires_at,o.operating_gap_cents,o.reserve_requested_cents,o.min_cents,o.max_cents
 from ckq_game_funding_private.offers o join ckq_game_funding_private.wallets w on w.id=o.recipient
 where w.owner_uid=auth.uid() and w.active_company and not w.is_ai
   and o.status='pending' and o.expires_at>now()
 order by o.created_at desc limit 20
$$;
revoke all on function public.ckq_game_review_funding() from public,anon;
grant execute on function public.ckq_game_review_funding() to authenticated;

create function public.ckq_game_respond_funding(p_offer uuid,p_accept boolean,p_invest_cents bigint default null,p_confirm_bps integer default null)
returns text language plpgsql security definer set search_path=pg_catalog as $$
declare o ckq_game_funding_private.offers%rowtype;
  i ckq_game_funding_private.wallets%rowtype; b ckq_game_funding_private.wallets%rowtype;
  actor uuid:=auth.uid(); ts timestamptz:=clock_timestamp(); chosen bigint; exact_bps integer;
begin
  if actor is null or p_accept is null then raise exception 'not_authorized';end if;
  select * into o from ckq_game_funding_private.offers where id=p_offer;
  if o.id is null then raise exception 'not_authorized';end if;
  -- All mutations take wallet locks before offer locks; stable account order prevents deadlocks.
  perform id from ckq_game_funding_private.wallets where id in(o.recipient,o.issuer) order by id for update;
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
  if not i.active_company then raise exception 'issuer_not_available';end if;
  if i.is_ai and (i.financials_verified_at>ts or i.financials_verified_at<ts-interval '1 day'
    or i.obligations_3d_cents-i.cash_cents-i.withdrawable_cents<=0
    or i.obligations_3d_cents-i.cash_cents-i.withdrawable_cents>o.min_cents) then raise exception 'issuer_not_in_distress';end if;
  if i.issued_bps+exact_bps>10000 then raise exception 'insufficient_equity';end if;
  if b.cash_cents<chosen then raise exception 'insufficient_game_cash';end if;
  update ckq_game_funding_private.wallets set cash_cents=cash_cents-chosen where id=b.id;
  update ckq_game_funding_private.wallets set cash_cents=cash_cents+chosen,issued_bps=issued_bps+exact_bps where id=i.id;
  insert into ckq_game_funding_private.positions(holder,issuer,bps) values(b.id,i.id,exact_bps)
    on conflict(holder,issuer) do update set bps=positions.bps+excluded.bps;
  update ckq_game_funding_private.offers set status='accepted',accepted_at=ts,accepted_cents=chosen,accepted_bps=exact_bps where id=o.id;
  return 'accepted';
end$$;
revoke all on function public.ckq_game_respond_funding(uuid,boolean,bigint,integer) from public,anon;
grant execute on function public.ckq_game_respond_funding(uuid,boolean,bigint,integer) to authenticated;
commit;
