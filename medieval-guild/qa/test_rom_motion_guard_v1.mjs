// test_rom_motion_guard_v1 — Node QA. 실행: node medieval-guild/qa/test_rom_motion_guard_v1.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MODULE_ID, VERSION, BLOCK_META, JOINT_KEYS, JOINT_LIMITS,
  getManifest, getJointLimits, severityForExcess,
  eulerToQuaternion, quaternionToEuler,
  validatePose, clampPose, checkSymmetry, isRomReport, isClampSuggestion,
} from '../src/rpg/rom_motion_guard_v1.mjs';

let passed = 0;
let total = 0;
function check(name, fn) {
  total += 1;
  try { fn(); passed += 1; } catch (e) { console.error(`FAIL ${name}: ${e.message}`); }
}
const zero = () => ({ x: 0, y: 0, z: 0 });
const fullPose = () => Object.fromEntries(JOINT_KEYS.map((k) => [k, zero()]));

// --- 메타/한계표 ---
check('meta/manifest', () => {
  assert.equal(MODULE_ID, 'rom_motion_guard_v1');
  assert.equal(VERSION, '1.1.1');
  assert.equal(BLOCK_META.deterministic, true);
  assert.equal(BLOCK_META.random, false);
  assert.ok(Object.isFrozen(BLOCK_META) && Object.isFrozen(JOINT_LIMITS) && Object.isFrozen(JOINT_LIMITS.elbow_left.x));
  const m = getManifest();
  assert.equal(m.id, MODULE_ID);
  assert.ok(Number.isSafeInteger(m.schemaVersion));
  assert.equal(m.files.length, 2);
});
check('8종 관절 14키, 좌우 한계 동일', () => {
  assert.equal(JOINT_KEYS.length, 14);
  for (const base of ['neck', 'shoulder', 'elbow', 'wrist', 'spine', 'hip', 'knee', 'ankle']) {
    assert.ok(JOINT_KEYS.some((k) => k === base || k.startsWith(`${base}_`)), base);
  }
  assert.deepEqual(JOINT_LIMITS.shoulder_left.x, JOINT_LIMITS.shoulder_right.x);
  assert.equal(getJointLimits('elbow_left').x.maxDeg, 150);
  assert.equal(getJointLimits('toe_left'), null);
  assert.equal(getJointLimits(null), null);
  assert.equal(getJointLimits('__proto__'), null);
});
check('소스에 Math.random/Date 없음', () => {
  const src = readFileSync(new URL('../src/rpg/rom_motion_guard_v1.mjs', import.meta.url), 'utf8');
  assert.ok(!src.includes('Math.random'));
  assert.ok(!src.includes('Date.now') && !src.includes('new Date'));
});

// --- 정상/위반/클램프/심각도 ---
check('중립 전신 포즈 ok/complete/symmetric', () => {
  const r = validatePose(fullPose());
  assert.equal(r.ok, true); assert.equal(r.complete, true); assert.equal(r.symmetric, true);
  assert.equal(r.summary.jointCount, 14); assert.equal(r.summary.violationCount, 0);
  assert.ok(isRomReport(r)); assert.ok(Object.isFrozen(r) && Object.isFrozen(r.clampedPose.neck));
});
check('부분 포즈는 허용하되 complete=false', () => {
  const r = validatePose({ neck: { x: 10, y: -20, z: 5 } });
  assert.equal(r.ok, true); assert.equal(r.complete, false);
  assert.equal(r.summary.missingCount, 13);
  assert.equal(validatePose({ neck: zero() }, { requireComplete: true }).ok, false);
});
check('팔꿈치 과신전/과굴곡 초과량·심각도·클램프', () => {
  const r = validatePose({ elbow_left: { x: 190, y: 0, z: -25 } });
  assert.equal(r.ok, false); assert.equal(r.valid, true); assert.equal(r.withinLimits, false);
  assert.equal(r.summary.violationCount, 2);
  const vx = r.violations.find((v) => v.axis === 'x');
  assert.equal(vx.excessDeg, 40); assert.equal(vx.clampedDeg, 150); assert.equal(vx.severity, 'critical');
  const vz = r.violations.find((v) => v.axis === 'z');
  assert.equal(vz.excessDeg, 15); assert.equal(vz.clampedDeg, -10); assert.equal(vz.severity, 'moderate');
  assert.equal(r.summary.worstSeverityLevel, 4);
  assert.ok(Number.isSafeInteger(r.summary.violationCount));
  // 클램프 제안을 다시 검증하면 한계 내
  assert.equal(validatePose(r.clampedPose).withinLimits, true);
});
check('경계값은 위반 아님, tolerance 확장', () => {
  assert.equal(validatePose({ knee_right: { x: 135, y: 10, z: -10 } }).ok, true);
  assert.equal(validatePose({ knee_right: { x: 138, y: 0, z: 0 } }).ok, false);
  assert.equal(validatePose({ knee_right: { x: 138, y: 0, z: 0 } }, { limitToleranceDeg: 3 }).ok, true);
});
check('심각도 경계', () => {
  assert.deepEqual(severityForExcess(0), { label: 'none', level: 0 });
  assert.equal(severityForExcess(5).label, 'minor');
  assert.equal(severityForExcess(5.1).label, 'moderate');
  assert.equal(severityForExcess(15).label, 'moderate');
  assert.equal(severityForExcess(30).label, 'major');
  assert.equal(severityForExcess(30.1).label, 'critical');
  assert.equal(severityForExcess(-1), null);
  assert.equal(severityForExcess(Number.NaN), null);
});
check('maxViolations 절단해도 총개수 유지', () => {
  const pose = { elbow_left: { x: 200, y: 50, z: 50 }, knee_left: { x: 200, y: 0, z: 0 } };
  const r = validatePose(pose, { maxViolations: 2 });
  assert.equal(r.violations.length, 2);
  assert.equal(r.violationsTruncated, true);
  assert.equal(r.summary.violationCount, 4);
  assert.equal(r.ok, false);
});
check('clampPose 분리 반환 + 위조 거부', () => {
  const c = clampPose({ ankle_left: { x: -80, y: 0, z: 0 } });
  // ok/policyOk는 원본 정책 통과(위반이라 false), 제안 존재는 suggestionAvailable로 분리.
  assert.equal(c.ok, false); assert.equal(c.policyOk, false); assert.equal(c.withinLimits, false);
  assert.equal(c.suggestionAvailable, true); assert.equal(c.suggestionPolicyOk, true);
  assert.equal(c.clampedPose.ankle_left.x, -50);
  assert.ok(isClampSuggestion(c));
  assert.equal(isClampSuggestion({ ...c }), false);
  const bad = clampPose({ ankle_left: { x: Number.NaN, y: 0, z: 0 } });
  assert.equal(bad.ok, false); assert.equal(bad.clampedPose, null);
  assert.equal(bad.suggestionAvailable, false); assert.equal(bad.suggestion, null);
  assert.equal(bad.suggestionPolicyOk, false);
});

// --- 쿼터니언 ---
check('오일러↔쿼터니언 왕복', () => {
  for (const e of [{ x: 0, y: 0, z: 0 }, { x: 30, y: -20, z: 10 }, { x: -45, y: 60, z: -80 }, { x: 120, y: 10, z: 170 }]) {
    const q = eulerToQuaternion(e);
    const norm = Math.hypot(q.x, q.y, q.z, q.w);
    assert.ok(Math.abs(norm - 1) < 1e-6, `norm ${norm}`);
    const back = quaternionToEuler(q);
    for (const axis of ['x', 'y', 'z']) assert.ok(Math.abs(back[axis] - e[axis]) < 1e-4, `${axis} ${back[axis]} vs ${e[axis]}`);
  }
  assert.deepEqual(eulerToQuaternion(zero()), { x: 0, y: 0, z: 0, w: 1 });
  assert.deepEqual(quaternionToEuler({ x: 0, y: 0, z: 0, w: 1 }), { x: 0, y: 0, z: 0 });
});
check('짐벌락 y=90 결정론(z=0)', () => {
  const q = eulerToQuaternion({ x: 20, y: 90, z: 30 });
  const e = quaternionToEuler(q);
  assert.equal(e.z, 0); assert.ok(Math.abs(e.y - 90) < 1e-4); assert.ok(Math.abs(e.x - 50) < 1e-4);
});
check('쿼터니언 포즈 검증(배열/래퍼 형태 포함)', () => {
  const q = eulerToQuaternion({ x: 160, y: 0, z: 0 }); // 무릎 한계 135 초과
  const r = validatePose({ knee_left: q });
  assert.equal(r.joints.knee_left.source, 'quaternion');
  assert.equal(r.withinLimits, false);
  // 정책 초과량은 변환 허용 0.01을 차감한 24.99, 엄격 초과량은 25로 분리된다.
  assert.ok(Math.abs(r.violations[0].excessDeg - 24.99) < 1e-4);
  assert.ok(Math.abs(r.violations[0].strictExcessDeg - 25) < 1e-4);
  assert.equal(validatePose({ neck: [10, 0, 0], spine: { euler: [0, 10, 0] }, hip_left: { quaternion: [0, 0, 0, 1] } }).ok, true);
});
check('비단위/영 쿼터니언 거부', () => {
  for (const q of [{ x: 0, y: 0, z: 0, w: 0 }, { x: 1, y: 1, z: 0, w: 0 }, { x: 0, y: 0, z: 0, w: 2 }]) {
    const r = validatePose({ neck: q });
    assert.equal(r.valid, false); assert.equal(r.clampedPose, null);
  }
  assert.equal(quaternionToEuler({ x: 0, y: 0, z: 0, w: 0 }), null);
  assert.equal(eulerToQuaternion({ x: 0, y: 0 }), null);
});

// --- 좌우 대칭 ---
check('mirror 대칭: x 동일, y/z 부호 반전', () => {
  const pose = { shoulder_left: { x: 40, y: 20, z: 30 }, shoulder_right: { x: 42, y: -19, z: -31 } };
  const r = validatePose(pose);
  assert.equal(r.symmetric, true);
  assert.equal(r.symmetry[0].maxDeltaDeg, 2);
  assert.equal(validatePose(pose, { symmetryMode: 'same' }).symmetric, false);
  assert.equal(checkSymmetry(pose).ok, true);
});
check('비대칭/한쪽만 존재', () => {
  const pose = { hip_left: { x: 10, y: 0, z: 0 }, hip_right: { x: 60, y: 0, z: 0 } };
  const r = validatePose(pose);
  assert.equal(r.symmetric, false);
  assert.equal(r.ok, true); // 기본은 정보성
  assert.equal(validatePose(pose, { requireSymmetry: true }).ok, false);
  const one = validatePose({ wrist_left: zero() });
  assert.equal(one.symmetric, false);
  assert.equal(one.symmetry[0].present, 'left');
  assert.equal(one.symmetry[0].maxDeltaDeg, null);
});

// --- 손상 입력 fail-closed ---
check('NaN/Infinity/문자열/범위초과 거부', () => {
  for (const v of [Number.NaN, Infinity, -Infinity, '10', null, undefined, 721, -721]) {
    const r = validatePose({ neck: { x: v, y: 0, z: 0 } });
    assert.equal(r.valid, false, String(v)); assert.equal(r.ok, false); assert.equal(r.clampedPose, null);
  }
});
check('getter 미호출(포즈/관절/옵션/배열)', () => {
  let calls = 0;
  const evil = {};
  Object.defineProperty(evil, 'neck', { enumerable: true, get() { calls += 1; return zero(); } });
  assert.equal(validatePose(evil).valid, false);
  const evilJoint = { x: 0, y: 0 };
  Object.defineProperty(evilJoint, 'z', { enumerable: true, get() { calls += 1; return 0; } });
  assert.equal(validatePose({ neck: evilJoint }).valid, false);
  const evilOpt = {};
  Object.defineProperty(evilOpt, 'requireComplete', { enumerable: true, get() { calls += 1; return true; } });
  assert.equal(validatePose({ neck: zero() }, evilOpt).valid, false);
  const evilArr = [0, 0];
  Object.defineProperty(evilArr, '2', { enumerable: true, get() { calls += 1; return 0; } });
  assert.equal(validatePose({ neck: evilArr }).valid, false);
  assert.equal(calls, 0);
});
check('sparse/추가 프로퍼티/비열거/심볼 거부', () => {
  const sparse = [0, , 0]; // eslint-disable-line no-sparse-arrays
  assert.equal(validatePose({ neck: sparse }).valid, false);
  const extra = [0, 0, 0]; extra.foo = 1;
  assert.equal(validatePose({ neck: extra }).valid, false);
  const hidden = { neck: zero() };
  Object.defineProperty(hidden, 'spine', { enumerable: false, value: zero() });
  assert.equal(validatePose(hidden).valid, false);
  const sym = { neck: zero(), [Symbol('s')]: 1 };
  assert.equal(validatePose(sym).valid, false);
});
check('위조 상태/미지 키/프로토타입 오염 거부', () => {
  assert.equal(validatePose({ neck: zero(), ok: true }).valid, false);
  assert.equal(validatePose({ neck: { x: 0, y: 0, z: 0, pass: true } }).valid, false);
  assert.equal(validatePose({ toe_left: zero() }).valid, false);
  assert.equal(validatePose(JSON.parse('{"__proto__":{"polluted":true},"neck":{"x":0,"y":0,"z":0}}')).valid, false);
  assert.equal({}.polluted, undefined);
  class Pose { constructor() { this.neck = zero(); } }
  assert.equal(validatePose(new Pose()).valid, false);
  assert.equal(validatePose([zero()]).valid, false);
  assert.equal(validatePose(null).valid, false);
  assert.equal(validatePose({}).valid, false);
  assert.equal(validatePose({ neck: { euler: zero(), x: 0 } }).valid, false);
  assert.equal(validatePose({ neck: { x: 0, y: 0 } }).valid, false);
});
check('옵션 손상/safe integer 반례', () => {
  const pose = { neck: zero() };
  for (const bad of [1.5, Number.MAX_SAFE_INTEGER + 1, 0, 43, -1, Number.NaN, '2']) {
    assert.equal(validatePose(pose, { maxViolations: bad }).valid, false, String(bad));
  }
  assert.equal(validatePose(pose, { maxViolations: 42 }).valid, true);
  assert.equal(validatePose(pose, { limitToleranceDeg: -1 }).valid, false);
  assert.equal(validatePose(pose, { limitToleranceDeg: Number.NaN }).valid, false);
  assert.equal(validatePose(pose, { symmetryMode: 'flip' }).valid, false);
  assert.equal(validatePose(pose, { requireComplete: 1 }).valid, false);
  assert.equal(validatePose(pose, { unknown: true }).valid, false);
  assert.equal(validatePose(pose, null).valid, false);
});
check('위조 리포트 거부(브랜드 검사)', () => {
  const r = validatePose(fullPose());
  assert.equal(isRomReport(r), true);
  assert.equal(isRomReport({ ...r }), false);
  assert.equal(isRomReport(JSON.parse(JSON.stringify(r))), false);
  assert.equal(isRomReport(null), false);
});

// --- 결정론/순수성 ---
check('키 순서 무관 결정론 + 입력 불변', () => {
  const a = { elbow_left: { x: 200, y: 0, z: 0 }, neck: { x: 10, y: 0, z: 0 }, knee_right: { x: 0, y: 0, z: 0 } };
  const b = { knee_right: { x: 0, y: 0, z: 0 }, neck: { x: 10, y: 0, z: 0 }, elbow_left: { x: 200, y: 0, z: 0 } };
  const snapshot = JSON.stringify(a);
  assert.deepEqual(validatePose(a), validatePose(b));
  assert.deepEqual(validatePose(a), validatePose(a));
  assert.equal(JSON.stringify(a), snapshot);
  const frozen = Object.freeze({ neck: Object.freeze({ x: -0, y: 0, z: 0 }) });
  const r = validatePose(frozen);
  assert.equal(r.ok, true);
  assert.ok(Object.is(r.joints.neck.eulerDeg.x, 0)); // -0 정규화
});

// --- 닷 HOLD 보완 v1.1.0 ---
check('HOLD1 경계: 쿼터니언 변환 오차만 허용, 오일러는 정확 판정', () => {
  // 경계각 135도 오일러->쿼터니언(외부 6자리 반올림 포함) 왕복이 위반이 되면 안 된다.
  const q6 = { x: 0.92388, y: 0, z: 0, w: 0.382683 }; // 추출하면 135.000066도
  const rq = validatePose({ knee_left: q6 });
  assert.equal(rq.withinLimits, true);
  assert.equal(rq.joints.knee_left.strictWithinLimits, false); // 엄격 기준 초과는 숨기지 않음
  assert.equal(rq.joints.knee_left.conversionToleranceDeg, 0.01);
  assert.equal(rq.joints.knee_left.appliedToleranceDeg, 0.01);
  // 같은 각을 오일러로 주면 변환 허용 없이 위반.
  const re = validatePose({ knee_left: { x: 135.005, y: 0, z: 0 } });
  assert.equal(re.withinLimits, false);
  assert.equal(re.joints.knee_left.conversionToleranceDeg, 0);
  // 쿼터니언 허용을 0으로 끄면 엄격 판정으로 복귀.
  assert.equal(validatePose({ knee_left: q6 }, { quaternionToleranceDeg: 0 }).withinLimits, false);
  // 허용(0.01) 밖 쿼터니언 초과는 정책 초과량만 위반, 제안 목표는 엄격 경계 135.
  const qOver = eulerToQuaternion({ x: 135.02, y: 0, z: 0 });
  const ro = validatePose({ knee_left: qOver });
  assert.equal(ro.withinLimits, false);
  assert.ok(Math.abs(ro.violations[0].excessDeg - 0.01) < 1e-4, String(ro.violations[0].excessDeg));
  assert.ok(Math.abs(ro.violations[0].strictExcessDeg - 0.02) < 1e-4);
  assert.equal(ro.violations[0].clampedDeg, 135);
  assert.equal(ro.violations[0].source, 'quaternion');
  // 허용 안쪽 쿼터니언도 제안은 엄격 경계로 당겨 오일러 재적용 시 깨끗하다.
  const qIn = eulerToQuaternion({ x: 135.005, y: 0, z: 0 });
  const ri = validatePose({ knee_left: qIn });
  assert.equal(ri.withinLimits, true);
  assert.equal(ri.clampedPose.knee_left.x, 135);
  assert.equal(validatePose(ri.clampedPose).withinLimits, true);
  // limitTolerance와 변환 허용은 합산되되 필드로 분리 노출된다.
  const both = validatePose({ knee_left: eulerToQuaternion({ x: 138.005, y: 0, z: 0 }) }, { limitToleranceDeg: 3 });
  assert.equal(both.withinLimits, true);
  assert.equal(both.joints.knee_left.appliedToleranceDeg, 3.01);
  // 옵션 상한/손상 거부: 변환 허용으로 한계를 넓힐 수 없다.
  for (const bad of [-0.1, 1.1, Number.NaN, '0.01']) {
    assert.equal(validatePose({ neck: zero() }, { quaternionToleranceDeg: bad }).valid, false, String(bad));
  }
  assert.equal(validatePose({ neck: zero() }, { quaternionToleranceDeg: 1 }).valid, true);
});
check('HOLD1 경계: 180도 정규화는 쿼터니언 추출에만 적용', () => {
  const q = eulerToQuaternion({ x: 180, y: 0, z: 0 });
  assert.equal(quaternionToEuler(q).x, 180);
  assert.equal(validatePose({ shoulder_left: q }).withinLimits, true); // 어깨 x 상한 180
  assert.equal(validatePose({ shoulder_left: { x: -180, y: 0, z: 0 } }).withinLimits, false); // 오일러 -180은 그대로
  // 내부 왕복 오차는 변환 허용보다 훨씬 작다.
  const back = quaternionToEuler(eulerToQuaternion({ x: 135, y: 0, z: 0 }));
  assert.ok(Math.abs(back.x - 135) < 1e-6, String(back.x));
});
check('HOLD2 순환/깊이 fail-closed(예외 없음)', () => {
  const circ = {}; circ.euler = circ;
  const rc = validatePose({ neck: circ });
  assert.equal(rc.valid, false); assert.equal(rc.ok, false); assert.equal(rc.clampedPose, null);
  assert.ok(rc.errors.some((e) => e.code === 'CIRCULAR_INPUT'));
  const circQ = {}; circQ.quaternion = circQ;
  assert.equal(validatePose({ neck: circQ }).valid, false);
  let deep = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 10000; i += 1) deep = { euler: deep };
  const rd = validatePose({ neck: deep });
  assert.equal(rd.valid, false);
  assert.ok(rd.errors.some((e) => e.code === 'MAX_DEPTH_EXCEEDED'));
  // 래퍼 1단계는 정상, 2단계는 거부.
  assert.equal(validatePose({ neck: { euler: { x: 0, y: 0, z: 0 } } }).valid, true);
  assert.equal(validatePose({ neck: { euler: { euler: { x: 0, y: 0, z: 0 } } } }).valid, false);
  // 포즈 자기참조/공유 객체: 자기참조 거부, 같은 중립 객체 공유는 허용.
  const selfPose = { neck: zero() }; selfPose.spine = selfPose;
  assert.equal(validatePose(selfPose).valid, false);
  const shared = zero();
  assert.equal(validatePose({ neck: shared, spine: shared }).valid, true);
  assert.equal(clampPose({ neck: circ }).suggestionAvailable, false);
  assert.equal(eulerToQuaternion(circ), null);
});
check('HOLD2 proxy 예외 fail-closed(예외 없음, getter 미호출)', () => {
  const revoked = (target) => { const r = Proxy.revocable(target, {}); r.revoke(); return r.proxy; };
  assert.equal(validatePose(revoked({ neck: zero() })).valid, false);
  assert.equal(validatePose({ neck: revoked(zero()) }).valid, false);
  assert.equal(validatePose({ neck: revoked([0, 0, 0]) }).valid, false);
  assert.equal(validatePose({ neck: zero() }, revoked({})).valid, false);
  assert.equal(clampPose(revoked({ neck: zero() })).ok, false);
  assert.equal(checkSymmetry(revoked({ neck: zero() })).ok, false);
  assert.equal(eulerToQuaternion(revoked(zero())), null);
  assert.equal(quaternionToEuler(revoked([0, 0, 0, 1])), null);
  assert.equal(isRomReport(revoked({})), false);
  const throwTrap = (target, trap) => new Proxy(target, { [trap]() { throw new Error('boom'); } });
  for (const trap of ['getPrototypeOf', 'ownKeys', 'getOwnPropertyDescriptor']) {
    assert.equal(validatePose(throwTrap({ neck: zero() }, trap)).valid, false, trap);
    assert.equal(validatePose({ neck: throwTrap(zero(), trap) }).valid, false, trap);
    assert.equal(validatePose({ neck: throwTrap([0, 0, 0], trap) }).valid, false, trap);
  }
  // 키 폭탄 proxy/객체는 상한에서 차단.
  const many = { neck: zero() };
  for (let i = 0; i < 100; i += 1) many[`k${i}`] = 0;
  const rm = validatePose(many);
  assert.equal(rm.valid, false);
  assert.ok(rm.errors.some((e) => e.code === 'TOO_MANY_KEYS'));
});
check('HOLD3 clampPose 제안/정책통과 분리', () => {
  // 위반 원본: 정책 실패 + 제안 존재 + 제안 재검증 통과가 동시에 분리 노출된다.
  const c = clampPose({ ankle_left: { x: -80, y: 0, z: 0 } });
  assert.equal(c.policyOk, false); assert.equal(c.suggestionAvailable, true);
  assert.equal(c.suggestionWithinLimits, true); assert.equal(c.suggestionStrictWithinLimits, true);
  assert.equal(c.suggestion.pose.ankle_left.x, -50);
  assert.ok(Object.isFrozen(c.suggestion));
  // requireComplete: 부분 포즈 제안이 있어도 정책/제안정책 모두 실패, 제안 자체는 존재.
  const partial = clampPose({ neck: zero() }, { requireComplete: true });
  assert.equal(partial.ok, false); assert.equal(partial.suggestionAvailable, true);
  assert.equal(partial.suggestionComplete, false); assert.equal(partial.suggestionPolicyOk, false);
  assert.equal(partial.suggestionWithinLimits, true);
  // requireSymmetry 비대칭: 클램프해도 비대칭이면 제안정책 실패.
  const asym = clampPose(
    { hip_left: { x: 10, y: 0, z: 0 }, hip_right: { x: 60, y: 0, z: 0 } },
    { requireSymmetry: true },
  );
  assert.equal(asym.policyOk, false); assert.equal(asym.suggestionSymmetric, false);
  assert.equal(asym.suggestionPolicyOk, false);
  // tolerance 안쪽: 원본 정책 통과, 제안은 tolerance 경계까지만 깨끗하고 엄격 기준은 실패로 분리.
  const tol = clampPose({ knee_left: { x: 138, y: 0, z: 0 } }, { limitToleranceDeg: 3 });
  assert.equal(tol.policyOk, true); assert.equal(tol.suggestionWithinLimits, true);
  assert.equal(tol.suggestionStrictWithinLimits, false);
  // 완전 정상 포즈: 정책 통과 + 제안정책 통과.
  const good = clampPose(fullPose(), { requireComplete: true, requireSymmetry: true });
  assert.equal(good.ok, true); assert.equal(good.suggestionPolicyOk, true);
  assert.equal(good.suggestionComplete, true); assert.equal(good.suggestionSymmetric, true);
  // 리포트 쪽도 같은 분리 필드를 가진다.
  const r = validatePose({ elbow_left: { x: 200, y: 0, z: 0 } });
  assert.equal(r.policyOk, false); assert.equal(r.inputValid, true); assert.equal(r.suggestionAvailable, true);
  const rf = validatePose({ elbow_left: { x: Number.NaN, y: 0, z: 0 } });
  assert.equal(rf.policyOk, false); assert.equal(rf.inputValid, false); assert.equal(rf.suggestionAvailable, false);
});


// --- HOLD 추가 반례 (v1.1.1) ---
check('HOLD1 경계 84개 전수: 오일러->쿼터니언(q9/q6/float32)->검증 오판 0', () => {
  let n = 0;
  for (const k of JOINT_KEYS) {
    for (const axis of ['x', 'y', 'z']) {
      for (const bound of ['minDeg', 'maxDeg']) {
        const e = { x: 0, y: 0, z: 0 };
        e[axis] = JOINT_LIMITS[k][axis][bound];
        n += 1;
        const q = eulerToQuaternion(e);
        const variants = [
          q,
          Object.fromEntries(Object.entries(q).map(([a, v]) => [a, Math.round(v * 1e6) / 1e6])),
          Object.fromEntries(Object.entries(q).map(([a, v]) => [a, Math.fround(v)])),
          Object.fromEntries(Object.entries(q).map(([a, v]) => [a, v === 0 ? 0 : -v])), // 이중피복 -q
        ];
        for (const v of variants) {
          assert.equal(validatePose({ [k]: v }).withinLimits, true, `${k}.${axis}=${e[axis]}`);
        }
        // 오일러 경계 정확값 통과, 0.001도 초과는 변환 허용 없이 위반.
        assert.equal(validatePose({ [k]: e }).withinLimits, true, `${k}.${axis} euler`);
        const over = { ...e, [axis]: e[axis] + (bound === 'maxDeg' ? 0.001 : -0.001) };
        assert.equal(validatePose({ [k]: over }).withinLimits, false, `${k}.${axis} euler over`);
      }
    }
  }
  assert.equal(n, 84);
  // 닷 인용 사례 고정: neck.x=60 왕복이 60.000023 등으로 오판되지 않는다.
  assert.ok(Math.abs(quaternionToEuler(eulerToQuaternion({ x: 60, y: 0, z: 0 })).x - 60) < 1e-6);
});
check('HOLD2 추가 proxy/순환 반례 fail-closed', () => {
  const revoked = (t) => { const r = Proxy.revocable(t, {}); r.revoke(); return r.proxy; };
  // 옵션 값 자리의 revoked proxy도 예외 없이 거부.
  assert.equal(validatePose({ neck: zero() }, { requireComplete: revoked({}) }).valid, false);
  assert.equal(validatePose({ neck: zero() }, { symmetryMode: revoked({}) }).valid, false);
  assert.equal(validatePose({ neck: zero() }, { limitToleranceDeg: revoked({}) }).valid, false);
  // ownKeys 폭탄/중복, RangeError를 던지는 trap.
  const huge = new Proxy({ neck: zero() }, { ownKeys: () => Array.from({ length: 100000 }, (_, i) => `k${i}`) });
  assert.equal(validatePose(huge).valid, false);
  const dup = new Proxy({}, {
    ownKeys: () => ['neck', 'neck'],
    getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true, value: zero() }),
    getPrototypeOf: () => Object.prototype,
  });
  assert.equal(validatePose(dup).valid, false);
  const rangeTrap = new Proxy([0, 0, 0], { getPrototypeOf() { throw new RangeError('boom'); } });
  assert.equal(validatePose({ neck: rangeTrap }).valid, false);
  // 배열 추가 프로퍼티 폭탄은 descriptor 조회 전에 키 상한으로 차단.
  const bomb = [0, 0, 0];
  for (let i = 0; i < 5000; i += 1) bomb[`k${i}`] = 1;
  const rb = validatePose({ neck: bomb });
  assert.equal(rb.valid, false);
  assert.ok(rb.errors.some((e) => e.code === 'TOO_MANY_KEYS'));
  // 포즈 자기참조, BigInt/Symbol 성분.
  const selfPose = {}; selfPose.neck = selfPose;
  assert.equal(validatePose(selfPose).valid, false);
  assert.equal(validatePose({ neck: { x: 10n, y: 0, z: 0 } }).valid, false);
  assert.equal(validatePose({ neck: { x: Symbol('s'), y: 0, z: 0 } }).valid, false);
});
check('HOLD3 clampPose 정책 매트릭스: 제안이 대칭을 만들어도 원본 ok 아님', () => {
  // 클램프하면 대칭이 되는 비대칭 원본: ok=false, 제안정책=true로 분리.
  const c = clampPose(
    { hip_left: { x: 130, y: 0, z: 0 }, hip_right: { x: 120, y: 0, z: 0 } },
    { requireSymmetry: true },
  );
  assert.equal(c.ok, false); assert.equal(c.policyOk, false);
  assert.equal(c.suggestionAvailable, true); assert.equal(c.suggestionSymmetric, true);
  assert.equal(c.suggestionPolicyOk, true);
  // requireComplete+requireSymmetry 동시: 제안이 대칭이어도 불완전하면 제안정책 실패.
  const both = clampPose(
    { hip_left: { x: 130, y: 0, z: 0 }, hip_right: { x: 120, y: 0, z: 0 } },
    { requireSymmetry: true, requireComplete: true },
  );
  assert.equal(both.ok, false); assert.equal(both.suggestionSymmetric, true);
  assert.equal(both.suggestionComplete, false); assert.equal(both.suggestionPolicyOk, false);
});


console.log(`rom_motion_guard_v1 QA: ${passed}/${total} passed`);
if (passed !== total) process.exit(1);
