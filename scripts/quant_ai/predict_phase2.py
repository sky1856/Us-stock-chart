"""PHASE 2 채택안 기준 오늘 후보 + 시장 국면 + 거래 검증 요약 → ai-quant/data/ai_latest.json

채택안: A안(시장 피처 제외 46피처) · 20거래일 보유.
PHASE 1 의 `predict_daily.py` 를 변형·타겟 인식 버전으로 확장한 것(라이브 연동은 하지 않음, 파일만).

사용:
  python3 scripts/quant_ai/predict_phase2.py --tag h20_A --horizon 20
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C
import trade_eval as TE

OUT = C.DATA_DIR / "report"
KST = timezone(timedelta(hours=9))


def hit_rate_table(tag: str) -> pd.DataFrame:
    files = sorted((C.DATA_DIR / "preds").glob(f"fold_*_{tag}.parquet"))
    d = pd.concat([pd.read_parquet(f) for f in files], ignore_index=True)
    d = d.dropna(subset=["label", "pred_ens"])
    d["pct"] = d.groupby("date")["pred_ens"].rank(pct=True)
    bins = [0, .5, .8, .9, .95, .99, 1.01]
    d["bin"] = pd.cut(d["pct"], bins, right=False,
                      labels=["0-50%", "50-80%", "80-90%", "90-95%", "95-99%", "99-100%"])
    return d.groupby("bin", observed=True).agg(n=("label", "size"), hit=("label_pos", "mean"),
                                               excess=("label", "mean"))


def top_features(tag: str, n: int = 10) -> list[dict]:
    files = sorted(f for f in (C.DATA_DIR / "preds").glob(f"imp_*_{tag}.parquet")
                   if "final" not in f.stem and "sealed" not in f.stem)
    acc = None
    for f in files:
        s = pd.read_parquet(f)["gain"]
        if s.sum() <= 0:
            continue
        s = s / s.sum()
        acc = s if acc is None else acc.add(s, fill_value=0)
    if acc is None:
        return []
    acc = acc / max(1, len(files))
    out = acc.sort_values(ascending=False).head(n)
    return [{"name": k, "importance": round(float(v), 5)} for k, v in out.items()]


def regime_labels(mk: pd.DataFrame, row: pd.Series) -> dict:
    up = bool(row["spy_ma200_dist"] > 0)
    b = float(row["breadth200"]) if pd.notna(row["breadth200"]) else 0.5
    if up and b >= 0.55:
        name, expo = "상승장(강)", 1.0
    elif up and b >= 0.45:
        name, expo = "상승장(보통)", 0.6
    elif up:
        name, expo = "혼조(지수 강·종목 약)", 0.6
    elif b >= 0.55:
        name, expo = "혼조(지수 약·종목 강)", 0.75
    elif b >= 0.45:
        name, expo = "하락장(보통)", 0.5
    else:
        name, expo = "하락장(강)", 0.35
    ckq = "진입 허용 · 비중 100%" if bool(row["qqq_above100"] and row["qqq_above200"]) else \
          ("진입 제한 · 비중 0%" if not (row["qqq_above100"] or row["qqq_above200"])
           else "부분 허용 · 비중 50%")
    return dict(ai_regime=name, ai_exposure=expo, ckq_regime=ckq,
                ckq_exposure=1.0 if (row["qqq_above100"] and row["qqq_above200"]) else
                (0.5 if (row["qqq_above100"] or row["qqq_above200"]) else 0.0))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", default="h20_A")
    ap.add_argument("--horizon", type=int, default=20)
    a = ap.parse_args()

    uni = pd.read_json(C.DATA_DIR / "universe.json")
    uni["ticker"] = uni["ticker"].astype(str)
    name = dict(zip(uni["ticker"], uni["name"]))
    sector = dict(zip(uni["ticker"], uni["sector"]))

    d = pd.read_parquet(C.DATA_DIR / "preds" / f"final_{a.tag}.parquet")
    d["date"] = pd.to_datetime(d["date"])
    last = d["date"].max()
    snap = d[d["date"] == last].copy().sort_values("pred_ens", ascending=False).reset_index(drop=True)

    # 유동성 등급(20일 평균 달러거래대금 분위: A≥472M B≥227M C≥122M D<122M)
    o, c, p = TE.load_prices(str((last - pd.Timedelta(days=60)).date()), str(last.date()))
    dv = TE.dolvol_table(p, c.index)
    dv = dv[dv["date"] == last].set_index("ticker")
    snap = snap.merge(dv[["dolvol20", "dolvol5_20"]], left_on="ticker", right_index=True, how="left")
    snap["liqGrade"] = snap["dolvol20"].map(lambda v: TE.liq_grade(v) if pd.notna(v) else None)

    hr = hit_rate_table(a.tag)
    top_bin = hr.loc["99-100%"] if "99-100%" in hr.index else hr.iloc[-1]

    mk = TE.market_frame("2019-01-01", str(last.date()))
    mrow = mk.iloc[-1]
    reg = regime_labels(mk, mrow)

    picks = []
    for i, r in snap.head(10).iterrows():
        picks.append(dict(
            rank=i + 1, ticker=r["ticker"], name=name.get(r["ticker"], r["ticker"]),
            sector=sector.get(r["ticker"], ""), price=round(float(r["close"]), 2),
            score=round(float(r["pred_ens"]), 4),
            expected_20d_excess_pct=round(float(r["pred_ens"]) * 100, 2),
            model_split={k: round(float(r[f"pred_{k}"]), 4) for k in ("lgb", "xgb", "cat")},
            liqGrade=(None if pd.isna(r["liqGrade"]) else r["liqGrade"]),
            dolvol20=(None if pd.isna(r["dolvol20"]) else round(float(r["dolvol20"]) / 1e6, 1)),
            dolvol5_20=(None if pd.isna(r["dolvol5_20"]) else round(float(r["dolvol5_20"]), 3)),
            hist_hit_rate=round(float(top_bin["hit"]), 3),
        ))

    perf = json.loads((OUT / "phase2_matrix.json").read_text())
    key = f"A_h{a.horizon}"
    val = {}
    for w in ("WF", "SEALED"):
        v = perf.get(f"{key}_{w}")
        if v:
            val[w] = dict(trade={k: (round(float(x), 5) if isinstance(x, float) else x)
                                 for k, x in v["trade"].items()},
                          port={k: (round(float(x), 5) if isinstance(x, float) else x)
                                for k, x in v["port"].items() if k != "yearly"})

    doc = {
        "schema_version": "0.2",
        "generated_at": datetime.now(KST).isoformat(timespec="seconds"),
        "as_of": str(last.date()),
        "adopted": {
            "variant": "A (시장 피처 제외 46피처)",
            "horizon_days": a.horizon,
            "rebalance_days": a.horizon,
            "reason": "거래당 평균 초과수익 1위(워크포워드 +2.505% · 봉인 +2.963%), "
                      "프로핏팩터 1.72/1.70, 승률 51.6%/52.5%",
        },
        "model": {
            "name": "CHOKO-QUANT-AI-ENSEMBLE-P2",
            "members": ["LightGBM", "XGBoost", "CatBoost"],
            "target": f"{a.horizon}거래일 SPY 대비 초과수익",
            "entry": "신호일 다음 거래일 시가",
            "exit": f"진입 후 {a.horizon}거래일째 시가(고정 보유 — 비교용 실험 설정, 실전 규칙 아님)",
            "universe_size": int(snap["ticker"].nunique()),
            "features": 46,
            "top_n": C.TOP_N,
        },
        "market": {
            "ai_regime": reg["ai_regime"],
            "ai_recommended_exposure": reg["ai_exposure"],
            "ckq_regime": reg["ckq_regime"],
            "ckq_recommended_exposure": reg["ckq_exposure"],
            "breadth_above_ma50": round(float(mrow.get("breadth50", np.nan)), 3),
            "breadth_above_ma200": round(float(mrow.get("breadth200", np.nan)), 3),
            "spy_vs_ma200_pct": round(float(mrow.get("spy_ma200_dist", np.nan)) * 100, 2),
            "vix": round(float(mrow.get("vix", np.nan)), 2),
            "fear_greed_proxy": round(float(mrow.get("fear_greed_proxy", np.nan)), 1),
            "opportunityCost": None,      # 규칙 상태판용 예약 필드 — 산출 전에는 null(화면 "산출 전")
        },
        "picks": picks,
        "top_features": top_features(a.tag),
        "hit_rate_by_score_bucket": {str(k): {"n": int(v["n"]), "hit": round(float(v["hit"]), 3),
                                              "avg_excess_pct": round(float(v["excess"]) * 100, 2)}
                                     for k, v in hr.iterrows()},
        "validation": val,
        "disclaimer": "백테스트·전진검증 수치는 과거 데이터 기준이며 미래 수익을 보장하지 않습니다. "
                      "유니버스가 현재 지수 구성종목이라 생존편향이 포함되어 있습니다. "
                      "라이브 연동은 하지 않았고 이 파일만 갱신했습니다.",
    }
    C.AI_LATEST_JSON.parent.mkdir(parents=True, exist_ok=True)
    C.AI_LATEST_JSON.write_text(json.dumps(doc, ensure_ascii=False, indent=1))
    (OUT / "ai_latest_phase2.json").write_text(json.dumps(doc, ensure_ascii=False, indent=1))

    print(f"기준일 {doc['as_of']} · 채택안 A·{a.horizon}일 · 유니버스 {doc['model']['universe_size']}")
    print(f"국면: AI {reg['ai_regime']} 노출 {reg['ai_exposure']:.0%} / 검색기 {reg['ckq_regime']}")
    print(f"상위 1% 과거 적중률 {top_bin['hit']:.1%} (n={int(top_bin['n'])})")
    print(pd.DataFrame([{k: p[k] for k in ("rank", "ticker", "name", "price",
                                           "expected_20d_excess_pct", "liqGrade", "dolvol20")}
                        for p in picks]).to_string(index=False))
    print(f"\n저장: {C.AI_LATEST_JSON}")


if __name__ == "__main__":
    main()
