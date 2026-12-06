-- One private, immutable market snapshot per blind season. No rounds or funds seeded.
create table ckq_game_round_private.market_rounds (
  season_id uuid primary key references ckq_game_round_private.seasons(season_id),
  payload jsonb not null check (
    case when jsonb_typeof(payload->'calendar') = 'array' and jsonb_typeof(payload->'symbols') = 'array'
      then jsonb_array_length(payload->'calendar') = 20 and jsonb_array_length(payload->'symbols') = 10
      else false end
  ),
  published boolean not null default false
);
alter table ckq_game_round_private.market_rounds enable row level security;
revoke all on table ckq_game_round_private.market_rounds from public, anon, authenticated, service_role;

-- Private deterministic projector. p_now is supplied only by the server wrapper.
create function ckq_game_round_private.market_response(p_round jsonb, p_start timestamptz, p_now timestamptz)
returns jsonb language plpgsql immutable set search_path='' as $$
declare
  d int;
  ending timestamptz := p_start + interval '10 minutes';
  result jsonb;
begin
  if p_now < p_start then return jsonb_build_object('status','waiting','starts_at',p_start,'ends_at',ending); end if;
  d := case when p_now >= ending then 20 else floor(extract(epoch from p_now-p_start)/30)::int end;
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
    'next_at',p_start+(d+1)*interval '30 seconds','symbols',result);
end;
$$;
revoke all on function ckq_game_round_private.market_response(jsonb,timestamptz,timestamptz)
  from public, anon, authenticated, service_role;

-- Read-only: there is no client-supplied clock, identity, or round selector.
-- Use POST /rest/v1/rpc/... to prevent caches from replaying stale live views.
create function public.ckq_blind_game_market_view()
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  id uuid;
  begins timestamptz;
  market jsonb;
  server_now timestamptz := statement_timestamp();
begin
  select s.season_id,s.starts_at,r.payload into id,begins,market
  from ckq_game_round_private.market_rounds r
    join ckq_game_round_private.seasons s on s.season_id=r.season_id
  where r.published
  order by
    case when s.starts_at <= server_now and s.starts_at > server_now - interval '10 minutes' then 0
         when s.starts_at > server_now then 1 else 2 end,
    case when s.starts_at > server_now then s.starts_at end asc,
    s.starts_at desc,s.season_id
  limit 1;
  if not found then return jsonb_build_object('status','unavailable'); end if;
  return ckq_game_round_private.market_response(market,begins,server_now)
    || jsonb_build_object('season_id',id,'server_now',server_now);
end;
$$;
revoke all on function public.ckq_blind_game_market_view() from public, anon, authenticated;
grant execute on function public.ckq_blind_game_market_view() to service_role;
