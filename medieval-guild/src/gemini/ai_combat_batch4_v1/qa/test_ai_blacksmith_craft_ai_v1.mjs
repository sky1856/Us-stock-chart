import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VERSION,
  HEIRLOOM_FORGE_COSTS,
  HEIRLOOM_REQUIRED_LEVELS,
  HEIRLOOM_FORGE_MATERIALS,
  evaluateSalvage,
  evaluateHeirloomForge,
} from '../modules/ai_blacksmith_craft_ai_v1.js';

const salvageInput = (over) => Object.assign(
  { rarity: 'rare', isHeirloom: false, itemUid: 'item-1', ownerId: 'owner-1' }, over || {});

const forgeInput = (over) => Object.assign({
  currentTier: 0,
  gold: 200,
  heirloomLevel: 12,
  heirloomUid: 'heirloom-1',
  ownerId: 'owner-1',
  receiptId: 'receipt-1',
  materials: { iron_fragment: 8, leather: 4 },
}, over || {});

test('VERSION is 1.1.0 and canonical tables are exact', () => {
  assert.equal(VERSION, '1.1.0');
  assert.deepEqual(HEIRLOOM_FORGE_COSTS, [0, 150, 600, 2000, 5000]);
  assert.deepEqual(HEIRLOOM_REQUIRED_LEVELS, [1, 12, 24, 36, 45]);
  assert.deepEqual(HEIRLOOM_FORGE_MATERIALS[1], { iron_fragment: 8, leather: 4 });
  assert.deepEqual(HEIRLOOM_FORGE_MATERIALS[2], { steel_ingot: 10, blue_gemstone: 3 });
  assert.deepEqual(HEIRLOOM_FORGE_MATERIALS[3], { holy_light_ore: 8, officer_token: 2 });
  assert.deepEqual(HEIRLOOM_FORGE_MATERIALS[4], { undying_ember: 1, relic_fragment: 3 });
});

test('Salvage returns a plan/preview only (verified/applied=false)', () => {
  const r = evaluateSalvage(salvageInput());
  assert.equal(r.ok, true);
  assert.equal(r.shardsReturned, 6);
  assert.equal(r.silverReturned, 40);
  assert.equal(r.preview, true);
  assert.equal(r.verified, false);
  assert.equal(r.applied, false);
  assert.equal(r.plan.verified, false);
  assert.equal(r.plan.applied, false);
  assert.equal(r.itemUid, 'item-1');
  assert.equal(r.ownerId, 'owner-1');
  assert.equal(evaluateSalvage(salvageInput({ rarity: 'constructor' })).ok, false);
});

test('DOT: salvage isHeirloom missing / "true" / non-false fails closed', () => {
  const missing = salvageInput();
  delete missing.isHeirloom;
  assert.equal(evaluateSalvage(missing).ok, false);
  assert.equal(evaluateSalvage(missing).reason, 'HEIRLOOM_FLAG_MUST_BE_FALSE');
  for (const bad of ['true', 'false', 0, 1, null, undefined, {}, []]) {
    assert.equal(evaluateSalvage(salvageInput({ isHeirloom: bad })).ok, false, String(bad));
  }
  assert.equal(evaluateSalvage(salvageInput({ rarity: 'legendary', isHeirloom: true })).reason,
    'HEIRLOOM_CANNOT_BE_SALVAGED');
});

test('DOT: salvage requires itemUid/ownerId and blocks unique/heirloom grades', () => {
  for (const key of ['itemUid', 'ownerId']) {
    const missing = salvageInput();
    delete missing[key];
    assert.equal(evaluateSalvage(missing).ok, false, key);
    assert.equal(evaluateSalvage(salvageInput({ [key]: '' })).ok, false, key);
    assert.equal(evaluateSalvage(salvageInput({ [key]: 123 })).ok, false, key);
    assert.equal(evaluateSalvage(salvageInput({ [key]: '  ' })).ok, false, key);
  }
  assert.equal(evaluateSalvage(salvageInput({ rarity: 'unique' })).reason,
    'PROTECTED_GRADE_CANNOT_BE_SALVAGED');
  assert.equal(evaluateSalvage(salvageInput({ rarity: 'heirloom' })).reason,
    'PROTECTED_GRADE_CANNOT_BE_SALVAGED');
  assert.equal(evaluateSalvage(salvageInput({ grade: 'unique' })).ok, false);
  assert.equal(evaluateSalvage(salvageInput({ grade: 'heirloom' })).ok, false);
});

test('Forge follows exact costs/levels/materials per tier as preview', () => {
  const cases = [
    { currentTier: 0, heirloomLevel: 12, gold: 150, materials: { iron_fragment: 8, leather: 4 }, cost: 150, req: 12 },
    { currentTier: 1, heirloomLevel: 24, gold: 600, materials: { steel_ingot: 10, blue_gemstone: 3 }, cost: 600, req: 24 },
    { currentTier: 2, heirloomLevel: 36, gold: 2000, materials: { holy_light_ore: 8, officer_token: 2 }, cost: 2000, req: 36 },
    { currentTier: 3, heirloomLevel: 45, gold: 5000, materials: { undying_ember: 1, relic_fragment: 3 }, cost: 5000, req: 45 },
  ];
  for (const c of cases) {
    const r = evaluateHeirloomForge(forgeInput(c));
    assert.equal(r.ok, true, JSON.stringify(c));
    assert.equal(r.costGold, c.cost);
    assert.equal(r.requiredLevel, c.req);
    assert.equal(r.remainingGold, 0);
    assert.deepEqual(r.materialsConsumed, c.materials);
    assert.equal(r.verified, false);
    assert.equal(r.applied, false);
    assert.equal(r.preview, true);
    assert.equal(r.plan.verified, false);
    assert.equal(r.plan.applied, false);
  }
  // Surplus materials: only the canonical amount is consumed in the plan.
  const surplus = evaluateHeirloomForge(forgeInput({ materials: { iron_fragment: 20, leather: 9 } }));
  assert.equal(surplus.ok, true);
  assert.deepEqual(surplus.remainingMaterials, { iron_fragment: 12, leather: 5 });
  assert.equal(evaluateHeirloomForge(forgeInput({ currentTier: 3, heirloomLevel: 45, gold: 4999, materials: { undying_ember: 1, relic_fragment: 3 } })).reason, 'INSUFFICIENT_GOLD');
  assert.equal(evaluateHeirloomForge(forgeInput({ currentTier: 4, heirloomLevel: 45, gold: 99999 })).reason, 'ALREADY_MAX_TIER');
});

test('DOT: forge gold must be a safe integer (1e30 rejected, remainder exact)', () => {
  for (const bad of [1e30, Number.MAX_SAFE_INTEGER + 1, 1.5, -1, NaN, Infinity, '200', null]) {
    assert.equal(evaluateHeirloomForge(forgeInput({ gold: bad })).reason, 'INVALID_GOLD', String(bad));
  }
  const big = evaluateHeirloomForge(forgeInput({ gold: Number.MAX_SAFE_INTEGER }));
  assert.equal(big.ok, true);
  assert.equal(big.remainingGold, Number.MAX_SAFE_INTEGER - 150);
});

test('DOT: forge requires heirloomUid/ownerId/receiptId and next-tier level', () => {
  for (const key of ['heirloomUid', 'ownerId', 'receiptId']) {
    const missing = forgeInput();
    delete missing[key];
    assert.equal(evaluateHeirloomForge(missing).ok, false, key);
    assert.equal(evaluateHeirloomForge(forgeInput({ [key]: '' })).ok, false, key);
    assert.equal(evaluateHeirloomForge(forgeInput({ [key]: 42 })).ok, false, key);
  }
  // One level below each next tier's requirement.
  assert.equal(evaluateHeirloomForge(forgeInput({ heirloomLevel: 11 })).reason, 'LEVEL_TOO_LOW_FOR_NEXT_TIER');
  assert.equal(evaluateHeirloomForge(forgeInput({ currentTier: 1, heirloomLevel: 23, gold: 600, materials: { steel_ingot: 10, blue_gemstone: 3 } })).ok, false);
  assert.equal(evaluateHeirloomForge(forgeInput({ currentTier: 3, heirloomLevel: 44, gold: 5000, materials: { undying_ember: 1, relic_fragment: 3 } })).ok, false);
  const noLevel = forgeInput();
  delete noLevel.heirloomLevel;
  assert.equal(evaluateHeirloomForge(noLevel).ok, false);
  assert.equal(evaluateHeirloomForge(forgeInput({ heirloomLevel: 12.5 })).ok, false);
  assert.equal(evaluateHeirloomForge(forgeInput({ heirloomLevel: 51 })).ok, false);
  assert.equal(evaluateHeirloomForge(forgeInput({ level: 45 })).reason, 'LEVEL_FIELDS_MISMATCH');
});

test('DOT: forge materials must match the canonical descriptor snapshot', () => {
  const noMaterials = forgeInput();
  delete noMaterials.materials;
  assert.equal(evaluateHeirloomForge(noMaterials).reason, 'MATERIALS_REQUIRED');
  assert.equal(evaluateHeirloomForge(forgeInput({ materials: { iron_fragment: 8 } })).reason, 'INSUFFICIENT_MATERIALS');
  assert.equal(evaluateHeirloomForge(forgeInput({ materials: { iron_fragment: 7, leather: 4 } })).reason, 'INSUFFICIENT_MATERIALS');
  assert.equal(evaluateHeirloomForge(forgeInput({ materials: { iron_fragment: 8, leather: 3 } })).ok, false);
  // Wrong-tier / extra / fractional / unsafe materials are rejected.
  assert.equal(evaluateHeirloomForge(forgeInput({ materials: { steel_ingot: 10, blue_gemstone: 3 } })).ok, false);
  assert.equal(evaluateHeirloomForge(forgeInput({ materials: { iron_fragment: 8, leather: 4, gold_bar: 1 } })).reason, 'UNKNOWN_MATERIAL');
  assert.equal(evaluateHeirloomForge(forgeInput({ materials: { iron_fragment: 8.5, leather: 4 } })).ok, false);
  assert.equal(evaluateHeirloomForge(forgeInput({ materials: { iron_fragment: 1e30, leather: 4 } })).ok, false);
  assert.equal(evaluateHeirloomForge(forgeInput({ materials: [8, 4] })).ok, false);
  // Accessor / Proxy materials fail closed without invoking the getter.
  let invoked = false;
  const accessorMaterials = { leather: 4 };
  Object.defineProperty(accessorMaterials, 'iron_fragment', { enumerable: true, get() { invoked = true; return 8; } });
  assert.equal(evaluateHeirloomForge(forgeInput({ materials: accessorMaterials })).ok, false);
  assert.equal(invoked, false);
  const proxyMaterials = new Proxy({ iron_fragment: 8, leather: 4 }, { ownKeys() { throw new Error('trap'); } });
  assert.equal(evaluateHeirloomForge(forgeInput({ materials: proxyMaterials })).ok, false);
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const bad = forgeInput();
  Object.defineProperty(bad, 'gold', { get() { throw new Error('boom'); } });
  assert.equal(evaluateHeirloomForge(bad).ok, false);
  const badSalvage = salvageInput();
  Object.defineProperty(badSalvage, 'isHeirloom', { get() { throw new Error('boom'); } });
  assert.equal(evaluateSalvage(badSalvage).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(evaluateSalvage(proxy).ok, false);
  assert.equal(evaluateHeirloomForge(proxy).ok, false);
});
