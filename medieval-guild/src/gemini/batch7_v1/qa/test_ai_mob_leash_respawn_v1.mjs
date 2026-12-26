import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateAggroCap, evaluateRespawnQueue, seededRespawnDelay } from '../modules/ai_mob_leash_respawn_v1.js';

test('Enforces aggro radius, max concurrent chasers (2-3), 18-25s respawn, and pop-in guard', () => {
  assert.equal(evaluateAggroCap({ distanceToPlayer: 5, activeChasers: 3, maxChasers: 3 }).reason, 'CONCURRENT_CHASE_CAP_REACHED');
  assert.equal(evaluateAggroCap({ distanceToPlayer: 5, activeChasers: 1, inVillageSafeZone: true }).reason, 'SAFE_ZONE_LEASH_RETURN');
  assert.equal(evaluateAggroCap({ distanceToPlayer: 5, activeChasers: 1, maxChasers: 2 }).allowChase, true);
  const d = seededRespawnDelay(42);
  assert.ok(d >= 18 && d <= 25);
  assert.equal(evaluateRespawnQueue({ elapsedSec: 10, seed: 42, playerDistToSpawn: 30 }).reason, 'WAITING_RESPAWN_TIMER');
  assert.equal(evaluateRespawnQueue({ elapsedSec: 30, seed: 42, playerDistToSpawn: 5 }).reason, 'DEFERRED_POPIN_GUARD');
  assert.equal(evaluateRespawnQueue({ elapsedSec: 30, seed: 42, playerDistToSpawn: 20 }).spawnReady, true);
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const bad = {};
  Object.defineProperty(bad, 'distanceToPlayer', { get() { throw new Error('boom'); } });
  assert.equal(evaluateAggroCap(bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(evaluateRespawnQueue(proxy).ok, false);
});
