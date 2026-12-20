// darkchoco_ai_v46.js — 《다크 솔트》 다크초코 3D 엔진 v4.6 「🧠 AI · 길찾기 · 포위 모듈」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// DARK ENGINE 9대 모듈 중 마지막 칸 — 적 AI의 「의도」만 계산하는 순수 모듈.
//  · Dot P1 협업 원칙: 물리 모듈(darkchoco_physics_v46.js)과 위치를 이중 보정하지 않는다.
//    AI 는 의도 속도(desiredVx, desiredVz)와 포위 목표 좌표만 계산해 반환하고,
//    실제 이동·가속·벽 슬라이딩은 물리(stepCharacterMotion + resolveSlideCollision)가 맡는다.
//      const res = stepEnemySteering(enemy, ctx, dt);
//      const cmd = { vx: res.desiredVx, vz: res.desiredVz, faceYaw: res.faceYaw };
//      let st = stepCharacterMotion(enemy, cmd, dt, { maxSpeed: res.maxSpeed });
//      st = resolveSlideCollision(st, world, { dt });
//  · 외부 라이브러리·import 없음 · Math.random 없음 · DOM 없음 · 결정론(시간은 인자로만 전달).
//  · 입력 객체는 절대 수정하지 않고 항상 새 상태 객체를 반환한다(fail-closed: NaN/Infinity/문자열 → 유한 기본값).
//  · 좌표 규약은 물리 모듈과 동일: XZ 평면(쿼터뷰 지면), yaw = atan2(dx, dz) — 정면 벡터 (sin yaw, cos yaw).
//    포위 슬롯 각도 θ도 같은 규약: slot = hero + (sin θ, cos θ) × ring.
//
//  1. buildNavGrid(world, opts) + findPath(grid, start, goal, opts) + hasLineOfSight(...) + pointClear(...)
//       원형({x,z,r}) · AABB · 회전박스(OBB) 장애물을 1~2m(기본 1.5m) 셀 점유 격자로 굽는다(액터 반경 margin 포함).
//       8방향 A*(코너 컷 금지 · octile 휴리스틱 · 결정론 타이브레이크) + Line-of-Sight 스무딩(String-pulling)으로
//       기둥·벽 모서리를 자연스럽게 돈다. 탐색 상한 maxExpanded 가드로 막힌 맵에서도 프레임 스파이크 0.
//       막힌 경로·예산 소진은 fail-closed(ok:false, path:[]).
//  2. assignSurroundSlots(hero, enemies, world, opts)
//       근접(melee 1.4~2.0m) · 원거리(ranged 6.5~8.5m) · 돌진(charger) · 보스(boss) 역할별 원형 슬롯을
//       겹침 없이(반지름 + 간격) 분배. 장애물/경계 안쪽 슬롯은 후보에서 자동 제외, 자리가 없으면 미배정(겹침 0).
//  3. computeSeparation(self, neighbors, opts) + stepEnemySteering(enemy, ctx, dt, opts)
//       이웃 적과 최소 간격을 유지하는 부드러운 분리 벡터(0에서 연속 증가·상한 클램프) + 목표 방향 합성 →
//       maxSpeed 내 desiredVx, desiredVz 반환. 어그로 상태 머신 idle → chase → engage → retreat/leash → 복귀.
//       격자가 있으면 재탐색 간격(repathInterval·repathMove)으로 A* 를 스로틀(선택적 프레임 예산 ctx.budget).
//
// 검증: qa/test_darkchoco_ai_v46.js (Node 단위) · qa/bench_darkchoco_ai_v46.js (40마리+장애물 80 실측) ·
//       qa/ai_v46_preview.html + qa/smoke_darkchoco_ai_v46.py (Playwright 1컷)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_ai_v46';
export const MODULE_VERSION = '46.0.0';
export const TAU = Math.PI * 2;
export const SQRT2 = Math.SQRT2;
export const MAX_COORD = 1e6;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v, d = 0) => (isNum(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const safeCoord = (v) => clamp(num(v, 0), -MAX_COORD, MAX_COORD);
const safeVel = (v) => clamp(num(v, 0), -1e4, 1e4);
const len2 = (x, z) => Math.sqrt(x * x + z * z); // Math.hypot 보다 빠른 2D 길이
/** 계산된 필드(out)가 우선인 새 상태 객체 — 입력 e 의 나머지 사용자 필드를 복사해 보존한다.
 *  (V8 에서 `{ ...e, <30+ 정적 필드> }` 리터럴이 매우 느려 리터럴 + for-in 복사로 구성) */
function withSourceFields(out, e) {
  // out 의 계산된 필드는 모두 undefined 가 아님 — 같은 이름의 사용자 필드는 덮지 않는다
  for (const k in e) {
    if (out[k] === undefined) out[k] = e[k];
  }
  return out;
}

function optNum(opts, key, def, lo, hi) {
  const v = opts && typeof opts === 'object' && isNum(opts[key]) ? opts[key] : def;
  return clamp(v, lo, hi);
}

/** 각도를 (-π, π] 로 감는다. 비유한 입력은 0. */
export function wrapAngle(angle) {
  if (!isNum(angle)) return 0;
  let r = angle % TAU;
  if (r > Math.PI) r -= TAU;
  else if (r <= -Math.PI) r += TAU;
  return r;
}

/* ════════════════════════════════════════════════════════════════════════════
   공개 규격 — 기본 파라미터 · 역할 프리셋 · 상수
   ════════════════════════════════════════════════════════════════════════════ */
export const NAV_DEFAULTS = Object.freeze({
  cellSize: 1.5, minCellSize: 1, maxCellSize: 2,
  agentRadius: 0.5, maxAgentRadius: 5,
  defaultBounds: 10, minBounds: 0.1,
  maxDim: 192, maxDimCap: 512,
  obstaclePad: 0.02,
  losPad: 0.02,
  snapCells: 4, maxSnapCells: 12,
  maxExpanded: 2500, minExpanded: 16, maxExpandedCap: 50000,
  maxPathCells: 2048,
});

export const SLOT_DEFAULTS = Object.freeze({
  angularStep: Math.PI / 24, // 7.5° — 48방위
  ringStep: 0.15,
  slotGap: 0.12,
  obstaclePad: 0.05,
  boundsPad: 0.05,
  heroRadius: 0.45,
});

export const SEP_DEFAULTS = Object.freeze({
  range: 2.2, scale: 1.35, margin: 0.1, strength: 3.2, maxSpeed: 2.6, defaultRadius: 0.45,
});

export const AI_DEFAULTS = Object.freeze({
  aggroRange: 9,          // idle → chase 진입 거리(영웅)
  deaggroRange: 14,       // 이보다 멀어지면 어그로 이탈(leash)
  leashRange: 16,         // 홈 기준 리쉬 반경 — 넘으면 강제 복귀
  leashArrive: 0.6,       // 홈 도착 판정
  homeReturnDist: 1.5,    // idle 상태에서 홈과 이만큼 벌어지면 걸어서 복귀
  engageHysteresis: 0.9,  // engage 이탈 히스테리시스(m)
  slotReach: 0.6,         // 슬롯 도착 판정(m)
  slotRelease: 1.5,       // 슬롯 이탈 판정(m) — 슬롯 재배치 따라가기
  retreatHp: 0.25,        // 저체력 retreat 진입
  retreatRecoverHp: 0.4,  // 저체력 retreat 해제(회복)
  retreatDist: 9.0,       // 저체력 도주 목표 거리(영웅 기준)
  kiteDist: 8.0,          // 원거리 카이팅 목표 거리
  rangedMinDist: 5.8,     // 원거리가 이보다 가까우면 카이팅 retreat
  kiteHysteresis: 1.2,    // 카이팅 해제 여유(m)
  maxSpeed: 4.0,
  sepRange: 2.2,
  sepStrength: 3.2,
  sepMax: 2.6,
  engageSepScale: 0.8,    // engage 정지 중에는 분리 벡터를 살짝 낮춤(겹침 방지 + 떨림 억제)
  repathInterval: 0.6,    // A* 재탐색 간격(s)
  repathMove: 1.2,        // 목표가 이보다 움직이면 즉시 재탐색(m)
  waypointReach: 0.45,    // 웨이포인트 통과 판정(m)
  maxDt: 0.1,
  defaultRadius: 0.45,
});

/** 역할별 포위 링·반지름·이동속도·교전 거리 (동결). */
export const ROLE_SPECS = Object.freeze({
  melee: Object.freeze({ ring: 1.7, min: 1.4, max: 2.0, radius: 0.42, speed: 4.0, engageDist: 2.1 }),
  ranged: Object.freeze({ ring: 7.5, min: 6.5, max: 8.5, radius: 0.45, speed: 3.2, engageDist: 8.3 }),
  charger: Object.freeze({ ring: 4.6, min: 4.0, max: 5.4, radius: 0.55, speed: 5.6, engageDist: 5.0 }),
  boss: Object.freeze({ ring: 2.4, min: 2.2, max: 3.5, radius: 0.85, speed: 3.0, engageDist: 3.0 }),
});
export const ROLE_KEYS = Object.freeze(['melee', 'ranged', 'charger', 'boss']);
const MAX_ROLE_RING = Math.max(ROLE_SPECS.melee.max, ROLE_SPECS.ranged.max, ROLE_SPECS.charger.max, ROLE_SPECS.boss.max);
const MAX_ROLE_RADIUS = Math.max(ROLE_SPECS.melee.radius, ROLE_SPECS.ranged.radius, ROLE_SPECS.charger.radius, ROLE_SPECS.boss.radius);

export const AI_STATES = Object.freeze(['idle', 'chase', 'engage', 'retreat', 'leash']);

const ROLE_ALIASES = Object.freeze({
  melee: 'melee', warrior: 'melee', skeleton: 'melee', infantry: 'melee', brute_melee: 'melee', elite: 'melee', normal: 'melee',
  ranged: 'ranged', archer: 'ranged', mage: 'ranged', caster: 'ranged', shooter: 'ranged', wizard: 'ranged',
  charger: 'charger', rusher: 'charger', brute: 'charger', dash: 'charger', lancer: 'charger',
  boss: 'boss', raid: 'boss', world_boss: 'boss', abyss: 'boss',
});

const STATE_ALIASES = Object.freeze({
  idle: 'idle', spawn: 'idle', sleep: 'idle', patrol: 'idle',
  chase: 'chase', pursue: 'chase', hunt: 'chase',
  engage: 'engage', attack: 'engage', windup: 'engage', recover: 'engage', strafe: 'engage', combat: 'engage',
  retreat: 'retreat', kite: 'retreat', flee: 'retreat',
  leash: 'leash', return: 'leash', evade: 'leash', reset: 'leash',
});

/** 역할 문자열 정규화(미지 값 → melee, fail-closed). */
export function normalizeRole(role) {
  if (typeof role !== 'string') return 'melee';
  const fast = Object.prototype.hasOwnProperty.call(ROLE_ALIASES, role) ? ROLE_ALIASES[role] : undefined;
  if (fast !== undefined) return fast;
  const k = role.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(ROLE_ALIASES, k) ? ROLE_ALIASES[k] : 'melee';
}

/** 상태 문자열 정규화(미지 값 → idle, fail-closed). */
export function normalizeState(state) {
  if (typeof state !== 'string') return 'idle';
  const fast = Object.prototype.hasOwnProperty.call(STATE_ALIASES, state) ? STATE_ALIASES[state] : undefined;
  if (fast !== undefined) return fast;
  const k = state.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(STATE_ALIASES, k) ? STATE_ALIASES[k] : 'idle';
}

/* ════════════════════════════════════════════════════════════════════════════
   월드 정규화 — 원형 장애물 + AABB/OBB (물리 모듈과 동일 스키마)
   ════════════════════════════════════════════════════════════════════════════ */
/**
 * world: { bounds?:{x,z}, obstacles?:[{x,z,r|radius}], aabbs?:[{minX,maxX,minZ,maxZ} | {x,z,hx,hz|w,d, rot?|yaw?|angle?}] }
 * 비유한 항목은 버린다(fail-closed). world 가 null/무효면 기본 10×10 아레나, 장애물 0.
 */
function normalizeWorld(world) {
  const w = world && typeof world === 'object' ? world : {};
  const b = w.bounds && typeof w.bounds === 'object' ? w.bounds : {};
  const bounds = {
    x: clamp(num(b.x, NAV_DEFAULTS.defaultBounds), NAV_DEFAULTS.minBounds, MAX_COORD),
    z: clamp(num(b.z, NAV_DEFAULTS.defaultBounds), NAV_DEFAULTS.minBounds, MAX_COORD),
  };
  const circles = [];
  const rawObs = Array.isArray(w.obstacles) ? w.obstacles : [];
  for (let i = 0; i < rawObs.length; i += 1) {
    const o = rawObs[i];
    if (!o || typeof o !== 'object') continue;
    const or = isNum(o.r) ? o.r : o.radius;
    if (!isNum(o.x) || !isNum(o.z) || !isNum(or) || or <= 0) continue;
    circles.push({
      x: clamp(o.x, -MAX_COORD, MAX_COORD),
      z: clamp(o.z, -MAX_COORD, MAX_COORD),
      r: clamp(or, 1e-6, MAX_COORD),
    });
  }
  const boxes = [];
  const rawBoxes = Array.isArray(w.aabbs) ? w.aabbs : [];
  for (let i = 0; i < rawBoxes.length; i += 1) {
    const a = rawBoxes[i];
    if (!a || typeof a !== 'object') continue;
    let cx;
    let cz;
    let hx;
    let hz;
    if (isNum(a.minX) && isNum(a.maxX) && isNum(a.minZ) && isNum(a.maxZ)) {
      cx = (a.minX + a.maxX) / 2;
      cz = (a.minZ + a.maxZ) / 2;
      hx = Math.abs(a.maxX - a.minX) / 2;
      hz = Math.abs(a.maxZ - a.minZ) / 2;
    } else {
      cx = a.x;
      cz = a.z;
      hx = isNum(a.hx) ? Math.abs(a.hx) : (isNum(a.w) ? Math.abs(a.w) / 2 : NaN);
      hz = isNum(a.hz) ? Math.abs(a.hz) : (isNum(a.d) ? Math.abs(a.d) / 2 : NaN);
    }
    if (!isNum(cx) || !isNum(cz) || !isNum(hx) || !isNum(hz) || hx <= 0 || hz <= 0) continue;
    let rot = 0;
    if (isNum(a.rot)) rot = a.rot;
    else if (isNum(a.yaw)) rot = a.yaw;
    else if (isNum(a.angle)) rot = a.angle;
    cx = clamp(cx, -MAX_COORD, MAX_COORD);
    cz = clamp(cz, -MAX_COORD, MAX_COORD);
    hx = clamp(hx, 1e-6, MAX_COORD);
    hz = clamp(hz, 1e-6, MAX_COORD);
    boxes.push({ x: cx, z: cz, hx, hz, c: Math.cos(rot), s: Math.sin(rot), rot, br: len2(hx, hz) });
  }
  return { boundsX: bounds.x, boundsZ: bounds.z, circles, boxes, colliderCount: circles.length + boxes.length };
}

/** 격자 또는 원시 world 를 같은 콜라이더 뷰로 읽는다. */
function resolveWorldInfo(src) {
  if (src && typeof src === 'object' && src.isNavGrid === true) {
    return { boundsX: src.boundsX, boundsZ: src.boundsZ, circles: src.circles, boxes: src.boxes, agentRadius: src.agentRadius };
  }
  const nw = normalizeWorld(src);
  return { boundsX: nw.boundsX, boundsZ: nw.boundsZ, circles: nw.circles, boxes: nw.boxes, agentRadius: NAV_DEFAULTS.agentRadius };
}

/** 점 (x,z) + 반지름 rr 원이 OBB 와 겹치는가(로컬 변환 후 최근접점). 중심이 박스 안이면 항상 true. */
function pointHitsBox(b, x, z, rr) {
  const wx = x - b.x;
  const wz = z - b.z;
  const lx = wx * b.c - wz * b.s;
  const lz = wx * b.s + wz * b.c;
  const clx = lx < -b.hx ? -b.hx : (lx > b.hx ? b.hx : lx);
  const clz = lz < -b.hz ? -b.hz : (lz > b.hz ? b.hz : lz);
  const dx = lx - clx;
  const dz = lz - clz;
  const d2 = dx * dx + dz * dz;
  if (d2 > 1e-18) return d2 < rr * rr;
  return true; // 중심이 박스 내부 또는 경계 위
}

/** 점 (x,z) 반지름 rr 원이 원형 장애물과 겹치는가. */
function pointHitsCircle(c, x, z, rr) {
  const dx = x - c.x;
  const dz = z - c.z;
  const min = c.r + rr;
  return dx * dx + dz * dz < min * min;
}

/* ════════════════════════════════════════════════════════════════════════════
   1. 경량 격자 길찾기 — buildNavGrid · pointClear · hasLineOfSight · findPath
   ════════════════════════════════════════════════════════════════════════════ */
export function isNavGrid(grid) {
  return !!(grid && typeof grid === 'object' && grid.isNavGrid === true);
}

/**
 * 장애물 목록으로 1~2m 셀 점유 격자를 만든다(액터 반경 margin 포함).
 * world : 물리 모듈과 동일 스키마 { bounds:{x,z}, obstacles:[{x,z,r}], aabbs:[...] } (null → 10×10 빈 아레나)
 * opts  : { cellSize(1.5, 1~2로 클램프), agentRadius(0.5), obstaclePad(0.02), maxDim(192), defaultBounds(10) }
 * 반환 grid : { isNavGrid:true, cellSize, cols, rows, originX, originZ, boundsX, boundsZ, agentRadius,
 *               blocked:Uint8Array(cols*rows), walkableCount, blockedCount, cellCount,
 *               circles, boxes, colliderCount }
 *   - 셀 중심이 경계(반경 여유) 밖이거나 장애물 + agentRadius + pad 안이면 blocked=1.
 *   - 격자 범위는 [-bounds, +bounds], 셀 수는 maxDim 셀/축 으로 상한(초과분은 blocked — fail-closed).
 *   - A* 작업용 typed array 스크래치는 grid 에 지연 할당(_g·_parent·_visit·_closed·_f·_heap).
 */
export function buildNavGrid(world, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const nw = normalizeWorld(world);
  const cellSize = clamp(num(o.cellSize, NAV_DEFAULTS.cellSize), NAV_DEFAULTS.minCellSize, NAV_DEFAULTS.maxCellSize);
  const agentRadius = clamp(num(o.agentRadius, NAV_DEFAULTS.agentRadius), 0, NAV_DEFAULTS.maxAgentRadius);
  const pad = optNum(o, 'obstaclePad', NAV_DEFAULTS.obstaclePad, 0, 5);
  const boundsX = clamp(nw.boundsX, NAV_DEFAULTS.minBounds, MAX_COORD);
  const boundsZ = clamp(nw.boundsZ, NAV_DEFAULTS.minBounds, MAX_COORD);
  const maxDim = clamp(Math.floor(num(o.maxDim, NAV_DEFAULTS.maxDim)), 8, NAV_DEFAULTS.maxDimCap);

  const originX = -boundsX;
  const originZ = -boundsZ;
  let cols = Math.max(1, Math.ceil((boundsX * 2) / cellSize));
  let rows = Math.max(1, Math.ceil((boundsZ * 2) / cellSize));
  if (cols > maxDim) cols = maxDim;
  if (rows > maxDim) rows = maxDim;
  const cellCount = cols * rows;
  const blocked = new Uint8Array(cellCount);

  // 경계(반경 여유) 밖은 blocked
  const limX = boundsX - agentRadius - pad;
  const limZ = boundsZ - agentRadius - pad;
  let blockedCount = 0;
  if (limX <= 0 || limZ <= 0) {
    blocked.fill(1);
    blockedCount = cellCount;
  } else {
    for (let iz = 0; iz < rows; iz += 1) {
      const cz = originZ + (iz + 0.5) * cellSize;
      const zOut = Math.abs(cz) > limZ;
      const base = iz * cols;
      for (let ix = 0; ix < cols; ix += 1) {
        if (zOut) { blocked[base + ix] = 1; blockedCount += 1; continue; }
        const cx = originX + (ix + 0.5) * cellSize;
        if (Math.abs(cx) > limX) { blocked[base + ix] = 1; blockedCount += 1; }
      }
    }
    // 원형 장애물: 덮는 셀 범위만 마킹
    for (let i = 0; i < nw.circles.length; i += 1) {
      const c = nw.circles[i];
      const inf = c.r + agentRadius + pad;
      let ix0 = Math.floor((c.x - inf - originX) / cellSize);
      let ix1 = Math.floor((c.x + inf - originX) / cellSize);
      let iz0 = Math.floor((c.z - inf - originZ) / cellSize);
      let iz1 = Math.floor((c.z + inf - originZ) / cellSize);
      if (ix0 < 0) ix0 = 0;
      if (iz0 < 0) iz0 = 0;
      if (ix1 > cols - 1) ix1 = cols - 1;
      if (iz1 > rows - 1) iz1 = rows - 1;
      const inf2 = inf * inf;
      for (let iz = iz0; iz <= iz1; iz += 1) {
        const cz = originZ + (iz + 0.5) * cellSize;
        const dz = cz - c.z;
        const base = iz * cols;
        for (let ix = ix0; ix <= ix1; ix += 1) {
          if (blocked[base + ix]) continue;
          const cx = originX + (ix + 0.5) * cellSize;
          const dx = cx - c.x;
          if (dx * dx + dz * dz < inf2) { blocked[base + ix] = 1; blockedCount += 1; }
        }
      }
    }
    // 박스(AABB/OBB): 최근접점 거리 < agentRadius + pad
    const rr = agentRadius + pad;
    const rr2 = rr * rr;
    for (let i = 0; i < nw.boxes.length; i += 1) {
      const b = nw.boxes[i];
      const rad = len2(b.hx, b.hz) + rr + cellSize; // 보수적 외접 반경
      let ix0 = Math.floor((b.x - rad - originX) / cellSize);
      let ix1 = Math.floor((b.x + rad - originX) / cellSize);
      let iz0 = Math.floor((b.z - rad - originZ) / cellSize);
      let iz1 = Math.floor((b.z + rad - originZ) / cellSize);
      if (ix0 < 0) ix0 = 0;
      if (iz0 < 0) iz0 = 0;
      if (ix1 > cols - 1) ix1 = cols - 1;
      if (iz1 > rows - 1) iz1 = rows - 1;
      for (let iz = iz0; iz <= iz1; iz += 1) {
        const cz = originZ + (iz + 0.5) * cellSize;
        const base = iz * cols;
        for (let ix = ix0; ix <= ix1; ix += 1) {
          if (blocked[base + ix]) continue;
          const cx = originX + (ix + 0.5) * cellSize;
          const wx = cx - b.x;
          const wz = cz - b.z;
          const lx = wx * b.c - wz * b.s;
          const lz = wx * b.s + wz * b.c;
          const clx = lx < -b.hx ? -b.hx : (lx > b.hx ? b.hx : lx);
          const clz = lz < -b.hz ? -b.hz : (lz > b.hz ? b.hz : lz);
          const dx = lx - clx;
          const dz = lz - clz;
          if (dx * dx + dz * dz < rr2 || (Math.abs(lx) <= b.hx && Math.abs(lz) <= b.hz)) {
            blocked[base + ix] = 1;
            blockedCount += 1;
          }
        }
      }
    }
  }

  const grid = {
    isNavGrid: true,
    cellSize,
    cols,
    rows,
    originX,
    originZ,
    boundsX,
    boundsZ,
    agentRadius,
    obstaclePad: pad,
    cellCount,
    walkableCount: cellCount - blockedCount,
    blockedCount,
    blocked,
    circles: nw.circles,
    boxes: nw.boxes,
    colliderCount: nw.colliderCount,
  };
  return grid;
}

/** grid 셀 인덱스(범위 밖 -1). */
export function worldToCell(grid, x, z) {
  if (!isNavGrid(grid) || !isNum(x) || !isNum(z)) return -1;
  const ix = Math.floor((x - grid.originX) / grid.cellSize);
  const iz = Math.floor((z - grid.originZ) / grid.cellSize);
  if (ix < 0 || iz < 0 || ix >= grid.cols || iz >= grid.rows) return -1;
  return iz * grid.cols + ix;
}

/** 셀 중심 좌표(out 재사용 가능). */
export function cellCenter(grid, index, out) {
  const o = out && typeof out === 'object' ? out : {};
  const idx = clamp(Math.floor(num(index, -1)), 0, isNavGrid(grid) ? grid.cols * grid.rows - 1 : 0);
  if (!isNavGrid(grid) || index < 0) { o.x = 0; o.z = 0; return o; }
  const cols = grid.cols;
  const ix = idx % cols;
  const iz = (idx - ix) / cols;
  o.x = grid.originX + (ix + 0.5) * grid.cellSize;
  o.z = grid.originZ + (iz + 0.5) * grid.cellSize;
  return o;
}

/**
 * 점 (x,z) 에 반지름 clearance(+pad) 원을 놓았을 때 경계 안이고 장애물과 겹치지 않으면 true.
 * worldLike: buildNavGrid() 결과 또는 원시 world. clearance 비유한 → 0.5.
 */
export function pointClear(worldLike, x, z, clearance = 0.5, pad = NAV_DEFAULTS.obstaclePad) {
  if (!isNum(x) || !isNum(z)) return false;
  const info = resolveWorldInfo(worldLike);
  const r = clamp(num(clearance, 0.5), 0, 100) + clamp(num(pad, NAV_DEFAULTS.obstaclePad), 0, 5);
  if (Math.abs(x) > info.boundsX - r || Math.abs(z) > info.boundsZ - r) return false;
  const circles = info.circles;
  for (let i = 0; i < circles.length; i += 1) {
    if (pointHitsCircle(circles[i], x, z, r)) return false;
  }
  const boxes = info.boxes;
  for (let i = 0; i < boxes.length; i += 1) {
    if (pointHitsBox(boxes[i], x, z, r)) return false;
  }
  return true;
}

/** 선분 (ax,az)-(bx,bz) 이 원(cx,cz,r) 과 닿는가. */
function segHitsCircle(ax, az, bx, bz, cx, cz, r) {
  const dx = bx - ax;
  const dz = bz - az;
  const fx = ax - cx;
  const fz = az - cz;
  const a = dx * dx + dz * dz;
  if (a < 1e-12) return fx * fx + fz * fz < r * r;
  let t = -(fx * dx + fz * dz) / a;
  t = t < 0 ? 0 : (t > 1 ? 1 : t);
  const px = fx + dx * t;
  const pz = fz + dz * t;
  return px * px + pz * pz < r * r;
}

/** 선분-박스 교차(확장 없음) — 로컬 변환 후 슬랩(Liang–Barsky) 판정. */
function segIntersectsBox(ax, az, bx, bz, b, hx, hz) {
  const c = b.c;
  const s = b.s;
  const wax = ax - b.x;
  const waz = az - b.z;
  const lax = wax * c - waz * s;
  const laz = wax * s + waz * c;
  const wbx = bx - b.x;
  const wbz = bz - b.z;
  const lbx = wbx * c - wbz * s;
  const lbz = wbx * s + wbz * c;
  const dx = lbx - lax;
  const dz = lbz - laz;
  let t0 = 0;
  let t1 = 1;
  if (Math.abs(dx) < 1e-12) {
    if (lax < -hx || lax > hx) return false;
  } else {
    let ta = (-hx - lax) / dx;
    let tb = (hx - lax) / dx;
    if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (t0 > t1) return false;
  }
  if (Math.abs(dz) < 1e-12) {
    if (laz < -hz || laz > hz) return false;
  } else {
    let ta = (-hz - laz) / dz;
    let tb = (hz - laz) / dz;
    if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (t0 > t1) return false;
  }
  return true;
}

/** 점 (px,pz) 에서 박스(OBB)까지의 정확한 제곱 거리(로컬 클램프). 내부면 0. */
function pointBoxDist2(b, px, pz) {
  const wx = px - b.x;
  const wz = pz - b.z;
  const lx = wx * b.c - wz * b.s;
  const lz = wx * b.s + wz * b.c;
  const clx = lx < -b.hx ? -b.hx : (lx > b.hx ? b.hx : lx);
  const clz = lz < -b.hz ? -b.hz : (lz > b.hz ? b.hz : lz);
  const dx = lx - clx;
  const dz = lz - clz;
  return dx * dx + dz * dz;
}

/** 점 (px,pz) 에서 선분 (ax,az)-(bx,bz) 까지의 제곱 거리. */
function pointSegDist2(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const a = dx * dx + dz * dz;
  if (a < 1e-18) {
    const ex = px - ax;
    const ez = pz - az;
    return ex * ex + ez * ez;
  }
  let t = ((px - ax) * dx + (pz - az) * dz) / a;
  t = t < 0 ? 0 : (t > 1 ? 1 : t);
  const qx = ax + dx * t - px;
  const qz = az + dz * t - pz;
  return qx * qx + qz * qz;
}

/**
 * 선분이 OBB 를 pad 만큼 둥글게 부풀린 영역(민코프스키 합 — 둥근 모서리)과 닿는가 — 정확 판정.
 * 선분↔볼록다각형 최소 거리는 (선분 끝점→박스) 또는 (박스 꼭짓점→선분) 중 하나에서 달성된다.
 */
function segHitsBox(ax, az, bx, bz, b, pad) {
  if (segIntersectsBox(ax, az, bx, bz, b, b.hx, b.hz)) return true;
  if (pad <= 0) return false;
  const p2 = pad * pad;
  if (pointBoxDist2(b, ax, az) < p2) return true;
  if (pointBoxDist2(b, bx, bz) < p2) return true;
  const c = b.c;
  const s = b.s;
  const hx = b.hx;
  const hz = b.hz;
  for (let k = 0; k < 4; k += 1) {
    const lx = (k & 1) ? hx : -hx;
    const lz = (k & 2) ? hz : -hz;
    const wx = b.x + lx * c + lz * s;
    const wz = b.z - lx * s + lz * c;
    if (pointSegDist2(wx, wz, ax, az, bx, bz) < p2) return true;
  }
  return false;
}

/**
 * 두 점 사이 직선이 반지름 clearance(+pad) 통로로 막힘 없이 지나가는가(장애물·경계).
 * worldLike: buildNavGrid() 결과 또는 원시 world. opts: { clearance, pad }
 */
function segmentClearWorld(circles, boxes, limX, limZ, ax, az, bx, bz, clr) {
  if (limX < 0 || limZ < 0) return false;
  if (ax > limX || ax < -limX || az > limZ || az < -limZ || bx > limX || bx < -limX || bz > limZ || bz < -limZ) return false;
  const minX = (ax < bx ? ax : bx) - clr;
  const maxX = (ax < bx ? bx : ax) + clr;
  const minZ = (az < bz ? az : bz) - clr;
  const maxZ = (az < bz ? bz : az) + clr;
  for (let i = 0; i < circles.length; i += 1) {
    const c = circles[i];
    const rr = c.r + clr;
    if (c.x + rr < minX || c.x - rr > maxX || c.z + rr < minZ || c.z - rr > maxZ) continue; // 바운딩 프루닝
    if (segHitsCircle(ax, az, bx, bz, c.x, c.z, rr)) return false;
  }
  for (let i = 0; i < boxes.length; i += 1) {
    const b = boxes[i];
    const br = (b.br || len2(b.hx, b.hz)) + clr;
    if (b.x + br < minX || b.x - br > maxX || b.z + br < minZ || b.z - br > maxZ) continue;
    if (segHitsBox(ax, az, bx, bz, b, clr)) return false;
  }
  return true;
}

export function hasLineOfSight(worldLike, ax, az, bx, bz, opts = {}) {
  if (!isNum(ax) || !isNum(az) || !isNum(bx) || !isNum(bz)) return false;
  const o = opts && typeof opts === 'object' ? opts : {};
  const info = resolveWorldInfo(worldLike);
  const baseClear = isNum(o.clearance) ? o.clearance : (isNum(info.agentRadius) ? info.agentRadius : NAV_DEFAULTS.agentRadius);
  const pad = optNum(o, 'pad', NAV_DEFAULTS.losPad, 0, 5);
  const clr = clamp(baseClear, 0, 100) + pad;
  return segmentClearWorld(info.circles, info.boxes, info.boundsX - clr, info.boundsZ - clr, ax, az, bx, bz, clr);
}

/* ── A* 스크래치 · 힙 — 격자 객체는 건드리지 않는다(WeakMap 캐시 · 동결 격자도 안전) ──────── */
const SCRATCH_CACHE = typeof WeakMap === 'function' ? new WeakMap() : null;
function ensureScratch(grid) {
  const n = grid.cellCount;
  let sc = SCRATCH_CACHE ? SCRATCH_CACHE.get(grid) : grid._scratch;
  if (!sc || sc.g.length < n) {
    sc = {
      g: new Float64Array(n),
      f: new Float64Array(n),
      h: new Float64Array(n),
      parent: new Int32Array(n),
      visit: new Int32Array(n),
      closed: new Int32Array(n),
      heap: new Int32Array(Math.max(64, n * 2)),
      stamp: 0,
    };
    if (SCRATCH_CACHE) SCRATCH_CACHE.set(grid, sc);
    else grid._scratch = sc;
  }
  if (sc.heap.length < 64) sc.heap = new Int32Array(Math.max(64, n * 2));
  return sc;
}

// 이웃 순서 고정: N, NE, E, SE, S, SW, W, NW (ix=x, iz=z) — 8방향 A*
const DX8 = new Int8Array([0, 1, 1, 1, 0, -1, -1, -1]);
const DZ8 = new Int8Array([-1, -1, 0, 1, 1, 1, 0, -1]);

/** 최소 힙 삽입 — 비교: f → h → index(결정론 타이브레이크). 새 heapSize 반환. */
function heapPushNode(sc, heapSize, v) {
  let heap = sc.heap;
  if (heapSize >= heap.length) {
    const bigger = new Int32Array(heap.length * 2);
    bigger.set(heap);
    heap = sc.heap = bigger;
  }
  const f = sc.f;
  const h = sc.h;
  let i = heapSize;
  heap[i] = v;
  while (i > 0) {
    const p = (i - 1) >> 1;
    const a = heap[i];
    const b = heap[p];
    const fa = f[a];
    const fb = f[b];
    if (fa > fb || (fa === fb && (h[a] > h[b] || (h[a] === h[b] && a >= b)))) break;
    heap[i] = b;
    heap[p] = a;
    i = p;
  }
  return heapSize + 1;
}

/** 최소 힙 추출 — heapSize 는 현재 크기(호출 전), 반환은 꼭짓점 인덱스. */
function heapPopNode(sc, heapSize) {
  const heap = sc.heap;
  const f = sc.f;
  const h = sc.h;
  const top = heap[0];
  const newSize = heapSize - 1;
  if (newSize > 0) {
    heap[0] = heap[newSize];
    let i = 0;
    for (;;) {
      const l = i * 2 + 1;
      const r = l + 1;
      let m = i;
      if (l < newSize) {
        const a = heap[l];
        const b = heap[m];
        const fa = f[a];
        const fb = f[b];
        if (fa < fb || (fa === fb && (h[a] < h[b] || (h[a] === h[b] && a < b)))) m = l;
      }
      if (r < newSize) {
        const a = heap[r];
        const b = heap[m];
        const fa = f[a];
        const fb = f[b];
        if (fa < fb || (fa === fb && (h[a] < h[b] || (h[a] === h[b] && a < b)))) m = r;
      }
      if (m === i) break;
      const tmp = heap[i];
      heap[i] = heap[m];
      heap[m] = tmp;
      i = m;
    }
  }
  return top;
}

/**
 * 8방향 A* (코너 컷 금지 · octile 휴리스틱 · 결정론 타이브레이크 f→h→index).
 * 반환 { ok, reason, path:[{x,z}...](출발점 제외 · LOS 스무딩 완료), expanded, maxExpanded,
 *        rawPoints, smoothed, length, goalX, goalZ, snappedStart, snappedGoal, complete }
 * reason: 'ok' | 'invalid-grid' | 'invalid-input' | 'out-of-bounds' | 'start-blocked' | 'goal-blocked' |
 *         'unreachable' | 'budget' | 'path-too-long'
 * opts: { maxExpanded(2500), snapCells(4), clearance(agentRadius), pad }
 * 막힌 경로·예산 소진은 fail-closed(ok:false, path:[]) — 호출자는 이동을 멈춘다.
 */
export function findPath(grid, start, goal, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const result = {
    ok: false, reason: 'invalid-grid', path: [], expanded: 0, maxExpanded: 0,
    rawPoints: 0, smoothed: 0, length: 0, goalX: 0, goalZ: 0,
    snappedStart: false, snappedGoal: false, complete: false,
  };
  if (!isNavGrid(grid)) return result;
  const maxExpanded = clamp(Math.floor(num(o.maxExpanded, NAV_DEFAULTS.maxExpanded)), NAV_DEFAULTS.minExpanded, NAV_DEFAULTS.maxExpandedCap);
  result.maxExpanded = maxExpanded;
  const sxRaw = start && typeof start === 'object' ? start.x : start;
  const szRaw = start && typeof start === 'object' ? start.z : undefined;
  const gxRaw = goal && typeof goal === 'object' ? goal.x : goal;
  const gzRaw = goal && typeof goal === 'object' ? goal.z : undefined;
  if (!isNum(sxRaw) || !isNum(szRaw) || !isNum(gxRaw) || !isNum(gzRaw)) { result.reason = 'invalid-input'; return result; }
  const sx = safeCoord(sxRaw);
  const sz = safeCoord(szRaw);
  const gx = safeCoord(gxRaw);
  const gz = safeCoord(gzRaw);
  const snapCells = clamp(Math.floor(num(o.snapCells, NAV_DEFAULTS.snapCells)), 1, NAV_DEFAULTS.maxSnapCells);
  const snapWorld = snapCells * grid.cellSize;
  if (Math.abs(sx) > grid.boundsX + snapWorld || Math.abs(sz) > grid.boundsZ + snapWorld
    || Math.abs(gx) > grid.boundsX + snapWorld || Math.abs(gz) > grid.boundsZ + snapWorld) {
    result.reason = 'out-of-bounds';
    return result;
  }
  const startSnap = nearestWalkableCell(grid, sx, sz, snapCells);
  if (startSnap.cell < 0) { result.reason = 'start-blocked'; return result; }
  const goalSnap = nearestWalkableCell(grid, gx, gz, snapCells);
  if (goalSnap.cell < 0) { result.reason = 'goal-blocked'; return result; }
  result.snappedStart = startSnap.cell !== startSnap.rawCell;
  result.snappedGoal = goalSnap.cell !== goalSnap.rawCell;

  const clearanceBase = isNum(o.clearance) ? o.clearance : grid.agentRadius;
  const pad = optNum(o, 'pad', NAV_DEFAULTS.losPad, 0, 5);

  const goalPoint = { x: gx, z: gz };
  const goalClear = pointClear(grid, gx, gz, clearanceBase, pad);
  const gc = cellCenter(grid, goalSnap.cell, {});
  const goalTarget = goalClear ? goalPoint : { x: gc.x, z: gc.z };
  result.goalX = goalTarget.x;
  result.goalZ = goalTarget.z;

  const direct = len2(goalTarget.x - sx, goalTarget.z - sz);
  if (startSnap.cell === goalSnap.cell) {
    if (!hasLineOfSight(grid, sx, sz, goalTarget.x, goalTarget.z, { clearance: clearanceBase, pad })) {
      result.reason = 'unreachable';
      return result;
    }
    result.ok = true;
    result.reason = 'ok';
    result.complete = true;
    result.path = direct < 1e-9 ? [] : [{ x: goalTarget.x, z: goalTarget.z }];
    result.smoothed = result.path.length;
    result.rawPoints = 2;
    result.length = direct;
    return result;
  }

  const scratch = ensureScratch(grid);
  if (scratch.stamp >= 0x7ffffff0) {
    scratch.visit.fill(0);
    scratch.closed.fill(0);
    scratch.stamp = 0;
  }
  const stamp = scratch.stamp + 1;
  scratch.stamp = stamp;
  const cols = grid.cols;
  const rows = grid.rows;
  const blocked = grid.blocked;
  const gScore = scratch.g;
  const fScore = scratch.f;
  const hScore = scratch.h;
  const parent = scratch.parent;
  const visit = scratch.visit;
  const closed = scratch.closed;
  let heap = scratch.heap;
  let heapSize = 0;
  const gix = goalSnap.cell % cols;
  const giz = (goalSnap.cell - gix) / cols;
  const OCT = SQRT2 - 1;

  const startCell = startSnap.cell;
  const goalCell = goalSnap.cell;
  gScore[startCell] = 0;
  {
    const six = startCell % cols;
    const siz = (startCell - six) / cols;
    const hdx = six > gix ? six - gix : gix - six;
    const hdz = siz > giz ? siz - giz : giz - siz;
    const hmn = hdx < hdz ? hdx : hdz;
    hScore[startCell] = (hdx > hdz ? hdx : hdz) + OCT * hmn;
  }
  fScore[startCell] = hScore[startCell];
  parent[startCell] = -1;
  visit[startCell] = stamp;
  heapSize = heapPushNode(scratch, heapSize, startCell);

  let expanded = 0;
  let found = false;
  let budgetHit = false;
  while (heapSize > 0) {
    if (expanded >= maxExpanded) { budgetHit = true; break; }
    const cur = heapPopNode(scratch, heapSize);
    heapSize -= 1;
    if (closed[cur] === stamp) continue;
    closed[cur] = stamp;
    expanded += 1;
    if (cur === goalCell) { found = true; break; }
    const cx = cur % cols;
    const cz = (cur - cx) / cols;
    const cg = gScore[cur];
    for (let d = 0; d < 8; d += 1) {
      const nx = cx + DX8[d];
      const nz = cz + DZ8[d];
      if (nx < 0 || nz < 0 || nx >= cols || nz >= rows) continue;
      const ni = nz * cols + nx;
      if (blocked[ni]) continue;
      if (d & 1) {
        // 대각선은 양쪽 직교 셀이 모두 비어 있을 때만(코너 컷 금지)
        if (blocked[cz * cols + nx] || blocked[nz * cols + cx]) continue;
      }
      if (closed[ni] === stamp) continue;
      const step = (d & 1) ? SQRT2 : 1;
      const ng = cg + step;
      if (visit[ni] !== stamp || ng < gScore[ni] - 1e-12) {
        gScore[ni] = ng;
        const hdx = nx > gix ? nx - gix : gix - nx;
        const hdz = nz > giz ? nz - giz : giz - nz;
        const hmn = hdx < hdz ? hdx : hdz;
        const hv = (hdx > hdz ? hdx : hdz) + OCT * hmn;
        hScore[ni] = hv;
        fScore[ni] = ng + hv;
        parent[ni] = cur;
        visit[ni] = stamp;
        heapSize = heapPushNode(scratch, heapSize, ni);
      }
    }
  }
  result.expanded = expanded;
  if (!found) {
    result.reason = budgetHit ? 'budget' : 'unreachable';
    return result;
  }

  // 셀 경로 복원(goal → start) 후 뒤집기
  const maxCells = clamp(Math.floor(num(o.maxPathCells, NAV_DEFAULTS.maxPathCells)), 8, 100000);
  const cells = [];
  let cur = goalCell;
  let guard = 0;
  while (cur !== -1 && guard <= maxCells) {
    cells.push(cur);
    if (cur === startCell) break;
    cur = parent[cur];
    guard += 1;
  }
  if (cells[cells.length - 1] !== startCell) {
    result.reason = 'path-too-long';
    return result;
  }
  cells.reverse();

  // 점 열: [정확한 출발점, ...셀 중심..., 목표점]
  const pts = [{ x: sx, z: sz }];
  const tmp = { x: 0, z: 0 };
  for (let i = 1; i < cells.length; i += 1) {
    cellCenter(grid, cells[i], tmp);
    const prev = pts[pts.length - 1];
    if (len2(tmp.x - prev.x, tmp.z - prev.z) > 1e-9) pts.push({ x: tmp.x, z: tmp.z });
  }
  const lastPt = pts[pts.length - 1];
  if (len2(goalTarget.x - lastPt.x, goalTarget.z - lastPt.z) > 1e-9) pts.push({ x: goalTarget.x, z: goalTarget.z });
  else if (pts.length > 1) { lastPt.x = goalTarget.x; lastPt.z = goalTarget.z; }
  result.rawPoints = pts.length;

  // String-pulling: 현재 점에서 보이는 가장 먼 점으로 건너뛰기
  const out = [];
  const clr = clamp(clearanceBase, 0, 100) + pad;
  const limX = grid.boundsX - clr;
  const limZ = grid.boundsZ - clr;
  const gCircles = grid.circles;
  const gBoxes = grid.boxes;
  let ci = 0;
  let total = 0;
  while (ci < pts.length - 1) {
    let far = -1;
    for (let j = pts.length - 1; j > ci; j -= 1) {
      if (segmentClearWorld(gCircles, gBoxes, limX, limZ, pts[ci].x, pts[ci].z, pts[j].x, pts[j].z, clr)) { far = j; break; }
    }
    if (far < 0) { result.reason = 'unreachable'; return result; }
    total += len2(pts[far].x - pts[ci].x, pts[far].z - pts[ci].z);
    out.push({ x: pts[far].x, z: pts[far].z });
    ci = far;
  }
  result.ok = true;
  result.reason = 'ok';
  result.complete = true;
  result.path = out;
  result.smoothed = out.length;
  result.length = total;
  return result;
}

/** 셀 중심 최근접 walkable 셀(링 탐색, 결정론 타이브레이크: 거리 → 셀 인덱스). */
function nearestWalkableCell(grid, x, z, maxR) {
  const cols = grid.cols;
  const rows = grid.rows;
  const cs = grid.cellSize;
  let ix = Math.floor((x - grid.originX) / cs);
  let iz = Math.floor((z - grid.originZ) / cs);
  const rawClampedX = ix < 0 ? 0 : (ix > cols - 1 ? cols - 1 : ix);
  const rawClampedZ = iz < 0 ? 0 : (iz > rows - 1 ? rows - 1 : iz);
  const rawCell = rawClampedZ * cols + rawClampedX;
  ix = rawClampedX;
  iz = rawClampedZ;
  if (!grid.blocked[iz * cols + ix]) return { cell: rawCell, rawCell };
  let best = -1;
  let bestD2 = Infinity;
  for (let r = 1; r <= maxR; r += 1) {
    for (let dz = -r; dz <= r; dz += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if ((dx === -r || dx === r) ? false : (dz !== -r && dz !== r)) continue; // 링 둘레만
        const jx = ix + dx;
        const jz = iz + dz;
        if (jx < 0 || jz < 0 || jx >= cols || jz >= rows) continue;
        const idx = jz * cols + jx;
        if (grid.blocked[idx]) continue;
        const cx = grid.originX + (jx + 0.5) * cs;
        const cz = grid.originZ + (jz + 0.5) * cs;
        const d2 = (cx - x) * (cx - x) + (cz - z) * (cz - z);
        if (d2 < bestD2 - 1e-12 || (Math.abs(d2 - bestD2) <= 1e-12 && (best < 0 || idx < best))) {
          bestD2 = d2;
          best = idx;
        }
      }
    }
    if (best >= 0) return { cell: best, rawCell };
  }
  return { cell: -1, rawCell };
}

/* ════════════════════════════════════════════════════════════════════════════
   2. 포위 슬롯 배정 — assignSurroundSlots
   ════════════════════════════════════════════════════════════════════════════ */
/** 역할 링 후보: 기본 ring → +step/-step 교대(밴드 min..max 안). */
function ringCandidates(ring, min, max, step) {
  const out = [];
  const push = (v) => {
    if (v < min - 1e-9 || v > max + 1e-9) return;
    const val = clamp(v, min, max);
    for (let i = 0; i < out.length; i += 1) if (Math.abs(out[i] - val) < 1e-9) return;
    out.push(val);
  };
  push(ring);
  for (let k = 1; k <= 64; k += 1) {
    const hi = ring + k * step;
    const lo = ring - k * step;
    push(hi);
    push(lo);
    if (hi > max + 1e-9 && lo < min - 1e-9) break;
  }
  push(max);
  push(min);
  return out;
}

/**
 * 영웅 주위 원형 포위 슬롯을 역할별로 겹침 없이 배정한다.
 * hero    : { x, z }
 * enemies : [{ id?, x?, z?, role? }]  (role: melee | ranged | charger | boss, 별칭 허용)
 * world   : buildNavGrid() 결과 또는 원시 world(null → 10×10 빈 아레나)
 * opts    : { angularStep(7.5°), ringStep(0.15), slotGap(0.12), obstaclePad(0.05), boundsPad(0.05), heroRadius(0.45) }
 * 반환 : { heroX, heroZ, slots:[{ index, id, role, assigned, x, z, angle, ring, radius }...],
 *          assignedCount, unassignedCount, unassigned:[indices], excludedByObstacle, totalCandidates }
 *   - 슬롯 좌표 = hero + (sin θ, cos θ) × ring (물리 yaw 규약과 동일한 θ).
 *   - 장애물/경계 안쪽 후보는 자동 제외, 기존 슬롯과 (반지름 합 + slotGap) 미만이면 거부.
 *   - 자리가 없으면 assigned:false(겹치는 슬롯을 억지로 만들지 않음 — fail-closed).
 *   - 입력 enemies 순서를 유지한 slots[i] 반환. 배정 순서는 영웅에 가까운 순(동률 → 입력 인덱스).
 */
export function assignSurroundSlots(hero, enemies, world = null, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const hsrc = hero && typeof hero === 'object' ? hero : {};
  const hx = safeCoord(hsrc.x);
  const hz = safeCoord(hsrc.z);
  const info = resolveWorldInfo(world);
  const boundsX = info.boundsX;
  const boundsZ = info.boundsZ;
  const angularStep = clamp(num(o.angularStep, SLOT_DEFAULTS.angularStep), Math.PI / 90, Math.PI / 4);
  const ringStep = optNum(o, 'ringStep', SLOT_DEFAULTS.ringStep, 0.01, 1);
  const slotGap = optNum(o, 'slotGap', SLOT_DEFAULTS.slotGap, 0, 2);
  const obsPad = optNum(o, 'obstaclePad', SLOT_DEFAULTS.obstaclePad, 0, 2);
  const boundsPad = optNum(o, 'boundsPad', SLOT_DEFAULTS.boundsPad, 0, 2);
  const list = Array.isArray(enemies) ? enemies : [];
  const n = list.length;
  const slots = new Array(n);
  const unassigned = [];
  const assigned = [];
  const aX = new Float64Array(n); // 배정된 슬롯 병렬 배열(겹침 검사 핫루프)
  const aZ = new Float64Array(n);
  const aR = new Float64Array(n);
  const aRing = new Float64Array(n);
  let assignedN = 0;
  const circles = info.circles;
  const boxes = info.boxes;
  // 히어로 주변(max 링 + 반지름 + pad) 밖 장애물은 후보 판정에서 제외 — 60m 맵에서도 실제 검사 대상은 몇 개뿐
  const reach = MAX_ROLE_RING + MAX_ROLE_RADIUS + obsPad + 0.01;
  const nearCircles = [];
  for (let ci = 0; ci < circles.length; ci += 1) {
    const c = circles[ci];
    if (len2(c.x - hx, c.z - hz) <= reach + c.r) nearCircles.push(c);
  }
  const nearBoxes = [];
  for (let bi = 0; bi < boxes.length; bi += 1) {
    const b = boxes[bi];
    if (len2(b.x - hx, b.z - hz) <= reach + (b.br || len2(b.hx, b.hz))) nearBoxes.push(b);
  }
  const radiiByRole = {
    melee: ringCandidates(ROLE_SPECS.melee.ring, ROLE_SPECS.melee.min, ROLE_SPECS.melee.max, ringStep),
    ranged: ringCandidates(ROLE_SPECS.ranged.ring, ROLE_SPECS.ranged.min, ROLE_SPECS.ranged.max, ringStep),
    charger: ringCandidates(ROLE_SPECS.charger.ring, ROLE_SPECS.charger.min, ROLE_SPECS.charger.max, ringStep),
    boss: ringCandidates(ROLE_SPECS.boss.ring, ROLE_SPECS.boss.min, ROLE_SPECS.boss.max, ringStep),
  };

  /* 1) 역할별 균등 목표 각도 — 같은 역할끼리 원을 n 등분해 겹침을 원천 차단(장애물·타 역할은 후보 탐색으로 회피). */
  const targetAngle = new Array(n);
  for (let i = 0; i < n; i += 1) targetAngle[i] = 0;
  const prefOf = new Array(n);
  const groups = { melee: [], ranged: [], charger: [], boss: [] };
  for (let i = 0; i < n; i += 1) {
    const e = list[i] && typeof list[i] === 'object' ? list[i] : {};
    const ex = e.x === undefined ? hx : safeCoord(e.x);
    const ez = e.z === undefined ? hz : safeCoord(e.z);
    prefOf[i] = wrapAngle(Math.atan2(ex - hx, ez - hz));
    groups[normalizeRole(e.role)].push(i);
  }
  for (let r = 0; r < ROLE_KEYS.length; r += 1) {
    const g = groups[ROLE_KEYS[r]];
    const cnt = g.length;
    if (!cnt) continue;
    const sorted = g.slice().sort((a, b) => (prefOf[a] - prefOf[b]) || (a - b));
    const step = TAU / cnt;
    let sumS = 0;
    let sumC = 0;
    for (let j = 0; j < cnt; j += 1) {
      const d = prefOf[sorted[j]] - j * step;
      sumS += Math.sin(d);
      sumC += Math.cos(d);
    }
    const base = (sumS * sumS + sumC * sumC > 1e-12) ? Math.atan2(sumS, sumC) : prefOf[sorted[0]];
    for (let j = 0; j < cnt; j += 1) targetAngle[sorted[j]] = wrapAngle(base + j * step);
  }

  /* 2) 배정 순서: 안쪽 링 먼저(melee → boss → charger → ranged), 동률은 입력 인덱스. */
  const ROLE_ORDER = { melee: 0, boss: 1, charger: 2, ranged: 3 };
  const roleOf = new Array(n);
  for (let i = 0; i < n; i += 1) roleOf[i] = normalizeRole(list[i] && typeof list[i] === 'object' ? list[i].role : null);
  const order = [];
  for (let i = 0; i < n; i += 1) order.push(i);
  order.sort((a, b) => (ROLE_ORDER[roleOf[a]] - ROLE_ORDER[roleOf[b]]) || (a - b));

  let excludedByObstacle = 0;
  let totalCandidates = 0;
  const maxK = Math.ceil(Math.PI / angularStep);
  const stepC = Math.cos(angularStep);
  const stepS = Math.sin(angularStep);
  const nC = nearCircles.length;
  const nB = nearBoxes.length;

  for (let oi = 0; oi < order.length; oi += 1) {
    const i = order[oi];
    const e = list[i] && typeof list[i] === 'object' ? list[i] : {};
    const role = roleOf[i];
    const spec = ROLE_SPECS[role];
    const radii = radiiByRole[role];
    const target = targetAngle[i];
    const rr = spec.radius + obsPad;
    const limX = boundsX - spec.radius - boundsPad;
    const limZ = boundsZ - spec.radius - boundsPad;
    let foundX = 0;
    let foundZ = 0;
    let foundAng = 0;
    let foundR = 0;
    let foundOk = false;
    // 목표 각도에서 가까운 순(±k·angularStep — 회전 점화식으로 sin/cos 재계산 없음) · 같은 k 면 기본 링에서 가까운 반지름 순
    let sP = Math.sin(target);
    let cP = Math.cos(target);
    let sM = sP;
    let cM = cP;
    for (let k = 0; k <= maxK && !foundOk; k += 1) {
      if (k > 0) {
        const nsP = sP * stepC + cP * stepS;
        const ncP = cP * stepC - sP * stepS;
        sP = nsP;
        cP = ncP;
        const nsM = sM * stepC - cM * stepS;
        const ncM = cM * stepC + sM * stepS;
        sM = nsM;
        cM = ncM;
      }
      for (let side = 0; side < (k === 0 ? 1 : 2) && !foundOk; side += 1) {
        const sa = side === 0 ? sP : sM;
        const ca = side === 0 ? cP : cM;
        for (let ri = 0; ri < radii.length; ri += 1) {
          const R = radii[ri];
          const x = hx + sa * R;
          const z = hz + ca * R;
          totalCandidates += 1;
          // 경계
          if (x > limX || x < -limX || z > limZ || z < -limZ) {
            excludedByObstacle += 1;
            continue;
          }
          // 장애물(원·OBB — 히어로 주변만)
          let hit = false;
          for (let ci = 0; ci < nC; ci += 1) {
            const c = nearCircles[ci];
            const dx = x - c.x;
            const dz = z - c.z;
            const m = c.r + rr;
            if (dx * dx + dz * dz < m * m) { hit = true; break; }
          }
          if (!hit) {
            for (let bi = 0; bi < nB; bi += 1) {
              if (pointHitsBox(nearBoxes[bi], x, z, rr)) { hit = true; break; }
            }
          }
          if (hit) { excludedByObstacle += 1; continue; }
          // 기존 슬롯과 겹침 — 링 반지름 차이가 합 반지름+간격보다 크면 먼저 건너뜀(대부분 O(1) 컷)
          let overlap = false;
          const baseMin = spec.radius + slotGap;
          for (let a = 0; a < assignedN; a += 1) {
            const dr = R - aRing[a];
            const maxD = baseMin + aR[a];
            if (dr > maxD || dr < -maxD) continue;
            const dx = x - aX[a];
            const dz = z - aZ[a];
            if (dx * dx + dz * dz < maxD * maxD) { overlap = true; break; }
          }
          if (overlap) continue;
          foundX = x;
          foundZ = z;
          foundAng = Math.atan2(sa, ca);
          foundR = R;
          foundOk = true;
          break;
        }
      }
    }
    if (foundOk) {
      assigned.push({ x: foundX, z: foundZ, r: spec.radius });
      aX[assignedN] = foundX;
      aZ[assignedN] = foundZ;
      aR[assignedN] = spec.radius;
      aRing[assignedN] = foundR;
      assignedN += 1;
      slots[i] = {
        index: i,
        id: e.id === undefined ? i : e.id,
        role,
        assigned: true,
        x: foundX,
        z: foundZ,
        angle: foundAng,
        ring: foundR,
        radius: spec.radius,
      };
    } else {
      unassigned.push(i);
      slots[i] = {
        index: i,
        id: e.id === undefined ? i : e.id,
        role,
        assigned: false,
        x: hx,
        z: hz,
        angle: 0,
        ring: 0,
        radius: spec.radius,
      };
    }
  }
  unassigned.sort((a, b) => a - b);

  return {
    heroX: hx,
    heroZ: hz,
    slots,
    assignedCount: assigned.length,
    unassignedCount: unassigned.length,
    unassigned,
    excludedByObstacle,
    totalCandidates,
  };
}

/* ════════════════════════════════════════════════════════════════════════════
   3. 군중 회피 + 스티어링 + 어그로 상태 머신 — computeSeparation · stepEnemySteering
   ════════════════════════════════════════════════════════════════════════════ */
/**
 * 이웃 적들과 최소 간격(personal = (r_self + r_nb) × scale + margin)을 유지하는 부드러운 분리 벡터.
 * self      : { x, z, radius?, id? }
 * neighbors : [{ x, z, radius?, id? }]  (self/같은 id/selfIndex 는 건너뜀)
 * opts      : { range(2.2), scale(1.35), margin(0.1), strength(3.2), maxSpeed(2.6), selfId, selfIndex, selfRef, defaultRadius(0.45) }
 * 반환      : { x, z, count, strength, nearest, maxOverlap } — 벡터 크기는 0 에서 연속 증가해 maxSpeed 이하로 클램프.
 *   거리 0(완전 겹침)은 결정론적 (1,0) 방향으로 밀어낸다(NaN 없음).
 */
export function computeSeparation(self, neighbors, opts = EMPTY_OPTS, out = null) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const res = out && typeof out === 'object' ? out : {};
  const ssrc = self && typeof self === 'object' ? self : {};
  const sx = safeCoord(ssrc.x);
  const sz = safeCoord(ssrc.z);
  const sr = clamp(num(ssrc.radius, SEP_DEFAULTS.defaultRadius), 0, 5);
  const range = optNum(o, 'range', SEP_DEFAULTS.range, 0.05, 20);
  const scale = optNum(o, 'scale', SEP_DEFAULTS.scale, 0, 4);
  const margin = optNum(o, 'margin', SEP_DEFAULTS.margin, 0, 5);
  const strength = optNum(o, 'strength', SEP_DEFAULTS.strength, 0, 30);
  const maxSpeed = optNum(o, 'maxSpeed', SEP_DEFAULTS.maxSpeed, 0, 50);
  const selfId = o.selfId;
  const selfIndex = isNum(o.selfIndex) ? Math.floor(o.selfIndex) : -1;
  const selfRef = o.selfRef && typeof o.selfRef === 'object' ? o.selfRef : null;
  const list = Array.isArray(neighbors) ? neighbors : EMPTY_LIST;
  const defR = optNum(o, 'defaultRadius', SEP_DEFAULTS.defaultRadius, 0, 5);
  const hasSelfId = selfId !== undefined && selfId !== null;
  let px = 0;
  let pz = 0;
  let count = 0;
  let nearest = Infinity;
  let maxOverlap = 0;
  const range2 = range * range;
  const nList = list.length;
  for (let i = 0; i < nList; i += 1) {
    const nb = list[i];
    if (nb === null || typeof nb !== 'object') continue;
    if (nb === self || nb === selfRef) continue;
    if (i === selfIndex) continue;
    const nbx = nb.x;
    const nbz = nb.z;
    if (typeof nbx !== 'number' || typeof nbz !== 'number') continue;
    if (hasSelfId && nb.id === selfId) continue;
    if (!(nbx === nbx && nbz === nbz) || nbx === Infinity || nbx === -Infinity || nbz === Infinity || nbz === -Infinity) continue;
    let nr = nb.radius;
    if (typeof nr !== 'number' || !(nr >= 0)) nr = defR;
    else if (nr > 5) nr = 5;
    const dx = sx - nbx;
    const dz = sz - nbz;
    const d2 = dx * dx + dz * dz;
    if (d2 > range2) continue;
    const d = Math.sqrt(d2);
    const personal = (sr + nr) * scale + margin;
    if (personal <= 1e-9 || d >= personal) continue;
    if (d < nearest) nearest = d;
    const overlap = personal - d;
    if (overlap > maxOverlap) maxOverlap = overlap;
    let ux;
    let uz;
    if (d > 1e-6) { ux = dx / d; uz = dz / d; } else { ux = 1; uz = 0; }
    const w = overlap / personal; // 0..1 — 간격 경계에서 0으로 연속
    px += ux * w;
    pz += uz * w;
    count += 1;
  }
  if (count > 0) {
    const mag = len2(px, pz);
    if (mag > 1 && mag > 1e-12) { px /= mag; pz /= mag; } // 합성 벡터 크기 상한 1
    px *= strength;
    pz *= strength;
  }
  let sp = len2(px, pz);
  if (sp > maxSpeed && sp > 1e-12) { px = (px / sp) * maxSpeed; pz = (pz / sp) * maxSpeed; sp = maxSpeed; }
  if (!isNum(px) || !isNum(pz) || !isNum(sp)) { px = 0; pz = 0; sp = 0; }
  res.x = px;
  res.z = pz;
  res.count = count;
  res.strength = sp;
  res.nearest = isFinite(nearest) ? nearest : -1;
  res.maxOverlap = maxOverlap;
  return res;
}

const EMPTY_OPTS = Object.freeze({});
const EMPTY_LIST = Object.freeze([]);

/** stepEnemySteering 옵션을 한 번에 정리(기본값 공유 객체는 미리 계산된 동결 객체 재사용 — 매 호출 27회 클램프 제거). */
const AI_RESOLVED_DEFAULTS = Object.freeze({
  maxDt: AI_DEFAULTS.maxDt,
  aggroRange: AI_DEFAULTS.aggroRange,
  deaggroRange: AI_DEFAULTS.deaggroRange,
  leashRange: AI_DEFAULTS.leashRange,
  leashArrive: AI_DEFAULTS.leashArrive,
  homeReturnDist: AI_DEFAULTS.homeReturnDist,
  engageHysteresis: AI_DEFAULTS.engageHysteresis,
  slotReach: AI_DEFAULTS.slotReach,
  slotRelease: AI_DEFAULTS.slotRelease,
  retreatHp: AI_DEFAULTS.retreatHp,
  retreatRecoverHp: AI_DEFAULTS.retreatRecoverHp,
  retreatDist: AI_DEFAULTS.retreatDist,
  kiteDist: AI_DEFAULTS.kiteDist,
  rangedMinDist: AI_DEFAULTS.rangedMinDist,
  kiteHysteresis: AI_DEFAULTS.kiteHysteresis,
  sepRange: AI_DEFAULTS.sepRange,
  sepStrength: AI_DEFAULTS.sepStrength,
  sepMax: AI_DEFAULTS.sepMax,
  engageSepScale: AI_DEFAULTS.engageSepScale,
  repathInterval: AI_DEFAULTS.repathInterval,
  repathMove: AI_DEFAULTS.repathMove,
  waypointReach: AI_DEFAULTS.waypointReach,
  defaultRadius: AI_DEFAULTS.defaultRadius,
});
function resolveAiOptions(o) {
  if (o === EMPTY_OPTS) return AI_RESOLVED_DEFAULTS;
  const retreatHp = optNum(o, 'retreatHp', AI_DEFAULTS.retreatHp, 0, 1);
  return {
    maxDt: optNum(o, 'maxDt', AI_DEFAULTS.maxDt, 0.0001, 0.25),
    aggroRange: optNum(o, 'aggroRange', AI_DEFAULTS.aggroRange, 0, 1000),
    deaggroRange: optNum(o, 'deaggroRange', AI_DEFAULTS.deaggroRange, 0.1, 1000),
    leashRange: optNum(o, 'leashRange', AI_DEFAULTS.leashRange, 0.1, 1000),
    leashArrive: optNum(o, 'leashArrive', AI_DEFAULTS.leashArrive, 0, 10),
    homeReturnDist: optNum(o, 'homeReturnDist', AI_DEFAULTS.homeReturnDist, 0, 50),
    engageHysteresis: optNum(o, 'engageHysteresis', AI_DEFAULTS.engageHysteresis, 0, 10),
    slotReach: optNum(o, 'slotReach', AI_DEFAULTS.slotReach, 0.05, 10),
    slotRelease: optNum(o, 'slotRelease', AI_DEFAULTS.slotRelease, 0.05, 20),
    retreatHp,
    retreatRecoverHp: optNum(o, 'retreatRecoverHp', AI_DEFAULTS.retreatRecoverHp, retreatHp, 1),
    retreatDist: optNum(o, 'retreatDist', AI_DEFAULTS.retreatDist, 0.1, 100),
    kiteDist: optNum(o, 'kiteDist', AI_DEFAULTS.kiteDist, 0.1, 100),
    rangedMinDist: optNum(o, 'rangedMinDist', AI_DEFAULTS.rangedMinDist, 0, 100),
    kiteHysteresis: optNum(o, 'kiteHysteresis', AI_DEFAULTS.kiteHysteresis, 0, 10),
    sepRange: optNum(o, 'sepRange', AI_DEFAULTS.sepRange, 0.05, 50),
    sepStrength: optNum(o, 'sepStrength', AI_DEFAULTS.sepStrength, 0, 30),
    sepMax: optNum(o, 'sepMax', AI_DEFAULTS.sepMax, 0, 30),
    engageSepScale: optNum(o, 'engageSepScale', AI_DEFAULTS.engageSepScale, 0, 1),
    repathInterval: optNum(o, 'repathInterval', AI_DEFAULTS.repathInterval, 0.01, 30),
    repathMove: optNum(o, 'repathMove', AI_DEFAULTS.repathMove, 0.05, 50),
    waypointReach: optNum(o, 'waypointReach', AI_DEFAULTS.waypointReach, 0.01, 5),
    defaultRadius: optNum(o, 'defaultRadius', AI_DEFAULTS.defaultRadius, 0, 5),
  };
}

/* 핫패스 스크래치 — 동기 호출 전용(재진입 없음 · 할당 0) */
const SELF_SCRATCH = { x: 0, z: 0, radius: 0, id: undefined };
const SEP_SCRATCH = { x: 0, z: 0, count: 0, strength: 0, nearest: -1, maxOverlap: 0 };
const SEP_OPTS_SCRATCH = { selfId: undefined, selfRef: null, range: 0, strength: 0, maxSpeed: 0 };

/**
 * 적 1마리 AI 1스텝(입력 불변 · 새 상태 반환 · 결정론).
 * enemy : { id?, x, z, yaw?, radius?, role?, homeX?, homeZ?, hp?, maxHp?, alive?, aiState?, aiTime?,
 *           path?, pathIndex?, repathT?, pathTargetX?, pathTargetZ?, ...사용자 필드 유지 }
 * ctx   : { hero?:{x,z,alive?}, slot?:{x,z}|null, neighbors?:[{id?,x,z,radius?}], grid?:navGrid,
 *           budget?:{left} (선택 — 호출자가 매 프레임 리셋하는 프레임당 A* 예산 토큰, 동결이면 무시) }
 * dt    : 초(0..maxDt 클램프)
 * opts  : AI_DEFAULTS 항목 + { engageDist, maxSpeed, sepRange, sepStrength, sepMax, repathInterval, repathMove,
 *           waypointReach, maxExpanded, snapCells }
 * 반환  : enemy 필드 유지 + {
 *   aiState: 'idle'|'chase'|'engage'|'retreat'|'leash', aiTime,
 *   aggro, role, maxSpeed,
 *   targetKind: 'none'|'slot'|'hero'|'home'|'retreat', targetX, targetZ,
 *   hasSlot, slotX, slotZ, distHero(-1 = 영웅 없음), distHome, distSlot,
 *   desiredVx, desiredVz, desiredSpeed,       ← 물리 stepCharacterMotion 의 cmd {vx,vz} 로 바로 전달
 *   faceYaw,                                  ← cmd.faceYaw 로 전달(회전은 물리 slerpYaw)
 *   separationX, separationZ, separationCount,
 *   pathBlocked, pathExpanded, path:[{x,z}]|null, pathIndex, repathT, pathTargetX, pathTargetZ,
 *   waypointX, waypointZ, dead }
 * 상태 머신:
 *   idle (영웅 ≤ aggroRange → chase) → chase (슬롯/교전거리 도달 → engage) → engage (정지·분리만)
 *   저체력(hp ≤ retreatHp) 또는 원거리 피격거리(rangedMinDist) → retreat
 *   홈에서 leashRange 밖 · 영웅이 deaggroRange 밖 · 영웅 사망 → leash (홈 복귀 → idle)
 * 막힌 경로(fail-closed)는 desiredVx/Vz = 0 — 벽을 향해 파고들지 않는다.
 */
export function stepEnemySteering(enemy, ctx = {}, dt = 1 / 60, opts = EMPTY_OPTS) {
  const o = opts && typeof opts === 'object' ? opts : EMPTY_OPTS;
  const ro = resolveAiOptions(o);
  const e = enemy && typeof enemy === 'object' ? enemy : {};
  const c = ctx && typeof ctx === 'object' ? ctx : {};
  const maxDt = ro.maxDt;
  const d = isNum(dt) ? clamp(dt, 0, maxDt) : 0;

  const x = safeCoord(e.x);
  const z = safeCoord(e.z);
  const homeX = isNum(e.homeX) ? safeCoord(e.homeX) : x;
  const homeZ = isNum(e.homeZ) ? safeCoord(e.homeZ) : z;
  const role = normalizeRole(e.role);
  const spec = ROLE_SPECS[role];
  const radius = isNum(e.radius) ? clamp(e.radius, 0, 5) : ro.defaultRadius;
  const maxSpeed = o === EMPTY_OPTS
    ? clamp(isNum(e.maxSpeed) ? e.maxSpeed : spec.speed, 0, 30)
    : optNum(o, 'maxSpeed', isNum(e.maxSpeed) ? e.maxSpeed : spec.speed, 0, 30);
  const engageDist = optNum(o, 'engageDist', spec.engageDist, 0.1, 100);

  const aggroRange = ro.aggroRange;
  const deaggroRange = ro.deaggroRange;
  const leashRange = ro.leashRange;
  const leashArrive = ro.leashArrive;
  const homeReturnDist = ro.homeReturnDist;
  const engageHysteresis = ro.engageHysteresis;
  const slotReach = ro.slotReach;
  const slotRelease = ro.slotRelease;
  const retreatHp = ro.retreatHp;
  const retreatRecoverHp = ro.retreatRecoverHp;
  const retreatDist = ro.retreatDist;
  const kiteDist = ro.kiteDist;
  const rangedMinDist = ro.rangedMinDist;
  const kiteHysteresis = ro.kiteHysteresis;
  const sepRange = ro.sepRange;
  const sepStrength = ro.sepStrength;
  const sepMax = ro.sepMax;
  const engageSepScale = ro.engageSepScale;
  const repathInterval = ro.repathInterval;
  const repathMove = ro.repathMove;
  const waypointReach = ro.waypointReach;

  const state0 = normalizeState(e.aiState);
  const aiTime0 = Math.max(0, num(e.aiTime, 0));

  // 영웅
  const h = c.hero && typeof c.hero === 'object' ? c.hero : null;
  const hasHero = !!h && isNum(h.x) && isNum(h.z) && h.alive !== false;
  const heroX = hasHero ? safeCoord(h.x) : x;
  const heroZ = hasHero ? safeCoord(h.z) : z;
  const distHeroRaw = hasHero ? len2(heroX - x, heroZ - z) : 1e9;

  // 슬롯
  const s = c.slot && typeof c.slot === 'object' && isNum(c.slot.x) && isNum(c.slot.z) && c.slot.assigned !== false ? c.slot : null;
  const hasSlot = !!s;
  const slotX = hasSlot ? safeCoord(s.x) : x;
  const slotZ = hasSlot ? safeCoord(s.z) : z;
  const distSlot = hasSlot ? len2(slotX - x, slotZ - z) : 1e9;

  const distHome = len2(homeX - x, homeZ - z);
  const hpRatio = isNum(e.hp) && isNum(e.maxHp) && e.maxHp > 0 ? clamp(e.hp / e.maxHp, 0, 1) : 1;
  const dead = e.alive === false || (isNum(e.hp) && isNum(e.maxHp) && e.maxHp > 0 && e.hp <= 0);

  if (dead) {
    return withSourceFields({
      x,
      z,
      aiState: state0,
      aiTime: aiTime0,
      aggro: false,
      role,
      maxSpeed,
      targetKind: 'none',
      targetX: x,
      targetZ: z,
      hasSlot,
      slotX,
      slotZ,
      distHero: hasHero ? distHeroRaw : -1,
      distHome,
      distSlot: hasSlot ? distSlot : -1,
      desiredVx: 0,
      desiredVz: 0,
      desiredSpeed: 0,
      faceYaw: isNum(e.yaw) ? wrapAngle(e.yaw) : 0,
      separationX: 0,
      separationZ: 0,
      separationCount: 0,
      pathBlocked: false,
      pathExpanded: 0,
      path: null,
      pathIndex: 0,
      repathT: 0,
      pathTargetX: x,
      pathTargetZ: z,
      waypointX: x,
      waypointZ: z,
      dead: true,
    }, e);
  }

  /* ── 어그로 상태 머신 ── */
  const hpLowNow = hpRatio <= retreatHp;
  const kiteNow = (st) => role === 'ranged' && (st === 'retreat' ? distHeroRaw < rangedMinDist + kiteHysteresis : distHeroRaw < rangedMinDist);
  const inLeashBounds = distHome <= leashRange && distHeroRaw <= deaggroRange;

  let state = state0;
  if (state0 === 'leash') {
    state = distHome <= leashArrive ? 'idle' : 'leash';
  } else if (state0 === 'idle') {
    if (hasHero && distHeroRaw <= aggroRange && distHome <= leashRange) state = 'chase';
  } else if (!hasHero || !inLeashBounds) {
    state = 'leash';
  } else if (state0 === 'chase') {
    if (hpLowNow) state = 'retreat';
    else if (kiteNow('chase')) state = 'retreat';
    else if (hasSlot ? distSlot <= slotReach : distHeroRaw <= engageDist) state = 'engage';
  } else if (state0 === 'engage') {
    if (hpLowNow) state = 'retreat';
    else if (kiteNow('engage')) state = 'retreat';
    else if ((hasSlot ? (distSlot > slotRelease && distHeroRaw > engageDist + engageHysteresis) : distHeroRaw > engageDist + engageHysteresis)) state = 'chase';
  } else { // state0 === 'retreat'
    const stillLow = hpRatio < retreatRecoverHp;
    const stillKite = kiteNow('retreat');
    if (stillLow || stillKite) state = 'retreat';
    else state = 'chase';
  }
  const aiTime = state === state0 ? aiTime0 + d : 0;

  /* ── 상태별 목표 ── */
  let targetKind = 'none';
  let targetX = x;
  let targetZ = z;
  let wantMove = false;
  let speedFactor = 1;
  const grid = isNavGrid(c.grid) ? c.grid : null;

  if (state === 'idle') {
    if (distHome > homeReturnDist) {
      targetKind = 'home';
      targetX = homeX;
      targetZ = homeZ;
      wantMove = true;
      speedFactor = 0.65;
    }
  } else if (state === 'leash') {
    targetKind = 'home';
    targetX = homeX;
    targetZ = homeZ;
    wantMove = distHome > leashArrive * 0.5;
  } else if (state === 'chase') {
    if (hasSlot) { targetKind = 'slot'; targetX = slotX; targetZ = slotZ; } else { targetKind = 'hero'; targetX = heroX; targetZ = heroZ; }
    wantMove = true;
  } else if (state === 'engage') {
    targetKind = 'none';
    wantMove = false;
  } else if (state === 'retreat') {
    const lowActive = hpRatio < retreatRecoverHp && hpRatio <= retreatHp;
    const kd = lowActive ? retreatDist : kiteDist;
    const ax = x - heroX;
    const az = z - heroZ;
    const dh = len2(ax, az);
    let ux;
    let uz;
    if (dh > 1e-6) { ux = ax / dh; uz = az / dh; } else {
      const hdx = homeX - x;
      const hdz = homeZ - z;
      const hl = len2(hdx, hdz);
      if (hl > 1e-6) { ux = hdx / hl; uz = hdz / hl; } else { ux = 1; uz = 0; }
    }
    let rtx = heroX + ux * kd;
    let rtz = heroZ + uz * kd;
    const bx = grid ? grid.boundsX : (c.world && c.world.bounds ? num(c.world.bounds.x, 10) : null);
    const bz = grid ? grid.boundsZ : (c.world && c.world.bounds ? num(c.world.bounds.z, 10) : null);
    if (isNum(bx) && isNum(bz)) {
      const lx = Math.max(0, bx - radius);
      const lz = Math.max(0, bz - radius);
      rtx = clamp(rtx, -lx, lx);
      rtz = clamp(rtz, -lz, lz);
    }
    targetKind = 'retreat';
    targetX = safeCoord(rtx);
    targetZ = safeCoord(rtz);
    wantMove = dh < kd - 0.25;
    speedFactor = lowActive ? 1.0 : 0.9;
  }

  /* ── 경로 탐색/추적 (재탐색 스로틀 · 선택적 프레임 예산) ── */
  let dirX = 0;
  let dirZ = 0;
  let pathBlocked = e.pathBlocked === true; // 막힘 상태 유지(재탐색 간격 동안 fail-closed 정지)
  let path = Array.isArray(e.path) ? e.path : null;
  let pathIndex = clamp(Math.floor(num(e.pathIndex, 0)), 0, 1e7);
  let pathT = Math.max(0, num(e.repathT, 0) - d);
  let pathTargetX = isNum(e.pathTargetX) ? e.pathTargetX : x;
  let pathTargetZ = isNum(e.pathTargetZ) ? e.pathTargetZ : z;
  let pathExpanded = 0;

  if (wantMove) {
    if (grid) {
      const staleTarget = len2(targetX - pathTargetX, targetZ - pathTargetZ) > repathMove;
      // 재탐색 조건: 목표가 움직였거나 · 갱신 주기(pathT)가 됐거나 · 경로가 소진/없을 때(pathT 경과 후에만 재시도)
      let need = staleTarget || pathT <= 0;
      if (need) {
        let budgetOk = true;
        const budget = c.budget;
        if (budget && typeof budget === 'object' && isNum(budget.left)) {
          if (budget.left <= 0) budgetOk = false;
          else if (!Object.isFrozen(budget)) budget.left -= 1;
        }
        if (budgetOk) {
          const res = findPath(grid, { x, z }, { x: targetX, z: targetZ }, {
            maxExpanded: optNum(o, 'maxExpanded', NAV_DEFAULTS.maxExpanded, NAV_DEFAULTS.minExpanded, NAV_DEFAULTS.maxExpandedCap),
            snapCells: optNum(o, 'snapCells', NAV_DEFAULTS.snapCells, 1, NAV_DEFAULTS.maxSnapCells),
            clearance: radius,
          });
          pathExpanded = res.expanded;
          pathTargetX = targetX;
          pathTargetZ = targetZ;
          pathT = repathInterval;
          if (res.ok && res.path.length > 0) {
            path = res.path;
            pathIndex = 0;
            pathBlocked = false;
          } else if (res.ok) {
            path = null;
            pathBlocked = false;
          } else {
            path = null;
            pathBlocked = true; // fail-closed
          }
        } else {
          pathT = 0; // 예산 소진 — 다음 프레임 재시도(가진 경로는 계속 추적)
        }
      }
      let wp = null;
      if (path && pathIndex < path.length) {
        let guard = 0;
        while (pathIndex < path.length - 1 && guard < 8) {
          const q = path[pathIndex];
          if (q && isNum(q.x) && isNum(q.z) && len2(q.x - x, q.z - z) <= waypointReach) { pathIndex += 1; guard += 1; } else break;
        }
        wp = path[pathIndex];
      }
      if (pathBlocked) {
        dirX = 0;
        dirZ = 0;
      } else if (wp && isNum(wp.x) && isNum(wp.z)) {
        const dxw = wp.x - x;
        const dzw = wp.z - z;
        const dw = len2(dxw, dzw);
        if (dw > 1e-6) { dirX = dxw / dw; dirZ = dzw / dw; }
      } else {
        const dxg = targetX - x;
        const dzg = targetZ - z;
        const dg = len2(dxg, dzg);
        if (dg > 1e-6) {
          if (hasLineOfSight(grid, x, z, targetX, targetZ, { clearance: radius })) { dirX = dxg / dg; dirZ = dzg / dg; }
          else pathBlocked = true;
        }
      }
    } else {
      const dxg = targetX - x;
      const dzg = targetZ - z;
      const dg = len2(dxg, dzg);
      if (dg > 1e-6) { dirX = dxg / dg; dirZ = dzg / dg; }
    }
  }
  if (!wantMove) pathBlocked = false;
  if (!isNum(dirX) || !isNum(dirZ)) { dirX = 0; dirZ = 0; }

  /* ── 분리 벡터 + 목표 방향 합성 ── */
  SELF_SCRATCH.x = x;
  SELF_SCRATCH.z = z;
  SELF_SCRATCH.radius = radius;
  SELF_SCRATCH.id = e.id;
  SEP_OPTS_SCRATCH.selfId = e.id;
  SEP_OPTS_SCRATCH.selfRef = enemy;
  SEP_OPTS_SCRATCH.range = sepRange;
  SEP_OPTS_SCRATCH.strength = sepStrength;
  SEP_OPTS_SCRATCH.maxSpeed = sepMax;
  const sep = computeSeparation(SELF_SCRATCH, c.neighbors, SEP_OPTS_SCRATCH, SEP_SCRATCH);
  const sepScale = pathBlocked ? 0 : state === 'engage' ? engageSepScale : (state === 'idle' ? 0.35 : 1);
  const moveSpeed = wantMove && !pathBlocked ? maxSpeed * speedFactor : 0;
  let dvx = dirX * moveSpeed + sep.x * sepScale;
  let dvz = dirZ * moveSpeed + sep.z * sepScale;
  let sp = len2(dvx, dvz);
  if (sp > maxSpeed && sp > 1e-12) { dvx = (dvx / sp) * maxSpeed; dvz = (dvz / sp) * maxSpeed; sp = maxSpeed; }
  if (!isNum(dvx) || !isNum(dvz) || !isNum(sp)) { dvx = 0; dvz = 0; sp = 0; }
  if (sp < 1e-6) { dvx = 0; dvz = 0; sp = 0; }

  /* ── 바라보기 ── */
  let faceYaw;
  if (state === 'engage' || (state === 'retreat' && role === 'ranged' && hasHero)) {
    faceYaw = hasHero ? Math.atan2(heroX - x, heroZ - z) : (isNum(e.yaw) ? wrapAngle(e.yaw) : 0);
  } else if (sp > 0.05) {
    faceYaw = Math.atan2(dvx, dvz);
  } else {
    faceYaw = isNum(e.yaw) ? wrapAngle(e.yaw) : 0;
  }
  if (!isNum(faceYaw)) faceYaw = 0;

  let waypointX = x;
  let waypointZ = z;
  if (path && pathIndex < path.length && path[pathIndex] && isNum(path[pathIndex].x)) {
    waypointX = path[pathIndex].x;
    waypointZ = path[pathIndex].z;
  }

  return withSourceFields({
    x,
    z,
    aiState: state,
    aiTime,
    aggro: state === 'chase' || state === 'engage' || state === 'retreat',
    role,
    maxSpeed,
    targetKind,
    targetX: targetKind === 'none' ? x : targetX,
    targetZ: targetKind === 'none' ? z : targetZ,
    hasSlot,
    slotX,
    slotZ,
    distHero: hasHero ? distHeroRaw : -1,
    distHome,
    distSlot: hasSlot ? distSlot : -1,
    desiredVx: dvx,
    desiredVz: dvz,
    desiredSpeed: sp,
    faceYaw,
    separationX: sep.x,
    separationZ: sep.z,
    separationCount: sep.count,
    pathBlocked,
    pathExpanded,
    path: path || null,
    pathIndex,
    repathT: pathT,
    pathTargetX,
    pathTargetZ,
    waypointX,
    waypointZ,
    dead: false,
  }, e);
}
