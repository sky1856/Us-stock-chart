create table ckq_game_round_private.device_shop_items (
 account_id uuid references ckq_replay_private.accounts(id) on delete cascade,
 sku text check (sku in ('g_1','g_2')),
 price_cents bigint not null check ((sku='g_1' and price_cents=5500) or (sku='g_2' and price_cents=7200)),
 bought_at timestamptz not null default statement_timestamp(), primary key(account_id,sku));
alter table ckq_game_round_private.device_shop_items enable row level security;
revoke all on table ckq_game_round_private.device_shop_items from public,anon,authenticated,service_role;
create function public.ckq_device_shop(p_device_hash text,p_character_id uuid,p_sku text default null,p_shown_cents bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare aid uuid; balance bigint; owned jsonb; price bigint; outcome text:='ready';
begin
 select game_account_id into aid from ckq_game_round_private.device_guest_wallets where device_hash=p_device_hash and character_id=p_character_id;
 if not found then return jsonb_build_object('status','unavailable'); end if;
 if p_sku is null then
  select game_cents into strict balance from ckq_replay_private.accounts where id=aid for share;
 else
  price:=case p_sku when 'g_1' then 5500 when 'g_2' then 7200 else null end;
  if price is null then return jsonb_build_object('status','not_sold'); end if;
  if price is distinct from p_shown_cents then return jsonb_build_object('status','price_changed'); end if;
  select game_cents into strict balance from ckq_replay_private.accounts where id=aid for update;
  if exists(select 1 from ckq_game_round_private.device_shop_items where account_id=aid and sku=p_sku) then outcome:='owned';
  elsif balance<price then outcome:='insufficient';
  else
   insert into ckq_game_round_private.device_shop_items(account_id,sku,price_cents) values(aid,p_sku,price);
   update ckq_replay_private.accounts set game_cents=game_cents-price where id=aid returning game_cents into strict balance;
   outcome:='purchased';
  end if;
 end if;
 select coalesce(jsonb_agg(sku order by sku),'[]'::jsonb) into owned from ckq_game_round_private.device_shop_items where account_id=aid;
 return jsonb_build_object('status',outcome,'character_id',p_character_id,'game_cents',balance,'owned',owned,'price_cents',price);
end; $$;
revoke all on function public.ckq_device_shop(text,uuid,text,bigint) from public,anon,authenticated,service_role;
grant execute on function public.ckq_device_shop(text,uuid,text,bigint) to service_role;
