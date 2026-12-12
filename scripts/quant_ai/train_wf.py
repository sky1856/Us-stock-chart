"""3종 트리 앙상블(LightGBM·XGBoost·CatBoost) 워크포워드 학습 + 전진검증.

구조
  폴드 Y(2017~2026): 학습 = 2015-08 ~ (Y-1)-12-31 중 라벨이 Y-01-01 전에 끝나는 행
                    검증 = Y년 1~12월 (표본외)
  봉인 표본외 : 2021-12-31 까지만 학습한 단일 모델로 2022~2026 전체 예측

  모델별로 **별도 프로세스**에서 학습한다. LightGBM·XGBoost가 잡은 대용량 메모리를
  같은 프로세스에서 회수하지 못해(2GB data-segment 한계) CatBoost 가 abort 되기 때문.

사용:
  python3 scripts/quant_ai/train_wf.py                  # 빠진 폴드 전부(2017~2026)
  python3 scripts/quant_ai/train_wf.py --folds 2017 2018
  python3 scripts/quant_ai/train_wf.py --sealed         # 봉인 표본외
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
MKT_FEATS = ["mkt_breadth50", "mkt_breadth200", "mkt_fear_greed"]   # 날짜 단위 → 순위 모델에서 제외(ablation)


def _split(year: int | None, final: bool = False, drop_mkt: bool = False):
    """(학습 df, 검증 df) — final 이면 전체 라벨로 학습 후 마지막 거래일 예측."""
    feats = json.loads((C.DATA_DIR / "feature_meta.json").read_text())["features"]
    if drop_mkt:
        feats = [f for f in feats if f not in MKT_FEATS]
    if final:
        meta = json.loads((C.DATA_DIR / "feature_meta.json").read_text())
        last = pd.Timestamp(meta["date_max"])
        tr = load_panel(C.TRAIN_START, str(last.date()), COLS_KEEP + feats)
        tr = tr[tr["label"].notna() & (tr["label_end"] <= last)]
        va = load_panel(str((last - pd.Timedelta(days=14)).date()), str(last.date()),
                        COLS_KEEP + feats)
        return liquid(tr), liquid(va), feats
    if year is None:
        tr = load_panel(C.TRAIN_START, C.SEALED_TRAIN_END, COLS_KEEP + feats)
        tr = tr[tr["label"].notna() & (tr["label_end"] <= pd.Timestamp(C.SEALED_TRAIN_END))]
        va = load_panel(C.SEALED_TEST_START, "2026-12-31", COLS_KEEP + feats)
    else:
        t0 = pd.Timestamp(f"{year}-01-01")
        tr = load_panel(C.TRAIN_START, str((t0 - pd.Timedelta(days=1)).date()), COLS_KEEP + feats)
        tr = tr[tr["label"].notna() & (tr["label_end"] < t0)]
        va = load_panel(str(t0.date()), f"{year}-12-31", COLS_KEEP + feats)
    return liquid(tr), liquid(va), feats


def train_single(kind: str, year: int | None, tag: str, seed: int = C.SEED,
                 final: bool = False, drop_mkt: bool = False) -> None:
    tr, va, feats = _split(year, final=final, drop_mkt=drop_mkt)
    log(f"  [{tag}/{kind}] 학습 {len(tr):,}행 · 검증 {len(va):,}행")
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
    if kind == "lgb":
        import lightgbm as lgb
        p = {k: v for k, v in C.LGB_PARAMS.items() if k != "n_estimators"}
        p["random_state"] = seed
        d = lgb.Dataset(Xtr, label=ytr, feature_name=feats)
        m = lgb.train(p, d, num_boost_round=C.LGB_PARAMS["n_estimators"])
        pred = m.predict(Xva)
        imp = pd.Series(m.feature_importance("gain"), index=feats)
    elif kind == "xgb":
        import xgboost as xgb
        p = {k: v for k, v in C.XGB_PARAMS.items() if k != "n_estimators"}
        p["random_state"] = seed
        # QuantileDMatrix: 히스토그램 압축 표현 → 메모리 1/3, 정확도 손실 미미
        dtr = xgb.QuantileDMatrix(Xtr, label=ytr, feature_names=feats, nthread=-1)
        m = xgb.train(p, dtr, num_boost_round=C.XGB_PARAMS["n_estimators"])
        pred = m.predict(xgb.DMatrix(Xva, feature_names=feats, nthread=-1))
        score = m.get_score(importance_type="gain")
        imp = pd.Series({f: score.get(f, 0.0) for f in feats})
    elif kind == "cat":
        from catboost import CatBoostRegressor
        p = dict(C.CAT_PARAMS)
        p["random_seed"] = seed
        m = CatBoostRegressor(**p)
        m.fit(Xtr, ytr, verbose=False)
        pred = m.predict(Xva)
        imp = pd.Series(m.get_feature_importance(), index=feats)
    else:
        raise ValueError(kind)

    log(f"  [{tag}/{kind}] 완료 {time.time() - t0:.0f}s · VmData="
        f"{dict(l.split(':', 1) for l in open('/proc/self/status'))['VmData'].strip()}")
    out = meta[["date", "ticker"]].copy()
    out["pred"] = pred.astype("float32")
    out.to_parquet(PRED_DIR / f"{tag}_{kind}.parquet", index=False)
    imp.to_frame("gain").to_parquet(PRED_DIR / f"imp_{tag}_{kind}.parquet")


def combine(tag: str) -> None:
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
    out = base.merge(meta, on=["date", "ticker"], how="left")
    path = PRED_DIR / (f"{tag}.parquet" if tag.startswith("sealed") else
                       f"{tag}.parquet" if tag.startswith("final") else f"fold_{tag}.parquet")
    out.to_parquet(path, index=False)
    log(f"  [{tag}] 병합 완료 {len(out):,}행 → {path}")


def _meta_for(tag: str) -> pd.DataFrame:
    if tag.startswith("final"):
        meta = json.loads((C.DATA_DIR / "feature_meta.json").read_text())
        last = pd.Timestamp(meta["date_max"])
        d = load_panel(str((last - pd.Timedelta(days=14)).date()), str(last.date()), COLS_KEEP)
        return liquid(d)[["date", "ticker", "close", "dollar_vol20", "label", "label_pos",
                          "fwd_ret", "label_end"]]
    if tag.startswith("sealed"):
        d = load_panel(C.SEALED_TEST_START, "2026-12-31", COLS_KEEP)
    else:
        y = tag[:4]
        d = load_panel(f"{y}-01-01", f"{y}-12-31", COLS_KEEP)
    d = liquid(d)
    return d[["date", "ticker", "close", "dollar_vol20", "label", "label_pos",
              "fwd_ret", "label_end"]]


def run_via_subprocess(tag: str, year: int | None, kinds=MODELS, drop_mkt: bool = False) -> None:
    final = tag in ("final", "final_nomkt")
    env = dict(os.environ)
    env["LD_LIBRARY_PATH"] = "/workspace/.local/lib:" + env.get("LD_LIBRARY_PATH", "")
    for k in kinds:
        if (PRED_DIR / f"{tag}_{k}.parquet").exists():
            log(f"  [{tag}/{k}] 캐시 있음 — 건너뜀")
            continue
        cmd = [sys.executable, str(Path(__file__).resolve()), "--single", k, "--tag", tag]
        if year is not None:
            cmd += ["--year", str(year)]
        if final:
            cmd += ["--final"]
        if drop_mkt:
            cmd += ["--drop-mkt"]
        t0 = time.time()
        r = subprocess.run(cmd, env=env, capture_output=True, text=True)
        with open(C.LOG_DIR / "train_wf.log", "a") as f:
            f.write(r.stdout[-3000:] + r.stderr[-3000:])
        if r.returncode != 0:
            log(f"  [{tag}/{k}] 실패 rc={r.returncode}: {r.stderr.strip()[-300:]}")
        else:
            log(f"  [{tag}/{k}] 서브프로세스 완료 {time.time() - t0:.0f}s")
    combine(tag)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--folds", nargs="*", type=int, default=None)
    ap.add_argument("--sealed", action="store_true")
    ap.add_argument("--single", choices=MODELS, default=None)
    ap.add_argument("--year", type=int, default=None)
    ap.add_argument("--tag", default=None)
    ap.add_argument("--final", action="store_true")
    ap.add_argument("--drop-mkt", action="store_true")
    ap.add_argument("--suffix", default="")
    a = ap.parse_args()

    if a.single:
        year = a.year
        tag = a.tag or ("sealed" if year is None else str(year))
        train_single(a.single, year, tag, final=a.final, drop_mkt=a.drop_mkt)
        return

    if a.final:
        tag = "final" + a.suffix
        run_via_subprocess(tag, None, kinds=MODELS, drop_mkt=a.drop_mkt)
        return

    if a.sealed:
        run_via_subprocess("sealed" + a.suffix, None, drop_mkt=a.drop_mkt)
        return

    years = a.folds if a.folds else C.WF_YEARS
    for y in years:
        tag = str(y) + a.suffix
        if (PRED_DIR / f"fold_{tag}.parquet").exists():
            log(f"폴드 {tag}: 캐시 있음 — 건너뜀")
            continue
        run_via_subprocess(tag, y, drop_mkt=a.drop_mkt)


if __name__ == "__main__":
    main()
