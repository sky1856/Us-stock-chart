"""ChoKo QUANT의 장마감 후보와 전진 성과를 갱신한다."""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

import exchange_calendars as xcals
import numpy as np
import pandas as pd

import config as C
import features
import labels
import tracking
import train_wf
from live_prices import price_bars
from predict_phase2 import regime_labels
from trade_eval import dolvol_table, liq_grade

VARIANT = "nomkt"
TAG = "h20_A"
MODEL_ID = "CHOKO-QUANT-AI-ENSEMBLE-P2"
SEED_DATA = Path(__file__).resolve().parent / "data"
MIN_COVERAGE = 0.95
WARMUP_SESSIONS = 257
US_SOURCES = {"SP500", "SP500+NDX", "NDX", "ETF", "BENCH"}


def read_json(path: Path, default):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def write_json(path: Path, data) -> None:
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, allow_nan=False, indent=1) + "\n",
                   encoding="utf-8")
    tmp.replace(path)


def seed_inputs() -> pd.DataFrame:
    for name in ("universe.json", "earnings.parquet"):
        src, dst = SEED_DATA / name, C.DATA_DIR / name
        if src != dst and not dst.exists():
            shutil.copyfile(src, dst)
    return pd.read_json(C.DATA_DIR / "universe.json").set_index("ticker", verify_integrity=True)


def active_symbols(universe: pd.DataFrame) -> set[str]:
    return set(universe.index[universe["source"].isin(US_SOURCES)])


def collect_prices(symbols: list[str], calendar, session, start: str) -> pd.DataFrame:
    as_of = tracking.session_date(session)
    end = (pd.Timestamp(as_of) + pd.Timedelta(days=1)).date().isoformat()
    prices = price_bars(symbols, start, end)
    prices = prices.loc[prices["date"] <= pd.Timestamp(as_of)].copy()
    columns = ["open", "high", "low", "close", "adj", "volume"]
    usable = np.isfinite(prices[columns]).all(axis=1) & (prices[columns[:5]] > 0).all(axis=1)
    # 거래량 없는 시장 지표도 달력과 국면 계산에 쓰인다.
    macro = prices["ticker"].isin(C.MACRO)
    usable |= macro & np.isfinite(prices["close"])
    prices = prices.loc[usable].copy()
    prices["date"] = prices["date"].astype("datetime64[ns]")
    macro = prices["ticker"].isin(C.MACRO)
    sessions = calendar.sessions_in_range(max(pd.Timestamp(start), calendar.first_session), as_of)
    prices = prices.loc[macro | prices["ticker"].isin(C.CRYPTO) | prices["date"].isin(sessions)]
    prices.to_parquet(C.DATA_DIR / "prices.parquet", index=False)
    return prices


def check_quotes(prices: pd.DataFrame, calendar, session, eligible: set[str]) -> tuple[set[str], pd.DatetimeIndex]:
    sessions = calendar.sessions_window(session, -(WARMUP_SESSIONS - 1))
    day = pd.Timestamp(session)
    latest = set(prices.loc[prices["date"] == day, "ticker"])
    major = set(C.BENCHMARKS + C.SECTOR_ETFS + ["^VIX"])
    if missing := major - latest:
        raise RuntimeError(f"당일 기준시세 누락: {', '.join(sorted(missing))}")
    recent = prices[prices["date"].isin(sessions)]
    counts = recent[recent["ticker"].isin(C.BENCHMARKS)].groupby("ticker")["date"].nunique()
    if any(counts.get(ticker, 0) != len(sessions) for ticker in C.BENCHMARKS):
        raise RuntimeError("SPY/QQQ 일봉에 거래일 누락이 있습니다.")
    fresh = latest & eligible
    if len(fresh) < max(C.TOP_N, MIN_COVERAGE * len(eligible)):
        raise RuntimeError(f"당일 유니버스 시세 부족: {len(fresh)}/{len(eligible)}")
    return fresh, sessions


def model_manifest(model_dir: Path, day: str) -> dict | None:
    manifest = read_json(model_dir / "manifest.json", {})
    date = manifest.get("trained_through", "")
    columns = [name for name in features.ALL_FEATS if name not in train_wf.VARIANTS[VARIANT]]
    if (day[:7] == date[:7] and date <= day and manifest.get("features") == columns
            and manifest.get("tag") == TAG
            and all((model_dir / name).is_file() for name in train_wf.MODEL_FILES.values())):
        return manifest
    return None


def train_daily_models(model_dir: Path, day: str) -> dict:
    (model_dir / "manifest.json").unlink(missing_ok=True)
    meta = features.build()
    if meta["date_max"] != day:
        raise RuntimeError("학습 피처의 마지막 거래일이 시세 기준일과 다릅니다.")
    label_set = labels.build_labels(tracking.HORIZON)
    label_set.to_parquet(C.DATA_DIR / f"labels_h{tracking.HORIZON}.parquet", index=False)
    del label_set
    model_dir.mkdir(parents=True, exist_ok=True)
    for model in train_wf.MODELS:
        path = model_dir / train_wf.MODEL_FILES[model]
        path.unlink(missing_ok=True)
        subprocess.run(
            [sys.executable, str(Path(train_wf.__file__)), "--single", model, "--final",
             "--tag", "final_" + TAG, "--variant", VARIANT, "--horizon", str(tracking.HORIZON),
             "--model-dir", str(model_dir)], check=True,
        )
        if not path.is_file():
            raise RuntimeError(f"{model} 학습 결과가 없습니다.")
    manifest = {"trained_through": day, "tag": TAG, "features": train_wf.feature_list(VARIANT)}
    write_json(model_dir / "manifest.json", manifest)
    return manifest


def score_models(model_dir: Path, panel: pd.DataFrame, columns: list[str]) -> pd.DataFrame:
    import lightgbm as lgb
    import xgboost as xgb
    from catboost import CatBoostRegressor

    X = panel[columns].replace([np.inf, -np.inf], np.nan).to_numpy(dtype="float32")
    models = train_wf.MODEL_FILES
    light = lgb.Booster(model_file=str(model_dir / models["lgb"]))
    xgb_model = xgb.Booster()
    xgb_model.load_model(str(model_dir / models["xgb"]))
    cat = CatBoostRegressor().load_model(str(model_dir / models["cat"]))
    values = pd.DataFrame({
        "lgb": light.predict(X, num_threads=2),
        "xgb": xgb_model.predict(xgb.DMatrix(X, feature_names=columns, nthread=2)),
        "cat": cat.predict(X, thread_count=2),
    }, index=panel.index)
    return values.loc[np.isfinite(values).all(axis=1)]


def vcp_states(picks: list[dict], prices: pd.DataFrame, sessions: pd.DatetimeIndex) -> dict:
    bars = {}
    tickers = {p["ticker"] for p in picks}
    for ticker, group in prices[prices["ticker"].isin(tickers)].groupby("ticker"):
        con = group.set_index("date").reindex(sessions)
        if con[["close", "high", "low", "volume"]].isna().any(axis=None):
            continue
        bars[ticker] = {key: con[col].tolist() for key, col in
                        (("c", "close"), ("h", "high"), ("l", "low"), ("v", "volume"))}
    helper = Path(__file__).with_name("entry_signals.cjs")
    result = subprocess.run(["node", str(helper)], input=json.dumps(bars, allow_nan=False),
                            text=True, capture_output=True, check=True)
    return json.loads(result.stdout)


def earnings_window(ticker: str, day: str) -> list[str] | None:
    import yfinance as yf

    try:
        values = (yf.Ticker(ticker).calendar or {}).get("Earnings Date", [])
        dates = sorted({pd.Timestamp(d).date().isoformat() for d in values if pd.notna(d)})
        return dates if dates and dates[0] >= day else None
    except Exception as error:
        print(f"{ticker} 실적 일정 조회 불가: {type(error).__name__}", file=sys.stderr)
        return None


def live_picks(panel: pd.DataFrame, model_dir: Path, manifest: dict, universe: pd.DataFrame,
               prices: pd.DataFrame, fresh: set[str], sessions: pd.DatetimeIndex,
               day: str, scorecard: dict | None) -> tuple[list[dict], int]:
    eligible = train_wf.liquid(panel[panel.index.isin(fresh)])
    scores = score_models(model_dir, eligible, manifest["features"])
    scores["score"] = scores.mean(axis=1)
    scores = scores.reset_index().sort_values(["score", "ticker"], ascending=[False, True])
    if len(scores) < C.TOP_N:
        raise RuntimeError(f"유효 모델 점수 부족: {len(scores)}종목")
    volume = dolvol_table(prices[prices["date"].isin(sessions[-30:])], sessions[-30:])
    volume = volume.loc[volume["date"] == pd.Timestamp(day)].set_index("ticker")
    buckets = (scorecard or {}).get("hit_rate_by_score_bucket", {})
    picks = []
    for rank, value in enumerate(scores.head(C.TOP_N).to_dict("records"), 1):
        ticker = value["ticker"]
        pct = (len(scores) - rank + 1) / len(scores)
        bucket = "99-100%" if pct >= .99 else "95-99%" if pct >= .95 else None
        vol = volume.at[ticker, "dolvol20"] if ticker in volume.index else np.nan
        item = universe.loc[ticker]
        picks.append({
            "rank": rank, "ticker": ticker, "name": str(item["name"]), "sector": str(item["sector"]),
            "price": round(float(panel.at[ticker, "close"]), 2),
            "score": round(value["score"], 8),
            "expected_20d_excess_pct": round(value["score"] * 100, 2),
            "model_split": {model: round(value[model], 8) for model in train_wf.MODELS},
            "liqGrade": liq_grade(vol) if pd.notna(vol) else None,
            "dolvol20": round(float(vol) / 1e6, 1) if pd.notna(vol) else None,
            "hist_hit_rate": buckets.get(bucket, {}).get("hit"),
        })
    states = vcp_states(picks, prices, sessions)
    for pick in picks:
        ticker = pick["ticker"]
        equity = universe.at[ticker, "source"] in {"SP500", "SP500+NDX", "NDX"}
        pick["entry_signals"] = {
            "as_of": day,
            "vcp": states.get(ticker, "unknown"),
            "earnings": (earnings_window(ticker, day) if equity else None),
            "earnings_applicable": equity,
        }
    return picks, len(scores)


def market_status(prices: pd.DataFrame, sessions: pd.DatetimeIndex, day: str) -> dict:
    market = pd.read_parquet(C.DATA_DIR / "market_cut.parquet").set_index("date")
    row = market.loc[pd.Timestamp(day)].copy()
    qqq = prices.loc[prices["ticker"] == "QQQ"].set_index("date")["close"].reindex(sessions)
    row["qqq_above100"] = qqq.iloc[-1] > qqq.tail(100).mean()
    row["qqq_above200"] = qqq.iloc[-1] > qqq.tail(200).mean()
    regime = regime_labels(market, row)
    return {"ai_regime": regime["ai_regime"], "ai_recommended_exposure": regime["ai_exposure"],
            "ckq_regime": regime["ckq_regime"], "ckq_recommended_exposure": regime["ckq_exposure"],
            "breadth_above_ma50": round(float(row["breadth50"]), 3),
            "breadth_above_ma200": round(float(row["breadth200"]), 3),
            "spy_vs_ma200_pct": round(float(row["spy_ma200_dist"]) * 100, 2),
            "vix": round(float(row["vix"]), 2),
            "fear_greed_proxy": round(float(row["fear_greed_proxy"]), 1)}


def run_daily(state: Path, model_dir: Path) -> None:
    calendar = xcals.get_calendar("XNYS", start=C.HISTORY_START)
    now = datetime.now(timezone.utc)
    session = tracking.completed_session(calendar, now)
    as_of = tracking.session_date(session)
    calendar_open = calendar.session_open(calendar.next_session(session))
    current = read_json(state / "daily.json", {})
    if current.get("snapshot", {}).get("as_of", "") >= as_of:
        print(f"{as_of} 후보가 이미 게시돼 있습니다.")
        return
    if now < calendar.session_close(session) + pd.Timedelta(minutes=30):
        print(f"{as_of} 시세 확정 대기 중입니다.")
        return
    if now >= calendar_open:
        print(f"{as_of} 신호의 진입 시가가 지났습니다.")
        return

    ledger = read_json(state / "history.json", {"schema": 1, "signals": {}})
    records = ledger["signals"]
    universe = seed_inputs()
    manifest = model_manifest(model_dir, as_of)
    pending = [r for r in records.values() if "result" not in r]
    pending_symbols = {p["ticker"] for record in pending for p in record["picks"]}
    start = ((pd.Timestamp(as_of) - pd.Timedelta(days=430)).date().isoformat()
             if manifest else C.HISTORY_START)
    start = min([start] + [record["entry"] for record in pending])
    prices = collect_prices(sorted(set(universe.index) | pending_symbols), calendar, session, start)
    fresh, sessions = check_quotes(prices, calendar, session, active_symbols(universe))
    if manifest is None:
        manifest = train_daily_models(model_dir, as_of)
    features.build(cutoff=pd.Timestamp(as_of), last_only=True)
    panel = pd.read_parquet(C.DATA_DIR / "panel_cut")
    panel = panel[panel["date"] == pd.Timestamp(as_of)].set_index("ticker", verify_integrity=True)
    scorecard = read_json(state / "scorecard.json", None)
    picks, total = live_picks(panel, model_dir, manifest, universe, prices, fresh, sessions, as_of, scorecard)
    now = datetime.now(timezone.utc)
    snapshot = {
        "schema_version": "0.3", "as_of": as_of, "generated_at": now.isoformat(timespec="seconds"),
        "entry_open_at": calendar_open.isoformat(), "valid_until": tracking.next_release_deadline(calendar, session),
        "model": {"name": MODEL_ID, "version": f'{TAG}-{manifest["trained_through"]}',
                  "trained_through": manifest["trained_through"], "members": ["LightGBM", "XGBoost", "CatBoost"],
                  "universe_size": total, "requested_symbols": len(active_symbols(universe)),
                  "features": len(manifest["features"]), "top_n": C.TOP_N},
        "market": market_status(prices, sessions, as_of),
        "picks": picks,
        "hit_rate_by_score_bucket": (scorecard or {}).get("hit_rate_by_score_bucket", {}),
    }
    tracking.add_signal(records, snapshot, calendar)
    summary = tracking.settle_signals(records, prices, as_of)
    write_json(state / "history.json", ledger)
    write_json(state / "daily.json", {"schema": 1, "snapshot": snapshot, "tracking": summary})
    print(f"{as_of} 후보 {len(picks)}종목 게시 데이터 작성 · 예측 이력 {len(records)}회")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--state", type=Path, required=True)
    parser.add_argument("--models", type=Path, default=C.MODEL_DIR)
    argument = parser.parse_args()
    argument.state.mkdir(parents=True, exist_ok=True)
    run_daily(argument.state, argument.models)


if __name__ == "__main__":
    main()
