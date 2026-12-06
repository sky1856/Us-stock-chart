begin;

-- A private prepared snapshot is neither a public round nor a trade record.
create function ckq_game_round_private.valid_blind_launch_candidate(p jsonb)
returns boolean language plpgsql immutable set search_path to '' as $fn$
declare
 s jsonb; c jsonb; a jsonb; v jsonb; label text; d date; last_day date;
 tickers text[] := '{}'; o numeric; h numeric; l numeric; cl numeric; first_open numeric;
begin
 if jsonb_typeof(p) is distinct from 'object'
   or jsonb_typeof(p->'symbols') is distinct from 'array'
   or jsonb_typeof(p->'calendar') is distinct from 'array' then return false; end if;
 if jsonb_array_length(p->'symbols')<>10 or jsonb_array_length(p->'calendar')<>20 then return false; end if;
 for v in select value from jsonb_array_elements(p->'calendar') loop
  if jsonb_typeof(v) is distinct from 'string' or (v #>> '{}') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return false; end if;
  d:=(v #>> '{}')::date;
  if last_day is not null and d<=last_day then return false; end if;
  last_day:=d;
 end loop;
 for s in select value from jsonb_array_elements(p->'symbols') loop
  label:=s->>'ticker';
  if jsonb_typeof(s) is distinct from 'object' or jsonb_typeof(s->'ticker') is distinct from 'string'
    or label !~ '^[A-Z][A-Z0-9.-]{0,14}$' or label=any(tickers)
    or jsonb_typeof(s->'name') is distinct from 'string' or char_length(btrim(s->>'name')) not between 1 and 150
    or jsonb_typeof(s->'candles') is distinct from 'array' then return false; end if;
  if jsonb_array_length(s->'candles')<>20 then return false; end if;
  tickers:=array_append(tickers,label);
  first_open:=null;
  for c in select value from jsonb_array_elements(s->'candles') with ordinality order by ordinality
    -- ordinality is used explicitly so normalization matches candle zero
  loop
   if jsonb_typeof(c->'open') is distinct from 'number' or jsonb_typeof(c->'high') is distinct from 'number'
     or jsonb_typeof(c->'low') is distinct from 'number' or jsonb_typeof(c->'close') is distinct from 'number'
     or jsonb_typeof(c->'averages') is distinct from 'array' then return false; end if;
   if jsonb_array_length(c->'averages')<>5 then return false; end if;
   o:=(c->>'open')::numeric; h:=(c->>'high')::numeric; l:=(c->>'low')::numeric; cl:=(c->>'close')::numeric;
   if first_open is null then first_open:=o; end if;
   if l<=0 or h>1000000000 or l>least(o,cl) or h<greatest(o,cl)
     or first_open<=0 or h>10000*first_open then return false; end if;
   for a in select value from jsonb_array_elements(c->'averages') loop
    if jsonb_typeof(a) is distinct from 'number' then return false; end if;
    if (a #>> '{}')::numeric<=0 or (a #>> '{}')::numeric>1000000000 then return false; end if;
   end loop;
  end loop;
 end loop;
 return true;
exception when invalid_datetime_format or datetime_field_overflow or invalid_text_representation or numeric_value_out_of_range then
 return false;
end;
$fn$;
revoke all on function ckq_game_round_private.valid_blind_launch_candidate(jsonb) from public,anon,authenticated;

create table ckq_game_round_private.blind_launch_candidates (
 candidate_id uuid primary key default gen_random_uuid(),
 payload jsonb not null check(ckq_game_round_private.valid_blind_launch_candidate(payload)),
 prepared_at timestamptz not null default clock_timestamp(),
 consumed_at timestamptz,
 launched_season_id uuid unique,
 check ((consumed_at is null)=(launched_season_id is null))
);
alter table ckq_game_round_private.blind_launch_candidates enable row level security;
revoke all on ckq_game_round_private.blind_launch_candidates from public,anon,authenticated,service_role;
-- Deliberately no FK into live seasons: test reset does not erase a used snapshot's consumption mark.
create function ckq_game_round_private.blind_launch_dataset_key(p jsonb)
returns text language sql immutable set search_path to '' as $fn$
 select md5(jsonb_build_object('calendar',p->'calendar','tickers',
   (select jsonb_agg(x->>'ticker' order by x->>'ticker')
      from jsonb_array_elements(p->'symbols') x))::text);
$fn$;
revoke all on function ckq_game_round_private.blind_launch_dataset_key(jsonb) from public,anon,authenticated;
-- Reordering aliases or editing prices cannot republish the same ticker set and date window.
create unique index ckq_blind_snapshot_no_reuse on ckq_game_round_private.blind_launch_candidates
 ((ckq_game_round_private.blind_launch_dataset_key(payload)));

create function public.ckq_blind_launch_control(p_device_hash text,p_character uuid,p_action text,p_candidate uuid,p_revision text)
returns jsonb language plpgsql security definer set search_path to '' as $fn$
declare
 now_at timestamptz; starts timestamptz; s uuid;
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
   select t.starts_at into starts from ckq_game_round_private.seasons t join ckq_game_round_private.market_rounds m using(season_id)
   where t.season_id=row_data.launched_season_id and m.published;
   if not found then return jsonb_build_object('status','already_consumed'); end if;
   return jsonb_build_object('status','already_launched','season_id',row_data.launched_season_id,'starts_at',starts,'ends_at',starts+interval '10 minutes');
  end if;
 end if;
 select t.starts_at into starts from ckq_game_round_private.seasons t join ckq_game_round_private.market_rounds m using(season_id)
 where m.published and t.starts_at+interval '10 minutes'>now_at order by t.starts_at limit 1;
 if found then return jsonb_build_object('status','active','starts_at',starts,'ends_at',starts+interval '10 minutes'); end if;
 if p_action='preview' then
  select * into row_data from ckq_game_round_private.blind_launch_candidates
   where consumed_at is null order by prepared_at,candidate_id limit 1;
  if not found then return jsonb_build_object('status','no_candidate'); end if;
  return jsonb_build_object('status','ready','candidate_id',row_data.candidate_id,'revision',md5(row_data.payload::text),
   'market_count',10,'wait_seconds',60,'duration_seconds',600);
 end if;
 starts:=now_at+interval '60 seconds';
 -- The old entry-cost competition remains disabled; this round accepts only device G orders.
 insert into ckq_game_round_private.seasons(starts_at,stake_cents,accepting)
  values(starts,1,false) returning season_id into s;
 insert into ckq_game_round_private.market_rounds(season_id,payload,published)
  values(s,row_data.payload,true);
 update ckq_game_round_private.blind_launch_candidates set consumed_at=now_at,launched_season_id=s
  where candidate_id=row_data.candidate_id;
 return jsonb_build_object('status','launched','season_id',s,'starts_at',starts,'ends_at',starts+interval '10 minutes');
end;
$fn$;
revoke all on function public.ckq_blind_launch_control(text,uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.ckq_blind_launch_control(text,uuid,text,uuid,text) to service_role;

commit;
