// move_slow.js — 《다크 솔트》 엔진 v4.4 타격 이동 감속 타이머(전투 시계 전용)
// 공격·회전·강타 중 이동 속도 배율(0.72 / 0.55 / 0.3배)은 이 타이머만 보고 판정한다.
// 타이머는 전투 시계 dt로만 감소하므로 히트스탑(animStep=0) 중에도 이동 감속 시간이 늘어나지 않는다.
// 시각 포즈(playerObj.anim.atk/whirl/smash)는 animStep으로 따로 감소해 히트스탑 동안 포즈만 멈춘다.
'use strict';

export const MOVE_SLOW_FACTOR = Object.freeze({ atk: 0.72, whirl: 0.55, smash: 0.3 });
export const MOVE_SLOW_KEYS = Object.freeze(['atk', 'whirl', 'smash']);

/** 새 이동 감속 타이머 묶음(남은 초). */
export function createMoveSlow() {
  return { atk: 0, whirl: 0, smash: 0 };
}

/** 모든 이동 감속 타이머 초기화(층 전환·퇴장). 같은 객체를 재사용한다. */
export function resetMoveSlow(slow) {
  if (!slow) return createMoveSlow();
  for (const k of MOVE_SLOW_KEYS) slow[k] = 0;
  return slow;
}

/** 감속 중인 타격 종류에 따른 이동 속도 배율(감속 없으면 1). */
export function moveSlowMultiplier(slow) {
  if (!slow) return 1;
  let m = 1;
  for (const k of MOVE_SLOW_KEYS) if (slow[k] > 0) m *= MOVE_SLOW_FACTOR[k];
  return m;
}

/** 전투 시계 dt(초)만큼 감속 타이머를 감소시킨다(히트스탑 animStep과 분리). */
export function stepMoveSlow(slow, dt) {
  if (!slow) return slow;
  const d = Math.max(0, +dt || 0);
  for (const k of MOVE_SLOW_KEYS) {
    if (slow[k] > 0) slow[k] = Math.max(0, slow[k] - d);
  }
  return slow;
}
