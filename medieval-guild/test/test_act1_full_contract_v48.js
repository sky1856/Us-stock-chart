// GGG10 — Act I full contract regression suite (v4.8)
// Run: node medieval-guild/test/test_act1_full_contract_v48.js
import assert from 'node:assert/strict';
import {
  MODULE_SPECS,
  EXISTING_DATASET_SPECS,
  REQUIRED_LINKS,
  BOSS_DEFEAT_RECORD,
  ENDING_RECEIPT_KEY,
  evaluateFullContract,
  planAct1EndingSettlement,
  planContractGate,
} from '../src/act1_full_contract_v48.js';

let pass = 0;
let fail = 0;
function check(name, fn) {
  try {
    fn();
    pass += 1;
  } catch (err) {
    fail += 1;
    console.error(`FAIL ${name}: ${err.message}`);
  }
}

function ids(prefix, n) {
  return Array.from({ length: n }, (_, i) => `${prefix}_${i + 1}`);
}

// Canonical contract fixture. This is a manifest shape example for the
// integrator, not game data: real GGG1~GGG9 modules supply their own ids.
function sampleManifest() {
  const modules = MODULE_SPECS.map((spec) => ({
    key: spec.key,
    file: spec.file,
    count: spec.minCount,
    ids: ids(spec.key, spec.minCount),
  }));
  const byKey = Object.fromEntries(modules.map((m) => [m.key, m]));
  byKey.ggg4.affixes = byKey.ggg4.ids.map((id, i) => ({
    id,
    spawnPowerPct: i === 0 ? 42 : 20 + i, // lava elite: planned 42%
    triggerPowerPct: i === 0 ? 42 : 20 + i, // must stay 42% on trigger
  }));
  byKey.ggg5.bossId = 'blood_lord';
  byKey.ggg5.phaseThresholds = [100, 60, 25];
  byKey.ggg6.requiresRecord = BOSS_DEFEAT_RECORD;
  byKey.ggg6.grantsRecord = null;
  byKey.ggg6.receiptKey = ENDING_RECEIPT_KEY;
  byKey.ggg7.classes = ['warrior', 'ranger', 'mage'];
  byKey.ggg8.setTiers = [2, 3, 5];
  byKey.ggg9.bgmZones = ['town', 'plains', 'catacombs', 'boss', 'goddess_shrine'];
  return {
    modules,
    existing: EXISTING_DATASET_SPECS.map((spec) => ({
      key: spec.key,
      count: spec.minCount,
      ids: ids(spec.key, spec.minCount),
    })),
    links: REQUIRED_LINKS.map(([from, to]) => ({ from, to })),
    records: [BOSS_DEFEAT_RECORD],
    receipts: ['act1_quest:finale', 'story:ch10'], // foreign receipts: ignored
  };
}

function mutated(fn) {
  const m = sampleManifest();
  fn(m, Object.fromEntries(m.modules.map((x) => [x.key, x])));
  return m;
}
function expectError(name, manifest, code) {
  check(name, () => {
    const r = evaluateFullContract(manifest);
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e === code || e.startsWith(`${code}:`)),
      `expected ${code}, got ${r.errors.join(',')}`);
  });
}

check('sample manifest passes full contract', () => {
  const r = evaluateFullContract(sampleManifest());
  assert.deepEqual(r.errors, []);
  assert.equal(r.ok, true);
  assert.equal(r.moduleReady, true);
  assert.equal(r.integrationReady, false);
  assert.equal(r.deviceReady, false);
  assert.equal(r.checked.modules, 9);
  assert.equal(r.checked.existing, EXISTING_DATASET_SPECS.length);
  assert.ok(r.checked.ids > 200);
});

check('frozen input is accepted and not mutated', () => {
  const m = sampleManifest();
  const before = JSON.stringify(m);
  const deepFreeze = (v) => {
    if (v && typeof v === 'object') { Object.values(v).forEach(deepFreeze); Object.freeze(v); }
    return v;
  };
  assert.equal(evaluateFullContract(deepFreeze(m)).ok, true);
  assert.equal(JSON.stringify(m), before);
});

expectError('missing GGG9 module', mutated((m) => {
  m.modules = m.modules.filter((x) => x.key !== 'ggg9');
}), 'missing-key');
expectError('duplicate module key', mutated((m) => { m.modules.push({ ...m.modules[0] }); }), 'duplicate-key');
expectError('unknown module key', mutated((m) => { m.modules[0].key = 'ggg99'; }), 'unknown-key');
expectError('wrong module file path', mutated((m, b) => { b.ggg1.file = 'medieval-guild/src/other.js'; }), 'file-mismatch');
expectError('bark count below 48', mutated((m, b) => {
  b.ggg2.count = 47; b.ggg2.ids = ids('ggg2', 47);
}), 'count-below-min');
expectError('ids length differs from count', mutated((m, b) => { b.ggg3.ids = ids('ggg3', 3); }), 'ids-count-mismatch');
expectError('duplicate id across modules', mutated((m, b) => { b.ggg3.ids[0] = b.ggg1.ids[0]; }), 'duplicate-id');
expectError('prototype id rejected', mutated((m, b) => { b.ggg3.ids[0] = 'constructor'; }), 'bad-id');
expectError('boss alias as bossId rejected', mutated((m, b) => { b.ggg5.bossId = 'azgorath'; }), 'boss-id-not-canonical');
expectError('alias defeat record rejected', mutated((m) => { m.records = ['boss_defeat:azgorath']; }), 'alias-defeat-record');
expectError('duplicate record rejected', mutated((m) => {
  m.records = [BOSS_DEFEAT_RECORD, BOSS_DEFEAT_RECORD];
}), 'duplicate-record');
expectError('archer class rejected (ranger is canonical)', mutated((m, b) => {
  b.ggg7.classes = ['warrior', 'archer', 'mage'];
}), 'rejected-class');
expectError('paladin future class rejected', mutated((m, b) => {
  b.ggg7.classes = ['warrior', 'ranger', 'mage', 'paladin'];
}), 'rejected-class');
expectError('GGG7 missing mage', mutated((m, b) => { b.ggg7.classes = ['warrior', 'ranger']; }), 'ggg7-classes');
expectError('GGG5 thresholds must be 100/60/25', mutated((m, b) => {
  b.ggg5.phaseThresholds = [100, 70, 40];
}), 'ggg5-phase-thresholds');
expectError('GGG4 affix 42% spawn must not trigger at 35%', mutated((m, b) => {
  b.ggg4.affixes[0].triggerPowerPct = 35;
}), 'ggg4-affix-power-mismatch');
expectError('GGG6 must not mint defeat record', mutated((m, b) => {
  b.ggg6.grantsRecord = BOSS_DEFEAT_RECORD;
}), 'ggg6-grants-record');
expectError('GGG8 set tiers must be 2/3/5 (old 2/4 rejected)', mutated((m, b) => { b.ggg8.setTiers = [2, 4]; }), 'ggg8-set-tiers');
expectError('GGG8 set tiers missing 5pc rejected', mutated((m, b) => { b.ggg8.setTiers = [2, 3]; }), 'ggg8-set-tiers');
expectError('GGG8 old contract file path rejected', mutated((m, b) => {
  b.ggg8.file = 'medieval-guild/src/act1_equip_set_bonuses_v48.js';
}), 'file-mismatch');
check('GGG8 spec matches #355 actual file and tiers', () => {
  const spec = MODULE_SPECS.find((s) => s.key === 'ggg8');
  assert.equal(spec.file, 'medieval-guild/src/rpg/set_bonus_v48.js');
  const r = evaluateFullContract(mutated((m, b) => {
    b.ggg8.file = 'medieval-guild/src/rpg/set_bonus_v48.js';
    b.ggg8.setTiers = [2, 3, 5];
  }));
  assert.deepEqual(r.errors, []);
});
expectError('GGG9 missing shrine BGM zone', mutated((m, b) => {
  b.ggg9.bgmZones = ['town', 'plains', 'catacombs', 'boss'];
}), 'ggg9-bgm-zones');
expectError('missing required cross-link', mutated((m) => {
  m.links = m.links.filter((l) => !(l.from === 'ggg5' && l.to === 'ggg6'));
}), 'missing-link');
expectError('link to unknown endpoint', mutated((m) => {
  m.links.push({ from: 'ggg1', to: 'nowhere' });
}), 'link-unknown-endpoint');
expectError('existing dataset below minimum', mutated((m) => {
  const q = m.existing.find((x) => x.key === 'act1_quest_chain');
  q.count = 14; q.ids = ids('act1_quest_chain', 14);
}), 'count-below-min');
expectError('duplicate receipt in shared ledger', mutated((m) => {
  m.receipts = ['act1_quest:a', 'act1_quest:a'];
}), 'duplicate-receipt');
expectError('forged ending receipt rejected', mutated((m) => {
  m.receipts = ['act1_ending:azgorath'];
}), 'forged-ending-receipt');
expectError('huge count rejected', mutated((m, b) => { b.ggg2.count = 1e250; }), 'input-contaminated');
expectError('NaN count rejected', mutated((m, b) => { b.ggg2.count = NaN; }), 'input-contaminated');

check('sparse modules array fails closed', () => {
  const m = sampleManifest();
  delete m.modules[4]; // hole
  assert.equal(evaluateFullContract(m).ok, false);
});

check('throwing getter is never executed', () => {
  const m = sampleManifest();
  let calls = 0;
  Object.defineProperty(m.modules[0], 'count', {
    enumerable: true,
    get() { calls += 1; throw new Error('getter ran'); },
  });
  const r = evaluateFullContract(m);
  assert.equal(r.ok, false);
  assert.equal(calls, 0);
});

check('non-enumerable accessor is rejected without running', () => {
  const m = sampleManifest();
  let calls = 0;
  Object.defineProperty(m, 'hidden', {
    enumerable: false,
    get() { calls += 1; return 1; },
  });
  assert.equal(evaluateFullContract(m).ok, false);
  assert.equal(calls, 0);
});

// Ending settlement guard.
const settleBase = {
  records: [BOSS_DEFEAT_RECORD], receipts: [], silver: 500, xp: 300,
  balanceSilver: 100, balanceXp: 50,
};
check('ending settlement pays once with canonical record', () => {
  const r = planAct1EndingSettlement(settleBase);
  assert.equal(r.ok, true);
  assert.equal(r.silver, 500);
  assert.equal(r.receiptKey, ENDING_RECEIPT_KEY);
  assert.equal(r.grantsRecord, null);
});
check('ending settlement without record pays 0', () => {
  const r = planAct1EndingSettlement({ ...settleBase, records: [] });
  assert.equal(r.ok, false);
  assert.equal(r.silver, 0);
  assert.equal(r.requiresRecord, BOSS_DEFEAT_RECORD);
});
check('ending settlement alias record pays 0', () => {
  const r = planAct1EndingSettlement({ ...settleBase, records: ['boss_defeat:azgorath'] });
  assert.equal(r.ok, false);
  assert.equal(r.silver, 0);
});
check('ending settlement duplicate receipt pays 0 after reconnect', () => {
  const r = planAct1EndingSettlement({ ...settleBase, receipts: [ENDING_RECEIPT_KEY] });
  assert.equal(r.ok, false);
  assert.equal(r.duplicate, true);
  assert.equal(r.silver, 0);
});
check('ending settlement ledger full is save-capacity', () => {
  const receipts = Array.from({ length: 1000 }, (_, i) => `other:${i}`);
  const r = planAct1EndingSettlement({ ...settleBase, receipts });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'save-capacity');
});
check('ending settlement safe-integer overflow is save-capacity', () => {
  const r = planAct1EndingSettlement({
    ...settleBase, balanceSilver: Number.MAX_SAFE_INTEGER,
  });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'save-capacity');
});

// Release gate separation.
check('module pass alone is not release-ready', () => {
  const g = planContractGate(sampleManifest(), {});
  assert.equal(g.moduleReady, true);
  assert.equal(g.releaseReady, false);
});
check('release-ready needs integration and device verification', () => {
  const g = planContractGate(sampleManifest(), {
    integrationVerified: true, deviceVerified: true,
  });
  assert.equal(g.releaseReady, true);
  const partial = planContractGate(sampleManifest(), { integrationVerified: true });
  assert.equal(partial.releaseReady, false);
});

console.log(`GGG10 contract QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
