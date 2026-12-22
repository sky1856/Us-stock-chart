// MMM1 QA — module-level only (integration/device NOT verified).
// Run: node medieval-guild/qa/test_act3_abyss_regions_v49.js
import {
  ACT3_ABYSS_REGIONS, ACT3_BOSS_ID, ACT3_BOSS_DEFEAT_RECORD, REGION_COUNT,
  VERIFICATION_LEVEL, VERIFICATION_LEVELS,
  validateCatalog, listRegions, getRegion, planEntry, planEndgameUnlock,
} from '../src/rpg/act3_abyss_regions_v49.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; console.log(`PASS ${name}`); }
  else { fail += 1; console.log(`FAIL ${name}`); }
}
const clone = () => JSON.parse(JSON.stringify(ACT3_ABYSS_REGIONS));
const fullCleared = ACT3_ABYSS_REGIONS.slice(0, 5).map((r) => r.id);
const fullRecords = fullCleared.map((id) => `region_clear:${id}`);

// Catalog shape
check('verification level is module', VERIFICATION_LEVEL === 'module' && VERIFICATION_LEVELS.INTEGRATION === 'integration' && VERIFICATION_LEVELS.DEVICE === 'device');
check('exactly 6 regions', REGION_COUNT === 6 && ACT3_ABYSS_REGIONS.length === 6);
check('built-in catalog validates', validateCatalog().ok === true);
check('clone catalog validates', validateCatalog(clone()).ok === true);
check('korean names present', ACT3_ABYSS_REGIONS[0].name === '흑요석 성채' && ACT3_ABYSS_REGIONS[1].name === '영혼의 용광로' && ACT3_ABYSS_REGIONS[5].name === '심연의 심장');
check('canonical boss id/record', ACT3_BOSS_ID === 'abyss_avatar' && ACT3_BOSS_DEFEAT_RECORD === 'boss_defeat:abyss_avatar');
check('final region boss+record canonical', ACT3_ABYSS_REGIONS[5].bossId === 'abyss_avatar' && ACT3_ABYSS_REGIONS[5].completionRecord === 'boss_defeat:abyss_avatar');
check('list/get roundtrip', listRegions().length === 6 && getRegion('soul_furnace').name === '영혼의 용광로');
check('get unknown/invalid -> null', getRegion('nope_nope') === null && getRegion('__proto__') === null && getRegion(42) === null && getRegion(null) === null);
check('catalog frozen', Object.isFrozen(ACT3_ABYSS_REGIONS) && Object.isFrozen(ACT3_ABYSS_REGIONS[0]) && Object.isFrozen(listRegions()[0].requiredRecords));

// Entry planning: happy paths
check('first region enterable at min level', planEntry({ regionId: 'obsidian_citadel', playerLevel: 42, clearedRegionIds: [], records: [] }).canEnter === true);
check('second region enterable with prereq+record', planEntry({ regionId: 'soul_furnace', playerLevel: 45, clearedRegionIds: ['obsidian_citadel'], records: ['region_clear:obsidian_citadel'] }).canEnter === true);
const finalPlan = planEntry({ regionId: 'abyss_heart', playerLevel: 57, clearedRegionIds: fullCleared, records: fullRecords });
check('final region enterable without boss record (no circularity)', finalPlan.canEnter === true);
check('final plan requires canonical record, grants none', finalPlan.requiredCanonicalRecord === 'boss_defeat:abyss_avatar' && finalPlan.grantsRecords.length === 0);
check('endgame locked without boss record', planEndgameUnlock({ records: fullRecords }).unlocked === false);
check('endgame unlocked with exact canonical record', planEndgameUnlock({ records: [...fullRecords, 'boss_defeat:abyss_avatar'] }).unlocked === true);
check('endgame alias records do not unlock', planEndgameUnlock({ records: ['boss_defeat:abyssAvatar'] }).ok === false
  && planEndgameUnlock({ records: ['boss_defeat:avatar'] }).unlocked === false
  && planEndgameUnlock({ records: ['boss_defeat:abyss_avatar2'] }).unlocked === false);

// Entry planning: blocked reasons
check('level too low blocked', planEntry({ regionId: 'obsidian_citadel', playerLevel: 41, clearedRegionIds: [], records: [] }).reasons.includes('level_too_low'));
check('prerequisite not cleared blocked', planEntry({ regionId: 'soul_furnace', playerLevel: 99, clearedRegionIds: [], records: ['region_clear:obsidian_citadel'] }).reasons.includes('prerequisite_not_cleared'));
const missingRec = planEntry({ regionId: 'soul_furnace', playerLevel: 99, clearedRegionIds: ['obsidian_citadel'], records: [] });
check('missing record blocked', missingRec.canEnter === false && missingRec.missingRecords[0] === 'region_clear:obsidian_citadel');
check('unknown region blocked', planEntry({ regionId: 'unknown_place', playerLevel: 99, clearedRegionIds: [], records: [] }).reasons[0] === 'unknown_region');
check('deterministic repeat plan', JSON.stringify(planEntry({ regionId: 'abyss_heart', playerLevel: 57, clearedRegionIds: fullCleared, records: fullRecords })) === JSON.stringify(finalPlan));

// Contaminated input: fail closed, getters never run
let getterRan = false;
const evil = { regionId: 'obsidian_citadel', playerLevel: 50, clearedRegionIds: [] };
Object.defineProperty(evil, 'records', { enumerable: true, get() { getterRan = true; return []; } });
check('enumerable getter rejected, not invoked', planEntry(evil).ok === false && getterRan === false);
const evilHidden = { regionId: 'obsidian_citadel', playerLevel: 50, clearedRegionIds: [], records: [] };
Object.defineProperty(evilHidden, 'secret', { enumerable: false, get() { getterRan = true; return 1; } });
check('non-enumerable getter rejected, not invoked', planEntry(evilHidden).ok === false && getterRan === false);
const hiddenField = { regionId: 'obsidian_citadel', playerLevel: 50, clearedRegionIds: [] };
Object.defineProperty(hiddenField, 'records', { enumerable: false, value: [] });
check('non-enumerable field rejected', planEntry(hiddenField).ok === false);
const sparse = []; sparse.length = 2; sparse[1] = 'region_clear:obsidian_citadel';
check('sparse array rejected', planEntry({ regionId: 'soul_furnace', playerLevel: 50, clearedRegionIds: ['obsidian_citadel'], records: sparse }).ok === false);
const accessorArr = ['obsidian_citadel'];
Object.defineProperty(accessorArr, '0', { enumerable: true, get() { getterRan = true; return 'obsidian_citadel'; } });
check('array accessor rejected, not invoked', planEntry({ regionId: 'soul_furnace', playerLevel: 50, clearedRegionIds: accessorArr, records: [] }).ok === false && getterRan === false);
check('extra field rejected', planEntry({ regionId: 'obsidian_citadel', playerLevel: 50, clearedRegionIds: [], records: [], admin: true }).ok === false);
check('symbol key rejected', planEntry({ regionId: 'obsidian_citadel', playerLevel: 50, clearedRegionIds: [], records: [], [Symbol('x')]: 1 }).ok === false);
check('__proto__ key rejected', planEntry(JSON.parse('{"regionId":"obsidian_citadel","playerLevel":50,"clearedRegionIds":[],"records":[],"__proto__":{}}')).ok === false);
check('constructor cleared id rejected', planEntry({ regionId: 'soul_furnace', playerLevel: 50, clearedRegionIds: ['constructor'], records: [] }).ok === false);
check('__proto__ cleared id rejected', planEntry({ regionId: 'soul_furnace', playerLevel: 50, clearedRegionIds: ['__proto__'], records: [] }).ok === false);
check('duplicate cleared/records rejected', planEntry({ regionId: 'soul_furnace', playerLevel: 50, clearedRegionIds: ['obsidian_citadel', 'obsidian_citadel'], records: [] }).ok === false
  && planEntry({ regionId: 'soul_furnace', playerLevel: 50, clearedRegionIds: [], records: ['a:b', 'a:b'] }).ok === false);
check('huge levels rejected', [1e250, Number.MAX_VALUE, Infinity, NaN, 50.5, '50', -1, 0].every((lv) =>
  planEntry({ regionId: 'obsidian_citadel', playerLevel: lv, clearedRegionIds: [], records: [] }).ok === false));
check('null/array/class inputs rejected', planEntry(null).ok === false && planEntry([]).ok === false
  && planEntry(new (class { constructor() { this.regionId = 'obsidian_citadel'; this.playerLevel = 50; this.clearedRegionIds = []; this.records = []; } })()).ok === false);
check('missing field rejected', planEntry({ regionId: 'obsidian_citadel', playerLevel: 50 }).ok === false);
check('endgame contaminated rejected', planEndgameUnlock({ records: sparse }).ok === false && planEndgameUnlock(null).ok === false);

// Contaminated catalogs
const dup = clone(); dup[1].id = dup[0].id;
check('duplicate catalog id rejected', validateCatalog(dup).ok === false);
const missing = clone(); missing.pop();
check('missing region rejected', validateCatalog(missing).ok === false);
const extra = clone(); extra.push({ ...extra[5], id: 'extra_region', order: 7 });
check('extra region rejected', validateCatalog(extra).ok === false);
const digitName = clone(); digitName[0].name = '성채1';
check('digit in name rejected', validateCatalog(digitName).ok === false);
const latinName = clone(); latinName[0].name = 'Citadel';
check('latin name rejected', validateCatalog(latinName).ok === false);
const hugeCoord = clone(); hugeCoord[0].x = 1e250;
check('huge coordinate rejected', validateCatalog(hugeCoord).ok === false);
const maxLevel = clone(); maxLevel[0].minLevel = Number.MAX_VALUE;
check('MAX_VALUE level rejected', validateCatalog(maxLevel).ok === false);
const aliasBoss = clone(); aliasBoss[5].bossId = 'avatar';
check('boss alias rejected', validateCatalog(aliasBoss).ok === false);
const aliasRecord = clone(); aliasRecord[5].completionRecord = 'boss_defeat:avatar';
check('boss record alias rejected', validateCatalog(aliasRecord).ok === false);
const brokenChain = clone(); brokenChain[2].prerequisiteRegionId = 'obsidian_citadel';
check('broken prerequisite chain rejected', validateCatalog(brokenChain).ok === false);
const sparseCatalog = clone(); delete sparseCatalog[2];
check('sparse catalog rejected', validateCatalog(sparseCatalog).ok === false);
const getterCatalog = clone();
Object.defineProperty(getterCatalog[0], 'name', { enumerable: true, get() { getterRan = true; return '흑요석 성채'; } });
check('catalog getter rejected, not invoked', validateCatalog(getterCatalog).ok === false && getterRan === false);
const protoCatalog = clone(); protoCatalog[0] = JSON.parse('{"__proto__":{}}');
check('prototype-key region rejected', validateCatalog(protoCatalog).ok === false);
check('non-array catalog rejected', validateCatalog({}).ok === false && validateCatalog('x').ok === false);

console.log(`\n${pass} PASS / ${fail} FAIL`);
if (fail > 0) process.exit(1);
