-- New-character starting capital belongs to the virtual stock wallet only.
-- No game-money top-up, transfer, or changes to any previously created wallet.
create table ckq_room_paper_private.device_investment_wallets (
  character_id uuid primary key references ckq_game_round_private.device_guest_wallets(character_id) on delete cascade,
  cash_cents bigint not null check(cash_cents>=0),
  realized_cents bigint not null default 0
);
alter table ckq_room_paper_private.device_investment_wallets enable row level security;
revoke all on table ckq_room_paper_private.device_investment_wallets from public,anon,authenticated,service_role;

create function ckq_room_paper_private.init_device_investment_wallet()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into ckq_room_paper_private.device_investment_wallets(character_id,cash_cents) values(new.character_id,1000000);
  return new;
end;
$$;
create function ckq_room_paper_private.init_verified_investment_wallet()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into ckq_room_paper_private.settlement_wallets(actor_id,cash_cents,realized_cents)
    values(new.character_id,1000000,0) on conflict(actor_id) do nothing;
  return new;
end;
$$;
revoke all on function ckq_room_paper_private.init_device_investment_wallet(),ckq_room_paper_private.init_verified_investment_wallet()
  from public,anon,authenticated,service_role;
create trigger ckq_device_stock_seed after insert on ckq_game_round_private.device_guest_wallets
  for each row execute function ckq_room_paper_private.init_device_investment_wallet();
create trigger ckq_verified_stock_seed after insert on ckq_game_round_private.character_creation_requests
  for each row execute function ckq_room_paper_private.init_verified_investment_wallet();

-- Preserve the old RPC while allowing the trusted guest endpoint to read both
-- ledgers under the same device proof. Existing guests are not backfilled.
create function public.ckq_device_guest_balances(p_device_hash text,p_create_name text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; stock_cash bigint;
begin
  result:=public.ckq_device_guest_wallet(p_device_hash,p_create_name);
  if result->>'status' <> 'linked' then return result; end if;
  select i.cash_cents into stock_cash
  from ckq_room_paper_private.device_investment_wallets i
  join ckq_game_round_private.device_guest_wallets g using(character_id)
  where g.device_hash=p_device_hash and g.character_id=(result->>'character_id')::uuid;
  return result || jsonb_build_object('investment_cash_cents',stock_cash);
end;
$$;
revoke all on function public.ckq_device_guest_balances(text,text) from public,anon,authenticated,service_role;
grant execute on function public.ckq_device_guest_balances(text,text) to service_role;
