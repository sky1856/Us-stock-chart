begin;
alter table ckq_antique_store_private.catalog add column grade text not null default 'common' check(grade in ('common','uncommon','rare'));
update ckq_antique_store_private.catalog set grade=case sku when 'brass-compass' then 'uncommon' else 'rare' end where sku in ('brass-compass','silver-inkwell');
insert into ckq_antique_store_private.catalog(sku,title,price_cents,grade) values
 ('seal-stamp','봉인 인장',9000,'common'),
 ('brass-bookmark','황동 책갈피',9000,'common'),
 ('wood-card-case','나무 명함함',9000,'common'),
 ('ceramic-desk-tray','도자기 문구 받침',9000,'common'),
 ('linen-guestbook','린넨 방명록',9000,'common'),
 ('brass-paper-clip','황동 서류 집게',9000,'common'),
 ('oak-letter-opener','참나무 편지개봉기',9000,'common'),
 ('vintage-ink-blotter','빈티지 잉크 흡수지',9000,'common'),
 ('retro-key-tag','옛 사옥 열쇠표',9000,'common'),
 ('wooden-coaster','자작나무 컵받침',9000,'common'),
 ('pressed-flower-frame','압화 액자',9000,'common'),
 ('leather-ticket-holder','가죽 승차권 지갑',9000,'common'),
 ('antique-calling-bell','옛날 안내 데스크 종',9000,'common'),
 ('ledger-pencil-box','회계실 나무 필통',9000,'common'),
 ('brass-telescope','황동 단안 망원경',24000,'uncommon'),
 ('ceramic-desk-clock','청화 도자기 탁상시계',24000,'uncommon'),
 ('old-market-map','구시가지 상권 지도',24000,'uncommon'),
 ('walnut-document-box','호두나무 문서함',24000,'uncommon'),
 ('leaded-glass-card-holder','스테인드글라스 카드꽂이',24000,'uncommon'),
 ('leather-visitor-ledger','가죽 표지 방문자 명부',24000,'uncommon'),
 ('engine-turn-lighter-box','기하 무늬 황동 소품함',24000,'uncommon'),
 ('railway-pocket-calendar','철도 회사 포켓 달력',24000,'uncommon'),
 ('enamel-office-sign','법랑 사무실 명패',24000,'uncommon'),
 ('silver-fountain-pen','은제 만년필',65000,'rare'),
 ('art-deco-desk-clock','아르데코 탁상시계',65000,'rare'),
 ('crystal-compass','수정 덮개 나침반',65000,'rare'),
 ('mother-of-pearl-case','자개 문서함',65000,'rare');
create function ckq_antique_store_private.uniform_choice(p_size integer)
returns integer language plpgsql volatile strict set search_path='' as $$
declare keybytes bytea; bits integer;
begin
 if p_size<1 or p_size>10000 then raise exception 'unexpected pool size';end if;
 loop
  keybytes:=uuid_send(gen_random_uuid());
  bits:=get_byte(keybytes,0)*65536+get_byte(keybytes,1)*256+get_byte(keybytes,2);
  exit when bits<16777216-(16777216%p_size);
 end loop;
 return bits%p_size;
end; $$;
revoke all on function ckq_antique_store_private.uniform_choice(integer) from public,anon,authenticated,service_role;
create function public.ckq_antique_store_device_v2(p_device_hash text,p_character_id uuid,p_action text,p_sku text default null,p_revision uuid default null,p_shown_cents bigint default null,p_request uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare account uuid; balance bigint; item ckq_antique_store_private.catalog%rowtype;
 old ckq_antique_store_private.receipts%rowtype; owned jsonb;
 offer ckq_antique_store_private.daily_offers%rowtype; kst date; sampled integer; keybytes bytea; picked text; n integer; common_skus text[]; uncommon_skus text[]; rare_skus text[]; choice_skus text[]; catalog_public jsonb;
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
  select coalesce(jsonb_agg(jsonb_build_object('item_id',i.item_id,'sku',i.item_key,'title',c.title,'grade',c.grade,
   'exhibited',i.exhibited_company_id is not null,'listed_lot_id',i.escrow_lot_id) order by i.item_key,i.item_id),'[]'::jsonb)
    into owned from ckq_antique_private.owned_items i
    join ckq_antique_store_private.catalog c on c.sku=i.item_key where i.owner_account_id=account;
  select coalesce(jsonb_agg(jsonb_build_object('sku',c.sku,'title',c.title,'grade',c.grade,'price_cents',c.price_cents) order by case c.grade when 'common' then 1 when 'uncommon' then 2 else 3 end,c.sku),'[]'::jsonb) into catalog_public
    from ckq_antique_store_private.catalog c where c.release_state='live' and c.approved_at<=clock_timestamp()
    and c.sku in ('old-postcard','seal-stamp','brass-bookmark','wood-card-case','ceramic-desk-tray','linen-guestbook','brass-paper-clip','oak-letter-opener','vintage-ink-blotter','retro-key-tag','wooden-coaster','pressed-flower-frame','leather-ticket-holder','antique-calling-bell','ledger-pencil-box','brass-compass','brass-telescope','ceramic-desk-clock','old-market-map','walnut-document-box','leaded-glass-card-holder','leather-visitor-ledger','engine-turn-lighter-box','railway-pocket-calendar','enamel-office-sign','silver-inkwell','silver-fountain-pen','art-deco-desk-clock','crystal-compass','mother-of-pearl-case');
  return jsonb_build_object('status','ready','game_cents',balance,'owned',owned,'catalog',catalog_public);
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
  -- Lock every eligible item in stable order; only accept original or complete expanded live pools.
  perform 1 from ckq_antique_store_private.catalog c
   where c.sku in ('old-postcard','seal-stamp','brass-bookmark','wood-card-case','ceramic-desk-tray','linen-guestbook','brass-paper-clip','oak-letter-opener','vintage-ink-blotter','retro-key-tag','wooden-coaster','pressed-flower-frame','leather-ticket-holder','antique-calling-bell','ledger-pencil-box','brass-compass','brass-telescope','ceramic-desk-clock','old-market-map','walnut-document-box','leaded-glass-card-holder','leather-visitor-ledger','engine-turn-lighter-box','railway-pocket-calendar','enamel-office-sign','silver-inkwell','silver-fountain-pen','art-deco-desk-clock','crystal-compass','mother-of-pearl-case')
    and c.release_state='live' and c.approved_at<=clock_timestamp()
   order by c.sku for share;
  select array_agg(c.sku order by c.sku) filter(where c.grade='common'),
    array_agg(c.sku order by c.sku) filter(where c.grade='uncommon'),
    array_agg(c.sku order by c.sku) filter(where c.grade='rare')
   into common_skus,uncommon_skus,rare_skus
   from ckq_antique_store_private.catalog c where c.sku in ('old-postcard','seal-stamp','brass-bookmark','wood-card-case','ceramic-desk-tray','linen-guestbook','brass-paper-clip','oak-letter-opener','vintage-ink-blotter','retro-key-tag','wooden-coaster','pressed-flower-frame','leather-ticket-holder','antique-calling-bell','ledger-pencil-box','brass-compass','brass-telescope','ceramic-desk-clock','old-market-map','walnut-document-box','leaded-glass-card-holder','leather-visitor-ledger','engine-turn-lighter-box','railway-pocket-calendar','enamel-office-sign','silver-inkwell','silver-fountain-pen','art-deco-desk-clock','crystal-compass','mother-of-pearl-case')
    and c.release_state='live' and c.approved_at<=clock_timestamp();
  if ((cardinality(common_skus),cardinality(uncommon_skus),cardinality(rare_skus)) in ((1,1,1),(8,4,2),(15,10,5))) is not true
   then return jsonb_build_object('status','not_sold');end if;
  sampled:=ckq_antique_store_private.uniform_choice(10000);
  choice_skus:=case when sampled<7000 then common_skus when sampled<9500 then uncommon_skus else rare_skus end;
  picked:=choice_skus[1+ckq_antique_store_private.uniform_choice(cardinality(choice_skus))];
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
  quote:=jsonb_build_object('status','quote','sku',item.sku,'title',item.title,'grade',item.grade,'shown_cents',item.price_cents,'offer_id',offer.offer_id,'day_kst',kst,'roll',offer.roll,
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
revoke all on function public.ckq_antique_store_device_v2(text,uuid,text,text,uuid,bigint,uuid) from public,anon,authenticated;
grant execute on function public.ckq_antique_store_device_v2(text,uuid,text,text,uuid,bigint,uuid) to service_role;
create or replace function public.ckq_antique_store_device(p_device_hash text,p_character_id uuid,p_action text,p_sku text default null,p_revision uuid default null,p_shown_cents bigint default null,p_request uuid default null)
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
  if exists(select 1 from ckq_antique_store_private.catalog c where c.sku in ('old-postcard','seal-stamp','brass-bookmark','wood-card-case','ceramic-desk-tray','linen-guestbook','brass-paper-clip','oak-letter-opener','vintage-ink-blotter','retro-key-tag','wooden-coaster','pressed-flower-frame','leather-ticket-holder','antique-calling-bell','ledger-pencil-box','brass-compass','brass-telescope','ceramic-desk-clock','old-market-map','walnut-document-box','leaded-glass-card-holder','leather-visitor-ledger','engine-turn-lighter-box','railway-pocket-calendar','enamel-office-sign','silver-inkwell','silver-fountain-pen','art-deco-desk-clock','crystal-compass','mother-of-pearl-case') and c.sku not in ('old-postcard','brass-compass','silver-inkwell') and c.release_state='live' and c.approved_at<=clock_timestamp()) then return jsonb_build_object('status','price_changed');end if;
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
commit;