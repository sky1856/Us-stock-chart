import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSignpostProximity } from '../modules/ai_village_signpost_proximity_v1.js';

test('Shows carved wooden sign fade within 5m and keeps zero floating icons', () => {
  const far = evaluateSignpostProximity({ playerX: 0, playerZ: 0 });
  assert.equal(far.ok, true);
  assert.equal(far.floatingIconsCount, 0);
  assert.equal(far.activeSign, null);

  const mid = evaluateSignpostProximity({ playerX: -8, playerZ: 7.5 }); // 3.5m from inn (-8,4)
  assert.equal(mid.activeSign.id, 'inn');
  assert.equal(mid.activeSign.alpha, 0.5);

  const near = evaluateSignpostProximity({ playerX: 7, playerZ: 2 }); // 0m from blacksmith (7,2)
  assert.equal(near.activeSign.id, 'blacksmith');
  assert.equal(near.activeSign.alpha, 1);
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const bad = {};
  Object.defineProperty(bad, 'playerX', { get() { throw new Error('boom'); } });
  assert.equal(evaluateSignpostProximity(bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(evaluateSignpostProximity(proxy).ok, false);
});
