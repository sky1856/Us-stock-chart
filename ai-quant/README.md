# `ai-quant/data/ai_latest.json` — AI 퀀트 실데이터 (schema v0.2)

`ai-quant/index.html`이 읽는 화면 연동용 파일. 생성기는 **`scripts/quant_ai/infer_daily.py`**
(매일 07:15 KST 자동 추론 · 채택안 A `nomkt` 46피처 · 20거래일 타겟 · 최종 모델 3종)이고, 시세·규칙 상태판(`data/rules_state.json`)과
**파일·경로·생성기가 완전히 분리**되어 있다. 둘 중 하나가 깨져도 다른 하나는 그대로 뜬다.

**숫자는 실제 모델 출력이며 미래 수익을 보장하지 않는다. 화면 고정 문구 `참고 지표이며 투자 권유 아님`은 유지한다.**

## 실제 파일 (2027-01-01 13:15 KST 생성 · 기준일 2026-12-31)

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
| 푸터 | `as_of` · `generated_at` | `AI 후보 기준일 …` + `매일 자동 재추론은 미연결` (2027-01-01부터 07:15 자동 추론이 연결됨 — 문구 교체는 UI 작업 몫) |

- **점수 표기 원칙**: `score`·`expected_20d_excess_pct`는 **보정 전 순위용**이다. 리스트 하단에 그 문구를 고정한다.
- **적중률 표기 원칙**: `hist_hit_rate`는 **그 종목이 오를 확률이 아니라, 같은 점수 구간이 과거에 SPY를 이긴 비율**이다(표 전체에서 같은 값 — 예: 상위 1% 구간 0.524). 화면에는 표 헤더 `구간 적중률`, 상세 칩 `과거 구간 적중률(vs SPY)`, 하단 안내 `동일 점수 구간 과거 SPY 초과 적중률(종목별 확률 아님)`로만 적는다.
- **검증 표기 원칙**: 숫자가 있다는 것만으로 `검증 완료`라고 적지 않는다. 현재 값은 내부 표본외 백테스트이므로 `백테스트 결과`(노트: `독립 재검증 전`)로 구분한다.
- **폴백**: `fetch('data/ai_latest.json')` 실패·필드 누락 시 숫자를 만들지 않고 전부 `—` 로 남기며,
  `document.documentElement[data-aiq="fallback"]` 로 상태를 남긴다. (`=live` 이면 정상 렌더)
- **규칙 상태판**은 `fetch('data/rules_state.json')` — 별개 스크립트·별개 파일. `ai_latest.json` 이 없어도 배지는 그대로 뜬다.

## 갱신 경로 — 지금 / 다음

- **매일 자동 재추론은 연결되어 있다** — 매일 07:15 KST `work/stock_daily_update.sh` 가 AI 퀀트 3종 앙상블 추론을 돌려 이 파일을 원자적으로 갈아 끼운다.
  실패하면 `WARN` 만 남기고 직전 기준일 파일을 유지하며, 같은 러너의 `data.js`·`index.html`·`hq/ckq_market.js`·`rules_state.json` 갱신은 막지 않는다.
  화면의 `스냅샷 생성` 시각(`generated_at`)과 `AI 후보 기준일`(`as_of`)이 이 자동 추론의 결과다.
- **일일 추론 경로** (실제 동작):
  1. `scripts/quant_ai/collect_universe.py --force` — 유니버스 갱신 + 전 종목 11년 일별 일봉(오늘 종가까지, 약 65초)
  2. `scripts/quant_ai/infer_daily.py` — `features.build(cutoff=기준일, last_only=True)` 로 **학습과 같은 코드 경로**에서 오늘 46피처 계산(약 10초) → 저장된 최종 모델 3종(`data/models/final_h20_A_{lgb.txt,xgb.json,cat.cbm}`)으로 점수 → 앙상블 평균 → `ai_latest.json` 원자적 교체
  3. `scripts/quant_ai/run_daily.py` 가 1·2 를 순서대로 호출하고, 모델이 없거나 학습 기준일이 30일을 넘으면 `features.py` → `labels.py` → `train_final.py` 로 재학습 후 추론한다.
- **최종 모델**: `scripts/quant_ai/train_final.py` — `train_wf.py --final` 과 같은 분할(전 기간, `label_end ≤ 기준일`, 유동성 필터)로 400라운드씩 학습해 `data/models/` 에 저장한다.
  모델마다 프로세스를 따로 띄우고(LightGBM·XGBoost 는 400라운드 한 번에, CatBoost 는 메모리 한도 때문에 100트리씩 이어 학습), CPU 예산(≈235초)을 넘기면 상태를 남기고 멈춰 다음 호출에서 이어진다. 상태는 `final_h20_A_state.json`. 3종 합쳐 약 2분 30초.
  LightGBM·XGBoost 예측은 `train_wf.py --final` + `predict_phase2.py` 결과와 소수 넷째 자리까지 일치함을 확인했다(2027-01-01). CatBoost 는 스레드 수 차이로 소수 넷째 자리에서 조금 갈린다.
- **검증 기준선(표본외)**: 워크포워드 폴드 2017~2026(`fold_*_h20_A.parquet`·`imp_*_h20_A.parquet`)와 봉인 모델(2022~2026)을 같은 데이터 기준일로 다시 학습해
  `report/hit_rate_h20_A.json`·`report/phase2_matrix.json`(`A_h20_WF`/`A_h20_SEALED`)을 갱신했다(2027-01-01).
  `validation`·`hit_rate_by_score_bucket` 은 이 연구 기준선에서 오고, 매일 추론은 캐시(`report/hit_rate_h20_A.json`)를 읽는다.
- **대용량 산출물 위치**: `prices.parquet`·`panel/`·`preds/`·`models/`·`labels_h*.parquet` 는 저장소 밖 영속 스토어 `/workspace/work/quant_ai_store/` 에 있고
  `scripts/quant_ai/data/` 에서 심링크로 잇는다(작업트리 `git reset --hard` 로는 지워지지 않음 · git 무시).
- **LightGBM 환경**: 기본 이미지에 `libgomp.so.1` 이 없어 `pip` 판 lightgbm 이 실패했다. `/workspace/.local/lib/libgomp.so.1`(Debian libgomp1)을
  사용자 영역에 두고 `site-packages/_preload_libgomp.pth` 로 전역 선로드한다(루트 권한 없이 해결).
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
- **성적표(NAV 재계산 중)**: #52 AIQ-NAV 1단계에 맞춰 누적수익률·MDD·샤프·PF·승률은 화면에 올리지 않고 `재계산 중`으로 둔다(스크립트 상단 `NAV_RECALC` 상수). 재계산이 확정되면 이 값을 `false` 로 바꾸면 같은 자리에 수치가 그대로 나타난다.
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
