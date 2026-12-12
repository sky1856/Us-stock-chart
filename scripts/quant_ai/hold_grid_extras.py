"""보유기간 격자 부가 진단 — 결과를 phase2_hold_grid.json 의 diagnostics 에 합쳐 쓴다.

  (1) β·젠센 알파: 캡별 일별 NAV 수익률을 SPY에 회귀. 초과수익이 알파인지 베타 노출인지.
  (2) 코호트(같은 진입일 묶음) 블록 t값: 진입일이 겹치는 거래를 독립표본으로 세지 않는다.
  (3) 진입일 이동(offset) 감도: 캡20·40·60에서 첫 진입일을 5거래일씩 밀어 코호트 우연을 본다.

사용: python3 scripts/quant_ai/hold_grid_extras.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C
import trade_eval as TE
import exit_verify as EV

OUT = C.DATA_DIR / "report"
JSON_PATH = OUT / "phase2_hold_grid.json"


def nav_diag(nav: pd.Series, tr: pd.DataFrame, bench: pd.Series) -> dict:
    r = nav.pct_change().dropna()
    b = bench.reindex(r.index).fillna(0.0)
    var = float(np.var(b, ddof=1))
    beta = float(np.cov(r, b, ddof=1)[0, 1] / var) if var > 0 else np.nan
    rf_d = C.CASH_RATE / 252
    alpha_d = float(r.mean() - rf_d - beta * (b.mean() - rf_d))
    ex = tr["excess_net"].to_numpy(float)
    # 진입일 코호트 단위(같은 진입일 = 한 표본)로 묶은 t값
    g = tr.groupby("entry_date")["excess_net"]
    coh = g.mean()
    t_coh = float(coh.mean() / (coh.std(ddof=1) / np.sqrt(len(coh)))) if len(coh) > 2 else np.nan
    t_naive = float(ex.mean() / (ex.std(ddof=1) / np.sqrt(len(ex)))) if len(ex) > 2 else np.nan
    return dict(beta=beta, alpha_ann=alpha_d * 252, corr=float(np.corrcoef(r, b)[0, 1]),
                spy_mean_ann=float(b.mean() * 252),
                excess_per_day=float(ex.mean() / tr["days"].mean()),
                t_naive=t_naive, cohorts=int(tr["entry_date"].nunique()),
                cohort_mean_excess=float(coh.mean()), t_cohort=t_coh)


def main() -> None:
    res = json.loads(JSON_PATH.read_text())
    res.setdefault("diagnostics", {})
    diag, offs = {}, {}

    for window in ("WF", "SEALED"):
        pred = TE.load_preds("h20_A", window)
        d0, d1 = TE.WINDOWS[window]
        o, c, _ = TE.load_prices(d0, str(pred["date"].max().date()))
        spy = TE.bench_returns(c, "SPY")
        for cap in EV.HOLD_CAPS:
            sim = EV.sim_overlay(pred, "none", 0.0008, window, max_hold=cap)
            diag[f"{window}|{cap}"] = nav_diag(sim["nav"], sim["trades"], spy)
            d = diag[f"{window}|{cap}"]
            print(f"[diag] {window:7} cap={cap:<3} beta={d['beta']:.2f} alpha={d['alpha_ann']*100:+.1f}%/yr "
                  f"ex/day={d['excess_per_day']*100:+.3f}% t_naive={d['t_naive']:.1f} "
                  f"cohorts={d['cohorts']:>3} t_cohort={d['t_cohort']:.1f}", flush=True)

        for cap in (20, 40, 60):
            rows = []
            for off in (20, 25, 30, 35, 40):
                sim = EV.sim_overlay(pred, "none", 0.0008, window, max_hold=cap, first_offset=off)
                pm, tm = TE.port_metrics(sim["nav"]), TE.trade_metrics(sim["trades"])
                rows.append(dict(offset=off, n=tm["n"], excess_mean=tm["excess_mean"],
                                 total=pm["total"], mdd=pm["mdd"], cagr=pm["cagr"],
                                 sharpe=pm["sharpe"], hit=tm["hit"]))
                print(f"[offset] {window:7} cap={cap:<3} off={off:<3} n={tm['n']:>4} "
                      f"ex={tm['excess_mean']*100:+.3f}% tot={pm['total']*100:+.1f}% "
                      f"mdd={pm['mdd']*100:.1f}% sh={pm['sharpe']:.2f}", flush=True)
            exs = np.array([r["excess_mean"] for r in rows])
            tots = np.array([r["total"] for r in rows])
            offs[f"{window}|{cap}"] = dict(rows=rows, excess_min=float(exs.min()),
                                           excess_max=float(exs.max()),
                                           excess_mean=float(exs.mean()),
                                           excess_std=float(exs.std(ddof=1)),
                                           total_min=float(tots.min()), total_max=float(tots.max()),
                                           total_mean=float(tots.mean()))

    res["diagnostics"] = dict(beta_alpha=diag, entry_offset=offs)
    JSON_PATH.write_text(json.dumps(res, ensure_ascii=False, indent=1, default=float))
    print("saved", JSON_PATH)


if __name__ == "__main__":
    main()
