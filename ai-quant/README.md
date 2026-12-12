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
    "universe_size": 529,                        // 그 날 예측 대상(유동성 필터 통과)
    "features": 49,
    "top_n": 10,
    "rebalance_days": 5
  },

  "market": {
    "regime": "상승장(강)",                       // 국면 라벨
    "recommended_equity_exposure": 1.0,          // 0~1, 나머지는 현금(연 4%)
    "breadth_above_ma50": 0.731,                 // 유니버스 중 50일선 위 비율
    "breadth_above_ma200": 0.811,
    "spy_vs_ma200_pct": 12.49,                   // SPY의 200일선 대비 이격(%)
    "vix": 14.41,
    "fear_greed_proxy": 75.1                     // 자체 공포탐욕(0~100)
  },

  "picks": [
    {
      "rank": 1,
      "ticker": "MRNA",
      "name": "Moderna",
      "sector": "Health Care",
      "price": 235.11,
      "score": 0.0436,                           // 앙상블 예측(10일 초과수익, 소수)
      "expected_10d_excess_pct": 4.36,
      "model_split": { "lgb": 0.0162, "xgb": 0.0582, "cat": 0.0566 },
      "rs_sector_20_pct": 6.08,                  // 섹터 ETF 대비 20일 초과수익(%)
      "mom_60_pct": 48.74,
      "rsi14": 50.7,                             // 0~100
      "atr_pct": 7.41,
      "hist_hit_rate": 0.514                     // 같은 점수 구간의 과거 표본외 적중률
    }
    // … 상위 10개
  ],

  "top_features": [ { "name": "mkt_breadth200", "importance": 0.0808 } /* …10개 */ ],

  "hit_rate_by_score_bucket": {
    "99-100%": { "n": 13959, "hit": 0.514, "avg_excess_pct": 1.46 }
    // 0-50% / 50-80% / 80-90% / 90-95% / 95-99% / 99-100%
  },

  "validation": {
    "wf_2017_2026": { "AI Top10 (100% 투입)": { "total": 15.52, "mdd": -0.578, "sharpe": 0.77 } },
    "sealed_2022_2026": { "AI Top10 (100% 투입)": { "total": 4.688, "mdd": -0.493, "sharpe": 0.88 } }
  },

  "disclaimer": "백테스트·전진검증 수치는 과거 데이터 기준이며 미래 수익을 보장하지 않습니다. 유니버스가 현재 지수 구성종목이라 생존편향이 포함되어 있습니다."
}
```

## 화면에서 쓸 때
- `picks`는 **후보 목록**이다. 1개만 사는 신호가 아니고, 5거래일 뒤 재선정된다.
- `market.recommended_equity_exposure`가 1.0 미만이면 나머지는 현금.
- `hist_hit_rate`는 표본외에서 그 점수 구간이 SPY를 이긴 비율(51%대) — "절반은 지수에 진다"는 뜻으로 표기할 것.
- `validation`은 성적표 요약이며, 상세 표는 `scripts/quant_ai/REPORT.md`.
