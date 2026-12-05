-- Private USD-only paper wallet for prospective scanner-room orders.
-- No import, ranking writes, real-money connections or hq_wallets dependency.
create table if not exists ckq_room_paper_private.settlement_wallets (
  actor_id uuid primary key,
  cash_cents bigint not null default 1000000 check(cash_cents >= 0),
  realized_cents bigint not null default 0
);
create table if not exists ckq_room_paper_private.settlement_positions (
  actor_id uuid not null references ckq_room_paper_private.settlement_wallets(actor_id),
  ticker text not null,
  units_4dp bigint not null check (units_4dp > 0),
  basis_cents bigint not null check (basis_cents >= 0),
  primary key(actor_id,ticker)
);
create table if not exists ckq_room_paper_private.settlement_orders (
  actor_id uuid not null references ckq_room_paper_private.settlement_wallets(actor_id),
  request_id uuid not null,
  fill_id uuid not null unique,
  ticker text not null,
  side text not null,
  units_4dp bigint not null,
  publish_public boolean not null,
  recorded_at timestamptz not null default statement_timestamp(),
  receipt jsonb not null,
  primary key(actor_id,request_id)
);
create index if not exists settlement_orders_actor_recorded_idx
  on ckq_room_paper_private.settlement_orders(actor_id,recorded_at desc);

alter table ckq_room_paper_private.settlement_wallets enable row level security;
alter table ckq_room_paper_private.settlement_positions enable row level security;
alter table ckq_room_paper_private.settlement_orders enable row level security;
revoke all on ckq_room_paper_private.settlement_wallets, ckq_room_paper_private.settlement_positions,
  ckq_room_paper_private.settlement_orders from public, anon, authenticated;

create or replace function public.ckq_room_settle_paper_order(
  p_actor uuid,p_request uuid,p_ticker text,p_side text,p_units bigint,p_price numeric,
  p_market_date date,p_source_hash text,p_role text,p_publish boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  old_order ckq_room_paper_private.settlement_orders%rowtype;
  wallet ckq_room_paper_private.settlement_wallets%rowtype;
  posrow ckq_room_paper_private.settlement_positions%rowtype;
  amount bigint;
  disposed bigint;
  gain bigint;
  fill uuid;
  payload jsonb;
  v_receipt jsonb;
begin
  if p_actor is null or p_request is null or p_ticker is null or p_ticker !~ '^[A-Z0-9.-]{1,15}$'
     or p_side is null or p_side not in ('buy','sell') or p_units is null or p_units not between 1 and 10000000000
     or p_price is null or p_price <= 0 or p_price > 10000000 or p_market_date is null
     or p_market_date > (statement_timestamp() at time zone 'UTC')::date
     or p_market_date < (statement_timestamp() at time zone 'UTC')::date - 5
     or p_source_hash is null or p_source_hash !~ '^[a-f0-9]{64}$'
     or p_role is null or p_role not in ('guest','employee') or p_publish is null
  then raise exception 'invalid_order' using errcode='22023';
  end if;
  insert into ckq_room_paper_private.settlement_wallets(actor_id) values(p_actor) on conflict do nothing;
  select * into strict wallet from ckq_room_paper_private.settlement_wallets w where w.actor_id=p_actor for update;
  select * into old_order from ckq_room_paper_private.settlement_orders q where q.actor_id=p_actor and q.request_id=p_request;
  if found then
    if old_order.ticker<>p_ticker or old_order.side<>p_side or old_order.units_4dp<>p_units or old_order.publish_public<>p_publish
    then raise exception 'request_conflict' using errcode='23505'; end if;
    return old_order.receipt;
  end if;
  if (select count(*) from ckq_room_paper_private.settlement_orders q
     where q.actor_id=p_actor and q.recorded_at >= statement_timestamp() - interval '1 hour') >= 30
  then raise exception 'order_limit' using errcode='P0001'; end if;
  amount:=round(p_price*p_units/100)::bigint;
  if amount <= 0 or amount > 10000000000 then raise exception 'invalid_amount' using errcode='22023'; end if;
  select * into posrow from ckq_room_paper_private.settlement_positions s where s.actor_id=p_actor and s.ticker=p_ticker;
  if p_side='buy' then
    if wallet.cash_cents<amount then raise exception 'insufficient_cash' using errcode='P0001'; end if;
    wallet.cash_cents:=wallet.cash_cents-amount;
    insert into ckq_room_paper_private.settlement_positions as existing(actor_id,ticker,units_4dp,basis_cents)
    values(p_actor,p_ticker,p_units,amount) on conflict(actor_id,ticker) do update
      set units_4dp=existing.units_4dp+excluded.units_4dp,
          basis_cents=existing.basis_cents+excluded.basis_cents;
  else
    if not found or posrow.units_4dp<p_units then raise exception 'insufficient_units' using errcode='P0001'; end if;
    if posrow.units_4dp=p_units then
      disposed:=posrow.basis_cents;
      delete from ckq_room_paper_private.settlement_positions s where s.actor_id=p_actor and s.ticker=p_ticker;
    else
      disposed:=floor(posrow.basis_cents::numeric*p_units/posrow.units_4dp)::bigint;
      update ckq_room_paper_private.settlement_positions s
        set units_4dp=posrow.units_4dp-p_units,basis_cents=posrow.basis_cents-disposed
        where s.actor_id=p_actor and s.ticker=p_ticker;
    end if;
    gain:=amount-disposed;
    wallet.cash_cents:=wallet.cash_cents+amount;
    wallet.realized_cents:=wallet.realized_cents+gain;
  end if;
  update ckq_room_paper_private.settlement_wallets w set cash_cents=wallet.cash_cents,
    realized_cents=wallet.realized_cents where w.actor_id=p_actor;
  fill:=gen_random_uuid();
  if p_publish then
    payload:=jsonb_build_object('id',fill,'market_date',p_market_date,'origin','room_paper','mode','room_live',
      'role',p_role,'run_id',null,'source_hash',p_source_hash,'ticker',p_ticker,'side',p_side,
      'currency','USD','price',p_price,'units',p_units::numeric/10000,'fee',0,
      'realized_pnl',gain::numeric/100);
    if not public.ckq_room_record_fill(payload) then raise exception 'board_write_failed'; end if;
  end if;
  v_receipt:=jsonb_build_object('fill_id',fill,'market_date',p_market_date,'ticker',p_ticker,'side',p_side,
    'price',p_price,'units_4dp',p_units,'amount_cents',amount,'realized_cents',gain,
    'cash_cents',wallet.cash_cents,'public_board',p_publish);
  insert into ckq_room_paper_private.settlement_orders(actor_id,request_id,fill_id,ticker,side,units_4dp,publish_public,receipt)
    values(p_actor,p_request,fill,p_ticker,p_side,p_units,p_publish,v_receipt);
  return v_receipt;
end;
$$;
revoke all on function public.ckq_room_settle_paper_order(uuid,uuid,text,text,bigint,numeric,date,text,text,boolean)
  from public,anon,authenticated;
grant execute on function public.ckq_room_settle_paper_order(uuid,uuid,text,text,bigint,numeric,date,text,text,boolean)
  to service_role;
