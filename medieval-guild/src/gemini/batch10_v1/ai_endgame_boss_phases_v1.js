// ai_endgame_boss_phases_v1.js
// Pure ES module (0 imports, 0 external URLs, no unseeded RNG)
// Act 2 ~ Final boss phase FSM: HP 75% / 50% / 25% transitions, non-regressing, pattern cooldowns, enrage, guaranteed drops
//
// Hardening notes (닷 #839 · 8124306156, P0 readback full binding):
// - classifyHostDropReceiptReadback confirms NOTHING from a partial
//   candidate or a partial host record. The candidate must be the complete
//   canonical bound candidate (boss/encounter/account/maxHp/receipt/digest/
//   drops plus every nested receiptBasis/payload/casCondition/
//   hostLedgerContract field, exactly as dropCandidateFor issues it), and
//   the durable host ledger record must carry every required field
//   (receipt/digest/status/claimState/paymentStatus/boss/encounter/
//   account/candidateDrops/transactionId/claimedAtMs, plus paidAtMs when
//   PAID) matching that candidate exactly. Omission, forgery, alias-only
//   status, or any mismatch is MISMATCH_HOLD: never insert, never pay.
//   A minimal {receiptId, payloadDigest} candidate and an unbound
//   (encounter/account null) candidate can never confirm a claim/payment.
// - CLAIMED_UNPAID is durable claim OWNERSHIP, not a retryable insert: the
//   host resumes the exactly-once payment under the existing claim
//   (atomic CAS CLAIMED -> PAID on receipt + transactionId) and must never
//   re-insert the receipt. CAS failure, ACK loss and reconnect all resolve
//   by re-deriving the same candidate and reading the durable record back
//   before any retry or repayment. applied/verified stay false always.
//
// Hardening notes (닷 #839 · 8114745497, P0(a) re-derivation):
// - Receipt identity is pinned ONLY to the immutable encounter identity
//   (bossId + encounterId + accountId). saveRevision is deliberately EXCLUDED
//   from the receipt: it is a host CAS condition (expectedSaveRevision), not
//   part of the claim identity, so saveRevision 1 -> 2 for the same encounter
//   yields the SAME receipt and cannot mint a second drop.
// - A kill returns a DROP CANDIDATE only: guaranteedDrops/actualDrops stay []
//   and applied/verified stay false until the host persistent ledger claims
//   the receipt insert-if-absent under the saveRevision CAS. A separate
//   module instance necessarily re-derives the same receipt/candidate; that
//   is not a second payment because nothing is paid here.
// - NO local claim consumption: this module keeps no issued-receipt registry.
//   Deriving a candidate is not a claim and never consumes it, so a host CAS
//   failure, interruption, or lost response can always re-derive the SAME
//   immutable receipt + payload (same payloadDigest) from the pre-kill state
//   replay or from the terminal defeated state, and retry safely against the
//   host ledger's insert-if-absent / receipt readback. Every candidate is
//   claimState UNCONFIRMED + rederivable until a durable host receipt
//   readback confirms otherwise; "already paid" may only be concluded from
//   that readback (classifyHostDropReceiptReadback), never from local state.
// - Clock is capped so pattern readyAt can never overflow MAX_SAFE_INTEGER.
// - createBossPhaseState has NO silent defaults: bossId/maxHp are required and
//   invalid input fails closed instead of substituting act2_warlord/10000.
// - Optional encounter binding (encounterId + accountId + saveRevision, all-or-none):
//   encounterId/accountId are bound into the drop receipt; saveRevision is NOT
//   (CAS condition only). Events may echo expectedRevision / binding; a
//   mismatch is rejected as stale CAS / binding mismatch before any candidate.
// - Guaranteed drops are claimed exactly once per receipt ONLY by the host
//   durable ledger: replaying the same initial state into HP 0, or asking a
//   terminal state to re-derive its candidate, always yields the identical
//   receiptId + payloadDigest and is explicitly UNCONFIRMED, never
//   already-paid. The returned dropCandidate carries receiptId +
//   payloadDigest (immutable receipt + candidateDrops + binding, with
//   saveRevision excluded) + expectedRevision/nextRevision +
//   expectedSaveRevision/casCondition so the host can persist it with a
//   single-claim CAS and later read the receipt back to classify retry vs
//   already-paid; that host store is the sole authority across restarts and
//   lost responses. Hence applied/verified stay false: this module never
//   applies inventory or verifies host persistence.
// - Phase/enraged/defeated/cooldown/receipt consistency is validated, and states
//   issued by this module carry an integrity tag so a cloned state with a forged
//   phase/enraged/HP/revision/binding is rejected. The tag is tamper-evidence,
//   not authentication (no secret); the host must still verify persisted state.
// - Input is read through own-property descriptors only: accessor properties are
//   rejected without invoking getters, unknown/symbol fields are rejected, and
//   any Proxy trap that throws fails closed instead of propagating.

export const MODULE_ID = 'ai_endgame_boss_phases_v1';
export const MODULE_VERSION = '1.4.0';
export const MAX_SAFE_INT = 999999999;

export const PHASE_THRESHOLDS = Object.freeze([
  Object.freeze({ phase: 1, minHpPct: 75, maxHpPct: 100, label: '서막' }),
  Object.freeze({ phase: 2, minHpPct: 50, maxHpPct: 75, label: '격화' }),
  Object.freeze({ phase: 3, minHpPct: 25, maxHpPct: 50, label: '붕괴' }),
  Object.freeze({ phase: 4, minHpPct: 0, maxHpPct: 25, label: '광폭화' }),
]);

export const BOSS_PATTERNS = Object.freeze({
  cleave: Object.freeze({ id: 'cleave', minPhase: 1, cooldownMs: 4000 }),
  meteor_rain: Object.freeze({ id: 'meteor_rain', minPhase: 2, cooldownMs: 9000 }),
  shadow_nova: Object.freeze({ id: 'shadow_nova', minPhase: 3, cooldownMs: 12000 }),
  cataclysm_enrage: Object.freeze({ id: 'cataclysm_enrage', minPhase: 4, cooldownMs: 15000 }),
});

export const GUARANTEED_REWARD_TABLE = Object.freeze({
  act2_warlord: Object.freeze([
    Object.freeze({ itemId: 'arden_guardian_piece', qty: 1, guaranteed: true }),
    Object.freeze({ itemId: 'warlord_ember', qty: 1, guaranteed: true }),
  ]),
  final_monarch: Object.freeze([
    Object.freeze({ itemId: 'dragonscale_mythic_piece', qty: 1, guaranteed: true }),
    Object.freeze({ itemId: 'goddess_heart_shard', qty: 1, guaranteed: true }),
  ]),
});

const PATTERN_IDS = Object.freeze(Object.keys(BOSS_PATTERNS));
const MAX_COOLDOWN_MS = Math.max(...PATTERN_IDS.map((id) => BOSS_PATTERNS[id].cooldownMs));

// Latest accepted event/state clock. Adding the longest cooldown to this value
// lands exactly on Number.MAX_SAFE_INTEGER, so readyAt can never overflow it.
export const MAX_CLOCK_MS = Number.MAX_SAFE_INTEGER - MAX_COOLDOWN_MS;
export const MAX_TIME_MS = MAX_CLOCK_MS;

// Drop claim vocabulary. A locally derived candidate is always UNCONFIRMED:
// only a durable host receipt readback can move it to CLAIMED or PAID, and
// only that readback may ever justify an already-paid conclusion. There is
// deliberately no in-process issued-receipt registry: local derivation must
// never consume an unpaid candidate (닷 #839 P0(a)).
export const DROP_CLAIM_STATES = Object.freeze({
  UNCONFIRMED: 'UNCONFIRMED',
  CLAIMED: 'CLAIMED',
  PAID: 'PAID',
});
export const DROP_READBACK_CLASSIFICATIONS = Object.freeze({
  UNCONFIRMED_RETRYABLE: 'UNCONFIRMED_RETRYABLE',
  ALREADY_PAID: 'ALREADY_PAID',
  CLAIMED_UNPAID: 'CLAIMED_UNPAID',
  MISMATCH_HOLD: 'MISMATCH_HOLD',
});

// Explicit host durable-ledger contract. A claim/payment conclusion requires
// BOTH the complete canonical bound candidate AND a complete durable host
// record (see classifyHostDropReceiptReadback); this object rides inside
// every dropCandidate so the host cannot plead a weaker readback shape.
export const DROP_HOST_LEDGER_CONTRACT = Object.freeze({
  claimAuthority: 'HOST_DURABLE_LEDGER_ONLY',
  candidateBindingRequired: Object.freeze([
    'bossId', 'encounterId', 'accountId', 'maxHp',
    'receiptId', 'payloadDigest', 'candidateDrops',
  ]),
  hostRecordRequiredFields: Object.freeze([
    'receiptId', 'payloadDigest', 'status', 'claimState', 'paymentStatus',
    'bossId', 'encounterId', 'accountId', 'maxHp', 'candidateDrops',
    'transactionId', 'claimedAtMs',
  ]),
  hostRecordRequiredFieldsWhenPaid: Object.freeze([
    'receiptId', 'payloadDigest', 'status', 'claimState', 'paymentStatus',
    'bossId', 'encounterId', 'accountId', 'maxHp', 'candidateDrops',
    'transactionId', 'claimedAtMs', 'paidAtMs',
  ]),
  omissionOrMismatch: 'MISMATCH_HOLD_DO_NOT_INSERT_OR_PAY',
  claimedUnpaidRecovery: 'RESUME_PAYMENT_UNDER_EXISTING_DURABLE_CLAIM_EXACTLY_ONCE',
  claimedUnpaidReinsertionForbidden: true,
  paidTransition: 'ATOMIC_CAS_CLAIMED_TO_PAID_ON_RECEIPT_AND_TRANSACTION_ID',
  casFailure: 'READBACK_DURABLE_RECORD_BEFORE_ANY_RETRY_OR_REPAYMENT',
  ackLoss: 'READBACK_DURABLE_RECORD_BEFORE_ANY_RETRY_OR_REPAYMENT',
  reconnect: 'REDERIVE_SAME_CANDIDATE_THEN_READBACK_DURABLE_RECORD',
  applied: false,
  verified: false,
});

const STATE_KEYS = new Set([
  'version', 'bossId', 'maxHp', 'currentHp', 'phase', 'enraged', 'defeated',
  'patternReadyAtMs', 'lastTimeMs',
  'encounterId', 'accountId', 'saveRevision', 'revision', 'reachedPhaseMask',
  'dropIssued', 'dropReceiptId', 'applied', 'verified', 'stateTag',
]);
const LEGACY_STATE_KEYS = [
  'bossId', 'maxHp', 'currentHp', 'phase', 'enraged', 'defeated',
  'patternReadyAtMs', 'lastTimeMs',
];
const NEW_STATE_KEYS = [
  'encounterId', 'accountId', 'saveRevision', 'revision', 'reachedPhaseMask',
  'dropIssued', 'dropReceiptId', 'applied', 'verified', 'stateTag',
];
const CREATE_KEYS = new Set(['bossId', 'maxHp', 'encounterId', 'accountId', 'saveRevision']);
const UPDATE_EVENT_KEYS = new Set([
  'newHp', 'timeMs', 'expectedRevision', 'encounterId', 'accountId', 'saveRevision',
]);
const TRIGGER_EVENT_KEYS = new Set([
  'patternId', 'timeMs', 'expectedRevision', 'encounterId', 'accountId', 'saveRevision',
]);
// Keys of a dropCandidate as produced by dropCandidateFor below. The
// readback classifier requires the COMPLETE set with canonical values
// (닷 8124306156): a minimal { receiptId, payloadDigest } candidate, any
// omitted/forged field, and anything outside this set all HOLD.
const DROP_CANDIDATE_KEYS = new Set([
  'receiptId', 'payloadDigest', 'bossId', 'maxHp', 'encounterId', 'accountId',
  'receiptBasis', 'payload', 'saveRevision', 'expectedSaveRevision',
  'nextSaveRevision', 'saveRevisionCasRefreshable', 'casCondition',
  'expectedRevision', 'nextRevision', 'ownership', 'claimAuthority', 'status',
  'claimState', 'rederivable', 'retryable', 'retryPolicy',
  'localClaimConsumed', 'durableClaimConfirmed', 'alreadyPaid',
  'hostReadbackRequiredBeforeAlreadyPaid', 'candidateDrops', 'actualDrops',
  'paymentStatus', 'hostLedgerClaimRequired', 'hostLedgerContract',
  'applied', 'verified',
]);
// Keys of a durable host ledger receipt record read back after a claim
// attempt. The required subset (DROP_HOST_LEDGER_CONTRACT) must ALL be
// present and match the canonical candidate exactly; optional fields, when
// present, are still type/consistency validated (omission-by-null holds).
// saveRevision fields are CAS bookkeeping only: their values never affect
// receipt/payload identity (see payloadDigestFor).
const HOST_RECEIPT_KEYS = new Set([
  'receiptId', 'payloadDigest', 'status', 'claimState', 'paymentStatus',
  'bossId', 'maxHp', 'encounterId', 'accountId',
  'saveRevision', 'expectedSaveRevision', 'claimedSaveRevision',
  'paidSaveRevision', 'revision', 'expectedRevision', 'nextRevision',
  'candidateDrops', 'drops', 'payloadDrops',
  'claimedAtMs', 'paidAtMs', 'transactionId', 'ledgerId', 'hostLedgerId',
  'applied', 'verified',
]);
const DROP_ENTRY_KEYS = new Set(['itemId', 'qty', 'guaranteed']);

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

// Reads own data properties via descriptors only. Accessors are reported, never
// invoked; unknown/symbol keys are rejected. Proxy traps that throw propagate
// to the export-level catch, which fails closed.
function inspectPlainObject(obj, allowedKeys) {
  if (!isPlainObject(obj)) return { ok: false, reason: 'INVALID_OBJECT' };
  const values = Object.create(null);
  const present = new Set();
  for (const key of Reflect.ownKeys(obj)) {
    if (typeof key !== 'string' || !allowedKeys.has(key)) {
      return { ok: false, reason: 'UNKNOWN_FIELD' };
    }
    const desc = Object.getOwnPropertyDescriptor(obj, key);
    if (!desc) return { ok: false, reason: 'INVALID_OBJECT' };
    if ('get' in desc || 'set' in desc) {
      return { ok: false, reason: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    }
    values[key] = desc.value;
    present.add(key);
  }
  return { ok: true, values, present };
}

function isSafeInt(v, min = 0, max = MAX_SAFE_INT) {
  return typeof v === 'number' && Number.isFinite(v) && Number.isSafeInteger(v) && v >= min && v <= max;
}

function isSafeString(v, maxLen = 64) {
  return typeof v === 'string' && v.length > 0 && v.length <= maxLen
    && !/[\u0000-\u001f\u007f]/.test(v);
}

function nz(v) {
  return Object.is(v, -0) ? 0 : v;
}

function deepFreeze(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Object.isFrozen(obj)) return obj;
  for (const key of Object.keys(obj)) {
    deepFreeze(obj[key]);
  }
  return Object.freeze(obj);
}

function computePhaseFromHpPct(hpPct) {
  if (hpPct <= 25) return 4;
  if (hpPct <= 50) return 3;
  if (hpPct <= 75) return 2;
  return 1;
}

// cyrb53-style double hash; deterministic, no RNG. Tamper-evidence only.
function hashCanonical(parts) {
  const text = JSON.stringify(parts);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

function receiptFor(draft) {
  const bound = draft.encounterId !== null;
  // Canonical receipt basis: immutable encounter identity ONLY.
  // saveRevision must never enter this hash (see header): it changes on every
  // save, so including it would re-mint the same encounter's drop.
  const identity = bound
    ? ['boss-drop-receipt-v2', draft.bossId, draft.encounterId, draft.accountId]
    // Unbound legacy states are indistinguishable beyond boss/maxHp, so the
    // receipt deliberately collides for identical inits: fail-closed dedupe.
    : ['boss-drop-receipt-v2', draft.bossId, draft.maxHp, null, null];
  return `boss-drop:v2:${hashCanonical(identity)}`;
}

function canonicalCandidateDrops(bossId) {
  return GUARANTEED_REWARD_TABLE[bossId].map((d) => ({ ...d }));
}

// Immutable payload identity for a drop candidate: receipt + candidateDrops
// + full binding (bossId/maxHp/encounterId/accountId). maxHp is included
// (v1.4.0) so no identity field of the canonical candidate sits outside
// the digest. saveRevision, state revision and time are deliberately
// EXCLUDED, so refreshing the host CAS condition after a
// failed/interrupted claim can never change the payload being retried:
// the host ledger compares this digest on insert-if-absent and on readback.
function payloadDigestFor(receiptId, bossId, maxHp, encounterId, accountId, candidateDrops) {
  return hashCanonical([
    'boss-drop-payload-v2',
    receiptId,
    bossId,
    maxHp,
    encounterId,
    accountId,
    candidateDrops.map((d) => [d.itemId, d.qty, d.guaranteed]),
  ]);
}

// Descriptor-safe read of a candidateDrops/drops array: own data properties
// only, accessors rejected without invoking getters, no extra/symbol keys.
function inspectDropList(value) {
  if (!Array.isArray(value)) return { ok: false };
  const lengthDesc = Object.getOwnPropertyDescriptor(value, 'length');
  if (!lengthDesc || 'get' in lengthDesc || 'set' in lengthDesc
    || !isSafeInt(lengthDesc.value, 0, 64)) {
    return { ok: false };
  }
  const length = lengthDesc.value;
  for (const key of Reflect.ownKeys(value)) {
    if (key === 'length') continue;
    if (typeof key !== 'string' || !/^(0|[1-9][0-9]*)$/.test(key)
      || Number(key) >= length) {
      return { ok: false };
    }
  }
  const drops = [];
  for (let i = 0; i < length; i += 1) {
    const desc = Object.getOwnPropertyDescriptor(value, String(i));
    if (!desc || 'get' in desc || 'set' in desc) return { ok: false };
    const entry = inspectPlainObject(desc.value, DROP_ENTRY_KEYS);
    if (!entry.ok || entry.present.size !== DROP_ENTRY_KEYS.size) return { ok: false };
    const { itemId, qty, guaranteed } = entry.values;
    if (!isSafeString(itemId, 128) || !isSafeInt(qty, 1, MAX_SAFE_INT)
      || typeof guaranteed !== 'boolean') {
      return { ok: false };
    }
    drops.push({ itemId, qty, guaranteed });
  }
  return { ok: true, drops };
}

function dropsEqual(a, b) {
  return a.length === b.length
    && a.every((d, i) => d.itemId === b[i].itemId && d.qty === b[i].qty
      && d.guaranteed === b[i].guaranteed);
}

function computeStateTag(draft) {
  return hashCanonical([
    'boss-phase-state-v1',
    draft.version, draft.bossId, draft.maxHp, draft.currentHp, draft.phase,
    draft.enraged, draft.defeated,
    PATTERN_IDS.map((id) => draft.patternReadyAtMs[id]),
    draft.lastTimeMs, draft.encounterId, draft.accountId, draft.saveRevision,
    draft.revision, draft.reachedPhaseMask, draft.dropIssued, draft.dropReceiptId,
    false, false,
  ]);
}

function finalizeState(draft) {
  const state = {
    version: draft.version,
    bossId: draft.bossId,
    maxHp: draft.maxHp,
    currentHp: draft.currentHp,
    phase: draft.phase,
    enraged: draft.enraged,
    defeated: draft.defeated,
    patternReadyAtMs: { ...draft.patternReadyAtMs },
    lastTimeMs: draft.lastTimeMs,
    encounterId: draft.encounterId,
    accountId: draft.accountId,
    saveRevision: draft.saveRevision,
    revision: draft.revision,
    reachedPhaseMask: draft.reachedPhaseMask,
    dropIssued: draft.dropIssued,
    dropReceiptId: draft.dropReceiptId,
    applied: false,
    verified: false,
    stateTag: null,
  };
  state.stateTag = computeStateTag(state);
  return deepFreeze(state);
}

function draftFrom(state) {
  return {
    version: state.version,
    bossId: state.bossId,
    maxHp: state.maxHp,
    currentHp: state.currentHp,
    phase: state.phase,
    enraged: state.enraged,
    defeated: state.defeated,
    patternReadyAtMs: { ...state.patternReadyAtMs },
    lastTimeMs: state.lastTimeMs,
    encounterId: state.encounterId,
    accountId: state.accountId,
    saveRevision: state.saveRevision,
    revision: state.revision,
    reachedPhaseMask: state.reachedPhaseMask,
    dropIssued: state.dropIssued,
    dropReceiptId: state.dropReceiptId,
  };
}

function fail(reason, state = null, extra = {}) {
  return deepFreeze({
    ok: false,
    reason,
    state,
    // Never an actual payment from this pure module.
    guaranteedDrops: [],
    actualDrops: [],
    candidateDrops: [],
    dropCandidate: null,
    ...(state ? { phase: state.phase, enraged: state.enraged, defeated: state.defeated } : {}),
    ...extra,
    applied: false,
    verified: false,
  });
}

function validateBindingValues(encounterId, accountId, saveRevision) {
  const allNull = encounterId === null && accountId === null && saveRevision === null;
  if (allNull) return true;
  return isSafeString(encounterId, 128) && isSafeString(accountId, 128)
    && isSafeInt(saveRevision, 0, MAX_SAFE_INT);
}

function validateState(state) {
  const inspected = inspectPlainObject(state, STATE_KEYS);
  if (!inspected.ok) {
    return {
      ok: false,
      reason: inspected.reason === 'INVALID_OBJECT' ? 'INVALID_STATE_OBJECT' : inspected.reason,
    };
  }
  const { values, present } = inspected;
  const newPresent = NEW_STATE_KEYS.filter((k) => present.has(k)).length;
  const isLegacy = newPresent === 0;
  if (!isLegacy && newPresent !== NEW_STATE_KEYS.length) {
    return { ok: false, reason: 'INVALID_STATE_SHAPE' };
  }
  for (const key of LEGACY_STATE_KEYS) {
    if (!present.has(key)) return { ok: false, reason: 'INVALID_STATE_SHAPE' };
  }
  if (!isLegacy && !present.has('version')) return { ok: false, reason: 'INVALID_STATE_SHAPE' };
  if (present.has('version') && values.version !== MODULE_VERSION) {
    return { ok: false, reason: 'INVALID_STATE_VERSION' };
  }
  if (!isSafeString(values.bossId)
    || !Object.prototype.hasOwnProperty.call(GUARANTEED_REWARD_TABLE, values.bossId)) {
    return { ok: false, reason: 'UNKNOWN_BOSS_ID' };
  }
  if (!isSafeInt(values.maxHp, 1, MAX_SAFE_INT)
    || !isSafeInt(values.currentHp, 0, values.maxHp)) {
    return { ok: false, reason: 'INVALID_HP_VALUE' };
  }
  if (!isSafeInt(values.phase, 1, 4)) return { ok: false, reason: 'INVALID_PHASE' };
  if (typeof values.enraged !== 'boolean' || typeof values.defeated !== 'boolean') {
    return { ok: false, reason: 'INVALID_BOOLEAN_FLAG' };
  }
  if (!isSafeInt(values.lastTimeMs, 0, Number.MAX_SAFE_INTEGER)) {
    return { ok: false, reason: 'INVALID_TIMESTAMP' };
  }
  if (values.lastTimeMs > MAX_CLOCK_MS) return { ok: false, reason: 'CLOCK_LIMIT_EXCEEDED' };

  const cdInspected = inspectPlainObject(values.patternReadyAtMs, new Set(PATTERN_IDS));
  if (!cdInspected.ok) {
    return {
      ok: false,
      reason: cdInspected.reason === 'INVALID_OBJECT'
        ? 'INVALID_COOLDOWN_MAP' : cdInspected.reason,
    };
  }
  const cleanCd = {};
  for (const pid of PATTERN_IDS) {
    const raw = cdInspected.present.has(pid) ? cdInspected.values[pid] : 0;
    if (!isSafeInt(raw, 0, Number.MAX_SAFE_INTEGER)) {
      return { ok: false, reason: 'INVALID_COOLDOWN_VALUE' };
    }
    const readyAt = nz(raw);
    const cooldownMs = BOSS_PATTERNS[pid].cooldownMs;
    // A real trigger at t sets readyAt = t + cooldown with t <= lastTimeMs,
    // so readyAt is either 0 or in [cooldownMs, lastTimeMs + cooldownMs].
    if (readyAt !== 0 && (readyAt < cooldownMs || readyAt > values.lastTimeMs + cooldownMs)) {
      return { ok: false, reason: 'COOLDOWN_INCONSISTENT' };
    }
    cleanCd[pid] = readyAt;
  }

  const draft = {
    version: MODULE_VERSION,
    bossId: values.bossId,
    maxHp: nz(values.maxHp),
    currentHp: nz(values.currentHp),
    phase: values.phase,
    enraged: values.enraged,
    defeated: values.defeated,
    patternReadyAtMs: cleanCd,
    lastTimeMs: nz(values.lastTimeMs),
    encounterId: isLegacy ? null : values.encounterId,
    accountId: isLegacy ? null : values.accountId,
    saveRevision: isLegacy ? null : (values.saveRevision === null ? null : nz(values.saveRevision)),
    revision: isLegacy ? 0 : values.revision,
    reachedPhaseMask: isLegacy ? (1 << values.phase) - 1 : values.reachedPhaseMask,
    dropIssued: isLegacy ? values.defeated : values.dropIssued,
    dropReceiptId: isLegacy ? null : values.dropReceiptId,
  };

  if (!validateBindingValues(draft.encounterId, draft.accountId, draft.saveRevision)) {
    return { ok: false, reason: 'INVALID_BINDING' };
  }
  if (!isSafeInt(draft.revision, 0, MAX_SAFE_INT)) {
    return { ok: false, reason: 'INVALID_REVISION' };
  }
  draft.revision = nz(draft.revision);
  if (!isLegacy && (values.applied !== false || values.verified !== false)) {
    return { ok: false, reason: 'INVALID_APPLIED_VERIFIED_FLAG' };
  }
  if (typeof draft.dropIssued !== 'boolean') {
    return { ok: false, reason: 'INVALID_BOOLEAN_FLAG' };
  }

  // Phase / enraged / defeated consistency. Phase may exceed the HP-derived
  // phase only as recorded heal history (mask + tag below); it may never lag
  // behind the HP-derived phase. Legacy states have no history proof, so
  // their phase must match HP exactly.
  const hpPhase = computePhaseFromHpPct((draft.currentHp / draft.maxHp) * 100);
  if (isLegacy ? draft.phase !== hpPhase : draft.phase < hpPhase) {
    return { ok: false, reason: 'PHASE_HP_INCONSISTENT' };
  }
  if (draft.enraged !== (draft.phase === 4)) {
    return { ok: false, reason: 'ENRAGED_PHASE_INCONSISTENT' };
  }
  if (draft.defeated !== (draft.currentHp === 0)) {
    return { ok: false, reason: 'DEFEATED_HP_INCONSISTENT' };
  }
  if (draft.reachedPhaseMask !== (1 << draft.phase) - 1) {
    return { ok: false, reason: 'PHASE_HISTORY_INCONSISTENT' };
  }
  if (draft.dropIssued !== draft.defeated) {
    return { ok: false, reason: 'DROP_STATE_INCONSISTENT' };
  }
  const expectedReceipt = draft.defeated ? receiptFor(draft) : null;
  if (isLegacy) {
    draft.dropReceiptId = expectedReceipt;
  } else if (draft.dropReceiptId !== expectedReceipt) {
    return { ok: false, reason: 'DROP_RECEIPT_INCONSISTENT' };
  }
  if (!isLegacy && values.stateTag !== computeStateTag(draft)) {
    return { ok: false, reason: 'STATE_TAG_MISMATCH' };
  }

  // Seeing a terminal state claims NOTHING locally: its candidate stays
  // UNCONFIRMED and re-derivable until the host durable ledger confirms a
  // claim. A pre-kill branch replayed afterwards re-derives the identical
  // receipt + payloadDigest, which the host insert-if-absent dedupes.
  return { ok: true, state: finalizeState(draft) };
}

function validateEventBinding(state, values, present) {
  if (present.has('expectedRevision')) {
    if (!isSafeInt(values.expectedRevision, 0, MAX_SAFE_INT)) {
      return { ok: false, reason: 'INVALID_REVISION' };
    }
    if (nz(values.expectedRevision) !== state.revision) {
      return { ok: false, reason: 'STALE_REVISION' };
    }
  }
  if (present.has('encounterId') && values.encounterId !== state.encounterId) {
    return { ok: false, reason: 'BINDING_MISMATCH' };
  }
  if (present.has('accountId') && values.accountId !== state.accountId) {
    return { ok: false, reason: 'BINDING_MISMATCH' };
  }
  if (present.has('saveRevision')) {
    if (!isSafeInt(values.saveRevision, 0, MAX_SAFE_INT)) {
      return { ok: false, reason: 'INVALID_SAVE_REVISION' };
    }
    if (state.saveRevision === null || nz(values.saveRevision) !== state.saveRevision) {
      return { ok: false, reason: 'STALE_SAVE_REVISION' };
    }
  }
  return { ok: true };
}

function validateEventTime(state, rawTime) {
  if (!isSafeInt(rawTime, 0, Number.MAX_SAFE_INTEGER)) {
    return { ok: false, reason: 'INVALID_TIMESTAMP' };
  }
  if (rawTime > MAX_CLOCK_MS) return { ok: false, reason: 'CLOCK_LIMIT_EXCEEDED' };
  if (rawTime < state.lastTimeMs) return { ok: false, reason: 'NON_MONOTONIC_TIME' };
  return { ok: true, timeMs: nz(rawTime) };
}

// Builds the (always UNCONFIRMED, always re-derivable) drop candidate for a
// defeated state. Pure and stateless: the kill transition, a pre-kill replay
// and a terminal-state re-derivation all produce the same receiptId,
// payloadDigest and candidateDrops. Nothing here consumes or claims the
// candidate; expectedSaveRevision is only the host CAS condition and may be
// refreshed on retry without changing receipt or payload identity.
function dropCandidateFor(state) {
  const candidateDrops = canonicalCandidateDrops(state.bossId);
  const payloadDigest = payloadDigestFor(
    state.dropReceiptId, state.bossId, state.maxHp,
    state.encounterId, state.accountId, candidateDrops,
  );
  return {
    receiptId: state.dropReceiptId,
    payloadDigest,
    bossId: state.bossId,
    maxHp: state.maxHp,
    encounterId: state.encounterId,
    accountId: state.accountId,
    // Receipt basis is the immutable encounter identity; saveRevision is a
    // separate CAS condition for the host ledger claim, never receipt or
    // payloadDigest input.
    receiptBasis: {
      bossId: state.bossId,
      encounterId: state.encounterId,
      accountId: state.accountId,
      saveRevisionExcluded: true,
    },
    // The immutable payload the host ledger must store/compare verbatim.
    payload: {
      receiptId: state.dropReceiptId,
      payloadDigest,
      bossId: state.bossId,
      maxHp: state.maxHp,
      encounterId: state.encounterId,
      accountId: state.accountId,
      candidateDrops: candidateDrops.map((d) => ({ ...d })),
      saveRevisionExcluded: true,
    },
    saveRevision: state.saveRevision,
    expectedSaveRevision: state.saveRevision,
    nextSaveRevision: state.saveRevision === null ? null : state.saveRevision + 1,
    saveRevisionCasRefreshable: true,
    casCondition: {
      accountId: state.accountId,
      encounterId: state.encounterId,
      bossId: state.bossId,
      receiptId: state.dropReceiptId,
      payloadDigest,
      expectedSaveRevision: state.saveRevision,
      claim: 'INSERT_RECEIPT_IF_ABSENT',
    },
    // Terminal revision is the kill transition's revision (no transition is
    // legal after defeat), so re-derivation reconstructs the same pair.
    expectedRevision: state.revision > 0 ? state.revision - 1 : 0,
    nextRevision: state.revision,
    ownership: 'SINGLE_CLAIM',
    claimAuthority: 'HOST_DURABLE_LEDGER_ONLY',
    status: 'CANDIDATE_PENDING_HOST_LEDGER',
    // Unconfirmed vs already-paid are distinct: local derivation confirms
    // neither a claim nor a payment, however many times it is repeated.
    claimState: DROP_CLAIM_STATES.UNCONFIRMED,
    rederivable: true,
    retryable: true,
    retryPolicy: 'REDERIVE_SAME_RECEIPT_AND_PAYLOAD_DIGEST_THEN_HOST_READBACK_OR_INSERT_IF_ABSENT',
    localClaimConsumed: false,
    durableClaimConfirmed: false,
    alreadyPaid: false,
    hostReadbackRequiredBeforeAlreadyPaid: true,
    // Candidate vs payment: drops below are NOT granted. The host must claim
    // receiptId insert-if-absent in its persistent ledger (under the
    // expectedSaveRevision CAS) before paying anything; only that host step
    // may flip applied/verified, which this module never does.
    candidateDrops,
    actualDrops: [],
    paymentStatus: 'NOT_PAID_PENDING_HOST_LEDGER',
    hostLedgerClaimRequired: true,
    hostLedgerContract: {
      ...DROP_HOST_LEDGER_CONTRACT,
      candidateBindingRequired: [...DROP_HOST_LEDGER_CONTRACT.candidateBindingRequired],
      hostRecordRequiredFields: [...DROP_HOST_LEDGER_CONTRACT.hostRecordRequiredFields],
      hostRecordRequiredFieldsWhenPaid: [
        ...DROP_HOST_LEDGER_CONTRACT.hostRecordRequiredFieldsWhenPaid,
      ],
    },
    applied: false,
    verified: false,
  };
}

// Re-derives the UNCONFIRMED drop candidate from a terminal defeated state.
// This is the recovery path after a host CAS failure, interruption or lost
// response: it claims and pays nothing, consumes nothing, and always yields
// the identical receiptId + payloadDigest + candidateDrops, so the host can
// retry its insert-if-absent claim or read its ledger receipt back and
// classify the outcome. Non-terminal states have no candidate yet.
export function rederiveDropCandidate(state) {
  try {
    const v = validateState(state);
    if (!v.ok) return fail(v.reason);
    if (!v.state.defeated) return fail('DROP_NOT_AVAILABLE', v.state);
    const dropCandidate = dropCandidateFor(v.state);
    return deepFreeze({
      ok: true,
      phase: v.state.phase,
      enraged: v.state.enraged,
      defeated: true,
      guaranteedDrops: [],
      actualDrops: [],
      candidateDrops: dropCandidate.candidateDrops.map((d) => ({ ...d })),
      dropStatus: 'CANDIDATE_REDERIVED_UNCONFIRMED',
      dropCandidate,
      claimState: DROP_CLAIM_STATES.UNCONFIRMED,
      rederivable: true,
      revision: v.state.revision,
      state: v.state,
      applied: false,
      verified: false,
    });
  } catch {
    return fail('INVALID_INPUT_FAIL_CLOSED');
  }
}

function readbackResult(classification, fields) {
  return deepFreeze({
    ok: classification !== DROP_READBACK_CLASSIFICATIONS.MISMATCH_HOLD,
    classification,
    guaranteedDrops: [],
    actualDrops: [],
    rederivable: true,
    // This module never applies or verifies, even when the host readback
    // reports PAID: applied/verified describe this module, not the host.
    applied: false,
    verified: false,
    ...fields,
  });
}

function readbackHold(reason, receiptId = null, payloadDigest = null, candidateDrops = [],
  bindingComplete = false) {
  return readbackResult(DROP_READBACK_CLASSIFICATIONS.MISMATCH_HOLD, {
    reason,
    receiptId,
    payloadDigest,
    candidateDrops: candidateDrops.map((d) => ({ ...d })),
    claimState: DROP_CLAIM_STATES.UNCONFIRMED,
    hostReceiptStatus: null,
    retryable: false,
    hold: true,
    bindingComplete,
    hostLedgerRecordComplete: false,
    claimOwnership: null,
    // A hold forbids both a fresh insert and any payment until the
    // candidate/record discrepancy is resolved against the durable ledger.
    reinsertionForbidden: true,
    paymentRecovery: null,
    paymentRecoveryRetryable: false,
    nextAction: 'HOLD_DO_NOT_INSERT_OR_PAY',
    durableClaimConfirmed: false,
    alreadyPaid: false,
    paymentConfirmedByHostReadback: false,
  });
}

// Descriptor-safe deep equality against canonical plain data (the shape
// dropCandidateFor issues). Accessors are rejected without invoking
// getters, unknown/symbol keys and sparse/extra array keys are rejected,
// and primitives must match exactly (-0 is not canonical 0).
function canonicalDataEqual(actual, expected) {
  if (expected === null || typeof expected !== 'object') {
    return Object.is(actual, expected);
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual)) return false;
    const lengthDesc = Object.getOwnPropertyDescriptor(actual, 'length');
    if (!lengthDesc || 'get' in lengthDesc || 'set' in lengthDesc
      || lengthDesc.value !== expected.length) {
      return false;
    }
    for (const key of Reflect.ownKeys(actual)) {
      if (key === 'length') continue;
      if (typeof key !== 'string' || !/^(0|[1-9][0-9]*)$/.test(key)
        || Number(key) >= expected.length) {
        return false;
      }
    }
    for (let i = 0; i < expected.length; i += 1) {
      const desc = Object.getOwnPropertyDescriptor(actual, String(i));
      if (!desc || 'get' in desc || 'set' in desc) return false;
      if (!canonicalDataEqual(desc.value, expected[i])) return false;
    }
    return true;
  }
  const inspected = inspectPlainObject(actual, new Set(Object.keys(expected)));
  if (!inspected.ok || inspected.present.size !== Object.keys(expected).length) return false;
  return Object.keys(expected).every(
    (key) => canonicalDataEqual(inspected.values[key], expected[key]),
  );
}

// A candidate confirms nothing unless it is the COMPLETE canonical bound
// candidate: every top-level and nested field exactly as dropCandidateFor
// issues it for (bossId, maxHp, encounterId, accountId, saveRevision,
// nextRevision), with encounter/account binding present. Partial, minimal,
// unbound or forged candidates all hold (닷 8124306156).
function validateCanonicalCandidate(cand) {
  const cv = cand.values;
  const receiptId = isSafeString(cv.receiptId, 128) ? cv.receiptId : null;
  const payloadDigest = isSafeString(cv.payloadDigest, 128) ? cv.payloadDigest : null;
  if (cand.present.size !== DROP_CANDIDATE_KEYS.size) {
    return { ok: false, reason: 'CANDIDATE_INCOMPLETE', receiptId, payloadDigest };
  }
  if (!isSafeString(cv.bossId)
    || !Object.prototype.hasOwnProperty.call(GUARANTEED_REWARD_TABLE, cv.bossId)
    || !isSafeInt(cv.maxHp, 1, MAX_SAFE_INT)) {
    return { ok: false, reason: 'INVALID_CANDIDATE', receiptId, payloadDigest };
  }
  if (!isSafeString(cv.encounterId, 128) || !isSafeString(cv.accountId, 128)) {
    return { ok: false, reason: 'CANDIDATE_BINDING_INCOMPLETE', receiptId, payloadDigest };
  }
  if (!isSafeInt(cv.saveRevision, 0, MAX_SAFE_INT - 1)
    || !isSafeInt(cv.nextRevision, 1, MAX_SAFE_INT)) {
    return { ok: false, reason: 'INVALID_CANDIDATE', receiptId, payloadDigest };
  }
  const expected = dropCandidateFor({
    bossId: cv.bossId,
    maxHp: nz(cv.maxHp),
    encounterId: cv.encounterId,
    accountId: cv.accountId,
    saveRevision: nz(cv.saveRevision),
    revision: nz(cv.nextRevision),
    dropReceiptId: receiptFor({
      bossId: cv.bossId, maxHp: cv.maxHp,
      encounterId: cv.encounterId, accountId: cv.accountId,
    }),
  });
  for (const key of DROP_CANDIDATE_KEYS) {
    if (!canonicalDataEqual(cv[key], expected[key])) {
      return {
        ok: false, reason: 'CANDIDATE_NOT_CANONICAL', receiptId, payloadDigest,
        candidateDrops: expected.candidateDrops,
      };
    }
  }
  return { ok: true, candidate: expected };
}

// Pure classification of a durable host ledger receipt readback against a
// locally derived (UNCONFIRMED) candidate. This is the ONLY path that may
// conclude claimed/already-paid, and only from complete evidence on BOTH
// sides (닷 8124306156):
//   candidate not complete canonical bound -> MISMATCH_HOLD
//   hostReceipt === null (complete candidate)
//                               -> UNCONFIRMED_RETRYABLE (no durable claim
//                                  found; insert-if-absent may be retried)
//   complete host record, status/claimState/paymentStatus =
//     CLAIMED/CLAIMED/CLAIMED_UNPAID + full binding/digest/drops/txn match
//                               -> CLAIMED_UNPAID (durable claim ownership;
//                                  resume exactly-once payment under the
//                                  existing claim, NEVER re-insert)
//     PAID/PAID/PAID + full match + paidAtMs
//                               -> ALREADY_PAID (never re-pay)
//   any required host field omitted/forged/mismatched, alias-only or
//   inconsistent status, malformed optional field, or malformed input
//                               -> MISMATCH_HOLD (never insert, never pay)
// saveRevision values in the host record are CAS bookkeeping and never
// affect identity, but present optional fields are still validated.
// Inputs are read descriptor-safely (accessors rejected without invoking
// getters, unknown/symbol fields rejected, throwing Proxy traps fail
// closed to MISMATCH_HOLD). applied/verified stay false always.
export function classifyHostDropReceiptReadback(candidate, hostReceipt) {
  try {
    const cand = inspectPlainObject(candidate, DROP_CANDIDATE_KEYS);
    if (!cand.ok) return readbackHold('INVALID_CANDIDATE');
    const validated = validateCanonicalCandidate(cand);
    if (!validated.ok) {
      return readbackHold(
        validated.reason, validated.receiptId, validated.payloadDigest,
        validated.candidateDrops || [],
      );
    }
    const cv = validated.candidate;
    const candidateDrops = cv.candidateDrops;

    if (hostReceipt === null) {
      return readbackResult(DROP_READBACK_CLASSIFICATIONS.UNCONFIRMED_RETRYABLE, {
        reason: 'NO_DURABLE_HOST_RECEIPT',
        receiptId: cv.receiptId,
        payloadDigest: cv.payloadDigest,
        candidateDrops: candidateDrops.map((d) => ({ ...d })),
        claimState: DROP_CLAIM_STATES.UNCONFIRMED,
        hostReceiptStatus: null,
        retryable: true,
        hold: false,
        bindingComplete: true,
        hostLedgerRecordComplete: false,
        claimOwnership: null,
        reinsertionForbidden: false,
        paymentRecovery: null,
        paymentRecoveryRetryable: false,
        nextAction: 'INSERT_RECEIPT_IF_ABSENT_UNDER_SAVE_REVISION_CAS',
        durableClaimConfirmed: false,
        alreadyPaid: false,
        paymentConfirmedByHostReadback: false,
      });
    }

    const host = inspectPlainObject(hostReceipt, HOST_RECEIPT_KEYS);
    if (!host.ok) {
      return readbackHold('INVALID_HOST_RECEIPT', cv.receiptId, cv.payloadDigest, candidateDrops, true);
    }
    const hv = host.values;
    const hold = (reason) => readbackHold(
      reason, cv.receiptId, cv.payloadDigest, candidateDrops, true,
    );
    // Every required durable-record field must be present: checking a
    // field only when both sides carry it is exactly the omission hole
    // 닷 8124306156 reproduced, so absence holds before any comparison.
    for (const key of DROP_HOST_LEDGER_CONTRACT.hostRecordRequiredFields) {
      if (!host.present.has(key)) return hold('HOST_RECEIPT_INCOMPLETE');
    }
    // Actual claim/payment status: all three fields, exact canonical
    // combination. Alias values (ALREADY_PAID etc.) and single-field
    // status are not evidence of a durable claim or payment.
    let hostStatus = null;
    if (hv.status === 'PAID' && hv.claimState === 'PAID' && hv.paymentStatus === 'PAID') {
      hostStatus = DROP_CLAIM_STATES.PAID;
    } else if (hv.status === 'CLAIMED' && hv.claimState === 'CLAIMED'
      && hv.paymentStatus === 'CLAIMED_UNPAID') {
      hostStatus = DROP_CLAIM_STATES.CLAIMED;
    } else {
      return hold('INVALID_HOST_RECEIPT_STATUS');
    }
    if (hostStatus === DROP_CLAIM_STATES.PAID && !host.present.has('paidAtMs')) {
      return hold('HOST_RECEIPT_INCOMPLETE');
    }
    // Full binding/digest/drops/transaction match against the canonical
    // candidate. transactionId is the host ledger transaction that owns
    // the claim; without it there is no durable ownership to resume.
    if (hv.receiptId !== cv.receiptId || hv.payloadDigest !== cv.payloadDigest) {
      return hold('HOST_RECEIPT_PAYLOAD_MISMATCH');
    }
    if (hv.bossId !== cv.bossId || hv.encounterId !== cv.encounterId
      || hv.accountId !== cv.accountId || hv.maxHp !== cv.maxHp) {
      return hold('HOST_RECEIPT_BINDING_MISMATCH');
    }
    if (!isSafeString(hv.transactionId, 128)) return hold('INVALID_HOST_RECEIPT');
    const hostDrops = inspectDropList(hv.candidateDrops);
    if (!hostDrops.ok || !dropsEqual(hostDrops.drops, candidateDrops)) {
      return hold('HOST_RECEIPT_DROPS_MISMATCH');
    }
    if (!isSafeInt(hv.claimedAtMs, 0, Number.MAX_SAFE_INTEGER)) {
      return hold('INVALID_HOST_RECEIPT');
    }
    if (hostStatus === DROP_CLAIM_STATES.PAID) {
      if (!isSafeInt(hv.paidAtMs, 0, Number.MAX_SAFE_INTEGER)
        || hv.paidAtMs < hv.claimedAtMs) {
        return hold('INVALID_HOST_RECEIPT');
      }
    } else if (host.present.has('paidAtMs') && hv.paidAtMs !== null) {
      return hold('INVALID_HOST_RECEIPT_STATUS');
    }
    // Optional fields are validated whenever present; a present null is
    // omission in disguise and holds, except the CLAIMED paid* markers
    // handled above/below which must be absent-or-null until payment.
    for (const key of ['drops', 'payloadDrops']) {
      if (!host.present.has(key)) continue;
      const aliasDrops = inspectDropList(hv[key]);
      if (!aliasDrops.ok || !dropsEqual(aliasDrops.drops, candidateDrops)) {
        return hold('HOST_RECEIPT_DROPS_MISMATCH');
      }
    }
    for (const key of ['saveRevision', 'expectedSaveRevision', 'claimedSaveRevision']) {
      if (host.present.has(key) && !isSafeInt(hv[key], 0, MAX_SAFE_INT)) {
        return hold('INVALID_HOST_RECEIPT');
      }
    }
    if (host.present.has('paidSaveRevision')) {
      if (hostStatus === DROP_CLAIM_STATES.CLAIMED) {
        if (hv.paidSaveRevision !== null) return hold('INVALID_HOST_RECEIPT_STATUS');
      } else if (!isSafeInt(hv.paidSaveRevision, 0, MAX_SAFE_INT)) {
        return hold('INVALID_HOST_RECEIPT');
      }
    }
    for (const key of ['revision', 'expectedRevision', 'nextRevision']) {
      if (host.present.has(key) && !isSafeInt(hv[key], 0, MAX_SAFE_INT)) {
        return hold('INVALID_HOST_RECEIPT');
      }
    }
    if (host.present.has('expectedRevision') && host.present.has('nextRevision')
      && hv.nextRevision !== hv.expectedRevision + 1) {
      return hold('INVALID_HOST_RECEIPT');
    }
    for (const key of ['ledgerId', 'hostLedgerId']) {
      if (host.present.has(key) && !isSafeString(hv[key], 128)) {
        return hold('INVALID_HOST_RECEIPT');
      }
    }
    if (host.present.has('applied')) {
      if (typeof hv.applied !== 'boolean'
        || (hostStatus === DROP_CLAIM_STATES.PAID && hv.applied !== true)
        || (hostStatus === DROP_CLAIM_STATES.CLAIMED && hv.applied !== false)) {
        return hold('INVALID_HOST_RECEIPT_STATUS');
      }
    }
    if (host.present.has('verified') && typeof hv.verified !== 'boolean') {
      return hold('INVALID_HOST_RECEIPT');
    }

    const claimOwnership = {
      receiptId: cv.receiptId,
      accountId: cv.accountId,
      encounterId: cv.encounterId,
      bossId: cv.bossId,
      transactionId: hv.transactionId,
      claimState: hostStatus,
    };
    if (hostStatus === DROP_CLAIM_STATES.PAID) {
      return readbackResult(DROP_READBACK_CLASSIFICATIONS.ALREADY_PAID, {
        reason: 'DURABLE_HOST_RECEIPT_PAID',
        receiptId: cv.receiptId,
        payloadDigest: cv.payloadDigest,
        candidateDrops: candidateDrops.map((d) => ({ ...d })),
        claimState: DROP_CLAIM_STATES.PAID,
        hostReceiptStatus: DROP_CLAIM_STATES.PAID,
        retryable: false,
        hold: false,
        bindingComplete: true,
        hostLedgerRecordComplete: true,
        claimOwnership,
        reinsertionForbidden: true,
        paymentRecovery: null,
        paymentRecoveryRetryable: false,
        nextAction: 'NONE_ALREADY_PAID_DO_NOT_REPAY',
        durableClaimConfirmed: true,
        alreadyPaid: true,
        paymentConfirmedByHostReadback: true,
      });
    }
    return readbackResult(DROP_READBACK_CLASSIFICATIONS.CLAIMED_UNPAID, {
      reason: 'DURABLE_HOST_RECEIPT_CLAIMED_UNPAID',
      receiptId: cv.receiptId,
      payloadDigest: cv.payloadDigest,
      candidateDrops: candidateDrops.map((d) => ({ ...d })),
      claimState: DROP_CLAIM_STATES.CLAIMED,
      hostReceiptStatus: DROP_CLAIM_STATES.CLAIMED,
      // Not retryable as an insert: the durable claim already exists and
      // owns the payment. Only the payment step itself may be resumed,
      // exactly once, via the host CAS CLAIMED -> PAID on transactionId;
      // CAS failure / ACK loss / reconnect re-read this record first.
      retryable: false,
      hold: false,
      bindingComplete: true,
      hostLedgerRecordComplete: true,
      claimOwnership,
      reinsertionForbidden: true,
      paymentRecovery: 'EXACTLY_ONCE_CAS_CLAIMED_TO_PAID_ON_TRANSACTION_ID',
      paymentRecoveryRetryable: true,
      nextAction: 'RESUME_PAYMENT_UNDER_EXISTING_DURABLE_CLAIM',
      durableClaimConfirmed: true,
      alreadyPaid: false,
      paymentConfirmedByHostReadback: false,
    });
  } catch {
    return readbackHold('INVALID_INPUT_FAIL_CLOSED');
  }
}

export const classifyDropReceiptReadback = classifyHostDropReceiptReadback;

export function createBossPhaseState(options) {
  try {
    const inspected = inspectPlainObject(options, CREATE_KEYS);
    if (!inspected.ok) {
      return fail(inspected.reason === 'INVALID_OBJECT' ? 'INVALID_OPTIONS' : inspected.reason);
    }
    const { values, present } = inspected;
    if (!present.has('bossId') || !present.has('maxHp')) {
      return fail('MISSING_REQUIRED_FIELD');
    }
    if (!isSafeString(values.bossId)
      || !Object.prototype.hasOwnProperty.call(GUARANTEED_REWARD_TABLE, values.bossId)) {
      return fail('UNKNOWN_BOSS_ID');
    }
    if (!isSafeInt(values.maxHp, 1, MAX_SAFE_INT)) return fail('INVALID_MAX_HP');
    const bindingPresent = ['encounterId', 'accountId', 'saveRevision']
      .filter((k) => present.has(k)).length;
    if (bindingPresent !== 0 && bindingPresent !== 3) return fail('INVALID_BINDING');
    const encounterId = bindingPresent === 3 ? values.encounterId : null;
    const accountId = bindingPresent === 3 ? values.accountId : null;
    const saveRevision = bindingPresent === 3 ? values.saveRevision : null;
    if (!validateBindingValues(encounterId, accountId, saveRevision)
      || (bindingPresent === 3 && encounterId === null)) {
      return fail('INVALID_BINDING');
    }
    return finalizeState({
      version: MODULE_VERSION,
      bossId: values.bossId,
      maxHp: nz(values.maxHp),
      currentHp: nz(values.maxHp),
      phase: 1,
      enraged: false,
      defeated: false,
      patternReadyAtMs: {
        cleave: 0,
        meteor_rain: 0,
        shadow_nova: 0,
        cataclysm_enrage: 0,
      },
      lastTimeMs: 0,
      encounterId,
      accountId,
      saveRevision: saveRevision === null ? null : nz(saveRevision),
      revision: 0,
      reachedPhaseMask: 1,
      dropIssued: false,
      dropReceiptId: null,
    });
  } catch {
    return fail('INVALID_INPUT_FAIL_CLOSED');
  }
}

export function updateBossHp(state, event) {
  try {
    const v = validateState(state);
    if (!v.ok) return fail(v.reason);
    const inspected = inspectPlainObject(event, UPDATE_EVENT_KEYS);
    if (!inspected.ok) {
      return fail(
        inspected.reason === 'INVALID_OBJECT' ? 'INVALID_EVENT_OBJECT' : inspected.reason,
        v.state,
      );
    }
    const { values, present } = inspected;
    if (!present.has('newHp') || !isSafeInt(values.newHp, 0, v.state.maxHp)) {
      return fail('INVALID_HP_VALUE', v.state);
    }
    let timeMs = v.state.lastTimeMs;
    if (present.has('timeMs')) {
      const t = validateEventTime(v.state, values.timeMs);
      if (!t.ok) return fail(t.reason, v.state, { maxTimeMs: MAX_CLOCK_MS });
      timeMs = t.timeMs;
    }
    const binding = validateEventBinding(v.state, values, present);
    if (!binding.ok) return fail(binding.reason, v.state);
    // Terminal defeat is final: HP 1 (resurrection) or any further HP event
    // on a defeated boss changes nothing. It still re-derives the identical
    // UNCONFIRMED candidate (same receiptId + payloadDigest), so a retry
    // after a host CAS failure / lost response is never blocked locally and
    // is never mistaken for already-paid; only host readback can say that.
    if (v.state.defeated) {
      const dropCandidate = dropCandidateFor(v.state);
      return fail('TERMINAL_DEFEATED', v.state, {
        candidateDrops: dropCandidate.candidateDrops.map((d) => ({ ...d })),
        dropStatus: 'CANDIDATE_REDERIVED_UNCONFIRMED',
        dropCandidate,
        claimState: DROP_CLAIM_STATES.UNCONFIRMED,
        rederivable: true,
      });
    }
    if (v.state.revision >= MAX_SAFE_INT) return fail('REVISION_LIMIT_EXCEEDED', v.state);

    const next = draftFrom(v.state);
    next.lastTimeMs = timeMs;
    next.currentHp = nz(values.newHp);
    next.revision = v.state.revision + 1;

    const hpPct = (next.currentHp / next.maxHp) * 100;
    const candidatePhase = computePhaseFromHpPct(hpPct);
    const phaseChanged = candidatePhase > next.phase;
    // Monotonic non-regression: even if boss heals, phase never drops back.
    if (candidatePhase > next.phase) next.phase = candidatePhase;
    next.reachedPhaseMask = (1 << next.phase) - 1;
    next.enraged = next.phase === 4;

    // guaranteedDrops/actualDrops are ALWAYS [] here: this module pays
    // nothing. A kill only derives a candidate (candidateDrops) that the
    // host persistent ledger must claim exactly once before any real grant.
    // Derivation consumes nothing locally: replaying this same pre-kill
    // state re-derives the identical UNCONFIRMED receipt + payloadDigest.
    let candidateDrops = [];
    let dropCandidate = null;
    let dropStatus = 'NONE';
    if (next.currentHp === 0) {
      if (next.saveRevision !== null && next.saveRevision >= MAX_SAFE_INT) {
        return fail('SAVE_REVISION_LIMIT_EXCEEDED', v.state);
      }
      next.defeated = true;
      // dropIssued marks "terminal candidate derivable", not claimed/paid.
      next.dropIssued = true;
      next.dropReceiptId = receiptFor(next);
      candidateDrops = canonicalCandidateDrops(next.bossId);
      dropStatus = 'CANDIDATE_PENDING_HOST_LEDGER';
    }

    const nextState = finalizeState(next);
    if (dropStatus === 'CANDIDATE_PENDING_HOST_LEDGER') {
      dropCandidate = dropCandidateFor(nextState);
    }
    return deepFreeze({
      ok: true,
      hpPct,
      phase: nextState.phase,
      phaseChanged,
      enraged: nextState.enraged,
      defeated: nextState.defeated,
      guaranteedDrops: [],
      actualDrops: [],
      candidateDrops,
      dropStatus,
      dropCandidate,
      claimState: dropCandidate ? DROP_CLAIM_STATES.UNCONFIRMED : null,
      rederivable: dropCandidate !== null,
      revision: nextState.revision,
      state: nextState,
      applied: false,
      verified: false,
    });
  } catch {
    return fail('INVALID_INPUT_FAIL_CLOSED');
  }
}

export function triggerBossPattern(state, event) {
  try {
    const v = validateState(state);
    if (!v.ok) return fail(v.reason);
    const inspected = inspectPlainObject(event, TRIGGER_EVENT_KEYS);
    if (!inspected.ok) {
      return fail(
        inspected.reason === 'INVALID_OBJECT' ? 'INVALID_EVENT_OBJECT' : inspected.reason,
        v.state,
      );
    }
    const { values, present } = inspected;
    if (!present.has('patternId') || !isSafeString(values.patternId)
      || !Object.prototype.hasOwnProperty.call(BOSS_PATTERNS, values.patternId)) {
      return fail('UNKNOWN_PATTERN_ID', v.state);
    }
    if (!present.has('timeMs')) return fail('INVALID_TIMESTAMP', v.state);
    const t = validateEventTime(v.state, values.timeMs);
    if (!t.ok) return fail(t.reason, v.state, { maxTimeMs: MAX_CLOCK_MS });
    const binding = validateEventBinding(v.state, values, present);
    if (!binding.ok) return fail(binding.reason, v.state);
    if (v.state.defeated) {
      // No pattern fires, but the UNCONFIRMED candidate remains re-derivable
      // from the terminal state exactly as on the kill transition.
      const dropCandidate = dropCandidateFor(v.state);
      return fail('BOSS_DEFEATED', v.state, {
        candidateDrops: dropCandidate.candidateDrops.map((d) => ({ ...d })),
        dropStatus: 'CANDIDATE_REDERIVED_UNCONFIRMED',
        dropCandidate,
        claimState: DROP_CLAIM_STATES.UNCONFIRMED,
        rederivable: true,
      });
    }

    const spec = BOSS_PATTERNS[values.patternId];
    if (v.state.phase < spec.minPhase) return fail('PHASE_LOCKED_PATTERN', v.state);
    if (t.timeMs < v.state.patternReadyAtMs[spec.id]) {
      return fail('PATTERN_ON_COOLDOWN', v.state, {
        readyAtMs: v.state.patternReadyAtMs[spec.id],
      });
    }
    if (v.state.revision >= MAX_SAFE_INT) return fail('REVISION_LIMIT_EXCEEDED', v.state);

    // t.timeMs <= MAX_CLOCK_MS guarantees this stays <= MAX_SAFE_INTEGER.
    const nextReadyAtMs = t.timeMs + spec.cooldownMs;
    if (!Number.isSafeInteger(nextReadyAtMs)) {
      return fail('CLOCK_LIMIT_EXCEEDED', v.state, { maxTimeMs: MAX_CLOCK_MS });
    }
    const next = draftFrom(v.state);
    next.lastTimeMs = t.timeMs;
    next.patternReadyAtMs[spec.id] = nextReadyAtMs;
    next.revision = v.state.revision + 1;
    const nextState = finalizeState(next);
    return deepFreeze({
      ok: true,
      triggeredPatternId: spec.id,
      guaranteedDrops: [],
      actualDrops: [],
      candidateDrops: [],
      dropCandidate: null,
      nextReadyAtMs,
      phase: nextState.phase,
      enraged: nextState.enraged,
      defeated: nextState.defeated,
      revision: nextState.revision,
      state: nextState,
      applied: false,
      verified: false,
    });
  } catch {
    return fail('INVALID_INPUT_FAIL_CLOSED');
  }
}
