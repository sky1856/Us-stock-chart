begin;
select pg_advisory_xact_lock(17695031);
-- A started or scheduled existing round keeps its advertised policy.
alter table ckq_game_round_private.market_rounds add column round_quota boolean not null default false;
alter table ckq_game_round_private.market_rounds alter column round_quota set default true;
create table ckq_game_round_private.blind_round_budgets(
 season_id uuid not null references ckq_game_round_private.market_rounds(season_id) on delete cascade,
 account_id uuid not null references ckq_replay_private.accounts(id),
 opening_cents bigint not null check(opening_cents>=0),
 used_cents bigint not null default 0 check(used_cents>=0 and used_cents<=floor(opening_cents::numeric*0.30)),
 primary key(season_id,account_id)
);
alter table ckq_game_round_private.blind_round_budgets enable row level security;
revoke all on ckq_game_round_private.blind_round_budgets from public,anon,authenticated,service_role;

-- Capture the real round-opening balance before the first subsequent G wallet mutation.
create function ckq_game_round_private.capture_blind_round_opening()
returns trigger language plpgsql security definer set search_path='' as $$
declare moment timestamptz:=clock_timestamp();
begin
 if old.game_cents is null or old.game_cents<0 then return new;end if;
 insert into ckq_game_round_private.blind_round_budgets(season_id,account_id,opening_cents)
 select m.season_id,old.id,old.game_cents
 from ckq_game_round_private.market_rounds m join ckq_game_round_private.seasons s using(season_id)
 where m.published and m.round_quota and s.starts_at<=moment and s.starts_at+make_interval(secs=>20*m.day_seconds)>moment
 on conflict(season_id,account_id) do nothing;
 return new;
end;
$$;
revoke all on function ckq_game_round_private.capture_blind_round_opening() from public,anon,authenticated,service_role;
create trigger ckq_blind_round_opening after update of game_cents on ckq_replay_private.accounts for each row
 when(old.game_cents is distinct from new.game_cents)
 execute function ckq_game_round_private.capture_blind_round_opening();

create function ckq_game_round_private.use_blind_round_budget(p_season uuid,p_account uuid,p_amount bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 b ckq_game_round_private.blind_round_budgets%rowtype;
 funds bigint; cap bigint; after_used bigint; outcome text:='ready'; moment timestamptz:=clock_timestamp();
begin
 -- All fill and balance mutations for this wallet take this same row lock.
 select game_cents into funds from ckq_replay_private.accounts where id=p_account for update;
 if not found then return jsonb_build_object('status','unavailable');end if;
 select * into b from ckq_game_round_private.blind_round_budgets where season_id=p_season and account_id=p_account;
 if not found then
  insert into ckq_game_round_private.blind_round_budgets(season_id,account_id,opening_cents)
  select m.season_id,p_account,funds from ckq_game_round_private.market_rounds m join ckq_game_round_private.seasons s using(season_id)
  where m.season_id=p_season and m.published and m.round_quota
   and s.starts_at<=moment and s.starts_at+make_interval(secs=>20*m.day_seconds)>moment
  on conflict(season_id,account_id) do nothing;
  select * into b from ckq_game_round_private.blind_round_budgets where season_id=p_season and account_id=p_account;
  if not found then return jsonb_build_object('status','unavailable');end if;
 end if;
 cap:=floor(b.opening_cents::numeric*0.30)::bigint;after_used:=b.used_cents;
 if p_amount is not null then
  if p_amount<1 or p_amount>cap-b.used_cents then outcome:='limit';
  else
   update ckq_game_round_private.blind_round_budgets set used_cents=used_cents+p_amount
    where season_id=p_season and account_id=p_account returning used_cents into strict after_used;
   outcome:='recorded';
  end if;
 end if;
 return jsonb_build_object('status',outcome,'remaining_cents',cap-after_used,'cap_cents',cap);
end;
$$;
revoke all on function ckq_game_round_private.use_blind_round_budget(uuid,uuid,bigint) from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.ckq_blind_game_market_view()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  id uuid;
  begins timestamptz;
  market jsonb;
  day_len integer;
  per_round boolean;
  server_now timestamptz := statement_timestamp();
begin
  select s.season_id,s.starts_at,r.payload,r.day_seconds,r.round_quota into id,begins,market,day_len,per_round
  from ckq_game_round_private.market_rounds r
    join ckq_game_round_private.seasons s on s.season_id=r.season_id
  where r.published
  order by
    case when s.starts_at <= server_now and s.starts_at+make_interval(secs=>20*r.day_seconds)>server_now then 0
         when s.starts_at > server_now then 1 else 2 end,
    case when s.starts_at > server_now then s.starts_at end asc,
    s.starts_at desc,s.season_id
  limit 1;
  if not found then return jsonb_build_object('status','unavailable'); end if;
  return ckq_game_round_private.market_response(market,begins,server_now,day_len)
    || jsonb_build_object('season_id',id,'server_now',server_now,'day_seconds',day_len,'duration_seconds',20*day_len,'quota_scope',case when per_round then 'round' else 'daily' end);
end;
$function$;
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
 p jsonb; starts timestamptz; moment timestamptz; day_len integer; per_round boolean; d int; px bigint; val bigint; basis_part bigint;
 balance bigint; code text; budget jsonb; gmax constant bigint:=100000000000;
begin
 select * into ss from ckq_game_round_private.blind_live_sessions where id=p_id;
 if not found or ss.closed_at is not null then return; end if;
 -- Shared account lock precedes any session/order/holding mutation.
 select game_cents into strict balance from ckq_replay_private.accounts where id=ss.account_id for update;
 select * into strict ss from ckq_game_round_private.blind_live_sessions where id=p_id;
 if ss.closed_at is not null then return; end if;
 select m.payload,s.starts_at,m.day_seconds,m.round_quota into strict p,starts,day_len,per_round from ckq_game_round_private.market_rounds m
  join ckq_game_round_private.seasons s using(season_id) where m.season_id=ss.season_id;
 moment:=clock_timestamp();d:=least(20,floor(extract(epoch from moment-starts)/day_len)::int);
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
      elsif per_round then
       budget:=ckq_game_round_private.use_blind_round_budget(ss.season_id,ss.account_id,val);
       if budget->>'status'<>'recorded' then code:='round_limit'; end if;
      else
       -- A late process must not move yesterday's buy into today's allowance.
       if ((starts+o.target*make_interval(secs=>day_len)) at time zone 'Asia/Seoul')::date<>(clock_timestamp() at time zone 'Asia/Seoul')::date then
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
       values(p_id,o.rid,p->'symbols'->o.alias->>'ticker',h.partial_pnl+val-basis_part,starts+o.target*make_interval(secs=>day_len));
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
      starts+make_interval(secs=>20*day_len),moment);
    update ckq_replay_private.accounts set game_cents=game_cents+val where id=ss.account_id returning game_cents into strict balance;
    delete from ckq_game_round_private.blind_live_holdings where sid=p_id and alias=h.alias;
  end loop;
  if not exists(select 1 from ckq_game_round_private.blind_live_holdings where sid=p_id) then
    update ckq_game_round_private.blind_live_sessions set closed_at=starts+make_interval(secs=>20*day_len) where id=p_id;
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
 acct uuid; s uuid; begin_at timestamptz; payload jsonb; pub boolean; day_len integer; per_round boolean; tick int; i int; quota jsonb; existing ckq_game_round_private.blind_live_orders%rowtype;
 outcome text:='ready';
begin
 if p_action is null or p_action not in ('status','submit','cancel') then return jsonb_build_object('status','invalid_input');end if;
 select game_account_id into acct from ckq_game_round_private.device_guest_wallets where device_hash=p_digest and character_id=p_character;
 if not found then
   select account_id into acct from ckq_game_round_private.admin_blind_wallet where device_hash=p_digest and character_id=p_character;
 end if;
 if acct is null then return jsonb_build_object('status','unavailable');end if;
 select t.starts_at,m.payload,m.published,m.day_seconds,m.round_quota into begin_at,payload,pub,day_len,per_round from ckq_game_round_private.market_rounds m join ckq_game_round_private.seasons t using(season_id)
 where m.season_id=p_season;
 if not found then return jsonb_build_object('status','unavailable');end if;
 perform 1 from ckq_replay_private.accounts where id=acct for update;
 select id into s from ckq_game_round_private.blind_live_sessions where season_id=p_season and account_id=acct;
 if s is not null then perform ckq_game_round_private.blind_live_process(s);end if;
 tick:=floor(extract(epoch from clock_timestamp()-begin_at)/day_len)::int;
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
 if per_round then
   quota:=ckq_game_round_private.use_blind_round_budget(p_season,acct,null);
 else
   quota:=ckq_game_round_private.use_paper_buy_budget(acct,null,null);
 end if;
 return jsonb_build_object('status',outcome,'season_id',p_season,'game_cents',(select game_cents from ckq_replay_private.accounts where id=acct),
  'quota_scope',case when per_round then 'round' else 'daily' end,
  'remaining_cents',quota->'remaining_cents','cap_cents',quota->'cap_cents','order_open',pub and tick between 0 and 18,
  'realized',ckq_game_round_private.blind_live_realized(s),
  'holdings',coalesce((select jsonb_agg(jsonb_build_object('alias',chr(alias+65),'qty',qty,'basis',basis) order by alias)
     from ckq_game_round_private.blind_live_holdings where sid=s),'[]'::jsonb),
  'orders',coalesce((select jsonb_agg(jsonb_build_object('id',rid,'alias',chr(alias+65),'qty',qty,'side',side,'day',target+1,'state',state,'reason',reason,'fill_cents',fill_cents) order by seq desc)
     from (select * from ckq_game_round_private.blind_live_orders where sid=s order by seq desc limit 40) o),'[]'::jsonb));
end;
$function$;
CREATE OR REPLACE FUNCTION public.ckq_blind_admin_reset(p_digest text, p_character uuid, p_action text, p_token text, p_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 ids uuid[]; token text; at_time timestamptz; result jsonb;
 rounds integer; orders integer;
 prior ckq_game_round_private.blind_reset_receipts%rowtype;
begin
 if not exists(
  select 1 from ckq_game_round_private.blind_control_operators c
   join ckq_game_round_private.admin_blind_wallet a on a.character_id=c.character_id and a.device_hash=c.device_hash
  where c.character_id=p_character and c.device_hash=p_digest and a.account_id is not null and a.slot='admin_pilot'
 ) then return jsonb_build_object('status','not_authorized');end if;
 if p_action is null or p_action not in ('preview','reset') then return jsonb_build_object('status','invalid');end if;
 if p_action='reset' then
  if p_request is null or p_token is null or p_token !~ '^[0-9a-f]{32}$' then return jsonb_build_object('status','invalid');end if;
  perform pg_advisory_xact_lock(17695031);
  select * into prior from ckq_game_round_private.blind_reset_receipts where request_id=p_request;
  if found then
   if prior.actor_id<>p_character or prior.fingerprint<>p_token then return jsonb_build_object('status','changed');end if;
   return jsonb_build_object('status','reset','rounds',prior.round_count,'orders',prior.order_count);
  end if;
  lock table ckq_game_round_private.market_rounds in share row exclusive mode;
 end if;
 at_time:=clock_timestamp();
 select coalesce(array_agg(m.season_id order by m.season_id),array[]::uuid[]),
   md5(coalesce(string_agg(m.season_id::text||':'||m.published::text||':'||extract(epoch from s.starts_at)::text,',' order by m.season_id),''))
 into ids,token from ckq_game_round_private.market_rounds m
 join ckq_game_round_private.seasons s using(season_id);
 rounds:=cardinality(ids);
 if rounds=0 then return jsonb_build_object('status','empty','rounds',0,'orders',0);end if;
 if exists(select 1 from ckq_game_round_private.market_rounds m join ckq_game_round_private.seasons s using(season_id)
    where m.season_id=any(ids) and m.published and s.starts_at<=at_time+interval '1 minute' and s.starts_at+make_interval(secs=>20*m.day_seconds)>at_time)
 or exists(select 1 from ckq_game_round_private.blind_live_sessions s where s.season_id=any(ids) and s.closed_at is null)
 or exists(select 1 from ckq_game_round_private.blind_live_holdings h join ckq_game_round_private.blind_live_sessions s on s.id=h.sid where s.season_id=any(ids))
 then return jsonb_build_object('status','settling');end if;
 if exists(select 1 from ckq_game_round_private.admissions a where a.season_id=any(ids))
 or exists(select 1 from ckq_replay_private.settlements q where q.season_id=any(ids))
 then return jsonb_build_object('status','shared_round');end if;
 select count(*) into orders from ckq_game_round_private.blind_live_orders o
  join ckq_game_round_private.blind_live_sessions s on s.id=o.sid where s.season_id=any(ids);
 if p_action='preview' then return jsonb_build_object('status','ready','token',token,'rounds',rounds,'orders',orders);end if;
 if p_token is distinct from token then return jsonb_build_object('status','changed');end if;

 -- Undo only precisely attributable blind buy use of a shared quota; never touch the wallet or unrelated fills.
 with removed as (
  delete from ckq_game_round_private.paper_buy_fills f using ckq_game_round_private.blind_live_orders o,
    ckq_game_round_private.blind_live_sessions sess,ckq_game_round_private.seasons season,ckq_game_round_private.market_rounds market_row
   where sess.season_id=any(ids) and season.season_id=sess.season_id and market_row.season_id=sess.season_id and not market_row.round_quota and o.sid=sess.id
    and o.side='buy' and o.state='filled' and o.fill_cents is not null and f.fill_id=o.rid
    and f.account_id=sess.account_id and f.amount_cents=o.fill_cents*o.qty
    and f.kst_day=((season.starts_at+o.target*make_interval(secs=>market_row.day_seconds)) at time zone 'Asia/Seoul')::date
   returning f.account_id,f.kst_day,f.amount_cents
 ), totals as (
  select account_id,kst_day,sum(amount_cents)::bigint amount from removed group by account_id,kst_day
 )
 update ckq_game_round_private.paper_buy_days d
   set used_cents=d.used_cents-t.amount from totals t where t.account_id=d.account_id and t.kst_day=d.kst_day;
 delete from ckq_game_round_private.paper_review_claims q using ckq_game_round_private.blind_live_sessions s
   where q.blind_session_id=s.id and s.season_id=any(ids);
 delete from ckq_game_round_private.blind_live_orders o using ckq_game_round_private.blind_live_sessions s
   where o.sid=s.id and s.season_id=any(ids);
 delete from ckq_game_round_private.blind_live_closes o using ckq_game_round_private.blind_live_sessions s
   where o.sid=s.id and s.season_id=any(ids);
 delete from ckq_game_round_private.blind_live_sessions s where s.season_id=any(ids);
 delete from ckq_game_round_private.market_rounds m where m.season_id=any(ids);
 delete from ckq_game_round_private.seasons s where s.season_id=any(ids);
 insert into ckq_game_round_private.blind_reset_receipts(request_id,actor_id,fingerprint,round_count,order_count)
   values(p_request,p_character,token,rounds,orders);
 return jsonb_build_object('status','reset','rounds',rounds,'orders',orders);
end;
$function$;

select pg_advisory_xact_lock(17695031);

alter table ckq_game_round_private.blind_auto_slots drop constraint blind_auto_slots_slot_minute_check;
alter table ckq_game_round_private.blind_auto_slots add constraint blind_auto_slots_slot_minute_check
  check(slot_minute in (630,750,810,930,1050,1140,1170,1290,1320));

-- One schedule source for both cron and the authorized admin display.
create function ckq_game_round_private.blind_auto_slot_schedule()
returns table(minute_no integer,label text)
language sql immutable set search_path to '' as $fn$
 values (630,'10:30'),(810,'13:30'),(930,'15:30'),(1050,'17:30'),(1170,'19:30'),(1290,'21:30');
$fn$;
revoke all on function ckq_game_round_private.blind_auto_slot_schedule() from public,anon,authenticated,service_role;

create or replace function public.ckq_blind_auto_admin(p_device_hash text,p_character uuid,p_action text)
returns jsonb language plpgsql security definer set search_path to '' as $fn$
declare active boolean; result record; remaining integer;
begin
 if p_device_hash is null or p_device_hash !~ '^[a-f0-9]{64}$' or p_character is null
   or p_action is null or p_action not in ('status','off') then return jsonb_build_object('status','unavailable'); end if;
 perform pg_advisory_xact_lock(17695031);
 if not exists(
  select 1 from ckq_game_round_private.blind_control_operators g
  join ckq_game_round_private.admin_blind_wallet a using(character_id,device_hash)
  where g.character_id=p_character and g.device_hash=p_device_hash and a.account_id is not null
 ) then return jsonb_build_object('status','unavailable'); end if;
 if p_action='off' then perform ckq_game_round_private.set_blind_auto_enabled(false); end if;
 select enabled into strict active from ckq_game_round_private.blind_auto_state where singleton;
 select count(*)::integer into remaining from ckq_game_round_private.blind_launch_candidates where consumed_at is null;
 select * into result from ckq_game_round_private.blind_auto_slots order by kst_day desc,slot_minute desc limit 1;
 return jsonb_build_object('status','ready','enabled',active,'remaining',remaining,
   'timezone','Asia/Seoul','slots',(select jsonb_agg(t.label order by t.minute_no) from ckq_game_round_private.blind_auto_slot_schedule() t),
   'last_outcome',result.outcome,'last_planned_at',result.planned_at);
end;
$fn$;

create or replace function ckq_game_round_private.blind_auto_tick(p_now timestamptz default null)
returns text language plpgsql security definer set search_path to '' as $fn$
declare
  opt ckq_game_round_private.blind_auto_state%rowtype;
  draft ckq_game_round_private.blind_launch_candidates%rowtype;
  n timestamptz; local_day date; start_at timestamptz; slot integer; s uuid;
begin
  perform pg_advisory_xact_lock(17695031);
  select * into strict opt from ckq_game_round_private.blind_auto_state where singleton;
  if not opt.enabled then return 'off'; end if;
  n:=coalesce(p_now,clock_timestamp());
  local_day:=(n at time zone 'Asia/Seoul')::date;
  select v.minute_no, v.begins into slot,start_at
  from (
    select x.minute_no,
      (local_day+make_interval(mins=>x.minute_no)) at time zone 'Asia/Seoul' as begins
    from ckq_game_round_private.blind_auto_slot_schedule() x
  ) v
  where n>=v.begins-interval '1 minute' and n<v.begins+interval '1 minute' and opt.enabled_at<=v.begins
  order by v.begins limit 1;
  if not found then return 'outside_slot'; end if;
  if exists(select 1 from ckq_game_round_private.blind_auto_slots where kst_day=local_day and slot_minute=slot)
  then return 'already_processed'; end if;
  -- Compare real intervals; historical 30-second-clock rounds keep their original duration.
  if exists(select 1 from ckq_game_round_private.seasons t
      join ckq_game_round_private.market_rounds m using(season_id)
      where m.published and t.starts_at<start_at+interval '20 minutes'
        and t.starts_at+make_interval(secs=>m.day_seconds*20)>start_at) then
    insert into ckq_game_round_private.blind_auto_slots values(local_day,slot,start_at,n,'skipped_overlap',null);
    return 'skipped_overlap';
  end if;
  select * into draft from ckq_game_round_private.blind_launch_candidates
    where consumed_at is null order by prepared_at,candidate_id limit 1 for update;
  if not found then
    insert into ckq_game_round_private.blind_auto_slots values(local_day,slot,start_at,n,'no_candidate',null);
    return 'no_candidate';
  end if;
  -- Legacy competition buy-in remains disabled; only blind G trading uses this round.
  insert into ckq_game_round_private.seasons(starts_at,stake_cents,accepting)
    values(start_at,1,false) returning season_id into s;
  insert into ckq_game_round_private.market_rounds(season_id,payload,published,day_seconds)
    values(s,draft.payload,true,60);
  update ckq_game_round_private.blind_launch_candidates
    set consumed_at=n,launched_season_id=s where candidate_id=draft.candidate_id;
  insert into ckq_game_round_private.blind_auto_slots values(local_day,slot,start_at,n,'launched',s);
  return 'launched';
end;
$fn$;

commit;
