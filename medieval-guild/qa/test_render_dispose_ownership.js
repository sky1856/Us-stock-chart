// test_render_dispose_ownership.js
// 실행: node medieval-guild/qa/test_render_dispose_ownership.js
// 자체 assert 카운터로 검증하고 "N pass, 0 fail"을 출력한다. 실패 시 exit 1.

import assert from 'node:assert/strict';
import {
  planDispose,
  auditDisposePlan,
  simulateReentry,
  classifyOwnership,
  DISPOSE_ORDER,
  OWNERSHIP_VALUES,
  RESOURCE_KINDS,
} from '../src/render_dispose_ownership.js';

let pass = 0;
let fail = 0;
const failures = [];

function check(name, fn) {
  try {
    fn();
    pass += 1;
  } catch (err) {
    fail += 1;
    failures.push(`${name}: ${err && err.message ? err.message : err}`);
  }
}

const tex = (id, ownership = 'instance_owned', extra = {}) => ({ id, kind: 'texture', ownership, ...extra });
const mat = (id, ownership = 'instance_owned', extra = {}) => ({ id, kind: 'material', ownership, ...extra });
const geo = (id, ownership = 'instance_owned', extra = {}) => ({ id, kind: 'geometry', ownership, ...extra });
const stepIds = (plan) => plan.steps.map((s) => s.id);
const heldById = (plan, id) => plan.held.find((h) => h.id === id);

// ── 기본 분류와 순서 ─────────────────────────────────────────────────────────

check('해제 순서 텍스처→재질→지오메트리', () => {
  const plan = planDispose([geo('g1'), mat('m1'), tex('t1')]);
  assert.deepEqual(stepIds(plan), ['t1', 'm1', 'g1']);
  assert.deepEqual(plan.steps.map((s) => s.order), [0, 1, 2]);
  assert.equal(plan.ok, true);
});

check('DISPOSE_ORDER 상수 명시', () => {
  assert.deepEqual([...DISPOSE_ORDER], ['texture', 'material', 'geometry']);
  assert.deepEqual([...RESOURCE_KINDS], ['texture', 'material', 'geometry']);
  assert.ok(OWNERSHIP_VALUES.includes('shared_cache'));
  assert.ok(Object.isFrozen(DISPOSE_ORDER));
});

check('shared_cache 절대 해제 금지', () => {
  const plan = planDispose([tex('shared-tex', 'shared_cache'), mat('shared-mat', 'shared_cache'), geo('g1')]);
  assert.deepEqual(stepIds(plan), ['g1']);
  assert.equal(heldById(plan, 'shared-tex').reason, 'shared_cache');
  assert.equal(plan.summary.sharedCacheCount, 2);
});

check('borrowed 해제 금지', () => {
  const plan = planDispose([mat('borrowed-mat', 'borrowed')]);
  assert.equal(plan.steps.length, 0);
  assert.equal(heldById(plan, 'borrowed-mat').reason, 'borrowed');
});

check('unknown 해제 보류+보고', () => {
  const plan = planDispose([tex('mystery', 'unknown'), tex('known')]);
  assert.deepEqual(stepIds(plan), ['known']);
  assert.equal(heldById(plan, 'mystery').reason, 'unknown');
  assert.deepEqual(plan.unknown.map((u) => u.id), ['mystery']);
  assert.equal(plan.summary.unknownCount, 1);
});

check('소유권 미표기는 unknown으로 보류', () => {
  const plan = planDispose([{ id: 'no-ownership', kind: 'texture' }]);
  assert.equal(plan.steps.length, 0);
  assert.equal(heldById(plan, 'no-ownership').reason, 'unknown');
});

check('빈 입력은 ok, 단계 0', () => {
  const plan = planDispose([]);
  assert.equal(plan.ok, true);
  assert.equal(plan.steps.length, 0);
  assert.equal(plan.held.length, 0);
  assert.equal(plan.summary.resourceCount, 0);
});

check('summary 카운트 정확', () => {
  const plan = planDispose([
    tex('t1'), mat('m1', 'shared_cache'), geo('g1', 'borrowed'), tex('t2', 'unknown'),
  ]);
  assert.equal(plan.summary.disposeCount, 1);
  assert.equal(plan.summary.instanceOwnedCount, 1);
  assert.equal(plan.summary.sharedCacheCount, 1);
  assert.equal(plan.summary.borrowedCount, 1);
  assert.equal(plan.summary.unknownCount, 1);
  assert.equal(plan.summary.resourceCount, 4);
});

// ── 중복 id / 멱등 ───────────────────────────────────────────────────────────

check('중복 id는 정확히 1회만 계획', () => {
  const plan = planDispose([tex('t1'), tex('t1'), tex('t1')]);
  assert.equal(plan.steps.length, 1);
  assert.equal(plan.duplicates.length, 1);
  assert.equal(plan.duplicates[0].count, 3);
  assert.ok(plan.duplicates[0].reasons.includes('duplicate_occurrence'));
});

check('중복 등장 시 sources/ownerIds 병합', () => {
  const plan = planDispose([
    tex('t1', 'instance_owned', { source: 'sprite.material.map', ownerId: 'sprite-1' }),
    tex('t1', 'instance_owned', { source: 'material.map', ownerId: 'mesh-1' }),
  ]);
  assert.deepEqual(plan.steps[0].sources, ['material.map', 'sprite.material.map']);
  assert.deepEqual(plan.steps[0].ownerIds, ['mesh-1', 'sprite-1']);
});

check('이미 해제된 id(alreadyDisposedIds) 재계획 제외', () => {
  const plan = planDispose([tex('t1'), tex('t2')], { alreadyDisposedIds: ['t1'] });
  assert.deepEqual(stepIds(plan), ['t2']);
  assert.equal(heldById(plan, 't1').reason, 'already_disposed');
  assert.ok(plan.duplicates.some((d) => d.id === 't1' && d.reasons.includes('already_disposed')));
});

check('disposedKeys를 넘기면 재전송 멱등', () => {
  const first = planDispose([tex('t1'), mat('m1')]);
  const second = planDispose([tex('t1'), mat('m1')], { alreadyDisposedKeys: first.disposedKeys });
  assert.equal(second.steps.length, 0);
  assert.equal(second.summary.alreadyDisposedCount, 2);
  const third = planDispose([tex('t1'), mat('m1')], { alreadyDisposedKeys: first.disposedKeys });
  assert.deepEqual(third, second);
});

check('기술자 alreadyDisposed:true 제외', () => {
  const plan = planDispose([tex('t1', 'instance_owned', { alreadyDisposed: true })]);
  assert.equal(plan.steps.length, 0);
  assert.equal(heldById(plan, 't1').reason, 'already_disposed');
});

check('같은 id라도 generation이 오르면 새 자원으로 해제', () => {
  const first = planDispose([tex('t1', 'instance_owned', { generation: 0 })]);
  const second = planDispose(
    [tex('t1', 'instance_owned', { generation: 1 })],
    { alreadyDisposedKeys: first.disposedKeys },
  );
  assert.equal(second.steps.length, 1);
  assert.equal(second.steps[0].generation, 1);
});

check('alreadyDisposed 표기 불일치는 충돌로 보류', () => {
  const plan = planDispose([
    tex('t1', 'instance_owned', { alreadyDisposed: true }),
    tex('t1', 'instance_owned', { alreadyDisposed: false }),
  ]);
  assert.equal(plan.steps.length, 0);
  assert.equal(plan.conflicts.length, 1);
  assert.equal(plan.conflicts[0].reason, 'already_disposed_disagreement');
});

// ── 소유권 충돌 fail-closed ──────────────────────────────────────────────────

check('shared+owned 동시 표기 충돌 시 해제 금지+보고', () => {
  const plan = planDispose([tex('t1', 'shared_cache'), tex('t1', 'instance_owned')]);
  assert.equal(plan.steps.length, 0);
  assert.equal(plan.conflicts.length, 1);
  assert.equal(plan.conflicts[0].reason, 'ownership_conflict');
  assert.deepEqual(plan.conflicts[0].ownerships, ['instance_owned', 'shared_cache']);
  assert.equal(heldById(plan, 't1').reason, 'conflict');
});

check('borrowed+owned 충돌도 해제 금지', () => {
  const plan = planDispose([mat('m1', 'borrowed'), mat('m1', 'instance_owned')]);
  assert.equal(plan.steps.length, 0);
  assert.equal(plan.conflicts.length, 1);
});

check('shared+borrowed 충돌도 보류(둘 다 해제 금지는 유지)', () => {
  const plan = planDispose([mat('m1', 'shared_cache'), mat('m1', 'borrowed')]);
  assert.equal(plan.steps.length, 0);
  assert.equal(plan.conflicts.length, 1);
});

check('명시 shared + ownMaterial 플래그 충돌', () => {
  const plan = planDispose([
    mat('m1', 'shared_cache', { userData: { ownMaterial: true } }),
  ]);
  assert.equal(plan.steps.length, 0);
  assert.equal(plan.conflicts.length, 1);
});

check('unknown+owned는 확정 표기를 따라 해제', () => {
  const plan = planDispose([tex('t1', 'unknown'), tex('t1', 'instance_owned')]);
  assert.deepEqual(stepIds(plan), ['t1']);
  assert.equal(plan.conflicts.length, 0);
});

check('unknown+shared는 shared로 보류', () => {
  const plan = planDispose([tex('t1', 'unknown'), tex('t1', 'shared_cache')]);
  assert.equal(plan.steps.length, 0);
  assert.equal(heldById(plan, 't1').reason, 'shared_cache');
});

check('같은 id 다른 kind는 충돌로 보류', () => {
  const plan = planDispose([tex('x1'), mat('x1')]);
  assert.equal(plan.steps.length, 0);
  assert.equal(plan.conflicts[0].reason, 'kind_conflict');
});

// ── Sprite / ownMaterial / 중첩 펼치기 (DOT #179) ───────────────────────────

check('Sprite material+map 모두 계획, 텍스처 먼저', () => {
  const plan = planDispose([{
    id: 'sprite-1', kind: 'sprite',
    material: mat('sprite-mat', 'instance_owned', { map: tex('sprite-tex') }),
  }]);
  assert.deepEqual(stepIds(plan), ['sprite-tex', 'sprite-mat']);
  assert.ok(plan.steps[0].sources[0].includes('sprite'));
  assert.deepEqual(plan.steps[0].ownerIds, ['sprite-1']);
});

check('Sprite map 분류 없으면 unknown 보류로 드러남(조용한 누수 방지)', () => {
  const plan = planDispose([{
    id: 'sprite-1', kind: 'sprite',
    material: { id: 'sprite-mat', kind: 'material', ownership: 'instance_owned', map: { id: 'sprite-tex', kind: 'texture' } },
  }]);
  assert.deepEqual(stepIds(plan), ['sprite-mat']);
  assert.equal(heldById(plan, 'sprite-tex').reason, 'unknown');
});

check('material.userData.ownMaterial=true면 instance_owned 추론', () => {
  const plan = planDispose([
    { id: 'm1', kind: 'material', userData: { ownMaterial: true }, map: tex('t1') },
  ]);
  assert.deepEqual(stepIds(plan), ['t1', 'm1']);
});

check('mesh userData.ownMaterial 힌트가 재질에 전달', () => {
  const plan = planDispose([{
    id: 'mesh-1', kind: 'mesh', userData: { ownMaterial: true },
    geometry: geo('g1'),
    material: { id: 'm1', kind: 'material' },
  }]);
  assert.deepEqual(stepIds(plan), ['m1', 'g1']);
});

check('ownMaterial 힌트는 공유 텍스처 분류를 덮지 않음', () => {
  const plan = planDispose([{
    id: 'mesh-1', kind: 'mesh', userData: { ownMaterial: true },
    material: { id: 'm1', kind: 'material', map: tex('shared-tex', 'shared_cache') },
  }]);
  assert.deepEqual(stepIds(plan), ['m1']);
  assert.equal(heldById(plan, 'shared-tex').reason, 'shared_cache');
});

check('재질 맵 슬롯(map/normalMap/roughnessMap) 전부 텍스처로 계획', () => {
  const plan = planDispose([
    mat('m1', 'instance_owned', { map: tex('t-map'), normalMap: tex('t-normal'), roughnessMap: tex('t-rough', 'shared_cache') }),
  ]);
  assert.deepEqual(stepIds(plan), ['t-map', 't-normal', 'm1']);
  assert.equal(heldById(plan, 't-rough').reason, 'shared_cache');
});

check('재질 배열(material array) 펼치기', () => {
  const plan = planDispose([{
    id: 'mesh-1', kind: 'mesh',
    material: [mat('m1'), mat('m2', 'shared_cache')],
    geometry: geo('g1'),
  }]);
  assert.deepEqual(stepIds(plan), ['m1', 'g1']);
});

check('group children 중첩 mesh/sprite 펼치기', () => {
  const plan = planDispose([{
    id: 'town', kind: 'group',
    children: [
      { id: 'mesh-1', kind: 'mesh', geometry: geo('g1'), material: mat('m1', 'instance_owned', { map: tex('t1') }) },
      { id: 'sprite-1', kind: 'sprite', material: mat('sm1', 'instance_owned', { map: tex('st1') }) },
    ],
  }]);
  assert.deepEqual(stepIds(plan), ['st1', 't1', 'm1', 'sm1', 'g1']);
});

check('공유 PBR 캐시 재질+텍스처 보류, 인스턴스 지오메트리만 해제', () => {
  const plan = planDispose([{
    id: 'mesh-1', kind: 'mesh', geometry: geo('g1'),
    material: mat('pbr-mat', 'shared_cache', { map: tex('pbr-tex', 'shared_cache'), normalMap: tex('pbr-normal', 'shared_cache') }),
  }]);
  assert.deepEqual(stepIds(plan), ['g1']);
  assert.equal(plan.summary.sharedCacheCount, 3);
});

check('userData.ownMaterial 객체 기술자 펼치기', () => {
  const plan = planDispose([{
    id: 'mesh-1', kind: 'mesh',
    material: mat('base-mat', 'shared_cache'),
    userData: { ownMaterial: { id: 'own-mat', kind: 'material' } },
  }]);
  assert.deepEqual(stepIds(plan), ['own-mat']);
});

check('같은 공유 재질 객체 참조 재사용(DAG) 허용, 1회 보류', () => {
  const shared = mat('pbr-mat', 'shared_cache', { map: tex('pbr-tex', 'shared_cache') });
  const plan = planDispose([
    { id: 'mesh-1', kind: 'mesh', material: shared, geometry: geo('g1') },
    { id: 'mesh-2', kind: 'mesh', material: shared, geometry: geo('g2') },
  ]);
  assert.deepEqual(stepIds(plan), ['g1', 'g2']);
  assert.equal(plan.summary.sharedCacheCount, 2);
  assert.equal(plan.ok, true);
});

// ── 오염/무효 입력 fail-closed ───────────────────────────────────────────────

check('__proto__ 키 오염 입력 fail-closed(단계 0)', () => {
  const polluted = JSON.parse('{"id":"t1","kind":"texture","ownership":"instance_owned","__proto__":{"polluted":true}}');
  const plan = planDispose([polluted, tex('t2')]);
  assert.equal(plan.ok, false);
  assert.equal(plan.steps.length, 0);
  assert.ok(plan.errors.some((e) => e.code === 'polluted_input'));
  assert.equal({}.polluted, undefined);
});

check('constructor 키 오염 입력 fail-closed', () => {
  const polluted = JSON.parse('{"id":"t1","kind":"texture","ownership":"instance_owned","constructor":{"x":1}}');
  const plan = planDispose([polluted]);
  assert.equal(plan.ok, false);
  assert.equal(plan.steps.length, 0);
});

check('순환 참조 fail-closed', () => {
  const node = { id: 'g', kind: 'group', children: [] };
  node.children.push(node);
  const plan = planDispose([node]);
  assert.equal(plan.ok, false);
  assert.equal(plan.steps.length, 0);
});

check('함수 값 포함 fail-closed', () => {
  const plan = planDispose([tex('t1', 'instance_owned', { dispose: () => {} })]);
  assert.equal(plan.ok, false);
  assert.equal(plan.steps.length, 0);
});

check('getter 포함 fail-closed', () => {
  const node = { id: 't1', kind: 'texture' };
  Object.defineProperty(node, 'ownership', { enumerable: true, get: () => 'instance_owned' });
  const plan = planDispose([node]);
  assert.equal(plan.ok, false);
  assert.equal(plan.steps.length, 0);
});

check('클래스 인스턴스(비순수 객체) fail-closed', () => {
  class FakeTexture { constructor() { this.id = 't1'; this.kind = 'texture'; this.ownership = 'instance_owned'; } }
  const plan = planDispose([new FakeTexture()]);
  assert.equal(plan.ok, false);
  assert.equal(plan.steps.length, 0);
});

check('배열 아닌 입력 fail-closed', () => {
  const plan = planDispose('nope');
  assert.equal(plan.ok, false);
  assert.equal(plan.steps.length, 0);
  assert.equal(planDispose(null).ok, false);
  assert.equal(planDispose().ok, false);
});

check('잘못된 alreadyDisposedKeys fail-closed', () => {
  const plan = planDispose([tex('t1')], { alreadyDisposedKeys: ['not-a-key'] });
  assert.equal(plan.ok, false);
  assert.equal(plan.steps.length, 0);
});

check('무효 ownership 문자열은 보류+오류, 다른 자원은 계획', () => {
  const plan = planDispose([tex('t1', 'mine'), tex('t2')]);
  assert.equal(plan.ok, false);
  assert.deepEqual(stepIds(plan), ['t2']);
  assert.equal(heldById(plan, 't1').reason, 'invalid');
});

check('무효 kind는 보류+오류', () => {
  const plan = planDispose([{ id: 'x1', kind: 'shader', ownership: 'instance_owned' }, tex('t1')]);
  assert.equal(plan.ok, false);
  assert.deepEqual(stepIds(plan), ['t1']);
  assert.equal(heldById(plan, 'x1').reason, 'invalid');
});

check('id 없는 자원은 오류, 해제 계획 없음', () => {
  const plan = planDispose([{ kind: 'texture', ownership: 'instance_owned' }]);
  assert.equal(plan.ok, false);
  assert.equal(plan.steps.length, 0);
});

check('무효 generation 보류+오류', () => {
  const plan = planDispose([tex('t1', 'instance_owned', { generation: -1 })]);
  assert.equal(plan.ok, false);
  assert.equal(plan.steps.length, 0);
  assert.equal(heldById(plan, 't1').reason, 'invalid');
});

// ── 입력 무변경 / 반환 동결 / 결정론 ─────────────────────────────────────────

check('입력 무변경(깊은 스냅샷 동일)', () => {
  const input = [{
    id: 'mesh-1', kind: 'mesh', userData: { ownMaterial: true },
    geometry: geo('g1'),
    material: { id: 'm1', kind: 'material', map: tex('t1') },
  }];
  const snapshot = JSON.stringify(input);
  planDispose(input, { alreadyDisposedIds: [] });
  assert.equal(JSON.stringify(input), snapshot);
});

check('반환 깊은 동결', () => {
  const plan = planDispose([tex('t1'), mat('m1', 'shared_cache')]);
  assert.ok(Object.isFrozen(plan));
  assert.ok(Object.isFrozen(plan.steps));
  assert.ok(Object.isFrozen(plan.steps[0]));
  assert.ok(Object.isFrozen(plan.steps[0].sources));
  assert.ok(Object.isFrozen(plan.held));
  assert.ok(Object.isFrozen(plan.summary));
  assert.ok(Object.isFrozen(plan.disposedKeys));
  assert.throws(() => { plan.steps.push({}); }, TypeError);
  assert.throws(() => { plan.steps[0].id = 'hacked'; }, TypeError);
});

check('반환값이 입력 객체를 참조하지 않음(깊은복사)', () => {
  const descriptor = tex('t1', 'instance_owned', { source: 'material.map' });
  const plan = planDispose([descriptor]);
  assert.notEqual(plan.steps[0], descriptor);
  descriptor.id = 'changed-after';
  assert.equal(plan.steps[0].id, 't1');
});

check('결정론: 같은 입력 두 번 같은 계획', () => {
  const input = [geo('g2'), tex('t2'), mat('m1'), tex('t1'), geo('g1')];
  assert.deepEqual(planDispose(input), planDispose(input));
});

check('결정론: 입력 순서가 달라도 steps 순서 동일', () => {
  const a = planDispose([geo('g1'), mat('m1'), tex('t1'), tex('t0')]);
  const b = planDispose([tex('t0'), tex('t1'), mat('m1'), geo('g1')]);
  assert.deepEqual(stepIds(a), stepIds(b));
  assert.deepEqual(stepIds(a), ['t0', 't1', 'm1', 'g1']);
});

// ── classifyOwnership ────────────────────────────────────────────────────────

check('classifyOwnership 기본 분류', () => {
  assert.equal(classifyOwnership(mat('m1', 'shared_cache')), 'shared_cache');
  assert.equal(classifyOwnership({ id: 'm1', kind: 'material', userData: { ownMaterial: true } }), 'instance_owned');
  assert.equal(classifyOwnership({ id: 'm1', kind: 'material' }), 'unknown');
  assert.equal(classifyOwnership(mat('m1', 'shared_cache', { userData: { ownMaterial: true } })), 'conflict');
  assert.equal(classifyOwnership(null), 'unknown');
});

// ── 감사 auditDisposePlan ────────────────────────────────────────────────────

check('감사: 정상 계획은 누수/이중해제 0, ok', () => {
  const descriptors = [tex('t1'), mat('m1', 'shared_cache'), geo('g1', 'borrowed')];
  const plan = planDispose(descriptors);
  const audit = auditDisposePlan(plan, descriptors);
  assert.equal(audit.ok, true);
  assert.equal(audit.summary.leakCount, 0);
  assert.equal(audit.summary.doubleDisposeCount, 0);
  assert.ok(Object.isFrozen(audit));
});

check('감사: 빠진 instance_owned는 누수 후보', () => {
  const descriptors = [tex('t1'), mat('m1')];
  const brokenPlan = { steps: [{ id: 't1', kind: 'texture', generation: 0 }] };
  const audit = auditDisposePlan(brokenPlan, descriptors);
  assert.equal(audit.ok, false);
  assert.deepEqual(audit.leakCandidates.map((l) => l.id), ['m1']);
});

check('감사: 중복 단계는 이중해제 후보', () => {
  const descriptors = [tex('t1')];
  const brokenPlan = {
    steps: [
      { id: 't1', kind: 'texture', generation: 0 },
      { id: 't1', kind: 'texture', generation: 0 },
    ],
  };
  const audit = auditDisposePlan(brokenPlan, descriptors);
  assert.equal(audit.ok, false);
  assert.equal(audit.doubleDisposeCandidates.length, 1);
  assert.equal(audit.doubleDisposeCandidates[0].count, 2);
});

check('감사: shared_cache 해제 단계는 wrongful 후보', () => {
  const descriptors = [tex('shared-tex', 'shared_cache'), tex('t1')];
  const brokenPlan = {
    steps: [
      { id: 'shared-tex', kind: 'texture', generation: 0 },
      { id: 't1', kind: 'texture', generation: 0 },
    ],
  };
  const audit = auditDisposePlan(brokenPlan, descriptors);
  assert.equal(audit.ok, false);
  assert.deepEqual(audit.wrongfulDisposeCandidates.map((w) => w.id), ['shared-tex']);
  assert.equal(audit.wrongfulDisposeCandidates[0].reason, 'shared_cache');
});

check('감사: 이미 해제된 자원 재계획은 이중해제 후보', () => {
  const descriptors = [tex('t1')];
  const first = planDispose(descriptors);
  const audit = auditDisposePlan(first, descriptors, { alreadyDisposedKeys: first.disposedKeys });
  assert.equal(audit.ok, false);
  assert.equal(audit.doubleDisposeCandidates[0].reason, 'already_disposed');
});

check('감사: 순서 위반(재질→텍스처) 탐지', () => {
  const descriptors = [tex('t1'), mat('m1')];
  const brokenPlan = {
    steps: [
      { id: 'm1', kind: 'material', generation: 0 },
      { id: 't1', kind: 'texture', generation: 0 },
    ],
  };
  const audit = auditDisposePlan(brokenPlan, descriptors);
  assert.equal(audit.ok, false);
  assert.equal(audit.orderViolations.length, 1);
});

check('감사: unknown 보류는 잠재 누수 후보, ok=false', () => {
  const descriptors = [tex('mystery', 'unknown'), tex('t1')];
  const plan = planDispose(descriptors);
  const audit = auditDisposePlan(plan, descriptors);
  assert.equal(audit.ok, false);
  assert.deepEqual(audit.potentialLeakCandidates.map((l) => l.id), ['mystery']);
  assert.equal(audit.summary.leakCount, 0);
});

check('감사: 충돌 보류도 잠재 누수 후보', () => {
  const descriptors = [tex('t1', 'shared_cache'), tex('t1', 'instance_owned')];
  const plan = planDispose(descriptors);
  const audit = auditDisposePlan(plan, descriptors);
  assert.equal(audit.ok, false);
  assert.equal(audit.potentialLeakCandidates[0].reason, 'conflict');
});

check('감사: 무효 계획 입력 fail-closed', () => {
  const audit = auditDisposePlan(null, [tex('t1')]);
  assert.equal(audit.ok, false);
  assert.ok(audit.errors.length > 0);
});

// ── 재진입 시뮬레이션 ────────────────────────────────────────────────────────

function townCycle(n) {
  return {
    label: n % 2 === 0 ? `town-${n}` : `field-${n}`,
    descriptors: [
      // 공유 PBR 캐시는 매 진입 재사용, 절대 해제 금지.
      mat('pbr-mat', 'shared_cache', { map: tex('pbr-tex', 'shared_cache') }),
      // 진입마다 새로 만드는 인스턴스 소유 자원 (새 id).
      {
        id: `mesh-${n}`, kind: 'mesh', geometry: geo(`geo-${n}`),
        material: mat(`own-mat-${n}`, 'instance_owned', { map: tex(`own-tex-${n}`) }),
      },
      // Sprite 재질/텍스처도 진입마다 새로 생성·해제.
      {
        id: `sprite-${n}`, kind: 'sprite',
        material: mat(`sprite-mat-${n}`, 'instance_owned', { map: tex(`sprite-tex-${n}`) }),
      },
      mat('borrowed-mat', 'borrowed'),
    ],
  };
}

check('마을↔필드 6회 재진입 누적 누수 0, 이중해제 0', () => {
  const cycles = [0, 1, 2, 3, 4, 5].map(townCycle);
  const result = simulateReentry(cycles);
  assert.equal(result.ok, true);
  assert.equal(result.summary.leakCount, 0);
  assert.equal(result.summary.doubleDisposeCount, 0);
  assert.equal(result.sharedCacheDisposedCount, 0);
  // 사이클마다 own-tex, sprite-tex, own-mat, sprite-mat, geo = 5개 해제.
  assert.equal(result.totalDisposeCount, 30);
  for (const cycle of result.cycles) {
    assert.equal(cycle.plan.steps.length, 5);
    assert.equal(cycle.audit.ok, true);
  }
});

check('재진입 시 같은 소유 id 재계획은 멱등(이중해제 없음)', () => {
  const descriptors = [tex('t1'), mat('m1', 'shared_cache')];
  const result = simulateReentry([descriptors, descriptors, descriptors]);
  assert.equal(result.ok, true);
  assert.equal(result.totalDisposeCount, 1);
  assert.equal(result.cycles[1].plan.steps.length, 0);
  assert.equal(result.cycles[1].plan.held.find((h) => h.id === 't1').reason, 'already_disposed');
});

check('재진입 시 generation 올리면 같은 id도 매번 해제', () => {
  const cycles = [0, 1, 2].map((gen) => [tex('t1', 'instance_owned', { generation: gen })]);
  const result = simulateReentry(cycles);
  assert.equal(result.ok, true);
  assert.equal(result.totalDisposeCount, 3);
});

check('재진입 중 unknown 자원은 잠재 누수로 드러나 ok=false', () => {
  const cycles = [
    [tex('t1'), tex('mystery-0', 'unknown')],
    [tex('t2'), tex('mystery-1', 'unknown')],
  ];
  const result = simulateReentry(cycles);
  assert.equal(result.ok, false);
  assert.equal(result.summary.potentialLeakCount, 2);
  assert.equal(result.summary.leakCount, 0);
  assert.deepEqual(result.potentialLeakCandidates.map((l) => l.cycleLabel), ['cycle-0', 'cycle-1']);
});

check('재진입 시뮬레이션 반환 동결 + 입력 무변경', () => {
  const cycles = [townCycle(0), townCycle(1)];
  const snapshot = JSON.stringify(cycles);
  const result = simulateReentry(cycles);
  assert.equal(JSON.stringify(cycles), snapshot);
  assert.ok(Object.isFrozen(result));
  assert.ok(Object.isFrozen(result.cycles));
  assert.ok(Object.isFrozen(result.cycles[0].plan));
});

check('빈 사이클 목록 시뮬레이션 ok', () => {
  const result = simulateReentry([]);
  assert.equal(result.ok, true);
  assert.equal(result.totalDisposeCount, 0);
});

check('오염된 사이클 입력 fail-closed', () => {
  const polluted = JSON.parse('[{"id":"t1","kind":"texture","ownership":"instance_owned","__proto__":{}}]');
  const result = simulateReentry([polluted]);
  assert.equal(result.ok, false);
  assert.equal(result.totalDisposeCount, 0);
});

// ── 결과 출력 ────────────────────────────────────────────────────────────────

for (const failure of failures) {
  console.error(`FAIL ${failure}`);
}
console.log(`${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
