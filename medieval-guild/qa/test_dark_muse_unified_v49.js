// QA for Dark Muse Engine v1.8.0 unified layer. Run: node <this file>
import assert from 'node:assert/strict';
import {
  ENGINE_VERSION, BLOCK_META, UNIFIED_MANIFEST, BRIDGE_POINTS,
  detectConflicts, validateManifest, planActivation, planInitShutdown,
  checkVersionCompat, bridgePoints, planMergeOrder, unifiedStatus,
} from '../src/rpg/dark_muse_unified_v49.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', n, name); };

t('meta', () => {
  assert.equal(ENGINE_VERSION, '1.8.0');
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
t('lifecycle layers init after pure register, dispose first', () => {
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
  assert.equal(r.engineVersion, '1.8.0');
  assert.ok(r.active.includes('common_module_core')); // pulled by save
  assert.equal(r.versionCompat, 'not-checked');
});
t('deterministic repeat', () => {
  assert.deepEqual(planActivation(['quality', 'ai']), planActivation(['quality', 'ai']));
  assert.deepEqual(planMergeOrder(), planMergeOrder());
});

console.log(`\n${n}/${n} PASS`);
