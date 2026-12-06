-- Independent scanner paper-investment ledger.
-- actor_id is a verified character ID, not a display name or browser slot.
-- Do not seed, import, transfer, or expose balances in this migration.
create table if not exists ckq_room_paper_private.settlement_wallets (
  actor_id uuid primary key,
  cash_cents bigint not null check (cash_cents between 0 and 9007199254740991),
  realized_cents bigint not null default 0 check (realized_cents between -9007199254740991 and 9007199254740991)
);
alter table ckq_room_paper_private.settlement_wallets enable row level security;
revoke all on table ckq_room_paper_private.settlement_wallets from public, anon, authenticated, service_role;
comment on table ckq_room_paper_private.settlement_wallets is
  'Scanner paper balances only; provision by verified character ID and never debit the game-money ledger.';
