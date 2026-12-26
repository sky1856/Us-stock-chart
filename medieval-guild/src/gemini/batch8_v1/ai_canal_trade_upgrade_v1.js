/**
 * ai_canal_trade_upgrade_v1.js
 * Dark Salt Batch 8 — Act 2 canal auto-upgrade (0 -> 3 stages) with idempotent
 * anti-double-deduction & refund boundary, plus ship cargo dispatch pure calculations
 * (rowboat / barge 9.2m / ocean carrack 22m).
 *
 * v1.2.0 lineage / preview contract (DOT 8090573428):
 * - Local (module-issued) states form ONE lineage per created state: only
 *   the latest head snapshot may transition. Reusing the same initial
 *   state for a second upgrade, or the same upgraded state for a second
 *   refund under a different refundTxId, is rejected STALE_STATE; an exact
 *   duplicate tx/refund id returns the head state idempotently with
 *   applied:false. There is no local branching.
 * - Local results are preview-only candidates: verified:false,
 *   applied:false, previewOnly:true, requiresHostCas:true. Host-path
 *   results are likewise CAS candidates only (verified:false,
 *   applied:false). Nothing in this module is ever the persisted applied
 *   value; the host commits exactly once via its CAS + unique tx insert.
 * - disposeCanalLineage() removes a local lineage at lifecycle end;
 *   lineage registry is bounded (fail closed when full).
 *
 * v1.1.0 security contract (DOT P0):
 * - A state object fabricated as plain JSON (including a forged
 *   `lastUpgradeTx` claiming e.g. 1,000,000G / 999,999 materials) is never
 *   trusted. Refund amounts/materials must exactly equal the canonical stage
 *   cost in CANAL_STAGES; any other amount is rejected before authority checks.
 * - States issued by this module in-process are recognised via a WeakSet
 *   registry (unforgeable through JSON / object spread) and may transition
 *   locally as a preview candidate (see v1.2.0 above).
 * - A rehydrated/persisted state may only transition with a host authority
 *   object issued in-process by `issueCanalHostAuthority()`. The host MUST
 *   call that issuer only on the server, only after verifying in its own DB
 *   that the receipt exists, belongs to the account, is committed/authorized
 *   as appropriate, and has not been refunded/consumed. Never issue authority
 *   from client-supplied JSON without that DB check, and never expose the
 *   issuer to untrusted client code. A plain fabricated authority object is
 *   rejected (`HOST_AUTHORITY_UNVERIFIED`, verified/applied = false).
 * - Host-path results are candidates only: `verified: false, applied: false,
 *   requiresHostCas: true`, with a `cas` contract {accountId,
 *   expectedRevision, nextRevision, txId/originalTxId, refundTxId?, purpose,
 *   amountGold, receiptId}. The host must commit in ONE atomic transaction:
 *   check the stored canal-state revision still equals expectedRevision,
 *   check the receipt is still unrefunded/unconsumed, insert the tx/refund
 *   id as unique, mark the receipt refunded/consumed, and store the candidate
 *   state at nextRevision. If any check fails, discard the candidate. That
 *   CAS + unique-tx insert is what makes refund exactly-once across
 *   processes/replays; this pure module never claims `applied` for host path.
 * - Receipt binding: accountId, stateRevision, txId, purpose, amountGold,
 *   fromStage, toStage and costMaterials must all match the transition and
 *   the canonical cost. For an upgrade the receipt is `status: 'authorized'`
 *   bound to the pre-state revision; for a refund the receipt is the original
 *   upgrade receipt, `status: 'committed'`, `refunded: false`, bound to the
 *   revision of the state that contains `lastUpgradeTx`. The same txId can
 *   never be reused for a different purpose or amount.
 * - All money/material/time/distance values are finite, safe-integer (where
 *   integral) and bounded by the exported limits below. Overflow, Infinity
 *   ETA and unsafe fees are rejected, never returned.
 *
 * Pure ES module: 0 imports, 0 external deps, 0 external URLs, 0 Math.random.
 */

export const MODULE_VERSION = '1.2.0';
export const SPEC_ID = 'dark_salt_canal_trade_upgrade_v1';

export const MAX_GOLD_BALANCE = 100_000_000;
export const MAX_MATERIAL_QTY = 1_000_000;
export const MAX_REVISION = 1_000_000_000;
export const MAX_DISTANCE_M = 1_000_000;
export const MAX_TIMESTAMP_MS = 4_102_444_800_000; // 2100-01-01T00:00:00Z
export const MAX_TRAVEL_TIME_MS = 2_592_000_000; // 30 days
export const MAX_CARGO_QTY_PER_GOOD = 1_000_000;
export const MAX_FREIGHT_FEE_GOLD = 1_000_000;
export const MAX_CARGO_VALUE_GOLD = 1_000_000;

const MAX_ID_LENGTH = 128;
const MAX_MATERIAL_KEYS = 64;
const MAX_TX_IDS = 10_000;
const ACCEPTED_MODULE_VERSIONS = new Set(['1.0.0', '1.1.0', '1.2.0']);

const FORBIDDEN_KEYS = Object.freeze(new Set(['__proto__', 'constructor', 'prototype']));

const isPlainObject = (value) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const safeOwn = (obj, key) => {
  if (!isPlainObject(obj) || typeof key !== 'string' || FORBIDDEN_KEYS.has(key)) return undefined;
  const desc = Object.getOwnPropertyDescriptor(obj, key);
  if (!desc || 'get' in desc || 'set' in desc) return undefined;
  return desc.value;
};

const hasOnlyKeys = (obj, allowed) => {
  if (!isPlainObject(obj)) return false;
  return Object.keys(obj).every((key) => allowed.has(key));
};

const freezeDeep = (value) => {
  if (value === null || typeof value !== 'object') return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) freezeDeep(value[key]);
  return value;
};

const isValidId = (value) =>
  typeof value === 'string' &&
  value.length >= 1 &&
  value.length <= MAX_ID_LENGTH &&
  value.trim() !== '' &&
  !FORBIDDEN_KEYS.has(value) &&
  !/[\u0000-\u001f\u007f]/.test(value);

const isSafeIntBetween = (value, min, max) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;

// Unforgeable in-process registries. JSON clones / spreads are not members.
const authenticStates = new WeakSet();
const stateMeta = new WeakMap(); // state -> { ledger: Map<txId, entry>, lineageId }
const issuedHostAuthorities = new WeakSet();
// Single-head lineage per created local state (in-process CAS).
const MAX_LINEAGES = 100000;
const lineageHeads = new Map(); // lineageId -> { revision, fingerprint, state, ledger }
let lineageCounter = 0;

const fail = (reason, verified = false, extra = {}) =>
  freezeDeep({ ok: false, verified, applied: false, changed: false, reason, ...extra });

export const CANAL_STAGES = freezeDeep([
  { stage: 0, id: 'blocked', labelKo: '미개통 운하', costGold: 0, costMaterials: {}, unlockedVesselId: null },
  { stage: 1, id: 'shallow_channel', labelKo: '1단계: 수로 준설', costGold: 500, costMaterials: { timber: 20, stone: 10 }, unlockedVesselId: 'rowboat' },
  { stage: 2, id: 'barge_lock', labelKo: '2단계: 바지선 갑문', costGold: 1800, costMaterials: { timber: 60, stone: 45, iron: 20 }, unlockedVesselId: 'barge_9_2m' },
  { stage: 3, id: 'deep_port', labelKo: '3단계: 외해 항만 개통', costGold: 5200, costMaterials: { timber: 140, stone: 120, iron: 65 }, unlockedVesselId: 'carrack_22m' },
]);

export const VESSEL_SPECS = freezeDeep({
  rowboat: { id: 'rowboat', labelKo: '나룻배', lengthM: 4.5, maxCargoUnits: 12, speedMps: 2.8, baseFeeGold: 25, requiredStage: 1 },
  barge_9_2m: { id: 'barge_9_2m', labelKo: '바지선', lengthM: 9.2, maxCargoUnits: 48, speedMps: 3.6, baseFeeGold: 70, requiredStage: 2 },
  carrack_22m: { id: 'carrack_22m', labelKo: '외해 캐랙', lengthM: 22.0, maxCargoUnits: 160, speedMps: 5.2, baseFeeGold: 210, requiredStage: 3 },
});

export const TRADE_GOODS = freezeDeep({
  salt: { id: 'salt', labelKo: '소금', unitWeight: 1, unitPriceGold: 18 },
  ore: { id: 'ore', labelKo: '철광석', unitWeight: 2, unitPriceGold: 42 },
  timber: { id: 'timber', labelKo: '목재', unitWeight: 2, unitPriceGold: 30 },
  spice: { id: 'spice', labelKo: '향신료', unitWeight: 1, unitPriceGold: 95 },
});

const exactMaterials = (actual, expected) => {
  if (!isPlainObject(actual)) return false;
  const actualKeys = Object.keys(actual);
  const expectedKeys = Object.keys(expected);
  if (actualKeys.length !== expectedKeys.length) return false;
  return expectedKeys.every((key) => safeOwn(actual, key) === expected[key]);
};

const readMaterials = (materials) => {
  if (!isPlainObject(materials)) return { ok: false, reason: 'INVALID_MATERIALS' };
  const keys = Object.keys(materials);
  if (keys.length > MAX_MATERIAL_KEYS) return { ok: false, reason: 'INVALID_MATERIALS' };
  const copy = {};
  for (const key of keys) {
    if (FORBIDDEN_KEYS.has(key) || key.length === 0 || key.length > 64) {
      return { ok: false, reason: 'FORBIDDEN_MATERIAL_KEY', key };
    }
    const value = safeOwn(materials, key);
    if (!isSafeIntBetween(value, 0, MAX_MATERIAL_QTY)) {
      return { ok: false, reason: 'INVALID_MATERIAL_QTY', key };
    }
    copy[key] = value;
  }
  return { ok: true, materials: copy };
};

const readTxIdArray = (value) => {
  if (!Array.isArray(value) || value.length > MAX_TX_IDS) return null;
  if (Object.keys(value).length !== value.length) return null; // holes / extra props
  const copy = [];
  const seen = new Set();
  for (let i = 0; i < value.length; i += 1) {
    const desc = Object.getOwnPropertyDescriptor(value, String(i));
    if (!desc || 'get' in desc || 'set' in desc || !isValidId(desc.value) || seen.has(desc.value)) return null;
    seen.add(desc.value);
    copy.push(desc.value);
  }
  return copy;
};

const STATE_KEYS = new Set([
  'specId', 'moduleVersion', 'stage', 'gold', 'materials',
  'consumedTxIds', 'refundedTxIds', 'lastUpgradeTx', 'accountId', 'revision',
]);
const LAST_TX_KEYS = new Set(['txId', 'fromStage', 'toStage', 'costGold', 'costMaterials']);

/**
 * Validates state schema + canonical-cost binding and returns a detached
 * snapshot. This alone does NOT authenticate the state; authority is checked
 * separately (registry or issued host authority).
 */
const readState = (state) => {
  if (!isPlainObject(state) || !hasOnlyKeys(state, STATE_KEYS)) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if (safeOwn(state, 'specId') !== SPEC_ID || !ACCEPTED_MODULE_VERSIONS.has(safeOwn(state, 'moduleVersion'))) {
    return { ok: false, reason: 'INVALID_STATE_SPEC' };
  }
  const stage = safeOwn(state, 'stage');
  if (!isSafeIntBetween(stage, 0, 3)) return { ok: false, reason: 'INVALID_STATE_STAGE' };
  const gold = safeOwn(state, 'gold');
  if (!isSafeIntBetween(gold, 0, MAX_GOLD_BALANCE)) return { ok: false, reason: 'GOLD_LIMIT_EXCEEDED' };

  const accountIdRaw = safeOwn(state, 'accountId');
  const accountId = accountIdRaw === undefined ? null : accountIdRaw;
  if (accountId !== null && !isValidId(accountId)) return { ok: false, reason: 'INVALID_ACCOUNT_ID' };
  const revisionRaw = safeOwn(state, 'revision');
  const revision = revisionRaw === undefined ? 0 : revisionRaw;
  if (!isSafeIntBetween(revision, 0, MAX_REVISION)) return { ok: false, reason: 'INVALID_REVISION' };

  const mats = readMaterials(safeOwn(state, 'materials'));
  if (!mats.ok) return mats;
  const consumedTxIds = readTxIdArray(safeOwn(state, 'consumedTxIds'));
  const refundedTxIds = readTxIdArray(safeOwn(state, 'refundedTxIds'));
  if (!consumedTxIds || !refundedTxIds) return { ok: false, reason: 'INVALID_TX_LEDGER' };

  const lastRaw = safeOwn(state, 'lastUpgradeTx');
  let lastUpgradeTx = null;
  if (lastRaw !== null && lastRaw !== undefined) {
    if (!isPlainObject(lastRaw) || !hasOnlyKeys(lastRaw, LAST_TX_KEYS)) {
      return { ok: false, reason: 'INVALID_LAST_UPGRADE_TX' };
    }
    const txId = safeOwn(lastRaw, 'txId');
    const fromStage = safeOwn(lastRaw, 'fromStage');
    const toStage = safeOwn(lastRaw, 'toStage');
    const costGold = safeOwn(lastRaw, 'costGold');
    const costMaterials = safeOwn(lastRaw, 'costMaterials');
    if (!isValidId(txId) || !isSafeIntBetween(fromStage, 0, 2) || toStage !== fromStage + 1) {
      return { ok: false, reason: 'INVALID_LAST_UPGRADE_TX' };
    }
    const spec = CANAL_STAGES[toStage];
    if (costGold !== spec.costGold) {
      return { ok: false, reason: 'STANDARD_COST_MISMATCH', field: 'costGold', expected: spec.costGold };
    }
    if (!exactMaterials(costMaterials, spec.costMaterials)) {
      return { ok: false, reason: 'STANDARD_COST_MISMATCH', field: 'costMaterials' };
    }
    if (stage !== toStage) return { ok: false, reason: 'LAST_TX_STAGE_MISMATCH' };
    if (!consumedTxIds.includes(txId)) return { ok: false, reason: 'LAST_TX_NOT_CONSUMED' };
    if (refundedTxIds.includes(txId)) return { ok: false, reason: 'LAST_TX_ALREADY_REFUNDED' };
    lastUpgradeTx = { txId, fromStage, toStage, costGold: spec.costGold, costMaterials: { ...spec.costMaterials } };
  } else if (lastRaw === undefined) {
    return { ok: false, reason: 'INVALID_STATE' };
  }

  return {
    ok: true,
    snapshot: {
      stage, gold, accountId, revision,
      materials: mats.materials, consumedTxIds, refundedTxIds, lastUpgradeTx,
    },
  };
};

const buildState = (snapshot) => freezeDeep({
  specId: SPEC_ID,
  moduleVersion: MODULE_VERSION,
  stage: snapshot.stage,
  gold: snapshot.gold,
  materials: { ...snapshot.materials },
  consumedTxIds: [...snapshot.consumedTxIds],
  refundedTxIds: [...snapshot.refundedTxIds],
  lastUpgradeTx: snapshot.lastUpgradeTx
    ? { ...snapshot.lastUpgradeTx, costMaterials: { ...snapshot.lastUpgradeTx.costMaterials } }
    : null,
  accountId: snapshot.accountId,
  revision: snapshot.revision,
});

const snapshotFingerprint = (snapshot) => JSON.stringify(buildState(snapshot));

const registerAuthentic = (state, ledger, lineageId) => {
  authenticStates.add(state);
  stateMeta.set(state, { ledger, lineageId });
  lineageHeads.set(lineageId, {
    revision: state.revision,
    fingerprint: JSON.stringify(state),
    state,
    ledger,
  });
  return state;
};

/** Lifecycle end: drop a local lineage; its snapshots can no longer transition. */
export function disposeCanalLineage(state) {
  const meta = (state && typeof state === 'object') ? stateMeta.get(state) : undefined;
  if (!meta) return fail('UNKNOWN_LINEAGE');
  lineageHeads.delete(meta.lineageId);
  return freezeDeep({ ok: true, verified: false, applied: false, disposed: true });
}

export function createCanalState(options = {}) {
  if (!isPlainObject(options) || !hasOnlyKeys(options, new Set(['gold', 'materials', 'accountId', 'revision']))) {
    return fail('INVALID_OPTIONS');
  }
  const goldRaw = safeOwn(options, 'gold');
  const gold = goldRaw === undefined ? 0 : goldRaw;
  if (!isSafeIntBetween(gold, 0, MAX_GOLD_BALANCE)) return fail('INVALID_GOLD');
  const materialsRaw = safeOwn(options, 'materials');
  const mats = readMaterials(materialsRaw === undefined ? {} : materialsRaw);
  if (!mats.ok) return fail(mats.reason, false, mats.key ? { key: mats.key } : {});
  const accountIdRaw = safeOwn(options, 'accountId');
  const accountId = accountIdRaw === undefined ? null : accountIdRaw;
  if (accountId !== null && !isValidId(accountId)) return fail('INVALID_ACCOUNT_ID');
  const revisionRaw = safeOwn(options, 'revision');
  const revision = revisionRaw === undefined ? 0 : revisionRaw;
  if (!isSafeIntBetween(revision, 0, MAX_REVISION)) return fail('INVALID_REVISION');

  if (lineageHeads.size >= MAX_LINEAGES) return fail('LINEAGE_REGISTRY_FULL');
  lineageCounter += 1;
  const state = registerAuthentic(buildState({
    stage: 0, gold, accountId, revision,
    materials: mats.materials, consumedTxIds: [], refundedTxIds: [], lastUpgradeTx: null,
  }), new Map(), `canal-${lineageCounter}`);
  return freezeDeep({
    ok: true, verified: false, applied: false, previewOnly: true, mode: 'local_preview', state,
  });
}

const AUTHORITY_KEYS = new Set(['accountId', 'expectedRevision', 'receipt']);
const RECEIPT_KEYS = new Set([
  'receiptId', 'accountId', 'stateRevision', 'txId', 'purpose', 'amountGold',
  'fromStage', 'toStage', 'costMaterials', 'status', 'refunded',
]);

/**
 * HOST-SERVER ONLY. Call only after verifying the receipt/account/revision
 * in the host DB (see header). Returns an unforgeable authority object;
 * plain JSON with identical fields is rejected by upgrade/refund.
 */
export function issueCanalHostAuthority(data) {
  if (!isPlainObject(data) || !hasOnlyKeys(data, AUTHORITY_KEYS)) return fail('INVALID_HOST_AUTHORITY');
  const accountId = safeOwn(data, 'accountId');
  const expectedRevision = safeOwn(data, 'expectedRevision');
  const receipt = safeOwn(data, 'receipt');
  if (!isValidId(accountId) || !isSafeIntBetween(expectedRevision, 0, MAX_REVISION)) {
    return fail('INVALID_HOST_AUTHORITY');
  }
  if (!isPlainObject(receipt) || !hasOnlyKeys(receipt, RECEIPT_KEYS)) return fail('INVALID_HOST_AUTHORITY');
  const receiptId = safeOwn(receipt, 'receiptId');
  const receiptAccountId = safeOwn(receipt, 'accountId');
  const stateRevision = safeOwn(receipt, 'stateRevision');
  const txId = safeOwn(receipt, 'txId');
  const purpose = safeOwn(receipt, 'purpose');
  const amountGold = safeOwn(receipt, 'amountGold');
  const fromStage = safeOwn(receipt, 'fromStage');
  const toStage = safeOwn(receipt, 'toStage');
  const costMaterials = safeOwn(receipt, 'costMaterials');
  const status = safeOwn(receipt, 'status');
  const refunded = safeOwn(receipt, 'refunded');
  const mats = readMaterials(costMaterials);
  if (
    !isValidId(receiptId) || !isValidId(receiptAccountId) ||
    !isSafeIntBetween(stateRevision, 0, MAX_REVISION) ||
    !isValidId(txId) || !isValidId(purpose) ||
    !isSafeIntBetween(amountGold, 0, MAX_GOLD_BALANCE) ||
    !isSafeIntBetween(fromStage, 0, 3) || !isSafeIntBetween(toStage, 0, 3) ||
    !mats.ok || !isValidId(status) || typeof refunded !== 'boolean'
  ) {
    return fail('INVALID_HOST_AUTHORITY');
  }
  const authority = freezeDeep({
    accountId,
    expectedRevision,
    receipt: {
      receiptId, accountId: receiptAccountId, stateRevision, txId, purpose,
      amountGold, fromStage, toStage, costMaterials: mats.materials, status, refunded,
    },
  });
  issuedHostAuthorities.add(authority);
  return freezeDeep({ ok: true, authority });
}

/**
 * Resolves authority mode. Returns {mode:'local',ledger} for module-issued
 * states without host authority, {mode:'host',receipt} for issued host
 * authority bound to `expected`, or a failure result.
 */
const resolveAuthority = (state, snapshot, hostAuthority, expected) => {
  if (hostAuthority === undefined || hostAuthority === null) {
    if (authenticStates.has(state)) {
      const meta = stateMeta.get(state);
      const head = meta ? lineageHeads.get(meta.lineageId) : undefined;
      if (!meta || !head) return fail('LINEAGE_DISPOSED');
      return {
        ok: true, mode: 'local', ledger: meta.ledger, lineageId: meta.lineageId, head,
        stale: head.revision !== snapshot.revision
          || head.fingerprint !== snapshotFingerprint(snapshot),
      };
    }
    return fail('HOST_AUTHORITY_REQUIRED');
  }
  if (!issuedHostAuthorities.has(hostAuthority)) return fail('HOST_AUTHORITY_UNVERIFIED');
  const { accountId, expectedRevision, receipt } = hostAuthority;
  const mismatch = (field) => fail('HOST_RECEIPT_BINDING_MISMATCH', false, { field });
  if (snapshot.accountId === null || accountId !== snapshot.accountId) return mismatch('accountId');
  if (expectedRevision !== snapshot.revision) return mismatch('expectedRevision');
  if (receipt.accountId !== snapshot.accountId) return mismatch('receipt.accountId');
  if (receipt.stateRevision !== snapshot.revision) return mismatch('receipt.stateRevision');
  if (receipt.txId !== expected.txId) return mismatch('receipt.txId');
  if (receipt.purpose !== expected.purpose) return mismatch('receipt.purpose');
  if (receipt.amountGold !== expected.amountGold) return mismatch('receipt.amountGold');
  if (receipt.fromStage !== expected.fromStage) return mismatch('receipt.fromStage');
  if (receipt.toStage !== expected.toStage) return mismatch('receipt.toStage');
  if (!exactMaterials(receipt.costMaterials, expected.costMaterials)) return mismatch('receipt.costMaterials');
  if (receipt.status !== expected.status) return mismatch('receipt.status');
  if (receipt.refunded !== false) return mismatch('receipt.refunded');
  if (receipt.receiptId === expected.txId || receipt.receiptId === expected.refundTxId) {
    return mismatch('receipt.receiptId');
  }
  return { ok: true, mode: 'host', receipt };
};

/**
 * Upgrades canal strictly one stage at a time (0->1->2->3).
 * Prevents double deduction by tracking `txId`, and never mutates state on shortfall.
 * Unauthenticated (forged/rehydrated) states require issued host authority.
 */
export function upgradeCanalStage(state, targetStage, txId, hostAuthority) {
  if (!isValidId(txId)) return fail('INVALID_TX_ID');
  if (!isSafeIntBetween(targetStage, 1, 3)) return fail('INVALID_TARGET_STAGE');
  const read = readState(state);
  if (!read.ok) return fail(read.reason, false, read.field ? { field: read.field } : {});
  const snap = read.snapshot;
  const spec = CANAL_STAGES[targetStage];

  const auth = resolveAuthority(state, snap, hostAuthority, {
    txId, purpose: 'canal_upgrade', amountGold: spec.costGold,
    fromStage: snap.stage, toStage: targetStage,
    costMaterials: spec.costMaterials, status: 'authorized',
  });
  if (!auth.ok) return auth;

  if (auth.mode === 'local' && auth.stale) {
    const entry = auth.head.ledger.get(txId);
    if (entry && entry.purpose === 'canal_upgrade'
      && entry.toStage === targetStage && entry.amountGold === spec.costGold) {
      return freezeDeep({
        ok: true, verified: false, applied: false, previewOnly: true,
        idempotent: true, changed: false, reason: 'DUPLICATE_TX_ID', state: auth.head.state,
      });
    }
    if (entry) return fail('TX_BINDING_MISMATCH', false);
    return fail('STALE_STATE', false, {
      snapshotRevision: snap.revision, latestRevision: auth.head.revision,
    });
  }

  if (snap.consumedTxIds.includes(txId)) {
    const entry = auth.mode === 'local' ? auth.ledger.get(txId) : null;
    if (entry && (entry.purpose !== 'canal_upgrade' || entry.toStage !== targetStage || entry.amountGold !== spec.costGold)) {
      return fail('TX_BINDING_MISMATCH', false);
    }
    return freezeDeep({
      ok: true, verified: false, applied: false, idempotent: true, changed: false,
      reason: 'DUPLICATE_TX_ID', state,
    });
  }
  if (snap.refundedTxIds.includes(txId)) return fail('TX_ID_PURPOSE_CONFLICT', false);
  if (targetStage <= snap.stage) {
    return freezeDeep({
      ok: true, verified: false, applied: false, idempotent: true, changed: false,
      reason: 'STAGE_ALREADY_UNLOCKED', state,
    });
  }
  if (targetStage !== snap.stage + 1) {
    return fail('STAGE_ORDER_VIOLATION', false, { currentStage: snap.stage, requiredStage: snap.stage + 1 });
  }
  if (snap.revision >= MAX_REVISION) return fail('REVISION_LIMIT_EXCEEDED', false);
  if (snap.gold < spec.costGold) {
    return fail('INSUFFICIENT_GOLD', false, { required: spec.costGold, available: snap.gold });
  }
  for (const [matKey, reqQty] of Object.entries(spec.costMaterials)) {
    const have = snap.materials[matKey] || 0;
    if (have < reqQty) {
      return fail('INSUFFICIENT_MATERIAL', false, { material: matKey, required: reqQty, available: have });
    }
  }

  const nextMats = { ...snap.materials };
  for (const [matKey, reqQty] of Object.entries(spec.costMaterials)) {
    nextMats[matKey] = (nextMats[matKey] || 0) - reqQty;
  }
  const nextSnap = {
    stage: targetStage,
    gold: snap.gold - spec.costGold,
    accountId: snap.accountId,
    revision: snap.revision + 1,
    materials: nextMats,
    consumedTxIds: [...snap.consumedTxIds, txId],
    refundedTxIds: [...snap.refundedTxIds],
    lastUpgradeTx: {
      txId, fromStage: snap.stage, toStage: targetStage,
      costGold: spec.costGold, costMaterials: { ...spec.costMaterials },
    },
  };
  const nextState = buildState(nextSnap);

  if (auth.mode === 'local') {
    const ledger = new Map(auth.ledger);
    ledger.set(txId, freezeDeep({
      purpose: 'canal_upgrade', amountGold: spec.costGold,
      fromStage: snap.stage, toStage: targetStage, refunded: false,
    }));
    registerAuthentic(nextState, ledger, auth.lineageId);
    return freezeDeep({
      ok: true, verified: false, applied: false, previewOnly: true, mode: 'local_preview',
      requiresHostCas: true, idempotent: false, changed: true,
      stage: targetStage, unlockedVesselId: spec.unlockedVesselId, state: nextState,
      cas: {
        accountId: snap.accountId, expectedRevision: snap.revision,
        nextRevision: snap.revision + 1, txId, purpose: 'canal_upgrade',
        amountGold: spec.costGold, receiptId: null,
      },
    });
  }
  return freezeDeep({
    ok: true, verified: false, applied: false, candidate: true, mode: 'host_cas_candidate',
    requiresHostCas: true,
    idempotent: false, changed: true,
    stage: targetStage, unlockedVesselId: spec.unlockedVesselId, state: nextState,
    cas: {
      accountId: snap.accountId, expectedRevision: snap.revision,
      nextRevision: snap.revision + 1, txId, purpose: 'canal_upgrade',
      amountGold: spec.costGold, receiptId: auth.receipt.receiptId,
    },
  });
}

/**
 * Refunds only the most recent unrefunded upgrade tx exactly once (rollback
 * boundary), always at the canonical stage cost. Forged states require issued
 * host authority and even then only produce a CAS candidate (applied: false).
 */
export function refundLastCanalUpgrade(state, refundTxId, hostAuthority) {
  if (!isValidId(refundTxId)) return fail('INVALID_REFUND_TX_ID');
  const read = readState(state);
  if (!read.ok) return fail(read.reason, false, read.field ? { field: read.field } : {});
  const snap = read.snapshot;

  if (!snap.lastUpgradeTx) {
    return fail('NO_UPGRADE_TO_REFUND', false);
  }
  const last = snap.lastUpgradeTx;
  const spec = CANAL_STAGES[last.toStage];

  const auth = resolveAuthority(state, snap, hostAuthority, {
    txId: last.txId, refundTxId, purpose: 'canal_upgrade', amountGold: spec.costGold,
    fromStage: last.fromStage, toStage: last.toStage,
    costMaterials: spec.costMaterials, status: 'committed',
  });
  if (!auth.ok) return auth;

  if (auth.mode === 'local' && auth.stale) {
    const entry = auth.head.ledger.get(refundTxId);
    if (entry && entry.purpose === 'canal_refund') {
      return freezeDeep({
        ok: true, verified: false, applied: false, previewOnly: true,
        idempotent: true, changed: false, reason: 'ALREADY_REFUNDED', state: auth.head.state,
      });
    }
    return fail('STALE_STATE', false, {
      snapshotRevision: snap.revision, latestRevision: auth.head.revision,
    });
  }

  if (snap.refundedTxIds.includes(refundTxId)) {
    return freezeDeep({
      ok: true, verified: false, applied: false, idempotent: true, changed: false,
      reason: 'ALREADY_REFUNDED', state,
    });
  }
  if (snap.consumedTxIds.includes(refundTxId)) return fail('TX_ID_PURPOSE_CONFLICT', false);
  if (snap.revision >= MAX_REVISION) return fail('REVISION_LIMIT_EXCEEDED', false);
  if (snap.gold + spec.costGold > MAX_GOLD_BALANCE) return fail('BALANCE_LIMIT_EXCEEDED', false);

  const nextMats = { ...snap.materials };
  for (const [matKey, qty] of Object.entries(spec.costMaterials)) {
    const next = (nextMats[matKey] || 0) + qty;
    if (next > MAX_MATERIAL_QTY) return fail('MATERIAL_LIMIT_EXCEEDED', false, { material: matKey });
    nextMats[matKey] = next;
  }

  const nextSnap = {
    stage: last.fromStage,
    gold: snap.gold + spec.costGold,
    accountId: snap.accountId,
    revision: snap.revision + 1,
    materials: nextMats,
    consumedTxIds: [...snap.consumedTxIds],
    refundedTxIds: [...snap.refundedTxIds, last.txId, refundTxId],
    lastUpgradeTx: null,
  };
  const nextState = buildState(nextSnap);
  const base = {
    ok: true, verified: false, idempotent: false, changed: true,
    refundedGold: spec.costGold,
    refundedMaterials: { ...spec.costMaterials },
    state: nextState,
  };

  if (auth.mode === 'local') {
    const ledger = new Map(auth.ledger);
    const original = ledger.get(last.txId);
    if (original) ledger.set(last.txId, freezeDeep({ ...original, refunded: true, refundTxId }));
    ledger.set(refundTxId, freezeDeep({
      purpose: 'canal_refund', amountGold: spec.costGold,
      originalTxId: last.txId, fromStage: last.toStage, toStage: last.fromStage,
    }));
    registerAuthentic(nextState, ledger, auth.lineageId);
    return freezeDeep({
      ...base,
      applied: false,
      previewOnly: true,
      mode: 'local_preview',
      requiresHostCas: true,
      cas: {
        accountId: snap.accountId, expectedRevision: snap.revision,
        nextRevision: snap.revision + 1, originalTxId: last.txId, refundTxId,
        purpose: 'canal_refund', amountGold: spec.costGold, receiptId: null,
      },
    });
  }
  return freezeDeep({
    ...base,
    applied: false,
    candidate: true,
    mode: 'host_cas_candidate',
    requiresHostCas: true,
    cas: {
      accountId: snap.accountId, expectedRevision: snap.revision,
      nextRevision: snap.revision + 1, originalTxId: last.txId, refundTxId,
      purpose: 'canal_refund', amountGold: spec.costGold,
      receiptId: auth.receipt.receiptId,
    },
  });
}

/**
 * Pure cargo dispatch calculation: freight fee, cargo value, weight check, and ETA timer.
 * Distance/time/fee are bounded so ETA and fees are always finite safe integers.
 */
export function calculateCargoDispatch(input) {
  if (!isPlainObject(input)) return { ok: false, reason: 'INVALID_DISPATCH_INPUT' };
  const canalStage = safeOwn(input, 'canalStage');
  const vesselId = safeOwn(input, 'vesselId');
  const cargo = safeOwn(input, 'cargo');
  const distanceM = safeOwn(input, 'distanceM');
  const departRaw = safeOwn(input, 'departAtMs');
  const departAtMs = departRaw === undefined ? 0 : departRaw;

  if (!isSafeIntBetween(canalStage, 0, 3)) return { ok: false, reason: 'INVALID_CANAL_STAGE' };
  if (typeof vesselId !== 'string' || !Object.prototype.hasOwnProperty.call(VESSEL_SPECS, vesselId)) {
    return { ok: false, reason: 'UNKNOWN_VESSEL' };
  }
  const vessel = VESSEL_SPECS[vesselId];
  if (canalStage < vessel.requiredStage) {
    return { ok: false, reason: 'VESSEL_LOCKED_BY_STAGE', requiredStage: vessel.requiredStage, canalStage };
  }
  if (!isPlainObject(cargo) || Object.keys(cargo).length === 0) {
    return { ok: false, reason: 'EMPTY_OR_INVALID_CARGO' };
  }
  if (typeof distanceM !== 'number' || !Number.isFinite(distanceM) || distanceM <= 0) {
    return { ok: false, reason: 'INVALID_DISTANCE' };
  }
  if (distanceM > MAX_DISTANCE_M) return { ok: false, reason: 'DISTANCE_LIMIT_EXCEEDED', maxDistanceM: MAX_DISTANCE_M };
  if (!isSafeIntBetween(departAtMs, 0, MAX_TIMESTAMP_MS)) {
    return {
      ok: false,
      reason: typeof departAtMs === 'number' && departAtMs > MAX_TIMESTAMP_MS
        ? 'TIME_LIMIT_EXCEEDED' : 'INVALID_DEPART_TIME',
    };
  }

  let totalUnits = 0;
  let cargoValueGold = 0;
  const manifest = [];

  for (const goodId of Object.keys(cargo)) {
    if (FORBIDDEN_KEYS.has(goodId) || !Object.prototype.hasOwnProperty.call(TRADE_GOODS, goodId)) {
      return { ok: false, reason: 'UNKNOWN_TRADE_GOOD', goodId };
    }
    const qty = safeOwn(cargo, goodId);
    if (!isSafeIntBetween(qty, 1, MAX_CARGO_QTY_PER_GOOD)) {
      return { ok: false, reason: 'INVALID_CARGO_QTY', goodId };
    }
    const good = TRADE_GOODS[goodId];
    const weightUnits = qty * good.unitWeight;
    const valueGold = qty * good.unitPriceGold;
    totalUnits += weightUnits;
    cargoValueGold += valueGold;
    if (!Number.isSafeInteger(totalUnits) || !Number.isSafeInteger(cargoValueGold) ||
        cargoValueGold > MAX_CARGO_VALUE_GOLD) {
      return { ok: false, reason: 'CALCULATION_LIMIT_EXCEEDED' };
    }
    manifest.push({ goodId, labelKo: good.labelKo, qty, weightUnits, valueGold });
  }

  if (totalUnits > vessel.maxCargoUnits) {
    return { ok: false, reason: 'CARGO_OVER_CAPACITY', totalUnits, maxCargoUnits: vessel.maxCargoUnits };
  }

  const travelTimeMs = Math.round((distanceM / vessel.speedMps) * 1000);
  const freightFeeGold = Math.round(vessel.baseFeeGold + (distanceM / 100) * 12 + totalUnits * 1.5);
  const arrivalAtMs = departAtMs + travelTimeMs;
  if (
    !Number.isSafeInteger(travelTimeMs) || travelTimeMs < 0 || travelTimeMs > MAX_TRAVEL_TIME_MS ||
    !Number.isSafeInteger(freightFeeGold) || freightFeeGold < 0 || freightFeeGold > MAX_FREIGHT_FEE_GOLD ||
    !Number.isSafeInteger(arrivalAtMs) || arrivalAtMs > MAX_TIMESTAMP_MS
  ) {
    return { ok: false, reason: 'CALCULATION_LIMIT_EXCEEDED' };
  }
  const netProfitEstimateGold = cargoValueGold - freightFeeGold;
  if (!Number.isSafeInteger(netProfitEstimateGold)) {
    return { ok: false, reason: 'CALCULATION_LIMIT_EXCEEDED' };
  }

  return freezeDeep({
    ok: true,
    vesselId: vessel.id,
    vesselLabelKo: vessel.labelKo,
    vesselLengthM: vessel.lengthM,
    totalUnits,
    maxCargoUnits: vessel.maxCargoUnits,
    cargoValueGold,
    freightFeeGold,
    netProfitEstimateGold,
    travelTimeMs,
    departAtMs,
    arrivalAtMs,
    manifest,
  });
}
