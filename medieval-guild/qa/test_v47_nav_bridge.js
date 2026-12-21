// test_v47_nav_bridge.js — PR #263 DOT REVIEW 4건 中 AI 경로·OBB·스로틀·프레임 예산 Node 회귀 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_v47_nav_bridge.js
//
//  ① (-4,0)→(4,0) 중앙 벽(hx=.25,hz=3) 경로 0번 웨이포인트부터 추종 — 첫 코너로 돌아 벽 정면 돌진 0
//  ② 주점 회전 벽(VILLAGE.obbs, ry=-0.965) — 물리 ry → AI rot 어댑트, hasLineOfSight === false,
//     pointClear === false(원형 장애물이 못 덮는 모서리), 우회 경로 · 물리/AI 회전 규약 완전 일치(부호 반전 대조)
//  ③ 실패 경로 0.7초 스로틀(0.7s 내 재탐색 0회) + 한 프레임 공유 탐색 예산(기본 2회) 준수
//  ④ 성공 경로 0.7초 스로틀 · 시야 회복 시 경로 해제
//  ⑤ 코너 LOS 보완 — 도달 반경 0.5m 안이어도 next 웨이포인트까지 LOS 가 막히면 건너뛰지 않는다(Dot 반례)
import {
  NAV_BRIDGE_V47, adaptNavWorld, createNavState, resetPathBudget, stepChasePath,
} from '../src/dungeon/darkchoco_nav_bridge_v47.js';
import { pointClear, hasLineOfSight, findPath } from '../src/dungeon/darkchoco_ai_v46.js';
import * as Physics from '../src/dungeon/physics3d.js';
import { VILLAGE } from '../src/dungeon/rules.js';

let pass = 0;
let fail = 0;
function check(name, cond, detail) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail) : '')); }
}
const near = (a, b, eps = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
const dt = 1 / 60;

/* ════════════════ 0. 브리지 기본 — adaptNavWorld ════════════════ */
check('상수: repathSec 0.7 · frameBudget 2', NAV_BRIDGE_V47.repathSec === 0.7 && NAV_BRIDGE_V47.frameBudget === 2);
{
  const src = {
    bounds: { x: 20, z: 15 },
    obstacles: [{ x: 1, z: 2, r: 1.5 }, { x: 0, z: 0, r: 0 }, null],
    aabbs: [{ x: 4, z: 0, hx: 1, hz: 2 }, { x: -4, z: 0, hx: 1, hz: 1, ry: 0.5 }, { minX: -1, maxX: 1, minZ: -1, maxZ: 1 }],
    obbs: [{ x: 13, z: -9, hx: 5.45, hz: 3.95, ry: -0.965 }, { x: 2, z: 2, hx: 1, hz: 1, rotationY: 1.25 }, { x: 3, z: 3, hx: 1, hz: 1, rot: -0.25 }, { x: 0, z: 0, hx: 0, hz: 1 }],
  };
  const frozen = JSON.stringify(src);
  const w = adaptNavWorld(src);
  check('어댑트: 입력 불변', JSON.stringify(src) === frozen);
  check('어댑트: 원형 장애물 유효 1개만', w.obstacles.length === 1 && w.obstacles[0].r === 1.5);
  check('어댑트: aabb(ry→rot) + obbs 3개 = aabbs 6개', w.aabbs.length === 6, w.aabbs.length);
  check('어댑트: obbs[0] → rot=-0.965 (부호 유지)', w.aabbs[3].x === 13 && w.aabbs[3].hx === 5.45 && w.aabbs[3].hz === 3.95 && w.aabbs[3].rot === -0.965, w.aabbs[3]);
  check('어댑트: rotationY → rot', w.aabbs[4].rot === 1.25, w.aabbs[4]);
  check('어댑트: rot 그대로', w.aabbs[5].rot === -0.25, w.aabbs[5]);
  check('어댑트: aabb ry → rot', w.aabbs[1].rot === 0.5 && w.aabbs[1].ry === undefined, w.aabbs[1]);
  check('어댑트: obbs 키는 남지 않음(AI 월드)', w.obbs === undefined);
  check('createNavState: 회전벽 상자 수·어댑트 카운터', (() => {
    const ai = createNavState(src);
    return ai.grid.boxes.length === 6 && ai.adaptedAabbs === 6 && ai.adaptedObbs === 3 && ai.pathBudgetPerFrame === 2;
  })());
}

/* ════════════════ ① (-4,0)→(4,0) 중앙 벽 — 0번 웨이포인트부터 추종 ════════════════ */
{
  const src = { bounds: { x: 10, z: 10 }, aabbs: [{ x: 0, z: 0, hx: 0.25, hz: 3 }], obstacles: [] };
  const ai = createNavState(src);
  const pth = findPath(ai.grid, { x: -4, z: 0 }, { x: 4, z: 0 }, { clearance: 0.5, maxExpanded: 400 });
  check('① 경로: (-4,0)→(4,0) 0번 = (-0.25,-4.75), 끝 = (4,0)', pth.ok && pth.path.length === 2
    && near(pth.path[0].x, -0.25, 1e-6) && near(pth.path[0].z, -4.75, 1e-6)
    && near(pth.path[1].x, 4, 1e-6) && near(pth.path[1].z, 0, 1e-6), pth.path);

  const en = { x: -4, z: 0, radius: 0.5, v47Path: null, v47PathT: null, v47PathI: null };
  resetPathBudget(ai);
  const d0 = stepChasePath(en, ai, 0, 4, 0);
  check('① 첫 스텝: v47PathI = 0 (0번부터)', en.v47PathI === 0, en.v47PathI);
  const wantDx = pth.path[0].x - (-4);
  const wantDz = pth.path[0].z - 0;
  const wantLen = Math.hypot(wantDx, wantDz);
  check('① 첫 방향 = 0번 웨이포인트 방향(벽 정면 (+1,0) 아님)', !!d0
    && near(d0.x, wantDx / wantLen, 1e-9) && near(d0.z, wantDz / wantLen, 1e-9)
    && d0.x < 0.8, d0);

  // 12초(720틱) 추종 시뮬레이션 — 벽 관통 없이 목표 도달, 첫 코너 방향 유지
  let t = 0;
  let minWallGap = Infinity; // 중앙 벽 상자까지 액터 중심 최소 거리(반지름 0.5 확보해야 함)
  const speed = 3.0;
  let reachedAt = -1;
  let pathFrames = 0;
  for (let i = 0; i < 720; i += 1) {
    resetPathBudget(ai);
    let dir = stepChasePath(en, ai, t, 4, 0);
    if (dir) pathFrames += 1;
    else { const gx = 4 - en.x, gz = 0 - en.z, gl = Math.hypot(gx, gz) || 1; dir = { x: gx / gl, z: gz / gl }; }
    en.x += dir.x * speed * dt;
    en.z += dir.z * speed * dt;
    t += dt;
    const gx = Math.max(0, Math.abs(en.x) - 0.25);
    const gz = Math.max(0, Math.abs(en.z) - 3);
    const gap = Math.hypot(gx, gz);
    if (gap < minWallGap) minWallGap = gap;
    if (Math.hypot(en.x - 4, en.z - 0) < 0.35) { reachedAt = t; break; }
  }
  check('① 추종: 중앙 벽을 돌아 (4,0) 도달', reachedAt > 0 && reachedAt < 12, { reachedAt, x: en.x, z: en.z });
  check('① 추종: 경로 추종 프레임 ≥ 20 (첫 코너 방향으로 우회)', pathFrames >= 20 && pathFrames <= 150, pathFrames);
  check('① 추종: 벽(반지름 0.5) 관통 0 (최소 간격 ≥ 0.45)', minWallGap >= 0.45, minWallGap);
}

/* ════════════════ ② 주점 회전 벽(VILLAGE.obbs) — 어댑트 · LOS · 우회 경로 ════════════════ */
{
  const obb = VILLAGE.obbs[0];
  const src = { bounds: { x: VILLAGE.bounds.x - 0.3, z: VILLAGE.bounds.z - 0.3 }, obstacles: VILLAGE.obstacles, aabbs: VILLAGE.aabbs || [], obbs: VILLAGE.obbs };
  const raw = { bounds: src.bounds, obstacles: VILLAGE.obstacles, aabbs: VILLAGE.aabbs || [] };
  const ai = createNavState(src);
  const c = Math.cos(obb.ry), s = Math.sin(obb.ry);
  const loc2w = (lx, lz) => ({ x: obb.x + lx * c + lz * s, z: obb.z - lx * s + lz * c });
  const w2loc = (x, z) => { const dx = x - obb.x, dz = z - obb.z; return { x: dx * c - dz * s, z: dx * s + dz * c }; };

  check('② 어댑트: 주점 OBB 1개 → AI grid boxes 1개(rot=-0.965)', ai.grid.boxes.length === 1
    && near(ai.grid.boxes[0].rot, -0.965, 1e-9) && ai.grid.boxes[0].hx === 4.9 && ai.grid.boxes[0].hz === 3.6 && ai.adaptedObbs === 1);

  // 원형 장애물(3.24 반지름 2개)이 덮지 못하는 모서리 내부 — 기존 navWorld 는 통과 가능(true), 어댑트 후 차단(false)
  const corner = loc2w(obb.hx - 0.35, obb.hz - 0.35); // 로컬 (5.1, 3.6)
  const circleGap = Math.min(...VILLAGE.obstacles.map((o) => Math.hypot(corner.x - o.x, corner.z - o.z) - o.r));
  check('② 모서리 내부: 원형 장애물 여유 ≥ 1.0m(원형만으론 안 막힘)', circleGap >= 1.0, circleGap);
  check('② 모서리 내부: 기존 obbs 무시 world 는 pointClear true', pointClear(raw, corner.x, corner.z, 0.5) === true);
  check('② 모서리 내부: 어댑트 world 는 pointClear false', pointClear(ai.world, corner.x, corner.z, 0.5) === false);
  check('② 모서리 내부: AI grid 셀도 blocked', (() => {
    // 이 점을 포함하는 셀 중심이 아니라 점 자체가 막혔는지는 pointClear 로 확인하고, 격자에도 blocked 셀이 있는지 면적 확인
    let b = 0; for (let i = 0; i < ai.grid.blocked.length; i += 1) if (ai.grid.blocked[i]) b += 1;
    return b > 0;
  })());

  // 회전 벽을 가로지르는 시선: 원형 장애물은 피하지만 OBB 를 통과 → 기존 true, 어댑트 후 false
  // v4.9 축소 여관 OBB(4.9×3.6)를 실제로 가로지르는 로컬 좌표 — 원형 장애물(3.24×2)은 비껴가고 OBB 벽만 막는다
  // (기존 -12,1→12,12 선은 축소 후 OBB를 지나지 않는다)
  const A = loc2w(-2, 5.0), B = loc2w(8, 2.5);
  check('② LOS: 양 끝점은 원형 장애물 밖(clear)', pointClear(raw, A.x, A.z, 0.5) && pointClear(raw, B.x, B.z, 0.5));
  check('② LOS: obbs 무시 world 는 통과(true) — 기존 AI 통과 버그 재현', hasLineOfSight(raw, A.x, A.z, B.x, B.z, { clearance: 0.5 }) === true);
  check('② LOS: 어댑트 world(회전 벽) hasLineOfSight === false', hasLineOfSight(ai.world, A.x, A.z, B.x, B.z, { clearance: 0.5 }) === false);

  // 물리 회전 규약(ry) vs AI 회전 규약(rot) 완전 일치 — 주점 OBB 단독 월드 전수 대조
  const pw = Physics.buildWorld({ bounds: { x: 27, z: 21 }, obstacles: [], aabbs: [], obbs: VILLAGE.obbs });
  const aw = adaptNavWorld({ bounds: { x: 27, z: 21 }, obbs: VILLAGE.obbs });
  const awFlip = adaptNavWorld({ bounds: { x: 27, z: 21 }, obbs: [{ ...obb, ry: -obb.ry }] });
  let tested = 0, mismatch = 0, flipMismatch = 0, hits = 0;
  for (let ix = -10; ix <= 10; ix += 1) {
    for (let iz = -8; iz <= 8; iz += 1) {
      const lx = ix * 0.6, lz = iz * 0.5;
      if (Math.abs(lx) > 9 || Math.abs(lz) > 7) continue;
      const p = loc2w(lx, lz);
      const hit = Physics.resolveActorWorld({ x: p.x, z: p.z, radius: 0.45 }, pw, 0.45).hit;
      tested += 1;
      if (hit) hits += 1;
      if (hit === pointClear(aw, p.x, p.z, 0.45)) mismatch += 1;
      if (hit === pointClear(awFlip, p.x, p.z, 0.45)) flipMismatch += 1;
    }
  }
  check('② 물리 ry ↔ AI rot 부호/규약 완전 일치 (대조 %d점 불일치 0)', tested > 300 && hits > 100 && mismatch === 0, { tested, hits, mismatch });
  check('② 대조군: 부호 반전(rot=+0.965)이면 불일치 다발(규약 검출력)', flipMismatch >= 20, flipMismatch);

  // 우회 경로 — 직선은 OBB 에 막히지만 A* 경로는 둘러간다
  const pth = findPath(ai.grid, A, B, { clearance: 0.5, maxExpanded: 400 });
  const straight = Math.hypot(B.x - A.x, B.z - A.z);
  check('② 우회 경로: findPath ok · 직선보다 길다 · 모든 웨이포인트 clear', pth.ok && pth.path.length >= 2 && pth.length > straight + 0.5
    && pth.path.every((wp) => pointClear(ai.world, wp.x, wp.z, 0.5)), { ok: pth.ok, n: pth.path.length, len: pth.length, straight });

  // 우회 추종 시뮬레이션 — 회전 벽 실내(확장 여유 0.45m) 진입 0, 목표 접근
  const en = { x: A.x, z: A.z, radius: 0.5, v47Path: null, v47PathT: null, v47PathI: null };
  resetPathBudget(ai);
  let minClear = Infinity; // OBB 경계에서 액터 중심까지 거리(로컬)
  let t = 0;
  const speed = 3.2;
  let reached = false;
  for (let i = 0; i < 1200; i += 1) {
    resetPathBudget(ai);
    let dir = stepChasePath(en, ai, t, B.x, B.z);
    if (!dir) { const gx = B.x - en.x, gz = B.z - en.z, gl = Math.hypot(gx, gz) || 1; dir = { x: gx / gl, z: gz / gl }; }
    en.x += dir.x * speed * dt;
    en.z += dir.z * speed * dt;
    t += dt;
    const loc = w2loc(en.x, en.z);
    const dx = Math.max(0, Math.abs(loc.x) - obb.hx);
    const dz = Math.max(0, Math.abs(loc.z) - obb.hz);
    const insidePenalty = (Math.abs(loc.x) < obb.hx && Math.abs(loc.z) < obb.hz) ? -1 : 0;
    const gap = insidePenalty + Math.hypot(dx, dz);
    if (gap < minClear) minClear = gap;
    if (Math.hypot(en.x - B.x, en.z - B.z) < 0.6) { reached = true; break; }
  }
  check('② 우회 추종: 회전 벽 통과 0 (OBB 경계 여유 ≥ 0.4m)', minClear >= 0.4, minClear);
  check('② 우회 추종: 목표 B 도달', reached, { x: en.x, z: en.z });
}

/* ════════════════ ③ 실패 경로 0.7초 스로틀 + 프레임 공유 예산 ════════════════ */
{
  const src = { bounds: { x: 10, z: 10 }, obstacles: [{ x: 0, z: 0, r: 1.2 }], aabbs: [] };
  const ai = createNavState(src);
  const en = { x: -6, z: 0, radius: 0.5, v47Path: null, v47PathT: null, v47PathI: null };
  resetPathBudget(ai);
  // 목표를 격자 밖으로 두어 findPath fail-closed (out-of-bounds) 이면서 시선도 막는다
  const d0 = stepChasePath(en, ai, 0, 100, 100);
  check('③ 실패 경로: 첫 탐색 ok:false · reason 기록', en.v47Path && en.v47Path.ok === false && en.v47Path.reason === 'out-of-bounds', en.v47Path && en.v47Path.reason);
  check('③ 실패 경로: v47PathT = 0 기록 · v47PathI = 0', en.v47PathT === 0 && en.v47PathI === 0);
  check('③ 실패 경로: 첫 스텝은 직선 폴백(null)', d0 === null);
  check('③ 실패 경로: 첫 탐색 1회 카운트', ai.pathTotalCalls === 1 && ai.pathFailCalls === 1);

  // 0.7초 미만(프레임 1..41, t=0.0167..0.6833) — 재탐색 0회
  for (let f = 1; f <= 41; f += 1) {
    resetPathBudget(ai);
    stepChasePath(en, ai, f * dt, 100, 100);
  }
  check('③ 실패 스로틀: 0.7초 내 재탐색 0회 (호출 1회 유지)', ai.pathTotalCalls === 1 && en.v47PathT === 0, { calls: ai.pathTotalCalls, t: en.v47PathT });

  // 프레임 42 (t=0.70) — 스로틀 경과 후 1회 재탐색
  resetPathBudget(ai);
  stepChasePath(en, ai, 42 * dt, 100, 100);
  check('③ 실패 스로틀: 0.7초 경과 후 1회만 재탐색', ai.pathTotalCalls === 2 && near(en.v47PathT, 42 * dt, 1e-9) && ai.pathFailCalls === 2, { calls: ai.pathTotalCalls, t: en.v47PathT });

  // 프레임 공유 예산 — 같은 프레임에 5마리가 실패 경로를 요구하면 최대 frameBudget(2)회만 탐색
  const ai2 = createNavState(src);
  const foes = Array.from({ length: 5 }, (_, i) => ({ x: -6, z: -2 + i, radius: 0.5, v47Path: null, v47PathT: null, v47PathI: null }));
  let maxFrame = 0;
  for (let f = 0; f < 3; f += 1) {
    resetPathBudget(ai2);
    for (const foe of foes) stepChasePath(foe, ai2, f * dt, 100, 100);
    if (ai2.pathFrameCalls > maxFrame) maxFrame = ai2.pathFrameCalls;
  }
  check('③ 프레임 예산: 프레임당 최대 탐색 2회(frameBudget)', maxFrame === 2 && ai2.pathFrameCalls === 1 && ai2.pathMaxFrameCalls === 2, { maxFrame, max: ai2.pathMaxFrameCalls, current: ai2.pathFrameCalls });
  check('③ 프레임 예산: 3프레임에 5마리 모두 1회씩 서비스(2+2+1=5)', ai2.pathTotalCalls === 5 && ai2.pathFailCalls === 5, { calls: ai2.pathTotalCalls, fails: ai2.pathFailCalls });
  check('③ 프레임 예산: 미룬 횟수 = 3+1+0 = 4', ai2.pathBudgetSkips === 4, ai2.pathBudgetSkips);
  check('③ 프레임 예산: 예산 초과로 미룬 적은 다음 프레임에 탐색됨', foes.every((foe) => foe.v47Path && foe.v47PathT != null && foe.v47Path.ok === false));
}

/* ════════════════ ④ 성공 경로 0.7초 스로틀 · 시야 회복 해제 ════════════════ */
{
  const src = { bounds: { x: 10, z: 10 }, aabbs: [{ x: 0, z: 0, hx: 0.25, hz: 3 }] };
  const ai = createNavState(src);
  const en = { x: -4, z: 0, radius: 0.5, v47Path: null, v47PathT: null, v47PathI: null };
  resetPathBudget(ai);
  stepChasePath(en, ai, 0, 4, 0);
  check('④ 성공 경로: 첫 탐색 1회 · ok:true', ai.pathTotalCalls === 1 && en.v47Path.ok === true);
  for (let f = 1; f <= 41; f += 1) { resetPathBudget(ai); stepChasePath(en, ai, f * dt, 4, 0); }
  check('④ 성공 스로틀: 0.7초 내 재탐색 0회', ai.pathTotalCalls === 1, ai.pathTotalCalls);
  resetPathBudget(ai);
  stepChasePath(en, ai, 42 * dt, 4, 0);
  check('④ 성공 스로틀: 0.7초 후 재탐색 1회', ai.pathTotalCalls === 2, ai.pathTotalCalls);

  // 시야 회복 → 경로 해제(null)
  resetPathBudget(ai);
  const open = stepChasePath(en, ai, 1.0, -3, 0);
  check('④ 시야 회복: 직선 추적(null) + v47Path 해제 + 인덱스 0', open === null && en.v47Path === null && en.v47PathI === 0);
}

/* ════════════════ ⑤ 코너 LOS 보완 — Dot 반례 ════════════════ */
{
  // 중앙 벽 hx=.25, hz=3 · (-6,-4)→(4,2) · 경로 [(-0.25,4.25),(4,2)]
  // 첫 코너 0.49m 전 (-0.5301784, 3.8480049): 도달 반경 0.5m 안이지만 next(4,2)까지 LOS 가 벽 모서리에 막힘
  // → index 1 로 넘어가 (4,2) 방향으로 파고들면 안 되고, 0번 코너로 돌아야 한다.
  const src = { bounds: { x: 10, z: 10 }, aabbs: [{ x: 0, z: 0, hx: 0.25, hz: 3 }], obstacles: [] };
  const ai = createNavState(src);
  const pth = findPath(ai.grid, { x: -6, z: -4 }, { x: 4, z: 2 }, { clearance: 0.5, maxExpanded: 400 });
  check('⑤ 반례 경로: (-6,-4)→(4,2) = [(-0.25,4.25),(4,2)]', pth.ok && pth.path.length === 2
    && near(pth.path[0].x, -0.25, 1e-6) && near(pth.path[0].z, 4.25, 1e-6)
    && near(pth.path[1].x, 4, 1e-6) && near(pth.path[1].z, 2, 1e-6), pth.path);
  const ex = -0.5301784, ez = 3.8480049;
  check('⑤ 전제: 첫 코너까지 0.49m(< 0.5 도달 반경)', Math.hypot(pth.path[0].x - ex, pth.path[0].z - ez) < NAV_BRIDGE_V47.waypointReach);
  check('⑤ 전제: 현재 위치→next(4,2) LOS false (clearance 0.5)', hasLineOfSight(ai.world, ex, ez, pth.path[1].x, pth.path[1].z, { clearance: 0.5 }) === false);
  const en = { x: ex, z: ez, radius: 0.5, v47Path: pth, v47PathT: 0, v47PathI: 0 };
  resetPathBudget(ai);
  const d = stepChasePath(en, ai, 0.1, 4, 2);
  check('⑤ 코너 LOS: index 1 로 건너뛰지 않음(v47PathI = 0)', en.v47PathI === 0, en.v47PathI);
  const wx = pth.path[0].x - ex, wz = pth.path[0].z - ez, wl = Math.hypot(wx, wz);
  check('⑤ 코너 LOS: 방향은 0번 코너(-0.25,4.25) 쪽 — (4,2) 방향 아님', !!d
    && near(d.x, wx / wl, 1e-9) && near(d.z, wz / wl, 1e-9) && d.x < 0.8, d);

  // 대조: next 까지 LOS 가 트인 코너 위치에서는 도달 반경 안이면 정상적으로 다음 점으로 전진한다
  //  (L자 경로 [A(0,0), B(2,0), C(2,2)] · B→C 는 가림, 현재 위치→B 는 트임 · 목표 C LOS false 로 직선 조기 반환 방지)
  const ai2 = createNavState({ bounds: { x: 10, z: 10 }, aabbs: [{ x: 1.5, z: 1.5, hx: 0.5, hz: 0.5 }], obstacles: [] });
  const pth2 = { ok: true, path: [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 2 }] };
  const en2 = { x: 0.1, z: 0.05, radius: 0.5, v47Path: pth2, v47PathT: 0, v47PathI: 0 };
  resetPathBudget(ai2);
  check('⑤ 대조 전제: 현재 위치→B(2,0) LOS true · 목표 C(2,2) LOS false', hasLineOfSight(ai2.world, en2.x, en2.z, 2, 0, { clearance: 0.5 }) === true
    && hasLineOfSight(ai2.world, en2.x, en2.z, 2, 2, { clearance: 0.5 }) === false);
  const d2 = stepChasePath(en2, ai2, 0.1, 2, 2);
  check('⑤ 대조: LOS 트인 코너에서는 index 1 로 전진(가드가 과차단하지 않음)', en2.v47PathI === 1 && !!d2 && d2.x > 0.9 && Math.abs(d2.z) < 0.1, { i: en2.v47PathI, d: d2 });
}

console.log(`TOTAL ${pass}/${pass + fail} PASS`);
process.exit(fail === 0 ? 0 : 1);
