-- Server-only HQ staff G bid path. This neither funds wallets nor submits bids.
create table ckq_game_round_private.hq_staff_wallet_bindings (
  staff_key text primary key check (staff_key in ('choko','advisor','designer','qa','dev','ops')),
  game_account_id uuid not null unique references ckq_replay_private.accounts(id) on delete restrict,
  linked_at timestamptz not null default statement_timestamp(),
  unique(staff_key,game_account_id)
);
alter table ckq_game_round_private.hq_staff_wallet_bindings enable row level security;
revoke all on ckq_game_round_private.hq_staff_wallet_bindings from public,anon,authenticated,service_role;

create function public.ckq_link_hq_staff_game_wallets()
returns jsonb language plpgsql security definer set search_path='' as $$
declare key text; account uuid; new_count integer:=0; total integer;
begin
  perform pg_advisory_xact_lock(612071,1415);
  foreach key in array array['choko','advisor','designer','qa','dev','ops']::text[] loop
    if not exists(select 1 from ckq_game_round_private.hq_staff_wallet_bindings x where x.staff_key=key) then
      account:=gen_random_uuid();
      insert into ckq_replay_private.accounts(id,game_cents) values(account,0);
      insert into ckq_game_round_private.hq_staff_wallet_bindings(staff_key,game_account_id) values(key,account);
      new_count:=new_count+1;
    end if;
  end loop;
  select count(*) into total from ckq_game_round_private.hq_staff_wallet_bindings;
  return jsonb_build_object('status','linked','count',total,'created',new_count);
end;
$$;
revoke all on function public.ckq_link_hq_staff_game_wallets() from public,anon,authenticated,service_role;
grant execute on function public.ckq_link_hq_staff_game_wallets() to service_role;

alter table ckq_antique_private.lots
  add column top_staff_key text,
  add constraint ckq_auction_staff_top_binding foreign key(top_staff_key,top_account_id)
    references ckq_game_round_private.hq_staff_wallet_bindings(staff_key,game_account_id),
  drop constraint ckq_auction_consistent_top,
  add constraint ckq_auction_consistent_top check (
    (top_cents=0 and num_nonnulls(top_character_id,top_device_id,top_staff_key,top_account_id)=0) or
    (top_cents>0 and num_nonnulls(top_character_id,top_device_id,top_staff_key)=1 and top_account_id is not null)
  );

create table ckq_antique_private.staff_bid_receipts (
  lot_id uuid not null references ckq_antique_private.lots(lot_id),
  staff_key text not null references ckq_game_round_private.hq_staff_wallet_bindings(staff_key),
  request_id uuid not null,
  amount_cents bigint not null check(amount_cents between 1 and 1000000000000),
  primary key(lot_id,staff_key,request_id)
);
create table ckq_antique_private.staff_awards (
  lot_id uuid primary key references ckq_antique_private.lots(lot_id),
  staff_key text not null references ckq_game_round_private.hq_staff_wallet_bindings(staff_key),
  paid_cents bigint not null check(paid_cents between 1 and 1000000000000),
  awarded_at timestamptz not null default statement_timestamp()
);
alter table ckq_antique_private.staff_bid_receipts enable row level security;
alter table ckq_antique_private.staff_awards enable row level security;
revoke all on ckq_antique_private.staff_bid_receipts,ckq_antique_private.staff_awards from public,anon,authenticated,service_role;

create function ckq_antique_private.bid_core(g uuid,p_character uuid,p_lot uuid,p_request uuid,p_amount bigint,device boolean,p_staff text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare l ckq_antique_private.lots%rowtype; previous bigint; payment bigint; bal bigint; refund_balance bigint;
begin
 if p_request is null or p_amount is null or p_amount not between 1 and 1000000000000 then return null; end if;
 select * into l from ckq_antique_private.lots where lot_id=p_lot for update;
 if not found then return null; end if;
 if exists(select 1 from ckq_antique_private.resale_lots where lot_id=p_lot and seller_account_id=g) then
   return jsonb_build_object('status','self_bid');
 end if;
 if p_staff is not null then
   select amount_cents into previous from ckq_antique_private.staff_bid_receipts
   where lot_id=p_lot and staff_key=p_staff and request_id=p_request;
 elsif device then
   select amount_cents into previous from ckq_antique_private.device_receipts
   where lot_id=p_lot and character_id=p_character and request_id=p_request;
 else
   select amount_cents into previous from ckq_antique_private.bid_receipts
   where lot_id=p_lot and character_id=p_character and request_id=p_request;
 end if;
 if previous is not null then
   return jsonb_build_object('status',case when previous=p_amount then 'accepted' else 'request_conflict' end,'amount_cents',previous);
 end if;
 if not l.published or l.cancelled_at is not null or l.settled_at is not null or clock_timestamp()<l.starts_at or clock_timestamp()>=l.ends_at then
   return jsonb_build_object('status','closed');
 end if;
 if p_amount < (case when l.top_cents=0 then l.opening_cents else l.top_cents+l.increment_cents end)
 then return jsonb_build_object('status','bid_too_low'); end if;
 -- Global ordering prevents two auctions from deadlocking when they share bidders.
 perform 1 from ckq_replay_private.accounts where id in (g,l.top_account_id) order by id for update;
 if clock_timestamp()>=l.ends_at then return jsonb_build_object('status','closed'); end if;
 select game_cents into bal from ckq_replay_private.accounts where id=g;
 if not found then return null; end if;
 payment:=case when l.top_account_id=g then p_amount-l.top_cents else p_amount end;
 if bal<payment then return jsonb_build_object('status','insufficient_game_money'); end if;
 if l.top_account_id is not null and l.top_account_id<>g then
   select game_cents into refund_balance from ckq_replay_private.accounts where id=l.top_account_id;
   if not found or refund_balance::numeric+l.top_cents>9223372036854775807
   then return jsonb_build_object('status','refund_unavailable'); end if;
   update ckq_replay_private.accounts set game_cents=(game_cents::numeric+l.top_cents)::bigint
   where id=l.top_account_id;
 end if;
 update ckq_replay_private.accounts set game_cents=game_cents-payment where id=g;
 update ckq_antique_private.lots set top_account_id=g,top_character_id=case when p_staff is null and not device then p_character end,
   top_device_id=case when p_staff is null and device then p_character end,top_staff_key=p_staff,top_cents=p_amount where lot_id=p_lot;
 if p_staff is not null then
   insert into ckq_antique_private.staff_bid_receipts(lot_id,staff_key,request_id,amount_cents)
     values(p_lot,p_staff,p_request,p_amount);
 elsif device then
   insert into ckq_antique_private.device_receipts values(p_lot,p_character,p_request,p_amount);
 else
   insert into ckq_antique_private.bid_receipts values(p_lot,p_character,p_request,p_amount);
 end if;
 return jsonb_build_object('status','accepted','amount_cents',p_amount);
end;
$$;
revoke all on function ckq_antique_private.bid_core(uuid,uuid,uuid,uuid,bigint,boolean,text) from public,anon,authenticated,service_role;

-- Keep existing verified human/device RPCs on the same payment core and signatures.
create or replace function ckq_antique_private.bid_core(g uuid,p_character uuid,p_lot uuid,p_request uuid,p_amount bigint,device boolean)
returns jsonb language sql security definer set search_path='' as $$
 select ckq_antique_private.bid_core(g,p_character,p_lot,p_request,p_amount,device,null::text)
$$;
revoke all on function ckq_antique_private.bid_core(uuid,uuid,uuid,uuid,bigint,boolean) from public,anon,authenticated,service_role;

-- Back-end operators only. Never dispatch this from the guest Edge route or browser payload.
create function public.ckq_antique_staff_bid(p_staff text,p_lot uuid,p_request uuid,p_amount bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare account uuid;
begin
 select game_account_id into account from ckq_game_round_private.hq_staff_wallet_bindings
 where staff_key=p_staff for share;
 if not found then return jsonb_build_object('status','unavailable'); end if;
 return ckq_antique_private.bid_core(account,null::uuid,p_lot,p_request,p_amount,false,p_staff);
end;
$$;
revoke all on function public.ckq_antique_staff_bid(text,uuid,uuid,bigint) from public,anon,authenticated,service_role;
grant execute on function public.ckq_antique_staff_bid(text,uuid,uuid,bigint) to service_role;

create or replace function public.ckq_antique_settle_game_money(p_lot uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare l ckq_antique_private.lots%rowtype;
begin
 select * into l from ckq_antique_private.lots where lot_id=p_lot for update;
 if not found or not l.published then return null; end if;
 if l.settled_at is not null then
   return jsonb_build_object('status',case when l.top_cents>0 then 'awarded' else 'no_sale' end);
 end if;
 if clock_timestamp()<l.ends_at then return jsonb_build_object('status','not_finished'); end if;
 if l.top_staff_key is not null then
   insert into ckq_antique_private.staff_awards(lot_id,staff_key,paid_cents)
     values(p_lot,l.top_staff_key,l.top_cents);
 elsif l.top_device_id is not null then
   insert into ckq_antique_private.device_awards(lot_id,character_id,paid_cents) values(p_lot,l.top_device_id,l.top_cents);
 elsif l.top_cents>0 then
   insert into ckq_antique_private.awards(lot_id,character_id,paid_cents) values(p_lot,l.top_character_id,l.top_cents);
 end if;
 update ckq_antique_private.lots set settled_at=clock_timestamp() where lot_id=p_lot;
 return jsonb_build_object('status',case when l.top_cents>0 then 'awarded' else 'no_sale' end);
end;
$$;

-- Fixed-roster provisioning only. Existing account balances are untouched.
select public.ckq_link_hq_staff_game_wallets();
