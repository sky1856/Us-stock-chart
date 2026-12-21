import assert from 'node:assert/strict';
import { ELITE_AFFIXES, validateAffix, validateCatalog, getAffix, listAffixes, planEliteSpawn, planAffixTrigger, scaledPowerPct } from '../src/rpg/act1_elite_affixes_v48.js';

let pass = 0;
const t = (name, fn) => { fn(); pass++; };

t('catalog 8 valid', () => { assert.equal(ELITE_AFFIXES.length, 8); assert.deepEqual(validateCatalog(), { ok: true, count: 8 }); });
t('list/get copies', () => { const l = listAffixes(); l[0].nameKo = 'x'; assert.notEqual(ELITE_AFFIXES[0].nameKo, 'x'); assert.equal(getAffix('molten').nameKo, '용암'); assert.equal(getAffix('constructor'), null); assert.equal(getAffix(42), null); });
t('tampered affix rejected', () => { assert.equal(validateAffix({ ...ELITE_AFFIXES[0], powerPct: 999 }).ok, false); assert.equal(validateAffix({ ...ELITE_AFFIXES[0], nameKo: 'Molten' }).ok, false); assert.equal(validateAffix({ ...ELITE_AFFIXES[0], extra: 1 }).ok, false); });
t('duplicate/missing/sparse catalog', () => {
  const dup = listAffixes(); dup[1] = dup[0]; assert.equal(validateCatalog(dup).ok, false);
  assert.equal(validateCatalog(listAffixes().slice(0, 7)).ok, false);
  const sparse = listAffixes(); delete sparse[3]; assert.equal(validateCatalog(sparse).ok, false);
});
t('spawn ok + scaling', () => {
  const r = planEliteSpawn({ tier: 'rare', level: 16, affixIds: ['molten', 'jailer', 'arcane'] });
  assert.equal(r.ok, true); assert.equal(r.affixes.length, 3); assert.equal(r.hpMulPct, 650);
  assert.equal(r.affixes[0].powerPct, 42); // 35 * 1.20 (10 levels above gate)
});
t('tier cap', () => { assert.equal(planEliteSpawn({ tier: 'elite', level: 20, affixIds: ['molten', 'jailer'] }).reason, 'affix-count'); assert.equal(planEliteSpawn({ tier: 'rare', level: 20, affixIds: [] }).ok, false); });
t('level gate', () => { const r = planEliteSpawn({ tier: 'elite', level: 5, affixIds: ['molten'] }); assert.equal(r.reason, 'affix-level-gate'); assert.equal(r.minLevel, 6); });
t('duplicate/incompatible/unknown', () => {
  assert.equal(planEliteSpawn({ tier: 'champion', level: 20, affixIds: ['molten', 'molten'] }).reason, 'affix-duplicate');
  assert.equal(planEliteSpawn({ tier: 'champion', level: 20, affixIds: ['molten', 'frozen'] }).reason, 'affix-incompatible');
  assert.equal(planEliteSpawn({ tier: 'champion', level: 20, affixIds: ['waller', 'vortex'] }).ok, false);
  assert.equal(planEliteSpawn({ tier: 'champion', level: 20, affixIds: ['__proto__'] }).ok, false);
  assert.equal(planEliteSpawn({ tier: 'boss', level: 20, affixIds: ['molten'] }).ok, false);
});
t('huge/non-finite level', () => { assert.equal(planEliteSpawn({ tier: 'elite', level: 1e250, affixIds: ['molten'] }).ok, false); assert.equal(planEliteSpawn({ tier: 'elite', level: Number.MAX_VALUE, affixIds: ['molten'] }).ok, false); assert.equal(planEliteSpawn(null).ok, false); });
t('trigger ok/cooldown/range', () => {
  const ok = planAffixTrigger({ affixId: 'frozen', level: 6, nowSec: 100, lastTriggerSec: null, distanceM: 3, targetAlive: true });
  assert.equal(ok.ok, true); assert.equal(ok.nextAvailableSec, 110);
  const cd = planAffixTrigger({ affixId: 'frozen', level: 6, nowSec: 105, lastTriggerSec: 100, distanceM: 3, targetAlive: true });
  assert.equal(cd.reason, 'cooldown'); assert.equal(cd.remainingSec, 5);
  assert.equal(planAffixTrigger({ affixId: 'frozen', level: 6, nowSec: 110, lastTriggerSec: 100, distanceM: 3, targetAlive: true }).ok, true); // boundary
  assert.equal(planAffixTrigger({ affixId: 'frozen', level: 6, nowSec: 100, lastTriggerSec: null, distanceM: 4.1, targetAlive: true }).reason, 'out-of-range');
});
t('shielding self-buff ignores distance, dead target blocked', () => {
  assert.equal(planAffixTrigger({ affixId: 'shielding', level: 12, nowSec: 0, lastTriggerSec: null, distanceM: 50, targetAlive: true }).ok, true);
  assert.equal(planAffixTrigger({ affixId: 'molten', level: 6, nowSec: 0, lastTriggerSec: null, distanceM: 1, targetAlive: false }).ok, false);
  assert.equal(planAffixTrigger({ affixId: 'molten', level: 6, nowSec: 10, lastTriggerSec: 20, distanceM: 1, targetAlive: true }).reason, 'time-order');
});
t('throwing getter never invoked', () => {
  let calls = 0;
  const evil = { tier: 'elite', level: 20 };
  Object.defineProperty(evil, 'affixIds', { enumerable: true, get() { calls++; throw new Error('boom'); } });
  assert.equal(planEliteSpawn(evil).ok, false); assert.equal(calls, 0);
  const evil2 = {};
  Object.defineProperty(evil2, 'affixId', { enumerable: false, get() { calls++; throw new Error('boom'); } });
  assert.equal(planAffixTrigger(evil2).ok, false); assert.equal(calls, 0);
});
t('sparse affixIds rejected', () => { const ids = ['molten']; ids.length = 2; assert.equal(planEliteSpawn({ tier: 'champion', level: 20, affixIds: ids }).ok, false); });


t('trigger uses spawn-confirmed power, not base (DOT counterexample)', () => {
  const spawn = planEliteSpawn({ tier: 'rare', level: 16, affixIds: ['molten', 'jailer', 'arcane'] });
  assert.equal(spawn.ok, true);
  assert.equal(spawn.affixes[0].powerPct, 42);
  const trig = planAffixTrigger({ affixId: 'molten', level: 16, spawnedAffix: spawn.affixes[0], nowSec: 0, lastTriggerSec: null, distanceM: 1, targetAlive: true });
  assert.equal(trig.ok, true);
  assert.equal(trig.powerPct, 42); // not the 35 base value
});
t('trigger power from level alone / spawned alone agree', () => {
  const spawn = planEliteSpawn({ tier: 'elite', level: 16, affixIds: ['molten'] });
  assert.equal(planAffixTrigger({ affixId: 'molten', level: 16, nowSec: 0, lastTriggerSec: null, distanceM: 1, targetAlive: true }).powerPct, 42);
  assert.equal(planAffixTrigger({ affixId: 'molten', spawnedAffix: spawn.affixes[0], nowSec: 0, lastTriggerSec: null, distanceM: 1, targetAlive: true }).powerPct, 42);
  assert.equal(scaledPowerPct('molten', 16), 42);
  assert.equal(scaledPowerPct('molten', 6), 35);
  assert.equal(scaledPowerPct('molten', 30), 49); // +40% cap
  assert.equal(scaledPowerPct('molten', 5), null);
  assert.equal(scaledPowerPct('constructor', 16), null);
});
t('trigger without spawn context fails closed (no base fallback)', () => {
  const r = planAffixTrigger({ affixId: 'molten', nowSec: 0, lastTriggerSec: null, distanceM: 1, targetAlive: true });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'spawn-context-missing');
});
t('tampered spawned power rejected', () => {
  const spawn = planEliteSpawn({ tier: 'elite', level: 16, affixIds: ['molten'] });
  const base = { affixId: 'molten', nowSec: 0, lastTriggerSec: null, distanceM: 1, targetAlive: true };
  // base value smuggled back in at level 16
  assert.equal(planAffixTrigger({ ...base, level: 16, spawnedAffix: { ...spawn.affixes[0], powerPct: 35 } }).reason, 'spawned-power-mismatch');
  assert.equal(planAffixTrigger({ ...base, spawnedAffix: { ...spawn.affixes[0], powerPct: 999 } }).ok, false);
  assert.equal(planAffixTrigger({ ...base, spawnedAffix: { ...spawn.affixes[0], powerPct: 42.5 } }).ok, false);
  assert.equal(planAffixTrigger({ ...base, level: 5 }).ok, false); // below gate
  assert.equal(planAffixTrigger({ ...base, level: 1e250 }).ok, false);
  assert.equal(planAffixTrigger({ ...base, spawnedAffix: { ...spawn.affixes[0], id: 'frozen' } }).ok, false);
  assert.equal(planAffixTrigger({ ...base, spawnedAffix: { ...spawn.affixes[0], extra: 1 } }).ok, false);
});
t('spawn->trigger power consistent across levels/affixes', () => {
  for (const level of [12, 16, 20, 30]) {
    const spawn = planEliteSpawn({ tier: 'rare', level, affixIds: ['molten', 'jailer', 'shielding'] });
    assert.equal(spawn.ok, true);
    for (const a of spawn.affixes) {
      const trig = planAffixTrigger({ affixId: a.id, level, spawnedAffix: a, nowSec: 0, lastTriggerSec: null, distanceM: 0, targetAlive: true });
      assert.equal(trig.ok, true);
      assert.equal(trig.powerPct, a.powerPct);
    }
  }
});


t('throwing getter inside spawnedAffix never invoked', () => {
  let calls = 0;
  const spawn = planEliteSpawn({ tier: 'elite', level: 16, affixIds: ['molten'] });
  const evil = { ...spawn.affixes[0] };
  Object.defineProperty(evil, 'powerPct', { enumerable: true, get() { calls++; throw new Error('boom'); } });
  assert.equal(planAffixTrigger({ affixId: 'molten', level: 16, spawnedAffix: evil, nowSec: 0, lastTriggerSec: null, distanceM: 1, targetAlive: true }).ok, false);
  assert.equal(calls, 0);
});

console.log(`FFF6 elite affixes QA: ${pass} pass, 0 fail`);
