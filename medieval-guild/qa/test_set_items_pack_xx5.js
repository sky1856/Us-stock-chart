// XX5 QA — node medieval-guild/qa/test_set_items_pack_xx5.js
import {
  SETS, ITEMS, CLASS_IDS, SLOT_IDS, STAT_CAPS, VERIFICATION_LEVELS,
  validateItem, validateSet, validateCatalog, getSet, getItem, listSets, planSetBonus,
} from '../src/rpg/set_items_pack_xx5.js';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; } else { fail++; console.log('FAIL', name); }
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// 카탈로그 기본
check('catalog ok', validateCatalog().ok);
check('6 sets', SETS.length === 6);
check('24 items', ITEMS.length === 24);
check('unique item ids', new Set(ITEMS.map((i) => i.id)).size === 24);
check('unique set ids', new Set(SETS.map((s) => s.id)).size === 6);
for (const c of CLASS_IDS) check(`dedicated set ${c}`, SETS.some((s) => s.classId === c));
check('2 all-class sets', SETS.filter((s) => s.classId === 'all').length === 2);
for (const s of SETS) {
  check(`set valid ${s.id}`, validateSet(s).ok);
  check(`slots complete ${s.id}`,
    SLOT_IDS.every((slot) => s.pieces.some((p) => p.slot === slot)));
  check(`bonus tiers ${s.id}`, Object.keys(s.bonus2).length > 0 && Object.keys(s.bonus4).length > 0);
}
for (const i of ITEMS) {
  check(`item valid ${i.id}`, validateItem({
    id: i.id, setId: i.setId, slot: i.slot, name: i.name, grade: i.grade,
    levelReq: i.levelReq, stats: i.stats, tooltip: i.tooltip,
  }).ok);
  check(`korean tooltip ${i.id}`, /[가-힣]/.test(i.tooltip) && !/[A-Za-z]/.test(i.tooltip));
  for (const [k, v] of Object.entries(i.stats)) check(`stat cap ${i.id}.${k}`, v <= STAT_CAPS[k]);
}
check('verification levels', VERIFICATION_LEVELS.DATA === 'data-module-only');

// 조회
check('getSet', getSet('ashen_knight')?.classId === 'warrior');
check('getSet unknown', getSet('nope_nope') === null);
check('getSet constructor', getSet('constructor') === null);
check('getSet numeric', getSet(42) === null);
check('getItem', getItem('shadow_blade_boots')?.slot === 'boots');
check('getItem proto', getItem('__proto__') === null);
check('listSets all', listSets().length === 6);
check('listSets warrior = 전용1+공용2', listSets({ classId: 'warrior' }).length === 3);
check('listSets bad class', listSets({ classId: 'paladin' }) === null);
check('listSets archer alias 거부', listSets({ classId: 'archer' }) === null);
check('listSets extra key', listSets({ classId: 'mage', x: 1 }) === null);

// 보너스 계획
const warriorFull = planSetBonus({
  classId: 'warrior',
  equippedItemIds: ['ashen_knight_helm', 'ashen_knight_chest', 'ashen_knight_gloves', 'ashen_knight_boots'],
});
check('full set ok', warriorFull.ok);
check('full tiers 2+4', JSON.stringify(warriorFull.activeSets[0].tiers) === '[2,4]');
check('full bonus def 합산', warriorFull.totalBonus.def === 18 + 14);
check('full tooltip korean', warriorFull.tooltipLines.every((l) => /[가-힣]/.test(l) && !/[A-Za-z]/.test(l)));

const two = planSetBonus({ classId: 'mage', equippedItemIds: ['abyss_sage_helm', 'abyss_sage_chest'] });
check('2pc tier only', two.ok && JSON.stringify(two.activeSets[0].tiers) === '[2]');
const one = planSetBonus({ classId: 'rogue', equippedItemIds: ['shadow_blade_helm'] });
check('1pc no bonus', one.ok && one.activeSets[0].tiers.length === 0 && Object.keys(one.totalBonus).length === 0);
const mixed = planSetBonus({
  classId: 'ranger',
  equippedItemIds: ['thorn_warden_helm', 'thorn_warden_chest', 'salt_guardian_gloves', 'salt_guardian_boots'],
});
check('mixed 2+2', mixed.ok && mixed.activeSets.length === 2
  && mixed.activeSets.every((a) => a.tiers.includes(2) && !a.tiers.includes(4)));
const empty = planSetBonus({ classId: 'warrior', equippedItemIds: [] });
check('empty ok', empty.ok && empty.activeSets.length === 0);

// 계획 반례
check('plan class mismatch', !planSetBonus({ classId: 'mage', equippedItemIds: ['ashen_knight_helm'] }).ok);
check('plan all-class ok for any', planSetBonus({ classId: 'mage', equippedItemIds: ['salt_guardian_helm'] }).ok);
check('plan duplicate id', !planSetBonus({ classId: 'warrior', equippedItemIds: ['ashen_knight_helm', 'ashen_knight_helm'] }).ok);
check('plan slot duplicate', !planSetBonus({ classId: 'warrior', equippedItemIds: ['ashen_knight_helm', 'salt_guardian_helm'] }).ok);
check('plan unknown item', !planSetBonus({ classId: 'warrior', equippedItemIds: ['fake_item_helm'] }).ok);
check('plan constructor id', !planSetBonus({ classId: 'warrior', equippedItemIds: ['constructor'] }).ok);
check('plan bad class paladin', !planSetBonus({ classId: 'paladin', equippedItemIds: [] }).ok);
check('plan too many', !planSetBonus({
  classId: 'warrior',
  equippedItemIds: ['ashen_knight_helm', 'ashen_knight_chest', 'ashen_knight_gloves', 'ashen_knight_boots', 'salt_guardian_helm'],
}).ok);
check('plan numeric id', !planSetBonus({ classId: 'warrior', equippedItemIds: [42] }).ok);
check('plan sparse', !planSetBonus({ classId: 'warrior', equippedItemIds: [, 'ashen_knight_helm'] }).ok);
check('plan null', !planSetBonus(null).ok);
check('plan extra key', !planSetBonus({ classId: 'warrior', equippedItemIds: [], bonus: 999 }).ok);

// 검증 반례
const badSet = clone(SETS[0]); badSet.pieces = badSet.pieces.slice(0, 3);
check('3 pieces 거부', !validateSet(badSet).ok);
const dupSlot = clone(SETS[0]); dupSlot.pieces[3] = clone(dupSlot.pieces[0]);
check('slot duplicate 거부', !validateSet(dupSlot).ok);
const huge = clone(SETS[0]); huge.bonus4 = { atk: 1e250 };
check('huge bonus 거부', !validateSet(huge).ok);
const nanStat = clone(SETS[0]); nanStat.pieces[0].stats = { def: NaN };
check('NaN stat 거부', !validateSet(nanStat).ok);
const engTooltip = clone(SETS[0]); engTooltip.pieces[0].tooltip = 'A very strong helmet';
check('english tooltip 거부', !validateSet(engTooltip).ok);
const numName = clone(SETS[0]); numName.pieces[0].name = 123;
check('numeric name 거부', !validateSet(numName).ok);
const wrongSetId = clone(SETS[0]); wrongSetId.pieces[0].setId = 'abyss_sage';
check('piece setId mismatch 거부', !validateSet(wrongSetId).ok);
const badClass = clone(SETS[0]); badClass.classId = 'paladin';
check('paladin set 거부', !validateSet(badClass).ok);
check('empty catalog 거부', !validateCatalog([]).ok);
check('5 sets 거부', !validateCatalog(clone(SETS).slice(0, 5)).ok);
const dupCatalog = clone(SETS); dupCatalog[5] = clone(dupCatalog[0]);
check('duplicate set catalog 거부', !validateCatalog(dupCatalog).ok);
const missingClass = clone(SETS); missingClass[1].classId = 'all';
check('class coverage 누락 거부', !validateCatalog(missingClass).ok);

// 던지는 getter 미실행
let getterRan = false;
const evil = { classId: 'warrior' };
Object.defineProperty(evil, 'equippedItemIds', { enumerable: true, get() { getterRan = true; throw new Error('boom'); } });
check('throwing getter 거부', !planSetBonus(evil).ok && getterRan === false);
const evilSet = clone(SETS[0]);
Object.defineProperty(evilSet, 'bonus2', { enumerable: true, get() { getterRan = true; throw new Error('boom'); } });
check('set throwing getter 거부', !validateSet(evilSet).ok && getterRan === false);

console.log(`XX5 QA: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
