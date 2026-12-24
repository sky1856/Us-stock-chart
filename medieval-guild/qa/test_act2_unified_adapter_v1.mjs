#!/usr/bin/env node
// test_act2_unified_adapter_v1.mjs
// act2_unified_adapter_v1 모듈 QA. 실행: node medieval-guild/qa/test_act2_unified_adapter_v1.mjs
// 검증 범위: 어댑터 계약(errors=0, fail-closed, getter/sparse/Proxy 방어, 핸들 소유권/close,
// 동기 Promise 경계/quarantine, #638 증거 필드)과
// 실제 GEMINI 6종 모듈을 deps로 주입한 전 op 호출. 본편 배선/실기기/밸런스는 미검증.
import assert from 'node:assert/strict';
import * as combat from '../src/rpg/act2_combat_damage_gemini.js';
import * as equipment from '../src/rpg/act2_equipment_affix_gemini.js';
import * as loot from '../src/rpg/act2_loot_balance_gemini.js';
import * as monster from '../src/rpg/act2_monster_ai_fsm_gemini.js';
import * as quest from '../src/rpg/act2_quest_state_gemini.js';
import * as save from '../src/rpg/act2_save_migration_gemini.js';
import {
  ADAPTER_OPS, DEP_CONTRACT, EVIDENCE_FIELDS, MODULE_ID, createAct2UnifiedAdapter,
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

const unhandledRejections = [];
process.on('unhandledRejection', (err) => { unhandledRejections.push(err); });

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
  assert.deepEqual([...listed.data.evidenceFields], [...EVIDENCE_FIELDS]);
  assert.equal(listed.data.adapterSeq, adapter.adapterSeq);
  assert.equal(listed.data.closed, false);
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
  assert.match(made.handle, /^fsm-a\d+\.[0-9a-f]+\.\d+$/);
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

check('HOLD1: Proxy 배열 length descriptor 1회 snapshot, get(length) 무호출, 5001 거부(dep 0회)', () => {
  let depCalls = 0;
  const a = fakeAdapter({
    equipment: { calculateSetBonuses: () => { depCalls += 1; return { ok: true }; } },
  });
  // 닷 반례: 실제 5001개, get(length)는 처음 0 이후 실제값으로 거짓말한다.
  let lengthGets = 0;
  let lengthDescriptors = 0;
  const big = Array.from({ length: 5001 }, (_, i) => ({ uid: `u${i}` }));
  const proxy = new Proxy(big, {
    get(target, key, receiver) {
      if (key === 'length') { lengthGets += 1; return lengthGets === 1 ? 0 : target.length; }
      return Reflect.get(target, key, receiver);
    },
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length') lengthDescriptors += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  const r = assertContract(a.call('equipment.calculateSetBonuses', { items: proxy }));
  assert.equal(r.ok, false);
  assert.equal(lengthGets, 0);
  assert.equal(lengthDescriptors, 1);
  assert.equal(depCalls, 0);
  // descriptor가 거짓 길이를 말해도 bounded: 0이라 하고 ownKeys가 많으면 거부,
  // 비정수/음수/문자열/상한 초과 descriptor도 dep 호출 없이 거부한다.
  for (const fakeLength of [0, 5001, 2.5, -1, '2', NaN]) {
    let descriptors = 0;
    const lying = new Proxy(big, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'length') {
          descriptors += 1;
          return { value: fakeLength, writable: true, enumerable: false, configurable: false };
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    assert.equal(assertContract(a.call('equipment.calculateSetBonuses', { items: lying })).ok, false,
      `fakeLength=${String(fakeLength)} 통과`);
    assert.equal(descriptors, 1);
  }
  assert.equal(depCalls, 0);
  // 정상 Proxy 배열: get 트랩을 전혀 타지 않고 descriptor 복사본만 dep에 간다.
  let gets = 0;
  let seen = null;
  const b = fakeAdapter({
    equipment: { calculateSetBonuses: (items) => { seen = items; return { ok: true, n: items.length }; } },
  });
  const okProxy = new Proxy([{ uid: 'a' }, { uid: 'b' }], {
    get(target, key, receiver) { gets += 1; return Reflect.get(target, key, receiver); },
  });
  const ok = assertContract(b.call('equipment.calculateSetBonuses', { items: okProxy }));
  assert.equal(ok.ok, true);
  assert.equal(ok.data.n, 2);
  assert.equal(gets, 0);
  assert.ok(Object.isFrozen(seen));
  // 인덱스 accessor는 getter 실행 없이 거부한다.
  let getterInvoked = 0;
  const accessorItems = [{ uid: 'a' }];
  Object.defineProperty(accessorItems, '0', {
    enumerable: true, configurable: true,
    get() { getterInvoked += 1; return { uid: 'a' }; },
  });
  assert.equal(assertContract(b.call('equipment.calculateSetBonuses', { items: accessorItems })).ok, false);
  assert.equal(getterInvoked, 0);
});

check('HOLD1b: 배열 상한 경계 5000 허용/5001 거부, ownKeys 폭주 bounded 거부', () => {
  let depCalls = 0;
  const a = fakeAdapter({
    equipment: { calculateSetBonuses: (items) => { depCalls += 1; return { ok: true, n: items.length }; } },
  });
  const atLimit = assertContract(a.call('equipment.calculateSetBonuses',
    { items: Array.from({ length: 5000 }, () => 1) }));
  assert.equal(atLimit.ok, true);
  assert.equal(atLimit.data.n, 5000);
  assert.equal(assertContract(a.call('equipment.calculateSetBonuses',
    { items: Array.from({ length: 5001 }, () => 1) })).ok, false);
  assert.equal(depCalls, 1);
  // 페이로드 ownKeys가 폭주해도 항목 descriptor를 순회하지 않고 거부한다.
  // (동기 경계의 constructor/then descriptor 확인 2회만 허용)
  let descriptorCalls = 0;
  const flood = new Proxy({ input: {} }, {
    ownKeys: () => Array.from({ length: 10000 }, (_, i) => `k${i}`),
    getOwnPropertyDescriptor: () => { descriptorCalls += 1; return undefined; },
  });
  assert.equal(assertContract(a.call('combat.calculateDamage', flood)).ok, false);
  assert.ok(descriptorCalls <= 2, `descriptorCalls=${descriptorCalls}`);
});

check('HOLD2: revoked Proxy 반환/입력은 예외가 아니라 failWith로 돌아온다', () => {
  const revoked = () => { const r = Proxy.revocable({}, {}); r.revoke(); return r.proxy; };
  const a = fakeAdapter({
    combat: { calculateDamage: () => revoked() },
    monster: { createMonsterAiFsm: () => revoked() },
    save: { computeFnv1aChecksum: () => revoked() },
  });
  for (const [op, payload] of [
    ['combat.calculateDamage', { input: {} }],
    ['monster.createFsm', { config: {} }],
    ['save.computeChecksum', { payload: {} }],
    ['combat.calculateDamage', revoked()],
    ['combat.calculateDamage', { input: revoked() }],
    ['equipment.calculateSetBonuses', { items: revoked() }],
  ]) {
    const r = assertContract(a.call(op, payload));
    assert.equal(r.ok, false, `${op} revoked 통과`);
    assert.equal(r.data, null);
  }
  // FSM 메서드 revoked 반환: failWith + quarantine.
  const b = fakeAdapter({
    monster: {
      createMonsterAiFsm: () => Object.freeze({
        ...fakeFsm(), step: () => revoked(), getState: () => revoked(),
      }),
    },
  });
  const made = assertContract(b.call('monster.createFsm', { config: {} }));
  assert.equal(made.ok, true);
  const stepped = assertContract(b.call('monster.step', { handle: made.data.handle, dt: 0.1, ctx: {} }));
  assert.equal(stepped.ok, false);
  assert.ok(stepped.errors.some((e) => e.startsWith('handle-quarantined:')));
  assert.equal(assertContract(b.call('monster.getState', { handle: made.data.handle })).ok, false);
  // deps 네임스페이스 자체가 revoked여도 factory가 던지지 않는다.
  const deps = fakeDeps();
  deps.combat = revoked();
  const madeDeps = createAct2UnifiedAdapter(deps);
  assert.equal(madeDeps.ok, false);
  assert.equal(madeDeps.adapter, null);
});

check('HOLD3: cross-adapter 핸들 재사용 차단(wrong owner/reconnect/close)', () => {
  const a = fakeAdapter();
  const b = fakeAdapter();
  const madeA = assertContract(a.call('monster.createFsm', { config: {} })).data;
  const madeB = assertContract(b.call('monster.createFsm', { config: {} })).data;
  assert.notEqual(madeA.handle, madeB.handle);
  assert.notEqual(madeA.adapterSeq, madeB.adapterSeq);
  assert.equal(madeA.handleSeq, madeB.handleSeq); // 같은 순번이어도 namespace가 다르다
  // B가 A 핸들로 모든 op를 시도해도 거부되고 B 자기 몬스터는 멀쩡하다.
  for (const [op, payload] of [
    ['monster.step', { handle: madeA.handle, dt: 0.1, ctx: {} }],
    ['monster.getState', { handle: madeA.handle }],
    ['monster.isDead', { handle: madeA.handle }],
    ['monster.getLastHpRatio', { handle: madeA.handle }],
    ['monster.dispose', { handle: madeA.handle }],
  ]) {
    const r = assertContract(b.call(op, payload));
    assert.equal(r.ok, false, `${op} wrong-owner 통과`);
    assert.ok(r.errors[0].startsWith('unknown-handle:'));
  }
  assert.equal(assertContract(b.call('monster.getState', { handle: madeB.handle })).ok, true);
  assert.equal(assertContract(a.call('monster.getState', { handle: madeA.handle })).ok, true);
  // reconnect/close: A를 닫으면 A 핸들은 A에서도, 새 인스턴스 B에서도 쓸 수 없다.
  const closed = assertContract(a.close());
  assert.equal(closed.ok, true);
  assert.equal(closed.data.closed, true);
  assert.equal(closed.data.disposedHandles, 1);
  assert.equal(assertContract(a.call('monster.getState', { handle: madeA.handle })).ok, false);
  assert.equal(assertContract(a.call('combat.calculateDamage', { input: {} })).ok, false);
  assert.equal(assertContract(b.call('monster.dispose', { handle: madeA.handle })).ok, false);
  assert.equal(assertContract(b.call('monster.getState', { handle: madeB.handle })).ok, true);
  const listed = assertContract(a.listOps());
  assert.equal(listed.ok, true);
  assert.equal(listed.data.closed, true);
  const closedAgain = assertContract(a.close());
  assert.equal(closedAgain.ok, true);
  assert.equal(closedAgain.data.alreadyClosed, true);
  assert.equal(closedAgain.data.disposedHandles, 0);
});

check('HOLD4: Promise dep 동기 경계(then/getter 무호출, native rejected sink, quarantine)', () => {
  // async dep(rejected native Promise): 거부 + sink로 unhandled rejection 없음.
  const a = fakeAdapter({
    combat: { calculateDamage: async () => { throw new Error('async-boom'); } },
    save: { computeFnv1aChecksum: async () => '0123abcd' },
    monster: { createMonsterAiFsm: async () => fakeFsm() },
  });
  for (const [op, payload] of [
    ['combat.calculateDamage', { input: {} }],
    ['save.computeChecksum', { payload: {} }],
    ['monster.createFsm', { config: {} }],
  ]) {
    const r = assertContract(a.call(op, payload));
    assert.equal(r.ok, false, `${op} Promise 통과`);
    assert.ok(r.errors.some((e) => e.includes('async-result-not-supported')), r.errors.join(','));
  }
  // thenable: then을 호출하지 않고 거부한다.
  let thenCalls = 0;
  const thenable = fakeAdapter({
    combat: {
      calculateDamage: () => ({ then() { thenCalls += 1; } }),
    },
  });
  assert.equal(assertContract(thenable.call('combat.calculateDamage', { input: {} })).ok, false);
  assert.equal(thenCalls, 0);
  // then getter / constructor getter: 실행하지 않고 거부한다( fulfilled라 sink 불필요).
  let getterInvoked = 0;
  const withThenGetter = Promise.resolve({ ok: true });
  Object.defineProperty(withThenGetter, 'then', {
    configurable: true, get() { getterInvoked += 1; return () => {}; },
  });
  const withCtorGetter = Promise.resolve({ ok: true });
  Object.defineProperty(withCtorGetter, 'constructor', {
    configurable: true, get() { getterInvoked += 1; return Promise; },
  });
  let which = 0;
  const getterAdapter = fakeAdapter({
    combat: { calculateDamage: () => (which++ === 0 ? withThenGetter : withCtorGetter) },
  });
  assert.equal(assertContract(getterAdapter.call('combat.calculateDamage', { input: {} })).ok, false);
  assert.equal(assertContract(getterAdapter.call('combat.calculateDamage', { input: {} })).ok, false);
  assert.equal(getterInvoked, 0);
  // 결과 안에 중첩된 rejected Promise와 페이로드 Promise도 sink+거부, dep 미호출(페이로드).
  let depCalls = 0;
  const nested = fakeAdapter({
    combat: {
      calculateDamage: () => { depCalls += 1; return { ok: true, value: Promise.reject(new Error('nested')) }; },
    },
  });
  assert.equal(assertContract(nested.call('combat.calculateDamage', { input: {} })).ok, false);
  assert.equal(depCalls, 1);
  assert.equal(assertContract(nested.call('combat.calculateDamage',
    { input: Promise.reject(new Error('payload')) })).ok, false);
  assert.equal(depCalls, 1);
  // FSM step이 Promise를 반환하면 rollback 없이 quarantine된다.
  const fsmAdapter = fakeAdapter({
    monster: {
      createMonsterAiFsm: () => Object.freeze({
        ...fakeFsm(), step: async () => ({ ok: true, archetypeId: 'tide_crab', state: 'aggro' }),
      }),
    },
  });
  const made = assertContract(fsmAdapter.call('monster.createFsm', { config: {} })).data;
  const stepped = assertContract(fsmAdapter.call('monster.step', { handle: made.handle, dt: 0.1, ctx: {} }));
  assert.equal(stepped.ok, false);
  assert.ok(stepped.errors.some((e) => e.includes('async-result-not-supported')));
  assert.ok(stepped.errors.some((e) => e.startsWith('handle-quarantined:')));
  assert.equal(assertContract(fsmAdapter.call('monster.getState', { handle: made.handle })).ok, false);
});

check('HOLD4b: subclass/proxy-wrapped/then 덮어쓴 Promise도 동기 경계에서 거부', () => {
  class SubPromise extends Promise {}
  const cases = [
    () => SubPromise.resolve({ ok: true }),
    () => new Proxy(Promise.resolve({ ok: true }), {}),
    () => { const p = Promise.reject(new Error('then-overwritten')); p.then = 123; return p; },
    () => ({ ...fakeFsm(), then() { throw new Error('then must not run'); } }),
  ];
  for (const fn of cases.slice(0, 3)) {
    const a = fakeAdapter({ combat: { calculateDamage: fn } });
    const r = assertContract(a.call('combat.calculateDamage', { input: {} }));
    assert.equal(r.ok, false);
  }
  const fsmThenable = fakeAdapter({ monster: { createMonsterAiFsm: cases[3] } });
  const r = assertContract(fsmThenable.call('monster.createFsm', { config: {} }));
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes('async-result-not-supported')));
  // isDead Promise(rejected): sink + quarantine.
  const dead = fakeAdapter({
    monster: {
      createMonsterAiFsm: () => Object.freeze({
        ...fakeFsm(), isDead: async () => { throw new Error('dead-async'); },
      }),
    },
  });
  const made = assertContract(dead.call('monster.createFsm', { config: {} })).data;
  const r2 = assertContract(dead.call('monster.isDead', { handle: made.handle }));
  assert.equal(r2.ok, false);
  assert.ok(r2.errors.some((e) => e.startsWith('handle-quarantined:')));
  assert.equal(assertContract(dead.call('monster.getState', { handle: made.handle })).ok, false);
});

check('close/listOps 재진입: dep 실행 중 close는 거부되고 어댑터는 닫히지 않는다', () => {
  let innerClose = null;
  let innerList = null;
  let a = null;
  a = fakeAdapter({
    combat: {
      calculateDamage: () => { innerClose = a.close(); innerList = a.listOps(); return { ok: true }; },
    },
  });
  assert.equal(assertContract(a.call('combat.calculateDamage', { input: {} })).ok, true);
  assert.equal(assertContract(innerClose).ok, false);
  assert.equal(assertContract(innerList).ok, false);
  assert.equal(assertContract(a.listOps()).data.closed, false);
  assert.equal(assertContract(a.close()).ok, true);
});

check('quarantine: FSM 메서드 throw/계약 위반 후 핸들 폐기, 입력 오류는 폐기하지 않음', () => {
  let mutations = 0;
  const throwing = fakeAdapter({
    monster: {
      createMonsterAiFsm: () => Object.freeze({
        ...fakeFsm(),
        step: () => { mutations += 1; throw new Error('mid-step'); },
      }),
    },
  });
  const made = assertContract(throwing.call('monster.createFsm', { config: {} })).data;
  // dt 입력 오류는 dep 호출 전이라 핸들이 살아 있다.
  assert.equal(assertContract(throwing.call('monster.step',
    { handle: made.handle, dt: 'fast', ctx: {} })).ok, false);
  assert.equal(mutations, 0);
  assert.equal(assertContract(throwing.call('monster.getState', { handle: made.handle })).ok, true);
  const stepped = assertContract(throwing.call('monster.step', { handle: made.handle, dt: 0.1, ctx: {} }));
  assert.equal(stepped.ok, false);
  assert.equal(mutations, 1); // rollback 없음: 부분 변경은 되돌리지 않고 핸들만 폐기한다
  assert.ok(stepped.errors.some((e) => e.startsWith('handle-quarantined:')));
  assert.equal(assertContract(throwing.call('monster.getState', { handle: made.handle })).ok, false);
  assert.equal(assertContract(throwing.call('monster.dispose', { handle: made.handle })).ok, false);
});

check('#638 증거 필드: 경계 증거만 명시, 원본 페이로드/체크섬/전체 핸들 제외', () => {
  for (const field of ['moduleId', 'version', 'adapterSeq', 'op', 'ok', 'errors',
    'payloadKeys', 'depNamespace', 'depFunction', 'asyncRejected', 'handleSeq',
    'archetypeId', 'disposed', 'quarantined', 'closed', 'durationMs', 'source']) {
    assert.ok(EVIDENCE_FIELDS.includes(field), `증거 필드 누락: ${field}`);
  }
  for (const forbidden of ['payload', 'save', 'checksum', 'handle', 'token', 'adapterInstanceId']) {
    assert.ok(!EVIDENCE_FIELDS.includes(forbidden), `증거에 남기면 안 되는 필드: ${forbidden}`);
  }
  const a = fakeAdapter();
  const made = assertContract(a.call('monster.createFsm', { config: {} })).data;
  assert.equal(made.adapterSeq, a.adapterSeq);
  assert.equal(typeof made.handleSeq, 'number');
  assert.equal(made.archetypeId, 'tide_crab');
  const disposed = assertContract(a.call('monster.dispose', { handle: made.handle })).data;
  assert.equal(disposed.disposed, true);
  assert.equal(disposed.handleSeq, made.handleSeq);
  assert.equal(disposed.adapterSeq, made.adapterSeq);
});


await new Promise((resolve) => { setTimeout(resolve, 20); });
check('동기 경계: unhandled rejection이 없다(native rejected sink)', () => {
  assert.deepEqual(unhandledRejections.map((e) => String(e && e.message)), []);
});

console.log(`\n${failed === 0 ? 'ALL PASSED' : 'FAILURES'}: ${passed}/${passed + failed} checks, ops exercised ${exercised.size}/${ADAPTER_OPS.length}`);
if (failed > 0) process.exit(1);
