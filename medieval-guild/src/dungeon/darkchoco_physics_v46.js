// darkchoco_physics_v46.js — 《다크 솔트》 다크초코 3D 엔진 v4.6 「자체 경량 물리 모듈」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 박지훈 님 지시: "경량 물리엔진도 다크엔진에 붙여" · "캐릭 이동도 스무스하게 했으면"
//  + 클로드 설계 노하우(darksalt-physics.js) 비교·흡수:
//    · 고정 타임스텝 스파이크 방어 createFixedStepRunner(STEP 1/60 · MAX_FRAME 0.05 · MAX_STEPS 3) + alpha 보간 + resetClock
//    · 이동 후 깊이 밀어내기(depenetration, pen + 0.001) 슬라이딩 · 법선 속도만 제거(vn < 0) ·
//      r*0.5 초과 이동 서브스텝 · 회전 건물 박스(OBB) 로컬 변환 · 코너 2~4회 반복 · 보정 이동 속도로 yaw 보정
//    · CSR 4m 정적 그리드 브로드페이즈(원/회전 박스 내부 탈출 포함)
//    · 전리품 바운스 SoA 풀(Float32Array + sleep: |vy| < 1.5 정지 시 연산 제외) + spin + find + writeLootInstances(InstancedMesh)
//    · 5노드 Float32Array Verlet 망토 리본(createCapeVerlet/stepCapeVerlet) + verts 정점쌍 + createCapeMesh/updateCapeMesh(THREE 주입)
//      — 거리 제약은 클로드 원본처럼 부모·자식 50:50 분배(운동량 보존), damping 은 60Hz 스텝 기준으로 시간 정규화
//
// 외부 라이브러리·import 없음 · Math.random 없음 · 결정론(시간은 인자로만 전달).
// 입력 객체는 절대 수정하지 않고 항상 새 상태 객체를 반환한다(fail-closed: NaN/Infinity/문자열 → 유한 기본값).
// 좌표 규약: XZ 평면(쿼터뷰 지면), Y는 위쪽(드롭 포물선·망토 전용).
// 요(heading) yaw = atan2(dx, dz) — 정면 벡터 (sin yaw, cos yaw). three.js rotation.y 규약과 동일.
//
//  1. stepCharacterMotion(state, cmd, dt, opts) + slerpYaw
//       목표 속도 벡터를 향한 지수 가속 / 마찰 감속 + 해석적 위치 적분(프레임률 무관) +
//       최단 각도 slerpYaw 회전 보간 → 뚝뚝 끊기는 이동·회전 제거. 반환 상태에 fromX/fromZ(이동 전 좌표) 기록.
//  2. buildStaticGrid(world) + resolveSlideCollision(state, world, opts)
//       CSR 4m 정적 그리드 브로드페이즈 + 원형({x,z,r}) · AABB · 회전 박스 OBB({x,z,hx,hz,rot}, rot=three.js Y회전)
//       · 아레나 경계에 대해 깊이 pen + 0.001 밀어내기(반발 없음) + 법선 속도 성분만 제거(vn < 0).
//       state.fromX/fromZ + opts.dt 가 있으면 swept-circle CCD(세그먼트 최초 접촉 t∈[0,1] · 끝점 t=1 포함)
//       + 잔여 변위 슬라이드로 얇은 벽 고속 관통을 막는다(Dot REVIEW 반례).
//       충돌 시 실제 이동량/dt 로 보정한 속도와 그 방향으로 yaw 를 맞춰 벽 떨림을 없앤다.
//  3. applyImpulse(state, dirX, dirZ, impulse, opts) · stepBodyImpulse(state, dt, world, opts)
//       질량 반비례 넉백(Δv = impulse / mass) + 지수 감쇠 + 장애물 반발/정지(restitution).
//       r*0.5 초과 이동과 원형·박스 장애물을 스치는 짧은 경로는 swept-circle CCD + 감쇠 시각 분할(충돌 시각 τ 에서 반사 후 잔여 시간 계속).
//       질량 프리셋: 일반 해골 1.0 · 영웅 1.3 · 중갑 정예 2.5 · 보스 6.0.
//  4. createDropArc(origin, opts) · stepDropArc(state, dt, opts) · createDropPool(capacity, opts) · writeLootInstances(pool, mesh, scale)
//       전리품/은화가 솟아올라 중력 g 낙하 → 바닥(y=0)에서 2~3회 탄성 반발 후 안착(충돌 시각 이차방정식 해).
//       풀은 SoA Float32Array + sleep(|vy| < 1.5) 처리로 정지 항목을 루프에서 제외(GC-free). writeLootInstances 는
//       THREE.InstancedMesh.instanceMatrix.array 에 Y회전·스케일·위치를 직접 기록.
//  5. stepPendulumSway(state, dt, input, opts) · createCapeVerlet(anchor, opts) · stepCapeVerlet(cape, dt, anchor, motion)
//       이동 속도 + 바람 파동에 반응하는 2차 감쇠 스프링(k, damping) 스웨이 각도 + 5노드 Float32Array Verlet 리본.
//       createCapeMesh(THREE, cape, material) / updateCapeMesh(mesh) 로 THREE BufferGeometry 정점을 복사 없이 공유.
//  6. createFixedStepRunner(opts) · interpolateCharacterState(prev, curr, alpha, out)
//       고정 타임스텝 어큐뮬레이터(스파이크 방어 · resetClock) + 렌더 alpha 보간.
//
// 검증: qa/test_darkchoco_physics_v46.js (Node 단위) · qa/bench_darkchoco_physics_v46.js (실측 벤치) ·
//       qa/smoke_darkchoco_physics_v46.py + qa/physics_v46_preview.html (Playwright 1컷)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_physics_v46';
export const MODULE_VERSION = '46.0.0';
export const TAU = Math.PI * 2;
export const MAX_COORD = 1e6;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v, d = 0) => (isNum(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const safeCoord = (v) => clamp(num(v, 0), -MAX_COORD, MAX_COORD);
const safeVel = (v) => clamp(num(v, 0), -1e4, 1e4);

function optNum(opts, key, def, lo, hi) {
  const v = opts && typeof opts === 'object' && isNum(opts[key]) ? opts[key] : def;
  return clamp(v, lo, hi);
}

/* ════════════════════════════════════════════════════════════════════════════
   공개 규격 — 질량 프리셋 · 기본 파라미터 · 상수
   ════════════════════════════════════════════════════════════════════════════ */
export const MASS_PRESETS = Object.freeze({
  skeleton: 1.0, // 일반 해골
  hero: 1.3,     // 영웅
  elite: 2.5,    // 중갑 정예
  boss: 6.0,     // 보스
});
export const MASS_PRESET_KEYS = Object.freeze(['skeleton', 'hero', 'elite', 'boss']);
export const DEFAULT_MASS = 1.0;

export const MOTION_DEFAULTS = Object.freeze({
  accel: 12, decel: 18, turnRate: 16, maxSpeed: 12, maxDt: 0.1,
  stopEpsilon: 0.01, radius: 0.45, maxRate: 200,
});

export const SLIDE_DEFAULTS = Object.freeze({
  iterations: 4, maxIterations: 8, radius: 0.45, restitution: 0, tangentFriction: 1,
  maxRadius: 50, defaultBounds: 10, minBounds: 0.1,
  maxSubsteps: 16, faceMinSpeed: 0.05,
});

export const DEPENETRATION_SKIN = 0.001; // 깊이 밀어내기 여유(pen + 0.001)
export const SUBSTEP_FACTOR = 0.5;       // r * 0.5 초과 이동 시 CCD 대상( 짧은 경로도 스침 시 CCD 검사 )
export const GRID_CELL_SIZE = 4;         // CSR 정적 그리드 셀 크기(m)

export const IMPULSE_DEFAULTS = Object.freeze({
  damping: 6.5, restitution: 0.32, restSpeed: 0.03, maxDt: 0.1, radius: 0.45,
  minMass: 0.1, maxMass: 50, maxSpeed: 60, maxImpulse: 1000, iterations: 4,
  tangentFriction: 1, maxDamping: 120, maxRestitution: 0.95,
});

export const DROP_DEFAULTS = Object.freeze({
  gravity: 22, restitution: 0.5, maxBounces: 3, stopVy: 0.6, groundFriction: 0.62,
  ground: 0, spawnY: 0.9, spawnVy: 4.4, maxDt: 0.1, maxBouncesCap: 12, maxSpeed: 1000,
});

export const DROP_POOL_DEFAULTS = Object.freeze({
  capacity: 64, gravity: 22, restitution: 0.5, maxBounces: 3, sleepVy: 1.5,
  groundFriction: 0.62, ground: 0, spawnY: 0.9, spawnVy: 4.4, maxDt: 0.1,
});
export const DROP_FLAG_ACTIVE = 1;
export const DROP_FLAG_SLEEP = 2;
export const DROP_FLAG_REST = 4;

export const SWAY_DEFAULTS = Object.freeze({
  k: 42, damping: 6, dragGain: 0.14, windGain: 0.32, windFreq: 0.45, windPhase: 0,
  windBias: 0.62, windAmp: 0.38, maxAngle: 1.1, maxOmega: 40, maxDt: 0.25,
  maxSubstep: 1 / 240, angleCeiling: Math.PI,
});

export const CAPE_NODES = 5;
export const CAPE_DEFAULTS = Object.freeze({
  nodes: CAPE_NODES, segLen: 0.22, damping: 0.9, gravity: 14, iterations: 3, ground: 0,
  windScale: 1.4, dragScale: 1.6, windFreq: 0.45, windPhase: 0, windBias: 0.62, windAmp: 0.38,
  maxDt: 0.05, maxSubstep: 1 / 60, maxDisp: 0.5, backSlope: 0.12,
  widthRoot: 0.28, widthTip: 0.5, flutter: 0.35, // flutter: 측면 미세 펄럭임 가속도 계수(m/s², 노드 i 배)
});

export const FIXED_STEP = Object.freeze({ STEP: 1 / 60, MAX_FRAME: 0.05, MAX_STEPS: 3 });

/* ════════════════════════════════════════════════════════════════════════════
   각도 유틸 + 고정 타임스텝 어큐뮬레이터 + 렌더 alpha 보간
   ════════════════════════════════════════════════════════════════════════════ */
/** 각도를 (-π, π] 로 감는다. 비유한 입력은 0. */
export function wrapAngle(angle) {
  if (!isNum(angle)) return 0;
  let r = angle % TAU;
  if (r > Math.PI) r -= TAU;
  else if (r <= -Math.PI) r += TAU;
  return r;
}

/**
 * 최단 각도 방향으로 yaw 를 보간한다(±π 경계에서 먼 쪽으로 돌지 않음).
 * fromYaw/toYaw 비유한 → 유한 기본값, alpha 비유한 → 0(회전 없음), alpha 는 0..1 클램프.
 */
export function slerpYaw(fromYaw, toYaw, alpha) {
  const from = isNum(fromYaw) ? fromYaw : 0;
  const to = isNum(toYaw) ? toYaw : from;
  const t = clamp(num(alpha, 0), 0, 1);
  const diff = wrapAngle(to - from);
  return wrapAngle(from + diff * t);
}

/**
 * 고정 타임스텝 어큐뮬레이터 — 프레임 스파이크 방어.
 * STEP = 1/60 · MAX_FRAME = 0.05(한 프레임에 받는 최대 실경과) · MAX_STEPS = 3(최대 시뮬 스텝).
 * advance(rawDt, stepFn) 는 반환값이 아니라 runner 자신을 돌려준다(GC-free).
 *   runner.lastSteps · runner.alpha(0..1 보간 계수) · runner.accumulator · runner.droppedTime
 * 초과 프레임 시간은 droppedTime 에 누적하고 버린다(스파이럴 방지).
 */
export function createFixedStepRunner(opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const step = clamp(num(o.step, FIXED_STEP.STEP), 1 / 240, 0.1);
  const maxFrame = clamp(num(o.maxFrame, FIXED_STEP.MAX_FRAME), step, 1);
  const maxSteps = clamp(Math.floor(num(o.maxSteps, FIXED_STEP.MAX_STEPS)), 1, 10);
  const runner = {
    STEP: step,
    MAX_FRAME: maxFrame,
    MAX_STEPS: maxSteps,
    accumulator: 0,
    alpha: 0,
    lastDt: 0,
    lastSteps: 0,
    droppedTime: 0,
    tick: 0,
    advance(rawDt, stepFn) {
      let dt = isNum(rawDt) ? rawDt : 0;
      if (dt < 0) dt = 0;
      if (dt > maxFrame) {
        runner.droppedTime += dt - maxFrame;
        dt = maxFrame;
      }
      runner.lastDt = dt;
      runner.accumulator += dt;
      let steps = 0;
      const fn = typeof stepFn === 'function' ? stepFn : null;
      while (runner.accumulator + 1e-12 >= step && steps < maxSteps) {
        if (fn) fn(step, steps);
        runner.accumulator -= step;
        if (runner.accumulator < 0) runner.accumulator = 0;
        runner.tick += 1;
        steps += 1;
      }
      if (runner.accumulator + 1e-12 >= step) {
        const drop = runner.accumulator - (runner.accumulator % step);
        runner.droppedTime += drop;
        runner.accumulator -= drop;
      }
      runner.lastSteps = steps;
      runner.alpha = clamp(runner.accumulator / step, 0, 1);
      return runner;
    },
    reset() {
      runner.accumulator = 0;
      runner.alpha = 0;
      runner.lastDt = 0;
      runner.lastSteps = 0;
      runner.droppedTime = 0;
      runner.tick = 0;
      return runner;
    },
    /** visibilitychange / 로딩 직후 호출 — 다음 advance 의 첫 dt 가 0 이 되도록 시계를 되감는다(클로드 resetClock 흡수). */
    resetClock() {
      return runner.reset();
    },
  };
  return runner;
}

/**
 * 렌더용 상태 보간(고정 스텝 prev → curr, alpha 0..1). out 객체를 재사용하면 할당 없음.
 * 위치 x/z/vx/vz/speed 선형, yaw 는 최단 각도 slerpYaw. prev/curr 비유한 값은 0 으로.
 */
export function interpolateCharacterState(prev, curr, alpha, out) {
  const p = prev && typeof prev === 'object' ? prev : {};
  const c = curr && typeof curr === 'object' ? curr : {};
  const t = clamp(num(alpha, 0), 0, 1);
  const o = out && typeof out === 'object' ? out : {};
  const px = safeCoord(p.x), pz = safeCoord(p.z);
  const cx = safeCoord(c.x), cz = safeCoord(c.z);
  const pvx = safeVel(p.vx), pvz = safeVel(p.vz);
  const cvx = safeVel(c.vx), cvz = safeVel(c.vz);
  o.x = px + (cx - px) * t;
  o.z = pz + (cz - pz) * t;
  o.vx = pvx + (cvx - pvx) * t;
  o.vz = pvz + (cvz - pvz) * t;
  o.speed = Math.hypot(o.vx, o.vz);
  const pyaw = isNum(p.yaw) ? p.yaw : (isNum(c.yaw) ? c.yaw : 0);
  const cyaw = isNum(c.yaw) ? c.yaw : pyaw;
  o.yaw = slerpYaw(pyaw, cyaw, t);
  o.alpha = t;
  return o;
}

/* ════════════════════════════════════════════════════════════════════════════
   1. 부드러운 이동 관성 + 회전 보간 — stepCharacterMotion
   ════════════════════════════════════════════════════════════════════════════ */
/**
 * 캐릭터 1프레임 진행(입력 불변, 새 상태 반환).
 * state: { x, z, vx, vz, yaw, radius? }
 * cmd  : { dirX, dirZ, speed } | { vx, vz } (목표 속도 직접) | { faceYaw } (바라볼 방향 강제)
 * opts : { accel, decel, turnRate, maxSpeed, maxDt, stopEpsilon, radius }
 * 반환 : { x, z, vx, vz, yaw, radius, speed, targetSpeed, moving, turnDelta, fromX, fromZ }
 *   fromX/fromZ 는 이동 전 좌표 — resolveSlideCollision(state, world, { dt }) 에 그대로 넘기면
 *   서브스텝 슬라이딩 + 보정 이동 속도/yaw 가 자동 적용된다.
 */
export function stepCharacterMotion(state, cmd, dt, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const src = state && typeof state === 'object' ? state : {};
  const accel = optNum(o, 'accel', MOTION_DEFAULTS.accel, 0, MOTION_DEFAULTS.maxRate);
  const decel = optNum(o, 'decel', MOTION_DEFAULTS.decel, 0, MOTION_DEFAULTS.maxRate);
  const turnRate = optNum(o, 'turnRate', MOTION_DEFAULTS.turnRate, 0, MOTION_DEFAULTS.maxRate);
  const maxSpeed = optNum(o, 'maxSpeed', MOTION_DEFAULTS.maxSpeed, 0, 100);
  const maxDt = optNum(o, 'maxDt', MOTION_DEFAULTS.maxDt, 0.0001, 0.25);
  const stopEps = optNum(o, 'stopEpsilon', MOTION_DEFAULTS.stopEpsilon, 1e-6, 1);
  const radiusSrc = isNum(src.radius) ? src.radius : MOTION_DEFAULTS.radius;
  const radius = optNum(o, 'radius', radiusSrc, 0, SLIDE_DEFAULTS.maxRadius);

  const x0 = safeCoord(src.x);
  const z0 = safeCoord(src.z);
  const vx0 = safeVel(src.vx);
  const vz0 = safeVel(src.vz);
  const yaw0 = isNum(src.yaw) ? wrapAngle(src.yaw) : 0;
  const d = isNum(dt) ? clamp(dt, 0, maxDt) : 0;

  /* ── 목표 속도 벡터 ── */
  const c = cmd && typeof cmd === 'object' ? cmd : {};
  let tvx = 0;
  let tvz = 0;
  if (isNum(c.vx) || isNum(c.vz)) {
    tvx = clamp(num(c.vx), -maxSpeed, maxSpeed);
    tvz = clamp(num(c.vz), -maxSpeed, maxSpeed);
    const tsp = Math.hypot(tvx, tvz);
    if (tsp > maxSpeed && tsp > 1e-12) { tvx = (tvx / tsp) * maxSpeed; tvz = (tvz / tsp) * maxSpeed; }
  } else {
    const dx = isNum(c.dirX) ? c.dirX : 0;
    const dz = isNum(c.dirZ) ? c.dirZ : 0;
    const len = Math.hypot(dx, dz);
    const sp = clamp(num(c.speed), 0, maxSpeed);
    if (len > 1e-9 && sp > 0) { tvx = (dx / len) * sp; tvz = (dz / len) * sp; }
  }
  const targetSpeed = Math.hypot(tvx, tvz);

  /* ── 회전: 최단 각도 slerpYaw(목표 방향이 있을 때만, 정지 시 현재 yaw 유지) ── */
  let desiredYaw = yaw0;
  if (isNum(c.faceYaw)) desiredYaw = wrapAngle(c.faceYaw);
  else if (targetSpeed > stopEps) desiredYaw = Math.atan2(tvx, tvz);
  const yawAlpha = d > 0 ? 1 - Math.exp(-turnRate * d) : 0;
  const yaw = slerpYaw(yaw0, desiredYaw, yawAlpha);

  /* ── 속도·위치: 정확한 지수 보간 + 해석적 적분(프레임률 무관) ── */
  const curSpeed = Math.hypot(vx0, vz0);
  let vx = vx0;
  let vz = vz0;
  let x = x0;
  let z = z0;
  if (d > 0) {
    if (targetSpeed > stopEps) {
      const rate = curSpeed > targetSpeed ? decel : accel; // 초과 속도는 감속(마찰), 그 외 가속
      const decay = Math.exp(-rate * d);
      const integ = rate > 1e-9 ? -Math.expm1(-rate * d) / rate : d;
      x = safeCoord(x0 + tvx * d + (vx0 - tvx) * integ);
      z = safeCoord(z0 + tvz * d + (vz0 - tvz) * integ);
      vx = tvx + (vx0 - tvx) * decay;
      vz = tvz + (vz0 - tvz) * decay;
    } else if (curSpeed > stopEps) {
      const decay = Math.exp(-decel * d);
      const integ = decel > 1e-9 ? -Math.expm1(-decel * d) / decel : d;
      x = safeCoord(x0 + vx0 * integ);
      z = safeCoord(z0 + vz0 * integ);
      vx = vx0 * decay;
      vz = vz0 * decay;
    } else {
      vx = 0;
      vz = 0;
    }
  }
  if (targetSpeed <= stopEps && Math.hypot(vx, vz) <= stopEps) { vx = 0; vz = 0; }
  vx = safeVel(vx);
  vz = safeVel(vz);
  const speed = Math.hypot(vx, vz);

  return {
    ...src,
    x: safeCoord(x),
    z: safeCoord(z),
    vx,
    vz,
    yaw,
    radius,
    speed,
    targetSpeed,
    moving: speed > stopEps,
    turnDelta: wrapAngle(yaw - yaw0),
    fromX: x0,
    fromZ: z0,
  };
}

/* ════════════════════════════════════════════════════════════════════════════
   2. CSR 4m 정적 그리드 + 원/AABB/OBB 슬라이딩 — buildStaticGrid · resolveSlideCollision
   ════════════════════════════════════════════════════════════════════════════ */
/** 월드를 정규화: bounds / circles[{x,z,r}] / boxes[{x,z,hx,hz,c,s,rot}](AABB→rot 0). 비유한 항목은 버린다. */
function normalizeWorld(world) {
  const w = world && typeof world === 'object' ? world : {};
  const b = w.bounds && typeof w.bounds === 'object' ? w.bounds : {};
  const bounds = {
    x: clamp(num(b.x, SLIDE_DEFAULTS.defaultBounds), SLIDE_DEFAULTS.minBounds, MAX_COORD),
    z: clamp(num(b.z, SLIDE_DEFAULTS.defaultBounds), SLIDE_DEFAULTS.minBounds, MAX_COORD),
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
    boxes.push({ x: cx, z: cz, hx, hz, c: Math.cos(rot), s: Math.sin(rot), rot });
  }
  return { bounds, circles, boxes, colliderCount: circles.length + boxes.length };
}

/**
 * CSR 4m 정적 그리드 브로드페이즈를 만든다(월드 객체당 1회 빌드 후 내부 WeakMap 캐시).
 * world 는 정적(불변)으로 재사용해야 한다 — 바꾸려면 새 객체를 만들어 넘긴다.
 * data(Float64Array stride 7): [type, x, z, a, b, c, s]
 *   type 0 원: a = 반지름 · type 1 박스(AABB/OBB): a = hx, b = hz, c = cos(rot), s = sin(rot)
 * 반환: { cellSize, cols, rows, originX, originZ, minX, minZ, maxX, maxZ, useGrid,
 *        colliderCount, data, offsets(Int32Array CSR), items(Int32Array), seen(Int32Array), stamp, boundsX, boundsZ }
 */
export function buildStaticGrid(world) {
  const nw = normalizeWorld(world);
  const n = nw.colliderCount;
  const data = new Float64Array(n * 7);
  let k = 0;
  let minX = -nw.bounds.x;
  let maxX = nw.bounds.x;
  let minZ = -nw.bounds.z;
  let maxZ = nw.bounds.z;
  for (let i = 0; i < nw.circles.length; i += 1) {
    const o = nw.circles[i];
    data[k] = 0; data[k + 1] = o.x; data[k + 2] = o.z; data[k + 3] = o.r; data[k + 4] = 0; data[k + 5] = 1; data[k + 6] = 0;
    k += 7;
    if (o.x - o.r < minX) minX = o.x - o.r;
    if (o.x + o.r > maxX) maxX = o.x + o.r;
    if (o.z - o.r < minZ) minZ = o.z - o.r;
    if (o.z + o.r > maxZ) maxZ = o.z + o.r;
  }
  for (let i = 0; i < nw.boxes.length; i += 1) {
    const b = nw.boxes[i];
    data[k] = 1; data[k + 1] = b.x; data[k + 2] = b.z; data[k + 3] = b.hx; data[k + 4] = b.hz; data[k + 5] = b.c; data[k + 6] = b.s;
    k += 7;
    const rad = Math.hypot(b.hx, b.hz);
    if (b.x - rad < minX) minX = b.x - rad;
    if (b.x + rad > maxX) maxX = b.x + rad;
    if (b.z - rad < minZ) minZ = b.z - rad;
    if (b.z + rad > maxZ) maxZ = b.z + rad;
  }
  const cellSize = GRID_CELL_SIZE;
  const margin = cellSize;
  minX = clamp(minX - margin, -MAX_COORD, MAX_COORD);
  maxX = clamp(maxX + margin, -MAX_COORD, MAX_COORD);
  minZ = clamp(minZ - margin, -MAX_COORD, MAX_COORD);
  maxZ = clamp(maxZ + margin, -MAX_COORD, MAX_COORD);
  const cols = Math.max(1, Math.ceil((maxX - minX) / cellSize));
  const rows = Math.max(1, Math.ceil((maxZ - minZ) / cellSize));
  const useGrid = cols * rows <= 4096 && n > 0;
  const grid = {
    cellSize, cols: 0, rows: 0, originX: minX, originZ: minZ,
    minX, minZ, maxX, maxZ, useGrid: false,
    colliderCount: n, data,
    offsets: new Int32Array(1), items: new Int32Array(0),
    seen: new Int32Array(n), stamp: 0,
    boundsX: nw.bounds.x, boundsZ: nw.bounds.z,
  };
  if (!useGrid) return grid;

  grid.useGrid = true;
  grid.cols = cols;
  grid.rows = rows;
  const cells = cols * rows;
  const counts = new Int32Array(cells);
  const ranges = new Int32Array(n * 4);
  for (let i = 0; i < n; i += 1) {
    const o = i * 7;
    let rMinX;
    let rMaxX;
    let rMinZ;
    let rMaxZ;
    if (data[o] === 0) {
      const rad = data[o + 3];
      rMinX = data[o + 1] - rad; rMaxX = data[o + 1] + rad;
      rMinZ = data[o + 2] - rad; rMaxZ = data[o + 2] + rad;
    } else {
      const rad = Math.hypot(data[o + 3], data[o + 4]);
      rMinX = data[o + 1] - rad; rMaxX = data[o + 1] + rad;
      rMinZ = data[o + 2] - rad; rMaxZ = data[o + 2] + rad;
    }
    let ix0 = Math.floor((rMinX - minX) / cellSize);
    let ix1 = Math.floor((rMaxX - minX) / cellSize);
    let iz0 = Math.floor((rMinZ - minZ) / cellSize);
    let iz1 = Math.floor((rMaxZ - minZ) / cellSize);
    if (ix0 < 0) ix0 = 0;
    if (iz0 < 0) iz0 = 0;
    if (ix1 > cols - 1) ix1 = cols - 1;
    if (iz1 > rows - 1) iz1 = rows - 1;
    if (ix0 > cols - 1) ix0 = cols - 1;
    if (iz0 > rows - 1) iz0 = rows - 1;
    if (ix1 < 0) ix1 = 0;
    if (iz1 < 0) iz1 = 0;
    ranges[i * 4] = ix0; ranges[i * 4 + 1] = ix1; ranges[i * 4 + 2] = iz0; ranges[i * 4 + 3] = iz1;
    for (let iz = iz0; iz <= iz1; iz += 1) {
      const base = iz * cols;
      for (let ix = ix0; ix <= ix1; ix += 1) counts[base + ix] += 1;
    }
  }
  const offsets = new Int32Array(cells + 1);
  for (let c = 0; c < cells; c += 1) offsets[c + 1] = offsets[c] + counts[c];
  const cursor = new Int32Array(cells);
  for (let c = 0; c < cells; c += 1) cursor[c] = offsets[c];
  const items = new Int32Array(offsets[cells]);
  for (let i = 0; i < n; i += 1) {
    const ix0 = ranges[i * 4]; const ix1 = ranges[i * 4 + 1];
    const iz0 = ranges[i * 4 + 2]; const iz1 = ranges[i * 4 + 3];
    for (let iz = iz0; iz <= iz1; iz += 1) {
      const base = iz * cols;
      for (let ix = ix0; ix <= ix1; ix += 1) {
        const c = base + ix;
        items[cursor[c]] = i;
        cursor[c] += 1;
      }
    }
  }
  grid.offsets = offsets;
  grid.items = items;
  return grid;
}

const GRID_CACHE = typeof WeakMap === 'function' ? new WeakMap() : null;
let EMPTY_GRID = null;
function getGrid(world) {
  if (world && typeof world === 'object') {
    if (GRID_CACHE) {
      let g = GRID_CACHE.get(world);
      if (!g) { g = buildStaticGrid(world); GRID_CACHE.set(world, g); }
      return g;
    }
    return buildStaticGrid(world);
  }
  if (!EMPTY_GRID) EMPTY_GRID = buildStaticGrid(null);
  return EMPTY_GRID;
}

/* ── 핫패스 스크래치(동기 호출 전용 · 할당 없음) ─────────────────────────── */
const SCRATCH = {
  x: 0, z: 0, vx: 0, vz: 0, r: 0, restitution: 0, tangentFriction: 1,
  hit: false, contacts: 0, maxPen: 0, sumNx: 0, sumNz: 0, iterations: 0,
  tx: 0, tz: 0, nx: 0, nz: 0, pen: 0,
};

function applyContact(nx, nz, pen) {
  SCRATCH.hit = true;
  SCRATCH.contacts += 1;
  if (pen > SCRATCH.maxPen) SCRATCH.maxPen = pen;
  SCRATCH.sumNx += nx;
  SCRATCH.sumNz += nz;
  const vn = SCRATCH.vx * nx + SCRATCH.vz * nz;
  if (vn < 0) {
    const j = (1 + SCRATCH.restitution) * vn;
    SCRATCH.vx -= j * nx;
    SCRATCH.vz -= j * nz;
    if (SCRATCH.tangentFriction < 1) {
      const vn2 = SCRATCH.vx * nx + SCRATCH.vz * nz;
      const tx = SCRATCH.vx - vn2 * nx;
      const tz = SCRATCH.vz - vn2 * nz;
      SCRATCH.vx = vn2 * nx + tx * SCRATCH.tangentFriction;
      SCRATCH.vz = vn2 * nz + tz * SCRATCH.tangentFriction;
    }
  }
}

/**
 * 단일 콜라이더(data[o..o+6])에 대해 원(x,z,r)을 밀어낸다. 충돌 시 SCRATCH.tx/tz/nx/nz/pen 기록 후 true.
 * 원·AABB·회전 박스(OBB: 로컬 변환 후 AABB 처리) 모두 포함, 박스 안이면 최근접 면으로 탈출.
 * 할당 없음(핫패스).
 */
function collideCollider(data, o, x, z, r) {
  const type = data[o];
  if (type === 0) {
    const ox = data[o + 1];
    const oz = data[o + 2];
    const min = r + data[o + 3];
    const dx = x - ox;
    const dz = z - oz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= min * min) return false;
    let nx;
    let nz;
    let d;
    if (d2 < 1e-18) { nx = 1; nz = 0; d = 0; } else { d = Math.sqrt(d2); nx = dx / d; nz = dz / d; }
    SCRATCH.pen = min - d;
    SCRATCH.nx = nx;
    SCRATCH.nz = nz;
    SCRATCH.tx = ox + nx * (min + DEPENETRATION_SKIN);
    SCRATCH.tz = oz + nz * (min + DEPENETRATION_SKIN);
    return true;
  }
  // 박스 (AABB/OBB) — three.js rotation.y 규약의 로컬 변환
  const bx = data[o + 1];
  const bz = data[o + 2];
  const hx = data[o + 3];
  const hz = data[o + 4];
  const c = data[o + 5];
  const s = data[o + 6];
  const wx = x - bx;
  const wz = z - bz;
  const lx = wx * c - wz * s;
  const lz = wx * s + wz * c;
  const clx = lx < -hx ? -hx : (lx > hx ? hx : lx);
  const clz = lz < -hz ? -hz : (lz > hz ? hz : lz);
  const dx = lx - clx;
  const dz = lz - clz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return false;
  let nlx;
  let nlz;
  let plx;
  let plz;
  let pen;
  if (d2 > 1e-12) {
    const d = Math.sqrt(d2);
    nlx = dx / d;
    nlz = dz / d;
    pen = r - d;
    const push = pen + DEPENETRATION_SKIN;
    plx = lx + nlx * push;
    plz = lz + nlz * push;
  } else {
    // 중심이 박스 안 — 최근접 면으로 탈출(내부 탈출)
    const left = lx + hx;
    const right = hx - lx;
    const top = lz + hz;
    const bottom = hz - lz;
    const m = Math.min(left, right, top, bottom);
    plx = lx;
    plz = lz;
    if (m === left) { nlx = -1; nlz = 0; plx = -hx - r - DEPENETRATION_SKIN; pen = left + r; }
    else if (m === right) { nlx = 1; nlz = 0; plx = hx + r + DEPENETRATION_SKIN; pen = right + r; }
    else if (m === top) { nlx = 0; nlz = -1; plz = -hz - r - DEPENETRATION_SKIN; pen = top + r; }
    else { nlx = 0; nlz = 1; plz = hz + r + DEPENETRATION_SKIN; pen = bottom + r; }
  }
  SCRATCH.pen = pen;
  SCRATCH.nx = nlx * c + nlz * s;
  SCRATCH.nz = -nlx * s + nlz * c;
  SCRATCH.tx = bx + plx * c + plz * s;
  SCRATCH.tz = bz - plx * s + plz * c;
  return true;
}

/* ── swept-circle CCD — 얇은 벽 고속 관통 방지 (Dot REVIEW 반례) ─────────────
 * 원(반경 r)이 (x0,z0)에서 변위 (dx,dz)로 직선 이동할 때 원·AABB/OBB 와 아레나 경계 중
 * 가장 먼저 닿는 접촉(t∈[0,1])을 찾는다. 끝점 t=1 접촉도 포함(>= / <= 비교).
 * 법선(nx,nz)은 collideCollider/applyContact 규약과 동일 — 장애물에서 본체로 향하는 밀어내는 방향.
 * 경계는 물리 경계면 |x| = boundsX − r · |z| = boundsZ − r 이며, 해소 시 DEPENETRATION_SKIN 만큼
 * 안쪽으로 추가 밀어(기존 lim = bounds − r − skin 계약 유지). 동률이면 장애물이 우선.
 */
const SWEEP_EPS = 1e-9;
const SWEEP_OUT = { t: 1, nx: 0, nz: 0, depth: 0, index: -1, kind: 0 }; // kind 0 없음 · 1 장애물 · 2 경계
const SWEEP_HIT = { t: 0, nx: 0, nz: 0, depth: 0 };
const SWEEP_LOCAL = { t: 0, nx: 0, nz: 0, depth: 0 };

/** 원(반경 r)의 swept-circle 대 원(중심 cx,cz · 반경 R) 최초 접촉. */
function sweepDiskLocal(x0, z0, dx, dz, cx, cz, R, r, out) {
  const px = x0 - cx;
  const pz = z0 - cz;
  const rr = R + r;
  const d0 = Math.hypot(px, pz);
  const len = Math.hypot(dx, dz);
  if (d0 <= rr + SWEEP_EPS) {
    let nx;
    let nz;
    if (d0 > SWEEP_EPS) { nx = px / d0; nz = pz / d0; }
    else if (len > SWEEP_EPS) { nx = -dx / len; nz = -dz / len; }
    else { nx = 1; nz = 0; }
    out.t = 0; out.nx = nx; out.nz = nz; out.depth = Math.max(0, rr - d0);
    return true;
  }
  if (len <= SWEEP_EPS) return false;
  const ux = dx / len;
  const uz = dz / len;
  const a = -(px * ux + pz * uz);
  const cross = px * uz - pz * ux;
  if (a < 0 || Math.abs(cross) > rr + SWEEP_EPS) return false;
  const dist = a - Math.sqrt(Math.max(0, rr * rr - cross * cross));
  if (dist < -SWEEP_EPS || dist > len + SWEEP_EPS) return false;
  const t = clamp(dist / len, 0, 1);
  const qx = px + dx * t;
  const qz = pz + dz * t;
  const qn = Math.hypot(qx, qz);
  out.t = t;
  out.nx = qn > SWEEP_EPS ? qx / qn : -ux;
  out.nz = qn > SWEEP_EPS ? qz / qn : -uz;
  out.depth = 0;
  return true;
}

/** 원(반경 r)의 swept-circle 대 AABB(로컬 좌표 · 중심 0 · 반(hx,hz)) 최초 접촉. 모서리는 4개 원호로 정확히 계산. */
function sweepBoxLocal(x, z, dx, dz, hx, hz, r, out) {
  const qx = x < -hx ? -hx : (x > hx ? hx : x);
  const qz = z < -hz ? -hz : (z > hz ? hz : z);
  const ex = x - qx;
  const ez = z - qz;
  const d0 = Math.hypot(ex, ez);
  if (d0 <= r + SWEEP_EPS) {
    let nx;
    let nz;
    let depth;
    if (d0 > SWEEP_EPS) {
      nx = ex / d0; nz = ez / d0; depth = r - d0;
    } else {
      const left = x + hx;
      const right = hx - x;
      const top = z + hz;
      const bottom = hz - z;
      const m = Math.min(left, right, top, bottom);
      if (m === left) { nx = -1; nz = 0; depth = left + r; }
      else if (m === right) { nx = 1; nz = 0; depth = right + r; }
      else if (m === top) { nx = 0; nz = -1; depth = top + r; }
      else { nx = 0; nz = 1; depth = bottom + r; }
    }
    out.t = 0; out.nx = nx; out.nz = nz; out.depth = Math.max(0, depth);
    return true;
  }
  let best = Infinity;
  let bnx = 0;
  let bnz = 0;
  let bdepth = 0;
  for (let k = -1; k <= 1; k += 2) {
    if (dx * k < -SWEEP_EPS) {
      const t = (k * (hx + r) - x) / dx;
      if (t >= -SWEEP_EPS && t <= 1 + SWEEP_EPS && Math.abs(z + dz * t) <= hz + SWEEP_EPS && t < best) {
        best = t; bnx = k; bnz = 0; bdepth = 0;
      }
    }
    if (dz * k < -SWEEP_EPS) {
      const t = (k * (hz + r) - z) / dz;
      if (t >= -SWEEP_EPS && t <= 1 + SWEEP_EPS && Math.abs(x + dx * t) <= hx + SWEEP_EPS && t < best) {
        best = t; bnx = 0; bnz = k; bdepth = 0;
      }
    }
    if (r > 0) {
      for (let j = -1; j <= 1; j += 2) {
        if (sweepDiskLocal(x, z, dx, dz, k * hx, j * hz, 0, r, SWEEP_LOCAL) && SWEEP_LOCAL.t < best) {
          best = SWEEP_LOCAL.t; bnx = SWEEP_LOCAL.nx; bnz = SWEEP_LOCAL.nz; bdepth = SWEEP_LOCAL.depth;
        }
      }
    }
  }
  if (best === Infinity) return false;
  out.t = clamp(best, 0, 1); out.nx = bnx; out.nz = bnz; out.depth = bdepth;
  return true;
}

/** data[o..o+6] 콜라이더 1개에 대한 swept-circle 접촉 → SWEEP_HIT. */
function sweepColliderAt(data, o, x0, z0, dx, dz, r) {
  const type = data[o];
  if (type === 0) {
    return sweepDiskLocal(x0, z0, dx, dz, data[o + 1], data[o + 2], data[o + 3], r, SWEEP_HIT);
  }
  const bx = data[o + 1];
  const bz = data[o + 2];
  const hx = data[o + 3];
  const hz = data[o + 4];
  const c = data[o + 5];
  const s = data[o + 6];
  const wx = x0 - bx;
  const wz = z0 - bz;
  const lx0 = wx * c - wz * s;
  const lz0 = wx * s + wz * c;
  const ldx = dx * c - dz * s;
  const ldz = dx * s + dz * c;
  if (!sweepBoxLocal(lx0, lz0, ldx, ldz, hx, hz, r, SWEEP_LOCAL)) return false;
  SWEEP_HIT.t = SWEEP_LOCAL.t;
  SWEEP_HIT.nx = SWEEP_LOCAL.nx * c + SWEEP_LOCAL.nz * s;
  SWEEP_HIT.nz = -SWEEP_LOCAL.nx * s + SWEEP_LOCAL.nz * c;
  SWEEP_HIT.depth = SWEEP_LOCAL.depth;
  return true;
}

/** 그리드(또는 전체) 장애물 + 아레나 경계 swept-circle 최초 접촉 → SWEEP_OUT, 충돌 여부 반환. */
function sweepWorld(grid, x0, z0, dx, dz, r, useGrid) {
  SWEEP_OUT.t = 1; SWEEP_OUT.nx = 0; SWEEP_OUT.nz = 0; SWEEP_OUT.depth = 0; SWEEP_OUT.index = -1; SWEEP_OUT.kind = 0;
  const data = grid.data;
  const count = grid.colliderCount;
  const x1 = x0 + dx;
  const z1 = z0 + dz;
  let best = Infinity;
  let bnx = 0;
  let bnz = 0;
  let bdepth = 0;
  let bindex = -1;
  if (count > 0) {
    if (useGrid && grid.useGrid) {
      const cols = grid.cols;
      const rows = grid.rows;
      const cellSize = grid.cellSize;
      let ix0 = Math.floor((Math.min(x0, x1) - r - grid.originX) / cellSize);
      let ix1 = Math.floor((Math.max(x0, x1) + r - grid.originX) / cellSize);
      let iz0 = Math.floor((Math.min(z0, z1) - r - grid.originZ) / cellSize);
      let iz1 = Math.floor((Math.max(z0, z1) + r - grid.originZ) / cellSize);
      if (ix0 < 0) ix0 = 0;
      if (iz0 < 0) iz0 = 0;
      if (ix1 > cols - 1) ix1 = cols - 1;
      if (iz1 > rows - 1) iz1 = rows - 1;
      if (ix0 > cols - 1) ix0 = cols - 1;
      if (iz0 > rows - 1) iz0 = rows - 1;
      if (ix1 < 0) ix1 = 0;
      if (iz1 < 0) iz1 = 0;
      grid.stamp += 1;
      if (grid.stamp >= 0x7ffffff0) { grid.seen.fill(0); grid.stamp = 1; }
      const stamp = grid.stamp;
      const seen = grid.seen;
      const offsets = grid.offsets;
      const items = grid.items;
      for (let iz = iz0; iz <= iz1; iz += 1) {
        const rowBase = iz * cols;
        for (let ix = ix0; ix <= ix1; ix += 1) {
          const cell = rowBase + ix;
          const start = offsets[cell];
          const end = offsets[cell + 1];
          for (let k = start; k < end; k += 1) {
            const idx = items[k];
            if (seen[idx] === stamp) continue;
            seen[idx] = stamp;
            if (sweepColliderAt(data, idx * 7, x0, z0, dx, dz, r) && SWEEP_HIT.t < best) {
              best = SWEEP_HIT.t; bnx = SWEEP_HIT.nx; bnz = SWEEP_HIT.nz; bdepth = SWEEP_HIT.depth; bindex = idx;
            }
          }
        }
      }
    } else {
      for (let idx = 0; idx < count; idx += 1) {
        if (sweepColliderAt(data, idx * 7, x0, z0, dx, dz, r) && SWEEP_HIT.t < best) {
          best = SWEEP_HIT.t; bnx = SWEEP_HIT.nx; bnz = SWEEP_HIT.nz; bdepth = SWEEP_HIT.depth; bindex = idx;
        }
      }
    }
  }
  // 아레나 경계 — 물리 면 |x| = boundsX − r, |z| = boundsZ − r. 끝점(t=1) 접촉 포함(>= / <=).
  const mx = Math.max(0, grid.boundsX - r);
  const mz = Math.max(0, grid.boundsZ - r);
  let bt = Infinity;
  let bnxB = 0;
  let bnzB = 0;
  let bdepthB = 0;
  if (x0 > mx + SWEEP_EPS) { bt = 0; bnxB = -1; bnzB = 0; bdepthB = x0 - mx; }
  else if (x0 < -mx - SWEEP_EPS) { bt = 0; bnxB = 1; bnzB = 0; bdepthB = -mx - x0; }
  else if (dx > 0 && x1 >= mx) { const t = (mx - x0) / dx; if (t >= -SWEEP_EPS) { bt = clamp(t, 0, 1); bnxB = -1; bnzB = 0; } }
  else if (dx < 0 && x1 <= -mx) { const t = (-mx - x0) / dx; if (t >= -SWEEP_EPS) { bt = clamp(t, 0, 1); bnxB = 1; bnzB = 0; } }
  if (z0 > mz + SWEEP_EPS) { if (bt > 0) { bt = 0; bnxB = 0; bnzB = -1; bdepthB = z0 - mz; } }
  else if (z0 < -mz - SWEEP_EPS) { if (bt > 0) { bt = 0; bnxB = 0; bnzB = 1; bdepthB = -mz - z0; } }
  else if (dz > 0 && z1 >= mz) {
    const t = (mz - z0) / dz;
    if (t >= -SWEEP_EPS) { const tt = clamp(t, 0, 1); if (tt < bt) { bt = tt; bnxB = 0; bnzB = -1; bdepthB = 0; } }
  } else if (dz < 0 && z1 <= -mz) {
    const t = (-mz - z0) / dz;
    if (t >= -SWEEP_EPS) { const tt = clamp(t, 0, 1); if (tt < bt) { bt = tt; bnxB = 0; bnzB = 1; bdepthB = 0; } }
  }
  // 정적 장애물이 동률 우선
  if (bt !== Infinity && (best === Infinity || bt < best - SWEEP_EPS)) {
    SWEEP_OUT.kind = 2;
    SWEEP_OUT.t = bt;
    SWEEP_OUT.nx = bnxB;
    SWEEP_OUT.nz = bnzB;
    SWEEP_OUT.depth = bdepthB;
    SWEEP_OUT.index = -1;
  } else if (best !== Infinity) {
    SWEEP_OUT.kind = 1;
    SWEEP_OUT.t = best;
    SWEEP_OUT.nx = bnx;
    SWEEP_OUT.nz = bnz;
    SWEEP_OUT.depth = bdepth;
    SWEEP_OUT.index = bindex;
  }
  return SWEEP_OUT.kind !== 0;
}

/** SCRATCH.x/z 점을 그리드(또는 전체) 장애물 + 아레나 경계에 대해 iterations 회 반복 해소. */
function solvePointAgainstGrid(grid, iterations, useGrid) {
  const data = grid.data;
  const count = grid.colliderCount;
  const r = SCRATCH.r;
  let x = SCRATCH.x;
  let z = SCRATCH.z;
  for (let it = 0; it < iterations; it += 1) {
    let any = false;
    if (useGrid && grid.useGrid) {
      const cols = grid.cols;
      const rows = grid.rows;
      const cellSize = grid.cellSize;
      let ix0 = Math.floor((x - r - grid.originX) / cellSize);
      let ix1 = Math.floor((x + r - grid.originX) / cellSize);
      let iz0 = Math.floor((z - r - grid.originZ) / cellSize);
      let iz1 = Math.floor((z + r - grid.originZ) / cellSize);
      if (ix0 < 0) ix0 = 0;
      if (iz0 < 0) iz0 = 0;
      if (ix1 > cols - 1) ix1 = cols - 1;
      if (iz1 > rows - 1) iz1 = rows - 1;
      if (ix0 > cols - 1) ix0 = cols - 1;
      if (iz0 > rows - 1) iz0 = rows - 1;
      if (ix1 < 0) ix1 = 0;
      if (iz1 < 0) iz1 = 0;
      grid.stamp += 1;
      if (grid.stamp >= 0x7ffffff0) { grid.seen.fill(0); grid.stamp = 1; }
      const stamp = grid.stamp;
      const seen = grid.seen;
      const offsets = grid.offsets;
      const items = grid.items;
      for (let iz = iz0; iz <= iz1; iz += 1) {
        const rowBase = iz * cols;
        for (let ix = ix0; ix <= ix1; ix += 1) {
          const cell = rowBase + ix;
          const start = offsets[cell];
          const end = offsets[cell + 1];
          for (let k = start; k < end; k += 1) {
            const idx = items[k];
            if (seen[idx] === stamp) continue;
            seen[idx] = stamp;
            if (collideCollider(data, idx * 7, x, z, r)) {
              x = SCRATCH.tx; z = SCRATCH.tz;
              applyContact(SCRATCH.nx, SCRATCH.nz, SCRATCH.pen);
              any = true;
            }
          }
        }
      }
    } else {
      for (let idx = 0; idx < count; idx += 1) {
        if (collideCollider(data, idx * 7, x, z, r)) {
          x = SCRATCH.tx; z = SCRATCH.tz;
          applyContact(SCRATCH.nx, SCRATCH.nz, SCRATCH.pen);
          any = true;
        }
      }
    }
    // 아레나 경계 — 깊이 + 0.001 안쪽으로
    const limX = Math.max(0, grid.boundsX - r - DEPENETRATION_SKIN);
    const limZ = Math.max(0, grid.boundsZ - r - DEPENETRATION_SKIN);
    // 법선은 "밀어내는 방향"(장애물 → 본체) — 벽을 향한 속도(vn < 0)를 제거한다.
    if (x < -limX) { const pen = -limX - x; x = -limX; applyContact(1, 0, pen); any = true; }
    else if (x > limX) { const pen = x - limX; x = limX; applyContact(-1, 0, pen); any = true; }
    if (z < -limZ) { const pen = -limZ - z; z = -limZ; applyContact(0, 1, pen); any = true; }
    else if (z > limZ) { const pen = z - limZ; z = limZ; applyContact(0, -1, pen); any = true; }
    if (!any) break;
    SCRATCH.iterations = it + 1;
  }
  SCRATCH.x = x;
  SCRATCH.z = z;
}

/**
 * 원형 본체를 월드(아레나 경계 + 원형 장애물 + AABB/OBB)에 대해 깊이 밀어내기로 슬라이딩시킨다.
 * state: { x, z, vx?, vz?, radius?, yaw?, fromX?, fromZ? }
 * world: { bounds:{x,z}, obstacles:[{x,z,r}], aabbs:[{minX,maxX,minZ,maxZ} | {x,z,hx,hz|w,d, rot?}] }
 * opts : { radius, iterations(기본 4), restitution(기본 0 = 반발 없음), tangentFriction(기본 1),
 *          fromX, fromZ, dt, turnRate, faceMove(기본 true), useGrid(기본 true) }
 * 반환 : 입력 필드 유지 + { x, z, vx, vz, radius, yaw?, hit, contacts, iterations, penetration,
 *                          normalX, normalZ, speed, moving, substeps, corrected }
 *   - 충돌 시 깊이 pen + 0.001 밀어내기, 법선으로 들어가는 속도(vn < 0)만 제거 → 접선 유지(반발 없음).
 *   - fromX/fromZ + dt 가 있으면 swept-circle CCD(최초 접촉 t∈[0,1] · 끝점 t=1 포함) + 잔여 변위 슬라이드로 관통을 막고,
 *     충돌한 프레임에 한해 실제 이동량/dt 로 보정한 속도와 그 방향 yaw(slerp)를 적용 — 벽 떨림 방지.
 *   - world 가 null 이어도 기본 10×10 아레나로 유한 클램프(fail-closed).
 */
export function resolveSlideCollision(state, world, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const src = state && typeof state === 'object' ? state : {};
  const grid = getGrid(world);
  const radiusSrc = isNum(src.radius) ? src.radius : SLIDE_DEFAULTS.radius;
  const r = optNum(o, 'radius', radiusSrc, 0, SLIDE_DEFAULTS.maxRadius);
  const iterations = clamp(Math.floor(num(o.iterations, SLIDE_DEFAULTS.iterations)), 1, SLIDE_DEFAULTS.maxIterations);
  const restitution = clamp(num(o.restitution, SLIDE_DEFAULTS.restitution), 0, 1);
  const tangentFriction = clamp(num(o.tangentFriction, SLIDE_DEFAULTS.tangentFriction), 0, 1);
  const useGrid = o.useGrid !== false;

  const targetX = safeCoord(src.x);
  const targetZ = safeCoord(src.z);
  const fromX = isNum(o.fromX) ? safeCoord(o.fromX) : (isNum(src.fromX) ? safeCoord(src.fromX) : NaN);
  const fromZ = isNum(o.fromZ) ? safeCoord(o.fromZ) : (isNum(src.fromZ) ? safeCoord(src.fromZ) : NaN);
  const dtStep = isNum(o.dt) ? clamp(o.dt, 0.0001, 0.25) : 0;
  const useSubstep = isNum(fromX) && isNum(fromZ) && dtStep > 0;

  SCRATCH.vx = safeVel(src.vx);
  SCRATCH.vz = safeVel(src.vz);
  SCRATCH.r = r;
  SCRATCH.restitution = restitution;
  SCRATCH.tangentFriction = tangentFriction;
  SCRATCH.hit = false;
  SCRATCH.contacts = 0;
  SCRATCH.maxPen = 0;
  SCRATCH.sumNx = 0;
  SCRATCH.sumNz = 0;
  SCRATCH.iterations = 0;

  let substeps = 1;
  if (useSubstep) {
    const dxTotal = targetX - fromX;
    const dzTotal = targetZ - fromZ;
    const dist = Math.hypot(dxTotal, dzTotal);
    if (dist <= 1e-12) {
      SCRATCH.x = targetX;
      SCRATCH.z = targetZ;
      solvePointAgainstGrid(grid, iterations, useGrid);
    } else {
      // swept-circle CCD + 잔여 변위 슬라이드(최대 iterations 패스) — 얇은 벽도 최초 접촉 t 에서 세운다.
      // 기존 계약 유지: 접촉 시 깊이 pen + 0.001 밀어내기, 법선 속도만 제거(applyContact),
      //   보정 이동 속도 = 실제 변위 / dt, substeps = CCD 패스 수.
      let cx = fromX;
      let cz = fromZ;
      let rx = dxTotal;
      let rz = dzTotal;
      let passes = 0;
      for (let k = 0; k < iterations; k += 1) {
        passes += 1;
        if (Math.hypot(rx, rz) < 1e-12) break;
        if (!sweepWorld(grid, cx, cz, rx, rz, r, useGrid)) {
          cx += rx;
          cz += rz;
          rx = 0;
          rz = 0;
          break;
        }
        const t = SWEEP_OUT.t;
        const nx = SWEEP_OUT.nx;
        const nz = SWEEP_OUT.nz;
        const push = SWEEP_OUT.depth + DEPENETRATION_SKIN;
        cx += rx * t + nx * push;
        cz += rz * t + nz * push;
        applyContact(nx, nz, SWEEP_OUT.depth);
        SCRATCH.iterations = k + 1;
        rx *= (1 - t);
        rz *= (1 - t);
        const inward = rx * nx + rz * nz;
        if (inward < 0) {
          rx = (rx - inward * nx) * tangentFriction - inward * restitution * nx;
          rz = (rz - inward * nz) * tangentFriction - inward * restitution * nz;
        }
        if (Math.hypot(rx, rz) < 1e-12) { passes += 1; break; }
      }
      substeps = passes;
      // 경계 계약 유지: 최종 위치를 아레나 한계(±(bounds − r − skin)) 안으로 클램프
      const limX = Math.max(0, grid.boundsX - r - DEPENETRATION_SKIN);
      const limZ = Math.max(0, grid.boundsZ - r - DEPENETRATION_SKIN);
      if (cx > limX) cx = limX;
      else if (cx < -limX) cx = -limX;
      if (cz > limZ) cz = limZ;
      else if (cz < -limZ) cz = -limZ;
      SCRATCH.x = cx;
      SCRATCH.z = cz;
    }
  } else {
    SCRATCH.x = targetX;
    SCRATCH.z = targetZ;
    solvePointAgainstGrid(grid, iterations, useGrid);
  }

  const x = safeCoord(SCRATCH.x);
  const z = safeCoord(SCRATCH.z);
  let vx = safeVel(SCRATCH.vx);
  let vz = safeVel(SCRATCH.vz);
  const hit = SCRATCH.hit;
  let corrected = false;
  if (useSubstep && hit && restitution === 0) {
    // 보정된 이동 속도 = 실제 변위 / dt (벽에 밀린 법선 성분 제거된 접선 속도)
    vx = safeVel((x - fromX) / dtStep);
    vz = safeVel((z - fromZ) / dtStep);
    corrected = true;
  }

  const hasYaw = isNum(src.yaw);
  let yawOut = hasYaw ? wrapAngle(src.yaw) : 0;
  if (corrected && hasYaw && o.faceMove !== false) {
    const spd = Math.hypot(vx, vz);
    if (spd > SLIDE_DEFAULTS.faceMinSpeed) {
      const turnRate = optNum(o, 'turnRate', MOTION_DEFAULTS.turnRate, 0, MOTION_DEFAULTS.maxRate);
      const alphaY = 1 - Math.exp(-turnRate * dtStep);
      // stepCharacterMotion 이 이번 프레임에 돌린 양(turnDelta)을 되돌려 "이동 전 yaw" 에서 출발 —
      // 벽에 닿은 프레임의 목표 방향을 입력 방향 대신 보정 이동 속도 방향으로 통째로 바꿔 끼워
      // 벽을 향해 파고들며 떠는 현상을 막는다.
      const baseYaw = isNum(src.turnDelta) ? wrapAngle(src.yaw - src.turnDelta) : wrapAngle(src.yaw);
      yawOut = slerpYaw(baseYaw, Math.atan2(vx, vz), alphaY);
    }
  }

  const speed = Math.hypot(vx, vz);
  const out = {
    ...src,
    x,
    z,
    vx,
    vz,
    radius: r,
    hit,
    contacts: SCRATCH.contacts,
    iterations: SCRATCH.iterations,
    penetration: SCRATCH.maxPen,
    normalX: 0,
    normalZ: 0,
    speed,
    moving: speed > 0.01,
    substeps,
    corrected,
  };
  if (hit) {
    const nl = Math.hypot(SCRATCH.sumNx, SCRATCH.sumNz);
    if (nl > 1e-9) {
      out.normalX = SCRATCH.sumNx / nl;
      out.normalZ = SCRATCH.sumNz / nl;
    }
  }
  if (hasYaw) out.yaw = yawOut;
  return out;
}

/* ════════════════════════════════════════════════════════════════════════════
   3. 질량 · 넉백 · 임펄스 — applyImpulse · stepBodyImpulse
   ════════════════════════════════════════════════════════════════════════════ */
function sanitizeBody(state, opts) {
  const src = state && typeof state === 'object' ? state : {};
  const o = opts && typeof opts === 'object' ? opts : {};
  let mass;
  if (isNum(o.mass) && o.mass > 0) mass = o.mass;
  else if (isNum(src.mass) && src.mass > 0) mass = src.mass;
  else mass = DEFAULT_MASS;
  mass = clamp(mass, IMPULSE_DEFAULTS.minMass, IMPULSE_DEFAULTS.maxMass);
  const radiusSrc = isNum(src.radius) ? src.radius : IMPULSE_DEFAULTS.radius;
  return {
    src,
    x: safeCoord(src.x),
    z: safeCoord(src.z),
    vx: safeVel(src.vx),
    vz: safeVel(src.vz),
    mass,
    radius: clamp(isNum(o.radius) ? o.radius : radiusSrc, 0, SLIDE_DEFAULTS.maxRadius),
  };
}

/**
 * 공격 방향(dirX,dirZ 정규화)으로 속도 임펄스 부여: Δv = impulse / mass (질량 반비례).
 * state: { x, z, vx, vz, mass?, radius? } · opts: { mass, radius, maxSpeed }
 * 반환 : 입력 필드 유지 + { vx, vz, mass, dvx, dvz, dv, speed } — 입력 불변.
 */
export function applyImpulse(state, dirX, dirZ, impulse, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const b = sanitizeBody(state, opts);
  const maxSpeed = optNum(o, 'maxSpeed', IMPULSE_DEFAULTS.maxSpeed, 0.01, 1000);
  const dx = isNum(dirX) ? dirX : 0;
  const dz = isNum(dirZ) ? dirZ : 0;
  const len = Math.hypot(dx, dz);
  const imp = isNum(impulse) ? clamp(impulse, 0, IMPULSE_DEFAULTS.maxImpulse) : 0;

  let vx = b.vx;
  let vz = b.vz;
  let dvx = 0;
  let dvz = 0;
  if (len > 1e-9 && imp > 0) {
    const dv = imp / b.mass;
    dvx = (dx / len) * dv;
    dvz = (dz / len) * dv;
    let nvx = vx + dvx;
    let nvz = vz + dvz;
    const sp = Math.hypot(nvx, nvz);
    if (sp > maxSpeed && sp > 1e-12) {
      nvx = (nvx / sp) * maxSpeed;
      nvz = (nvz / sp) * maxSpeed;
      dvx = nvx - vx;
      dvz = nvz - vz;
    }
    vx = nvx;
    vz = nvz;
  }
  vx = safeVel(vx);
  vz = safeVel(vz);
  return {
    ...b.src,
    x: b.x,
    z: b.z,
    vx,
    vz,
    mass: b.mass,
    radius: b.radius,
    dvx,
    dvz,
    dv: Math.hypot(dvx, dvz),
    speed: Math.hypot(vx, vz),
  };
}

/**
 * 임펄스로 얻은 속도를 지수 감쇠(damping)시키며 이동·충돌 처리한다.
 * 위치 적분은 해석적(Δx = v0·(1-e^{-k·dt})/k) — 프레임률 무관.
 * world 가 주어지면 resolveSlideCollision 으로 장애물 반발(restitution)/정지 처리.
 * 반환 : 입력 필드 유지 + { x, z, vx, vz, mass, radius, speed, hit, contacts, normalX, normalZ, penetration, rest }
 */
export function stepBodyImpulse(state, dt, world, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const b = sanitizeBody(state, o);
  const damping = optNum(o, 'damping', IMPULSE_DEFAULTS.damping, 0, IMPULSE_DEFAULTS.maxDamping);
  const restitution = clamp(num(o.restitution, IMPULSE_DEFAULTS.restitution), 0, IMPULSE_DEFAULTS.maxRestitution);
  const restSpeed = optNum(o, 'restSpeed', IMPULSE_DEFAULTS.restSpeed, 0, 10);
  const maxDt = optNum(o, 'maxDt', IMPULSE_DEFAULTS.maxDt, 0.0001, 0.25);
  const iterations = clamp(Math.floor(num(o.iterations, IMPULSE_DEFAULTS.iterations)), 1, SLIDE_DEFAULTS.maxIterations);
  const tangentFriction = clamp(num(o.tangentFriction, IMPULSE_DEFAULTS.tangentFriction), 0, 1);
  const d = isNum(dt) ? clamp(dt, 0, maxDt) : 0;

  let x = b.x;
  let z = b.z;
  let vx = b.vx;
  let vz = b.vz;
  let hit = false;
  let contacts = 0;
  let normalX = 0;
  let normalZ = 0;
  let penetration = 0;
  let resolvedInSubstep = false;
  if (d > 0) {
    const decay = Math.exp(-damping * d);
    const integ = damping > 1e-9 ? -Math.expm1(-damping * d) / damping : d;
    const tx = x + vx * integ;
    const tz = z + vz * integ;
    const dist = Math.hypot(tx - x, tz - z);
    const maxLen = Math.max(1e-6, b.radius * SUBSTEP_FACTOR);
    // 짧은 경로(r*0.5 이하)라도 원형·박스 장애물을 스치는 중간 접촉은 swept-circle CCD 로 검사한다
    //  (Dot REVIEW 반례: 시작점·끝점은 모두 바깥이지만 중간에 장애물을 가로지르는 경우).
    //  단, 끝점이 이미 접촉·관통(또는 t=1 접촉)이면 기존 계약(해석적 적분 + 끝점 정지·반발 해소 —
    //  반발 시 최종 위치 = 표면 + skin)을 그대로 유지한다.
    let shortGrazing = false;
    if (world != null && dist > 1e-12 && dist <= maxLen) {
      const grid0 = getGrid(world);
      const useGrid0 = o.useGrid !== false;
      if (sweepWorld(grid0, x, z, tx - x, tz - z, b.radius, useGrid0)
        && !sweepWorld(grid0, tx, tz, 0, 0, b.radius, useGrid0)) {
        shortGrazing = true;
      }
    }
    if (world == null || (dist <= maxLen && !shortGrazing)) {
      // 소이동·월드 없음: 기존 해석적 적분 계약 그대로(끝점 접촉 해소는 아래 공통 블록)
      x = tx;
      z = tz;
      vx *= decay;
      vz *= decay;
    } else {
      // swept-circle CCD + 감쇠 시각 분할 — r*0.5 초과 이동과 짧은 경로 스침도 얇은 벽·원을 관통하지 않는다.
      // 무충돌 구간은 x += v·(1−e^{−k·dt})/k 로 전 구간 해석적 적분과 동일(프레임률 무관 유지).
      resolvedInSubstep = true;
      const grid = getGrid(world);
      const useGrid = o.useGrid !== false;
      const limX = Math.max(0, grid.boundsX - b.radius - DEPENETRATION_SKIN);
      const limZ = Math.max(0, grid.boundsZ - b.radius - DEPENETRATION_SKIN);
      let remaining = d;
      let guard = 0;
      SCRATCH.restitution = restitution;
      SCRATCH.tangentFriction = tangentFriction;
      while (remaining > 1e-12 && guard < SLIDE_DEFAULTS.maxIterations) {
        guard += 1;
        if (Math.hypot(vx, vz) < 1e-12) break;
        const eR = Math.exp(-damping * remaining);
        const integR = damping > 1e-9 ? -Math.expm1(-damping * remaining) / damping : remaining;
        const dxT = vx * integR;
        const dzT = vz * integR;
        if (!sweepWorld(grid, x, z, dxT, dzT, b.radius, useGrid)) {
          x += dxT;
          z += dzT;
          vx *= eR;
          vz *= eR;
          remaining = 0;
          break;
        }
        // 충돌 시각 τ: 변위 비율 t = (1−e^{−k·τ})/(1−e^{−k·remaining})
        const t = SWEEP_OUT.t;
        const eTau = 1 - t * (1 - eR);
        const tau = damping > 1e-9 ? -Math.log(eTau) / damping : t * remaining;
        const integTau = damping > 1e-9 ? (1 - eTau) / damping : tau;
        const push = SWEEP_OUT.depth + DEPENETRATION_SKIN;
        x += vx * integTau + SWEEP_OUT.nx * push;
        z += vz * integTau + SWEEP_OUT.nz * push;
        vx *= eTau;
        vz *= eTau;
        remaining -= tau;
        if (remaining < 0) remaining = 0;
        SCRATCH.vx = vx;
        SCRATCH.vz = vz;
        applyContact(SWEEP_OUT.nx, SWEEP_OUT.nz, SWEEP_OUT.depth);
        vx = SCRATCH.vx;
        vz = SCRATCH.vz;
        hit = true;
        contacts += 1;
        if (SWEEP_OUT.depth > penetration) penetration = SWEEP_OUT.depth;
        normalX = SWEEP_OUT.nx;
        normalZ = SWEEP_OUT.nz;
        // 경계 계약 유지: 아레나 한계 안으로 클램프
        if (x > limX) x = limX;
        else if (x < -limX) x = -limX;
        if (z > limZ) z = limZ;
        else if (z < -limZ) z = -limZ;
      }
    }
  }

  if (world != null && !resolvedInSubstep) {
    const res = resolveSlideCollision(
      { x, z, vx, vz, radius: b.radius },
      world,
      { radius: b.radius, restitution, tangentFriction, iterations },
    );
    x = res.x; z = res.z; vx = res.vx; vz = res.vz;
    hit = res.hit; contacts = res.contacts;
    normalX = res.normalX; normalZ = res.normalZ; penetration = res.penetration;
  }

  let rest = false;
  if (Math.hypot(vx, vz) <= restSpeed) { vx = 0; vz = 0; rest = true; }
  vx = safeVel(vx);
  vz = safeVel(vz);
  return {
    ...b.src,
    x: safeCoord(x),
    z: safeCoord(z),
    vx,
    vz,
    mass: b.mass,
    radius: b.radius,
    speed: Math.hypot(vx, vz),
    hit,
    contacts,
    normalX,
    normalZ,
    penetration,
    rest,
  };
}

/* ════════════════════════════════════════════════════════════════════════════
   4. 전리품/투사체 포물선 바운스 — createDropArc · stepDropArc · createDropPool(SoA)
   ════════════════════════════════════════════════════════════════════════════ */
function dropParams(state, opts) {
  const s = state && typeof state === 'object' ? state : {};
  const o = opts && typeof opts === 'object' ? opts : {};
  const pick = (key, def, lo, hi) => {
    const v = isNum(o[key]) ? o[key] : (isNum(s[key]) ? s[key] : def);
    return clamp(v, lo, hi);
  };
  return {
    gravity: pick('gravity', DROP_DEFAULTS.gravity, 0.1, 500),
    restitution: pick('restitution', DROP_DEFAULTS.restitution, 0, 0.95),
    maxBounces: Math.floor(pick('maxBounces', DROP_DEFAULTS.maxBounces, 0, DROP_DEFAULTS.maxBouncesCap)),
    stopVy: pick('stopVy', DROP_DEFAULTS.stopVy, 0, 100),
    groundFriction: pick('groundFriction', DROP_DEFAULTS.groundFriction, 0, 1),
    ground: pick('ground', DROP_DEFAULTS.ground, -MAX_COORD, MAX_COORD),
    maxDt: pick('maxDt', DROP_DEFAULTS.maxDt, 0.0001, 0.25),
  };
}

/**
 * 드롭 아이템/은화의 초기 포물선 상태를 만든다.
 * origin: { x, y?, z } (y 생략 시 ground + spawnY = 0.9)
 * opts  : { vx, vz, vy | apex, gravity, restitution, maxBounces, stopVy, groundFriction, ground, maxDt }
 * 반환 : { x, y, z, vx, vy, vz, gravity, restitution, maxBounces, stopVy, groundFriction, ground, maxDt,
 *          bounces:0, rest:false, bounced:false, time:0 }
 */
export function createDropArc(origin, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const src = origin && typeof origin === 'object' ? origin : {};
  const p = dropParams(null, o);
  const ground = p.ground;
  const x = safeCoord(src.x);
  const z = safeCoord(src.z);
  const y0 = isNum(src.y)
    ? clamp(src.y, ground, MAX_COORD)
    : clamp(ground + DROP_DEFAULTS.spawnY, ground, MAX_COORD);
  let vy;
  if (isNum(o.vy)) vy = clamp(o.vy, -DROP_DEFAULTS.maxSpeed, DROP_DEFAULTS.maxSpeed);
  else if (isNum(o.apex)) vy = Math.sqrt(2 * p.gravity * clamp(o.apex, 0, 1000));
  else vy = DROP_DEFAULTS.spawnVy;
  const vxSrc = isNum(o.vx) ? o.vx : src.vx;
  const vzSrc = isNum(o.vz) ? o.vz : src.vz;
  const vx = clamp(num(vxSrc), -DROP_DEFAULTS.maxSpeed, DROP_DEFAULTS.maxSpeed);
  const vz = clamp(num(vzSrc), -DROP_DEFAULTS.maxSpeed, DROP_DEFAULTS.maxSpeed);
  return {
    x,
    y: y0,
    z,
    vx,
    vy,
    vz,
    gravity: p.gravity,
    restitution: p.restitution,
    maxBounces: p.maxBounces,
    stopVy: p.stopVy,
    groundFriction: p.groundFriction,
    ground,
    maxDt: p.maxDt,
    bounces: 0,
    rest: false,
    bounced: false,
    time: 0,
  };
}

/**
 * 드롭 1개를 dt 만큼 진행: 정확한 포물선(중력 g) + 바닥(y=ground) 충돌 시각을 이차방정식으로 풀어
 * 반발(restitution) 또는 안착(rest). 수평 속도는 바운스마다 groundFriction 배.
 * 반환 : 새 상태 + 이번 호출에서 튄 경우 bounced:true.
 */
export function stepDropArc(state, dt, opts = {}) {
  const src = state && typeof state === 'object' ? state : {};
  const p = dropParams(src, opts);
  const ground = p.ground;
  const g = p.gravity;
  let x = safeCoord(src.x);
  let z = safeCoord(src.z);
  let y = isNum(src.y) ? clamp(src.y, ground, MAX_COORD) : ground;
  let vx = clamp(num(src.vx), -DROP_DEFAULTS.maxSpeed, DROP_DEFAULTS.maxSpeed);
  let vz = clamp(num(src.vz), -DROP_DEFAULTS.maxSpeed, DROP_DEFAULTS.maxSpeed);
  let vy = clamp(num(src.vy), -DROP_DEFAULTS.maxSpeed, DROP_DEFAULTS.maxSpeed);
  let bounces = clamp(Math.floor(num(src.bounces, 0)), 0, DROP_DEFAULTS.maxBouncesCap);
  let rest = src.rest === true;
  let time = Math.max(0, num(src.time, 0));
  const d = isNum(dt) ? clamp(dt, 0, p.maxDt) : 0;
  let bounced = false;

  if (rest) {
    y = ground; vx = 0; vy = 0; vz = 0;
  } else if (d > 0) {
    const fr = p.groundFriction;
    const e = p.restitution;
    const maxB = p.maxBounces;
    const stopVy = p.stopVy;
    const a = 0.5 * g;
    let remaining = d;
    let guard = 0;
    while (remaining > 1e-12 && !rest && guard < 64) {
      guard += 1;
      if (y <= ground + 1e-9 && vy <= 0) {
        y = ground;
        const rebound = Math.abs(vy) * e;
        if (bounces < maxB && rebound > stopVy) {
          vy = rebound; vx *= fr; vz *= fr; bounces += 1; bounced = true;
        } else {
          vy = 0; vx = 0; vz = 0; rest = true;
        }
        continue;
      }
      const c = Math.max(0, y - ground);
      const disc = vy * vy + 4 * a * c;
      const tHit = (vy + Math.sqrt(Math.max(0, disc))) / (2 * a);
      if (!isNum(tHit) || tHit <= 1e-12 || tHit >= remaining) {
        const t = remaining;
        y = y + vy * t - a * t * t;
        vy = vy - g * t;
        x += vx * t; z += vz * t; time += t;
        if (y < ground) y = ground;
        remaining = 0;
      } else {
        x += vx * tHit; z += vz * tHit; time += tHit;
        const vImpact = vy - g * tHit;
        y = ground;
        remaining -= tHit;
        const rebound = Math.abs(vImpact) * e;
        if (bounces < maxB && rebound > stopVy) {
          vy = rebound; vx *= fr; vz *= fr; bounces += 1; bounced = true;
        } else {
          vy = 0; vx = 0; vz = 0; rest = true;
        }
      }
    }
    if (!rest && y < ground) y = ground;
  }
  if (rest) { y = ground; vy = 0; vx = 0; vz = 0; }

  return {
    x: safeCoord(x),
    y: clamp(num(y, ground), ground, MAX_COORD),
    z: safeCoord(z),
    vx: clamp(num(vx), -DROP_DEFAULTS.maxSpeed, DROP_DEFAULTS.maxSpeed),
    vy: clamp(num(vy), -DROP_DEFAULTS.maxSpeed, DROP_DEFAULTS.maxSpeed),
    vz: clamp(num(vz), -DROP_DEFAULTS.maxSpeed, DROP_DEFAULTS.maxSpeed),
    gravity: g,
    restitution: p.restitution,
    maxBounces: p.maxBounces,
    stopVy: p.stopVy,
    groundFriction: p.groundFriction,
    ground,
    maxDt: p.maxDt,
    bounces,
    rest,
    bounced,
    time: Math.max(0, num(time, 0)),
  };
}

/**
 * 전리품 바운스 SoA 풀 — Float32Array + sleep(|vy| < sleepVy=1.5 정착 시 연산 제외, GC-free).
 * createDropPool(capacity, opts) → pool
 *   pool.spawn(x, y, z, vx, vy, vz) → index(-1 = 가득 참)
 *   pool.step(dt) → 이번 스텝에 실제로 계산한(활성·비수면) 개수. 잠든 항목은 시간·좌표 그대로.
 *   pool.release(i) · pool.clear() · pool.get(i, out) · pool.activeCount · pool.sleepingCount · pool.lastMoved
 * flags: bit0 ACTIVE · bit1 SLEEP · bit2 REST.
 */
export function createDropPool(capacity = 64, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const capNum = isNum(capacity) ? capacity : (isNum(o.capacity) ? o.capacity : DROP_POOL_DEFAULTS.capacity);
  const cap = clamp(Math.floor(capNum), 1, 1024);
  const gravity = optNum(o, 'gravity', DROP_POOL_DEFAULTS.gravity, 0.1, 500);
  const restitution = optNum(o, 'restitution', DROP_POOL_DEFAULTS.restitution, 0, 0.95);
  const maxBounces = Math.floor(optNum(o, 'maxBounces', DROP_POOL_DEFAULTS.maxBounces, 0, DROP_DEFAULTS.maxBouncesCap));
  const sleepVy = optNum(o, 'sleepVy', DROP_POOL_DEFAULTS.sleepVy, 0.01, 100);
  const groundFriction = optNum(o, 'groundFriction', DROP_POOL_DEFAULTS.groundFriction, 0, 1);
  const ground = optNum(o, 'ground', DROP_POOL_DEFAULTS.ground, -MAX_COORD, MAX_COORD);
  const spawnY = optNum(o, 'spawnY', DROP_POOL_DEFAULTS.spawnY, 0, 100);
  const spawnVy = optNum(o, 'spawnVy', DROP_POOL_DEFAULTS.spawnVy, -1000, 1000);
  const maxDt = optNum(o, 'maxDt', DROP_POOL_DEFAULTS.maxDt, 0.0001, 0.25);

  const px = new Float32Array(cap);
  const py = new Float32Array(cap);
  const pz = new Float32Array(cap);
  const pvx = new Float32Array(cap);
  const pvy = new Float32Array(cap);
  const pvz = new Float32Array(cap);
  const ptime = new Float32Array(cap);
  const pspin = new Float32Array(cap);   // 렌더 회전각(라디안) — writeLootInstances 가 사용
  const pspinV = new Float32Array(cap);
  const pbounce = new Uint8Array(cap);
  const pflag = new Uint8Array(cap);
  const free = new Int32Array(cap);
  for (let i = 0; i < cap; i += 1) free[i] = cap - 1 - i;
  let freeTop = cap;

  const pool = {
    capacity: cap,
    gravity, restitution, maxBounces, sleepVy, groundFriction, ground, spawnY, spawnVy, maxDt,
    x: px, y: py, z: pz, vx: pvx, vy: pvy, vz: pvz, time: ptime, spin: pspin, spinV: pspinV,
    bounces: pbounce, flags: pflag,
    activeCount: 0, sleepingCount: 0, lastMoved: 0, lastSlept: 0,

    spawn(ox, oy, oz, svx, svy, svz) {
      if (freeTop <= 0) return -1;
      freeTop -= 1;
      const i = free[freeTop];
      px[i] = safeCoord(ox);
      py[i] = isNum(oy) ? clamp(oy, ground, MAX_COORD) : clamp(ground + spawnY, ground, MAX_COORD);
      pz[i] = safeCoord(oz);
      pvx[i] = clamp(num(svx), -DROP_DEFAULTS.maxSpeed, DROP_DEFAULTS.maxSpeed);
      pvy[i] = isNum(svy) ? clamp(svy, -DROP_DEFAULTS.maxSpeed, DROP_DEFAULTS.maxSpeed) : spawnVy;
      pvz[i] = clamp(num(svz), -DROP_DEFAULTS.maxSpeed, DROP_DEFAULTS.maxSpeed);
      pbounce[i] = 0;
      ptime[i] = 0;
      pspin[i] = 0;
      pspinV[i] = 8;
      pflag[i] = DROP_FLAG_ACTIVE;
      pool.activeCount += 1;
      return i;
    },

    release(i) {
      const idx = Math.floor(num(i, -1));
      if (idx < 0 || idx >= cap) return false;
      if (!(pflag[idx] & DROP_FLAG_ACTIVE)) return false;
      pflag[idx] = 0;
      pvy[idx] = 0; pvx[idx] = 0; pvz[idx] = 0;
      free[freeTop] = idx;
      freeTop += 1;
      pool.activeCount -= 1;
      return true;
    },

    clear() {
      for (let i = 0; i < cap; i += 1) pflag[i] = 0;
      for (let i = 0; i < cap; i += 1) free[i] = cap - 1 - i;
      freeTop = cap;
      pool.activeCount = 0;
      pool.sleepingCount = 0;
      pool.lastMoved = 0;
      pool.lastSlept = 0;
    },

    get(i, out) {
      const idx = Math.floor(num(i, -1));
      const res = out && typeof out === 'object' ? out : {};
      if (idx < 0 || idx >= cap || !(pflag[idx] & DROP_FLAG_ACTIVE)) return null;
      res.x = px[idx]; res.y = py[idx]; res.z = pz[idx];
      res.vx = pvx[idx]; res.vy = pvy[idx]; res.vz = pvz[idx];
      res.bounces = pbounce[idx]; res.flags = pflag[idx]; res.time = ptime[idx]; res.spin = pspin[idx];
      return res;
    },

    /** 반경 r 안의 첫 활성 항목 인덱스(없으면 -1). onlyResting=true 면 안착(sleep)한 것만(클로드 findLoot 흡수). */
    find(x, z, r, onlyResting) {
      if (!isNum(x) || !isNum(z)) return -1;
      const rad = clamp(num(r, 0), 0, MAX_COORD);
      const r2 = rad * rad;
      for (let i = 0; i < cap; i += 1) {
        const fl = pflag[i];
        if (!(fl & DROP_FLAG_ACTIVE)) continue;
        if (onlyResting && !(fl & DROP_FLAG_SLEEP)) continue;
        const dx = px[i] - x;
        const dz = pz[i] - z;
        if (dx * dx + dz * dz <= r2) return i;
      }
      return -1;
    },

    /** THREE.InstancedMesh.instanceMatrix.array 에 활성 항목만 앞에서부터 압축 기록(할당 없음). */
    writeInstances(mesh, scale = 1) {
      return writeLootInstances(pool, mesh, scale);
    },

    step(dt) {
      const d = isNum(dt) ? clamp(dt, 0, maxDt) : 0;
      let moved = 0;
      let sleeping = 0;
      if (d > 0) {
        const a = 0.5 * gravity;
        const spinEase = clamp(d * 60, 0, 1) * 0.02;
        for (let i = 0; i < cap; i += 1) {
          const fl = pflag[i];
          if (!(fl & DROP_FLAG_ACTIVE)) continue;
          if (fl & DROP_FLAG_SLEEP) {
            // sleep — 물리 연산 제외. 시각용 회전만 천천히 계속(클로드 원본과 동일).
            pspin[i] += 1.2 * d;
            sleeping += 1;
            continue;
          }
          pspin[i] += pspinV[i] * d;
          pspinV[i] += (1.2 - pspinV[i]) * spinEase;
          let lx = px[i];
          let ly = py[i];
          let lz = pz[i];
          let lvx = pvx[i];
          let lvy = pvy[i];
          let lvz = pvz[i];
          let b = pbounce[i];
          let t = ptime[i];
          let rested = false;
          let remaining = d;
          let guard = 0;
          while (remaining > 1e-12 && !rested && guard < 32) {
            guard += 1;
            if (ly <= ground + 1e-5 && lvy <= 0) {
              ly = ground;
              const rebound = Math.abs(lvy) * restitution;
              if (b < maxBounces && rebound > sleepVy) {
                lvy = rebound; lvx *= groundFriction; lvz *= groundFriction; b += 1;
              } else {
                lvy = 0; lvx = 0; lvz = 0; rested = true;
              }
              continue;
            }
            const c = Math.max(0, ly - ground);
            const disc = lvy * lvy + 4 * a * c;
            const tHit = (lvy + Math.sqrt(Math.max(0, disc))) / (2 * a);
            if (!isNum(tHit) || tHit <= 1e-9 || tHit >= remaining) {
              const tt = remaining;
              ly = ly + lvy * tt - a * tt * tt;
              lvy = lvy - gravity * tt;
              lx += lvx * tt; lz += lvz * tt; t += tt;
              if (ly < ground) ly = ground;
              remaining = 0;
            } else {
              lx += lvx * tHit; lz += lvz * tHit; t += tHit;
              const vImpact = lvy - gravity * tHit;
              ly = ground;
              remaining -= tHit;
              const rebound = Math.abs(vImpact) * restitution;
              if (b < maxBounces && rebound > sleepVy) {
                lvy = rebound; lvx *= groundFriction; lvz *= groundFriction; b += 1;
              } else {
                lvy = 0; lvx = 0; lvz = 0; rested = true;
              }
            }
          }
          if (!(isNum(lx) && isNum(ly) && isNum(lz) && isNum(lvx) && isNum(lvy) && isNum(lvz))) {
            lx = 0; ly = ground; lz = 0; lvx = 0; lvy = 0; lvz = 0; rested = true;
          }
          px[i] = lx; py[i] = ly; pz[i] = lz;
          pvx[i] = lvx; pvy[i] = lvy; pvz[i] = lvz;
          pbounce[i] = b; ptime[i] = t;
          if (rested) {
            pflag[i] = fl | DROP_FLAG_SLEEP | DROP_FLAG_REST;
            sleeping += 1;
          } else {
            moved += 1;
          }
        }
      } else {
        for (let i = 0; i < cap; i += 1) if (pflag[i] & DROP_FLAG_SLEEP) sleeping += 1;
      }
      pool.sleepingCount = sleeping;
      pool.lastMoved = moved;
      pool.lastSlept = sleeping;
      return moved;
    },
  };
  return pool;
}

/**
 * 전리품 InstancedMesh 행렬 갱신(클로드 원본 writeLootInstances 흡수) — 활성 항목만 앞에서부터 압축 기록.
 * mesh.instanceMatrix.array(16 float/개체, column-major)에 Y축 회전(pool.spin)·scale·위치를 직접 쓴다.
 * THREE 의존 없음(mesh 는 instanceMatrix.array 만 있으면 됨) · 루프 할당 없음 · 기록한 개수 반환.
 */
export function writeLootInstances(pool, mesh, scale = 1) {
  if (!pool || typeof pool !== 'object' || !mesh || typeof mesh !== 'object') return 0;
  const im = mesh.instanceMatrix;
  if (!im || !im.array) return 0;
  const arr = im.array;
  if (typeof arr.length !== 'number') return 0;
  const cap = Math.floor(num(pool.capacity, 0));
  const px = pool.x; const py = pool.y; const pz = pool.z; const pspin = pool.spin; const pflag = pool.flags;
  if (!px || !py || !pz || !pspin || !pflag) return 0;
  const sBase = isNum(scale) ? scale : 1;
  const maxN = Math.min(cap, Math.floor(arr.length / 16));
  let n = 0;
  for (let i = 0; i < cap && n < maxN; i += 1) {
    if (!(pflag[i] & DROP_FLAG_ACTIVE)) continue;
    const sp = isNum(pspin[i]) ? pspin[i] : 0;
    const s = Math.sin(sp) * sBase;
    const c = Math.cos(sp) * sBase;
    const o = n * 16;
    arr[o] = c; arr[o + 1] = 0; arr[o + 2] = -s; arr[o + 3] = 0;
    arr[o + 4] = 0; arr[o + 5] = sBase; arr[o + 6] = 0; arr[o + 7] = 0;
    arr[o + 8] = s; arr[o + 9] = 0; arr[o + 10] = c; arr[o + 11] = 0;
    arr[o + 12] = num(px[i], 0); arr[o + 13] = num(py[i], 0); arr[o + 14] = num(pz[i], 0); arr[o + 15] = 1;
    n += 1;
  }
  mesh.count = n;
  im.needsUpdate = true;
  return n;
}

/* ════════════════════════════════════════════════════════════════════════════
   5. 천·망토·나뭇잎 바람 물리 — stepPendulumSway · createCapeVerlet · stepCapeVerlet
   ════════════════════════════════════════════════════════════════════════════ */
/**
 * 2차 감쇠 스프링(θ'' = k(θ_target − θ) − damping·θ')으로 망토 뒤젖힘/살랑임 각도를 진행한다.
 * state: { angle, omega, time } (time 은 바람 파동 위상용 — 호출마다 dt 만큼 증가)
 * input: { moveSpeed(≥0), wind(부호 있는 세기) }
 * opts : { k, damping, dragGain, windGain, windFreq, windPhase, windBias, windAmp, maxAngle, maxOmega, maxDt, maxSubstep }
 * 반환 : { angle, omega, time, target, windWave, accel, speed }
 */
export function stepPendulumSway(state, dt, input, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const src = state && typeof state === 'object' ? state : {};
  const inp = input && typeof input === 'object' ? input : {};
  const k = optNum(o, 'k', SWAY_DEFAULTS.k, 0.01, 200);
  const damping = optNum(o, 'damping', SWAY_DEFAULTS.damping, 0, 80);
  const dragGain = optNum(o, 'dragGain', SWAY_DEFAULTS.dragGain, 0, 5);
  const windGain = optNum(o, 'windGain', SWAY_DEFAULTS.windGain, 0, 5);
  const windFreq = optNum(o, 'windFreq', SWAY_DEFAULTS.windFreq, 0, 10);
  const windPhase = optNum(o, 'windPhase', SWAY_DEFAULTS.windPhase, -1e6, 1e6);
  const windBias = optNum(o, 'windBias', SWAY_DEFAULTS.windBias, 0, 1);
  const windAmp = optNum(o, 'windAmp', SWAY_DEFAULTS.windAmp, 0, 1);
  const maxAngle = optNum(o, 'maxAngle', SWAY_DEFAULTS.maxAngle, 0.02, SWAY_DEFAULTS.angleCeiling);
  const maxOmega = optNum(o, 'maxOmega', SWAY_DEFAULTS.maxOmega, 0.1, 100);
  const maxDt = optNum(o, 'maxDt', SWAY_DEFAULTS.maxDt, 0.0005, 0.5);
  const maxSubstep = optNum(o, 'maxSubstep', SWAY_DEFAULTS.maxSubstep, 0.0005, 0.02);
  const ceil = SWAY_DEFAULTS.angleCeiling;

  let angle = clamp(num(src.angle, 0), -ceil, ceil);
  let omega = clamp(num(src.omega, 0), -maxOmega, maxOmega);
  let time = Math.max(0, num(src.time, 0));
  const d = isNum(dt) ? clamp(dt, 0, maxDt) : 0;
  const moveSpeed = clamp(num(inp.moveSpeed, 0), 0, 100);
  const wind = clamp(num(inp.wind, 0), -10, 10);

  let windWave = windBias + windAmp * Math.sin(TAU * windFreq * time + windPhase);
  let target = clamp(moveSpeed * dragGain + windGain * wind * windWave, -maxAngle, maxAngle);
  let accel = 0;

  if (d > 0) {
    const n = Math.max(1, Math.min(2000, Math.ceil(d / maxSubstep - 1e-9)));
    const h = d / n;
    for (let i = 0; i < n; i += 1) {
      time += h;
      windWave = windBias + windAmp * Math.sin(TAU * windFreq * time + windPhase);
      target = clamp(moveSpeed * dragGain + windGain * wind * windWave, -maxAngle, maxAngle);
      accel = k * (target - angle) - damping * omega;
      omega += accel * h;
      angle += omega * h;
      if (!isNum(angle)) angle = 0;
      if (!isNum(omega)) omega = 0;
      if (angle > ceil) angle = ceil;
      else if (angle < -ceil) angle = -ceil;
      if (omega > maxOmega) omega = maxOmega;
      else if (omega < -maxOmega) omega = -maxOmega;
    }
  }

  return {
    angle: isNum(angle) ? angle : 0,
    omega: isNum(omega) ? omega : 0,
    time,
    target,
    windWave,
    accel,
    speed: moveSpeed,
  };
}

/**
 * 5노드 Float32Array Verlet 망토 리본 생성.
 * anchor: { x, y, z } (어깨/목 뒤 고정점)
 * opts  : { segLen, damping, gravity, iterations, ground, windScale, dragScale, windFreq, windPhase,
 *           windBias, windAmp, maxDt, maxSubstep, maxDisp, backSlope, widthRoot, widthTip }
 * 반환 cape: { nodes:5, pos:Float32Array(15), prev:Float32Array(15), verts:Float32Array(30),
 *              time, angle, tipX, tipY, tipZ, anchorX, anchorY, anchorZ, steps, rightX, rightZ, ...설정 }
 *   - 노드 0 = 고정 루트, 노드 1..4 = 자유 체인. 초기 자세는 아래(−Y)로 살짝 뒤(−Z)로 처진 상태.
 *   - verts: 리본 좌/우 정점 쌍(노드당 6 float, 좌3+우3) — createCapeMesh(THREE, cape, mat) 의
 *     BufferAttribute 가 이 배열을 그대로 공유한다(클로드 원본 capePos / createCapeMesh 흡수).
 */
export function createCapeVerlet(anchor, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const segLen = optNum(o, 'segLen', CAPE_DEFAULTS.segLen, 0.02, 2);
  const damping = optNum(o, 'damping', CAPE_DEFAULTS.damping, 0.5, 1);
  const gravity = optNum(o, 'gravity', CAPE_DEFAULTS.gravity, 0, 100);
  const iterations = clamp(Math.floor(num(o.iterations, CAPE_DEFAULTS.iterations)), 1, 8);
  const ground = optNum(o, 'ground', CAPE_DEFAULTS.ground, -MAX_COORD, MAX_COORD);
  const windScale = optNum(o, 'windScale', CAPE_DEFAULTS.windScale, 0, 100);
  const dragScale = optNum(o, 'dragScale', CAPE_DEFAULTS.dragScale, 0, 100);
  const windFreq = optNum(o, 'windFreq', CAPE_DEFAULTS.windFreq, 0, 10);
  const windPhase = optNum(o, 'windPhase', CAPE_DEFAULTS.windPhase, -1e6, 1e6);
  const windBias = optNum(o, 'windBias', CAPE_DEFAULTS.windBias, 0, 1);
  const windAmp = optNum(o, 'windAmp', CAPE_DEFAULTS.windAmp, 0, 1);
  const maxDt = optNum(o, 'maxDt', CAPE_DEFAULTS.maxDt, 0.001, 0.1);
  const maxSubstep = optNum(o, 'maxSubstep', CAPE_DEFAULTS.maxSubstep, 0.002, 0.05);
  const maxDisp = optNum(o, 'maxDisp', CAPE_DEFAULTS.maxDisp, 0.01, 5);
  const backSlope = optNum(o, 'backSlope', CAPE_DEFAULTS.backSlope, 0, 1);
  const widthRoot = optNum(o, 'widthRoot', CAPE_DEFAULTS.widthRoot, 0, 5);
  const widthTip = optNum(o, 'widthTip', CAPE_DEFAULTS.widthTip, 0, 5);
  const flutter = optNum(o, 'flutter', CAPE_DEFAULTS.flutter, 0, 20);

  const a = anchor && typeof anchor === 'object' ? anchor : {};
  const ax = safeCoord(a.x);
  const ay = clamp(num(a.y, 1.3), ground, MAX_COORD);
  const az = safeCoord(a.z);
  const nodes = CAPE_NODES;
  const pos = new Float32Array(nodes * 3);
  const prev = new Float32Array(nodes * 3);
  const verts = new Float32Array(nodes * 6);
  const cosB = Math.sqrt(Math.max(0, 1 - backSlope * backSlope));
  const dy = segLen * cosB;
  const dz = segLen * backSlope;
  for (let i = 0; i < nodes; i += 1) {
    const k = i * 3;
    const x0 = ax;
    const y0 = Math.max(ground, ay - dy * i);
    const z0 = az - dz * i;
    pos[k] = x0; pos[k + 1] = y0; pos[k + 2] = z0;
    prev[k] = x0; prev[k + 1] = y0; prev[k + 2] = z0;
  }
  const cape = {
    nodes, segLen, damping, gravity, iterations, ground, windScale, dragScale,
    windFreq, windPhase, windBias, windAmp, maxDt, maxSubstep, maxDisp, backSlope,
    widthRoot, widthTip, flutter,
    pos, prev, verts, rightX: 1, rightZ: 0,
    time: 0, steps: 0, angle: 0,
    tipX: pos[(nodes - 1) * 3], tipY: pos[(nodes - 1) * 3 + 1], tipZ: pos[(nodes - 1) * 3 + 2],
    anchorX: ax, anchorY: ay, anchorZ: az,
  };
  writeCapeVertices(cape);
  updateCapeDiagnostics(cape);
  return cape;
}

/** 리본 좌/우 정점 쌍(노드당 6 float)을 pos·right·폭으로부터 제자리 갱신(할당 없음). */
function writeCapeVertices(cape) {
  const pos = cape.pos;
  const verts = cape.verts;
  const nodes = cape.nodes;
  const rx = cape.rightX;
  const rz = cape.rightZ;
  const w0 = cape.widthRoot;
  const w1 = cape.widthTip;
  const denom = nodes > 1 ? nodes - 1 : 1;
  for (let i = 0; i < nodes; i += 1) {
    const k = i * 3;
    const v = i * 6;
    const half = (w0 + (w1 - w0) * (i / denom)) * 0.5;
    const hx = rx * half;
    const hz = rz * half;
    const y = pos[k + 1];
    verts[v] = pos[k] - hx; verts[v + 1] = y; verts[v + 2] = pos[k + 2] - hz;
    verts[v + 3] = pos[k] + hx; verts[v + 4] = y; verts[v + 5] = pos[k + 2] + hz;
  }
  return cape;
}

function updateCapeDiagnostics(cape) {
  const pos = cape.pos;
  const nodes = cape.nodes;
  const k = (nodes - 1) * 3;
  const rootX = pos[0];
  const rootY = pos[1];
  const rootZ = pos[2];
  const tx = pos[k];
  const ty = pos[k + 1];
  const tz = pos[k + 2];
  cape.tipX = tx; cape.tipY = ty; cape.tipZ = tz;
  const hx = tx - rootX;
  const hz = tz - rootZ;
  const horiz = Math.hypot(hx, hz);
  const vert = Math.max(1e-4, rootY - ty);
  cape.angle = Math.atan2(horiz, vert);
  return cape;
}

function resetCapeHanging(cape, ax, ay, az) {
  const pos = cape.pos;
  const prev = cape.prev;
  const nodes = cape.nodes;
  const cosB = Math.sqrt(Math.max(0, 1 - cape.backSlope * cape.backSlope));
  const dy = cape.segLen * cosB;
  const dz = cape.segLen * cape.backSlope;
  for (let i = 0; i < nodes; i += 1) {
    const k = i * 3;
    const x0 = ax;
    const y0 = Math.max(cape.ground, ay - dy * i);
    const z0 = az - dz * i;
    pos[k] = x0; pos[k + 1] = y0; pos[k + 2] = z0;
    prev[k] = x0; prev[k + 1] = y0; prev[k + 2] = z0;
  }
  writeCapeVertices(cape);
}

/**
 * 5노드 Verlet 망토 리본 1스텝(제자리 갱신 · 할당 없음 · 같은 cape 객체 반환).
 * anchor: { x, y, z } 루트 고정점(생략 시 직전 앵커 유지)
 * motion: { vx, vz, windX, windZ, rightX?, rightZ? } — 캐릭터 속도·바람·오른쪽 단위벡터(리본 폭 방향).
 *   이동 속도 반대 방향으로 공기저항(뒤젖힘) + 바람 파동(windBias + windAmp·sin) 반응, 중력 −Y, 지면 클램프.
 *   거리 제약은 클로드 원본처럼 i=1 은 루트 고정(자식 100%), i>1 은 부모·자식 50:50 분배(운동량 보존 → 에너지 주입 방지).
 */
export function stepCapeVerlet(cape, dt, anchor, motion) {
  if (!cape || typeof cape !== 'object' || !(cape.pos instanceof Float32Array) || !(cape.prev instanceof Float32Array)) return cape;
  const nodes = cape.nodes;
  const pos = cape.pos;
  const prev = cape.prev;
  const ground = cape.ground;
  const segLen = cape.segLen;
  const damping = cape.damping;
  const gravity = cape.gravity;
  const iterations = cape.iterations;
  const maxDisp = cape.maxDisp;
  const maxDt = cape.maxDt;
  const maxSubstep = cape.maxSubstep;
  if (!(cape.verts instanceof Float32Array)) cape.verts = new Float32Array(nodes * 6);

  const aObj = anchor && typeof anchor === 'object' ? anchor : null;
  const ax = aObj && isNum(aObj.x) ? safeCoord(aObj.x) : cape.anchorX;
  const ay = aObj && isNum(aObj.y) ? clamp(aObj.y, ground, MAX_COORD) : cape.anchorY;
  const az = aObj && isNum(aObj.z) ? safeCoord(aObj.z) : cape.anchorZ;
  cape.anchorX = ax; cape.anchorY = ay; cape.anchorZ = az;

  const m = motion && typeof motion === 'object' ? motion : null;
  const mvx = m ? clamp(num(m.vx, 0), -100, 100) : 0;
  const mvz = m ? clamp(num(m.vz, 0), -100, 100) : 0;
  const windX = m ? clamp(num(m.windX, 0), -50, 50) : 0;
  const windZ = m ? clamp(num(m.windZ, 0), -50, 50) : 0;
  if (m && isNum(m.rightX) && isNum(m.rightZ)) {
    const rl = Math.hypot(m.rightX, m.rightZ);
    if (rl > 1e-6) { cape.rightX = m.rightX / rl; cape.rightZ = m.rightZ / rl; }
  }
  const rightX = isNum(cape.rightX) ? cape.rightX : 1;
  const rightZ = isNum(cape.rightZ) ? cape.rightZ : 0;
  const flutterAmp = isNum(cape.flutter) ? cape.flutter : CAPE_DEFAULTS.flutter;

  const d = isNum(dt) ? clamp(dt, 0, maxDt) : 0;
  if (d <= 0) {
    pos[0] = ax; pos[1] = ay; pos[2] = az;
    prev[0] = ax; prev[1] = ay; prev[2] = az;
    writeCapeVertices(cape);
    updateCapeDiagnostics(cape);
    return cape;
  }

  // fail-closed: 기존 노드에 비유한 값이 있으면 앵커 기준 처진 자세로 복구
  let bad = false;
  for (let i = 0; i < nodes * 3; i += 1) {
    if (!isNum(pos[i]) || !isNum(prev[i])) { bad = true; break; }
  }
  if (bad) resetCapeHanging(cape, ax, ay, az);

  const n = Math.max(1, Math.min(4, Math.ceil(d / maxSubstep - 1e-9)));
  const h = d / n;
  const dt2 = h * h;
  const invNodes = 1 / (nodes - 1);
  let time = cape.time;

  const dampH = Math.pow(damping, h * 60); // damping 은 60Hz 1스텝 기준 계수 → 서브스텝 h 로 시간 정규화
  for (let s = 0; s < n; s += 1) {
    time += h;
    const wave = cape.windBias + cape.windAmp * Math.sin(TAU * cape.windFreq * time + cape.windPhase);
    // 상대 공기 속도 = 바람 − 캐릭터 이동속도 (이동 반대 방향으로 망토가 뒤젖힘)
    const airX = (windX - mvx * cape.dragScale) * cape.windScale * wave;
    const airZ = (windZ - mvz * cape.dragScale) * cape.windScale * wave;

    // 루트 고정
    pos[0] = ax; pos[1] = ay; pos[2] = az;
    prev[0] = ax; prev[1] = ay; prev[2] = az;

    for (let i = 1; i < nodes; i += 1) {
      const k = i * 3;
      const w = i * invNodes;
      const curX = pos[k];
      const curY = pos[k + 1];
      const curZ = pos[k + 2];
      let velX = (curX - prev[k]) * dampH;
      let velY = (curY - prev[k + 1]) * dampH;
      let velZ = (curZ - prev[k + 2]) * dampH;
      const vlen = Math.hypot(velX, velY, velZ);
      if (vlen > maxDisp) {
        const sc = maxDisp / vlen;
        velX *= sc; velY *= sc; velZ *= sc;
      }
      // 측면 미세 펄럭임(가속도) — 바람 파동·이동과 무관하게 천이 살랑이는 디테일
      const fl = Math.sin(time * 6 + i * 0.9) * flutterAmp * i * dt2;
      prev[k] = curX; prev[k + 1] = curY; prev[k + 2] = curZ;
      pos[k] = curX + velX + airX * w * dt2 + rightX * fl;
      pos[k + 1] = curY + velY - gravity * dt2;
      pos[k + 2] = curZ + velZ + airZ * w * dt2 + rightZ * fl;
    }

    // 거리 제약(체인) — 코너 반복. i=1 은 루트 고정, i>1 은 부모·자식 50:50(운동량 보존).
    for (let it = 0; it < iterations; it += 1) {
      for (let i = 1; i < nodes; i += 1) {
        const k = i * 3;
        const pk = k - 3;
        let dx = pos[k] - pos[pk];
        let dy = pos[k + 1] - pos[pk + 1];
        let dz = pos[k + 2] - pos[pk + 2];
        let dist = Math.hypot(dx, dy, dz);
        if (dist < 1e-6) { dx = 0; dy = -1; dz = 0; dist = 1e-6; }
        const f = (dist - segLen) / dist;
        if (i === 1) {
          pos[k] -= dx * f;
          pos[k + 1] -= dy * f;
          pos[k + 2] -= dz * f;
        } else {
          pos[k] -= dx * f * 0.5;
          pos[k + 1] -= dy * f * 0.5;
          pos[k + 2] -= dz * f * 0.5;
          pos[pk] += dx * f * 0.5;
          pos[pk + 1] += dy * f * 0.5;
          pos[pk + 2] += dz * f * 0.5;
        }
      }
    }

    // 지면 클램프 + 비유한 가드
    for (let i = 1; i < nodes; i += 1) {
      const k = i * 3;
      if (!isNum(pos[k]) || !isNum(pos[k + 1]) || !isNum(pos[k + 2])) {
        resetCapeHanging(cape, ax, ay, az);
        time = cape.time;
        break;
      }
      if (pos[k + 1] < ground) pos[k + 1] = ground;
    }
    pos[0] = ax; pos[1] = ay; pos[2] = az;
  }

  cape.time = time;
  cape.steps += n;
  writeCapeVertices(cape);
  updateCapeDiagnostics(cape);
  return cape;
}

/**
 * 망토 메쉬 생성(클로드 원본 createCapeMesh 흡수 · THREE 는 인자 주입 → import 없음).
 * cape.verts(Float32Array(30))를 복사 없이 BufferAttribute 로 공유(DynamicDrawUsage) + 스트립 인덱스.
 * THREE 가 부적합하면 null(fail-closed).
 */
export function createCapeMesh(THREE, cape, material) {
  if (!THREE || typeof THREE !== 'object' || !cape || !(cape.verts instanceof Float32Array)) return null;
  if (typeof THREE.BufferAttribute !== 'function' || typeof THREE.BufferGeometry !== 'function' || typeof THREE.Mesh !== 'function') return null;
  const nodes = Math.floor(num(cape.nodes, CAPE_NODES));
  if (nodes < 2 || cape.verts.length < nodes * 6) return null;
  const attr = new THREE.BufferAttribute(cape.verts, 3);
  if (typeof attr.setUsage === 'function' && THREE.DynamicDrawUsage !== undefined) attr.setUsage(THREE.DynamicDrawUsage);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', attr);
  const idx = [];
  for (let i = 0; i < nodes - 1; i += 1) {
    const a = i * 2; const b = a + 1; const c2 = a + 2; const d = a + 3;
    idx.push(a, c2, b, b, c2, d);
  }
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.userData.posAttr = attr;
  return mesh;
}

/** 망토 메쉬 갱신 표시(정점 갱신 + 노멀 재계산) — createCapeMesh 로 만든 mesh 전용. */
export function updateCapeMesh(mesh) {
  if (!mesh || !mesh.userData || !mesh.userData.posAttr) return false;
  mesh.userData.posAttr.needsUpdate = true;
  if (mesh.geometry && typeof mesh.geometry.computeVertexNormals === 'function') mesh.geometry.computeVertexNormals();
  return true;
}
