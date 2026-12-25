import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HEIRLOOM_FORGE_COSTS,
  evaluateSalvage,
  evaluateHeirloomForge,
} from '../modules/ai_blacksmith_craft_ai_v1.js';

test('Salvages normal gear and protects heirlooms and prototype keys', () => {
  const r = evaluateSalvage({ rarity: 'rare', isHeirloom: false });
  assert.equal(r.ok, true);
  assert.equal(r.shardsReturned, 6);
  assert.equal(r.silverReturned, 40);
  assert.equal(evaluateSalvage({ rarity: 'legendary', isHeirloom: true }).reason, 'HEIRLOOM_CANNOT_BE_SALVAGED');
  assert.equal(evaluateSalvage({ rarity: 'constructor', isHeirloom: false }).ok, false);
});

test('Follows exact 5-stage heirloom forge costs 0/150/600/2000/5000G', () => {
  assert.deepEqual(HEIRLOOM_FORGE_COSTS, [0, 150, 600, 2000, 5000]);
  const f1 = evaluateHeirloomForge({ currentTier: 0, gold: 200 });
  assert.equal(f1.ok, true);
  assert.equal(f1.costGold, 150);
  assert.equal(f1.guaranteed, true);
  assert.equal(evaluateHeirloomForge({ currentTier: 3, gold: 4999 }).reason, 'INSUFFICIENT_GOLD');
  assert.equal(evaluateHeirloomForge({ currentTier: 4, gold: 99999 }).reason, 'ALREADY_MAX_TIER');
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const bad = {};
  Object.defineProperty(bad, 'gold', { get() { throw new Error('boom'); } });
  assert.equal(evaluateHeirloomForge(bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(evaluateSalvage(proxy).ok, false);
});
