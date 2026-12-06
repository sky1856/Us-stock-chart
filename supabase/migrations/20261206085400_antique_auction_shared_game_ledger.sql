-- Auction money uses the same canonical game accounts as blind replay.
-- No lots, item awards, balances, or pilot links are created by this migration.
create schema ckq_antique_private;
revoke all on schema ckq_antique_private from public, anon, authenticated, service_role;

create table ckq_antique_private.lots (
  lot_id uuid primary key default gen_random_uuid(),
  item_key text not null check (item_key ~ '^[a-z0-9_-]{1,64}$'),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at>starts_at),
  opening_cents bigint not null check (opening_cents between 1 and 1000000000000),
  increment_cents bigint not null check (increment_cents between 1 and 1000000000000),
  published boolean not null default false,
  top_character_id uuid references ckq_room_paper_private.character_bindings(character_id),
  top_account_id uuid references ckq_replay_private.accounts(id),
  top_cents bigint not null default 0 check (top_cents between 0 and 1000000000000),
  settled_at timestamptz,
  constraint ckq_auction_consistent_top check (
    (top_cents=0 and top_character_id is null and top_account_id is null) or
    (top_cents>0 and top_character_id is not null and top_account_id is not null)
  )
);
create table ckq_antique_private.bid_receipts (
  lot_id uuid not null references ckq_antique_private.lots(lot_id),
  character_id uuid not null references ckq_room_paper_private.character_bindings(character_id),
  request_id uuid not null,
  amount_cents bigint not null check (amount_cents between 1 and 1000000000000),
  primary key(lot_id,character_id,request_id)
);
create table ckq_antique_private.awards (
  lot_id uuid primary key references ckq_antique_private.lots(lot_id),
  character_id uuid not null references ckq_room_paper_private.character_bindings(character_id),
  paid_cents bigint not null check (paid_cents between 1 and 1000000000000),
  awarded_at timestamptz not null default statement_timestamp()
);
alter table ckq_antique_private.lots enable row level security;
alter table ckq_antique_private.bid_receipts enable row level security;
alter table ckq_antique_private.awards enable row level security;
revoke all on all tables in schema ckq_antique_private from public, anon, authenticated, service_role;

-- Only the first-party service may supply an owner that it has authenticated.
create function public.ckq_antique_bid_game_money(p_owner uuid,p_character uuid,p_lot uuid,p_request uuid,p_amount bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g uuid; l ckq_antique_private.lots%rowtype; previous bigint; payment bigint; bal bigint; refund_balance bigint;
begin
 if p_request is null or p_amount is null or p_amount not between 1 and 1000000000000 then return null; end if;
 select b.game_account_id into g from ckq_game_round_private.wallet_bindings b
 join ckq_room_paper_private.character_bindings c on c.character_id=b.character_id
 where c.owner_id=p_owner and c.character_id=p_character for share of b,c;
 if not found then return null; end if;
 select * into l from ckq_antique_private.lots where lot_id=p_lot for update;
 if not found then return null; end if;
 select r.amount_cents into previous from ckq_antique_private.bid_receipts r
   where r.lot_id=p_lot and r.character_id=p_character and r.request_id=p_request;
 if found then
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
 update ckq_antique_private.lots set top_account_id=g,top_character_id=p_character,top_cents=p_amount where lot_id=p_lot;
 insert into ckq_antique_private.bid_receipts values(p_lot,p_character,p_request,p_amount);
 return jsonb_build_object('status','accepted','amount_cents',p_amount);
end;
$$;
create function public.ckq_antique_settle_game_money(p_lot uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare l ckq_antique_private.lots%rowtype;
begin
 select * into l from ckq_antique_private.lots where lot_id=p_lot for update;
 if not found or not l.published then return null; end if;
 if l.settled_at is not null then
   return jsonb_build_object('status',case when l.top_cents>0 then 'awarded' else 'no_sale' end);
 end if;
 if clock_timestamp()<l.ends_at then return jsonb_build_object('status','not_finished'); end if;
 if l.top_cents>0 then
   insert into ckq_antique_private.awards(lot_id,character_id,paid_cents) values(p_lot,l.top_character_id,l.top_cents);
 end if;
 update ckq_antique_private.lots set settled_at=clock_timestamp() where lot_id=p_lot;
 return jsonb_build_object('status',case when l.top_cents>0 then 'awarded' else 'no_sale' end);
end;
$$;
revoke all on function public.ckq_antique_bid_game_money(uuid,uuid,uuid,uuid,bigint), public.ckq_antique_settle_game_money(uuid)
from public, anon, authenticated;
grant execute on function public.ckq_antique_bid_game_money(uuid,uuid,uuid,uuid,bigint), public.ckq_antique_settle_game_money(uuid) to service_role;
