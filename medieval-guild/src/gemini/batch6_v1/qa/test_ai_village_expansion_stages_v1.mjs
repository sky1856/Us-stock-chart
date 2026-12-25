import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVillageExpansionState, stepVillageExpansion } from '../modules/ai_village_expansion_stages_v1.js';

test('Restores 5 village features and evolves fence radius through 4 tiers', () => {
  let s = createVillageExpansionState().state;
  s = stepVillageExpansion(s, { action: 'restore', itemId: 'well' }).state;
  s = stepVillageExpansion(s, { action: 'restore', itemId: 'hearth' }).state;
  assert.equal(stepVillageExpansion(s, { action: 'upgrade_tier' }).reason, 'RESTORATION_INCOMPLETE');
  s = stepVillageExpansion(s, { action: 'restore', itemId: 'inn' }).state;
  s = stepVillageExpansion(s, { action: 'upgrade_tier' }).state;
  assert.equal(s.tierId, 'reinforced_outpost');
  s = stepVillageExpansion(s, { action: 'restore', itemId: 'palisade_watchtower' }).state;
  s = stepVillageExpansion(s, { action: 'restore', itemId: 'campfire' }).state;
  s = stepVillageExpansion(s, { action: 'upgrade_tier' }).state;
  assert.equal(s.tierId, 'stone_wall');
  assert.equal(stepVillageExpansion(s, { action: 'upgrade_tier' }).reason, 'CITADEL_CHARTER_REQUIRED');
  s = stepVillageExpansion(s, { action: 'upgrade_tier', citadelCharter: true }).state;
  assert.equal(s.tierId, 'grand_citadel');
  assert.equal(s.fenceRadius, 42);
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const s = createVillageExpansionState().state;
  const bad = {};
  Object.defineProperty(bad, 'action', { get() { throw new Error('boom'); } });
  assert.equal(stepVillageExpansion(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepVillageExpansion(s, proxy).ok, false);
});
