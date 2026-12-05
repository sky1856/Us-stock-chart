begin;
-- Staging only; requires the private game-money ledger. No real money or legacy-wallet changes.
create schema ckq_antique_private;
revoke all on schema ckq_antique_private from public,anon,authenticated;
create table ckq_antique_private.lots (
 id uuid primary key, collectible text unique not null check(collectible='founders-watch-001'),
 start_at timestamptz not null, base_end timestamptz not null, close_at timestamptz not null,
 start_cents bigint not null check(start_cents between 1 and 1000000000000),
 step_cents bigint not null check(step_cents between 1 and 1000000000000),
 top_bidder uuid references ckq_game_funding_private.wallets,
 held_cents bigint not null default 0 check(held_cents between 0 and 1000000000000),
 status text not null check(status in('open','awarded','unsold')),
 check(base_end=start_at+interval '24 hours'), check(close_at between base_end and base_end+interval '10 minutes'),
 check((top_bidder is null)=(held_cents=0))
);
create table ckq_antique_private.bid_receipts (
 request_id uuid primary key, lot_id uuid not null references ckq_antique_private.lots,
 account_id uuid not null references ckq_game_funding_private.wallets,
 amount_cents bigint not null, bid_at timestamptz not null,
 closes_at_after timestamptz not null
);
create table ckq_antique_private.awards (
 lot_id uuid primary key references ckq_antique_private.lots, holder uuid not null references ckq_game_funding_private.wallets,
 paid_cents bigint not null check(paid_cents>0), awarded_at timestamptz not null, exhibited boolean not null default false
);
revoke all on all tables in schema ckq_antique_private from public,anon,authenticated;
create unique index ckq_antique_one_display_per_holder on ckq_antique_private.awards(holder) where exhibited;
create function public.ckq_game_open_first_antique(p_lot uuid,p_start timestamptz,p_cents bigint,p_step bigint)
returns uuid language sql security definer set search_path=pg_catalog as $$
 insert into ckq_antique_private.lots(id,collectible,start_at,base_end,close_at,start_cents,step_cents,status)
 values(p_lot,'founders-watch-001',p_start,p_start+interval '24 hours',p_start+interval '24 hours',p_cents,p_step,'open')
 returning id
$$;
revoke all on function public.ckq_game_open_first_antique(uuid,timestamptz,bigint,bigint) from public,anon,authenticated;
grant execute on function public.ckq_game_open_first_antique(uuid,timestamptz,bigint,bigint) to service_role;

create function public.ckq_game_read_antique()
returns table(lot_id uuid,collectible text,starts_at timestamptz,closes_at timestamptz,status text,
              top_game_cents bigint,min_game_cents bigint,server_now timestamptz)
language sql stable security definer set search_path=pg_catalog as $$
 select l.id,l.collectible,l.start_at,l.close_at,
  case when l.status='open' and now()<l.start_at then 'scheduled'
       when l.status='open' and now()>=l.close_at then 'settlement_pending' else l.status end,
  nullif(l.held_cents,0),greatest(l.start_cents,l.held_cents+case when l.held_cents>0 then l.step_cents else 0 end),now()
 from ckq_antique_private.lots l where l.collectible='founders-watch-001'
$$;
revoke all on function public.ckq_game_read_antique() from public;
grant execute on function public.ckq_game_read_antique() to anon,authenticated,service_role;

create function ckq_antique_private.place_bid(p_lot uuid,p_request uuid,p_amount bigint,p_actor uuid,p_ai_wallet uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare l ckq_antique_private.lots%rowtype; bidder ckq_game_funding_private.wallets%rowtype;
 old ckq_antique_private.bid_receipts%rowtype; ts timestamptz;
 need bigint; debit bigint;
begin
 if (p_actor is null)=(p_ai_wallet is null) or p_request is null or p_amount is null or p_amount<1 or p_amount>1000000000000 then raise exception 'invalid_bid';end if;
 select * into bidder from ckq_game_funding_private.wallets where
   (p_actor is not null and owner_uid=p_actor and not is_ai) or (p_ai_wallet is not null and id=p_ai_wallet and is_ai);
 if bidder.id is null then raise exception 'no_game_wallet';end if;
 select * into l from ckq_antique_private.lots where id=p_lot for update;
 if l.id is null then raise exception 'auction_unavailable';end if;
 select * into old from ckq_antique_private.bid_receipts where request_id=p_request;
 if old.request_id is not null then
   if old.lot_id<>l.id or old.account_id<>bidder.id or old.amount_cents<>p_amount then raise exception 'bid_request_conflict';end if;
   return jsonb_build_object('status','accepted','amount',old.amount_cents,'closes_at',old.closes_at_after);
 end if;
 ts:=clock_timestamp();
 if l.status<>'open' or l.start_at>ts or l.close_at<=ts then raise exception 'auction_closed';end if;
 need:=case when l.top_bidder is null then l.start_cents else l.held_cents+l.step_cents end;
 if p_amount<need then raise exception 'below_minimum';end if;
 perform id from ckq_game_funding_private.wallets where id in(bidder.id,l.top_bidder) order by id for update;
 select * into bidder from ckq_game_funding_private.wallets where id=bidder.id;
 if (p_actor is not null and (bidder.owner_uid is distinct from p_actor or bidder.is_ai))
  or (p_ai_wallet is not null and (bidder.id is distinct from p_ai_wallet or not bidder.is_ai))
  then raise exception 'no_game_wallet';end if;
 ts:=clock_timestamp();
 if l.close_at<=ts then raise exception 'auction_closed';end if;
 debit:=p_amount-case when l.top_bidder=bidder.id then l.held_cents else 0 end;
 if bidder.cash_cents<debit then raise exception 'insufficient_game_cash';end if;
 update ckq_game_funding_private.wallets set cash_cents=cash_cents-debit where id=bidder.id;
 if l.top_bidder is distinct from bidder.id then
   update ckq_game_funding_private.wallets set cash_cents=cash_cents+l.held_cents where id=l.top_bidder;
 end if;
 if l.close_at-ts<=interval '2 minutes' then
   l.close_at:=least(l.base_end+interval '10 minutes',l.close_at+interval '2 minutes');
 end if;
 update ckq_antique_private.lots set top_bidder=bidder.id,held_cents=p_amount,close_at=l.close_at where id=l.id;
 insert into ckq_antique_private.bid_receipts values(p_request,l.id,bidder.id,p_amount,ts,l.close_at);
 return jsonb_build_object('status','accepted','amount',p_amount,'closes_at',l.close_at);
end$$;
revoke all on function ckq_antique_private.place_bid(uuid,uuid,bigint,uuid,uuid) from public,anon,authenticated;
create function public.ckq_game_place_antique_bid(p_lot uuid,p_request uuid,p_amount bigint)
returns jsonb language sql security definer set search_path=pg_catalog as $$
 select ckq_antique_private.place_bid(p_lot,p_request,p_amount,auth.uid(),null)
$$;
revoke all on function public.ckq_game_place_antique_bid(uuid,uuid,bigint) from public,anon;
grant execute on function public.ckq_game_place_antique_bid(uuid,uuid,bigint) to authenticated;
-- NPC entry accepts only an AI account attested by the game ledger and uses the same bidding core.
create function public.ckq_game_place_ai_antique_bid(p_lot uuid,p_request uuid,p_amount bigint,p_ai_wallet uuid)
returns jsonb language sql security definer set search_path=pg_catalog as $$
 select ckq_antique_private.place_bid(p_lot,p_request,p_amount,null,p_ai_wallet)
$$;
revoke all on function public.ckq_game_place_ai_antique_bid(uuid,uuid,bigint,uuid) from public,anon,authenticated;
grant execute on function public.ckq_game_place_ai_antique_bid(uuid,uuid,bigint,uuid) to service_role;
create function public.ckq_game_settle_antique(p_lot uuid)
returns text language plpgsql security definer set search_path=pg_catalog as $$
declare l ckq_antique_private.lots%rowtype;
begin
 select * into l from ckq_antique_private.lots where id=p_lot for update;
 if l.id is null then raise exception 'auction_unavailable';end if;
 if l.status<>'open' then return l.status;end if;
 if l.close_at>clock_timestamp() then raise exception 'auction_not_ended';end if;
 if l.top_bidder is null then update ckq_antique_private.lots set status='unsold' where id=l.id;return 'unsold';end if;
 insert into ckq_antique_private.awards(lot_id,holder,paid_cents,awarded_at)
   values(l.id,l.top_bidder,l.held_cents,clock_timestamp());
 update ckq_antique_private.lots set status='awarded' where id=l.id;
 return 'awarded';
end$$;
revoke all on function public.ckq_game_settle_antique(uuid) from public,anon,authenticated;
grant execute on function public.ckq_game_settle_antique(uuid) to service_role;
create function ckq_antique_private.exhibit(p_lot uuid,p_exhibit boolean,p_actor uuid,p_ai_wallet uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare own uuid;
begin
 if p_exhibit is null or (p_actor is null)=(p_ai_wallet is null) then return false;end if;
 select id into own from ckq_game_funding_private.wallets where active_company and
   ((p_actor is not null and owner_uid=p_actor and not is_ai) or (p_ai_wallet is not null and id=p_ai_wallet and is_ai)) for update;
 if own is null or not exists(select 1 from ckq_antique_private.awards where lot_id=p_lot and holder=own) then return false;end if;
 if p_exhibit then
   update ckq_antique_private.awards set exhibited=false where holder=own and lot_id<>p_lot and exhibited;
 end if;
 update ckq_antique_private.awards set exhibited=p_exhibit where lot_id=p_lot and holder=own;
 return found;
end$$;
revoke all on function ckq_antique_private.exhibit(uuid,boolean,uuid,uuid) from public,anon,authenticated;
create function public.ckq_game_exhibit_antique(p_lot uuid,p_exhibit boolean)
returns boolean language sql security definer set search_path=pg_catalog as $$
 select ckq_antique_private.exhibit(p_lot,p_exhibit,auth.uid(),null)
$$;
revoke all on function public.ckq_game_exhibit_antique(uuid,boolean) from public,anon;
grant execute on function public.ckq_game_exhibit_antique(uuid,boolean) to authenticated;
create function public.ckq_game_ai_exhibit_antique(p_lot uuid,p_exhibit boolean,p_ai_wallet uuid)
returns boolean language sql security definer set search_path=pg_catalog as $$
 select ckq_antique_private.exhibit(p_lot,p_exhibit,null,p_ai_wallet)
$$;
revoke all on function public.ckq_game_ai_exhibit_antique(uuid,boolean,uuid) from public,anon,authenticated;
grant execute on function public.ckq_game_ai_exhibit_antique(uuid,boolean,uuid) to service_role;
create function public.ckq_game_own_antique()
returns table(lot_id uuid,collectible text,paid_game_cents bigint,exhibited boolean,office_charm_bonus integer)
language sql stable security definer set search_path=pg_catalog as $$
 select a.lot_id,l.collectible,a.paid_cents,a.exhibited,
   case when a.exhibited and w.active_company then 8 else 0 end
 from ckq_antique_private.awards a join ckq_antique_private.lots l on l.id=a.lot_id
 join ckq_game_funding_private.wallets w on w.id=a.holder where w.owner_uid=auth.uid() and not w.is_ai
$$;
revoke all on function public.ckq_game_own_antique() from public,anon;
grant execute on function public.ckq_game_own_antique() to authenticated;
create table ckq_antique_private.scout_days (
 holder uuid not null references ckq_game_funding_private.wallets, day_kst date not null,
 settlement uuid not null unique, discount_bps integer not null check(discount_bps=2500),
 primary key(holder,day_kst)
);
revoke all on ckq_antique_private.scout_days from public,anon,authenticated;
-- Must be called inside the same trusted transaction that settles a SUCCESSFUL in-game scout.
-- This never charges a fee, issues a scouting offer, or moves a character.
create function public.ckq_antique_scout_discount(p_wallet uuid,p_settlement uuid,p_regular_bps integer)
returns integer language plpgsql security definer set search_path=pg_catalog as $$
declare d date:=(clock_timestamp() at time zone 'Asia/Seoul')::date; prior ckq_antique_private.scout_days%rowtype;
begin
 if p_wallet is null or p_settlement is null or p_regular_bps is null or p_regular_bps not between 0 and 10000
   then raise exception 'invalid_scout_settlement';end if;
 perform id from ckq_game_funding_private.wallets where id=p_wallet and active_company for update;
 if not found then return p_regular_bps;end if;
 select * into prior from ckq_antique_private.scout_days where settlement=p_settlement;
 if prior.settlement is not null then
   if prior.holder<>p_wallet then raise exception 'scout_settlement_conflict';end if;
   return greatest(p_regular_bps,prior.discount_bps);
 end if;
 if p_regular_bps>=2500 or not exists(select 1 from ckq_antique_private.awards a
    join ckq_antique_private.lots l on l.id=a.lot_id where a.holder=p_wallet and a.exhibited and l.collectible='founders-watch-001')
    then return p_regular_bps;end if;
 insert into ckq_antique_private.scout_days(holder,day_kst,settlement,discount_bps)
  values(p_wallet,d,p_settlement,2500) on conflict(holder,day_kst) do nothing;
 if found then return 2500;end if;
 return p_regular_bps;
end$$;
revoke all on function public.ckq_antique_scout_discount(uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.ckq_antique_scout_discount(uuid,uuid,integer) to service_role;
commit;
