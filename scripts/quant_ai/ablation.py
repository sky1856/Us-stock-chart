"""피처 ablation — 확정 추가 피처 3종(실적 D-day·브레드스·섹터 상대강도)이 실제로 값을 더하는가.

2025년 폴드(학습 ≤2024-12-31, 검증 2025)에서 LightGBM 단일 모델로 비교한다.
지표: 일별 순위상관(IC) 평균, 상위 1% 구간의 10일 초과수익 평균.

사용: python3 scripts/quant_ai/ablation.py
"""
from __future__ import annotations

import os as _os
_os.environ.setdefault("ARROW_DEFAULT_MEMORY_POOL", "system")

import gc
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import spearmanr

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C
from train_wf import COLS_KEEP, liquid, load_panel

YEAR = 2025
DROP_SETS = {
    "전체 피처": [],
    "브레드스·공포탐욕 제외": ["mkt_breadth50", "mkt_breadth200", "mkt_fear_greed"],
    "실적 D-day 제외": ["earn_days_since", "earn_recent5", "earn_days_to_est"],
    "섹터 상대강도 제외": ["rs_sector_5", "rs_sector_20", "rs_sector_60"],
    "횡단면 순위 제외": ["cs_ret_5", "cs_ret_20", "cs_ret_60", "cs_rs_sector_20"],
    "시장+실적+섹터 제외": ["mkt_breadth50", "mkt_breadth200", "mkt_fear_greed",
                            "earn_days_since", "earn_recent5", "earn_days_to_est",
                            "rs_sector_5", "rs_sector_20", "rs_sector_60"],
}


def main() -> None:
    import lightgbm as lgb

    feats_all = json.loads((C.DATA_DIR / "feature_meta.json").read_text())["features"]
    t0 = pd.Timestamp(f"{YEAR}-01-01")
    tr = load_panel(C.TRAIN_START, str((t0 - pd.Timedelta(days=1)).date()), COLS_KEEP + feats_all)
    tr = liquid(tr)
    tr = tr[tr["label"].notna() & (tr["label_end"] < t0)]
    va = liquid(load_panel(f"{YEAR}-01-01", f"{YEAR}-12-31", COLS_KEEP + feats_all))
    # 메모리 한도(2GB) 안에서 비교하려면 학습 표본을 줄여야 한다 — 40만 행 무작위
    if len(tr) > 400_000:
        tr = tr.sample(n=400_000, random_state=C.SEED)
    print(f"학습 {len(tr):,}(표본) · 검증 {len(va):,}")

    ytr = tr["label"].to_numpy("float32")
    Xtr_all = tr[feats_all].to_numpy("float32")
    del tr
    gc.collect()
    date_va = va["date"].values
    label_va = va["label"].to_numpy("float64")
    Xva_all = va[feats_all].to_numpy("float32")
    del va
    gc.collect()
    pos = {f: i for i, f in enumerate(feats_all)}

    rows = []
    for name, drops in DROP_SETS.items():
        fs = [f for f in feats_all if f not in drops]
        ix = [pos[f] for f in fs]
        Xtr = Xtr_all[:, ix]
        Xva = Xva_all[:, ix]
        p = {k: v for k, v in C.LGB_PARAMS.items() if k != "n_estimators"}
        d = lgb.Dataset(Xtr, label=ytr, feature_name=fs)
        m = lgb.train(p, d, num_boost_round=250)
        pred = m.predict(Xva)
        s = pd.DataFrame({"date": date_va, "p": pred, "y": label_va}).dropna(subset=["y"])
        ics = [spearmanr(x["p"], x["y"]).statistic for _, x in s.groupby("date") if len(x) > 20]
        s["pct"] = s.groupby("date")["p"].rank(pct=True)
        top = s[s["pct"] >= 0.99]
        rows.append(dict(config=name, n_features=len(fs), ic=float(np.nanmean(ics)),
                         top1_excess_pct=float(top["y"].mean() * 100),
                         top1_hit=float((top["y"] > 0).mean())))
        print(f"  {name:<24} 피처 {len(fs):2d} · IC {rows[-1]['ic']:.4f} · "
              f"상위1% 초과 {rows[-1]['top1_excess_pct']:.2f}% · 적중 {rows[-1]['top1_hit']:.3f}")
        del Xtr, Xva, m, d
        gc.collect()

    out = C.DATA_DIR / "report" / f"ablation_{YEAR}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(rows, ensure_ascii=False, indent=1))
    print(f"저장: {out}")


if __name__ == "__main__":
    main()
