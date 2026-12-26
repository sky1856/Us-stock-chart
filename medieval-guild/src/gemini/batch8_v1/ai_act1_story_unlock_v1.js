/**
 * ai_act1_story_unlock_v1.js
 * Dark Salt Batch 8 — Act 1 3-step story <-> skill unlock FSM
 * and Goddess Lantern (여신의 등불) 3-stage monotonic evolution.
 *
 * v1.1.0 security contract (DOT P0):
 * - A receipt is only a claim. `verified` must be true, but that boolean is
 *   never evidence by itself and cannot unlock anything.
 * - Every transition also needs a host context built by trusted host code
 *   from its own session/ledger. The host event must exactly match the
 *   receipt payload and bind namespace, kind, host event, account, save,
 *   expected save revision, expected pre-state digest, and from/to step or
 *   lantern stage. Lantern evolution additionally binds bossId + emberId.
 * - Never construct hostContext by copying client-supplied receipt fields;
 *   doing so would erase the trust boundary this module checks.
 * - Receipt IDs are namespaced (`act1_story` vs `goddess_lantern`). Exact
 *   replay is idempotent with no second reward. Reusing a receipt, host
 *   event, boss, or ember with a different payload is rejected.
 * - v1.2.0 candidate labelling (DOT 8090573428): a successful transition
 *   is a COMMIT_CANDIDATE only (verified:false, applied:false,
 *   candidate:true, requiresHostCas:true). The reward must not be granted
 *   until the trusted host confirms the real event and its CAS commit on
 *   (accountId, saveId, expectedSaveRevision, expectedStateDigest)
 *   succeeds; hostContext shape binding alone is not that confirmation.
 * - Validation is all-or-nothing: an invalid request returns the original
 *   state reference unchanged and consumes nothing. A valid request returns
 *   one next state containing reward/unlock, receipt consumption, and the
 *   save-revision increment together. The host must persist that state with
 *   a compare-and-swap on commit.expectedSaveRevision/state digest and
 *   grant the reward only if that commit succeeds.
 *
 * Pure ES module: no imports, no external dependencies, no randomness.
 */

export const MODULE_VERSION = '1.2.0';
export const SPEC_ID = 'dark_salt_act1_story_unlock_v1';

export const RECEIPT_NAMESPACES = Object.freeze({
  story: 'act1_story',
  lantern: 'goddess_lantern',
});

export const HOST_EVENT_KINDS = Object.freeze({
  bossEmberAbsorbed: 'boss_ember_absorbed',
});

const FORBIDDEN_KEYS = Object.freeze(new Set(['__proto__', 'constructor', 'prototype']));
const MAX_ID_LENGTH = 128;
const DIGEST_RE = /^[0-9a-f]{16}$/;

const BINDING_KEYS = Object.freeze(['accountId', 'saveId', 'saveRevision']);
const HOST_CONTEXT_KEYS = Object.freeze(['accountId', 'saveId', 'saveRevision', 'stateDigest', 'event']);
const PAYLOAD_KEYS = Object.freeze([
  'namespace',
  'receiptId',
  'hostEventId',
  'kind',
  'accountId',
  'saveId',
  'expectedSaveRevision',
  'expectedStateDigest',
  'fromStep',
  'toStep',
  'fromStage',
  'toStage',
  'bossId',
  'emberId',
]);
const RECEIPT_KEYS = Object.freeze([...PAYLOAD_KEYS, 'verified']);
const RECORD_KEYS = Object.freeze([...PAYLOAD_KEYS, 'committedSaveRevision', 'payloadDigest']);
const STATE_KEYS = Object.freeze([
  'specId',
  'moduleVersion',
  'accountId',
  'saveId',
  'initialSaveRevision',
  'saveRevision',
  'completedStep',
  'unlockedSkills',
  'lanternStage',
  'lanternStageId',
  'lanternStageLabelKo',
  'consumedReceipts',
  'absorbedEmberIds',
  'absorbedBossIds',
  'stateDigest',
]);

const freezeDeep = (value) => {
  if (value === null || typeof value !== 'object') return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) freezeDeep(value[key]);
  return value;
};

export const ACT1_STEPS = freezeDeep([
  { step: 1, id: 'cabin_heirloom_weapon', labelKo: '오두막 유품 무기', unlocksSkill: 'basic_attack', slot: 'left_click' },
  { step: 2, id: 'chief_father_skillbook', labelKo: '촌장집 아버지 기본 스킬책', unlocksSkill: 'primary_9oclock', slot: 'slot_9oclock' },
  { step: 3, id: 'plaza_shrine_lantern', labelKo: '광장 성소 초코여신 《여신의 등불》 하사', unlocksSkill: 'ultimate_12oclock', slot: 'slot_12oclock' },
]);

export const LANTERN_STAGES = freezeDeep([
  { stage: 0, id: 'none', labelKo: '미수령' },
  { stage: 1, id: 'dying_ember', labelKo: '꺼져가는 불씨' },
  { stage: 2, id: 'sacred_flame_lantern', labelKo: '성화의 등불' },
  { stage: 3, id: 'goddess_heart', labelKo: '여신의 심장' },
]);

const isPlainObject = (value) => {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
};

/**
 * Copies an exact-key plain object through data descriptors only.
 * Getters are never invoked; extra, missing, symbol, accessor, and
 * non-enumerable fields all fail closed.
 */
const snapshotObject = (value, expectedKeys) => {
  try {
    if (!isPlainObject(value)) return null;
    const keys = Reflect.ownKeys(value);
    if (keys.length !== expectedKeys.length) return null;
    const expected = new Set(expectedKeys);
    const out = {};
    for (const key of keys) {
      if (typeof key !== 'string' || !expected.has(key) || FORBIDDEN_KEYS.has(key)) return null;
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc || !desc.enumerable || !('value' in desc)) return null;
      out[key] = desc.value;
    }
    return out;
  } catch {
    return null;
  }
};

/** Copies a dense data-only array; accessor elements are never invoked. */
const snapshotArray = (value, maxLength) => {
  try {
    if (!Array.isArray(value)) return null;
    const lengthDesc = Object.getOwnPropertyDescriptor(value, 'length');
    if (!lengthDesc || !('value' in lengthDesc)) return null;
    const length = lengthDesc.value;
    if (!Number.isSafeInteger(length) || length < 0 || length > maxLength) return null;
    const keys = Reflect.ownKeys(value);
    if (keys.length !== length + 1) return null;
    const out = new Array(length);
    for (const key of keys) {
      if (key === 'length') continue;
      if (typeof key !== 'string' || !/^(0|[1-9]\d*)$/.test(key)) return null;
      const index = Number(key);
      if (!Number.isSafeInteger(index) || index < 0 || index >= length) return null;
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc || !desc.enumerable || !('value' in desc)) return null;
      out[index] = desc.value;
    }
    return out;
  } catch {
    return null;
  }
};

const isValidId = (value) => (
  typeof value === 'string'
  && value.length > 0
  && value.length <= MAX_ID_LENGTH
  && value.trim() === value
  && !FORBIDDEN_KEYS.has(value)
  // eslint-disable-next-line no-control-regex
  && !/[\u0000-\u001f\u007f]/.test(value)
);

const isRevision = (value) => Number.isSafeInteger(value) && value >= 0;
const isDigest = (value) => typeof value === 'string' && DIGEST_RE.test(value);

const canonicalize = (value) => {
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(',')}}`;
};

/**
 * Deterministic consistency digest (FNV-1a 64 over UTF-16 code units).
 * This detects payload/state inconsistency; it is not authentication.
 * Provenance comes from the trusted host event and host save head.
 */
const digestCanonical = (value) => {
  const text = canonicalize(value);
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    hash ^= BigInt(code & 0xff);
    hash = (hash * prime) & mask;
    hash ^= BigInt(code >> 8);
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
};

const payloadFrom = (source) => {
  const payload = {};
  for (const key of PAYLOAD_KEYS) payload[key] = source[key];
  return payload;
};

const payloadDigest = (payload) => digestCanonical(payloadFrom(payload));

const payloadsEqual = (a, b) => PAYLOAD_KEYS.every((key) => a[key] === b[key]);

const stateDigestFor = (stateWithoutDigest) => digestCanonical(stateWithoutDigest);

const withStateDigest = (stateWithoutDigest) => freezeDeep({
  ...stateWithoutDigest,
  stateDigest: stateDigestFor(stateWithoutDigest),
});

const failure = (reason, state, details = {}) => Object.freeze({
  ok: false,
  verified: false,
  applied: false,
  candidate: false,
  changed: false,
  idempotent: false,
  reason,
  reward: null,
  commit: null,
  state: state ?? null,
  ...details,
});

const validatePayloadShape = (payload) => {
  if (!payload) return false;
  if (!Object.values(RECEIPT_NAMESPACES).includes(payload.namespace)) return false;
  if (!isValidId(payload.receiptId) || !isValidId(payload.hostEventId)) return false;
  if (!isValidId(payload.kind) || !isValidId(payload.accountId) || !isValidId(payload.saveId)) return false;
  if (!isRevision(payload.expectedSaveRevision) || !isDigest(payload.expectedStateDigest)) return false;
  if (!Number.isSafeInteger(payload.fromStep) || !Number.isSafeInteger(payload.toStep)) return false;
  if (!Number.isSafeInteger(payload.fromStage) || !Number.isSafeInteger(payload.toStage)) return false;
  if (payload.bossId !== null && !isValidId(payload.bossId)) return false;
  if (payload.emberId !== null && !isValidId(payload.emberId)) return false;
  return true;
};

const expectedRecordShape = (index, completedStep) => {
  if (index < completedStep) {
    const step = index + 1;
    return {
      namespace: RECEIPT_NAMESPACES.story,
      kind: ACT1_STEPS[index].id,
      fromStep: index,
      toStep: step,
      fromStage: 0,
      toStage: step === 3 ? 1 : 0,
      bossId: null,
      emberId: null,
    };
  }
  const stage = index - completedStep + 2;
  return {
    namespace: RECEIPT_NAMESPACES.lantern,
    kind: HOST_EVENT_KINDS.bossEmberAbsorbed,
    fromStep: 3,
    toStep: 3,
    fromStage: stage - 1,
    toStage: stage,
    bossId: undefined, // any valid ID, checked against absorbedBossIds
    emberId: undefined, // any valid ID, checked against absorbedEmberIds
  };
};

/**
 * Full state-consistency validation. A state is trusted only as the host's
 * persisted save head; this check proves its internal ledger, skills,
 * lantern stage, account/save binding, revision chain, and digest agree.
 */
const validateState = (rawState) => {
  const state = snapshotObject(rawState, STATE_KEYS);
  if (!state) return { ok: false, reason: 'INVALID_STATE' };
  if (state.specId !== SPEC_ID) return { ok: false, reason: 'STATE_SPEC_MISMATCH' };
  if (state.moduleVersion !== MODULE_VERSION) return { ok: false, reason: 'STATE_VERSION_MISMATCH' };
  if (!isValidId(state.accountId) || !isValidId(state.saveId)) return { ok: false, reason: 'INVALID_STATE_BINDING' };
  if (!isRevision(state.initialSaveRevision) || !isRevision(state.saveRevision)) {
    return { ok: false, reason: 'INVALID_STATE_REVISION' };
  }
  if (!Number.isSafeInteger(state.completedStep) || state.completedStep < 0 || state.completedStep > 3) {
    return { ok: false, reason: 'INVALID_STATE_STEP' };
  }
  if (!Number.isSafeInteger(state.lanternStage) || state.lanternStage < 0 || state.lanternStage > 3) {
    return { ok: false, reason: 'INVALID_STATE_LANTERN_STAGE' };
  }
  if (state.completedStep < 3 && state.lanternStage !== 0) return { ok: false, reason: 'STATE_STAGE_INCONSISTENT' };
  if (state.completedStep === 3 && state.lanternStage < 1) return { ok: false, reason: 'STATE_STAGE_INCONSISTENT' };

  const lanternMeta = LANTERN_STAGES[state.lanternStage];
  if (state.lanternStageId !== lanternMeta.id || state.lanternStageLabelKo !== lanternMeta.labelKo) {
    return { ok: false, reason: 'STATE_STAGE_INCONSISTENT' };
  }

  const unlockedSkills = snapshotArray(state.unlockedSkills, 3);
  const expectedSkills = ACT1_STEPS.slice(0, state.completedStep).map((step) => step.unlocksSkill);
  if (!unlockedSkills || unlockedSkills.length !== expectedSkills.length
    || unlockedSkills.some((skill, index) => skill !== expectedSkills[index])) {
    return { ok: false, reason: 'STATE_SKILLS_INCONSISTENT' };
  }

  const absorbedCount = Math.max(0, state.lanternStage - 1);
  const absorbedEmberIds = snapshotArray(state.absorbedEmberIds, 2);
  const absorbedBossIds = snapshotArray(state.absorbedBossIds, 2);
  if (!absorbedEmberIds || !absorbedBossIds
    || absorbedEmberIds.length !== absorbedCount
    || absorbedBossIds.length !== absorbedCount
    || absorbedEmberIds.some((id) => !isValidId(id))
    || absorbedBossIds.some((id) => !isValidId(id))
    || new Set(absorbedEmberIds).size !== absorbedEmberIds.length
    || new Set(absorbedBossIds).size !== absorbedBossIds.length) {
    return { ok: false, reason: 'STATE_EMBERS_INCONSISTENT' };
  }

  const rawRecords = snapshotArray(state.consumedReceipts, 5);
  const expectedRecordCount = state.completedStep + absorbedCount;
  if (!rawRecords || rawRecords.length !== expectedRecordCount) {
    return { ok: false, reason: 'STATE_RECEIPTS_INCONSISTENT' };
  }
  if (state.saveRevision !== state.initialSaveRevision + rawRecords.length) {
    return { ok: false, reason: 'STATE_REVISION_INCONSISTENT' };
  }

  const consumedReceipts = [];
  const receiptKeys = new Set();
  const hostEventIds = new Set();
  for (let index = 0; index < rawRecords.length; index += 1) {
    const record = snapshotObject(rawRecords[index], RECORD_KEYS);
    if (!record || !validatePayloadShape(record)) return { ok: false, reason: 'STATE_RECEIPTS_INCONSISTENT' };
    const shape = expectedRecordShape(index, state.completedStep);
    const expectedRevision = state.initialSaveRevision + index;
    if (record.namespace !== shape.namespace
      || record.kind !== shape.kind
      || record.fromStep !== shape.fromStep
      || record.toStep !== shape.toStep
      || record.fromStage !== shape.fromStage
      || record.toStage !== shape.toStage
      || record.accountId !== state.accountId
      || record.saveId !== state.saveId
      || record.expectedSaveRevision !== expectedRevision
      || record.committedSaveRevision !== expectedRevision + 1
      || record.payloadDigest !== payloadDigest(record)) {
      return { ok: false, reason: 'STATE_RECEIPTS_INCONSISTENT' };
    }
    if (shape.namespace === RECEIPT_NAMESPACES.story) {
      if (record.bossId !== null || record.emberId !== null) {
        return { ok: false, reason: 'STATE_RECEIPTS_INCONSISTENT' };
      }
    } else {
      const absorbedIndex = index - state.completedStep;
      if (record.bossId !== absorbedBossIds[absorbedIndex]
        || record.emberId !== absorbedEmberIds[absorbedIndex]) {
        return { ok: false, reason: 'STATE_RECEIPTS_INCONSISTENT' };
      }
    }
    const receiptKey = JSON.stringify([record.namespace, record.receiptId]);
    if (receiptKeys.has(receiptKey) || hostEventIds.has(record.hostEventId)) {
      return { ok: false, reason: 'STATE_RECEIPTS_INCONSISTENT' };
    }
    receiptKeys.add(receiptKey);
    hostEventIds.add(record.hostEventId);
    consumedReceipts.push(record);
  }

  const normalizedWithoutDigest = {
    specId: state.specId,
    moduleVersion: state.moduleVersion,
    accountId: state.accountId,
    saveId: state.saveId,
    initialSaveRevision: state.initialSaveRevision,
    saveRevision: state.saveRevision,
    completedStep: state.completedStep,
    unlockedSkills,
    lanternStage: state.lanternStage,
    lanternStageId: state.lanternStageId,
    lanternStageLabelKo: state.lanternStageLabelKo,
    consumedReceipts,
    absorbedEmberIds,
    absorbedBossIds,
  };
  if (!isDigest(state.stateDigest) || state.stateDigest !== stateDigestFor(normalizedWithoutDigest)) {
    return { ok: false, reason: 'STATE_DIGEST_MISMATCH' };
  }

  return {
    ok: true,
    state: { ...normalizedWithoutDigest, stateDigest: state.stateDigest },
  };
};

export function validateAct1StoryState(state) {
  const checked = validateState(state);
  if (!checked.ok) return failure(checked.reason, state);
  return Object.freeze({
    ok: true,
    verified: false,
    applied: false,
    candidate: false,
    changed: false,
    idempotent: false,
    reason: 'STATE_CONSISTENT',
    accountId: checked.state.accountId,
    saveId: checked.state.saveId,
    saveRevision: checked.state.saveRevision,
    stateDigest: checked.state.stateDigest,
    completedStep: checked.state.completedStep,
    lanternStage: checked.state.lanternStage,
    state,
  });
}

/**
 * Creates a fresh state bound to one account/save at an explicit host save
 * revision. There is no anonymous or default-bound state in v1.1.0.
 */
export function createAct1StoryState(binding) {
  const snapshot = snapshotObject(binding, BINDING_KEYS);
  if (!snapshot) return failure('INVALID_STATE_BINDING', null);
  if (!isValidId(snapshot.accountId)) return failure('INVALID_ACCOUNT_ID', null);
  if (!isValidId(snapshot.saveId)) return failure('INVALID_SAVE_ID', null);
  if (!isRevision(snapshot.saveRevision)) return failure('INVALID_SAVE_REVISION', null);

  const state = withStateDigest({
    specId: SPEC_ID,
    moduleVersion: MODULE_VERSION,
    accountId: snapshot.accountId,
    saveId: snapshot.saveId,
    initialSaveRevision: snapshot.saveRevision,
    saveRevision: snapshot.saveRevision,
    completedStep: 0,
    unlockedSkills: [],
    lanternStage: 0,
    lanternStageId: LANTERN_STAGES[0].id,
    lanternStageLabelKo: LANTERN_STAGES[0].labelKo,
    consumedReceipts: [],
    absorbedEmberIds: [],
    absorbedBossIds: [],
  });
  return Object.freeze({ ok: true, verified: false, applied: false, candidate: false, changed: true, idempotent: false, reason: 'CREATED', state });
}

const parseHostContext = (rawHostContext) => {
  const host = snapshotObject(rawHostContext, HOST_CONTEXT_KEYS);
  if (!host) return null;
  const event = snapshotObject(host.event, PAYLOAD_KEYS);
  if (!event || !validatePayloadShape(event)) return null;
  if (!isValidId(host.accountId) || !isValidId(host.saveId)
    || !isRevision(host.saveRevision) || !isDigest(host.stateDigest)) return null;
  return { ...host, event };
};

const transition = ({ rawState, mode, target, rawReceipt, rawHostContext }) => {
  const checked = validateState(rawState);
  if (!checked.ok) return failure(checked.reason, rawState);
  const state = checked.state;

  if (!Number.isSafeInteger(target) || target < 1 || target > 3) {
    return failure(mode === 'story' ? 'INVALID_TARGET_STEP' : 'INVALID_LANTERN_STAGE', rawState);
  }

  const receipt = snapshotObject(rawReceipt, RECEIPT_KEYS);
  if (!receipt || !validatePayloadShape(receipt)) return failure('INVALID_RECEIPT_PAYLOAD', rawState);
  if (typeof receipt.verified !== 'boolean') return failure('INVALID_VERIFIED_FLAG', rawState);
  // Necessary, never sufficient: the trusted host event below is the evidence.
  if (receipt.verified !== true) return failure('RECEIPT_NOT_VERIFIED', rawState);

  const payload = payloadFrom(receipt);
  const expectedNamespace = mode === 'story' ? RECEIPT_NAMESPACES.story : RECEIPT_NAMESPACES.lantern;
  const expectedKind = mode === 'story' ? ACT1_STEPS[target - 1].id : HOST_EVENT_KINDS.bossEmberAbsorbed;
  const expectedFromStep = mode === 'story' ? target - 1 : 3;
  const expectedToStep = mode === 'story' ? target : 3;
  const expectedFromStage = mode === 'story' ? 0 : target - 1;
  const expectedToStage = mode === 'story' ? (target === 3 ? 1 : 0) : target;
  if (payload.namespace !== expectedNamespace) return failure('RECEIPT_NAMESPACE_MISMATCH', rawState);
  if (payload.kind !== expectedKind) return failure('RECEIPT_KIND_MISMATCH', rawState);
  if (payload.fromStep !== expectedFromStep || payload.toStep !== expectedToStep
    || payload.fromStage !== expectedFromStage || payload.toStage !== expectedToStage) {
    return failure('RECEIPT_TARGET_MISMATCH', rawState);
  }
  if (mode === 'story' && (payload.bossId !== null || payload.emberId !== null)) {
    return failure('RECEIPT_PAYLOAD_MISMATCH', rawState);
  }
  if (mode === 'lantern' && (!isValidId(payload.bossId) || !isValidId(payload.emberId))) {
    return failure('INVALID_BOSS_EMBER_BINDING', rawState);
  }
  if (payload.accountId !== state.accountId) return failure('ACCOUNT_MISMATCH', rawState);
  if (payload.saveId !== state.saveId) return failure('SAVE_MISMATCH', rawState);

  const host = parseHostContext(rawHostContext);
  if (!host) return failure('HOST_EVENT_REQUIRED', rawState);
  if (host.accountId !== state.accountId) return failure('HOST_ACCOUNT_MISMATCH', rawState);
  if (host.saveId !== state.saveId) return failure('HOST_SAVE_MISMATCH', rawState);
  if (host.saveRevision !== state.saveRevision) return failure('HOST_SAVE_REVISION_MISMATCH', rawState);
  if (host.stateDigest !== state.stateDigest) return failure('HOST_STATE_DIGEST_MISMATCH', rawState);
  if (!payloadsEqual(payload, host.event)) return failure('HOST_EVENT_PAYLOAD_MISMATCH', rawState);

  // Replay/conflict checks use the full canonical payload, not IDs alone.
  const sameReceipt = state.consumedReceipts.find(
    (record) => record.namespace === payload.namespace && record.receiptId === payload.receiptId,
  );
  if (sameReceipt && !payloadsEqual(payload, sameReceipt)) {
    return failure('RECEIPT_PAYLOAD_CONFLICT', rawState);
  }
  const sameHostEvent = state.consumedReceipts.find((record) => record.hostEventId === payload.hostEventId);
  if (sameHostEvent && !payloadsEqual(payload, sameHostEvent)) {
    return failure('HOST_EVENT_PAYLOAD_CONFLICT', rawState);
  }
  const exactReplay = sameReceipt && sameHostEvent && sameReceipt === sameHostEvent ? sameReceipt : null;
  if ((sameReceipt || sameHostEvent) && !exactReplay) {
    return failure('RECEIPT_PAYLOAD_CONFLICT', rawState);
  }
  if (mode === 'lantern' && !exactReplay) {
    if (state.absorbedEmberIds.includes(payload.emberId)) return failure('EMBER_ALREADY_ABSORBED', rawState);
    if (state.absorbedBossIds.includes(payload.bossId)) return failure('BOSS_EMBER_ALREADY_CLAIMED', rawState);
  }
  if (exactReplay) {
    return Object.freeze({
      ok: true,
      verified: false,
      applied: false,
      candidate: false,
      changed: false,
      idempotent: true,
      reason: 'EXACT_REPLAY',
      reward: null,
      commit: null,
      namespace: payload.namespace,
      receiptId: payload.receiptId,
      hostEventId: payload.hostEventId,
      state: rawState,
    });
  }

  if (mode === 'story') {
    if (target <= state.completedStep) return failure('STEP_ALREADY_COMPLETED', rawState);
    if (target > state.completedStep + 1) return failure('STEP_ORDER_VIOLATION', rawState);
  } else {
    if (state.completedStep < 3 || state.lanternStage < 1) return failure('LANTERN_NOT_GRANTED', rawState);
    if (target < state.lanternStage) return failure('LANTERN_REGRESSION_BLOCKED', rawState);
    if (target === state.lanternStage) return failure('STAGE_ALREADY_REACHED', rawState);
    if (target > state.lanternStage + 1) return failure('LANTERN_SKIP_BLOCKED', rawState);
  }

  if (payload.expectedSaveRevision !== state.saveRevision) {
    return failure('SAVE_REVISION_MISMATCH', rawState);
  }
  if (payload.expectedStateDigest !== state.stateDigest) {
    return failure('STATE_DIGEST_MISMATCH', rawState);
  }
  if (payload.fromStep !== state.completedStep || payload.fromStage !== state.lanternStage) {
    return failure('STATE_STAGE_MISMATCH', rawState);
  }
  if (state.saveRevision >= Number.MAX_SAFE_INTEGER) return failure('SAVE_REVISION_OVERFLOW', rawState);

  const nextCompletedStep = mode === 'story' ? target : state.completedStep;
  const nextLanternStage = expectedToStage;
  const lanternMeta = LANTERN_STAGES[nextLanternStage];
  const record = {
    ...payload,
    committedSaveRevision: state.saveRevision + 1,
    payloadDigest: payloadDigest(payload),
  };
  const nextState = withStateDigest({
    specId: SPEC_ID,
    moduleVersion: MODULE_VERSION,
    accountId: state.accountId,
    saveId: state.saveId,
    initialSaveRevision: state.initialSaveRevision,
    saveRevision: state.saveRevision + 1,
    completedStep: nextCompletedStep,
    unlockedSkills: ACT1_STEPS.slice(0, nextCompletedStep).map((step) => step.unlocksSkill),
    lanternStage: nextLanternStage,
    lanternStageId: lanternMeta.id,
    lanternStageLabelKo: lanternMeta.labelKo,
    consumedReceipts: [...state.consumedReceipts, record],
    absorbedEmberIds: mode === 'lantern'
      ? [...state.absorbedEmberIds, payload.emberId]
      : [...state.absorbedEmberIds],
    absorbedBossIds: mode === 'lantern'
      ? [...state.absorbedBossIds, payload.bossId]
      : [...state.absorbedBossIds],
  });

  const reward = mode === 'story'
    ? freezeDeep({
      type: 'story_unlock',
      step: target,
      stepId: ACT1_STEPS[target - 1].id,
      skillId: ACT1_STEPS[target - 1].unlocksSkill,
      slot: ACT1_STEPS[target - 1].slot,
      lanternStage: nextLanternStage,
      lanternStageId: lanternMeta.id,
    })
    : freezeDeep({
      type: 'lantern_evolution',
      lanternStage: nextLanternStage,
      lanternStageId: lanternMeta.id,
      lanternStageLabelKo: lanternMeta.labelKo,
      bossId: payload.bossId,
      emberId: payload.emberId,
    });
  const commit = freezeDeep({
    accountId: state.accountId,
    saveId: state.saveId,
    expectedSaveRevision: state.saveRevision,
    nextSaveRevision: nextState.saveRevision,
    expectedStateDigest: state.stateDigest,
    nextStateDigest: nextState.stateDigest,
    namespace: payload.namespace,
    receiptId: payload.receiptId,
    hostEventId: payload.hostEventId,
  });

  return Object.freeze({
    ok: true,
    verified: false,
    applied: false,
    candidate: true,
    requiresHostCas: true,
    rewardStatus: 'candidate_until_host_cas',
    changed: true,
    idempotent: false,
    reason: 'COMMIT_CANDIDATE',
    reward,
    commit,
    unlockedSkill: mode === 'story' ? reward.skillId : null,
    slot: mode === 'story' ? reward.slot : null,
    lanternStage: nextLanternStage,
    lanternStageId: lanternMeta.id,
    lanternStageLabelKo: lanternMeta.labelKo,
    state: nextState,
  });
};

/**
 * Advances Act 1 story steps strictly in order (1 -> 2 -> 3).
 * `hostContext` must be the trusted host's current save head + event record.
 */
export function advanceAct1StoryStep(state, targetStep, receipt, hostContext) {
  return transition({
    rawState: state,
    mode: 'story',
    target: targetStep,
    rawReceipt: receipt,
    rawHostContext: hostContext,
  });
}

/**
 * Evolves 《여신의 등불》 strictly forward (1 -> 2 -> 3) only for a trusted
 * host boss-ember event bound to this account/save/revision/state/stage.
 */
export function evolveGoddessLantern(state, targetStage, emberReceipt, hostContext) {
  return transition({
    rawState: state,
    mode: 'lantern',
    target: targetStage,
    rawReceipt: emberReceipt,
    rawHostContext: hostContext,
  });
}
