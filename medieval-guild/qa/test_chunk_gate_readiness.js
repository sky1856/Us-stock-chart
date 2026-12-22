// test_chunk_gate_readiness.js — II4 chunk/gate readiness checks.
// Run: node medieval-guild/qa/test_chunk_gate_readiness.js
// Self-contained asserts; prints "N pass, 0 fail" and exits 1 on any failure.
// NOTE: actual rendering, collision and real-device behaviour are NOT
// verified here; only the readiness judgement logic is tested.

import assert from 'node:assert/strict';
import {
  CHUNK_GATE_LIMITS,
  beginGateAttempt,
  commitGateTransition,
  createChunkGateState,
  evaluateGateTransition,
  evaluateRearChunkUnload,
  getChunkGateReadiness,
  recordPreviewPlan,
  restoreChunkGateState,
  serializeChunkGateState,
  signalCollisionReady,
  signalRenderReady,
  validateChunkCaps,
} from '../src/chunk_gate_readiness.js';

let pass = 0;
let fail = 0;
const failures = [];

function check(name, fn) {
  try {
    fn();
    pass += 1;
  } catch (error) {
    fail += 1;
    failures.push(`${name}: ${error && error.message ? error.message : String(error)}`);
  }
}

const EXPECTED = {
  chunkId: 'chunk-b',
  lod: 2,
  materialCodes: ['mat-wood', 'mat-stone'],
  passageGridCode: 'grid-b',
  gateSocketCode: 'socket-gate-1',
};

function freshState() {
  const created = createChunkGateState({
    activeChunkId: 'chunk-a',
    preloadChunkIds: ['chunk-b'],
  });
  assert.equal(created.verdict.ok, true);
  return created.state;
}

function begunState(attemptId = 'attempt-1') {
  const begun = beginGateAttempt(freshState(), {
    attemptId,
    gateId: 'gate-1',
    fromChunkId: 'chunk-a',
    toChunkId: 'chunk-b',
    expected: { ...EXPECTED, materialCodes: [...EXPECTED.materialCodes] },
  });
  assert.equal(begun.verdict.ok, true, begun.verdict.code);
  return begun.state;
}

function renderSignal(attemptId = 'attempt-1', overrides = {}) {
  return {
    attemptId,
    gateId: 'gate-1',
    chunkId: 'chunk-b',
    lod: 2,
    materialCodes: ['mat-stone', 'mat-wood'], // set order must not matter
    ...overrides,
  };
}

function collisionSignal(attemptId = 'attempt-1', overrides = {}) {
  return {
    attemptId,
    gateId: 'gate-1',
    chunkId: 'chunk-b',
    passageGridCode: 'grid-b',
    gateSocketCode: 'socket-gate-1',
    ...overrides,
  };
}

function readyState(attemptId = 'attempt-1') {
  const afterRender = signalRenderReady(begunState(attemptId), renderSignal(attemptId));
  assert.equal(afterRender.verdict.ok, true, afterRender.verdict.code);
  const afterCollision = signalCollisionReady(
    afterRender.state,
    collisionSignal(attemptId),
  );
  assert.equal(afterCollision.verdict.ok, true, afterCollision.verdict.code);
  return afterCollision.state;
}

function committedState() {
  const committed = commitGateTransition(readyState(), {
    attemptId: 'attempt-1',
    gateId: 'gate-1',
  });
  assert.equal(committed.verdict.ok, true, committed.verdict.code);
  return committed.state;
}

// --- limits / creation / caps ---------------------------------------------

check('limits are active 1 + preload max 2', () => {
  assert.equal(CHUNK_GATE_LIMITS.maxActiveChunks, 1);
  assert.equal(CHUNK_GATE_LIMITS.maxPreloadChunks, 2);
  assert.equal(Object.isFrozen(CHUNK_GATE_LIMITS), true);
});

check('create state ok and frozen', () => {
  const created = createChunkGateState({ activeChunkId: 'chunk-a', preloadChunkIds: ['chunk-b'] });
  assert.equal(created.verdict.code, 'state_created');
  assert.equal(created.state.activeChunkId, 'chunk-a');
  assert.equal(Object.isFrozen(created), true);
  assert.equal(Object.isFrozen(created.state), true);
  assert.equal(Object.isFrozen(created.state.preloadChunkIds), true);
  assert.equal(Object.isFrozen(created.verdict), true);
  assert.equal(Object.isFrozen(created.verdict.missing), true);
});

check('caps: valid 1 active + 2 preload', () => {
  const v = validateChunkCaps({
    activeChunkIds: ['chunk-a'],
    preloadChunkIds: ['chunk-b', 'chunk-c'],
  });
  assert.equal(v.ok, true);
  assert.equal(v.code, 'caps_ok');
});

check('caps: 2 active rejected', () => {
  const v = validateChunkCaps({ activeChunkIds: ['chunk-a', 'chunk-b'], preloadChunkIds: [] });
  assert.equal(v.ok, false);
  assert.equal(v.code, 'active_cap_exceeded');
});

check('caps: 0 active rejected', () => {
  const v = validateChunkCaps({ activeChunkIds: [], preloadChunkIds: [] });
  assert.equal(v.ok, false);
  assert.equal(v.code, 'active_missing');
});

check('caps: 3 preload rejected', () => {
  const v = validateChunkCaps({
    activeChunkIds: ['chunk-a'],
    preloadChunkIds: ['chunk-b', 'chunk-c', 'chunk-d'],
  });
  assert.equal(v.ok, false);
  assert.equal(v.code, 'preload_cap_exceeded');
});

check('caps: active/preload overlap rejected', () => {
  const v = validateChunkCaps({ activeChunkIds: ['chunk-a'], preloadChunkIds: ['chunk-a'] });
  assert.equal(v.ok, false);
  assert.equal(v.code, 'chunk_overlap');
});

check('caps: duplicate preload rejected', () => {
  const v = validateChunkCaps({
    activeChunkIds: ['chunk-a'],
    preloadChunkIds: ['chunk-b', 'chunk-b'],
  });
  assert.equal(v.ok, false);
  assert.equal(v.code, 'duplicate_chunk');
});

check('create with 3 preload fails closed', () => {
  const created = createChunkGateState({
    activeChunkId: 'chunk-a',
    preloadChunkIds: ['chunk-b', 'chunk-c', 'chunk-d'],
  });
  assert.equal(created.verdict.ok, false);
  assert.equal(created.verdict.code, 'preload_cap_exceeded');
  assert.equal(created.state.activeChunkId, null);
});

check('create with polluted input fails closed', () => {
  const polluted = JSON.parse('{"activeChunkId":"chunk-a","__proto__":{"x":1}}');
  const created = createChunkGateState(polluted);
  assert.equal(created.verdict.ok, false);
  assert.equal(created.verdict.code, 'invalid_input');
  assert.equal({}.x, undefined);
});

// --- begin attempt ----------------------------------------------------------

check('begin attempt ok, both sides missing', () => {
  const begun = beginGateAttempt(freshState(), {
    attemptId: 'attempt-1',
    gateId: 'gate-1',
    fromChunkId: 'chunk-a',
    toChunkId: 'chunk-b',
    expected: EXPECTED,
  });
  assert.equal(begun.verdict.ok, true);
  assert.equal(begun.verdict.allowed, false);
  assert.deepEqual(begun.verdict.missing, ['render_ready', 'collision_ready']);
});

check('begin with wrong from-chunk rejected', () => {
  const begun = beginGateAttempt(freshState(), {
    attemptId: 'attempt-1',
    gateId: 'gate-1',
    fromChunkId: 'chunk-z',
    toChunkId: 'chunk-b',
    expected: EXPECTED,
  });
  assert.equal(begun.verdict.ok, false);
  assert.equal(begun.verdict.code, 'active_chunk_mismatch');
  assert.equal(begun.state.attempt, null);
});

check('begin with expected chunk id mismatch rejected', () => {
  const begun = beginGateAttempt(freshState(), {
    attemptId: 'attempt-1',
    gateId: 'gate-1',
    fromChunkId: 'chunk-a',
    toChunkId: 'chunk-b',
    expected: { ...EXPECTED, chunkId: 'chunk-c' },
  });
  assert.equal(begun.verdict.ok, false);
  assert.equal(begun.verdict.code, 'chunk_id_mismatch');
});

check('begin with 3 preload rejected by cap', () => {
  const begun = beginGateAttempt(freshState(), {
    attemptId: 'attempt-1',
    gateId: 'gate-1',
    fromChunkId: 'chunk-a',
    toChunkId: 'chunk-b',
    expected: EXPECTED,
    preloadChunkIds: ['chunk-b', 'chunk-c', 'chunk-d'],
  });
  assert.equal(begun.verdict.ok, false);
  assert.equal(begun.verdict.code, 'preload_cap_exceeded');
});

check('begin implicit preload beyond cap rejected', () => {
  const created = createChunkGateState({
    activeChunkId: 'chunk-a',
    preloadChunkIds: ['chunk-x', 'chunk-y'],
  });
  const begun = beginGateAttempt(created.state, {
    attemptId: 'attempt-1',
    gateId: 'gate-1',
    fromChunkId: 'chunk-a',
    toChunkId: 'chunk-b',
    expected: EXPECTED,
  });
  assert.equal(begun.verdict.ok, false);
  assert.equal(begun.verdict.code, 'preload_cap_exceeded');
});

check('begin preload missing target rejected', () => {
  const begun = beginGateAttempt(freshState(), {
    attemptId: 'attempt-1',
    gateId: 'gate-1',
    fromChunkId: 'chunk-a',
    toChunkId: 'chunk-b',
    expected: EXPECTED,
    preloadChunkIds: ['chunk-c'],
  });
  assert.equal(begun.verdict.ok, false);
  assert.equal(begun.verdict.code, 'preload_missing_target');
});

check('begin identical re-send is idempotent', () => {
  const state = begunState();
  const again = beginGateAttempt(state, {
    attemptId: 'attempt-1',
    gateId: 'gate-1',
    fromChunkId: 'chunk-a',
    toChunkId: 'chunk-b',
    expected: EXPECTED,
  });
  assert.equal(again.verdict.ok, true);
  assert.equal(again.verdict.idempotent, true);
  assert.deepEqual(again.state, state);
});

check('begin same attemptId with different spec conflicts', () => {
  const again = beginGateAttempt(begunState(), {
    attemptId: 'attempt-1',
    gateId: 'gate-1',
    fromChunkId: 'chunk-a',
    toChunkId: 'chunk-b',
    expected: { ...EXPECTED, lod: 3 },
  });
  assert.equal(again.verdict.ok, false);
  assert.equal(again.verdict.code, 'attempt_id_conflict');
});

// --- preview_plan is not loading complete -----------------------------------

check('preview only: evaluate not allowed, both missing', () => {
  const previewed = recordPreviewPlan(begunState(), {
    attemptId: 'attempt-1',
    gateId: 'gate-1',
    chunkId: 'chunk-b',
  });
  assert.equal(previewed.verdict.ok, true);
  assert.equal(previewed.verdict.allowed, false);
  assert.equal(previewed.verdict.code, 'preview_recorded_not_ready');
  const evaluated = evaluateGateTransition(previewed.state, {
    attemptId: 'attempt-1',
    gateId: 'gate-1',
  });
  assert.equal(evaluated.verdict.allowed, false);
  assert.deepEqual(evaluated.verdict.missing, ['render_ready', 'collision_ready']);
});

check('preview only: commit forbidden and state unchanged', () => {
  const previewed = recordPreviewPlan(begunState(), {
    attemptId: 'attempt-1',
    gateId: 'gate-1',
    chunkId: 'chunk-b',
  });
  const committed = commitGateTransition(previewed.state, {
    attemptId: 'attempt-1',
    gateId: 'gate-1',
  });
  assert.equal(committed.verdict.ok, false);
  assert.equal(committed.verdict.allowed, false);
  assert.equal(committed.verdict.code, 'not_ready');
  assert.deepEqual(committed.verdict.missing, ['render_ready', 'collision_ready']);
  assert.equal(committed.state.activeChunkId, 'chunk-a');
  assert.deepEqual(committed.state, previewed.state);
});

check('preview re-send is idempotent', () => {
  const first = recordPreviewPlan(begunState(), {
    attemptId: 'attempt-1', gateId: 'gate-1', chunkId: 'chunk-b',
  });
  const second = recordPreviewPlan(first.state, {
    attemptId: 'attempt-1', gateId: 'gate-1', chunkId: 'chunk-b',
  });
  assert.equal(second.verdict.idempotent, true);
  assert.deepEqual(second.state, first.state);
});

check('preview with chunk id mismatch rejected', () => {
  const previewed = recordPreviewPlan(begunState(), {
    attemptId: 'attempt-1', gateId: 'gate-1', chunkId: 'chunk-c',
  });
  assert.equal(previewed.verdict.ok, false);
  assert.equal(previewed.verdict.code, 'chunk_id_mismatch');
  assert.equal(previewed.state.attempt.previewPlanSeen, false);
});

// --- one side only ------------------------------------------------------------

check('render only: commit forbidden, collision reported missing', () => {
  const afterRender = signalRenderReady(begunState(), renderSignal());
  assert.equal(afterRender.verdict.ok, true);
  assert.equal(afterRender.verdict.allowed, false);
  assert.deepEqual(afterRender.verdict.missing, ['collision_ready']);
  const committed = commitGateTransition(afterRender.state, {
    attemptId: 'attempt-1', gateId: 'gate-1',
  });
  assert.equal(committed.verdict.ok, false);
  assert.deepEqual(committed.verdict.missing, ['collision_ready']);
  assert.equal(committed.state.activeChunkId, 'chunk-a');
});

check('collision only: commit forbidden, render reported missing', () => {
  const afterCollision = signalCollisionReady(begunState(), collisionSignal());
  assert.equal(afterCollision.verdict.ok, true);
  assert.equal(afterCollision.verdict.allowed, false);
  assert.deepEqual(afterCollision.verdict.missing, ['render_ready']);
  const committed = commitGateTransition(afterCollision.state, {
    attemptId: 'attempt-1', gateId: 'gate-1',
  });
  assert.equal(committed.verdict.ok, false);
  assert.deepEqual(committed.verdict.missing, ['render_ready']);
});

check('preview + render only still not allowed', () => {
  const previewed = recordPreviewPlan(begunState(), {
    attemptId: 'attempt-1', gateId: 'gate-1', chunkId: 'chunk-b',
  });
  const afterRender = signalRenderReady(previewed.state, renderSignal());
  const evaluated = evaluateGateTransition(afterRender.state, {
    attemptId: 'attempt-1', gateId: 'gate-1',
  });
  assert.equal(evaluated.verdict.allowed, false);
  assert.deepEqual(evaluated.verdict.missing, ['collision_ready']);
});

// --- signal mismatches --------------------------------------------------------

check('render chunk id mismatch rejected, not ready', () => {
  const result = signalRenderReady(begunState(), renderSignal('attempt-1', { chunkId: 'chunk-c' }));
  assert.equal(result.verdict.ok, false);
  assert.equal(result.verdict.code, 'chunk_id_mismatch');
  assert.equal(result.state.attempt.renderReady, false);
});

check('render LOD mismatch rejected', () => {
  const result = signalRenderReady(begunState(), renderSignal('attempt-1', { lod: 1 }));
  assert.equal(result.verdict.ok, false);
  assert.equal(result.verdict.code, 'lod_mismatch');
  assert.equal(result.state.attempt.renderReady, false);
});

check('render material subset rejected', () => {
  const result = signalRenderReady(
    begunState(),
    renderSignal('attempt-1', { materialCodes: ['mat-stone'] }),
  );
  assert.equal(result.verdict.ok, false);
  assert.equal(result.verdict.code, 'material_mismatch');
});

check('render material superset rejected', () => {
  const result = signalRenderReady(
    begunState(),
    renderSignal('attempt-1', { materialCodes: ['mat-stone', 'mat-wood', 'mat-gold'] }),
  );
  assert.equal(result.verdict.ok, false);
  assert.equal(result.verdict.code, 'material_mismatch');
});

check('render material duplicate codes are invalid input', () => {
  const result = signalRenderReady(
    begunState(),
    renderSignal('attempt-1', { materialCodes: ['mat-stone', 'mat-stone'] }),
  );
  assert.equal(result.verdict.ok, false);
  assert.equal(result.verdict.code, 'invalid_input');
});

check('collision chunk id mismatch rejected', () => {
  const result = signalCollisionReady(
    begunState(),
    collisionSignal('attempt-1', { chunkId: 'chunk-c' }),
  );
  assert.equal(result.verdict.ok, false);
  assert.equal(result.verdict.code, 'chunk_id_mismatch');
  assert.equal(result.state.attempt.collisionReady, false);
});

check('collision passage grid mismatch rejected', () => {
  const result = signalCollisionReady(
    begunState(),
    collisionSignal('attempt-1', { passageGridCode: 'grid-other' }),
  );
  assert.equal(result.verdict.ok, false);
  assert.equal(result.verdict.code, 'passage_grid_mismatch');
});

check('collision gate socket mismatch rejected', () => {
  const result = signalCollisionReady(
    begunState(),
    collisionSignal('attempt-1', { gateSocketCode: 'socket-other' }),
  );
  assert.equal(result.verdict.ok, false);
  assert.equal(result.verdict.code, 'gate_socket_mismatch');
});

check('signal with wrong gate id rejected', () => {
  const result = signalRenderReady(begunState(), renderSignal('attempt-1', { gateId: 'gate-2' }));
  assert.equal(result.verdict.ok, false);
  assert.equal(result.verdict.code, 'gate_id_mismatch');
});

// --- both ready, idempotency, commit, duplicate -------------------------------

check('both ready in same attempt: evaluate allowed', () => {
  const evaluated = evaluateGateTransition(readyState(), {
    attemptId: 'attempt-1', gateId: 'gate-1',
  });
  assert.equal(evaluated.verdict.ok, true);
  assert.equal(evaluated.verdict.allowed, true);
  assert.equal(evaluated.verdict.code, 'ready');
  assert.deepEqual(evaluated.verdict.missing, []);
});

check('evaluate is pure: state unchanged', () => {
  const state = readyState();
  const evaluated = evaluateGateTransition(state, { attemptId: 'attempt-1', gateId: 'gate-1' });
  assert.deepEqual(evaluated.state, state);
  assert.notEqual(evaluated.state, state);
});

check('render ready re-send idempotent', () => {
  const first = signalRenderReady(begunState(), renderSignal());
  const second = signalRenderReady(first.state, renderSignal());
  assert.equal(second.verdict.ok, true);
  assert.equal(second.verdict.idempotent, true);
  assert.equal(second.verdict.code, 'render_already_ready');
  assert.deepEqual(second.state, first.state);
});

check('collision ready re-send idempotent', () => {
  const first = signalCollisionReady(begunState(), collisionSignal());
  const second = signalCollisionReady(first.state, collisionSignal());
  assert.equal(second.verdict.ok, true);
  assert.equal(second.verdict.idempotent, true);
  assert.equal(second.verdict.code, 'collision_already_ready');
  assert.deepEqual(second.state, first.state);
});

check('commit succeeds when both ready, active moves, preload shrinks', () => {
  const committed = commitGateTransition(readyState(), {
    attemptId: 'attempt-1', gateId: 'gate-1',
  });
  assert.equal(committed.verdict.ok, true);
  assert.equal(committed.verdict.code, 'transition_committed');
  assert.equal(committed.state.activeChunkId, 'chunk-b');
  assert.deepEqual(committed.state.preloadChunkIds, []);
  assert.equal(committed.state.attempt, null);
  assert.equal(committed.state.lastCompleted.gateId, 'gate-1');
});

check('re-commit same gate is duplicate', () => {
  const again = commitGateTransition(committedState(), {
    attemptId: 'attempt-1', gateId: 'gate-1',
  });
  assert.equal(again.verdict.ok, false);
  assert.equal(again.verdict.code, 'duplicate_transition');
  assert.equal(again.verdict.duplicate, true);
  assert.equal(again.state.activeChunkId, 'chunk-b');
});

check('begin same gate after commit is duplicate', () => {
  const begun = beginGateAttempt(committedState(), {
    attemptId: 'attempt-9',
    gateId: 'gate-1',
    fromChunkId: 'chunk-b',
    toChunkId: 'chunk-a',
    expected: { ...EXPECTED, chunkId: 'chunk-a' },
    preloadChunkIds: ['chunk-a'],
  });
  assert.equal(begun.verdict.ok, false);
  assert.equal(begun.verdict.code, 'duplicate_transition');
});

check('ready signal after commit is duplicate, not re-armed', () => {
  const result = signalRenderReady(committedState(), renderSignal());
  assert.equal(result.verdict.ok, false);
  assert.equal(result.verdict.code, 'duplicate_transition');
  assert.equal(result.state.attempt, null);
});

check('commit with no active attempt rejected', () => {
  const result = commitGateTransition(freshState(), { attemptId: 'attempt-1', gateId: 'gate-1' });
  assert.equal(result.verdict.ok, false);
  assert.equal(result.verdict.code, 'no_active_attempt');
});

// --- stale attempt tokens -----------------------------------------------------

function supersededState() {
  const first = begunState('attempt-1');
  const second = beginGateAttempt(first, {
    attemptId: 'attempt-2',
    gateId: 'gate-1',
    fromChunkId: 'chunk-a',
    toChunkId: 'chunk-b',
    expected: EXPECTED,
  });
  assert.equal(second.verdict.ok, true, second.verdict.code);
  return second.state;
}

check('superseding attempt retires previous token', () => {
  const state = supersededState();
  assert.deepEqual(state.staleAttemptIds, ['attempt-1']);
  assert.equal(state.attempt.attemptId, 'attempt-2');
  assert.equal(state.attempt.renderReady, false);
});

check('stale render signal rejected', () => {
  const result = signalRenderReady(supersededState(), renderSignal('attempt-1'));
  assert.equal(result.verdict.ok, false);
  assert.equal(result.verdict.code, 'stale_attempt');
  assert.equal(result.state.attempt.renderReady, false);
});

check('stale collision signal rejected', () => {
  const result = signalCollisionReady(supersededState(), collisionSignal('attempt-1'));
  assert.equal(result.verdict.ok, false);
  assert.equal(result.verdict.code, 'stale_attempt');
});

check('stale commit rejected even if new attempt ready', () => {
  const afterRender = signalRenderReady(supersededState(), renderSignal('attempt-2'));
  const afterCollision = signalCollisionReady(afterRender.state, collisionSignal('attempt-2'));
  const staleCommit = commitGateTransition(afterCollision.state, {
    attemptId: 'attempt-1', gateId: 'gate-1',
  });
  assert.equal(staleCommit.verdict.ok, false);
  assert.equal(staleCommit.verdict.code, 'stale_attempt');
  assert.equal(staleCommit.state.activeChunkId, 'chunk-a');
  const goodCommit = commitGateTransition(afterCollision.state, {
    attemptId: 'attempt-2', gateId: 'gate-1',
  });
  assert.equal(goodCommit.verdict.ok, true);
});

check('readiness from old attempt does not carry into new attempt', () => {
  const afterRender = signalRenderReady(begunState('attempt-1'), renderSignal('attempt-1'));
  const second = beginGateAttempt(afterRender.state, {
    attemptId: 'attempt-2',
    gateId: 'gate-1',
    fromChunkId: 'chunk-a',
    toChunkId: 'chunk-b',
    expected: EXPECTED,
  });
  assert.equal(second.state.attempt.renderReady, false);
  const evaluated = evaluateGateTransition(second.state, {
    attemptId: 'attempt-2', gateId: 'gate-1',
  });
  assert.deepEqual(evaluated.verdict.missing, ['render_ready', 'collision_ready']);
});

check('reusing a stale attemptId to begin is rejected', () => {
  const begun = beginGateAttempt(supersededState(), {
    attemptId: 'attempt-1',
    gateId: 'gate-2',
    fromChunkId: 'chunk-a',
    toChunkId: 'chunk-b',
    expected: EXPECTED,
  });
  assert.equal(begun.verdict.ok, false);
  assert.equal(begun.verdict.code, 'stale_attempt');
});

check('unknown attempt token is rejected as stale', () => {
  const result = signalRenderReady(begunState(), renderSignal('attempt-unknown'));
  assert.equal(result.verdict.ok, false);
  assert.equal(result.verdict.code, 'stale_attempt');
});

// --- rear chunk unload ---------------------------------------------------------

check('rear unload before transition complete denied', () => {
  const result = evaluateRearChunkUnload(readyState(), { chunkId: 'chunk-a', gateId: 'gate-1' });
  assert.equal(result.verdict.ok, false);
  assert.equal(result.verdict.allowed, false);
  assert.equal(result.verdict.code, 'transition_not_complete');
});

check('rear unload with no transition at all denied', () => {
  const result = evaluateRearChunkUnload(freshState(), { chunkId: 'chunk-a' });
  assert.equal(result.verdict.allowed, false);
  assert.equal(result.verdict.code, 'transition_not_complete');
});

check('rear unload allowed only after commit', () => {
  const result = evaluateRearChunkUnload(committedState(), {
    chunkId: 'chunk-a', gateId: 'gate-1',
  });
  assert.equal(result.verdict.ok, true);
  assert.equal(result.verdict.allowed, true);
  assert.equal(result.verdict.code, 'rear_chunk_unload_allowed');
});

check('unload of active chunk denied after commit', () => {
  const result = evaluateRearChunkUnload(committedState(), { chunkId: 'chunk-b' });
  assert.equal(result.verdict.allowed, false);
  assert.equal(result.verdict.code, 'active_chunk_in_use');
});

check('unload of non-rear chunk denied after commit', () => {
  const result = evaluateRearChunkUnload(committedState(), { chunkId: 'chunk-z' });
  assert.equal(result.verdict.allowed, false);
  assert.equal(result.verdict.code, 'not_rear_chunk');
});

check('unload with wrong gate id denied', () => {
  const result = evaluateRearChunkUnload(committedState(), {
    chunkId: 'chunk-a', gateId: 'gate-2',
  });
  assert.equal(result.verdict.allowed, false);
  assert.equal(result.verdict.code, 'transition_not_complete');
});

check('unload of rear chunk that is preloaded again denied', () => {
  const back = beginGateAttempt(committedState(), {
    attemptId: 'attempt-2',
    gateId: 'gate-2',
    fromChunkId: 'chunk-b',
    toChunkId: 'chunk-a',
    expected: { ...EXPECTED, chunkId: 'chunk-a' },
    preloadChunkIds: ['chunk-a'],
  });
  assert.equal(back.verdict.ok, true, back.verdict.code);
  const result = evaluateRearChunkUnload(back.state, { chunkId: 'chunk-a' });
  assert.equal(result.verdict.allowed, false);
  assert.equal(result.verdict.code, 'chunk_preloaded');
});

// --- serialize / restore -------------------------------------------------------

check('serialize/restore mid-attempt keeps readiness, commit still works', () => {
  const serialized = serializeChunkGateState(readyState());
  assert.equal(serialized.ok, true);
  const restored = restoreChunkGateState(serialized.json);
  assert.equal(restored.verdict.ok, true);
  assert.equal(restored.verdict.allowed, true);
  const committed = commitGateTransition(restored.state, {
    attemptId: 'attempt-1', gateId: 'gate-1',
  });
  assert.equal(committed.verdict.ok, true);
  assert.equal(committed.state.activeChunkId, 'chunk-b');
});

check('serialize is deterministic and canonicalises material order', () => {
  const a = serializeChunkGateState(begunState());
  const b = serializeChunkGateState(begunState());
  assert.equal(a.json, b.json);
  assert.ok(a.json.indexOf('mat-stone') < a.json.indexOf('mat-wood'));
});

check('stale token still rejected after serialize/restore', () => {
  const serialized = serializeChunkGateState(supersededState());
  const restored = restoreChunkGateState(serialized.json);
  assert.equal(restored.verdict.ok, true);
  assert.deepEqual(restored.state.staleAttemptIds, ['attempt-1']);
  const stale = signalRenderReady(restored.state, renderSignal('attempt-1'));
  assert.equal(stale.verdict.ok, false);
  assert.equal(stale.verdict.code, 'stale_attempt');
  const staleBegin = beginGateAttempt(restored.state, {
    attemptId: 'attempt-1',
    gateId: 'gate-9',
    fromChunkId: 'chunk-a',
    toChunkId: 'chunk-b',
    expected: EXPECTED,
  });
  assert.equal(staleBegin.verdict.code, 'stale_attempt');
});

check('duplicate gate still rejected after serialize/restore', () => {
  const serialized = serializeChunkGateState(committedState());
  const restored = restoreChunkGateState(serialized.json);
  const again = commitGateTransition(restored.state, {
    attemptId: 'attempt-1', gateId: 'gate-1',
  });
  assert.equal(again.verdict.code, 'duplicate_transition');
  const unload = evaluateRearChunkUnload(restored.state, { chunkId: 'chunk-a' });
  assert.equal(unload.verdict.allowed, true);
});

check('restore of invalid JSON fails closed', () => {
  const restored = restoreChunkGateState('{not json');
  assert.equal(restored.verdict.ok, false);
  assert.equal(restored.verdict.code, 'invalid_input');
  assert.equal(restored.state.activeChunkId, null);
  assert.equal(restored.state.attempt, null);
});

check('restore of polluted JSON fails closed', () => {
  const serialized = serializeChunkGateState(begunState());
  const tampered = JSON.parse(serialized.json);
  tampered.__proto__ = { polluted: true };
  // JSON.stringify drops a literal __proto__ assignment into the prototype
  // slot, so build the polluted payload textually instead.
  const pollutedJson = serialized.json.replace(
    '"version":1',
    '"version":1,"__proto__":{"polluted":true}',
  );
  assert.notEqual(pollutedJson, serialized.json);
  const restored = restoreChunkGateState(pollutedJson);
  assert.equal(restored.verdict.ok, false);
  assert.equal(restored.state.attempt, null);
  assert.equal({}.polluted, undefined);
});

check('restore of tampered readiness (ready without signal) fails closed', () => {
  const serialized = serializeChunkGateState(begunState());
  const tampered = JSON.parse(serialized.json);
  tampered.attempt.renderReady = true;
  tampered.attempt.collisionReady = true;
  const restored = restoreChunkGateState(JSON.stringify(tampered));
  assert.equal(restored.verdict.ok, false);
  assert.equal(restored.state.attempt, null);
});

check('restore of cap-violating state fails closed', () => {
  const serialized = serializeChunkGateState(begunState());
  const tampered = JSON.parse(serialized.json);
  tampered.preloadChunkIds = ['chunk-b', 'chunk-c', 'chunk-d'];
  const restored = restoreChunkGateState(JSON.stringify(tampered));
  assert.equal(restored.verdict.ok, false);
  assert.equal(restored.state.activeChunkId, null);
});

check('serialize of invalid state fails closed', () => {
  const serialized = serializeChunkGateState({ version: 1, bogus: true });
  assert.equal(serialized.ok, false);
  assert.equal(serialized.json, null);
});

// --- purity: immutability, freezing, deep copy, pollution ---------------------

check('inputs are never mutated', () => {
  const state = begunState();
  const stateBefore = JSON.stringify(state);
  const signal = renderSignal();
  const signalBefore = JSON.stringify(signal);
  signalRenderReady(state, signal);
  recordPreviewPlan(state, { attemptId: 'attempt-1', gateId: 'gate-1', chunkId: 'chunk-b' });
  commitGateTransition(state, { attemptId: 'attempt-1', gateId: 'gate-1' });
  assert.equal(JSON.stringify(state), stateBefore);
  assert.equal(JSON.stringify(signal), signalBefore);
});

check('begin input spec is deep-copied, later mutation has no effect', () => {
  const expected = { ...EXPECTED, materialCodes: [...EXPECTED.materialCodes] };
  const begun = beginGateAttempt(freshState(), {
    attemptId: 'attempt-1',
    gateId: 'gate-1',
    fromChunkId: 'chunk-a',
    toChunkId: 'chunk-b',
    expected,
  });
  expected.materialCodes.push('mat-gold');
  expected.lod = 9;
  assert.deepEqual(begun.state.attempt.expected.materialCodes, ['mat-stone', 'mat-wood']);
  assert.equal(begun.state.attempt.expected.lod, 2);
});

check('returned state is deeply frozen', () => {
  const state = readyState();
  assert.equal(Object.isFrozen(state), true);
  assert.equal(Object.isFrozen(state.attempt), true);
  assert.equal(Object.isFrozen(state.attempt.expected), true);
  assert.equal(Object.isFrozen(state.attempt.expected.materialCodes), true);
  assert.equal(Object.isFrozen(state.attempt.renderSignal), true);
  assert.throws(() => { state.activeChunkId = 'chunk-z'; }, TypeError);
  assert.throws(() => { state.preloadChunkIds.push('chunk-z'); }, TypeError);
  assert.throws(() => { state.attempt.renderReady = false; }, TypeError);
});

check('returned state is a copy, not the input reference', () => {
  const state = begunState();
  const result = signalRenderReady(state, renderSignal());
  assert.notEqual(result.state, state);
  assert.notEqual(result.state.attempt, state.attempt);
  assert.equal(state.attempt.renderReady, false);
  assert.equal(result.state.attempt.renderReady, true);
});

check('polluted signal input fails closed, state unchanged', () => {
  const state = begunState();
  const polluted = JSON.parse(
    '{"attemptId":"attempt-1","gateId":"gate-1","chunkId":"chunk-b","lod":2,'
    + '"materialCodes":["mat-stone","mat-wood"],"constructor":{"x":1}}',
  );
  const result = signalRenderReady(state, polluted);
  assert.equal(result.verdict.ok, false);
  assert.equal(result.verdict.code, 'invalid_input');
  assert.deepEqual(result.state, state);
});

check('getter-based input fails closed', () => {
  const evil = {
    attemptId: 'attempt-1',
    gateId: 'gate-1',
    chunkId: 'chunk-b',
    lod: 2,
  };
  Object.defineProperty(evil, 'materialCodes', {
    enumerable: true,
    get() { return ['mat-stone', 'mat-wood']; },
  });
  const result = signalRenderReady(begunState(), evil);
  assert.equal(result.verdict.ok, false);
  assert.equal(result.verdict.code, 'invalid_input');
});

check('invalid state input fails closed to empty state', () => {
  const result = commitGateTransition(
    { version: 1, activeChunkId: 'chunk-a' },
    { attemptId: 'attempt-1', gateId: 'gate-1' },
  );
  assert.equal(result.verdict.ok, false);
  assert.equal(result.verdict.code, 'invalid_input');
  assert.equal(result.state.activeChunkId, null);
  assert.equal(result.state.attempt, null);
});

check('non-object and wrong-type inputs fail closed', () => {
  for (const bad of [null, undefined, 42, 'chunk-a', [], true]) {
    const result = signalRenderReady(begunState(), bad);
    assert.equal(result.verdict.ok, false);
    assert.equal(result.verdict.allowed, false);
  }
  const badLod = signalRenderReady(begunState(), renderSignal('attempt-1', { lod: 2.5 }));
  assert.equal(badLod.verdict.code, 'invalid_input');
  const badId = signalRenderReady(begunState(), renderSignal('attempt 1'));
  assert.equal(badId.verdict.code, 'invalid_input');
});

check('determinism: same sequence twice gives identical results', () => {
  const run = () => {
    const previewed = recordPreviewPlan(begunState(), {
      attemptId: 'attempt-1', gateId: 'gate-1', chunkId: 'chunk-b',
    });
    const afterRender = signalRenderReady(previewed.state, renderSignal());
    const afterCollision = signalCollisionReady(afterRender.state, collisionSignal());
    return commitGateTransition(afterCollision.state, {
      attemptId: 'attempt-1', gateId: 'gate-1',
    });
  };
  assert.deepEqual(run(), run());
});

check('snapshot reports readiness and missing items', () => {
  const previewed = recordPreviewPlan(begunState(), {
    attemptId: 'attempt-1', gateId: 'gate-1', chunkId: 'chunk-b',
  });
  const snapshot = getChunkGateReadiness(previewed.state);
  assert.equal(snapshot.ok, true);
  assert.equal(snapshot.previewPlanSeen, true);
  assert.equal(snapshot.renderReady, false);
  assert.equal(snapshot.transitionAllowed, false);
  assert.deepEqual(snapshot.missing, ['render_ready', 'collision_ready']);
  assert.equal(Object.isFrozen(snapshot), true);
  const readySnapshot = getChunkGateReadiness(readyState());
  assert.equal(readySnapshot.transitionAllowed, true);
  assert.deepEqual(readySnapshot.missing, []);
});

check('snapshot of invalid state fails closed', () => {
  const snapshot = getChunkGateReadiness({ nope: true });
  assert.equal(snapshot.ok, false);
  assert.equal(snapshot.transitionAllowed, false);
  assert.equal(snapshot.activeChunkId, null);
});

// --- report -------------------------------------------------------------------

for (const failure of failures) {
  console.error(`FAIL ${failure}`);
}
console.log(`${pass} pass, ${fail} fail`);
if (fail !== 0) process.exit(1);
