-- Isolated proof only. No production wallet links, item snapshots, or exchange rates are seeded.
create table ckq_room_paper_private.usd_item_reward_accounts (
  actor_id uuid primary key references ckq_room_paper_private.settlement_wallets(actor_id),
  game_account_id uuid not null unique references ckq_replay_private.accounts(id),
  unique(actor_id,game_account_id)
);
create table ckq_room_paper_private.usd_item_reward_snapshots (
  proposal_id uuid primary key references ckq_room_paper_private.usd_advice_proposals(id),
  actor_id uuid not null,
  game_account_id uuid not null,
  item_rule_version text not null check(length(item_rule_version) between 1 and 80),
  bonus_bps int not null check(bonus_bps between 1 and 10000),
  gold_cents_per_usd int not null check(gold_cents_per_usd between 1 and 100000),
  saved_at timestamptz not null default clock_timestamp(),
  foreign key(actor_id,game_account_id) references ckq_room_paper_private.usd_item_reward_accounts(actor_id,game_account_id)
);
create table ckq_room_paper_private.usd_item_gold_receipts (
  fill_id uuid primary key references ckq_room_paper_private.usd_advice_fills(fill_id),
  game_account_id uuid not null references ckq_replay_private.accounts(id),
  paid_gold_cents bigint not null check(paid_gold_cents>0),
  item_rule_version text not null
);
alter table ckq_room_paper_private.usd_item_reward_accounts enable row level security;
alter table ckq_room_paper_private.usd_item_reward_snapshots enable row level security;
alter table ckq_room_paper_private.usd_item_gold_receipts enable row level security;
revoke all on ckq_room_paper_private.usd_item_reward_accounts,ckq_room_paper_private.usd_item_reward_snapshots,
  ckq_room_paper_private.usd_item_gold_receipts from public,anon,authenticated,service_role;

create function ckq_room_paper_private.apply_usd_item_gold()
returns trigger language plpgsql security definer set search_path='' as $$
declare effect ckq_room_paper_private.usd_item_reward_snapshots%rowtype; amount numeric; bal bigint;
begin
  if new.side<>'sell' or new.realized_cents<=0 then return new; end if;
  select * into effect from ckq_room_paper_private.usd_item_reward_snapshots s
    where s.proposal_id=new.proposal_id and s.actor_id=new.actor_id and s.saved_at<=new.filled_at;
  if not found then return new; end if;
  amount:=floor(new.realized_cents::numeric*effect.bonus_bps*effect.gold_cents_per_usd/1000000);
  if amount<=0 then return new; end if;
  select game_cents into strict bal from ckq_replay_private.accounts where id=effect.game_account_id for update;
  if bal::numeric+amount>9223372036854775807 then raise exception 'G reward exceeds ledger range'; end if;
  insert into ckq_room_paper_private.usd_item_gold_receipts(fill_id,game_account_id,paid_gold_cents,item_rule_version)
    values(new.fill_id,effect.game_account_id,amount::bigint,effect.item_rule_version) on conflict do nothing;
  if found then update ckq_replay_private.accounts set game_cents=game_cents+amount::bigint where id=effect.game_account_id; end if;
  return new;
end;
$$;
revoke all on function ckq_room_paper_private.apply_usd_item_gold() from public,anon,authenticated,service_role;
create trigger usd_sale_item_gold after insert on ckq_room_paper_private.usd_advice_fills
  for each row execute function ckq_room_paper_private.apply_usd_item_gold();
