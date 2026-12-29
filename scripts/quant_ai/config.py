"""CHOKO QUANT V2.0 — AI QUANT PHASE 1: 공통 설정.

모든 경로·파라미터를 한 곳에 모은다. 수집·피처·학습·추론 스크립트는 여기만 읽는다.
"""
from __future__ import annotations

import os
from pathlib import Path

# ---------------------------------------------------------------- 경로
BASE_DIR = Path(__file__).resolve().parent          # scripts/quant_ai
REPO_DIR = BASE_DIR.parents[1]                       # 저장소 루트
DATA_DIR = Path(os.environ.get("CHOKO_AI_DATA_DIR") or BASE_DIR / "data").resolve()
CACHE_DIR = DATA_DIR / "cache"
LOG_DIR = DATA_DIR / "logs"
for _d in (DATA_DIR, CACHE_DIR, LOG_DIR):
    _d.mkdir(parents=True, exist_ok=True)

AI_LATEST_JSON = REPO_DIR / "ai-quant" / "data" / "ai_latest.json"
MODEL_DIR = DATA_DIR / "models"

# ---------------------------------------------------------------- 수집 기간
# 11년치 + 지표 웜업(240거래일 + 60일 버퍼)을 위해 2014-09 부터 받는다.
HISTORY_START = "2014-09-01"
FEATURE_START = "2015-01-01"    # 지시서 기준 데이터 기간 시작
DOWNLOAD_END = None              # None = 오늘

# ---------------------------------------------------------------- 유니버스
SECTOR_ETFS = ["XLK", "XLF", "XLE", "XLV", "XLI", "XLY", "XLP", "XLU", "XLB", "XLRE", "XLC"]

# GICS 섹터명 -> 섹터 ETF
GICS_TO_ETF = {
    "Information Technology": "XLK",
    "Financials": "XLF",
    "Energy": "XLE",
    "Health Care": "XLV",
    "Industrials": "XLI",
    "Consumer Discretionary": "XLY",
    "Consumer Staples": "XLP",
    "Utilities": "XLU",
    "Materials": "XLB",
    "Real Estate": "XLRE",
    "Communication Services": "XLC",
}

BENCHMARKS = ["QQQ", "SPY"]
CRYPTO = ["BTC-USD"]
MACRO = {
    "^VIX": "VIX",        # 공포지수
    "^TNX": "US10Y",      # 10년물 금리
    "^IRX": "US3M",       # 3개월물(단기)
    "^FVX": "US5Y",       # 5년물
    "DX-Y.NYB": "DXY",    # 달러인덱스
    "KRW=X": "USDKRW",    # 원/달러
    "CL=F": "WTI",        # 유가
}

# 유니버스 확보 실패 시 쓰는 최소 안전판(수집률 방어용) — 실제 유니버스는 위키에서 갱신
FALLBACK_SP500 = [
    "AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "BRK-B", "AVGO", "TSLA", "LLY",
    "JPM", "V", "UNH", "XOM", "MA", "COST", "JNJ", "PG", "HD", "WMT",
]

# ---------------------------------------------------------------- 타겟 / 라벨
HORIZON = 10          # 보유 거래일수 (5~20 범위의 확정값)
ENTRY_LAG = 1         # t일 종가 신호 → t+1일 시가 진입
BENCH_FOR_LABEL = "SPY"

# ---------------------------------------------------------------- 학습
WF_YEARS = list(range(2017, 2027))     # 연도별 워크포워드 (2017~2026)
TRAIN_START = "2015-01-01"
SEALED_TRAIN_END = "2021-12-31"        # 봉인 표본외(2022~2026) 단일 모델 학습 종료일
SEALED_TEST_START = "2022-01-01"
OOS1_START, OOS1_END = "2017-01-01", "2021-12-31"
OOS2_START, OOS2_END = "2022-01-01", "2026-12-31"

# ---------------------------------------------------------------- 포트폴리오
TOP_N = 10                 # 보유 종목 수 (주간 리밸런스)
REBALANCE_DAYS = 5         # 5거래일(주 1회) 리밸런스
FEE = 0.0003               # 편도 0.03% (검색기 engine.js 계좌 상수와 동일)
SLIP = 0.0005              # 편도 0.05% 슬리피지(보수적 가정)
CASH_RATE = 0.04           # 미투입 현금 연 4% (계좌 시뮬과 동일)
MIN_PRICE = 5.0
MIN_DOLLAR_VOL = 10_000_000   # 20일 평균 달러 거래대금 하한

# ---------------------------------------------------------------- ML
SEED = 42
LGB_PARAMS = dict(
    objective="huber", alpha=0.02, learning_rate=0.03, num_leaves=63,
    min_child_samples=200, subsample=0.8, subsample_freq=1,
    colsample_bytree=0.7, reg_lambda=1.0, n_estimators=400, n_jobs=-1,
    random_state=SEED, verbose=-1,
)
XGB_PARAMS = dict(
    objective="reg:squarederror", learning_rate=0.03, max_depth=6,
    min_child_weight=200, subsample=0.8, colsample_bytree=0.7,
    reg_lambda=1.0, n_estimators=400, tree_method="hist", n_jobs=-1,
    random_state=SEED, verbosity=0,
)
CAT_PARAMS = dict(
    loss_function="RMSE", learning_rate=0.04, depth=6, iterations=400,
    l2_leaf_reg=3.0, random_seed=SEED, verbose=False, thread_count=-1,
    bootstrap_type="Bernoulli", subsample=0.8, used_ram_limit="1200mb",
    max_ctr_complexity=2,
)
