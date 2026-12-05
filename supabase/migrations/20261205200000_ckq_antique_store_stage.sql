begin;
create table ckq_antique_private.store_items(
 key text primary key,title text not null,rarity text not null check(rarity in('common','uncommon','rare')),
 price_cents bigint not null check(price_cents between 1 and 1000000000000),
 charm integer not null check(charm between 0 and 7)
);
insert into ckq_antique_private.store_items values
 ('old-postcard','초대 사옥 기념엽서','common',18000,1),
 ('brass-compass','황동 나침반','uncommon',56000,2),
 ('silver-inkwell','은제 잉크병','rare',138000,4);
create table ckq_antique_private.store_charm_snapshots(
 wallet_id uuid primary key references ckq_game_funding_private.wallets,
 -- Trusted game profile only; excludes the cabinet which is added server-side.
 base_charm integer not null check(base_charm between 0 and 100),
 verified_at timestamptz not null
);
create table ckq_antique_private.store_offer(
 wallet_id uuid not null references ckq_game_funding_private.wallets,
 day_kst date not null, key text not null references ckq_antique_private.store_items,
 offer_id uuid unique not null, price_cents bigint not null check(price_cents>0),
 rare_bps integer not null, purchased boolean not null default false,
 primary key(wallet_id,day_kst)
);
create table ckq_antique_private.store_own(
 wallet_id uuid not null references ckq_game_funding_private.wallets,
 key text not null references ckq_antique_private.store_items,
 purchased_at timestamptz not null, displayed boolean not null default false,
 primary key(wallet_id,key)
);
create unique index ckq_antique_store_one_display on ckq_antique_private.store_own(wallet_id) where displayed;
revoke all on all tables in schema ckq_antique_private from public,anon,authenticated;

create function ckq_antique_private.resolve_wallet(p_actor uuid,p_ai uuid) returns uuid
language sql stable set search_path=pg_catalog as $$
 select id from ckq_game_funding_private.wallets
 where (p_actor is not null and p_ai is null and owner_uid=p_actor and not is_ai)
    or (p_actor is null and p_ai is not null and id=p_ai and is_ai)
$$;
create function ckq_antique_private.store_day(p_wallet uuid,p_reveal boolean) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare ts timestamptz:=clock_timestamp(); d date; chance integer; score integer; rr integer;
 f ckq_antique_private.store_offer%rowtype; it ckq_antique_private.store_items%rowtype;
begin
 if p_wallet is null or p_reveal is null then raise exception 'no_game_wallet';end if;
 perform id from ckq_game_funding_private.wallets where id=p_wallet for update;
 if not found then raise exception 'no_game_wallet';end if;
 ts:=clock_timestamp(); d:=(ts at time zone 'Asia/Seoul')::date;
 select base_charm into score from ckq_antique_private.store_charm_snapshots
   where wallet_id=p_wallet and verified_at between ts-interval '1 day' and ts;
 if score is null then raise exception 'charm_not_verified';end if;
 score:=least(100,score+coalesce((
   select 8 from ckq_antique_private.awards where holder=p_wallet and exhibited and exists(select 1 from ckq_game_funding_private.wallets w where w.id=p_wallet and w.active_company)
   union all select t.charm from ckq_antique_private.store_own o join ckq_antique_private.store_items t on t.key=o.key where o.wallet_id=p_wallet and o.displayed and exists(select 1 from ckq_game_funding_private.wallets w where w.id=p_wallet and w.active_company)
   limit 1),0));
 chance:=500+20*score; -- 5.00% at zero; 25.00% at 100. Non-rare weights: 25% uncommon, remainder common.
 select * into f from ckq_antique_private.store_offer where wallet_id=p_wallet and day_kst=d;
 if f.offer_id is null and p_reveal then
   -- Uniform integer 0..9999, rejection sampling a UUID's first two random bytes.
   loop
     rr:=get_byte(uuid_send(gen_random_uuid()),0)*256+get_byte(uuid_send(gen_random_uuid()),1);
     exit when rr<60000;
   end loop;
   rr:=rr%10000;
   select * into strict it from ckq_antique_private.store_items where rarity=
      (case when rr<chance then 'rare' when rr<chance+2500 then 'uncommon' else 'common' end);
   insert into ckq_antique_private.store_offer(wallet_id,day_kst,key,offer_id,price_cents,rare_bps)
     values(p_wallet,d,it.key,gen_random_uuid(),it.price_cents,chance) returning * into f;
 end if;
 if f.offer_id is null then return jsonb_build_object('charm',score,'rare_bps',chance,'offer',null);end if;
 select * into strict it from ckq_antique_private.store_items where key=f.key;
 return jsonb_build_object('charm',score,'rare_bps',f.rare_bps,'offer',jsonb_build_object(
    'id',f.offer_id,'key',it.key,'title',it.title,'rarity',it.rarity,'game_cents',f.price_cents,'charm',it.charm,
    'owned',exists(select 1 from ckq_antique_private.store_own o where o.wallet_id=p_wallet and o.key=f.key)));
end$$;
create function ckq_antique_private.store_buy(p_wallet uuid,p_offer uuid,p_confirm_price bigint)
returns text language plpgsql security definer set search_path=pg_catalog as $$
declare f ckq_antique_private.store_offer%rowtype; cash bigint;
begin
 if p_wallet is null or p_offer is null or p_confirm_price is null then raise exception 'invalid_purchase';end if;
 select cash_cents into cash from ckq_game_funding_private.wallets where id=p_wallet for update;
 select * into f from ckq_antique_private.store_offer where offer_id=p_offer and wallet_id=p_wallet for update;
 if not found or f.price_cents is distinct from p_confirm_price then raise exception 'offer_unavailable';end if;
 if f.purchased then return 'already_purchased';end if;
 if f.day_kst<>(clock_timestamp() at time zone 'Asia/Seoul')::date then raise exception 'offer_expired';end if;
 if exists(select 1 from ckq_antique_private.store_own where wallet_id=p_wallet and key=f.key) then return 'owned';end if;
 if cash<f.price_cents then raise exception 'insufficient_game_cash';end if;
 update ckq_game_funding_private.wallets set cash_cents=cash_cents-f.price_cents where id=p_wallet;
 insert into ckq_antique_private.store_own values(p_wallet,f.key,clock_timestamp(),false);
 update ckq_antique_private.store_offer set purchased=true where offer_id=f.offer_id;
 return 'purchased';
end$$;
create function public.ckq_game_antique_store(p_reveal boolean)
returns jsonb language sql security definer set search_path=pg_catalog as $$
 select ckq_antique_private.store_day(ckq_antique_private.resolve_wallet(auth.uid(),null),p_reveal)
$$;
create function public.ckq_game_buy_store_antique(p_offer uuid,p_price bigint)
returns text language sql security definer set search_path=pg_catalog as $$
 select ckq_antique_private.store_buy(ckq_antique_private.resolve_wallet(auth.uid(),null),p_offer,p_price)
$$;
create function public.ckq_game_ai_antique_store(p_wallet uuid,p_reveal boolean)
returns jsonb language sql security definer set search_path=pg_catalog as $$
 select ckq_antique_private.store_day(ckq_antique_private.resolve_wallet(null,p_wallet),p_reveal)
$$;
create function public.ckq_game_ai_buy_store_antique(p_wallet uuid,p_offer uuid,p_price bigint)
returns text language sql security definer set search_path=pg_catalog as $$
 select ckq_antique_private.store_buy(ckq_antique_private.resolve_wallet(null,p_wallet),p_offer,p_price)
$$;
create function public.ckq_game_own_store_antique()
returns table(key text,title text,exhibited boolean,charm integer)
language sql stable security definer set search_path=pg_catalog as $$
 select t.key,t.title,o.displayed,t.charm from ckq_antique_private.store_own o
 join ckq_antique_private.store_items t on t.key=o.key
 where o.wallet_id=ckq_antique_private.resolve_wallet(auth.uid(),null)
 order by o.displayed desc,o.purchased_at desc
$$;
create function ckq_antique_private.exhibit_store(p_key text,p_show boolean,p_actor uuid,p_ai uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare own uuid:=ckq_antique_private.resolve_wallet(p_actor,p_ai);
begin
 if own is null or p_show is null then return false;end if;
 perform id from ckq_game_funding_private.wallets where id=own and active_company for update;
 if not found or not exists(select 1 from ckq_antique_private.store_own where wallet_id=own and key=p_key) then return false;end if;
 if p_show then
  update ckq_antique_private.awards set exhibited=false where holder=own and exhibited;
  update ckq_antique_private.store_own set displayed=false where wallet_id=own and key<>p_key and displayed;
 end if;
 update ckq_antique_private.store_own set displayed=p_show where wallet_id=own and key=p_key;
 return found;
end$$;
create function public.ckq_game_exhibit_store_antique(p_key text,p_show boolean)
returns boolean language sql security definer set search_path=pg_catalog as $$
 select ckq_antique_private.exhibit_store(p_key,p_show,auth.uid(),null)
$$;
create function public.ckq_game_ai_exhibit_store_antique(p_wallet uuid,p_key text,p_show boolean)
returns boolean language sql security definer set search_path=pg_catalog as $$
 select ckq_antique_private.exhibit_store(p_key,p_show,null,p_wallet)
$$;
revoke all on function ckq_antique_private.exhibit_store(text,boolean,uuid,uuid) from public,anon,authenticated;
revoke all on function public.ckq_game_ai_exhibit_store_antique(uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.ckq_game_ai_exhibit_store_antique(uuid,text,boolean) to service_role;
create or replace function ckq_antique_private.exhibit(p_lot uuid,p_exhibit boolean,p_actor uuid,p_ai_wallet uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare own uuid:=ckq_antique_private.resolve_wallet(p_actor,p_ai_wallet);
begin
 if p_exhibit is null or own is null then return false;end if;
 perform id from ckq_game_funding_private.wallets where id=own and active_company for update;
 if not found or not exists(select 1 from ckq_antique_private.awards where lot_id=p_lot and holder=own) then return false;end if;
 if p_exhibit then
   update ckq_antique_private.store_own set displayed=false where wallet_id=own and displayed;
   update ckq_antique_private.awards set exhibited=false where holder=own and lot_id<>p_lot and exhibited;
 end if;
 update ckq_antique_private.awards set exhibited=p_exhibit where lot_id=p_lot and holder=own;
 return found;
end$$;
revoke all on function ckq_antique_private.resolve_wallet(uuid,uuid),ckq_antique_private.store_day(uuid,boolean),ckq_antique_private.store_buy(uuid,uuid,bigint) from public,anon,authenticated;
revoke all on function public.ckq_game_antique_store(boolean),public.ckq_game_buy_store_antique(uuid,bigint),public.ckq_game_own_store_antique(),public.ckq_game_exhibit_store_antique(text,boolean) from public,anon;
grant execute on function public.ckq_game_antique_store(boolean),public.ckq_game_buy_store_antique(uuid,bigint),public.ckq_game_own_store_antique(),public.ckq_game_exhibit_store_antique(text,boolean) to authenticated;
revoke all on function public.ckq_game_ai_antique_store(uuid,boolean),public.ckq_game_ai_buy_store_antique(uuid,uuid,bigint) from public,anon,authenticated;
grant execute on function public.ckq_game_ai_antique_store(uuid,boolean),public.ckq_game_ai_buy_store_antique(uuid,uuid,bigint) to service_role;
commit;
