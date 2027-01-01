"""AI 퀀트 일일 갱신 오케스트레이터 — 시세 수집 → (필요 시) 최종 모델 재학습 → 오늘 추론.

07:15 러너(`work/stock_daily_update.sh`)가 호출한다. 실패하면 0 이 아닌 종료코드로 끝나고
기존 `ai-quant/data/ai_latest.json` 은 건드리지 않는다.

  1) collect_universe.py --force        : 유니버스 갱신 + 전 종목 11년 일봉(오늘 종가까지)
  2) 최종 모델 점검
       · 모델/상태 없음·미완성         → features.py → labels.py → train_final.py(CPU 한도만큼 반복)
       · 학습 기준일이 오늘보다 오래됨  → 같은 재학습 (기본 30일: AI_RETRAIN_DAYS)
  3) infer_daily.py                      : 오늘 46피처 + 3종 모델 → ai_latest.json 원자적 교체

사용:
  python3 scripts/quant_ai/run_daily.py
  python3 scripts/quant_ai/run_daily.py --retrain   # 기준일과 무관하게 재학습 후 추론
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C

HERE = Path(__file__).resolve().parent
TAG = "final_h20_A"
KINDS = ("lgb", "xgb", "cat")
EXT = {"lgb": "txt", "xgb": "json", "cat": "cbm"}
RETRAIN_DAYS = int(os.environ.get("AI_RETRAIN_DAYS", "30"))
STEP_TIMEOUT = int(os.environ.get("AI_STEP_TIMEOUT", "900"))


def log(msg: str) -> None:
    line = f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {msg}"
    print(line, flush=True)
    with open(C.LOG_DIR / "run_daily.log", "a") as f:
        f.write(line + "\n")


def _env() -> dict:
    e = dict(os.environ)
    e["LD_LIBRARY_PATH"] = "/workspace/.local/lib:" + e.get("LD_LIBRARY_PATH", "")
    e["PYTHONUNBUFFERED"] = "1"
    return e


def run(script: str, args: list[str], timeout: int = STEP_TIMEOUT) -> int:
    t0 = time.time()
    cmd = [sys.executable, str(HERE / script)] + args
    log(f"▶ {script} {' '.join(args)}".rstrip())
    try:
        r = subprocess.run(cmd, cwd=str(C.REPO_DIR), env=_env(), timeout=timeout,
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        rc, out = r.returncode, r.stdout
    except subprocess.TimeoutExpired as ex:
        rc, out = 124, (ex.stdout or "") if isinstance(ex.stdout, str) else ""
        log(f"  timeout {timeout}s")
    tail = "\n".join((out or "").strip().splitlines()[-4:])
    if tail:
        log(tail)
    log(f"◀ {script} rc={rc} ({time.time() - t0:.0f}s)")
    return rc


def model_needs_retrain(last) -> tuple[bool, str]:
    import pandas as pd
    sp = C.MODEL_DIR / f"{TAG}_state.json"
    if not sp.exists():
        return True, "모델 상태 없음"
    try:
        st = json.loads(sp.read_text())
    except Exception:
        return True, "모델 상태 파일 손상"
    if not st.get("done") or any(not st.get("models", {}).get(k, {}).get("done") for k in KINDS):
        return True, "모델 학습 미완료"
    if any(not (C.MODEL_DIR / f"{TAG}_{k}.{EXT[k]}").exists() for k in KINDS):
        return True, "모델 파일 누락"
    age = (last - pd.Timestamp(st["as_of"])).days
    if age > RETRAIN_DAYS:
        return True, f"학습 기준일 {st['as_of']} 이 {age}일 지남(>{RETRAIN_DAYS}일)"
    return False, f"모델 유효(학습 기준일 {st['as_of']}, {age}일 전)"


def main() -> int:
    import pandas as pd

    ap = argparse.ArgumentParser()
    ap.add_argument("--retrain", action="store_true")
    a = ap.parse_args()

    # 1) 시세·유니버스 수집(전 종목, 오늘 종가까지)
    rc = run("collect_universe.py", ["--force"], timeout=STEP_TIMEOUT)
    if rc != 0:
        log(f"FAIL 수집 실패 rc={rc} — 기존 ai_latest.json 유지")
        return 2
    try:
        px = pd.read_parquet(C.DATA_DIR / "prices.parquet", columns=["date", "ticker"])
        px["date"] = pd.to_datetime(px["date"])
        last = px.loc[px["ticker"] == "SPY", "date"].max().normalize()
    except Exception as e:
        log(f"FAIL prices.parquet 읽기 실패: {e}")
        return 2
    if pd.isna(last):
        log("FAIL SPY 최신 거래일 없음")
        return 2
    log(f"시세 최신 거래일: {last.date()}")

    # 2) 모델 점검 · 필요 시 재학습
    need, why = model_needs_retrain(last)
    if a.retrain:
        need, why = True, "--retrain"
    log(f"모델 점검: {'재학습 필요' if need else '그대로 사용'} — {why}")
    if need:
        if run("features.py", []) != 0:
            log("FAIL features.py — 기존 ai_latest.json 유지")
            return 3
        if run("labels.py", []) != 0:
            log("FAIL labels.py — 기존 ai_latest.json 유지")
            return 3
        ok = True
        # 모델별로 따로 프로세스를 띄운다 — 한 프로세스에 lgb·xgb·cat 을 이어 학습하면 CatBoost 가
        # used_ram_limit(1.2GB)을 넘겨 abort 된다(2027-01-01 확인). train_final 은 CPU 예산(≈235초)마다 rc=3 으로 멈추고,
        # rc=3 은 "그 모델만 미완료"가 아니라 "3종 중 아직 끝나지 않은 게 있음"이므로 상태 파일로 해당 모델 완료를 확인한다.
        sp = C.MODEL_DIR / f"{TAG}_state.json"
        for kind in KINDS:
            done = False
            for i in range(4):
                args = ["--kind", kind] + (["--fresh"] if a.retrain and i == 0 else [])
                rc = run("train_final.py", args)
                if rc not in (0, 3):
                    break
                try:
                    stt = json.loads(sp.read_text())
                except Exception:
                    break
                if stt.get("models", {}).get(kind, {}).get("done"):
                    done = True
                    break
            if not done:
                ok = False
                break
        if not ok:
            log("FAIL train_final.py — 기존 ai_latest.json 유지")
            return 4

    # 3) 오늘 추론 → ai_latest.json 원자적 교체
    rc = run("infer_daily.py", [])
    if rc != 0:
        log(f"FAIL infer_daily.py rc={rc} — 기존 ai_latest.json 유지")
        return 5
    log("AI 퀀트 갱신 완료")
    return 0


if __name__ == "__main__":
    sys.exit(main())
