
-- USD simulated adviser orders. Not a broker; not connected to legacy SHOP/G wallet.
-- Populate company/adviser registries and quote snapshots from independently trusted services,
-- not the browser. Empty registries/quote book intentionally fail closed.
create table ckq_room_paper_private.usd_advice_companies (
  company_id uuid primary key,
  actor_id uuid not null unique references ckq_room_paper_private.character_bindings(character_id),
  active boolean not null default false
);
create table ckq_room_paper_private.usd_advice_advisers (
  company_id uuid references ckq_room_paper_private.usd_advice_companies(company_id),
  adviser_id uuid,
  active boolean not null default false,
  primary key(company_id,adviser_id)
);
-- The meeting service must establish this link from its own authoritative card,
-- not from a browser-provided label/UUID. Do not populate from legacy local cards.
create table ckq_room_paper_private.usd_advice_meeting_cards (
  company_id uuid references ckq_room_paper_private.usd_advice_companies(company_id),
  card_id uuid,
  active boolean not null default true,
  primary key(company_id,card_id)
);
create table ckq_room_paper_private.usd_advice_quotes (
  quote_id uuid primary key default gen_random_uuid(),
  source text not null check(source='ckq_stock_snapshot'),
  source_ref text not null check(source_ref ~ '^[0-9a-f]{40}$'),
  ticker text not null check(ticker ~ '^[A-Z][A-Z0-9.-]{0,11}$'),
  price_cents bigint not null check(price_cents between 1 and 100000000),
  observed_at timestamptz not null,
  valid_until timestamptz not null check(valid_until>observed_at and valid_until<=observed_at+interval '30 minutes'),
  unique(source,ticker,observed_at)
);
create index ckq_usd_advice_quotes_ticker on ckq_room_paper_private.usd_advice_quotes(ticker,observed_at desc);
create table ckq_room_paper_private.usd_advice_positions (
  actor_id uuid references ckq_room_paper_private.settlement_wallets(actor_id),
  company_id uuid,
  card_id uuid,
  ticker text,
  quantity integer not null check(quantity between 1 and 10000000),
  basis_cents bigint not null check(basis_cents>0),
  primary key(actor_id,company_id,card_id,ticker),
  foreign key(company_id,card_id) references ckq_room_paper_private.usd_advice_meeting_cards(company_id,card_id)
);
create table ckq_room_paper_private.usd_advice_proposals (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references ckq_room_paper_private.usd_advice_companies(company_id),
  actor_id uuid not null references ckq_room_paper_private.settlement_wallets(actor_id),
  adviser_id uuid not null,
  card_id uuid not null,
  reason_code text not null check(reason_code in ('strategy_entry','risk_limit','stop_loss','target_reached','rebalance','strategy_exit')),
  quote_id uuid not null references ckq_room_paper_private.usd_advice_quotes(quote_id),
  side text not null check(side in ('buy','sell')),
  quantity integer not null check(quantity between 1 and 10000),
  limit_cents bigint not null check(limit_cents between 1 and 100000000),
  max_fee_cents bigint not null check(max_fee_cents between 0 and 1000000000),
  expires_at timestamptz not null,
  approved_by uuid,
  request_id uuid,
  outcome jsonb,
  check((approved_by is null and request_id is null and outcome is null)
     or (approved_by is not null and request_id is not null and outcome is not null)),
  unique(actor_id,request_id),
  foreign key(company_id,adviser_id) references ckq_room_paper_private.usd_advice_advisers(company_id,adviser_id),
  foreign key(company_id,card_id) references ckq_room_paper_private.usd_advice_meeting_cards(company_id,card_id)
);
create table ckq_room_paper_private.usd_advice_fills (
  fill_id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null unique references ckq_room_paper_private.usd_advice_proposals(id),
  quote_id uuid not null references ckq_room_paper_private.usd_advice_quotes(quote_id),
  actor_id uuid not null references ckq_room_paper_private.settlement_wallets(actor_id),
  side text not null check(side in ('buy','sell')),
  quantity integer not null check(quantity between 1 and 10000),
  price_cents bigint not null check(price_cents>0),
  fee_cents bigint not null check(fee_cents>=0),
  released_basis_cents bigint not null default 0 check(released_basis_cents>=0),
  realized_cents bigint not null,
  filled_at timestamptz not null default statement_timestamp()
);
alter table ckq_room_paper_private.usd_advice_companies enable row level security;
alter table ckq_room_paper_private.usd_advice_advisers enable row level security;
alter table ckq_room_paper_private.usd_advice_meeting_cards enable row level security;
alter table ckq_room_paper_private.usd_advice_fills enable row level security;
alter table ckq_room_paper_private.usd_advice_quotes enable row level security;
alter table ckq_room_paper_private.usd_advice_positions enable row level security;
alter table ckq_room_paper_private.usd_advice_proposals enable row level security;
revoke all on table ckq_room_paper_private.usd_advice_companies, ckq_room_paper_private.usd_advice_advisers,
  ckq_room_paper_private.usd_advice_quotes, ckq_room_paper_private.usd_advice_positions,
  ckq_room_paper_private.usd_advice_proposals, ckq_room_paper_private.usd_advice_meeting_cards,
  ckq_room_paper_private.usd_advice_fills from public,anon,authenticated,service_role;

create function public.ckq_usd_advice_ingest_quote(p_source_ref text,p_ticker text,p_price_cents bigint,
  p_observed_at timestamptz,p_valid_until timestamptz)
returns uuid language plpgsql security definer set search_path='' as $$
declare prior ckq_room_paper_private.usd_advice_quotes%rowtype;
begin
  if p_source_ref is null or p_source_ref !~ '^[a-f0-9]{40}$'
    or p_ticker is null or p_ticker !~ '^[A-Z][A-Z0-9.-]{0,11}$'
    or p_price_cents is null or p_price_cents not between 1 and 100000000
    or p_observed_at is null or p_observed_at > clock_timestamp()
    or p_valid_until is null or p_valid_until <= clock_timestamp()
    or p_valid_until > p_observed_at + interval '30 minutes' then
    return null;
  end if;
  insert into ckq_room_paper_private.usd_advice_quotes(source,source_ref,ticker,price_cents,observed_at,valid_until)
    values ('ckq_stock_snapshot',p_source_ref,p_ticker,p_price_cents,p_observed_at,p_valid_until)
    on conflict(source,ticker,observed_at) do nothing;
  select * into prior from ckq_room_paper_private.usd_advice_quotes
    where source='ckq_stock_snapshot' and ticker=p_ticker and observed_at=p_observed_at;
  if prior.source_ref is distinct from p_source_ref or prior.price_cents is distinct from p_price_cents
    or prior.valid_until is distinct from p_valid_until then return null; end if;
  return prior.quote_id;
end;
$$;

create function public.ckq_usd_advice_propose(p_company uuid,p_adviser uuid,p_card uuid,p_reason text,p_quote uuid,p_side text,
  p_qty integer,p_limit_cents bigint,p_max_fee_cents bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare company_actor uuid; q ckq_room_paper_private.usd_advice_quotes%rowtype; proposal_id uuid; deadline timestamptz;
begin
  if p_side is null or p_side not in ('buy','sell') or p_reason is null
    or p_reason not in ('strategy_entry','risk_limit','stop_loss','target_reached','rebalance','strategy_exit')
    or (p_side='sell' and p_reason='strategy_entry') or p_qty is null or p_qty not between 1 and 10000
    or p_limit_cents is null or p_limit_cents not between 1 and 100000000
    or p_max_fee_cents is null or p_max_fee_cents not between 0 and 1000000000 then return null; end if;
  select c.actor_id into company_actor from ckq_room_paper_private.usd_advice_companies c
    join ckq_room_paper_private.usd_advice_advisers a on a.company_id=c.company_id
    join ckq_room_paper_private.settlement_wallets w on w.actor_id=c.actor_id
    join ckq_room_paper_private.usd_advice_meeting_cards mc on mc.company_id=c.company_id and mc.card_id=p_card and mc.active
    where c.company_id=p_company and c.active and a.adviser_id=p_adviser and a.active;
  if not found then return null; end if;
  select * into q from ckq_room_paper_private.usd_advice_quotes where quote_id=p_quote
    and valid_until>clock_timestamp();
  if not found then return null; end if;
  if p_side='buy' and q.price_cents>p_limit_cents or p_side='sell' and q.price_cents<p_limit_cents then
    return null;
  end if;
  deadline := least(q.valid_until,clock_timestamp()+interval '5 minutes');
  insert into ckq_room_paper_private.usd_advice_proposals(company_id,actor_id,adviser_id,card_id,reason_code,quote_id,side,quantity,limit_cents,max_fee_cents,expires_at)
    values(p_company,company_actor,p_adviser,p_card,p_reason,p_quote,p_side,p_qty,p_limit_cents,p_max_fee_cents,deadline)
    returning id into proposal_id;
  return jsonb_build_object('status','proposed','id',proposal_id,'company_id',p_company,'card_id',p_card,'reason_code',p_reason,
    'ticker',q.ticker,'side',p_side,'quantity',p_qty,'quote_cents',q.price_cents,'limit_cents',p_limit_cents,
    'max_fee_cents',p_max_fee_cents,'observed_at',q.observed_at,'expires_at',deadline,
    'source','simulation_verified_snapshot');
end;
$$;

-- p_owner comes only from a verified Supabase Auth JWT at the trusted Edge, never a request field.
create function public.ckq_usd_advice_approve(p_owner uuid,p_id uuid,p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare pr ckq_room_paper_private.usd_advice_proposals%rowtype;
  q ckq_room_paper_private.usd_advice_quotes%rowtype;
  pos ckq_room_paper_private.usd_advice_positions%rowtype;
  bal bigint; old_realized bigint; gross bigint; fee bigint; used_basis bigint; profit bigint:=0;
  output jsonb; new_fill uuid;
begin
  if p_owner is null or p_id is null or p_request is null then return null; end if;
  select d.* into pr from ckq_room_paper_private.usd_advice_proposals d
    join ckq_room_paper_private.usd_advice_companies c on c.company_id=d.company_id and c.actor_id=d.actor_id
    join ckq_room_paper_private.character_bindings b on b.character_id=d.actor_id
    join ckq_room_paper_private.usd_advice_advisers a on a.company_id=d.company_id and a.adviser_id=d.adviser_id
    join ckq_room_paper_private.usd_advice_meeting_cards mc on mc.company_id=d.company_id and mc.card_id=d.card_id
    where d.id=p_id and b.owner_id=p_owner and c.active and a.active and mc.active
    for update of d for share of b,c,a,mc;
  if not found then return null; end if;
  if pr.outcome is not null then
    return case when pr.request_id=p_request and pr.approved_by=p_owner then pr.outcome
      else jsonb_build_object('status','already_approved') end;
  end if;
  select cash_cents,realized_cents into bal,old_realized from ckq_room_paper_private.settlement_wallets
    where actor_id=pr.actor_id for update;
  if not found then return null; end if;
  if exists(select 1 from ckq_room_paper_private.usd_advice_proposals where actor_id=pr.actor_id and request_id=p_request) then
    return jsonb_build_object('status','request_conflict');
  end if;
  select * into strict q from ckq_room_paper_private.usd_advice_quotes where quote_id=pr.quote_id;
  if pr.expires_at<=clock_timestamp() or q.valid_until<=clock_timestamp()
    or exists(select 1 from ckq_room_paper_private.usd_advice_quotes n
      where n.source=q.source and n.ticker=q.ticker and n.observed_at>q.observed_at) then
    return jsonb_build_object('status','refresh_required');
  end if;
  if pr.side='buy' and q.price_cents>pr.limit_cents or pr.side='sell' and q.price_cents<pr.limit_cents then
    return jsonb_build_object('status','limit_exceeded');
  end if;
  gross := q.price_cents * pr.quantity;
  fee := (gross * 3 + 9999) / 10000; -- 3 bps, rounded up to the next USD cent.
  if fee>pr.max_fee_cents then return jsonb_build_object('status','fee_cap_exceeded'); end if;
  select * into pos from ckq_room_paper_private.usd_advice_positions where actor_id=pr.actor_id and company_id=pr.company_id and card_id=pr.card_id and ticker=q.ticker for update;
  if pr.side='buy' then
    if bal<gross+fee then return jsonb_build_object('status','insufficient_usd_cash'); end if;
    if coalesce(pos.quantity,0)+pr.quantity>10000000 then return jsonb_build_object('status','size_limit'); end if;
    insert into ckq_room_paper_private.usd_advice_positions(actor_id,company_id,card_id,ticker,quantity,basis_cents)
      values(pr.actor_id,pr.company_id,pr.card_id,q.ticker,pr.quantity,gross+fee)
      on conflict(actor_id,company_id,card_id,ticker) do update
        set quantity=usd_advice_positions.quantity+excluded.quantity,
            basis_cents=usd_advice_positions.basis_cents+excluded.basis_cents;
    bal:=bal-gross-fee;
  else
    if pos.quantity is null or pos.quantity<pr.quantity then return jsonb_build_object('status','insufficient_shares'); end if;
    used_basis:=floor(pos.basis_cents::numeric * pr.quantity / pos.quantity)::bigint;
    profit:=gross-fee-used_basis;
    bal:=bal+gross-fee;
    if pos.quantity=pr.quantity then
      delete from ckq_room_paper_private.usd_advice_positions where actor_id=pr.actor_id and company_id=pr.company_id and card_id=pr.card_id and ticker=q.ticker;
    else
      update ckq_room_paper_private.usd_advice_positions set quantity=quantity-pr.quantity,basis_cents=basis_cents-used_basis
        where actor_id=pr.actor_id and company_id=pr.company_id and card_id=pr.card_id and ticker=q.ticker;
    end if;
  end if;
  update ckq_room_paper_private.settlement_wallets set cash_cents=bal,realized_cents=old_realized+profit where actor_id=pr.actor_id;
  insert into ckq_room_paper_private.usd_advice_fills(proposal_id,quote_id,actor_id,side,quantity,price_cents,fee_cents,released_basis_cents,realized_cents)
    values(p_id,pr.quote_id,pr.actor_id,pr.side,pr.quantity,q.price_cents,fee,coalesce(used_basis,0),profit)
    returning fill_id into new_fill;
  output:=jsonb_build_object('status','simulated_filled','id',p_id,'fill_id',new_fill,
    'card_id',pr.card_id,'reason_code',pr.reason_code,'ticker',q.ticker,
    'side',pr.side,'quantity',pr.quantity,'price_cents',q.price_cents,'fee_cents',fee,
    'realized_cents',profit,'cash_cents',bal,'observed_at',q.observed_at);
  update ckq_room_paper_private.usd_advice_proposals set approved_by=p_owner,request_id=p_request,outcome=output where id=p_id;
  return output;
end;
$$;
revoke all on function public.ckq_usd_advice_ingest_quote(text,text,bigint,timestamptz,timestamptz),
    public.ckq_usd_advice_propose(uuid,uuid,uuid,text,uuid,text,integer,bigint,bigint),
    public.ckq_usd_advice_approve(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ckq_usd_advice_ingest_quote(text,text,bigint,timestamptz,timestamptz),
    public.ckq_usd_advice_propose(uuid,uuid,uuid,text,uuid,text,integer,bigint,bigint),
    public.ckq_usd_advice_approve(uuid,uuid,uuid) to service_role;
