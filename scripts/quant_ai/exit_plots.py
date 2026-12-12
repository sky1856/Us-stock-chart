"""청산 규칙 검증 수익률 곡선 PNG (data/report/equity_exits_*.png)."""
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C
import trade_eval as TE
import exit_verify as EV

plt.rcParams["font.family"] = "Noto Sans CJK KR"
plt.rcParams["axes.unicode_minus"] = False
OUT = C.DATA_DIR / "report"

STYLE = {
    "고정 20일(현행)": ("#c62828", 2.2, "-"),
    "ATR 2× 추적손실": ("#1565c0", 1.5, "-"),
    "20일선 이탈": ("#2e7d32", 1.3, "-"),
    "마삼룰": ("#6a1b9a", 1.6, "-"),
    "고정 40일(대조군)": ("#888", 1.4, "--"),
}


def build(window):
    pred = TE.load_preds("h20_A", window)
    navs = {}
    d0, d1 = TE.WINDOWS[window]
    d1 = str(pred["date"].max().date())
    o, c, _ = TE.load_prices(d0, d1)
    navs["고정 20일(현행)"] = TE.simulate(pred, o, c, 20, rebalance=20, cost=0.0008)["nav"]
    navs["고정 40일(대조군)"] = EV.sim_overlay(pred, "none", 0.0008, window, max_hold=40)["nav"]
    navs["ATR 2× 추적손실"] = EV.sim_overlay(pred, "atr_trail", 0.0008, window)["nav"]
    navs["20일선 이탈"] = EV.sim_overlay(pred, "ma20", 0.0008, window)["nav"]
    navs["마삼룰"] = EV.sim_overlay(pred, "masan", 0.0008, window)["nav"]
    idx = navs["고정 20일(현행)"].index
    q = c["QQQ"].reindex(idx).ffill()
    navs["QQQ"] = q / q.iloc[0]
    return pd.DataFrame(navs)


for window, fname, title in (("WF", "equity_exits_wf.png", "워크포워드 2017~2026"),
                             ("SEALED", "equity_exits_sealed.png", "봉인 표본외 2022~2026")):
    df = build(window)
    fig, ax = plt.subplots(figsize=(11, 5.6), dpi=140)
    for col in df.columns:
        color, lw, ls = STYLE.get(col, ("#bbb", 1.1, ":"))
        ax.plot(df.index, df[col], color=color, lw=lw, ls=ls, label=col)
    ax.set_yscale("log")
    ax.grid(alpha=.25)
    ax.set_title(f"CHOKO QUANT AI — 청산 규칙별 수익률 곡선 · {title} (log, 편도 0.08%)")
    ax.legend(loc="upper left", fontsize=8)
    fig.tight_layout()
    fig.savefig(OUT / fname)
    plt.close(fig)
    print("saved", OUT / fname)
