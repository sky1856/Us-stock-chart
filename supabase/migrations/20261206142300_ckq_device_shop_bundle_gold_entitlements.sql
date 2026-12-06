begin;
create table ckq_game_round_private.device_shop_bundle_receipts(account_id uuid not null references ckq_replay_private.accounts(id) on delete cascade,bundle_sku text not null,charged_cents bigint not null check(charged_cents>0),granted_skus text[] not null check(cardinality(granted_skus)>0),bought_at timestamptz not null default statement_timestamp(),primary key(account_id,bundle_sku));
alter table ckq_game_round_private.device_shop_bundle_receipts enable row level security;
revoke all on table ckq_game_round_private.device_shop_bundle_receipts from public,anon,authenticated,service_role;
create function ckq_game_round_private.device_shop_owned(p_aid uuid) returns jsonb language sql stable security invoker set search_path='' as $$select coalesce(jsonb_agg(sku order by sku),'[]'::jsonb) from (select sku from ckq_game_round_private.device_shop_items where account_id=p_aid union select unnest(granted_skus) from ckq_game_round_private.device_shop_bundle_receipts where account_id=p_aid) as own$$;
revoke all on function ckq_game_round_private.device_shop_owned(uuid) from public,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.ckq_device_shop(p_device_hash text, p_character_id uuid, p_sku text DEFAULT NULL::text, p_shown_cents bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare aid uuid; balance bigint; owned jsonb; price bigint; outcome text:='ready';
begin
 select game_account_id into aid from ckq_game_round_private.device_guest_wallets where device_hash=p_device_hash and character_id=p_character_id;
 if not found then return jsonb_build_object('status','unavailable'); end if;
 if p_sku is null then
  select game_cents into strict balance from ckq_replay_private.accounts where id=aid for share;
 else
  select sku_price into price from (values ('g_1',5500),('g_2',7200),('fashion_beige',36000),('fashion_tux',54000),('fashion_burgundy',68000),('fashion_silver',90000),('fashion_gold',110000),('acc_glasses',14000),('acc_sun',14000),('acc_goldrim',23000),('acc_headset',36000),('acc_aviator',40000),('acc_tiara',54000),('acc_crown',68000)) as catalog(sku,sku_price) where sku=p_sku;
  if price is null then return jsonb_build_object('status','not_sold'); end if;
  if price is distinct from p_shown_cents then return jsonb_build_object('status','price_changed'); end if;
  select game_cents into strict balance from ckq_replay_private.accounts where id=aid for update;
  if exists(select 1 from ckq_game_round_private.device_shop_items where account_id=aid and sku=p_sku) or exists(select 1 from ckq_game_round_private.device_shop_bundle_receipts where account_id=aid and p_sku=any(granted_skus)) then outcome:='owned';
  elsif balance<price then outcome:='insufficient';
  else
   insert into ckq_game_round_private.device_shop_items(account_id,sku,price_cents) values(aid,p_sku,price);
   update ckq_replay_private.accounts set game_cents=game_cents-price where id=aid returning game_cents into strict balance;
   outcome:='purchased';
  end if;
 end if;
 owned:=ckq_game_round_private.device_shop_owned(aid);
 return jsonb_build_object('status',outcome,'character_id',p_character_id,'game_cents',balance,'owned',owned,'price_cents',price);
end; $function$;


create function public.ckq_device_shop_bundle(p_device_hash text,p_character_id uuid,p_sku text,p_shown_cents bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare aid uuid; balance bigint; owned jsonb; missing text[]; requireds text[]; price bigint; bundle_price bigint; outcome text:='ready';
begin
 select game_account_id into aid from ckq_game_round_private.device_guest_wallets where device_hash=p_device_hash and character_id=p_character_id;
 if not found then return jsonb_build_object('status','unavailable'); end if;
 select cost,components into bundle_price,requireds from (values ('set_trench',40000,array['fashion_beige','acc_sun']),('set_gala',61000,array['fashion_tux','acc_goldrim']),('set_pilot',32000,array['acc_aviator']),('set_quant',100000,array['fashion_silver','acc_headset']),('set_noble',115000,array['fashion_silver','acc_tiara']),('set_emperor',170000,array['fashion_gold','acc_crown','acc_headset'])) as catalog(sku,cost,components) where sku=p_sku;
 if not found then return jsonb_build_object('status','not_sold');end if;
 if p_shown_cents is null then select game_cents into strict balance from ckq_replay_private.accounts where id=aid for share;
 else select game_cents into strict balance from ckq_replay_private.accounts where id=aid for update;end if;
 owned:=ckq_game_round_private.device_shop_owned(aid);
 select coalesce(array_agg(sku order by sku),'{}') into missing from unnest(requireds) as r(sku) where not (owned ? sku);
 if cardinality(missing)=0 then outcome:='owned';price:=0;
 elsif cardinality(missing)<cardinality(requireds) then outcome:='partial_owned';
 else
  price:=bundle_price;
  if p_shown_cents is not null then
   if p_shown_cents is distinct from price then outcome:='price_changed';
   elsif balance<price then outcome:='insufficient';
   else
    insert into ckq_game_round_private.device_shop_bundle_receipts(account_id,bundle_sku,charged_cents,granted_skus) values(aid,p_sku,price,missing);
    update ckq_replay_private.accounts set game_cents=game_cents-price where id=aid returning game_cents into strict balance;
    owned:=owned||to_jsonb(missing);outcome:='purchased';
   end if;
  end if;
 end if;
 return jsonb_build_object('status',outcome,'character_id',p_character_id,'game_cents',balance,'owned',owned,'missing_skus',to_jsonb(missing),'price_cents',price);
end; $$;
revoke all on function public.ckq_device_shop_bundle(text,uuid,text,bigint) from public,anon,authenticated,service_role;
grant execute on function public.ckq_device_shop_bundle(text,uuid,text,bigint) to service_role;
commit;