"""워크포워드 예측 → 포트폴리오 백테스트 + 성적표.

규칙(모든 창·변형 공통)
  · 신호: t일 종가의 앙상블 점수 상위 N
  · 체결: t+1일 시가(수수료 0.03% + 슬리피지 0.05% 편도)
  · 리밸런스: 5거래일마다, 동일가중
  · 미투입 현금은 연 4% (검색기 계좌 시뮬과 동일)
  · 국면 오버레이(B안): SPY 200일선·브레드스로 주식 노출 조절

사용:
  python3 scripts/quant_ai/evaluate.py            # 워크포워드 성적표
  python3 scripts/quant_ai/evaluate.py --sealed   # 봉인 표본외 성적표
"""
from __future__ import annotations

import os as _os
_os.environ.setdefault("ARROW_DEFAULT_MEMORY_POOL", "system")

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C

OUT = C.DATA_DIR / "report"
OUT.mkdir(parents=True, exist_ok=True)


# ------------------------------------------------------------------ 데이터
def load_preds(pattern: str) -> pd.DataFrame:
    files = sorted((C.DATA_DIR / "preds").glob(pattern))
    df = pd.concat([pd.read_parquet(f) for f in files], ignore_index=True)
    df["date"] = pd.to_datetime(df["date"])
    return df.sort_values(["date", "ticker"])


def price_matrices(tickers, d0, d1):
    p = pd.read_parquet(C.DATA_DIR / "prices.parquet",
                        columns=["date", "ticker", "open", "close"],
                        filters=[("date", ">=", pd.Timestamp(d0)),
                                 ("date", "<=", pd.Timestamp(d1))])
    p["date"] = pd.to_datetime(p["date"])
    p = p[p["ticker"].isin(tickers)]
    o = p.pivot_table(index="date", columns="ticker", values="open", aggfunc="last")
    c = p.pivot_table(index="date", columns="ticker", values="close", aggfunc="last")
    # BTC 주말 봉 때문에 생기는 휴장일을 잘라낸다(NYSE 달력 = SPY 가격이 있는 날)
    cal = c["SPY"].dropna().index if "SPY" in c else c.dropna(how="all").index
    return o.reindex(cal).sort_index(), c.reindex(cal).sort_index()


def load_market(d0, d1):
    m = pd.read_parquet(C.DATA_DIR / "market.parquet")
    m["date"] = pd.to_datetime(m["date"])
    return m[(m["date"] >= pd.Timestamp(d0)) & (m["date"] <= pd.Timestamp(d1))].set_index("date")


def regime_exposure(mk: pd.Series, breadth: pd.Series) -> pd.Series:
    """국면별 권장 주식 노출(0~1)."""
    up = mk > 0                     # SPY 200일선 위
    strong = breadth >= 0.55
    mid = breadth >= 0.45
    e = pd.Series(0.35, index=up.index)
    e[up & mid] = 0.6
    e[up & strong] = 1.0
    e[~up & strong] = 0.75
    e[~up & mid] = 0.5
    return e


# ------------------------------------------------------------------ 시뮬
def simulate(pred: pd.DataFrame, sig_col: str, o: pd.DataFrame, c: pd.DataFrame,
             exposure: pd.Series | None = None, top_n: int = C.TOP_N,
             reb: int = C.REBALANCE_DAYS, cost: float = C.FEE + C.SLIP,
             cash_rate: float = C.CASH_RATE) -> tuple[pd.Series, list]:
    """일별 NAV와 체결 내역 반환."""
    dates = c.index
    cm = c.to_numpy("float64")
    om = o.reindex(index=dates, columns=c.columns).to_numpy("float64")
    tkpos = {t: i for i, t in enumerate(c.columns)}
    cash_d = cash_rate / 252

    # 날짜별 상위 종목
    pred = pred[pred["date"].isin(dates)]
    order = pred.sort_values(["date", sig_col], ascending=[True, False])
    top: dict[pd.Timestamp, list[str]] = {}
    for d, g in order.groupby("date", sort=False):
        top[d] = [t for t in g["ticker"].head(top_n) if t in tkpos]

    nav = 1.0
    navs = []
    trades = []
    hold: dict[str, float] = {}
    for j, d in enumerate(dates):
        r = 0.0
        if j % reb == 0:                       # 리밸런스 체결일(시가)
            prev = dates[j - 1] if j > 0 else None
            if prev is not None and hold:
                for t, w in hold.items():
                    i = tkpos[t]
                    px0, px1 = cm[j - 1, i], om[j, i]
                    if np.isfinite(px0) and np.isfinite(px1) and px0 > 0:
                        r += w * (px1 / px0 - 1)
            sig_day = dates[j - 1] if j > 0 else None
            picks = top.get(sig_day, []) if sig_day is not None else []
            expo = float(exposure.loc[d]) if (exposure is not None and d in exposure.index) else 1.0
            new_hold = {}
            if picks:
                w = expo / len(picks)
                for t in picks:
                    i = tkpos[t]
                    if np.isfinite(om[j, i]) and om[j, i] > 0:
                        new_hold[t] = w
            # 실제 회전(가중치 차이)만큼 비용
            names = set(hold) | set(new_hold)
            turn = sum(abs(new_hold.get(t, 0.0) - hold.get(t, 0.0)) for t in names)
            if turn > 0:
                r -= turn * cost
            # 새 포지션의 당일(시가→종가) 수익
            if new_hold:
                for t, w in new_hold.items():
                    i = tkpos[t]
                    px0, px1 = om[j, i], cm[j, i]
                    if np.isfinite(px0) and np.isfinite(px1) and px0 > 0:
                        r += w * (px1 / px0 - 1)
                trades.append(dict(date=d, n=len(new_hold), exposure=expo,
                                   picks=",".join(new_hold)))
            cash_w = max(0.0, 1.0 - sum(new_hold.values()))
            r += cash_w * cash_d
            hold = new_hold
        else:
            for t, w in hold.items():
                i = tkpos[t]
                px0, px1 = cm[j - 1, i], cm[j, i]
                if np.isfinite(px0) and np.isfinite(px1) and px0 > 0:
                    r += w * (px1 / px0 - 1)
            cash_w = max(0.0, 1.0 - sum(hold.values()))
            r += cash_w * cash_d
        nav *= (1 + r)
        navs.append(nav)
    return pd.Series(navs, index=dates), trades


# ------------------------------------------------------------------ 지표
def metrics(nav: pd.Series, trades: list, label: str) -> dict:
    ret = nav.pct_change().dropna()
    total = float(nav.iloc[-1] - 1)
    yrs = (nav.index[-1] - nav.index[0]).days / 365.25
    cagr = float((nav.iloc[-1]) ** (1 / yrs) - 1) if yrs > 0 else np.nan
    dd = nav / nav.cummax() - 1
    mdd = float(dd.min())
    rf_d = C.CASH_RATE / 252
    sharpe = float((ret.mean() - rf_d) / ret.std() * np.sqrt(252)) if ret.std() > 0 else np.nan
    sortino_dn = ret[ret < rf_d].std()
    sortino = float((ret.mean() - rf_d) / sortino_dn * np.sqrt(252)) if sortino_dn and sortino_dn > 0 else np.nan
    return dict(label=label, total=total, cagr=cagr, mdd=mdd, sharpe=sharpe,
                sortino=sortino, vol=float(ret.std() * np.sqrt(252)),
                n_trades=len(trades), yearly=yearly_from_nav(nav))


def yearly_from_nav(nav: pd.Series) -> dict:
    g = nav.groupby(nav.index.year).last()
    prev = g.shift(1)
    prev.iloc[0] = nav.iloc[0] if len(nav) else 1.0
    return {str(y): float(g[y] / prev[y] - 1) for y in g.index}


# ------------------------------------------------------------------ 본체
def run(pred_file: str, tag: str, d0: str, d1: str) -> dict:
    pred = load_preds(pred_file)
    d1 = min(pd.Timestamp(d1), pred["date"].max())
    pred = pred[(pred["date"] >= pd.Timestamp(d0)) & (pred["date"] <= d1)]
    tickers = sorted(pred["ticker"].unique())
    o, c = price_matrices(tickers + ["QQQ", "SPY"], d0, d1)
    mk = load_market(d0, d1)
    expo = regime_exposure(mk["spy_ma200_dist"], mk["breadth200"]).reindex(c.index).ffill()

    rows = []
    navs = {}

    # A: AI 전체 투입
    nav_a, tr_a = simulate(pred, "pred_ens", o, c, exposure=None)
    navs["AI_TOP10"] = nav_a
    rows.append(metrics(nav_a, tr_a, "AI Top10 (100% 투입)"))

    # B: AI + 국면 오버레이
    nav_b, tr_b = simulate(pred, "pred_ens", o, c, exposure=expo)
    navs["AI_TOP10_REGIME"] = nav_b
    rows.append(metrics(nav_b, tr_b, "AI Top10 + 국면 오버레이"))

    # 단순 모멘텀 Top10(비교 기준: ML이 단순 팩터보다 나은가)
    extra = pd.read_parquet(str(C.DATA_DIR / "panel"), columns=["date", "ticker", "ret_60"],
                            filters=[("date", ">=", pd.Timestamp(d0)),
                                     ("date", "<=", d1)])
    extra["date"] = pd.to_datetime(extra["date"])
    mom = pred[["date", "ticker"]].merge(extra, on=["date", "ticker"], how="left")
    mom = mom.dropna(subset=["ret_60"])
    if len(mom):
        nav_m, tr_m = simulate(mom, "ret_60", o, c, exposure=None)
        navs["MOM60_TOP10"] = nav_m
        rows.append(metrics(nav_m, tr_m, "단순 60일 모멘텀 Top10"))

    # 유니버스 동일가중(평균 종목)
    ew_tks = [t for t in tickers if t in c.columns]
    ew_nav = (1 + c[ew_tks].pct_change().mean(axis=1).fillna(0)).cumprod()
    navs["UNIVERSE_EW"] = ew_nav
    rows.append(metrics(ew_nav, [], "유니버스 동일가중(참고)"))

    # 벤치마크
    for b in ("QQQ", "SPY"):
        if b in c:
            nav_bh = (c[b] / c[b].iloc[0]).dropna()
            navs[b] = nav_bh
            rows.append(metrics(nav_bh, [], f"{b} 보유"))

    res = dict(tag=tag, period=f"{c.index[0].date()} ~ {c.index[-1].date()}", rows=rows)
    (OUT / f"perf_{tag}.json").write_text(json.dumps(res, ensure_ascii=False, indent=1))

    curves = pd.DataFrame(navs)
    curves.to_csv(OUT / f"nav_{tag}.csv")

    # 표
    tbl = pd.DataFrame([{k: v for k, v in r.items() if k != "yearly"} for r in rows])
    tbl["total%"] = (tbl["total"] * 100).round(1)
    tbl["cagr%"] = (tbl["cagr"] * 100).round(1)
    tbl["mdd%"] = (tbl["mdd"] * 100).round(1)
    tbl["sharpe"] = tbl["sharpe"].round(2)
    tbl["sortino"] = tbl["sortino"].round(2)
    print(tbl[["label", "total%", "cagr%", "mdd%", "sharpe", "sortino", "n_trades"]]
          .to_string(index=False))

    # 연도 표
    ytab = {}
    for r in rows:
        ytab[r["label"]] = pd.Series(r["yearly"]) * 100
    ydf = pd.DataFrame(ytab).round(1)
    print("\n연도별 수익률(%)")
    print(ydf.to_string())
    ydf.to_csv(OUT / f"yearly_{tag}.csv")
    return res


def plot(tag: str) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    cur = pd.read_csv(OUT / f"nav_{tag}.csv", index_col=0, parse_dates=True)
    fig, ax = plt.subplots(figsize=(11, 5.5), dpi=140)
    style = {"QQQ": ("#888", 1.4, "--"), "SPY": ("#bbb", 1.2, ":"),
             "UNIVERSE_EW": ("#c48", 1.1, "-."),
             "AI_TOP10": ("#2e7d32", 1.8, "-"),
             "AI_TOP10_REGIME": ("#1565c0", 1.8, "-")}
    for c0 in cur.columns:
        col, lw, ls = style.get(c0, ("#333", 1.0, "-"))
        ax.plot(cur.index, cur[c0], color=col, lw=lw, ls=ls, label=c0)
    ax.set_yscale("log")
    ax.set_title(f"CHOKO QUANT AI — {tag} equity (log scale)")
    ax.grid(alpha=0.25)
    ax.legend(loc="upper left", fontsize=8)
    fig.tight_layout()
    p = OUT / f"equity_{tag}.png"
    fig.savefig(p)
    print(f"차트 저장: {p}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--sealed", action="store_true")
    ap.add_argument("--pattern", default=None)
    ap.add_argument("--tag", default=None)
    a = ap.parse_args()
    if a.sealed:
        pat = a.pattern or "sealed.parquet"
        tag = a.tag or "sealed_2022_2026"
        run(pat, tag, C.OOS2_START, "2026-12-31")
        plot(tag)
    else:
        pat = a.pattern or "fold_*.parquet"
        tag = a.tag or "wf_2017_2026"
        run(pat, tag, C.OOS1_START, "2026-12-31")
        plot(tag)
