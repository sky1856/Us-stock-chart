alter table ckq_antique_private.lots
  add column top_device_id uuid references ckq_game_round_private.device_guest_wallets(character_id),
  drop constraint ckq_auction_consistent_top,
  add constraint ckq_auction_consistent_top check (
    (top_cents=0 and top_character_id is null and top_device_id is null and top_account_id is null) or
    (top_cents>0 and num_nonnulls(top_character_id,top_device_id)=1 and top_account_id is not null)
  );
create table ckq_antique_private.device_receipts (
  lot_id uuid not null references ckq_antique_private.lots(lot_id),
  character_id uuid not null references ckq_game_round_private.device_guest_wallets(character_id),
  request_id uuid not null,
  amount_cents bigint not null check(amount_cents between 1 and 1000000000000),
  primary key(lot_id,character_id,request_id)
);
create table ckq_antique_private.device_awards (
  lot_id uuid primary key references ckq_antique_private.lots(lot_id),
  character_id uuid not null references ckq_game_round_private.device_guest_wallets(character_id),
  paid_cents bigint not null check(paid_cents between 1 and 1000000000000),
  awarded_at timestamptz not null default statement_timestamp()
);
alter table ckq_antique_private.device_receipts enable row level security;
alter table ckq_antique_private.device_awards enable row level security;
revoke all on ckq_antique_private.device_receipts,ckq_antique_private.device_awards from public,anon,authenticated,service_role;
create function ckq_antique_private.bid_core(g uuid,p_character uuid,p_lot uuid,p_request uuid,p_amount bigint,device boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare l ckq_antique_private.lots%rowtype; previous bigint; payment bigint; bal bigint; refund_balance bigint;
begin
 if p_request is null or p_amount is null or p_amount not between 1 and 1000000000000 then return null; end if;
 select * into l from ckq_antique_private.lots where lot_id=p_lot for update;
 if not found then return null; end if;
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
revoke all on function ckq_antique_private.bid_core(uuid,uuid,uuid,uuid,bigint,boolean)
from public,anon,authenticated,service_role;

create or replace function public.ckq_antique_bid_game_money(p_owner uuid,p_character uuid,p_lot uuid,p_request uuid,p_amount bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g uuid;
begin
 select b.game_account_id into g from ckq_game_round_private.wallet_bindings b
 join ckq_room_paper_private.character_bindings c on c.character_id=b.character_id
 where c.owner_id=p_owner and c.character_id=p_character for share of b,c;
 if not found then return null; end if;
 return ckq_antique_private.bid_core(g,p_character,p_lot,p_request,p_amount,false);
end;
$$;

create function public.ckq_antique_device_bid(p_device_hash text,p_character uuid,p_lot uuid,p_request uuid,p_amount bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g uuid;
begin
 select game_account_id into g from ckq_game_round_private.device_guest_wallets
 where device_hash=p_device_hash and character_id=p_character for share;
 if not found then return null; end if;
 return ckq_antique_private.bid_core(g,p_character,p_lot,p_request,p_amount,true);
end;
$$;
revoke all on function public.ckq_antique_device_bid(text,uuid,uuid,uuid,bigint) from public,anon,authenticated,service_role;
grant execute on function public.ckq_antique_device_bid(text,uuid,uuid,uuid,bigint) to service_role;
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
 if l.top_device_id is not null then
   insert into ckq_antique_private.device_awards(lot_id,character_id,paid_cents) values(p_lot,l.top_device_id,l.top_cents);
 elsif l.top_cents>0 then
   insert into ckq_antique_private.awards(lot_id,character_id,paid_cents) values(p_lot,l.top_character_id,l.top_cents);
 end if;
 update ckq_antique_private.lots set settled_at=clock_timestamp() where lot_id=p_lot;
 return jsonb_build_object('status',case when l.top_cents>0 then 'awarded' else 'no_sale' end);
end;
$$;
-- Lists only published, unexpired lots. The database determines current time.
create function public.ckq_antique_device_catalog(p_device_hash text default null,p_character uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 a uuid; bal bigint; now_at timestamptz := statement_timestamp();
begin
 if p_device_hash is not null and p_character is not null then
   select g.game_account_id,x.game_cents into a,bal
   from ckq_game_round_private.device_guest_wallets g
   join ckq_replay_private.accounts x on x.id=g.game_account_id
   where g.device_hash=p_device_hash and g.character_id=p_character;
 end if;
 return jsonb_build_object('status','catalog','game_cents',bal,'server_time',now_at,'lots',
    coalesce((select jsonb_agg(lot_row order by starts_at,lot_id)
      from (select l.lot_id,l.item_key,l.starts_at,l.ends_at,l.top_cents,
          case when now_at<l.starts_at then 'scheduled' else 'open' end as state,
          case when l.top_cents=0 then l.opening_cents else l.top_cents+l.increment_cents end as minimum_cents,
          coalesce(l.top_account_id=a,false) as leading
        from ckq_antique_private.lots l
        where l.published and l.settled_at is null and l.ends_at>now_at
        order by l.starts_at,l.lot_id limit 30) lot_row),'[]'::jsonb),
    'my_awards',
    coalesce((select jsonb_agg(award_row order by awarded_at desc,lot_id)
      from (select aw.lot_id,aw.paid_cents,aw.awarded_at,l.item_key
        from ckq_antique_private.device_awards aw
        join ckq_antique_private.lots l on l.lot_id=aw.lot_id
        where a is not null and aw.character_id=p_character
        order by aw.awarded_at desc,aw.lot_id limit 50) award_row),'[]'::jsonb));
end;
$$;
revoke all on function public.ckq_antique_device_catalog(text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ckq_antique_device_catalog(text,uuid) to service_role;
