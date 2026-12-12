"""타겟(보유기간)별 라벨 테이블 생성 — 5·10·20거래일 SPY 대비 초과수익.

PHASE 2 타겟 확장용. 피처 패널은 그대로 두고(재생성 비용 478MB) 라벨만
`data/labels_h{H}.parquet` 로 따로 만들어 학습 시 (date, ticker) 로 붙인다.

정의(PHASE 1 과 동일 규칙)
  신호 t일 종가 → t+1일 시가 진입 → t+1+H일 시가 청산
  label = 종목 수익률 − SPY 동일 구간 수익률
  label_end = 청산일(t+1+H) — 훈련 시 이 날짜가 검증 시작 전인 행만 쓴다(퍼지)

사용:
  python3 scripts/quant_ai/labels.py                 # 5·10·20 전부
  python3 scripts/quant_ai/labels.py --check         # 10일 라벨이 패널과 일치하는지 대조
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C

HORIZONS = (5, 10, 20)


def _wide() -> tuple[np.ndarray, pd.DatetimeIndex, list[str]]:
    p = pd.read_parquet(C.DATA_DIR / "prices.parquet", columns=["date", "ticker", "open", "close"])
    p["date"] = pd.to_datetime(p["date"])
    p = p[p["ticker"].isin([t for t in p["ticker"].unique() if t not in C.MACRO])]
    o = p.pivot_table(index="date", columns="ticker", values="open", aggfunc="last")
    c = p.pivot_table(index="date", columns="ticker", values="close", aggfunc="last")
    cal = c["SPY"].dropna().index          # NYSE 달력(BTC 주말 봉 제외)
    o = o.reindex(cal).sort_index()
    return o.to_numpy("float64"), o.index, list(o.columns)


def build_labels(h: int) -> pd.DataFrame:
    open_, dates, tickers = _wide()
    n = len(dates)
    entry = np.full_like(open_, np.nan)
    entry[:-C.ENTRY_LAG] = open_[C.ENTRY_LAG:]
    exit_ = np.full_like(open_, np.nan)
    ex = C.ENTRY_LAG + h
    exit_[:-ex] = open_[ex:]
    b = open_[:, tickers.index(C.BENCH_FOR_LABEL)]
    b_entry = np.full_like(b, np.nan); b_entry[:-C.ENTRY_LAG] = b[C.ENTRY_LAG:]
    b_exit = np.full_like(b, np.nan); b_exit[:-ex] = b[ex:]
    with np.errstate(invalid="ignore", divide="ignore"):
        fwd = exit_ / entry - 1
        bfwd = b_exit / b_entry - 1
    lab = (fwd - bfwd[:, None]).astype("float32")
    end = np.full(n, np.datetime64("NaT"), dtype="datetime64[ns]")
    end[:-ex] = dates.values[ex:]

    pan = pd.read_parquet(str(C.DATA_DIR / "panel"), columns=["date", "ticker"])
    pan["ticker"] = pan["ticker"].astype(str)
    pan["date"] = pd.to_datetime(pan["date"])
    tk_idx = {t: j for j, t in enumerate(tickers)}
    di = pd.Series(np.arange(n), index=dates)
    r = pan["date"].map(di)
    ci = pan["ticker"].map(tk_idx)
    ok = r.notna() & ci.notna()
    out = pan.loc[ok, ["date", "ticker"]].copy()
    rr = r[ok].to_numpy(int)
    cc = ci[ok].to_numpy(int)
    v = lab[rr, cc]
    out["label"] = v
    out["label_pos"] = (v > 0).astype("float32")
    out["fwd_ret"] = fwd[rr, cc].astype("float32")
    out["label_end"] = end[rr]
    out = out.dropna(subset=["label"])
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()

    if a.check:
        lab = pd.read_parquet(C.DATA_DIR / "labels_h10.parquet")
        pan = pd.read_parquet(str(C.DATA_DIR / "panel"), columns=["date", "ticker", "label", "label_end"])
        pan["ticker"] = pan["ticker"].astype(str)
        pan["date"] = pd.to_datetime(pan["date"])
        m = lab.merge(pan, on=["date", "ticker"], how="inner", suffixes=("_new", "_pan"))
        m = m.dropna(subset=["label_pan", "label_new"])
        d = (m["label_new"] - m["label_pan"]).abs()
        bad = int((d > 1e-6).sum())
        print(f"10일 라벨 대조: {len(m):,}행 · 최대차 {d.max():.2e} · 불일치 {bad}건")
        return

    for h in HORIZONS:
        df = build_labels(h)
        p = C.DATA_DIR / f"labels_h{h}.parquet"
        df.to_parquet(p, index=False)
        print(f"h={h}: {len(df):,}행 · 기간 {df['date'].min().date()}~{df['label_end'].max()}"
              f" · 초과수익 평균 {df['label'].mean()*100:+.3f}% · 적중률 {df['label_pos'].mean():.3f} → {p}")


if __name__ == "__main__":
    main()
