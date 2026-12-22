// EE2 QA — material_code_registry
// Run: node medieval-guild/qa/test_material_code_registry.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BASE_ENGINE_VERSION,
  BASE_REGISTRY,
  MATERIAL_CODES,
  MATERIAL_PROPERTY_NAMES,
  MATERIAL_PROPERTY_RANGES,
  clampMaterialProperties,
  compareEngineVersions,
  createMaterialRegistry,
  getMaterial,
  hasMaterial,
  isMaterialCodeFormat,
  isValidEngineVersion,
  listMaterialCodes,
  resolveMaterial,
  resolveMaterialWithOverrides,
  validateMaterialProperties,
  withEngineOverrides,
} from '../src/material_code_registry.js';

let pass = 0;
let failCount = 0;
function check(name, fn) {
  try {
    fn();
    pass += 1;
  } catch (err) {
    failCount += 1;
    console.error(`FAIL ${name}: ${err.message}`);
  }
}

const EXPECTED_CODES = [
  'STEEL_BLADE', 'WET_COBBLE', 'ANCIENT_STONE', 'PINE_WOOD',
  'DARK_IRON', 'GOLD_TRIM', 'RUNE_GLOW', 'LEATHER_WORN',
];
const FULL = { roughness: 0.5, metalness: 0.5, wetMask: 0.5, aoStrength: 0.5, rimPower: 2 };

// --- standard codes & base properties -------------------------------------
check('exactly the 8 standard codes in order', () => {
  assert.deepEqual([...MATERIAL_CODES], EXPECTED_CODES);
  assert.deepEqual([...listMaterialCodes().codes], EXPECTED_CODES);
});
check('every code resolves with exactly the 5 PBR properties in range', () => {
  for (const code of EXPECTED_CODES) {
    const r = getMaterial(code);
    assert.equal(r.ok, true, code);
    assert.equal(r.code, code);
    assert.equal(r.engineVersion, BASE_ENGINE_VERSION);
    assert.deepEqual(Object.keys(r.properties), [...MATERIAL_PROPERTY_NAMES]);
    for (const name of MATERIAL_PROPERTY_NAMES) {
      const [min, max] = MATERIAL_PROPERTY_RANGES[name];
      assert.ok(Number.isFinite(r.properties[name]));
      assert.ok(r.properties[name] >= min && r.properties[name] <= max, `${code}.${name}`);
    }
  }
});
check('spot values: wet cobble is wet, gold is metal, rune rim is strongest', () => {
  assert.ok(getMaterial('WET_COBBLE').properties.wetMask >= 0.9);
  assert.equal(getMaterial('GOLD_TRIM').properties.metalness, 1);
  const rims = EXPECTED_CODES.map((c) => getMaterial(c).properties.rimPower);
  assert.equal(Math.max(...rims), getMaterial('RUNE_GLOW').properties.rimPower);
  assert.equal(getMaterial('PINE_WOOD').properties.metalness, 0);
});
check('deterministic: repeated resolution is deep-equal', () => {
  assert.deepEqual(getMaterial('DARK_IRON'), getMaterial('DARK_IRON'));
  assert.deepEqual(createMaterialRegistry(), createMaterialRegistry());
});

// --- fail-closed code lookup ----------------------------------------------
for (const bad of ['steel_blade', ' STEEL_BLADE', 'STEEL_BLADE ', '', 'STEEL', '__proto__',
  'constructor', 'toString', 'hasOwnProperty', null, undefined, 42, true, {}, [],
  Symbol('x'), 10n]) {
  check(`unknown/polluted code rejected: ${String(bad)}`, () => {
    const r = getMaterial(bad);
    assert.equal(r.ok, false);
    assert.equal(r.error, 'unknown_material_code');
    assert.equal(hasMaterial(BASE_REGISTRY, bad), false);
  });
}
check('code format helper', () => {
  assert.equal(isMaterialCodeFormat('STEEL_BLADE'), true);
  assert.equal(isMaterialCodeFormat('AB'), false);
  assert.equal(isMaterialCodeFormat('1ABC'), false);
  assert.equal(isMaterialCodeFormat('A'.repeat(65)), false);
  assert.equal(isMaterialCodeFormat(null), false);
});

// --- engine version handling ----------------------------------------------
check('engine version validation & comparison', () => {
  assert.equal(isValidEngineVersion('4.2.0'), true);
  for (const bad of ['4.2', 'v4.2.0', '04.2.0', '4.2.0-beta', '', null, 4.2, {}]) {
    assert.equal(isValidEngineVersion(bad), false, String(bad));
  }
  assert.equal(compareEngineVersions('4.2.0', '4.10.0'), -1);
  assert.equal(compareEngineVersions('5.0.0', '4.9.9'), 1);
  assert.equal(compareEngineVersions('1.0.0', '1.0.0'), 0);
  assert.equal(compareEngineVersions('x', '1.0.0'), null);
});
check('downgrade below base rejected; bad version rejected', () => {
  assert.equal(createMaterialRegistry({ engineVersion: '0.9.9' }).error, 'engine_version_below_base');
  assert.equal(createMaterialRegistry({ engineVersion: 'next' }).error, 'invalid_engine_version');
  assert.equal(createMaterialRegistry({ engineVersion: 2 }).ok, false);
});

// --- override hook ---------------------------------------------------------
check('partial override changes only named properties', () => {
  const r = resolveMaterialWithOverrides('STEEL_BLADE', {
    engineVersion: '4.2.0',
    overrides: { STEEL_BLADE: { roughness: 0.25 } },
  });
  assert.equal(r.ok, true);
  assert.equal(r.engineVersion, '4.2.0');
  assert.equal(r.properties.roughness, 0.25);
  assert.equal(r.properties.metalness, getMaterial('STEEL_BLADE').properties.metalness);
});
check('override does not pollute base registry or earlier registries', () => {
  const before = getMaterial('STEEL_BLADE').properties.roughness;
  const created = createMaterialRegistry({
    engineVersion: '4.2.0',
    overrides: { STEEL_BLADE: { roughness: 0.01, metalness: 0.01 } },
  });
  assert.equal(created.ok, true);
  assert.equal(getMaterial('STEEL_BLADE').properties.roughness, before);
  assert.equal(BASE_REGISTRY.materials.STEEL_BLADE.roughness, before);
  const layered = withEngineOverrides(created.registry, {
    engineVersion: '4.3.0',
    overrides: { STEEL_BLADE: { roughness: 0.99 } },
  });
  assert.equal(layered.ok, true);
  assert.equal(resolveMaterial(created.registry, 'STEEL_BLADE').properties.roughness, 0.01);
  assert.equal(resolveMaterial(layered.registry, 'STEEL_BLADE').properties.roughness, 0.99);
  assert.equal(getMaterial('STEEL_BLADE').properties.roughness, before);
});
check('returned objects and registries are frozen; mutation attempts do not stick', () => {
  const r = getMaterial('GOLD_TRIM');
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.properties));
  assert.throws(() => { r.properties.metalness = 0; }, TypeError);
  const created = createMaterialRegistry({ engineVersion: '2.0.0' });
  assert.ok(Object.isFrozen(created.registry));
  assert.ok(Object.isFrozen(created.registry.materials));
  assert.ok(Object.isFrozen(created.registry.materials.GOLD_TRIM));
  assert.throws(() => { created.registry.materials.GOLD_TRIM.metalness = 0; }, TypeError);
  assert.equal(getMaterial('GOLD_TRIM').properties.metalness, 1);
});
check('mutating the override input after creation does not affect the registry', () => {
  const overrides = { PINE_WOOD: { roughness: 0.11 } };
  const created = createMaterialRegistry({ engineVersion: '2.0.0', overrides });
  overrides.PINE_WOOD.roughness = 0.99;
  overrides.DARK_IRON = { roughness: 0.99 };
  assert.equal(resolveMaterial(created.registry, 'PINE_WOOD').properties.roughness, 0.11);
  assert.equal(
    resolveMaterial(created.registry, 'DARK_IRON').properties.roughness,
    getMaterial('DARK_IRON').properties.roughness,
  );
});
check('new code via upgrade requires all five properties', () => {
  const okNew = createMaterialRegistry({
    engineVersion: '2.0.0',
    overrides: { SALT_CRYSTAL: { ...FULL } },
  });
  assert.equal(okNew.ok, true);
  assert.equal(hasMaterial(okNew.registry, 'SALT_CRYSTAL'), true);
  assert.equal(hasMaterial(BASE_REGISTRY, 'SALT_CRYSTAL'), false);
  const partial = createMaterialRegistry({
    engineVersion: '2.0.0',
    overrides: { SALT_CRYSTAL: { roughness: 0.5 } },
  });
  assert.equal(partial.ok, false);
  assert.equal(partial.error, 'invalid_overrides');
});
check('new codes list deterministically regardless of override key order', () => {
  const a = createMaterialRegistry({
    engineVersion: '2.0.0',
    overrides: { ZINC_PLATE: { ...FULL }, ASH_CLOTH: { ...FULL } },
  });
  const b = createMaterialRegistry({
    engineVersion: '2.0.0',
    overrides: { ASH_CLOTH: { ...FULL }, ZINC_PLATE: { ...FULL } },
  });
  assert.deepEqual(listMaterialCodes(a.registry).codes, listMaterialCodes(b.registry).codes);
  assert.deepEqual([...listMaterialCodes(a.registry).codes].slice(-2), ['ASH_CLOTH', 'ZINC_PLATE']);
});
check('idempotent: same upgrade applied twice gives same values', () => {
  const opts = { engineVersion: '2.0.0', overrides: { WET_COBBLE: { wetMask: 0.8 } } };
  const once = createMaterialRegistry(opts);
  const twice = withEngineOverrides(once.registry, opts);
  assert.equal(twice.ok, true);
  assert.deepEqual(
    resolveMaterial(twice.registry, 'WET_COBBLE'),
    resolveMaterial(once.registry, 'WET_COBBLE'),
  );
});
check('layered upgrade must not downgrade engine version', () => {
  const created = createMaterialRegistry({ engineVersion: '4.2.0' });
  const down = withEngineOverrides(created.registry, { engineVersion: '4.1.9', overrides: {} });
  assert.equal(down.ok, false);
  assert.equal(down.error, 'engine_version_downgrade');
  assert.equal(withEngineOverrides(created.registry, { overrides: {} }).ok, false);
});

// --- reject policy: out-of-range / polluted overrides ----------------------
const BAD_OVERRIDES = [
  ['roughness above 1', { STEEL_BLADE: { roughness: 1.01 } }],
  ['roughness below 0', { STEEL_BLADE: { roughness: -0.01 } }],
  ['rimPower above 8', { RUNE_GLOW: { rimPower: 8.01 } }],
  ['NaN', { STEEL_BLADE: { roughness: NaN } }],
  ['Infinity', { STEEL_BLADE: { roughness: Infinity } }],
  ['numeric string', { STEEL_BLADE: { roughness: '0.5' } }],
  ['boolean', { STEEL_BLADE: { metalness: true } }],
  ['boxed number', { STEEL_BLADE: { metalness: new Number(0.5) } }],
  ['unknown property', { STEEL_BLADE: { emissive: 1 } }],
  ['empty partial override', { STEEL_BLADE: {} }],
  ['lowercase code', { steel_blade: { roughness: 0.5 } }],
  ['array override bag', { STEEL_BLADE: [0.5] }],
  ['null override bag', { STEEL_BLADE: null }],
];
for (const [name, overrides] of BAD_OVERRIDES) {
  check(`override rejected: ${name}`, () => {
    const r = createMaterialRegistry({ engineVersion: '2.0.0', overrides });
    assert.equal(r.ok, false);
    assert.equal(r.error, 'invalid_overrides');
    assert.ok(r.details.length > 0);
  });
}
check('boundary values accepted exactly (0, 1, rimPower 8)', () => {
  const r = createMaterialRegistry({
    engineVersion: '2.0.0',
    overrides: { STEEL_BLADE: { roughness: 0, metalness: 1, rimPower: 8 } },
  });
  assert.equal(r.ok, true);
  const p = resolveMaterial(r.registry, 'STEEL_BLADE').properties;
  assert.deepEqual([p.roughness, p.metalness, p.rimPower], [0, 1, 8]);
});
check('-0 is normalized to 0', () => {
  const r = createMaterialRegistry({
    engineVersion: '2.0.0',
    overrides: { STEEL_BLADE: { wetMask: -0 } },
  });
  assert.ok(Object.is(resolveMaterial(r.registry, 'STEEL_BLADE').properties.wetMask, 0));
});
check('prototype pollution keys rejected and Object.prototype untouched', () => {
  const polluted = JSON.parse('{"__proto__":{"roughness":0.1},"STEEL_BLADE":{"roughness":0.2}}');
  const r = createMaterialRegistry({ engineVersion: '2.0.0', overrides: polluted });
  assert.equal(r.ok, false);
  assert.equal({}.roughness, undefined);
  const pollutedBag = JSON.parse('{"__proto__":{"x":1},"roughness":0.2}');
  assert.equal(
    createMaterialRegistry({ engineVersion: '2.0.0', overrides: { STEEL_BLADE: pollutedBag } }).ok,
    false,
  );
  assert.equal({}.x, undefined);
});
check('accessor properties are not invoked and are rejected', () => {
  let invoked = false;
  const bag = {};
  Object.defineProperty(bag, 'roughness', {
    enumerable: true,
    get() { invoked = true; return 0.5; },
  });
  const r = createMaterialRegistry({ engineVersion: '2.0.0', overrides: { STEEL_BLADE: bag } });
  assert.equal(r.ok, false);
  assert.equal(invoked, false);
});
check('throwing proxy / class instance / symbol-keyed input rejected without throwing', () => {
  const proxy = new Proxy({}, { ownKeys() { throw new Error('trap'); } });
  assert.equal(createMaterialRegistry({ engineVersion: '2.0.0', overrides: proxy }).ok, false);
  class Bag { constructor() { this.roughness = 0.5; } }
  assert.equal(
    createMaterialRegistry({ engineVersion: '2.0.0', overrides: { STEEL_BLADE: new Bag() } }).ok,
    false,
  );
  const sym = { roughness: 0.5, [Symbol('s')]: 1 };
  assert.equal(
    createMaterialRegistry({ engineVersion: '2.0.0', overrides: { STEEL_BLADE: sym } }).ok,
    false,
  );
});
check('polluted options rejected', () => {
  for (const bad of [null, [], 'x', 42, { engineVersion: '2.0.0', extra: 1 },
    { overrides: [] }, { overrides: null }]) {
    assert.equal(createMaterialRegistry(bad).ok, false, JSON.stringify(bad));
  }
});

// --- registry structural validation ----------------------------------------
check('fake/incomplete registries fail closed', () => {
  const good = createMaterialRegistry({ engineVersion: '2.0.0' }).registry;
  const missing = JSON.parse(JSON.stringify(good));
  delete missing.materials.GOLD_TRIM;
  assert.equal(resolveMaterial(missing, 'STEEL_BLADE').error, 'invalid_registry');
  const tampered = JSON.parse(JSON.stringify(good));
  tampered.materials.STEEL_BLADE.roughness = 99;
  assert.equal(resolveMaterial(tampered, 'STEEL_BLADE').ok, false);
  const extraField = { ...JSON.parse(JSON.stringify(good)), hacked: true };
  assert.equal(resolveMaterial(extraField, 'STEEL_BLADE').ok, false);
  for (const bad of [null, undefined, {}, [], 'registry', 42]) {
    assert.equal(resolveMaterial(bad, 'STEEL_BLADE').ok, false);
    assert.equal(hasMaterial(bad, 'STEEL_BLADE'), false);
  }
  for (const bad of [null, {}, [], 'registry', 42]) {
    assert.equal(listMaterialCodes(bad).ok, false);
  }
  // listMaterialCodes() with no argument is the documented base listing.
  assert.deepEqual([...listMaterialCodes(undefined).codes], EXPECTED_CODES);
});
check('JSON round-tripped registry still resolves (structural, not identity)', () => {
  const created = createMaterialRegistry({
    engineVersion: '2.0.0',
    overrides: { STEEL_BLADE: { roughness: 0.25 } },
  });
  const revived = JSON.parse(JSON.stringify(created.registry));
  assert.equal(resolveMaterial(revived, 'STEEL_BLADE').properties.roughness, 0.25);
});

// --- validate / explicit clamp policy --------------------------------------
check('validateMaterialProperties rejects out-of-range (no silent clamp)', () => {
  assert.equal(validateMaterialProperties({ ...FULL }).ok, true);
  assert.equal(validateMaterialProperties({ ...FULL, roughness: 2 }).ok, false);
  assert.equal(validateMaterialProperties({ roughness: 0.5 }).ok, false);
  assert.equal(validateMaterialProperties(null).ok, false);
});
check('clampMaterialProperties clamps only when explicitly called and reports fields', () => {
  const r = clampMaterialProperties({ ...FULL, roughness: 2, wetMask: -1, rimPower: 99 });
  assert.equal(r.ok, true);
  assert.deepEqual([...r.clamped], ['roughness', 'wetMask', 'rimPower']);
  assert.equal(r.properties.roughness, 1);
  assert.equal(r.properties.wetMask, 0);
  assert.equal(r.properties.rimPower, 8);
  const clean = clampMaterialProperties({ ...FULL });
  assert.deepEqual([...clean.clamped], []);
});
check('clamp still rejects non-finite / wrong-type / missing / unknown', () => {
  assert.equal(clampMaterialProperties({ ...FULL, roughness: NaN }).ok, false);
  assert.equal(clampMaterialProperties({ ...FULL, roughness: '1' }).ok, false);
  assert.equal(clampMaterialProperties({ roughness: 0.5 }).ok, false);
  assert.equal(clampMaterialProperties({ ...FULL, emissive: 1 }).ok, false);
  assert.equal(clampMaterialProperties(null).ok, false);
});

// --- source guard ------------------------------------------------------------
check('module source has no DOM / randomness / clock', () => {
  const src = readFileSync(new URL('../src/material_code_registry.js', import.meta.url), 'utf8');
  for (const banned of ['Math.random', 'document.', 'window.', 'Date.now', 'new Date',
    'localStorage', 'fetch(']) {
    assert.ok(!src.includes(banned), banned);
  }
});

console.log(`material_code_registry: ${pass} pass, ${failCount} fail`);
if (failCount > 0) process.exit(1);
