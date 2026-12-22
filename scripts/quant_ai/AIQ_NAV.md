# AIQ-NAV 2단계 — 엔진 재계산 (닷 검수 대기)

닷 요청(PR #1, AIQ-NAV)에 따라 `trade_eval.py`의 NAV 계산을 바꿨다.
**재계산 결과 수치는 아직 게시하지 않는다** — 원본 파일이 저장소에 없기 때문이다.

## 바꾼 것
- NAV = 현금 + 보유 수량 × 종가. 갭 수익률과 장중 수익률을 더하는 방식 제거.
  - 반례: 전일 종가 100 → 시가 50 → 종가 100 (반대 경로 포함), 100% 보유·비용 0에서 NAV 수익 0%.
- 진입·청산 비용은 각각 한 번만 반영: 순수익 = (청산가/진입가)·(1−cost)/(1+cost) − 1.
- 청산일 시가가 없으면 진입가로 청산하지 않고 다음 거래일 시가로 미룬다.
  마지막 날까지 시가가 없으면 종가 평가로 남기고 `marked_not_exited`로 표시한다.
  미청산 포지션의 종가 평가액은 NAV에만 반영하고, 거래 수·PF 등 청산 체결
  (실현) 통계에서는 제외한다.
- QQQ/SPY 보유 비교는 진입 전만 NAV 1로 두고 진입일 첫 종가부터 평가한다
  (시가 100 → 종가 50 → 회복 경로의 최대낙폭 -50% 반영).
- PF 분리: `profit_factor_abs`(절대수익)와 `profit_factor_excess`(벤치마크 초과수익)를
  각각 일관되게 계산한다. 기존 `profit_factor`는 초과수익 PF 별칭이다.
- 같은 기간·같은 비용의 QQQ/SPY 보유 비교(`bench_buy_hold`)를 결과에 포함한다.
- 2022–2026 구간은 A·20일 선택에 쓰인 구간으로, 완전 미사용 검증이 아님을
  `WINDOW_LABELS["SEALED"]`로 별도 표기한다.

## 반례 테스트
`test_trade_eval_nav.py` — 합성 데이터만 사용하므로 원본 파일 없이 실행할 수 있다.

## 재계산에 필요한 원본 파일 (저장소에 없음)
러너(`trade_eval.py`의 `load_preds`, A·20일 기준)가 실제로 읽는 파일과 맞춘 목록이다.
- `scripts/quant_ai/data/prices.parquet` — date, ticker, open, close, volume (QQQ/SPY 포함)
- `scripts/quant_ai/data/preds/fold_*_h20_A.parquet` — 워크포워드 예측 (A·20일)
- `scripts/quant_ai/data/preds/sealed_h20_A.parquet` — 2022–2026 예측 (A·20일)
- (국면 실험용) `scripts/quant_ai/data/market.parquet` — 저장소에 있음

원본 파일이 확보되면 같은 기간·비용으로 QQQ/SPY 보유와 비교한 재계산 결과를
별도로 게시하고 닷 검수를 받는다. 매매·자동 추론·지갑·검색기 로직은 범위 밖이다.
