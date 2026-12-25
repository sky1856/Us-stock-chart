import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getHeirloomTierSpec } from '../modules/ai_heirloom_5tier_balance_v1.js';

test('Verifies exact 5-tier heirloom stats, 0% failure/destroy, and Lv45 purify unlock', () => {
  const t1 = getHeirloomTierSpec({ tier: 1, heroLevel: 1 });
  assert.equal(t1.ok, true);
  assert.equal(t1.spec.attackBonus, 18);
  assert.equal(t1.failureRatePct, 0);
  assert.equal(t1.destroyRatePct, 0);
  const t5 = getHeirloomTierSpec({ tier: 5, heroLevel: 45 });
  assert.equal(t5.spec.attackBonus, 340);
  assert.equal(t5.spec.critBonusPct, 22);
  assert.equal(t5.spec.auraActive, true);
  assert.equal(t5.spec.bossPurifyReady, true);
  assert.equal(getHeirloomTierSpec({ tier: 6, heroLevel: 45 }).reason, 'INVALID_TIER');
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const bad = {};
  Object.defineProperty(bad, 'tier', { get() { throw new Error('boom'); } });
  assert.equal(getHeirloomTierSpec(bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(getHeirloomTierSpec(proxy).ok, false);
});
