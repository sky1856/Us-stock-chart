"""최종(final) 3종 앙상블 모델 학습·저장 — 채택안 A(시장 피처 제외 46) · 20거래일 SPY 초과수익.

`train_wf.py --final` 과 **같은 데이터 분할**을 쓰되, 학습된 모델을
`data/models/` 에 저장해 매일 추론(`infer_daily.py`)이 재학습 없이 바로 점수를 낼 수 있게 한다.

프로세스 CPU 한도(하드 300초)를 넘지 않도록 트리(라운드)를 청크로 이어 학습한다.
  · 체크포인트: `data/models/final_h20_A_state.json` + 모델 파일
  · 한 호출에서 CPU 예산(`QUANT_AI_CPU_BUDGET`, 기본 235초)을 넘기면 거기서 멈추고
    종료코드 3(미완료 — 다시 호출)을 돌려준다. 다시 호출하면 이어서 학습한다.
  · 데이터 기준일(`feature_meta.json` date_max)이나 학습 행 수가 바뀌면 처음부터 다시 학습한다.

사용:
  python3 scripts/quant_ai/train_final.py                # 남은 모델·라운드 전부(예산 안에서)
  python3 scripts/quant_ai/train_final.py --kind lgb     # 한 모델만
  python3 scripts/quant_ai/train_final.py --status       # 진행 상태만 출력
"""
from __future__ import annotations

import os as _os
_os.environ.setdefault("ARROW_DEFAULT_MEMORY_POOL", "system")

import argparse
import gc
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
import train_wf as TW

KST = timezone(timedelta(hours=9))
VARIANT = "nomkt"        # 채택안 A — 시장 피처 제외 46피처
HORIZON = 20             # 채택안 — 20거래일 SPY 대비 초과수익
TAG = "final_h20_A"
KINDS = ("lgb", "xgb", "cat")
EXT = {"lgb": "txt", "xgb": "json", "cat": "cbm"}
TOTAL_ROUNDS = {"lgb": int(C.LGB_PARAMS["n_estimators"]),
                "xgb": int(C.XGB_PARAMS["n_estimators"]),
                "cat": int(C.CAT_PARAMS["iterations"])}
CPU_BUDGET = float(os.environ.get("QUANT_AI_CPU_BUDGET", "235"))
# 한 번에 학습할 라운드(트리) 수 — LightGBM·XGBoost 는 400라운드를 한 번에 해도 CPU 한도 안에 들어와
# train_wf.py --final 과 같은 단일 학습이 된다. CatBoost 는 100개씩 나눠 이어 학습한다(메모리·CPU 여유).
CHUNK_ENV = os.environ.get("QUANT_AI_TRAIN_CHUNK")
CHUNK_BY_KIND = {"lgb": 400, "xgb": 400, "cat": 100}


def chunk_for(kind: str) -> int:
    return int(CHUNK_ENV) if CHUNK_ENV else CHUNK_BY_KIND[kind]


def log(msg: str) -> None:
    line = f"[{time.strftime('%H:%M:%S')}] {msg}"
    print(line, flush=True)
    with open(C.LOG_DIR / "train_final.log", "a") as f:
        f.write(line + "\n")


def state_path() -> Path:
    return C.MODEL_DIR / f"{TAG}_state.json"


def model_path(kind: str) -> Path:
    return C.MODEL_DIR / f"{TAG}_{kind}.{EXT[kind]}"


def load_state() -> dict | None:
    p = state_path()
    if not p.exists():
        return None
    try:
        return json.loads(p.read_text())
    except Exception:
        return None


def save_state(st: dict) -> None:
    st["updated_at"] = datetime.now(KST).isoformat(timespec="seconds")
    tmp = state_path().with_suffix(".json.tmp")
    tmp.write_text(json.dumps(st, ensure_ascii=False, indent=1))
    os.replace(tmp, state_path())


def new_state(as_of: str, rows: int, feats: list[str]) -> dict:
    return dict(tag=TAG, variant=VARIANT, horizon=HORIZON, as_of=as_of, rows=int(rows),
                features=list(feats),
                models={k: dict(rounds=0, target=TOTAL_ROUNDS[k], done=False,
                                file=model_path(k).name) for k in KINDS},
                started_at=datetime.now(KST).isoformat(timespec="seconds"),
                updated_at=None, done=False)


def clear_models() -> None:
    for k in KINDS:
        p = model_path(k)
        if p.exists():
            p.unlink()
    sp = state_path()
    if sp.exists():
        sp.unlink()


def train_chunk(kind: str, Xtr: np.ndarray, ytr: np.ndarray, feats: list[str],
                chunk: int, done_rounds: int, path: Path):
    """이전에 저장된 모델이 있으면 이어서 chunk 라운드를 더 학습하고 저장한다."""
    init = str(path) if (done_rounds > 0 and path.exists()) else None
    t0 = time.time()
    if kind == "lgb":
        import lightgbm as lgb
        p = {k: v for k, v in C.LGB_PARAMS.items() if k != "n_estimators"}
        d = lgb.Dataset(Xtr, label=ytr, feature_name=feats)
        m = lgb.train(p, d, num_boost_round=chunk, init_model=init)
        m.save_model(str(path))
        del d
    elif kind == "xgb":
        import xgboost as xgb
        p = {k: v for k, v in C.XGB_PARAMS.items() if k != "n_estimators"}
        dtr = xgb.QuantileDMatrix(Xtr, label=ytr, feature_names=feats, nthread=-1)
        m = xgb.train(p, dtr, num_boost_round=chunk, xgb_model=init)
        m.save_model(str(path))
        del dtr
    elif kind == "cat":
        from catboost import CatBoostRegressor
        p = dict(C.CAT_PARAMS)
        p["iterations"] = chunk
        p.setdefault("allow_writing_files", False)
        if os.environ.get("CAT_LOWMEM") == "1":
            p["used_ram_limit"] = "600mb"
            p["thread_count"] = 1
        m = CatBoostRegressor(**p)
        m.fit(Xtr, ytr, verbose=False, init_model=init)
        m.save_model(str(path))
    else:
        raise ValueError(kind)
    log(f"  [{kind}] +{chunk}라운드 완료 ({time.time() - t0:.0f}s)")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--kind", action="append", choices=KINDS, default=None)
    ap.add_argument("--status", action="store_true")
    ap.add_argument("--fresh", action="store_true")
    a = ap.parse_args()

    st = load_state()
    if a.status:
        print(json.dumps(st or {"state": "none"}, ensure_ascii=False, indent=1))
        return 0

    meta = json.loads((C.DATA_DIR / "feature_meta.json").read_text())
    last = pd.Timestamp(meta["date_max"])
    kinds = tuple(a.kind) if a.kind else KINDS

    if a.fresh:
        log(f"--fresh({','.join(kinds)}): 해당 모델 기존 파일·진행 삭제")
        if st is not None:
            for k in kinds:
                if model_path(k).exists():
                    model_path(k).unlink()
                if k in st.get("models", {}):
                    st["models"][k]["rounds"] = 0
                    st["models"][k]["done"] = False
            st["done"] = False
            save_state(st)

    tr, _va, feats = TW._split(None, final=True, variant=VARIANT, horizon=HORIZON)
    rows = len(tr)
    as_of = str(last.date())
    log(f"최종 학습 데이터: {rows:,}행 · 기준일 {as_of} · 피처 {len(feats)}")

    if st is None or st.get("as_of") != as_of or int(st.get("rows", -1)) != rows \
            or st.get("features") != feats:
        if st is not None:
            log("데이터 기준일/행 수 변경 → 모델 새로 학습")
            clear_models()
        st = new_state(as_of, rows, feats)
        save_state(st)

    Xtr = tr[feats].to_numpy("float32")
    ytr = tr["label"].to_numpy("float32")
    del tr
    gc.collect()

    cpu0 = time.process_time()
    incomplete = False
    for kind in kinds:
        mk = st["models"][kind]
        path = model_path(kind)
        target = int(mk["target"])
        if mk.get("done") and path.exists():
            log(f"[{kind}] 완료됨 — 건너뜀 ({mk['rounds']}/{target})")
            continue
        if int(mk["rounds"]) > 0 and not path.exists():
            log(f"[{kind}] 모델 파일 없음 → 처음부터")
            mk["rounds"] = 0
        while int(mk["rounds"]) < target:
            chunk = min(chunk_for(kind), target - int(mk["rounds"]))
            train_chunk(kind, Xtr, ytr, feats, chunk, int(mk["rounds"]), path)
            mk["rounds"] = int(mk["rounds"]) + chunk
            mk["done"] = mk["rounds"] >= target
            save_state(st)
            cpu = time.process_time() - cpu0
            log(f"[{kind}] 누적 {mk['rounds']}/{target} · 프로세스 CPU {cpu:.0f}s "
                f"(예산 {CPU_BUDGET:.0f}s)")
            if mk["done"]:
                break
            if cpu > CPU_BUDGET:
                log("CPU 예산 도달 — 다음 호출에서 이어서 학습")
                incomplete = True
                break
        if incomplete:
            break

    if all(st["models"][k].get("done") and model_path(k).exists() for k in KINDS):
        st["done"] = True
        st["trained_at"] = datetime.now(KST).isoformat(timespec="seconds")
        st["model_bytes"] = {k: model_path(k).stat().st_size for k in KINDS}
        save_state(st)
        log(f"최종 3종 모델 완료 · 기준일 {as_of} · {rows:,}행")
        return 0
    return 3


if __name__ == "__main__":
    sys.exit(main())
