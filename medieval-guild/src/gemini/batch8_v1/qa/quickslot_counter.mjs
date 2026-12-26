// Counterexample / regression tests for ai_quickslot_auto_eat_v1.js v1.1.0
// Covers the DOT P0s: HP0 consumption, same-snapshot replay, alive/active,
// actual-quantity/receipt exactly-once, HP/MP independence, canonical
// defaults/threshold/cooldowns, damaged/Proxy/getter fail-closed, and
// serialization version + time-basis validation.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MODULE_VERSION,
  AUTO_DEFAULT,
  DEFAULT_THRESHOLD_RATIO,
  DEFAULT_COOLDOWN_MS,
  createQuickslotState,
  toggleAutoEat,
  toggleAutoChannel,
  setPotionThreshold,
  setPotionSlot,
  triggerQuickslotAutoEat,
  evaluateAutoPotion,
  evaluateAutoMpPotion,
  evaluateAutoPotions,
  serializeQuickslotState,
  deserializeQuickslotState,
  MAX_REVISION,
  disposeQuickslotLineage,
} from '../ai_quickslot_auto_eat_v1.js';

const makeState = (extra = {}) => {
  const init = createQuickslotState({
    groups: {
      cook: [{ id: 'bread', qty: 2, durationMs: 60000 }],
      elixir: [{ id: 'haste', qty: 2, durationMs: 30000 }],
      explore: [{ id: 'torch_oil', qty: 2, durationMs: 45000 }],
    },
    potionSlots: {
      hp: { id: 'hp_potion', qty: 2, healAmount: 120 },
      mp: { id: 'mp_potion', qty: 3, restoreAmount: 80 },
    },
    ...extra,
  });
  assert.equal(init.ok, true, JSON.stringify(init));
  return init.state;
};

// --- canonical defaults -----------------------------------------------------
test('version + canonical defaults: groups OFF, hp/mp ON, 0.35, cooldowns', () => {
  assert.equal(MODULE_VERSION, '1.2.0');
  assert.deepEqual({ ...AUTO_DEFAULT }, { cook: false, elixir: false, explore: false, hp: true, mp: true });
  assert.equal(DEFAULT_THRESHOLD_RATIO, 0.35);
  assert.equal(DEFAULT_COOLDOWN_MS.cook, 4000);
  assert.equal(DEFAULT_COOLDOWN_MS.elixir, 6000);
  assert.equal(DEFAULT_COOLDOWN_MS.explore, 2500);
  assert.equal(DEFAULT_COOLDOWN_MS.hp, 1500);
  assert.equal(DEFAULT_COOLDOWN_MS.mp, 1500);

  const s = makeState();
  assert.deepEqual(s.autoEnabled, { cook: false, elixir: false, explore: false, hp: true, mp: true });
  assert.equal(s.thresholds.hp, 0.35);
  assert.equal(s.thresholds.mp, 0.35);
  assert.equal(s.potionThresholdPct, 35);

  // Groups do not auto-eat by default, even with stock.
  for (const g of ['cook', 'elixir', 'explore']) {
    const r = triggerQuickslotAutoEat(s, g, 1000);
    assert.equal(r.consumed, false);
    assert.equal(r.reason, 'AUTO_EAT_DISABLED');
    assert.equal(r.state.groups[g][0].qty, 2);
  }
  // Legacy 'cooking' alias resolves to canonical 'cook'.
  assert.equal(triggerQuickslotAutoEat(s, 'cooking', 1000).reason, 'AUTO_EAT_DISABLED');
});

// --- P0: HP 0 ---------------------------------------------------------------
test('P0: HP 0 never consumes (qty stays 2), alive/active false never consume', () => {
  const s = makeState();
  const dead = evaluateAutoPotion(s, { currentHp: 0, maxHp: 100, nowMs: 1000 });
  assert.equal(dead.consumed, false);
  assert.equal(dead.reason, 'NOT_ALIVE');
  assert.equal(dead.state.potionSlots.hp.qty, 2);

  const notAlive = evaluateAutoPotion(s, { currentHp: 10, maxHp: 100, nowMs: 1000, alive: false });
  assert.equal(notAlive.consumed, false);
  assert.equal(notAlive.reason, 'NOT_ALIVE');
  assert.equal(notAlive.state.potionSlots.hp.qty, 2);

  const inactive = evaluateAutoPotion(s, { currentHp: 10, maxHp: 100, nowMs: 1000, active: false });
  assert.equal(inactive.consumed, false);
  assert.equal(inactive.reason, 'NOT_ACTIVE');

  // MP and food are also blocked for a dead/inactive actor.
  const mpDead = evaluateAutoMpPotion(s, { currentMp: 0, maxMp: 100, currentHp: 0, maxHp: 100, nowMs: 1000 });
  assert.equal(mpDead.consumed, false);
  assert.equal(mpDead.reason, 'NOT_ALIVE');
  assert.equal(mpDead.state.potionSlots.mp.qty, 3);

  const on = toggleAutoEat(s, true).state;
  const eatDead = triggerQuickslotAutoEat(on, 'cook', 1000, { alive: false });
  assert.equal(eatDead.consumed, false);
  assert.equal(eatDead.reason, 'NOT_ALIVE');
  assert.equal(eatDead.state.groups.cook[0].qty, 2);

  // A blocked dead call does not burn the snapshot: alive call on the
  // current lineage head still works. (v1.2.0: the pre-toggle snapshot s
  // is a stale branch and must not transition.)
  const alive = evaluateAutoPotion(on, { currentHp: 10, maxHp: 100, nowMs: 1000 });
  assert.equal(alive.consumed, true);
  assert.equal(alive.remainingQty, 1);
});

// --- P0: same initial snapshot replay ---------------------------------------
test('P0: same initial snapshot re-call is blocked exactly once (hp/mp/group)', () => {
  const s = makeState();
  const first = evaluateAutoPotion(s, { currentHp: 35, maxHp: 100, nowMs: 1000 });
  assert.equal(first.consumed, true);
  assert.equal(first.qtyBefore, 2);
  assert.equal(first.remainingQty, 1);
  assert.equal(first.cooldownUntilMs, 2500); // canonical 1500ms

  // Same snapshot, same time: no second decrement, cooldown not extended.
  const replay = evaluateAutoPotion(s, { currentHp: 35, maxHp: 100, nowMs: 1000 });
  assert.equal(replay.consumed, false);
  assert.equal(replay.reason, 'ALREADY_CONSUMED');
  assert.equal(replay.receipt.receiptId, first.receipt.receiptId);
  assert.equal(replay.state.potionSlots.hp.qty, 1);
  assert.equal(replay.state.cooldownUntilMs.hp, 2500);

  // Same snapshot after cooldown expiry: still blocked (snapshot spent).
  const replayLate = evaluateAutoPotion(s, { currentHp: 10, maxHp: 100, nowMs: 99999 });
  assert.equal(replayLate.consumed, false);
  assert.equal(replayLate.reason, 'ALREADY_CONSUMED');

  // A structured clone of the initial snapshot is the same snapshot.
  const clone = JSON.parse(JSON.stringify(s));
  assert.equal(evaluateAutoPotion(clone, { currentHp: 10, maxHp: 100, nowMs: 1000 }).consumed, false);

  // Chained state: cooldown boundary 2499 blocked / 2500 allowed, qty 1 -> 0.
  assert.equal(evaluateAutoPotion(first.state, { currentHp: 10, maxHp: 100, nowMs: 2499 }).reason, 'COOLDOWN_ACTIVE');
  const second = evaluateAutoPotion(first.state, { currentHp: 10, maxHp: 100, nowMs: 2500 });
  assert.equal(second.consumed, true);
  assert.equal(second.remainingQty, 0);
  assert.notEqual(second.receipt.receiptId, first.receipt.receiptId);
  const empty = evaluateAutoPotion(second.state, { currentHp: 10, maxHp: 100, nowMs: 4000 });
  assert.equal(empty.consumed, false);
  assert.equal(empty.reason, 'EMPTY_QUANTITY');

  // An independent state with identical contents is not blocked.
  assert.equal(evaluateAutoPotion(makeState(), { currentHp: 10, maxHp: 100, nowMs: 1000 }).consumed, true);

  // Group channel replay.
  const on = toggleAutoChannel(makeState(), 'cook', true).state;
  const eat1 = triggerQuickslotAutoEat(on, 'cook', 1000);
  assert.equal(eat1.consumed, true);
  assert.equal(eat1.cooldownUntilMs, 5000);
  const eatReplay = triggerQuickslotAutoEat(on, 'cook', 1000);
  assert.equal(eatReplay.consumed, false);
  assert.equal(eatReplay.reason, 'ALREADY_CONSUMED');
  assert.equal(eatReplay.state.groups.cook[0].qty, 1);
  assert.equal(eatReplay.state.cooldownUntilMs.cook, 5000);
});

// --- receipt + actual quantity ----------------------------------------------
test('receipt reuse on a later snapshot blocked; actualQty mismatch fail-closed', () => {
  const s = makeState();
  const first = evaluateAutoPotion(s, { currentHp: 20, maxHp: 100, nowMs: 0, receiptId: 'tx-1', actualQty: 2 });
  assert.equal(first.consumed, true);
  assert.equal(first.receipt.consumedQty, 1);
  assert.equal(first.receipt.qtyBefore, 2);
  assert.equal(first.receipt.qtyAfter, 1);

  // Same transaction receipt after cooldown on the chained state: blocked.
  const dupTx = evaluateAutoPotion(first.state, { currentHp: 20, maxHp: 100, nowMs: 1500, receiptId: 'tx-1' });
  assert.equal(dupTx.consumed, false);
  assert.equal(dupTx.reason, 'ALREADY_CONSUMED');
  assert.equal(dupTx.state.potionSlots.hp.qty, 1);

  // New receipt consumes the last one.
  const ok = evaluateAutoPotion(first.state, { currentHp: 20, maxHp: 100, nowMs: 1500, receiptId: 'tx-2', actualQty: 1 });
  assert.equal(ok.consumed, true);
  assert.equal(ok.remainingQty, 0);

  // Actual inventory disagreeing with the snapshot: no phantom consumption.
  const s2 = makeState();
  const mismatch = evaluateAutoPotion(s2, { currentHp: 20, maxHp: 100, nowMs: 0, actualQty: 5 });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.consumed, false);
  assert.equal(mismatch.reason, 'QUANTITY_MISMATCH');
  // Mismatch does not burn the snapshot/receipt.
  assert.equal(evaluateAutoPotion(s2, { currentHp: 20, maxHp: 100, nowMs: 0, actualQty: 2 }).consumed, true);
});

// --- HP/MP independence ------------------------------------------------------
test('HP/MP independent: slot, toggle, threshold, cooldown, receipt', () => {
  const s = makeState();
  const both = evaluateAutoPotions(s, { currentHp: 30, maxHp: 100, currentMp: 30, maxMp: 100, nowMs: 1000 });
  assert.equal(both.hp.consumed, true);
  assert.equal(both.mp.consumed, true);
  assert.equal(both.state.potionSlots.hp.qty, 1);
  assert.equal(both.state.potionSlots.mp.qty, 2);
  assert.equal(both.state.cooldownUntilMs.hp, 2500);
  assert.equal(both.state.cooldownUntilMs.mp, 2500);
  assert.equal(both.receipts.length, 2);

  // Replaying the combined call on the initial snapshot consumes nothing.
  const replay = evaluateAutoPotions(s, { currentHp: 30, maxHp: 100, currentMp: 30, maxMp: 100, nowMs: 1000 });
  assert.equal(replay.hp.consumed, false);
  assert.equal(replay.mp.consumed, false);
  assert.equal(replay.state.potionSlots.hp.qty, 1);
  assert.equal(replay.state.potionSlots.mp.qty, 2);

  // HP above threshold does not block MP; MP 0 (alive) consumes.
  const s2 = makeState();
  const mpOnly = evaluateAutoPotions(s2, { currentHp: 90, maxHp: 100, currentMp: 0, maxMp: 100, nowMs: 0 });
  assert.equal(mpOnly.hp.consumed, false);
  assert.equal(mpOnly.hp.reason, 'HP_ABOVE_THRESHOLD');
  assert.equal(mpOnly.mp.consumed, true);
  assert.equal(mpOnly.state.potionSlots.hp.qty, 2);
  assert.equal(mpOnly.state.potionSlots.mp.qty, 2);

  // Dead actor: neither HP nor MP.
  const dead = evaluateAutoPotions(makeState(), { currentHp: 0, maxHp: 100, currentMp: 0, maxMp: 100, nowMs: 0 });
  assert.equal(dead.hp.consumed, false);
  assert.equal(dead.mp.consumed, false);
  assert.equal(dead.state.potionSlots.mp.qty, 3);

  // Independent toggles and thresholds.
  let s3 = toggleAutoChannel(makeState(), 'mp', false).state;
  assert.equal(evaluateAutoMpPotion(s3, { currentMp: 10, maxMp: 100, nowMs: 0 }).reason, 'AUTO_POTION_DISABLED');
  assert.equal(evaluateAutoPotion(s3, { currentHp: 10, maxHp: 100, nowMs: 0 }).consumed, true);

  s3 = setPotionThreshold(makeState(), 0.5, 'mp').state;
  assert.equal(s3.thresholds.hp, 0.35);
  assert.equal(s3.thresholds.mp, 0.5);
  assert.equal(evaluateAutoMpPotion(s3, { currentMp: 45, maxMp: 100, nowMs: 0 }).consumed, true);
  assert.equal(evaluateAutoPotion(makeState(), { currentHp: 45, maxHp: 100, nowMs: 0 }).consumed, false);

  // Independent cooldowns: HP on cooldown does not block MP.
  const hpFirst = evaluateAutoPotion(makeState(), { currentHp: 10, maxHp: 100, nowMs: 0 });
  const mpDuring = evaluateAutoMpPotion(hpFirst.state, { currentMp: 10, maxMp: 100, nowMs: 100 });
  assert.equal(mpDuring.consumed, true);
});

// --- threshold boundary -------------------------------------------------------
test('threshold 0.35 boundary with epsilon; percent input still accepted', () => {
  for (const [cur, max] of [[35, 100], [7, 20], [3500, 10000]]) {
    assert.equal(evaluateAutoPotion(makeState(), { currentHp: cur, maxHp: max, nowMs: 0 }).consumed, true);
  }
  for (const [cur, max] of [[36, 100], [351, 1000], [71, 200]]) {
    const r = evaluateAutoPotion(makeState(), { currentHp: cur, maxHp: max, nowMs: 0 });
    assert.equal(r.consumed, false);
    assert.equal(r.reason, 'HP_ABOVE_THRESHOLD');
  }
  const pct = setPotionThreshold(makeState(), 50).state;
  assert.equal(pct.thresholds.hp, 0.5);
  assert.equal(evaluateAutoPotion(pct, { currentHp: 45, maxHp: 100, nowMs: 0 }).consumed, true);
  assert.equal(setPotionThreshold(makeState(), 0).ok, false);
  assert.equal(setPotionThreshold(makeState(), 101).ok, false);
});

// --- damaged / Proxy / getter fail-closed ------------------------------------
test('damaged, getter and Proxy state/options fail closed without throwing', () => {
  const s = makeState();
  for (const bad of [{}, null, undefined, 42, 'state', [], { ...s, moduleVersion: '9.9.9' },
    { ...s, specId: 'wrong' }, { ...s, revision: -1 }]) {
    const r = evaluateAutoPotion(bad, { currentHp: 10, maxHp: 100, nowMs: 0 });
    assert.equal(r.ok, false);
    assert.equal(r.consumed, false);
  }
  // Tampered nested values.
  const tampered = JSON.parse(JSON.stringify(s));
  tampered.potionSlots.hp.qty = -1;
  assert.equal(evaluateAutoPotion(tampered, { currentHp: 10, maxHp: 100, nowMs: 0 }).ok, false);
  const tampered2 = JSON.parse(JSON.stringify(s));
  tampered2.autoEnabled.hp = 'yes';
  assert.equal(evaluateAutoPotion(tampered2, { currentHp: 10, maxHp: 100, nowMs: 0 }).ok, false);
  const tampered3 = JSON.parse(JSON.stringify(s));
  tampered3.potionSlot.qty = 99; // legacy mirror disagrees with potionSlots.hp
  assert.equal(evaluateAutoPotion(tampered3, { currentHp: 10, maxHp: 100, nowMs: 0 }).ok, false);

  // Getter state: never invoked, rejected.
  let getterCalls = 0;
  const getterState = { ...s };
  Object.defineProperty(getterState, 'autoEnabled', {
    enumerable: true,
    get() { getterCalls += 1; return s.autoEnabled; },
  });
  assert.equal(evaluateAutoPotion(getterState, { currentHp: 10, maxHp: 100, nowMs: 0 }).ok, false);
  assert.equal(getterCalls, 0);

  // Nested getter item.
  const nested = JSON.parse(JSON.stringify(s));
  Object.defineProperty(nested.potionSlots.hp, 'qty', {
    enumerable: true,
    get() { getterCalls += 1; return 2; },
  });
  assert.equal(evaluateAutoPotion(nested, { currentHp: 10, maxHp: 100, nowMs: 0 }).ok, false);
  assert.equal(getterCalls, 0);

  // Throwing / revoked Proxy.
  const throwing = new Proxy({}, { getPrototypeOf() { throw new Error('trap'); } });
  assert.equal(evaluateAutoPotion(throwing, { currentHp: 10, maxHp: 100, nowMs: 0 }).ok, false);
  const { proxy, revoke } = Proxy.revocable({ ...s }, {});
  revoke();
  assert.equal(evaluateAutoPotion(proxy, { currentHp: 10, maxHp: 100, nowMs: 0 }).ok, false);

  // Getter / null options.
  const getterOpts = { maxHp: 100, nowMs: 0 };
  Object.defineProperty(getterOpts, 'currentHp', {
    enumerable: true,
    get() { getterCalls += 1; return 10; },
  });
  assert.equal(evaluateAutoPotion(s, getterOpts).ok, false);
  assert.equal(getterCalls, 0);
  assert.equal(evaluateAutoPotion(s, null).ok, false);
  assert.equal(evaluateAutoPotion(s).ok, false);
  assert.equal(triggerQuickslotAutoEat(s, 'cook', Number.NaN).ok, false);
  assert.equal(serializeQuickslotState({}).ok, false);
  assert.equal(createQuickslotState(null).ok, false);
  assert.equal(createQuickslotState({ groups: 'nope' }).ok, false);
  assert.equal(createQuickslotState({ groups: { cook: [{ id: 'x', qty: 1 }], cooking: [] } }).ok, false);
});

// --- serialization version + time basis ---------------------------------------
test('serialization: roundtrip, version gate, time-basis validation, v1 migration', () => {
  const s = makeState();
  const consumed = evaluateAutoPotion(s, { currentHp: 10, maxHp: 100, nowMs: 1000 });
  const ser = serializeQuickslotState(consumed.state, 1000);
  assert.equal(ser.ok, true);
  const payload = JSON.parse(ser.payload);
  assert.equal(payload.moduleVersion, '1.2.0');
  assert.equal(payload.serializedAtMs, 1000);
  assert.equal(payload.cooldownRemainingMs.hp, 1500);

  // Reload on a different clock basis: cooldown rebased by remaining time.
  const loaded = deserializeQuickslotState(ser.payload, { nowMs: 500000 });
  assert.equal(loaded.ok, true);
  assert.equal(loaded.state.potionSlots.hp.qty, 1);
  assert.equal(loaded.state.cooldownUntilMs.hp, 501500);
  assert.equal(evaluateAutoPotion(loaded.state, { currentHp: 10, maxHp: 100, nowMs: 501499 }).reason, 'COOLDOWN_ACTIVE');
  assert.equal(evaluateAutoPotion(loaded.state, { currentHp: 10, maxHp: 100, nowMs: 501500 }).consumed, true);

  // Same payload deserialized twice = same snapshot; only one may consume.
  const ser2 = serializeQuickslotState(makeState(), 0);
  const a = deserializeQuickslotState(ser2.payload, { nowMs: 0 }).state;
  const b = deserializeQuickslotState(ser2.payload, { nowMs: 0 }).state;
  assert.equal(evaluateAutoPotion(a, { currentHp: 10, maxHp: 100, nowMs: 0 }).consumed, true);
  assert.equal(evaluateAutoPotion(b, { currentHp: 10, maxHp: 100, nowMs: 0 }).consumed, false);

  // Version / spec / corruption gates.
  const wrongVersion = JSON.stringify({ ...payload, moduleVersion: '2.0.0' });
  assert.equal(deserializeQuickslotState(wrongVersion).reason, 'VERSION_MISMATCH');
  const noVersion = { ...payload };
  delete noVersion.moduleVersion;
  assert.equal(deserializeQuickslotState(JSON.stringify(noVersion)).ok, false);
  assert.equal(deserializeQuickslotState(JSON.stringify({ ...payload, specId: 'wrong' })).reason, 'SPEC_ID_MISMATCH');
  assert.equal(deserializeQuickslotState('{broken').reason, 'CORRUPT_JSON');
  assert.equal(deserializeQuickslotState('').reason, 'EMPTY_PAYLOAD');
  assert.equal(deserializeQuickslotState('{"__proto__":{"polluted":true}}').ok, false);
  assert.equal({}.polluted, undefined);

  // Time basis: future-dated save and absurd cooldown clock rejected.
  assert.equal(deserializeQuickslotState(ser.payload, { nowMs: 500 }).reason, 'TIME_BASIS_MISMATCH');
  const absurd = JSON.stringify({
    ...payload, serializedAtMs: null,
    cooldownRemainingMs: { cook: null, elixir: null, explore: null, hp: null, mp: null },
    cooldownUntilMs: { ...payload.cooldownUntilMs, hp: 10 ** 15 },
  });
  assert.equal(deserializeQuickslotState(absurd, { nowMs: 1000 }).reason, 'COOLDOWN_TIME_BASIS_INVALID');
  const inconsistent = JSON.stringify({
    ...payload,
    cooldownRemainingMs: { ...payload.cooldownRemainingMs, hp: 999999 },
  });
  assert.equal(deserializeQuickslotState(inconsistent, { nowMs: 1000 }).ok, false);

  // Clock regression against last event is rejected, not consumed.
  assert.equal(evaluateAutoPotion(consumed.state, { currentHp: 10, maxHp: 100, nowMs: 500 }).reason, 'TIME_REGRESSION');

  // v1.0.0 payload migrates explicitly (cooking->cook, potionSlot->hp).
  const v1 = JSON.stringify({
    specId: 'dark_salt_quickslot_auto_eat_v1',
    moduleVersion: '1.0.0',
    autoEatEnabled: true,
    autoPotionEnabled: true,
    potionThresholdPct: 35,
    groups: { cooking: [{ id: 'bread', qty: 1, healAmount: 0, durationMs: 1000 }], elixir: [null, null], explore: [null, null] },
    potionSlot: { id: 'hp_potion', qty: 2, healAmount: 100, durationMs: 0 },
    cooldownUntilMs: { cooking: 0, elixir: 0, explore: 0, potion: 0 },
  });
  const migrated = deserializeQuickslotState(v1, { nowMs: 0 });
  assert.equal(migrated.ok, true);
  assert.equal(migrated.migratedFrom, '1.0.0');
  assert.equal(migrated.state.groups.cook[0].id, 'bread');
  assert.equal(migrated.state.potionSlots.hp.qty, 2);
  assert.equal(migrated.state.potionSlots.mp, null);
  assert.equal(migrated.state.thresholds.hp, 0.35);
  assert.equal(evaluateAutoPotion(migrated.state, { currentHp: 0, maxHp: 100, nowMs: 0 }).consumed, false);
});

test('slot0 qty0 skipped; cooldown override 0 still exactly-once per snapshot', () => {
  const s = toggleAutoChannel(createQuickslotState({
    autoEnabled: { cook: true },
    groups: { cook: [{ id: 'stale', qty: 0 }, { id: 'bread', qty: 2 }] },
  }).state, 'cook', true).state;
  const eat = triggerQuickslotAutoEat(s, 'cook', 0, { cooldownMs: 0, actualQty: 2 });
  assert.equal(eat.consumed, true);
  assert.equal(eat.slotIndex, 1);
  assert.equal(triggerQuickslotAutoEat(s, 'cook', 0, { cooldownMs: 0 }).consumed, false);
  // Chained state with zero cooldown may consume again immediately.
  assert.equal(triggerQuickslotAutoEat(eat.state, 'cook', 0, { cooldownMs: 0 }).consumed, true);
  // Conflicting nowMs in arg vs options fails closed.
  assert.equal(triggerQuickslotAutoEat(eat.state, 'cook', 0, { nowMs: 5 }).ok, false);
});

// --- restock / slot sync -------------------------------------------------------
test('setPotionSlot restocks through a new revision; old snapshot stays spent', () => {
  const s = makeState();
  const first = evaluateAutoPotion(s, { currentHp: 10, maxHp: 100, nowMs: 0 });
  const restocked = setPotionSlot(first.state, 'hp', { id: 'hp_potion', qty: 5, healAmount: 120 }, 100);
  assert.equal(restocked.ok, true);
  assert.equal(restocked.state.potionSlots.hp.qty, 5);
  assert.equal(restocked.state.potionSlot.qty, 5);
  // Cooldown from the first drink still applies to the restocked state.
  assert.equal(evaluateAutoPotion(restocked.state, { currentHp: 10, maxHp: 100, nowMs: 1000 }).reason, 'COOLDOWN_ACTIVE');
  assert.equal(evaluateAutoPotion(restocked.state, { currentHp: 10, maxHp: 100, nowMs: 1500 }).consumed, true);
  assert.equal(setPotionSlot(s, 'hp', { id: 'x', qty: -1 }).ok, false);
});


// --- DOT 8090573428: lineage branch / partial commit / revision cap --------
test('DOT: HP then MP/toggle from same initial snapshot cannot branch', () => {
  const s = makeState(); // HP qty 2, MP qty 3, revision 0
  const hp = evaluateAutoPotion(s, { currentHp: 10, maxHp: 100, nowMs: 1000 });
  assert.equal(hp.consumed, true);
  assert.equal(hp.state.potionSlots.hp.qty, 1);
  assert.equal(hp.state.potionSlots.mp.qty, 3);
  assert.equal(hp.state.revision, 1);
  // Candidate labelling: module-local consumption is not host-applied.
  assert.equal(hp.verified, false);
  assert.equal(hp.applied, false);
  assert.equal(hp.candidate, true);
  assert.equal(hp.requiresHostCas, true);
  assert.equal(hp.cas.expectedRevision, 0);
  assert.equal(hp.cas.nextRevision, 1);
  assert.equal(hp.hostLedgerComplete, false);

  // Same initial s, MP channel: stale branch, consumes nothing.
  const mpBranch = evaluateAutoMpPotion(s, { currentMp: 10, maxMp: 100, currentHp: 90, maxHp: 100, nowMs: 1000 });
  assert.equal(mpBranch.ok, false);
  assert.equal(mpBranch.consumed, false);
  assert.equal(mpBranch.reason, 'STALE_REVISION');
  assert.equal(mpBranch.latestRevision, 1);

  // Same initial s, toggle: must not resurrect pre-consumption HP qty.
  const toggleBranch = toggleAutoChannel(s, 'hp', false, 1001);
  assert.equal(toggleBranch.ok, false);
  assert.equal(toggleBranch.reason, 'STALE_REVISION');
  assert.equal(toggleBranch.state.potionSlots.hp.qty, 1);

  // The lineage head still works for MP.
  const mp = evaluateAutoMpPotion(hp.state, { currentMp: 10, maxMp: 100, currentHp: 90, maxHp: 100, nowMs: 1000 });
  assert.equal(mp.consumed, true);
  assert.equal(mp.state.potionSlots.hp.qty, 1);
  assert.equal(mp.state.potionSlots.mp.qty, 2);
  assert.equal(mp.state.revision, 2);
});

test('DOT: evaluateAutoPotions preflight — invalid MP leaves no HP receipt', () => {
  const s = makeState();
  const bad = evaluateAutoPotions(s, { currentHp: 10, maxHp: 100, currentMp: NaN, maxMp: 100, nowMs: 1000 });
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, 'INVALID_MP_VALUES');
  assert.equal(bad.preflight, true);
  assert.equal(bad.consumed, false);
  assert.equal(bad.hp.consumed, false);
  assert.equal(bad.state.potionSlots.hp.qty, 2);
  assert.equal(bad.state.revision, 0);
  assert.equal(bad.state.consumedReceiptIds.length, 0);

  // actualQty mismatch on MP also preflights before HP commits.
  const mismatch = evaluateAutoPotions(s, {
    currentHp: 10, maxHp: 100, currentMp: 10, maxMp: 100, nowMs: 1000, mpActualQty: 99,
  });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.reason, 'QUANTITY_MISMATCH');
  assert.equal(mismatch.hp.consumed, false);
  assert.equal(mismatch.state.potionSlots.hp.qty, 2);

  // No receipt was burned: the valid batch still consumes both exactly once.
  const good = evaluateAutoPotions(s, { currentHp: 10, maxHp: 100, currentMp: 10, maxMp: 100, nowMs: 1000 });
  assert.equal(good.ok, true);
  assert.equal(good.hp.consumed, true);
  assert.equal(good.mp.consumed, true);
  assert.equal(good.state.potionSlots.hp.qty, 1);
  assert.equal(good.state.potionSlots.mp.qty, 2);
  assert.equal(good.verified, false);
  assert.equal(good.applied, false);
});

test('DOT: revision cap — MAX_SAFE_INTEGER invalid, MAX_REVISION exhausted', () => {
  const s = makeState();
  const unsafe = { ...structuredClone(s), stateId: 'qs-unsafe', revision: Number.MAX_SAFE_INTEGER };
  const r1 = evaluateAutoPotion(unsafe, { currentHp: 10, maxHp: 100, nowMs: 0 });
  assert.equal(r1.ok, false);
  assert.equal(r1.reason, 'INVALID_STATE');
  assert.equal(r1.consumed, false);

  const capped = { ...structuredClone(s), stateId: 'qs-capped', revision: MAX_REVISION };
  const r2 = evaluateAutoPotion(capped, { currentHp: 10, maxHp: 100, nowMs: 0 });
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'REVISION_EXHAUSTED');
  assert.equal(r2.consumed, false);
  assert.equal(toggleAutoChannel(capped, 'hp', false, 0).reason, 'REVISION_EXHAUSTED');

  // Batch needing 2 revisions at MAX_REVISION-1 preflights, consumes none.
  const nearCap = { ...structuredClone(s), stateId: 'qs-near-cap', revision: MAX_REVISION - 1 };
  const batch = evaluateAutoPotions(nearCap, { currentHp: 10, maxHp: 100, currentMp: 10, maxMp: 100, nowMs: 0 });
  assert.equal(batch.ok, false);
  assert.equal(batch.reason, 'REVISION_EXHAUSTED');
  assert.equal(batch.hp.consumed, false);
  assert.equal(batch.state.potionSlots.hp.qty, 2);
});

test('DOT: host ledger values reported; dispose ends lineage', () => {
  const s = makeState();
  const r = evaluateAutoPotion(s, {
    currentHp: 10, maxHp: 100, nowMs: 0, actualQty: 2, alive: true, active: true,
  });
  assert.equal(r.consumed, true);
  assert.equal(r.hostLedgerComplete, true);
  assert.deepEqual({ ...r.hostValuesProvided }, { actualQty: true, alive: true, active: true });
  assert.equal(r.applied, false); // still candidate until host CAS

  const s2 = makeState();
  assert.equal(disposeQuickslotLineage(s2).ok, true);
  const after = evaluateAutoPotion(s2, { currentHp: 10, maxHp: 100, nowMs: 0 });
  assert.equal(after.ok, false);
  assert.equal(after.reason, 'LINEAGE_DISPOSED');
  assert.equal(after.consumed, false);
});
