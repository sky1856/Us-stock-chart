-- Close only already published, expired auctions. Every debit was handled on bid.
-- No lots are seeded and no currency balances are changed at settlement.
create index if not exists ckq_antique_unsettled_end_idx
  on ckq_antique_private.lots (ends_at,lot_id)
  where published and settled_at is null;

create function ckq_antique_private.settle_due()
returns integer language plpgsql security definer set search_path='' as $$
declare
  auction_id uuid;
  outcome jsonb;
  changed integer := 0;
begin
  for auction_id in
    select lot_id from ckq_antique_private.lots
    where published and settled_at is null and ends_at<=statement_timestamp()
    order by ends_at,lot_id
    limit 30
    for update skip locked
  loop
    outcome := public.ckq_antique_settle_game_money(auction_id);
    if outcome->>'status' in ('awarded','no_sale') then
      changed := changed+1;
    end if;
  end loop;
  return changed;
end;
$$;
revoke all on function ckq_antique_private.settle_due() from public,anon,authenticated,service_role;
