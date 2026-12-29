"""3종 트리 앙상블(LightGBM·XGBoost·CatBoost) 워크포워드 학습 + 전진검증.

구조
  폴드 Y(2017~2026): 학습 = 2015-08 ~ (Y-1)-12-31 중 라벨이 Y-01-01 전에 끝나는 행
                    검증 = Y년 1~12월 (표본외)
  봉인 표본외 : 2021-12-31 까지만 학습한 단일 모델로 2022~2026 전체 예측

  모델별로 **별도 프로세스**에서 학습한다. LightGBM·XGBoost가 잡은 대용량 메모리를
  같은 프로세스에서 회수하지 못해(2GB data-segment 한계) CatBoost 가 abort 되기 때문.

PHASE 2 추가
  --horizon H     : 라벨 보유기간(5/10/20거래일). 10 이 아니면 data/labels_h{H}.parquet 사용
  --variant V     : 피처 구성(base=49 / nomkt=46 / nomkt_noearn=43)
  --suffix S      : 태그 접미사(예: _h10_A) → fold_2017_h10_A.parquet 처럼 저장

사용:
  python3 scripts/quant_ai/train_wf.py                              # 빠진 폴드 전부(2017~2026)
  python3 scripts/quant_ai/train_wf.py --folds 2017 2018
  python3 scripts/quant_ai/train_wf.py --sealed --variant nomkt --suffix _h10_A
  python3 scripts/quant_ai/train_wf.py --final  --variant nomkt --suffix _h10_A
"""
from __future__ import annotations

# pyarrow 기본 메모리풀(mimalloc)은 VmData 를 크게 잡아 2GB 한도를 넘긴다 → 시스템 풀 사용
import os as _os
_os.environ.setdefault("ARROW_DEFAULT_MEMORY_POOL", "system")

import argparse
import gc
import json
import os
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C

PANEL = str(C.DATA_DIR / "panel")
PRED_DIR = C.DATA_DIR / "preds"
PRED_DIR.mkdir(parents=True, exist_ok=True)
COLS_KEEP = ["date", "ticker", "close", "dollar_vol20", "label", "label_pos",
             "fwd_ret", "label_end"]
MODELS = ("lgb", "xgb", "cat")
MODEL_FILES = {"lgb": "lightgbm.txt", "xgb": "xgboost.json", "cat": "catboost.cbm"}

# PHASE 2 — 피처 변형(ablation 이 시사한 제거 조합)
MKT_FEATS = ["mkt_breadth50", "mkt_breadth200", "mkt_fear_greed"]        # 날짜 단위 → 순위 모델에서 제외
EARN_FEATS = ["earn_days_since", "earn_recent5", "earn_days_to_est"]     # 실적 D-day
VARIANTS = {
    "base": [],                                   # PHASE 1 (49)
    "nomkt": MKT_FEATS,                           # A안 (46)
    "nomkt_noearn": MKT_FEATS + EARN_FEATS,       # B안 (43)
}

_LABEL_CACHE: dict[int, pd.DataFrame] = {}


def log(msg: str) -> None:
    line = f"[{time.strftime('%H:%M:%S')}] {msg}"
    print(line, flush=True)
    with open(C.LOG_DIR / "train_wf.log", "a") as f:
        f.write(line + "\n")


def load_panel(d0: str, d1: str, columns: list[str]) -> pd.DataFrame:
    df = pd.read_parquet(PANEL, columns=columns,
                         filters=[("date", ">=", pd.Timestamp(d0)),
                                  ("date", "<=", pd.Timestamp(d1))])
    df["ticker"] = df["ticker"].astype(str)
    return df


def liquid(df: pd.DataFrame) -> pd.DataFrame:
    return df[(df["close"] >= C.MIN_PRICE) & (df["dollar_vol20"] >= C.MIN_DOLLAR_VOL)]


FINAL_DAYS = 5      # 최종 모델: 마지막 5거래일 예측(오늘 후보 산출용)


def horizon_labels(h: int) -> pd.DataFrame:
    """보유기간 h 라벨(5·20일). 10일은 패널에 이미 들어 있어 쓰지 않는다."""
    if h == 10:
        raise ValueError("h=10 은 패널 라벨을 쓴다")
    if h not in _LABEL_CACHE:
        p = C.DATA_DIR / f"labels_h{h}.parquet"
        d = pd.read_parquet(p)
        d["date"] = pd.to_datetime(d["date"])
        d["ticker"] = d["ticker"].astype(str)
        _LABEL_CACHE[h] = d
    return _LABEL_CACHE[h]


def apply_horizon(df: pd.DataFrame, h: int) -> pd.DataFrame:
    """패널 라벨(h=10)을 h 라벨로 교체하고, 라벨 없는 행을 떨어뜨린다."""
    if h == 10:
        return df[df["label"].notna()]
    lab = horizon_labels(h)
    df = df.drop(columns=["label", "label_pos", "fwd_ret", "label_end"])
    out = df.merge(lab, on=["date", "ticker"], how="left")
    return out[out["label"].notna()]


def feature_list(variant: str) -> list[str]:
    feats = json.loads((C.DATA_DIR / "feature_meta.json").read_text())["features"]
    drop = set(VARIANTS[variant])
    return [f for f in feats if f not in drop]


def _split(year: int | None, final: bool = False, variant: str = "base", horizon: int = 10):
    """(학습 df, 검증 df, 피처 목록)"""
    feats = feature_list(variant)
    if final:
        meta = json.loads((C.DATA_DIR / "feature_meta.json").read_text())
        last = pd.Timestamp(meta["date_max"])
        tr = load_panel(C.TRAIN_START, str(last.date()), COLS_KEEP + feats)
        tr = apply_horizon(tr, horizon)
        tr = tr[tr["label_end"] <= last]
        va = load_panel(str((last - pd.Timedelta(days=14)).date()), str(last.date()),
                        COLS_KEEP + feats)
        return liquid(tr), liquid(va), feats
    if year is None:
        tr = load_panel(C.TRAIN_START, C.SEALED_TRAIN_END, COLS_KEEP + feats)
        tr = apply_horizon(tr, horizon)
        tr = tr[tr["label_end"] <= pd.Timestamp(C.SEALED_TRAIN_END)]
        va = load_panel(C.SEALED_TEST_START, "2026-12-31", COLS_KEEP + feats)
    else:
        t0 = pd.Timestamp(f"{year}-01-01")
        tr = load_panel(C.TRAIN_START, str((t0 - pd.Timedelta(days=1)).date()), COLS_KEEP + feats)
        tr = apply_horizon(tr, horizon)
        tr = tr[tr["label_end"] < t0]
        va = load_panel(str(t0.date()), f"{year}-12-31", COLS_KEEP + feats)
    return liquid(tr), liquid(va), feats


def train_single(kind: str, year: int | None, tag: str, seed: int = C.SEED,
                 final: bool = False, variant: str = "base", horizon: int = 10,
                 model_dir: Path | None = None) -> None:
    tr, va, feats = _split(year, final=final, variant=variant, horizon=horizon)
    log(f"  [{tag}/{kind}] 학습 {len(tr):,}행 · 검증 {len(va):,}행 · 피처 {len(feats)}")
    if len(tr) < 50000 or len(va) == 0:
        log(f"  [{tag}/{kind}] 데이터 부족 — 건너뜀")
        return
    Xtr = tr[feats].to_numpy("float32")
    ytr = tr["label"].to_numpy("float32")
    del tr
    gc.collect()
    meta = va[COLS_KEEP].copy()
    Xva = va[feats].to_numpy("float32")
    del va
    gc.collect()

    t0 = time.time()
    threads = int(os.environ.get("CHOKO_AI_THREADS", "-1"))
    if kind == "lgb":
        import lightgbm as lgb
        p = {k: v for k, v in C.LGB_PARAMS.items() if k != "n_estimators"}
        p["random_state"] = seed
        if threads > 0:
            p["num_threads"] = threads
        d = lgb.Dataset(Xtr, label=ytr, feature_name=feats)
        m = lgb.train(p, d, num_boost_round=C.LGB_PARAMS["n_estimators"])
        pred = m.predict(Xva)
        imp = pd.Series(m.feature_importance("gain"), index=feats)
    elif kind == "xgb":
        import xgboost as xgb
        p = {k: v for k, v in C.XGB_PARAMS.items() if k != "n_estimators"}
        p["random_state"] = seed
        p["nthread"] = threads
        # QuantileDMatrix: 히스토그램 압축 표현 → 메모리 1/3, 정확도 손실 미미
        dtr = xgb.QuantileDMatrix(Xtr, label=ytr, feature_names=feats, nthread=threads)
        m = xgb.train(p, dtr, num_boost_round=C.XGB_PARAMS["n_estimators"])
        pred = m.predict(xgb.DMatrix(Xva, feature_names=feats, nthread=threads))
        score = m.get_score(importance_type="gain")
        imp = pd.Series({f: score.get(f, 0.0) for f in feats})
    elif kind == "cat":
        from catboost import CatBoostRegressor
        p = dict(C.CAT_PARAMS)
        p["random_seed"] = seed
        p["thread_count"] = threads
        if os.environ.get("CAT_LOWMEM") == "1":     # 메모리 한도(2GB VmData)에 걸린 폴드 재시도용
            p["used_ram_limit"] = "600mb"
            p["thread_count"] = 1
        m = CatBoostRegressor(**p)
        m.fit(Xtr, ytr, verbose=False)
        pred = m.predict(Xva)
        imp = pd.Series(m.get_feature_importance(), index=feats)
    else:
        raise ValueError(kind)

    if model_dir is not None:
        model_dir.mkdir(parents=True, exist_ok=True)
        m.save_model(str(model_dir / MODEL_FILES[kind]))

    log(f"  [{tag}/{kind}] 완료 {time.time() - t0:.0f}s · VmData="
        f"{dict(l.split(':', 1) for l in open('/proc/self/status'))['VmData'].strip()}")
    out = meta[["date", "ticker"]].copy()
    out["pred"] = pred.astype("float32")
    out.to_parquet(PRED_DIR / f"{tag}_{kind}.parquet", index=False)
    imp.to_frame("gain").to_parquet(PRED_DIR / f"imp_{tag}_{kind}.parquet")


def combine(tag: str, horizon: int = 10) -> None:
    files = [PRED_DIR / f"{tag}_{k}.parquet" for k in MODELS]
    if not all(f.exists() for f in files):
        log(f"  [{tag}] 아직 없는 모델 있음 — 건너뜀")
        return
    base = None
    for k, f in zip(MODELS, files):
        d = pd.read_parquet(f).rename(columns={"pred": f"pred_{k}"})
        base = d if base is None else base.merge(d, on=["date", "ticker"], how="outer")
    base["pred_ens"] = base[[f"pred_{k}" for k in MODELS]].mean(axis=1)
    meta = _meta_for(tag)
    if horizon != 10:      # 보유기간 h 라벨로 교체(IC·적중률을 그 타겟 기준으로 계산하려고)
        meta = meta.drop(columns=["label", "label_pos", "fwd_ret", "label_end"])
    out = base.merge(meta, on=["date", "ticker"], how="left")
    if horizon != 10:
        out = out.merge(horizon_labels(horizon), on=["date", "ticker"], how="left")
    path = PRED_DIR / (f"sealed{tag[6:]}.parquet" if tag.startswith("sealed") else
                       f"final{tag[5:]}.parquet" if tag.startswith("final") else
                       f"fold_{tag}.parquet")
    out.to_parquet(path, index=False)
    log(f"  [{tag}] 병합 완료 {len(out):,}행 → {path}")


def _meta_for(tag: str) -> pd.DataFrame:
    if tag.startswith("final"):
        meta = json.loads((C.DATA_DIR / "feature_meta.json").read_text())
        last = pd.Timestamp(meta["date_max"])
        d = load_panel(str((last - pd.Timedelta(days=14)).date()), str(last.date()), COLS_KEEP)
        return liquid(d)[COLS_KEEP]
    if tag.startswith("sealed"):
        d = load_panel(C.SEALED_TEST_START, "2026-12-31", COLS_KEEP)
    else:
        y = tag[:4]
        d = load_panel(f"{y}-01-01", f"{y}-12-31", COLS_KEEP)
    d = liquid(d)
    return d[COLS_KEEP]


def run_via_subprocess(tag: str, year: int | None, kinds=MODELS, variant: str = "base",
                       horizon: int = 10) -> None:
    final = tag.startswith("final")
    env = dict(os.environ)
    env["LD_LIBRARY_PATH"] = "/workspace/.local/lib:" + env.get("LD_LIBRARY_PATH", "")
    for k in kinds:
        if (PRED_DIR / f"{tag}_{k}.parquet").exists():
            log(f"  [{tag}/{k}] 캐시 있음 — 건너뜀")
            continue
        cmd = [sys.executable, str(Path(__file__).resolve()), "--single", k, "--tag", tag,
               "--variant", variant, "--horizon", str(horizon)]
        if year is not None:
            cmd += ["--year", str(year)]
        if final:
            cmd += ["--final"]
        t0 = time.time()
        r = subprocess.run(cmd, env=env, capture_output=True, text=True)
        with open(C.LOG_DIR / "train_wf.log", "a") as f:
            f.write(r.stdout[-3000:] + r.stderr[-3000:])
        if r.returncode != 0:
            log(f"  [{tag}/{k}] 실패 rc={r.returncode}: {r.stderr.strip()[-300:]}")
        else:
            log(f"  [{tag}/{k}] 서브프로세스 완료 {time.time() - t0:.0f}s")
    combine(tag, horizon=horizon)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--folds", nargs="*", type=int, default=None)
    ap.add_argument("--sealed", action="store_true")
    ap.add_argument("--single", choices=MODELS, default=None)
    ap.add_argument("--year", type=int, default=None)
    ap.add_argument("--model-dir", type=Path)
    ap.add_argument("--tag", default=None)
    ap.add_argument("--final", action="store_true")
    ap.add_argument("--variant", choices=list(VARIANTS), default="base")
    ap.add_argument("--horizon", type=int, default=10)
    ap.add_argument("--suffix", default="")
    a = ap.parse_args()

    if a.single:
        year = a.year
        tag = a.tag or ("sealed" if year is None else str(year))
        train_single(a.single, year, tag, final=a.final, variant=a.variant, horizon=a.horizon,
                     model_dir=a.model_dir)
        return

    if a.final:
        run_via_subprocess("final" + a.suffix, None, variant=a.variant, horizon=a.horizon)
        return

    if a.sealed:
        run_via_subprocess("sealed" + a.suffix, None, variant=a.variant, horizon=a.horizon)
        return

    years = a.folds if a.folds else C.WF_YEARS
    for y in years:
        tag = str(y) + a.suffix
        if (PRED_DIR / f"fold_{tag}.parquet").exists():
            log(f"폴드 {tag}: 캐시 있음 — 건너뜀")
            continue
        run_via_subprocess(tag, y, variant=a.variant, horizon=a.horizon)


if __name__ == "__main__":
    main()
