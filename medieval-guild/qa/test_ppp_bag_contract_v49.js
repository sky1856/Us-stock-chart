// PPP5 Node QA — ppp_bag_contract_v49.js 매니페스트 통합 계약 검증
// 실행: node qa/test_ppp_bag_contract_v49.js
import assert from 'node:assert/strict';
import {
  VERIFICATION_LEVELS, REQUIRED_MODULE_IDS, CAPABILITIES, REQUIRED_CAPABILITIES,
  CANONICAL_EQUIP_SLOTS, CANONICAL_GRADES, SYNC_EVENTS, SYNC_ACTIONS,
  validateManifest, planIntegration, sampleManifest,
} from '../src/rpg/ppp_bag_contract_v49.js';

let pass = 0;
const t = (name, fn) => { fn(); pass += 1; };
const clone = () => structuredClone(sampleManifest());
const hasErr = (r, code) => r.ok === false && r.errors.some((e) => e === code || e.startsWith(`${code}:`));

// ---- 정상 경로 ----
t('sample manifest valid', () => {
  const r = validateManifest(sampleManifest());
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.summary.moduleCount, 5);
  assert.equal(r.summary.contractVersion, 'v49');
});
t('summary providers', () => {
  const r = validateManifest(sampleManifest());
  assert.equal(r.summary.providerOf.equip_3d_sync, 'OOO4');
  assert.equal(r.summary.providerOf.equipped_state, 'PPP4');
  for (const cap of REQUIRED_CAPABILITIES) assert.ok(r.summary.capabilities.includes(cap));
});
t('integration order respects dependencies', () => {
  const order = validateManifest(sampleManifest()).summary.integrationOrder;
  assert.deepEqual([...order].sort(), [...REQUIRED_MODULE_IDS].sort());
  assert.ok(order.indexOf('PPP1') < order.indexOf('PPP2'));
  assert.ok(order.indexOf('PPP2') < order.indexOf('PPP4'));
  assert.ok(order.indexOf('PPP4') < order.indexOf('OOO4'), 'OOO4는 equipped_state 제공자 뒤');
});
t('planIntegration stage separation', () => {
  const p = planIntegration(sampleManifest());
  assert.equal(p.ok, true);
  assert.equal(p.readyForIntegration, true);
  assert.equal(p.integrationVerified, false, '매니페스트 통과가 통합 검증은 아니다');
  assert.equal(p.deviceVerified, false);
  assert.deepEqual(p.stages.map((s) => s.stage), ['module', 'integration', 'device']);
  assert.equal(p.stages[1].status, 'unverified');
  assert.equal(p.stages[2].status, 'unverified');
});
t('VERIFICATION_LEVELS frozen stages', () => {
  assert.deepEqual({ ...VERIFICATION_LEVELS },
    { module: 'module-qa', integration: 'unverified', device: 'unverified' });
  assert.ok(Object.isFrozen(VERIFICATION_LEVELS));
  assert.ok(Object.isFrozen(REQUIRED_MODULE_IDS) && Object.isFrozen(CAPABILITIES));
  assert.equal(CANONICAL_EQUIP_SLOTS.length, 12);
});
t('deterministic + input not mutated', () => {
  const m = sampleManifest();
  const before = JSON.stringify(m);
  assert.deepEqual(validateManifest(m), validateManifest(m));
  assert.equal(JSON.stringify(m), before);
});
t('sampleManifest returns fresh copy', () => {
  const a = sampleManifest(); a.modules[0].id = 'HACK';
  assert.equal(validateManifest(sampleManifest()).ok, true);
});
t('null-prototype objects accepted', () => {
  const m = clone();
  m.shared = Object.assign(Object.create(null), m.shared);
  assert.equal(validateManifest(m).ok, true);
});
t('module order in manifest does not matter', () => {
  const m = clone(); m.modules.reverse();
  const r = validateManifest(m);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.ok(r.summary.integrationOrder.indexOf('PPP4')
    < r.summary.integrationOrder.indexOf('OOO4'));
});

// ---- 모듈 집합 ----
t('missing module rejected', () => {
  const m = clone(); m.modules = m.modules.slice(0, 4);
  assert.ok(hasErr(validateManifest(m), 'modules-count'));
});
t('extra module rejected', () => {
  const m = clone(); m.modules.push(structuredClone(m.modules[0]));
  assert.equal(validateManifest(m).ok, false);
});
t('duplicate module id rejected', () => {
  const m = clone(); m.modules[1].id = 'PPP1';
  const r = validateManifest(m);
  assert.ok(hasErr(r, 'modules-duplicate') && hasErr(r, 'modules-missing'));
});
t('unknown module id rejected', () => {
  const m = clone(); m.modules[0].id = 'PPP9';
  assert.ok(hasErr(validateManifest(m), 'module-id'));
});
t('duplicate file rejected', () => {
  const m = clone(); m.modules[1].file = m.modules[0].file;
  assert.ok(hasErr(validateManifest(m), 'modules-duplicate-file'));
});
t('path traversal / future version file rejected', () => {
  for (const file of ['../ppp1_bag_v49.js', 'src/ppp1_bag_v49.js', 'ppp1_bag_v50.js',
    'ppp1_bag.js', 'PPP1_BAG_V49.JS', 'ppp1_bag_v0.js']) {
    const m = clone(); m.modules[0].file = file;
    assert.ok(hasErr(validateManifest(m), 'module-file'), file);
  }
});
t('contract version mismatch rejected', () => {
  const m = clone(); m.contractVersion = 'v48';
  assert.ok(hasErr(validateManifest(m), 'contract-version'));
});

// ---- exports / 능력 ----
t('missing VERIFICATION_LEVELS export rejected', () => {
  const m = clone(); m.modules[2].exports = ['planQuickSlots'];
  assert.ok(hasErr(validateManifest(m), 'module-exports-no-verification-levels'));
});
t('duplicate / invalid exports rejected', () => {
  const m = clone(); m.modules[0].exports.push('planBagLayout');
  assert.ok(hasErr(validateManifest(m), 'module-exports-duplicate'));
  const m2 = clone(); m2.modules[0].exports = ['VERIFICATION_LEVELS', 'not an export!'];
  assert.ok(hasErr(validateManifest(m2), 'module-exports'));
});
t('unknown capability rejected', () => {
  const m = clone(); m.modules[0].provides = ['teleport'];
  assert.equal(validateManifest(m).ok, false);
});
t('duplicate capability provider rejected', () => {
  const m = clone(); m.modules[1].provides.push('bag_state');
  assert.ok(hasErr(validateManifest(m), 'capability-duplicate-provider'));
});
t('unsatisfied require rejected', () => {
  const m = clone();
  m.modules[3].provides = ['item_compare']; // equipped_state 제공자 소멸
  const r = validateManifest(m);
  assert.ok(hasErr(r, 'capability-missing') || hasErr(r, 'capability-unsatisfied'));
});
t('self-require rejected', () => {
  const m = clone(); m.modules[0].requires = ['bag_state'];
  assert.ok(hasErr(validateManifest(m), 'module-self-require'));
});
t('dependency cycle rejected', () => {
  const m = clone();
  m.modules[0].requires = ['quick_slots']; // PPP1 -> PPP3 -> PPP2 -> PPP1 순환
  assert.ok(hasErr(validateManifest(m), 'capability-cycle'));
});
t('OOO4 must provide equip_3d_sync', () => {
  const m = clone();
  m.modules[4].provides = ['item_compare'];
  m.modules[3].provides = ['equipped_state', 'equip_3d_sync'];
  assert.ok(hasErr(validateManifest(m), 'capability-ooo4-not-sync-provider'));
});

// ---- 단계 과대 주장 / QA 수치 ----
t('integration/device overclaim rejected', () => {
  for (const stage of ['integration', 'device']) {
    const m = clone(); m.modules[0].verification[stage] = 'verified';
    assert.ok(hasErr(validateManifest(m), 'stage-overclaim'), stage);
  }
});
t('module not module-qa rejected', () => {
  const m = clone(); m.modules[0].verification.module = 'unverified';
  assert.ok(hasErr(validateManifest(m), 'module-verification-module'));
});
t('qa failed > 0 rejected', () => {
  const m = clone(); m.modules[1].qa.failed = 1;
  assert.ok(hasErr(validateManifest(m), 'module-qa-failed'));
});
t('huge / non-integer qa numbers rejected', () => {
  for (const passed of [1e250, Number.MAX_SAFE_INTEGER, 1.5, -1, 0, NaN, Infinity, '30']) {
    const m = clone(); m.modules[0].qa.passed = passed;
    assert.ok(hasErr(validateManifest(m), 'module-qa-shape'), String(passed));
  }
});

// ---- 공유 어휘 / 동기화 계약 ----
t('shared equip slots mismatch rejected', () => {
  const m = clone(); m.shared.equipSlots = m.shared.equipSlots.slice(0, 11);
  assert.ok(hasErr(validateManifest(m), 'shared-equip-slots'));
  const m2 = clone(); m2.shared.equipSlots[0] = 'cape';
  assert.ok(hasErr(validateManifest(m2), 'shared-equip-slots'));
  const m3 = clone(); m3.shared.equipSlots[1] = m3.shared.equipSlots[0];
  assert.ok(hasErr(validateManifest(m3), 'shared-equip-slots'));
});
t('shared grades mismatch rejected', () => {
  const m = clone(); m.shared.grades = [...CANONICAL_GRADES, 'mythic'];
  assert.ok(hasErr(validateManifest(m), 'shared-grades'));
});
t('sync source must be equipped_state provider', () => {
  const m = clone(); m.sync.sourceModule = 'PPP2';
  assert.ok(hasErr(validateManifest(m), 'sync-source'));
});
t('sync target must be OOO4', () => {
  const m = clone(); m.sync.targetModule = 'PPP4';
  assert.ok(hasErr(validateManifest(m), 'sync-target'));
});
t('sync missing event/action rejected', () => {
  const m = clone(); m.sync.events = SYNC_EVENTS.filter((e) => e !== 'load');
  assert.ok(hasErr(validateManifest(m), 'sync-events'));
  const m2 = clone(); m2.sync.actions = SYNC_ACTIONS.filter((a) => a !== 'clear_all');
  assert.ok(hasErr(validateManifest(m2), 'sync-actions'));
});
t('sync non-idempotent rejected', () => {
  const m = clone(); m.sync.idempotent = false;
  assert.ok(hasErr(validateManifest(m), 'sync-not-idempotent'));
});
t('sync atomic save fields enforced', () => {
  const m = clone(); m.sync.atomicSaveFields = ['equipped'];
  assert.ok(hasErr(validateManifest(m), 'sync-atomic-save-fields'));
  const m2 = clone(); m2.sync.atomicSaveFields = ['equipped', 'inventory', 'password'];
  assert.ok(hasErr(validateManifest(m2), 'sync-atomic-save-fields'));
});

// ---- 오염 입력 fail-closed ----
t('getter not executed (top/nested/array)', () => {
  let n = 0;
  const boom = { get() { n += 1; throw new Error('getter ran'); } };
  const m1 = clone(); Object.defineProperty(m1, 'modules', boom);
  assert.equal(validateManifest(m1).ok, false);
  const m2 = clone(); Object.defineProperty(m2.modules[0], 'provides', boom);
  assert.equal(validateManifest(m2).ok, false);
  const m3 = clone(); Object.defineProperty(m3.modules, '0', boom);
  assert.equal(validateManifest(m3).ok, false);
  const m4 = clone(); Object.defineProperty(m4.sync, 'idempotent', boom);
  assert.equal(validateManifest(m4).ok, false);
  assert.equal(n, 0, 'getter는 한 번도 실행되면 안 된다');
});
t('sparse arrays rejected', () => {
  const m = clone(); const sparse = [...m.modules]; delete sparse[2]; m.modules = sparse;
  assert.equal(validateManifest(m).ok, false);
  const m2 = clone(); m2.modules[0].provides.length = 3; // 구멍 추가
  assert.equal(validateManifest(m2).ok, false);
});
t('prototype pollution / class instance rejected', () => {
  const m = clone();
  m.modules[0] = Object.assign(Object.create({ polluted: true }), m.modules[0]);
  assert.equal(validateManifest(m).ok, false);
  class Decl {}
  const m2 = clone(); m2.modules[0] = Object.assign(new Decl(), m2.modules[0]);
  assert.equal(validateManifest(m2).ok, false);
  const m3 = JSON.parse('{"contractVersion":"v49","modules":[],"shared":{},'
    + '"sync":{},"__proto__":{"polluted":true}}');
  assert.equal(validateManifest(m3).ok, false);
  assert.equal({}.polluted, undefined);
});
t('extra keys / symbol keys / non-enumerable rejected', () => {
  const m = clone(); m.extra = 1;
  assert.ok(hasErr(validateManifest(m), 'manifest-shape'));
  const m2 = clone(); m2.modules[0][Symbol('x')] = 1;
  assert.equal(validateManifest(m2).ok, false);
  const m3 = clone();
  Object.defineProperty(m3.modules[0], 'file',
    { value: m3.modules[0].file, enumerable: false });
  assert.equal(validateManifest(m3).ok, false);
});
t('array extra own property rejected', () => {
  const m = clone(); m.modules.extra = 'x';
  assert.equal(validateManifest(m).ok, false);
});
t('garbage inputs rejected without throwing', () => {
  for (const bad of [null, undefined, 42, 'manifest', [], () => {}, Symbol('s')]) {
    assert.equal(validateManifest(bad).ok, false);
    assert.equal(planIntegration(bad).ok, false);
  }
});
t('planIntegration propagates errors', () => {
  const m = clone(); m.sync.idempotent = false;
  const p = planIntegration(m);
  assert.equal(p.ok, false);
  assert.ok(p.errors.includes('sync-not-idempotent'));
});

console.log(`PPP5 QA ${pass} pass, 0 fail`);
