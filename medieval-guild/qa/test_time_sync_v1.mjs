// B07 QA — plain node, no deps. Exit 1 on any failure.
import { createTimeSync, computeSample, replayLog, hashPlain, TimeSyncError, VERSION } from '../modules/time_sync_v1.js';

let pass = 0, failCount = 0; const failures = [];
const t = (name, fn) => { try { fn(); pass++; } catch (e) { failCount++; failures.push(`${name}: ${e.message}`); } };
const eq = (a, b, m = '') => { if (!Object.is(a, b)) throw new Error(`${m} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); };
const ok = (v, m = '') => { if (!v) throw new Error(m || 'expected truthy'); };
const throwsCode = (fn, code) => {
  try { fn(); } catch (e) {
    if (e instanceof TimeSyncError && e.code === code) return;
    throw new Error(`expected ${code}, got ${e.code || e.message}`);
  }
  throw new Error(`expected throw ${code}, nothing thrown`);
};
const sample = (send, offset, rtt, proc = 0) => ({
  clientSendUs: send, serverRecvUs: send + offset + Math.floor(rtt / 2),
  serverSendUs: send + offset + Math.floor(rtt / 2) + proc, clientRecvUs: send + rtt + proc,
});

// --- fixed tick ---
t('version', () => eq(VERSION, '1.0.0'));
t('whole ticks only + remainder alpha', () => {
  const c = createTimeSync({ tickUs: 10000 });
  const r = c.advance(25000); eq(r.steps, 2); eq(r.tick, 2); eq(r.accumulatorUs, 5000); eq(r.alphaPermille, 500);
});
t('sub-tick frames accumulate deterministically', () => {
  const c = createTimeSync({ tickUs: 10000 });
  eq(c.advance(3333).steps, 0); eq(c.advance(3333).steps, 0); eq(c.advance(3334).steps, 1);
  eq(c.now().accumulatorUs, 0);
});
t('frame clamp drops and reports (spiral of death)', () => {
  const c = createTimeSync({ tickUs: 10000, maxFrameUs: 30000, maxStepsPerAdvance: 3 });
  const r = c.advance(1_000_000); eq(r.steps, 3); eq(r.droppedUs, 970000); eq(c.now().droppedUsTotal, 970000);
});
t('advance(0) is a no-op for tick/accumulator', () => {
  const c = createTimeSync({ tickUs: 10000 }); c.advance(5000);
  const r = c.advance(0); eq(r.steps, 0); eq(r.accumulatorUs, 5000);
});
t('negative/float/NaN/Infinity elapsed rejected, state unchanged', () => {
  const c = createTimeSync({ tickUs: 10000 }); c.advance(10000);
  for (const bad of [-1, 1.5, NaN, Infinity, '10000', null, 2 ** 60]) throwsCode(() => c.advance(bad), 'BAD_INPUT');
  eq(c.now().tick, 1);
});
t('startTick + epoch mapping round-trip', () => {
  const c = createTimeSync({ tickUs: 16667, startTick: 100, epochServerUs: 1_000_000 });
  eq(c.now().tick, 100);
  eq(c.serverUsAtTick(100), 1_000_000 + 100 * 16667);
  eq(c.tickAtServerUs(c.serverUsAtTick(100)), 100);
  eq(c.tickAtServerUs(c.serverUsAtTick(100) + 16666), 100);
  throwsCode(() => c.tickAtServerUs(0), 'BAD_INPUT');
});
t('bad configs rejected', () => {
  throwsCode(() => createTimeSync({ tickUs: 0 }), 'BAD_CONFIG');
  throwsCode(() => createTimeSync({ tickUs: 10000, nope: 1 }), 'BAD_CONFIG');
  throwsCode(() => createTimeSync({ tickUs: 10000, maxFrameUs: 90000, maxStepsPerAdvance: 8 }), 'BAD_CONFIG'); // clamp uncoverable
  throwsCode(() => createTimeSync({ tickUs: 10000.5 }), 'BAD_CONFIG');
  throwsCode(() => createTimeSync(null), 'BAD_CONFIG');
});

// --- time sync samples ---
t('computeSample exact offset/rtt with server processing', () => {
  const s = computeSample(sample(1_000_000, 250_000, 40_000, 2_000));
  eq(s.offsetUs, 250000); eq(s.rttUs, 40000);
});
t('computeSample negative offset', () => eq(computeSample(sample(5_000_000, -123_456, 10_000)).offsetUs, -123456));
t('bad samples rejected', () => {
  throwsCode(() => computeSample({ clientSendUs: 10, serverRecvUs: 5, serverSendUs: 4, clientRecvUs: 20 }), 'BAD_SAMPLE');
  throwsCode(() => computeSample({ clientSendUs: 10, serverRecvUs: 15, serverSendUs: 25, clientRecvUs: 12 }), 'BAD_SAMPLE'); // negative rtt
  throwsCode(() => computeSample({ clientSendUs: 10, serverRecvUs: 15, serverSendUs: 15 }), 'BAD_SAMPLE'); // missing field
  throwsCode(() => computeSample({ ...sample(0, 0, 1000), extra: 1 }), 'BAD_SAMPLE');
  throwsCode(() => computeSample(sample(0, 0, 1000.5)), 'BAD_INPUT');
});
t('first sync snaps, later offset slews per tick only', () => {
  const c = createTimeSync({ tickUs: 10000, maxSlewUsPerTick: 1000 });
  c.addSample(sample(0, 100000, 2000));
  eq(c.now().appliedOffsetUs, 100000);
  c.addSample(sample(1_000_000, 90000, 1000)); // better RTT -> target 90000
  eq(c.now().targetOffsetUs, 90000); eq(c.now().appliedOffsetUs, 100000);
  c.advance(0); c.advance(0); eq(c.now().appliedOffsetUs, 100000); // advance(0) cannot slew
  c.advance(10000); eq(c.now().appliedOffsetUs, 99000);
  for (let i = 0; i < 9; i++) c.advance(10000);
  eq(c.now().appliedOffsetUs, 90000);
});
t('min-RTT sample wins over newer noisy sample', () => {
  const c = createTimeSync({ tickUs: 10000 });
  c.addSample(sample(0, 50000, 2000));
  c.addSample(sample(1_000_000, 99999, 500000));
  eq(c.now().targetOffsetUs, 50000); eq(c.now().rttUs, 2000);
});
t('rtt ceiling + sample regression rejected, state unchanged', () => {
  const c = createTimeSync({ tickUs: 10000, maxRttUs: 100000 });
  c.addSample(sample(1_000_000, 0, 2000));
  throwsCode(() => c.addSample(sample(2_000_000, 0, 200000)), 'SAMPLE_RTT_TOO_HIGH');
  throwsCode(() => c.addSample(sample(0, 0, 2000)), 'SAMPLE_REGRESSION');
  eq(c.now().sampleCount, 1);
});
t('syncedNowUs monotonic even while offset slews down', () => {
  const c = createTimeSync({ tickUs: 10000, maxSlewUsPerTick: 10000 });
  c.addSample(sample(0, 100000, 2000));
  let prev = -Infinity, local = 0;
  c.addSample(sample(500000, 0, 1000));
  for (let i = 0; i < 50; i++) {
    local += 10000; c.advance(10000);
    const v = c.syncedNowUs(local); ok(v >= prev, `rewound ${prev} -> ${v}`); prev = v;
  }
});
t('drift ppm estimated and clamped', () => {
  const c = createTimeSync({ tickUs: 10000 });
  c.addSample(sample(0, 0, 1000));
  c.addSample(sample(10_000_000, 1000, 1000)); // +1000us over 10s = +100ppm
  eq(c.now().driftPpm, 100);
});
t('sample window evicts oldest', () => {
  const c = createTimeSync({ tickUs: 10000, sampleWindow: 3 });
  for (let i = 0; i < 10; i++) c.addSample(sample(i * 1_000_000, i, 1000));
  eq(c.now().sampleCount, 3);
});

// --- record / replay ---
const reducer = (state, tick, inputs) => {
  let { x, n } = state ?? { x: 0, n: 0 };
  for (const inp of inputs) { x += inp.payload.dx; n++; }
  return { x: x + 1, n, lastTick: tick }; // +1 per tick: empty ticks still advance state
};
function buildLog() {
  const c = createTimeSync({ tickUs: 10000 });
  c.record(0, 0, { dx: 5 }); c.record(0, 1, { dx: -2 }); c.record(2, 0, { dx: 10 }); c.record(5, 0, { dx: 1 });
  return c;
}
t('replay reproduces state + hash, empty ticks run', () => {
  const c = buildLog();
  const r = c.replay(c.exportReplay(), reducer, { x: 0, n: 0 });
  eq(r.ticksRun, 6); eq(r.state.x, 5 - 2 + 10 + 1 + 6); eq(r.state.n, 4); eq(r.state.lastTick, 5);
  const r2 = replayLog(c.exportReplay(), reducer, { x: 0, n: 0 });
  eq(r2.finalHash, r.finalHash); eq(JSON.stringify(r2.tickHashes), JSON.stringify(r.tickHashes));
});
t('finalStateHash verified; divergence detected', () => {
  const c = buildLog();
  const good = c.exportReplay({ x: 20, n: 4, lastTick: 5 });
  replayLog(good, reducer, { x: 0, n: 0 });
  const bad = { ...good, finalStateHash: hashPlain({ x: 999 }) };
  throwsCode(() => replayLog(bad, reducer, { x: 0, n: 0 }), 'REPLAY_DIVERGED');
});
t('exact duplicate record idempotent, variant conflicts, regression rejected', () => {
  const c = buildLog();
  eq(c.record(5, 0, { dx: 1 }).duplicate, true);
  throwsCode(() => c.record(5, 0, { dx: 2 }), 'REPLAY_CONFLICT');
  throwsCode(() => c.record(3, 0, { dx: 1 }), 'REPLAY_REGRESSION');
  throwsCode(() => c.record(5, 0, { dx: 1, extra: 1 }), 'REPLAY_CONFLICT');
  eq(c.now().logEntries, 4);
});
t('tampered log chain/entryCount detected before running', () => {
  const c = buildLog(); const log = c.exportReplay();
  const tampered = JSON.parse(JSON.stringify(log)); tampered.entries[0].payload.dx = 999;
  let ran = false;
  throwsCode(() => replayLog(tampered, () => { ran = true; return {}; }, {}), 'REPLAY_TAMPERED');
  eq(ran, false);
  throwsCode(() => replayLog({ ...log, entryCount: 99 }, reducer, {}), 'REPLAY_TAMPERED');
});
t('log with duplicate/regressed entries rejected', () => {
  const mk = (entries) => ({ version: 1, entries });
  throwsCode(() => replayLog(mk([{ tick: 0, seq: 0, payload: {} }, { tick: 0, seq: 0, payload: {} }]), reducer, {}), 'REPLAY_CONFLICT');
  throwsCode(() => replayLog(mk([{ tick: 2, seq: 0, payload: {} }, { tick: 1, seq: 0, payload: {} }]), reducer, {}), 'REPLAY_REGRESSION');
});
t('replay sub-range', () => {
  const c = buildLog();
  const r = replayLog(c.exportReplay(), reducer, { x: 0, n: 0 }, { fromTick: 0, toTick: 2 });
  eq(r.ticksRun, 3); eq(r.state.x, 3 + 10 + 3);
});
t('tickUs mismatch between log and clock rejected', () => {
  const a = createTimeSync({ tickUs: 10000 }); a.record(0, 0, { dx: 1 });
  const b = createTimeSync({ tickUs: 20000 });
  throwsCode(() => b.replay(a.exportReplay(), reducer, { x: 0, n: 0 }), 'BAD_LOG');
});
t('reducer throw / hostile return typed, clock unchanged', () => {
  const c = buildLog(); const before = JSON.stringify(c.snapshot());
  throwsCode(() => c.replay(c.exportReplay(), () => { throw new Error('boom'); }, {}), 'REDUCER_ERROR');
  throwsCode(() => c.replay(c.exportReplay(), () => ({ f: () => 1 }), {}), 'BAD_PAYLOAD');
  eq(JSON.stringify(c.snapshot()), before);
});
t('reducer cannot reenter clock (advance/record/dispose)', () => {
  const c = buildLog();
  for (const act of [() => c.advance(10000), () => c.record(9, 0, {}), () => c.dispose(), () => c.addSample(sample(0, 0, 1000))])
    throwsCode(() => c.replay(c.exportReplay(), (s) => { act(); return s; }, { x: 0, n: 0 }), 'REENTRANT');
  eq(c.now().tick, 0); // still alive, undisposed
});
t('determinism: 600 ticks jittered frames == uniform frames (same total)', () => {
  const run = (frames) => { const c = createTimeSync({ tickUs: 10000, maxFrameUs: 100000, maxStepsPerAdvance: 10 }); for (const f of frames) c.advance(f); return c.now(); };
  const uniform = run(Array(600).fill(10000));
  const jitter = []; let left = 600 * 10000, i = 0;
  while (left > 0) { const f = Math.min(left, [7000, 13000, 9999, 10001, 1, 19999][i++ % 6]); jitter.push(f); left -= f; }
  const j = run(jitter);
  eq(j.tick, uniform.tick); eq(j.accumulatorUs, uniform.accumulatorUs);
});

// --- hostile input ---
t('getter payload never invoked', () => {
  const c = createTimeSync({ tickUs: 10000 }); let called = false;
  const evil = {}; Object.defineProperty(evil, 'dx', { enumerable: true, get() { called = true; return 1; } });
  throwsCode(() => c.record(0, 0, evil), 'BAD_PAYLOAD'); eq(called, false);
});
t('__proto__/cycle/function/Date payloads rejected', () => {
  const c = createTimeSync({ tickUs: 10000 });
  throwsCode(() => c.record(0, 0, JSON.parse('{"__proto__":{"x":1}}')), 'BAD_PAYLOAD');
  const cyc = {}; cyc.self = cyc;
  throwsCode(() => c.record(0, 0, cyc), 'BAD_PAYLOAD');
  throwsCode(() => c.record(0, 0, { f: () => 1 }), 'BAD_PAYLOAD');
  throwsCode(() => c.record(0, 0, { d: new Date(0) }), 'BAD_PAYLOAD');
  throwsCode(() => c.record(0, 0, { n: NaN }), 'BAD_NUMBER');
  eq({}.x, undefined); eq(c.now().logEntries, 0);
});
t('revoked proxy fails closed typed', () => {
  const c = createTimeSync({ tickUs: 10000 });
  const { proxy, revoke } = Proxy.revocable({}, {}); revoke();
  let code = null; try { c.record(0, 0, proxy); } catch (e) { code = e.code; }
  ok(code === 'BAD_PAYLOAD', `got ${code}`);
});
t('outputs deep-frozen; mutating export cannot affect clock', () => {
  const c = buildLog(); const log = c.exportReplay();
  ok(Object.isFrozen(log) && Object.isFrozen(log.entries) && Object.isFrozen(log.entries[0].payload));
  const snap = c.snapshot(); ok(Object.isFrozen(snap) && Object.isFrozen(snap.entries[0].payload));
  eq(c.now().logEntries, 4);
});
t('recorded payload is a copy (later caller mutation inert)', () => {
  const c = createTimeSync({ tickUs: 10000 }); const p = { dx: 5 };
  c.record(0, 0, p); p.dx = 999;
  eq(c.exportReplay().entries[0].payload.dx, 5);
  eq(c.record(0, 0, { dx: 5 }).duplicate, true);
});

// --- snapshot / restore ---
t('snapshot round-trip restores tick/sync/log exactly', () => {
  const c = buildLog(); c.advance(35000); c.addSample(sample(0, 42000, 2000));
  const snap = c.snapshot();
  const d = createTimeSync({ tickUs: 10000 }); d.restore(JSON.parse(JSON.stringify(snap)));
  eq(JSON.stringify(d.snapshot()), JSON.stringify(snap));
  eq(d.record(5, 0, { dx: 1 }).duplicate, true); // receipts survive restore
  throwsCode(() => d.record(5, 0, { dx: 2 }), 'REPLAY_CONFLICT');
});
t('stale snapshot cannot rewind revision', () => {
  const c = buildLog(); const old = c.snapshot(); c.advance(10000);
  throwsCode(() => c.restore(old), 'SNAPSHOT_STALE');
});
t('tampered snapshot rejected atomically', () => {
  const c = buildLog(); c.advance(10000); const before = JSON.stringify(c.snapshot());
  const snap = JSON.parse(before); snap.tick = 999;
  throwsCode(() => c.restore(snap), 'BAD_SNAPSHOT');
  eq(JSON.stringify(c.snapshot()), before);
});
t('config-mismatched snapshot rejected', () => {
  const a = createTimeSync({ tickUs: 10000 }); a.advance(10000);
  const b = createTimeSync({ tickUs: 20000 });
  throwsCode(() => b.restore(a.snapshot()), 'BAD_SNAPSHOT');
});
t('dispose fences everything', () => {
  const c = createTimeSync({ tickUs: 10000 }); c.dispose(); c.dispose();
  throwsCode(() => c.advance(10000), 'DISPOSED');
  throwsCode(() => c.now(), 'DISPOSED');
});
t('hashPlain key-order independent, value sensitive, -0 normalized', () => {
  eq(hashPlain({ a: 1, b: [2, 3] }), hashPlain({ b: [2, 3], a: 1 }));
  ok(hashPlain({ a: 1 }) !== hashPlain({ a: 2 }));
  eq(hashPlain({ a: -0 }), hashPlain({ a: 0 }));
});

console.log(`B07 QA: ${pass}/${pass + failCount} passed`);
for (const f of failures) console.log('FAIL', f);
process.exit(failCount ? 1 : 0);
