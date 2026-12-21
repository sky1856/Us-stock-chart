// FFF1 QA — node medieval-guild/qa/test_act1_worldmap_regions_v48.js
import {
  ACT1_REGIONS, validateRegion, validateCatalog, getRegion, listRegions,
  clearRecordFor, planUnlockState, planMapMarkers, planTravel,
} from '../src/rpg/act1_worldmap_regions_v48.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass++; } else { fail++; console.log('FAIL', name); }
}
const clone = (o) => JSON.parse(JSON.stringify(o));

// Catalog basics
check('catalog ok', validateCatalog().ok && validateCatalog(clone(ACT1_REGIONS)).ok);
check('six regions', ACT1_REGIONS.length === 6 && listRegions().length === 6);
check('boss canonical', getRegion('abyss_altar').bossId === 'blood_lord');
check('unknown/prototype id', getRegion('constructor') === null && getRegion('__proto__') === null
  && getRegion(42) === null && getRegion(null) === null);
check('clearRecordFor', clearRecordFor('catacombs') === 'region_clear:catacombs'
  && clearRecordFor('arden_town') === null && clearRecordFor('nope') === null);
check('coords in range', ACT1_REGIONS.every((r) => r.u >= 0 && r.u <= 1 && r.v >= 0 && r.v <= 1));
check('level monotonic', ACT1_REGIONS.every((r, i) => i === 0
  || (r.levelMin >= ACT1_REGIONS[i - 1].levelMin && r.unlockLevel > ACT1_REGIONS[i - 1].unlockLevel)));

// Tampered specs rejected
for (const [field, value] of [['levelMin', 1], ['u', 2], ['u', 0.1], ['name', 'Town'],
  ['name', '123'], ['bossId', 'azgorath'], ['x', 1e250], ['unlockLevel', 1],
  ['requiresRecord', null], ['kind', 'raid']]) {
  const r = clone(ACT1_REGIONS[5]); r[field] = value;
  check(`tamper ${field}=${value}`, !validateRegion(r).ok);
}
check('extra key', !validateRegion({ ...clone(ACT1_REGIONS[0]), silver: 999 }).ok);
check('missing key', (() => { const r = clone(ACT1_REGIONS[0]); delete r.z; return !validateRegion(r).ok; })());
check('duplicate catalog', !validateCatalog([...clone(ACT1_REGIONS.slice(0, 5)), clone(ACT1_REGIONS[0])]).ok);
check('short catalog', !validateCatalog(clone(ACT1_REGIONS.slice(0, 5))).ok);
check('sparse catalog', !validateCatalog([clone(ACT1_REGIONS[0]), , ...clone(ACT1_REGIONS.slice(2))]).ok);

// Throwing getter never executed (enumerable and non-enumerable)
let getterCalls = 0;
const evil = clone(ACT1_REGIONS[0]);
Object.defineProperty(evil, 'levelMin', { enumerable: true, get() { getterCalls++; throw new Error('x'); } });
check('getter region rejected', !validateRegion(evil).ok && getterCalls === 0);
const evilState = { level: 10, records: [] };
Object.defineProperty(evilState, 'discovered', { enumerable: false, get() { getterCalls++; throw new Error('x'); } });
check('getter state rejected', !planUnlockState(evilState).ok && getterCalls === 0);

// Unlock progression
const start = planUnlockState({ level: 1, records: [] });
check('start town only', start.ok && start.regions[0].unlocked && !start.regions[1].unlocked
  && start.grantsRecord === null);
const mid = planUnlockState({
  level: 9,
  records: ['region_clear:blood_wasteland', 'region_clear:cursed_forest', 'boss_defeat:blood_lord', 'act1_quest:x'],
  discovered: ['arden_town', 'blood_wasteland', 'cursed_forest', 'catacombs'],
});
check('mid unlock', mid.ok && mid.regions[3].unlocked && !mid.regions[4].unlocked
  && mid.regions[4].reasons.includes('record'));
const end = planUnlockState({
  level: 16,
  records: ['region_clear:blood_wasteland', 'region_clear:cursed_forest',
    'region_clear:catacombs', 'region_clear:blood_corridor'],
  discovered: ACT1_REGIONS.map((r) => r.id),
});
check('altar unlocked by corridor clear, not boss record', end.ok && end.regions[5].unlocked);

// Forged / malformed state fails closed
check('non-prefix clear forged', !planUnlockState({
  level: 16, records: ['region_clear:catacombs'],
  discovered: ['arden_town', 'blood_wasteland', 'cursed_forest', 'catacombs'],
}).ok);
check('own-namespace forged', !planUnlockState({ level: 9, records: ['region_clear:abyss_altar'] }).ok
  && !planUnlockState({ level: 9, records: ['region_clear:nope'] }).ok
  && !planUnlockState({ level: 9, records: ['region_clear:'] }).ok);
check('duplicate record', !planUnlockState({
  level: 9, records: ['region_clear:blood_wasteland', 'region_clear:blood_wasteland'],
  discovered: ['arden_town', 'blood_wasteland'],
}).ok);
check('sparse records', !planUnlockState({ level: 9, records: [,] }).ok);
check('huge/non-integer level', !planUnlockState({ level: 1e250, records: [] }).ok
  && !planUnlockState({ level: 2.5, records: [] }).ok
  && !planUnlockState({ level: 0, records: [] }).ok);
check('non-prefix discovered', !planUnlockState({
  level: 16, records: [], discovered: ['arden_town', 'abyss_altar'],
}).ok);
check('cleared but undiscovered', !planUnlockState({
  level: 9, records: ['region_clear:blood_wasteland'], discovered: ['arden_town'],
}).ok);

// Markers: undiscovered masked, zoom labels
const markers = planMapMarkers({ level: 3, records: [], discovered: ['arden_town', 'blood_wasteland'], zoom: 1 });
check('markers masked', markers.ok && markers.markers[0].label === '아르덴 성 마을'
  && markers.markers[5].label === '미발견 지역' && markers.markers[5].recommendedLevel === null);
check('zoom0 short label', planMapMarkers({ level: 1, records: [], zoom: 0 }).markers[0].label === '아르덴');
check('bad zoom', !planMapMarkers({ level: 1, records: [], zoom: 3 }).ok
  && !planMapMarkers({ level: 1, records: [], zoom: 1e250 }).ok);

// Travel
const hop = planTravel({ level: 2, records: [], fromId: 'arden_town', toId: 'blood_wasteland' });
check('adjacent hop', hop.ok && hop.distanceM > 0 && hop.etaSec === Math.ceil(hop.distanceM / 6)
  && hop.discovers === true && hop.grantsRecord === null);
check('locked hop', !planTravel({ level: 1, records: [], fromId: 'arden_town', toId: 'blood_wasteland' }).ok);
check('skip hop rejected', planTravel({
  level: 16, records: [], fromId: 'arden_town', toId: 'abyss_altar',
}).reason === 'not-adjacent');
check('combat blocked', planTravel({
  level: 2, records: [], fromId: 'arden_town', toId: 'blood_wasteland', inCombat: true,
}).reason === 'in-combat');
check('same region', !planTravel({ level: 2, records: [], fromId: 'arden_town', toId: 'arden_town' }).ok);
check('prototype travel id', !planTravel({
  level: 2, records: [], fromId: 'constructor', toId: 'blood_wasteland',
}).ok);
check('return hop always open', planTravel({
  level: 2, records: [], discovered: ['arden_town', 'blood_wasteland'],
  fromId: 'blood_wasteland', toId: 'arden_town',
}).ok);

console.log(`QA ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
