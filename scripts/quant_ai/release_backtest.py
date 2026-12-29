"""현금·수량 기반 과거 성적표를 다시 계산한다."""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
from pathlib import Path

import exchange_calendars as xcals
import numpy as np
import pandas as pd

import config as C
import features
import labels
import trade_eval as trades
import tracking
import train_wf
from release_daily import TAG, VARIANT, active_symbols, collect_prices, seed_inputs, write_json

STUDY_END = "2026-12-11"
MODEL_COLUMNS = ["pred_" + model for model in train_wf.MODELS]


def review_predictions(pred: pd.DataFrame, symbols: set[str], expected: pd.DatetimeIndex) -> pd.DataFrame:
    pred = pred[pred["ticker"].isin(symbols) & pred["date"].isin(expected)].copy()
    if pred.duplicated(["ticker", "date"]).any():
        raise ValueError("거래일·종목별 중복 예측이 있습니다.")
    required = MODEL_COLUMNS + ["pred_ens"]
    if not np.isfinite(pred[required]).all(axis=None):
        raise ValueError("앙상블 구성 모델의 예측이 누락됐습니다.")
    counts = pred.groupby("date").size().reindex(expected, fill_value=0)
    if (counts < C.TOP_N).any():
        raise ValueError(f"전략 구간의 후보가 누락된 거래일: {int((counts < C.TOP_N).sum())}일")
    return pred


def assess_window(window: str, symbols: set[str], calendar) -> tuple[dict, pd.DataFrame]:
    start = trades.WINDOWS[window][0]
    expected = calendar.sessions_in_range(start, STUDY_END)
    pred = trades.load_preds(TAG, window)
    if pred.empty:
        raise ValueError(f"{window} 예측 파일이 없습니다.")
    pred = review_predictions(pred, symbols, expected)
    o, c, _ = trades.load_prices(start, STUDY_END)
    shared = pd.concat([o[C.BENCHMARKS], c[C.BENCHMARKS]], axis=1).reindex(expected)
    if not (np.isfinite(shared) & (shared > 0)).all(axis=None):
        raise ValueError(f"{window} SPY/QQQ 시·종가의 거래일 누락")
    o, c = o.reindex(expected), c.reindex(expected)
    result = trades.simulate(pred, o, c, tracking.HORIZON, top_n=C.TOP_N,
                             cost=tracking.COST, tradable=symbols)
    metrics = {
        "strategy": trades.port_metrics(result["nav"]),
        "spy": trades.bench_buy_hold(o, c, "SPY", tracking.COST),
        "qqq": trades.bench_buy_hold(o, c, "QQQ", tracking.COST),
    }
    realized = trades.trade_metrics(result["trades"])
    if not realized.get("n") or any(
        not (np.isfinite(values.get("total", np.nan)) and np.isfinite(values.get("mdd", np.nan)))
        for values in metrics.values()
    ):
        raise ValueError(f"{window} 순자산 또는 거래 성적표를 검증할 수 없습니다.")

    def finite_stats(values, keys):
        return {k: round(float(values[k]), 8) if np.isfinite(values.get(k, np.nan)) else None for k in keys}

    return ({
        "from": tracking.session_date(expected[0]), "to": tracking.session_date(expected[-1]),
        "sessions": len(expected),
        "selection_period": window == "SEALED",
        "portfolios": {key: finite_stats(values, ("total", "mdd", "sharpe")) for key, values in metrics.items()},
        "trades": {"count": realized["n"], "open": realized["marked_not_exited"],
                   **finite_stats(realized, ("profit_factor_abs", "profit_factor_excess", "hit", "excess_mean"))},
    }, pred)


def rebuild(history: Path, prepared: bool) -> None:
    universe = seed_inputs()
    calendar = xcals.get_calendar("XNYS", start=C.HISTORY_START)
    if not prepared:
        end = calendar.date_to_session(STUDY_END)
        collect_prices(sorted(universe.index), calendar, end, C.HISTORY_START)
        features.build()
        labels.build_labels(tracking.HORIZON).to_parquet(
            C.DATA_DIR / f"labels_h{tracking.HORIZON}.parquet", index=False)
        for year in C.WF_YEARS:
            train_wf.run_via_subprocess(f"{year}_{TAG}", year, variant=VARIANT, horizon=tracking.HORIZON)
        train_wf.run_via_subprocess("sealed_" + TAG, None, variant=VARIANT, horizon=tracking.HORIZON)

    symbols = active_symbols(universe)
    wf, pred = assess_window("WF", symbols, calendar)
    selected, _ = assess_window("SEALED", symbols, calendar)
    realized = pred.dropna(subset=["label"]).copy()
    realized["percentile"] = realized.groupby("date")["pred_ens"].rank(pct=True)
    buckets = {}
    for name, low, high in (("95-99%", .95, .99), ("99-100%", .99, 1.01)):
        sample = realized.loc[realized["percentile"].between(low, high, inclusive="left"), "label"]
        buckets[name] = {"n": len(sample), "hit": round(float((sample > 0).mean()), 5) if len(sample) else None}

    history.mkdir(parents=True, exist_ok=True)
    write_json(history / "scorecard.json", {
        "schema": 1, "method": "cash_and_shares_nav", "variant": TAG,
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "cost_per_side": tracking.COST, "horizon_days": tracking.HORIZON,
        "windows": {"WF": wf, "SEALED": selected}, "hit_rate_by_score_bucket": buckets,
        "universe": "현재 지수 구성종목 기준",
    })
    print(f"NAV 성적표 작성 · 워크포워드 {wf['sessions']}일 · 선택 사용 {selected['sessions']}일")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--state", required=True, type=Path)
    parser.add_argument("--prepared", action="store_true", help="작업 디렉터리의 가격·예측 파일을 사용")
    args = parser.parse_args()
    rebuild(args.state, args.prepared)
