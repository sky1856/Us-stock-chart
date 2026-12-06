-- Private, read-only chart context. Never use these bars for orders or settlement.
create table if not exists ckq_game_round_private.blind_chart_lead (
 day_one date not null,
 ticker text not null check (ticker ~ '^[A-Z][A-Z0-9.-]{0,14}$'),
 first_open numeric not null check (first_open > 0),
 bars jsonb not null check (jsonb_typeof(bars)='array' and jsonb_array_length(bars)=10),
 primary key (day_one,ticker,first_open)
);
alter table ckq_game_round_private.blind_chart_lead enable row level security;
revoke all on table ckq_game_round_private.blind_chart_lead from public,anon,authenticated;

create or replace function ckq_game_round_private.blind_chart_add_lead(p_view jsonb,p_round jsonb)
returns jsonb language sql stable set search_path to '' as $function$
 select case when p_view->>'status' in ('open','ended') and jsonb_typeof(p_view->'symbols')='array' then
  jsonb_set(p_view,'{symbols}',coalesce((
   select jsonb_agg(v.symbol || case when l.bars is null then '{}'::jsonb else
    jsonb_build_object('prehistory',(
     select jsonb_agg(jsonb_build_object(
      'open',b.bar->'open','high',b.bar->'high','low',b.bar->'low',
      'close',b.bar->'close','averages',b.bar->'averages'
     ) order by b.n)
     from jsonb_array_elements(l.bars) with ordinality b(bar,n)
    )) end order by v.n)
   from jsonb_array_elements(p_view->'symbols') with ordinality v(symbol,n)
   left join ckq_game_round_private.blind_chart_lead l
    on l.day_one=(p_round->'calendar'->>0)::date
    and l.ticker=p_round->'symbols'->((v.n-1)::int)->>'ticker'
    and l.first_open=(p_round->'symbols'->((v.n-1)::int)->'candles'->0->>'open')::numeric
  ),'[]'::jsonb))
  else p_view end;
$function$;
revoke all on function ckq_game_round_private.blind_chart_add_lead(jsonb,jsonb) from public,anon,authenticated;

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
  return ckq_game_round_private.blind_chart_add_lead(ckq_game_round_private.market_response(market,begins,server_now,day_len),market)
    || jsonb_build_object('season_id',id,'server_now',server_now,'day_seconds',day_len,'duration_seconds',20*day_len,'quota_scope',case when per_round then 'round' else 'daily' end)
    || ckq_game_round_private.blind_next_public_round(server_now);
end;
$function$;

-- Preserve the existing service-only market RPC exposure.
revoke all on function public.ckq_blind_game_market_view() from public,anon,authenticated;
grant execute on function public.ckq_blind_game_market_view() to service_role;
