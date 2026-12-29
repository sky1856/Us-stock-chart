# ChoKo QUANT AI 장마감 검색기

## 장마감 운영

미국 정규장 종가를 기준으로 채택안 A의 46개 변수와 LightGBM·XGBoost·CatBoost를 사용해 20거래일 SPY 대비 초과수익 순위를 매깁니다. 미국 상장 주식·상장지수펀드가 일별 순위 대상입니다. 월별 최초 실행 시 세 모델을 학습하고 같은 달 다음 실행에서는 모델 파일을 재사용합니다. 브라우저에서는 당일 시세와 예측 생성 시각을 표시하며 이전 후보는 갱신 지연으로 표시합니다.

GitHub Actions의 **ChoKo AI Quant**가 미국 거래일 기준 23:25 UTC에 자동 갱신합니다. NYSE 달력으로 휴장일, 조기 폐장, 예정 진입일을 확인합니다. 당일 핵심 시세와 신선 종목 비율이 검사 기준을 충족해야 결과를 게시합니다. 결과 브랜치 `ai-quant-data`에 후보·전진 성적 요약 `daily.json`, 날짜별 최초 순위와 정산 결과 `history.json`, 과거 순자산 결과 `scorecard.json`을 저장합니다.

- 후보 행의 VCP는 기존 검색기의 엔진으로 계산합니다. 시장 배지는 QQQ 100일선·200일선 규칙을 적용합니다. 실적 일정은 확인된 예정일 또는 날짜 범위를 표시합니다.
- 전진 성적은 신호 다음 거래일 시가부터 20거래일 뒤 시가까지 집계합니다. 같은 구간의 SPY에도 같은 편도 비용 0.08%를 적용합니다. 상위 1·3·10개 각각에 대해 전 종목의 시가가 확인된 날짜만 표본에 넣습니다.
- 주간 일정은 과거 성적표가 비어 있으면 2017년부터 2026년 12월 11일까지 재계산합니다. `backtest`를 수동 실행하면 다시 계산할 수 있습니다. 2022~2026년은 전략 선택에 사용된 기간입니다. 현재 지수 구성 기준의 생존편향이 포함됩니다.
- 순자산 성적표는 현금과 보유 수량을 평가합니다. 진입·청산 비용을 각각 반영하고 같은 기간의 SPY·QQQ 보유와 나란히 표시합니다. 시가를 확인하지 못한 보유분은 평가액에 반영하고 실현 거래 통계에서 제외합니다.

로컬 출력은 다음과 같이 별도 작업 디렉터리에서 생성할 수 있습니다.

```sh
python -m pip install -r scripts/quant_ai/requirements-live.txt
CHOKO_AI_DATA_DIR=/tmp/choko-ai-work python scripts/quant_ai/release_daily.py --state /tmp/choko-ai-output
CHOKO_AI_DATA_DIR=/tmp/choko-ai-work python scripts/quant_ai/release_backtest.py --state /tmp/choko-ai-output
```

`release_backtest.py --prepared`는 작업 디렉터리에 원본 가격과 채택안 예측 파일이 준비된 경우 기존 예측으로 성적표를 계산합니다.

## 보관 스냅샷 `ai-quant/data/ai_latest.json` (schema v0.2)

`ai-quant/index.html`의 보관 데이터. 생성기는 **`scripts/quant_ai/predict_phase2.py`**
(채택안 A · `--tag h20_A --horizon 20`)이고, 시세·규칙 상태판(`data/rules_state.json`)과
**파일·경로·생성기가 완전히 분리**되어 있다. 둘 중 하나가 깨져도 다른 하나는 그대로 뜬다.

**숫자는 실제 모델 출력이며 미래 수익을 보장하지 않는다. 화면 고정 문구 `참고 지표이며 투자 권유 아님`은 유지한다.**

## 실제 파일 (2026-12-12 16:12 KST 생성 · 기준일 2026-12-11)

```jsonc
{
  "schema_version": "0.2",
  "generated_at": "2026-12-12T16:12:35+09:00",   // 생성 시각(KST)
  "as_of": "2026-12-11",                          // 신호 기준 거래일(종가)

  "adopted": {                                    // 채택안 — 화면 '채택안' 표기
    "variant": "A (시장 피처 제외 46피처)",
    "horizon_days": 20, "rebalance_days": 20,
    "reason": "거래당 평균 초과수익 1위(워크포워드 +2.505% · 봉인 +2.963%) …"
  },

  "model": {
    "name": "CHOKO-QUANT-AI-ENSEMBLE-P2",
    "members": ["LightGBM", "XGBoost", "CatBoost"],
    "target": "20거래일 SPY 대비 초과수익",
    "entry": "신호일 다음 거래일 시가",
    "exit": "진입 후 20거래일째 시가(고정 보유 — 비교용 실험 설정, 실전 규칙 아님)",
    "universe_size": 528, "features": 46, "top_n": 10
  },

  "market": {
    "ai_regime": "하락장(보통)",                    // AI 국면 라벨
    "ai_recommended_exposure": 0.5,                // 0~1 (화면 '권장 현금 비중' = 1 - 이 값)
    "ckq_regime": "진입 제한 · 비중 0%",             // 검색기(QQQ 200일선) 규칙 쪽 표기
    "ckq_recommended_exposure": 0.0,
    "breadth_above_ma50": 0.415, "breadth_above_ma200": 0.504,
    "spy_vs_ma200_pct": -3.81, "vix": 23.25, "fear_greed_proxy": 33.9,
    "opportunityCost": null                        // 예약 필드 — 산출 전 null
  },

  "picks": [                                       // rank 1..10 (top_n)
    {
      "rank": 1, "ticker": "ALAB", "name": "Astera Labs",
      "sector": "Information Technology", "price": 187.07,
      "score": 0.0938,                             // 앙상블 예측(20일 초과수익, 소수) — 보정 전 순위용
      "expected_20d_excess_pct": 9.38,
      "model_split": { "lgb": 0.0438, "xgb": 0.1251, "cat": 0.1127 },
      "liqGrade": "A",                             // A≥472M B≥227M C≥122M D<122M ($20일 평균 거래대금)
      "dolvol20": 1065.7,                          // 백만 달러
      "dolvol5_20": 0.66, "hist_hit_rate": 0.524   // hist_hit_rate = 상위 1% 점수 구간 표본외 적중률
    }
    // … 10개
  ],

  "top_features": [],                              // 이번 스냅샷은 빈 배열(피처 기여도 미산출) — 화면은 모델 분해로 대체
  "hit_rate_by_score_bucket": { "99-100%": { "n": 13876, "hit": 0.524, "avg_excess_pct": 3.35 }, … },
  "validation": {
    "WF":     { "trade": { "n": 1240, "excess_mean": 0.02505, "hit": 0.51613, "profit_factor": 1.7229, … },
                "port":  { "total": 37.82026, "cagr": 0.44522, "mdd": -0.57089, "sharpe": 0.97921 } },
    "SEALED": { "trade": { "n": 610,  "excess_mean": 0.02963, "hit": 0.52459, "profit_factor": 1.70328, … },
                "port":  { "total": 6.11052, "cagr": 0.48791, "mdd": -0.39539, "sharpe": 1.01083 } }
  },
  "disclaimer": "백테스트·전진검증 수치는 과거 데이터 기준이며 미래 수익을 보장하지 않습니다. 유니버스가 현재 지수 구성종목이라 생존편향이 포함되어 있습니다. …"
}
```

## 화면 매핑 (`ai-quant/index.html`)

| 화면 | 필드 | 표시 규칙 |
|---|---|---|
| 시장 국면 카드 | `market.ai_regime` · `breadth_above_ma50/200` | 국면 라벨 + `노출 N%` + 브레드스 |
| 권장 현금 비중 | `1 - market.ai_recommended_exposure` | %(반올림) · 아래 줄에 검색기 규칙(`ckq_regime`) 병기 |
| 모델 검증 상태 | `validation.WF/SEALED` | 둘 다 있으면 `백테스트 결과` + `내부 백테스트 실측 · 워크포워드 2017-2026 · 봉인 2022-2026` (독립 재검증 전) |
| 파이프라인·SCAN | `generated_at` · `model.universe_size/top_n/features` | 후보 528 · 상위 10 · 잔여 518 |
| 후보 리스트 | `picks[]` | rank · ticker · name / `score`(4자리) / `hist_hit_rate`(구간 적중률) / `expected_20d_excess_pct` / `liqGrade`·`dolvol20` |
| 선택 종목 | `picks[]` + `../scripts/data.js` | 종가·기준일 칩, 가격 차트(수록 종목만, 120봉), 없으면 `—` |
| AI 판단 근거 | `model_split` (+ `top_features` 있으면 함께) | 모델별 예측 분해 3행, 피처 기여도는 없으면 문구로 고지 |
| 표본외 성적표 | `validation.*.port.total/mdd` · `trade.excess_mean/profit_factor/hit` | ×배수·MDD, 거래당 초과·PF·승률 |
| 푸터 | `as_of` · `generated_at` | `AI 후보 기준일 …` + `매일 자동 재추론은 미연결` |

- **점수 표기 원칙**: `score`·`expected_20d_excess_pct`는 **보정 전 순위용**이다. 리스트 하단에 그 문구를 고정한다.
- **적중률 표기 원칙**: `hist_hit_rate`는 **그 종목이 오를 확률이 아니라, 같은 점수 구간이 과거에 SPY를 이긴 비율**이다(표 전체에서 같은 값 — 예: 상위 1% 구간 0.524). 화면에는 표 헤더 `구간 적중률`, 상세 칩 `과거 구간 적중률(vs SPY)`, 하단 안내 `동일 점수 구간 과거 SPY 초과 적중률(종목별 확률 아님)`로만 적는다.
- **검증 표기 원칙**: 숫자가 있다는 것만으로 `검증 완료`라고 적지 않는다. 현재 값은 내부 표본외 백테스트이므로 `백테스트 결과`(노트: `독립 재검증 전`)로 구분한다.
- **폴백**: `fetch('data/ai_latest.json')` 실패·필드 누락 시 숫자를 만들지 않고 전부 `—` 로 남기며,
  `document.documentElement[data-aiq="fallback"]` 로 상태를 남긴다. (`=live` 이면 정상 렌더)
- **규칙 상태판**은 `fetch('data/rules_state.json')` — 별개 스크립트·별개 파일. `ai_latest.json` 이 없어도 배지는 그대로 뜬다.

## 갱신 경로 — 지금 / 다음

- **지금**: `ai_latest.json` 은 **2026-12-11 기준 스냅샷**이다. 07:15 러너(`work/stock_daily_update.sh`)는
  `scripts/data.js` · `index.html` · `hq/ckq_market.js` · `ai-quant/data/rules_state.json` 만 갱신하고 **이 파일은 건드리지 않는다**(깨뜨릴 위험 없음).
- **07:15 연결이 아직 안 되는 이유**: `predict_phase2.py` 는 저장된 예측(`scripts/quant_ai/data/preds/final_h20_A.parquet`)을
  읽어 파일을 다시 쓸 뿐이고, 학습된 모델 객체를 디스크에 저장하지 않는다(`train_wf.py` 는 예측·중요도 parquet 만 저장).
  즉 오늘 시세로 새 추론을 하려면 LightGBM·XGBoost·CatBoost **재학습**이 필요해 07:15 무인 실행에 넣을 수 없다.
- **다음 단계(분리 트랙)**: ① 최종 모델 저장(`lgb.txt` · `xgb.json` · `cat.cbm`) ② 일봉 갱신 뒤 46피처 계산 → 추론 스크립트
  ③ `ai_latest.json` 원자적 교체 + `check_invariants.py` 통과 + 실패 시 직전 파일 유지 ④ 그때 러너 커밋 목록에 추가.
- **검증**: `python3 scripts/check_invariants.py` — 위 스키마 2꼭지 + 화면 연결 1꼭지를 함께 검사한다
  (일부러 `rank` 를 깨뜨리면 1 fail 로 잡히는 것까지 확인).

## 숫자를 읽을 때
- `picks` 는 **후보 목록**이다. 1종목 매수 신호가 아니고 20거래일마다 재선정된다(고정 보유는 비교용 실험 설정).
- `hist_hit_rate`(52.4%)는 표본외에서 그 점수 구간이 SPY를 이긴 비율 — 종목별 확률이 아니고, "절반은 지수에 진다"는 뜻이다.
- `port.mdd` 가 -57%/−40% 로 크다. 100% 투입 기준이며, 화면 카드의 `백테스트 결과`는 **내부 표본외 백테스트**이고 독립 재검증 전이라 실전 성과가 아니다.
- `validation` 상세 표·그림은 `scripts/quant_ai/REPORT_HOLD_GRID.md` · `REPORT_EXITS.md` · `REPORT_PHASE2.md`.

## HUD 화면 (2026-12-13)

`ai-quant/index.html` 의 미래형 HUD 터미널 화면. 이전 시안 HUD 화면(MUSE PR #49~#52)을 대체해 `main`에 반영된 버전이다.

- **상단**: 규칙 5종 배지(누르면 하단 규칙 상태판에 룰 설명) · 텔레메트리(UNIVERSE/ENSEMBLE/FEATURES/WATCHLIST/CYCLE/STATUS) · 히어로는 1위 후보의 기대 초과(20D), 오른쪽은 `hit_rate_by_score_bucket.avg_excess_pct` 6점 곡선.
- **성적표(NAV 재계산 중)**: #52 AIQ-NAV 1단계에 맞춰 누적수익률·MDD·샤프·PF·승률은 화면에 올리지 않고 `재계산 중`으로 둔다(스크립트 상단 `NAV_RECALC` 상수). 검사 기준을 통과한 `scorecard.json`을 불러오면 새 결과를 표시한다.
- **NEURAL NETWORK · DATA FLOW**: 장식용 `<canvas>`(수치 없음). 30fps 제한, 화면 밖·탭 비활성·`prefers-reduced-motion` 에서 정지.
- **후보 링 게이지**: `score / 1위 score` = **1위 대비 점수 지수(1위=100)**. 실제 점수(4자리)는 카드에 병기 — 종목별 상승 확률 아님.
- **종목 상세 차트**: 검색기 `scripts/data.js` 에 수록된 종목만 그 종목 시세를 그린다. 미수록 종목(ALAB·HPE 등)은 **같은 기간 QQQ 벤치마크**를 그리고 `QQQ · 벤치마크 120봉 (종목 시세 미수록)` 라벨을 붙인다 — 종목 시세로 오해되지 않게.
- **MARKET PHASE RADAR**: 5축 실값 정규화(코드 주석에 매핑 고정) — 모멘텀(SPY vs 200일 ±8%)·브레드스(MA50 위 비율)·변동성(VIX 12~35 역산)·공포탐욕(0~100)·노출(0~1).
- **동작**: 값이 없거나 파일을 못 읽으면 전부 `—`(폴백 `data-aiq="fallback"`). 진입·종목 전환 시 커브 드로잉·링 카운트업은 `prefers-reduced-motion` 에서 생략된다.

## 히어로 코어 — 아크 블룸 + 4중 심도 구체 (2026-12-18)

히어로의 중앙 코어를 Three.js **r128 + EffectComposer + UnrealBloomPass** 블룸 후처리(`reference/arc-core.html.txt` 구조)로 다시 세우고, 그 안에 네 겹의 구체를 결합했다.

1. **플라즈마 핵** — 맥동하는 발광 구 + 방사형 광채 스프라이트 + 필라멘트 46선 + 자이로 링 2겹
2. **에너지 케이지** — 이코사헤드론·옥타헤드론 반투명 면/와이어가 서로 반대 방향 회전
3. **위경도 구체** — 위도 10°·경도 20° 격자 + 프레넬 림 셸 + 표면 데이터 노드 190점(셰이더 반짝임)
4. **궤도·베이스** — 다축 궤도 아크 12트랙(아이스블루 9 + 골드 3, 리본 밴드·선단 발광점) + 눈금 링 3겹 + 하단 프로젝터 베이스(동심원 7겹·점선 링·스포크 72·투영 빔) + 홀로그램 스캔 셸·충격파 링

- **실데이터 연동**: 라벨 6개는 `ai_latest.json` `picks[i].score`(예 0.094/0.087/0.074/0.072/0.069/0.065), 흐르는 데이터 스트림 문구도 실제 `ticker`·`expected_20d_excess_pct`. `__arcSignal.power`(기대 초과 크기)로 코어 밝기·색조(음수면 따뜻한 경고 톤)·블룸 강도가 함께 움직인다. 데이터를 못 읽으면 라벨은 비운다(숫자를 지어내지 않음).
- **동작**: 자동 360° 회전 + 마우스/터치 드래그(놓으면 자동 복귀) · 진입 1.2초 점화 · 30fps 제한 · 화면 밖/탭 비활성 정지 · `prefers-reduced-motion` 정지 프레임 · WebGL/CDN 실패 시 기존 이미지 레이어 폴백.
- **불변규칙**: `scripts/check_invariants.py` 가 요구하는 `ai-score-v` · `wf-ret` · `se-ret` 자리는 유지하되, NAV 재계산 전에는 숫자 대신 `재계산 중` 문구만 올린다(`NAV_RECALC`).
