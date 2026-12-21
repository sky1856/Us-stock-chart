// HHH10 QA — run: node medieval-guild/qa/test_act1_v48_v49_bridge_contract.js
import {
  EXPECTED_MODULES,
  validateBridgeManifest,
  evaluateBridge,
  planBridgeGate,
} from '../src/rpg/act1_v48_v49_bridge_contract.js';

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.error('FAIL', name); }
}
function clone(v) { return JSON.parse(JSON.stringify(v)); }

function validManifest() {
  return {
    modules: EXPECTED_MODULES.map((m) => ({
      id: m.id, file: m.file, version: m.version, count: m.minCount,
    })),
    existing: {
      bossId: 'blood_lord',
      bossRecord: 'boss_defeat:blood_lord',
      classes: ['warrior', 'mage', 'rogue', 'ranger'],
      capeCosmeticOnly: true,
      saveMaxChars: 100000,
      ledgerMax: 1000,
      endingReceipt: 'act1_ending',
      setTiers: [2, 3, 5],
    },
    links: {
      lightZones: ['town', 'catacombs', 'shrine'],
      splatWeights: { stone: 0.4, grass: 0.3, mud: 0.2, water: 0.1 },
      cloth: { capeCosmeticOnly: true, springK: 60, damping: 0.8, maxAngleDeg: 55 },
      bossRewards: {
        bossId: 'blood_lord',
        phases: [1, 2, 3],
        receiptKeys: ['boss_phase:1', 'boss_phase:2', 'boss_phase:3'],
        grantsBossRecord: false,
      },
      banter: { companions: ['corban', 'ria', 'asel'], lineCount: 36, cooldownSec: 45 },
      vendors: { ids: ['merchant', 'blacksmith', 'alchemist'], maxDiscountPct: 20, restockHours: 24 },
      waypoints: {
        ids: ['gate', 'shrine', 'market', 'wasteland', 'forest', 'catacombs'],
        firstDiscoveryReceiptPrefix: 'waypoint_first:',
      },
      telemetry: { metrics: ['dps', 'damageTaken', 'dodgeRate', 'clearTimeSec'] },
      accessibility: {
        presets: ['one_hand', 'large_text', 'colorblind_outline'],
        minTouchPx: 48, fontScale: 1.25, outlinePx: 3,
      },
    },
    receipts: ['act1_ending', 'boss_phase:1', 'waypoint_first:gate', 'other_system:xyz'],
    verification: { moduleQaPassed: true, integrationVerified: false, deviceVerified: false },
  };
}

const valid = validManifest();
check('valid manifest passes', validateBridgeManifest(valid).ok === true);
check('foreign receipt ignored, own counted',
  validateBridgeManifest(valid).ownReceipts === 3
  && validateBridgeManifest(valid).foreignReceipts === 1);

// Gate separation: module QA alone is never release-ready.
const gate = planBridgeGate(valid);
check('module ready only', gate.moduleReady && !gate.bridgeReady && !gate.canRelease);
check('integration blocker named', gate.blockers.includes('gate:integration-unverified'));
const full = clone(valid);
full.verification = { moduleQaPassed: true, integrationVerified: true, deviceVerified: true };
check('full verification can release', planBridgeGate(full).canRelease === true);
const noQa = clone(valid);
noQa.verification.moduleQaPassed = false;
check('no module QA blocks', planBridgeGate(noQa).moduleReady === false);

// Module table counterexamples.
let m = clone(valid); m.modules = m.modules.slice(0, 8);
check('missing HHH9 rejected', validateBridgeManifest(m).errors.includes('modules:missing:HHH9'));
m = clone(valid); m.modules[0].file = 'act1_torch_light_anchors_v48.js';
check('wrong file rejected', !validateBridgeManifest(m).ok);
m = clone(valid); m.modules[0].version = 'v4.8';
check('HHH1 must be v4.9', validateBridgeManifest(m).errors.includes('modules:version:HHH1'));
m = clone(valid); m.modules[4].version = 'v4.9';
check('HHH5 must stay v4.8', validateBridgeManifest(m).errors.includes('modules:version:HHH5'));
m = clone(valid); m.modules[4].count = 35;
check('banter count floor 36', validateBridgeManifest(m).errors.includes('modules:count:HHH5'));
m = clone(valid); m.modules.push({ id: 'HHH10', file: 'x.js', version: 'v4.9', count: 1 });
check('unknown module rejected', !validateBridgeManifest(m).ok);
m = clone(valid); m.modules[6].ids = ['gate', 'gate'];
check('duplicate ids rejected', validateBridgeManifest(m).errors.includes('modules:ids:HHH7'));

// Existing-contract counterexamples.
m = clone(valid); m.existing.bossId = 'azgorath';
check('boss alias rejected', validateBridgeManifest(m).errors.includes('existing:boss-id'));
m = clone(valid); m.existing.classes = ['warrior', 'mage', 'archer', 'rogue'];
check('archer not a current class', !validateBridgeManifest(m).ok);
m = clone(valid); m.existing.classes = ['warrior', 'mage', 'rogue', 'ranger', 'paladin'];
check('paladin future class rejected', !validateBridgeManifest(m).ok);
m = clone(valid); m.existing.capeCosmeticOnly = false;
check('cape slot promotion rejected', !validateBridgeManifest(m).ok);
m = clone(valid); m.existing.saveMaxChars = 105004;
check('save limit mismatch rejected', !validateBridgeManifest(m).ok);
m = clone(valid); m.existing.ledgerMax = 1001;
check('ledger limit mismatch rejected', !validateBridgeManifest(m).ok);
m = clone(valid); m.existing.endingReceipt = 'act1_ending:v2';
check('ending receipt single path', !validateBridgeManifest(m).ok);
m = clone(valid); m.existing.setTiers = [2, 4];
check('set tiers must be 2/3/5', validateBridgeManifest(m).errors.includes('existing:set-tiers'));

// Link counterexamples.
m = clone(valid); m.links.lightZones = ['town', 'catacombs'];
check('light zone missing rejected', !validateBridgeManifest(m).ok);
m = clone(valid); m.links.splatWeights = { stone: 0.4, grass: 0.3, mud: 0.2, water: 0.2 };
check('splat sum != 1 rejected', validateBridgeManifest(m).errors.includes('links:splat-sum'));
m = clone(valid); m.links.splatWeights.water = -0.1; m.links.splatWeights.stone = 0.6;
check('splat negative rejected', !validateBridgeManifest(m).ok);
m = clone(valid); m.links.cloth.maxAngleDeg = 120;
check('cloth angle bound', !validateBridgeManifest(m).ok);
m = clone(valid); m.links.bossRewards.grantsBossRecord = true;
check('reward minting boss record rejected', !validateBridgeManifest(m).ok);
m = clone(valid); m.links.bossRewards.phases = [1, 3, 2];
check('phase order rejected', !validateBridgeManifest(m).ok);
m = clone(valid); m.links.bossRewards.receiptKeys = ['boss_phase:1', 'boss_phase:1'];
check('duplicate phase receipt rejected', !validateBridgeManifest(m).ok);
m = clone(valid); m.links.banter.lineCount = 35;
check('banter 36 lines exact', !validateBridgeManifest(m).ok);
m = clone(valid); m.links.vendors.maxDiscountPct = 50;
check('discount cap', !validateBridgeManifest(m).ok);
m = clone(valid); m.links.waypoints.ids = m.links.waypoints.ids.slice(0, 5);
check('waypoints exactly 6', !validateBridgeManifest(m).ok);
m = clone(valid); m.links.telemetry.metrics = ['dps', 'damageTaken'];
check('telemetry metrics complete', !validateBridgeManifest(m).ok);
m = clone(valid); m.links.accessibility.minTouchPx = 43;
check('touch target >= 44', validateBridgeManifest(m).errors.includes('links:a11y-touch'));
m = clone(valid); m.links.accessibility.fontScale = 2;
check('font scale bound', !validateBridgeManifest(m).ok);

// Receipt ledger counterexamples.
m = clone(valid); m.receipts = ['boss_phase:1', 'boss_phase:1'];
check('duplicate own receipt rejected',
  validateBridgeManifest(m).errors.includes('receipts:duplicate-own'));
m = clone(valid); m.receipts = ['act1_ending', 'act1_ending:retry'];
check('ending settlement single path',
  validateBridgeManifest(m).errors.includes('receipts:ending-not-single'));
m = clone(valid); m.receipts = Array.from({ length: 1001 }, (_, i) => `foreign:${i}`);
check('ledger over capacity rejected', !validateBridgeManifest(m).ok);

// Hostile input: throwing getter never executed, sparse, prototype, huge.
let getterCalls = 0;
const hostile = validManifest();
Object.defineProperty(hostile, 'existing', {
  enumerable: true,
  get() { getterCalls += 1; throw new Error('boom'); },
});
check('throwing getter rejected', validateBridgeManifest(hostile).ok === false);
check('getter never executed', getterCalls === 0);
m = clone(valid); m.modules[0].ids = ['a', , 'b']; // eslint-disable-line no-sparse-arrays
check('sparse ids rejected', !validateBridgeManifest(m).ok);
m = clone(valid); m.links.splatWeights = JSON.parse('{"stone":0.4,"grass":0.3,"mud":0.2,"water":0.1,"__proto__":{}}');
check('prototype key rejected', !validateBridgeManifest(m).ok);
m = clone(valid); m.links.cloth.springK = 1e250;
check('huge number rejected', !validateBridgeManifest(m).ok);
m = clone(valid); m.links.cloth.springK = Number.MAX_VALUE;
check('MAX_VALUE rejected', !validateBridgeManifest(m).ok);
check('null manifest rejected', validateBridgeManifest(null).ok === false);
check('array manifest rejected', validateBridgeManifest([]).ok === false);
const cyclic = validManifest(); cyclic.self = cyclic;
check('cyclic manifest rejected', validateBridgeManifest(cyclic).ok === false);
check('evaluate never throws on hostile', evaluateBridge(hostile).ok === false);

console.log(`HHH10 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
