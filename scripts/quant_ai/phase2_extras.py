"""PHASE 2 추가 검증 — 국면 오버레이·손절·유동성·비용 민감도·D안(liquidity-aware).

사용:
  python3 scripts/quant_ai/phase2_extras.py regime     # 국면 오버레이 4종
  python3 scripts/quant_ai/phase2_extras.py sl         # 손절 0/‑7/‑12% (상위 2개 조합)
  python3 scripts/quant_ai/phase2_extras.py liq        # 유동성 L0/L1/L2 + 등급 A~D
  python3 scripts/quant_ai/phase2_extras.py cost       # 비용 0.08/0.15/0.25%
  python3 scripts/quant_ai/phase2_extras.py d          # D안(유동성 가중) w=0.1/0.2
  python3 scripts/quant_ai/phase2_extras.py all
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C
import trade_eval as TE

OUT = C.DATA_DIR / "report"
RES = OUT / "phase2_extras.json"


def save(key: str, val) -> None:
    res = json.loads(RES.read_text()) if RES.exists() else {}
    res[key] = val
    RES.write_text(json.dumps(res, ensure_ascii=False, indent=1, default=float))


def _pred_and_prices(combo: str, window: str, d0=None):
    tag = combo
    pred = TE.load_preds(tag, window)
    a, b = TE.WINDOWS[window]
    o, c, p = TE.load_prices(d0 or a, str(pred["date"].max().date()))
    return pred, o, c, p


def eval_cfg(pred, o, c, h, cost=C.FEE + C.SLIP, exposure=None, liq_min=0.0,
             stop_loss=None, rebalance=None, score_col="pred_ens") -> dict:
    sim = TE.simulate(pred, o, c, h, rebalance=rebalance or h, cost=cost, exposure=exposure,
                      liq_min=liq_min, stop_loss=stop_loss, score_col=score_col)
    return dict(port=TE.port_metrics(sim["nav"]), trade=TE.trade_metrics(sim["trades"]),
                opp=TE.opp_metrics(sim["cash_w"], TE.bench_returns(c, "SPY")),
                opp_qqq=TE.opp_metrics(sim["cash_w"], TE.bench_returns(c, "QQQ")),
                trades=sim["trades"], nav=sim["nav"])


# ---------------------------------------------------------------- 국면
def run_regime(combo: str = "h10_A", h: int = 10) -> None:
    out = {}
    for window in ("WF", "SEALED"):
        pred, o, c, _ = _pred_and_prices(combo, window)
        if pred.empty:
            continue
        mk = TE.market_frame(TE.WINDOWS[window][0], str(pred["date"].max().date()))
        variants = {
            "none": None,
            "ladder": TE.regime_ladder(mk),
            "ckq_and": TE.regime_ckq(mk, "and"),
            "ckq_ladder": TE.regime_ckq(mk, "ladder"),
            "merged": TE.regime_merged(mk),
        }
        for name, expo in variants.items():
            r = eval_cfg(pred, o, c, h, exposure=expo)
            out[f"{window}_{name}"] = {k: r[k] for k in ("port", "trade", "opp", "opp_qqq")}
            print(f"{window:7} {name:11} tot={r['port']['total']*100:+9.1f}% "
                  f"mdd={r['port']['mdd']*100:6.1f}% sh={r['port']['sharpe']:.2f} "
                  f"cash={r['opp']['avg_cash']:.2f} drag={r['opp']['cash_drag']:+.1f} "
                  f"avoid={r['opp']['avoided_loss']:+.1f} net={r['opp']['net_effect']:+.1f}", flush=True)
    save("regime", out)


# ---------------------------------------------------------------- 손절
def run_sl(combos: list[tuple[str, int]], costs=(C.FEE + C.SLIP, 0.0025)) -> None:
    out = {}
    for combo, h in combos:
        for window in ("WF", "SEALED"):
            pred, o, c, _ = _pred_and_prices(combo, window)
            if pred.empty:
                continue
            for cost in costs:
                for sl in (None, 0.07, 0.12):
                    r = eval_cfg(pred, o, c, h, cost=cost, stop_loss=sl)
                    key = f"{combo}_{window}_cost{cost}_sl{sl}"
                    out[key] = {k: r[k] for k in ("port", "trade", "opp")}
                    t = r["trade"]
                    print(f"{combo:9}{window:7} cost={cost:.4f} SL={str(sl):5} "
                          f"n={t['n']:>5} ex={t['excess_mean']*100:+.3f}% hit={t['hit']:.3f} "
                          f"avgL={t['avg_loss']*100:+.2f}% PF={t['profit_factor']:.2f} "
                          f"tot={r['port']['total']*100:+.1f}% mdd={r['port']['mdd']*100:.1f}% "
                          f"sl_exits={t['sl_exits']}", flush=True)
    save("sl", out)


# ---------------------------------------------------------------- 유동성
def liq_table(pred: pd.DataFrame, p: pd.DataFrame, cal=None) -> pd.DataFrame:
    dv = TE.dolvol_table(p, cal)
    dv["date"] = pd.to_datetime(dv["date"])
    return dv


def run_liq(combo: str = "h10_A", h: int = 10) -> None:
    out = {}
    for window in ("WF", "SEALED"):
        pred, o, c, p = _pred_and_prices(combo, window)
        if pred.empty:
            continue
        dv = liq_table(pred, p, c.index)
        m = pred.merge(dv, on=["date", "ticker"], how="left")
        for name, th in (("L0", 0.0), ("L1", 20e6), ("L2", 50e6)):
            import types
            sub = m[m["dolvol20"] >= th] if th else m
            r = eval_cfg(sub, o, c, h, liq_min=th)
            out[f"{window}_{name}"] = {k: r[k] for k in ("port", "trade", "opp")}
            t = r["trade"]
            print(f"{window:7} {name} n={t['n']:>5} ex={t['excess_mean']*100:+.3f}% "
                  f"hit={t['hit']:.3f} avgL={t['avg_loss']*100:+.2f}% PF={t['profit_factor']:.2f} "
                  f"tot={r['port']['total']*100:+.1f}%", flush=True)
        # 등급별 성과
        base = eval_cfg(m, o, c, h)
        tr = base["trades"].merge(m[["date", "ticker", "dolvol20"]].rename(columns={"date": "sig_date"}),
                                  on=["sig_date", "ticker"], how="left")
        tr["grade"] = tr["dolvol20"].map(lambda v: TE.liq_grade(v) if pd.notna(v) else "?")
        g = {}
        for grade, sub in tr.groupby("grade"):
            g[grade] = TE.trade_metrics(sub)
        out[f"{window}_grade"] = g
        dist = m.drop_duplicates(["date", "ticker"])["dolvol20"].map(
            lambda v: TE.liq_grade(v) if pd.notna(v) else "?").value_counts(normalize=True)
        out[f"{window}_grade_share"] = {k: float(v) for k, v in dist.items()}
        print(f"{window} 등급 분포: " + ", ".join(f"{k} {v:.1%}" for k, v in dist.items()), flush=True)

        # 회전율·얇은 종목 비중
        picks = m.sort_values(["date", "pred_ens"], ascending=[True, False]).groupby("date")["ticker"].head(10)
        top_days = m.sort_values(["date", "pred_ens"], ascending=[True, False]).groupby("date").head(10)
        thin = float((top_days["dolvol20"] < 20e6).mean()) if len(top_days) else np.nan
        # 리밸런스 주기별 교체 비율
        dts = sorted(m["date"].unique())[::h]
        rep = []
        sets = [set(m[m["date"] == d].nlargest(10, "pred_ens")["ticker"]) for d in dts]
        for a, b in zip(sets[:-1], sets[1:]):
            rep.append(len(a & b) / 10)
        out[f"{window}_turnover"] = dict(thin_share=thin, same_name_ratio=float(np.mean(rep)),
                                        rebalances=int(len(dts)),
                                        years=float((max(dts) - min(dts)).days / 365.25))
        print(f"{window} Top10 중 $20M 미만 비중 {thin:.1%} · 직전 Top10 유지 비율 {np.mean(rep):.1%}",
              flush=True)
    save("liq", out)


# ---------------------------------------------------------------- 비용
def run_cost(combo: str = "h10_A", h: int = 10) -> None:
    out = {}
    for window in ("WF", "SEALED"):
        pred, o, c, _ = _pred_and_prices(combo, window)
        if pred.empty:
            continue
        for cost in (0.0008, 0.0015, 0.0025):
            r = eval_cfg(pred, o, c, h, cost=cost)
            out[f"{window}_{cost}"] = {k: r[k] for k in ("port", "trade", "opp")}
            t = r["trade"]
            print(f"{window:7} cost={cost:.4f} n={t['n']:>5} ex={t['excess_mean']*100:+.3f}% "
                  f"PF={t['profit_factor']:.2f} tot={r['port']['total']*100:+.1f}% "
                  f"mdd={r['port']['mdd']*100:.1f}% sh={r['port']['sharpe']:.2f}", flush=True)
    save("cost", out)


# ---------------------------------------------------------------- D안
def run_d(combo: str = "h10_A", h: int = 10, weights=(0.1, 0.2)) -> None:
    out = {}
    for window in ("WF", "SEALED"):
        pred, o, c, p = _pred_and_prices(combo, window)
        if pred.empty:
            continue
        dv = liq_table(pred, p, c.index)[["date", "ticker", "dolvol20", "dolvol5_20"]]
        m = pred.merge(dv, on=["date", "ticker"], how="left")
        m["liq_z"] = m.groupby("date")["dolvol20"].transform(
            lambda s: (np.log1p(s) - np.log1p(s).mean()) / (np.log1p(s).std() or 1))
        m["score_z"] = m.groupby("date")["pred_ens"].transform(
            lambda s: (s - s.mean()) / (s.std() or 1))
        base = eval_cfg(m, o, c, h, score_col="pred_ens")
        out[f"{window}_w0.0"] = {k: base[k] for k in ("port", "trade", "opp")}
        for w in weights:
            m["score_d"] = m["score_z"] + w * m["liq_z"]
            r = eval_cfg(m, o, c, h, score_col="score_d")
            out[f"{window}_w{w}"] = {k: r[k] for k in ("port", "trade", "opp")}
            t = r["trade"]
            print(f"{window:7} D안 w={w}: n={t['n']:>5} ex={t['excess_mean']*100:+.3f}% "
                  f"hit={t['hit']:.3f} PF={t['profit_factor']:.2f} tot={r['port']['total']*100:+.1f}%",
                  flush=True)
    save("d", out)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("what", nargs="?", default="all")
    ap.add_argument("--combo", default="h10_A")
    ap.add_argument("--sl-combos", default="h20_A:20,h10_base:10")
    ap.add_argument("--horizon", type=int, default=20)
    a = ap.parse_args()
    combos = [(c.split(":")[0], int(c.split(":")[1])) for c in a.sl_combos.split(",")]
    if a.what in ("regime", "all"):
        run_regime(a.combo, a.horizon)
    if a.what in ("liq", "all"):
        run_liq(a.combo, a.horizon)
    if a.what in ("cost", "all"):
        run_cost(a.combo, a.horizon)
    if a.what in ("d", "all"):
        run_d(a.combo, 10)
    if a.what in ("sl", "all"):
        run_sl(combos)
