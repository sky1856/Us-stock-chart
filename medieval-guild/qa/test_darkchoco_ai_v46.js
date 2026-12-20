// test_darkchoco_ai_v46.js — 《다크 솔트》 다크초코 3D 엔진 v4.6 「🧠 AI · 길찾기 · 포위 모듈」 Node 단위 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_darkchoco_ai_v46.js
//
//  · buildNavGrid: 1~2m 셀 점유(액터 반경 margin) · 원/OBB 마킹 == 브루트포스 동치 · 상한(클램프)
//  · pointClear / hasLineOfSight: 원·OBB(회전) 정밀 판정 · 경계 여유
//  · findPath: 8방향 A* + LOS 스무딩(String-pulling), 벽·OBB 우회, 목표 스냅, 막힌 경로 fail-closed,
//              maxExpanded 예산 가드, 결정론
//  · assignSurroundSlots: 역할별 링(melee 1.4~2.0 · ranged 6.5~8.5 · charger · boss) · 12마리 무겹침,
//                         장애물 안쪽 슬롯 자동 제외, 자리 없으면 미배정(겹침 0)
//  · computeSeparation: 부드러운 분리 벡터(경계에서 0 연속) · 상한 클램프 · NaN/발산 0 · self 스킵
//  · stepEnemySteering: 어그로 상태 머신 idle → chase → engage → retreat/leash 복귀,
//                       desiredVx/Vz ≤ maxSpeed, 장애물 우회 추적, 막힌 경로 정지, 프레임 예산,
//                       군중 12마리 시뮬레이션 수렴·무발산, 결정론, 동결 입력 불변
import { readFileSync } from 'node:fs';
import {
  MODULE_ID, MODULE_VERSION, TAU, SQRT2, MAX_COORD,
  NAV_DEFAULTS, SLOT_DEFAULTS, SEP_DEFAULTS, AI_DEFAULTS, ROLE_SPECS, ROLE_KEYS, AI_STATES,
  wrapAngle, normalizeRole, normalizeState,
  buildNavGrid, pointClear, hasLineOfSight, findPath, worldToCell, cellCenter,
  assignSurroundSlots, computeSeparation, stepEnemySteering,
} from '../src/dungeon/darkchoco_ai_v46.js';

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name); }
}
const near = (a, b, eps = 1e-9) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
const allFinite = (obj, depth = 0) => {
  if (typeof obj === 'number') return Number.isFinite(obj);
  if (!obj || typeof obj !== 'object' || depth > 4) return true;
  if (ArrayBuffer.isView(obj)) { for (let i = 0; i < obj.length; i += 1) if (!Number.isFinite(obj[i])) return false; return true; }
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (typeof v === 'number' && !Number.isFinite(v)) return false;
    if (v && typeof v === 'object' && !allFinite(v, depth + 1)) return false;
  }
  return true;
};
function deepFreeze(o) {
  if (o && typeof o === 'object' && !ArrayBuffer.isView(o) && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze(o[k]);
  }
  return o;
}
function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
const dt = 1 / 60;

/* ════════════════ 정적 규율 (import·Math.random·DOM 없음) ════════════════ */
const SOURCE = readFileSync(new URL('../src/dungeon/darkchoco_ai_v46.js', import.meta.url), 'utf8');
check('소스: Math.random 없음', !SOURCE.includes('Math.random('));
check('소스: import 문 없음', !/^\s*import\s/m.test(SOURCE) && !/from\s+['".]/.test(SOURCE) && !/^\s*export\s+\*\s+from/m.test(SOURCE));
check('소스: export from 재수출 없음', !/export\s+\*?\s*\{[^}]*\}\s*from/.test(SOURCE));
check('소스: document./window. 없음', !SOURCE.includes('document.') && !SOURCE.includes('window.'));
check('소스: Date.now/performance.now 없음', !SOURCE.includes('Date.now') && !SOURCE.includes('performance.now'));
check('소스: setTimeout/setInterval 없음', !SOURCE.includes('setTimeout') && !SOURCE.includes('setInterval'));
check('MODULE_ID', MODULE_ID === 'darkchoco_ai_v46');
check('MODULE_VERSION', MODULE_VERSION === '46.0.0');
check('상수: TAU/SQRT2/MAX_COORD', near(TAU, Math.PI * 2) && near(SQRT2, Math.SQRT2) && MAX_COORD === 1e6);
check('기본 파라미터 동결', Object.isFrozen(NAV_DEFAULTS) && Object.isFrozen(SLOT_DEFAULTS) && Object.isFrozen(SEP_DEFAULTS)
  && Object.isFrozen(AI_DEFAULTS) && Object.isFrozen(ROLE_SPECS) && Object.isFrozen(ROLE_KEYS) && Object.isFrozen(AI_STATES));
check('역할 4종 고정', JSON.stringify(ROLE_KEYS) === JSON.stringify(['melee', 'ranged', 'charger', 'boss']));
check('역할 링 규격: melee 1.4~2.0 · ranged 6.5~8.5', ROLE_SPECS.melee.min === 1.4 && ROLE_SPECS.melee.max === 2.0
  && ROLE_SPECS.ranged.min === 6.5 && ROLE_SPECS.ranged.max === 8.5);
check('역할 링 규격: charger/boss 밴드 유효', ROLE_SPECS.charger.min < ROLE_SPECS.charger.ring && ROLE_SPECS.charger.ring < ROLE_SPECS.charger.max
  && ROLE_SPECS.boss.min < ROLE_SPECS.boss.ring && ROLE_SPECS.boss.ring < ROLE_SPECS.boss.max);
check('상태 5종', JSON.stringify(AI_STATES) === JSON.stringify(['idle', 'chase', 'engage', 'retreat', 'leash']));
check('normalizeRole 별칭·fail-closed', normalizeRole('Archer') === 'ranged' && normalizeRole('brute') === 'charger'
  && normalizeRole('WORLD_BOSS') === 'boss' && normalizeRole('???') === 'melee' && normalizeRole(null) === 'melee');
check('normalizeState 별칭·fail-closed', normalizeState('kite') === 'retreat' && normalizeState('return') === 'leash'
  && normalizeState('windup') === 'engage' && normalizeState('zzz') === 'idle' && normalizeState(42) === 'idle');
check('wrapAngle 정규화', near(wrapAngle(TAU + 0.5), 0.5) && near(wrapAngle(-TAU - 0.5), -0.5) && wrapAngle(NaN) === 0);

/* ════════════════ 1. buildNavGrid ════════════════ */
const openWorld = Object.freeze({ bounds: Object.freeze({ x: 10, z: 10 }) });
{
  const g = buildNavGrid(openWorld);
  check('격자: isNavGrid', g.isNavGrid === true);
  check('격자: 기본 셀 1.5m', g.cellSize === 1.5);
  check('격자: cols/rows 계산', g.cols === Math.ceil(20 / 1.5) && g.rows === Math.ceil(20 / 1.5));
  check('격자: 원점 -bounds', g.originX === -10 && g.originZ === -10);
  check('격자: 빈 아레나 내부 셀 walkable', g.walkableCount > 0 && g.walkableCount < g.cellCount);
  check('격자: 경계 밖 셀 blocked', g.blocked[g.cellCount - 1] === 1 || g.blocked[0] === 1); // 마지막 열/행 여유
  check('격자: 중심 셀 walkable', worldToCell(g, 0, 0) >= 0 && g.blocked[worldToCell(g, 0, 0)] === 0);
  check('격자: worldToCell 범위 밖 -1', worldToCell(g, 100, 0) === -1 && worldToCell(g, NaN, 0) === -1);
  const cc = cellCenter(g, worldToCell(g, 0.1, 0.1), {});
  check('격자: cellCenter 유한', allFinite(cc) && Math.abs(cc.x) < 1.5 && Math.abs(cc.z) < 1.5);
  // 셀 크기 클램프(1~2m)
  check('격자: cellSize 0.2→1 클램프', buildNavGrid(openWorld, { cellSize: 0.2 }).cellSize === 1);
  check('격자: cellSize 5→2 클램프', buildNavGrid(openWorld, { cellSize: 5 }).cellSize === 2);
  check('격자: world null → 기본 10×10', buildNavGrid(null).boundsX === 10 && buildNavGrid(undefined).boundsZ === 10);
  check('격자: maxDim 상한', buildNavGrid({ bounds: { x: 400, z: 400 } }).cols === NAV_DEFAULTS.maxDim);
  // 장애물 비유한 항목 무시
  const gBad = buildNavGrid({ bounds: { x: 10, z: 10 }, obstacles: [{ x: NaN, z: 0, r: 1 }, null, { x: 2, z: 2, r: 1 }], aabbs: [{ x: 1, z: 1, hx: 0, hz: 1 }] });
  check('격자: 비유한 장애물 무시', gBad.colliderCount === 1 && allFinite(gBad.blockedCount));
}

/* 브루트포스 동치 — 원 12 · AABB 8 · OBB 6 난수 월드 */
{
  const rnd = lcg(20261220);
  const obstacles = [];
  const aabbs = [];
  for (let i = 0; i < 12; i += 1) obstacles.push({ x: rnd() * 16 - 8, z: rnd() * 16 - 8, r: 0.4 + rnd() * 1.1 });
  for (let i = 0; i < 8; i += 1) aabbs.push({ x: rnd() * 16 - 8, z: rnd() * 16 - 8, hx: 0.4 + rnd() * 1.4, hz: 0.4 + rnd() * 1.4 });
  for (let i = 0; i < 6; i += 1) aabbs.push({ x: rnd() * 16 - 8, z: rnd() * 16 - 8, hx: 0.6 + rnd() * 1.2, hz: 0.5 + rnd() * 1.0, rot: rnd() * 3.1 - 1.55 });
  const world = { bounds: { x: 9, z: 9 }, obstacles, aabbs };
  const g = buildNavGrid(world);
  const ar = g.agentRadius;
  const pad = g.obstaclePad;
  let mismatch = 0;
  for (let iz = 0; iz < g.rows; iz += 1) {
    for (let ix = 0; ix < g.cols; ix += 1) {
      const x = g.originX + (ix + 0.5) * g.cellSize;
      const z = g.originZ + (iz + 0.5) * g.cellSize;
      let blocked = Math.abs(x) > 9 - ar - pad || Math.abs(z) > 9 - ar - pad;
      for (const c of obstacles) if (Math.hypot(x - c.x, z - c.z) < c.r + ar + pad) blocked = true;
      for (const b of aabbs) {
        const rot = b.rot || 0; const c = Math.cos(rot); const s = Math.sin(rot);
        const wx = x - b.x; const wz = z - b.z;
        const lx = wx * c - wz * s; const lz = wx * s + wz * c;
        const clx = Math.max(-b.hx, Math.min(b.hx, lx)); const clz = Math.max(-b.hz, Math.min(b.hz, lz));
        if (Math.hypot(lx - clx, lz - clz) < ar + pad) blocked = true;
      }
      if ((g.blocked[iz * g.cols + ix] === 1) !== blocked) mismatch += 1;
    }
  }
  check('격자: 브루트포스 점유 동치(원 12·AABB 8·OBB 6)', mismatch === 0);
  check('격자: walkable + blocked = cellCount', g.walkableCount + g.blockedCount === g.cellCount);
}

/* ════════════════ pointClear · hasLineOfSight ════════════════ */
const losWorld = Object.freeze({
  bounds: Object.freeze({ x: 12, z: 12 }),
  obstacles: Object.freeze([Object.freeze({ x: 0, z: 0, r: 1.0 })]),
  aabbs: Object.freeze([Object.freeze({ x: 5, z: 0, hx: 0.5, hz: 3 }), Object.freeze({ x: -5, z: 0, hx: 1.4, hz: 0.5, rot: 0.6 })]),
});
{
  const g = buildNavGrid(losWorld);
  check('pointClear: 장애물 중심 false', pointClear(g, 0, 0, 0.45) === false);
  check('pointClear: 장애물 밖 true', pointClear(g, 0, 2.0, 0.45) === true);
  check('pointClear: 경계 여유(반지름 포함)', pointClear(g, 11.4, 0, 0.45) === true && pointClear(g, 11.7, 0, 0.45) === false
    && pointClear(g, 10.0, 0, 2.5) === false && pointClear(g, 9.4, 0, 2.5) === true);
  check('pointClear: OBB 회전면 안 false', pointClear(g, -5, 0, 0.45) === false);
  check('pointClear: NaN false', pointClear(g, NaN, 0, 0.45) === false);
  // 원 정면 차단
  check('LOS: 원 건너 차단', hasLineOfSight(g, -3, 0, 3, 0) === false);
  check('LOS: 원 위로 통과', hasLineOfSight(g, -3, 3, 3, 3) === true);
  check('LOS: 벽 건너 차단', hasLineOfSight(g, 2, 0, 8, 0) === false);
  check('LOS: 벽 위 통과', hasLineOfSight(g, 2, 4, 8, 4) === true);
  check('LOS: 회전 OBB 차단', hasLineOfSight(g, -8, 0, -2, 0) === false);
  check('LOS: NaN false', hasLineOfSight(g, NaN, 0, 3, 0) === false);
  check('LOS: 경계 밖 끝점 false', hasLineOfSight(g, 0, 3, 20, 3) === false);
  check('LOS: 원시 world 도 동일', hasLineOfSight(losWorld, -3, 0, 3, 0) === false && hasLineOfSight(losWorld, -3, 3, 3, 3) === true);
}

/* ════════════════ 2. findPath ════════════════ */
{
  const g = buildNavGrid(openWorld);
  const r = findPath(g, { x: -8, z: -8 }, { x: 8, z: 8 });
  check('findPath: 빈 필드 직선 스무딩 1점', r.ok && r.reason === 'ok' && r.complete === true && r.path.length === 1);
  check('findPath: 목표점 정확', near(r.path[0].x, 8, 1e-6) && near(r.path[0].z, 8, 1e-6));
  check('findPath: 길이 = 직선거리', near(r.length, Math.hypot(16, 16), 1e-6));
  check('findPath: expanded > 0 & ≤ maxExpanded', r.expanded > 0 && r.expanded <= r.maxExpanded);
  check('findPath: 같은 점 → 빈 경로 ok', (() => { const q = findPath(g, { x: 1, z: 1 }, { x: 1, z: 1 }); return q.ok && q.path.length === 0 && q.length === 0; })());
  check('findPath: invalid-grid', findPath(null, { x: 0, z: 0 }, { x: 1, z: 1 }).reason === 'invalid-grid');
  check('findPath: invalid-input', findPath(g, { x: NaN, z: 0 }, { x: 1, z: 1 }).reason === 'invalid-input');
  check('findPath: out-of-bounds', findPath(g, { x: 100, z: 0 }, { x: 1, z: 1 }).reason === 'out-of-bounds');
  check('findPath: out-of-bounds 경로는 fail-closed', (() => { const q = findPath(g, { x: 100, z: 0 }, { x: 1, z: 1 }); return q.ok === false && q.path.length === 0; })());
}

/* 벽 우회 — 긴 벽(z -5..5)을 돌아간다 */
const wallWorld = Object.freeze({
  bounds: Object.freeze({ x: 12, z: 12 }),
  aabbs: Object.freeze([Object.freeze({ x: 0, z: 0, hx: 0.4, hz: 5 })]),
});
{
  const g = buildNavGrid(wallWorld);
  const r = findPath(g, { x: -6, z: 0 }, { x: 6, z: 0 });
  check('벽 우회: ok', r.ok === true && r.complete === true);
  check('벽 우회: 스무딩으로 점 수 감소', r.path.length >= 2 && r.path.length < r.rawPoints);
  check('벽 우회: 직선(12)보다 길고 우회 상한 이내', r.length > 12.05 && r.length < 20);
  let segOk = true;
  let prev = { x: -6, z: 0 };
  let maxAbsZ = 0;
  for (const p of r.path) {
    if (!hasLineOfSight(g, prev.x, prev.z, p.x, p.z, { clearance: 0.45 })) segOk = false;
    maxAbsZ = Math.max(maxAbsZ, Math.abs(p.z));
    prev = p;
  }
  check('벽 우회: 모든 구간 LOS 클리어(반지름 0.45)', segOk);
  check('벽 우회: 벽 끝(z 5.5) 밖으로 돌아감', maxAbsZ >= 5.5);
  check('벽 우회: 모든 웨이포인트 clear', r.path.every((p) => pointClear(g, p.x, p.z, 0.42)));
  check('벽 우회: 마지막 점 = 목표', near(r.path[r.path.length - 1].x, 6, 1e-6) && near(r.path[r.path.length - 1].z, 0, 1e-6));
  const r2 = findPath(g, { x: -6, z: 0 }, { x: 6, z: 0 });
  check('벽 우회: 결정론(동일 결과)', JSON.stringify(r) === JSON.stringify(r2));
  const g2 = buildNavGrid(wallWorld);
  check('벽 우회: 새 격자 재빌드 동일 결과', JSON.stringify(findPath(g2, { x: -6, z: 0 }, { x: 6, z: 0 })) === JSON.stringify(r));
  // 목표 스냅: 작은 기둥 위 목표 → 가장 가까운 walkable 셀로
  const pillarWorld = Object.freeze({ bounds: Object.freeze({ x: 10, z: 10 }), obstacles: Object.freeze([Object.freeze({ x: 4, z: 4, r: 1.0 })]) });
  const gp = buildNavGrid(pillarWorld);
  const rp = findPath(gp, { x: -4, z: -4 }, { x: 4, z: 4 });
  check('목표 스냅: 기둥 위 목표 → snappedGoal & ok', rp.ok === true && rp.snappedGoal === true);
  check('목표 스냅: 도착점은 장애물 밖', pointClear(gp, rp.goalX, rp.goalZ, 0.4) === true);
  const distGoal = Math.hypot(rp.goalX - 4, rp.goalZ - 4);
  check('목표 스냅: 기둥 반경 부근(≤ 3m)', distGoal > 1.0 && distGoal <= 3.0);
}

/* OBB 우회 */
{
  const obbWorld = Object.freeze({
    bounds: Object.freeze({ x: 12, z: 12 }),
    aabbs: Object.freeze([Object.freeze({ x: 0, z: 0, hx: 2.2, hz: 0.5, rot: 0.6 })]),
  });
  const g = buildNavGrid(obbWorld);
  const r = findPath(g, { x: -6, z: 0 }, { x: 6, z: 0 });
  check('OBB 우회: ok & 직선보다 김', r.ok === true && r.length > 12.05 && r.path.length >= 2);
  let segOk = true;
  let prev = { x: -6, z: 0 };
  for (const p of r.path) {
    if (!hasLineOfSight(g, prev.x, prev.z, p.x, p.z, { clearance: 0.45 })) segOk = false;
    prev = p;
  }
  check('OBB 우회: 모든 구간 LOS 클리어', segOk);
  check('OBB 우회: 웨이포인트 clear(회전박스 포함)', r.path.every((p) => pointClear(obbWorld, p.x, p.z, 0.42, 0.02)));
}

/* 막힌 경로 fail-closed · 예산 가드 */
{
  // 목표를 4면 벽으로 가둔 방
  const boxed = Object.freeze({
    bounds: Object.freeze({ x: 12, z: 12 }),
    aabbs: Object.freeze([
      Object.freeze({ x: 5, z: 3, hx: 2.0, hz: 0.5 }),
      Object.freeze({ x: 3, z: 5, hx: 0.5, hz: 2.0 }),
      Object.freeze({ x: 5, z: 7, hx: 2.0, hz: 0.5 }),
      Object.freeze({ x: 7, z: 5, hx: 0.5, hz: 2.0 }),
    ]),
  });
  const g = buildNavGrid(boxed);
  const r = findPath(g, { x: -5, z: -5 }, { x: 5, z: 5 });
  check('막힌 경로: unreachable & fail-closed', r.ok === false && r.reason === 'unreachable' && r.path.length === 0 && r.complete === false);
  check('막힌 경로: expanded ≤ maxExpanded', r.expanded <= r.maxExpanded && r.maxExpanded === NAV_DEFAULTS.maxExpanded);
  const rBudget = findPath(g, { x: -5, z: -5 }, { x: 5, z: 5 }, { maxExpanded: 25 });
  check('예산 가드: budget & expanded ≤ 25', rBudget.ok === false && rBudget.reason === 'budget' && rBudget.expanded <= 25 && rBudget.path.length === 0);
  // 시작점이 거대 장애물 안(스냅 불가)
  const sealed = Object.freeze({ bounds: Object.freeze({ x: 10, z: 10 }), obstacles: Object.freeze([Object.freeze({ x: 0, z: 0, r: 9 })]) });
  const gs = buildNavGrid(sealed);
  check('시작점 막힘: start-blocked', findPath(gs, { x: 0, z: 0 }, { x: 8.6, z: 8.6 }).reason === 'start-blocked');
  // 예산 0/음수 → 최소값으로 클램프(무한 루프 없음)
  const gOpen = buildNavGrid(openWorld);
  const rMin = findPath(gOpen, { x: -8, z: -8 }, { x: 8, z: 8 }, { maxExpanded: -5 });
  check('예산 최소 클램프', rMin.maxExpanded === NAV_DEFAULTS.minExpanded && (rMin.ok === false || rMin.expanded <= NAV_DEFAULTS.minExpanded));
}

/* ════════════════ 3. assignSurroundSlots ════════════════ */
function pairwiseMinGap(slots) {
  let minGap = Infinity;
  for (let i = 0; i < slots.length; i += 1) {
    for (let j = i + 1; j < slots.length; j += 1) {
      const a = slots[i]; const b = slots[j];
      if (!a.assigned || !b.assigned) continue;
      const d = Math.hypot(a.x - b.x, a.z - b.z) - (a.radius + b.radius);
      if (d < minGap) minGap = d;
    }
  }
  return minGap;
}
{
  const hero = { x: 0, z: 0 };
  const enemies = [
    { id: 'm1', role: 'melee', x: -3, z: 2 }, { id: 'm2', role: 'melee', x: 3, z: 2 }, { id: 'm3', role: 'melee', x: 2, z: -3 },
    { id: 'm4', role: 'melee', x: -2, z: -3 }, { id: 'm5', role: 'melee', x: 0, z: 5 }, { id: 'm6', role: 'melee', x: 0, z: -5 },
    { id: 'm7', role: 'melee', x: 5, z: 0 }, { id: 'm8', role: 'melee', x: -5, z: 0 },
    { id: 'r1', role: 'ranged', x: 8, z: 1 }, { id: 'r2', role: 'ranged', x: -8, z: -1 },
    { id: 'c1', role: 'charger', x: 1, z: 8 }, { id: 'b1', role: 'boss', x: -1, z: -8 },
  ];
  const res = assignSurroundSlots(hero, enemies, null);
  check('슬롯: 12마리 전원 배정', res.assignedCount === 12 && res.unassignedCount === 0);
  check('슬롯: 입력 순서 유지(index/id)', res.slots.length === 12 && res.slots.every((s, i) => s.index === i && s.id === enemies[i].id && s.role === enemies[i].role));
  check('슬롯: 12마리 무겹침(반지름 합 이상)', pairwiseMinGap(res.slots) >= -1e-9);
  check('슬롯: melee 링 1.4~2.0', res.slots.filter((s) => s.role === 'melee').every((s) => s.ring >= 1.4 - 1e-9 && s.ring <= 2.0 + 1e-9));
  check('슬롯: ranged 링 6.5~8.5', res.slots.filter((s) => s.role === 'ranged').every((s) => s.ring >= 6.5 - 1e-9 && s.ring <= 8.5 + 1e-9));
  check('슬롯: charger/boss 링 밴드', res.slots.filter((s) => s.role === 'charger').every((s) => s.ring >= 4.0 - 1e-9 && s.ring <= 5.4 + 1e-9)
    && res.slots.filter((s) => s.role === 'boss').every((s) => s.ring >= 2.2 - 1e-9 && s.ring <= 3.5 + 1e-9));
  check('슬롯: 좌표 = hero + (sinθ, cosθ)·ring', res.slots.every((s) => near(s.x, Math.sin(s.angle) * s.ring, 1e-9) && near(s.z, Math.cos(s.angle) * s.ring, 1e-9)));
  check('슬롯: 모든 좌표 유한', allFinite(res));

  // 같은 역할 12마리 전부 melee (같은 방향에 몰려 있어도 밴드 안에서 펼침)
  const crowd12 = [];
  for (let i = 0; i < 12; i += 1) crowd12.push({ id: i, role: 'melee', x: 2 + (i % 2) * 0.1, z: 2 });
  const res12 = assignSurroundSlots({ x: 0, z: 0 }, crowd12, null);
  check('슬롯: melee 12마리 전원 배정', res12.assignedCount === 12);
  check('슬롯: melee 12마리 무겹침', pairwiseMinGap(res12.slots) >= -1e-9);
  check('슬롯: melee 12마리 링 밴드', res12.slots.every((s) => s.ring >= 1.4 - 1e-9 && s.ring <= 2.0 + 1e-9));

  // 장애물 안쪽 슬롯 자동 제외 — hero (0,0), 북쪽(0, +1.7) 기둥 + 동쪽 벽
  const obsWorld = Object.freeze({
    bounds: Object.freeze({ x: 12, z: 12 }),
    obstacles: Object.freeze([Object.freeze({ x: 0, z: 1.7, r: 0.9 }), Object.freeze({ x: -1.7, z: 0, r: 0.9 })]),
    aabbs: Object.freeze([Object.freeze({ x: 1.9, z: 0, hx: 0.4, hz: 2.2 })]),
  });
  const resObs = assignSurroundSlots({ x: 0, z: 0 }, enemies, obsWorld);
  check('슬롯: 장애물 후보 자동 제외', resObs.excludedByObstacle > 0);
  check('슬롯: 배정 슬롯 전부 장애물 밖', resObs.slots.filter((s) => s.assigned).every((s) => pointClear(obsWorld, s.x, s.z, s.radius, 0.05)));
  check('슬롯: 좁은 장애물 맵 — 배정 슬롯끼리 무겹침', pairwiseMinGap(resObs.slots) >= -1e-9);

  // 넓은 필드 + 링 밖 장애물(기둥·벽) — 우회 배정으로 12마리 전원 수용
  const wideWorld = Object.freeze({
    bounds: Object.freeze({ x: 12, z: 12 }),
    obstacles: Object.freeze([Object.freeze({ x: 0, z: 5.5, r: 0.9 })]),
    aabbs: Object.freeze([Object.freeze({ x: 4.2, z: 0, hx: 0.4, hz: 1.5 })]),
  });
  const resWide = assignSurroundSlots({ x: 0, z: 0 }, enemies, wideWorld);
  check('슬롯: 넓은 필드+장애물 — 후보 제외 발생 & 전원 배정', resWide.excludedByObstacle > 0 && resWide.assignedCount === 12);
  check('슬롯: 넓은 필드+장애물 — 무겹침 & 전부 장애물 밖', pairwiseMinGap(resWide.slots) >= -1e-9
    && resWide.slots.every((s) => s.assigned && pointClear(wideWorld, s.x, s.z, s.radius, 0.05)));

  // 좁은 방(사방 벽) — 일부는 못 들어가고 미배정(겹침 0)
  const roomWorld = Object.freeze({
    bounds: Object.freeze({ x: 12, z: 12 }),
    aabbs: Object.freeze([
      Object.freeze({ x: 0, z: 3.0, hx: 3.2, hz: 0.4 }), Object.freeze({ x: 0, z: -3.0, hx: 3.2, hz: 0.4 }),
      Object.freeze({ x: 3.0, z: 0, hx: 0.4, hz: 3.2 }), Object.freeze({ x: -3.0, z: 0, hx: 0.4, hz: 3.2 }),
    ]),
  });
  const resRoom = assignSurroundSlots({ x: 0, z: 0 }, enemies, roomWorld);
  check('슬롯: 좁은 방 — 원거리/돌진 미배정 발생', resRoom.unassignedCount > 0 && resRoom.assignedCount + resRoom.unassignedCount === 12);
  check('슬롯: 좁은 방 — 미배정은 assigned:false', resRoom.unassigned.every((i) => resRoom.slots[i].assigned === false));
  check('슬롯: 좁은 방 — 배정된 슬롯끼리 무겹침', pairwiseMinGap(resRoom.slots) >= -1e-9);
  check('슬롯: 좁은 방 — 배정 슬롯 전부 장애물 밖', resRoom.slots.filter((s) => s.assigned).every((s) => pointClear(roomWorld, s.x, s.z, s.radius, 0.05)));

  // 동결 입력 불변 + 결정론
  const frozenHero = deepFreeze({ x: 1.5, z: -2 });
  const frozenEnemies = deepFreeze(enemies.map((e) => ({ ...e })));
  const frozenWorld = deepFreeze({
    bounds: { x: 12, z: 12 },
    obstacles: [{ x: 2, z: -1, r: 0.7 }],
    aabbs: [{ x: 0, z: 0, hx: 1, hz: 1, rot: 0.3 }],
  });
  const snapHero = JSON.stringify(frozenHero);
  const snapEnemies = JSON.stringify(frozenEnemies);
  const snapWorld = JSON.stringify(frozenWorld);
  const a = assignSurroundSlots(frozenHero, frozenEnemies, frozenWorld, Object.freeze({ slotGap: 0.12 }));
  const b = assignSurroundSlots(frozenHero, frozenEnemies, frozenWorld, Object.freeze({ slotGap: 0.12 }));
  check('슬롯: 동결 입력 불변', JSON.stringify(frozenHero) === snapHero && JSON.stringify(frozenEnemies) === snapEnemies && JSON.stringify(frozenWorld) === snapWorld);
  check('슬롯: 결정론', JSON.stringify(a) === JSON.stringify(b));
  check('슬롯: 빈 입력/무효 입력 fail-closed', (() => {
    const r1 = assignSurroundSlots(null, null, null);
    const r2 = assignSurroundSlots({ x: NaN, z: 'a' }, [null, { role: 'x' }], null);
    return r1.assignedCount === 0 && r1.slots.length === 0 && r2.slots.length === 2 && allFinite(r2) && r2.assignedCount === 2;
  })());
}

/* ════════════════ 4. computeSeparation ════════════════ */
{
  const self = { id: 'a', x: 0, z: 0, radius: 0.45 };
  const personal = (0.45 + 0.45) * SEP_DEFAULTS.scale + SEP_DEFAULTS.margin; // 1.315
  const nb = [{ id: 'b', x: 1.0, z: 0, radius: 0.45 }];
  const s1 = computeSeparation(self, nb);
  const expMag = SEP_DEFAULTS.strength * ((personal - 1.0) / personal);
  check('분리: 이웃 반대 방향(-x)', s1.x < 0 && near(s1.z, 0, 1e-12) && s1.count === 1);
  check('분리: 크기 = strength × (personal−d)/personal', near(s1.strength, expMag, 1e-9) && near(Math.hypot(s1.x, s1.z), expMag, 1e-9));
  check('분리: maxOverlap 기록', near(s1.maxOverlap, personal - 1.0, 1e-12) && near(s1.nearest, 1.0, 1e-12));
  // 경계에서 연속(0)
  const sEdge = computeSeparation(self, [{ id: 'b', x: personal + 1e-9, z: 0, radius: 0.45 }]);
  check('분리: personal 경계에서 0(연속)', sEdge.count === 0 && sEdge.strength === 0);
  const sNearEdge = computeSeparation(self, [{ id: 'b', x: personal - 1e-6, z: 0, radius: 0.45 }]);
  check('분리: 경계 근처 미세 벡터(불연속 없음)', sNearEdge.strength > 0 && sNearEdge.strength < 1e-4);
  // 거리 감소 → 크기 단조 증가
  let mono = true; let prev = -1;
  for (let d = personal; d >= 0.2; d -= 0.1) {
    const s = computeSeparation(self, [{ x: d, z: 0, radius: 0.45 }]);
    if (s.strength < prev - 1e-12) mono = false;
    prev = s.strength;
  }
  check('분리: 거리 감소에 따라 단조 증가', mono);
  // 완전 겹침 → 결정론적 (1,0), NaN 없음
  const sZero = computeSeparation(self, [{ x: 0, z: 0, radius: 0.45 }]);
  check('분리: 완전 겹침 → (1,0) 방향·유한', sZero.count === 1 && sZero.x > 0 && near(sZero.z, 0, 1e-12) && allFinite(sZero));
  // 다수 겹침 → 상한 클램프
  const many = [];
  for (let i = 0; i < 40; i += 1) many.push({ x: Math.cos(i * 0.7) * 0.1, z: Math.sin(i * 0.7) * 0.1, radius: 0.45 });
  const sMany = computeSeparation(self, many, { maxSpeed: 2.5 });
  check('분리: 다수 이웃 상한 클램프 ≤ maxSpeed', sMany.strength <= 2.5 + 1e-12 && allFinite(sMany) && sMany.count === 40);
  // self 스킵(id · index · ref)
  const withSelf = [{ id: 'a', x: 0.5, z: 0, radius: 0.45 }, { id: 'b', x: 1.0, z: 0, radius: 0.45 }];
  check('분리: selfId 스킵', computeSeparation(self, withSelf, { selfId: 'a' }).count === 1);
  check('분리: selfIndex 스킵', computeSeparation(self, withSelf, { selfIndex: 0 }).count === 1);
  const selfRef = { x: 0, z: 0, radius: 0.45 };
  check('분리: selfRef 스킵', computeSeparation(self, [selfRef, { x: 1, z: 0, radius: 0.45 }], { selfRef }).count === 1);
  // 잘못된 이웃 무시 + NaN fail-closed
  const sBad = computeSeparation(self, [null, 'x', { x: NaN, z: 0 }, { x: 0.5, z: NaN }, { x: 0.6, z: 0, radius: 0.45 }]);
  check('분리: 무효 이웃 무시', sBad.count === 1 && allFinite(sBad));
  const sNaN = computeSeparation({ x: NaN, z: undefined, radius: NaN }, [{ x: NaN, z: NaN }]);
  check('분리: 비유한 self fail-closed', allFinite(sNaN) && sNaN.strength === 0);
  const sEmpty = computeSeparation(self, null);
  check('분리: neighbors null → 0', sEmpty.strength === 0 && sEmpty.count === 0);
}

/* ════════════════ 5. stepEnemySteering — 상태 머신 ════════════════ */
const baseEnemy = (extra = {}) => ({
  id: 'e1', x: 0, z: 0, yaw: 0, radius: 0.45, role: 'melee', homeX: 0, homeZ: 0,
  hp: 20, maxHp: 20, alive: true, aiState: 'idle', aiTime: 0, ...extra,
});
{
  // idle — 영웅 멀리
  const eIdle = baseEnemy();
  const rIdle = stepEnemySteering(eIdle, { hero: { x: 30, z: 0 } }, dt);
  check('FSM idle: 영웅 밖 → idle & 정지', rIdle.aiState === 'idle' && rIdle.desiredSpeed === 0 && rIdle.aggro === false && rIdle.dead === false);
  check('FSM idle: aiTime 누적', near(rIdle.aiTime, dt, 1e-12));

  // idle → chase (영웅 5m)
  let st = baseEnemy();
  st = stepEnemySteering(st, { hero: { x: 5, z: 0 } }, dt);
  check('FSM idle→chase: 영웅 aggroRange 안', st.aiState === 'chase' && st.aggro === true && st.aiTime === 0);
  check('FSM chase: +x 방향 desiredVx>0 · maxSpeed 이내', st.desiredVx > 0 && Math.abs(st.desiredVz) < 1e-9 && st.desiredSpeed <= ROLE_SPECS.melee.speed + 1e-9);
  check('FSM chase: faceYaw = atan2(dx,dz) (+x → π/2)', near(st.faceYaw, Math.PI / 2, 1e-9));

  // chase → engage (교전 거리 1.5m, 슬롯 없음)
  let stE = baseEnemy({ x: 1.5, z: 0, aiState: 'chase', aiTime: 0.3 });
  stE = stepEnemySteering(stE, { hero: { x: 0, z: 0 } }, dt);
  check('FSM chase→engage: 교전 거리', stE.aiState === 'engage' && stE.desiredSpeed === 0 && near(stE.faceYaw, -Math.PI / 2, 1e-9));
  // engage 유지 (정지·분리만)
  let stEng = stepEnemySteering(stE, { hero: { x: 0, z: 0 }, neighbors: [{ x: 1.55, z: 0, radius: 0.45 }] }, dt);
  check('FSM engage: 분리만 적용(이웃 반대 -x)', stEng.aiState === 'engage' && stEng.desiredVx < 0 && stEng.desiredSpeed < ROLE_SPECS.melee.speed);
  // engage → chase (영웅이 멀어짐)
  let stEng2 = baseEnemy({ x: 1.5, z: 0, aiState: 'engage' });
  stEng2 = stepEnemySteering(stEng2, { hero: { x: 5.5, z: 0 } }, dt);
  check('FSM engage→chase: 영웅 이탈(히스테리시스 2.1+0.9)', stEng2.aiState === 'chase' && stEng2.desiredVx > 0);

  // 슬롯 기반: 슬롯 도착 = engage, 영웅 이동으로 슬롯 벗어나면 chase
  let stS = baseEnemy({ x: 0, z: 0, aiState: 'chase' });
  stS = stepEnemySteering(stS, { hero: { x: 5, z: 0 }, slot: { x: 5, z: 1.7 } }, dt);
  check('FSM 슬롯: chase 목표 = 슬롯', stS.targetKind === 'slot' && near(stS.targetX, 5, 1e-9) && near(stS.targetZ, 1.7, 1e-9));
  check('FSM 슬롯: desired 방향 = 슬롯 방향', stS.desiredVx > 0 && stS.desiredVz > 0);
  let stS2 = baseEnemy({ x: 5, z: 1.7, aiState: 'chase' });
  stS2 = stepEnemySteering(stS2, { hero: { x: 5, z: 0 }, slot: { x: 5, z: 1.7 } }, dt);
  check('FSM 슬롯: 슬롯 도착 → engage 정지', stS2.aiState === 'engage' && stS2.desiredSpeed === 0);
  let stS3 = baseEnemy({ x: 5, z: 1.7, aiState: 'engage' });
  stS3 = stepEnemySteering(stS3, { hero: { x: 9, z: 0 }, slot: { x: 9, z: 1.7 } }, dt);
  check('FSM 슬롯: 영웅 이동으로 슬롯 해제 → chase', stS3.aiState === 'chase' && stS3.targetKind === 'slot');

  // 저체력 retreat → 도주 방향(영웅 반대) · 회복 시 chase 복귀
  let stR = baseEnemy({ x: 1, z: 0, hp: 2, maxHp: 20, aiState: 'chase' });
  stR = stepEnemySteering(stR, { hero: { x: 0, z: 0 } }, dt);
  check('FSM 저체력: chase→retreat', stR.aiState === 'retreat' && stR.aggro === true && stR.targetKind === 'retreat');
  check('FSM 저체력: 영웅 반대 방향(+x) 도주', stR.desiredVx > 0 && stR.desiredSpeed > 0 && near(stR.targetX, 9, 1e-9));
  check('FSM 저체력: retreat 중 회복 전까지 유지', (() => {
    const q = stepEnemySteering(stR, { hero: { x: 0, z: 0 } }, dt, {});
    return q.aiState === 'retreat';
  })());
  let stRH = baseEnemy({ x: 6, z: 0, hp: 9, maxHp: 20, aiState: 'retreat' });
  stRH = stepEnemySteering(stRH, { hero: { x: 0, z: 0 } }, dt);
  check('FSM 저체력: hp 0.45 회복 → chase 복귀', stRH.aiState === 'chase');
  // 도주 목표 거리 도달 후 정지
  let stRFar = baseEnemy({ x: 9.2, z: 0, hp: 2, maxHp: 20, aiState: 'retreat' });
  stRFar = stepEnemySteering(stRFar, { hero: { x: 0, z: 0 } }, dt);
  check('FSM 저체력: retreatDist 밖 → 정지', stRFar.aiState === 'retreat' && stRFar.desiredSpeed === 0);

  // 원거리 카이팅 — 영웅이 가까우면 retreat, 멀어지면 engage, 뒤로 빠지며 영웅을 바라봄
  let stK = baseEnemy({ x: 2, z: 0, role: 'ranged', aiState: 'chase', homeX: 2, homeZ: 0 });
  stK = stepEnemySteering(stK, { hero: { x: 0, z: 0 } }, dt);
  check('FSM 카이팅: ranged 가까우면 retreat', stK.aiState === 'retreat' && stK.desiredVx > 0 && stK.targetKind === 'retreat');
  check('FSM 카이팅: retreat 중 영웅을 바라봄(faceYaw=-π/2)', near(stK.faceYaw, -Math.PI / 2, 1e-9));
  let stK2 = baseEnemy({ x: 7.6, z: 0, role: 'ranged', aiState: 'chase', homeX: 7.6, homeZ: 0 });
  stK2 = stepEnemySteering(stK2, { hero: { x: 0, z: 0 } }, dt);
  check('FSM 카이팅: ranged 적정 거리 → engage', stK2.aiState === 'engage');
  let stK3 = baseEnemy({ x: 6.5, z: 0, role: 'ranged', aiState: 'engage', homeX: 6.5, homeZ: 0 });
  stK3 = stepEnemySteering(stK3, { hero: { x: 2, z: 0 } }, dt);
  check('FSM 카이팅: engage 중 영웅 접근(5.8 미만) → retreat', stK3.aiState === 'retreat' && stK3.distHero < 5.8 && stK3.desiredVx > 0);
  // 히스테리시스: 6.5(5.8+1.2=7.0 미만)는 retreat 유지
  let stK4 = baseEnemy({ x: 6.5, z: 0, role: 'ranged', aiState: 'retreat', homeX: 6.5, homeZ: 0 });
  stK4 = stepEnemySteering(stK4, { hero: { x: 0, z: 0 } }, dt);
  check('FSM 카이팅: retreat 유지(히스테리시스)', stK4.aiState === 'retreat');
  let stK5 = baseEnemy({ x: 7.2, z: 0, role: 'ranged', aiState: 'retreat', homeX: 7.2, homeZ: 0 });
  stK5 = stepEnemySteering(stK5, { hero: { x: 0, z: 0 } }, dt);
  check('FSM 카이팅: 7.0 넘으면 chase/engage 복귀', stK5.aiState !== 'retreat');

  // leash: 홈에서 leashRange 밖 → 리쉬 복귀, 도착하면 idle
  let stL = baseEnemy({ x: 0, z: 17, homeX: 0, homeZ: 0, aiState: 'chase', hp: 20, maxHp: 20 });
  stL = stepEnemySteering(stL, { hero: { x: 0.5, z: 17 } }, dt);
  check('FSM leash: 홈 16m 밖 → leash', stL.aiState === 'leash' && stL.targetKind === 'home');
  check('FSM leash: 홈(-z) 방향 이동', stL.desiredVz < 0 && stL.desiredSpeed > 0);
  // 영웅이 deaggroRange 밖 → leash
  let stL2 = baseEnemy({ x: 0, z: 0, homeX: 0, homeZ: 0, aiState: 'chase' });
  stL2 = stepEnemySteering(stL2, { hero: { x: 20, z: 0 } }, dt);
  check('FSM leash: 영웅 deaggroRange 밖 → leash', stL2.aiState === 'leash' && stL2.targetKind === 'home');
  // 영웅 사망 → leash
  let stL3 = baseEnemy({ x: 1, z: 0, homeX: 0, homeZ: 0, aiState: 'chase' });
  stL3 = stepEnemySteering(stL3, { hero: { x: 2, z: 0, alive: false } }, dt);
  check('FSM leash: 영웅 사망 → leash', stL3.aiState === 'leash');
  // 영웅 없음
  let stL4 = baseEnemy({ x: 1, z: 0, homeX: 0, homeZ: 0, aiState: 'idle' });
  stL4 = stepEnemySteering(stL4, {}, dt);
  check('FSM: 영웅 없음 → idle 유지·유한', stL4.aiState === 'idle' && allFinite(stL4));
  // 리쉬 복귀 시뮬레이션: 5m → 홈 도착 → idle
  let cur = baseEnemy({ x: 0, z: 5, homeX: 0, homeZ: 0, aiState: 'leash' });
  let sawLeash = false; let arrivedFrames = -1;
  for (let f = 0; f < 300; f += 1) {
    const out = stepEnemySteering(cur, { hero: { x: 0, z: 30 } }, dt);
    if (out.aiState === 'leash') sawLeash = true;
    cur = { ...cur, x: out.x + out.desiredVx * dt, z: out.z + out.desiredVz * dt, aiState: out.aiState, aiTime: out.aiTime, path: out.path, pathIndex: out.pathIndex, repathT: out.repathT };
    if (out.aiState === 'idle' && arrivedFrames < 0) arrivedFrames = f;
  }
  check('FSM leash 복귀: 홈 도착 후 idle', sawLeash && cur.aiState === 'idle' && Math.hypot(cur.x, cur.z) <= 1.0 && arrivedFrames > 0);

  // dead / 피해 0 → 정지
  const rDead = stepEnemySteering(baseEnemy({ hp: 0, aiState: 'chase', alive: true }), { hero: { x: 1, z: 0 } }, dt);
  check('FSM 사망: desired 0 · dead', rDead.dead === true && rDead.desiredVx === 0 && rDead.desiredVz === 0 && rDead.aggro === false);
  const rDead2 = stepEnemySteering(baseEnemy({ alive: false }), { hero: { x: 1, z: 0 } }, dt);
  check('FSM 사망: alive false · dead', rDead2.dead === true && rDead2.desiredSpeed === 0);

  // idle 상태 홈 이탈 → 걸어서 복귀
  let stH = baseEnemy({ x: 3, z: 0, homeX: 0, homeZ: 0, aiState: 'idle' });
  stH = stepEnemySteering(stH, { hero: { x: 30, z: 0 } }, dt);
  check('FSM idle: 홈에서 벌어지면 홈으로 복귀', stH.aiState === 'idle' && stH.targetKind === 'home' && stH.desiredVx < 0 && stH.desiredSpeed <= ROLE_SPECS.melee.speed * 0.65 + 1e-9);

  // 잘못된 입력 fail-closed
  const rBad = stepEnemySteering(null, null, NaN);
  check('FSM fail-closed: 무효 입력 → 유한 idle', rBad.aiState === 'idle' && allFinite(rBad) && rBad.desiredSpeed === 0);
  const rBad2 = stepEnemySteering({ x: NaN, z: 'x', role: '???', hp: 'bad', aiState: '???' }, { hero: { x: NaN, z: 0 }, neighbors: [null, { x: NaN }] }, dt);
  check('FSM fail-closed: 비유한 필드 → 유한', allFinite(rBad2));
}

/* ════════════════ 6. stepEnemySteering — 격자 추적·우회·막힘·예산 ════════════════ */
{
  const gWall = buildNavGrid(wallWorld);
  // 벽 너머 영웅 추적 시뮬레이션(물리 없이 의도 속도만 적분)
  let cur = baseEnemy({ x: -4, z: 0, homeX: -4, homeZ: 0, aiState: 'idle', yaw: 0 });
  let pathUsed = false; let maxSpeedSeen = 0; let clearViolation = 0; let finiteOk = true;
  let reached = false;
  for (let f = 0; f < 1200; f += 1) {
    const out = stepEnemySteering(cur, { hero: { x: 4, z: 0 }, grid: gWall }, dt);
    if (!allFinite(out)) finiteOk = false;
    if (out.path && out.path.length > 0) pathUsed = true;
    maxSpeedSeen = Math.max(maxSpeedSeen, out.desiredSpeed);
    cur = {
      ...cur,
      x: out.x + out.desiredVx * dt, z: out.z + out.desiredVz * dt,
      aiState: out.aiState, aiTime: out.aiTime, path: out.path, pathIndex: out.pathIndex,
      repathT: out.repathT, pathTargetX: out.pathTargetX, pathTargetZ: out.pathTargetZ,
    };
    if (out.aiState === 'engage') { reached = true; break; }
    if (!pointClear(wallWorld, cur.x, cur.z, 0.30)) clearViolation += 1;
  }
  check('추적 우회: A* 경로 사용', pathUsed === true);
  check('추적 우회: 벽을 돌아 영웅에게 도달(engage)', reached === true && cur.aiState === 'engage');
  check('추적 우회: 최대 속도 ≤ maxSpeed', maxSpeedSeen <= ROLE_SPECS.melee.speed + 1e-9);
  check('추적 우회: 이동 중 벽 관통 없음', clearViolation === 0);
  check('추적 우회: 전 구간 유한', finiteOk === true);

  // 막힌 경로 fail-closed: 목표가 4면 벽 방 안
  const boxed = Object.freeze({
    bounds: Object.freeze({ x: 12, z: 12 }),
    aabbs: Object.freeze([
      Object.freeze({ x: 5, z: 3, hx: 2.0, hz: 0.5 }), Object.freeze({ x: 3, z: 5, hx: 0.5, hz: 2.0 }),
      Object.freeze({ x: 5, z: 7, hx: 2.0, hz: 0.5 }), Object.freeze({ x: 7, z: 5, hx: 0.5, hz: 2.0 }),
    ]),
  });
  const gBoxed = buildNavGrid(boxed);
  let blocked = baseEnemy({ x: -3, z: -3, homeX: -3, homeZ: -3, aiState: 'chase' });
  blocked = stepEnemySteering(blocked, { hero: { x: 5, z: 5 }, grid: gBoxed }, dt);
  check('막힌 추적: pathBlocked & desired 0', blocked.pathBlocked === true && blocked.desiredVx === 0 && blocked.desiredVz === 0 && blocked.path === null);
  // 막힘 후 repath 스로틀: 다음 프레임에는 A* 재시도 안 함(pathT > 0 → expanded 0)
  let blocked2 = stepEnemySteering(blocked, { hero: { x: 5, z: 5 }, grid: gBoxed }, dt);
  check('막힘 스로틀: 다음 프레임 재탐색 없음(expanded 0)', blocked2.pathExpanded === 0 && blocked2.pathBlocked === true);

  // 프레임 예산 토큰
  const e1 = baseEnemy({ x: -4, z: 0, homeX: -4, homeZ: 0, aiState: 'chase' });
  const budget0 = { left: 0 };
  const b0 = stepEnemySteering(e1, { hero: { x: 4, z: 0 }, grid: gWall, budget: budget0 }, dt);
  check('예산 0: A* 수행 안 함(expanded 0, 경로 없음)', b0.pathExpanded === 0 && b0.path === null && budget0.left === 0);
  const budget1 = { left: 1 };
  const b1 = stepEnemySteering(e1, { hero: { x: 4, z: 0 }, grid: gWall, budget: budget1 }, dt);
  check('예산 1: A* 1회 수행 · 토큰 소모', b1.pathExpanded > 0 && b1.path && b1.path.length > 0 && budget1.left === 0);
  // 동결 예산 토큰이어도 예외 없이 동작(변형 시도 안 함)
  const frozenBudget = Object.freeze({ left: 1 });
  const b2 = stepEnemySteering(e1, { hero: { x: 4, z: 0 }, grid: gWall, budget: frozenBudget }, dt);
  check('예산 동결: 예외 없음·토큰 불변', b2.pathExpanded > 0 && frozenBudget.left === 1);

  // 재탐색 스로틀: 경로 유지 중 다음 프레임 expanded 0
  let follow = baseEnemy({ x: -4, z: 0, homeX: -4, homeZ: 0, aiState: 'chase' });
  const first = stepEnemySteering(follow, { hero: { x: 4, z: 0 }, grid: gWall }, dt);
  follow = { ...follow, path: first.path, pathIndex: first.pathIndex, repathT: first.repathT, pathTargetX: first.pathTargetX, pathTargetZ: first.pathTargetZ };
  const second = stepEnemySteering(follow, { hero: { x: 4, z: 0 }, grid: gWall }, dt);
  check('재탐색 스로틀: 다음 프레임 A* 재사용(expanded 0)', second.pathExpanded === 0 && second.path && second.path.length > 0);
  // 목표가 크게 움직이면 즉시 재탐색
  const third = stepEnemySteering(follow, { hero: { x: 4, z: 4 }, grid: gWall }, dt);
  check('재탐색: 목표 이동(repathMove 초과) → 즉시 재탐색', third.pathExpanded > 0);
}

/* ════════════════ 7. 군중(12마리) 포위 + 분리 시뮬레이션 ════════════════ */
{
  const roles = ['melee', 'melee', 'melee', 'melee', 'melee', 'melee', 'melee', 'melee', 'ranged', 'ranged', 'charger', 'boss'];
  let states = [];
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * TAU;
    const d = 7.5 + (i % 3) * 0.5;
    states.push(baseEnemy({
      id: 'c' + i, role: roles[i], x: Math.sin(a) * d, z: Math.cos(a) * d,
      homeX: Math.sin(a) * d, homeZ: Math.cos(a) * d, aiState: 'idle', yaw: 0,
    }));
  }
  const hero = { x: 0, z: 0 };
  let maxSpeedSeen = 0; let finiteOk = true; let maxDist = 0; let minPairAfter = Infinity;
  const slotsSeen = [];
  for (let f = 0; f < 420; f += 1) {
    const assign = assignSurroundSlots(hero, states, null);
    slotsSeen.push(assign.assignedCount);
    const nextStates = [];
    for (let i = 0; i < states.length; i += 1) {
      const neighbors = [];
      for (let j = 0; j < states.length; j += 1) if (j !== i) neighbors.push(states[j]);
      const out = stepEnemySteering(states[i], { hero, slot: assign.slots[i].assigned ? assign.slots[i] : null, neighbors }, dt);
      if (!allFinite(out)) finiteOk = false;
      maxSpeedSeen = Math.max(maxSpeedSeen, out.desiredSpeed);
      let nx = out.x + out.desiredVx * dt;
      let nz = out.z + out.desiredVz * dt;
      if (!Number.isFinite(nx) || !Number.isFinite(nz)) { nx = states[i].x; nz = states[i].z; finiteOk = false; }
      nextStates.push({ ...states[i], x: nx, z: nz, aiState: out.aiState, aiTime: out.aiTime, faceYaw: out.faceYaw });
    }
    states = nextStates;
    if (f >= 360) {
      for (const s of states) maxDist = Math.max(maxDist, Math.hypot(s.x, s.z));
      for (let i = 0; i < states.length; i += 1) for (let j = i + 1; j < states.length; j += 1) {
        minPairAfter = Math.min(minPairAfter, Math.hypot(states[i].x - states[j].x, states[i].z - states[j].z));
      }
    }
  }
  check('군중 12: 전원 슬롯 배정 유지', slotsSeen.every((c) => c === 12));
  check('군중 12: 전 프레임 유한 · 발산 없음(최대 반경 < 12m)', finiteOk === true && maxDist < 12);
  check('군중 12: 속도 ≤ 최대 역할 속도(5.6)', maxSpeedSeen <= ROLE_SPECS.charger.speed + 1e-9);
  check('군중 12: 정착 후 최소 쌍 거리 ≥ 0.7m(과밀 겹침 없음)', minPairAfter >= 0.7);
  check('군중 12: idle → chase 어그로 전환', (() => {
    const a = assignSurroundSlots(hero, states, null);
    return states.every((s, i) => stepEnemySteering(s, { hero, slot: a.slots[i] }, dt).aggro === true);
  })());
}

/* ════════════════ 8. 결정론 · 동결 입력 불변 ════════════════ */
{
  const world = deepFreeze({
    bounds: { x: 14, z: 14 },
    obstacles: [{ x: 2, z: 1, r: 0.8 }, { x: -3, z: 2, r: 0.6 }],
    aabbs: [{ x: 0, z: 4, hx: 3, hz: 0.4 }, { x: -2, z: -3, hx: 1.2, hz: 0.8, rot: 0.5 }],
  });
  const grid = buildNavGrid(world);
  const gridSnap = JSON.stringify({ cols: grid.cols, rows: grid.rows, blocked: Array.from(grid.blocked) });
  const hero = deepFreeze({ x: 4, z: 4 });
  const enemies = deepFreeze([
    { id: 'a', role: 'melee', x: 0, z: 0 }, { id: 'b', role: 'ranged', x: 1, z: 0 },
    { id: 'c', role: 'charger', x: 0, z: 1 }, { id: 'd', role: 'boss', x: -1, z: 0 },
    { id: 'e', role: 'melee', x: 0, z: -1 }, { id: 'f', role: 'melee', x: 1, z: 1 },
  ]);
  const enemy = deepFreeze({
    id: 'x', x: -5, z: -5, yaw: 0.3, radius: 0.45, role: 'melee', homeX: -5, homeZ: -5, hp: 15, maxHp: 20,
    alive: true, aiState: 'idle', aiTime: 0,
  });
  const ctx = deepFreeze({ hero, slot: { x: 4, z: 5.7 }, neighbors: enemies, grid });
  const opts = deepFreeze({ sepStrength: 3.0 });
  const before = JSON.stringify({ hero, enemies, enemy, ctx, opts });
  const run = () => {
    const slots = assignSurroundSlots(hero, enemies, world);
    const out = stepEnemySteering(enemy, { ...ctx, slot: slots.slots[0] }, dt, opts);
    const path = findPath(grid, { x: -5, z: -5 }, { x: 4, z: 4 });
    return JSON.stringify({ slots, out, path });
  };
  const r1 = run();
  const r2 = run();
  check('결정론: 슬롯+스티어링+경로 동일', r1 === r2);
  check('동결 입력 불변: 호출 전후 입력 동일', JSON.stringify({ hero, enemies, enemy, ctx, opts }) === before);
  check('동결 입력 불변: 격자 blocked 불변', JSON.stringify({ cols: grid.cols, rows: grid.rows, blocked: Array.from(grid.blocked) }) === gridSnap);
  check('동결 입력: 출력 유한', allFinite(JSON.parse(r1)));
}

console.log('darkchoco_ai_v46 tests: PASS ' + pass + ' / FAIL ' + fail);
process.exit(fail === 0 ? 0 : 1);
