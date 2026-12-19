// FF1 QA for town_props_standard. Run: node medieval-guild/qa/test_town_props_standard.js
// Prints pass/fail counts; exits 1 on any failure.
// All registry numbers are test hypotheses; actual rendering is unverified.

import {
  MATERIAL_CODES,
  TOWN_PROP_IDS,
  TOWN_PROPS_STANDARD_META,
  isRegisteredMaterialCode,
  validateTownProp,
  validateTownPropRegistry,
  listTownProps,
  getTownProp,
  getTownPropsByCategory,
} from '../src/town_props_standard.js';

let pass = 0;
let fail = 0;
const failures = [];

function check(name, condition) {
  if (condition) {
    pass += 1;
  } else {
    fail += 1;
    failures.push(name);
    console.log(`FAIL: ${name}`);
  }
}

function checkThrows(name, fn) {
  let threw = false;
  try {
    fn();
  } catch {
    threw = true;
  }
  check(name, threw);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function expectInvalid(name, def) {
  const result = validateTownProp(def);
  check(name, result.ok === false && Array.isArray(result.errors) && result.errors.length > 0);
}

// --- meta / disclaimers -----------------------------------------------------
check('meta: numbers flagged as test hypotheses', TOWN_PROPS_STANDARD_META.numbersAreTestHypotheses === true);
check('meta: render explicitly unverified', TOWN_PROPS_STANDARD_META.renderVerified === false);
check('meta: unit is meter', TOWN_PROPS_STANDARD_META.unit === 'meter');

// --- material codes (EE2 string references only) ----------------------------
const expectedCodes = [
  'STEEL_BLADE', 'WET_COBBLE', 'ANCIENT_STONE', 'PINE_WOOD',
  'DARK_IRON', 'GOLD_TRIM', 'RUNE_GLOW', 'LEATHER_WORN',
];
check(
  'material codes match EE2 list exactly',
  JSON.stringify(MATERIAL_CODES) === JSON.stringify(expectedCodes),
);
check('isRegisteredMaterialCode: known code', isRegisteredMaterialCode('PINE_WOOD') === true);
check('isRegisteredMaterialCode: unknown code', isRegisteredMaterialCode('PLASTIC') === false);
check('isRegisteredMaterialCode: lowercase rejected', isRegisteredMaterialCode('pine_wood') === false);
check('isRegisteredMaterialCode: __proto__ rejected', isRegisteredMaterialCode('__proto__') === false);
check('isRegisteredMaterialCode: non-string rejected', isRegisteredMaterialCode(42) === false);

// --- registry contents ------------------------------------------------------
const expectedIds = [
  'rock', 'pine_tree', 'ancient_tree', 'fence', 'stone_path',
  'campfire', 'tent_stall', 'barrel', 'cart',
];
check('prop ids match expected 9', JSON.stringify(TOWN_PROP_IDS) === JSON.stringify(expectedIds));

const all = listTownProps();
check('listTownProps returns 9 props', all.length === 9);
check('ids are unique', new Set(all.map((p) => p.id)).size === 9);
check('natural props = 5', getTownPropsByCategory('natural').length === 5);
check('life props = 4', getTownPropsByCategory('life').length === 4);
check(
  'natural ids are rock/pine/ancient/fence/path',
  JSON.stringify(getTownPropsByCategory('natural').map((p) => p.id)) ===
    JSON.stringify(['rock', 'pine_tree', 'ancient_tree', 'fence', 'stone_path']),
);
check(
  'life ids are campfire/stall/barrel/cart',
  JSON.stringify(getTownPropsByCategory('life').map((p) => p.id)) ===
    JSON.stringify(['campfire', 'tent_stall', 'barrel', 'cart']),
);

const registryResult = validateTownPropRegistry(clone(all));
check('built-in registry validates', registryResult.ok === true);
for (const p of all) {
  check(`${p.id}: validates`, validateTownProp(clone(p)).ok === true);
  check(`${p.id}: floor origin y=0, x/z centred`, p.origin.y === 0 && p.origin.x === 0 && p.origin.z === 0);
  check(
    `${p.id}: standard scale is 1/1/1`,
    p.standardScale.x === 1 && p.standardScale.y === 1 && p.standardScale.z === 1,
  );
  check(
    `${p.id}: material codes all registered`,
    p.materialCodes.length > 0 && p.materialCodes.every((c) => isRegisteredMaterialCode(c)),
  );
  check(
    `${p.id}: hitbox sits on floor, positive extents`,
    p.hitbox.min.y >= 0 &&
      p.hitbox.max.x > p.hitbox.min.x &&
      p.hitbox.max.y > p.hitbox.min.y &&
      p.hitbox.max.z > p.hitbox.min.z,
  );
  check(
    `${p.id}: LOD distances increase, budgets decrease`,
    p.lod.near.maxDistanceM < p.lod.mid.maxDistanceM &&
      p.lod.mid.maxDistanceM < p.lod.far.maxDistanceM &&
      p.lod.near.polygonBudget > p.lod.mid.polygonBudget &&
      p.lod.mid.polygonBudget > p.lod.far.polygonBudget,
  );
}

// No PBR values copied: registry must carry codes, not material parameters.
const serialized = JSON.stringify(all).toLowerCase();
for (const pbrKey of ['roughness', 'metalness', 'basecolor', 'emissive', 'normalmap']) {
  check(`no PBR value copied: ${pbrKey} absent`, !serialized.includes(pbrKey));
}

// --- accessors: frozen deep copies, fail-closed -----------------------------
const barrel = getTownProp('barrel');
check('getTownProp returns the prop', barrel.id === 'barrel' && barrel.category === 'life');
check('returned prop is frozen', Object.isFrozen(barrel) && Object.isFrozen(barrel.hitbox) && Object.isFrozen(barrel.hitbox.min));
check('returned list is frozen', Object.isFrozen(all) && Object.isFrozen(all[0].materialCodes));
checkThrows('mutating frozen copy throws (strict mode)', () => {
  barrel.dimensionsM.height = 99;
});
check('registry unaffected by mutation attempt', getTownProp('barrel').dimensionsM.height === 0.95);
check('two gets are independent copies', getTownProp('cart') !== getTownProp('cart'));

checkThrows('unknown id throws', () => getTownProp('dragon'));
checkThrows('__proto__ id throws', () => getTownProp('__proto__'));
checkThrows('constructor id throws', () => getTownProp('constructor'));
checkThrows('non-string id throws', () => getTownProp(7));
checkThrows('empty id throws', () => getTownProp(''));
checkThrows('unknown category throws', () => getTownPropsByCategory('magic'));
checkThrows('__proto__ category throws', () => getTownPropsByCategory('__proto__'));

// --- counterexamples: origin / scale ---------------------------------------
const base = () => clone(getTownProp('rock'));

let bad = base(); bad.origin.y = 0.01;
expectInvalid('counterexample: origin.y != 0 (above floor) rejected', bad);
bad = base(); bad.origin.y = -0.1;
expectInvalid('counterexample: origin.y != 0 (below floor) rejected', bad);
bad = base(); bad.origin.x = 0.5;
expectInvalid('counterexample: origin.x != 0 rejected', bad);
bad = base(); bad.standardScale.y = 2;
expectInvalid('counterexample: standardScale != 1 rejected', bad);
bad = base(); bad.placementScale = { min: 1.2, max: 0.8 };
expectInvalid('counterexample: placementScale inverted rejected', bad);
bad = base(); bad.placementScale = { min: 1.1, max: 1.3 };
expectInvalid('counterexample: placementScale not containing 1 rejected', bad);
bad = base(); bad.placementScale = { min: 0, max: 1.2 };
expectInvalid('counterexample: placementScale min=0 rejected', bad);

// --- counterexamples: hitbox ------------------------------------------------
bad = base(); bad.hitbox.min.y = -0.2;
expectInvalid('counterexample: hitbox below floor (negative min.y) rejected', bad);
bad = base(); bad.hitbox.max.y = -0.5;
expectInvalid('counterexample: hitbox negative height rejected', bad);
bad = base(); bad.hitbox.min.x = 0.6; bad.hitbox.max.x = -0.6;
expectInvalid('counterexample: hitbox x inverted rejected', bad);
bad = base(); bad.hitbox.min.z = 0.5; bad.hitbox.max.z = 0.5;
expectInvalid('counterexample: hitbox zero z extent rejected', bad);
bad = base(); bad.hitbox.max.x = 5;
expectInvalid('counterexample: hitbox wider than dimensions rejected', bad);
bad = base(); bad.hitbox.max.y = 5;
expectInvalid('counterexample: hitbox taller than dimensions rejected', bad);
bad = base(); bad.hitbox.kind = 'ghost';
expectInvalid('counterexample: unknown hitbox kind rejected', bad);
// Origin-relative bounds: extent alone must not pass an offset hitbox.
// Rock is width 1.2 / depth 1.0 around origin (0,0), so the footprint is
// x in [-0.6, 0.6], z in [-0.5, 0.5]. Each case below has a legal extent.
bad = base(); bad.hitbox.min.x = 3; bad.hitbox.max.x = 3.5;
expectInvalid('counterexample (DOT): rock width 1.2 hitbox x=3..3.5 outside right bound rejected', bad);
bad = base(); bad.hitbox.min.x = -3.5; bad.hitbox.max.x = -3;
expectInvalid('counterexample: narrow hitbox x=-3.5..-3 outside left bound rejected', bad);
bad = base(); bad.hitbox.min.x = 0.5; bad.hitbox.max.x = 0.7;
expectInvalid('counterexample: hitbox crossing right bound (x max 0.7 > 0.6) rejected', bad);
bad = base(); bad.hitbox.min.x = -0.7; bad.hitbox.max.x = -0.5;
expectInvalid('counterexample: hitbox crossing left bound (x min -0.7 < -0.6) rejected', bad);
bad = base(); bad.hitbox.min.z = 3; bad.hitbox.max.z = 3.4;
expectInvalid('counterexample: narrow hitbox z=3..3.4 outside front bound rejected', bad);
bad = base(); bad.hitbox.min.z = -3.4; bad.hitbox.max.z = -3;
expectInvalid('counterexample: narrow hitbox z=-3.4..-3 outside back bound rejected', bad);
bad = base(); bad.hitbox.min.z = 0.4; bad.hitbox.max.z = 0.6;
expectInvalid('counterexample: hitbox crossing front bound (z max 0.6 > 0.5) rejected', bad);
bad = base(); bad.hitbox.min.z = -0.6; bad.hitbox.max.z = -0.4;
expectInvalid('counterexample: hitbox crossing back bound (z min -0.6 < -0.5) rejected', bad);
// Bounds are inclusive and centring is not required: a narrow hitbox
// offset inside the footprint, touching the bounds, still passes.
const offsetInside = base();
offsetInside.hitbox.min.x = 0.1; offsetInside.hitbox.max.x = 0.6;
offsetInside.hitbox.min.z = -0.5; offsetInside.hitbox.max.z = -0.1;
check('hitbox offset inside footprint touching bounds passes', validateTownProp(offsetInside).ok === true);

// --- counterexamples: LOD ---------------------------------------------------
bad = base(); bad.lod.near.polygonBudget = 100; bad.lod.far.polygonBudget = 900;
expectInvalid('counterexample: LOD budget inverted (near<far) rejected', bad);
bad = base(); bad.lod.mid.polygonBudget = bad.lod.near.polygonBudget;
expectInvalid('counterexample: LOD budget near==mid rejected', bad);
bad = base(); bad.lod.far.maxDistanceM = 10;
expectInvalid('counterexample: LOD distance inverted rejected', bad);
bad = base(); bad.lod.mid.maxDistanceM = bad.lod.near.maxDistanceM;
expectInvalid('counterexample: LOD distance near==mid rejected', bad);
bad = base(); bad.lod.near.polygonBudget = 0;
expectInvalid('counterexample: LOD zero budget rejected', bad);
bad = base(); bad.lod.near.polygonBudget = 12.5;
expectInvalid('counterexample: LOD non-integer budget rejected', bad);
bad = base(); bad.lod.far.maxDistanceM = -5;
expectInvalid('counterexample: LOD negative distance rejected', bad);

// --- counterexamples: material codes ---------------------------------------
bad = base(); bad.materialCodes = ['PLASTIC'];
expectInvalid('counterexample: unregistered material code rejected', bad);
bad = base(); bad.materialCodes = ['ANCIENT_STONE', 'UNOBTAINIUM'];
expectInvalid('counterexample: one unregistered code among valid rejected', bad);
bad = base(); bad.materialCodes = [];
expectInvalid('counterexample: empty materialCodes rejected', bad);
bad = base(); bad.materialCodes = ['ANCIENT_STONE', 'ANCIENT_STONE'];
expectInvalid('counterexample: duplicate material code rejected', bad);
bad = base(); bad.materialCodes = 'ANCIENT_STONE';
expectInvalid('counterexample: materialCodes not an array rejected', bad);

// --- counterexamples: schema / pollution -----------------------------------
bad = base(); bad.id = 'Rock!';
expectInvalid('counterexample: malformed id rejected', bad);
bad = base(); bad.category = 'magic';
expectInvalid('counterexample: unknown category rejected', bad);
bad = base(); bad.label = '   ';
expectInvalid('counterexample: blank label rejected', bad);
bad = base(); bad.dimensionsM.height = -1;
expectInvalid('counterexample: negative dimension rejected', bad);
bad = base(); bad.dimensionsM.width = Number.NaN;
expectInvalid('counterexample: NaN dimension rejected', bad);
bad = base(); bad.dimensionsM.depth = Infinity;
expectInvalid('counterexample: Infinity dimension rejected', bad);
bad = base(); bad.dimensionsM.height = 999;
expectInvalid('counterexample: out-of-range dimension rejected (no clamp)', bad);
bad = base(); bad.extraField = true;
expectInvalid('counterexample: unknown extra key rejected', bad);
bad = base(); delete bad.lod;
expectInvalid('counterexample: missing key rejected', bad);
bad = { ...base(), ...JSON.parse('{"__proto__":{"polluted":true}}') };
expectInvalid('counterexample: __proto__ key rejected', bad);
check('prototype not polluted', {}.polluted === undefined);
bad = base(); bad.hitbox = { ...bad.hitbox, ...JSON.parse('{"constructor":{"polluted":true}}') };
expectInvalid('counterexample: nested constructor key rejected', bad);
expectInvalid('counterexample: null def rejected', null);
expectInvalid('counterexample: array def rejected', []);
expectInvalid('counterexample: string def rejected', 'rock');
const cyclic = base(); cyclic.self = cyclic;
expectInvalid('counterexample: cyclic def rejected', cyclic);

// --- counterexamples: registry validator / duplicate id ---------------------
const dupRegistry = clone(all);
dupRegistry.push(clone(getTownProp('barrel')));
const dupResult = validateTownPropRegistry(dupRegistry);
check(
  'counterexample: duplicate id in registry rejected',
  dupResult.ok === false && dupResult.errors.some((e) => e.includes('duplicate_id:barrel')),
);
const dupRenamed = clone(all);
dupRenamed[1].id = dupRenamed[0].id;
check('counterexample: duplicate id via rename rejected', validateTownPropRegistry(dupRenamed).ok === false);
check('registry validator: non-array rejected', validateTownPropRegistry('nope').ok === false);
check('registry validator: empty array rejected', validateTownPropRegistry([]).ok === false);
const oneBad = clone(all); oneBad[3].origin.y = 1;
check('registry validator: one bad prop fails whole registry', validateTownPropRegistry(oneBad).ok === false);
check(
  'registry validator: valid subset passes',
  validateTownPropRegistry(clone(getTownPropsByCategory('life'))).ok === true,
);

// Valid custom prop (new id, registered codes) passes and returns frozen copy.
const custom = base();
custom.id = 'mossy_rock';
custom.materialCodes = ['ANCIENT_STONE', 'RUNE_GLOW'];
const customResult = validateTownProp(custom);
check('valid custom prop passes', customResult.ok === true);
check('validated value is frozen copy', Object.isFrozen(customResult.value) && customResult.value !== custom);

// --- summary ----------------------------------------------------------------
console.log(`\nFF1 town_props_standard QA: ${pass} passed, ${fail} failed, ${pass + fail} total`);
if (fail > 0) {
  console.log(`Failures: ${failures.join('; ')}`);
  process.exit(1);
}
