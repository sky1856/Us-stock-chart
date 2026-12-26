// ai_village_expansion_stages_v1 — v1.2.0
//
// v1.2.0 (닷 반례 보완):
// - 위조 state 차단: restored/tierIndex는 receipts와 1:1로 묶인다.
//   복원 항목마다 restore:<item> receipt 정확히 1개, 도달한 단계마다
//   upgrade:<tier>/citadel_charter receipt 정확히 1개가 있어야 하며,
//   여분 receipt는 허용되지 않는다. receipts=[]인 채 restored만 채우거나
//   charter 하나로 tier3에 도달하는 위조는 INVALID_STATE로 거부된다.
// - 순서 검증: receipt 열을 처음부터 재생(replay)해 각 upgrade 시점에
//   요구 복원 수가 이미 충족됐는지, 복원 순서가 restored 배열과 같은지
//   확인한다.
// - 권위·revision 검증: 모든 receipt는 state의 accountId/ledgerId와
//   일치해야 하고, receipt.revision은 1..N 순서로 state.revision
//   (= receipts.length)과 이어져야 한다. 다른 계정/원장의 receipt를
//   섞거나 저장 revision을 건너뛰는 위조는 거부된다. 신규 receipt도
//   revision === state.revision + 1 이어야 한다.
// - revoked Proxy 등 외부 입력 예외는 try 경계에서 fail-closed
//   { ok:false }로 변환한다.

export const MODULE_ID = 'ai_village_expansion_stages_v1';
export const VERSION = '1.2.0';

export const RESTORATION_ITEMS = Object.freeze(['well', 'hearth', 'inn', 'palisade_watchtower', 'campfire']);

export const EXPANSION_TIERS = Object.freeze([
  Object.freeze({ id: 'palisade', labelKo: '목책', radius: 18, requiredRestored: 0 }),
  Object.freeze({ id: 'reinforced_outpost', labelKo: '보강 주둔지', radius: 24, requiredRestored: 3 }),
  Object.freeze({ id: 'stone_wall', labelKo: '석조 성벽', radius: 32, requiredRestored: 5 }),
  Object.freeze({ id: 'grand_citadel', labelKo: '대성채', radius: 42, requiredRestored: 5 }),
]);

// Receipt kinds the host ledger must issue for each progression step.
// This module defines no canonical gold cost: amountGold is recorded
// exactly as the host ledger issued it and is never priced here.
export const CITADEL_CHARTER_KIND = 'citadel_charter';
export function restoreReceiptKind(itemId) {
  return typeof itemId === 'string' && itemId.length > 0 ? `restore:${itemId}` : null;
}
export function upgradeReceiptKind(tierId) {
  if (typeof tierId !== 'string' || tierId.length === 0) return null;
  return tierId === 'grand_citadel' ? CITADEL_CHARTER_KIND : `upgrade:${tierId}`;
}

const STATE_KEYS = Object.freeze([
  'restored', 'tierIndex', 'tierId', 'fenceRadius', 'receipts',
  'revision', 'accountId', 'ledgerId',
]);
const RECEIPT_KEYS = Object.freeze([
  'id', 'kind', 'ledgerId', 'amountGold', 'accountId', 'revision',
]);

// Array.isArray throws on a revoked Proxy; never call it unguarded on
// external input.
function safeIsArray(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function readOwnValue(obj, key) {
  if (obj === null || typeof obj !== 'object') return { ok: false, reason: 'INVALID_OBJECT' };
  let desc;
  try {
    desc = Object.getOwnPropertyDescriptor(obj, key);
  } catch {
    return { ok: false, reason: 'PROXY_TRAP_ERROR' };
  }
  if (!desc) return { ok: true, exists: false, value: undefined };
  if (typeof desc.get === 'function' || typeof desc.set === 'function') {
    return { ok: false, reason: 'ACCESSOR_FORBIDDEN' };
  }
  return { ok: true, exists: true, value: desc.value };
}

function isPlainRecord(value) {
  return value !== null && typeof value === 'object' && !safeIsArray(value);
}

// Exact own-key set check. Symbol keys, extra fields and throwing Proxy
// traps all fail closed.
function hasExactKeys(obj, keys) {
  let ownKeys;
  try {
    ownKeys = Reflect.ownKeys(obj);
  } catch {
    return false;
  }
  if (ownKeys.length !== keys.length) return false;
  for (let i = 0; i < ownKeys.length; i += 1) {
    if (typeof ownKeys[i] !== 'string' || keys.indexOf(ownKeys[i]) === -1) return false;
  }
  return true;
}

// Descriptor snapshot of the named own data properties. Getters and
// throwing Proxy traps fail closed; no property is ever read directly.
function snapshotRecord(obj, keys) {
  if (!isPlainRecord(obj)) return { ok: false };
  const values = {};
  for (let i = 0; i < keys.length; i += 1) {
    const r = readOwnValue(obj, keys[i]);
    if (!r.ok) return { ok: false };
    values[keys[i]] = r;
  }
  return { ok: true, values };
}

// Descriptor snapshot of an array's elements. Holes, accessors and
// throwing Proxy traps fail closed.
function snapshotArray(arr) {
  if (!safeIsArray(arr)) return { ok: false };
  const rLen = readOwnValue(arr, 'length');
  if (!rLen.ok || !rLen.exists || !Number.isInteger(rLen.value) || rLen.value < 0) {
    return { ok: false };
  }
  const values = [];
  for (let i = 0; i < rLen.value; i += 1) {
    const r = readOwnValue(arr, String(i));
    if (!r.ok || !r.exists) return { ok: false };
    values.push(r.value);
  }
  return { ok: true, values };
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

// Validates receipt fields from a descriptor snapshot. Returns a plain
// copy to record, or null. amountGold is the host ledger's figure,
// recorded as issued (>= 0); this module invents no canonical cost.
// accountId/ledgerId bind the receipt to one account and one host
// ledger; revision is the save revision the receipt produces.
function receiptFromSnapshot(snap) {
  if (!snap.ok) return null;
  const { id, kind, ledgerId, amountGold, accountId, revision } = snap.values;
  if (!id.exists || !kind.exists || !ledgerId.exists || !amountGold.exists
      || !accountId.exists || !revision.exists) return null;
  if (!isNonEmptyString(id.value) || !isNonEmptyString(kind.value)
      || !isNonEmptyString(ledgerId.value) || !isNonEmptyString(accountId.value)) {
    return null;
  }
  if (typeof amountGold.value !== 'number' || !Number.isFinite(amountGold.value) || amountGold.value < 0) {
    return null;
  }
  if (!Number.isInteger(revision.value) || revision.value < 1) return null;
  return {
    id: id.value,
    kind: kind.value,
    ledgerId: ledgerId.value,
    amountGold: amountGold.value === 0 ? 0 : amountGold.value,
    accountId: accountId.value,
    revision: revision.value,
  };
}

function snapshotReceipt(receipt) {
  if (!isPlainRecord(receipt) || !hasExactKeys(receipt, RECEIPT_KEYS)) return null;
  return receiptFromSnapshot(snapshotRecord(receipt, RECEIPT_KEYS));
}

// Full state validation from descriptor snapshots only. Beyond structural
// consistency (duplicate/unknown restored items, tierIndex integer 0..3,
// tierId/fenceRadius match), the recorded receipts must prove the state:
// exactly one restore receipt per restored item and one upgrade receipt
// per tier reached, replayed in an order where every upgrade's restored
// requirement was already met, all bound to the state's accountId and
// ledgerId with revisions 1..N ending at state.revision. A forged
// restored/tierIndex without its receipts fails closed.
function validateState(state) {
  if (!isPlainRecord(state) || !hasExactKeys(state, STATE_KEYS)) return null;
  const snap = snapshotRecord(state, STATE_KEYS);
  if (!snap.ok) return null;
  const {
    restored, tierIndex, tierId, fenceRadius, receipts, revision, accountId, ledgerId,
  } = snap.values;
  if (!restored.exists || !tierIndex.exists || !tierId.exists || !fenceRadius.exists
      || !receipts.exists || !revision.exists || !accountId.exists || !ledgerId.exists) {
    return null;
  }
  if (!Number.isInteger(tierIndex.value) || tierIndex.value < 0 || tierIndex.value >= EXPANSION_TIERS.length) {
    return null;
  }
  const tier = EXPANSION_TIERS[tierIndex.value];
  if (tierId.value !== tier.id || fenceRadius.value !== tier.radius) return null;
  if (!Number.isInteger(revision.value) || revision.value < 0) return null;
  const stateAccountId = accountId.value;
  const stateLedgerId = ledgerId.value;
  if (stateAccountId !== null && !isNonEmptyString(stateAccountId)) return null;
  if (stateLedgerId !== null && !isNonEmptyString(stateLedgerId)) return null;

  const restoredSnap = snapshotArray(restored.value);
  if (!restoredSnap.ok) return null;
  const seenItems = new Set();
  for (let i = 0; i < restoredSnap.values.length; i += 1) {
    const item = restoredSnap.values[i];
    if (typeof item !== 'string' || RESTORATION_ITEMS.indexOf(item) === -1 || seenItems.has(item)) {
      return null;
    }
    seenItems.add(item);
  }
  if (restoredSnap.values.length < tier.requiredRestored) return null;

  const receiptsSnap = snapshotArray(receipts.value);
  if (!receiptsSnap.ok) return null;
  // Save revision is exactly the number of recorded progression receipts.
  if (revision.value !== receiptsSnap.values.length) return null;
  // Once progression exists, the state must name its account and ledger.
  if (receiptsSnap.values.length > 0
      && (!isNonEmptyString(stateAccountId) || !isNonEmptyString(stateLedgerId))) {
    return null;
  }
  const recordedReceipts = [];
  const seenReceiptIds = new Set();
  for (let i = 0; i < receiptsSnap.values.length; i += 1) {
    const receipt = snapshotReceipt(receiptsSnap.values[i]);
    if (!receipt || seenReceiptIds.has(receipt.id)) return null;
    if (receipt.accountId !== stateAccountId || receipt.ledgerId !== stateLedgerId) return null;
    if (receipt.revision !== i + 1) return null;
    seenReceiptIds.add(receipt.id);
    recordedReceipts.push(receipt);
  }

  // Replay the receipt sequence: restores must appear in restored-array
  // order, upgrades must target the next tier with its restored
  // requirement already met, and the replay must land exactly on the
  // claimed restored set and tier. This enforces the 1:1 binding and
  // rejects extra, missing, or out-of-order receipts.
  let restoredSoFar = 0;
  let tierSoFar = 0;
  for (let i = 0; i < recordedReceipts.length; i += 1) {
    const kind = recordedReceipts[i].kind;
    if (restoredSoFar < restoredSnap.values.length
        && kind === restoreReceiptKind(restoredSnap.values[restoredSoFar])) {
      restoredSoFar += 1;
    } else if (tierSoFar < EXPANSION_TIERS.length - 1
        && kind === upgradeReceiptKind(EXPANSION_TIERS[tierSoFar + 1].id)
        && restoredSoFar >= EXPANSION_TIERS[tierSoFar + 1].requiredRestored) {
      tierSoFar += 1;
    } else {
      return null;
    }
  }
  if (restoredSoFar !== restoredSnap.values.length || tierSoFar !== tierIndex.value) {
    return null;
  }

  return {
    restored: restoredSnap.values.slice(),
    tierIndex: tierIndex.value,
    receipts: recordedReceipts,
    receiptIds: seenReceiptIds,
    revision: revision.value,
    accountId: stateAccountId,
    ledgerId: stateLedgerId,
  };
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
  return value;
}

function fail(reason) {
  return deepFreeze({ ok: false, reason });
}

function createVillageExpansionStateImpl(options) {
  let accountId = null;
  let ledgerId = null;
  if (options !== undefined) {
    const snap = snapshotRecord(options, ['accountId', 'ledgerId']);
    if (!snap.ok) return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
    if (snap.values.accountId.exists && snap.values.accountId.value !== null) {
      if (!isNonEmptyString(snap.values.accountId.value)) return fail('INVALID_ACCOUNT_ID');
      accountId = snap.values.accountId.value;
    }
    if (snap.values.ledgerId.exists && snap.values.ledgerId.value !== null) {
      if (!isNonEmptyString(snap.values.ledgerId.value)) return fail('INVALID_LEDGER_ID');
      ledgerId = snap.values.ledgerId.value;
    }
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      restored: [],
      tierIndex: 0,
      tierId: EXPANSION_TIERS[0].id,
      fenceRadius: EXPANSION_TIERS[0].radius,
      receipts: [],
      revision: 0,
      accountId,
      ledgerId,
    },
  });
}

function stepVillageExpansionImpl(state, input) {
  const current = validateState(state);
  if (!current) return fail('INVALID_STATE');

  const inputSnap = snapshotRecord(input, ['action', 'itemId', 'citadelCharter', 'hostReceipt']);
  if (!inputSnap.ok) return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  const action = inputSnap.values.action.exists ? inputSnap.values.action.value : undefined;
  const itemId = inputSnap.values.itemId.exists ? inputSnap.values.itemId.value : undefined;
  // citadelCharter is snapshotted (getter/Proxy fails closed) but a bare
  // boolean never authorizes grand_citadel; only a host receipt with
  // kind 'citadel_charter' does.
  const hostReceiptField = inputSnap.values.hostReceipt;

  // Resolves the required host receipt for a step, or a failure reason.
  // The receipt must match the step kind, be fresh, belong to the state's
  // account and ledger (or establish them on the first step), and carry
  // exactly the next save revision.
  function requireReceipt(expectedKind, mismatchReason) {
    if (!hostReceiptField.exists) return { reason: 'HOST_RECEIPT_REQUIRED' };
    const receipt = snapshotReceipt(hostReceiptField.value);
    if (!receipt) return { reason: 'HOST_RECEIPT_INVALID' };
    if (receipt.kind !== expectedKind) return { reason: mismatchReason };
    if (current.receiptIds.has(receipt.id)) return { reason: 'RECEIPT_ID_DUPLICATE' };
    if (current.accountId !== null && receipt.accountId !== current.accountId) {
      return { reason: 'RECEIPT_ACCOUNT_MISMATCH' };
    }
    if (current.ledgerId !== null && receipt.ledgerId !== current.ledgerId) {
      return { reason: 'RECEIPT_LEDGER_MISMATCH' };
    }
    if (receipt.revision !== current.revision + 1) {
      return { reason: 'RECEIPT_REVISION_MISMATCH' };
    }
    return { receipt };
  }

  const restored = current.restored.slice();
  const receipts = current.receipts.slice();
  let tierIndex = current.tierIndex;
  let accountId = current.accountId;
  let ledgerId = current.ledgerId;
  const events = [];

  function applyReceipt(receipt) {
    receipts.push(receipt);
    if (accountId === null) accountId = receipt.accountId;
    if (ledgerId === null) ledgerId = receipt.ledgerId;
  }

  if (action === 'restore') {
    if (typeof itemId !== 'string' || RESTORATION_ITEMS.indexOf(itemId) === -1) {
      return fail('UNKNOWN_RESTORATION_ITEM');
    }
    if (restored.indexOf(itemId) !== -1) return fail('ALREADY_RESTORED');
    const r = requireReceipt(restoreReceiptKind(itemId), 'RECEIPT_KIND_MISMATCH');
    if (!r.receipt) return fail(r.reason);
    applyReceipt(r.receipt);
    restored.push(itemId);
    events.push(`RESTORED:${itemId}`);
  } else if (action === 'upgrade_tier') {
    if (tierIndex >= EXPANSION_TIERS.length - 1) return fail('ALREADY_MAX_TIER');
    const nextTier = EXPANSION_TIERS[tierIndex + 1];
    if (restored.length < nextTier.requiredRestored) return fail('RESTORATION_INCOMPLETE');
    const mismatchReason = nextTier.id === 'grand_citadel' ? 'CITADEL_CHARTER_REQUIRED' : 'RECEIPT_KIND_MISMATCH';
    const r = requireReceipt(upgradeReceiptKind(nextTier.id), mismatchReason);
    if (!r.receipt) return fail(r.reason);
    applyReceipt(r.receipt);
    tierIndex += 1;
    events.push(`TIER_UP:${nextTier.id}`);
  } else {
    return fail('INVALID_ACTION');
  }

  const tier = EXPANSION_TIERS[tierIndex];
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    state: {
      restored,
      tierIndex,
      tierId: tier.id,
      fenceRadius: tier.radius,
      receipts,
      revision: current.revision + 1,
      accountId,
      ledgerId,
    },
  });
}

// Try boundary: hostile input (revoked Proxy, throwing traps) fails
// closed instead of propagating an exception to the host.
export function createVillageExpansionState(options) {
  try {
    return createVillageExpansionStateImpl(options);
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}

export function stepVillageExpansion(state, input) {
  try {
    return stepVillageExpansionImpl(state, input);
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}
