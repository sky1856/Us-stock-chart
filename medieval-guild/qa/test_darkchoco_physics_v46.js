// test_darkchoco_physics_v46.js — 《다크 솔트》 다크초코 3D 엔진 v4.6 「자체 경량 물리 모듈」 Node 단위 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_darkchoco_physics_v46.js
//
//  · slerpYaw / stepCharacterMotion: 가속·감속 연속성, 프레임률 무관, 최단 각도 회전, fail-closed
//  · resolveSlideCollision: 깊이 밀어내기(pen+0.001), 벽 슬라이딩 끼임 0, 서브스텝 관통 방지, OBB 로컬 변환·내부 탈출,
//    CSR 4m 그리드 == 브루트포스 동치, 보정 이동 속도·yaw
//  · applyImpulse / stepBodyImpulse: 질량별 넉백 차이(1.0/1.3/2.5/6.0), 지수 감쇠, 장애물 반발/정지
//  · createDropArc / stepDropArc: 포물선 상승·2~3회 바운스 안착, 프레임률 무관, fail-closed
//  · createDropPool: Float32Array SoA + sleep(|vy|<1.5) 시 연산 제외
//  · stepPendulumSway: 2차 감쇠 스프링 안정성, 바람 파동·이동 반응
//  · createCapeVerlet / stepCapeVerlet: 5노드 Float32Array Verlet, 뒤젖힘·바람·제약 유지·fail-closed
//  · createFixedStepRunner / interpolateCharacterState: STEP 1/60 · MAX_FRAME 0.05 · MAX_STEPS 3 + alpha 보간
//  · 정적 규율: Math.random·import·DOM 없음, 입력 불변(동결 입력 통과)
import { readFileSync } from 'node:fs';
import {
  MODULE_ID, MODULE_VERSION, TAU, MAX_COORD,
  MASS_PRESETS, MASS_PRESET_KEYS, DEFAULT_MASS,
  MOTION_DEFAULTS, SLIDE_DEFAULTS, IMPULSE_DEFAULTS, DROP_DEFAULTS, DROP_POOL_DEFAULTS, SWAY_DEFAULTS,
  CAPE_NODES, CAPE_DEFAULTS, FIXED_STEP,
  DEPENETRATION_SKIN, SUBSTEP_FACTOR, GRID_CELL_SIZE,
  DROP_FLAG_ACTIVE, DROP_FLAG_SLEEP, DROP_FLAG_REST,
  wrapAngle, slerpYaw, createFixedStepRunner, interpolateCharacterState,
  stepCharacterMotion, buildStaticGrid, resolveSlideCollision,
  applyImpulse, stepBodyImpulse,
  createDropArc, stepDropArc, createDropPool, writeLootInstances,
  stepPendulumSway, createCapeVerlet, stepCapeVerlet, createCapeMesh, updateCapeMesh,
} from '../src/dungeon/darkchoco_physics_v46.js';

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name); }
}
const near = (a, b, eps = 1e-9) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
const allFinite = (obj) => {
  if (typeof obj === 'number') return Number.isFinite(obj);
  if (!obj || typeof obj !== 'object') return true;
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (typeof v === 'number' && !Number.isFinite(v)) return false;
    if (ArrayBuffer.isView(v)) { for (let i = 0; i < v.length; i += 1) if (!Number.isFinite(v[i])) return false; }
  }
  return true;
};

/* ════════════════ 정적 규율 (import·Math.random·DOM 없음) ════════════════ */
const SOURCE = readFileSync(new URL('../src/dungeon/darkchoco_physics_v46.js', import.meta.url), 'utf8');
check('소스: Math.random 없음', !SOURCE.includes('Math.random('));
check('소스: import 문 없음', !/^\s*import\s/m.test(SOURCE) && !/from\s+['".]/.test(SOURCE) && !/^\s*export\s+\*\s+from/m.test(SOURCE));
check('소스: export from 재수출 없음', !/export\s+\*?\s*\{[^}]*\}\s*from/.test(SOURCE));
check('소스: document./window. 없음', !SOURCE.includes('document.') && !SOURCE.includes('window.'));
check('소스: Date.now/performance.now 없음', !SOURCE.includes('Date.now') && !SOURCE.includes('performance.now'));
check('MODULE_ID', MODULE_ID === 'darkchoco_physics_v46');
check('MODULE_VERSION', MODULE_VERSION === '46.0.0');
check('상수: GRID_CELL_SIZE 4m', GRID_CELL_SIZE === 4);
check('상수: DEPENETRATION_SKIN 0.001', DEPENETRATION_SKIN === 0.001);
check('상수: SUBSTEP_FACTOR 0.5', SUBSTEP_FACTOR === 0.5);

/* ════════════════ 질량 프리셋 ════════════════ */
check('질량 프리셋 해골 1.0', MASS_PRESETS.skeleton === 1.0);
check('질량 프리셋 영웅 1.3', MASS_PRESETS.hero === 1.3);
check('질량 프리셋 중갑 정예 2.5', MASS_PRESETS.elite === 2.5);
check('질량 프리셋 보스 6.0', MASS_PRESETS.boss === 6.0);
check('질량 프리셋 키 4종 고정', JSON.stringify(MASS_PRESET_KEYS) === JSON.stringify(['skeleton', 'hero', 'elite', 'boss']));
check('질량 프리셋 동결', Object.isFrozen(MASS_PRESETS) && Object.isFrozen(MASS_PRESET_KEYS));
check('DEFAULT_MASS 1.0', DEFAULT_MASS === 1.0);
check('기본 파라미터 동결', Object.isFrozen(MOTION_DEFAULTS) && Object.isFrozen(SLIDE_DEFAULTS) && Object.isFrozen(IMPULSE_DEFAULTS)
  && Object.isFrozen(DROP_DEFAULTS) && Object.isFrozen(DROP_POOL_DEFAULTS) && Object.isFrozen(SWAY_DEFAULTS)
  && Object.isFrozen(CAPE_DEFAULTS) && Object.isFrozen(FIXED_STEP));

/* ════════════════ 각도 유틸 · slerpYaw ════════════════ */
check('wrapAngle(TAU+0.5)=0.5', near(wrapAngle(TAU + 0.5), 0.5));
check('wrapAngle(-TAU-0.5)=-0.5', near(wrapAngle(-TAU - 0.5), -0.5));
check('wrapAngle(π)=π', near(wrapAngle(Math.PI), Math.PI));
check('wrapAngle(-π)=π', near(wrapAngle(-Math.PI), Math.PI));
check('wrapAngle(NaN)=0', wrapAngle(NaN) === 0 && wrapAngle(Infinity) === 0);
check('slerpYaw 끝점 0/1', near(slerpYaw(0, Math.PI / 2, 0), 0) && near(slerpYaw(0, Math.PI / 2, 1), Math.PI / 2));
check('slerpYaw 중간', near(slerpYaw(0, Math.PI / 2, 0.5), Math.PI / 4));
// ±π 경계 최단 경로: 3.0 → -3.0 은 +0.283 rad 만 돌아야 한다(먼 쪽 -6.0 금지)
const yMid = slerpYaw(3.0, -3.0, 0.5);
check('slerpYaw ±π 최단 경로', Math.abs(Math.abs(yMid) - Math.PI) < 1e-9);
check('slerpYaw 먼 각도 정규화', near(slerpYaw(0, 100 * TAU + 1, 1), 1, 1e-9));
check('slerpYaw alpha 클램프', near(slerpYaw(0, 1, 5), 1) && near(slerpYaw(0, 1, -2), 0));
check('slerpYaw fail-closed', allFinite({ a: slerpYaw(NaN, 1, 0.5), b: slerpYaw(0, Infinity, 0.5), c: slerpYaw(0, 1, NaN), d: slerpYaw(1e308, -1e308, 0.5) }));
check('slerpYaw NaN from→0에서 출발', near(slerpYaw(NaN, 0.4, 1), 0.4));
check('slerpYaw NaN alpha→회전 없음', near(slerpYaw(0.3, 2.0, NaN), 0.3));

/* ════════════════ 1. stepCharacterMotion ════════════════ */
{
  // 가속 연속성: 정지 → 목표 (dirX 1, speed 4)
  const dt = 1 / 60;
  const cmd = { dirX: 1, dirZ: 0, speed: 4 };
  let c = { x: 0, z: 0, vx: 0, vz: 0, yaw: Math.PI / 2, radius: 0.45 };
  const speeds = [];
  const deltas = [];
  let prevSpeed = 0;
  for (let i = 0; i < 120; i += 1) {
    c = stepCharacterMotion(c, cmd, dt);
    speeds.push(c.speed);
    deltas.push(c.speed - prevSpeed);
    prevSpeed = c.speed;
  }
  check('이동: 첫 프레임 즉시 목표속도 아님(부드러운 가속)', speeds[0] > 0 && speeds[0] < 4 * 0.5);
  check('이동: 속도 단조 증가', speeds.every((v, i) => i === 0 || v >= speeds[i - 1] - 1e-12));
  check('이동: 가속 증분 단조 감소(연속성)', deltas.every((d, i) => i === 0 || d <= deltas[i - 1] + 1e-12));
  check('이동: 프레임 점프 없음(≤ accel 기대치)', deltas[0] < 4 * (1 - Math.exp(-MOTION_DEFAULTS.accel * dt)) + 1e-9);
  check('이동: 1.5초 후 목표속도 수렴', Math.abs(speeds[speeds.length - 1] - 4) < 0.01);
  check('이동: +x 방향 yaw=π/2 수렴', Math.abs(wrapAngle(c.yaw - Math.PI / 2)) < 0.01);
  check('이동: 위치 적분(+)', c.x > 4 && Math.abs(c.z) < 1e-9);
  check('이동: fromX/fromZ 기록', c.fromX <= c.x && c.fromX >= 0 && c.fromZ === 0);

  // 회전 연속성: 45° → 135° 최대 증분 감소
  let r = { x: 0, z: 0, vx: 0, vz: 0, yaw: 0 };
  const yawDeltas = [];
  let pyaw = 0;
  for (let i = 0; i < 60; i += 1) {
    r = stepCharacterMotion(r, { dirX: -1, dirZ: 1, speed: 3 }, dt);
    yawDeltas.push(Math.abs(wrapAngle(r.yaw - pyaw)));
    pyaw = r.yaw;
  }
  check('회전: yaw 증분 단조 감소', yawDeltas.every((d, i) => i === 0 || d <= yawDeltas[i - 1] + 1e-12));
  check('회전: 최단 경로(1프레임 증분 < π/4)', yawDeltas[0] < Math.PI / 4);
  check('회전: 목표 atan2(-1,1)=-π/4 수렴', Math.abs(wrapAngle(r.yaw - (-Math.PI / 4))) < 0.02);

  // ±π 경계 최단 회전: yaw -3.0 → faceYaw +3.0
  let w = { x: 0, z: 0, vx: 0, vz: 0, yaw: -3.0 };
  w = stepCharacterMotion(w, { dirX: 0, dirZ: 0, speed: 0, faceYaw: 3.0 }, dt);
  check('회전: ±π 경계 최단(작은 turnDelta)', Math.abs(w.turnDelta) < 0.2 && w.yaw < -3.0);
  check('회전: faceYaw 강제가 이동 방향보다 우선', (() => {
    const f = stepCharacterMotion({ x: 0, z: 0, vx: 0, vz: 0, yaw: 0 }, { dirX: 1, dirZ: 0, speed: 4, faceYaw: 0 }, dt);
    return Math.abs(f.yaw) < 1e-9 && f.vx > 0;
  })());

  // 감속(마찰) 지수 법칙
  let d = { x: 0, z: 0, vx: 0, vz: 0, yaw: 0 };
  for (let i = 0; i < 120; i += 1) d = stepCharacterMotion(d, { dirX: 1, dirZ: 0, speed: 6 }, dt);
  const v0 = d.speed;
  check('감속 준비: 목표 근접', Math.abs(v0 - 6) < 0.01);
  const d1 = stepCharacterMotion(d, {}, dt);
  check('감속: e^{-decel·dt} 법칙', near(d1.speed, v0 * Math.exp(-MOTION_DEFAULTS.decel * dt), 1e-9));
  check('감속: 속도 감소', d1.speed < v0);
  let dRun = d;
  for (let i = 0; i < 240; i += 1) dRun = stepCharacterMotion(dRun, {}, dt);
  check('감속: 정지 스냅(속도 0·moving false)', dRun.speed === 0 && dRun.moving === false);
  const xStop = dRun.x;
  const dAfter = stepCharacterMotion(dRun, {}, dt);
  check('감속: 정지 후 위치 고정', dAfter.x === xStop);

  // 초과 속도 감속
  const fast = stepCharacterMotion({ x: 0, z: 0, vx: 10, vz: 0, yaw: 0 }, { dirX: 1, dirZ: 0, speed: 4 }, dt);
  check('초과 속도: 감속(decel) 법칙', near(fast.speed, 4 + (10 - 4) * Math.exp(-MOTION_DEFAULTS.decel * dt), 1e-9));

  // 프레임률 무관(해석적 적분): 0.5초 후 동일
  const runFor = (stepDt, total, st0, cm) => {
    let s = st0;
    const n = Math.round(total / stepDt);
    for (let i = 0; i < n; i += 1) s = stepCharacterMotion(s, cm, stepDt);
    return s;
  };
  const init = { x: 0, z: 0, vx: 0, vz: 0, yaw: 0 };
  const cmdiag = { dirX: 0.6, dirZ: 0.8, speed: 5 };
  const f30 = runFor(1 / 30, 0.5, init, cmdiag);
  const f60 = runFor(1 / 60, 0.5, init, cmdiag);
  const f120 = runFor(1 / 120, 0.5, init, cmdiag);
  check('이동: 30/60/120Hz 위치·속도 일치', near(f30.x, f60.x, 1e-9) && near(f60.x, f120.x, 1e-9)
    && near(f30.z, f120.z, 1e-9) && near(f30.vx, f120.vx, 1e-9) && near(f30.vz, f120.vz, 1e-9)
    && near(f30.yaw, f120.yaw, 1e-9));

  // 목표 속도 직접 지정 + maxSpeed 클램프
  const direct = stepCharacterMotion(init, { vx: 100, vz: 0 }, dt);
  check('목표 속도 직접 + maxSpeed 클램프', direct.speed <= MOTION_DEFAULTS.maxSpeed + 1e-9 && direct.vx > 0);
  const dirCap = runFor(1 / 60, 1.0, init, { dirX: 0, dirZ: 1, speed: 999 });
  check('dir speed maxSpeed 클램프', Math.abs(dirCap.speed - MOTION_DEFAULTS.maxSpeed) < 0.02);

  // dt 경계 + fail-closed
  const frozen = Object.freeze({ x: 1, z: 2, vx: 3, vz: 4, yaw: 0.5 });
  const zero = stepCharacterMotion(frozen, Object.freeze({ dirX: 1, dirZ: 0, speed: 4 }), 0);
  check('이동: dt 0 → 변화 없음', zero.x === 1 && zero.z === 2 && zero.vx === 3 && zero.vz === 4 && zero.yaw === 0.5);
  check('이동: 입력 동결 불변', frozen.x === 1 && frozen.vx === 3);
  const neg = stepCharacterMotion(frozen, { dirX: 1, dirZ: 0, speed: 4 }, -1);
  check('이동: 음수 dt → 변화 없음', neg.x === 1 && neg.vx === 3);
  const nanDt = stepCharacterMotion(frozen, { dirX: 1, dirZ: 0, speed: 4 }, NaN);
  check('이동: NaN dt → 변화 없음', nanDt.x === 1 && nanDt.vx === 3);
  const huge = stepCharacterMotion({ x: 0, z: 0, vx: 0, vz: 0 }, { dirX: 1, dirZ: 0, speed: 4 }, 1e9);
  check('이동: 거대 dt → maxDt 클램프', near(huge.x, 4 * MOTION_DEFAULTS.maxDt * 0.5, 0.2) && huge.x < 1);
  const junk = stepCharacterMotion(
    { x: NaN, z: Infinity, vx: 'abc', vz: 1e308, yaw: NaN, radius: -5 },
    { dirX: NaN, dirZ: Infinity, speed: NaN }, Infinity, { accel: 'x', maxDt: NaN },
  );
  check('이동 fail-closed: 비유한 입력 → 유한 출력', allFinite(junk));
  check('이동 fail-closed: 무효 cmd → 가속 없음·비유한 값 유한 기본값', junk.vx === 0 && junk.vz === 1e4 && junk.targetSpeed === 0 && allFinite(junk));
  const junk2 = stepCharacterMotion(null, null, NaN);
  check('이동 null 입력', allFinite(junk2) && junk2.x === 0 && junk2.z === 0 && junk2.yaw === 0);
  const extreme = stepCharacterMotion({ x: 1e308, z: -1e308, vx: 0, vz: 0 }, { dirX: 0, dirZ: 0, speed: 0 }, dt);
  check('이동 좌표 상한', Math.abs(extreme.x) <= MAX_COORD && Math.abs(extreme.z) <= MAX_COORD && allFinite(extreme));

  // 결정론
  const seq = (st) => { let s = st; for (let i = 0; i < 30; i += 1) s = stepCharacterMotion(s, cmdiag, dt); return s; };
  check('이동 결정론', JSON.stringify(seq(init)) === JSON.stringify(seq(init)));
}

/* ════════════════ 2. resolveSlideCollision ════════════════ */
const WORLD = Object.freeze({
  bounds: { x: 10, z: 10 },
  obstacles: [
    { x: 2, z: 0, r: 0.8 },      // 기둥
    { x: -3, z: 2, r: 1.2 },     // 우물
    { x: 5, z: -4, r: 0.6 },     // 바위
  ],
  aabbs: [
    { x: 0, z: 4, hx: 8, hz: 0.5 }, // 긴 건물 벽(앞면 z=3.5)
  ],
});
// 외부 독립 안전 검사: 최종 위치가 장애물/경계 안으로 파고들지 않았는가
function penetrationOf(res, world, r = 0.45) {
  let pen = 0;
  for (const o of world.obstacles || []) {
    const d = Math.hypot(res.x - o.x, res.z - o.z);
    pen = Math.max(pen, r + o.r - d);
  }
  for (const b of world.aabbs || []) {
    const c = b.c ?? 1; const s = b.s ?? 0;
    const rot = b.rot ?? 0;
    const cc = b.c ?? Math.cos(rot); const ss = b.s ?? Math.sin(rot);
    const dx = res.x - b.x; const dz = res.z - b.z;
    const lx = dx * cc - dz * ss; const lz = dx * ss + dz * cc;
    const clx = Math.max(-b.hx, Math.min(b.hx, lx));
    const clz = Math.max(-b.hz, Math.min(b.hz, lz));
    const ddx = lx - clx; const ddz = lz - clz;
    const d2 = ddx * ddx + ddz * ddz;
    if (d2 > 1e-12) pen = Math.max(pen, r - Math.sqrt(d2));
    else if (lx > -b.hx && lx < b.hx && lz > -b.hz && lz < b.hz) pen = Math.max(pen, r + 0.2);
  }
  const bx = world.bounds.x - r; const bz = world.bounds.z - r;
  pen = Math.max(pen, Math.abs(res.x) - bx, Math.abs(res.z) - bz);
  return pen;
}

{
  // 원형 장애물 깊이 밀어내기: pen + 0.001
  const pillar = WORLD.obstacles[0];
  const p1 = resolveSlideCollision({ x: 3.2, z: 0, radius: 0.45, vx: 0, vz: 0 }, WORLD);
  const dist1 = Math.hypot(p1.x - pillar.x, p1.z - pillar.z);
  check('원: 밀어내기 거리 r+R+0.001', near(dist1, 0.45 + 0.8 + DEPENETRATION_SKIN, 1e-9));
  check('원: hit/penetration 기록', p1.hit && near(p1.penetration, 0.05, 1e-9));
  check('원: 법선 +X', near(p1.normalX, 1, 1e-9) && near(p1.normalZ, 0, 1e-9));
  check('원: 충돌 없는 위치는 불변', (() => {
    const q = resolveSlideCollision({ x: -5, z: -5, radius: 0.45, vx: 1, vz: 1 }, WORLD);
    return !q.hit && q.x === -5 && q.z === -5 && q.vx === 1 && q.vz === 1 && q.iterations === 0;
  })());

  // 슬라이딩: 법선 속도만 제거, 접선 유지
  const slide = resolveSlideCollision({ x: 3.2, z: 0, radius: 0.45, vx: -2, vz: 1.5 }, WORLD);
  check('슬라이딩: 법선 속도 제거(vn<0)', Math.abs(slide.vx) < 1e-9);
  check('슬라이딩: 접선 속도 유지', near(slide.vz, 1.5, 1e-9) && near(slide.speed, 1.5, 1e-9));
  check('슬라이딩: 결과 무관통', penetrationOf(slide, WORLD) <= 1e-9);

  // 반발 옵션(restitution) — 기본은 0(반발 없음)
  const rest0 = resolveSlideCollision({ x: 3.2, z: 0, radius: 0.45, vx: -2, vz: 1.5 }, WORLD);
  const rest5 = resolveSlideCollision({ x: 3.2, z: 0, radius: 0.45, vx: -2, vz: 1.5 }, WORLD, { restitution: 0.5 });
  check('기본 반발 0(미끄러짐)', rest0.vx >= -1e-9 && rest0.vx <= 1e-9);
  check('restitution 0.5 → 법선 반사', near(rest5.vx, 1.0, 1e-9) && near(rest5.vz, 1.5, 1e-9));

  // tangentFriction
  const fric = resolveSlideCollision({ x: 3.2, z: 0, radius: 0.45, vx: -2, vz: 4 }, WORLD, { tangentFriction: 0.5 });
  check('tangentFriction 0.5 → 접선 절반', near(fric.vx, 0, 1e-9) && near(fric.vz, 2, 1e-9));

  // 동심 원 → 결정론적 +X 탈출
  const conc = resolveSlideCollision({ x: 2, z: 0, radius: 0.45 }, { bounds: { x: 10, z: 10 }, obstacles: [{ x: 2, z: 0, r: 1.0 }] });
  check('동심 원 탈출 +X', near(conc.x, 2 + 1.0 + 0.45 + 0.001, 1e-9) && near(conc.z, 0, 1e-9) && conc.normalX > 0.99);

  // 원 + 벽 코너 동시 접촉 — 반복 해소 (원이 벽 앞으로 밀어내는 코너)
  const two = { bounds: { x: 10, z: 10 }, obstacles: [{ x: 1.2, z: 0.9, r: 0.35 }], aabbs: [{ x: 0, z: 1.6, hx: 4, hz: 0.5 }] };
  const t1 = resolveSlideCollision({ x: 0.9, z: 0.9, radius: 0.45 }, two);
  const t1pen = Math.max(0.45 + 0.35 - Math.hypot(t1.x - 1.2, t1.z - 0.9), 0.45 - (1.1 - t1.z));
  check('코너(원+벽) 반복 해소(무관통)', t1pen <= 1e-9 && t1.iterations >= 1 && t1.iterations <= 4 && allFinite(t1));

  // AABB 안쪽 깊은 탈출
  const deep = resolveSlideCollision({ x: 0, z: 4, radius: 0.45 }, WORLD);
  check('AABB 내부 탈출(최근접 면)', near(deep.z, 3.5 - 0.45 - 0.001, 1e-9) && near(deep.x, 0, 1e-9) && deep.hit);

  // OBB(회전 건물 박스) 로컬 변환 — rot = three.js rotation.y
  const rotW = { bounds: { x: 10, z: 10 }, aabbs: [{ x: 0, z: 0, hx: 2, hz: 0.5, rot: Math.PI / 4 }] };
  const c45 = Math.SQRT1_2;
  const outPt = { x: 1.0 * c45, z: 1.0 * c45 }; // 로컬 (0, 1.0) = 면(0.5)+r(0.45)+0.05 여유
  const outRes = resolveSlideCollision({ x: outPt.x, z: outPt.z, radius: 0.45 }, rotW);
  check('OBB: 면 밖 여유점은 무충돌', !outRes.hit);
  const inPt = { x: 0.9 * c45, z: 0.9 * c45 }; // 로컬 (0, 0.9) — 깊이 0.05 관통
  const inRes = resolveSlideCollision({ x: inPt.x, z: inPt.z, radius: 0.45 }, rotW);
  const pushDist = 0.5 + 0.45 + 0.001;
  check('OBB: 회전 법선(0.707,0.707)', near(inRes.normalX, c45, 1e-6) && near(inRes.normalZ, c45, 1e-6));
  check('OBB: 밀어내기 위치', near(inRes.x, pushDist * c45, 1e-6) && near(inRes.z, pushDist * c45, 1e-6));
  check('OBB: 깊이 기록', near(inRes.penetration, 0.05, 1e-9));
  const insideRes = resolveSlideCollision({ x: 0.3, z: -0.2, radius: 0.45 }, rotW);
  check('OBB: 내부 탈출(최근접 면) 무관통', penetrationOf(insideRes, {
    bounds: { x: 10, z: 10 }, aabbs: [{ x: 0, z: 0, hx: 2, hz: 0.5, c: c45, s: c45 }],
  }) <= 1e-6 && allFinite(insideRes));
  check('OBB: 내부 탈출 법선 +localZ', near(insideRes.normalX, c45, 1e-6) && near(insideRes.normalZ, c45, 1e-6));

  // 경계 클램프 + 법선 속도 제거
  const bnd = resolveSlideCollision({ x: 12, z: -20, radius: 0.45, vx: 5, vz: -3 }, WORLD);
  const lim = 10 - 0.45 - 0.001;
  check('경계: 클램프(10-r-0.001)', near(bnd.x, lim, 1e-9) && near(bnd.z, -lim, 1e-9));
  check('경계: 안쪽 속도 제거', near(bnd.vx, 0, 1e-9) && near(bnd.vz, 0, 1e-9));

  // 코너 끼임: ㄱ자 두 벽에 밀려도 무관통·유한, 방향 바꾸면 빠져나옴
  const cornerW = Object.freeze({
    bounds: { x: 10, z: 10 },
    aabbs: [
      { x: 0, z: 4, hx: 6, hz: 0.5 },  // 앞면 z=3.5 (x -6..6)
      { x: 4, z: 2, hx: 0.5, hz: 2 },  // 왼면 x=3.5 (z 0..4)
    ],
  });
  let cc = { x: 1, z: 2, vx: 0, vz: 0, yaw: 0, radius: 0.45 };
  let cornerMaxPen = 0;
  let cornerFinite = true;
  const cornerCmd = { dirX: 1, dirZ: 1, speed: 4 };
  for (let i = 0; i < 150; i += 1) {
    cc = stepCharacterMotion(cc, cornerCmd, 1 / 60);
    cc = resolveSlideCollision(cc, cornerW, { dt: 1 / 60 });
    cornerMaxPen = Math.max(cornerMaxPen, penetrationOf(cc, cornerW));
    if (!allFinite(cc)) cornerFinite = false;
  }
  check('코너: 150프레임 무관통', cornerMaxPen <= 1e-6 && cornerFinite);
  check('코너: 벽면 밖에 정지(x≤3.049, z≤3.049)', cc.x <= 3.5 - 0.45 - 0.001 + 1e-6 && cc.z <= 3.5 - 0.45 - 0.001 + 1e-6);
  check('코너: 막힌 뒤 과도한 이동 없음', Math.abs(cc.x - 3.049) < 0.01 && Math.abs(cc.z - 3.049) < 0.01);
  let escaped = false;
  for (let i = 0; i < 40; i += 1) {
    cc = stepCharacterMotion(cc, { dirX: -1, dirZ: -1, speed: 4 }, 1 / 60);
    cc = resolveSlideCollision(cc, cornerW, { dt: 1 / 60 });
  }
  escaped = cc.x < 2.0 && cc.z < 2.5 && penetrationOf(cc, cornerW) <= 1e-6;
  check('코너: 반대 방향이면 빠져나옴(끼임 없음)', escaped && allFinite(cc));

  // 벽 슬라이딩 장시간: 끼임 0 + 보정 속도·yaw
  let s = { x: 0, z: 1.5, vx: 0, vz: 0, yaw: 0.6435, radius: 0.45 };
  const slideCmd = { dirX: 0.6, dirZ: 0.8, speed: 5 };
  let maxPen = 0;
  let hitFrames = 0;
  let contactStreak = 0;
  let stutterFrames = 0;
  let lastX = s.x;
  let minSlideSpeed = Infinity;
  let sawCorrected = false;
  let sawSubstep = false;
  let contactYaw = null;
  let maxYawDelta = 0;
  let prevYaw = s.yaw;
  for (let i = 0; i < 120; i += 1) {
    s = stepCharacterMotion(s, slideCmd, 1 / 60);
    s = resolveSlideCollision(s, WORLD, { dt: 1 / 60 });
    maxYawDelta = Math.max(maxYawDelta, Math.abs(wrapAngle(s.yaw - prevYaw)));
    prevYaw = s.yaw;
    maxPen = Math.max(maxPen, penetrationOf(s, WORLD));
    if (s.hit) {
      hitFrames += 1;
      if (s.corrected) sawCorrected = true;
      if (s.substeps >= 1) sawSubstep = true;
      if (contactStreak > 0) {
        // 접촉이 이어지는 동안 x 전진이 멈추면 버벅임
        if (s.x - lastX <= 0.001) stutterFrames += 1;
        minSlideSpeed = Math.min(minSlideSpeed, s.speed);
      }
      contactStreak += 1;
      contactYaw = s.yaw;
    } else {
      contactStreak = 0;
    }
    lastX = s.x;
  }
  check('벽 슬라이딩: 120프레임 무관통', maxPen <= 1e-6 && allFinite(s));
  check('벽 슬라이딩: 접촉 다수', hitFrames > 40);
  check('벽 슬라이딩: 벽면 z≈3.049 유지', Math.abs(s.z - (3.5 - 0.45 - 0.001)) < 0.01);
  check('벽 슬라이딩: 접선 전진 끼임 0(버벅임 0프레임)', stutterFrames === 0 && s.x > 3.5);
  check('벽 슬라이딩: 접촉 중 속도 유지(≥1.5)', minSlideSpeed >= 1.5);
  check('벽 슬라이딩: 보정 이동 속도 사용', sawCorrected && sawSubstep);
  check('벽 슬라이딩: 보정 속도 방향으로 yaw(≈π/2, 벽 떨림 방지)', contactYaw > 1.35 && contactYaw < Math.PI / 2 + 0.05);
  check('벽 슬라이딩: yaw 회전 연속(프레임 점프 없음)', maxYawDelta < 0.35 && allFinite({ y: s.yaw }));

  // 원형 장애물 옆을 비껴 지나가기
  const pillarW = { bounds: { x: 10, z: 10 }, obstacles: [{ x: 1.5, z: 0, r: 0.8 }] };
  let g = { x: -1, z: 0.25, vx: 0, vz: 0, yaw: Math.PI / 2, radius: 0.45 };
  let gPen = 0;
  for (let i = 0; i < 180; i += 1) {
    g = stepCharacterMotion(g, { dirX: 1, dirZ: 0.1, speed: 4 }, 1 / 60);
    g = resolveSlideCollision(g, pillarW, { dt: 1 / 60 });
    gPen = Math.max(gPen, penetrationOf(g, pillarW));
  }
  check('원형 장애물 비껴 통과', gPen <= 1e-6 && g.x > 3 && allFinite(g));

  // 서브스텝 관통 방지: 한 프레임에 얇은 벽(0.1m)을 넘어가는 속도
  const thinW = Object.freeze({ bounds: { x: 10, z: 10 }, aabbs: [{ x: 1.1, z: 0, hx: 0.05, hz: 2 }] }); // x 1.05..1.15
  const thin = resolveSlideCollision(
    { x: 1.5, z: 0, vx: 60, vz: 0, radius: 0.45, yaw: Math.PI / 2, fromX: 0.5, fromZ: 0 },
    thinW, { dt: 1 / 60 },
  );
  check('서브스텝: 얇은 벽 관통 차단(왼쪽 면 밖)', thin.x <= 1.05 - 0.45 - 0.001 + 1e-6 && thin.hit);
  check('서브스텝: 보정 속도 ≈ 실제 변위/dt', near(thin.vx, (thin.x - 0.5) * 60, 1e-6) && thin.corrected && thin.substeps > 1);
  // 서브스텝 없이 한 점만 풀면 터널링(오른쪽 면으로 밀려남)하는 시나리오임을 확인
  const noSub = resolveSlideCollision({ x: 1.5, z: 0, radius: 0.45, vx: 60, vz: 0 }, thinW);
  check('대조군: 단일 점 해소는 벽 안에서 최근밀 면(우측)으로 — 서브스텝 필요성', noSub.x > 1.15);
  // Dot REVIEW 지적 반영: 월드 경계 클램프로 끝점을 미리 자르지 않아 장애물을 우회하지 않는다
  const edgeW = Object.freeze({ bounds: { x: 10, z: 10 }, obstacles: [{ x: 9.3, z: 0, r: 0.4 }] });
  const edgeRes = resolveSlideCollision({ x: 12, z: 0, vx: 1200, vz: 0, radius: 0.45, fromX: 8, fromZ: 0 }, edgeW, { dt: 1 / 60 });
  check('경계 선클램프 없음: 서브스텝이 장애물을 먼저 막음(우회 없음)', near(edgeRes.x, 9.3 - 0.4 - 0.45 - 0.001, 1e-6) && edgeRes.x < 9.4 && edgeRes.hit && allFinite(edgeRes));
  check('대조군: 단발 풀이면 경계로 클램프되어 장애물을 지나침(우회)', (() => {
    const single = resolveSlideCollision({ x: 12, z: 0, radius: 0.45 }, edgeW);
    return near(single.x, 10 - 0.45 - 0.001, 1e-9);
  })());
  // from 없음/dt 없음 → 서브스텝 없음
  check('from/dt 없으면 corrected false', thin && resolveSlideCollision({ x: 1.2, z: 0, radius: 0.45 }, thinW).corrected === false);

  // Dot REVIEW 반례(CCD): 반경 0.05 · 두께 0.002m 벽 · dt 0.2 — 구 구현은 -10→9.948 (hit:true 여도 관통)
  const ccdWall = Object.freeze({ bounds: { x: 100, z: 100 }, aabbs: [{ x: 0, z: 0, hx: 0.001, hz: 2 }] });
  const ccdSlide = resolveSlideCollision({ x: 10, z: 0, vx: 20, vz: 0, radius: 0.05, fromX: -10, fromZ: 0 }, ccdWall, { dt: 0.2 });
  check('CCD: 슬라이드 -10→9.948 관통 차단 (0.002m 벽 · r0.05 · dt0.2)', ccdSlide.hit && near(ccdSlide.x, -0.001 - 0.05 - DEPENETRATION_SKIN, 1e-9) && ccdSlide.x < -0.05 && near(ccdSlide.normalX, -1, 1e-9) && near(ccdSlide.normalZ, 0, 1e-9) && ccdSlide.corrected && allFinite(ccdSlide));
  check('CCD: 슬라이드 보정 속도 = 실제 변위/dt', near(ccdSlide.vx, (ccdSlide.x + 10) / 0.2, 1e-9) && near(ccdSlide.vz, 0, 1e-9) && ccdSlide.substeps > 1);
  // 경계 t=1 끝점 접촉 4방향 — 끝점 비교를 >=/<= 로 포함해야 놓치지 않는다(경계 5×5 · r0.2 · 4.8 = 5−0.2)
  for (const [tx, tz, nx, nz] of [[4.8, 0, -1, 0], [-4.8, 0, 1, 0], [0, 4.8, 0, -1], [0, -4.8, 0, 1]]) {
    const b = resolveSlideCollision({ x: tx, z: tz, radius: 0.2, vx: 0, vz: 0, fromX: 0, fromZ: 0 }, { bounds: { x: 5, z: 5 } }, { dt: 0.1 });
    const lim = 5 - 0.2 - DEPENETRATION_SKIN;
    const ex = tx === 0 ? 0 : (tx > 0 ? lim : -lim);
    const ez = tz === 0 ? 0 : (tz > 0 ? lim : -lim);
    check(`경계 t=1 끝점 접촉 (${tx},${tz})`, b.hit && near(b.x, ex, 1e-9) && near(b.z, ez, 1e-9) && near(b.normalX, nx, 1e-9) && near(b.normalZ, nz, 1e-9) && allFinite(b));
  }

  // CSR 4m 그리드
  const grid = buildStaticGrid(WORLD);
  check('그리드: cellSize 4m', grid.cellSize === 4 && GRID_CELL_SIZE === 4);
  check('그리드: useGrid + cols/rows', grid.useGrid && grid.cols >= 1 && grid.rows >= 1);
  const cells = grid.cols * grid.rows;
  check('그리드: CSR offsets 길이/단조', grid.offsets.length === cells + 1 && grid.offsets[0] === 0
    && Array.from(grid.offsets).every((v, i, a) => i === 0 || v >= a[i - 1]));
  check('그리드: items 길이 = offsets 끝', grid.items.length === grid.offsets[cells]);
  check('그리드: data stride 7 · 원/박스 타입', grid.data.length === grid.colliderCount * 7 && grid.data[0] === 0 && grid.data[3 * 7] === 1);
  const seenCol = new Set(Array.from(grid.items));
  check('그리드: 모든 콜라이더가 최소 1셀에 등록', seenCol.size === grid.colliderCount);
  // 캐시: 같은 월드 = 같은 그리드 객체 (resolveSlideCollision 내부 WeakMap)
  const rA = resolveSlideCollision({ x: 3.2, z: 0, radius: 0.45 }, WORLD);
  const rB = resolveSlideCollision({ x: 3.2, z: 0, radius: 0.45 }, WORLD, { useGrid: false });
  check('그리드 == 브루트포스 (단발)', near(rA.x, rB.x, 1e-12) && near(rA.z, rB.z, 1e-12) && rA.hit === rB.hit);
  // 다중 지점 그리드 == 브루트포스
  let eqAll = true;
  const mixedW = Object.freeze({
    bounds: { x: 10, z: 10 },
    obstacles: WORLD.obstacles,
    aabbs: WORLD.aabbs.concat([{ x: -4, z: -4, hx: 1.2, hz: 0.6, rot: 0.6 }]),
  });
  for (let i = 0; i < 60; i += 1) {
    const px = -9 + ((i * 37) % 180) * 0.1;
    const pz = -9 + ((i * 53) % 180) * 0.1;
    const st = { x: px, z: pz, radius: 0.45, vx: Math.cos(i), vz: Math.sin(i) };
    const g1 = resolveSlideCollision(st, mixedW);
    const b1 = resolveSlideCollision(st, mixedW, { useGrid: false });
    if (!near(g1.x, b1.x, 1e-12) || !near(g1.z, b1.z, 1e-12) || !near(g1.vx, b1.vx, 1e-12) || !near(g1.vz, b1.vz, 1e-12) || g1.hit !== b1.hit) eqAll = false;
  }
  check('그리드 == 브루트포스 (다중 지점 60개)', eqAll);
  // 먼 셀 장애물 무영향
  const farW = { bounds: { x: 10, z: 10 }, obstacles: [{ x: 8, z: 8, r: 0.5 }] };
  check('그리드: 먼 장애물 무충돌', !resolveSlideCollision({ x: -8, z: -8, radius: 0.45 }, farW).hit);
  // buildStaticGrid 순수성: 같은 월드 두 번 → 같은 데이터
  const gA = buildStaticGrid(WORLD); const gB = buildStaticGrid(WORLD);
  check('그리드 빌드 결정론', JSON.stringify(Array.from(gA.data)) === JSON.stringify(Array.from(gB.data))
    && JSON.stringify(Array.from(gA.items)) === JSON.stringify(Array.from(gB.items)));

  // world 무효/경계값 fail-closed
  const nullW = resolveSlideCollision({ x: 50, z: -50, radius: 0.45 }, null);
  check('world null → 기본 10×10 클램프', near(nullW.x, 10 - 0.45 - 0.001, 1e-9) && near(nullW.z, -(10 - 0.45 - 0.001), 1e-9) && allFinite(nullW));
  const badW = resolveSlideCollision({ x: 0.2, z: 4, radius: NaN, vx: NaN }, {
    bounds: { x: NaN, z: Infinity },
    obstacles: [{ x: NaN, z: 0, r: 1 }, { x: 0, z: 0, r: -1 }, null, 42, { x: 0, z: 0, r: 0 }],
    aabbs: [{ x: NaN, z: 0, hx: 1, hz: 1 }, { minX: 5, maxX: 5, minZ: 0, maxZ: 1 }, { x: 0, z: 4, hx: 1, hz: 0.5 }],
  });
  check('무효 장애물은 건너뛰고 유효 AABB만 처리', badW.hit && near(badW.z, 3.5 - 0.45 - 0.001, 1e-9) && allFinite(badW));
  check('radius NaN → 기본 0.45', near(badW.radius, 0.45, 1e-12));
  const optEdge = resolveSlideCollision({ x: 0, z: 0, radius: 0.45 }, WORLD, { iterations: 0, radius: -5 });
  check('opts 경계: iterations 0→1, radius -5→0', optEdge.iterations >= 0 && near(optEdge.radius, 0, 1e-12) && allFinite(optEdge));
  const iterCap = resolveSlideCollision({ x: 0, z: 4, radius: 0.45 }, WORLD, { iterations: 99 });
  check('opts 경계: iterations 99→8 상한', iterCap.iterations <= SLIDE_DEFAULTS.maxIterations && allFinite(iterCap));
  const rZero = resolveSlideCollision({ x: 2.2, z: 0, radius: 0 }, { bounds: { x: 10, z: 10 }, obstacles: [{ x: 2, z: 0, r: 1 }] });
  check('radius 0 → 표면+0.001', near(rZero.x, 2 + 1 + 0.001, 1e-9));

  // 입력 동결(불변) + 결정론
  const frozenState = Object.freeze({ x: 2.1, z: 0, radius: 0.45, vx: -1, vz: 2 });
  const fr = resolveSlideCollision(frozenState, WORLD, Object.freeze({ dt: 1 / 60 }));
  check('슬라이드: 동결 입력 불변', frozenState.x === 2.1 && frozenState.vx === -1 && allFinite(fr));
  const s1 = JSON.stringify(resolveSlideCollision({ x: 3.2, z: 0, radius: 0.45, vx: -2, vz: 1.5 }, WORLD));
  const s2 = JSON.stringify(resolveSlideCollision({ x: 3.2, z: 0, radius: 0.45, vx: -2, vz: 1.5 }, WORLD));
  check('슬라이드 결정론', s1 === s2);
  check('슬라이드 null state', allFinite(resolveSlideCollision(null, null, null)));
}

/* ════════════════ 3. applyImpulse · stepBodyImpulse ════════════════ */
{
  const base = { x: 0, z: 0, vx: 0, vz: 0 };
  const dvs = {};
  for (const key of MASS_PRESET_KEYS) {
    const res = applyImpulse({ ...base, mass: MASS_PRESETS[key] }, 1, 0, 10);
    dvs[key] = res.dv;
    check(`임펄스 ${key}: Δv = 10/mass`, near(res.vx, 10 / MASS_PRESETS[key], 1e-12) && near(res.dv, 10 / MASS_PRESETS[key], 1e-12));
  }
  check('질량별 넉백: 해골 > 영웅 > 중갑 > 보스', dvs.skeleton > dvs.hero && dvs.hero > dvs.elite && dvs.elite > dvs.boss);
  check('질량비: 보스 = 해골/6', near(dvs.boss * 6, dvs.skeleton, 1e-12));
  check('질량비: 영웅 = 해골/1.3', near(dvs.hero * 1.3, dvs.skeleton, 1e-12));
  check('질량비: 정예 = 해골/2.5', near(dvs.elite * 2.5, dvs.skeleton, 1e-12));
  check('opts.mass 우선', near(applyImpulse({ mass: 6 }, 1, 0, 10, { mass: 1 }).dv, 10, 1e-12));
  check('무효 질량 → 기본 1.0', near(applyImpulse({ mass: 0 }, 1, 0, 10).dv, 10, 1e-12)
    && near(applyImpulse({ mass: -3 }, 1, 0, 10).dv, 10, 1e-12)
    && near(applyImpulse({ mass: NaN }, 1, 0, 10).dv, 10, 1e-12));
  const diag = applyImpulse(base, 3, 4, 5);
  check('임펄스 방향 정규화 (3,4,imp 5)', near(diag.dvx, 3, 1e-12) && near(diag.dvz, 4, 1e-12) && near(diag.dv, 5, 1e-12));
  const add = applyImpulse({ x: 0, z: 0, vx: 2, vz: 0 }, 1, 0, 3);
  check('임펄스 기존 속도 합산', near(add.vx, 5, 1e-12));
  const zeroDir = applyImpulse({ x: 0, z: 0, vx: 1, vz: 2 }, 0, 0, 10);
  check('임펄스 방향 0 → 불변', zeroDir.vx === 1 && zeroDir.vz === 2 && zeroDir.dv === 0);
  const negImp = applyImpulse({ x: 0, z: 0, vx: 1, vz: 2 }, 1, 0, -5);
  check('임펄스 음수 → 불변', negImp.vx === 1 && negImp.vz === 2);
  const nanImp = applyImpulse({ x: 0, z: 0, vx: 1, vz: 2 }, NaN, 0, NaN);
  check('임펄스 NaN → 불변·유한', nanImp.vx === 1 && nanImp.vz === 2 && allFinite(nanImp));
  const cap = applyImpulse({ mass: 0.1 }, 1, 0, 1000);
  check('임펄스 속도 상한', near(cap.speed, IMPULSE_DEFAULTS.maxSpeed, 1e-9));

  // stepBodyImpulse 감쇠 법칙 + 해석적 변위
  const dt = 1 / 60;
  const imp = applyImpulse({ x: 0, z: 0, vx: 0, vz: 0, mass: 1 }, 1, 0, 10);
  const b1 = stepBodyImpulse(imp, dt, null);
  const decay = Math.exp(-IMPULSE_DEFAULTS.damping * dt);
  check('바디 감쇠: e^{-damping·dt}', near(b1.speed, 10 * decay, 1e-9));
  check('바디 변위: 해석적 적분', near(b1.x, 10 * (-Math.expm1(-IMPULSE_DEFAULTS.damping * dt)) / IMPULSE_DEFAULTS.damping, 1e-9));
  check('바디: 질량 유지', b1.mass === 1 && imp.mass === 1);
  // 프레임률 무관
  const runImp = (stepDt) => {
    let b = applyImpulse({ x: 0, z: 0, vx: 0, vz: 0, mass: MASS_PRESETS.hero }, 0.6, 0.8, 9);
    const n = Math.round(0.4 / stepDt);
    for (let i = 0; i < n; i += 1) b = stepBodyImpulse(b, stepDt, null);
    return b;
  };
  const i30 = runImp(1 / 30); const i60 = runImp(1 / 60); const i120 = runImp(1 / 120);
  check('바디: 30/60/120Hz 일치', near(i30.x, i60.x, 1e-9) && near(i60.x, i120.x, 1e-9) && near(i30.z, i120.z, 1e-9)
    && near(i30.vx, i120.vx, 1e-9) && near(i30.vz, i120.vz, 1e-9));
  // world 가 있어도 저속이면 서브스텝 없이 동일(프레임률 무관 유지)
  const runImpWorld = (stepDt) => {
    let b = applyImpulse({ x: 0, z: 0, vx: 0, vz: 0, mass: MASS_PRESETS.hero }, 0.6, 0.8, 9);
    const n = Math.round(0.4 / stepDt);
    for (let i = 0; i < n; i += 1) b = stepBodyImpulse(b, stepDt, WORLD);
    return b;
  };
  const w30 = runImpWorld(1 / 30); const w60 = runImpWorld(1 / 60); const w120 = runImpWorld(1 / 120);
  check('바디: 충돌 월드 30/60/120Hz 근사 일치', near(w30.x, w60.x, 1e-3) && near(w60.x, w120.x, 1e-3) && near(w30.z, w120.z, 1e-3) && allFinite(w60));
  // 정지(rest)
  let br = applyImpulse({ x: 0, z: 0, vx: 0, vz: 0, mass: 1 }, 1, 0, 10);
  for (let i = 0; i < 120; i += 1) br = stepBodyImpulse(br, dt, null);
  check('바디: 정지 시 속도 0·rest', br.vx === 0 && br.vz === 0 && br.rest === true);
  check('바디: 총 이동거리 ≈ v0/damping', Math.abs(br.x - 10 / IMPULSE_DEFAULTS.damping) < 0.03);
  const brAfter = stepBodyImpulse(br, dt, null);
  check('바디: 정지 후 이동 없음', brAfter.x === br.x && brAfter.rest === true);

  // 장애물 정지(restitution 0)
  const obsW = Object.freeze({ bounds: { x: 10, z: 10 }, obstacles: [{ x: 1, z: 0, r: 0.5 }] }); // 표면 x = 1-0.95-0.001 = 0.049
  let bs = { x: -1, z: 0, vx: 10, vz: 0, mass: 1, radius: 0.45 };
  let stopHit = null;
  for (let i = 0; i < 60; i += 1) {
    bs = stepBodyImpulse(bs, dt, obsW, { damping: 0, restitution: 0 });
    if (bs.hit && !stopHit) stopHit = bs;
  }
  check('바디 장애물 정지: 표면에 멈춤·무관통', stopHit !== null && near(stopHit.x, 1 - 0.5 - 0.45 - 0.001, 1e-6) && Math.abs(stopHit.vx) < 1e-9 && stopHit.rest === true);
  check('바디 장애물 정지 유지', near(bs.x, 1 - 0.5 - 0.45 - 0.001, 1e-6) && bs.vx === 0 && bs.rest === true);

  // 장애물 반발(restitution 0.6)
  let bb = { x: -1, z: 0, vx: 10, vz: 0, mass: 1, radius: 0.45 };
  let bouncedAt = null;
  for (let i = 0; i < 30; i += 1) {
    const prevVx = bb.vx;
    bb = stepBodyImpulse(bb, dt, obsW, { damping: 0, restitution: 0.6 });
    if (bb.hit) { bouncedAt = { prevVx, vx: bb.vx, x: bb.x }; break; }
  }
  check('바디 장애물 반발: vx = -0.6·v0', bouncedAt !== null && near(bouncedAt.vx, -0.6 * bouncedAt.prevVx, 1e-6) && bouncedAt.vx < 0);
  check('바디 장애물 반발: 표면 밖', near(bb.x, 1 - 0.5 - 0.45 - 0.001, 1e-6));
  const bbNext = stepBodyImpulse(bb, dt, obsW, { damping: 0, restitution: 0.6 });
  check('바디 장애물 반발: 다음 프레임 장애물에서 멀어짐', bbNext.x < bb.x);

  // 벽(AABB) 반발
  const wallW = Object.freeze({ bounds: { x: 10, z: 10 }, aabbs: [{ x: 2.5, z: 0, hx: 0.5, hz: 3 }] }); // 왼면 x=2
  let bw = { x: 1, z: 0, vx: 10, vz: 0, mass: 1, radius: 0.45 };
  let wallHit = null;
  for (let i = 0; i < 30; i += 1) {
    const prevVx = bw.vx;
    bw = stepBodyImpulse(bw, dt, wallW, { damping: 0, restitution: 0.5 });
    if (bw.hit) { wallHit = { prevVx, vx: bw.vx, x: bw.x }; break; }
  }
  check('바디 벽 반발: vx = -0.5·v0', wallHit !== null && near(wallHit.vx, -5, 1e-6));
  check('바디 벽 반발: 왼면 x≈1.549', near(wallHit.x, 2 - 0.45 - 0.001, 1e-6));

  // 바디 서브스텝: 고속 넭백(60 m/s → 한 프레임 1.0m)이 얇은 벽(0.1m)을 관통하지 않는다
  const thinWallW = Object.freeze({ bounds: { x: 10, z: 10 }, aabbs: [{ x: 1.1, z: 0, hx: 0.05, hz: 2 }] });
  const fastB = stepBodyImpulse({ x: 0.5, z: 0, vx: 60, vz: 0, mass: 1, radius: 0.45 }, dt, thinWallW, { damping: 0, restitution: 0.5 });
  check('바디 서브스텝: 고속 넭백도 얇은 벽 관통 차단', fastB.hit && fastB.x < 0.6 && near(fastB.vx, -30, 1e-6) && allFinite(fastB));
  check('대조군: 단발 풀이면 벽 오른쪽으로 터널링', resolveSlideCollision({ x: 1.5, z: 0, radius: 0.45, vx: 60 }, thinWallW).x > 1.15);
  // Dot REVIEW 반례(CCD): 반경 0.05 · 두께 0.002m 벽 · dt 0.2 — 구 구현은 -4→8 (hit:false) 로 관통
  const ccdKnockWall = Object.freeze({ bounds: { x: 100, z: 100 }, aabbs: [{ x: 0, z: 0, hx: 0.001, hz: 2 }] });
  const ccdKnock = stepBodyImpulse({ x: -4, z: 0, vx: 60, vz: 0, radius: 0.05, mass: 1 }, 0.2, ccdKnockWall, { damping: 0, restitution: 0, maxDt: 0.2 });
  check('CCD: 넉백 -4→8 관통 차단 (0.002m 벽 · r0.05 · dt0.2)', ccdKnock.hit && near(ccdKnock.x, -0.001 - 0.05 - DEPENETRATION_SKIN, 1e-9) && ccdKnock.x < -0.05 && near(ccdKnock.vx, 0, 1e-9) && allFinite(ccdKnock));
  const ccdKnockDef = stepBodyImpulse({ x: -4, z: 0, vx: 60, vz: 0, radius: 0.05, mass: 1 }, 0.2, ccdKnockWall, { damping: 0, restitution: 0 });
  check('CCD: 넉백 기본 maxDt(0.1) 에서도 차단', ccdKnockDef.hit && ccdKnockDef.x < -0.05 && near(ccdKnockDef.x, -0.001 - 0.05 - DEPENETRATION_SKIN, 1e-9) && allFinite(ccdKnockDef));

  // Dot REVIEW 반례(짧은 넉백 스침 CCD): r*0.5 이하 이동도 시작점·끝점이 모두 바깥이면 중간 접촉을 놓치지 않는다
  //  장애물 {x:0,z:0,r:.1} · 바디 {x:-.04,z:.299,vx:.8,vz:0,r:.2} · dt .1 · damping 0 · restitution 0
  const grazeCircleW = Object.freeze({ bounds: { x: 10, z: 10 }, obstacles: [{ x: 0, z: 0, r: 0.1 }] });
  const grazeBody = { x: -0.04, z: 0.299, vx: 0.8, vz: 0, radius: 0.2, mass: 1 };
  const graze = stepBodyImpulse(grazeBody, 0.1, grazeCircleW, { damping: 0, restitution: 0 });
  const grazeSlide = resolveSlideCollision({ x: 0.04, z: 0.299, vx: 0.8, vz: 0, radius: 0.2, fromX: -0.04, fromZ: 0.299 }, grazeCircleW, { dt: 0.1, restitution: 0 });
  check('짧은 넉백 스침 CCD: 원형 장애물 중간 접촉 검출', graze.hit === true && graze.contacts >= 1 && allFinite(graze) && Math.hypot(graze.x, graze.z) >= 0.3 - 1e-9);
  check('짧은 넉백 스침 CCD: resolveSlideCollision(from/dt) 와 동일 최종 위치', grazeSlide.hit === true && near(graze.x, grazeSlide.x, 1e-9) && near(graze.z, grazeSlide.z, 1e-9) && graze.x > -0.04);
  check('짧은 넉백 스침 CCD: 접선 슬라이드 속도 유지(관통 없음)', graze.vx > 0 && graze.vz > 0 && Math.hypot(graze.vx, graze.vz) > 0.79 && Math.hypot(graze.vx, graze.vz) <= 0.8 + 1e-9);
  const grazeRest = stepBodyImpulse(grazeBody, 0.1, grazeCircleW, { damping: 0, restitution: 0.5 });
  check('짧은 넉백 스침 CCD: 반발 0.5 스침도 유한·비관통', grazeRest.hit === true && allFinite(grazeRest) && Math.hypot(grazeRest.x, grazeRest.z) >= 0.3 - 1e-9);
  const grazeBoxW = Object.freeze({ bounds: { x: 10, z: 10 }, aabbs: [{ x: 0, z: 0, hx: 0.02, hz: 0.1 }] });
  const grazeBox = stepBodyImpulse(grazeBody, 0.1, grazeBoxW, { damping: 0, restitution: 0 });
  const grazeBoxSlide = resolveSlideCollision({ x: 0.04, z: 0.299, vx: 0.8, vz: 0, radius: 0.2, fromX: -0.04, fromZ: 0.299 }, grazeBoxW, { dt: 0.1, restitution: 0 });
  check('짧은 넉백 스침 CCD: AABB 스침도 검출·최종 위치 일치', grazeBox.hit === true && grazeBoxSlide.hit === true && near(grazeBox.x, grazeBoxSlide.x, 1e-9) && near(grazeBox.z, grazeBoxSlide.z, 1e-9) && allFinite(grazeBox));
  const grazeMiss = stepBodyImpulse({ x: -0.04, z: 0.302, vx: 0.8, vz: 0, radius: 0.2, mass: 1 }, 0.1, grazeCircleW, { damping: 0, restitution: 0 });
  check('짧은 넉백 대조군: 스치지 않으면 해석적 적분 그대로', grazeMiss.hit === false && near(grazeMiss.x, 0.04, 1e-12) && near(grazeMiss.z, 0.302, 1e-12) && near(grazeMiss.vx, 0.8, 1e-12) && grazeMiss.vz === 0);

  // fail-closed + 동결 입력
  const junk = stepBodyImpulse({ x: NaN, z: Infinity, vx: 'a', vz: 1e308, mass: -2, radius: NaN }, NaN, null, { damping: NaN, restitution: NaN });
  check('바디 fail-closed', allFinite(junk) && junk.mass === DEFAULT_MASS && junk.vx === 0 && junk.vz === 1e4 && junk.rest === false);
  const junkW = stepBodyImpulse({ x: 0, z: 0, vx: 5, vz: 0 }, 1e9, { obstacles: 'x', aabbs: [null], bounds: { x: NaN, z: NaN } });
  check('바디 거대 dt·무효 world fail-closed', allFinite(junkW));
  const frozenB = Object.freeze({ x: 0, z: 0, vx: 3, vz: 0, mass: 2 });
  const fb = stepBodyImpulse(frozenB, dt, null);
  check('바디 동결 입력 불변', frozenB.x === 0 && frozenB.vx === 3 && near(fb.vx, 3 * decay, 1e-9));
  const fa = applyImpulse(Object.freeze({ x: 0, z: 0, vx: 0, vz: 0 }), 1, 0, 5, Object.freeze({}));
  check('임펄스 동결 입력 불변', fa.vx === 5);
}

/* ════════════════ 4. createDropArc · stepDropArc ════════════════ */
{
  const drop = createDropArc({ x: 1, z: 2 });
  check('드롭 생성 기본값', drop.x === 1 && drop.z === 2 && near(drop.y, 0.9, 1e-12) && near(drop.vy, 4.4, 1e-12)
    && drop.vx === 0 && drop.vz === 0 && drop.bounces === 0 && drop.rest === false && allFinite(drop));
  const dropApex = createDropArc({ x: 0, z: 0 }, { apex: 1.5, vx: 2 });
  check('드롭 apex 옵션 → vy=√(2g·apex)', near(dropApex.vy, Math.sqrt(2 * DROP_DEFAULTS.gravity * 1.5), 1e-9));
  check('드롭 origin 무효/null 처리', allFinite(createDropArc(null)) && createDropArc(null).y === 0.9 && createDropArc({ x: NaN, z: 'a' }).x === 0);
  check('드롭 origin.y 사용/클램프', createDropArc({ x: 0, y: 2, z: 0 }).y === 2 && createDropArc({ x: 0, y: -5, z: 0 }).y === 0);

  const simDrop = (dt, state, maxT = 5) => {
    let s = state; let maxY = s.y; let minY = s.y; let frames = 0; let firstStepY = null;
    const steps = Math.ceil(maxT / dt);
    for (let i = 0; i < steps; i += 1) {
      s = stepDropArc(s, dt);
      frames += 1;
      if (firstStepY === null) firstStepY = s.y;
      maxY = Math.max(maxY, s.y); minY = Math.min(minY, s.y);
      if (!allFinite(s)) break;
      if (s.rest) break;
    }
    return { s, maxY, minY, frames, firstStepY };
  };
  const d60 = simDrop(1 / 60, drop);
  check('드롭: 상승 시작', d60.firstStepY > 0.9);
  check('드롭: 포물선 정점 ≈ 0.9 + vy²/2g', near(d60.maxY, 0.9 + 4.4 * 4.4 / (2 * 22), 0.02));
  check('드롭: 바닥 아래로 안 내려감', d60.minY >= 0);
  check('드롭: 기본 2~3회 바운스 후 안착', d60.s.bounces >= 2 && d60.s.bounces <= 3 && d60.s.rest === true);
  check('드롭: 안착 위치 y=0·속도 0', d60.s.y === 0 && d60.s.vx === 0 && d60.s.vy === 0 && d60.s.vz === 0);
  // 높이별 2~3회 바운스
  let bounceOk = true;
  for (const h of [0, 0.2, 0.5, 0.9, 1.5]) {
    const r = simDrop(1 / 60, createDropArc({ x: 0, y: h, z: 0 }));
    if (!(r.s.rest && r.s.bounces >= 2 && r.s.bounces <= 3 && r.s.y === 0)) bounceOk = false;
  }
  check('드롭: 높이 0~1.5m 모두 2~3회 바운스', bounceOk);
  // 프레임률 무관
  const v30 = simDrop(1 / 30, createDropArc({ x: 1, z: 2 }, { vx: 2, vz: -1 }));
  const v60 = simDrop(1 / 60, createDropArc({ x: 1, z: 2 }, { vx: 2, vz: -1 }));
  const v120 = simDrop(1 / 120, createDropArc({ x: 1, z: 2 }, { vx: 2, vz: -1 }));
  check('드롭: 30/60/120Hz 동일 결과', v30.s.bounces === v60.s.bounces && v60.s.bounces === v120.s.bounces
    && near(v30.s.x, v60.s.x, 1e-6) && near(v60.s.x, v120.s.x, 1e-6)
    && near(v30.s.z, v120.s.z, 1e-6) && near(v30.s.time, v120.s.time, 1e-6));
  // 수평 이동(첫 비행): x = x0 + vx·time
  let hf = createDropArc({ x: 1, z: 2 }, { vx: 2, vz: -1 });
  for (let i = 0; i < 10; i += 1) hf = stepDropArc(hf, 1 / 60);
  check('드롭: 첫 비행 수평 등속', near(hf.x, 1 + 2 * hf.time, 1e-9) && near(hf.z, 2 - 1 * hf.time, 1e-9));
  // 바운스 후 수평 감속(groundFriction)
  const frSim = simDrop(1 / 60, createDropArc({ x: 0, z: 0 }, { vx: 2 }));
  check('드롭: 바운스 후 수평 감속', frSim.s.x > 0 && frSim.s.x < 2 * frSim.s.time);
  // restitution 0 / maxBounces 0,1,2 / stopVy 큼
  const r0 = simDrop(1 / 60, createDropArc({ x: 0, z: 0 }, { restitution: 0 }));
  check('드롭: restitution 0 → 바운스 0', r0.s.bounces === 0 && r0.s.rest === true && near(r0.s.time, (4.4 + Math.sqrt(4.4 * 4.4 + 4 * 11 * 0.9)) / 22, 1e-6));
  check('드롭: maxBounces 0 → 0회', simDrop(1 / 60, createDropArc({ x: 0, z: 0 }, { maxBounces: 0 })).s.bounces === 0);
  check('드롭: maxBounces 1 → 1회', simDrop(1 / 60, createDropArc({ x: 0, z: 0 }, { maxBounces: 1 })).s.bounces === 1);
  check('드롭: maxBounces 2 → 2회', simDrop(1 / 60, createDropArc({ x: 0, z: 0 }, { maxBounces: 2 })).s.bounces === 2);
  check('드롭: stopVy 100 → 즉시 안착', simDrop(1 / 60, createDropArc({ x: 0, z: 0 }, { stopVy: 100 })).s.bounces === 0);
  // 중력 차이
  const lowG = simDrop(1 / 240, createDropArc({ x: 0, z: 0 }, { gravity: 5 }), 1.2);
  const hiG = simDrop(1 / 240, createDropArc({ x: 0, z: 0 }, { gravity: 22 }), 1.2);
  check('드롭: 낮은 중력 → 더 높이 솟음', lowG.maxY > hiG.maxY + 0.5);
  // ground 오프셋
  const gnd = simDrop(1 / 60, createDropArc({ x: 0, y: 2, z: 0 }, { ground: 1 }));
  check('드롭: ground=1 안착 y=1', gnd.s.y === 1 && gnd.s.rest === true);
  // 한 스텝에 여러 바운드? 작은 dt 정확성: maxDt 클램프
  const hugeDt = stepDropArc(createDropArc({ x: 0, z: 0 }), 1e9);
  check('드롭: 거대 dt → maxDt 클램프', allFinite(hugeDt) && near(hugeDt.time, DROP_DEFAULTS.maxDt, 1e-9));
  // fail-closed
  const jd = stepDropArc(null, 1 / 60);
  check('드롭 null → 유한(정지)', allFinite(jd) && jd.rest === true && jd.y === 0);
  const jd2 = stepDropArc({ x: NaN, y: Infinity, z: 'z', vx: NaN, vy: 'a', vz: Infinity, bounces: -5, time: NaN }, NaN);
  check('드롭 NaN 입력/NaN dt → 유한', allFinite(jd2) && jd2.y === 0 && jd2.x === 0 && jd2.z === 0);
  const restStay = stepDropArc({ ...d60.s, x: 7, y: 0.5, vy: 3 }, 1 / 60);
  check('드롭: rest 상태는 바닥 고정', restStay.rest === true && restStay.y === 0 && restStay.vy === 0 && restStay.bounced === false);
  const frozenDrop = Object.freeze(createDropArc({ x: 0, z: 0 }));
  const fd = stepDropArc(frozenDrop, 1 / 60, Object.freeze({}));
  check('드롭 동결 입력 불변', frozenDrop.y === 0.9 && fd.y > 0.9 && allFinite(fd));
  check('드롭 결정론', JSON.stringify(simDrop(1 / 60, createDropArc({ x: 1, z: 2 }, { vx: 2 })).s)
    === JSON.stringify(simDrop(1 / 60, createDropArc({ x: 1, z: 2 }, { vx: 2 })).s));
}

/* ════════════════ 4b. createDropPool (SoA Float32Array + sleep) ════════════════ */
{
  const pool = createDropPool(8);
  check('풀: Float32Array SoA', pool.x instanceof Float32Array && pool.y instanceof Float32Array && pool.z instanceof Float32Array
    && pool.vx instanceof Float32Array && pool.vy instanceof Float32Array && pool.vz instanceof Float32Array
    && pool.bounces instanceof Uint8Array && pool.flags instanceof Uint8Array && pool.capacity === 8);
  check('풀: 기본 sleepVy 1.5', pool.sleepVy === 1.5);
  const i0 = pool.spawn(1, undefined, 2);
  const i1 = pool.spawn(-1, 0.5, 0, 2, 4.4, -1);
  const i2 = pool.spawn(3, 1.2, -2, 0, 5, 0);
  check('풀: spawn 인덱스/활성', i0 === 0 && i1 === 1 && i2 === 2 && pool.activeCount === 3 && pool.flags[0] === DROP_FLAG_ACTIVE);
  check('풀: spawn 기본값', near(pool.y[i0], 0.9, 1e-5) && near(pool.vy[i0], 4.4, 1e-5) && pool.x[i0] === 1 && pool.z[i0] === 2);
  let frames = 0;
  let sawMovedDrop = false;
  let prevMoved = 3;
  while (pool.sleepingCount < 3 && frames < 600) {
    const moved = pool.step(1 / 60);
    if (moved < prevMoved) sawMovedDrop = true;
    prevMoved = moved;
    frames += 1;
  }
  check('풀: 전부 sleep 도달', pool.sleepingCount === 3 && frames < 600 && pool.lastMoved === 0 && sawMovedDrop);
  let poolBounceOk = true;
  let poolRestOk = true;
  for (let i = 0; i < 3; i += 1) {
    if (!((pool.flags[i] & DROP_FLAG_SLEEP) && (pool.flags[i] & DROP_FLAG_REST))) poolRestOk = false;
    if (!(pool.bounces[i] >= 2 && pool.bounces[i] <= 3)) poolBounceOk = false;
    if (pool.y[i] !== 0 || pool.vy[i] !== 0) poolRestOk = false;
  }
  check('풀: 2~3회 바운스 후 안착', poolBounceOk && poolRestOk);
  // sleep 시 연산 제외 — 시간·좌표가 그대로
  const tBefore = [pool.time[0], pool.time[1], pool.time[2]];
  const yBefore = [pool.y[0], pool.y[1], pool.y[2]];
  for (let i = 0; i < 30; i += 1) pool.step(1 / 60);
  check('풀: sleep 항목은 스텝에서 제외(시간/좌표 고정)', pool.time[0] === tBefore[0] && pool.time[1] === tBefore[1] && pool.time[2] === tBefore[2]
    && pool.y[0] === yBefore[0] && pool.lastMoved === 0 && pool.sleepingCount === 3);
  // get / release / capacity
  const out = {};
  const got = pool.get(0, out);
  check('풀: get out 재사용', got === out && out.x === 1 && out.z === 2 && out.flags === (DROP_FLAG_ACTIVE | DROP_FLAG_SLEEP | DROP_FLAG_REST));
  check('풀: get 무효 인덱스 null', pool.get(-1) === null && pool.get(99) === null && pool.get(5) === null);
  check('풀: release', pool.release(1) === true && pool.activeCount === 2 && pool.flags[1] === 0 && pool.release(1) === false);
  const reused = pool.spawn(5, 1, 5);
  check('풀: release 슬롯 재사용', reused === 1 && pool.flags[1] === DROP_FLAG_ACTIVE);
  // 가득 참
  const full = createDropPool(2);
  check('풀: 가득 참 spawn -1', full.spawn(0, 1, 0) === 0 && full.spawn(0, 1, 0) === 1 && full.spawn(0, 1, 0) === -1);
  // 저속 안착(sleep 신호 |vy|<1.5): 바닥 부근에서 vy=-1 → 반발 0.5 < 1.5 → 즉시 sleep
  const slow = createDropPool(2);
  const si = slow.spawn(0, 0.02, 0, 0, -1, 0);
  for (let i = 0; i < 10 && !(slow.flags[si] & DROP_FLAG_SLEEP); i += 1) slow.step(1 / 60);
  check('풀: 저속(vy<1.5) 즉시 sleep', (slow.flags[si] & DROP_FLAG_SLEEP) !== 0 && slow.bounces[si] === 0 && slow.y[si] === 0);
  // clear / determinism / fail-closed
  slow.clear();
  check('풀: clear', slow.activeCount === 0 && slow.sleepingCount === 0 && slow.flags[si] === 0 && slow.spawn(1, 1, 1) === 0);
  const mk = () => { const p = createDropPool(4); for (let i = 0; i < 4; i += 1) p.spawn(i - 2, 1, i, i - 1, 4, 0.5); for (let i = 0; i < 120; i += 1) p.step(1 / 60); return p; };
  const pA = mk(); const pB = mk();
  check('풀: 결정론', Array.from(pA.x).join(',') === Array.from(pB.x).join(',') && Array.from(pA.y).join(',') === Array.from(pB.y).join(',')
    && Array.from(pA.time).join(',') === Array.from(pB.time).join(','));
  const jp = createDropPool(NaN);
  check('풀: capacity NaN → 기본', jp.capacity === DROP_POOL_DEFAULTS.capacity);
  const ji = jp.spawn(NaN, Infinity, 'x', NaN, 'y', Infinity);
  check('풀: spawn 비유한 → 유한', ji === 0 && allFinite({ x: jp.x[0], y: jp.y[0], z: jp.z[0], vx: jp.vx[0], vy: jp.vy[0], vz: jp.vz[0] }));
  check('풀: step NaN/음수 → 0', jp.step(NaN) === 0 && jp.step(-1) === 0);
  check('풀: step 반환은 숫자(할당 없음)', typeof jp.step(1 / 60) === 'number');

  // find (클로드 findLoot 흡수) — 반경 내 첫 항목, onlyResting 옵션
  const fp = createDropPool(4);
  const f0 = fp.spawn(0, 1, 0, 0, 4, 0);
  const f1 = fp.spawn(0.5, 0.01, 0, 0, -1, 0);   // 바닥 부근 저속 → 곧 sleep
  fp.step(1 / 60); fp.step(1 / 60);
  check('풀: find 활성', fp.find(0.1, 0, 0.5, false) === f0 || fp.find(0.1, 0, 0.5, false) === f1);
  check('풀: find onlyResting 은 안착 항목만', fp.find(0.1, 0, 0.5, true) === f1 && (fp.flags[f1] & DROP_FLAG_SLEEP) !== 0);
  check('풀: find 범위 밖/무효 -1', fp.find(9, 9, 1, false) === -1 && fp.find(NaN, 0, 1, false) === -1);
  fp.release(f0); fp.release(f1);

  // writeLootInstances — THREE.InstancedMesh.instanceMatrix.array 직접 기록(GC-free)
  const lp = createDropPool(4);
  lp.spawn(1, 0, 2, 0, 4, 0);
  lp.spawn(-1, 0, -2, 0, 4, 0);
  lp.spawn(3, 0, 1, 0, 4, 0);
  for (let i = 0; i < 90; i += 1) lp.step(1 / 60);
  const fakeMesh = { instanceMatrix: { array: new Float32Array(16 * 4), needsUpdate: false }, count: 0 };
  const written = writeLootInstances(lp, fakeMesh, 0.3);
  check('인스턴스: 활성 개수만 기록', written === 3 && fakeMesh.count === 3 && fakeMesh.instanceMatrix.needsUpdate === true);
  const m0 = fakeMesh.instanceMatrix.array;
  check('인스턴스: 위치 열(12..14) 일치', near(m0[12], lp.x[0], 1e-6) && near(m0[13], lp.y[0], 1e-6) && near(m0[14], lp.z[0], 1e-6));
  const sx = m0[0]; const sz = m0[2];
  check('인스턴스: Y회전·스케일 행렬(정규직교)', near(sx * sx + sz * sz, 0.09, 1e-6) && near(m0[5], 0.3, 1e-6) && near(m0[15], 1, 1e-6) && near(m0[1], 0, 1e-9));
  const spinBefore = lp.spin[0];
  lp.step(1 / 60);
  check('풀: sleep 항목도 시각 회전은 계속(물리 연산 제외)', lp.spin[0] > spinBefore && lp.lastMoved === 0);
  lp.release(1);
  const written2 = lp.writeInstances(fakeMesh, 1);
  check('인스턴스: release 후 압축 재기록', written2 === 2 && fakeMesh.count === 2);
  check('인스턴스: 무효 mesh null-safe', writeLootInstances(lp, null, 1) === 0 && writeLootInstances(null, fakeMesh, 1) === 0 && writeLootInstances(lp, {}, 1) === 0);
}

/* ════════════════ 5. stepPendulumSway ════════════════ */
{
  const runSway = (state, input, dt, total, opts) => {
    let s = state;
    const n = Math.round(total / dt);
    const angles = [];
    const targets = [];
    for (let i = 0; i < n; i += 1) {
      s = stepPendulumSway(s, dt, input, opts);
      angles.push(s.angle); targets.push(s.target);
    }
    return { s, angles, targets };
  };
  // 무입력 정지
  const idle = runSway({ angle: 0, omega: 0, time: 0 }, { moveSpeed: 0, wind: 0 }, 1 / 60, 1);
  check('스웨이: 무입력 → 0 유지', Math.abs(idle.s.angle) < 1e-12 && Math.abs(idle.s.omega) < 1e-12 && idle.s.target === 0);
  // 이동 속도 정상값
  const mv2 = runSway({ angle: 0, omega: 0, time: 0 }, { moveSpeed: 2, wind: 0 }, 1 / 60, 2);
  const mv5 = runSway({ angle: 0, omega: 0, time: 0 }, { moveSpeed: 5, wind: 0 }, 1 / 60, 2);
  check('스웨이: 정상 각도 = speed·dragGain (2 m/s)', near(mv2.s.angle, 2 * SWAY_DEFAULTS.dragGain, 0.01));
  check('스웨이: 정상 각도 = speed·dragGain (5 m/s)', near(mv5.s.angle, 5 * SWAY_DEFAULTS.dragGain, 0.01));
  check('스웨이: 빠를수록 더 뒤젖힘', Math.max(...mv5.angles) > Math.max(...mv2.angles));
  check('스웨이: 2차 언더댐핑 오버슈트', Math.max(...mv5.angles) > 5 * SWAY_DEFAULTS.dragGain + 0.02);
  // 바람 파동
  const wnd = runSway({ angle: 0, omega: 0, time: 0 }, { moveSpeed: 0, wind: 1 }, 1 / 60, 4);
  const wMin = Math.min(...wnd.targets); const wMax = Math.max(...wnd.targets);
  check('스웨이: 바람 파동 목표 변화', wMax - wMin > 0.1 && wMin > 0 && wMax <= SWAY_DEFAULTS.maxAngle + 1e-12);
  check('스웨이: 바람에 반응해 흔들림', Math.max(...wnd.angles) > 0.1 && Math.max(...wnd.angles) < 1.2 && allFinite(wnd.s));
  // 릴리스 후 감쇠 진동
  let rel = { angle: mv5.s.angle, omega: 0, time: mv5.s.time };
  let minAfter = Infinity; let maxAfter = 0;
  for (let i = 0; i < 120; i += 1) {
    rel = stepPendulumSway(rel, 1 / 60, { moveSpeed: 0, wind: 0 });
    minAfter = Math.min(minAfter, rel.angle);
    maxAfter = Math.max(maxAfter, rel.angle);
  }
  check('스웨이: 입력 해제 후 0으로 감쇠', Math.abs(rel.angle) < 0.01 && Math.abs(rel.omega) < 0.05);
  check('스웨이: 감쇠 중 영점 교차(진동)', minAfter < -0.001);
  // 감쇠(damping) 차이
  const over = runSway({ angle: 0, omega: 0, time: 0 }, { moveSpeed: 5, wind: 0 }, 1 / 60, 2, { damping: 30 });
  check('스웨이: 과감쇠(damping 30) 오버슈트 없음', Math.max(...over.angles) <= 5 * SWAY_DEFAULTS.dragGain + 0.003);
  const under = runSway({ angle: 0, omega: 0, time: 0 }, { moveSpeed: 5, wind: 0 }, 1 / 60, 2, { damping: 2 });
  check('스웨이: 저감쇠가 더 크게 오버슈트', Math.max(...under.angles) > Math.max(...mv5.angles));
  // k 강성 차이: 큰 k가 더 빨리 도달
  const fastK = runSway({ angle: 0, omega: 0, time: 0 }, { moveSpeed: 5, wind: 0 }, 1 / 60, 0.25, { k: 120, damping: 8 });
  const slowK = runSway({ angle: 0, omega: 0, time: 0 }, { moveSpeed: 5, wind: 0 }, 1 / 60, 0.25, { k: 12, damping: 8 });
  check('스웨이: k 크면 더 빨리 반응', Math.abs(fastK.s.angle) > Math.abs(slowK.s.angle));
  // 프레임률 무관 (서브스텝 1/240)
  const s30 = runSway({ angle: 0, omega: 0, time: 0 }, { moveSpeed: 3, wind: 1 }, 1 / 30, 1);
  const s60 = runSway({ angle: 0, omega: 0, time: 0 }, { moveSpeed: 3, wind: 1 }, 1 / 60, 1);
  const s120 = runSway({ angle: 0, omega: 0, time: 0 }, { moveSpeed: 3, wind: 1 }, 1 / 120, 1);
  check('스웨이: 30/60/120Hz 일치', near(s30.s.angle, s60.s.angle, 1e-6) && near(s60.s.angle, s120.s.angle, 1e-6) && near(s30.s.time, s120.s.time, 1e-9));
  // 안정성: 극한 파라미터·큰 dt·장시간
  let st = { angle: 0, omega: 0, time: 0 };
  let stable = true;
  for (let i = 0; i < 3000; i += 1) {
    st = stepPendulumSway(st, 0.5, { moveSpeed: 100, wind: 10 }, { k: 200, damping: 0 });
    if (!allFinite(st) || Math.abs(st.angle) > Math.PI + 1e-9 || Math.abs(st.omega) > SWAY_DEFAULTS.maxOmega + 1e-9) { stable = false; break; }
  }
  check('스웨이: 극한 파라미터 3000스텝 안정(발산 없음)', stable);
  // fail-closed
  const junkS = stepPendulumSway({ angle: NaN, omega: Infinity, time: -5 }, NaN, { moveSpeed: NaN, wind: Infinity }, { k: NaN, damping: -10 });
  check('스웨이 fail-closed', allFinite(junkS));
  const frozenS = Object.freeze({ angle: 0.2, omega: 0, time: 0 });
  const fs = stepPendulumSway(frozenS, 1 / 60, Object.freeze({ moveSpeed: 5 }), Object.freeze({}));
  check('스웨이 동결 입력 불변', frozenS.angle === 0.2 && fs.angle > 0.2 && allFinite(fs));
  const hugeT = stepPendulumSway({ angle: 0, omega: 0, time: 0 }, 1e9, { moveSpeed: 5 }, {});
  check('스웨이 거대 dt → maxDt 클램프', allFinite(hugeT) && near(hugeT.time, SWAY_DEFAULTS.maxDt, 1e-9));
  check('스웨이 결정론', JSON.stringify(runSway({ angle: 0, omega: 0, time: 0 }, { moveSpeed: 3, wind: 1 }, 1 / 60, 1).s)
    === JSON.stringify(runSway({ angle: 0, omega: 0, time: 0 }, { moveSpeed: 3, wind: 1 }, 1 / 60, 1).s));
}

/* ════════════════ 6. createCapeVerlet · stepCapeVerlet ════════════════ */
{
  const anchor = { x: 0, y: 1.35, z: 0 };
  const cape = createCapeVerlet(anchor);
  check('망토: 5노드 Float32Array', cape.nodes === CAPE_NODES && CAPE_NODES === 5
    && cape.pos instanceof Float32Array && cape.prev instanceof Float32Array && cape.pos.length === 15 && cape.prev.length === 15);
  check('망토: 루트 = 앵커', near(cape.pos[0], 0, 1e-6) && near(cape.pos[1], 1.35, 1e-6) && near(cape.pos[2], 0, 1e-6));
  let segOk = true;
  for (let i = 1; i < 5; i += 1) {
    const d = Math.hypot(cape.pos[i * 3] - cape.pos[i * 3 - 3], cape.pos[i * 3 + 1] - cape.pos[i * 3 - 2], cape.pos[i * 3 + 2] - cape.pos[i * 3 - 1]);
    if (!near(d, CAPE_DEFAULTS.segLen, 1e-5)) segOk = false;
  }
  check('망토: 초기 세그먼트 길이 = segLen', segOk);
  check('망토: 초기 진단값 유한', allFinite({ a: cape.angle, x: cape.tipX, y: cape.tipY, z: cape.tipZ }));

  const runCape = (c, dt, total, anc, mot) => {
    const n = Math.round(total / dt);
    for (let i = 0; i < n; i += 1) stepCapeVerlet(c, dt, anc, mot);
    return c;
  };
  // 정지: 아래로 처진다
  const hang = createCapeVerlet(anchor);
  stepCapeVerlet(hang, 1 / 60, anchor, null);
  runCape(hang, 1 / 60, 2, anchor, null);
  check('망토: 정지 시 아래로 처짐', hang.tipY < anchor.y - 0.5 && hang.angle < 0.3);
  let hangSegOk = true;
  for (let i = 1; i < 5; i += 1) {
    const d = Math.hypot(hang.pos[i * 3] - hang.pos[i * 3 - 3], hang.pos[i * 3 + 1] - hang.pos[i * 3 - 2], hang.pos[i * 3 + 2] - hang.pos[i * 3 - 1]);
    if (!near(d, CAPE_DEFAULTS.segLen, 0.01)) hangSegOk = false;
  }
  check('망토: 제약(세그먼트 길이) 유지', hangSegOk);
  // +X 이동 → -X 로 뒤젖힘
  const mvp = createCapeVerlet(anchor);
  runCape(mvp, 1 / 60, 1.5, anchor, { vx: 5, vz: 0, windX: 0, windZ: 0 });
  check('망토: +X 이동 → 뒤(-X)로 뒤젖힘', mvp.tipX < anchor.x - 0.05 && mvp.angle > 0.3);
  let mvSegOk = true;
  for (let i = 1; i < 5; i += 1) {
    const d = Math.hypot(mvp.pos[i * 3] - mvp.pos[i * 3 - 3], mvp.pos[i * 3 + 1] - mvp.pos[i * 3 - 2], mvp.pos[i * 3 + 2] - mvp.pos[i * 3 - 1]);
    if (!near(d, CAPE_DEFAULTS.segLen, 0.03)) mvSegOk = false;
  }
  check('망토: 이동 중에도 세그먼트 유지', mvSegOk && allFinite({ a: mvp.tipX, b: mvp.tipY, c: mvp.tipZ, d: mvp.angle }));
  // +Z 이동 → -Z 로
  const mvz = createCapeVerlet(anchor);
  runCape(mvz, 1 / 60, 1.5, anchor, { vx: 0, vz: 5, windX: 0, windZ: 0 });
  check('망토: +Z 이동 → -Z 로 뒤젖힘', mvz.tipZ < anchor.z - 0.05);
  // 바람 +X — 바람 파동에 따라 흔들리며 +X 로 날림
  const wind = createCapeVerlet(anchor);
  let windMaxTipX = -Infinity;
  let windMaxAngle = 0;
  for (let i = 0; i < 90; i += 1) {
    stepCapeVerlet(wind, 1 / 60, anchor, { vx: 0, vz: 0, windX: 4, windZ: 0 });
    windMaxTipX = Math.max(windMaxTipX, wind.tipX);
    windMaxAngle = Math.max(windMaxAngle, wind.angle);
  }
  check('망토: +X 바람에 +X 로 날림', windMaxTipX > anchor.x + 0.1 && windMaxAngle > 0.25 && allFinite({ a: wind.tipX, b: wind.angle }));
  // 앵커 이동 추적
  const anc2 = { x: 1, y: 1.35, z: 0.5 };
  const mvAnchor = createCapeVerlet(anchor);
  stepCapeVerlet(mvAnchor, 1 / 60, anc2, { vx: 0, vz: 0 });
  check('망토: 루트가 새 앵커를 따라감', near(mvAnchor.pos[0], 1, 1e-6) && near(mvAnchor.pos[1], 1.35, 1e-6) && near(mvAnchor.pos[2], 0.5, 1e-6));
  // 지면 클램프
  const low = createCapeVerlet({ x: 0, y: 0.5, z: 0 });
  runCape(low, 1 / 60, 2, { x: 0, y: 0.5, z: 0 }, { vx: 0, vz: 0 });
  let aboveGround = true;
  for (let i = 1; i < 5; i += 1) if (low.pos[i * 3 + 1] < -1e-6) aboveGround = false;
  check('망토: 지면 아래로 안 내려감', aboveGround && allFinite({ a: low.tipY }));
  // 프레임률(30 vs 60Hz — 서브스텝 1/60)
  const c30 = createCapeVerlet(anchor); const c60 = createCapeVerlet(anchor);
  runCape(c30, 1 / 30, 1, anchor, { vx: 4, vz: 1, windX: 1, windZ: 0 });
  runCape(c60, 1 / 60, 1, anchor, { vx: 4, vz: 1, windX: 1, windZ: 0 });
  let diff30 = 0;
  for (let i = 1; i < 15; i += 1) diff30 = Math.max(diff30, Math.abs(c30.pos[i] - c60.pos[i]));
  check('망토: 30/60Hz 결과 일치(서브스텝)', diff30 < 1e-4);
  // 결정론
  const da = createCapeVerlet(anchor); const db = createCapeVerlet(anchor);
  runCape(da, 1 / 60, 1, anchor, { vx: 3, vz: -2, windX: 0.5, windZ: 0.2 });
  runCape(db, 1 / 60, 1, anchor, { vx: 3, vz: -2, windX: 0.5, windZ: 0.2 });
  check('망토: 결정론', Array.from(da.pos).join(',') === Array.from(db.pos).join(','));
  // 반환은 같은 객체(할당 없음) + 배열 정체성 유지
  const posRef = da.pos; const prevRef = da.prev;
  const ret = stepCapeVerlet(da, 1 / 60, anchor, { vx: 1 });
  check('망토: in-place 갱신(같은 객체·같은 배열)', ret === da && da.pos === posRef && da.prev === prevRef);
  // fail-closed
  const badCape = createCapeVerlet(anchor);
  badCape.pos[7] = NaN; badCape.prev[10] = Infinity;
  stepCapeVerlet(badCape, 1 / 60, anchor, null);
  check('망토: 손상 노드 복구(유한)', allFinite({ p: badCape.pos, q: badCape.prev, a: badCape.angle }));
  const nanDt = stepCapeVerlet(createCapeVerlet(anchor), NaN, anchor, null);
  check('망토: NaN dt → 유한', allFinite({ p: nanDt.pos }));
  const nanAnc = stepCapeVerlet(createCapeVerlet(anchor), 1 / 60, { x: NaN, y: Infinity, z: 'a' }, { vx: NaN });
  check('망토: NaN 앵커/모션 fail-closed', allFinite({ p: nanAnc.pos, a: nanAnc.anchorX, b: nanAnc.anchorY, c: nanAnc.anchorZ }));
  const frozenAnc = Object.freeze({ x: 0, y: 1.35, z: 0 });
  const frozenMot = Object.freeze({ vx: 3, vz: 0 });
  const fc = createCapeVerlet(frozenAnc);
  stepCapeVerlet(fc, 1 / 60, frozenAnc, frozenMot);
  check('망토: 동결 앵커/모션 불변', frozenAnc.y === 1.35 && frozenMot.vx === 3 && allFinite({ p: fc.pos }));
  check('망토 null 안전', stepCapeVerlet(null, 1 / 60, anchor, null) === null && createCapeVerlet(null).nodes === 5);

  // 리본 정점(verts) + 폭 + right 벡터(클로드 capePos 흡수)
  const vc = createCapeVerlet(anchor);
  check('망토: verts Float32Array(30) — 노드당 좌/우 6float', vc.verts instanceof Float32Array && vc.verts.length === 30);
  const wr = (vc.widthRoot * 0.5);
  check('망토: 루트 좌/우 폭 = widthRoot', near(vc.verts[0], vc.pos[0] - wr, 1e-6) && near(vc.verts[3], vc.pos[0] + wr, 1e-6)
    && near(vc.verts[1], vc.pos[1], 1e-6) && near(vc.verts[4], vc.pos[1], 1e-6));
  const wt = vc.widthTip * 0.5;
  const tk = 4 * 6;
  check('망토: 끝 노드 좌/우 폭 = widthTip', near(vc.verts[tk + 3] - vc.verts[tk], vc.widthTip, 1e-6) && near(wt, 0.25, 1e-9));
  const rc = createCapeVerlet(anchor);
  stepCapeVerlet(rc, 1 / 60, anchor, { vx: 0, vz: 0, rightX: 0, rightZ: 1 });
  check('망토: right 벡터로 폭 방향 회전', rc.verts[0] === rc.verts[3] && near(rc.verts[5] - rc.verts[2], rc.widthRoot, 1e-5));
  // THREE 연결 헬퍼(가짜 THREE 주입 — import 없음)
  class FakeAttr { constructor(arr, size) { this.array = arr; this.itemSize = size; this.usage = null; this.needsUpdate = false; } setUsage(u) { this.usage = u; } }
  class FakeGeo { constructor() { this.attrs = {}; this.idx = null; this.normals = 0; } setAttribute(n, a) { this.attrs[n] = a; } setIndex(i) { this.idx = i; } computeVertexNormals() { this.normals += 1; } }
  class FakeMesh { constructor(g, m) { this.geometry = g; this.material = m; this.userData = {}; this.frustumCulled = true; } }
  const FakeTHREE = { BufferAttribute: FakeAttr, BufferGeometry: FakeGeo, Mesh: FakeMesh, DynamicDrawUsage: 35048 };
  const cm = createCapeMesh(FakeTHREE, vc, 'mat');
  check('망토 메쉬: 생성 + verts 배열 공유(복사 없음)', cm instanceof FakeMesh && cm.geometry.attrs.position.array === vc.verts
    && cm.geometry.attrs.position.itemSize === 3 && cm.geometry.attrs.position.usage === 35048);
  check('망토 메쉬: 스트립 인덱스 4쿼드×6=24 · frustumCulled false', cm.geometry.idx.length === 24 && cm.frustumCulled === false && cm.material === 'mat');
  const umOk = updateCapeMesh(cm);
  check('망토 메쉬: update → needsUpdate + 노멀 재계산', umOk === true && cm.userData.posAttr.needsUpdate === true && cm.geometry.normals === 1);
  check('망토 메쉬: 부적합 THREE/mesh fail-closed', createCapeMesh(null, vc, 'm') === null && createCapeMesh(FakeTHREE, null, 'm') === null
    && createCapeMesh({}, vc, 'm') === null && updateCapeMesh(null) === false && updateCapeMesh({}) === false);
}

/* ════════════════ 7. createFixedStepRunner · interpolateCharacterState ════════════════ */
{
  check('FIXED_STEP: STEP 1/60 · MAX_FRAME 0.05 · MAX_STEPS 3',
    FIXED_STEP.STEP === 1 / 60 && FIXED_STEP.MAX_FRAME === 0.05 && FIXED_STEP.MAX_STEPS === 3 && Object.isFrozen(FIXED_STEP));
  const r = createFixedStepRunner();
  check('러너 기본값', r.STEP === 1 / 60 && r.MAX_FRAME === 0.05 && r.MAX_STEPS === 3 && r.accumulator === 0 && r.alpha === 0);
  // 60Hz: 매 프레임 1스텝, alpha ~0
  let calls = 0;
  for (let i = 0; i < 60; i += 1) r.advance(1 / 60, () => { calls += 1; });
  check('러너 60Hz: 60프레임 = 60스텝', calls === 60 && r.tick === 60 && r.lastSteps === 1 && near(r.alpha, 0, 1e-6) && near(r.accumulator, 0, 1e-9));
  // 120Hz: 총 스텝 비율 유지, lastSteps 0/1 번갈아, alpha 보간
  const r2 = createFixedStepRunner();
  let calls2 = 0; let zeroFrames = 0; let oneFrames = 0; let alphasOk = true;
  for (let i = 0; i < 120; i += 1) {
    r2.advance(1 / 120, () => { calls2 += 1; });
    if (r2.lastSteps === 0) zeroFrames += 1; else if (r2.lastSteps === 1) oneFrames += 1;
    if (!(r2.alpha >= 0 && r2.alpha < 1 + 1e-9)) alphasOk = false;
  }
  check('러너 120Hz: 2프레임당 1스텝(총 60)', calls2 === 60 && zeroFrames === 60 && oneFrames === 60 && alphasOk);
  // 스파이크 방어: rawDt 1.0 → 0.05 클램프, 최대 3스텝, 초과 시간 버림
  const r3 = createFixedStepRunner();
  let calls3 = 0;
  r3.advance(1.0, () => { calls3 += 1; });
  check('러너 스파이크: MAX_FRAME 0.05 · 3스텝', calls3 === 3 && r3.lastSteps === 3 && near(r3.lastDt, 0.05, 1e-12)
    && near(r3.droppedTime, 0.95, 1e-12) && near(r3.accumulator, 0, 1e-9) && near(r3.alpha, 0, 1e-6));
  // alpha 계산: dt 0.04 → 2스텝 + 남은 0.00667 → alpha 0.4
  const r4 = createFixedStepRunner();
  r4.advance(0.04, null);
  check('러너: alpha = 누적/STEP', r4.lastSteps === 2 && near(r4.alpha, (0.04 - 2 / 60) * 60, 1e-6) && near(r4.alpha, 0.4, 1e-6));
  // 작은 dt 누적 → 프레임 사이 보간 alpha
  const r5 = createFixedStepRunner();
  r5.advance(0.01, null);
  check('러너: 부분 누적 alpha', r5.lastSteps === 0 && near(r5.alpha, 0.6, 1e-6));
  r5.advance(0.01, null);
  check('러너: 누적 후 1스텝', r5.lastSteps === 1 && near(r5.alpha, 0.2, 1e-6));
  // maxSteps 제한(스파이럴 방지): maxFrame 0.1, maxSteps 2
  const r6 = createFixedStepRunner({ maxFrame: 0.1, maxSteps: 2 });
  let calls6 = 0;
  r6.advance(0.05, () => { calls6 += 1; });
  check('러너: MAX_STEPS 초과분 버림', calls6 === 2 && r6.lastSteps === 2 && r6.droppedTime > 0.01 && r6.accumulator < r6.STEP);
  // 무효 dt
  const r7 = createFixedStepRunner();
  check('러너 NaN/Infinity/음수 dt → 0스텝', r7.advance(NaN, null).lastSteps === 0 && r7.advance(Infinity, null).lastSteps === 0
    && r7.advance(-5, null).lastSteps === 0 && r7.lastDt === 0 && r7.alpha === 0);
  // 콜백 인자(STEP, 인덱스) + 반환은 runner 자신
  const r8 = createFixedStepRunner();
  const args = [];
  const retRunner = r8.advance(0.05, (st, idx) => args.push([st, idx]));
  check('러너: 콜백 인자/반환 자기자신', retRunner === r8 && args.length === 3 && args.every((a) => a[0] === r8.STEP)
    && args.map((a) => a[1]).join(',') === '0,1,2');
  // reset
  r3.reset();
  check('러너: reset', r3.accumulator === 0 && r3.alpha === 0 && r3.tick === 0 && r3.droppedTime === 0 && r3.lastSteps === 0);
  // resetClock 별칭(클로드 원본 흡수) — visibilitychange 직후 시계 되감기
  r3.advance(0.05, null);
  r3.resetClock();
  check('러너: resetClock 시계 되감기', r3.accumulator === 0 && r3.alpha === 0 && r3.tick === 0 && r3.lastSteps === 0);
  check('러너 옵션 클램프', (() => {
    const rx = createFixedStepRunner({ step: -1, maxFrame: NaN, maxSteps: 0 });
    return near(rx.STEP, 1 / 240, 1e-12) && rx.MAX_FRAME === 0.05 && rx.MAX_STEPS === 1;
  })());

  // interpolateCharacterState
  const prev = { x: 0, z: 0, vx: 0, vz: 0, yaw: 3.0 };
  const curr = { x: 2, z: -4, vx: 4, vz: -8, yaw: -3.0 };
  const out = {};
  const mid = interpolateCharacterState(Object.freeze(prev), Object.freeze(curr), 0.5, out);
  check('보간: out 재사용', mid === out && near(mid.x, 1, 1e-12) && near(mid.z, -2, 1e-12) && near(mid.vx, 2, 1e-12) && near(mid.vz, -4, 1e-12));
  check('보간: yaw 최단 경로(±π 통과)', Math.abs(Math.abs(mid.yaw) - Math.PI) < 1e-6 && near(mid.alpha, 0.5, 1e-12));
  const at0 = interpolateCharacterState(prev, curr, 0);
  const at1 = interpolateCharacterState(prev, curr, 1);
  check('보간 alpha 0/1 경계', near(at0.x, 0, 1e-12) && near(at1.x, 2, 1e-12) && near(at1.yaw, wrapAngle(-3.0), 1e-9));
  const bad = interpolateCharacterState({ x: NaN, yaw: 'a' }, { x: Infinity, z: 2, yaw: NaN }, NaN);
  check('보간 fail-closed', allFinite(bad) && bad.x === 0 && bad.z === 0 && bad.alpha === 0);
  check('보간 결정론/동결 불변', prev.x === 0 && curr.x === 2 && JSON.stringify(interpolateCharacterState(prev, curr, 0.3)) === JSON.stringify(interpolateCharacterState(prev, curr, 0.3)));
}

console.log(`darkchoco physics v46 QA ${pass}/${pass + fail} PASS`);
if (fail) process.exit(1);
