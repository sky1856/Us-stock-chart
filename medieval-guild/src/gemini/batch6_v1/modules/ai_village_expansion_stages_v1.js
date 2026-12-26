export const MODULE_ID = 'ai_village_expansion_stages_v1';
export const VERSION = '1.1.0';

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
  return `restore:${itemId}`;
}
export function upgradeReceiptKind(tierId) {
  return tierId === 'grand_citadel' ? CITADEL_CHARTER_KIND : `upgrade:${tierId}`;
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
  if (value === null || typeof value !== 'object') return false;
  try {
    return !Array.isArray(value);
  } catch {
    return false;
  }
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
  let isArr;
  try {
    isArr = Array.isArray(arr);
  } catch {
    return { ok: false };
  }
  if (!isArr) return { ok: false };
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
function receiptFromSnapshot(snap) {
  if (!snap.ok) return null;
  const { id, kind, ledgerId, amountGold } = snap.values;
  if (!id.exists || !kind.exists || !ledgerId.exists || !amountGold.exists) return null;
  if (!isNonEmptyString(id.value) || !isNonEmptyString(kind.value) || !isNonEmptyString(ledgerId.value)) {
    return null;
  }
  if (typeof amountGold.value !== 'number' || !Number.isFinite(amountGold.value) || amountGold.value < 0) {
    return null;
  }
  return {
    id: id.value,
    kind: kind.value,
    ledgerId: ledgerId.value,
    amountGold: amountGold.value === 0 ? 0 : amountGold.value,
  };
}

function snapshotReceipt(receipt) {
  return receiptFromSnapshot(snapshotRecord(receipt, ['id', 'kind', 'ledgerId', 'amountGold']));
}

// Full state validation from descriptor snapshots only. Any structural
// inconsistency (duplicate/unknown restored items, tierIndex outside
// integer 0..3, tierId/fenceRadius mismatch, current tier's
// requiredRestored unmet, malformed or duplicate-id receipts) fails
// closed instead of throwing or progressing.
function validateState(state) {
  const snap = snapshotRecord(state, ['restored', 'tierIndex', 'tierId', 'fenceRadius', 'receipts']);
  if (!snap.ok) return null;
  const { restored, tierIndex, tierId, fenceRadius, receipts } = snap.values;
  if (!restored.exists || !tierIndex.exists || !tierId.exists || !fenceRadius.exists || !receipts.exists) {
    return null;
  }
  if (!Number.isInteger(tierIndex.value) || tierIndex.value < 0 || tierIndex.value >= EXPANSION_TIERS.length) {
    return null;
  }
  const tier = EXPANSION_TIERS[tierIndex.value];
  if (tierId.value !== tier.id || fenceRadius.value !== tier.radius) return null;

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
  const recordedReceipts = [];
  const seenReceiptIds = new Set();
  for (let i = 0; i < receiptsSnap.values.length; i += 1) {
    const receipt = snapshotReceipt(receiptsSnap.values[i]);
    if (!receipt || seenReceiptIds.has(receipt.id)) return null;
    seenReceiptIds.add(receipt.id);
    recordedReceipts.push(receipt);
  }

  return {
    restored: restoredSnap.values.slice(),
    tierIndex: tierIndex.value,
    receipts: recordedReceipts,
    receiptIds: seenReceiptIds,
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

export function createVillageExpansionState() {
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
    },
  });
}

export function stepVillageExpansion(state, input) {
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
  function requireReceipt(expectedKind, mismatchReason) {
    if (!hostReceiptField.exists) return { reason: 'HOST_RECEIPT_REQUIRED' };
    const receipt = snapshotReceipt(hostReceiptField.value);
    if (!receipt) return { reason: 'HOST_RECEIPT_INVALID' };
    if (receipt.kind !== expectedKind) return { reason: mismatchReason };
    if (current.receiptIds.has(receipt.id)) return { reason: 'RECEIPT_ID_DUPLICATE' };
    return { receipt };
  }

  const restored = current.restored.slice();
  const receipts = current.receipts.slice();
  let tierIndex = current.tierIndex;
  const events = [];

  if (action === 'restore') {
    if (typeof itemId !== 'string' || RESTORATION_ITEMS.indexOf(itemId) === -1) {
      return fail('UNKNOWN_RESTORATION_ITEM');
    }
    if (restored.indexOf(itemId) !== -1) return fail('ALREADY_RESTORED');
    const r = requireReceipt(restoreReceiptKind(itemId), 'RECEIPT_KIND_MISMATCH');
    if (!r.receipt) return fail(r.reason);
    receipts.push(r.receipt);
    restored.push(itemId);
    events.push(`RESTORED:${itemId}`);
  } else if (action === 'upgrade_tier') {
    if (tierIndex >= EXPANSION_TIERS.length - 1) return fail('ALREADY_MAX_TIER');
    const nextTier = EXPANSION_TIERS[tierIndex + 1];
    if (restored.length < nextTier.requiredRestored) return fail('RESTORATION_INCOMPLETE');
    const mismatchReason = nextTier.id === 'grand_citadel' ? 'CITADEL_CHARTER_REQUIRED' : 'RECEIPT_KIND_MISMATCH';
    const r = requireReceipt(upgradeReceiptKind(nextTier.id), mismatchReason);
    if (!r.receipt) return fail(r.reason);
    receipts.push(r.receipt);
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
    },
  });
}
