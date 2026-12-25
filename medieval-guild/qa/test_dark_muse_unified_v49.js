// QA for Dark Muse Engine v1.8.1 unified layer. Run: node <this file>
import assert from 'node:assert/strict';
import {
  ENGINE_VERSION, BLOCK_META, UNIFIED_MANIFEST, BRIDGE_POINTS,
  detectConflicts, validateManifest, planActivation, planInitShutdown, validateInitShutdownOrder,
  checkVersionCompat, bridgePoints, planMergeOrder, unifiedStatus,
  normalizeExportVersion, adaptPureBlock, adaptLifecycleBlock, planBridgeDef,
} from '../src/rpg/dark_muse_unified_v49.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', n, name); };

t('meta', () => {
  assert.equal(ENGINE_VERSION, '1.8.1');
  assert.equal(BLOCK_META.kind, 'pure');
  assert.deepEqual([...BLOCK_META.deps], []);
  assert.ok(Object.isFrozen(BLOCK_META));
});
t('manifest covers #438~#470 plus unified', () => {
  assert.equal(UNIFIED_MANIFEST.length, 22);
  const prs = UNIFIED_MANIFEST.map(l => l.pr).filter(p => p > 0);
  for (const pr of [438, 442, 447, 449, 451, 452, 453, 455, 456, 457, 458, 459, 461, 463, 464, 465, 466, 467, 468, 469, 470])
    assert.ok(prs.includes(pr), `PR ${pr}`);
});
t('manifest clean', () => {
  const r = validateManifest();
  assert.equal(r.ok, true); assert.equal(r.layerCount, 22);
});
t('duplicate id detected', () => {
  const m = [...UNIFIED_MANIFEST, UNIFIED_MANIFEST[0]];
  const r = detectConflicts(m);
  assert.equal(r.clean, false);
  assert.ok(r.conflicts.some(c => c.startsWith('duplicate-id')));
});
t('missing dep detected', () => {
  const r = detectConflicts([{ id: 'a', version: '1.0.0', pr: 1, kind: 'pure', deps: ['ghost'], flag: 'a' }]);
  assert.ok(r.conflicts.some(c => c.startsWith('missing-dep')));
});
t('cycle detected', () => {
  const r = detectConflicts([
    { id: 'a', version: '1.0.0', pr: 1, kind: 'pure', deps: ['b'], flag: 'a' },
    { id: 'b', version: '1.0.0', pr: 2, kind: 'pure', deps: ['a'], flag: 'b' },
  ]);
  assert.ok(r.conflicts.some(c => c.startsWith('cycle')));
});
t('bad manifest shapes fail closed', () => {
  for (const bad of [null, 42, 'x', [], [{ id: 'a' }], [{ id: '__proto__', version: '1.0.0', pr: 1, kind: 'pure', deps: [], flag: 'a' }]])
    assert.equal(validateManifest(bad).ok, false);
});
t('activation pulls dependencies', () => {
  const r = planActivation(['factory']);
  assert.equal(r.ok, true);
  assert.deepEqual([...r.active], ['common_module_core', 'block_assembly_engine', 'block_factory_generator']);
  assert.deepEqual([...r.autoIncluded], ['common_module_core', 'block_assembly_engine']);
});
t('unknown flag fails closed', () => {
  assert.equal(planActivation(['nope']).ok, false);
  assert.equal(planActivation('core').ok, false);
});
t('default activation excludes doc, includes rest', () => {
  const r = planActivation();
  assert.equal(r.ok, true);
  assert.equal(r.count, 21);
  assert.ok(!r.active.includes('block_engine_spec'));
  assert.ok(r.active.includes('dark_muse_unified'));
});
t('activation order respects deps', () => {
  const r = planActivation();
  const pos = new Map(r.active.map((id, i) => [id, i]));
  for (const l of UNIFIED_MANIFEST)
    for (const d of l.deps)
      if (pos.has(l.id) && pos.has(d)) assert.ok(pos.get(d) < pos.get(l.id), `${d} before ${l.id}`);
});
t('init/shutdown reverse + idempotent', () => {
  const r = planInitShutdown(['save']);
  assert.equal(r.ok, true);
  assert.deepEqual(r.shutdown.map(s => s.id), [...r.init.map(s => s.id)].reverse());
  assert.ok(r.shutdown.every(s => s.idempotent === true));
});
t('dependency order: lifecycle dep inits before pure register, child releases first', () => {
  const m = [
    { id: 'p', version: '1.0.0', pr: 1, kind: 'pure', deps: [], flag: 'p' },
    { id: 'l', version: '1.0.0', pr: 2, kind: 'lifecycle', deps: ['p'], flag: 'l' },
  ];
  const r = planInitShutdown(undefined, m);
  assert.deepEqual(r.init.map(s => `${s.id}:${s.step}`), ['p:register', 'l:init']);
  assert.deepEqual(r.shutdown.map(s => `${s.id}:${s.step}`), ['l:dispose', 'p:unregister']);
});
t('version compat exact match passes', () => {
  const provided = Object.fromEntries(UNIFIED_MANIFEST.filter(l => l.kind !== 'doc').map(l => [l.id, l.version]));
  const r = checkVersionCompat(provided);
  assert.equal(r.ok, true); assert.equal(r.checked, 21);
});
t('version mismatch / missing / unknown fail closed', () => {
  const base = Object.fromEntries(UNIFIED_MANIFEST.filter(l => l.kind !== 'doc').map(l => [l.id, l.version]));
  assert.equal(checkVersionCompat({ ...base, common_module_core: '9.9.9' }).ok, false);
  const { common_module_core, ...missing } = base;
  assert.equal(checkVersionCompat(missing).ok, false);
  assert.equal(checkVersionCompat({ ...base, ghost: '1.0.0' }).ok, false);
  assert.equal(checkVersionCompat(null).ok, false);
});
t('bridge points spec', () => {
  const r = bridgePoints();
  assert.equal(r.ok, true); assert.equal(r.count, 6);
  assert.ok(BRIDGE_POINTS.some(p => p.point === 'registry'));
  assert.equal(r.wiring, 'staged-after-v4.9.12-bridge');
});
t('merge order core first, gates first', () => {
  const r = planMergeOrder();
  assert.equal(r.ok, true);
  assert.deepEqual([...r.gates], ['dot-astra-final-approval', 'choco-v4.9.12-bridge-check']);
  assert.equal(r.merge[0].pr, 438);
  assert.equal(r.behaviorChangeOnMerge, 'none-files-only');
  const pos = new Map(r.merge.map((m, i) => [m.id, i]));
  for (const l of UNIFIED_MANIFEST)
    for (const d of l.deps)
      if (pos.has(l.id) && pos.has(d)) assert.ok(pos.get(d) < pos.get(l.id));
});
t('throwing getter never runs', () => {
  let ran = 0;
  const evil = {};
  Object.defineProperty(evil, 'x', { enumerable: true, get() { ran++; throw new Error('boom'); } });
  assert.equal(checkVersionCompat(evil).ok, false);
  assert.equal(planActivation([evil]).ok, false);
  assert.equal(ran, 0);
});
t('sparse / prototype / huge inputs rejected', () => {
  const sparse = []; sparse.length = 3;
  assert.equal(planActivation(sparse).ok, false);
  assert.equal(validateManifest([{ id: 'a', version: '1.0.0', pr: 1e20, kind: 'pure', deps: [], flag: 'a' }]).ok, false);
  assert.equal(planActivation(Array(200).fill('core')).ok, false);
});
t('unified status', () => {
  const r = unifiedStatus(['ai', 'save']);
  assert.equal(r.ok, true);
  assert.equal(r.engineVersion, '1.8.1');
  assert.ok(r.active.includes('common_module_core')); // pulled by save
  assert.equal(r.versionCompat, 'not-checked');
});
t('deterministic repeat', () => {
  assert.deepEqual(planActivation(['quality', 'ai']), planActivation(['quality', 'ai']));
  assert.deepEqual(planMergeOrder(), planMergeOrder());
});

t('manifest matches actual exports (DOT 7916782803)', () => {
  const byId = new Map(UNIFIED_MANIFEST.map(l => [l.id, l]));
  // Raw exports at fixed PR heads: core/assembly/factory export number 49.
  assert.equal(byId.get('common_module_core').exportVersion, 49);
  assert.equal(byId.get('common_module_core').version, '49.0.0');
  assert.equal(byId.get('dark_muse_engine_v50').version, '0.3.1');
  assert.equal(byId.get('dark_muse_engine_v49').version, '49.2.1');
  assert.equal(byId.get('dark_muse_engine_automation_v50').exportId, 'dark_muse_engine_automation_v50');
  assert.equal(byId.get('dark_muse_engine_lite_v51').version, '0.6.1');
  assert.equal(byId.get('dark_muse_devsupport_v49').version, '1.1.0');
  assert.equal(byId.get('dark_muse_save_sync_v49').version, '1.5.0');
  assert.equal(byId.get('dark_muse_unified').pr, 472);
  for (const l of UNIFIED_MANIFEST) {
    if (l.exportVersion !== null)
      assert.equal(normalizeExportVersion(l.exportVersion), l.version, l.id);
    if (l.exportId !== null) assert.equal(l.exportId, l.id);
  }
  assert.equal(normalizeExportVersion(49), '49.0.0');
  assert.equal(normalizeExportVersion('1.2.3'), '1.2.3');
  assert.equal(normalizeExportVersion('49'), null);
  assert.equal(normalizeExportVersion(-1), null);
});
t('version compat accepts raw export values', () => {
  const provided = Object.fromEntries(
    UNIFIED_MANIFEST.filter(l => l.kind !== 'doc').map(l => [l.id, l.exportVersion ?? l.version]));
  assert.equal(provided.common_module_core, 49); // raw number export
  assert.equal(checkVersionCompat(provided).ok, true);
  assert.equal(checkVersionCompat({ ...provided, common_module_core: '0.1.0' }).ok, false);
});
t('bridge adapters fail closed on bad meta/impl', () => {
  assert.equal(adaptPureBlock({ id: 'x', version: 49 }, null).ok, false);
  assert.equal(adaptPureBlock({ id: 'Bad Id', version: 49 }, () => ({})).ok, false);
  assert.equal(adaptPureBlock({ id: 'x', version: '49' }, () => ({})).ok, false);
  assert.equal(adaptLifecycleBlock({ id: 'x', version: '1.0.0' }, { init() {}, update() {} }).ok, false);
  assert.equal(planBridgeDef('block_engine_spec', () => ({})).ok, false);
  assert.equal(planBridgeDef('ghost', () => ({})).ok, false);
});

// Integration: register a pure block (raw version 49, like the common
// core) and a lifecycle block through the adapters into the actual
// #471 bridge when its file is present in the repo; until that PR
// merges, use a contract-faithful harness replicating
// validateModuleContract/createMuseBlockBridge semantics from
// darkchoco_dust_hitstop_bridge_v49.js @5e1198c (string semver +
// init/update/dispose required for every block, duplicate id rejected,
// dispose exactly once / bridge dispose idempotent).
function bridgeHarness() {
  const blocks = new Map(); let disposed = false; let inited = false;
  const validate = def => {
    for (const k of ['MODULE_ID', 'MODULE_VERSION', 'kind', 'init', 'update', 'dispose'])
      if (!(k in def)) throw new TypeError(`missing ${k}`);
    if (!/^[a-z][a-z0-9_]*$/.test(def.MODULE_ID)) throw new TypeError('bad id');
    if (!/^\d+\.\d+\.\d+$/.test(def.MODULE_VERSION)) throw new TypeError('bad version');
    if (def.kind !== 'pure' && def.kind !== 'lifecycle') throw new TypeError('bad kind');
    for (const fn of ['init', 'update', 'dispose'])
      if (typeof def[fn] !== 'function') throw new TypeError(`bad ${fn}`);
  };
  return {
    register(def) {
      if (disposed) throw new Error('disposed bridge');
      validate(def);
      if (blocks.has(def.MODULE_ID)) throw new Error('duplicate');
      const rec = { def, state: undefined, inited: false, disposed: false };
      blocks.set(def.MODULE_ID, rec);
      if (inited) { rec.state = def.init({}) ?? {}; rec.inited = true; }
      return Object.freeze({ ok: true, moduleId: def.MODULE_ID, kind: def.kind, version: def.MODULE_VERSION });
    },
    init(ctx = {}) {
      if (inited) return Object.freeze({ ok: true, initialized: true, blocks: blocks.size });
      inited = true;
      for (const rec of blocks.values()) if (!rec.inited) { rec.state = rec.def.init(ctx) ?? {}; rec.inited = true; }
      return Object.freeze({ ok: true, initialized: true, blocks: blocks.size });
    },
    update(dt, state = {}) {
      if (!inited) this.init();
      const results = {};
      for (const rec of blocks.values())
        results[rec.def.MODULE_ID] = rec.def.kind === 'pure'
          ? rec.def.update(dt, Object.freeze({ frame: 1, time: dt, dt, seed: 0, input: Object.freeze({ ...state }) }))
          : rec.def.update(dt, rec.state);
      return Object.freeze({ ok: true, results: Object.freeze(results), ran: blocks.size });
    },
    list: () => [...blocks.values()].map(r => ({ moduleId: r.def.MODULE_ID, kind: r.def.kind, version: r.def.MODULE_VERSION })),
    dispose() {
      if (disposed) return Object.freeze({ disposed: true, blocks: 0 });
      disposed = true; let count = 0;
      for (const rec of blocks.values()) if (!rec.disposed) { rec.disposed = true; rec.def.dispose(); count++; }
      return Object.freeze({ disposed: true, blocks: count });
    },
  };
}
let bridge = null; let bridgeSource = 'contract-harness(#471@5e1198c)';
try {
  const mod = await import('../src/dungeon/darkchoco_dust_hitstop_bridge_v49.js');
  bridge = mod.createMuseBlockBridge();
  bridgeSource = 'actual-bridge-file';
} catch { bridge = bridgeHarness(); }

t(`pure+lifecycle adapters register on bridge (${bridgeSource})`, () => {
  const pure = planBridgeDef('common_module_core', (dt, snap) => ({ ok: true, dt, echo: snap.input?.echo ?? snap.echo ?? null, payout: 0 }));
  assert.equal(pure.ok, true);
  assert.equal(pure.def.MODULE_VERSION, '49.0.0'); // raw 49 normalized
  assert.equal(pure.def.kind, 'pure');
  let lifeDisposed = 0;
  const life = adaptLifecycleBlock(
    { id: 'dark_muse_test_lifecycle', version: '1.0.0', kind: 'lifecycle' },
    { init: () => ({ ticks: 0 }), update: (dt, st) => ({ ok: true, ticks: ++st.ticks, payout: 0 }), dispose: () => { lifeDisposed++; } });
  assert.equal(life.ok, true);
  assert.equal(bridge.register(pure.def).ok, true);
  assert.equal(bridge.register(life.def).ok, true);
  assert.throws(() => bridge.register(pure.def)); // duplicate id
  assert.throws(() => bridge.register({ MODULE_ID: 'raw_core', MODULE_VERSION: 49, kind: 'pure', init() {}, update() {}, dispose() {} }));
  bridge.init({});
  const r = bridge.update(0.016, { echo: 'hi' });
  assert.equal(r.ok, true);
  assert.equal(r.results.common_module_core.echo, 'hi');
  assert.equal(r.results.dark_muse_test_lifecycle.ticks, 1);
  const d1 = bridge.dispose();
  assert.equal(d1.disposed, true);
  assert.equal(lifeDisposed, 1);
  bridge.dispose(); // idempotent
  assert.equal(lifeDisposed, 1);
  assert.equal(pure.def.update(0.016, {}).ok, false); // after dispose
});

t('mixed kinds follow dependency order, parents never released first (Astra item 3)', () => {
  // pure child depends on lifecycle parent; lifecycle child depends on pure parent.
  const m = [
    { id: 'life_parent', version: '1.0.0', pr: 1, kind: 'lifecycle', deps: [], flag: 'lp' },
    { id: 'pure_child', version: '1.0.0', pr: 2, kind: 'pure', deps: ['life_parent'], flag: 'pc' },
    { id: 'pure_parent', version: '1.0.0', pr: 3, kind: 'pure', deps: [], flag: 'pp' },
    { id: 'life_child', version: '1.0.0', pr: 4, kind: 'lifecycle', deps: ['pure_parent', 'pure_child'], flag: 'lc' },
  ];
  const r = planInitShutdown(undefined, m);
  assert.equal(r.ok, true);
  const ip = new Map(r.init.map((s, i) => [s.id, i]));
  const sp = new Map(r.shutdown.map((s, i) => [s.id, i]));
  for (const l of m) for (const d of l.deps) {
    assert.ok(ip.get(d) < ip.get(l.id), `init ${d} before ${l.id}`);
    assert.ok(sp.get(l.id) < sp.get(d), `shutdown child ${l.id} before parent ${d}`);
  }
  assert.equal(validateInitShutdownOrder(r.init, r.shutdown, m).ok, true);
  // Old pure-first grouping would init pure_child before life_parent: rejected.
  const badInit = ['pure_child', 'pure_parent', 'life_parent', 'life_child'];
  assert.equal(validateInitShutdownOrder(badInit, [...badInit].reverse(), m).ok, false);
  // Parent released before child: rejected.
  const goodInit = r.init.map(s => s.id);
  const badShutdown = [...goodInit];
  const v = validateInitShutdownOrder(goodInit, badShutdown, m);
  assert.equal(v.ok, false);
  assert.ok(v.problems.some(x => x.startsWith('parent-released-first')));
  // Duplicate / missing / unknown sequences fail closed.
  assert.equal(validateInitShutdownOrder([...goodInit, goodInit[0]], r.shutdown, m).ok, false);
  assert.equal(validateInitShutdownOrder(goodInit, r.shutdown.slice(1), m).ok, false);
  assert.equal(validateInitShutdownOrder(['ghost'], ['ghost'], m).ok, false);
  assert.equal(validateInitShutdownOrder(null, r.shutdown, m).ok, false);
});
t('default manifest init/shutdown respect every dependency', () => {
  const r = planInitShutdown();
  assert.equal(r.ok, true);
  assert.equal(validateInitShutdownOrder(r.init, r.shutdown).ok, true);
  const ip = new Map(r.init.map((s, i) => [s.id, i]));
  const sp = new Map(r.shutdown.map((s, i) => [s.id, i]));
  for (const l of UNIFIED_MANIFEST) for (const d of l.deps) {
    if (!ip.has(l.id) || !ip.has(d)) continue;
    assert.ok(ip.get(d) < ip.get(l.id), `init ${d} before ${l.id}`);
    assert.ok(sp.get(l.id) < sp.get(d), `shutdown ${l.id} before parent ${d}`);
  }
});

console.log(`\n${n}/${n} PASS`);
