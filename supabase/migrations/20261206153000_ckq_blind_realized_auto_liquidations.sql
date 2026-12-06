-- Keep auto-close outcomes separate: they are never manual wins or quest records.
-- Existing sessions are flagged as legacy; their previously unrecorded auto outcomes cannot be backfilled exactly.
begin;

alter table ckq_game_round_private.blind_live_sessions
  add column auto_liquidation_tracking boolean not null default false;
alter table ckq_game_round_private.blind_live_sessions
  alter column auto_liquidation_tracking set default true;

create table ckq_game_round_private.blind_live_auto_liquidations (
  sid uuid not null references ckq_game_round_private.blind_live_sessions(id) on delete cascade,
  alias integer not null check(alias between 0 and 9),
  qty bigint not null check(qty>0),
  unit_cents bigint not null check(unit_cents>0),
  proceeds_cents bigint not null check(proceeds_cents=qty*unit_cents),
  basis_cents bigint not null check(basis_cents>=0),
  net_cents bigint not null check(net_cents=proceeds_cents-basis_cents),
  prior_manual_cents bigint not null,
  due_at timestamptz not null,
  settled_at timestamptz not null check(settled_at>=due_at),
  primary key(sid,alias)
);
alter table ckq_game_round_private.blind_live_auto_liquidations enable row level security;
revoke all on ckq_game_round_private.blind_live_auto_liquidations from public, anon, authenticated;

-- SECURITY INVOKER, not a public RPC. The caller has already bound s to the authenticated wallet.
create function ckq_game_round_private.blind_live_realized(p_sid uuid)
returns jsonb language sql stable set search_path to '' as $fn$
  select jsonb_build_object(
    'coverage',case when ss.id is null then 'no_session' when ss.auto_liquidation_tracking is false then 'legacy_partial' else 'tracked' end,
    'settlement_complete',coalesce(ss.closed_at is not null,false),
    'closed_at',ss.closed_at,
    'manual_net_cents',manual.total,
    'auto_net_cents',auto.total,
    'net_cents',manual.total+auto.total,
    'auto_liquidations',auto.items
  )
  from (select p_sid as sid) input
  left join ckq_game_round_private.blind_live_sessions ss on ss.id=input.sid
  cross join lateral (
    select
      coalesce(sum(x.net_cents),0) as total,
      coalesce(jsonb_agg(jsonb_build_object(
        'alias',chr(x.alias+65),'qty',x.qty,'unit_cents',x.unit_cents,
        'proceeds_cents',x.proceeds_cents,'basis_cents',x.basis_cents,
        'net_cents',x.net_cents,'due_at',x.due_at,'settled_at',x.settled_at
      ) order by x.alias),'[]'::jsonb) as items
    from ckq_game_round_private.blind_live_auto_liquidations x where x.sid=input.sid
  ) auto
  cross join lateral (
    select
       coalesce((select sum(c.net_pnl_cents) from ckq_game_round_private.blind_live_closes c where c.sid=input.sid),0)
      +coalesce((select sum(h.partial_pnl) from ckq_game_round_private.blind_live_holdings h where h.sid=input.sid),0)
      +coalesce((select sum(a.prior_manual_cents) from ckq_game_round_private.blind_live_auto_liquidations a where a.sid=input.sid),0)
      as total
  ) manual;
$fn$;
revoke all on function ckq_game_round_private.blind_live_realized(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION ckq_game_round_private.blind_live_process(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    val:=px*h.qty;
    -- The journal, wallet credit and position deletion commit once in this same account-locked transaction.
    insert into ckq_game_round_private.blind_live_auto_liquidations(
      sid,alias,qty,unit_cents,proceeds_cents,basis_cents,net_cents,prior_manual_cents,due_at,settled_at
    ) values(p_id,h.alias,h.qty,px,val,h.basis,val-h.basis,h.partial_pnl,
      starts+interval '10 minutes',moment);
    update ckq_replay_private.accounts set game_cents=game_cents+val where id=ss.account_id returning game_cents into strict balance;
    delete from ckq_game_round_private.blind_live_holdings where sid=p_id and alias=h.alias;
  end loop;
  if not exists(select 1 from ckq_game_round_private.blind_live_holdings where sid=p_id) then
    update ckq_game_round_private.blind_live_sessions set closed_at=starts+interval '10 minutes' where id=p_id;
  end if;
 end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.ckq_device_blind_orders(p_digest text, p_character uuid, p_season uuid, p_action text, p_req uuid, p_alias text, p_side text, p_qty integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 acct uuid; s uuid; begin_at timestamptz; payload jsonb; pub boolean; tick int; i int; quota jsonb; existing ckq_game_round_private.blind_live_orders%rowtype;
 outcome text:='ready';
begin
 if p_action is null or p_action not in ('status','submit','cancel') then return jsonb_build_object('status','invalid_input');end if;
 select game_account_id into acct from ckq_game_round_private.device_guest_wallets where device_hash=p_digest and character_id=p_character;
 if not found then
   select account_id into acct from ckq_game_round_private.admin_blind_wallet where device_hash=p_digest and character_id=p_character;
 end if;
 if acct is null then return jsonb_build_object('status','unavailable');end if;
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
  'realized',ckq_game_round_private.blind_live_realized(s),
  'holdings',coalesce((select jsonb_agg(jsonb_build_object('alias',chr(alias+65),'qty',qty,'basis',basis) order by alias)
     from ckq_game_round_private.blind_live_holdings where sid=s),'[]'::jsonb),
  'orders',coalesce((select jsonb_agg(jsonb_build_object('id',rid,'alias',chr(alias+65),'qty',qty,'side',side,'day',target+1,'state',state,'reason',reason,'fill_cents',fill_cents) order by seq desc)
     from (select * from ckq_game_round_private.blind_live_orders where sid=s order by seq desc limit 40) o),'[]'::jsonb));
end;
$function$;

commit;
