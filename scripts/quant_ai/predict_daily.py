"""오늘 기준 AI 추천 후보 + 시장 국면 + ai_latest.json 생성.

사용:
  python3 scripts/quant_ai/predict_daily.py            # 최종 모델 예측으로 후보 산출
"""
from __future__ import annotations

import os as _os
_os.environ.setdefault("ARROW_DEFAULT_MEMORY_POOL", "system")

import json
import sys
from datetime import datetime, timezone, timedelta
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C

OUT = C.DATA_DIR / "report"
OUT.mkdir(parents=True, exist_ok=True)
KST = timezone(timedelta(hours=9))


def load_final() -> pd.DataFrame:
    f = C.DATA_DIR / "preds" / "final.parquet"
    d = pd.read_parquet(f)
    d["date"] = pd.to_datetime(d["date"])
    return d


def hit_rate_table() -> pd.DataFrame:
    """워크포워드 표본외 예측에서 점수 분위별 '10일 초과수익>0' 비율(경험적 확률)."""
    # 대표 모델(전체 피처 연도별 워크포워드)만 사용 — 변형(_nomkt) 혼입 금지
    files = sorted(f for f in (C.DATA_DIR / "preds").glob("fold_*.parquet")
                   if "_nomkt" not in f.stem)
    d = pd.concat([pd.read_parquet(f) for f in files], ignore_index=True)
    d = d.dropna(subset=["label", "pred_ens"])
    d["pct"] = d.groupby("date")["pred_ens"].rank(pct=True)
    bins = [0, .5, .8, .9, .95, .99, 1.01]
    d["bin"] = pd.cut(d["pct"], bins, right=False,
                      labels=["0-50%", "50-80%", "80-90%", "90-95%", "95-99%", "99-100%"])
    t = d.groupby("bin", observed=True).agg(n=("label", "size"),
                                            hit=("label_pos", "mean"),
                                            excess=("label", "mean"))
    return t


def top_features(n: int = 10) -> list[dict]:
    files = sorted(f for f in (C.DATA_DIR / "preds").glob("imp_*.parquet")
                   if ("nomkt" not in f.stem and "sealed" not in f.stem
                       and "final" not in f.stem))
    if not files:
        return []
    acc = None
    for f in files:
        s = pd.read_parquet(f)["gain"]
        if s.sum() <= 0:
            continue
        s = s / s.sum()
        acc = s if acc is None else acc.add(s, fill_value=0)
    if acc is None:
        return []
    acc = acc / len(files)
    out = acc.sort_values(ascending=False).head(n)
    return [{"name": k, "importance": round(float(v), 5)} for k, v in out.items()]


def regime(mk: pd.DataFrame, row: pd.Series) -> tuple[str, float]:
    up = bool(row["spy_ma200_dist"] > 0)
    b = float(row["breadth200"]) if pd.notna(row["breadth200"]) else 0.5
    if up and b >= 0.55:
        return "상승장(강)", 1.0
    if up and b >= 0.45:
        return "상승장(보통)", 0.6
    if up:
        return "혼조(지수 강·종목 약)", 0.6
    if b >= 0.55:
        return "혼조(지수 약·종목 강)", 0.75
    if b >= 0.45:
        return "하락장(보통)", 0.5
    return "하락장(강)", 0.35


def validation_summary() -> dict:
    out = {}
    for tag in ("wf_2017_2026", "sealed_2022_2026"):
        f = OUT / f"perf_{tag}.json"
        if not f.exists():
            continue
        d = json.loads(f.read_text())
        rows = {r["label"]: r for r in d["rows"]}
        out[tag] = {
            k: {kk: round(float(vv), 4) if isinstance(vv, (int, float)) else vv
                for kk, vv in r.items() if kk != "yearly"}
            for k, r in rows.items()}
    return out


def main() -> None:
    uni = pd.read_json(C.DATA_DIR / "universe.json")
    uni["ticker"] = uni["ticker"].astype(str)
    name = dict(zip(uni["ticker"], uni["name"]))
    sector = dict(zip(uni["ticker"], uni["sector"]))

    d = load_final()
    last = d["date"].max()
    snap = d[d["date"] == last].copy().sort_values("pred_ens", ascending=False)
    snap["rank"] = range(1, len(snap) + 1)

    hr = hit_rate_table()
    top_bin = hr.loc["99-100%"] if "99-100%" in hr.index else hr.iloc[-1]

    mk = pd.read_parquet(C.DATA_DIR / "market.parquet")
    mk["date"] = pd.to_datetime(mk["date"])
    mrow = mk[mk["date"] == last].iloc[-1] if (mk["date"] == last).any() else mk.iloc[-1]
    regime_name, expo = regime(mk, mrow)

    feats = top_features(10)

    picks = []
    for _, r in snap.head(10).iterrows():
        picks.append({
            "rank": int(r["rank"]),
            "ticker": r["ticker"],
            "name": name.get(r["ticker"], r["ticker"]),
            "sector": sector.get(r["ticker"], ""),
            "price": round(float(r["close"]), 2),
            "score": round(float(r["pred_ens"]), 4),
            "expected_10d_excess_pct": round(float(r["pred_ens"]) * 100, 2),
            "model_split": {k: round(float(r[f"pred_{k}"]), 4) for k in ("lgb", "xgb", "cat")},
        })

    # 참고 지표(패널에서 해당일 행)
    panel = pd.read_parquet(str(C.DATA_DIR / "panel"),
                            columns=["date", "ticker", "rs_sector_20", "ret_60", "rsi14", "atr_pct"],
                            filters=[("date", "==", last)])
    panel["ticker"] = panel["ticker"].astype(str)
    pj = panel.set_index("ticker")
    for p in picks:
        t = p["ticker"]
        if t in pj.index:
            p["rs_sector_20_pct"] = round(float(pj.loc[t, "rs_sector_20"]) * 100, 2)
            p["mom_60_pct"] = round(float(pj.loc[t, "ret_60"]) * 100, 2)
            p["rsi14"] = round(float(pj.loc[t, "rsi14"]) * 100, 1)
            p["atr_pct"] = round(float(pj.loc[t, "atr_pct"]) * 100, 2)
        p["hist_hit_rate"] = round(float(top_bin["hit"]), 3)

    doc = {
        "schema_version": "0.1",
        "generated_at": datetime.now(KST).isoformat(timespec="seconds"),
        "as_of": str(last.date()),
        "model": {
            "name": "CHOKO-QUANT-AI-ENSEMBLE",
            "members": ["LightGBM", "XGBoost", "CatBoost"],
            "target": f"{C.HORIZON}거래일 SPY 대비 초과수익",
            "entry": "신호일 다음 거래일 시가",
            "universe_size": int(snap["ticker"].nunique()),
            "features": 49,
            "top_n": C.TOP_N,
            "rebalance_days": C.REBALANCE_DAYS,
        },
        "market": {
            "regime": regime_name,
            "recommended_equity_exposure": expo,
            "breadth_above_ma50": round(float(mrow.get("breadth50", np.nan)), 3),
            "breadth_above_ma200": round(float(mrow.get("breadth200", np.nan)), 3),
            "spy_vs_ma200_pct": round(float(mrow.get("spy_ma200_dist", np.nan)) * 100, 2),
            "vix": round(float(mrow.get("vix", np.nan)), 2) if "vix" in mrow else None,
            "fear_greed_proxy": round(float(mrow.get("fear_greed_proxy", np.nan)), 1),
        },
        "picks": picks,
        "top_features": feats,
        "hit_rate_by_score_bucket": {str(k): {"n": int(v["n"]), "hit": round(float(v["hit"]), 3),
                                              "avg_excess_pct": round(float(v["excess"]) * 100, 2)}
                                     for k, v in hr.iterrows()},
        "validation": validation_summary(),
        "disclaimer": "백테스트·전진검증 수치는 과거 데이터 기준이며 미래 수익을 보장하지 않습니다. "
                      "유니버스가 현재 지수 구성종목이라 생존편향이 포함되어 있습니다.",
    }

    C.AI_LATEST_JSON.parent.mkdir(parents=True, exist_ok=True)
    C.AI_LATEST_JSON.write_text(json.dumps(doc, ensure_ascii=False, indent=1))
    (OUT / "ai_latest_preview.json").write_text(json.dumps(doc, ensure_ascii=False, indent=1))

    print(f"기준일 {doc['as_of']} · 유니버스 {doc['model']['universe_size']} · "
          f"국면 {regime_name} · 권장 노출 {expo:.0%}")
    print(f"상위 점수 구간(99~100%) 과거 10일 초과수익 적중률 {top_bin['hit']:.1%} "
          f"(n={int(top_bin['n'])})")
    print(pd.DataFrame([{k: p[k] for k in ("rank", "ticker", "name", "sector", "price",
                                           "expected_10d_excess_pct", "mom_60_pct")}
                        for p in picks]).to_string(index=False))
    print("\n상위 피처:")
    for f in feats:
        print(f"  {f['name']:<18} {f['importance']:.4f}")
    print(f"\n저장: {C.AI_LATEST_JSON}")


if __name__ == "__main__":
    main()
