begin;

-- Global HQ control, not a wallet/character preference. Deployment never enables it.
create table ckq_game_round_private.blind_auto_state (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false,
  enabled_at timestamptz,
  changed_at timestamptz not null default clock_timestamp(),
  check(enabled = (enabled_at is not null))
);
insert into ckq_game_round_private.blind_auto_state(singleton) values(true);
alter table ckq_game_round_private.blind_auto_state enable row level security;
revoke all on ckq_game_round_private.blind_auto_state from public,anon,authenticated,service_role;

-- Keep these immutable slot receipts across gameplay resets, just like candidate consumption.
create table ckq_game_round_private.blind_auto_slots (
  kst_day date not null,
  slot_minute integer not null check(slot_minute in (750,1140,1320)),
  planned_at timestamptz not null,
  observed_at timestamptz not null,
  outcome text not null check(outcome in ('launched','skipped_overlap','no_candidate')),
  season_id uuid,
  check((outcome='launched')=(season_id is not null)),
  primary key(kst_day,slot_minute)
);
alter table ckq_game_round_private.blind_auto_slots enable row level security;
revoke all on ckq_game_round_private.blind_auto_slots from public,anon,authenticated,service_role;

-- Only authenticated, scoped HQ control functions may call this (cron merely reads it).
create function ckq_game_round_private.set_blind_auto_enabled(p_enabled boolean)
returns boolean language plpgsql security definer set search_path to '' as $fn$
declare v_now timestamptz;
begin
 if p_enabled is null then raise exception 'invalid state'; end if;
 perform pg_advisory_xact_lock(17695031);
 v_now:=clock_timestamp();
 update ckq_game_round_private.blind_auto_state
 set enabled=p_enabled,enabled_at=case when p_enabled then v_now else null end,changed_at=v_now
 where singleton and enabled is distinct from p_enabled;
 return p_enabled;
end;
$fn$;
revoke all on function ckq_game_round_private.set_blind_auto_enabled(boolean) from public,anon,authenticated,service_role;

create function public.ckq_blind_auto_admin(p_device_hash text,p_character uuid,p_action text)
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
   'timezone','Asia/Seoul','slots',jsonb_build_array('12:30','19:00','22:00'),
   'last_outcome',result.outcome,'last_planned_at',result.planned_at);
end;
$fn$;
revoke all on function public.ckq_blind_auto_admin(text,uuid,text) from public,anon,authenticated;
grant execute on function public.ckq_blind_auto_admin(text,uuid,text) to service_role;

-- pg_cron calls with no argument. Explicit clock injection is for isolated private verification.
create function ckq_game_round_private.blind_auto_tick(p_now timestamptz default null)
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
    from unnest(array[750,1140,1320]) x(minute_no)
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
revoke all on function ckq_game_round_private.blind_auto_tick(timestamptz) from public,anon,authenticated,service_role;

select cron.schedule('ckq-blind-auto-start','* * * * *','select ckq_game_round_private.blind_auto_tick()');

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
 perform ckq_game_round_private.set_blind_auto_enabled(true);
 return jsonb_build_object('status','launched','season_id',s,'starts_at',starts,'ends_at',starts+make_interval(secs=>20*day_len));
end;
$function$;

commit;
