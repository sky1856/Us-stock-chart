// test_act1_crowd_formations_v49.js — III7 군집 대형 모듈 독립 Node QA
// 실행: node medieval-guild/qa/test_act1_crowd_formations_v49.js
import assert from 'node:assert/strict';
import {
  BOSS_ESCORT_CENTER_ID,
  CROWD_FORMATIONS,
  CROWD_FORMATION_LIMITS,
  NUMERIC_HYPOTHESIS_NOTE,
  VERIFICATION_LEVELS,
  assignMembersToSlots,
  computeSlotTarget,
  computeTargetPositions,
  getCrowdFormation,
  listCrowdFormations,
  planRepulsionVectors,
  planSlotAssignments,
  validateCrowdFormation,
  validateCrowdFormations,
} from '../src/rpg/act1_crowd_formations_v49.js';

let passed = 0;
function ok(cond, label) {
  assert.ok(cond, label);
  passed += 1;
}
function eq(actual, expected, label) {
  assert.deepEqual(actual, expected, label);
  passed += 1;
}
function throws(fn, label) {
  assert.throws(fn, undefined, label);
  passed += 1;
}
function approx(actual, expected, label, eps = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= eps, `${label}: ${actual} != ${expected}`);
  passed += 1;
}
function cloneFormation(id) {
  return JSON.parse(JSON.stringify(getCrowdFormation(id)));
}

// --- 메타 / 검증 수준 -------------------------------------------------------
eq(VERIFICATION_LEVELS.moduleQa, 'verified-by-node-qa', 'module QA level');
eq(VERIFICATION_LEVELS.mainIntegration, 'unverified', 'integration unverified');
eq(VERIFICATION_LEVELS.realRvoMovement, 'unverified', 'real RVO unverified');
eq(VERIFICATION_LEVELS.realDevice, 'unverified', 'real device unverified');
ok(NUMERIC_HYPOTHESIS_NOTE.includes('가설'), 'numeric hypothesis note');
eq(BOSS_ESCORT_CENTER_ID, 'blood_lord', 'canonical boss id');

// --- 프리셋 구성 -------------------------------------------------------------
eq(CROWD_FORMATIONS.length, 4, 'four presets');
eq(listCrowdFormations().map((f) => f.id), [
  'encircle_target',
  'ranged_scatter_monsters',
  'ranged_scatter_companions',
  'boss_escort_blood_lord',
], 'preset ids in order');
eq(listCrowdFormations('monster').length, 3, 'monster presets');
eq(listCrowdFormations('companion').map((f) => f.id),
  ['ranged_scatter_companions'], 'companion presets');
throws(() => listCrowdFormations('npc'), 'bad role filter throws');
ok(validateCrowdFormations(CROWD_FORMATIONS).ok, 'all presets validate');
for (const f of CROWD_FORMATIONS) {
  ok(validateCrowdFormation(f).ok, `${f.id} validates`);
  ok(Object.isFrozen(f) && Object.isFrozen(f.slots) && Object.isFrozen(f.slots[0]),
    `${f.id} deep frozen`);
  eq(f.maxMembers, f.slots.length, `${f.id} maxMembers == slot count`);
  ok(f.neighborRadius >= f.minSpacing, `${f.id} neighborRadius >= minSpacing`);
  ok(/[가-힣]/.test(f.nameKo) && !/[0-9A-Za-z]/.test(f.nameKo), `${f.id} Korean name`);
  // 인접 슬롯 간격 독립 재계산
  const pts = f.slots.map((s) => ({
    a: s.angleRad, x: Math.cos(s.angleRad) * s.radius, z: Math.sin(s.angleRad) * s.radius,
  })).sort((p, q) => p.a - q.a);
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    ok(Math.hypot(p.x - q.x, p.z - q.z) >= f.minSpacing - 1e-9,
      `${f.id} adjacent spacing ${i}`);
  }
}
const escort = getCrowdFormation('boss_escort_blood_lord');
eq(escort.centerKind, 'boss', 'escort center kind');
eq(escort.centerId, 'blood_lord', 'escort center is blood_lord');
eq(getCrowdFormation('encircle_target').centerId, null, 'encircle has no boss center');
throws(() => getCrowdFormation('no_such_formation'), 'unknown id throws');
throws(() => getCrowdFormation('__proto__'), 'prototype id throws');
throws(() => getCrowdFormation(42), 'numeric id throws');

// --- 슬롯 배정 결정론 ---------------------------------------------------------
eq(planSlotAssignments('encircle_target', 8).map((p) => p.slotIndex),
  [0, 1, 2, 3, 4, 5, 6, 7], 'full ring assignment');
eq(planSlotAssignments('encircle_target', 4).map((p) => p.slotIndex),
  [0, 2, 4, 6], 'quarter ring evenly spaced');
eq(planSlotAssignments('encircle_target', 3).map((p) => p.slotIndex),
  [0, 2, 5], 'three of eight evenly spaced');
eq(planSlotAssignments('encircle_target', 1).map((p) => p.slotIndex), [0], 'single member');
eq(planSlotAssignments('boss_escort_blood_lord', 6).length, 6, 'escort full');
eq(planSlotAssignments('encircle_target', 3), planSlotAssignments('encircle_target', 3),
  'assignment deterministic across calls');
ok(Object.isFrozen(planSlotAssignments('encircle_target', 2)), 'plan frozen');
throws(() => planSlotAssignments('encircle_target', 0), 'count 0 rejected');
throws(() => planSlotAssignments('encircle_target', -1), 'negative count rejected');
throws(() => planSlotAssignments('encircle_target', 9), 'count over max rejected');
throws(() => planSlotAssignments('encircle_target', 2.5), 'fractional count rejected');
throws(() => planSlotAssignments('encircle_target', NaN), 'NaN count rejected');
throws(() => planSlotAssignments('encircle_target', Infinity), 'infinite count rejected');
throws(() => planSlotAssignments('encircle_target', '3'), 'string count rejected');

// --- 멤버 배정: id 정렬 동점 결정론 + 사망 제외 --------------------------------
const members = [
  { id: 'mob_c', role: 'monster' },
  { id: 'mob_a', role: 'monster' },
  { id: 'mob_b', role: 'monster', alive: false },
  { id: 'mob_d', role: 'monster' },
];
const assigned = assignMembersToSlots('encircle_target', members);
eq(assigned.map((a) => a.memberId), ['mob_a', 'mob_c', 'mob_d'],
  'dead excluded, sorted by id');
eq(assigned.map((a) => a.slotIndex), [0, 2, 5], 'member slots match count plan');
eq(assignMembersToSlots('encircle_target', [...members].reverse()), assigned,
  'input order does not change assignment');
eq(assignMembersToSlots('encircle_target', [{ id: 'mob_x', alive: false }]), [],
  'all dead -> empty plan');
throws(() => assignMembersToSlots('encircle_target', []), 'empty members rejected');
throws(() => assignMembersToSlots('encircle_target',
  [{ id: 'mob_a' }, { id: 'mob_a' }]), 'duplicate member id rejected');
throws(() => assignMembersToSlots('encircle_target',
  [{ id: 'ally_a', role: 'companion' }]), 'role mismatch rejected');
throws(() => assignMembersToSlots('encircle_target',
  Array.from({ length: 9 }, (_, i) => ({ id: `mob_${i}` }))), 'over capacity rejected');
throws(() => assignMembersToSlots('encircle_target',
  [{ id: 'mob_a', alive: 'yes' }]), 'non-boolean alive rejected');

// --- 목표 위치 계산 ------------------------------------------------------------
const center = { x: 10, z: -4 };
const t0 = computeSlotTarget('encircle_target', 0, center);
approx(t0.x, 10 + 2.2, 'slot0 x = center + radius');
approx(t0.z, -4, 'slot0 z = center');
const t2 = computeSlotTarget('encircle_target', 2, center); // 90도
approx(t2.x, 10, 'slot2 x', 1e-9);
approx(t2.z, -4 + 2.2, 'slot2 z');
const tFacing = computeSlotTarget('encircle_target', 0, center, Math.PI / 2);
approx(tFacing.x, 10, 'facing rotates slot x', 1e-9);
approx(tFacing.z, -4 + 2.2, 'facing rotates slot z');
const targets = computeTargetPositions('encircle_target', assigned, center);
eq(targets.map((t) => t.memberId), ['mob_a', 'mob_c', 'mob_d'], 'target member order');
for (const t of targets) {
  approx(Math.hypot(t.x - center.x, t.z - center.z), 2.2, 'target on ring radius');
}
throws(() => computeSlotTarget('encircle_target', 8, center), 'slot index over rejected');
throws(() => computeSlotTarget('encircle_target', -1, center), 'negative slot rejected');
throws(() => computeSlotTarget('encircle_target', 0, { x: NaN, z: 0 }), 'NaN center rejected');
throws(() => computeSlotTarget('encircle_target', 0, { x: 1e9, z: 0 }), 'huge center rejected');
throws(() => computeSlotTarget('encircle_target', 0, center, Infinity), 'infinite facing rejected');
throws(() => computeTargetPositions('encircle_target',
  [{ slotIndex: 0, slotId: 'encircle_0' }, { slotIndex: 0, slotId: 'encircle_0' }], center),
  'duplicate slot assignment rejected');
throws(() => computeTargetPositions('encircle_target',
  [{ slotIndex: 0, slotId: 'encircle_1' }], center), 'slot id mismatch rejected');

// --- 반발 벡터 -----------------------------------------------------------------
// 겹침(거리 0.5 < 최소 간격 1.2): 서로 반대 방향으로 분리
const overlap = planRepulsionVectors('encircle_target', [
  { id: 'mob_a', x: 0, z: 0 },
  { id: 'mob_b', x: 0.5, z: 0 },
]);
eq(overlap.map((r) => r.id), ['mob_a', 'mob_b'], 'repulsion output sorted by id');
ok(overlap[0].vx < 0 && overlap[1].vx > 0, 'overlap pushes apart');
approx(overlap[0].vx, -overlap[1].vx, 'overlap symmetric');
approx(overlap[0].vz, 0, 'overlap no z drift');
eq(overlap[0].overlappingNeighborIds, ['mob_b'], 'overlap flagged');
eq(overlap[0].neighborIds, ['mob_b'], 'neighbor flagged');
// 독립 재계산: weight 3.0 * (1 - 0.5 / 2.5) = 2.4
approx(overlap[1].magnitude, 3.0 * (1 - 0.5 / 2.5), 'repulsion magnitude formula');

// 멀리 떨어지면 반발 0
const far = planRepulsionVectors('encircle_target', [
  { id: 'mob_a', x: 0, z: 0 },
  { id: 'mob_b', x: 100, z: 0 },
]);
eq(far.map((r) => r.magnitude), [0, 0], 'far agents no repulsion');
eq(far[0].neighborIds, [], 'far agents not neighbors');

// 완전 겹침: id 순번 각도로 결정론 분리, 입력 순서 무관
const coincident = [
  { id: 'mob_c', x: 1, z: 1 },
  { id: 'mob_a', x: 1, z: 1 },
  { id: 'mob_b', x: 1, z: 1 },
];
const coinc1 = planRepulsionVectors('encircle_target', coincident);
const coinc2 = planRepulsionVectors('encircle_target', [...coincident].reverse());
eq(coinc1, coinc2, 'coincident separation input-order independent');
for (const r of coinc1) ok(r.magnitude > 0, `coincident ${r.id} separates`);
const dirs = coinc1.map((r) => Math.atan2(r.vz, r.vx));
ok(new Set(dirs.map((d) => d.toFixed(6))).size === 3, 'coincident directions distinct');

// 사망 제외: 죽은 에이전트는 출력·이웃 모두 없음
const withDead = planRepulsionVectors('encircle_target', [
  { id: 'mob_a', x: 0, z: 0 },
  { id: 'mob_dead', x: 0.1, z: 0, alive: false },
]);
eq(withDead.map((r) => r.id), ['mob_a'], 'dead agent excluded from output');
eq(withDead[0].magnitude, 0, 'dead agent causes no repulsion');
eq(planRepulsionVectors('encircle_target', [{ id: 'mob_a', x: 0, z: 0, alive: false }]),
  [], 'all dead agents -> empty');

// 최대 속도 캡
const crowded = planRepulsionVectors('encircle_target',
  Array.from({ length: 8 }, (_, i) => ({ id: `mob_${i}`, x: 0.01 * i, z: 0 })));
for (const r of crowded) {
  ok(r.magnitude <= getCrowdFormation('encircle_target').maxSpeed + 1e-9,
    `magnitude capped ${r.id}`);
}
throws(() => planRepulsionVectors('encircle_target', []), 'empty agents rejected');
throws(() => planRepulsionVectors('encircle_target',
  [{ id: 'mob_a', x: 0, z: 0 }, { id: 'mob_a', x: 1, z: 0 }]), 'duplicate agent rejected');
throws(() => planRepulsionVectors('encircle_target',
  [{ id: 'mob_a', x: NaN, z: 0 }]), 'NaN agent position rejected');
throws(() => planRepulsionVectors('encircle_target',
  [{ id: 'mob_a', x: 1e12, z: 0 }]), 'huge agent position rejected');
throws(() => planRepulsionVectors('encircle_target',
  [{ id: 'mob_a', x: 0, z: 0, bodyRadius: -1 }]), 'negative body radius rejected');

// --- 닷 반례: descriptor 스냅샷 fail-closed -------------------------------------
let getterCalls = 0;
const evil = cloneFormation('encircle_target');
Object.defineProperty(evil, 'minSpacing', {
  enumerable: true,
  get() { getterCalls += 1; throw new Error('getter must not run'); },
});
ok(!validateCrowdFormation(evil).ok, 'throwing getter formation rejected');
eq(getterCalls, 0, 'throwing getter never executed');
throws(() => planSlotAssignments(evil, 2), 'throwing getter plan rejected');
eq(getterCalls, 0, 'getter still not executed in plan');

const evilMember = { id: 'mob_a' };
Object.defineProperty(evilMember, 'alive', {
  enumerable: true,
  get() { getterCalls += 1; throw new Error('no'); },
});
throws(() => assignMembersToSlots('encircle_target', [evilMember]),
  'member getter rejected');
eq(getterCalls, 0, 'member getter never executed');

// sparse 배열
const sparseMembers = [{ id: 'mob_a' }, , { id: 'mob_b' }]; // eslint-disable-line no-sparse-arrays
throws(() => assignMembersToSlots('encircle_target', sparseMembers), 'sparse members rejected');
const sparseFormation = cloneFormation('encircle_target');
delete sparseFormation.slots[1];
ok(!validateCrowdFormation(sparseFormation).ok, 'sparse slots rejected');
ok(!validateCrowdFormations([CROWD_FORMATIONS[0], , CROWD_FORMATIONS[1]]).ok, // eslint-disable-line no-sparse-arrays
  'sparse formation list rejected');

// 중복 id / 슬롯
ok(!validateCrowdFormations([cloneFormation('encircle_target'),
  cloneFormation('encircle_target')]).ok, 'duplicate formation id rejected');
const dupSlot = cloneFormation('encircle_target');
dupSlot.slots[1].slotId = dupSlot.slots[0].slotId;
ok(!validateCrowdFormation(dupSlot).ok, 'duplicate slot id rejected');
const dupPos = cloneFormation('encircle_target');
dupPos.slots[1].angleRad = dupPos.slots[0].angleRad;
dupPos.slots[1].radius = dupPos.slots[0].radius;
ok(!validateCrowdFormation(dupPos).ok, 'duplicate slot position rejected');

// 프로토타입 키
const protoKey = JSON.parse(JSON.stringify(cloneFormation('encircle_target')));
Object.defineProperty(protoKey, '__proto__', { enumerable: true, value: { polluted: true } });
ok(!validateCrowdFormation(protoKey).ok, '__proto__ key rejected');
eq({}.polluted, undefined, 'no prototype pollution');
const ctorId = cloneFormation('encircle_target');
ctorId.id = 'constructor';
ok(!validateCrowdFormation(ctorId).ok, 'constructor id rejected');
throws(() => assignMembersToSlots('encircle_target', [{ id: 'prototype' }]),
  'prototype member id rejected');

// 거대 수치 / NaN / Infinity
for (const [field, value] of [
  ['minSpacing', NaN], ['minSpacing', Infinity], ['neighborRadius', 1e9],
  ['repulsionWeight', -1], ['maxSpeed', 0], ['maxMembers', 1000],
]) {
  const bad = cloneFormation('encircle_target');
  bad[field] = value;
  ok(!validateCrowdFormation(bad).ok, `${field}=${value} rejected`);
}
const badSlot = cloneFormation('encircle_target');
badSlot.slots[0].radius = 1e9;
ok(!validateCrowdFormation(badSlot).ok, 'huge slot radius rejected');
const badAngle = cloneFormation('encircle_target');
badAngle.slots[0].angleRad = Math.PI * 2;
ok(!validateCrowdFormation(badAngle).ok, 'angle >= 2pi rejected');
const tightSlots = cloneFormation('encircle_target');
tightSlots.minSpacing = 5; // 인접 간격(약 1.68)보다 큼 + neighborRadius 2.5 보다 큼
ok(!validateCrowdFormation(tightSlots).ok, 'spacing hypothesis violation rejected');

// 숫자·영어 이름 거부
for (const nameKo of ['포위2', 'Encircle', '포위 대형 A', '', '123', '포위!']) {
  const bad = cloneFormation('encircle_target');
  bad.nameKo = nameKo;
  ok(!validateCrowdFormation(bad).ok, `nameKo "${nameKo}" rejected`);
}

// 보스 중심 정본 강제
const wrongBoss = cloneFormation('boss_escort_blood_lord');
wrongBoss.centerId = 'azgorath';
ok(!validateCrowdFormation(wrongBoss).ok, 'non-canonical boss center rejected');
const fakeBoss = cloneFormation('encircle_target');
fakeBoss.centerId = 'blood_lord';
ok(!validateCrowdFormation(fakeBoss).ok, 'non-boss formation with centerId rejected');

// 허용 외 키 / 누락 키 / 잘못된 타입
const extraKey = cloneFormation('encircle_target');
extraKey.speed = 9;
ok(!validateCrowdFormation(extraKey).ok, 'unknown key rejected');
const missingKey = cloneFormation('encircle_target');
delete missingKey.maxSpeed;
ok(!validateCrowdFormation(missingKey).ok, 'missing key rejected');
ok(!validateCrowdFormation(null).ok, 'null rejected');
ok(!validateCrowdFormation([]).ok, 'array rejected');
ok(!validateCrowdFormation('encircle_target').ok, 'string rejected by validator');
ok(!validateCrowdFormations([]).ok, 'empty formation list rejected');
ok(CROWD_FORMATION_LIMITS.maxMembersPerPlan >= 8, 'limits sane');

// 커스텀 대형 객체도 같은 규칙으로 계획 가능 (원본 변형이 계획에 새지 않음)
const custom = cloneFormation('ranged_scatter_companions');
eq(planSlotAssignments(custom, 3).map((p) => p.slotIndex), [0, 2, 4],
  'custom formation object plan');

console.log(`PASS ${passed} assertions, 0 failures`);
