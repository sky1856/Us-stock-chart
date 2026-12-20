// hitstop_clock.js — 《다크 솔트》 엔진 v4.4 히트스탑과 전투 시계 분리용 순수 타이머
// 히트스탑(35~55ms)은 "타격 포즈·캐릭터 애니메이션·VFX·카메라 쉐이크 연출"만 잠깐 동결하고,
// 전투 시계·판정(쿨다운·예약 타격·이동/AI)은 프레임 실경과 dt로 계속 진행시킨다.
// 프레임률(30/60Hz)과 무관하게 동결 총량이 같도록 이번 프레임에서 실제로 남은 동결 비율을 돌려준다.
'use strict';

/**
 * 히트스탑 잔여(ms)를 실경과 rawDt(초)만큼 감쇠시키고, 이번 프레임의 연출 dt 배율(0..1)을 계산한다.
 * - 잔여가 이번 프레임 전체보다 길면 scale=0(완전 동결)
 * - 프레임 도중 끝나면 남은 시간만큼 scale>0(부분 진행)
 * - 잔여가 없으면 scale=1(정상 진행)
 * @param {number} hitstopT 히트스탑 잔여(ms)
 * @param {number} rawDt 실경과(초)
 * @returns {{hitstopT:number, scale:number}}
 */
export function stepHitstop(hitstopT, rawDt) {
  const before = Math.max(0, +hitstopT || 0);
  const dtMs = Math.max(0, (+rawDt || 0) * 1000);
  if (before <= 0 || dtMs <= 0) return { hitstopT: before, scale: 1 };
  const frozenMs = Math.min(before, dtMs);
  return { hitstopT: before - frozenMs, scale: 1 - frozenMs / dtMs };
}

/** 새 히트스탑 요청(ms)과 기존 잔여 중 더 긴 쪽을 쓴다(연타로 인한 재시작 최소화). */
export function requestHitstop(currentMs, newMs) {
  return Math.max(Math.max(0, +currentMs || 0), Math.max(0, +newMs || 0));
}
