// test_act1_swept_projectiles_v49.js — III4 스윕 투사체 독립 QA (Node)
// 실행: node medieval-guild/qa/test_act1_swept_projectiles_v49.js
// 검증 수준: module_qa 만. 본편 통합·실제 판정/렌더·실기기는 미검증.
import assert from 'node:assert/strict';
import {
  CANONICAL_BOSS_ID,
  FIXED_DT_SECONDS,
  NUMERIC_HYPOTHESES,
  PROJECTILE_PRESETS,
  VERIFICATION_LEVELS,
  consumePierce,
  fixedStepPlan,
  getProjectilePreset,
  planPresetSubsteps,
  planSubsteps,
  segmentCircleSweep,
  stepProjectile,
  validateProjectilePresets,
} from '../src/rpg/act1_swept_projectiles_v49.js';

let passed = 0;
let total = 0;
function check(name, fn) {
  total += 1;
  try {
    fn();
    passed += 1;
  } catch (err) {
    console.error(`FAIL: ${name}\n  ${err.message}`);
    process.exitCode = 1;
  }
}
const clonePresets = () => PROJECTILE_PRESETS.map((p) => ({ ...p }));

// --- 프리셋 기본 -----------------------------------------------------------
check('정본 4종 id 순서·한글명', () => {
  assert.deepEqual(PROJECTILE_PRESETS.map((p) => p.id),
    ['arrow', 'fireball', 'magic_bolt', 'blood_lord_projectile']);
  assert.deepEqual(PROJECTILE_PRESETS.map((p) => p.nameKo),
    ['화살', '화염구', '마법탄', '혈군주 투사체']);
});
check('보스 투사체 blood_lord 연계, 나머지는 ownerId null', () => {
  assert.equal(CANONICAL_BOSS_ID, 'blood_lord');
  assert.equal(getProjectilePreset('blood_lord_projectile').ownerId, 'blood_lord');
  for (const id of ['arrow', 'fireball', 'magic_bolt']) {
    assert.equal(getProjectilePreset(id).ownerId, null);
  }
});
check('mobile 트레일 세그먼트 <= desktop, 수치 가설 범위 안', () => {
  for (const p of PROJECTILE_PRESETS) {
    assert.ok(p.trailSegmentsMobile <= p.trailSegmentsDesktop, p.id);
    assert.ok(p.speedMps >= NUMERIC_HYPOTHESES.speedRangeMps[0]);
    assert.ok(p.speedMps <= NUMERIC_HYPOTHESES.speedRangeMps[1]);
    assert.ok(p.radiusM >= NUMERIC_HYPOTHESES.radiusRangeM[0]);
    assert.ok(p.radiusM <= NUMERIC_HYPOTHESES.radiusRangeM[1]);
    assert.match(p.trailColor, /^#[0-9a-f]{6}$/);
  }
  assert.equal(NUMERIC_HYPOTHESES.balanceVerified, false);
});
check('프리셋·검증 결과 동결', () => {
  assert.ok(Object.isFrozen(PROJECTILE_PRESETS));
  assert.ok(PROJECTILE_PRESETS.every((p) => Object.isFrozen(p)));
  assert.ok(Object.isFrozen(validateProjectilePresets(clonePresets())));
});
check('VERIFICATION_LEVELS 구분', () => {
  assert.equal(VERIFICATION_LEVELS.MODULE_QA, 'module_qa');
  assert.match(VERIFICATION_LEVELS.INTEGRATION, /unverified/);
  assert.match(VERIFICATION_LEVELS.RENDER_AND_DEVICE, /unverified/);
});
check('알 수 없는/위조 preset id 거부', () => {
  assert.throws(() => getProjectilePreset('arrow2'), TypeError);
  assert.throws(() => getProjectilePreset('__proto__'), TypeError);
  assert.throws(() => getProjectilePreset(42), TypeError);
});

// --- descriptor 스냅샷 fail-closed -----------------------------------------
check('던지는 getter 미실행 (프리셋)', () => {
  let executed = false;
  const list = clonePresets();
  Object.defineProperty(list[0], 'speedMps', {
    enumerable: true,
    get() { executed = true; throw new Error('getter ran'); },
  });
  assert.throws(() => validateProjectilePresets(list), TypeError);
  assert.equal(executed, false);
});
check('던지는 getter 미실행 (점 입력)', () => {
  let executed = false;
  const from = { y: 0 };
  Object.defineProperty(from, 'x', {
    enumerable: true,
    get() { executed = true; return 0; },
  });
  assert.throws(() => segmentCircleSweep(from, { x: 1, y: 0 }, { x: 0, y: 0 }, 1), TypeError);
  assert.equal(executed, false);
});
check('sparse 배열 거부', () => {
  const list = clonePresets();
  delete list[1];
  assert.throws(() => validateProjectilePresets(list), TypeError);
  assert.throws(
    () => consumePierce({ pierceRemaining: 1, hitTargetIds: ['a', , 'b'], targetId: 'c' }),
    TypeError,
  );
});
check('중복 id·이름 거부, 누락·여분 거부', () => {
  const dup = clonePresets(); dup[1] = { ...dup[1], id: 'arrow' };
  assert.throws(() => validateProjectilePresets(dup), TypeError);
  const dupName = clonePresets(); dupName[1] = { ...dupName[1], nameKo: '화살' };
  assert.throws(() => validateProjectilePresets(dupName), TypeError);
  assert.throws(() => validateProjectilePresets(clonePresets().slice(0, 3)), TypeError);
  const extra = clonePresets(); extra.push({ ...extra[0], id: 'extra_one', nameKo: '추가' });
  assert.throws(() => validateProjectilePresets(extra), TypeError);
  const missingKey = clonePresets(); delete missingKey[0].radiusM;
  assert.throws(() => validateProjectilePresets(missingKey), TypeError);
  const extraKey = clonePresets(); extraKey[0] = { ...extraKey[0], damage: 999 };
  assert.throws(() => validateProjectilePresets(extraKey), TypeError);
});
check('프로토타입 키·심볼 키·비plain 객체 거부', () => {
  const proto = clonePresets();
  proto[0] = JSON.parse(`${JSON.stringify(proto[0]).slice(0, -1)},"__proto__":{"polluted":true}}`);
  assert.throws(() => validateProjectilePresets(proto), TypeError);
  assert.equal({}.polluted, undefined);
  const ctor = clonePresets(); ctor[0] = { ...ctor[0], constructor: 'x' };
  assert.throws(() => validateProjectilePresets(ctor), TypeError);
  const sym = clonePresets(); sym[0] = { ...sym[0], [Symbol('s')]: 1 };
  assert.throws(() => validateProjectilePresets(sym), TypeError);
  class Fake { constructor(p) { Object.assign(this, p); } }
  const inst = clonePresets(); inst[0] = new Fake(inst[0]);
  assert.throws(() => validateProjectilePresets(inst), TypeError);
  const inherited = clonePresets();
  inherited[0] = Object.create({ speedMps: 999 });
  Object.assign(inherited[0], { ...clonePresets()[0] });
  delete inherited[0].speedMps;
  assert.throws(() => validateProjectilePresets(inherited), TypeError);
});
check('거대 수치·NaN·Infinity·음수 속도/반경 거부', () => {
  for (const [key, value] of [
    ['speedMps', Number.NaN], ['speedMps', Infinity], ['speedMps', -1],
    ['speedMps', 0], ['speedMps', 1e9], ['radiusM', -0.1], ['radiusM', 0],
    ['radiusM', 1e6], ['pierceCount', -1], ['pierceCount', 1.5],
    ['lifetimeSeconds', -1], ['gravityScale', -0.1], ['trailOpacity', 1.5],
    ['trailOpacity', 0], ['trailSegmentsMobile', 999],
  ]) {
    const list = clonePresets();
    list[0] = { ...list[0], [key]: value };
    assert.throws(() => validateProjectilePresets(list), TypeError, `${key}=${value}`);
  }
  const mobileOver = clonePresets();
  mobileOver[0] = { ...mobileOver[0], trailSegmentsMobile: 17 }; // desktop 16 초과
  assert.throws(() => validateProjectilePresets(mobileOver), TypeError);
});
check('색 형식 위조 거부, 대문자 hex 정규화', () => {
  for (const bad of ['red', 'rgb(255,0,0)', '#fff', '#gggggg', ' #ff7a2f', '#ff7a2f ',
    '#ff7a2', '#ff7a2ff', '0xff7a2f', 0xff7a2f, null]) {
    const list = clonePresets();
    list[1] = { ...list[1], trailColor: bad };
    assert.throws(() => validateProjectilePresets(list), TypeError, String(bad));
  }
  const upper = clonePresets();
  upper[1] = { ...upper[1], trailColor: '#FF7A2F' };
  assert.equal(validateProjectilePresets(upper)[1].trailColor, '#ff7a2f');
});
check('숫자·영어 이름 거부', () => {
  for (const bad of ['화살2', '2화살', 'arrow', '화살 arrow', '', ' 화살', '화살 ', '화살!', 42]) {
    const list = clonePresets();
    list[0] = { ...list[0], nameKo: bad };
    assert.throws(() => validateProjectilePresets(list), TypeError, String(bad));
  }
});
check('ownerId 위조 거부', () => {
  const fakeBoss = clonePresets(); fakeBoss[0] = { ...fakeBoss[0], ownerId: 'blood_lord' };
  assert.throws(() => validateProjectilePresets(fakeBoss), TypeError);
  const wrongBoss = clonePresets(); wrongBoss[3] = { ...wrongBoss[3], ownerId: 'azgorath' };
  assert.throws(() => validateProjectilePresets(wrongBoss), TypeError);
  const noBoss = clonePresets(); noBoss[3] = { ...noBoss[3], ownerId: null };
  assert.throws(() => validateProjectilePresets(noBoss), TypeError);
});

// --- 선분-원 스윕 ------------------------------------------------------------
check('터널링: 양 끝점 밖이어도 중간 통과 명중', () => {
  const r = segmentCircleSweep({ x: -5, y: 0 }, { x: 5, y: 0 }, { x: 0, y: 0 }, 0.5);
  assert.equal(r.hit, true);
  assert.equal(r.t, 0.5);
  assert.equal(r.distanceM, 0);
});
check('경계 접촉 명중, 바로 바깥 빗나감', () => {
  const tangent = segmentCircleSweep({ x: -5, y: 0.5 }, { x: 5, y: 0.5 }, { x: 0, y: 0 }, 0.5);
  assert.equal(tangent.hit, true);
  const outside = segmentCircleSweep({ x: -5, y: 0.500001 }, { x: 5, y: 0.500001 }, { x: 0, y: 0 }, 0.5);
  assert.equal(outside.hit, false);
  const endpoint = segmentCircleSweep({ x: 0.5, y: 0 }, { x: 5, y: 0 }, { x: 0, y: 0 }, 0.5);
  assert.equal(endpoint.hit, true);
  assert.equal(endpoint.t, 0);
});
check('길이 0 선분은 점-원 판정', () => {
  assert.equal(segmentCircleSweep({ x: 0.3, y: 0 }, { x: 0.3, y: 0 }, { x: 0, y: 0 }, 0.5).hit, true);
  assert.equal(segmentCircleSweep({ x: 0.6, y: 0 }, { x: 0.6, y: 0 }, { x: 0, y: 0 }, 0.5).hit, false);
});
check('스윕 입력 검증: NaN·거대 좌표·음수 반경·여분 키', () => {
  assert.throws(() => segmentCircleSweep({ x: NaN, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 0 }, 1), TypeError);
  assert.throws(() => segmentCircleSweep({ x: 1e9, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 0 }, 1), TypeError);
  assert.throws(() => segmentCircleSweep({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 0 }, -1), TypeError);
  assert.throws(() => segmentCircleSweep({ x: 0, y: 0, z: 0 }, { x: 1, y: 0 }, { x: 0, y: 0 }, 1), TypeError);
  assert.ok(Object.isFrozen(segmentCircleSweep({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 0 }, 1)));
});

// --- 서브스텝 ----------------------------------------------------------------
check('서브스텝: 이동 거리 <= 반경 보장', () => {
  const plan = planPresetSubsteps('arrow', FIXED_DT_SECONDS); // 42/60=0.7m, 반경 0.12
  assert.equal(plan.substeps, 6);
  assert.ok(plan.stepDistanceM <= getProjectilePreset('arrow').radiusM);
  const slow = planSubsteps({ speedMps: 1, dtSeconds: FIXED_DT_SECONDS, radiusM: 0.5 });
  assert.equal(slow.substeps, 1);
});
check('서브스텝 상한 초과는 fail-closed, 잘못된 입력 거부', () => {
  assert.throws(() => planSubsteps({ speedMps: 1000, dtSeconds: 1, radiusM: 0.01 }), RangeError);
  assert.throws(() => planSubsteps({ speedMps: -1, dtSeconds: 0.1, radiusM: 0.5 }), TypeError);
  assert.throws(() => planSubsteps({ speedMps: 10, dtSeconds: NaN, radiusM: 0.5 }), TypeError);
  assert.throws(() => planPresetSubsteps('arrow', 0), TypeError);
});

// --- 관통 --------------------------------------------------------------------
check('관통 소모·종료·같은 대상 중복 소모 방지', () => {
  let state = { pierceRemaining: 1, hitTargetIds: [], targetId: 'mob_a' };
  let r = consumePierce(state);
  assert.deepEqual(
    { d: r.duplicate, t: r.terminated, left: r.pierceRemaining },
    { d: false, t: false, left: 0 },
  );
  r = consumePierce({ pierceRemaining: r.pierceRemaining, hitTargetIds: r.hitTargetIds, targetId: 'mob_a' });
  assert.equal(r.duplicate, true);
  assert.equal(r.pierceRemaining, 0);
  r = consumePierce({ pierceRemaining: 0, hitTargetIds: ['mob_a'], targetId: 'mob_b' });
  assert.equal(r.terminated, true);
  assert.deepEqual(r.hitTargetIds, ['mob_a', 'mob_b']);
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.hitTargetIds));
});
check('관통 입력 검증: 음수·중복 목록·위조 id', () => {
  assert.throws(() => consumePierce({ pierceRemaining: -1, hitTargetIds: [], targetId: 'a' }), TypeError);
  assert.throws(() => consumePierce({ pierceRemaining: 1, hitTargetIds: ['a', 'a'], targetId: 'b' }), TypeError);
  assert.throws(() => consumePierce({ pierceRemaining: 1, hitTargetIds: [], targetId: '__proto__' }), TypeError);
  assert.throws(() => consumePierce({ pierceRemaining: 1.5, hitTargetIds: [], targetId: 'a' }), TypeError);
});

// --- 고정 스텝 ---------------------------------------------------------------
check('FPS 무관: 30/60/144fps 1초 총 스텝 동일', () => {
  for (const fps of [30, 60, 144]) {
    let accumulator = 0;
    let steps = 0;
    for (let frame = 0; frame < fps; frame += 1) {
      const plan = fixedStepPlan({
        elapsedSeconds: 1 / fps,
        accumulatorSeconds: accumulator,
        fixedDtSeconds: FIXED_DT_SECONDS,
        maxSteps: 10,
      });
      steps += plan.steps;
      accumulator = plan.remainderSeconds;
      assert.equal(plan.droppedSeconds, 0);
    }
    assert.equal(steps, 60, `fps=${fps}`);
    assert.ok(accumulator < FIXED_DT_SECONDS);
  }
});
check('고정 스텝 상한: 초과분 dropped 보고, 음수/NaN 거부', () => {
  const plan = fixedStepPlan({
    elapsedSeconds: 1, accumulatorSeconds: 0, fixedDtSeconds: FIXED_DT_SECONDS, maxSteps: 5,
  });
  assert.equal(plan.steps, 5);
  assert.ok(plan.droppedSeconds > 0.9);
  assert.equal(plan.remainderSeconds, 0);
  assert.throws(() => fixedStepPlan({
    elapsedSeconds: -0.1, accumulatorSeconds: 0, fixedDtSeconds: FIXED_DT_SECONDS, maxSteps: 5,
  }), TypeError);
  assert.throws(() => fixedStepPlan({
    elapsedSeconds: NaN, accumulatorSeconds: 0, fixedDtSeconds: FIXED_DT_SECONDS, maxSteps: 5,
  }), TypeError);
});

// --- 전진 --------------------------------------------------------------------
check('stepProjectile: 중력·수명 만료·서브스텝·결정성', () => {
  const input = {
    presetId: 'arrow', x: 0, y: 10, vx: 42, vy: 0, ageSeconds: 0, dtSeconds: FIXED_DT_SECONDS,
  };
  const a = stepProjectile(input);
  const b = stepProjectile({ ...input });
  assert.deepEqual(a, b);
  assert.ok(a.vy < 0); // 화살 중력 배율 0.35
  assert.ok(a.to.x > 0 && a.to.y < 10);
  assert.equal(a.expired, false);
  assert.ok(a.substeps >= 1);
  const magic = stepProjectile({ ...input, presetId: 'magic_bolt', vx: 36 });
  assert.equal(magic.vy, 0); // 마법탄 중력 0
  const expiring = stepProjectile({ ...input, ageSeconds: 2.49, dtSeconds: 0.02 });
  assert.equal(expiring.expired, true); // 수명 2.5s 도달
  assert.throws(() => stepProjectile({ ...input, vx: Infinity }), TypeError);
  assert.throws(() => stepProjectile({ ...input, dtSeconds: 1 }), TypeError);
  assert.throws(() => stepProjectile({ ...input, presetId: 'nope' }), TypeError);
});
check('입력 비변조', () => {
  const list = clonePresets();
  const before = JSON.stringify(list);
  validateProjectilePresets(list);
  assert.equal(JSON.stringify(list), before);
  const pierceInput = { pierceRemaining: 1, hitTargetIds: ['mob_a'], targetId: 'mob_b' };
  consumePierce(pierceInput);
  assert.deepEqual(pierceInput.hitTargetIds, ['mob_a']);
});

console.log(`act1_swept_projectiles_v49 QA: ${passed}/${total} PASS`);
if (passed !== total) process.exit(1);
