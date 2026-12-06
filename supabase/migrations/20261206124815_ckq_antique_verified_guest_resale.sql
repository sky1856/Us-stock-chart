
-- Additive auction resale inventory. No payment is made on listing.
create table ckq_antique_private.owned_items (
  item_id uuid primary key default gen_random_uuid(),
  item_key text not null check(item_key ~ '^[a-z0-9_-]{1,64}$'),
  owner_account_id uuid not null references ckq_replay_private.accounts(id),
  first_lot_id uuid unique references ckq_antique_private.lots(lot_id),
  escrow_lot_id uuid unique references ckq_antique_private.lots(lot_id),
  exhibited_company_id uuid,
  check(escrow_lot_id is null or exhibited_company_id is null),
  check(item_key<>'founder-pocketwatch' or first_lot_id is not null)
);
create unique index ckq_unique_founder_watch on ckq_antique_private.owned_items(item_key)
  where item_key='founder-pocketwatch';
create unique index ckq_one_item_per_showcase on ckq_antique_private.owned_items(exhibited_company_id)
  where exhibited_company_id is not null;
create index ckq_antique_owned_inventory_owner on ckq_antique_private.owned_items(owner_account_id,item_id);
create table ckq_antique_private.resale_lots (
  lot_id uuid primary key references ckq_antique_private.lots(lot_id),
  item_id uuid not null references ckq_antique_private.owned_items(item_id),
  seller_account_id uuid not null references ckq_replay_private.accounts(id),
  request_id uuid not null,
  unique(seller_account_id,request_id)
);
alter table ckq_antique_private.owned_items enable row level security;
alter table ckq_antique_private.resale_lots enable row level security;
revoke all on table ckq_antique_private.owned_items,ckq_antique_private.resale_lots from public,anon,authenticated,service_role;

-- A settled original featured lot already earns exactly one physical collectible.
insert into ckq_antique_private.owned_items(item_key,owner_account_id,first_lot_id)
select item_key,top_account_id,lot_id from ckq_antique_private.lots
where published and settled_at is not null and top_cents>0 and item_key='founder-pocketwatch';

create function ckq_antique_private.settle_ownership()
returns trigger language plpgsql security definer set search_path='' as $$
declare listing ckq_antique_private.resale_lots%rowtype;
begin
  select * into listing from ckq_antique_private.resale_lots where lot_id=new.lot_id;
  if found then
    update ckq_antique_private.owned_items
    set owner_account_id=coalesce(new.top_account_id,owner_account_id),escrow_lot_id=null
    where item_id=listing.item_id and owner_account_id=listing.seller_account_id and escrow_lot_id=new.lot_id;
    if not found then raise exception 'antique escrow invariant violated'; end if;
    if new.top_cents>0 then
      if new.top_account_id=listing.seller_account_id then raise exception 'seller cannot buy their own antique'; end if;
      update ckq_replay_private.accounts set game_cents=game_cents+new.top_cents
      where id=listing.seller_account_id;
      if not found then raise exception 'antique settlement account missing'; end if;
    end if;
  elsif new.item_key='founder-pocketwatch' and new.top_cents>0 then
    insert into ckq_antique_private.owned_items(item_key,owner_account_id,first_lot_id)
    values(new.item_key,new.top_account_id,new.lot_id);
  end if;
  return new;
end;
$$;
revoke all on function ckq_antique_private.settle_ownership() from public,anon,authenticated,service_role;
create trigger ckq_antique_settle_owned_serial
after update of settled_at on ckq_antique_private.lots for each row
when (old.settled_at is null and new.settled_at is not null and new.published)
execute function ckq_antique_private.settle_ownership();

create function public.ckq_antique_device_inventory(p_device_hash text,p_character uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare seller uuid;
begin
  select game_account_id into seller from ckq_game_round_private.device_guest_wallets
    where device_hash=p_device_hash and character_id=p_character;
  if not found then return jsonb_build_object('status','unavailable'); end if;
  return jsonb_build_object('status','inventory','items',coalesce((
    select jsonb_agg(x order by x.item_id)
    from (select item_id,item_key,escrow_lot_id as listed_lot_id,
        exhibited_company_id is not null as exhibited
      from ckq_antique_private.owned_items where owner_account_id=seller order by item_id limit 100) x
  ),'[]'::jsonb));
end;
$$;
revoke all on function public.ckq_antique_device_inventory(text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ckq_antique_device_inventory(text,uuid) to service_role;

create function public.ckq_antique_device_list_owned(p_device_hash text,p_character uuid,p_item uuid,p_request uuid,p_opening bigint,p_step bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare seller uuid; item ckq_antique_private.owned_items%rowtype; existing uuid;
  prev_open bigint; prev_step bigint; prev_item uuid; lot uuid; moment timestamptz;
begin
  if p_item is null or p_request is null or p_opening is null or p_step is null or
    p_opening not between 100 and 1000000000 or p_step not between 100 and p_opening
    or p_opening%100<>0 or p_step%100<>0 then
    return jsonb_build_object('status','invalid_input');
  end if;
  select game_account_id into seller from ckq_game_round_private.device_guest_wallets
    where device_hash=p_device_hash and character_id=p_character for share;
  if not found then return jsonb_build_object('status','unavailable'); end if;
  -- Serialize one seller's listing requests even if item IDs differ.
  perform pg_advisory_xact_lock(hashtextextended('ckq-antique-resale:'||seller::text,0));
  select r.lot_id,r.item_id,l.opening_cents,l.increment_cents into existing,prev_item,prev_open,prev_step
    from ckq_antique_private.resale_lots r join ckq_antique_private.lots l using(lot_id)
    where seller_account_id=seller and request_id=p_request;
  if found then
    if p_item=prev_item and p_opening=prev_open and p_step=prev_step then
      return jsonb_build_object('status','listed','lot_id',existing);
    end if;
    return jsonb_build_object('status','request_conflict');
  end if;
  select * into item from ckq_antique_private.owned_items where item_id=p_item and owner_account_id=seller for update;
  if not found then return jsonb_build_object('status','not_owned'); end if;
  if item.exhibited_company_id is not null then return jsonb_build_object('status','exhibited'); end if;
  if item.escrow_lot_id is not null then return jsonb_build_object('status','already_listed'); end if;
  moment:=clock_timestamp();
  insert into ckq_antique_private.lots(item_key,starts_at,ends_at,opening_cents,increment_cents,published)
    values(item.item_key,moment,moment+interval '24 hours',p_opening,p_step,true) returning lot_id into lot;
  insert into ckq_antique_private.resale_lots(lot_id,item_id,seller_account_id,request_id)
    values(lot,item.item_id,seller,p_request);
  update ckq_antique_private.owned_items set escrow_lot_id=lot where item_id=item.item_id;
  return jsonb_build_object('status','listed','lot_id',lot);
end;
$$;
revoke all on function public.ckq_antique_device_list_owned(text,uuid,uuid,uuid,bigint,bigint)
 from public,anon,authenticated,service_role;
grant execute on function public.ckq_antique_device_list_owned(text,uuid,uuid,uuid,bigint,bigint) to service_role;

create or replace function ckq_antique_private.bid_core(g uuid,p_character uuid,p_lot uuid,p_request uuid,p_amount bigint,device boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare l ckq_antique_private.lots%rowtype; previous bigint; payment bigint; bal bigint; refund_balance bigint;
begin
 if p_request is null or p_amount is null or p_amount not between 1 and 1000000000000 then return null; end if;
 select * into l from ckq_antique_private.lots where lot_id=p_lot for update;
 if not found then return null; end if;
 if exists(select 1 from ckq_antique_private.resale_lots where lot_id=p_lot and seller_account_id=g) then
   return jsonb_build_object('status','self_bid');
 end if;
 if device then
   select amount_cents into previous from ckq_antique_private.device_receipts
   where lot_id=p_lot and character_id=p_character and request_id=p_request;
 else
   select amount_cents into previous from ckq_antique_private.bid_receipts
   where lot_id=p_lot and character_id=p_character and request_id=p_request;
 end if;
 if previous is not null then
   return jsonb_build_object('status',case when previous=p_amount then 'accepted' else 'request_conflict' end,'amount_cents',previous);
 end if;
 if not l.published or l.settled_at is not null or clock_timestamp()<l.starts_at or clock_timestamp()>=l.ends_at then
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
 update ckq_antique_private.lots set top_account_id=g,top_character_id=case when not device then p_character end,
   top_device_id=case when device then p_character end,top_cents=p_amount where lot_id=p_lot;
 if device then
   insert into ckq_antique_private.device_receipts values(p_lot,p_character,p_request,p_amount);
 else
   insert into ckq_antique_private.bid_receipts values(p_lot,p_character,p_request,p_amount);
 end if;
 return jsonb_build_object('status','accepted','amount_cents',p_amount);
end;
$$;


-- Independent of whether the administrator migration is installed first:
-- it adds cancelled_at and atomically sets published=false on cancellation.
create function ckq_antique_private.release_cancelled_resale()
returns trigger language plpgsql security definer set search_path='' as $$
declare listing ckq_antique_private.resale_lots%rowtype;
begin
  if new.settled_at is not null or to_jsonb(old)->>'cancelled_at' is not null
    or to_jsonb(new)->>'cancelled_at' is null then return new; end if;
  select * into listing from ckq_antique_private.resale_lots where lot_id=new.lot_id;
  if not found then return new; end if;
  update ckq_antique_private.owned_items
    set escrow_lot_id=null
    where item_id=listing.item_id and owner_account_id=listing.seller_account_id and escrow_lot_id=new.lot_id;
  if not found then raise exception 'cancelled antique escrow invariant violated'; end if;
  return new;
end;
$$;
revoke all on function ckq_antique_private.release_cancelled_resale() from public,anon,authenticated,service_role;
create trigger ckq_antique_release_cancelled_resale
after update of published on ckq_antique_private.lots for each row
when (old.published and not new.published)
execute function ckq_antique_private.release_cancelled_resale();
