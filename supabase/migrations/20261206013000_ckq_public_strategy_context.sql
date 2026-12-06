-- Add only an allowlisted public strategy category; no alias/notes/decision columns from private storage.
create table if not exists ckq_room_paper_private.public_strategy_categories(
 fill_id uuid primary key references ckq_room_paper_private.fills(id) on delete cascade,
 category text not null check(category in ('trend','pullback','benchmark'))
);
alter table ckq_room_paper_private.public_strategy_categories enable row level security;
revoke all on ckq_room_paper_private.public_strategy_categories from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.ckq_import_verified_ai_historical_fills(p_run uuid, p_hash text, p_rows jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  n int;
  fingerprint bytea;
  meta ckq_room_paper_private.ai_historical_imports%rowtype;
  f jsonb;
  old ckq_room_paper_private.fills%rowtype;
  expected ckq_room_paper_private.fills%rowtype;
  inserted int := 0;
  cat text;
  existing_category text;
  base_fill jsonb;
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
      or (f-array['id','market_date','origin','mode','role','run_id','source_hash','ticker','side','currency','price','units','fee','realized_pnl','strategy_category']) <> '{}'::jsonb
      or (f->>'origin') is distinct from 'room_paper' or (f->>'mode') is distinct from 'room_replay'
      or coalesce(f->>'role','') not in ('ai_crew','employee','dot_sim') or (f->>'currency') is distinct from 'USD'
      or (f ? 'strategy_category' and (coalesce(f->>'strategy_category','') not in ('trend','pullback','benchmark') or jsonb_typeof(f->'strategy_category') <> 'string'))
      or ((f->>'role') <> 'ai_crew' and not (f ? 'strategy_category'))
      or (f->>'source_hash') is distinct from p_hash or (f->>'run_id')::uuid is distinct from p_run
    then raise exception 'unverified_historical_fill' using errcode='22023'; end if;
    cat:=f->>'strategy_category';
    base_fill:=f-'strategy_category';
    expected:=jsonb_populate_record(null::ckq_room_paper_private.fills,base_fill);
    if public.ckq_room_record_fill(base_fill) then
      inserted:=inserted+1;
    else
      select t.* into strict old from ckq_room_paper_private.fills t where t.id=expected.id;
      if (to_jsonb(old)-'recorded_at') is distinct from (to_jsonb(expected)-'recorded_at') then
        raise exception 'historical_fill_conflict' using errcode='23505';
      end if;
    end if;
    if cat is not null then
      insert into ckq_room_paper_private.public_strategy_categories(fill_id,category)
        values(expected.id,cat) on conflict(fill_id) do nothing;
      select c.category into strict existing_category from ckq_room_paper_private.public_strategy_categories c where c.fill_id=expected.id;
      if existing_category is distinct from cat then raise exception 'historical_category_conflict' using errcode='23505'; end if;
    end if;
  end loop;
  return jsonb_build_object('inserted',inserted);
end;
$function$
;

revoke all on function public.ckq_import_verified_ai_historical_fills(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.ckq_import_verified_ai_historical_fills(uuid,text,jsonb) to service_role;

CREATE OR REPLACE FUNCTION public.ckq_public_room_fills(p_limit integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(to_jsonb(r) order by r.market_date desc,r.recorded_at desc), '[]'::jsonb)
  from (
    select f.market_date,f.recorded_at,f.mode,f.role,f.ticker,f.side,f.currency,f.price,f.units,f.fee,f.realized_pnl,
      s.category as strategy_category,
      case s.category when 'trend' then '20일 이동평균 추세' when 'pullback' then '20일선 눌림목' when 'benchmark' then '매수 후 보유' end as strategy_label,
      case s.category
        when 'trend' then '종가가 20일 이동평균 위면 매수, 아래면 매도. 다음 거래일 관측 시가에 가상 체결.'
        when 'pullback' then '종가가 20일선 위이고 최근 5거래일 하락률이 2%를 넘으면 매수. 종가가 20일선 아래거나 최근 5거래일 반등이 3%를 넘으면 매도. 다음 거래일 관측 시가에 가상 체결.'
        when 'benchmark' then '비교용. 20일 시세가 확보된 뒤 다음 거래일 시가에 한 번 매수하고 보유.'
      end as strategy_rule
    from ckq_room_paper_private.fills f left join ckq_room_paper_private.public_strategy_categories s on s.fill_id=f.id
    where f.origin='room_paper'
    order by f.market_date desc,f.recorded_at desc,f.id desc limit least(greatest(coalesce(p_limit,30),1),60)
  ) r
$function$
;

