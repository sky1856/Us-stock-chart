// ZZ7 QA: node medieval-guild/qa/test_set_items_zz7.js
import {
  SETS, validateSet, validateCatalog, getSet, listSets, planSetBonuses,
} from '../src/rpg/set_items_zz7.js';

let pass = 0; let failCount = 0;
function check(name, cond) {
  if (cond) { pass++; } else { failCount++; console.log('FAIL', name); }
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// 카탈로그 기본
check('catalog ok', validateCatalog().ok === true);
check('8 sets', SETS.length === 8);
check('32 pieces', validateCatalog().pieceCount === 32);
for (const c of ['warrior', 'ranger', 'mage', 'paladin']) {
  check(`2 sets ${c}`, listSets({ classId: c }).sets.length === 2);
}
check('current 6', listSets({ availability: 'current' }).sets.length === 6);
check('future 2 paladin', listSets({ availability: 'future' }).sets.length === 2);
check('getSet', getSet('iron_oath').classId === 'warrior');
check('getSet constructor null', getSet('constructor') === null);
check('getSet numeric null', getSet(42) === null);
check('listSets archer rejected', listSets({ classId: 'archer' }).ok === false);
check('listSets bad availability', listSets({ availability: 'open' }).ok === false);
for (const s of SETS) check(`validate ${s.id}`, validateSet(s).ok === true);

// 착용 계획: 2/3/4피스, 2+2 혼합
const iron = getSet('iron_oath').pieces.map((p) => p.id);
const crimson = getSet('crimson_warlord').pieces.map((p) => p.id);
let plan = planSetBonuses({ classId: 'warrior', equippedPieceIds: iron.slice(0, 1) });
check('1pc no bonus', plan.ok && plan.activeBonuses.length === 0);
plan = planSetBonuses({ classId: 'warrior', equippedPieceIds: iron.slice(0, 2) });
check('2pc bonus', plan.ok && plan.activeBonuses.length === 1 && plan.aggregated.flat.defense === 60);
plan = planSetBonuses({ classId: 'warrior', equippedPieceIds: iron.slice(0, 3) });
check('3pc only 2pc tier', plan.ok && plan.activeBonuses.length === 1);
plan = planSetBonuses({ classId: 'warrior', equippedPieceIds: iron });
check('4pc both tiers', plan.ok && plan.activeBonuses.length === 2 && plan.aggregated.pct.defense === 12);
check('4pc trigger', plan.triggers.length === 1 && plan.triggers[0].trigger === 'on_block');
plan = planSetBonuses({ classId: 'warrior', equippedPieceIds: [...iron.slice(0, 2), ...crimson.slice(0, 2)] });
check('2+2 mixed', plan.ok && plan.activeBonuses.length === 2 && plan.aggregated.pct.attack === 8);
plan = planSetBonuses({ classId: 'ranger', equippedPieceIds: getSet('wind_hunter').pieces.map((p) => p.id) });
check('ranger 4pc', plan.ok && plan.aggregated.pct.crit_chance === 12);
plan = planSetBonuses({ classId: 'mage', equippedPieceIds: [] });
check('empty equip ok', plan.ok && plan.activeBonuses.length === 0);

// 착용 거부 반례
check('paladin future class rejected', planSetBonuses({ classId: 'paladin', equippedPieceIds: getSet('dawn_judgment').pieces.map((p) => p.id) }).ok === false);
check('future set on warrior rejected', planSetBonuses({ classId: 'warrior', equippedPieceIds: ['dawn_judgment_helm'] }).ok === false);
check('archer alias rejected', planSetBonuses({ classId: 'archer', equippedPieceIds: [] }).ok === false);
check('class mismatch rejected', planSetBonuses({ classId: 'mage', equippedPieceIds: [iron[0]] }).ok === false);
check('unknown piece rejected', planSetBonuses({ classId: 'warrior', equippedPieceIds: ['iron_oath_weapon'] }).ok === false);
check('duplicate piece rejected', planSetBonuses({ classId: 'warrior', equippedPieceIds: [iron[0], iron[0]] }).ok === false);
check('over 4 equipped rejected', planSetBonuses({ classId: 'warrior', equippedPieceIds: [...iron, crimson[0]] }).ok === false);
check('constructor piece rejected', planSetBonuses({ classId: 'warrior', equippedPieceIds: ['constructor'] }).ok === false);
check('numeric piece rejected', planSetBonuses({ classId: 'warrior', equippedPieceIds: [7] }).ok === false);

// 검증 반례 (복제본 변형)
function mutated(fn) { const c = clone(SETS); fn(c); return validateCatalog(c).ok === false; }
check('duplicate set id', mutated((c) => { c[1].id = c[0].id; }));
check('missing set', mutated((c) => { c.pop(); }));
check('extra class imbalance', mutated((c) => { c[7].classId = 'warrior'; c[7].availability = 'current'; }));
check('paladin marked current', mutated((c) => { c[6].availability = 'current'; }));
check('unregistered class', mutated((c) => { c[0].classId = 'archer'; }));
check('numeric name', mutated((c) => { c[0].nameKo = 123; }));
check('english name', mutated((c) => { c[0].nameKo = 'Iron Oath'; }));
check('duplicate slot', mutated((c) => { c[0].pieces[1].slot = 'helm'; }));
check('unregistered slot', mutated((c) => { c[0].pieces[0].slot = 'weapon'; }));
check('huge piece stat 1e250', mutated((c) => { c[0].pieces[0].stats.defense = 1e250; }));
check('MAX_VALUE stat', mutated((c) => { c[0].pieces[0].stats.defense = Number.MAX_VALUE; }));
check('unregistered stat', mutated((c) => { c[0].pieces[0].stats.luck = 5; }));
check('constructor stat', mutated((c) => { c[0].pieces[0].stats = { constructor: 5 }; }));
check('item level huge', mutated((c) => { c[0].pieces[0].itemLevel = 9999; }));
check('bonus tier 3', mutated((c) => { c[0].bonuses[0].pieces = 3; }));
check('pct over cap', mutated((c) => { c[0].bonuses[1].effects[0].value = 99; }));
check('unregistered trigger', mutated((c) => { c[0].bonuses[1].effects[1].trigger = 'on_death'; }));
check('trigger chance over cap', mutated((c) => { c[0].bonuses[1].effects[1].chancePct = 100; }));
check('trigger cooldown zero', mutated((c) => { c[0].bonuses[1].effects[1].cooldownSec = 0; }));
check('piece id prefix mismatch', mutated((c) => { c[0].pieces[0].id = 'other_helm'; }));

// sparse / getter 미실행
const sparse = clone(SETS); delete sparse[0].pieces[1];
check('sparse pieces rejected', validateCatalog(sparse).ok === false);
let getterCalls = 0;
const evil = clone(SETS[0]);
Object.defineProperty(evil, 'nameKo', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
check('throwing getter rejected', validateSet(evil).ok === false && getterCalls === 0);
const evilReq = { classId: 'warrior' };
Object.defineProperty(evilReq, 'equippedPieceIds', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
check('request getter not executed', planSetBonuses(evilReq).ok === false && getterCalls === 0);
const sparseReq = { classId: 'warrior', equippedPieceIds: [iron[0], , iron[1]] };
check('sparse equipped rejected', planSetBonuses(sparseReq).ok === false);

console.log(`ZZ7 QA ${pass} pass, ${failCount} fail`);
if (failCount > 0) process.exit(1);
