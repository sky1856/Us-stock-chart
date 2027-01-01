// B09 QA — node qa.mjs  (exit 1 on any failure)
import assert from 'node:assert/strict';
import { createPredictiveStreamer, createLRUCache, createCancellationSource, CancelledError, VERSION } from '../modules/predictive_streaming_v1.js';

let passed = 0, failed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed += 1; console.log(`ok   ${name}`); }
  catch (e) { failed += 1; failures.push(name); console.log(`FAIL ${name}: ${e.message}`); }
}
const tick = () => new Promise((r) => setTimeout(r, 0));
function deferred() { let resolve, reject; const promise = new Promise((res, rej) => { resolve = res; reject = rej; }); return { promise, resolve, reject }; }

// ---- LRU ----
await test('lru: capacity eviction LRU-first', () => {
  const c = createLRUCache({ capacity: 2 });
  c.set('a', 1); c.set('b', 2); c.set('c', 3);
  assert.equal(c.has('a'), false); assert.deepEqual(c.keys(), ['b', 'c']);
});
await test('lru: get promotes, peek does not', () => {
  const c = createLRUCache({ capacity: 2 });
  c.set('a', 1); c.set('b', 2); assert.equal(c.peek('a'), 1); c.set('c', 3);
  assert.equal(c.has('a'), false);
  const d = createLRUCache({ capacity: 2 });
  d.set('a', 1); d.set('b', 2); assert.equal(d.get('a'), 1); d.set('c', 3);
  assert.equal(d.has('b'), false); assert.equal(d.has('a'), true);
});
await test('lru: byte cap evicts until fits', () => {
  const c = createLRUCache({ capacity: 100, maxBytes: 10 });
  c.set('a', 1, 6); c.set('b', 2, 6);
  assert.equal(c.has('a'), false); assert.equal(c.bytes, 6);
});
await test('lru: oversize bypassed, not stored', () => {
  const c = createLRUCache({ maxBytes: 5 });
  assert.equal(c.set('big', 1, 6), false); assert.equal(c.has('big'), false);
  assert.equal(c.stats().bypassed, 1);
});
await test('lru: update same key adjusts bytes, no double count', () => {
  const c = createLRUCache({ maxBytes: 100 });
  c.set('a', 1, 10); c.set('a', 2, 4);
  assert.equal(c.bytes, 4); assert.equal(c.size, 1); assert.equal(c.get('a'), 2);
});
await test('lru: pinned survives eviction; all-pinned bypasses', () => {
  const c = createLRUCache({ capacity: 2 });
  c.set('a', 1); c.set('b', 2); c.pin('a'); c.set('c', 3);
  assert.equal(c.has('a'), true); assert.equal(c.has('b'), false);
  c.pin('c'); assert.equal(c.set('d', 4), false); assert.equal(c.has('d'), false);
  c.unpin('a'); c.set('d', 4); assert.equal(c.has('d'), true);
});
await test('lru: TTL expiry with injected clock', () => {
  let t = 1000;
  const c = createLRUCache({ ttlMs: 100, now: () => t });
  c.set('a', 1); t = 1099; assert.equal(c.get('a'), 1);
  t = 1100; assert.equal(c.get('a'), undefined); assert.equal(c.stats().expirations, 1);
});
await test('lru: __proto__ key is safe (Map-backed)', () => {
  const c = createLRUCache({});
  c.set('__proto__', 42); assert.equal(c.get('__proto__'), 42);
  assert.equal({}.polluted, undefined);
});
await test('lru: invalid inputs rejected', () => {
  assert.throws(() => createLRUCache({ capacity: 0 }), RangeError);
  assert.throws(() => createLRUCache({ capacity: 1.5 }), RangeError);
  assert.throws(() => createLRUCache({ capacity: NaN }), RangeError);
  const c = createLRUCache({});
  assert.throws(() => c.set('', 1), TypeError);
  assert.throws(() => c.set('x'.repeat(257), 1), TypeError);
  assert.throws(() => c.set('a', 1, -1), RangeError);
  assert.throws(() => c.set('a', 1, Infinity), RangeError);
});
await test('lru: onEvict fired, throwing callback isolated', () => {
  const seen = [];
  const c = createLRUCache({ capacity: 1, onEvict: (k, v, cause) => { seen.push([k, cause]); throw new Error('boom'); } });
  c.set('a', 1); c.set('b', 2);
  assert.deepEqual(seen, [['a', 'evict']]); assert.equal(c.get('b'), 2);
});
await test('hostile options: getter never invoked', () => {
  let invoked = false;
  const opts = {}; Object.defineProperty(opts, 'capacity', { get() { invoked = true; return 2; } });
  assert.throws(() => createLRUCache(opts), TypeError);
  assert.equal(invoked, false);
});

// ---- cancellation source ----
await test('cancel source: exactly-once, late listener fires', async () => {
  const s = createCancellationSource();
  let n = 0; s.signal.addEventListener('abort', () => { n += 1; });
  assert.equal(s.cancel('x'), true); assert.equal(s.cancel('y'), false);
  assert.equal(n, 1); assert.equal(s.signal.aborted, true);
  assert.throws(() => s.signal.throwIfAborted(), CancelledError);
  let late = 0; s.signal.addEventListener('abort', () => { late += 1; });
  await tick(); assert.equal(late, 1);
});

// ---- streamer basics ----
await test('streamer: demand load caches, second get is hit', async () => {
  let calls = 0;
  const s = createPredictiveStreamer({ loader: async (k) => { calls += 1; return `v:${k}`; }, autoPrefetch: false });
  assert.equal(await s.get('a'), 'v:a');
  assert.equal(await s.get('a'), 'v:a');
  assert.equal(calls, 1); assert.equal(s.stats().cache.hits, 1);
});
await test('streamer: in-flight dedupe shares one load', async () => {
  let calls = 0; const d = deferred();
  const s = createPredictiveStreamer({ loader: () => { calls += 1; return d.promise; }, autoPrefetch: false });
  const p1 = s.get('a'); const p2 = s.get('a');
  d.resolve('A');
  assert.equal(await p1, 'A'); assert.equal(await p2, 'A');
  assert.equal(calls, 1); assert.equal(s.stats().deduped, 1);
});
await test('streamer: loader error propagates, not cached, retry works', async () => {
  let calls = 0;
  const s = createPredictiveStreamer({ loader: async () => { calls += 1; if (calls === 1) throw new Error('nope'); return 'ok'; }, autoPrefetch: false });
  await assert.rejects(s.get('a'), /nope/);
  assert.equal(s.has('a'), false);
  assert.equal(await s.get('a'), 'ok');
});
await test('streamer: sync-throwing loader handled', async () => {
  const s = createPredictiveStreamer({ loader: () => { throw new Error('sync'); }, autoPrefetch: false });
  await assert.rejects(s.get('a'), /sync/);
});
await test('streamer: oversize value delivered but bypasses cache', async () => {
  const s = createPredictiveStreamer({ loader: async () => 'big', maxBytes: 2, estimateSize: () => 99, autoPrefetch: false });
  assert.equal(await s.get('a'), 'big'); assert.equal(s.has('a'), false);
});
await test('streamer: estimateSize throwing bypasses cache, still delivers', async () => {
  const s = createPredictiveStreamer({ loader: async () => 'v', estimateSize: () => { throw new Error('x'); }, autoPrefetch: false });
  assert.equal(await s.get('a'), 'v'); assert.equal(s.has('a'), false);
  assert.equal(s.stats().sizeErrors, 1);
});

// ---- cancellation ----
await test('cancel: in-flight cancelled, late resolve discarded, not cached', async () => {
  const d = deferred();
  const s = createPredictiveStreamer({ loader: () => d.promise, autoPrefetch: false });
  const p = s.get('a');
  assert.equal(s.cancel('a'), true);
  await assert.rejects(p, (e) => e.code === 'ERR_CANCELLED');
  d.resolve('late'); await tick();
  assert.equal(s.has('a'), false); assert.equal(s.inFlight('a'), false);
});
await test('cancel: unknown key returns false; double cancel false', async () => {
  const d = deferred();
  const s = createPredictiveStreamer({ loader: () => d.promise, autoPrefetch: false });
  assert.equal(s.cancel('nope'), false);
  const p = s.get('a'); p.catch(() => {});
  assert.equal(s.cancel('a'), true); assert.equal(s.cancel('a'), false);
});
await test('cancel: loader signal aborted on cancel', async () => {
  let seenSignal = null; const d = deferred();
  const s = createPredictiveStreamer({ loader: (k, signal) => { seenSignal = signal; return d.promise; }, autoPrefetch: false });
  const p = s.get('a'); p.catch(() => {});
  s.cancel('a');
  assert.equal(seenSignal.aborted, true);
  assert.throws(() => seenSignal.throwIfAborted(), CancelledError);
});
await test('cancel: one waiter aborting does not kill shared load', async () => {
  const d = deferred();
  const s = createPredictiveStreamer({ loader: () => d.promise, autoPrefetch: false });
  const src = createCancellationSource();
  const p1 = s.get('a', { signal: src.signal });
  const p2 = s.get('a');
  src.cancel('mine only');
  await assert.rejects(p1, (e) => e.code === 'ERR_CANCELLED');
  d.resolve('A');
  assert.equal(await p2, 'A'); assert.equal(s.has('a'), true);
});
await test('cancel: last waiter aborting cancels the load', async () => {
  let signalRef = null; const d = deferred();
  const s = createPredictiveStreamer({ loader: (k, signal) => { signalRef = signal; return d.promise; }, autoPrefetch: false });
  const src = createCancellationSource();
  const p = s.get('a', { signal: src.signal });
  src.cancel();
  await assert.rejects(p, (e) => e.code === 'ERR_CANCELLED');
  assert.equal(signalRef.aborted, true);
  d.resolve('late'); await tick();
  assert.equal(s.has('a'), false);
});
await test('cancel: pre-aborted signal rejects without loading', async () => {
  let calls = 0;
  const s = createPredictiveStreamer({ loader: async () => { calls += 1; return 1; }, autoPrefetch: false });
  const src = createCancellationSource(); src.cancel();
  await assert.rejects(s.get('a', { signal: src.signal }), (e) => e.code === 'ERR_CANCELLED');
  assert.equal(calls, 0);
});
await test('cancel: queued prefetch cancelled before loader runs', async () => {
  const loaded = []; const gate = deferred();
  const s = createPredictiveStreamer({
    concurrency: 1, autoPrefetch: false,
    loader: async (k) => { loaded.push(k); if (k === 'first') await gate.promise; return k; },
  });
  s.prefetch(['first', 'second']);
  await tick();
  assert.equal(s.cancel('second'), true);
  gate.resolve(); await tick(); await tick();
  assert.deepEqual(loaded, ['first']);
  assert.equal(s.has('second'), false);
});
await test('cancelAll + dispose fence stale completions', async () => {
  const ds = { a: deferred(), b: deferred() };
  const s = createPredictiveStreamer({ loader: (k) => ds[k].promise, autoPrefetch: false, concurrency: 2 });
  const pa = s.get('a'); const pb = s.get('b');
  pa.catch(() => {}); pb.catch(() => {});
  assert.equal(s.dispose(), true); assert.equal(s.dispose(), false);
  await assert.rejects(pa, (e) => e.code === 'ERR_CANCELLED');
  ds.a.resolve('late'); ds.b.resolve('late'); await tick();
  assert.equal(s.snapshot().cachedKeys.length, 0);
  await assert.rejects(s.get('c'), (e) => e.code === 'ERR_CANCELLED');
});
await test('cancel: retry after cancel loads fresh (no poisoned state)', async () => {
  let calls = 0;
  const s = createPredictiveStreamer({
    autoPrefetch: false,
    loader: () => { calls += 1; return calls === 1 ? deferred().promise : Promise.resolve('fresh'); },
  });
  const p = s.get('a'); p.catch(() => {});
  s.cancel('a');
  assert.equal(await s.get('a'), 'fresh');
  assert.equal(calls, 2);
});

// ---- queue / priority ----
await test('queue: demand jumps ahead of queued prefetch', async () => {
  const order = []; const gate = deferred();
  const s = createPredictiveStreamer({
    concurrency: 1, autoPrefetch: false,
    loader: async (k) => { order.push(k); if (k === 'block') await gate.promise; return k; },
  });
  s.prefetch(['block', 'low1', 'low2']);
  await tick();
  const p = s.get('urgent');
  gate.resolve();
  assert.equal(await p, 'urgent');
  await tick(); await tick();
  assert.deepEqual(order, ['block', 'urgent', 'low1', 'low2']);
});
await test('queue: overflow drops lowest prefetch, never demand', async () => {
  const gate = deferred();
  const s = createPredictiveStreamer({
    concurrency: 1, maxQueue: 1, autoPrefetch: false,
    loader: async (k) => { if (k === 'block') await gate.promise; return k; },
  });
  s.prefetch(['block']);
  await tick();
  s.prefetch(['p1', 'p2', 'p3']);
  assert.ok(s.stats().queueDropped >= 1);
  const p = s.get('demand1');
  gate.resolve();
  assert.equal(await p, 'demand1');
});
await test('queue: concurrency cap respected', async () => {
  let active = 0, peak = 0;
  const s = createPredictiveStreamer({
    concurrency: 2, autoPrefetch: false,
    loader: async (k) => { active += 1; peak = Math.max(peak, active); await tick(); active -= 1; return k; },
  });
  await Promise.all(['a', 'b', 'c', 'd', 'e'].map((k) => s.get(k)));
  assert.equal(peak, 2);
});

// ---- prediction ----
await test('predict: Markov ranking by transition count with scores', () => {
  const s = createPredictiveStreamer({ loader: async (k) => k, autoPrefetch: false });
  for (const k of ['a', 'b', 'a', 'b', 'a', 'c', 'a']) s.observe(k);
  const preds = s.predict('a');
  assert.equal(preds[0].key, 'b'); assert.equal(preds[0].count, 2);
  assert.equal(preds[1].key, 'c');
  assert.ok(Math.abs(preds[0].score - 2 / 3) < 1e-9);
  assert.ok(Object.isFrozen(preds) && Object.isFrozen(preds[0]));
});
await test('predict: unknown key and self-loop give empty', () => {
  const s = createPredictiveStreamer({ loader: async (k) => k, autoPrefetch: false });
  assert.deepEqual(s.predict('zzz'), []);
  s.observe('a'); s.observe('a');
  assert.deepEqual(s.predict('a'), []);
});
await test('predict: auto-prefetch warms predicted next key', async () => {
  const loaded = [];
  const s = createPredictiveStreamer({ loader: async (k) => { loaded.push(k); return k; } });
  // Teach a->b, then demand a: b should be prefetched.
  s.observe('a'); s.observe('b'); s.observe('x'); s.observe('a');
  await s.get('a');
  await tick(); await tick();
  assert.ok(loaded.includes('b'), `loaded=${loaded}`);
  assert.equal(s.has('b'), true);
});
await test('predict: tracked keys bounded', () => {
  const s = createPredictiveStreamer({ loader: async (k) => k, autoPrefetch: false, maxTrackedKeys: 3 });
  for (let i = 0; i < 50; i += 1) s.observe(`k${i}`);
  assert.ok(s.stats().trackedKeys <= 3);
});
await test('prefetch: skips cached/in-flight, returns scheduled only', async () => {
  const s = createPredictiveStreamer({ loader: async (k) => k, autoPrefetch: false });
  await s.get('a');
  assert.deepEqual(s.prefetch(['a', 'b']), ['b']);
  await tick();
  assert.equal(s.has('b'), true);
});

// ---- validation / snapshot ----
await test('validation: bad loader / options rejected', async () => {
  assert.throws(() => createPredictiveStreamer({}), TypeError);
  assert.throws(() => createPredictiveStreamer({ loader: async () => 1, concurrency: 0 }), RangeError);
  assert.throws(() => createPredictiveStreamer({ loader: async () => 1, maxQueue: -1 }), RangeError);
  const s = createPredictiveStreamer({ loader: async (k) => k });
  await assert.rejects(s.get(''), TypeError);
  await assert.rejects(s.get(123), TypeError);
  assert.throws(() => s.observe(null), TypeError);
  assert.throws(() => s.prefetch('a'), TypeError);
});
await test('snapshot/stats frozen and plain', async () => {
  const s = createPredictiveStreamer({ loader: async (k) => k, autoPrefetch: false });
  await s.get('a');
  const snap = s.snapshot();
  assert.equal(snap.version, VERSION);
  assert.deepEqual(snap.cachedKeys, ['a']);
  assert.ok(Object.isFrozen(snap) && Object.isFrozen(snap.stats));
  assert.ok(Object.isFrozen(s.stats()) && Object.isFrozen(s.stats().cache));
  assert.doesNotThrow(() => JSON.stringify(snap));
});
await test('demand upgrades queued prefetch priority (no double load)', async () => {
  let calls = 0; const gate = deferred();
  const s = createPredictiveStreamer({
    concurrency: 1, autoPrefetch: false,
    loader: async (k) => { calls += 1; if (k === 'block') await gate.promise; return k; },
  });
  s.prefetch(['block', 'target']);
  await tick();
  const p = s.get('target');
  gate.resolve();
  assert.equal(await p, 'target');
  assert.equal(calls, 2);
});

console.log(`\nB09 QA: ${passed}/${passed + failed} passed${failed ? ` — FAILED: ${failures.join(', ')}` : ''}`);
process.exit(failed ? 1 : 0);
