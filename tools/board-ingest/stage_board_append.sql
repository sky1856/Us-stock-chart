-- STAGING ONLY. Run after the existing ckq_room_paper_private.fills migration.
-- No seeded records. Do not install in production before verifying the artifact producer and grants.
begin;
create table ckq_room_paper_private.ai_historical_imports (
  run_id uuid primary key, source_hash text not null check (source_hash ~ '^[0-9a-f]{64}$'),
  fill_count integer not null check (fill_count between 0 and 10000),
  batch_hash bytea not null check (octet_length(batch_hash)=32)
);
alter table ckq_room_paper_private.ai_historical_imports enable row level security;
revoke all on ckq_room_paper_private.ai_historical_imports from public, anon, authenticated, service_role;

create function public.ckq_import_verified_ai_historical_fills(p_run uuid,p_hash text,p_rows jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  n int;
  fingerprint bytea;
  meta ckq_room_paper_private.ai_historical_imports%rowtype;
  f jsonb;
  old ckq_room_paper_private.fills%rowtype;
  expected ckq_room_paper_private.fills%rowtype;
  inserted int := 0;
begin
  if p_run is null or p_hash is null or p_hash !~ '^[0-9a-f]{64}$'
     or jsonb_typeof(p_rows) is distinct from 'array'
     or pg_column_size(p_rows)>16777216 then
    raise exception 'invalid_historical_batch' using errcode='22023';
  end if;
  n:=jsonb_array_length(p_rows);
  if n>10000 then raise exception 'invalid_historical_batch' using errcode='22023'; end if;
  if (select count(distinct x.value->>'id') from jsonb_array_elements(p_rows) x) <> n then
    raise exception 'invalid_historical_batch' using errcode='22023';
  end if;
  select sha256(convert_to(coalesce(jsonb_agg(x.value order by x.value->>'id'),'[]'::jsonb)::text,'UTF8'))
    into fingerprint from jsonb_array_elements(p_rows) x;
  insert into ckq_room_paper_private.ai_historical_imports(run_id,source_hash,fill_count,batch_hash)
    values(p_run,p_hash,n,fingerprint) on conflict(run_id) do nothing;
  select t.* into strict meta from ckq_room_paper_private.ai_historical_imports t where t.run_id=p_run for update;
  if meta.source_hash is distinct from p_hash or meta.fill_count is distinct from n
     or meta.batch_hash is distinct from fingerprint then
    raise exception 'historical_run_conflict' using errcode='23505';
  end if;
  for f in select x.value from jsonb_array_elements(p_rows) x loop
    if jsonb_typeof(f) is distinct from 'object'
      or (f-array['id','market_date','origin','mode','role','run_id','source_hash','ticker','side','currency','price','units','fee','realized_pnl']) <> '{}'::jsonb
      or (f->>'origin') is distinct from 'room_paper' or (f->>'mode') is distinct from 'room_replay'
      or (f->>'role') is distinct from 'ai_crew' or (f->>'currency') is distinct from 'USD'
      or (f->>'source_hash') is distinct from p_hash or (f->>'run_id')::uuid is distinct from p_run
    then raise exception 'unverified_historical_fill' using errcode='22023'; end if;
    expected:=jsonb_populate_record(null::ckq_room_paper_private.fills,f);
    if public.ckq_room_record_fill(f) then
      inserted:=inserted+1;
    else
      select t.* into strict old from ckq_room_paper_private.fills t where t.id=expected.id;
      if (to_jsonb(old)-'recorded_at') is distinct from (to_jsonb(expected)-'recorded_at') then
        raise exception 'historical_fill_conflict' using errcode='23505';
      end if;
    end if;
  end loop;
  return jsonb_build_object('inserted',inserted);
end;
$$;
revoke all on function public.ckq_import_verified_ai_historical_fills(uuid,text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.ckq_import_verified_ai_historical_fills(uuid,text,jsonb) to service_role;

-- Public projection deliberately omits source, run/fill IDs, timestamps, sizes, fees, P&L and identity.
-- They remain stored in the protected ledger; the existing browser only uses these seven fields.
create or replace function public.ckq_public_room_fills(p_limit integer default 30)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(q.public_row order by q.market_date desc,q.recorded_at desc,q.id desc),'[]'::jsonb)
  from (
    select f.market_date,f.recorded_at,f.id,
      jsonb_build_object('market_date',f.market_date,'mode',f.mode,'role',f.role,'ticker',f.ticker,
        'side',f.side,'currency',f.currency,'price',f.price) public_row
    from ckq_room_paper_private.fills f where f.origin='room_paper'
    order by f.market_date desc,f.recorded_at desc,f.id desc
    limit least(greatest(coalesce(p_limit,30),1),60)
  ) q;
$$;
revoke all on function public.ckq_public_room_fills(integer) from public,anon,authenticated;
grant execute on function public.ckq_public_room_fills(integer) to anon,authenticated;
commit;
