begin;
create function ckq_game_round_private.blind_next_public_round(p_now timestamptz)
returns jsonb language plpgsql stable set search_path='' as $$
declare next_at timestamptz; auto_on boolean;
begin
 select s.starts_at into next_at from ckq_game_round_private.market_rounds m
 join ckq_game_round_private.seasons s using(season_id)
 where m.published and s.starts_at>p_now order by s.starts_at limit 1;
 if found then return jsonb_build_object('next_state','scheduled','next_starts_at',next_at); end if;

 select enabled into auto_on from ckq_game_round_private.blind_auto_state where singleton;
 if not coalesce(auto_on,false) then return jsonb_build_object('next_state','manual');end if;
 if not exists(select 1 from ckq_game_round_private.blind_launch_candidates where consumed_at is null)
 then return jsonb_build_object('next_state','no_data');end if;

 select source.begins into next_at
 from (
  select d.day, slot.minute_no,
        (d.day+make_interval(mins=>slot.minute_no)) at time zone 'Asia/Seoul' as begins
  from (
    select (p_now at time zone 'Asia/Seoul')::date as day
    union all select (p_now at time zone 'Asia/Seoul')::date+1
  ) d
  cross join ckq_game_round_private.blind_auto_slot_schedule() slot
 ) source
 where source.begins>p_now
 and not exists(select 1 from ckq_game_round_private.blind_auto_slots receipt
    where receipt.kst_day=source.day and receipt.slot_minute=source.minute_no)
 and not exists(select 1 from ckq_game_round_private.market_rounds m
   join ckq_game_round_private.seasons s using(season_id)
   where m.published and s.starts_at<source.begins+interval '20 minutes'
   and s.starts_at+make_interval(secs=>m.day_seconds*20)>source.begins)
 order by source.begins limit 1;
 if found then return jsonb_build_object('next_state','automatic','next_starts_at',next_at);end if;
 return jsonb_build_object('next_state','unavailable');
end;
$$;
revoke all on function ckq_game_round_private.blind_next_public_round(timestamptz) from public,anon,authenticated,service_role;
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
  if not found then return jsonb_build_object('status','unavailable') || ckq_game_round_private.blind_next_public_round(server_now); end if;
  return ckq_game_round_private.market_response(market,begins,server_now,day_len)
    || jsonb_build_object('season_id',id,'server_now',server_now,'day_seconds',day_len,'duration_seconds',20*day_len,'quota_scope',case when per_round then 'round' else 'daily' end)
    || ckq_game_round_private.blind_next_public_round(server_now);
end;
$function$;
commit;
