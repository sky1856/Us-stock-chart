# `ai-quant/data/ai_latest.json` 스키마 초안 (v0.1)

AI 퀀트가 매일 갱신하는 화면 연동용 파일. `scripts/quant_ai/predict_daily.py`가 생성한다.
**숫자는 실제 모델 출력이며, 미래 수익 보장이 아니다.**

```jsonc
{
  "schema_version": "0.1",
  "generated_at": "2026-12-12T14:20:00+09:00",  // 생성 시각(KST)
  "as_of": "2026-12-11",                        // 신호 기준 거래일(종가)

  "model": {
    "name": "CHOKO-QUANT-AI-ENSEMBLE",
    "members": ["LightGBM", "XGBoost", "CatBoost"],
    "target": "10거래일 SPY 대비 초과수익",
    "entry": "신호일 다음 거래일 시가",
    "universe_size": 528,                        // 그 날 예측 대상(유동성 필터, 지수·선물 제외)
    "features": 49,
    "top_n": 10,
    "rebalance_days": 5
  },

  "market": {
    "regime": "하락장(보통)",                      // 국면 라벨(SPY 200일선 · 브레드스 사다리)
    "recommended_equity_exposure": 0.5,          // 0~1, 나머지는 현금(연 4%)
    "breadth_above_ma50": 0.415,                 // 유니버스 중 50일선 위 비율
    "breadth_above_ma200": 0.504,
    "spy_vs_ma200_pct": -3.81,                   // SPY의 200일선 대비 이격(%)
    "vix": 23.25,                                // ^VIX 2026-12-11 종가(검색기와 같은 값)
    "fear_greed_proxy": 33.9                     // 자체 공포탐욕(0~100, 검색기 지수와 정의 다름)
  },

  "picks": [
    {
      "rank": 1,
      "ticker": "OKTA",
      "name": "Okta, Inc.",
      "sector": "Information Technology",
      "price": 195.5,
      "score": 0.0402,                           // 앙상블 예측(10일 초과수익, 소수)
      "expected_10d_excess_pct": 4.02,
      "model_split": { "lgb": 0.0124, "xgb": 0.0559, "cat": 0.0522 },
      "rs_sector_20_pct": 17.29,                 // 섹터 ETF 대비 20일 초과수익(%)
      "mom_60_pct": 2.88,
      "rsi14": 46.7,                             // 0~100
      "atr_pct": 8.63,
      "hist_hit_rate": 0.52                      // 같은 점수 구간의 과거 표본외 적중률
    }
    // … 상위 10개
  ],

  "top_features": [ { "name": "mkt_breadth200", "importance": 0.0789 } /* …10개 */ ],

  "hit_rate_by_score_bucket": {
    "99-100%": { "n": 13936, "hit": 0.52, "avg_excess_pct": 1.59 }
    // 0-50% / 50-80% / 80-90% / 90-95% / 95-99% / 99-100%
  },

  "validation": {
    "wf_2017_2026": { "AI Top10 (100% 투입)": { "total": 39.39, "mdd": -0.583, "sharpe": 0.96 } },
    "sealed_2022_2026": { "AI Top10 (100% 투입)": { "total": 5.184, "mdd": -0.477, "sharpe": 0.92 } }
  },

  "disclaimer": "백테스트·전진검증 수치는 과거 데이터 기준이며 미래 수익을 보장하지 않습니다. 유니버스가 현재 지수 구성종목이라 생존편향이 포함되어 있습니다."
}
```

## 화면에서 쓸 때
- `picks`는 **후보 목록**이다. 1개만 사는 신호가 아니고, 5거래일 뒤 재선정된다.
- `market.recommended_equity_exposure`가 1.0 미만이면 나머지는 현금.
- `hist_hit_rate`는 표본외에서 그 점수 구간이 SPY를 이긴 비율(52%) — "절반은 지수에 진다"는 뜻으로 표기할 것.
- 기준일(`as_of`)은 반드시 `^VIX`·QQQ 등 시장 지표의 마지막 날짜와 같은지 확인(캐시가 오래되면 국면이 어긋난다).
- `validation`은 성적표 요약이며, 상세 표는 `scripts/quant_ai/REPORT.md`.
