// ASTRA #588-#601 integration contract v1 (local Node QA only).
// Default: imports ../src/dungeon (repo layout after the source PRs merge).
// Local material check: ASTRA_SRC_DIR=<dir containing astra_*.mjs> node <this file>
// This is a contract snapshot, NOT merge approval, real-GPU, device, or
// main-game wiring verification. Known HOLD items are asserted as HOLD so a
// silent "integrated" claim cannot pass; update this file when they resolve.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const srcDir = process.env.ASTRA_SRC_DIR || join(here, '..', 'src', 'dungeon');
const load = (name) => import(pathToFileURL(join(srcDir, name)).href);
const source = (name) => readFileSync(join(srcDir, name), 'utf8');

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`PASS ${name}`); };
const checkAsync = async (name, fn) => { await fn(); passed++; console.log(`PASS ${name}`); };

// In-scope modules present in the supplied material. #588/#589/#590/#591/
// #592/#593 sources and the #601 rehearsal file were NOT in the material,
// so they are deliberately not imported or claimed here.
const inScope = {
  worker: 'astra_worker_task_v1.mjs',          // #595
  gpuRecovery: 'astra_gpu_context_recovery_v1.mjs', // #596
  memoryTrend: 'astra_memory_trend_v1.mjs',    // #598
  uploadPlan: 'astra_instance_upload_plan_v1.mjs',  // #599
  syncBoundary: 'astra_sync_boundary_v1.mjs',  // #600 canonical boundary
  runtimeRecovery: 'astra_runtime_recovery_core_v1.mjs', // duplicate-helper consumer candidate
};
const mod = {};
for (const [key, file] of Object.entries(inScope)) mod[key] = await load(file);

check('all in-scope modules are import-free (deps [])', () => {
  for (const file of Object.values(inScope)) {
    assert.doesNotMatch(source(file), /^\s*import\s/m, file);
  }
});

check('BLOCK_META present except runtime_recovery (known HOLD gap)', () => {
  for (const key of ['worker', 'gpuRecovery', 'memoryTrend', 'uploadPlan', 'syncBoundary']) {
    const m = mod[key];
    assert.equal(m.BLOCK_META.id, m.MODULE_ID, key);
    assert.equal(m.BLOCK_META.version, m.MODULE_VERSION, key);
    assert.equal(m.BLOCK_META.kind, 'pure', key);
    assert.deepEqual([...m.BLOCK_META.deps], [], key);
    assert.ok(Object.isFrozen(m.BLOCK_META), key);
  }
  // HOLD snapshot: migration must add MODULE_ID/VERSION/BLOCK_META and then
  // update this assertion in the same PR.
  assert.equal(mod.runtimeRecovery.MODULE_ID, undefined);
  assert.equal(mod.runtimeRecovery.BLOCK_META, undefined);
});

check('#600 sync boundary is canonical; runtime_recovery still duplicates isAsyncResult (HOLD)', () => {
  const extract = (text) => {
    const start = text.indexOf('const nativeThen');
    const fn = text.indexOf('function isAsyncResult', start);
    assert.ok(start >= 0 && fn > start);
    return text.slice(start, text.indexOf('\n}\n', fn) + 3)
      .replace('export function isAsyncResult', 'function isAsyncResult');
  };
  assert.equal(
    extract(source(inScope.runtimeRecovery)),
    extract(source(inScope.syncBoundary)),
    'duplicate helper must stay byte-identical until migrated to #600 import',
  );
  assert.equal(typeof mod.syncBoundary.isAsyncResult, 'function');
  assert.equal(typeof mod.syncBoundary.describeSyncError, 'function');
});

check('#600 isAsyncResult: sync values false, native promise true, getter not invoked', () => {
  const { isAsyncResult } = mod.syncBoundary;
  for (const v of [null, undefined, 0, 'x', {}, [], () => {}]) assert.equal(isAsyncResult(v), false);
  assert.equal(isAsyncResult(Promise.resolve(1)), true);
  assert.equal(isAsyncResult({ then() {} }), true);
  let getterCalls = 0;
  const hostile = {};
  Object.defineProperty(hostile, 'then', { get() { getterCalls++; return () => {}; } });
  assert.equal(isAsyncResult(hostile), true);
  assert.equal(getterCalls, 0, 'then accessor must never be invoked');
});

check('#600 describeSyncError: message, empty fallback, unprintable fallback', () => {
  const { describeSyncError } = mod.syncBoundary;
  assert.equal(describeSyncError(new Error('boom')), 'boom');
  assert.equal(describeSyncError(new Error(''), 'fb', 'empty'), 'empty');
  assert.equal(describeSyncError({ toString() { throw new Error('no'); } }, 'fb'), 'fb');
  assert.throws(() => describeSyncError(new Error('x'), ''), TypeError);
});

check('runtime_recovery: sync ok, async rejected, busy, threshold/cooldown/reset', () => {
  let now = 0;
  const r = mod.runtimeRecovery.createRecovery({ threshold: 2, cooldownMs: 100, clock: () => now });
  assert.deepEqual(r.run(() => 7), { ok: true, value: 7 });
  const asyncResult = r.run(() => Promise.resolve(1));
  assert.equal(asyncResult.ok, false);
  assert.equal(asyncResult.kind, 'operation');
  let inner;
  const outer = r.run(() => { inner = r.run(() => 1); throw new Error('fail'); });
  assert.deepEqual(inner, { ok: false, kind: 'busy' });
  assert.equal(outer.ok, false);
  assert.deepEqual(r.snapshot(), { failures: 2, open: true, busy: false });
  assert.deepEqual(r.run(() => 1), { ok: false, kind: 'open' });
  now = 100;
  assert.deepEqual(r.run(() => 9), { ok: true, value: 9 });
  assert.equal(r.reset(), true);
  assert.deepEqual(r.snapshot(), { failures: 0, open: false, busy: false });
});

await checkAsync('#595 worker: completed result, reused port never terminated', async () => {
  const ports = [];
  const makePort = () => {
    const p = {
      terminated: 0,
      terminate() { p.terminated++; },
      postMessage(msg) { queueMicrotask(() => p.onmessage?.({ data: { id: msg.id, ok: true, value: msg.payload * 2 } })); },
    };
    ports.push(p);
    return p;
  };
  let factoryCalls = 0;
  const tasks = mod.worker.createWorkerTasks({
    createWorker: () => (++factoryCalls === 1 ? makePort() : ports[0]),
    slots: 1,
  });
  const first = tasks.submit(21);
  assert.equal(first.ok, true);
  assert.equal(tasks.pump(0), true);
  assert.deepEqual(await first.result, { id: first.id, ok: true, reason: 'completed', value: 42 });
  assert.equal(ports[0].terminated, 1);
  // Same instance, factory returning the already-used port again: dispatch
  // must fail without terminating a port it no longer owns.
  const second = tasks.submit(1);
  tasks.pump(1);
  const secondResult = await second.result;
  assert.equal(secondResult.ok, false);
  assert.equal(ports[0].terminated, 1, 'reused port must not be terminated again');
});

check('#596 gpu recovery: exact committed token, stale attempt resource blocked', () => {
  const g = mod.gpuRecovery.createGpuContextRecovery({ maxAttempts: 2 });
  const initial = g.resourceToken();
  assert.equal(g.canUseResource(initial), true);
  assert.equal(g.lost(0).ok, true);
  assert.equal(g.canUseResource(initial), false);
  const attempt = g.begin();
  assert.equal(attempt.ok, true);
  assert.equal(g.complete(attempt.token, false).ok, true);
  assert.equal(g.canUseResource(attempt.token), false, 'failed attempt resource must stay blocked');
  const retry = g.begin();
  assert.equal(g.complete(retry.token, true).ok, true);
  assert.equal(g.canUseResource(retry.token), true);
  assert.equal(g.canUseResource(attempt.token), false);
  assert.equal(g.canRender(g.snapshot().generation), true);
});

check('#598 memory trend: suspect is advisory, gap resets comparability', () => {
  const t = mod.memoryTrend.createMemoryTrend({ blockSize: 3, minGrowth: 10, requiredGrowthBlocks: 2 });
  let cycle = 0;
  for (const base of [100, 120, 140]) {
    for (let i = 0; i < 3; i++) t.record(cycle++, base);
  }
  assert.equal(t.snapshot().status, 'suspect');
  const gapped = t.record(cycle + 5, 200);
  assert.equal(gapped.gap, true);
  assert.equal(gapped.status, 'warming');
});

check('#599 upload plan: ranges, gap merge only when strictly beneficial', () => {
  const plan = mod.uploadPlan.planInstanceUploads;
  assert.deepEqual(
    plan({ capacity: 10, components: 16, dirty: [3, 1, 2, 8] }).ranges,
    [{ offset: 16, count: 48 }, { offset: 128, count: 16 }],
  );
  const merged = plan({ capacity: 10, components: 1, dirty: [0, 3], rangeOverheadComponents: 10 });
  assert.deepEqual(merged.ranges, [{ offset: 0, count: 4 }]);
  assert.equal(merged.estimatedCostComponents, 14);
  const tie = plan({ capacity: 10, components: 1, dirty: [0, 3], rangeOverheadComponents: 2 });
  assert.equal(tie.ranges.length, 2, 'tie keeps lower transfer volume');
  assert.throws(() => plan({ capacity: 2, dirty: [2] }), RangeError);
});

check('duplicate small helpers inventoried (own/fields/int/str/integer), not yet shared', () => {
  // Snapshot of the supplied material, incl. out-of-range device modules if
  // present next to the sources. Counts are informational: sharing these is
  // optional and must not change descriptor/getter semantics per module.
  const names = ['own', 'fields', 'int', 'str', 'integer'];
  const counts = Object.fromEntries(names.map((n) => [n, 0]));
  for (const file of Object.values(inScope)) {
    const text = source(file);
    for (const n of names) {
      if (new RegExp(`^(?:const|function) ${n}\\b`, 'm').test(text)) counts[n]++;
    }
  }
  console.log(`INFO duplicate-helper counts in-scope: ${JSON.stringify(counts)}`);
  assert.ok(counts.integer >= 2);
});

console.log(`\nASTRA 588-601 INTEGRATION CONTRACT: ${passed}/${passed} PASS`);
console.log('HOLD (not verified here): #588/#589/#591/#592 migration, #590/#593 source/status, #601 rehearsal rerun, DOT final, real GPU/device, main-game wiring.');
