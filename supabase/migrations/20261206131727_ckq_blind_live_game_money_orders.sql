-- Blinded G practice only. No live market, test wallet, or order is created here.
create table ckq_game_round_private.blind_live_sessions (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references ckq_game_round_private.market_rounds(season_id),
  account_id uuid not null references ckq_replay_private.accounts(id),
  closed_at timestamptz,
  unique(season_id,account_id)
);
create table ckq_game_round_private.blind_live_orders (
  sid uuid not null references ckq_game_round_private.blind_live_sessions(id),
  rid uuid not null,
  alias integer not null check(alias between 0 and 9),
  side text not null check(side in ('buy','sell')),
  qty integer not null check(qty between 1 and 100000),
  target integer not null check(target between 1 and 19),
  state text not null default 'queued' check(state in ('queued','filled','cancelled','rejected')),
  reason text,
  fill_cents bigint,
  seq bigint generated always as identity,
  primary key(sid,rid)
);
create table ckq_game_round_private.blind_live_holdings (
  sid uuid not null references ckq_game_round_private.blind_live_sessions(id),
  alias integer not null check(alias between 0 and 9),
  qty bigint not null check(qty>0),
  basis bigint not null check(basis>=0),
  partial_pnl bigint not null default 0,
  primary key(sid,alias)
);
create table ckq_game_round_private.blind_live_closes (
  sid uuid not null references ckq_game_round_private.blind_live_sessions(id),
  rid uuid primary key,
  asset_key text not null,
  net_pnl_cents bigint not null,
  closed_at timestamptz not null default clock_timestamp()
);
alter table ckq_game_round_private.blind_live_sessions enable row level security;
alter table ckq_game_round_private.blind_live_orders enable row level security;
alter table ckq_game_round_private.blind_live_holdings enable row level security;
alter table ckq_game_round_private.blind_live_closes enable row level security;
revoke all on ckq_game_round_private.blind_live_sessions,ckq_game_round_private.blind_live_orders,ckq_game_round_private.blind_live_holdings,ckq_game_round_private.blind_live_closes from public,anon,authenticated,service_role;

-- Rebase each symbol's first opening to 10 G while retaining its historical returns.
create function ckq_game_round_private.blind_live_price(p_market jsonb,p_alias int,p_day int,p_field text)
returns bigint language sql immutable set search_path='' as $$
  select greatest(1,round(1000*(p_market->'symbols'->p_alias->'candles'->p_day->>p_field)::numeric/
      nullif((p_market->'symbols'->p_alias->'candles'->0->>'open')::numeric,0)))::bigint
  where (p_market->'symbols'->p_alias->'candles'->p_day->>p_field)::numeric>0
    and (p_market->'symbols'->p_alias->'candles'->0->>'open')::numeric>0;
$$;
revoke all on function ckq_game_round_private.blind_live_price(jsonb,int,int,text) from public,anon,authenticated,service_role;

create function ckq_game_round_private.blind_live_process(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
 ss ckq_game_round_private.blind_live_sessions%rowtype;
 o ckq_game_round_private.blind_live_orders%rowtype;
 h ckq_game_round_private.blind_live_holdings%rowtype;
 p jsonb; starts timestamptz; moment timestamptz; d int; px bigint; val bigint; basis_part bigint;
 balance bigint; code text; budget jsonb; gmax constant bigint:=100000000000;
begin
 select * into ss from ckq_game_round_private.blind_live_sessions where id=p_id;
 if not found or ss.closed_at is not null then return; end if;
 -- Shared account lock precedes any session/order/holding mutation.
 select game_cents into strict balance from ckq_replay_private.accounts where id=ss.account_id for update;
 select * into strict ss from ckq_game_round_private.blind_live_sessions where id=p_id;
 if ss.closed_at is not null then return; end if;
 select m.payload,s.starts_at into strict p,starts from ckq_game_round_private.market_rounds m
  join ckq_game_round_private.seasons s using(season_id) where m.season_id=ss.season_id;
 moment:=clock_timestamp();d:=least(20,floor(extract(epoch from moment-starts)/30)::int);
 if d<0 then return; end if;
 for o in select * from ckq_game_round_private.blind_live_orders
    where sid=p_id and state='queued' and target<=d order by target,seq
 loop
   px:=ckq_game_round_private.blind_live_price(p,o.alias,o.target,'open');
   code:=null;
   if px is null or px>10000000 then code:='price_unavailable';
   else
    val:=px*o.qty;
    select * into h from ckq_game_round_private.blind_live_holdings where sid=p_id and alias=o.alias;
    if o.side='buy' then
      if balance<val then code:='insufficient_g';
      else
       -- A late process must not move yesterday's buy into today's allowance.
       if ((starts+o.target*interval '30 seconds') at time zone 'Asia/Seoul')::date<>(clock_timestamp() at time zone 'Asia/Seoul')::date then
         code:='day_changed';
       else
         budget:=ckq_game_round_private.use_paper_buy_budget(ss.account_id,o.rid,val);
         if budget->>'status'<>'recorded' then code:='daily_limit'; end if;
       end if;
      end if;
      if code is null then
       update ckq_replay_private.accounts set game_cents=game_cents-val where id=ss.account_id returning game_cents into strict balance;
       insert into ckq_game_round_private.blind_live_holdings as cur(sid,alias,qty,basis)
        values(p_id,o.alias,o.qty,val) on conflict(sid,alias) do update
        set qty=cur.qty+excluded.qty,basis=cur.basis+excluded.basis;
      end if;
    elsif h.qty is null or h.qty<o.qty then code:='insufficient_shares';
    elsif balance>gmax-val then code:='balance_limit';
    else
     update ckq_replay_private.accounts set game_cents=game_cents+val where id=ss.account_id returning game_cents into strict balance;
     basis_part:=floor(h.basis::numeric*o.qty/h.qty)::bigint;
     if h.qty=o.qty then
      delete from ckq_game_round_private.blind_live_holdings where sid=p_id and alias=o.alias;
      insert into ckq_game_round_private.blind_live_closes(sid,rid,asset_key,net_pnl_cents,closed_at)
       values(p_id,o.rid,p->'symbols'->o.alias->>'ticker',h.partial_pnl+val-basis_part,starts+o.target*interval '30 seconds');
     else
      update ckq_game_round_private.blind_live_holdings set qty=qty-o.qty,basis=basis-basis_part,partial_pnl=partial_pnl+val-basis_part where sid=p_id and alias=o.alias;
     end if;
    end if;
   end if;
   update ckq_game_round_private.blind_live_orders set state=case when code is null then 'filled' else 'rejected' end,
    reason=code,fill_cents=case when code is null then px else null end where sid=p_id and rid=o.rid;
 end loop;
 if d>=20 then
  -- Automatic return of remaining positions at final close; not a quest-winning sale.
  for h in select * from ckq_game_round_private.blind_live_holdings where sid=p_id order by alias loop
    px:=ckq_game_round_private.blind_live_price(p,h.alias,19,'close');
    if px is null or px>10000000 or h.qty>(gmax-balance)/px then continue; end if;
    update ckq_replay_private.accounts set game_cents=game_cents+px*h.qty where id=ss.account_id returning game_cents into strict balance;
    delete from ckq_game_round_private.blind_live_holdings where sid=p_id and alias=h.alias;
  end loop;
  if not exists(select 1 from ckq_game_round_private.blind_live_holdings where sid=p_id) then
    update ckq_game_round_private.blind_live_sessions set closed_at=starts+interval '10 minutes' where id=p_id;
  end if;
 end if;
end;
$$;
revoke all on function ckq_game_round_private.blind_live_process(uuid) from public,anon,authenticated,service_role;

create function public.ckq_device_blind_orders(p_digest text,p_character uuid,p_season uuid,p_action text,p_req uuid,p_alias text,p_side text,p_qty integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 acct uuid; s uuid; begin_at timestamptz; payload jsonb; pub boolean; tick int; i int; quota jsonb; existing ckq_game_round_private.blind_live_orders%rowtype;
 outcome text:='ready';
begin
 if p_action is null or p_action not in ('status','submit','cancel') then return jsonb_build_object('status','invalid_input');end if;
 select game_account_id into acct from ckq_game_round_private.device_guest_wallets where device_hash=p_digest and character_id=p_character;
 if not found then return jsonb_build_object('status','unavailable');end if;
 select t.starts_at,m.payload,m.published into begin_at,payload,pub from ckq_game_round_private.market_rounds m join ckq_game_round_private.seasons t using(season_id)
 where m.season_id=p_season;
 if not found then return jsonb_build_object('status','unavailable');end if;
 perform 1 from ckq_replay_private.accounts where id=acct for update;
 select id into s from ckq_game_round_private.blind_live_sessions where season_id=p_season and account_id=acct;
 if s is not null then perform ckq_game_round_private.blind_live_process(s);end if;
 tick:=floor(extract(epoch from clock_timestamp()-begin_at)/30)::int;
 if p_action='submit' then
   if p_req is null or p_alias is null or p_alias !~ '^[A-J]$' or p_side is null or p_side not in ('buy','sell') or p_qty is null or p_qty not between 1 and 100000
     then return jsonb_build_object('status','invalid_input');end if;
   i:=ascii(p_alias)-65;
   if s is not null then select * into existing from ckq_game_round_private.blind_live_orders where sid=s and rid=p_req;end if;
   if existing.rid is not null then
    if (existing.alias,existing.side,existing.qty) is distinct from (i,p_side,p_qty) then return jsonb_build_object('status','request_conflict');end if;
    outcome:='submitted';
   elsif not pub or tick<0 or tick>=19 then outcome:='orders_closed';
   else
    if s is null then insert into ckq_game_round_private.blind_live_sessions(season_id,account_id) values(p_season,acct) returning id into s;end if;
    if (select count(*) from ckq_game_round_private.blind_live_orders where sid=s)>=240 then outcome:='order_limit';
    elsif p_side='sell' and p_qty>coalesce((select qty from ckq_game_round_private.blind_live_holdings where sid=s and alias=i),0)
      - coalesce((select sum(qty) from ckq_game_round_private.blind_live_orders where sid=s and alias=i and side='sell' and state='queued'),0)
      then outcome:='insufficient_shares';
    else
     insert into ckq_game_round_private.blind_live_orders(sid,rid,alias,side,qty,target) values(s,p_req,i,p_side,p_qty,tick+1);
     outcome:='submitted';
    end if;
   end if;
 elsif p_action='cancel' then
   update ckq_game_round_private.blind_live_orders set state='cancelled' where sid=s and rid=p_req and state='queued';
   if found then outcome:='cancelled'; else outcome:='cannot_cancel';end if;
 end if;
 quota:=ckq_game_round_private.use_paper_buy_budget(acct,null,null);
 return jsonb_build_object('status',outcome,'season_id',p_season,'game_cents',(select game_cents from ckq_replay_private.accounts where id=acct),
  'remaining_cents',quota->'remaining_cents','cap_cents',quota->'cap_cents','order_open',pub and tick between 0 and 18,
  'holdings',coalesce((select jsonb_agg(jsonb_build_object('alias',chr(alias+65),'qty',qty,'basis',basis) order by alias)
     from ckq_game_round_private.blind_live_holdings where sid=s),'[]'::jsonb),
  'orders',coalesce((select jsonb_agg(jsonb_build_object('id',rid,'alias',chr(alias+65),'qty',qty,'side',side,'day',target+1,'state',state,'reason',reason,'fill_cents',fill_cents) order by seq desc)
     from (select * from ckq_game_round_private.blind_live_orders where sid=s order by seq desc limit 40) o),'[]'::jsonb));
end;
$$;
revoke all on function public.ckq_device_blind_orders(text,uuid,uuid,text,uuid,text,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.ckq_device_blind_orders(text,uuid,uuid,text,uuid,text,text,integer) to service_role;

create function ckq_game_round_private.blind_live_process_due()
returns integer language plpgsql security definer set search_path='' as $$
declare r record; touched integer:=0; moment timestamptz:=statement_timestamp();
begin
 for r in select x.id from ckq_game_round_private.blind_live_sessions x
   join ckq_game_round_private.seasons s using(season_id)
   where x.closed_at is null and (
    (s.starts_at+interval '10 minutes'<=moment and not exists(
       select 1 from ckq_game_round_private.blind_live_holdings h join ckq_replay_private.accounts a on a.id=x.account_id
       where h.sid=x.id and a.game_cents>=100000000000
    )) or exists(select 1 from ckq_game_round_private.blind_live_orders o where o.sid=x.id and o.state='queued'
         and s.starts_at+o.target*interval '30 seconds'<=moment))
   order by x.account_id,x.id limit 30
 loop
  perform ckq_game_round_private.blind_live_process(r.id);
  touched:=touched+1;
 end loop;
 return touched;
end;
$$;
revoke all on function ckq_game_round_private.blind_live_process_due() from public,anon,authenticated,service_role;

-- Join the real device blind execution records into existing G quests.
alter table ckq_game_round_private.paper_review_claims alter column run_id drop not null,
  add column blind_session_id uuid unique references ckq_game_round_private.blind_live_sessions(id),
  add constraint ckq_paper_review_single_source check (num_nonnulls(run_id,blind_session_id)=1);

create or replace function public.ckq_device_daily_paper_review(p_device_hash text,p_character uuid,p_run uuid,p_review text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  acct uuid;
  now_at timestamptz;
  day_kst date;
  have bigint;
  eligible uuid;
  native_blind boolean;
  reward constant bigint := 2000;
begin
  if (p_run is null)<>(p_review is null) then return jsonb_build_object('status','invalid_review'); end if;
  select game_account_id into acct from ckq_game_round_private.device_guest_wallets
    where device_hash=p_device_hash and character_id=p_character;
  if not found then return jsonb_build_object('status','unavailable'); end if;
  if p_run is null then
    select game_cents into strict have from ckq_replay_private.accounts where id=acct;
  else
    select game_cents into strict have from ckq_replay_private.accounts where id=acct for update;
  end if;
  now_at:=clock_timestamp();
  day_kst:=(now_at at time zone 'Asia/Seoul')::date;
  if exists(select 1 from ckq_game_round_private.paper_review_claims where account_id=acct and kst_day=day_kst) then
    return jsonb_build_object('status','claimed','reward_cents',reward,'game_cents',have,'applied',false);
  end if;
  if p_run is not null and (length(p_review)>280 or length(regexp_replace(p_review,'[[:space:]]','','g'))<10) then
    return jsonb_build_object('status','invalid_review');
  end if;
  select z.id,z.native into eligible,native_blind from (
    select s.run_id as id,s.paid_at as completed,false as native from ckq_replay_private.settlements s
      where s.account_id=acct and s.verified_credit_cents is not null
        and exists(select 1 from ckq_game_round_private.market_rounds m where m.season_id=s.season_id)
        and not exists(select 1 from ckq_game_round_private.paper_review_claims c where c.run_id=s.run_id)
    union all
    select bs.id,bs.closed_at,true from ckq_game_round_private.blind_live_sessions bs
      where bs.account_id=acct and exists(select 1 from ckq_game_round_private.blind_live_orders o where o.sid=bs.id and o.state='filled')
        and not exists(select 1 from ckq_game_round_private.paper_review_claims c where c.blind_session_id=bs.id)
  ) z where z.completed<=now_at and z.completed>=(day_kst::timestamp at time zone 'Asia/Seoul')
   and (p_run is null or z.id=p_run)
  order by z.completed desc,z.id limit 1;
  if eligible is null then return jsonb_build_object('status','ineligible'); end if;
  if p_run is null then
    return jsonb_build_object('status','ready','run_id',eligible,'reward_cents',reward);
  end if;
  insert into ckq_game_round_private.paper_review_claims(account_id,kst_day,run_id,blind_session_id)
   values(acct,day_kst,case when not native_blind then eligible end,case when native_blind then eligible end);
  update ckq_replay_private.accounts set game_cents=game_cents+reward where id=acct returning game_cents into strict have;
  return jsonb_build_object('status','claimed','reward_cents',reward,'game_cents',have,'applied',true);
end;
$$;
revoke all on function public.ckq_device_daily_paper_review(text,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.ckq_device_daily_paper_review(text,uuid,uuid,text) to service_role;

create or replace function public.ckq_device_daily_paper_profit_quest(p_device_hash text,p_character uuid,p_claim boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  acct uuid;
  now_at timestamptz;
  day_kst date;
  have bigint;
  wins bigint;
  closes bigint;
  done boolean;
  reward constant bigint:=2000;
begin
  select game_account_id into acct from ckq_game_round_private.device_guest_wallets
    where device_hash=p_device_hash and character_id=p_character;
  if not found then return jsonb_build_object('status','unavailable'); end if;
  if p_claim is true then
    select game_cents into strict have from ckq_replay_private.accounts where id=acct for update;
  else
    select game_cents into strict have from ckq_replay_private.accounts where id=acct;
  end if;
  now_at:=clock_timestamp(); day_kst:=(now_at at time zone 'Asia/Seoul')::date;
  select count(*),count(distinct z.asset_key) filter(where z.net_pnl_cents>0) into closes,wins
  from (
     select pos.asset_key,pos.net_pnl_cents from ckq_game_round_private.paper_closed_positions pos
      join ckq_replay_private.settlements s on s.run_id=pos.run_id and s.account_id=acct
      where pos.closed_at<=now_at and pos.closed_at>=(day_kst::timestamp at time zone 'Asia/Seoul')
      and exists(select 1 from ckq_game_round_private.market_rounds m where m.season_id=s.season_id)
     union all
     select pos.asset_key,pos.net_pnl_cents from ckq_game_round_private.blind_live_closes pos
      join ckq_game_round_private.blind_live_sessions bs on bs.id=pos.sid and bs.account_id=acct
      where pos.closed_at<=now_at and pos.closed_at>=(day_kst::timestamp at time zone 'Asia/Seoul')
  ) z;
  select exists(select 1 from ckq_game_round_private.paper_profit_quest_claims where account_id=acct and kst_day=day_kst) into done;
  if not done and closes=0 and not exists(
    select 1 from ckq_replay_private.settlements s join ckq_game_round_private.market_rounds m using(season_id)
      where s.account_id=acct and m.published and s.paid_at is null and s.due_at>now_at
  ) and not exists (
    select 1 from ckq_game_round_private.market_rounds m join ckq_game_round_private.seasons t using(season_id)
    where m.published and t.starts_at<=now_at and t.starts_at+interval '10 minutes'>now_at
  ) then return jsonb_build_object('status','ineligible'); end if;
  if not done and p_claim is true and wins>=3 then
    insert into ckq_game_round_private.paper_profit_quest_claims values(acct,day_kst);
    update ckq_replay_private.accounts set game_cents=game_cents+reward where id=acct returning game_cents into strict have;
    return jsonb_build_object('status','claimed','wins',wins,'reward_cents',reward,'game_cents',have,'applied',true);
  end if;
  return jsonb_build_object('status',case when done then 'claimed' when wins>=3 then 'ready' else 'tracking' end,
    'wins',wins,'reward_cents',reward,'game_cents',have,'applied',false);
end;
$$;
revoke all on function public.ckq_device_daily_paper_profit_quest(text,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.ckq_device_daily_paper_profit_quest(text,uuid,boolean) to service_role;
