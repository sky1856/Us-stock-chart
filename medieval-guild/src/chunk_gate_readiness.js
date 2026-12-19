// chunk_gate_readiness.js — II4 reference module (local only)
//
// EE1 seamless chunk + FF2 gate: readiness judgement for a gate transition.
//
// CORE INVARIANT
//   A preview_plan is NOT a completed load. Recording a preview never makes
//   a transition allowed. A gate transition is allowed only when, within the
//   SAME attempt (attemptId), BOTH of these have been confirmed against the
//   attempt's expected spec:
//     - renderReady:    chunk id, LOD and the material-code set all match.
//     - collisionReady: chunk id, passage-grid code and gate-socket code match.
//   One side alone is never enough; the verdict reports what is missing.
//
// INTEGRATION GUIDE (how a caller wires this up)
//   1. createChunkGateState({ activeChunkId, preloadChunkIds }) at boot.
//      Caps are enforced everywhere: exactly 1 active chunk, at most 2
//      preload chunks, no overlap, no duplicates (see validateChunkCaps).
//   2. When the player approaches a gate, beginGateAttempt(...) with a fresh
//      attemptId, the gateId, from/to chunk ids and the expected render +
//      collision spec for the target chunk. Starting a new attempt retires
//      the previous attemptId as stale; its tokens are rejected forever
//      after (stale_attempt), including after serialize/restore.
//   3. A preview plan may be noted with recordPreviewPlan(...). It is
//      bookkeeping only and never counts as loading complete.
//   4. The renderer/loader reports signalRenderReady(...) and the collision
//      loader reports signalCollisionReady(...), each carrying the same
//      attemptId. Mismatched chunk id / LOD / material set / grid / socket
//      signals are rejected and do not set readiness. Re-sending an identical
//      ready signal is idempotent.
//   5. evaluateGateTransition(...) is a pure judgement (no state change).
//      commitGateTransition(...) performs the transition only if both sides
//      are ready; otherwise the state is returned unchanged with the missing
//      items listed. Committing the same gate again is a duplicate.
//   6. Only after a commit may the rear (previous) chunk be unloaded:
//      evaluateRearChunkUnload(...) allows it solely for the from-chunk of
//      the last completed transition, and never for the active/preloaded
//      chunk or while that transition is still incomplete.
//   7. Persist with serializeChunkGateState(...) and revive with
//      restoreChunkGateState(json). Stale attempt ids and completed gates
//      survive the round trip, so old tokens stay rejected.
//
// PURITY / SAFETY
//   Pure functions only: no rendering-engine calls, no randomness, no I/O,
//   no clock. Inputs are never mutated; every return value is a deep copy
//   and deeply frozen. Malformed or polluted input (wrong types, extra or
//   dangerous keys, accessor properties, duplicates, cap violations, broken
//   state invariants) fails closed: no transition is allowed and the state
//   is returned unchanged (or as the empty state when the state itself is
//   invalid). Results are deterministic for identical inputs.
//
// UNVERIFIED (explicit)
//   This module only judges readiness bookkeeping. Actual rendering, actual
//   collision behaviour, streaming performance and real-device behaviour are
//   NOT verified by this module or its tests and must be checked separately
//   in the real engine/device before relying on them.

export const CHUNK_GATE_LIMITS = Object.freeze({
  version: 1,
  maxActiveChunks: 1,
  maxPreloadChunks: 2,
});

const VERSION = 1;
const MAX_ACTIVE = 1;
const MAX_PRELOAD = 2;
const MAX_ID_LENGTH = 128;
const MAX_MATERIAL_CODES = 64;
const MAX_HISTORY = 4096;
const MAX_JSON_LENGTH = 1000000;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// ---------------------------------------------------------------------------
// Small pure helpers
// ---------------------------------------------------------------------------

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

function cloneData(value) {
  return JSON.parse(JSON.stringify(value));
}

function isPlainDataObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  if (Object.getOwnPropertySymbols(value).length !== 0) return false;
  for (const key of Object.keys(value)) {
    if (DANGEROUS_KEYS.has(key)) return false;
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (!desc || !('value' in desc) || desc.enumerable !== true) return false;
  }
  return true;
}

function hasExactKeys(value, keys) {
  if (!isPlainDataObject(value)) return false;
  const actual = Object.keys(value);
  if (actual.length !== keys.length) return false;
  return keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}

function hasAllowedKeys(value, required, optional) {
  if (!isPlainDataObject(value)) return false;
  const allowed = new Set([...required, ...optional]);
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) return false;
  }
  return required.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}

function isId(value) {
  return typeof value === 'string' && value.length <= MAX_ID_LENGTH && ID_PATTERN.test(value);
}

function isCode(value) {
  return typeof value === 'string' && value.length <= MAX_ID_LENGTH && CODE_PATTERN.test(value);
}

function isLod(value) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 10;
}

function isCleanArray(value) {
  if (!Array.isArray(value)) return false;
  if (Object.getOwnPropertySymbols(value).length !== 0) return false;
  if (Object.keys(value).length !== value.length) return false;
  for (let i = 0; i < value.length; i += 1) {
    const desc = Object.getOwnPropertyDescriptor(value, String(i));
    if (!desc || !('value' in desc) || desc.enumerable !== true) return false;
  }
  return true;
}

// Returns a sorted copy of a material-code set, or null when invalid.
function canonicalCodeSet(value) {
  if (!isCleanArray(value)) return null;
  if (value.length < 1 || value.length > MAX_MATERIAL_CODES) return null;
  const seen = new Set();
  for (const code of value) {
    if (!isCode(code) || seen.has(code)) return null;
    seen.add(code);
  }
  return [...value].sort();
}

// Returns a copy of a unique id list, or null when invalid.
function canonicalIdList(value, maxLength) {
  if (!isCleanArray(value)) return null;
  if (value.length > maxLength) return null;
  const seen = new Set();
  for (const id of value) {
    if (!isId(id) || seen.has(id)) return null;
    seen.add(id);
  }
  return [...value];
}

function sameStringList(a, b) {
  return a.length === b.length && a.every((item, i) => item === b[i]);
}

function missingFor(attempt) {
  const missing = [];
  if (!attempt.renderReady) missing.push('render_ready');
  if (!attempt.collisionReady) missing.push('collision_ready');
  return missing;
}

function makeVerdict({ ok, allowed, code, missing = [], idempotent = false, duplicate = false }) {
  return { ok, allowed, code, missing: [...missing], idempotent, duplicate };
}

function makeResult(state, verdict) {
  return deepFreeze({ state: cloneData(state), verdict: cloneData(verdict) });
}

function emptyState() {
  return {
    version: VERSION,
    activeChunkId: null,
    preloadChunkIds: [],
    attempt: null,
    completedTransitions: [],
    staleAttemptIds: [],
    lastCompleted: null,
  };
}

// ---------------------------------------------------------------------------
// Canonicalisation / validation of specs and state (fail-closed)
// ---------------------------------------------------------------------------

function canonicalExpected(value) {
  if (!hasExactKeys(value, ['chunkId', 'lod', 'materialCodes', 'passageGridCode', 'gateSocketCode'])) {
    return null;
  }
  const materialCodes = canonicalCodeSet(value.materialCodes);
  if (!isId(value.chunkId) || !isLod(value.lod) || materialCodes === null) return null;
  if (!isCode(value.passageGridCode) || !isCode(value.gateSocketCode)) return null;
  return {
    chunkId: value.chunkId,
    lod: value.lod,
    materialCodes,
    passageGridCode: value.passageGridCode,
    gateSocketCode: value.gateSocketCode,
  };
}

function canonicalRenderSignal(value) {
  if (!hasExactKeys(value, ['chunkId', 'lod', 'materialCodes'])) return null;
  const materialCodes = canonicalCodeSet(value.materialCodes);
  if (!isId(value.chunkId) || !isLod(value.lod) || materialCodes === null) return null;
  return { chunkId: value.chunkId, lod: value.lod, materialCodes };
}

function canonicalCollisionSignal(value) {
  if (!hasExactKeys(value, ['chunkId', 'passageGridCode', 'gateSocketCode'])) return null;
  if (!isId(value.chunkId) || !isCode(value.passageGridCode) || !isCode(value.gateSocketCode)) {
    return null;
  }
  return {
    chunkId: value.chunkId,
    passageGridCode: value.passageGridCode,
    gateSocketCode: value.gateSocketCode,
  };
}

function canonicalTransition(value) {
  if (!hasExactKeys(value, ['attemptId', 'gateId', 'fromChunkId', 'toChunkId'])) return null;
  if (!isId(value.attemptId) || !isId(value.gateId)) return null;
  if (!isId(value.fromChunkId) || !isId(value.toChunkId)) return null;
  if (value.fromChunkId === value.toChunkId) return null;
  return {
    attemptId: value.attemptId,
    gateId: value.gateId,
    fromChunkId: value.fromChunkId,
    toChunkId: value.toChunkId,
  };
}

function renderSignalMatchesExpected(signal, expected) {
  return signal.chunkId === expected.chunkId
    && signal.lod === expected.lod
    && sameStringList(signal.materialCodes, expected.materialCodes);
}

function collisionSignalMatchesExpected(signal, expected) {
  return signal.chunkId === expected.chunkId
    && signal.passageGridCode === expected.passageGridCode
    && signal.gateSocketCode === expected.gateSocketCode;
}

// Returns a canonical deep copy of a valid state, or null when the state is
// malformed/polluted or breaks any invariant (fail-closed).
function canonicalState(value) {
  const keys = [
    'version', 'activeChunkId', 'preloadChunkIds', 'attempt',
    'completedTransitions', 'staleAttemptIds', 'lastCompleted',
  ];
  if (!hasExactKeys(value, keys)) return null;
  if (value.version !== VERSION) return null;

  const preloadChunkIds = canonicalIdList(value.preloadChunkIds, MAX_PRELOAD);
  if (preloadChunkIds === null) return null;
  if (!isCleanArray(value.completedTransitions)) return null;
  if (value.completedTransitions.length > MAX_HISTORY) return null;
  const staleAttemptIds = canonicalIdList(value.staleAttemptIds, MAX_HISTORY);
  if (staleAttemptIds === null) return null;

  const completedTransitions = [];
  const completedGateIds = new Set();
  const completedAttemptIds = new Set();
  for (const entry of value.completedTransitions) {
    const transition = canonicalTransition(entry);
    if (transition === null) return null;
    if (completedGateIds.has(transition.gateId)) return null;
    if (completedAttemptIds.has(transition.attemptId)) return null;
    completedGateIds.add(transition.gateId);
    completedAttemptIds.add(transition.attemptId);
    completedTransitions.push(transition);
  }

  let lastCompleted = null;
  if (value.lastCompleted !== null) {
    lastCompleted = canonicalTransition(value.lastCompleted);
    if (lastCompleted === null) return null;
  }
  if (completedTransitions.length === 0) {
    if (lastCompleted !== null) return null;
  } else {
    const last = completedTransitions[completedTransitions.length - 1];
    if (lastCompleted === null) return null;
    if (JSON.stringify(lastCompleted) !== JSON.stringify(last)) return null;
  }

  for (const staleId of staleAttemptIds) {
    if (completedAttemptIds.has(staleId)) return null;
  }

  const activeChunkId = value.activeChunkId;
  if (activeChunkId === null) {
    // Only the pristine empty state may have no active chunk.
    if (preloadChunkIds.length !== 0 || value.attempt !== null) return null;
    if (completedTransitions.length !== 0 || staleAttemptIds.length !== 0) return null;
    return emptyState();
  }
  if (!isId(activeChunkId)) return null;
  if (preloadChunkIds.includes(activeChunkId)) return null;
  if (lastCompleted !== null && activeChunkId !== lastCompleted.toChunkId) return null;

  let attempt = null;
  if (value.attempt !== null) {
    const a = value.attempt;
    const attemptKeys = [
      'attemptId', 'gateId', 'fromChunkId', 'toChunkId', 'expected',
      'previewPlanSeen', 'renderReady', 'collisionReady',
      'renderSignal', 'collisionSignal',
    ];
    if (!hasExactKeys(a, attemptKeys)) return null;
    if (!isId(a.attemptId) || !isId(a.gateId)) return null;
    if (!isId(a.fromChunkId) || !isId(a.toChunkId)) return null;
    if (a.fromChunkId === a.toChunkId) return null;
    if (a.fromChunkId !== activeChunkId) return null;
    if (!preloadChunkIds.includes(a.toChunkId)) return null;
    if (completedGateIds.has(a.gateId)) return null;
    if (completedAttemptIds.has(a.attemptId)) return null;
    if (staleAttemptIds.includes(a.attemptId)) return null;
    if (typeof a.previewPlanSeen !== 'boolean') return null;
    if (typeof a.renderReady !== 'boolean' || typeof a.collisionReady !== 'boolean') return null;

    const expected = canonicalExpected(a.expected);
    if (expected === null || expected.chunkId !== a.toChunkId) return null;

    let renderSignal = null;
    if (a.renderSignal !== null) {
      renderSignal = canonicalRenderSignal(a.renderSignal);
      if (renderSignal === null) return null;
    }
    if (a.renderReady !== (renderSignal !== null)) return null;
    if (renderSignal !== null && !renderSignalMatchesExpected(renderSignal, expected)) return null;

    let collisionSignal = null;
    if (a.collisionSignal !== null) {
      collisionSignal = canonicalCollisionSignal(a.collisionSignal);
      if (collisionSignal === null) return null;
    }
    if (a.collisionReady !== (collisionSignal !== null)) return null;
    if (collisionSignal !== null && !collisionSignalMatchesExpected(collisionSignal, expected)) {
      return null;
    }

    attempt = {
      attemptId: a.attemptId,
      gateId: a.gateId,
      fromChunkId: a.fromChunkId,
      toChunkId: a.toChunkId,
      expected,
      previewPlanSeen: a.previewPlanSeen,
      renderReady: a.renderReady,
      collisionReady: a.collisionReady,
      renderSignal,
      collisionSignal,
    };
  }

  return {
    version: VERSION,
    activeChunkId,
    preloadChunkIds,
    attempt,
    completedTransitions,
    staleAttemptIds,
    lastCompleted,
  };
}

// Shared guard for attempt-scoped operations. Returns either
// { error: verdict } or { attempt } for the live attempt.
function guardAttempt(state, attemptId, gateId) {
  const completed = state.completedTransitions.find((entry) => entry.gateId === gateId);
  if (completed) {
    return {
      error: makeVerdict({
        ok: false, allowed: false, code: 'duplicate_transition', duplicate: true,
      }),
    };
  }
  if (state.staleAttemptIds.includes(attemptId)
    || state.completedTransitions.some((entry) => entry.attemptId === attemptId)) {
    return { error: makeVerdict({ ok: false, allowed: false, code: 'stale_attempt' }) };
  }
  if (state.attempt === null) {
    return { error: makeVerdict({ ok: false, allowed: false, code: 'no_active_attempt' }) };
  }
  if (state.attempt.attemptId !== attemptId) {
    // Any token that is not the live attempt is treated as stale: a previous
    // attempt's token must never be reusable.
    return { error: makeVerdict({ ok: false, allowed: false, code: 'stale_attempt' }) };
  }
  if (state.attempt.gateId !== gateId) {
    return { error: makeVerdict({ ok: false, allowed: false, code: 'gate_id_mismatch' }) };
  }
  return { attempt: state.attempt };
}

function invalidInputResult(state) {
  return makeResult(state, makeVerdict({ ok: false, allowed: false, code: 'invalid_input' }));
}

// ---------------------------------------------------------------------------
// Caps
// ---------------------------------------------------------------------------

// validateChunkCaps({ activeChunkIds, preloadChunkIds }) -> frozen verdict.
// Exactly 1 active chunk and at most 2 preload chunks, no overlap/dupes.
export function validateChunkCaps(input) {
  const fail = (code) => deepFreeze(makeVerdict({ ok: false, allowed: false, code }));
  if (!hasExactKeys(input, ['activeChunkIds', 'preloadChunkIds'])) return fail('invalid_input');
  if (!isCleanArray(input.activeChunkIds) || !isCleanArray(input.preloadChunkIds)) {
    return fail('invalid_input');
  }
  if (input.activeChunkIds.length === 0) return fail('active_missing');
  if (input.activeChunkIds.length > MAX_ACTIVE) return fail('active_cap_exceeded');
  if (input.preloadChunkIds.length > MAX_PRELOAD) return fail('preload_cap_exceeded');
  const active = canonicalIdList(input.activeChunkIds, MAX_ACTIVE);
  const preload = canonicalIdList(input.preloadChunkIds, MAX_PRELOAD);
  if (active === null || preload === null) {
    // Distinguish duplicates from other malformed ids where possible.
    const raw = [...input.activeChunkIds, ...input.preloadChunkIds];
    if (raw.every((id) => isId(id)) && new Set(raw).size !== raw.length) {
      const overlap = input.preloadChunkIds.some((id) => input.activeChunkIds.includes(id));
      return fail(overlap ? 'chunk_overlap' : 'duplicate_chunk');
    }
    return fail('invalid_input');
  }
  if (preload.includes(active[0])) return fail('chunk_overlap');
  return deepFreeze(makeVerdict({ ok: true, allowed: true, code: 'caps_ok' }));
}

// ---------------------------------------------------------------------------
// State creation and attempt lifecycle (all pure: state in, {state, verdict})
// ---------------------------------------------------------------------------

export function createChunkGateState(input) {
  if (!hasAllowedKeys(input, ['activeChunkId'], ['preloadChunkIds'])) {
    return invalidInputResult(emptyState());
  }
  const preloadRaw = Object.prototype.hasOwnProperty.call(input, 'preloadChunkIds')
    ? input.preloadChunkIds
    : [];
  const caps = validateChunkCaps({
    activeChunkIds: [input.activeChunkId],
    preloadChunkIds: preloadRaw,
  });
  if (!caps.ok) {
    return makeResult(emptyState(), makeVerdict({
      ok: false, allowed: false, code: caps.code,
    }));
  }
  const state = emptyState();
  state.activeChunkId = input.activeChunkId;
  state.preloadChunkIds = [...preloadRaw];
  return makeResult(state, makeVerdict({ ok: true, allowed: false, code: 'state_created' }));
}

export function beginGateAttempt(stateInput, input) {
  const state = canonicalState(stateInput);
  if (state === null) return invalidInputResult(emptyState());
  const required = ['attemptId', 'gateId', 'fromChunkId', 'toChunkId', 'expected'];
  if (!hasAllowedKeys(input, required, ['preloadChunkIds'])) return invalidInputResult(state);
  if (!isId(input.attemptId) || !isId(input.gateId)) return invalidInputResult(state);
  if (!isId(input.fromChunkId) || !isId(input.toChunkId)) return invalidInputResult(state);
  if (input.fromChunkId === input.toChunkId) return invalidInputResult(state);
  const expected = canonicalExpected(input.expected);
  if (expected === null) return invalidInputResult(state);

  if (state.completedTransitions.some((entry) => entry.gateId === input.gateId)) {
    return makeResult(state, makeVerdict({
      ok: false, allowed: false, code: 'duplicate_transition', duplicate: true,
    }));
  }
  if (state.staleAttemptIds.includes(input.attemptId)
    || state.completedTransitions.some((entry) => entry.attemptId === input.attemptId)) {
    return makeResult(state, makeVerdict({ ok: false, allowed: false, code: 'stale_attempt' }));
  }
  if (state.activeChunkId === null || input.fromChunkId !== state.activeChunkId) {
    return makeResult(state, makeVerdict({
      ok: false, allowed: false, code: 'active_chunk_mismatch',
    }));
  }
  if (expected.chunkId !== input.toChunkId) {
    return makeResult(state, makeVerdict({
      ok: false, allowed: false, code: 'chunk_id_mismatch',
    }));
  }

  let preloadChunkIds;
  if (Object.prototype.hasOwnProperty.call(input, 'preloadChunkIds')) {
    if (!isCleanArray(input.preloadChunkIds)) return invalidInputResult(state);
    if (input.preloadChunkIds.length > MAX_PRELOAD) {
      return makeResult(state, makeVerdict({
        ok: false, allowed: false, code: 'preload_cap_exceeded',
      }));
    }
    preloadChunkIds = canonicalIdList(input.preloadChunkIds, MAX_PRELOAD);
    if (preloadChunkIds === null) return invalidInputResult(state);
  } else if (state.preloadChunkIds.includes(input.toChunkId)) {
    preloadChunkIds = [...state.preloadChunkIds];
  } else {
    preloadChunkIds = [...state.preloadChunkIds, input.toChunkId];
    if (preloadChunkIds.length > MAX_PRELOAD) {
      return makeResult(state, makeVerdict({
        ok: false, allowed: false, code: 'preload_cap_exceeded',
      }));
    }
  }
  if (preloadChunkIds.includes(state.activeChunkId)) {
    return makeResult(state, makeVerdict({ ok: false, allowed: false, code: 'chunk_overlap' }));
  }
  if (!preloadChunkIds.includes(input.toChunkId)) {
    return makeResult(state, makeVerdict({
      ok: false, allowed: false, code: 'preload_missing_target',
    }));
  }

  if (state.attempt !== null && state.attempt.attemptId === input.attemptId) {
    const current = state.attempt;
    const identical = current.gateId === input.gateId
      && current.fromChunkId === input.fromChunkId
      && current.toChunkId === input.toChunkId
      && JSON.stringify(current.expected) === JSON.stringify(expected)
      && sameStringList(state.preloadChunkIds, preloadChunkIds);
    if (identical) {
      return makeResult(state, makeVerdict({
        ok: true,
        allowed: current.renderReady && current.collisionReady,
        code: 'attempt_already_started',
        missing: missingFor(current),
        idempotent: true,
      }));
    }
    return makeResult(state, makeVerdict({
      ok: false, allowed: false, code: 'attempt_id_conflict',
    }));
  }

  const next = cloneData(state);
  if (next.attempt !== null) {
    // Superseding an attempt retires its token permanently.
    next.staleAttemptIds = [...next.staleAttemptIds, next.attempt.attemptId];
  }
  next.preloadChunkIds = preloadChunkIds;
  next.attempt = {
    attemptId: input.attemptId,
    gateId: input.gateId,
    fromChunkId: input.fromChunkId,
    toChunkId: input.toChunkId,
    expected,
    previewPlanSeen: false,
    renderReady: false,
    collisionReady: false,
    renderSignal: null,
    collisionSignal: null,
  };
  return makeResult(next, makeVerdict({
    ok: true,
    allowed: false,
    code: 'attempt_started',
    missing: ['render_ready', 'collision_ready'],
  }));
}

// A preview plan is bookkeeping only: it never counts as loading complete.
export function recordPreviewPlan(stateInput, input) {
  const state = canonicalState(stateInput);
  if (state === null) return invalidInputResult(emptyState());
  if (!hasExactKeys(input, ['attemptId', 'gateId', 'chunkId'])) return invalidInputResult(state);
  if (!isId(input.attemptId) || !isId(input.gateId) || !isId(input.chunkId)) {
    return invalidInputResult(state);
  }
  const guard = guardAttempt(state, input.attemptId, input.gateId);
  if (guard.error) return makeResult(state, guard.error);
  if (input.chunkId !== guard.attempt.toChunkId) {
    return makeResult(state, makeVerdict({
      ok: false, allowed: false, code: 'chunk_id_mismatch',
    }));
  }
  const already = guard.attempt.previewPlanSeen;
  const next = cloneData(state);
  next.attempt.previewPlanSeen = true;
  return makeResult(next, makeVerdict({
    ok: true,
    allowed: next.attempt.renderReady && next.attempt.collisionReady,
    code: already ? 'preview_already_recorded' : 'preview_recorded_not_ready',
    missing: missingFor(next.attempt),
    idempotent: already,
  }));
}

export function signalRenderReady(stateInput, input) {
  const state = canonicalState(stateInput);
  if (state === null) return invalidInputResult(emptyState());
  if (!hasExactKeys(input, ['attemptId', 'gateId', 'chunkId', 'lod', 'materialCodes'])) {
    return invalidInputResult(state);
  }
  if (!isId(input.attemptId) || !isId(input.gateId) || !isId(input.chunkId)) {
    return invalidInputResult(state);
  }
  if (!isLod(input.lod)) return invalidInputResult(state);
  const materialCodes = canonicalCodeSet(input.materialCodes);
  if (materialCodes === null) return invalidInputResult(state);

  const guard = guardAttempt(state, input.attemptId, input.gateId);
  if (guard.error) return makeResult(state, guard.error);
  const expected = guard.attempt.expected;
  if (input.chunkId !== expected.chunkId) {
    return makeResult(state, makeVerdict({
      ok: false, allowed: false, code: 'chunk_id_mismatch', missing: missingFor(guard.attempt),
    }));
  }
  if (input.lod !== expected.lod) {
    return makeResult(state, makeVerdict({
      ok: false, allowed: false, code: 'lod_mismatch', missing: missingFor(guard.attempt),
    }));
  }
  if (!sameStringList(materialCodes, expected.materialCodes)) {
    return makeResult(state, makeVerdict({
      ok: false, allowed: false, code: 'material_mismatch', missing: missingFor(guard.attempt),
    }));
  }
  const already = guard.attempt.renderReady;
  const next = cloneData(state);
  next.attempt.renderReady = true;
  next.attempt.renderSignal = { chunkId: input.chunkId, lod: input.lod, materialCodes };
  return makeResult(next, makeVerdict({
    ok: true,
    allowed: next.attempt.renderReady && next.attempt.collisionReady,
    code: already ? 'render_already_ready' : 'render_ready_recorded',
    missing: missingFor(next.attempt),
    idempotent: already,
  }));
}

export function signalCollisionReady(stateInput, input) {
  const state = canonicalState(stateInput);
  if (state === null) return invalidInputResult(emptyState());
  const keys = ['attemptId', 'gateId', 'chunkId', 'passageGridCode', 'gateSocketCode'];
  if (!hasExactKeys(input, keys)) return invalidInputResult(state);
  if (!isId(input.attemptId) || !isId(input.gateId) || !isId(input.chunkId)) {
    return invalidInputResult(state);
  }
  if (!isCode(input.passageGridCode) || !isCode(input.gateSocketCode)) {
    return invalidInputResult(state);
  }

  const guard = guardAttempt(state, input.attemptId, input.gateId);
  if (guard.error) return makeResult(state, guard.error);
  const expected = guard.attempt.expected;
  if (input.chunkId !== expected.chunkId) {
    return makeResult(state, makeVerdict({
      ok: false, allowed: false, code: 'chunk_id_mismatch', missing: missingFor(guard.attempt),
    }));
  }
  if (input.passageGridCode !== expected.passageGridCode) {
    return makeResult(state, makeVerdict({
      ok: false,
      allowed: false,
      code: 'passage_grid_mismatch',
      missing: missingFor(guard.attempt),
    }));
  }
  if (input.gateSocketCode !== expected.gateSocketCode) {
    return makeResult(state, makeVerdict({
      ok: false,
      allowed: false,
      code: 'gate_socket_mismatch',
      missing: missingFor(guard.attempt),
    }));
  }
  const already = guard.attempt.collisionReady;
  const next = cloneData(state);
  next.attempt.collisionReady = true;
  next.attempt.collisionSignal = {
    chunkId: input.chunkId,
    passageGridCode: input.passageGridCode,
    gateSocketCode: input.gateSocketCode,
  };
  return makeResult(next, makeVerdict({
    ok: true,
    allowed: next.attempt.renderReady && next.attempt.collisionReady,
    code: already ? 'collision_already_ready' : 'collision_ready_recorded',
    missing: missingFor(next.attempt),
    idempotent: already,
  }));
}

// Pure judgement: never changes state. ok=true means the question was valid;
// allowed=true only when both sides are ready in this same attempt.
export function evaluateGateTransition(stateInput, input) {
  const state = canonicalState(stateInput);
  if (state === null) return invalidInputResult(emptyState());
  if (!hasExactKeys(input, ['attemptId', 'gateId'])) return invalidInputResult(state);
  if (!isId(input.attemptId) || !isId(input.gateId)) return invalidInputResult(state);
  const guard = guardAttempt(state, input.attemptId, input.gateId);
  if (guard.error) return makeResult(state, guard.error);
  const missing = missingFor(guard.attempt);
  const allowed = missing.length === 0;
  return makeResult(state, makeVerdict({
    ok: true,
    allowed,
    code: allowed ? 'ready' : 'not_ready',
    missing,
  }));
}

export function commitGateTransition(stateInput, input) {
  const state = canonicalState(stateInput);
  if (state === null) return invalidInputResult(emptyState());
  if (!hasExactKeys(input, ['attemptId', 'gateId'])) return invalidInputResult(state);
  if (!isId(input.attemptId) || !isId(input.gateId)) return invalidInputResult(state);
  const guard = guardAttempt(state, input.attemptId, input.gateId);
  if (guard.error) return makeResult(state, guard.error);
  const missing = missingFor(guard.attempt);
  if (missing.length !== 0) {
    // Includes the preview-only case: a preview plan is not a completed load.
    return makeResult(state, makeVerdict({
      ok: false, allowed: false, code: 'not_ready', missing,
    }));
  }
  const transition = {
    attemptId: guard.attempt.attemptId,
    gateId: guard.attempt.gateId,
    fromChunkId: guard.attempt.fromChunkId,
    toChunkId: guard.attempt.toChunkId,
  };
  const next = cloneData(state);
  next.activeChunkId = transition.toChunkId;
  next.preloadChunkIds = next.preloadChunkIds.filter((id) => id !== transition.toChunkId);
  next.attempt = null;
  next.completedTransitions = [...next.completedTransitions, transition];
  next.lastCompleted = { ...transition };
  return makeResult(next, makeVerdict({
    ok: true, allowed: true, code: 'transition_committed',
  }));
}

// Rear-chunk unload is judged only after the transition has completed.
export function evaluateRearChunkUnload(stateInput, input) {
  const state = canonicalState(stateInput);
  if (state === null) return invalidInputResult(emptyState());
  if (!hasAllowedKeys(input, ['chunkId'], ['gateId'])) return invalidInputResult(state);
  if (!isId(input.chunkId)) return invalidInputResult(state);
  if (Object.prototype.hasOwnProperty.call(input, 'gateId') && !isId(input.gateId)) {
    return invalidInputResult(state);
  }
  const deny = (code) => makeResult(state, makeVerdict({ ok: false, allowed: false, code }));

  if (state.attempt !== null && input.chunkId === state.attempt.fromChunkId) {
    return deny('transition_not_complete');
  }
  if (state.lastCompleted === null) return deny('transition_not_complete');
  if (Object.prototype.hasOwnProperty.call(input, 'gateId')
    && input.gateId !== state.lastCompleted.gateId) {
    return deny('transition_not_complete');
  }
  if (input.chunkId === state.activeChunkId) return deny('active_chunk_in_use');
  if (input.chunkId !== state.lastCompleted.fromChunkId) return deny('not_rear_chunk');
  if (state.preloadChunkIds.includes(input.chunkId)) return deny('chunk_preloaded');
  return makeResult(state, makeVerdict({
    ok: true, allowed: true, code: 'rear_chunk_unload_allowed',
  }));
}

// ---------------------------------------------------------------------------
// Snapshot + persistence
// ---------------------------------------------------------------------------

export function getChunkGateReadiness(stateInput) {
  const state = canonicalState(stateInput);
  if (state === null) {
    return deepFreeze({
      ok: false,
      code: 'invalid_input',
      activeChunkId: null,
      preloadChunkIds: [],
      attemptId: null,
      gateId: null,
      previewPlanSeen: false,
      renderReady: false,
      collisionReady: false,
      transitionAllowed: false,
      missing: ['render_ready', 'collision_ready'],
      completedGateIds: [],
      staleAttemptIds: [],
    });
  }
  const attempt = state.attempt;
  const missing = attempt === null ? ['render_ready', 'collision_ready'] : missingFor(attempt);
  return deepFreeze({
    ok: true,
    code: 'snapshot',
    activeChunkId: state.activeChunkId,
    preloadChunkIds: [...state.preloadChunkIds],
    attemptId: attempt === null ? null : attempt.attemptId,
    gateId: attempt === null ? null : attempt.gateId,
    previewPlanSeen: attempt === null ? false : attempt.previewPlanSeen,
    renderReady: attempt === null ? false : attempt.renderReady,
    collisionReady: attempt === null ? false : attempt.collisionReady,
    transitionAllowed: attempt !== null && missing.length === 0,
    missing,
    completedGateIds: state.completedTransitions.map((entry) => entry.gateId),
    staleAttemptIds: [...state.staleAttemptIds],
  });
}

export function serializeChunkGateState(stateInput) {
  const state = canonicalState(stateInput);
  if (state === null) {
    return deepFreeze({ ok: false, code: 'invalid_input', json: null });
  }
  // Canonical construction above fixes key order, so this is deterministic.
  return deepFreeze({ ok: true, code: 'serialized', json: JSON.stringify(state) });
}

export function restoreChunkGateState(json) {
  if (typeof json !== 'string' || json.length === 0 || json.length > MAX_JSON_LENGTH) {
    return invalidInputResult(emptyState());
  }
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    return invalidInputResult(emptyState());
  }
  const state = canonicalState(parsed);
  if (state === null) return invalidInputResult(emptyState());
  const attempt = state.attempt;
  const missing = attempt === null ? ['render_ready', 'collision_ready'] : missingFor(attempt);
  return makeResult(state, makeVerdict({
    ok: true,
    allowed: attempt !== null && missing.length === 0,
    code: 'restored',
    missing: attempt === null ? [] : missing,
  }));
}
