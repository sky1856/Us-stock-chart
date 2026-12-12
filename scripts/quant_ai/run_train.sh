#!/bin/sh
# PHASE 2 학습 드라이버 — 남은 설정을 우선순위대로 이어서 학습한다(캐시된 태그는 건너뜀).
# 300초 제한에 맞춰 여러 번 호출해도 이어서 진행된다.
# CatBoost 는 thread_count=-1 로 뜨면 컨테이너 스레드 한도(ulimit -u 256)에 걸려
# pthread_create 실패·SIGKILL 이 난다 → CAT_LOWMEM=1(thread_count=1) 2차 패스로 재시도한다.
set -e
cd "$(dirname "$0")"
export LD_LIBRARY_PATH=/workspace/.local/lib:$LD_LIBRARY_PATH
PY=python3

run_cfg() {  # variant horizon suffix [final]
  $PY train_wf.py --variant "$1" --horizon "$2" --suffix "$3" || true
  $PY train_wf.py --sealed --variant "$1" --horizon "$2" --suffix "$3" || true
  if [ "${4:-}" = "final" ]; then
    $PY train_wf.py --final --variant "$1" --horizon "$2" --suffix "$3" || true
  fi
  # 실패 잔여분 재시도
  CAT_LOWMEM=1 OMP_NUM_THREADS=1 $PY train_wf.py --variant "$1" --horizon "$2" --suffix "$3" || true
  CAT_LOWMEM=1 OMP_NUM_THREADS=1 $PY train_wf.py --sealed --variant "$1" --horizon "$2" --suffix "$3" || true
  if [ "${4:-}" = "final" ]; then
    CAT_LOWMEM=1 OMP_NUM_THREADS=1 $PY train_wf.py --final --variant "$1" --horizon "$2" --suffix "$3" || true
  fi
}

ORDER="${1:-all}"
case "$ORDER" in
  core)   # 1순위: A20 마저 → B10
    run_cfg nomkt 20 _h20_A
    run_cfg nomkt_noearn 10 _h10_B
    ;;
  extra)  # 2순위: B5 · B20 (3안×3타겟 표를 채우기 위해)
    run_cfg nomkt_noearn 5  _h5_B
    run_cfg nomkt_noearn 20 _h20_B
    ;;
  final)
    CAT_LOWMEM=1 OMP_NUM_THREADS=1 $PY train_wf.py --final --variant nomkt --horizon 20 --suffix _h20_A || true
    ;;
esac
echo DONE-$ORDER $(date +%H:%M:%S)
