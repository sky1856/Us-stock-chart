// QA for equipment_durability_salvage_v1 v1.0.0 (module-qa-only)
// run: node medieval-guild/qa/test_equipment_durability_salvage_v1.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  BLOCK_META, GRADES, SALVAGE_YIELD,
  enhancementStonesInvested, enhancementStoneRefund,
  evaluateDurability, projectWear, planRepair, planSalvage,
  createEquipmentLedgerState, applyEquipmentOperation, getLedgerTotals,
  isValidEquipmentLedgerState, serializeState, deserializeState,
} from '../modules/equipment_durability_salvage_v1.js';

let checks = 0; let failures = 0;
function check(label, cond) {
  checks += 1;
  if (!cond) { failures += 1; console.error(`FAIL: ${label}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clone = (v) => JSON.parse(JSON.stringify(v));
const HERE = dirname(fileURLToPath(import.meta.url));

check('meta/grades', BLOCK_META.id === 'equipment_durability_salvage_v1'
  && eq(GRADES, ['common', 'rare', 'epic', 'legendary'])
  && BLOCK_META.verification.module === 'module-qa-only');

const eqp = (over = {}) => ({
  itemId: 'sword_ash_01', grade: 'rare', enhancementLevel: 5,
  durability: 40, maxDurability: 100, equipped: false, protected: false, ...over,
});

// durability tiers + boundaries
check('broken 0 unusable', (() => { const v = evaluateDurability(eqp({ durability: 0 }));
  return v.tier === 'broken' && !v.usable && v.statPenaltyPercent === 100; })());
check('critical boundary 20%', evaluateDurability(eqp({ durability: 20 })).tier === 'critical'
  && evaluateDurability(eqp({ durability: 20 })).statPenaltyPercent === 30);
check('worn 21..50 boundary', evaluateDurability(eqp({ durability: 21 })).tier === 'worn'
  && evaluateDurability(eqp({ durability: 50 })).tier === 'worn'
  && evaluateDurability(eqp({ durability: 50 })).statPenaltyPercent === 10);
check('good 51+', evaluateDurability(eqp({ durability: 51 })).tier === 'good'
  && evaluateDurability(eqp({ durability: 51 })).statPenaltyPercent === 0);
check('durability>max invalid', !evaluateDurability(eqp({ durability: 101 })).ok);
check('bad grade invalid', !evaluateDurability(eqp({ grade: 'mythic' })).ok);
check('extra key invalid', !evaluateDurability({ ...eqp(), socket: 1 }).ok);

// wear projection, clamp, no mutation
const worn = projectWear(eqp({ durability: 3 }), 10);
check('wear clamps at 0 broken', worn.ok && worn.equipment.durability === 0 && worn.tier === 'broken');
const srcEq = eqp({ durability: 50 });
projectWear(srcEq, 5);
check('wear does not mutate input', srcEq.durability === 50);

// enhancement stones: triangular invested, 50% floor refund
check('invested table', [0, 1, 2, 3, 4, 5, 10].map(enhancementStonesInvested).join(',')
  === '0,1,3,6,10,15,55');
check('refund table', [0, 1, 2, 3, 4, 5, 10].map(enhancementStoneRefund).join(',')
  === '0,0,1,3,5,7,27');
check('refund invalid level', enhancementStoneRefund(11) === null && enhancementStoneRefund(-1) === null);

// repair plan: rare 60 missing x5 + 5 levels x10 = 350
let plan = planRepair(eqp(), 1000);
check('repair cost rare+5', plan.ok && plan.goldCost === 350 && plan.missingDurability === 60
  && plan.durabilityAfter === 100);
check('repair insufficient gold', (() => { const p = planRepair(eqp(), 349);
  return !p.ok && p.code === 'insufficient-gold' && p.goldCost === 350; })());
check('repair exact gold ok', planRepair(eqp(), 350).ok);
check('repair already full', planRepair(eqp({ durability: 100 }), 1000).code === 'already-full');
check('repair common no enhancement', planRepair(
  eqp({ grade: 'common', enhancementLevel: 0, durability: 90 }), 100).goldCost === 20);

// salvage plan
plan = planSalvage(eqp());
check('salvage rare yield + refund 7', plan.ok
  && eq(plan.materials, SALVAGE_YIELD.rare)
  && plan.enhancementStonesInvested === 15 && plan.enhancementStoneRefund === 7
  && plan.broken === false);
plan = planSalvage(eqp({ durability: 0 }));
check('salvage broken halved, refund kept', plan.ok && plan.broken
  && eq(plan.materials, { iron_scrap: 2 }) && plan.enhancementStoneRefund === 7);
plan = planSalvage(eqp({ grade: 'common', enhancementLevel: 0, durability: 0 }));
check('salvage broken common scrap min1', eq(plan.materials, { iron_scrap: 1 }));
plan = planSalvage(eqp({ grade: 'legendary', enhancementLevel: 10 }));
check('salvage legendary', eq(plan.materials, { mithril_shard: 3, dragon_scale: 1 })
  && plan.enhancementStoneRefund === 27);
check('salvage equipped forbidden', planSalvage(eqp({ equipped: true })).code
  === 'equipped-item-salvage-forbidden');
check('salvage protected forbidden', planSalvage(eqp({ protected: true })).code === 'protected-item');

// ledger: repair then salvage, receipt idempotency
let state = createEquipmentLedgerState({ ownerId: 'hero_1' }).state;
check('create invalid', !createEquipmentLedgerState({ ownerId: 'x' }).ok);
let r = applyEquipmentOperation(state, {
  eventId: 'e1', atMs: 1000, receiptId: 'rcpt_r1', operation: 'repair',
  equipment: eqp(), goldAvailable: 500,
});
check('repair applied', r.ok && r.receipt.goldCost === 350
  && eq(r.effects.map((e) => e.type), ['repaired']));
state = r.state;
r = applyEquipmentOperation(state, {
  eventId: 'e2', atMs: 1000, receiptId: 'rcpt_r1', operation: 'repair',
  equipment: eqp(), goldAvailable: 500,
});
check('repair receipt idempotent no double gold', r.ok && r.receiptDuplicate
  && r.effects.length === 0 && r.state.receipts.length === 1);
state = r.state;
r = applyEquipmentOperation(state, {
  eventId: 'e3', atMs: 2000, receiptId: 'rcpt_r1', operation: 'salvage', equipment: eqp(),
});
check('receipt conflict repair vs salvage', !r.ok && r.code === 'receipt-conflict');
// insufficient gold: rejected, receiptId/eventId not consumed
r = applyEquipmentOperation(state, {
  eventId: 'e4', atMs: 2000, receiptId: 'rcpt_r2', operation: 'repair',
  equipment: eqp({ durability: 0 }), goldAvailable: 10,
});
check('insufficient gold rejected', !r.ok && r.code === 'insufficient-gold');
r = applyEquipmentOperation(state, {
  eventId: 'e4', atMs: 2000, receiptId: 'rcpt_r2', operation: 'repair',
  equipment: eqp({ durability: 0 }), goldAvailable: 1000,
});
check('rejected ids reusable', r.ok && r.state.receipts.length === 2);
state = r.state;
// salvage the sword (after repair, host passes repaired snapshot)
r = applyEquipmentOperation(state, {
  eventId: 'e5', atMs: 3000, receiptId: 'rcpt_s1', operation: 'salvage',
  equipment: eqp({ durability: 100 }),
});
check('salvage applied refund 7', r.ok && r.receipt.enhancementStoneRefund === 7
  && eq(r.effects[0].materials, { iron_scrap: 4, steel_ingot: 1 }));
state = r.state;
// salvaged item is terminal: no re-salvage / repair with new receipt
r = applyEquipmentOperation(state, {
  eventId: 'e6', atMs: 4000, receiptId: 'rcpt_s2', operation: 'salvage', equipment: eqp(),
});
check('re-salvage forbidden', !r.ok && r.code === 'item-already-salvaged');
r = applyEquipmentOperation(state, {
  eventId: 'e7', atMs: 4000, receiptId: 'rcpt_r3', operation: 'repair',
  equipment: eqp(), goldAvailable: 1000,
});
check('repair after salvage forbidden', !r.ok && r.code === 'item-already-salvaged');
// equipped/protected salvage via ledger
r = applyEquipmentOperation(state, {
  eventId: 'e8', atMs: 4000, receiptId: 'rcpt_s3', operation: 'salvage',
  equipment: eqp({ itemId: 'shield_01', equipped: true }),
});
check('ledger equipped salvage forbidden', !r.ok && r.code === 'equipped-item-salvage-forbidden');
r = applyEquipmentOperation(state, {
  eventId: 'e9', atMs: 4000, receiptId: 'rcpt_s4', operation: 'salvage',
  equipment: eqp({ itemId: 'heirloom_warrior', protected: true }),
});
check('ledger protected salvage forbidden', !r.ok && r.code === 'protected-item');
// duplicate eventId + time regression
r = applyEquipmentOperation(state, {
  eventId: 'e5', atMs: 5000, receiptId: 'rcpt_x', operation: 'salvage',
  equipment: eqp({ itemId: 'axe_01' }),
});
check('duplicate eventId', r.ok && r.duplicate && r.state.receipts.length === 3);
r = applyEquipmentOperation(state, {
  eventId: 'e10', atMs: 100, receiptId: 'rcpt_x', operation: 'salvage',
  equipment: eqp({ itemId: 'axe_01' }),
});
check('time regression', !r.ok && r.code === 'time-regression');

// totals: gold 350 + (100x5+50)=550 -> 900; stones 7; materials rare set
const totals = getLedgerTotals(state);
check('totals', totals.ok && totals.goldSpent === 900 && totals.repairCount === 2
  && totals.salvageCount === 1 && totals.enhancementStonesRefunded === 7
  && totals.materials.iron_scrap === 4 && totals.materials.steel_ingot === 1);

// getter fail-closed
let getterCalls = 0;
const evilEq = eqp({ itemId: 'axe_01' });
Object.defineProperty(evilEq, 'durability', { enumerable: true, get() { getterCalls += 1; return 10; } });
r = applyEquipmentOperation(state, {
  eventId: 'e11', atMs: 5000, receiptId: 'rcpt_g', operation: 'salvage', equipment: evilEq,
});
check('getter equipment rejected not called', !r.ok && getterCalls === 0);
check('evaluate getter rejected', !evaluateDurability(evilEq).ok && getterCalls === 0);

// serialize roundtrip + forged
const ser = serializeState(state);
check('serialize ok', ser.ok);
const de = deserializeState(ser.json);
check('roundtrip', de.ok && eq(de.state, clone(state)) && isValidEquipmentLedgerState(de.state));
const forged = clone(state); forged.receipts[0].goldCost = 1;
check('forged goldCost rejected', !isValidEquipmentLedgerState(forged));
const forged2 = clone(state); forged2.receipts[2].enhancementStoneRefund = 15;
check('forged refund rejected', !isValidEquipmentLedgerState(forged2));
const forged3 = clone(state);
forged3.receipts.push({ ...clone(forged3.receipts[2]), receiptId: 'rcpt_dup_item', atMs: 9999 });
check('forged salvage-after-salvage rejected', !isValidEquipmentLedgerState(forged3));
check('deserialize garbage', !deserializeState('{}').ok && !deserializeState(7).ok);

const src = readFileSync(join(HERE, '../modules/equipment_durability_salvage_v1.js'), 'utf8');
for (const banned of ['Date.now', 'Math.random', 'document.', 'window.', 'fetch(', 'require(', 'process.']) {
  check(`purity no ${banned}`, !src.includes(banned));
}

console.log(`equipment_durability_salvage_v1: ${checks - failures}/${checks} PASS`);
if (failures > 0) process.exit(1);
