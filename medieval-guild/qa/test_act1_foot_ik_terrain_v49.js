// QA: act1_foot_ik_terrain_v49 — 독립 Node 테스트 (node qa/test_act1_foot_ik_terrain_v49.js)
import assert from 'node:assert/strict';
import {
  TERRAIN_SEGMENTS, VERIFICATION_LEVELS, NUMERIC_HYPOTHESES, LIMITS,
  validateTerrainSegments, sampleTerrain, sampleHeight, planFootIk,
} from '../src/rpg/act1_foot_ik_terrain_v49.js';

let passed = 0;
let total = 0;
function check(name, fn) {
  total += 1;
  try { fn(); passed += 1; } catch (err) { console.error(`FAIL ${name}: ${err.message}`); }
}
function throwsCode(fn, code) {
  assert.throws(fn, (err) => err && err.code === code, `expected code ${code}`);
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

const baseSeg = () => ([
  { id: 'test_stairs', name: '시험 계단', kind: 'stairs', startS: 0, endS: 3, startHeight: 0, endHeight: 1.7, stepHeight: 0.17, stepDepth: 0.3 },
  { id: 'test_slope', name: '시험 경사', kind: 'slope', startS: 3, endS: 8, startHeight: 1.7, endHeight: 2.7 },
]);

// --- 기본 테이블 / 검증 수준 ---
check('default table has 6 contiguous segments', () => {
  assert.equal(TERRAIN_SEGMENTS.length, 6);
  assert.equal(TERRAIN_SEGMENTS[0].id, 'arden_castle_stairs');
  assert.equal(TERRAIN_SEGMENTS[3].kind, 'ramp');
  for (let i = 1; i < TERRAIN_SEGMENTS.length; i += 1) {
    assert.equal(TERRAIN_SEGMENTS[i].startS, TERRAIN_SEGMENTS[i - 1].endS);
    assert.ok(near(TERRAIN_SEGMENTS[i].startHeight, TERRAIN_SEGMENTS[i - 1].endHeight));
  }
});
check('verification levels distinguish unverified integration/IK/device', () => {
  assert.equal(VERIFICATION_LEVELS.moduleQa, 'module-qa');
  assert.equal(VERIFICATION_LEVELS.mainIntegration, 'not-verified');
  assert.equal(VERIFICATION_LEVELS.realIkSolver, 'not-verified');
  assert.equal(VERIFICATION_LEVELS.realDevice, 'not-verified');
  assert.ok(NUMERIC_HYPOTHESES.length >= 5 && Object.isFrozen(NUMERIC_HYPOTHESES));
  assert.ok(Object.isFrozen(TERRAIN_SEGMENTS) && Object.isFrozen(TERRAIN_SEGMENTS[0]));
  assert.ok(LIMITS.maxSegments > 0);
});

// --- 높이 샘플러: 계단 스냅 / 보간 / 경계 ---
check('stairs snap to tread heights', () => {
  assert.equal(sampleHeight(0), 0); // 첫 tread
  assert.equal(sampleHeight(0.29), 0);
  assert.ok(near(sampleHeight(0.3), 0.17)); // tread 경계 -> 다음 tread
  assert.ok(near(sampleHeight(5.99), 19 * 0.17));
  const d = sampleTerrain(0.45);
  assert.equal(d.stepIndex, 1);
  assert.equal(d.surfaceAngleDeg, 0);
});
check('slope/ramp linear interpolation', () => {
  assert.ok(near(sampleHeight(12), 3.4 + 2.4 * 0.5)); // 언덕 중간
  assert.ok(near(sampleHeight(28), 5.8 - 3.6 * 0.5)); // 카타콤 경사로 중간
  assert.ok(near(sampleHeight(20), 5.8)); // 평지
  assert.ok(sampleTerrain(12).surfaceAngleDeg > 0);
  assert.ok(sampleTerrain(28).surfaceAngleDeg < 0);
});
check('segment boundaries belong to next segment, final end included', () => {
  assert.equal(sampleTerrain(6).segmentId, 'arden_hill_slope');
  assert.ok(near(sampleHeight(6), 3.4));
  assert.equal(sampleTerrain(42).segmentId, 'catacomb_floor');
  assert.ok(near(sampleHeight(42), 0.4));
  assert.equal(sampleTerrain(0).segmentId, 'arden_castle_stairs');
});
check('descending catacomb stairs snap downward', () => {
  assert.ok(near(sampleHeight(34), 2.2));
  assert.ok(near(sampleHeight(34.3), 2.2 - 0.18));
  assert.ok(near(sampleHeight(36.99), 2.2 - 9 * 0.18));
});
check('out of range / NaN / Infinity / huge s fail-closed (no extrapolation)', () => {
  throwsCode(() => sampleHeight(-0.001), 'OUT_OF_RANGE');
  throwsCode(() => sampleHeight(42.001), 'OUT_OF_RANGE');
  throwsCode(() => sampleHeight(Number.NaN), 'NOT_FINITE_NUMBER');
  throwsCode(() => sampleHeight(Infinity), 'NOT_FINITE_NUMBER');
  throwsCode(() => sampleHeight(1e308), 'NUMBER_TOO_LARGE');
  throwsCode(() => sampleHeight('6'), 'NOT_FINITE_NUMBER');
});

// --- 닷 반례: descriptor 스냅샷 ---
check('throwing getter in segment is never invoked', () => {
  let invoked = 0;
  const seg = { ...baseSeg()[0] };
  Object.defineProperty(seg, 'startHeight', {
    enumerable: true, get() { invoked += 1; throw new Error('getter ran'); },
  });
  throwsCode(() => validateTerrainSegments([seg, baseSeg()[1]]), 'ACCESSOR_REJECTED');
  assert.equal(invoked, 0);
});
check('throwing getter element / plan input never invoked', () => {
  let invoked = 0;
  const arr = baseSeg();
  Object.defineProperty(arr, '1', { enumerable: true, get() { invoked += 1; return baseSeg()[1]; } });
  throwsCode(() => validateTerrainSegments(arr), 'ACCESSOR_REJECTED');
  const plan = { rightS: 1 };
  Object.defineProperty(plan, 'leftS', { enumerable: true, get() { invoked += 1; return 0; } });
  throwsCode(() => planFootIk(plan), 'ACCESSOR_REJECTED');
  assert.equal(invoked, 0);
});
check('sparse array, extra array key, non-plain object rejected', () => {
  const sparse = baseSeg(); delete sparse[0];
  throwsCode(() => validateTerrainSegments(sparse), 'SPARSE_ARRAY');
  const extra = baseSeg(); extra.bonus = 1;
  throwsCode(() => validateTerrainSegments(extra), 'UNKNOWN_KEY');
  class Seg {}
  const inst = Object.assign(new Seg(), baseSeg()[0]);
  throwsCode(() => validateTerrainSegments([inst]), 'NOT_PLAIN_OBJECT');
  throwsCode(() => validateTerrainSegments([]), 'ARRAY_LENGTH');
  throwsCode(() => validateTerrainSegments(new Array(65).fill(baseSeg()[0])), 'ARRAY_LENGTH');
});
check('missing/unknown keys rejected', () => {
  const missing = baseSeg(); delete missing[0].stepDepth;
  throwsCode(() => validateTerrainSegments(missing), 'MISSING_KEY');
  const unknown = baseSeg(); unknown[1].color = 'red';
  throwsCode(() => validateTerrainSegments(unknown), 'UNKNOWN_KEY');
  const stairKeysOnSlope = baseSeg(); stairKeysOnSlope[1].stepHeight = 0.2;
  throwsCode(() => validateTerrainSegments(stairKeysOnSlope), 'UNKNOWN_KEY');
  throwsCode(() => planFootIk({ leftS: 0 }), 'MISSING_KEY');
  throwsCode(() => planFootIk({ leftS: 0, rightS: 1, teleport: true }), 'UNKNOWN_KEY');
});

// --- 닷 반례: 중복/누락/겹침/역방향/프로토타입 키/이름 ---
check('duplicate id and duplicate name rejected', () => {
  const dupId = baseSeg(); dupId[1] = { ...dupId[1], id: 'test_stairs' };
  throwsCode(() => validateTerrainSegments(dupId), 'DUPLICATE_ID');
  const dupName = baseSeg(); dupName[1] = { ...dupName[1], name: '시험 계단' };
  throwsCode(() => validateTerrainSegments(dupName), 'DUPLICATE_NAME');
});
check('gap (missing segment), overlap, height discontinuity rejected', () => {
  const gap = baseSeg(); gap[1] = { ...gap[1], startS: 3.5, endS: 8.5 };
  throwsCode(() => validateTerrainSegments(gap), 'SEGMENT_GAP');
  const overlap = baseSeg(); overlap[1] = { ...overlap[1], startS: 2.5, endS: 7.5 };
  throwsCode(() => validateTerrainSegments(overlap), 'SEGMENT_OVERLAP');
  const jump = baseSeg(); jump[1] = { ...jump[1], startHeight: 2.0, endHeight: 3.0 };
  throwsCode(() => validateTerrainSegments(jump), 'HEIGHT_DISCONTINUITY');
});
check('reverse and zero-length segments rejected', () => {
  const rev = baseSeg(); rev[0] = { ...rev[0], startS: 3, endS: 0 };
  throwsCode(() => validateTerrainSegments(rev), 'REVERSE_SEGMENT');
  const zero = baseSeg(); zero[0] = { ...zero[0], endS: 0 };
  throwsCode(() => validateTerrainSegments(zero), 'REVERSE_SEGMENT');
});
check('prototype/reserved ids and __proto__ key rejected', () => {
  for (const id of ['__proto__', 'constructor', 'prototype', 'toString']) {
    const segs = baseSeg(); segs[0] = { ...segs[0], id };
    assert.throws(() => validateTerrainSegments(segs), (e) => e.code === 'INVALID_ID');
  }
  const evil = JSON.parse('[{"id":"evil_seg","name":"악성 구간","kind":"flat","startS":0,"endS":2,"startHeight":0,"endHeight":0,"__proto__":{"polluted":1}}]');
  throwsCode(() => validateTerrainSegments(evil), 'UNKNOWN_KEY');
  assert.equal({}.polluted, undefined);
});
check('numeric and English names rejected, Korean accepted', () => {
  for (const name of ['123', 'Castle Stairs', '계단1', 'Stairs 계단', '', ' 계단']) {
    const segs = baseSeg(); segs[0] = { ...segs[0], name };
    assert.throws(() => validateTerrainSegments(segs), (e) => e.code === 'INVALID_NAME', name);
  }
  assert.equal(validateTerrainSegments(baseSeg())[0].name, '시험 계단');
});
check('huge / NaN / Infinity segment numbers rejected', () => {
  for (const [patch, code] of [
    [{ startS: Number.NaN }, 'NOT_FINITE_NUMBER'],
    [{ endHeight: Infinity }, 'NOT_FINITE_NUMBER'],
    [{ startHeight: 1e308 }, 'NUMBER_TOO_LARGE'],
    [{ stepHeight: 5 }, 'NUMBER_OUT_OF_RANGE'],
    [{ stepDepth: 0.01 }, 'NUMBER_OUT_OF_RANGE'],
  ]) {
    const segs = baseSeg(); segs[0] = { ...segs[0], ...patch };
    assert.throws(() => validateTerrainSegments(segs), (e) => e.code === code, JSON.stringify(patch));
  }
});
check('inconsistent stairs / steep grade / flat rise rejected', () => {
  const badStair = baseSeg(); badStair[0] = { ...badStair[0], endHeight: 1.8 };
  badStair[1] = { ...badStair[1], startHeight: 1.8, endHeight: 2.8 };
  throwsCode(() => validateTerrainSegments(badStair), 'STAIR_INCONSISTENT');
  const steep = [{ id: 'steep_ramp', name: '가파른 경사로', kind: 'ramp', startS: 0, endS: 2, startHeight: 0, endHeight: 2 }];
  throwsCode(() => validateTerrainSegments(steep), 'GRADE_TOO_STEEP');
  const flatRise = [{ id: 'bad_flat', name: '나쁜 평지', kind: 'flat', startS: 0, endS: 2, startHeight: 0, endHeight: 1 }];
  throwsCode(() => validateTerrainSegments(flatRise), 'FLAT_RISE');
});
check('custom table snapshot is frozen copy, input mutation does not leak', () => {
  const input = baseSeg();
  const snap = validateTerrainSegments(input);
  input[0].startHeight = 999;
  assert.equal(snap[0].startHeight, 0);
  assert.ok(Object.isFrozen(snap) && Object.isFrozen(snap[0]));
  assert.ok(near(sampleHeight(1.5, baseSeg()), 5 * 0.17));
});

// --- FootIK 계획 ---
check('flat stance: pelvis offset 0, equal knees, pitch 0', () => {
  const plan = planFootIk({ leftS: 19, rightS: 19.4 });
  assert.equal(plan.ok, true);
  assert.ok(near(plan.left.targetHeight, 5.8) && near(plan.right.targetHeight, 5.8));
  assert.equal(plan.pelvisOffsetY, 0);
  assert.ok(near(plan.pelvisTargetY, 5.8 + 0.95));
  assert.ok(near(plan.kneeBendDeg.left, plan.kneeBendDeg.right));
  assert.equal(plan.left.footPitchDeg, 0);
});
check('stair stance: one tread up, pelvis drops half the delta', () => {
  const plan = planFootIk({ leftS: 0.1, rightS: 0.4 }); // 0 vs 0.17
  assert.equal(plan.ok, true);
  assert.ok(near(plan.measured.absHeightDelta, 0.17));
  assert.ok(near(plan.pelvisOffsetY, -0.085));
  assert.ok(near(plan.pelvisTargetY, 0.17 + 0.95 - 0.085));
  assert.ok(plan.kneeBendDeg.right > plan.kneeBendDeg.left); // 높은 발 쪽 무릎이 더 굽음
  assert.ok(Object.isFrozen(plan) && Object.isFrozen(plan.left));
});
check('slope stance: foot pitch follows slope, clamp explicit', () => {
  const plan = planFootIk({ leftS: 10, rightS: 10.4 });
  assert.equal(plan.ok, true);
  assert.ok(near(plan.left.footPitchDeg, Math.atan(0.2) * 180 / Math.PI, 1e-9));
  assert.equal(plan.left.pitchClamped, false);
  const clamped = planFootIk({ leftS: 28, rightS: 28.4, maxSlopeAlignDeg: 10 });
  assert.equal(clamped.ok, true);
  assert.equal(clamped.left.footPitchDeg, -10); // 경사로 -16.7도 -> -10 클램프
  assert.equal(clamped.left.pitchClamped, true);
});
check('max step exceeded: fail-closed, no targets', () => {
  const plan = planFootIk({ leftS: 0.1, rightS: 1.0 }); // 0 vs 0.51 > 0.45
  assert.equal(plan.ok, false);
  assert.equal(plan.reason, 'MAX_STEP_HEIGHT_EXCEEDED');
  assert.equal(plan.pelvisTargetY, null);
  assert.equal(plan.kneeBendDeg, null);
  assert.ok(near(plan.measured.absHeightDelta, 0.51));
  // 경계값: 정확히 한계면 허용
  const edge = planFootIk({ leftS: 0.1, rightS: 0.4, maxStepHeight: 0.17 });
  assert.equal(edge.ok, true);
});
check('knee bend limit and leg reach fail-closed', () => {
  const knee = planFootIk({ leftS: 19, rightS: 19.4, maxKneeBendDeg: 5 });
  assert.equal(knee.ok, false);
  assert.equal(knee.reason, 'KNEE_BEND_LIMIT_EXCEEDED');
  const reach = planFootIk({ leftS: 0.1, rightS: 0.4, legLength: 0.95, nominalPelvisHeight: 0.95, maxPelvisDrop: 0 });
  assert.equal(reach.ok, false);
  assert.equal(reach.reason, 'LEG_REACH_EXCEEDED');
});
check('foot spread limit and invalid plan numbers rejected', () => {
  const spread = planFootIk({ leftS: 19, rightS: 21 });
  assert.equal(spread.ok, false);
  assert.equal(spread.reason, 'MAX_FOOT_SPREAD_EXCEEDED');
  throwsCode(() => planFootIk({ leftS: Number.NaN, rightS: 1 }), 'NOT_FINITE_NUMBER');
  throwsCode(() => planFootIk({ leftS: 0, rightS: Infinity }), 'NOT_FINITE_NUMBER');
  throwsCode(() => planFootIk({ leftS: 0, rightS: 1, legLength: 1e308 }), 'NUMBER_OUT_OF_RANGE');
  throwsCode(() => planFootIk({ leftS: -1, rightS: 1 }), 'OUT_OF_RANGE');
  throwsCode(() => planFootIk(null), 'NOT_PLAIN_OBJECT');
});
check('pelvis drop clamp is explicit', () => {
  const plan = planFootIk({ leftS: 0.1, rightS: 0.7, maxPelvisDrop: 0.05, legLength: 1.3, maxKneeBendDeg: 120 }); // delta 0.34
  assert.equal(plan.ok, true);
  assert.equal(plan.pelvisDropClamped, true);
  assert.ok(near(plan.pelvisOffsetY, -0.05));
});

console.log(`PASS ${passed}/${total}`);
if (passed !== total) process.exit(1);
