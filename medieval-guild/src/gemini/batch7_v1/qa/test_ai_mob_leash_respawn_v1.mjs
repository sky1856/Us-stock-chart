import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VERSION, evaluateAggroCap, evaluateRespawnQueue, seededRespawnDelay,
} from '../modules/ai_mob_leash_respawn_v1.js';

let serial = 0;
function aggroInput(overrides = {}) {
  const base = {
    distanceToPlayer: 5, activeChasers: 1, maxChasers: 3,
    inVillageSafeZone: false, distanceFromSpawn: 3, maxLeashDist: 11,
    ...overrides,
  };
  serial += 1;
  return {
    ...base,
    hostReceipt: {
      id: `receipt-${serial}`, kind: 'aggro_host_state', serial, ...base,
    },
  };
}
function respawnInput(overrides = {}) {
  const base = { elapsedSec: 30, seed: 42, playerDistToSpawn: 20, ...overrides };
  serial += 1;
  return {
    ...base,
    hostReceipt: {
      id: `receipt-${serial}`, kind: 'respawn_host_state', serial, ...base,
    },
  };
}

test('v1.1.0 aggro radius, chase cap, safe zone, leash, respawn, pop-in guard', () => {
  assert.equal(VERSION, '1.1.0');
  serial = 0;
  assert.equal(evaluateAggroCap(aggroInput({ activeChasers: 3 })).reason,
    'CONCURRENT_CHASE_CAP_REACHED');
  assert.equal(evaluateAggroCap(aggroInput({ inVillageSafeZone: true })).reason,
    'SAFE_ZONE_LEASH_RETURN');
  assert.equal(evaluateAggroCap(aggroInput({ maxChasers: 2 })).allowChase, true);
  assert.equal(evaluateAggroCap(aggroInput({ distanceToPlayer: 8.5 })).allowChase, true);
  assert.equal(evaluateAggroCap(aggroInput({ distanceToPlayer: 8.5001 })).reason,
    'OUT_OF_AGGRO_RADIUS');
  assert.equal(evaluateAggroCap(aggroInput({ distanceFromSpawn: 11.1 })).reason,
    'LEASH_RETURN');
  assert.equal(evaluateAggroCap(aggroInput({
    inVillageSafeZone: true, distanceFromSpawn: 99,
  })).reason, 'SAFE_ZONE_LEASH_RETURN');

  const d = seededRespawnDelay(42);
  assert.ok(d >= 18 && d <= 25);
  assert.equal(evaluateRespawnQueue(respawnInput({ elapsedSec: 10 })).reason,
    'WAITING_RESPAWN_TIMER');
  assert.equal(evaluateRespawnQueue(respawnInput({ playerDistToSpawn: 5 })).reason,
    'DEFERRED_POPIN_GUARD');
  assert.equal(evaluateRespawnQueue(respawnInput()).spawnReady, true);
  for (let seed = 0; seed < 1000; seed += 1) {
    const delay = seededRespawnDelay(seed);
    assert.ok(Number.isInteger(delay) && delay >= 18 && delay <= 25);
  }
});

test('DOT: missing/non-boolean inVillageSafeZone never allows chase', () => {
  serial = 100;
  const missing = aggroInput();
  delete missing.inVillageSafeZone;
  delete missing.hostReceipt.inVillageSafeZone;
  const missingResult = evaluateAggroCap(missing);
  assert.equal(missingResult.ok, false);
  assert.notEqual(missingResult.allowChase, true);

  for (const badFlag of ['true', 'false', 1, 0, null, undefined]) {
    const result = evaluateAggroCap(aggroInput({ inVillageSafeZone: badFlag }));
    assert.equal(result.ok, false, `flag=${String(badFlag)}`);
    assert.notEqual(result.allowChase, true);
  }
});

test('DOT: seed.valueOf exception does not propagate; strict seed only', () => {
  const evilSeed = { valueOf() { throw new Error('boom'); } };
  assert.equal(seededRespawnDelay(evilSeed), null);
  assert.equal(evaluateRespawnQueue(respawnInput({ seed: evilSeed })).ok, false);
  for (const badSeed of ['42', NaN, Infinity, -1, 1.5, null, undefined, 2147483648]) {
    assert.equal(seededRespawnDelay(badSeed), null, `seed=${String(badSeed)}`);
    assert.equal(evaluateRespawnQueue(respawnInput({ seed: badSeed })).ok, false);
  }
});

test('DOT: cap/respawn require serial host receipt bound to inputs', () => {
  serial = 200;
  const noReceipt = aggroInput();
  delete noReceipt.hostReceipt;
  assert.equal(evaluateAggroCap(noReceipt).ok, false);

  const capMismatch = aggroInput({ maxChasers: 3 });
  capMismatch.hostReceipt = { ...capMismatch.hostReceipt, maxChasers: 1 };
  assert.equal(evaluateAggroCap(capMismatch).reason, 'HOST_RECEIPT_MISMATCH');

  const badSerial = aggroInput();
  badSerial.hostReceipt = { ...badSerial.hostReceipt, serial: 0 };
  assert.equal(evaluateAggroCap(badSerial).reason, 'INVALID_HOST_RECEIPT');

  const respawnMismatch = respawnInput({ elapsedSec: 30 });
  respawnMismatch.hostReceipt = { ...respawnMismatch.hostReceipt, elapsedSec: 0 };
  assert.equal(evaluateRespawnQueue(respawnMismatch).reason, 'HOST_RECEIPT_MISMATCH');

  assert.equal(evaluateAggroCap(aggroInput({ maxChasers: 4 })).reason,
    'INVALID_CHASE_CAP');
  assert.equal(evaluateAggroCap(aggroInput({ maxChasers: 0 })).reason,
    'INVALID_CHASE_CAP');
});

test('fails closed on getter, throwing Proxy and revoked Proxy', () => {
  const bad = {};
  Object.defineProperty(bad, 'distanceToPlayer', { get() { throw new Error('boom'); } });
  assert.equal(evaluateAggroCap(bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(evaluateRespawnQueue(proxy).ok, false);
  assert.equal(evaluateAggroCap(proxy).ok, false);
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.equal(evaluateAggroCap(revoked.proxy).ok, false);
  assert.equal(evaluateRespawnQueue(revoked.proxy).ok, false);
  assert.equal(seededRespawnDelay(revoked.proxy), null);
});
