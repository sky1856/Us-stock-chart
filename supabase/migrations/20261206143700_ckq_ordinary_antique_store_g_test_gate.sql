-- Ordinary antique storefront. Design catalog seeds are TEST ONLY; no wallets, awards or balance changes.
begin;
create schema ckq_antique_store_private;
revoke all on schema ckq_antique_store_private from public,anon,authenticated,service_role;
create table ckq_antique_store_private.catalog(
 sku text primary key check(sku ~ '^[a-z][a-z0-9-]{2,47}$'),
 title text not null check(char_length(btrim(title)) between 1 and 90),
 price_cents bigint not null check(price_cents between 1 and 1000000000000),
 revision uuid not null default gen_random_uuid(),
 release_state text not null default 'test' check(release_state in('test','disabled','live')),
 approved_at timestamptz,
 check(release_state <> 'live' or approved_at is not null)
);
insert into ckq_antique_store_private.catalog(sku,title,price_cents) values
 ('old-postcard','초대 사옥 기념엽서',9000),('brass-compass','황동 나침반',24000),('silver-inkwell','은제 잉크병',65000);
create table ckq_antique_store_private.daily_offers(
 account_id uuid not null references ckq_replay_private.accounts(id),
 day_kst date not null,
 roll smallint not null check(roll between 1 and 3),
 offer_id uuid not null unique,
 sku text not null references ckq_antique_store_private.catalog(sku),
 revision uuid not null,
 offered_cents bigint not null check(offered_cents between 1 and 1000000000000),
 primary key(account_id,day_kst)
);
create table ckq_antique_store_private.receipts(
 account_id uuid not null references ckq_replay_private.accounts(id),
 request_id uuid not null,
 sku text not null references ckq_antique_store_private.catalog(sku),
 title text not null,
 day_kst date not null,
 offer_id uuid not null,
 item_id uuid not null unique references ckq_antique_private.owned_items(item_id),
 charged_cents bigint not null check(charged_cents between 1 and 1000000000000),
 purchased_at timestamptz not null default statement_timestamp(),
 primary key(account_id,request_id), unique(account_id,day_kst)
);
create table ckq_antique_store_private.reroll_receipts(
 account_id uuid not null references ckq_replay_private.accounts(id),
 request_id uuid not null,
 previous_offer uuid not null,
 charged_cents bigint not null check(charged_cents in (2000,3500)),
 result jsonb not null,
 primary key(account_id,request_id)
);
alter table ckq_antique_store_private.catalog enable row level security;
alter table ckq_antique_store_private.receipts enable row level security;
alter table ckq_antique_store_private.daily_offers enable row level security;
alter table ckq_antique_store_private.reroll_receipts enable row level security;
revoke all on all tables in schema ckq_antique_store_private from public,anon,authenticated,service_role;

-- Back-office editing only: a test editor cannot publish or replace a live row.
-- Legal promotion requires a separately reviewed, explicit DB migration; no release RPC exists.
create function public.ckq_antique_store_stage_catalog(p_sku text,p_title text,p_price bigint)
returns text language plpgsql security definer set search_path='' as $$
begin
 if p_sku is null or p_sku !~ '^[a-z][a-z0-9-]{2,47}$' or coalesce(char_length(btrim(p_title)),0) not between 1 and 90
 or p_price is null or p_price not between 1 and 1000000000000 then return 'invalid_input';end if;
 insert into ckq_antique_store_private.catalog as c(sku,title,price_cents) values (p_sku,btrim(p_title),p_price)
 on conflict(sku) do update set title=excluded.title,price_cents=excluded.price_cents,revision=gen_random_uuid(),approved_at=null
 where c.release_state='test';
 if found then return 'test_only';else return 'not_editable';end if;
end;$$;
revoke all on function public.ckq_antique_store_stage_catalog(text,text,bigint) from public,anon,authenticated,service_role;
grant execute on function public.ckq_antique_store_stage_catalog(text,text,bigint) to service_role;

-- Inventory uses canonical current ownership; reveal, reroll and buy require published pricing.
create function public.ckq_antique_store_device(p_device_hash text,p_character_id uuid,p_action text,p_sku text default null,p_revision uuid default null,p_shown_cents bigint default null,p_request uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare account uuid; balance bigint; item ckq_antique_store_private.catalog%rowtype;
 old ckq_antique_store_private.receipts%rowtype; owned jsonb;
 offer ckq_antique_store_private.daily_offers%rowtype; kst date; sampled integer; keybytes bytea; picked text; n integer;
 rr ckq_antique_store_private.reroll_receipts%rowtype; prev_offer uuid; fee bigint; new_item uuid; quote jsonb;
begin
 if p_device_hash is null or p_device_hash !~ '^[a-f0-9]{64}$' or p_character_id is null
 or p_action is null or p_action not in ('inventory','reveal','buy','reroll')
 or (p_action='buy' and (p_sku is null or p_sku !~ '^[a-z][a-z0-9-]{2,47}$'))
 or (p_action in ('buy','reroll') and (p_revision is null or p_shown_cents is null or p_shown_cents not between 1 and 1000000000000 or p_request is null))
 then return jsonb_build_object('status','invalid_input');end if;
 select game_account_id into account from ckq_game_round_private.device_guest_wallets where device_hash=p_device_hash and character_id=p_character_id for share;
 if account is null then return jsonb_build_object('status','unavailable');end if;
 if p_action in ('reveal','buy','reroll') then
  select game_cents into balance from ckq_replay_private.accounts where id=account for update;
 else
  select game_cents into balance from ckq_replay_private.accounts where id=account for share;
 end if;
 if not found then return jsonb_build_object('status','unavailable');end if;
 if p_action='inventory' then
  select coalesce(jsonb_agg(jsonb_build_object('item_id',i.item_id,'sku',i.item_key,'title',c.title,
   'exhibited',i.exhibited_company_id is not null,'listed_lot_id',i.escrow_lot_id) order by i.item_key,i.item_id),'[]'::jsonb)
    into owned from ckq_antique_private.owned_items i
    join ckq_antique_store_private.catalog c on c.sku=i.item_key where i.owner_account_id=account;
  return jsonb_build_object('status','ready','game_cents',balance,'owned',owned);
 end if;
 if p_action='buy' then
  select * into old from ckq_antique_store_private.receipts r where r.account_id=account and r.request_id=p_request;
  if found then
   if old.sku is distinct from p_sku or old.offer_id is distinct from p_revision or old.charged_cents is distinct from p_shown_cents
    then return jsonb_build_object('status','request_conflict');end if;
   return jsonb_build_object('status','purchased','sku',old.sku,'title',old.title,'item_id',old.item_id,'charged_cents',old.charged_cents,'game_cents',balance,'replayed',true);
  end if;
 end if;
 if p_action='buy' and exists(select 1 from ckq_antique_store_private.reroll_receipts r where r.account_id=account and r.request_id=p_request)
  then return jsonb_build_object('status','request_conflict');end if;
 if p_action='reroll' then
  select * into rr from ckq_antique_store_private.reroll_receipts r where r.account_id=account and r.request_id=p_request;
  if found then
   if rr.previous_offer is distinct from p_revision or rr.charged_cents is distinct from p_shown_cents
    then return jsonb_build_object('status','request_conflict');end if;
   return rr.result || jsonb_build_object('replayed',true,'game_cents',balance);
  end if;
  if exists(select 1 from ckq_antique_store_private.receipts r where r.account_id=account and r.request_id=p_request)
   then return jsonb_build_object('status','request_conflict');end if;
 end if;
 kst := (clock_timestamp() at time zone 'Asia/Seoul')::date;
 if exists(select 1 from ckq_antique_store_private.receipts p where p.account_id=account and p.day_kst=kst)
  then return jsonb_build_object('status','daily_done');end if;
 select * into offer from ckq_antique_store_private.daily_offers f where f.account_id=account and f.day_kst=kst;
 if offer.offer_id is null and p_action<>'reveal' then return jsonb_build_object('status','not_sold');end if;
 if p_action='reroll' then
  if offer.offer_id is distinct from p_revision then return jsonb_build_object('status','stale_offer');end if;
  if offer.roll>=3 then return jsonb_build_object('status','reroll_limit');end if;
  fee:=case when offer.roll=1 then 2000 else 3500 end;
  if fee is distinct from p_shown_cents then return jsonb_build_object('status','price_changed');end if;
  if balance<fee then return jsonb_build_object('status','insufficient');end if;
  prev_offer:=offer.offer_id;
 end if;
 if offer.offer_id is null or p_action='reroll' then
  -- Lock three eligible items in stable order. Never silently alter published odds.
  perform 1 from ckq_antique_store_private.catalog c
   where c.sku in ('old-postcard','brass-compass','silver-inkwell') and c.release_state='live' and c.approved_at<=clock_timestamp()
   order by c.sku for share;
  get diagnostics n = row_count;
  if n<>3 then return jsonb_build_object('status','not_sold');end if;
  loop
   keybytes:=uuid_send(gen_random_uuid());
   sampled:=get_byte(keybytes,0)*65536+get_byte(keybytes,1)*256+get_byte(keybytes,2);
   exit when sampled<16770000;
  end loop;
  sampled:=sampled%10000;
  picked:=case when sampled<7000 then 'old-postcard' when sampled<9500 then 'brass-compass' else 'silver-inkwell' end;
  select * into strict item from ckq_antique_store_private.catalog c where c.sku=picked;
  insert into ckq_antique_store_private.daily_offers as f(account_id,day_kst,roll,offer_id,sku,revision,offered_cents)
   values(account,kst,coalesce(offer.roll+1,1),gen_random_uuid(),item.sku,item.revision,item.price_cents)
   on conflict(account_id,day_kst) do update set roll=excluded.roll,offer_id=excluded.offer_id,sku=excluded.sku,revision=excluded.revision,offered_cents=excluded.offered_cents
   returning * into offer;
 end if;
 if p_action='buy' and (offer.offer_id is distinct from p_revision or offer.sku<>p_sku)
  then return jsonb_build_object('status','stale_offer');end if;
 select * into item from ckq_antique_store_private.catalog c where c.sku=offer.sku and c.release_state='live' and c.approved_at<=clock_timestamp() for share;
 if not found then return jsonb_build_object('status','not_sold');end if;
 if item.revision is distinct from offer.revision or item.price_cents is distinct from offer.offered_cents
  then return jsonb_build_object('status','price_changed');end if;
 if p_action in ('reveal','reroll') then
  quote:=jsonb_build_object('status','quote','sku',item.sku,'title',item.title,'shown_cents',item.price_cents,'offer_id',offer.offer_id,'day_kst',kst,'roll',offer.roll,
   'next_reroll_fee_cents',case when offer.roll=1 then 2000 when offer.roll=2 then 3500 else null end,
   'odds_bps',jsonb_build_object('common',7000,'uncommon',2500,'rare',500),'game_cents',balance);
  if p_action='reroll' then
   update ckq_replay_private.accounts set game_cents=game_cents-fee where id=account returning game_cents into strict balance;
   quote:=quote || jsonb_build_object('game_cents',balance,'reroll_fee_cents',fee,'replayed',false);
   insert into ckq_antique_store_private.reroll_receipts(account_id,request_id,previous_offer,charged_cents,result)
    values(account,p_request,prev_offer,fee,quote);
  end if;
  return quote;
 end if;
 if item.price_cents is distinct from p_shown_cents then return jsonb_build_object('status','price_changed');end if;
 if balance<item.price_cents then return jsonb_build_object('status','insufficient');end if;
 insert into ckq_antique_private.owned_items(item_key,owner_account_id) values(item.sku,account) returning item_id into new_item;
 insert into ckq_antique_store_private.receipts(account_id,request_id,sku,title,day_kst,offer_id,item_id,charged_cents)
 values(account,p_request,item.sku,item.title,kst,offer.offer_id,new_item,item.price_cents);
 update ckq_replay_private.accounts set game_cents=game_cents-item.price_cents where id=account returning game_cents into strict balance;
 return jsonb_build_object('status','purchased','sku',item.sku,'title',item.title,'item_id',new_item,'charged_cents',item.price_cents,'game_cents',balance,'replayed',false);
end;$$;
revoke all on function public.ckq_antique_store_device(text,uuid,text,text,uuid,bigint,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ckq_antique_store_device(text,uuid,text,text,uuid,bigint,uuid) to service_role;
commit;
