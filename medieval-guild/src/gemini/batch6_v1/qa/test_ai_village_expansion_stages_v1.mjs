import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VERSION,
  createVillageExpansionState,
  stepVillageExpansion,
} from '../modules/ai_village_expansion_stages_v1.js';

// amountGold here is a host-ledger fixture value only; the module defines
// no canonical cost and records the issued amount as-is. Receipts bind to
// account-1 / host-ledger-1 and carry the next save revision; the helpers
// fill revision from the state unless a test overrides it explicitly.
let seq = 0;
function receipt(kind, overrides = {}) {
  seq += 1;
  return {
    id: `rcpt-${seq}`, kind, ledgerId: 'host-ledger-1', amountGold: 100,
    accountId: 'account-1', revision: 1, ...overrides,
  };
}
function bindRevision(state, rcpt) {
  if (!rcpt || typeof rcpt !== 'object') return rcpt;
  // Pass getter/Proxy receipts through untouched: the module must be the
  // one to reject them, and spreading here would invoke the trap.
  let descs;
  try {
    descs = Object.getOwnPropertyDescriptors(rcpt);
  } catch {
    return rcpt;
  }
  for (const desc of Object.values(descs)) {
    if (typeof desc.get === 'function' || typeof desc.set === 'function') return rcpt;
  }
  const { __keepRevision, ...rest } = rcpt;
  return __keepRevision ? rest : { ...rest, revision: (state.revision ?? 0) + 1 };
}
function restore(state, itemId, rcpt) {
  const r = rcpt === undefined ? receipt(`restore:${itemId}`) : rcpt;
  return stepVillageExpansion(state, {
    action: 'restore', itemId, hostReceipt: bindRevision(state, r),
  });
}
function upgrade(state, kind, extra = {}) {
  const rcpt = extra.hostReceipt === undefined ? receipt(kind) : extra.hostReceipt;
  return stepVillageExpansion(state, {
    action: 'upgrade_tier', ...extra, hostReceipt: bindRevision(state, rcpt),
  });
}
function stateWith(restored, tierIndex, tierId, fenceRadius, receipts = [], extra = {}) {
  let count = 0;
  try { count = receipts.length; } catch { count = 0; }
  return {
    restored, tierIndex, tierId, fenceRadius, receipts,
    revision: count,
    accountId: count > 0 ? 'account-1' : null,
    ledgerId: count > 0 ? 'host-ledger-1' : null,
    ...extra,
  };
}
function revokedProxy() {
  const p = Proxy.revocable({}, {});
  p.revoke();
  return p.proxy;
}

test('v1.2.0: restores 5 features and evolves fence radius through 4 tiers, recording receipts', () => {
  assert.equal(VERSION, '1.2.0');
  let s = createVillageExpansionState().state;
  assert.deepEqual(s.receipts, []);
  assert.equal(s.revision, 0);
  assert.equal(s.accountId, null);
  assert.equal(s.ledgerId, null);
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
  const charter = { ...receipt('citadel_charter', { amountGold: 0 }), revision: s.revision + 1 };
  s = stepVillageExpansion(s, { action: 'upgrade_tier', hostReceipt: charter }).state;
  assert.equal(s.tierId, 'grand_citadel');
  assert.equal(s.fenceRadius, 42);
  // 5 restores + 3 upgrades, each recorded exactly as issued.
  assert.equal(s.receipts.length, 8);
  assert.equal(s.revision, 8);
  assert.equal(s.accountId, 'account-1');
  assert.equal(s.ledgerId, 'host-ledger-1');
  assert.deepEqual(s.receipts.map((r) => r.revision), [1, 2, 3, 4, 5, 6, 7, 8]);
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
  // Missing receipts/revision fields (pre-v1.2.0 shape) fail closed.
  const legacy = { restored: [], tierIndex: 0, tierId: 'palisade', fenceRadius: 18 };
  assert.equal(restore(legacy, 'well').reason, 'INVALID_STATE');
  // Non-array restored / receipts, holes, duplicate receipt ids in state.
  assert.equal(restore(stateWith('well', 0, 'palisade', 18), 'inn').reason, 'INVALID_STATE');
  const holey = stateWith([, 'well'], 0, 'palisade', 18); // eslint-disable-line no-sparse-arrays
  assert.equal(restore(holey, 'inn').reason, 'INVALID_STATE');
  const dupReceipts = stateWith([], 0, 'palisade', 18, [
    receipt('restore:well', { id: 'x', revision: 1 }),
    receipt('restore:inn', { id: 'x', revision: 2 }),
  ]);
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
    receipt('restore:well', { accountId: '' }),
    receipt('restore:well', { accountId: undefined }),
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

test('닷 반례 v1.2.0: restored 위조 + 정상 upgrade receipt 하나로 tier 상승 불가 (1:1)', () => {
  // restored 3개, receipts=[] + 정상 upgrade receipt -> INVALID_STATE
  const forged1 = stateWith(['well', 'hearth', 'inn'], 0, 'palisade', 18, []);
  assert.equal(upgrade(forged1, 'upgrade:reinforced_outpost').reason, 'INVALID_STATE');
  assert.equal(restore(forged1, 'campfire').reason, 'INVALID_STATE');
  // tier2 + 복원 5개 위조, receipts=[] -> INVALID_STATE
  const forged2 = stateWith(
    ['well', 'hearth', 'inn', 'palisade_watchtower', 'campfire'], 2, 'stone_wall', 32, [],
  );
  assert.equal(upgrade(forged2, 'citadel_charter').reason, 'INVALID_STATE');
  // receipts=[]에서 charter 하나로 tier3 도달 불가
  const forged3 = stateWith(
    ['well', 'hearth', 'inn', 'palisade_watchtower', 'campfire'], 2, 'stone_wall', 32,
    [receipt('citadel_charter', { revision: 1 })],
  );
  assert.equal(upgrade(forged3, 'citadel_charter').reason, 'INVALID_STATE');
  // 복원 receipt는 있으나 upgrade receipt 없이 tier만 올린 위조
  let s = createVillageExpansionState().state;
  for (const item of ['well', 'hearth', 'inn']) s = restore(s, item).state;
  const tierForged = { ...s, tierIndex: 1, tierId: 'reinforced_outpost', fenceRadius: 24 };
  assert.equal(restore(tierForged, 'campfire').reason, 'INVALID_STATE');
  // 여분 receipt (복원에 대응하지 않음) 위조
  const extra = {
    ...s,
    receipts: [...s.receipts, receipt('restore:campfire', { revision: 4 })],
    revision: 4,
  };
  assert.equal(restore(extra, 'campfire').reason, 'INVALID_STATE');
  // 순서 위조: upgrade receipt가 복원 3개보다 먼저 기록됨
  const outOfOrder = stateWith(['well', 'hearth', 'inn'], 1, 'reinforced_outpost', 24, [
    receipt('restore:well', { revision: 1 }),
    receipt('upgrade:reinforced_outpost', { revision: 2 }),
    receipt('restore:hearth', { revision: 3 }),
    receipt('restore:inn', { revision: 4 }),
  ]);
  assert.equal(restore(outOfOrder, 'campfire').reason, 'INVALID_STATE');
  // 복원 순서와 restored 배열 순서 불일치
  const orderMismatch = stateWith(['hearth', 'well'], 0, 'palisade', 18, [
    receipt('restore:well', { revision: 1 }),
    receipt('restore:hearth', { revision: 2 }),
  ]);
  assert.equal(restore(orderMismatch, 'inn').reason, 'INVALID_STATE');
});

test('닷 반례 v1.2.0: 계정/원장 권위와 저장 revision 검증', () => {
  let s = createVillageExpansionState({ accountId: 'account-1', ledgerId: 'host-ledger-1' }).state;
  assert.equal(s.accountId, 'account-1');
  // 다른 계정/원장 receipt 거부, revision 건너뛰기 거부
  assert.equal(
    restore(s, 'well', receipt('restore:well', { accountId: 'account-2' })).reason,
    'RECEIPT_ACCOUNT_MISMATCH',
  );
  assert.equal(
    restore(s, 'well', receipt('restore:well', { ledgerId: 'other-ledger' })).reason,
    'RECEIPT_LEDGER_MISMATCH',
  );
  const skip = { ...receipt('restore:well'), revision: 5, __keepRevision: true };
  assert.equal(restore(s, 'well', skip).reason, 'RECEIPT_REVISION_MISMATCH');
  const replayRev = { ...receipt('restore:well'), revision: 0, __keepRevision: true };
  assert.equal(restore(s, 'well', replayRev).ok, false);
  s = restore(s, 'well').state;
  assert.equal(s.revision, 1);
  // 저장 revision 위조 (receipt 수와 불일치) / receipt revision 열 위조
  assert.equal(restore({ ...s, revision: 7 }, 'hearth').reason, 'INVALID_STATE');
  assert.equal(restore({ ...s, revision: 0 }, 'hearth').reason, 'INVALID_STATE');
  const badChain = {
    ...s,
    receipts: [{ ...s.receipts[0], revision: 3 }],
  };
  assert.equal(restore(badChain, 'hearth').reason, 'INVALID_STATE');
  // 다른 계정 receipt가 섞인 저장 상태 거부
  const mixed = {
    ...s,
    receipts: [{ ...s.receipts[0], accountId: 'account-2' }],
  };
  assert.equal(restore(mixed, 'hearth').reason, 'INVALID_STATE');
  const mixedLedger = {
    ...s,
    receipts: [{ ...s.receipts[0], ledgerId: 'other-ledger' }],
  };
  assert.equal(restore(mixedLedger, 'hearth').reason, 'INVALID_STATE');
  // 첫 receipt가 계정/원장을 확정하고 이후 receipt는 그에 묶인다
  let anon = createVillageExpansionState().state;
  anon = restore(anon, 'well').state;
  assert.equal(anon.accountId, 'account-1');
  assert.equal(anon.ledgerId, 'host-ledger-1');
  assert.equal(
    restore(anon, 'hearth', receipt('restore:hearth', { accountId: 'account-2' })).reason,
    'RECEIPT_ACCOUNT_MISMATCH',
  );
  // create 옵션 검증
  assert.equal(createVillageExpansionState({ accountId: '' }).ok, false);
  assert.equal(createVillageExpansionState({ ledgerId: 7 }).ok, false);
  assert.equal(createVillageExpansionState(revokedProxy()).ok, false);
});

test('닷 반례 v1.2.0: revoked Proxy 입력은 예외 전파 없이 fail-closed', () => {
  const s = createVillageExpansionState().state;
  const cases = [
    () => stepVillageExpansion(revokedProxy(), { action: 'restore', itemId: 'well' }),
    () => stepVillageExpansion(s, revokedProxy()),
    () => restore(s, 'well', revokedProxy()),
    () => stepVillageExpansion(
      stateWith(revokedProxy(), 0, 'palisade', 18, []),
      { action: 'restore', itemId: 'well', hostReceipt: receipt('restore:well') },
    ),
    () => stepVillageExpansion(
      stateWith([], 0, 'palisade', 18, revokedProxy()),
      { action: 'restore', itemId: 'well', hostReceipt: receipt('restore:well') },
    ),
  ];
  for (const run of cases) {
    let r;
    assert.doesNotThrow(() => { r = run(); });
    assert.equal(r.ok, false);
  }
});
