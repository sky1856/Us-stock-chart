import assert from 'node:assert/strict';
import {
  AMBIENT_BARKS, TOWN_NPCS, TIME_BANDS, BOSS_DEFEAT_RECORD,
  timeBandForHour, validateBark, validateCatalog, getBark, listBarks,
  planBark, planTownBarks,
} from '../src/act1_town_ambient_barks_v48.js';

let pass = 0;
function check(name, fn) {
  try { fn(); pass += 1; } catch (e) { console.error(`FAIL ${name}: ${e.message}`); process.exitCode = 1; }
}

check('catalog 48/12', () => {
  assert.equal(AMBIENT_BARKS.length, 48);
  assert.equal(TOWN_NPCS.length, 12);
  assert.deepEqual(validateCatalog(), { ok: true, count: 48, npcCount: 12 });
});
check('npc roles include merchant and guard', () => {
  assert.ok(TOWN_NPCS.some((n) => n.role === 'merchant'));
  assert.ok(TOWN_NPCS.some((n) => n.role === 'guard_captain'));
  assert.equal(new Set(TOWN_NPCS.map((n) => n.id)).size, 12);
});
check('time bands boundaries', () => {
  assert.equal(timeBandForHour(5), 'dawn');
  assert.equal(timeBandForHour(8.99), 'dawn');
  assert.equal(timeBandForHour(9), 'day');
  assert.equal(timeBandForHour(16.99), 'day');
  assert.equal(timeBandForHour(17), 'dusk');
  assert.equal(timeBandForHour(19.99), 'dusk');
  assert.equal(timeBandForHour(20), 'night');
  assert.equal(timeBandForHour(0), 'night');
  assert.equal(timeBandForHour(4.99), 'night');
  for (const bad of [-1, 24, NaN, Infinity, '9', null, 1e250]) assert.equal(timeBandForHour(bad), null);
});
check('day generic before quest', () => {
  const p = planBark({ npcId: 'bram', hour: 10, questStage: 'not_started' });
  assert.equal(p.ok, true);
  assert.equal(p.bark.id, 'bark:bram:day');
});
check('night generic', () => {
  const p = planBark({ npcId: 'garrick', hour: 23, questStage: 'not_started' });
  assert.equal(p.bark.id, 'bark:garrick:night');
  assert.equal(p.timeBand, 'night');
});
check('quest line beats generic all bands', () => {
  for (const hour of [6, 12, 18, 22]) {
    const p = planBark({ npcId: 'yuna', hour, questStage: 'in_progress' });
    assert.equal(p.bark.id, 'bark:yuna:quest');
  }
});
check('after line requires canonical record', () => {
  const forged = planBark({ npcId: 'fen', hour: 7, questStage: 'boss_defeated', records: [] });
  assert.equal(forged.downgraded, true);
  assert.equal(forged.bark.id, 'bark:fen:quest');
  const alias = planBark({ npcId: 'fen', hour: 7, questStage: 'boss_defeated', records: ['boss_defeat:azgorath'] });
  assert.equal(alias.downgraded, true);
  const real = planBark({ npcId: 'fen', hour: 7, questStage: 'boss_defeated', records: ['x', BOSS_DEFEAT_RECORD] });
  assert.equal(real.downgraded, false);
  assert.equal(real.bark.id, 'bark:fen:after');
});
check('recent exclusion falls back', () => {
  const p = planBark({ npcId: 'mira', hour: 10, questStage: 'in_progress', recentBarkIds: ['bark:mira:quest'] });
  assert.equal(p.bark.id, 'bark:mira:day');
  const none = planBark({ npcId: 'mira', hour: 10, questStage: 'not_started', recentBarkIds: ['bark:mira:day'] });
  assert.equal(none.ok, true);
  assert.equal(none.bark, null);
  assert.equal(none.reason, 'all-on-cooldown');
});
check('invalid inputs fail closed', () => {
  for (const input of [
    null, [], 'x',
    { npcId: 'constructor', hour: 10, questStage: 'not_started' },
    { npcId: '__proto__', hour: 10, questStage: 'not_started' },
    { npcId: 'bram', hour: 24, questStage: 'not_started' },
    { npcId: 'bram', hour: 10, questStage: 'done' },
    { npcId: 'bram', hour: 10, questStage: 'not_started', recentBarkIds: [42] },
    { npcId: 'bram', hour: 10, questStage: 'boss_defeated', records: 'boss_defeat:blood_lord' },
    { npcId: 'bram', hour: 10, questStage: 'not_started', rng: 42 },
  ]) assert.equal(planBark(input).ok, false, JSON.stringify(input));
});
check('throwing getter not executed', () => {
  let calls = 0;
  const input = { npcId: 'bram', questStage: 'not_started' };
  Object.defineProperty(input, 'hour', { enumerable: true, get() { calls += 1; throw new Error('boom'); } });
  assert.equal(planBark(input).ok, false);
  assert.equal(calls, 0);
  const hidden = { npcId: 'bram', hour: 10, questStage: 'not_started' };
  Object.defineProperty(hidden, 'records', { enumerable: false, get() { calls += 1; throw new Error('boom'); } });
  assert.equal(planBark(hidden).ok, false);
  assert.equal(calls, 0);
});
check('sparse recent rejected', () => {
  const recent = [];
  recent.length = 2;
  assert.equal(planBark({ npcId: 'bram', hour: 10, questStage: 'not_started', recentBarkIds: recent }).ok, false);
});
check('validateBark counterexamples', () => {
  const good = { ...AMBIENT_BARKS[0], timeBands: [...AMBIENT_BARKS[0].timeBands] };
  assert.equal(validateBark(good).ok, true);
  for (const bad of [
    { ...good, text: 'hello only english' },
    { ...good, text: 12345 },
    { ...good, priority: 1e250 },
    { ...good, cooldownSec: 0 },
    { ...good, timeBands: ['day', 'day'] },
    { ...good, timeBands: ['midnight'] },
    { ...good, npcId: 'nobody' },
    { ...good, extra: 1 },
    null, [],
  ]) assert.equal(validateBark(bad).ok, false);
});
check('catalog tamper detected', () => {
  const dup = AMBIENT_BARKS.map((b) => ({ ...b, timeBands: [...b.timeBands] }));
  dup[1] = { ...dup[0] };
  assert.equal(validateCatalog(dup).ok, false);
  assert.equal(validateCatalog(AMBIENT_BARKS.slice(0, 47)).ok, false);
  const sparse = [...AMBIENT_BARKS];
  delete sparse[3];
  assert.equal(validateCatalog(sparse).ok, false);
});
check('get and list', () => {
  assert.equal(getBark('bark:sera:day').npcId, 'sera');
  assert.equal(getBark('bark:nope:day'), null);
  assert.equal(getBark(42), null);
  assert.equal(listBarks({ npcId: 'rosa' }).barks.length, 4);
  assert.equal(listBarks({ timeBand: 'night', questStage: 'not_started' }).barks.length, 12);
  assert.equal(listBarks({ npcId: 'constructor' }).ok, false);
  assert.equal(listBarks().barks.length, 48);
});
check('every npc every band has a line', () => {
  for (const npc of TOWN_NPCS) {
    for (const hour of [6, 12, 18, 23]) {
      const p = planBark({ npcId: npc.id, hour, questStage: 'not_started' });
      assert.ok(p.bark, `${npc.id} ${hour}`);
      assert.ok(p.bark.timeBands.includes(p.timeBand));
    }
  }
  assert.equal(TIME_BANDS.length, 4);
});
check('town barks cap and distance order', () => {
  const nearby = TOWN_NPCS.map((n, i) => ({
    npcId: n.id, distanceM: 30 - i, hour: 10, questStage: 'not_started',
  }));
  const p = planTownBarks({ nearby });
  assert.equal(p.ok, true);
  assert.equal(p.barks.length, 3);
  assert.deepEqual(p.barks.map((b) => b.distanceM), [19, 20, 21]);
});
check('town barks invalid', () => {
  assert.equal(planTownBarks(null).ok, false);
  assert.equal(planTownBarks({ nearby: [{ npcId: 'bram', distanceM: -1, hour: 10, questStage: 'not_started' }] }).ok, false);
  assert.equal(planTownBarks({ nearby: [{ npcId: 'bram', distanceM: 1e250, hour: 10, questStage: 'not_started' }] }).ok, false);
  const dup = { npcId: 'bram', distanceM: 1, hour: 10, questStage: 'not_started' };
  assert.equal(planTownBarks({ nearby: [dup, dup] }).ok, false);
});
check('deterministic repeat', () => {
  const a = planBark({ npcId: 'rina', hour: 18, questStage: 'in_progress' });
  const b = planBark({ npcId: 'rina', hour: 18, questStage: 'in_progress' });
  assert.deepEqual(a.bark, b.bark);
});

console.log(`GGG2 QA ${pass} pass, ${process.exitCode ? 'failures present' : '0 fail'}`);
