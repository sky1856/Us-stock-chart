// SS2 QA — act1_zone_packs_v45. Run: node medieval-guild/qa/test_act1_zone_packs_v45.js
import {
  ACT1_ZONE_PACKS, ZONE_IDS, PACK_CAPS, ACT1_BOSS_ID, ACT1_BOSS_FLOOR,
  validateCatalog, getZone, listZones, planProgression, zoneTotals,
} from '../src/dungeon/act1_zone_packs_v45.js';

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const clone = () => JSON.parse(JSON.stringify(ACT1_ZONE_PACKS));
const bad = (mutate, name) => { const c = clone(); mutate(c); ok(!validateCatalog(c).ok, name); };

// catalog sanity + balance totals
const v = validateCatalog();
ok(v.ok, 'catalog valid: ' + v.errors.join(','));
ok(v.count === 4 && v.totals && v.totals.hp <= PACK_CAPS.actTotalHpMax, 'act hp total cap');
ok(v.totals.xp <= PACK_CAPS.actTotalXpMax && v.totals.silver <= PACK_CAPS.actTotalSilverMax, 'act xp/silver caps');
for (let i = 1; i < v.totals.zones.length; i++) {
  ok(v.totals.zones[i].hp > v.totals.zones[i - 1].hp, `zone hp increasing ${i}`);
  ok(v.totals.zones[i].xp > v.totals.zones[i - 1].xp, `zone xp increasing ${i}`);
}
for (const z of ACT1_ZONE_PACKS) {
  ok(z.packs.length >= 2 && z.packs.length <= 4, `${z.zoneId} pack count`);
  for (const p of z.packs) {
    const size = p.composition.reduce((s, c) => s + c.count, 0);
    ok(size >= 3 && size <= 5, `${p.id} size 3-5`);
    ok(p.aggroRadiusM <= PACK_CAPS.aggroRadiusMMax, `${p.id} narrow aggro`);
    ok(p.spacingM > p.aggroRadiusM * 2, `${p.id} no chain pull`);
  }
  ok(!!z.elite, `${z.zoneId} has mid elite`);
  const t = zoneTotals(z);
  ok(t.hp <= PACK_CAPS.zoneTotalHpMax && t.xp <= PACK_CAPS.zoneTotalXpMax, `${z.zoneId} totals caps`);
}
const finalZone = ACT1_ZONE_PACKS[3];
ok(finalZone.boss.id === ACT1_BOSS_ID && ACT1_BOSS_ID === 'blood_lord', 'boss unified blood_lord');
ok(finalZone.boss.floor === 3 && ACT1_BOSS_FLOOR === 3 && finalZone.floor === 3, 'boss floor 3');
ok(ACT1_ZONE_PACKS.slice(0, 3).every((z) => z.boss === null), 'boss only final zone');
ok(finalZone.boss.hp > finalZone.elite.hp, 'boss stronger than elite');

// getZone / listZones
ok(getZone('blood_wilds').ok && getZone('blood_wilds').totals.mobs > 0, 'getZone');
ok(!getZone('constructor').ok, 'getZone prototype rejected');
ok(!getZone('nowhere').ok && !getZone(42).ok && !getZone(null).ok, 'getZone bad rejected');
ok(listZones().zones.length === 4 && listZones().zones[3].bossId === 'blood_lord', 'listZones');

// catalog counterexamples
bad((c) => { c[0].packs[0].composition = [{ enemyId: 'salt_bandit', count: 2 }]; }, 'pack size 2 rejected');
bad((c) => { c[0].packs[0].composition = [{ enemyId: 'salt_bandit', count: 6 }]; }, 'pack size 6 rejected');
bad((c) => { c[0].packs[0].aggroRadiusM = 20; }, 'wide aggro rejected');
bad((c) => { c[0].packs[0].spacingM = 10; }, 'chain-pull spacing rejected'); // aggro 5 -> need >10
bad((c) => { c[0].packs[0].composition[0].enemyId = 'hell_imp'; }, 'enemy not in zone rejected');
bad((c) => { c[0].packs[0].composition[0].enemyId = 'constructor'; }, 'prototype enemy rejected');
bad((c) => { c[0].packs[0].composition[0].enemyId = 'dragon'; }, 'unregistered enemy rejected');
bad((c) => { c[1].packs[0].id = c[0].packs[0].id; }, 'duplicate pack id rejected');
bad((c) => { c[0].elite = null; }, 'missing elite rejected');
bad((c) => { c[0].elite.id = 'elite_unknown'; }, 'unregistered elite rejected');
bad((c) => { c[0].elite.hp = 10; }, 'weak elite rejected');
bad((c) => { c[3].boss.id = 'arden_gate_warlord'; }, 'hypothesis boss id rejected');
bad((c) => { c[3].boss.floor = 2; }, 'boss floor 2 rejected');
bad((c) => { c[0].boss = JSON.parse(JSON.stringify(c[3].boss)); }, 'boss in early zone rejected');
bad((c) => { c[3].boss = null; }, 'missing boss rejected');
bad((c) => { c[3].boss.defeatRecord = 'boss_defeat:other'; }, 'boss defeat record mismatch rejected');
bad((c) => { c[2].floor = 1; c[1].floor = 2; }, 'floor regress rejected');
bad((c) => { c.pop(); }, 'missing zone rejected');
bad((c) => { c[0].zoneId = 'blood_wilds'; }, 'duplicate/order zone rejected');
bad((c) => { c[0].name = 123; }, 'numeric name rejected');
bad((c) => { c[0].elite.hp = 1e250; }, 'huge elite hp rejected');
bad((c) => { c[0].packs[0].composition[0].count = Number.MAX_VALUE; }, 'huge count rejected');
bad((c) => { c[0].extra = 1; }, 'extra key rejected');
bad((c) => { delete c[0].elite; }, 'missing key rejected');
ok(!validateCatalog(null).ok && !validateCatalog('x').ok && !validateCatalog([]).ok, 'non-catalog rejected');
const sparse = clone(); delete sparse[0].packs[1];
ok(!validateCatalog(sparse).ok, 'sparse packs rejected');
const getter = clone(); Object.defineProperty(getter[0], 'elite', { get() { throw new Error('x'); } });
ok(!validateCatalog(getter).ok, 'throwing getter rejected without invoking');

// progression: sequential unlock
const allPacks = ACT1_ZONE_PACKS.flatMap((z) => z.packs.map((p) => p.id));
const empty = planProgression({ clearedPackIds: [], clearedEliteZoneIds: [], bossDefeated: false });
ok(empty.ok && empty.nextZoneId === 'arden_outskirts' && !empty.bossReady, 'start at zone 1');
const zone1 = ACT1_ZONE_PACKS[0];
const after1 = planProgression({
  clearedPackIds: zone1.packs.map((p) => p.id),
  clearedEliteZoneIds: ['arden_outskirts'], bossDefeated: false,
});
ok(after1.ok && after1.nextZoneId === 'blood_wilds' && after1.clearedZoneIds.length === 1, 'zone2 unlocks after zone1');
const ready = planProgression({ clearedPackIds: allPacks, clearedEliteZoneIds: [...ZONE_IDS], bossDefeated: false });
ok(ready.ok && ready.bossReady && ready.nextZoneId === null && !ready.actComplete, 'boss ready after all zones');
const done = planProgression({ clearedPackIds: allPacks, clearedEliteZoneIds: [...ZONE_IDS], bossDefeated: true });
ok(done.ok && done.actComplete && done.defeatRecord === 'boss_defeat:blood_lord', 'act complete record');
// forged progress
ok(!planProgression({ clearedPackIds: [ACT1_ZONE_PACKS[1].packs[0].id], clearedEliteZoneIds: [], bossDefeated: false }).ok,
  'locked zone progress rejected');
ok(!planProgression({ clearedPackIds: [], clearedEliteZoneIds: [], bossDefeated: true }).ok,
  'boss before unlock rejected');
ok(!planProgression({ clearedPackIds: ['nope'], clearedEliteZoneIds: [], bossDefeated: false }).ok,
  'unknown pack rejected');
ok(!planProgression({ clearedPackIds: [allPacks[0], allPacks[0]], clearedEliteZoneIds: [], bossDefeated: false }).ok,
  'duplicate pack rejected');
ok(!planProgression({ clearedPackIds: [], clearedEliteZoneIds: ['constructor'], bossDefeated: false }).ok,
  'prototype elite zone rejected');
ok(!planProgression({ clearedPackIds: [], clearedEliteZoneIds: [], bossDefeated: 'yes' }).ok,
  'non-boolean bossDefeated rejected');
ok(!planProgression(null).ok && !planProgression({}).ok, 'polluted input rejected');
ok(!planProgression({ get clearedPackIds() { throw new Error('x'); }, clearedEliteZoneIds: [], bossDefeated: false }).ok,
  'throwing getter input rejected');

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
