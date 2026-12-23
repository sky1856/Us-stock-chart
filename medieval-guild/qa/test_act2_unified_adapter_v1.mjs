#!/usr/bin/env node
// test_act2_unified_adapter_v1.mjs
// act2_unified_adapter_v1 모듈 QA. 실행: node medieval-guild/qa/test_act2_unified_adapter_v1.mjs
// 검증 범위: 어댑터 계약(errors=0, fail-closed, getter/sparse 방어, 핸들 수명)과
// 실제 GEMINI 6종 모듈을 deps로 주입한 전 op 호출. 본편 배선/실기기/밸런스는 미검증.
import assert from 'node:assert/strict';
import * as combat from '../src/rpg/act2_combat_damage_gemini.js';
import * as equipment from '../src/rpg/act2_equipment_affix_gemini.js';
import * as loot from '../src/rpg/act2_loot_balance_gemini.js';
import * as monster from '../src/rpg/act2_monster_ai_fsm_gemini.js';
import * as quest from '../src/rpg/act2_quest_state_gemini.js';
import * as save from '../src/rpg/act2_save_migration_gemini.js';
import {
  ADAPTER_OPS, DEP_CONTRACT, MODULE_ID, createAct2UnifiedAdapter,
} from '../src/rpg/act2_unified_adapter_v1.js';

let passed = 0;
let failed = 0;
function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS [${passed + failed}] ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`FAIL [${passed + failed}] ${name}: ${err.message}`);
  }
}

// errors=0 계약 불변식: 모든 어댑터 반환에서 검사한다.
function assertContract(result) {
  assert.equal(typeof result.ok, 'boolean');
  assert.ok(Array.isArray(result.errors));
  assert.ok(Object.isFrozen(result));
  assert.ok(Object.isFrozen(result.errors));
  if (result.ok) {
    assert.equal(result.errors.length, 0, 'ok:true 인데 errors가 비어 있지 않다');
    assert.notEqual(result.data, null);
    assert.ok(Object.isFrozen(result.data));
  } else {
    assert.ok(result.errors.length >= 1, 'ok:false 인데 errors가 비어 있다');
    assert.equal(result.data, null);
    assert.ok(result.errors.every((e) => typeof e === 'string' && e.length > 0));
  }
  return result;
}

const realDeps = () => ({ combat, equipment, loot, monster, quest, save });
const created = createAct2UnifiedAdapter(realDeps());
const adapter = created.adapter;
const exercised = new Set();
function call(op, payload) {
  if (ADAPTER_OPS.includes(op)) exercised.add(op);
  return assertContract(adapter.call(op, payload));
}
function callOk(op, payload) {
  const r = call(op, payload);
  assert.equal(r.ok, true, `${op} 실패: ${r.errors.join(', ')}`);
  return r.data;
}

// 최소 가짜 deps: 계약 위반/방어 테스트용. override로 개별 함수만 교체한다.
function fakeDeps(overrides = {}) {
  const okFn = () => ({ ok: true });
  const deps = {};
  for (const [ns, contract] of Object.entries(DEP_CONTRACT)) {
    deps[ns] = {};
    for (const fn of contract.functions) deps[ns][fn] = okFn;
  }
  deps.save.computeFnv1aChecksum = () => '0123abcd';
  deps.monster.createMonsterAiFsm = () => fakeFsm();
  for (const [ns, fns] of Object.entries(overrides)) Object.assign(deps[ns], fns);
  return deps;
}
function fakeFsm() {
  return Object.freeze({
    moduleId: 'act2_monster_ai_fsm_gemini',
    archetypeId: 'tide_crab',
    step: () => ({ ok: true, archetypeId: 'tide_crab', state: 'aggro' }),
    getState: () => ({ ok: true, archetypeId: 'tide_crab', state: 'idle' }),
    isDead: () => false,
    getLastHpRatio: () => 1,
  });
}
function fakeAdapter(overrides) {
  const made = createAct2UnifiedAdapter(fakeDeps(overrides));
  assert.equal(made.ok, true, made.errors.join(', '));
  assert.equal(made.errors.length, 0);
  return made.adapter;
}

check('factory: 실제 모듈 네임스페이스 6종 주입 성공, errors=0', () => {
  assert.equal(created.ok, true);
  assert.deepEqual([...created.errors], []);
  assert.equal(adapter.moduleId, MODULE_ID);
  const listed = assertContract(adapter.listOps());
  assert.equal(listed.ok, true);
  assert.deepEqual([...listed.data.ops], [...ADAPTER_OPS]);
  assert.equal(new Set(ADAPTER_OPS).size, ADAPTER_OPS.length);
});

check('factory: null/누락/알 수 없는 네임스페이스/MODULE_ID 불일치 거부', () => {
  for (const bad of [null, undefined, [], 'deps']) {
    const r = createAct2UnifiedAdapter(bad);
    assert.equal(r.ok, false);
    assert.ok(r.errors.length >= 1);
    assert.equal(r.adapter, null);
  }
  const missing = realDeps();
  delete missing.loot;
  assert.ok(createAct2UnifiedAdapter(missing).errors.some((e) => e.includes('deps.loot:missing')));
  const extra = { ...realDeps(), bogus: {} };
  assert.ok(createAct2UnifiedAdapter(extra).errors.some((e) => e.includes('unknown-namespace')));
  const mismatch = fakeDeps();
  mismatch.combat.MODULE_ID = 'someone_else';
  assert.ok(createAct2UnifiedAdapter(mismatch).errors.some((e) => e.includes('MODULE_ID:mismatch')));
  const notFn = fakeDeps({ combat: { calculateDamage: 42 } });
  assert.ok(createAct2UnifiedAdapter(notFn).errors.some((e) => e.includes('not-a-function')));
});

check('factory: deps/함수 getter는 실행하지 않고 거부', () => {
  let invoked = 0;
  const withNsGetter = fakeDeps();
  Object.defineProperty(withNsGetter, 'combat', {
    enumerable: true, get() { invoked += 1; return {}; },
  });
  assert.equal(createAct2UnifiedAdapter(withNsGetter).ok, false);
  const withFnGetter = fakeDeps();
  Object.defineProperty(withFnGetter.combat, 'calculateDamage', {
    enumerable: true, get() { invoked += 1; return () => ({ ok: true }); },
  });
  assert.equal(createAct2UnifiedAdapter(withFnGetter).ok, false);
  assert.equal(invoked, 0);
});

check('factory: 생성 후 deps를 교체해도 캡처된 구현이 유지된다', () => {
  let calls = 0;
  const deps = fakeDeps({ combat: { calculateDamage: () => { calls += 1; return { ok: true, n: calls }; } } });
  const made = createAct2UnifiedAdapter(deps);
  deps.combat.calculateDamage = () => { throw new Error('swapped'); };
  const r = assertContract(made.adapter.call('combat.calculateDamage', { input: {} }));
  assert.equal(r.ok, true);
  assert.equal(r.data.n, 1);
});

check('call: 알 수 없는 op/페이로드 형태 거부', () => {
  assert.equal(call('combat.nope', {}).ok, false);
  assert.equal(assertContract(adapter.call(42, {})).ok, false);
  assert.equal(call('combat.calculateDamage', null).ok, false);
  assert.equal(call('combat.calculateDamage', []).ok, false);
  assert.equal(call('combat.calculateDamage', {}).ok, false); // input 누락
  assert.equal(call('loot.compareProgression', { bogus: 1 }).ok, false);
});

check('call: 오염 페이로드(getter/sparse/순환/금지키/비유한)는 dep 호출 없이 거부', () => {
  let depCalls = 0;
  let getterInvoked = 0;
  const a = fakeAdapter({
    combat: { calculateDamage: () => { depCalls += 1; return { ok: true }; } },
    equipment: { calculateSetBonuses: () => { depCalls += 1; return { ok: true }; } },
  });
  const getterPayload = {};
  Object.defineProperty(getterPayload, 'input', {
    enumerable: true, get() { getterInvoked += 1; return {}; },
  });
  assert.equal(assertContract(a.call('combat.calculateDamage', getterPayload)).ok, false);
  const nestedGetter = { input: {} };
  Object.defineProperty(nestedGetter.input, 'baseDamage', {
    enumerable: true, get() { getterInvoked += 1; return 10; },
  });
  assert.equal(assertContract(a.call('combat.calculateDamage', nestedGetter)).ok, false);
  const sparse = [];
  sparse.length = 3;
  assert.equal(assertContract(a.call('equipment.calculateSetBonuses', { items: sparse })).ok, false);
  const cyclic = { input: {} };
  cyclic.input.self = cyclic.input;
  assert.equal(assertContract(a.call('combat.calculateDamage', cyclic)).ok, false);
  const forbidden = { input: JSON.parse('{"__proto__":{"polluted":true}}') };
  assert.equal(assertContract(a.call('combat.calculateDamage', forbidden)).ok, false);
  assert.equal({}.polluted, undefined);
  assert.equal(assertContract(a.call('combat.calculateDamage', { input: { baseDamage: Infinity } })).ok, false);
  assert.equal(assertContract(a.call('combat.calculateDamage', { input: { fn: () => 1 } })).ok, false);
  assert.equal(getterInvoked, 0);
  assert.equal(depCalls, 0);
});

check('call: dep에는 동결된 스냅샷 복사본만 전달된다', () => {
  let seen = null;
  const a = fakeAdapter({
    combat: { calculateDamage: (input) => { seen = input; return { ok: true }; } },
  });
  const input = { damageType: 'physical', baseDamage: 10 };
  assert.equal(assertContract(a.call('combat.calculateDamage', { input })).ok, true);
  assert.notEqual(seen, input);
  assert.ok(Object.isFrozen(seen));
  input.baseDamage = 999;
  assert.equal(seen.baseDamage, 10);
});

check('정규화: 실제 모듈의 error/reason/errors[] 실패 형태가 단일 계약으로 합쳐진다', () => {
  const byError = call('combat.calculateDamage', { input: { damageType: 'bogus', baseDamage: 10 } });
  assert.equal(byError.ok, false);
  assert.ok(byError.errors[0].startsWith('combat.calculateDamage:'));
  const byReason = call('loot.rollSingleKill', { tier: 'bogus', seed: 1 });
  assert.equal(byReason.ok, false);
  assert.ok(byReason.errors[0].startsWith('loot.rollSingleKill:'));
  const byErrors = call('quest.validateState', { state: { playerLevel: 0 } });
  assert.equal(byErrors.ok, false);
  assert.ok(byErrors.errors.length >= 2);
  const saveErrors = call('save.validateSchema', { save: { schemaVersion: 9 } });
  assert.equal(saveErrors.ok, false);
  assert.ok(saveErrors.errors.length >= 1);
});

check('정규화: 계약을 어긴 dep 반환은 전부 fail-closed', () => {
  const cases = [
    () => { throw new Error('boom'); },
    () => null,
    () => ({ data: 1 }),
    () => ({ ok: 'yes' }),
    () => ({ ok: true, errors: ['should-not-be-here'] }),
    () => ({ ok: true, error: 'should-not-be-here' }),
    () => ({ ok: false }),
    () => ({ ok: false, errors: [] }),
    () => ({ ok: false, error: 42 }),
    () => ({ ok: true, value: Infinity }),
    () => { const sparse = []; sparse.length = 2; return { ok: true, items: sparse }; },
    () => { const cyc = { ok: true }; cyc.self = cyc; return cyc; },
  ];
  for (const fn of cases) {
    const a = fakeAdapter({ combat: { calculateDamage: fn } });
    const r = assertContract(a.call('combat.calculateDamage', { input: {} }));
    assert.equal(r.ok, false, `계약 위반이 통과했다: ${String(fn)}`);
  }
  let getterInvoked = 0;
  const a = fakeAdapter({
    combat: {
      calculateDamage: () => {
        const out = { ok: true };
        Object.defineProperty(out, 'value', {
          enumerable: true, get() { getterInvoked += 1; return 1; },
        });
        return out;
      },
    },
  });
  assert.equal(assertContract(a.call('combat.calculateDamage', { input: {} })).ok, false);
  assert.equal(getterInvoked, 0);
});

check('call: dep가 어댑터를 재진입 호출하면 거부되고 바깥 호출은 유지된다', () => {
  let inner = null;
  let a = null;
  a = fakeAdapter({
    combat: {
      calculateDamage: () => {
        inner = a.call('loot.compareProgression', {});
        return { ok: true };
      },
    },
  });
  const outer = assertContract(a.call('combat.calculateDamage', { input: {} }));
  assert.equal(outer.ok, true);
  assert.equal(assertContract(inner).ok, false);
  assert.ok(inner.errors[0].startsWith('reentrant-call:'));
});

check('combat: calculateDamage/simulateCombatHits 결정성', () => {
  const input = { damageType: 'physical', baseDamage: 100, armor: 50, critRate: 0.25 };
  const dmg = callOk('combat.calculateDamage', { input });
  assert.ok(dmg.finalDamage > 0);
  const sim1 = callOk('combat.simulateCombatHits', { input, simOptions: { hits: 200, seed: 7 } });
  const sim2 = callOk('combat.simulateCombatHits', { input, simOptions: { hits: 200, seed: 7 } });
  assert.deepEqual(sim1, sim2);
  assert.equal(sim1.hits, 200);
});

check('equipment: rollAffixes/calculateSetBonuses/calculateSalvageValue', () => {
  const roll1 = callOk('equipment.rollAffixes', { input: { rarity: 'rare', itemLevel: 15, seed: 42 } });
  const roll2 = callOk('equipment.rollAffixes', { input: { rarity: 'rare', itemLevel: 15, seed: 42 } });
  assert.deepEqual(roll1, roll2);
  assert.ok(roll1.affixCount >= 2 && roll1.affixCount <= 3);
  const sets = callOk('equipment.calculateSetBonuses', {
    items: [
      { uid: 'a', slot: 'helm', setId: 'harbor_warden' },
      { uid: 'b', slot: 'armor', setId: 'harbor_warden' },
    ],
  });
  assert.equal(sets.activeSets.length, 1);
  assert.ok(sets.totalBonus.defense > 0);
  const dup = call('equipment.calculateSetBonuses', {
    items: [
      { uid: 'a', slot: 'helm', setId: 'harbor_warden' },
      { uid: 'a', slot: 'armor', setId: 'harbor_warden' },
    ],
  });
  assert.equal(dup.ok, false);
  const salvage = callOk('equipment.calculateSalvageValue', {
    item: { rarity: 'epic', itemLevel: 15, affixes: roll1.affixes.slice(0, 1), enhanceLevel: 2 },
  });
  assert.ok(salvage.expectedSilver > 0);
});

check('loot: expectedRarityShares/rollSingleKill/simulate/compareProgression', () => {
  const shares = callOk('loot.expectedRarityShares', {
    weights: { common: 62, magic: 26, rare: 10.5, legendary: 1.5 },
  });
  assert.ok(Math.abs(shares.shares.common - 0.62) < 1e-6);
  const kill1 = callOk('loot.rollSingleKill', { tier: 'elite', seed: 123 });
  const kill2 = callOk('loot.rollSingleKill', { tier: 'elite', seed: 123 });
  assert.deepEqual(kill1, kill2);
  assert.ok(kill1.items.length >= 1);
  const sim = callOk('loot.simulate', { options: { tier: 'normal', runs: 500, seed: 9 } });
  assert.equal(sim.runs, 500);
  assert.ok(sim.avgSilver > 0);
  const cmp = callOk('loot.compareProgression', {});
  assert.equal(typeof cmp.allInGuardrail, 'boolean');
});

check('monster: 핸들 수명(create/step/getState/isDead/ratio/dispose/재사용 거부)', () => {
  const made = callOk('monster.createFsm', { config: { archetypeId: 'tide_crab', seed: 1 } });
  assert.match(made.handle, /^fsm-\d+$/);
  assert.equal(made.archetypeId, 'tide_crab');
  const ctx = { hp: 120, maxHp: 120, distance: 5, hasTarget: true };
  let view = callOk('monster.step', { handle: made.handle, dt: 0.1, ctx });
  assert.equal(view.state, 'aggro');
  view = callOk('monster.step', { handle: made.handle, dt: 0.1, ctx });
  view = callOk('monster.step', { handle: made.handle, dt: 0.1, ctx });
  assert.equal(view.state, 'chase');
  const state = callOk('monster.getState', { handle: made.handle });
  assert.equal(state.state, 'chase');
  assert.equal(callOk('monster.isDead', { handle: made.handle }).isDead, false);
  assert.equal(callOk('monster.getLastHpRatio', { handle: made.handle }).lastHpRatio, 1);
  assert.equal(call('monster.step', { handle: made.handle, dt: 'fast', ctx }).ok, false);
  assert.equal(callOk('monster.dispose', { handle: made.handle }).disposed, true);
  assert.equal(call('monster.getState', { handle: made.handle }).ok, false);
  assert.equal(call('monster.dispose', { handle: made.handle }).ok, false);
  const bad = call('monster.createFsm', { config: { archetypeId: 'nope' } });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors[0].includes('unknown-archetype'));
});

check('monster: 핸들 상한 64, 초과 시 dep 호출 없이 거부, dispose 후 재발급(번호 재사용 없음)', () => {
  let creates = 0;
  const a = fakeAdapter({
    monster: { createMonsterAiFsm: () => { creates += 1; return fakeFsm(); } },
  });
  const handles = [];
  for (let i = 0; i < 64; i += 1) {
    const r = assertContract(a.call('monster.createFsm', { config: {} }));
    assert.equal(r.ok, true);
    handles.push(r.data.handle);
  }
  const over = assertContract(a.call('monster.createFsm', { config: {} }));
  assert.equal(over.ok, false);
  assert.equal(creates, 64);
  assert.equal(assertContract(a.call('monster.dispose', { handle: handles[0] })).ok, true);
  const again = assertContract(a.call('monster.createFsm', { config: {} }));
  assert.equal(again.ok, true);
  assert.ok(!handles.includes(again.data.handle));
});

check('monster: 형태가 깨진 FSM 반환은 계약 위반으로 거부', () => {
  const noStep = fakeAdapter({
    monster: { createMonsterAiFsm: () => Object.freeze({ archetypeId: 'tide_crab' }) },
  });
  assert.equal(assertContract(noStep.call('monster.createFsm', { config: {} })).ok, false);
  let getterInvoked = 0;
  const getterFsm = fakeAdapter({
    monster: {
      createMonsterAiFsm: () => {
        const fsm = fakeFsm();
        const out = { ...fsm };
        Object.defineProperty(out, 'step', {
          enumerable: true, get() { getterInvoked += 1; return fsm.step; },
        });
        return out;
      },
    },
  });
  assert.equal(assertContract(getterFsm.call('monster.createFsm', { config: {} })).ok, false);
  assert.equal(getterInvoked, 0);
});

check('quest: 생성→수락→완료→보상→중복 보상 방지 전 흐름', () => {
  const init = callOk('quest.createInitialState', {
    options: {
      playerLevel: 20, bridgeState: 'arrived', records: ['boss_defeat:blood_lord'],
    },
  });
  assert.equal(init.state.entryUnlocked, true);
  assert.equal(init.state.quests.h1_arrival_seal, 'available');
  assert.deepEqual(callOk('quest.validateState', { state: init.state }), {});
  const accepted = callOk('quest.transition', {
    state: init.state, action: { type: 'accept', questId: 'h1_arrival_seal' },
  });
  assert.equal(accepted.state.quests.h1_arrival_seal, 'active');
  const dialogue = callOk('quest.getNpcDialogueKey', {
    state: accepted.state, npcId: 'harbormaster_bren',
  });
  assert.equal(dialogue.key, 'active');
  const completed = callOk('quest.transition', {
    state: accepted.state, action: { type: 'complete', questId: 'h1_arrival_seal' },
  });
  const claimed = callOk('quest.claimReward', {
    state: completed.state, questId: 'h1_arrival_seal',
  });
  assert.equal(claimed.granted, true);
  assert.ok(claimed.reward.silver > 0);
  const again = callOk('quest.claimReward', {
    state: claimed.state, questId: 'h1_arrival_seal',
  });
  assert.equal(again.granted, false);
  assert.equal(again.alreadyClaimed, true);
  assert.equal(again.reward.silver, 0);
});

check('save: 마이그레이션→스키마 검증→체크섬 검증/계산, 영수증 검증', () => {
  const migrated = callOk('save.migrateV1ToV2', {
    save: {
      schemaVersion: 1, playerId: 'p1', level: 12, silver: 100, xp: 1000,
      records: ['boss_defeat:blood_lord'], inventory: ['salted_ration'],
    },
  });
  assert.equal(migrated.migrated, true);
  assert.equal(migrated.save.schemaVersion, 2);
  assert.deepEqual(callOk('save.validateSchema', { save: migrated.save }), {});
  const verified = callOk('save.verifyChecksum', { save: migrated.save });
  assert.equal(verified.valid, true);
  const { checksum, ...body } = migrated.save;
  assert.equal(callOk('save.computeChecksum', { payload: body }).checksum, checksum);
  const receipt = callOk('save.validateVoyageReceipt', {
    receipt: {
      id: 'voyage_receipt_1',
      bridgeId: 'act1_to_act2_departure',
      fromZoneId: 'arden_castle_town',
      toZoneId: 'act2_harbor',
      rewardReceiptId: 'receipt_act1_to_act2_departure',
      boardedSeq: 1,
      arrivedSeq: 2,
    },
  });
  assert.deepEqual(receipt, {});
  const tampered = call('save.validateSchema', {
    save: { ...migrated.save, silver: migrated.save.silver + 1 },
  });
  assert.equal(tampered.ok, false);
});

check('전 op 실행 커버리지: ADAPTER_OPS 전부 실제 모듈로 호출됐다', () => {
  const missing = ADAPTER_OPS.filter((op) => !exercised.has(op));
  assert.deepEqual(missing, [], `미실행 op: ${missing.join(', ')}`);
});

console.log(`\n${failed === 0 ? 'ALL PASSED' : 'FAILURES'}: ${passed}/${passed + failed} checks, ops exercised ${exercised.size}/${ADAPTER_OPS.length}`);
if (failed > 0) process.exit(1);
