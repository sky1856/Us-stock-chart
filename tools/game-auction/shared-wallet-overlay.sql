-- DEV ONLY: install after the staged funding/auction/store migrations on a disposable database.
-- Metadata IDs are provisioned server-side to match the canonical replay account ID.
-- Reject copied legacy balances; no user, lot, or balance is created by this file.
begin;
alter table ckq_game_funding_private.wallets add constraint canonical_game_account
  foreign key(id) references ckq_replay_private.accounts(id);
alter table ckq_game_funding_private.wallets add constraint no_staging_shadow_cash check(cash_cents=0);

create function ckq_game_funding_private.lock_game_cash(a uuid,b uuid default null)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform id from ckq_replay_private.accounts where id in(a,b) order by id for update;
end;
$$;
revoke all on function ckq_game_funding_private.lock_game_cash(uuid,uuid) from public,anon,authenticated,service_role;

create function ckq_game_funding_private.game_cash(w uuid)
returns bigint language plpgsql security definer set search_path='' as $$
declare c bigint;
begin
  select game_cents into strict c from ckq_replay_private.accounts where id=w;
  return c;
end;
$$;
revoke all on function ckq_game_funding_private.game_cash(uuid) from public,anon,authenticated,service_role;

create function ckq_game_funding_private.move_game_cash(w uuid,d bigint)
returns void language plpgsql security definer set search_path='' as $$
begin
  update ckq_replay_private.accounts set game_cents=game_cents+d
    where id=w and game_cents+d between 0 and 1000000000000;
  if not found then raise exception 'insufficient_game_cash'; end if;
end;
$$;
revoke all on function ckq_game_funding_private.move_game_cash(uuid,bigint) from public,anon,authenticated,service_role;
create or replace function ckq_antique_private.place_bid(p_lot uuid,p_request uuid,p_amount bigint,p_actor uuid,p_ai_wallet uuid)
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
 perform ckq_game_funding_private.lock_game_cash(bidder.id,l.top_bidder);
 select * into bidder from ckq_game_funding_private.wallets where id=bidder.id;
 if (p_actor is not null and (bidder.owner_uid is distinct from p_actor or bidder.is_ai))
  or (p_ai_wallet is not null and (bidder.id is distinct from p_ai_wallet or not bidder.is_ai))
  then raise exception 'no_game_wallet';end if;
 ts:=clock_timestamp();
 if l.close_at<=ts then raise exception 'auction_closed';end if;
 debit:=p_amount-case when l.top_bidder=bidder.id then l.held_cents else 0 end;
 if ckq_game_funding_private.game_cash(bidder.id)<debit then raise exception 'insufficient_game_cash';end if;
 perform ckq_game_funding_private.move_game_cash(bidder.id,-debit);
 if l.top_bidder is distinct from bidder.id then
   if l.top_bidder is not null then perform ckq_game_funding_private.move_game_cash(l.top_bidder,l.held_cents); end if;
 end if;
 if l.close_at-ts<=interval '2 minutes' then
   l.close_at:=least(l.base_end+interval '10 minutes',l.close_at+interval '2 minutes');
 end if;
 update ckq_antique_private.lots set top_bidder=bidder.id,held_cents=p_amount,close_at=l.close_at where id=l.id;
 insert into ckq_antique_private.bid_receipts values(p_request,l.id,bidder.id,p_amount,ts,l.close_at);
 return jsonb_build_object('status','accepted','amount',p_amount,'closes_at',l.close_at);
end$$;
create or replace function ckq_antique_private.store_buy(p_wallet uuid,p_offer uuid,p_confirm_price bigint)
returns text language plpgsql security definer set search_path=pg_catalog as $$
declare f ckq_antique_private.store_offer%rowtype; cash bigint;
begin
 if p_wallet is null or p_offer is null or p_confirm_price is null then raise exception 'invalid_purchase';end if;
 perform id from ckq_game_funding_private.wallets where id=p_wallet for update;
 perform ckq_game_funding_private.lock_game_cash(p_wallet);
 cash:=ckq_game_funding_private.game_cash(p_wallet);
 select * into f from ckq_antique_private.store_offer where offer_id=p_offer and wallet_id=p_wallet for update;
 if not found or f.price_cents is distinct from p_confirm_price then raise exception 'offer_unavailable';end if;
 if f.purchased then return 'already_purchased';end if;
 if f.day_kst<>(clock_timestamp() at time zone 'Asia/Seoul')::date then raise exception 'offer_expired';end if;
 if exists(select 1 from ckq_antique_private.store_own where wallet_id=p_wallet and key=f.key) then return 'owned';end if;
 if cash<f.price_cents then raise exception 'insufficient_game_cash';end if;
 perform ckq_game_funding_private.move_game_cash(p_wallet,-f.price_cents);
 insert into ckq_antique_private.store_own values(p_wallet,f.key,clock_timestamp(),false);
 update ckq_antique_private.store_offer set purchased=true where offer_id=f.offer_id;
 return 'purchased';
end$$;
revoke execute on function public.ckq_game_present_funding(uuid,uuid,uuid,uuid,bigint,integer,bigint) from service_role;
revoke execute on function public.ckq_game_respond_funding(uuid,boolean,bigint,integer) from authenticated;
commit;
