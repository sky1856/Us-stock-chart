// RR2 QA — field_events_v44. Run: node medieval-guild/qa/test_field_events_v44.js
import {
  FIELD_EVENTS, EVENT_TYPES, EVENT_CAPS, validateCatalog, planEncounter, listEvents,
} from '../src/dungeon/field_events_v44.js';

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const clone = () => JSON.parse(JSON.stringify(FIELD_EVENTS));
const base = { eventId: 'altar_of_cursed_salt', zoneId: 'cursed_forest', playerLevel: 10, receiptId: 'rcpt-1', processedReceiptIds: [], rng: () => 0.01 };

// catalog sanity
const v = validateCatalog();
ok(v.ok, 'catalog valid: ' + v.errors.join(','));
ok(v.count === FIELD_EVENTS.length && v.count >= 7, 'catalog count');
for (const t of EVENT_TYPES) ok(FIELD_EVENTS.some((e) => e.type === t), `has type ${t}`);
for (const e of FIELD_EVENTS) {
  ok(e.spawnChancePct <= EVENT_CAPS.spawnChancePct, `${e.id} chance cap`);
  ok(e.reward.silverMax <= EVENT_CAPS.silverMax, `${e.id} silver cap`);
  ok(e.waves.reduce((s, w) => s + w.count, 0) <= EVENT_CAPS.totalEnemiesMax, `${e.id} enemy cap`);
}

// listEvents
ok(listEvents().ok && listEvents().events.length === FIELD_EVENTS.length, 'list all');
ok(listEvents({ type: 'escort' }).events.length === 2, 'list escort');
ok(listEvents({ zoneId: 'hell_wasteland' }).ok, 'list zone');
ok(!listEvents({ type: 'constructor' }).ok, 'list prototype type rejected');
ok(!listEvents({ zoneId: 'nowhere' }).ok, 'list bad zone rejected');
ok(!listEvents({ get type() { throw new Error('x'); } }).ok, 'list throwing getter rejected');

// planEncounter happy / no-trigger / duplicate
const hit = planEncounter(base);
ok(hit.ok && hit.triggered && hit.reward.silver >= 40 && hit.reward.silver <= 90, 'trigger + reward in range');
ok(hit.waves.length === 3, 'waves copied');
const miss = planEncounter({ ...base, rng: () => 0.99 });
ok(miss.ok && !miss.triggered && miss.reward === null, 'no trigger pays nothing');
const dup = planEncounter({ ...base, processedReceiptIds: ['rcpt-1'] });
ok(dup.ok && dup.duplicate && !dup.triggered && dup.reward === null, 'duplicate receipt pays 0');
const objRng = planEncounter({ ...base, rng: { next: () => 0.01 } });
ok(objRng.ok && objRng.triggered, '{next()} rng accepted');

// planEncounter fail-closed
ok(!planEncounter({ ...base, eventId: 'constructor' }).ok, 'prototype eventId rejected');
ok(!planEncounter({ ...base, eventId: 'nope' }).ok, 'unregistered event rejected');
ok(!planEncounter({ ...base, zoneId: 'arden_outskirts' }).ok, 'ineligible zone rejected');
ok(!planEncounter({ ...base, playerLevel: 1 }).ok, 'level too low rejected');
ok(!planEncounter({ ...base, playerLevel: 1e250 }).ok, 'huge level rejected');
ok(!planEncounter({ ...base, playerLevel: 10.5 }).ok, 'fractional level rejected');
ok(!planEncounter({ ...base, receiptId: 42 }).ok, 'numeric receipt rejected');
ok(!planEncounter({ ...base, processedReceiptIds: 'rcpt-1' }).ok, 'non-array processed rejected');
const sparse = []; sparse[2] = 'x';
ok(!planEncounter({ ...base, processedReceiptIds: sparse }).ok, 'sparse processed rejected');
ok(!planEncounter({ ...base, rng: () => NaN }).ok, 'NaN rng rejected, no substitute');
ok(!planEncounter({ ...base, rng: () => 1 }).ok, 'rng=1 rejected');
ok(!planEncounter({ ...base, rng: () => -0.1 }).ok, 'negative rng rejected');
ok(!planEncounter({ ...base, rng: () => { throw new Error('x'); } }).ok, 'throwing rng rejected');
ok(!planEncounter({ ...base, rng: 0.01 }).ok, 'numeric rng rejected');
ok(!planEncounter(null).ok && !planEncounter([base]).ok, 'non-object input rejected');

// DOT counterexample: trigger interval must map onto the full reward range.
// altar_of_cursed_salt: spawnChancePct 6, silver 40..90.
const atRoll = (r) => planEncounter({ ...base, rng: () => r });
ok(atRoll(0).reward.silver === 40, 'trigger lower bound pays silverMin 40');
ok(atRoll(0.059999999).reward.silver === 90, 'trigger upper bound pays silverMax 90');
ok(atRoll(0.03).reward.silver === 65, 'trigger midpoint pays mid-range 65');
ok(!atRoll(0.06).triggered && atRoll(0.06).reward === null, 'roll at chance bound does not trigger');
for (const e of FIELD_EVENTS) {
  const lo = planEncounter({ eventId: e.id, zoneId: e.zoneIds[0], playerLevel: e.minLevel, receiptId: 'rcpt-lo', processedReceiptIds: [], rng: () => 0 });
  const hi = planEncounter({ eventId: e.id, zoneId: e.zoneIds[0], playerLevel: e.minLevel, receiptId: 'rcpt-hi', processedReceiptIds: [], rng: () => e.spawnChancePct / 100 - 1e-9 });
  ok(lo.triggered && lo.reward.silver === e.reward.silverMin, `${e.id} lower bound = silverMin`);
  ok(hi.triggered && hi.reward.silver === e.reward.silverMax, `${e.id} upper bound = silverMax`);
}
ok(!planEncounter({ ...base, rng: () => Infinity }).ok, 'Infinity rng rejected, no substitute payout');
ok(!planEncounter({ ...base, rng: () => '0.01' }).ok, 'string rng rejected, no substitute payout');
ok(!planEncounter({ ...base, get eventId() { throw new Error('x'); } }).ok, 'throwing getter input rejected');

// catalog counterexamples (DOT-style)
const bad = (mut, name) => { const c = clone(); mut(c); ok(!validateCatalog(c).ok, name); };
bad((c) => { c.length = 0; }, 'empty catalog rejected');
bad((c) => c.splice(0, c.length, ...c.filter((e) => e.type !== 'escort')), 'missing type rejected');
bad((c) => { c[1].id = c[0].id; }, 'duplicate id rejected');
bad((c) => { c[0].type = 'fly'; }, 'unregistered type rejected');
bad((c) => { c[0].type = 'constructor'; }, 'prototype type rejected');
bad((c) => { c[0].zoneIds = ['constructor']; }, 'prototype zone rejected');
bad((c) => { c[0].zoneIds = []; }, 'empty zones rejected');
bad((c) => { c[0].zoneIds = ['cursed_forest', 'cursed_forest']; }, 'duplicate zone rejected');
bad((c) => { c[0].name = 123; }, 'numeric name rejected');
bad((c) => { c[0].spawnChancePct = 99; }, 'chance over cap rejected');
bad((c) => { c[0].spawnChancePct = 0; }, 'zero chance rejected');
bad((c) => { c.forEach((e) => { e.spawnChancePct = 20; e.zoneIds = ['blood_wilds']; if (e.escort) e.escort.destinationZoneId = 'blood_wilds'; }); }, 'zone chance sum over cap rejected');
bad((c) => { c[0].cooldownSec = 1; }, 'cooldown too short rejected');
bad((c) => { c[0].reward.silverMax = 1e250; }, 'huge silver rejected');
bad((c) => { c[0].reward.silverMin = 200; }, 'silverMin>silverMax rejected');
bad((c) => { c[0].reward.itemChancePct = 90; }, 'item chance over cap rejected');
bad((c) => { c[0].reward.itemIds = ['constructor']; }, 'prototype item rejected');
bad((c) => { c[0].reward.itemIds = []; }, 'item chance without items rejected');
bad((c) => { c[0].waves = []; }, 'empty waves rejected');
bad((c) => { c[0].waves[0].enemyIds = ['dragon']; }, 'unregistered enemy rejected');
bad((c) => { c[0].waves[0].count = 500; }, 'wave count over cap rejected');
bad((c) => { c[0].waves[1].wave = 7; }, 'wave order rejected');
bad((c) => { c[0].waves = Array.from({ length: 5 }, (_, i) => ({ wave: i + 1, enemyIds: ['cursed_cultist'], count: 12, levelOffset: 0 })); }, 'total enemies over cap rejected');
bad((c) => { const g = c.find((e) => e.type === 'treasure_goblin'); g.goblin.fleeAfterSec = 1; }, 'goblin flee too fast rejected');
bad((c) => { const g = c.find((e) => e.type === 'treasure_goblin'); g.goblin.dropSilverMax = 999; }, 'goblin drop over reward rejected');
bad((c) => { const e = c.find((x) => x.type === 'escort'); e.escort.npcId = 'constructor'; }, 'prototype npc rejected');
bad((c) => { const e = c.find((x) => x.type === 'escort'); e.escort.destinationZoneId = 'hell_wasteland'; }, 'destination outside zones rejected');
bad((c) => { c[0].minLevel = 20; c[0].maxLevel = 5; }, 'level range inverted rejected');
const sparseCat = clone(); delete sparseCat[1];
ok(!validateCatalog(sparseCat).ok, 'sparse catalog rejected');
const getterCat = clone();
Object.defineProperty(getterCat[0], 'id', { get() { throw new Error('x'); } });
ok(!validateCatalog(getterCat).ok, 'throwing getter catalog rejected');
ok(!validateCatalog('nope').ok && !validateCatalog(null).ok, 'non-array catalog rejected');

console.log(`field_events_v44 QA: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
