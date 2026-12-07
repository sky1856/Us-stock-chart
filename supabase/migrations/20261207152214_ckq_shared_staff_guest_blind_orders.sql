-- Common G order lifecycle for device guests, the existing admin test wallet and authorized HQ staff.
-- Does not submit orders, open rounds, change any quota settings, or fund any account.
create function ckq_game_round_private.blind_orders_core(acct uuid,p_season uuid,p_action text,p_req uuid,p_alias text,p_side text,p_qty integer)
returns jsonb language plpgsql security invoker set search_path='' as $core$
declare
 s uuid; begin_at timestamptz; payload jsonb; pub boolean; day_len integer; per_round boolean; tick int; i int; quota jsonb; existing ckq_game_round_private.blind_live_orders%rowtype;
 outcome text:='ready';
begin
 if p_action is null or p_action not in ('status','submit','cancel') then return jsonb_build_object('status','invalid_input');end if;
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
$core$;
revoke all on function ckq_game_round_private.blind_orders_core(uuid,uuid,text,uuid,text,text,integer) from public,anon,authenticated,service_role;

create or replace function public.ckq_device_blind_orders(p_digest text,p_character uuid,p_season uuid,p_action text,p_req uuid,p_alias text,p_side text,p_qty integer)
returns jsonb language plpgsql security definer set search_path='' as $gate$
declare acct uuid;
begin
 if p_action is null or p_action not in ('status','submit','cancel') then return jsonb_build_object('status','invalid_input');end if;
 select game_account_id into acct from ckq_game_round_private.device_guest_wallets where device_hash=p_digest and character_id=p_character;
 if not found then
   select account_id into acct from ckq_game_round_private.admin_blind_wallet where device_hash=p_digest and character_id=p_character;
 end if;
 if acct is null then return jsonb_build_object('status','unavailable');end if;
 return ckq_game_round_private.blind_orders_core(acct,p_season,p_action,p_req,p_alias,p_side,p_qty);
end;
$gate$;
revoke all on function public.ckq_device_blind_orders(text,uuid,uuid,text,uuid,text,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.ckq_device_blind_orders(text,uuid,uuid,text,uuid,text,text,integer) to service_role;

-- Never expose this through the device guest Edge function. The server supplies the authenticated roster actor.
create function public.ckq_hq_staff_blind_orders(p_staff text,p_season uuid,p_action text,p_req uuid,p_alias text,p_side text,p_qty integer)
returns jsonb language plpgsql security definer set search_path='' as $gate$
declare acct uuid;
begin
 if p_action is null or p_action not in ('status','submit','cancel') then return jsonb_build_object('status','invalid_input');end if;
 select game_account_id into acct from ckq_game_round_private.hq_staff_wallet_bindings where staff_key=p_staff for share;
 if acct is null then return jsonb_build_object('status','unavailable');end if;
 return ckq_game_round_private.blind_orders_core(acct,p_season,p_action,p_req,p_alias,p_side,p_qty);
end;
$gate$;
revoke all on function public.ckq_hq_staff_blind_orders(text,uuid,text,uuid,text,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.ckq_hq_staff_blind_orders(text,uuid,text,uuid,text,text,integer) to service_role;
