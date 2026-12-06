-- Separate the fixed long replays from each other and from the existing public lists.
create table ckq_room_paper_private.replay_durations (
 run_id uuid primary key references ckq_room_paper_private.ai_historical_imports(run_id),
 years integer not null unique check(years in (2,3,5))
);
alter table ckq_room_paper_private.replay_durations enable row level security;
revoke all on ckq_room_paper_private.replay_durations from public,anon,authenticated;

create function public.ckq_import_verified_ai_historical_fills_years(p_run uuid,p_hash text,p_rows jsonb,p_years integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare receipt jsonb;
begin
 if p_years is null or p_years not in (2,3,5) then raise exception 'invalid_replay_years' using errcode='22023'; end if;
 receipt := public.ckq_import_verified_ai_historical_fills(p_run,p_hash,p_rows);
 insert into ckq_room_paper_private.replay_durations (run_id,years) values(p_run,p_years)
 on conflict (run_id) do nothing;
 if not exists(select 1 from ckq_room_paper_private.replay_durations d where d.run_id=p_run and d.years=p_years)
 then raise exception 'conflicting_replay_years' using errcode='23505'; end if;
 return receipt;
end;
$$;
revoke all on function public.ckq_import_verified_ai_historical_fills_years(uuid,text,jsonb,integer) from public,anon,authenticated;
grant execute on function public.ckq_import_verified_ai_historical_fills_years(uuid,text,jsonb,integer) to service_role;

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
      en.market_date as entry_market_date, en.price as entry_price, en.units as entry_units,
      case when en.fee is not null and en.fee>=0 then
        f.realized_pnl / nullif(en.price * en.units + en.fee,0)
      end as realized_return,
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
    left join lateral (
      select g.market_date,g.price,g.units,g.fee,g.side,count(*) over(partition by g.market_date) as day_count
      from ckq_room_paper_private.fills g
      join ckq_room_paper_private.public_strategy_categories gs on gs.fill_id=g.id
      where f.side='sell' and f.mode='room_replay' and f.run_id is not null and s.actor_code is not null
        and exists (select 1 from ckq_room_paper_private.ai_historical_imports a
                    where a.run_id=f.run_id and a.source_hash=f.source_hash)
        and g.origin='room_paper' and g.mode=f.mode and g.run_id=f.run_id and g.source_hash=f.source_hash
        and g.role=f.role and g.ticker=f.ticker and g.currency=f.currency
        and gs.actor_code=s.actor_code and gs.category=s.category and g.market_date<f.market_date
      order by g.market_date desc,g.id desc limit 1
    ) en on en.side='buy' and en.day_count=1 and en.units=f.units
    where f.origin='room_paper' and not exists (select 1 from ckq_room_paper_private.replay_durations d where d.run_id=f.run_id)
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
      en.market_date as entry_market_date, en.price as entry_price, en.units as entry_units,
      case when en.fee is not null and en.fee>=0 then
        f.realized_pnl / nullif(en.price * en.units + en.fee,0)
      end as realized_return,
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
    left join lateral (
      select g.market_date,g.price,g.units,g.fee,g.side,count(*) over(partition by g.market_date) as day_count
      from ckq_room_paper_private.fills g
      join ckq_room_paper_private.public_strategy_categories gs on gs.fill_id=g.id
      where f.side='sell' and f.mode='room_replay' and f.run_id is not null and s.actor_code is not null
        and exists (select 1 from ckq_room_paper_private.ai_historical_imports a
                    where a.run_id=f.run_id and a.source_hash=f.source_hash)
        and g.origin='room_paper' and g.mode=f.mode and g.run_id=f.run_id and g.source_hash=f.source_hash
        and g.role=f.role and g.ticker=f.ticker and g.currency=f.currency
        and gs.actor_code=s.actor_code and gs.category=s.category and g.market_date<f.market_date
      order by g.market_date desc,g.id desc limit 1
    ) en on en.side='buy' and en.day_count=1 and en.units=f.units
    where f.origin='room_paper' and not exists (select 1 from ckq_room_paper_private.replay_durations d where d.run_id=f.run_id)
    order by f.market_date desc,f.recorded_at desc,f.id desc limit least(greatest(coalesce(p_limit,60),1),60) offset greatest(coalesce(p_offset,0),0)
  ) r
$function$
;

CREATE OR REPLACE FUNCTION public.ckq_public_room_fills_years(p_years integer,p_limit integer DEFAULT 60,p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(to_jsonb(r) order by r.market_date desc,r.recorded_at desc), '[]'::jsonb)
  from (
    select f.market_date,f.recorded_at,f.mode,f.role,f.ticker,f.side,f.currency,f.price,f.units,f.fee,f.realized_pnl,
      s.category as strategy_category,
      en.market_date as entry_market_date, en.price as entry_price, en.units as entry_units,
      case when en.fee is not null and en.fee>=0 then
        f.realized_pnl / nullif(en.price * en.units + en.fee,0)
      end as realized_return,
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
    left join lateral (
      select g.market_date,g.price,g.units,g.fee,g.side,count(*) over(partition by g.market_date) as day_count
      from ckq_room_paper_private.fills g
      join ckq_room_paper_private.public_strategy_categories gs on gs.fill_id=g.id
      where f.side='sell' and f.mode='room_replay' and f.run_id is not null and s.actor_code is not null
        and exists (select 1 from ckq_room_paper_private.ai_historical_imports a
                    where a.run_id=f.run_id and a.source_hash=f.source_hash)
        and g.origin='room_paper' and g.mode=f.mode and g.run_id=f.run_id and g.source_hash=f.source_hash
        and g.role=f.role and g.ticker=f.ticker and g.currency=f.currency
        and gs.actor_code=s.actor_code and gs.category=s.category and g.market_date<f.market_date
      order by g.market_date desc,g.id desc limit 1
    ) en on en.side='buy' and en.day_count=1 and en.units=f.units
    where f.origin='room_paper' and p_years in (2,3,5)
      and f.run_id=(select d.run_id from ckq_room_paper_private.replay_durations d where d.years=p_years)
    order by f.market_date desc,f.recorded_at desc,f.id desc limit least(greatest(coalesce(p_limit,60),1),60) offset greatest(coalesce(p_offset,0),0)
  ) r
$function$
;


revoke all on function public.ckq_public_room_fills_years(integer,integer,integer) from public;
grant execute on function public.ckq_public_room_fills_years(integer,integer,integer) to anon,authenticated;
