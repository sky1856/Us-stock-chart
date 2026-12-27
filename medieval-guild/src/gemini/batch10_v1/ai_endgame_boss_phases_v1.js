// ai_endgame_boss_phases_v1.js
// Pure ES module (0 imports, 0 external URLs, no unseeded RNG)
// Act 2 ~ Final boss phase FSM: HP 75% / 50% / 25% transitions, non-regressing, pattern cooldowns, enrage, guaranteed drops
//
// Hardening notes (닷 #839 · 8114745497):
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
// - Clock is capped so pattern readyAt can never overflow MAX_SAFE_INTEGER.
// - createBossPhaseState has NO silent defaults: bossId/maxHp are required and
//   invalid input fails closed instead of substituting act2_warlord/10000.
// - Optional encounter binding (encounterId + accountId + saveRevision, all-or-none):
//   encounterId/accountId are bound into the drop receipt; saveRevision is NOT
//   (CAS condition only). Events may echo expectedRevision / binding; a
//   mismatch is rejected as stale CAS / binding mismatch before any candidate.
// - Guaranteed drops are claimed exactly once per receipt in this process:
//   replaying the same initial state into HP 0 cannot issue the drop twice.
//   The returned dropCandidate carries receiptId + expectedRevision/nextRevision +
//   expectedSaveRevision/casCondition so the host can persist it with a
//   single-claim CAS; that host
//   store is the authority across restarts. Hence applied/verified stay false:
//   this module never applies inventory or verifies host persistence.
// - Phase/enraged/defeated/cooldown/receipt consistency is validated, and states
//   issued by this module carry an integrity tag so a cloned state with a forged
//   phase/enraged/HP/revision/binding is rejected. The tag is tamper-evidence,
//   not authentication (no secret); the host must still verify persisted state.
// - Input is read through own-property descriptors only: accessor properties are
//   rejected without invoking getters, unknown/symbol fields are rejected, and
//   any Proxy trap that throws fails closed instead of propagating.

export const MODULE_ID = 'ai_endgame_boss_phases_v1';
export const MODULE_VERSION = '1.2.0';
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

// In-process single-claim registry for drop receipts. Bounded and fail-closed:
// when full, new drops are refused rather than evicting a claimed receipt.
export const MAX_DROP_RECEIPTS = 100000;
const issuedDropReceipts = new Set();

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

  const cleanState = finalizeState(draft);
  if (cleanState.defeated && issuedDropReceipts.size < MAX_DROP_RECEIPTS) {
    // Seeing a terminal state claims its receipt here too, so a pre-kill
    // branch replayed afterwards cannot issue the drop again.
    issuedDropReceipts.add(cleanState.dropReceiptId);
  }
  return { ok: true, state: cleanState };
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

function dropCandidateFor(state, status, expectedRevision, candidateDrops = []) {
  return {
    receiptId: state.dropReceiptId,
    bossId: state.bossId,
    encounterId: state.encounterId,
    accountId: state.accountId,
    // Receipt basis is the immutable encounter identity; saveRevision is a
    // separate CAS condition for the host ledger claim, never receipt input.
    receiptBasis: {
      bossId: state.bossId,
      encounterId: state.encounterId,
      accountId: state.accountId,
      saveRevisionExcluded: true,
    },
    saveRevision: state.saveRevision,
    expectedSaveRevision: state.saveRevision,
    nextSaveRevision: state.saveRevision === null ? null : state.saveRevision + 1,
    casCondition: {
      accountId: state.accountId,
      encounterId: state.encounterId,
      bossId: state.bossId,
      receiptId: state.dropReceiptId,
      expectedSaveRevision: state.saveRevision,
      claim: 'INSERT_RECEIPT_IF_ABSENT',
    },
    expectedRevision,
    nextRevision: state.revision,
    ownership: 'SINGLE_CLAIM',
    status,
    // Candidate vs payment: drops below are NOT granted. The host must claim
    // receiptId insert-if-absent in its persistent ledger (under the
    // expectedSaveRevision CAS) before paying anything; only that host step
    // may flip applied/verified, which this module never does.
    candidateDrops: candidateDrops.map((d) => ({ ...d })),
    actualDrops: [],
    paymentStatus: 'NOT_PAID_PENDING_HOST_LEDGER',
    hostLedgerClaimRequired: true,
    applied: false,
    verified: false,
  };
}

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
    // Terminal defeat is final: HP 1 (resurrection), HP 0 replay, or any
    // further HP event on a defeated boss is a contradiction.
    if (v.state.defeated) return fail('TERMINAL_DEFEATED', v.state);
    const binding = validateEventBinding(v.state, values, present);
    if (!binding.ok) return fail(binding.reason, v.state);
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
    // nothing. A kill only mints a candidate (candidateDrops) that the host
    // persistent ledger must claim exactly once before any real grant.
    let candidateDrops = [];
    let dropCandidate = null;
    let dropStatus = 'NONE';
    if (next.currentHp === 0) {
      if (next.saveRevision !== null && next.saveRevision >= MAX_SAFE_INT) {
        return fail('SAVE_REVISION_LIMIT_EXCEEDED', v.state);
      }
      next.defeated = true;
      next.dropIssued = true;
      next.dropReceiptId = receiptFor(next);
      if (issuedDropReceipts.has(next.dropReceiptId)) {
        const terminalState = finalizeState(next);
        return fail('DROP_ALREADY_ISSUED', terminalState, {
          hpPct,
          phaseChanged,
          dropStatus: 'ALREADY_ISSUED',
          dropCandidate: dropCandidateFor(terminalState, 'ALREADY_CLAIMED', v.state.revision),
        });
      }
      if (issuedDropReceipts.size >= MAX_DROP_RECEIPTS) {
        return fail('DROP_REGISTRY_FULL', v.state);
      }
      issuedDropReceipts.add(next.dropReceiptId);
      candidateDrops = GUARANTEED_REWARD_TABLE[next.bossId].map((d) => ({ ...d }));
      dropStatus = 'CANDIDATE_PENDING_HOST_LEDGER';
    }

    const nextState = finalizeState(next);
    if (dropStatus === 'CANDIDATE_PENDING_HOST_LEDGER') {
      dropCandidate = dropCandidateFor(
        nextState, 'CANDIDATE_PENDING_HOST_LEDGER', v.state.revision, candidateDrops,
      );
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
    if (v.state.defeated) return fail('BOSS_DEFEATED', v.state);
    const binding = validateEventBinding(v.state, values, present);
    if (!binding.ok) return fail(binding.reason, v.state);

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
