// darkchoco_nav_bridge_v47.js — 《다크 솔트》 본편 월드 → AI v4.6 길찾기 브리지(순수 모듈)
// ════════════════════════════════════════════════════════════════════════════
// PR #263 DOT REVIEW 보완:
//  1) 회전 벽(OBB) 어댑트 — 물리 월드의 `obbs`({x,z,hx,hz,ry|rotationY|rot})를 AI 월드 `aabbs`
//     ({x,z,hx,hz,rot})로 옮긴다. AI 가 `navWorld.obbs`를 읽지 않아 주점 회전 벽을 통과 가능으로 보던 문제 수정.
//     · 물리 physics3d.js resolveCircleObb : c=cos(ry), s=sin(ry) → lx = dx*c - dz*s, lz = dx*s + dz*c
//     · AI   darkchoco_ai_v46.js pointHitsBox: c=cos(rot), s=sin(rot) → lx = wx*c - wz*s, lz = wx*s + wz*c
//     두 규약이 동일하므로 ry 를 부호 반전 없이 rot 로 그대로 옮긴다.
//  2) 첫 웨이포인트 0번부터 추종 — findPath.path 는 시작점을 포함하지 않는다(0번이 첫 코너).
//  3) 실패 경로도 0.7초 재탐색 제한 유지 + 한 프레임(틱)당 공유 탐색 예산(기본 2회) 제한.
//  4) 코너 LOS 보완 — 도달 반경(0.5m) 안이라고 무조건 다음 점으로 넘기지 않는다.
//     다음 웨이포인트까지의 직선이 현재 위치에서 캐릭터 반경(clearance) 기준 시야(LOS)로 막혀 있으면
//     그 코너에서 먼저 돌아간다(중앙 벽 모서리에서 (−0.53,3.85)→next(4,2) 로 건너뛰던 반례).
//  · 외부 라이브러리·DOM·난수 없음(결정론). 실패는 기존 직선 추적으로 폴백(fail-safe).
// ════════════════════════════════════════════════════════════════════════════
'use strict';
import { buildNavGrid, hasLineOfSight, findPath } from './darkchoco_ai_v46.js';

export const MODULE_ID = 'darkchoco_nav_bridge_v47';
export const MODULE_VERSION = '47.0.0';

export const NAV_BRIDGE_V47 = Object.freeze({
  repathSec: 0.7,        // 경로 재탐색 최소 간격(초) — 성공·실패 공통
  frameBudget: 2,        // 한 프레임(업데이트 틱)당 공유 A* 탐색 상한
  waypointReach: 0.5,    // 웨이포인트 통과 판정(m)
  maxExpanded: 400,      // 탐색당 A* 확장 상한
  defaultClearance: 0.5, // 액터 기본 반경
  cellSize: 1.5,
  agentRadius: 0.5,
});

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const pickNum = (...vals) => {
  for (let i = 0; i < vals.length; i += 1) if (isNum(vals[i])) return vals[i];
  return 0;
};

/**
 * 본편 cfg 월드({bounds, obstacles, aabbs, obbs})를 AI v4.6 월드({bounds, obstacles, aabbs})로 변환.
 *  · aabbs 중 `ry`/`rotationY` 로 회전한 항목은 `rot` 으로 바꿔 복사(AI normalizeWorld 는 rot|yaw|angle 을 읽는다).
 *  · obbs 는 회전각 ry(또는 rotationY/rot)를 rot 로 옮겨 aabbs 에 합친다.
 *  · 입력은 수정하지 않는다. 비유한 항목은 버린다(fail-closed).
 */
export function adaptNavWorld(src) {
  const w = src && typeof src === 'object' ? src : {};
  const b = w.bounds && typeof w.bounds === 'object' ? w.bounds : {};
  const bounds = { x: isNum(b.x) ? b.x : 10, z: isNum(b.z) ? b.z : 10 };
  const obstacles = [];
  for (const o of Array.isArray(w.obstacles) ? w.obstacles : []) {
    if (!o || typeof o !== 'object') continue;
    const r = isNum(o.r) ? o.r : o.radius;
    if (!isNum(o.x) || !isNum(o.z) || !isNum(r) || r <= 0) continue;
    obstacles.push({ x: o.x, z: o.z, r });
  }
  const aabbs = [];
  for (const a of Array.isArray(w.aabbs) ? w.aabbs : []) {
    if (!a || typeof a !== 'object') continue;
    const hasAiRot = isNum(a.rot) || isNum(a.yaw) || isNum(a.angle);
    const ry = isNum(a.ry) ? a.ry : (isNum(a.rotationY) ? a.rotationY : null);
    if (!hasAiRot && ry !== null && (isNum(a.hx) || isNum(a.hz) || isNum(a.w) || isNum(a.d))) {
      const { ry: _r, rotationY: _y, ...rest } = a;
      aabbs.push({ ...rest, rot: ry });
    } else {
      aabbs.push(a);
    }
  }
  for (const o of Array.isArray(w.obbs) ? w.obbs : []) {
    if (!o || typeof o !== 'object') continue;
    const hx = isNum(o.hx) ? o.hx : (isNum(o.w) ? o.w / 2 : NaN);
    const hz = isNum(o.hz) ? o.hz : (isNum(o.d) ? o.d / 2 : NaN);
    if (!isNum(o.x) || !isNum(o.z) || !isNum(hx) || !isNum(hz) || hx <= 0 || hz <= 0) continue;
    const ry = pickNum(o.ry, o.rotationY, o.rot, 0);
    aabbs.push({ x: o.x, z: o.z, hx, hz, rot: ry });
  }
  return { bounds, obstacles, aabbs };
}

/**
 * AI 길찾기 상태 생성 — 어댑트된 월드 + 점유 격자 + 경로 예산/통계 카운터.
 * opts: { cellSize(1.5), agentRadius(0.5), frameBudget(2) }
 */
export function createNavState(src, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const world = adaptNavWorld(src);
  const cellSize = isNum(o.cellSize) ? o.cellSize : NAV_BRIDGE_V47.cellSize;
  const agentRadius = isNum(o.agentRadius) ? o.agentRadius : NAV_BRIDGE_V47.agentRadius;
  const frameBudget = Math.max(1, Math.floor(isNum(o.frameBudget) ? o.frameBudget : NAV_BRIDGE_V47.frameBudget));
  const grid = buildNavGrid(world, { cellSize, agentRadius });
  const srcObbs = Array.isArray(src && src.obbs) ? src.obbs : [];
  let adaptedObbs = 0;
  for (const o of srcObbs) {
    if (!o || typeof o !== 'object') continue;
    const hx = isNum(o.hx) ? o.hx : (isNum(o.w) ? o.w / 2 : NaN);
    const hz = isNum(o.hz) ? o.hz : (isNum(o.d) ? o.d / 2 : NaN);
    if (isNum(o.x) && isNum(o.z) && isNum(hx) && isNum(hz) && hx > 0 && hz > 0) adaptedObbs += 1;
  }
  return {
    world,
    grid,
    pathBudgetPerFrame: frameBudget,
    pathFrameCalls: 0,     // 이번 프레임(틱)에 실제로 수행한 findPath 횟수
    pathMaxFrameCalls: 0,  // 관측된 프레임 최대 탐색 횟수(예산 준수 증빙)
    pathTotalCalls: 0,     // 누적 findPath 호출
    pathFailCalls: 0,      // 누적 실패 경로(ok:false)
    pathBudgetSkips: 0,    // 예산 소진으로 다음 프레임으로 미룬 횟수
    adaptedAabbs: world.aabbs.length,
    adaptedObbs,
  };
}

/** 프레임(업데이트 틱) 시작 시 호출 — 프레임 공유 탐색 예산 리셋. */
export function resetPathBudget(ai) {
  if (ai && typeof ai === 'object') ai.pathFrameCalls = 0;
}

/**
 * 적 추적 1스텝의 v4.7 우회 방향을 계산한다.
 *  · 직선 시야(hasLineOfSight)가 트이면 null(호출자가 직선 추적)을 반환하고 기존 경로를 비운다.
 *  · 막혀 있으면 0.7초 스로틀로 A* 경로를 갱신한다. 실패한 경로도 v47PathT 를 기록해 0.7초 재탐색을 막는다.
 *  · 프레임 예산(ai.pathBudgetPerFrame)이 소진됐으면 탐색을 다음 프레임으로 미룬다(이번 프레임은 기존 경로/직선 폴백).
 *  · 경로 웨이포인트는 index 0(첫 코너)부터 추종한다. findPath.path 는 시작점을 포함하지 않는다.
 * 반환: { x, z } 단위 방향(우회) 또는 null(직선 추적).
 */
export function stepChasePath(en, ai, time, px, pz) {
  if (!en || !ai || !ai.grid || !ai.world) return null;
  const clearance = isNum(en.radius) && en.radius > 0 ? en.radius : NAV_BRIDGE_V47.defaultClearance;
  const clear = hasLineOfSight(ai.world, en.x, en.z, px, pz, { clearance });
  if (clear) {
    if (en.v47Path) { en.v47Path = null; en.v47PathI = 0; }
    return null;
  }
  const now = isNum(time) ? time : 0;
  const due = !en.v47Path || !isNum(en.v47PathT) || (now - en.v47PathT) >= NAV_BRIDGE_V47.repathSec;
  if (due) {
    const used = isNum(ai.pathFrameCalls) ? ai.pathFrameCalls : 0;
    const budget = isNum(ai.pathBudgetPerFrame) ? ai.pathBudgetPerFrame : NAV_BRIDGE_V47.frameBudget;
    if (used < budget) {
      ai.pathFrameCalls = used + 1;
      ai.pathTotalCalls = (isNum(ai.pathTotalCalls) ? ai.pathTotalCalls : 0) + 1;
      if (ai.pathFrameCalls > (ai.pathMaxFrameCalls || 0)) ai.pathMaxFrameCalls = ai.pathFrameCalls;
      en.v47PathT = now; // 성공·실패 모두 기록 — 실패 경로가 매 프레임 재탐색되지 않도록
      en.v47PathI = 0;   // 첫 웨이포인트 0번부터 추종
      en.v47Path = findPath(ai.grid, { x: en.x, z: en.z }, { x: px, z: pz }, { clearance, maxExpanded: NAV_BRIDGE_V47.maxExpanded });
      if (!en.v47Path || !en.v47Path.ok) ai.pathFailCalls = (isNum(ai.pathFailCalls) ? ai.pathFailCalls : 0) + 1;
    } else {
      ai.pathBudgetSkips = (isNum(ai.pathBudgetSkips) ? ai.pathBudgetSkips : 0) + 1;
    }
  }
  const pth = en.v47Path;
  if (pth && pth.ok && pth.path && pth.path.length > 0) {
    let wi = Math.max(0, Math.min(pth.path.length - 1, isNum(en.v47PathI) ? en.v47PathI : 0));
    let wp = pth.path[wi];
    while (wp && wi < pth.path.length - 1 && Math.hypot(wp.x - en.x, wp.z - en.z) < NAV_BRIDGE_V47.waypointReach) {
      const next = pth.path[wi + 1];
      if (!next || !hasLineOfSight(ai.world, en.x, en.z, next.x, next.z, { clearance })) break;
      wi += 1;
      wp = next;
    }
    en.v47PathI = wi;
    if (wp) {
      const wx = wp.x - en.x;
      const wz = wp.z - en.z;
      const wd = Math.hypot(wx, wz);
      if (wd > 1e-6) return { x: wx / wd, z: wz / wd };
    }
  }
  return null;
}

export default {
  MODULE_ID, MODULE_VERSION, NAV_BRIDGE_V47,
  adaptNavWorld, createNavState, resetPathBudget, stepChasePath,
};
