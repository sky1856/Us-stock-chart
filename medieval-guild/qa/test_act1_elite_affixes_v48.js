import assert from 'node:assert/strict';
import { ELITE_AFFIXES, validateAffix, validateCatalog, getAffix, listAffixes, planEliteSpawn, planAffixTrigger } from '../src/rpg/act1_elite_affixes_v48.js';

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
  const ok = planAffixTrigger({ affixId: 'frozen', nowSec: 100, lastTriggerSec: null, distanceM: 3, targetAlive: true });
  assert.equal(ok.ok, true); assert.equal(ok.nextAvailableSec, 110);
  const cd = planAffixTrigger({ affixId: 'frozen', nowSec: 105, lastTriggerSec: 100, distanceM: 3, targetAlive: true });
  assert.equal(cd.reason, 'cooldown'); assert.equal(cd.remainingSec, 5);
  assert.equal(planAffixTrigger({ affixId: 'frozen', nowSec: 110, lastTriggerSec: 100, distanceM: 3, targetAlive: true }).ok, true); // boundary
  assert.equal(planAffixTrigger({ affixId: 'frozen', nowSec: 100, lastTriggerSec: null, distanceM: 4.1, targetAlive: true }).reason, 'out-of-range');
});
t('shielding self-buff ignores distance, dead target blocked', () => {
  assert.equal(planAffixTrigger({ affixId: 'shielding', nowSec: 0, lastTriggerSec: null, distanceM: 50, targetAlive: true }).ok, true);
  assert.equal(planAffixTrigger({ affixId: 'molten', nowSec: 0, lastTriggerSec: null, distanceM: 1, targetAlive: false }).ok, false);
  assert.equal(planAffixTrigger({ affixId: 'molten', nowSec: 10, lastTriggerSec: 20, distanceM: 1, targetAlive: true }).reason, 'time-order');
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

console.log(`FFF6 elite affixes QA: ${pass} pass, 0 fail`);
