// Counterexample tests for ai_canal_trade_upgrade_v1.js v1.1.0 (DOT P0).
// Run: node --test qa/canal_counter.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MODULE_VERSION,
  MAX_GOLD_BALANCE,
  MAX_DISTANCE_M,
  MAX_TIMESTAMP_MS,
  createCanalState,
  upgradeCanalStage,
  refundLastCanalUpgrade,
  calculateCargoDispatch,
  issueCanalHostAuthority,
  disposeCanalLineage,
} from '../ai_canal_trade_upgrade_v1.js';

const clone = (v) => JSON.parse(JSON.stringify(v));

function legitUpgraded() {
  const init = createCanalState({
    gold: 8000, accountId: 'acct-1',
    materials: { timber: 250, stone: 200, iron: 100 },
  });
  assert.equal(init.ok, true);
  const u1 = upgradeCanalStage(init.state, 1, 'tx1');
  assert.equal(u1.ok, true);
  return { init, u1 };
}

function refundAuthority(state, overrides = {}) {
  const receipt = {
    receiptId: 'rcpt-1', accountId: 'acct-1', stateRevision: state.revision,
    txId: 'tx1', purpose: 'canal_upgrade', amountGold: 500,
    fromStage: 0, toStage: 1,
    costMaterials: { timber: 20, stone: 10 },
    status: 'committed', refunded: false,
    ...overrides.receipt,
  };
  const issued = issueCanalHostAuthority({
    accountId: 'acct-1', expectedRevision: state.revision, receipt,
    ...overrides.authority,
  });
  assert.equal(issued.ok, true, JSON.stringify(issued));
  return issued.authority;
}

test('version is 1.2.0 and existing QA flow still works (local preview lineage path)', () => {
  assert.equal(MODULE_VERSION, '1.2.0');
  const { u1 } = legitUpgraded();
  // v1.2.0: local mode is preview-only, never verified/applied.
  assert.equal(u1.verified, false);
  assert.equal(u1.applied, false);
  assert.equal(u1.previewOnly, true);
  assert.equal(u1.requiresHostCas, true);
  assert.equal(u1.state.gold, 7500);

  const dup = upgradeCanalStage(u1.state, 1, 'tx1');
  assert.equal(dup.idempotent, true);
  assert.equal(dup.applied, false);
  assert.equal(dup.state.gold, 7500);

  const ref = refundLastCanalUpgrade(u1.state, 'rf1');
  assert.equal(ref.ok, true);
  assert.equal(ref.verified, false);
  assert.equal(ref.applied, false);
  assert.equal(ref.previewOnly, true);
  assert.equal(ref.state.stage, 0);
  assert.equal(ref.state.gold, 8000);
  assert.equal(refundLastCanalUpgrade(ref.state, 'rf2').reason, 'NO_UPGRADE_TO_REFUND');
});

test('P0: forged lastUpgradeTx 1,000,000G / 999,999 materials cannot mint', () => {
  const forged = {
    specId: 'dark_salt_canal_trade_upgrade_v1', moduleVersion: '1.1.0',
    stage: 1, gold: 0, materials: {}, consumedTxIds: ['evil'], refundedTxIds: [],
    accountId: 'acct-1', revision: 1,
    lastUpgradeTx: {
      txId: 'evil', fromStage: 0, toStage: 1, costGold: 1_000_000,
      costMaterials: { timber: 999_999 },
    },
  };
  const r = refundLastCanalUpgrade(forged, 'rf-evil');
  assert.equal(r.ok, false);
  assert.equal(r.verified, false);
  assert.equal(r.applied, false);
  assert.equal(r.reason, 'STANDARD_COST_MISMATCH');
  assert.equal(r.state, undefined);

  // 999,999 gold variant, standard materials
  const forged2 = clone(forged);
  forged2.lastUpgradeTx.costGold = 999_999;
  forged2.lastUpgradeTx.costMaterials = { timber: 20, stone: 10 };
  const r2 = refundLastCanalUpgrade(forged2, 'rf-evil2');
  assert.equal(r2.ok, false);
  assert.equal(r2.verified, false);
  assert.equal(r2.applied, false);
});

test('P0: forged state with standard cost but no host authority is rejected', () => {
  const { u1 } = legitUpgraded();
  const rehydrated = clone(u1.state); // JSON round-trip loses registry membership
  const r = refundLastCanalUpgrade(rehydrated, 'rf1');
  assert.equal(r.ok, false);
  assert.equal(r.verified, false);
  assert.equal(r.applied, false);
  assert.equal(r.reason, 'HOST_AUTHORITY_REQUIRED');

  // Spread of an authentic state with a swapped lastUpgradeTx is also forged.
  const spread = { ...u1.state, gold: 0, lastUpgradeTx: { ...u1.state.lastUpgradeTx } };
  const r2 = refundLastCanalUpgrade(spread, 'rf1');
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'HOST_AUTHORITY_REQUIRED');
  assert.equal(r2.applied, false);

  // Forged rich state cannot upgrade either.
  const rich = {
    specId: 'dark_salt_canal_trade_upgrade_v1', moduleVersion: '1.1.0',
    stage: 0, gold: MAX_GOLD_BALANCE, materials: { timber: 999, stone: 999 },
    consumedTxIds: [], refundedTxIds: [], lastUpgradeTx: null,
    accountId: 'acct-1', revision: 0,
  };
  const up = upgradeCanalStage(rich, 1, 'tx-rich');
  assert.equal(up.ok, false);
  assert.equal(up.verified, false);
  assert.equal(up.applied, false);
  assert.equal(up.reason, 'HOST_AUTHORITY_REQUIRED');
});

test('P0: plain fabricated host authority (matching fields) is unverified', () => {
  const { u1 } = legitUpgraded();
  const rehydrated = clone(u1.state);
  const fakeAuthority = {
    accountId: 'acct-1', expectedRevision: rehydrated.revision,
    receipt: {
      receiptId: 'rcpt-1', accountId: 'acct-1', stateRevision: rehydrated.revision,
      txId: 'tx1', purpose: 'canal_upgrade', amountGold: 500,
      fromStage: 0, toStage: 1, costMaterials: { timber: 20, stone: 10 },
      status: 'committed', refunded: false,
    },
  };
  const r = refundLastCanalUpgrade(rehydrated, 'rf1', fakeAuthority);
  assert.equal(r.ok, false);
  assert.equal(r.verified, false);
  assert.equal(r.applied, false);
  assert.equal(r.reason, 'HOST_AUTHORITY_UNVERIFIED');
});

test('host path: issued authority yields CAS candidate only; replay cannot re-apply', () => {
  const { u1 } = legitUpgraded();
  const rehydrated = clone(u1.state);
  const authority = refundAuthority(rehydrated);

  const r = refundLastCanalUpgrade(rehydrated, 'rf1', authority);
  assert.equal(r.ok, true);
  assert.equal(r.verified, false); // CAS candidate only
  assert.equal(r.applied, false); // candidate until host CAS commits
  assert.equal(r.requiresHostCas, true);
  assert.equal(r.refundedGold, 500);
  assert.equal(r.state.gold, 8000);
  assert.equal(r.state.stage, 0);
  assert.deepEqual(
    {
      accountId: r.cas.accountId, expectedRevision: r.cas.expectedRevision,
      nextRevision: r.cas.nextRevision, originalTxId: r.cas.originalTxId,
      refundTxId: r.cas.refundTxId, purpose: r.cas.purpose, amountGold: r.cas.amountGold,
    },
    {
      accountId: 'acct-1', expectedRevision: rehydrated.revision,
      nextRevision: rehydrated.revision + 1, originalTxId: 'tx1',
      refundTxId: 'rf1', purpose: 'canal_refund', amountGold: 500,
    },
  );

  // Simulate the host atomic CAS store: commit once, replay must fail CAS.
  const store = { revision: rehydrated.revision, refundedReceipts: new Set(), gold: rehydrated.gold };
  const commit = (candidate) => {
    if (store.revision !== candidate.cas.expectedRevision) return false;
    if (store.refundedReceipts.has(candidate.cas.receiptId)) return false;
    store.refundedReceipts.add(candidate.cas.receiptId);
    store.revision = candidate.cas.nextRevision;
    store.gold = candidate.state.gold;
    return true;
  };
  assert.equal(commit(r), true);
  assert.equal(store.gold, 8000);

  const replay = refundLastCanalUpgrade(rehydrated, 'rf1', authority);
  assert.equal(replay.applied, false);
  assert.equal(commit(replay), false); // stale revision + receipt already refunded
  assert.equal(store.gold, 8000); // refunded exactly once
});

test('host upgrade path: authorized receipt yields CAS candidate, not applied', () => {
  const init = createCanalState({
    gold: 8000, accountId: 'acct-1', materials: { timber: 250, stone: 200 },
  });
  const rehydrated = clone(init.state);
  const issued = issueCanalHostAuthority({
    accountId: 'acct-1', expectedRevision: rehydrated.revision,
    receipt: {
      receiptId: 'rcpt-up-1', accountId: 'acct-1', stateRevision: rehydrated.revision,
      txId: 'tx1', purpose: 'canal_upgrade', amountGold: 500,
      fromStage: 0, toStage: 1, costMaterials: { timber: 20, stone: 10 },
      status: 'authorized', refunded: false,
    },
  });
  assert.equal(issued.ok, true);
  const r = upgradeCanalStage(rehydrated, 1, 'tx1', issued.authority);
  assert.equal(r.ok, true);
  assert.equal(r.verified, false); // CAS candidate only
  assert.equal(r.applied, false);
  assert.equal(r.requiresHostCas, true);
  assert.equal(r.cas.purpose, 'canal_upgrade');
  assert.equal(r.cas.amountGold, 500);
  assert.equal(r.state.gold, 7500);
  assert.equal(r.state.revision, rehydrated.revision + 1);
  // Candidate is not registry-authentic: refunding it without host authority fails.
  const sneak = refundLastCanalUpgrade(r.state, 'rf1');
  assert.equal(sneak.ok, false);
  assert.equal(sneak.reason, 'HOST_AUTHORITY_REQUIRED');
});

test('host receipt binding: account/revision/purpose/amount/materials/status mismatch rejected', () => {
  const { u1 } = legitUpgraded();
  const rehydrated = clone(u1.state);
  const cases = [
    [{ receipt: { amountGold: 999_999 } }, 'receipt.amountGold'],
    [{ receipt: { amountGold: 1_000_000 } }, 'receipt.amountGold'],
    [{ receipt: { purpose: 'canal_refund' } }, 'receipt.purpose'],
    [{ receipt: { purpose: 'shop_purchase' } }, 'receipt.purpose'],
    [{ receipt: { txId: 'tx-other' } }, 'receipt.txId'],
    [{ receipt: { accountId: 'acct-2' } }, 'receipt.accountId'],
    [{ receipt: { stateRevision: rehydrated.revision + 1 } }, 'receipt.stateRevision'],
    [{ receipt: { costMaterials: { timber: 999_999, stone: 10 } } }, 'receipt.costMaterials'],
    [{ receipt: { status: 'authorized' } }, 'receipt.status'],
    [{ receipt: { refunded: true } }, 'receipt.refunded'],
    [{ receipt: { fromStage: 1, toStage: 2 } }, 'receipt.fromStage'],
    [{ authority: { accountId: 'acct-2' } }, 'accountId'],
    [{ authority: { expectedRevision: rehydrated.revision + 1 } }, 'expectedRevision'],
  ];
  for (const [overrides, field] of cases) {
    const authority = refundAuthority(rehydrated, overrides);
    const r = refundLastCanalUpgrade(rehydrated, 'rf1', authority);
    assert.equal(r.ok, false, field);
    assert.equal(r.verified, false, field);
    assert.equal(r.applied, false, field);
    assert.equal(r.reason, 'HOST_RECEIPT_BINDING_MISMATCH', field);
    assert.equal(r.field, field);
  }
});

test('tx purpose/amount binding: same txId cannot be reused for another stage/purpose', () => {
  const { init, u1 } = legitUpgraded();
  // tx1 was stage 0->1 for 500G; reusing it for stage 2 (1800G) is a binding mismatch.
  const reuse = upgradeCanalStage(u1.state, 2, 'tx1');
  assert.equal(reuse.ok, false);
  assert.equal(reuse.reason, 'TX_BINDING_MISMATCH');
  assert.equal(reuse.applied, false);

  // refundTxId cannot be an existing upgrade txId.
  const badRefund = refundLastCanalUpgrade(u1.state, 'tx1');
  assert.equal(badRefund.ok, false);
  assert.equal(badRefund.reason, 'TX_ID_PURPOSE_CONFLICT');

  // A refund txId cannot later be used as an upgrade txId.
  const ref = refundLastCanalUpgrade(u1.state, 'rf1');
  assert.equal(ref.ok, true);
  const reuseRefund = upgradeCanalStage(ref.state, 1, 'rf1');
  assert.equal(reuseRefund.ok, false);
  assert.equal(reuseRefund.reason, 'TX_ID_PURPOSE_CONFLICT');
  assert.equal(init.state.gold, 8000);
});

test('balance/material/time bounds: unsafe values rejected, refund cannot overflow cap', () => {
  assert.equal(createCanalState({ gold: Number.MAX_SAFE_INTEGER }).ok, false);
  assert.equal(createCanalState({ gold: MAX_GOLD_BALANCE + 1 }).ok, false);
  assert.equal(createCanalState({ gold: Infinity }).ok, false);
  assert.equal(createCanalState({ gold: 1.5 }).ok, false);
  assert.equal(createCanalState({ materials: { timber: 999_999_999 } }).ok, false);
  assert.equal(createCanalState({ gold: MAX_GOLD_BALANCE }).ok, true);

  // Host-verified refund that would push gold over the cap is refused.
  const { u1 } = legitUpgraded();
  const rich = clone(u1.state);
  rich.gold = MAX_GOLD_BALANCE;
  const r = refundLastCanalUpgrade(rich, 'rf1', refundAuthority(rich));
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'BALANCE_LIMIT_EXCEEDED');
  assert.equal(r.applied, false);
});

test('cargo: distanceM=MAX_VALUE / Infinity ETA and unsafe fee/time blocked', () => {
  const base = { canalStage: 3, vesselId: 'carrack_22m', cargo: { spice: 20, salt: 10 } };
  for (const distanceM of [Number.MAX_VALUE, Infinity, NaN, -1, 0, MAX_DISTANCE_M + 1]) {
    const r = calculateCargoDispatch({ ...base, distanceM });
    assert.equal(r.ok, false, String(distanceM));
    assert.equal(r.travelTimeMs, undefined);
    assert.equal(r.freightFeeGold, undefined);
  }
  assert.equal(
    calculateCargoDispatch({ ...base, distanceM: Number.MAX_VALUE }).reason,
    'DISTANCE_LIMIT_EXCEEDED',
  );
  for (const departAtMs of [Number.MAX_SAFE_INTEGER, MAX_TIMESTAMP_MS + 1, Infinity, -1, 1.5]) {
    const r = calculateCargoDispatch({ ...base, distanceM: 1040, departAtMs });
    assert.equal(r.ok, false, String(departAtMs));
  }
  // Arrival beyond the time cap is refused even with a legal depart time.
  const late = calculateCargoDispatch({ ...base, distanceM: MAX_DISTANCE_M, departAtMs: MAX_TIMESTAMP_MS });
  assert.equal(late.ok, false);

  // Huge cargo qty cannot overflow value/weight math.
  const huge = calculateCargoDispatch({
    canalStage: 3, vesselId: 'carrack_22m',
    cargo: { spice: Number.MAX_SAFE_INTEGER }, distanceM: 100,
  });
  assert.equal(huge.ok, false);

  // Max legal distance still yields finite safe-integer ETA and fee.
  const maxOk = calculateCargoDispatch({ ...base, distanceM: MAX_DISTANCE_M, departAtMs: 1000 });
  assert.equal(maxOk.ok, true);
  assert.equal(Number.isSafeInteger(maxOk.travelTimeMs), true);
  assert.equal(Number.isSafeInteger(maxOk.freightFeeGold), true);
  assert.equal(Number.isSafeInteger(maxOk.arrivalAtMs), true);
  assert.equal(Number.isFinite(maxOk.travelTimeMs), true);

  // Existing QA dispatch numbers unchanged.
  const ok = calculateCargoDispatch({ ...base, distanceM: 1040, departAtMs: 1000 });
  assert.equal(ok.travelTimeMs, 200000);
  assert.equal(ok.arrivalAtMs, 201000);
  assert.equal(ok.cargoValueGold, 20 * 95 + 10 * 18);
});


// --- DOT 8090573428: local lineage branch -----------------------------------
test('DOT: same initial state cannot upgrade twice; same upgraded state cannot refund twice', () => {
  const init = createCanalState({
    gold: 5000, accountId: 'acct-dot', materials: { timber: 100, stone: 100 },
  });
  assert.equal(init.ok, true);
  assert.equal(init.applied, false);
  assert.equal(init.previewOnly, true);
  const s = init.state;

  const first = upgradeCanalStage(s, 1, 'tx1');
  assert.equal(first.ok, true);
  assert.equal(first.applied, false); // preview candidate, never applied
  assert.equal(first.verified, false);
  assert.equal(first.previewOnly, true);
  assert.equal(first.state.gold, 4500);

  // Exact duplicate from the stale snapshot: idempotent head, no deduction.
  const dup = upgradeCanalStage(s, 1, 'tx1');
  assert.equal(dup.ok, true);
  assert.equal(dup.idempotent, true);
  assert.equal(dup.applied, false);
  assert.equal(dup.state.gold, 4500);

  // Different tx from the same initial snapshot: stale branch.
  const branch = upgradeCanalStage(s, 1, 'tx2');
  assert.equal(branch.ok, false);
  assert.equal(branch.reason, 'STALE_STATE');
  assert.equal(branch.applied, false);

  const refund1 = refundLastCanalUpgrade(first.state, 'refund1');
  assert.equal(refund1.ok, true);
  assert.equal(refund1.applied, false);
  assert.equal(refund1.refundedGold, 500);
  assert.equal(refund1.state.gold, 5000);

  // Second refund under a different id from the same upgraded state: stale.
  const refund2 = refundLastCanalUpgrade(first.state, 'refund2');
  assert.equal(refund2.ok, false);
  assert.equal(refund2.reason, 'STALE_STATE');
  assert.equal(refund2.applied, false);

  // Exact refund duplicate: idempotent head state, no second 500G.
  const refundDup = refundLastCanalUpgrade(first.state, 'refund1');
  assert.equal(refundDup.ok, true);
  assert.equal(refundDup.idempotent, true);
  assert.equal(refundDup.applied, false);
  assert.equal(refundDup.state.gold, 5000);
});

test('DOT: disposeCanalLineage ends local lineage', () => {
  const init = createCanalState({ gold: 5000, materials: { timber: 100, stone: 100 } });
  assert.equal(disposeCanalLineage(init.state).ok, true);
  const r = upgradeCanalStage(init.state, 1, 'tx-after-dispose');
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'LINEAGE_DISPOSED');
  assert.equal(r.applied, false);
});
