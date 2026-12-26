import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VERSION,
  createVillageExpansionState,
  stepVillageExpansion,
} from '../modules/ai_village_expansion_stages_v1.js';

// amountGold here is a host-ledger fixture value only; the module defines
// no canonical cost and records the issued amount as-is.
let seq = 0;
function receipt(kind, overrides = {}) {
  seq += 1;
  return { id: `rcpt-${seq}`, kind, ledgerId: 'host-ledger-1', amountGold: 100, ...overrides };
}
function restore(state, itemId, rcpt = receipt(`restore:${itemId}`)) {
  return stepVillageExpansion(state, { action: 'restore', itemId, hostReceipt: rcpt });
}
function upgrade(state, kind, extra = {}) {
  return stepVillageExpansion(state, { action: 'upgrade_tier', hostReceipt: receipt(kind), ...extra });
}
function stateWith(restored, tierIndex, tierId, fenceRadius, receipts = []) {
  return { restored, tierIndex, tierId, fenceRadius, receipts };
}

test('v1.1.0: restores 5 features and evolves fence radius through 4 tiers, recording receipts', () => {
  assert.equal(VERSION, '1.1.0');
  let s = createVillageExpansionState().state;
  assert.deepEqual(s.receipts, []);
  s = restore(s, 'well').state;
  s = restore(s, 'hearth').state;
  assert.equal(upgrade(s, 'upgrade:reinforced_outpost').reason, 'RESTORATION_INCOMPLETE');
  s = restore(s, 'inn').state;
  s = upgrade(s, 'upgrade:reinforced_outpost').state;
  assert.equal(s.tierId, 'reinforced_outpost');
  assert.equal(s.fenceRadius, 24);
  s = restore(s, 'palisade_watchtower').state;
  s = restore(s, 'campfire').state;
  s = upgrade(s, 'upgrade:stone_wall').state;
  assert.equal(s.tierId, 'stone_wall');
  // A bare citadelCharter boolean, and a generic upgrade receipt, are not enough.
  assert.equal(
    stepVillageExpansion(s, { action: 'upgrade_tier', citadelCharter: true }).ok,
    false,
  );
  assert.equal(
    upgrade(s, 'upgrade:grand_citadel', { citadelCharter: true }).reason,
    'CITADEL_CHARTER_REQUIRED',
  );
  const charter = receipt('citadel_charter', { amountGold: 0 });
  s = stepVillageExpansion(s, { action: 'upgrade_tier', hostReceipt: charter }).state;
  assert.equal(s.tierId, 'grand_citadel');
  assert.equal(s.fenceRadius, 42);
  // 5 restores + 3 upgrades, each recorded exactly as issued.
  assert.equal(s.receipts.length, 8);
  assert.deepEqual(s.receipts[7], charter);
  assert.equal(new Set(s.receipts.map((r) => r.id)).size, 8);
  assert.equal(upgrade(s, 'citadel_charter').reason, 'ALREADY_MAX_TIER');
});

test('DOT counterexample: duplicate restored entries cannot upgrade', () => {
  const dup = stateWith(['well', 'well', 'well'], 0, 'palisade', 18);
  const res = upgrade(dup, 'upgrade:reinforced_outpost');
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'INVALID_STATE');
  assert.equal(restore(dup, 'inn').ok, false);
});

test('DOT counterexample: tierIndex=-5 fails closed without throwing', () => {
  for (const tierIndex of [-5, -1, 4, 1.5, NaN, '1', null]) {
    const bad = stateWith([], tierIndex, 'palisade', 18);
    let res;
    assert.doesNotThrow(() => { res = restore(bad, 'well'); });
    assert.equal(res.ok, false, `tierIndex=${String(tierIndex)}`);
    assert.equal(res.reason, 'INVALID_STATE');
  }
});

test('State validation: unknown restored item, tierId/fenceRadius mismatch, unmet current tier', () => {
  assert.equal(restore(stateWith(['well', 'dragon'], 0, 'palisade', 18), 'inn').reason, 'INVALID_STATE');
  assert.equal(restore(stateWith([], 0, 'stone_wall', 18), 'well').reason, 'INVALID_STATE');
  assert.equal(restore(stateWith([], 0, 'palisade', 42), 'well').reason, 'INVALID_STATE');
  // Current tier stone_wall requires 5 restored; only 3 present.
  const unmet = stateWith(['well', 'hearth', 'inn'], 2, 'stone_wall', 32);
  assert.equal(restore(unmet, 'campfire').reason, 'INVALID_STATE');
  assert.equal(upgrade(unmet, 'citadel_charter').reason, 'INVALID_STATE');
  // Missing receipts field (pre-v1.1.0 shape) fails closed.
  const legacy = { restored: [], tierIndex: 0, tierId: 'palisade', fenceRadius: 18 };
  assert.equal(restore(legacy, 'well').reason, 'INVALID_STATE');
  // Non-array restored / receipts, holes, duplicate receipt ids in state.
  assert.equal(restore(stateWith('well', 0, 'palisade', 18), 'inn').reason, 'INVALID_STATE');
  const holey = stateWith([, 'well'], 0, 'palisade', 18); // eslint-disable-line no-sparse-arrays
  assert.equal(restore(holey, 'inn').reason, 'INVALID_STATE');
  const dupReceipts = stateWith([], 0, 'palisade', 18, [receipt('restore:well', { id: 'x' }), receipt('restore:inn', { id: 'x' })]);
  assert.equal(restore(dupReceipts, 'well').reason, 'INVALID_STATE');
});

test('State descriptor snapshot: getters and throwing Proxies fail closed', () => {
  const s = createVillageExpansionState().state;
  const getterState = { ...s };
  Object.defineProperty(getterState, 'tierIndex', { get() { throw new Error('boom'); } });
  assert.equal(restore(getterState, 'well').ok, false);
  const getterRestored = stateWith([], 0, 'palisade', 18);
  const arr = [];
  Object.defineProperty(arr, '0', { get() { throw new Error('boom'); }, enumerable: true });
  Object.defineProperty(arr, 'length', { value: 1 });
  getterRestored.restored = arr;
  assert.equal(restore(getterRestored, 'well').ok, false);
  const proxyState = new Proxy({ ...s }, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(restore(proxyState, 'well').ok, false);
  const proxyRestored = stateWith(new Proxy([], { getOwnPropertyDescriptor() { throw new Error('trap'); } }), 0, 'palisade', 18);
  assert.equal(restore(proxyRestored, 'well').ok, false);
});

test('hostReceipt is required, kind must match the target, fields must be valid', () => {
  const s = createVillageExpansionState().state;
  assert.equal(stepVillageExpansion(s, { action: 'restore', itemId: 'well' }).reason, 'HOST_RECEIPT_REQUIRED');
  assert.equal(restore(s, 'well', receipt('restore:inn')).reason, 'RECEIPT_KIND_MISMATCH');
  assert.equal(restore(s, 'well', receipt('upgrade:reinforced_outpost')).reason, 'RECEIPT_KIND_MISMATCH');
  for (const bad of [
    receipt('restore:well', { id: '' }),
    receipt('restore:well', { id: 7 }),
    receipt('restore:well', { ledgerId: '' }),
    receipt('restore:well', { ledgerId: undefined }),
    receipt('restore:well', { amountGold: -1 }),
    receipt('restore:well', { amountGold: NaN }),
    receipt('restore:well', { amountGold: Infinity }),
    receipt('restore:well', { amountGold: '100' }),
    null,
    'rcpt',
  ]) {
    assert.equal(restore(s, 'well', bad).reason, 'HOST_RECEIPT_INVALID');
  }
  // amountGold 0 is a valid host-issued figure and is recorded as issued.
  const free = receipt('restore:well', { amountGold: 0 });
  const res = restore(s, 'well', free);
  assert.equal(res.ok, true);
  assert.deepEqual(res.state.receipts, [free]);
  // Upgrade receipts are likewise required and kind-matched.
  let s3 = s;
  for (const item of ['well', 'hearth', 'inn']) s3 = restore(s3, item).state;
  assert.equal(stepVillageExpansion(s3, { action: 'upgrade_tier' }).reason, 'HOST_RECEIPT_REQUIRED');
  assert.equal(upgrade(s3, 'upgrade:stone_wall').reason, 'RECEIPT_KIND_MISMATCH');
  assert.equal(upgrade(s3, 'restore:well').reason, 'RECEIPT_KIND_MISMATCH');
});

test('Receipt id reuse is rejected across restore and upgrade', () => {
  let s = createVillageExpansionState().state;
  const first = receipt('restore:well');
  s = restore(s, 'well', first).state;
  assert.equal(restore(s, 'hearth', receipt('restore:hearth', { id: first.id })).reason, 'RECEIPT_ID_DUPLICATE');
  s = restore(s, 'hearth').state;
  s = restore(s, 'inn').state;
  assert.equal(
    upgrade(s, 'upgrade:reinforced_outpost').ok,
    true,
  );
  const reused = stepVillageExpansion(s, {
    action: 'upgrade_tier',
    hostReceipt: receipt('upgrade:reinforced_outpost', { id: first.id }),
  });
  assert.equal(reused.reason, 'RECEIPT_ID_DUPLICATE');
});

test('Fails closed on getter and throwing Proxy inputs, including hostReceipt', () => {
  const s = createVillageExpansionState().state;
  const bad = {};
  Object.defineProperty(bad, 'action', { get() { throw new Error('boom'); } });
  assert.equal(stepVillageExpansion(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepVillageExpansion(s, proxy).ok, false);
  const getterReceipt = receipt('restore:well');
  Object.defineProperty(getterReceipt, 'amountGold', { get() { throw new Error('boom'); } });
  assert.equal(restore(s, 'well', getterReceipt).ok, false);
  const proxyReceipt = new Proxy(receipt('restore:well'), {
    getOwnPropertyDescriptor() { throw new Error('trap'); },
  });
  assert.equal(restore(s, 'well', proxyReceipt).ok, false);
  // Input state is never mutated by a step.
  const before = JSON.stringify(s);
  restore(s, 'well');
  assert.equal(JSON.stringify(s), before);
});
