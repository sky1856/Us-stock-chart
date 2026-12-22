// Dark Muse Engine v2.1.1 realtime collaboration/sync QA. Run: node <this file>
import assert from 'node:assert/strict';
import {
  BLOCK_META, ENGINE_VERSION, LIMITS,
  planLatencyCompensation, planPredictionRollback, planReconnectRecovery,
  planSnapshotDelta, planTickSync, resolveSharedState, validateClientInput,
} from '../src/rpg/dark_muse_realtime_v49.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };

t('meta frozen, version 2.1.1, pure kind', () => {
  assert.equal(ENGINE_VERSION, '2.1.1');
  assert.equal(BLOCK_META.kind, 'pure');
  assert.ok(Object.isFrozen(BLOCK_META));
  assert.equal(BLOCK_META.deps.length, 0);
});
t('tick sync within budget, deterministic', () => {
  const a = planTickSync({ players: 4, tickRate: 20, deltaBytes: 512 });
  assert.equal(a.ok, true);
  assert.equal(a.tickRate, 20);
  assert.equal(a.bytesPerSecPerPlayer, 10240);
  assert.deepEqual(a, planTickSync({ players: 4, tickRate: 20, deltaBytes: 512 }));
});
t('tick sync degrades rate instead of busting mobile budget', () => {
  const r = planTickSync({ players: 8, tickRate: 60, deltaBytes: 4096, budgetBytesPerSec: 32768 });
  assert.equal(r.degraded, true);
  assert.ok(r.bytesPerSecPerPlayer <= 32768);
  assert.ok(r.tickRate >= LIMITS.tickRateMin);
});
t('tick sync rejects out-of-range input fail-closed', () => {
  assert.equal(planTickSync({ players: 0 }).ok, false);
  assert.equal(planTickSync({ tickRate: 1000 }).ok, false);
  assert.equal(planTickSync(null).ok, false);
});
t('delta packs changed entities in id order within budget', () => {
  const r = planSnapshotDelta({
    baseTick: 100, serverTick: 110, budgetBytes: 1000,
    entities: [
      { id: 'mob:b', bytes: 400, changedTick: 105 },
      { id: 'mob:a', bytes: 400, changedTick: 101 },
      { id: 'mob:c', bytes: 400, changedTick: 109 },
      { id: 'mob:old', bytes: 10, changedTick: 90 },
    ],
  });
  assert.equal(r.mode, 'delta-partial');
  assert.deepEqual([...r.entities], ['mob:a', 'mob:b']);
  assert.equal(r.bytes, 800);
  assert.equal(r.deferred, 1);
  assert.deepEqual([...r.deferredIds], ['mob:c']);
  assert.equal(r.complete, false);
  assert.equal(r.resumeAfterId, 'mob:b');
  assert.deepEqual(r.nextCursor, { fromTick: 100, toTick: 110, afterId: 'mob:b' });
  assert.equal(r.ackTick, 100);
  assert.equal(r.advanceBaseline, false);
});
t('DOT counterexample: partial delta to tick 10 keeps baseline, resume sends rest', () => {
  const entities = [
    { id: 'mob:a', bytes: 600, changedTick: 9 },
    { id: 'mob:b', bytes: 600, changedTick: 10 },
  ];
  const first = planSnapshotDelta({ baseTick: 0, serverTick: 10, budgetBytes: 1000, entities });
  assert.equal(first.mode, 'delta-partial');
  assert.deepEqual([...first.entities], ['mob:a']);
  assert.equal(first.toTick, 10);
  // toTick must not become the next base: nothing is acked yet.
  assert.equal(first.ackTick, 0);
  assert.equal(first.advanceBaseline, false);
  assert.deepEqual([...first.deferredIds], ['mob:b']);
  const second = planSnapshotDelta({ baseTick: 0, serverTick: 10, budgetBytes: 1000, entities, cursor: first.nextCursor });
  assert.equal(second.mode, 'delta');
  assert.deepEqual([...second.entities], ['mob:b']);
  assert.equal(second.complete, true);
  assert.equal(second.deferred, 0);
  assert.equal(second.nextCursor, null);
  assert.equal(second.ackTick, 10);
  assert.equal(second.advanceBaseline, true);
  // resumeAfterId form continues identically; stale cursor is rejected.
  const viaId = planSnapshotDelta({ baseTick: 0, serverTick: 10, budgetBytes: 1000, entities, resumeAfterId: first.resumeAfterId });
  assert.deepEqual([...viaId.entities], ['mob:b']);
  assert.equal(planSnapshotDelta({ baseTick: 0, serverTick: 11, budgetBytes: 1000, entities, cursor: first.nextCursor }).reason, 'cursor-mismatch');
  assert.equal(planSnapshotDelta({ baseTick: 0, serverTick: 10, budgetBytes: 1000, entities, resumeAfterId: 'constructor' }).ok, false);
});
t('oversize entity blocks progress explicitly, baseline never advances', () => {
  const r = planSnapshotDelta({ baseTick: 0, serverTick: 10, budgetBytes: 100, entities: [{ id: 'mob:big', bytes: 600, changedTick: 5 }] });
  assert.equal(r.mode, 'delta-partial');
  assert.equal(r.reason, 'entity-exceeds-budget');
  assert.equal(r.needsFullSnapshot, true);
  assert.deepEqual([...r.deferredIds], ['mob:big']);
  assert.equal(r.ackTick, 0);
  assert.equal(r.advanceBaseline, false);
});
t('stale or future base forces full snapshot', () => {
  assert.equal(planSnapshotDelta({ baseTick: 0, serverTick: 100000 }).mode, 'full-snapshot');
  assert.equal(planSnapshotDelta({ baseTick: 200, serverTick: 100 }).reason, 'base-ahead-of-server');
  assert.equal(planSnapshotDelta({ baseTick: 0, serverTick: 10, entities: [{ id: 'constructor', bytes: 1, changedTick: 1 }] }).ok, false);
});
t('latency compensation capped for fairness', () => {
  const near = planLatencyCompensation({ rttMs: 40, tickRate: 20 });
  assert.equal(near.capped, false);
  const far = planLatencyCompensation({ rttMs: 5000, tickRate: 20 });
  assert.equal(far.capped, true);
  assert.equal(far.rewindMs, LIMITS.maxRewindMs);
});
t('prediction: small divergence smooths, large rolls back', () => {
  const s = planPredictionRollback({ predicted: { x: 10.2, y: 0, tick: 50 }, authoritative: { x: 10, y: 0, tick: 50 } });
  assert.equal(s.action, 'smooth');
  const r = planPredictionRollback({ predicted: { x: 30, y: 0, tick: 50 }, authoritative: { x: 10, y: 0, tick: 50 } });
  assert.equal(r.action, 'rollback');
  assert.equal(r.corrected.x, 10);
});
t('reward-affecting prediction never pays, awaits server', () => {
  const r = planPredictionRollback({ predicted: { x: 10, y: 0, tick: 50 }, authoritative: { x: 10, y: 0, tick: 50 }, rewardAffecting: true });
  assert.equal(r.action, 'await-server');
  assert.equal(r.payout, 0);
});
t('shared lww: lamport wins, actor id breaks ties deterministically', () => {
  const r = resolveSharedState({ entries: [
    { key: 'party:marker', kind: 'lww', actorId: 'b', lamport: 5, value: 'B' },
    { key: 'party:marker', kind: 'lww', actorId: 'a', lamport: 5, value: 'A' },
    { key: 'party:marker', kind: 'lww', actorId: 'c', lamport: 3, value: 'C' },
  ] });
  assert.equal(r.state['party:marker'], 'A');
});
t('shared counter sums latest per-actor contribution only', () => {
  const r = resolveSharedState({ entries: [
    { key: 'guild:points', kind: 'counter', actorId: 'a', lamport: 1, value: 10 },
    { key: 'guild:points', kind: 'counter', actorId: 'a', lamport: 2, value: 15 },
    { key: 'guild:points', kind: 'counter', actorId: 'b', lamport: 1, value: 7 },
  ] });
  assert.equal(r.state['guild:points'], 22);
});
t('shared set unions, server-only rejects client writes', () => {
  const r = resolveSharedState({ entries: [
    { key: 'guild:members', kind: 'set', actorId: 'a', lamport: 1, value: ['a', 'b'] },
    { key: 'guild:members', kind: 'set', actorId: 'b', lamport: 1, value: ['b', 'c'] },
    { key: 'guild:bank', kind: 'server-only', actorId: 'a', lamport: 9, value: 999999 },
    { key: 'guild:bank', kind: 'server-only', actorId: 'server', lamport: 1, value: 1200 },
  ] });
  assert.deepEqual([...r.state['guild:members']], ['a', 'b', 'c']);
  assert.equal(r.state['guild:bank'], 1200);
  assert.equal(r.rejected.length, 1);
  assert.equal(r.payout, 0);
});
t('input validation accepts legal move, rejects speed hack and replay', () => {
  const okMove = validateClientInput({ command: { actorId: 'a', seq: 2, action: 'move', dx: 1, dy: 0, dtMs: 100 }, lastSeq: 1 });
  assert.equal(okMove.accepted, true);
  const hack = validateClientInput({ command: { actorId: 'a', seq: 3, action: 'move', dx: 100, dy: 0, dtMs: 100 }, lastSeq: 2 });
  assert.equal(hack.accepted, false);
  assert.equal(hack.reason, 'speed-cap');
  const replay = validateClientInput({ command: { actorId: 'a', seq: 2, action: 'attack' }, lastSeq: 2 });
  assert.equal(replay.reason, 'seq-replay');
});
t('client reward claim and clock skew rejected, violations escalate', () => {
  const claim = validateClientInput({ command: { actorId: 'a', seq: 1, action: 'interact', rewardClaim: 500 }, lastSeq: 0, violations: 9 });
  assert.equal(claim.accepted, false);
  assert.equal(claim.recommendation, 'kick');
  const skew = validateClientInput({ command: { actorId: 'a', seq: 1, action: 'chat', clientTimeMs: 100000 }, lastSeq: 0, serverTimeMs: 1000 });
  assert.equal(skew.reason, 'clock-skew');
  assert.equal(validateClientInput({ command: { actorId: 'a', seq: 1, action: 'teleport' } }).ok, false);
});
t('reconnect: small gap delta catch-up, replay only unacked, no double payout', () => {
  const r = planReconnectRecovery({
    lastAckTick: 1000, serverTick: 1100, serverSeq: 10,
    pendingInputs: [{ seq: 9 }, { seq: 11 }, { seq: 11 }, { seq: 12 }],
    settledReceipts: ['boss:blood_lord', 'boss:blood_lord'],
  });
  assert.equal(r.mode, 'delta-catchup');
  assert.deepEqual([...r.replaySeqs], [11, 12]);
  assert.equal(r.settledReceiptCount, 1);
  assert.equal(r.duplicatePayout, 0);
  const far = planReconnectRecovery({ lastAckTick: 0, serverTick: 100000 });
  assert.equal(far.mode, 'full-snapshot');
  assert.equal(planReconnectRecovery({ lastAckTick: 200, serverTick: 100 }).ok, false);
});
t('throwing getter never executes, sparse and huge rejected', () => {
  let calls = 0;
  const evil = {};
  Object.defineProperty(evil, 'players', { enumerable: true, get() { calls++; throw new Error('boom'); } });
  assert.equal(planTickSync(evil).ok, false);
  assert.equal(calls, 0);
  const sparse = [];
  sparse.length = 3;
  assert.equal(planSnapshotDelta({ baseTick: 0, serverTick: 1, entities: sparse }).ok, false);
  assert.equal(planLatencyCompensation({ rttMs: Number.MAX_VALUE }).ok, false);
  assert.equal(resolveSharedState({ entries: [{ key: '__proto__', kind: 'lww', actorId: 'a', lamport: 1, value: 1 }] }).ok, false);
});

console.log(`\n${n}/${n} PASS`);
