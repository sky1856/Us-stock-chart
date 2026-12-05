begin;
create schema if not exists ckq_research_private;
revoke all on schema ckq_research_private from public, anon, authenticated;
create table ckq_research_private.runs (
  sequence_id bigint generated always as identity primary key,
  run_id text unique not null check(run_id ~ '^[a-f0-9]{64}$'),
  received_at timestamptz not null default clock_timestamp(),
  artifact jsonb not null
);
revoke all on ckq_research_private.runs from public, anon, authenticated;

-- Call only from the trusted collector after independently verifying the scanner digest.
create function public.ckq_append_strategy_replay(p_artifact jsonb)
returns text language plpgsql security definer set search_path = pg_catalog as $$
declare
  m jsonb := p_artifact->'manifest';
  s jsonb := m->'spec';
  rid text := m->>'runId';
  existing jsonb;
begin
  if pg_column_size(p_artifact)>12000000
    or coalesce(rid !~ '^[a-f0-9]{64}$',true)
    or m->>'mode' is distinct from 'historical_paper'
    or coalesce(m#>>'{provenance,sha256}' !~ '^[a-f0-9]{64}$',true)
    or coalesce(m#>>'{provenance,collectorSha256}' !~ '^[a-f0-9]{64}$',true)
    or coalesce(m#>>'{provenance,commit}' !~ '^[a-f0-9]{40}$',true)
    or m#>>'{provenance,repository}' is distinct from 'sky1856/Us-stock-chart'
    or m#>>'{provenance,path}' is distinct from 'scripts/data.js'
    or coalesce(s->>'from' !~ '^\d{4}-\d{2}-\d{2}$',true)
    or coalesce(s->>'to' !~ '^\d{4}-\d{2}-\d{2}$',true)
    or jsonb_typeof(p_artifact->'decisions') is distinct from 'array'
    or jsonb_typeof(p_artifact->'fills') is distinct from 'array'
    or jsonb_typeof(p_artifact->'skipped') is distinct from 'array'
    or jsonb_typeof(p_artifact->'summary') is distinct from 'array'
  then raise exception 'invalid_artifact'; end if;
  if to_char((s->>'from')::date,'YYYY-MM-DD') <> s->>'from'
    or to_char((s->>'to')::date,'YYYY-MM-DD') <> s->>'to'
    or s->>'from' >= s->>'to'
    or jsonb_array_length(p_artifact->'decisions')<1
    or m->>'decisionCount' is distinct from jsonb_array_length(p_artifact->'decisions')::text
    or m->>'fillCount' is distinct from jsonb_array_length(p_artifact->'fills')::text
    or m->>'skippedCount' is distinct from jsonb_array_length(p_artifact->'skipped')::text
  then raise exception 'invalid_artifact_counts'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_artifact->'summary') x
    where coalesce(x->>'strategy','') not in ('trend-v1','pullback-v1','benchmark-v1')
      or jsonb_typeof(x->'realizedNetUsd') is distinct from 'number'
      or coalesce(jsonb_typeof(x->'unrealizedNetUsd'),'') not in ('number','null')
  ) or jsonb_array_length(p_artifact->'summary')<1 then raise exception 'invalid_profit_summary'; end if;
  insert into ckq_research_private.runs(run_id,artifact) values(rid,p_artifact) on conflict(run_id) do nothing;
  if found then return 'saved'; end if;
  select r.artifact into strict existing from ckq_research_private.runs r where r.run_id=rid;
  if existing is distinct from p_artifact then raise exception 'run_conflict'; end if;
  return 'unchanged';
end $$;
revoke all on function public.ckq_append_strategy_replay(jsonb) from public, anon, authenticated;
grant execute on function public.ckq_append_strategy_replay(jsonb) to service_role;

create function public.ckq_latest_strategy_replay()
returns jsonb language sql stable security definer set search_path = pg_catalog as $$
  select jsonb_build_object('from', artifact#>>'{manifest,spec,from}',
    'to', artifact#>>'{manifest,spec,to}', 'received_at', received_at,
    'decisions', (artifact#>>'{manifest,decisionCount}')::integer,
    'fills', (artifact#>>'{manifest,fillCount}')::integer,
    'skipped', (artifact#>>'{manifest,skippedCount}')::integer,
    'strategies', (
      select jsonb_agg(jsonb_build_object('id', strategy, 'realized_usd', round(realized,2),
        'unrealized_usd', case when complete then round(unrealized,2) end) order by strategy)
      from (
        select x->>'strategy' as strategy,
          sum((x->>'realizedNetUsd')::numeric) as realized,
          sum((x->>'unrealizedNetUsd')::numeric) as unrealized,
          bool_and(x->>'unrealizedNetUsd' is not null) as complete
        from jsonb_array_elements(artifact->'summary') x group by x->>'strategy'
      ) summed
    ))
  from ckq_research_private.runs order by sequence_id desc limit 1
$$;
revoke all on function public.ckq_latest_strategy_replay() from public;
grant execute on function public.ckq_latest_strategy_replay() to anon, authenticated, service_role;
commit;
