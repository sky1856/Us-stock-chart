"""PHASE 2 수익률 곡선·거래수익 분포 PNG 생성 (data/report/)."""
import sys
from pathlib import Path
import numpy as np, pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
plt.rcParams["font.family"] = "Noto Sans CJK KR"
plt.rcParams["axes.unicode_minus"] = False
sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C, trade_eval as TE

OUT = C.DATA_DIR / "report"
COMBOS = [("A_h20", "A", 20), ("A_h10", "A", 10), ("A_h5", "A", 5), ("BASE_h10", "BASE", 10)]
STYLE = {"A_h20": ("#c62828", 2.0, "-"), "A_h10": ("#1565c0", 1.6, "-"),
         "A_h5": ("#2e7d32", 1.3, "-"), "BASE_h10": ("#888", 1.4, "--")}

def build(window):
    navs = {}
    for label, v, h in COMBOS:
        pred = TE.load_preds(TE.combo_tag(v, h), window)
        if pred.empty:
            continue
        o, c, _ = TE.load_prices(*TE.WINDOWS[window][:1], str(pred["date"].max().date()))
        navs[label] = TE.simulate(pred, o, c, h, rebalance=h)["nav"]
    q = pd.read_parquet(C.DATA_DIR / "prices.parquet", columns=["date", "ticker", "close"],
                        filters=[("ticker", "==", "QQQ")])
    q["date"] = pd.to_datetime(q["date"])
    qs = q.set_index("date")["close"].sort_index()
    idx = navs["A_h20"].index
    navs["QQQ"] = (qs.reindex(idx).ffill() / qs.reindex(idx).ffill().iloc[0]).dropna()
    return pd.DataFrame(navs)

for window, fname, title in (("WF", "equity_phase2_wf.png", "PHASE 2 워크포워드 2017~2026"),
                             ("SEALED", "equity_phase2_sealed_2022_2026.png", "PHASE 2 봉인 표본외 2022~2026")):
    df = build(window)
    fig, ax = plt.subplots(figsize=(11, 5.5), dpi=140)
    for c0 in df.columns:
        col, lw, ls = STYLE.get(c0, ("#999", 1.2, ":"))
        ax.plot(df.index, df[c0], color=col, lw=lw, ls=ls, label=c0)
    ax.set_yscale("log"); ax.grid(alpha=.25)
    ax.set_title(f"CHOKO QUANT AI — {title} (log, 비용 0.08%/편도)")
    ax.legend(loc="upper left", fontsize=8)
    fig.tight_layout(); fig.savefig(OUT / fname); plt.close(fig)
    print("saved", OUT / fname)

# 거래수익 분포(채택안 A_h20)
fig, axes = plt.subplots(1, 2, figsize=(12, 4.4), dpi=140, sharey=True)
for ax, window in zip(axes, ("WF", "SEALED")):
    pred = TE.load_preds("h20_A", window)
    o, c, _ = TE.load_prices(TE.WINDOWS[window][0], str(pred["date"].max().date()))
    tr = TE.simulate(pred, o, c, 20, rebalance=20)["trades"]
    x = tr["excess_net"].to_numpy() * 100
    ax.hist(np.clip(x, -60, 60), bins=60, color="#c62828", alpha=.75)
    ax.axvline(0, color="#333", lw=.8)
    ax.axvline(x.mean(), color="#1565c0", lw=1.4, label=f"평균 {x.mean():+.2f}%")
    ax.axvline(np.median(x), color="#2e7d32", lw=1.2, ls="--", label=f"중앙값 {np.median(x):+.2f}%")
    ax.set_title(f"A안 20일 · {window} (n={len(x)}, SPY 대비, 비용 후)")
    ax.set_xlabel("거래당 초과수익(%)"); ax.legend(fontsize=8); ax.grid(alpha=.2)
axes[0].set_ylabel("거래 수")
fig.suptitle("거래 단위 수익 분포 — 평균은 꼬리에 의존(중앙값과 큰 격차)", fontsize=10)
fig.tight_layout(); fig.savefig(OUT / "trade_returns_h20_A.png"); plt.close(fig)
print("saved", OUT / "trade_returns_h20_A.png")
