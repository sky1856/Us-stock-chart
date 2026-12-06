begin;
-- One verified owner device; never authorize an ordinary guest or a local PIN alone.
create table ckq_game_round_private.blind_control_operators(
 character_id uuid primary key, device_hash text not null unique check(device_hash ~ '^[a-f0-9]{64}$')
);
alter table ckq_game_round_private.blind_control_operators enable row level security;
revoke all on ckq_game_round_private.blind_control_operators from public, anon, authenticated, service_role;
insert into ckq_game_round_private.blind_control_operators(character_id,device_hash)
 select character_id,device_hash from ckq_game_round_private.admin_blind_wallet
 where slot='admin_pilot' and account_id is not null and device_hash is not null;

create table ckq_game_round_private.blind_reset_receipts(
 request_id uuid primary key, actor_id uuid not null, fingerprint text not null,
 round_count integer not null, order_count integer not null, created_at timestamptz not null default clock_timestamp()
);
alter table ckq_game_round_private.blind_reset_receipts enable row level security;
revoke all on ckq_game_round_private.blind_reset_receipts from public, anon, authenticated, service_role;

create function public.ckq_blind_admin_reset(p_digest text,p_character uuid,p_action text,p_token text,p_request uuid)
 returns jsonb language plpgsql security definer set search_path='' as $$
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
    where m.season_id=any(ids) and m.published and s.starts_at<=at_time+interval '1 minute' and s.starts_at+interval '10 minutes'>at_time)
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
    ckq_game_round_private.blind_live_sessions sess,ckq_game_round_private.seasons season
   where sess.season_id=any(ids) and season.season_id=sess.season_id and o.sid=sess.id
    and o.side='buy' and o.state='filled' and o.fill_cents is not null and f.fill_id=o.rid
    and f.account_id=sess.account_id and f.amount_cents=o.fill_cents*o.qty
    and f.kst_day=((season.starts_at+o.target*interval '30 seconds') at time zone 'Asia/Seoul')::date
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
$$;
revoke all on function public.ckq_blind_admin_reset(text,uuid,text,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ckq_blind_admin_reset(text,uuid,text,text,uuid) to service_role;
commit;
