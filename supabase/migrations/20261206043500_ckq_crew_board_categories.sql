-- Extend the existing fixed public allow-list, with no new readers or grants.
alter table ckq_room_paper_private.public_strategy_categories
 drop constraint public_strategy_categories_category_check,
 add constraint public_strategy_categories_category_check check(category in ('trend','pullback','benchmark','short_rebound','short_breakout','short_engulfing','short_pullback','legend_turtle','legend_vcp')),
 drop constraint public_strategy_categories_actor_code_check,
 add constraint public_strategy_categories_actor_code_check check(actor_code in ('dot-replay','emp-operations','emp-development','emp-design','ai-trend','ai-pullback','sh_rebound','sh_breakout','sh_engulfing','sh_pullback','lg_turtle','lg_vcp'));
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
  ac text;
  existing_actor text;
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
      or (f-array['id','market_date','origin','mode','role','run_id','source_hash','ticker','side','currency','price','units','fee','realized_pnl','strategy_category','actor_code']) <> '{}'::jsonb
      or (f->>'origin') is distinct from 'room_paper' or (f->>'mode') is distinct from 'room_replay'
      or coalesce(f->>'role','') not in ('ai_crew','employee','dot_sim') or (f->>'currency') is distinct from 'USD'
      or (f ? 'strategy_category' and (coalesce(f->>'strategy_category','') not in ('trend','pullback','benchmark','short_rebound','short_breakout','short_engulfing','short_pullback','legend_turtle','legend_vcp') or jsonb_typeof(f->'strategy_category') <> 'string'))
      or ((f->>'role') <> 'ai_crew' and not (f ? 'strategy_category'))
      or (f ? 'actor_code' and (
        not (f ? 'strategy_category') or not (
          coalesce(f->>'actor_code','')='dot-replay' and f->>'role'='dot_sim' or
          coalesce(f->>'actor_code','') in ('emp-operations','emp-development','emp-design') and f->>'role'='employee' or
          coalesce(f->>'actor_code','') in ('ai-trend','ai-pullback','sh_rebound','sh_breakout','sh_engulfing','sh_pullback','lg_turtle','lg_vcp') and f->>'role'='ai_crew'
        )))
      or (f->>'source_hash') is distinct from p_hash or (f->>'run_id')::uuid is distinct from p_run
    then raise exception 'unverified_historical_fill' using errcode='22023'; end if;
    cat:=f->>'strategy_category';
    ac:=f->>'actor_code';
    base_fill:=f-'strategy_category'-'actor_code';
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
      insert into ckq_room_paper_private.public_strategy_categories(fill_id,category,actor_code)
        values(expected.id,cat,ac) on conflict(fill_id) do nothing;
      select c.category,c.actor_code into strict existing_category,existing_actor from ckq_room_paper_private.public_strategy_categories c where c.fill_id=expected.id;
      if existing_category is distinct from cat or existing_actor is distinct from ac then raise exception 'historical_category_conflict' using errcode='23505'; end if;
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
      case s.actor_code when 'dot-replay' then '닷' when 'emp-operations' then '운영팀장' when 'emp-development' then '개발팀장' when 'emp-design' then '디자이너' when 'ai-trend' then '시뮬레이션 AI 팀원 A' when 'ai-pullback' then '시뮬레이션 AI 팀원 B' when 'sh_rebound' then '급락 반등 전담' when 'sh_breakout' then '단기 박스 돌파 전담' when 'sh_engulfing' then '캔들 반전 전담' when 'sh_pullback' then '상승 추세 눌림목 전담' when 'lg_turtle' then '터틀 추세추종가' when 'lg_vcp' then 'VCP 압축 돌파가' end as simulation_actor,
      case s.category when 'trend' then '20일 이동평균 추세' when 'pullback' then '20일선 눌림목' when 'benchmark' then '매수 후 보유' when 'short_rebound' then '급락 반등 전담' when 'short_breakout' then '단기 박스 돌파 전담' when 'short_engulfing' then '캔들 반전 전담' when 'short_pullback' then '상승 추세 눌림목 전담' when 'legend_turtle' then '터틀 추세추종가' when 'legend_vcp' then 'VCP 압축 돌파가' end as strategy_label,
      case s.category
        when 'trend' then '종가가 20일 이동평균 위면 매수, 아래면 매도. 다음 거래일 관측 시가에 가상 체결.'
        when 'pullback' then '종가가 20일선 위이고 최근 5거래일 하락률이 2%를 넘으면 매수. 종가가 20일선 아래거나 최근 5거래일 반등이 3%를 넘으면 매도. 다음 거래일 관측 시가에 가상 체결.'
        when 'benchmark' then '비교용. 20일 시세가 확보된 뒤 다음 거래일 시가에 한 번 매수하고 보유.'
        when 'short_rebound' then '직전 이틀 하락과 3% 이상 낙폭 뒤 직전 고점을 넘고 양봉으로 마감하면 진입. 신호봉 저가 이탈 또는 최대 3거래일 안에 청산. 다음 거래일 관측 시가에 가상 체결.'
        when 'short_breakout' then '직전 10거래일 고저폭 8% 이하 박스 상단을 종가로 넘으면 진입. 신호봉 저가 이탈 또는 최대 3거래일 안에 청산. 다음 거래일 관측 시가에 가상 체결.'
        when 'short_engulfing' then '양봉 몸통이 직전 음봉 몸통을 감싸면 진입. 신호봉 저가 이탈 또는 최대 3거래일 안에 청산. 다음 거래일 관측 시가에 가상 체결.'
        when 'short_pullback' then '상승하는 20일선 위에서 연속 하락 뒤 반등하고 직전 10일 고점을 넘지 않았을 때 진입. 신호봉 저가 이탈 또는 최대 3거래일 안에 청산. 다음 거래일 관측 시가에 가상 체결.'
        when 'legend_turtle' then '직전 55거래일 고점을 종가로 돌파하면 진입, 직전 20거래일 저점을 종가로 이탈하면 청산. 롱 전용 변형. 다음 거래일 관측 시가에 가상 체결.'
        when 'legend_vcp' then '세 구간 고저폭 축소와 거래량 감소를 확인한 뒤 거래량을 동반한 고점 돌파에 진입. 20일선 이탈에 청산. 다음 거래일 관측 시가에 가상 체결.'
      end as strategy_rule
    from ckq_room_paper_private.fills f left join ckq_room_paper_private.public_strategy_categories s on s.fill_id=f.id
    where f.origin='room_paper'
    order by f.market_date desc,f.recorded_at desc,f.id desc limit least(greatest(coalesce(p_limit,30),1),60)
  ) r
$function$
;

CREATE OR REPLACE FUNCTION public.ckq_public_room_fills_page(p_limit integer DEFAULT 60,p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(to_jsonb(r) order by r.market_date desc,r.recorded_at desc), '[]'::jsonb)
  from (
    select f.market_date,f.recorded_at,f.mode,f.role,f.ticker,f.side,f.currency,f.price,f.units,f.fee,f.realized_pnl,
      s.category as strategy_category,
      case s.actor_code when 'dot-replay' then '닷' when 'emp-operations' then '운영팀장' when 'emp-development' then '개발팀장' when 'emp-design' then '디자이너' when 'ai-trend' then '시뮬레이션 AI 팀원 A' when 'ai-pullback' then '시뮬레이션 AI 팀원 B' when 'sh_rebound' then '급락 반등 전담' when 'sh_breakout' then '단기 박스 돌파 전담' when 'sh_engulfing' then '캔들 반전 전담' when 'sh_pullback' then '상승 추세 눌림목 전담' when 'lg_turtle' then '터틀 추세추종가' when 'lg_vcp' then 'VCP 압축 돌파가' end as simulation_actor,
      case s.category when 'trend' then '20일 이동평균 추세' when 'pullback' then '20일선 눌림목' when 'benchmark' then '매수 후 보유' when 'short_rebound' then '급락 반등 전담' when 'short_breakout' then '단기 박스 돌파 전담' when 'short_engulfing' then '캔들 반전 전담' when 'short_pullback' then '상승 추세 눌림목 전담' when 'legend_turtle' then '터틀 추세추종가' when 'legend_vcp' then 'VCP 압축 돌파가' end as strategy_label,
      case s.category
        when 'trend' then '종가가 20일 이동평균 위면 매수, 아래면 매도. 다음 거래일 관측 시가에 가상 체결.'
        when 'pullback' then '종가가 20일선 위이고 최근 5거래일 하락률이 2%를 넘으면 매수. 종가가 20일선 아래거나 최근 5거래일 반등이 3%를 넘으면 매도. 다음 거래일 관측 시가에 가상 체결.'
        when 'benchmark' then '비교용. 20일 시세가 확보된 뒤 다음 거래일 시가에 한 번 매수하고 보유.'
        when 'short_rebound' then '직전 이틀 하락과 3% 이상 낙폭 뒤 직전 고점을 넘고 양봉으로 마감하면 진입. 신호봉 저가 이탈 또는 최대 3거래일 안에 청산. 다음 거래일 관측 시가에 가상 체결.'
        when 'short_breakout' then '직전 10거래일 고저폭 8% 이하 박스 상단을 종가로 넘으면 진입. 신호봉 저가 이탈 또는 최대 3거래일 안에 청산. 다음 거래일 관측 시가에 가상 체결.'
        when 'short_engulfing' then '양봉 몸통이 직전 음봉 몸통을 감싸면 진입. 신호봉 저가 이탈 또는 최대 3거래일 안에 청산. 다음 거래일 관측 시가에 가상 체결.'
        when 'short_pullback' then '상승하는 20일선 위에서 연속 하락 뒤 반등하고 직전 10일 고점을 넘지 않았을 때 진입. 신호봉 저가 이탈 또는 최대 3거래일 안에 청산. 다음 거래일 관측 시가에 가상 체결.'
        when 'legend_turtle' then '직전 55거래일 고점을 종가로 돌파하면 진입, 직전 20거래일 저점을 종가로 이탈하면 청산. 롱 전용 변형. 다음 거래일 관측 시가에 가상 체결.'
        when 'legend_vcp' then '세 구간 고저폭 축소와 거래량 감소를 확인한 뒤 거래량을 동반한 고점 돌파에 진입. 20일선 이탈에 청산. 다음 거래일 관측 시가에 가상 체결.'
      end as strategy_rule
    from ckq_room_paper_private.fills f left join ckq_room_paper_private.public_strategy_categories s on s.fill_id=f.id
    where f.origin='room_paper'
    order by f.market_date desc,f.recorded_at desc,f.id desc limit least(greatest(coalesce(p_limit,60),1),60) offset greatest(coalesce(p_offset,0),0)
  ) r
$function$
;

revoke all on function public.ckq_public_room_fills_page(integer,integer) from public;
grant execute on function public.ckq_public_room_fills_page(integer,integer) to anon,authenticated;

