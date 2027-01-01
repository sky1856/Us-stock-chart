"""매일 추론 — 저장된 최종 3종 앙상블(LightGBM·XGBoost·CatBoost)로 오늘 후보 → ai-quant/data/ai_latest.json

흐름
  1) `prices.parquet`(오늘 종가까지) → `features.build(cutoff=오늘, last_only=True)` : 오늘 행만 다시 계산
     (학습 때와 같은 features.py 코드 경로 — 미래참조 없음, 17초 내외)
  2) `data/models/` 의 최종 모델 3종(채택안 A · 46피처 · 20거래일 타겟)으로 점수 → 앙상블 평균
  3) 유동성 등급·구간 적중률·검증 요약을 붙여 `ai_latest.json` 원자적 교체 (schema v0.2)

모델 재학습은 `train_final.py` 가 맡는다(모델이 없거나 오래되면 러너가 먼저 호출).
실패하면 기존 `ai_latest.json` 을 건드리지 않고 0 이 아닌 종료코드로 끝난다.

사용:
  python3 scripts/quant_ai/infer_daily.py
  python3 scripts/quant_ai/infer_daily.py --as-of 2026-12-31   # 특정 거래일 기준(검증용)
"""
from __future__ import annotations

import os as _os
_os.environ.setdefault("ARROW_DEFAULT_MEMORY_POOL", "system")

import argparse
import json
import os
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C

OUT = C.DATA_DIR / "report"
KST = timezone(timedelta(hours=9))
TAG = "final_h20_A"
VARIANT_LABEL = "A (시장 피처 제외 46피처)"
HORIZON = 20
KINDS = ("lgb", "xgb", "cat")
MODEL_EXT = {"lgb": "txt", "xgb": "json", "cat": "cbm"}
BUCKET_CACHE = OUT / "hit_rate_h20_A.json"
FEAT_CACHE = OUT / "top_features_h20_A.json"
TMP_SUFFIX = ".tmp"


def log(msg: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)
    with open(C.LOG_DIR / "infer_daily.log", "a") as f:
        f.write(f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {msg}\n")


def state_path() -> Path:
    return C.MODEL_DIR / f"{TAG}_state.json"


def model_path(kind: str) -> Path:
    return C.MODEL_DIR / f"{TAG}_{kind}.{MODEL_EXT[kind]}"


# ------------------------------------------------------------------ 최종 모델
def load_final_state() -> dict:
    p = state_path()
    if not p.exists():
        raise SystemExit(f"최종 모델 상태 없음: {p} — 먼저 train_final.py 를 실행해야 합니다")
    st = json.loads(p.read_text())
    for k in KINDS:
        if not st["models"][k].get("done") or not model_path(k).exists():
            raise SystemExit(f"최종 모델 미완성: {k} — train_final.py 를 이어서 실행해야 합니다")
    if not st.get("done"):
        raise SystemExit("최종 모델 상태가 done 이 아닙니다 — train_final.py 를 이어서 실행해야 합니다")
    return st


def load_models(feats: list[str]):
    import lightgbm as lgb
    import xgboost as xgb
    from catboost import CatBoostRegressor

    m_lgb = lgb.Booster(model_file=str(model_path("lgb")))
    names = m_lgb.feature_name()
    if list(names) != list(feats):
        raise SystemExit("LightGBM 피처 순서가 학습 당시와 다릅니다")
    m_xgb = xgb.Booster()
    m_xgb.load_model(str(model_path("xgb")))
    m_cat = CatBoostRegressor()
    m_cat.load_model(str(model_path("cat")))
    return m_lgb, m_xgb, m_cat


def predict_all(models, X: np.ndarray, feats: list[str]) -> dict[str, np.ndarray]:
    import xgboost as xgb
    m_lgb, m_xgb, m_cat = models
    return {
        "lgb": np.asarray(m_lgb.predict(X), dtype="float64"),
        "xgb": np.asarray(m_xgb.predict(xgb.DMatrix(X, feature_names=list(feats))), dtype="float64"),
        "cat": np.asarray(m_cat.predict(X), dtype="float64"),
    }


# ------------------------------------------------------------------ 기준 통계(연구 스냅샷)
def _bucket_from_cache() -> dict | None:
    if BUCKET_CACHE.exists():
        try:
            return json.loads(BUCKET_CACHE.read_text())
        except Exception:
            return None
    return None


def hit_rate_table() -> dict:
    """점수 분위별 표본외 적중률 — WF 폴드 예측이 있으면 다시 계산하고 캐시에 저장.

    폴드 예측(`preds/fold_*_h20_A.parquet`)은 대용량이라 저장소에 없다. 매일 추론은
    `report/hit_rate_h20_A.json` 캐시를 쓰고, 폴드 재생성 뒤에는 자동으로 다시 계산한다.
    """
    files = sorted((C.DATA_DIR / "preds").glob("fold_*_h20_A.parquet"))
    cached = _bucket_from_cache()
    if cached and (not files or all(f.stat().st_mtime <= BUCKET_CACHE.stat().st_mtime for f in files)):
        return cached                      # 폴드보다 새 캐시 — 매일 추론은 그대로 읽는다(빠름)
    if files:
        import predict_phase2 as P2
        hr = P2.hit_rate_table("h20_A")
        doc = {str(k): {"n": int(v["n"]), "hit": round(float(v["hit"]), 3),
                        "avg_excess_pct": round(float(v["excess"]) * 100, 2)}
               for k, v in hr.iterrows()}
        BUCKET_CACHE.write_text(json.dumps(doc, ensure_ascii=False, indent=1))
        return doc
    if cached:
        return cached
    base = OUT / "ai_latest_phase2.json"
    if base.exists():
        doc = json.loads(base.read_text()).get("hit_rate_by_score_bucket")
        if doc:
            return doc
    raise SystemExit("구간 적중률 표가 없습니다 — WF 폴드를 학습하거나 report/hit_rate_h20_A.json 캐시가 필요합니다")


def top_features(n: int = 10) -> list[dict]:
    files = sorted(f for f in (C.DATA_DIR / "preds").glob("imp_*_h20_A.parquet")
                   if "final" not in f.stem and "sealed" not in f.stem)
    if files:
        import predict_phase2 as P2
        feats = P2.top_features("h20_A", n)
        FEAT_CACHE.write_text(json.dumps(feats, ensure_ascii=False, indent=1))
        return feats
    if FEAT_CACHE.exists():
        try:
            return json.loads(FEAT_CACHE.read_text())
        except Exception:
            return []
    return []


def validation_summary() -> dict:
    perf = json.loads((OUT / "phase2_matrix.json").read_text())
    key = f"A_h{HORIZON}"
    val = {}
    for w in ("WF", "SEALED"):
        v = perf.get(f"{key}_{w}")
        if v:
            val[w] = dict(trade={k: (round(float(x), 5) if isinstance(x, float) else x)
                                 for k, x in v["trade"].items()},
                          port={k: (round(float(x), 5) if isinstance(x, float) else x)
                                for k, x in v["port"].items() if k != "yearly"})
    return val


# ------------------------------------------------------------------ 시장 국면
def regime_labels(mrow: pd.Series) -> dict:
    up = bool(mrow["spy_ma200_dist"] > 0)
    b = float(mrow["breadth200"]) if pd.notna(mrow["breadth200"]) else 0.5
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
    both = bool(mrow["qqq_above100"] and mrow["qqq_above200"])
    one = bool(mrow["qqq_above100"] or mrow["qqq_above200"])
    ckq = "진입 허용 · 비중 100%" if both else ("부분 허용 · 비중 50%" if one else "진입 제한 · 비중 0%")
    return dict(ai_regime=name, ai_exposure=expo, ckq_regime=ckq,
                ckq_exposure=1.0 if both else (0.5 if one else 0.0))


def market_row(last: pd.Timestamp) -> pd.Series:
    """market_cut.parquet(오늘 행까지) + QQQ 100·200일선(검색기 규칙) → 기준일 행."""
    mk = pd.read_parquet(C.DATA_DIR / "market_cut.parquet")
    mk["date"] = pd.to_datetime(mk["date"])
    mk = mk.set_index("date").sort_index()
    p = pd.read_parquet(C.DATA_DIR / "prices.parquet", columns=["date", "ticker", "close"],
                        filters=[("ticker", "==", "QQQ")])
    p["date"] = pd.to_datetime(p["date"])
    q = p.set_index("date")["close"].sort_index().reindex(mk.index).ffill()
    mk["qqq_above100"] = q > q.rolling(100, min_periods=80).mean()
    mk["qqq_above200"] = q > q.rolling(200, min_periods=160).mean()
    if last not in mk.index:
        raise SystemExit(f"market_cut 에 기준일 {last.date()} 행이 없습니다")
    return mk.loc[last]


# ------------------------------------------------------------------ main
def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--as-of", default=None, help="기준 거래일 YYYY-MM-DD (기본: prices 최신 SPY 거래일)")
    a = ap.parse_args()

    import features as F
    import trade_eval as TE

    t_start = time.time()
    st = load_final_state()
    feats = list(st["features"])
    if len(feats) != 46:
        log(f"WARN 피처 수 {len(feats)} (채택안 A 는 46)")

    px = pd.read_parquet(C.DATA_DIR / "prices.parquet", columns=["date", "ticker"])
    px["date"] = pd.to_datetime(px["date"])
    last = pd.Timestamp(a.as_of) if a.as_of else px.loc[px["ticker"] == "SPY", "date"].max()
    last = pd.Timestamp(last).normalize()
    if last > px["date"].max():
        raise SystemExit(f"기준일 {last.date()} > prices 최신일 {px['date'].max().date()}")
    if last < pd.Timestamp(st["as_of"]):
        log(f"WARN 기준일 {last.date()} 가 모델 학습 기준일 {st['as_of']} 보다 이전입니다")

    # 1) 오늘 행 피처 — 학습과 같은 features.build 경로(cutoff, last_only)
    log(f"기준일 {last.date()} · 피처 계산(마지막 행만) …")
    fm = F.build(cutoff=last, last_only=True)
    panel = pd.read_parquet(C.DATA_DIR / "panel_cut")
    panel["ticker"] = panel["ticker"].astype(str)
    panel["date"] = pd.to_datetime(panel["date"])
    snap = panel[(panel["close"] >= C.MIN_PRICE) & (panel["dollar_vol20"] >= C.MIN_DOLLAR_VOL)].copy()
    snap = snap[snap["date"] == last]
    if snap.empty:
        raise SystemExit(f"{last.date()} 유동성 필터를 통과한 종목이 없습니다")
    snap = snap.sort_values("ticker").reset_index(drop=True)
    log(f"유동성 통과 {len(snap)}종목 · 피처 {len(feats)}")

    # 2) 3종 모델 추론 → 앙상블 평균
    models = load_models(feats)
    X = snap[feats].to_numpy("float32")
    preds = predict_all(models, X, feats)
    for k in KINDS:
        snap[f"pred_{k}"] = preds[k]
    snap["pred_ens"] = snap[[f"pred_{k}" for k in KINDS]].mean(axis=1)
    if not np.isfinite(snap["pred_ens"].to_numpy()).all():
        raise SystemExit("예측에 NaN 이 있습니다 — 모델/피처 확인 필요")
    snap = snap.sort_values("pred_ens", ascending=False).reset_index(drop=True)

    # 3) 유동성 등급(20일 평균 달러거래대금) — predict_phase2 와 같은 표에서
    o, c, p = TE.load_prices(str((last - pd.Timedelta(days=60)).date()), str(last.date()))
    dv = TE.dolvol_table(p, c.index)
    dv = dv[dv["date"] == last].set_index("ticker")
    snap = snap.merge(dv[["dolvol20", "dolvol5_20"]], left_on="ticker", right_index=True, how="left")
    snap["liqGrade"] = snap["dolvol20"].map(lambda v: TE.liq_grade(v) if pd.notna(v) else None)

    hr = hit_rate_table()
    top_bin = hr["99-100%"] if "99-100%" in hr else list(hr.values())[-1]

    uni = pd.read_json(C.DATA_DIR / "universe.json")
    uni["ticker"] = uni["ticker"].astype(str)
    name = dict(zip(uni["ticker"], uni["name"]))
    sector = dict(zip(uni["ticker"], uni["sector"]))

    mrow = market_row(last)
    reg = regime_labels(mrow)
    val = validation_summary()
    try:
        wf, se = val["WF"], val["SEALED"]
        adopt_reason = (f"거래당 평균 초과수익 1위(워크포워드 {wf['trade']['excess_mean']*100:+.3f}% · "
                        f"봉인 {se['trade']['excess_mean']*100:+.3f}%), "
                        f"프로핏팩터 {wf['trade']['profit_factor']:.2f}/{se['trade']['profit_factor']:.2f}, "
                        f"승률 {wf['trade']['hit']*100:.1f}%/{se['trade']['hit']*100:.1f}%")
    except Exception:
        adopt_reason = "거래당 평균 초과수익 1위(워크포워드·봉인 표본외 검증)"

    picks = []
    for i, r in snap.head(10).iterrows():
        picks.append(dict(
            rank=i + 1, ticker=r["ticker"], name=name.get(r["ticker"], r["ticker"]),
            sector=sector.get(r["ticker"], ""), price=round(float(r["close"]), 2),
            score=round(float(r["pred_ens"]), 4),
            expected_20d_excess_pct=round(float(r["pred_ens"]) * 100, 2),
            model_split={k: round(float(r[f"pred_{k}"]), 4) for k in KINDS},
            liqGrade=(None if pd.isna(r["liqGrade"]) else r["liqGrade"]),
            dolvol20=(None if pd.isna(r["dolvol20"]) else round(float(r["dolvol20"]) / 1e6, 1)),
            dolvol5_20=(None if pd.isna(r["dolvol5_20"]) else round(float(r["dolvol5_20"]), 3)),
            hist_hit_rate=round(float(top_bin["hit"]), 3),
        ))

    doc = {
        "schema_version": "0.2",
        "generated_at": datetime.now(KST).isoformat(timespec="seconds"),
        "as_of": str(last.date()),
        "adopted": {
            "variant": VARIANT_LABEL,
            "horizon_days": HORIZON,
            "rebalance_days": HORIZON,
            "reason": adopt_reason,
        },
        "model": {
            "name": "CHOKO-QUANT-AI-ENSEMBLE-P2",
            "members": ["LightGBM", "XGBoost", "CatBoost"],
            "target": f"{HORIZON}거래일 SPY 대비 초과수익",
            "entry": "신호일 다음 거래일 시가",
            "exit": f"진입 후 {HORIZON}거래일째 시가(고정 보유 — 비교용 실험 설정, 실전 규칙 아님)",
            "universe_size": int(snap["ticker"].nunique()),
            "features": len(feats),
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
            "opportunityCost": None,
        },
        "picks": picks,
        "top_features": top_features(),
        "hit_rate_by_score_bucket": hr,
        "validation": val,
        "disclaimer": "백테스트·전진검증 수치는 과거 데이터 기준이며 미래 수익을 보장하지 않습니다. "
                      "유니버스가 현재 지수 구성종목이라 생존편향이 포함되어 있습니다. "
                      "매일 07:15 KST 자동 추론으로 갱신되는 참고 지표이며 투자 권유가 아닙니다.",
    }

    # 원자적 교체 — 쓰다 죽어도 직전 파일이 남는다
    C.AI_LATEST_JSON.parent.mkdir(parents=True, exist_ok=True)
    tmp = C.AI_LATEST_JSON.with_name(C.AI_LATEST_JSON.name + TMP_SUFFIX)
    tmp.write_text(json.dumps(doc, ensure_ascii=False, indent=1))
    os.replace(tmp, C.AI_LATEST_JSON)
    (OUT / "ai_latest_phase2.json").write_text(json.dumps(doc, ensure_ascii=False, indent=1))

    log(f"기준일 {doc['as_of']} · 유니버스 {doc['model']['universe_size']} · 국면 {reg['ai_regime']} "
        f"노출 {reg['ai_exposure']:.0%} · {time.time() - t_start:.1f}s")
    print(f"상위 1% 과거 적중률 {top_bin['hit']:.1%} (n={top_bin['n']})")
    print(pd.DataFrame([{k: p[k] for k in ("rank", "ticker", "name", "price",
                                           "expected_20d_excess_pct", "liqGrade", "dolvol20")}
                        for p in picks]).to_string(index=False))
    print(f"저장: {C.AI_LATEST_JSON}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
