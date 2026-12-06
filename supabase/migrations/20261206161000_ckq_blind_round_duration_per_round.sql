begin;
-- Retain the 30-second clock for all pre-existing rounds. Freeze the duration on each new row.
select pg_advisory_xact_lock(17695031);
alter table ckq_game_round_private.market_rounds add column day_seconds integer not null default 30 check(day_seconds in (30,60));
alter table ckq_game_round_private.market_rounds alter column day_seconds set default 60;
CREATE OR REPLACE FUNCTION ckq_game_round_private.market_response(p_round jsonb, p_start timestamp with time zone, p_now timestamp with time zone, p_day_seconds integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare
  d int;
  ending timestamptz := p_start + make_interval(secs=>20*p_day_seconds);
  result jsonb;
begin
  if p_now < p_start then return jsonb_build_object('status','waiting','starts_at',p_start,'ends_at',ending); end if;
  d := case when p_now >= ending then 20 else floor(extract(epoch from p_now-p_start)/p_day_seconds)::int end;
  select jsonb_agg(
    jsonb_build_object(
      'alias', substr('ABCDEFGHIJ', s.n::int, 1),
      'history', coalesce(h.candles,'[]'::jsonb)
    ) || case when p_now >= ending then jsonb_build_object('ticker',s.x->>'ticker','name',s.x->>'name')
              else jsonb_build_object('open',s.x->'candles'->d->'open') end
    order by s.n
  ) into result
  from jsonb_array_elements(p_round->'symbols') with ordinality as s(x,n)
  cross join lateral (
    select jsonb_agg(jsonb_build_object(
      'day', b.n, 'open',b.x->'open', 'high',b.x->'high', 'low',b.x->'low',
      'close',b.x->'close', 'averages',b.x->'averages'
    ) order by b.n) as candles
    from jsonb_array_elements(s.x->'candles') with ordinality as b(x,n)
    where b.n<=d
  ) h;
  if p_now >= ending then
    return jsonb_build_object('status','ended','day',20,'ends_at',ending,'symbols',result,'calendar',p_round->'calendar');
  end if;
  return jsonb_build_object('status','open','day',d+1,'ends_at',ending,
    'next_at',p_start+(d+1)*make_interval(secs=>p_day_seconds),'symbols',result);
end;
$function$;
revoke all on function ckq_game_round_private.market_response(jsonb,timestamptz,timestamptz,integer) from public,anon,authenticated,service_role;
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
  server_now timestamptz := statement_timestamp();
begin
  select s.season_id,s.starts_at,r.payload,r.day_seconds into id,begins,market,day_len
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
    || jsonb_build_object('season_id',id,'server_now',server_now,'day_seconds',day_len,'duration_seconds',20*day_len);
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
 p jsonb; starts timestamptz; moment timestamptz; day_len integer; d int; px bigint; val bigint; basis_part bigint;
 balance bigint; code text; budget jsonb; gmax constant bigint:=100000000000;
begin
 select * into ss from ckq_game_round_private.blind_live_sessions where id=p_id;
 if not found or ss.closed_at is not null then return; end if;
 -- Shared account lock precedes any session/order/holding mutation.
 select game_cents into strict balance from ckq_replay_private.accounts where id=ss.account_id for update;
 select * into strict ss from ckq_game_round_private.blind_live_sessions where id=p_id;
 if ss.closed_at is not null then return; end if;
 select m.payload,s.starts_at,m.day_seconds into strict p,starts,day_len from ckq_game_round_private.market_rounds m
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
CREATE OR REPLACE FUNCTION ckq_game_round_private.blind_live_process_due()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r record; touched integer:=0; moment timestamptz:=statement_timestamp();
begin
 for r in select x.id from ckq_game_round_private.blind_live_sessions x
   join ckq_game_round_private.seasons s using(season_id)
   join ckq_game_round_private.market_rounds m using(season_id)
   where x.closed_at is null and (
    (s.starts_at+make_interval(secs=>20*m.day_seconds)<=moment and not exists(
       select 1 from ckq_game_round_private.blind_live_holdings h join ckq_replay_private.accounts a on a.id=x.account_id
       where h.sid=x.id and a.game_cents>=100000000000
    )) or exists(select 1 from ckq_game_round_private.blind_live_orders o where o.sid=x.id and o.state='queued'
         and s.starts_at+o.target*make_interval(secs=>m.day_seconds)<=moment))
   order by x.account_id,x.id limit 30
 loop
  perform ckq_game_round_private.blind_live_process(r.id);
  touched:=touched+1;
 end loop;
 return touched;
end;
$function$;
CREATE OR REPLACE FUNCTION public.ckq_device_blind_orders(p_digest text, p_character uuid, p_season uuid, p_action text, p_req uuid, p_alias text, p_side text, p_qty integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 acct uuid; s uuid; begin_at timestamptz; payload jsonb; pub boolean; day_len integer; tick int; i int; quota jsonb; existing ckq_game_round_private.blind_live_orders%rowtype;
 outcome text:='ready';
begin
 if p_action is null or p_action not in ('status','submit','cancel') then return jsonb_build_object('status','invalid_input');end if;
 select game_account_id into acct from ckq_game_round_private.device_guest_wallets where device_hash=p_digest and character_id=p_character;
 if not found then
   select account_id into acct from ckq_game_round_private.admin_blind_wallet where device_hash=p_digest and character_id=p_character;
 end if;
 if acct is null then return jsonb_build_object('status','unavailable');end if;
 select t.starts_at,m.payload,m.published,m.day_seconds into begin_at,payload,pub,day_len from ckq_game_round_private.market_rounds m join ckq_game_round_private.seasons t using(season_id)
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
   where sess.season_id=any(ids) and season.season_id=sess.season_id and market_row.season_id=sess.season_id and o.sid=sess.id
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
CREATE OR REPLACE FUNCTION public.ckq_blind_launch_control(p_device_hash text, p_character uuid, p_action text, p_candidate uuid, p_revision text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 now_at timestamptz; starts timestamptz; s uuid; day_len integer;
 row_data ckq_game_round_private.blind_launch_candidates%rowtype;
begin
 if p_device_hash is null or p_device_hash !~ '^[a-f0-9]{64}$' or p_character is null
   or p_action is null or p_action not in ('preview','launch') then return jsonb_build_object('status','unavailable'); end if;
 perform pg_advisory_xact_lock(17695031);
 if not exists(
  select 1 from ckq_game_round_private.blind_control_operators g
  join ckq_game_round_private.admin_blind_wallet a using(character_id,device_hash)
  where g.character_id=p_character and g.device_hash=p_device_hash and a.account_id is not null
 ) then return jsonb_build_object('status','unavailable'); end if;
 now_at:=clock_timestamp();
 if p_action='launch' then
  if p_candidate is null or p_revision is null or p_revision !~ '^[a-f0-9]{32}$' then return jsonb_build_object('status','candidate_changed'); end if;
  select * into row_data from ckq_game_round_private.blind_launch_candidates where candidate_id=p_candidate for update;
  if not found or md5(row_data.payload::text)<>p_revision then return jsonb_build_object('status','candidate_changed'); end if;
  if row_data.consumed_at is not null then
   select t.starts_at,m.day_seconds into starts,day_len from ckq_game_round_private.seasons t join ckq_game_round_private.market_rounds m using(season_id)
   where t.season_id=row_data.launched_season_id and m.published;
   if not found then return jsonb_build_object('status','already_consumed'); end if;
   return jsonb_build_object('status','already_launched','season_id',row_data.launched_season_id,'starts_at',starts,'ends_at',starts+make_interval(secs=>20*day_len));
  end if;
 end if;
 select t.starts_at,m.day_seconds into starts,day_len from ckq_game_round_private.seasons t join ckq_game_round_private.market_rounds m using(season_id)
 where m.published and t.starts_at+make_interval(secs=>20*m.day_seconds)>now_at order by t.starts_at limit 1;
 if found then return jsonb_build_object('status','active','starts_at',starts,'ends_at',starts+make_interval(secs=>20*day_len)); end if;
 if p_action='preview' then
  select * into row_data from ckq_game_round_private.blind_launch_candidates
   where consumed_at is null order by prepared_at,candidate_id limit 1;
  if not found then return jsonb_build_object('status','no_candidate'); end if;
  return jsonb_build_object('status','ready','candidate_id',row_data.candidate_id,'revision',md5(row_data.payload::text),
   'market_count',10,'wait_seconds',60,'duration_seconds',1200);
 end if;
 starts:=now_at+interval '60 seconds';
 -- The old entry-cost competition remains disabled; this round accepts only device G orders.
 insert into ckq_game_round_private.seasons(starts_at,stake_cents,accepting)
  values(starts,1,false) returning season_id into s;
 insert into ckq_game_round_private.market_rounds(season_id,payload,published)
  values(s,row_data.payload,true) returning day_seconds into day_len;
 update ckq_game_round_private.blind_launch_candidates set consumed_at=now_at,launched_season_id=s
  where candidate_id=row_data.candidate_id;
 return jsonb_build_object('status','launched','season_id',s,'starts_at',starts,'ends_at',starts+make_interval(secs=>20*day_len));
end;
$function$;
commit;
