// III10 QA — act1_v49_full_bridge_contract (independent Node test).
// Run: node medieval-guild/qa/test_act1_v49_full_bridge_contract.js
import assert from 'node:assert/strict';
import {
  VERIFICATION_LEVELS,
  CANONICAL,
  REQUIRED_FLAGS,
  EXPECTED_MODULES,
  V49_PART_CONTRACTS,
  buildExpectedManifest,
  validateBridgeManifest,
  evaluateBridge,
  planBridgeGate,
} from '../src/rpg/act1_v49_full_bridge_contract.js';

let pass = 0;
let fail = 0;
function check(name, fn) {
  try {
    fn();
    pass += 1;
    console.log(`ok - ${name}`);
  } catch (err) {
    fail += 1;
    console.log(`FAIL - ${name}: ${err.message}`);
  }
}
const clone = (v) => JSON.parse(JSON.stringify(v));
const has = (result, prefix) => result.errors.some((e) => e.startsWith(prefix));

// --- Registry shape -------------------------------------------------
check('registry has III1~III9 exactly once', () => {
  assert.equal(EXPECTED_MODULES.length, 9);
  assert.deepEqual(
    EXPECTED_MODULES.map((m) => m.id),
    ['III1', 'III2', 'III3', 'III4', 'III5', 'III6', 'III7', 'III8', 'III9'],
  );
  assert.equal(new Set(EXPECTED_MODULES.map((m) => m.file)).size, 9);
});
check('registry exports are unique across modules', () => {
  const all = EXPECTED_MODULES.flatMap((m) => [...m.exports]);
  assert.equal(new Set(all).size, all.length);
  assert.ok(all.length >= 27);
});
check('v4.9 parts 1~5 contracted, part5 enchant/cinematic unverified', () => {
  assert.deepEqual(V49_PART_CONTRACTS.map((p) => p.part), [1, 2, 3, 4, 5]);
  assert.equal(V49_PART_CONTRACTS[4].role, 'enchant-ao-cinematic');
});
check('registry mapping follows III assignment files/categories/parts', () => {
  assert.deepEqual(
    EXPECTED_MODULES.map((m) => [m.id, m.file, m.category, m.part]),
    [
      ['III1', 'act1_shore_magic_presets_v49.js', 'shore-magic', 2],
      ['III2', 'act1_foot_ik_terrain_v49.js', 'foot-ik-terrain', 2],
      ['III3', 'act1_destructible_props_v49.js', 'destructible-props', 3],
      ['III4', 'act1_swept_projectiles_v49.js', 'swept-projectiles', 3],
      ['III5', 'act1_fog_of_war_zones_v49.js', 'fog-of-war', 4],
      ['III6', 'act1_combat_decals_presets_v49.js', 'combat-decals', 4],
      ['III7', 'act1_crowd_formations_v49.js', 'crowd-formations', 4],
      ['III8', 'act1_weapon_enchants_v49.js', 'weapon-enchants', 5],
      ['III9', 'act1_cinematic_cues_v49.js', 'cinematic-cues', 5],
    ],
  );
});
check('canonical boss/classes/tiers', () => {
  assert.equal(CANONICAL.bossId, 'blood_lord');
  assert.deepEqual([...CANONICAL.classes], ['warrior', 'mage', 'rogue', 'ranger']);
  assert.deepEqual([...CANONICAL.setTiers], [2, 3, 5]);
});

// --- Happy path ------------------------------------------------------
check('expected manifest validates', () => {
  const r = validateBridgeManifest(buildExpectedManifest());
  assert.deepEqual(r.errors, []);
  assert.equal(r.ok, true);
});
check('expected manifest is a fresh copy each call', () => {
  const a = buildExpectedManifest();
  a.modules[0].count = 999;
  assert.notEqual(buildExpectedManifest().modules[0].count, 999);
});
check('extra valid export and ids are accepted', () => {
  const m = buildExpectedManifest();
  m.modules[0].exports.push('extraHelperV49');
  m.modules[0].ids = ['zone_a', 'zone_b'];
  assert.equal(validateBridgeManifest(m).ok, true);
});
check('foreign receipts ignored, own counted', () => {
  const m = buildExpectedManifest();
  m.receipts = ['guild:quest_1', 'boss_phase:1', 'waypoint_first:town'];
  const r = validateBridgeManifest(m);
  assert.equal(r.ok, true);
  assert.equal(r.ownReceipts, 2);
  assert.equal(r.foreignReceipts, 1);
});

// --- Module manifest counterexamples ---------------------------------
check('missing module rejected', () => {
  const m = buildExpectedManifest();
  m.modules = m.modules.filter((x) => x.id !== 'III7');
  assert.ok(has(validateBridgeManifest(m), 'modules:missing:III7'));
});
check('duplicate module rejected', () => {
  const m = buildExpectedManifest();
  m.modules.push(clone(m.modules[0]));
  assert.ok(has(validateBridgeManifest(m), 'modules:duplicate:III1'));
});
check('unknown module rejected', () => {
  const m = buildExpectedManifest();
  const extra = clone(m.modules[0]);
  extra.id = 'III99';
  extra.exports = ['uniqueExportV49'];
  m.modules.push(extra);
  assert.ok(has(validateBridgeManifest(m), 'modules:unknown:III99'));
});
check('wrong file/category/part rejected', () => {
  const m = buildExpectedManifest();
  m.modules[1].file = 'act1_other.js';
  m.modules[1].category = 'cloth';
  m.modules[1].part = 1;
  const r = validateBridgeManifest(m);
  assert.ok(has(r, 'modules:file:III2'));
  assert.ok(has(r, 'modules:category:III2'));
  assert.ok(has(r, 'modules:part:III2'));
});
check('count below floor / non-integer / huge rejected', () => {
  for (const bad of [0, 1.5, Number.MAX_SAFE_INTEGER, '12', null]) {
    const m = buildExpectedManifest();
    m.modules[0].count = bad;
    assert.equal(validateBridgeManifest(m).ok, false, String(bad));
  }
});
check('missing expected export rejected', () => {
  const m = buildExpectedManifest();
  m.modules[4].exports = m.modules[4].exports.slice(1);
  assert.ok(has(validateBridgeManifest(m), 'modules:exports-missing:III5'));
});
check('duplicate / invalid / default export rejected', () => {
  for (const bad of [['a', 'a'], ['not an ident'], ['default'], ['__proto__'], [42]]) {
    const m = buildExpectedManifest();
    m.modules[0].exports = [...EXPECTED_MODULES[0].exports, ...bad];
    assert.equal(validateBridgeManifest(m).ok, false, JSON.stringify(bad));
  }
});
check('export forged by second module rejected', () => {
  const m = buildExpectedManifest();
  m.modules[1].exports.push(EXPECTED_MODULES[0].exports[1]);
  assert.ok(has(validateBridgeManifest(m), 'modules:exports-forged:'));
});
check('spec flag false / missing / extra forged flag rejected', () => {
  for (const mutate of [
    (f) => { f.domFree = false; },
    (f) => { delete f.randomFree; },
    (f) => { f.gpuVerified = true; },
    (f) => { f.pure = 'yes'; },
  ]) {
    const m = buildExpectedManifest();
    mutate(m.modules[2].flags);
    assert.ok(has(validateBridgeManifest(m), 'modules:flags:III3'));
  }
  assert.deepEqual([...REQUIRED_FLAGS], ['pure', 'domFree', 'randomFree', 'deterministic', 'failClosed']);
});
check('mobile budget above desktop rejected', () => {
  const m = buildExpectedManifest();
  m.modules[0].budgets = { mobile: 32, desktop: 16 };
  assert.ok(has(validateBridgeManifest(m), 'modules:III1:mobile-exceeds-desktop'));
});
check('budget above cap / zero / NaN-shaped rejected', () => {
  for (const budgets of [{ mobile: 1, desktop: 100000 }, { mobile: 0, desktop: 1 }, { mobile: 1.5, desktop: 2 }]) {
    const m = buildExpectedManifest();
    m.modules[0].budgets = budgets;
    assert.equal(validateBridgeManifest(m).ok, false, JSON.stringify(budgets));
  }
});
check('boss alias azgorath rejected, blood_lord required', () => {
  const m = buildExpectedManifest();
  m.modules[8].bossId = 'azgorath';
  assert.ok(has(validateBridgeManifest(m), 'modules:boss-id:III9'));
  const m2 = buildExpectedManifest();
  delete m2.modules[8].bossId;
  assert.ok(has(validateBridgeManifest(m2), 'modules:boss-id:III9'));
});
check('minting boss record rejected', () => {
  const m = buildExpectedManifest();
  m.modules[6].grantsBossRecord = true;
  assert.ok(has(validateBridgeManifest(m), 'modules:mints-record:III7'));
});
check('duplicate ids / ids exceeding count rejected', () => {
  const m = buildExpectedManifest();
  m.modules[0].ids = ['zone_a', 'zone_a'];
  assert.ok(has(validateBridgeManifest(m), 'modules:ids:III1'));
  const m2 = buildExpectedManifest();
  m2.modules[0].ids = ['a1', 'a2', 'a3', 'a4', 'a5'];
  assert.ok(has(validateBridgeManifest(m2), 'modules:ids-exceed-count:III1'));
});

// --- Part contract counterexamples -----------------------------------
check('missing / duplicate / unknown part rejected', () => {
  const m = buildExpectedManifest();
  m.parts = m.parts.filter((p) => p.part !== 3);
  assert.ok(has(validateBridgeManifest(m), 'parts:missing:3'));
  const m2 = buildExpectedManifest();
  m2.parts.push(clone(m2.parts[0]));
  assert.ok(has(validateBridgeManifest(m2), 'parts:duplicate:1'));
  const m3 = buildExpectedManifest();
  const extra = clone(m3.parts[0]);
  extra.part = 6;
  m3.parts.push(extra);
  assert.ok(has(validateBridgeManifest(m3), 'parts:unknown:6'));
});
check('part role / inputs / outputs mismatch rejected', () => {
  const m = buildExpectedManifest();
  m.parts[0].role = 'something-else';
  m.parts[1].inputs = ['waterDepth'];
  m.parts[2].outputs = [];
  const r = validateBridgeManifest(m);
  assert.ok(has(r, 'parts:role:1'));
  assert.ok(has(r, 'parts:inputs:2'));
  assert.ok(has(r, 'parts:outputs:3'));
});
check('part mobile budget above desktop rejected', () => {
  const m = buildExpectedManifest();
  m.parts[3].budgets = { mobile: 128, desktop: 64 };
  assert.ok(has(validateBridgeManifest(m), 'parts:4:mobile-exceeds-desktop'));
});
check('part5 forged verified rejected without verification flag', () => {
  const m = buildExpectedManifest();
  m.parts[4].status = 'verified';
  assert.ok(has(validateBridgeManifest(m), 'parts:part5-forged-verified'));
  m.verification.part5Verified = true;
  assert.equal(validateBridgeManifest(m).ok, true);
});
check('part5 unknown status rejected', () => {
  const m = buildExpectedManifest();
  m.parts[4].status = 'shipped';
  assert.ok(has(validateBridgeManifest(m), 'parts:part5-status'));
});

// --- Existing canonical contract --------------------------------------
check('existing boss/class/cape/save/ledger/ending/tiers enforced', () => {
  const cases = [
    (e) => { e.bossId = 'azgorath'; },
    (e) => { e.bossRecord = 'boss_defeat:azgorath'; },
    (e) => { e.classes = ['warrior', 'mage', 'rogue', 'archer']; },
    (e) => { e.classes = ['warrior', 'mage', 'rogue', 'ranger', 'paladin']; },
    (e) => { e.capeCosmeticOnly = false; },
    (e) => { e.saveMaxChars = 50000; },
    (e) => { e.ledgerMax = 100; },
    (e) => { e.endingReceipt = 'act1_ending_v2'; },
    (e) => { e.setTiers = [2, 4]; },
  ];
  for (const mutate of cases) {
    const m = buildExpectedManifest();
    mutate(m.existing);
    assert.equal(validateBridgeManifest(m).ok, false);
  }
});
check('duplicate own receipt / double ending rejected', () => {
  const m = buildExpectedManifest();
  m.receipts = ['boss_phase:1', 'boss_phase:1'];
  assert.ok(has(validateBridgeManifest(m), 'receipts:duplicate-own'));
  const m2 = buildExpectedManifest();
  m2.receipts = ['act1_ending', 'act1_ending:again'];
  assert.ok(has(validateBridgeManifest(m2), 'receipts:ending-not-single'));
});

// --- Hostile input: fail closed, getters never run --------------------
check('throwing getter never executed', () => {
  let ran = false;
  const m = buildExpectedManifest();
  Object.defineProperty(m.modules[0], 'count', {
    enumerable: true,
    get() { ran = true; throw new Error('boom'); },
  });
  const r = validateBridgeManifest(m);
  assert.equal(r.ok, false);
  assert.equal(ran, false);
});
check('sparse array rejected', () => {
  const m = buildExpectedManifest();
  const sparse = new Array(9);
  sparse[0] = m.modules[0];
  m.modules = sparse;
  assert.deepEqual(validateBridgeManifest(m).errors, ['manifest:shape']);
});
check('prototype keys rejected', () => {
  const m = buildExpectedManifest();
  m.modules[0] = JSON.parse('{"__proto__":{"polluted":true}}');
  assert.equal(validateBridgeManifest(m).ok, false);
  assert.equal({}.polluted, undefined);
  const m2 = buildExpectedManifest();
  m2.existing = JSON.parse('{"constructor":1}');
  assert.equal(validateBridgeManifest(m2).ok, false);
});
check('cycle / function / symbol / bigint / NaN / Infinity / huge rejected', () => {
  const cyclic = buildExpectedManifest();
  cyclic.self = cyclic;
  assert.equal(validateBridgeManifest(cyclic).ok, false);
  for (const bad of [() => 1, Symbol('x'), 10n, NaN, Infinity, -Infinity, 1e13, undefined]) {
    const m = buildExpectedManifest();
    m.modules[0].count = bad;
    assert.equal(validateBridgeManifest(m).ok, false, String(typeof bad));
  }
});
check('non-plain objects and primitives rejected without throwing', () => {
  for (const bad of [null, undefined, 42, 'manifest', [], new Date(0), new Map()]) {
    assert.equal(validateBridgeManifest(bad).ok, false);
    assert.equal(evaluateBridge(bad).releaseReady, false);
    assert.equal(planBridgeGate(bad).canRelease, false);
  }
});
check('array with forged extra key rejected', () => {
  const m = buildExpectedManifest();
  m.receipts = [];
  m.receipts.forged = 'act1_ending';
  assert.equal(validateBridgeManifest(m).ok, false);
});

// --- Gate separation ---------------------------------------------------
check('gate: manifest alone is not module/bridge/release ready', () => {
  const g = planBridgeGate(buildExpectedManifest());
  assert.equal(g.ok, true);
  assert.equal(g.moduleReady, false);
  assert.equal(g.bridgeReady, false);
  assert.equal(g.releaseReady, false);
  assert.equal(g.canRelease, false);
  assert.ok(g.blockers.includes('gate:module-qa-not-passed'));
  assert.equal(g.verificationLevel, VERIFICATION_LEVELS.module);
});
check('gate: module QA does not imply integration', () => {
  const m = buildExpectedManifest();
  m.verification.moduleQaPassed = true;
  const g = planBridgeGate(m);
  assert.equal(g.moduleReady, true);
  assert.equal(g.bridgeReady, false);
  assert.ok(g.blockers.includes('gate:integration-unverified'));
});
check('gate: integration does not imply release (part5 + device)', () => {
  const m = buildExpectedManifest();
  m.verification.moduleQaPassed = true;
  m.verification.integrationVerified = true;
  const g = planBridgeGate(m);
  assert.equal(g.bridgeReady, true);
  assert.equal(g.releaseReady, false);
  assert.ok(g.blockers.includes('gate:part5-unverified'));
  assert.equal(g.verificationLevel, VERIFICATION_LEVELS.integration);
});
check('gate: device without part5 still blocked', () => {
  const m = buildExpectedManifest();
  Object.assign(m.verification, {
    moduleQaPassed: true, integrationVerified: true, deviceVerified: true,
  });
  const g = planBridgeGate(m);
  assert.equal(g.releaseReady, false);
  assert.ok(g.blockers.includes('gate:part5-unverified'));
});
check('gate: all levels verified releases', () => {
  const m = buildExpectedManifest();
  m.parts[4].status = 'verified';
  Object.assign(m.verification, {
    moduleQaPassed: true,
    integrationVerified: true,
    deviceVerified: true,
    part5Verified: true,
  });
  const g = planBridgeGate(m);
  assert.equal(g.releaseReady, true);
  assert.equal(g.canRelease, true);
  assert.deepEqual(g.blockers, []);
  assert.equal(g.verificationLevel, VERIFICATION_LEVELS.device);
});
check('gate: invalid manifest blocks even with all flags true', () => {
  const m = buildExpectedManifest();
  m.modules = [];
  Object.assign(m.verification, {
    moduleQaPassed: true,
    integrationVerified: true,
    deviceVerified: true,
    part5Verified: true,
  });
  const g = planBridgeGate(m);
  assert.equal(g.ok, false);
  assert.equal(g.moduleReady, false);
  assert.equal(g.canRelease, false);
  assert.ok(g.blockers.length >= 9);
});
check('evaluateBridge agrees with validateBridgeManifest', () => {
  const m = buildExpectedManifest();
  m.existing.bossId = 'azgorath';
  assert.deepEqual(evaluateBridge(m).errors, validateBridgeManifest(m).errors);
});

console.log(`\n${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
