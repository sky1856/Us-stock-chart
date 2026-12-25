import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isInsideSafeZone, createMobLeashState, stepMobLeash } from '../modules/ai_village_safe_zone_leash_v1.js';

test('Blocks 100% mob entry into village safe zone, resets leash, and regenerates at spawn', () => {
  assert.equal(createMobLeashState(5, 5).reason, 'SPAWN_INSIDE_SAFE_ZONE');
  let s = createMobLeashState(26, 0, 200).state;
  const blocked = stepMobLeash(s, { nextX: 10, nextZ: 0, dt: 0.1, hp: 80 });
  assert.equal(isInsideSafeZone(blocked.state.x, blocked.state.z), false);
  assert.equal(blocked.state.fsm, 'Leashing');
  assert.ok(blocked.events.includes('SAFE_ZONE_BLOCKED'));
  const regen = stepMobLeash(blocked.state, { nextX: 25, nextZ: 0, dt: 4.0, hp: 80 });
  assert.equal(regen.state.hp, 200);
  assert.equal(regen.state.fsm, 'Idle');
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const s = createMobLeashState(26, 0).state;
  const bad = {};
  Object.defineProperty(bad, 'nextX', { get() { throw new Error('boom'); } });
  assert.equal(stepMobLeash(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepMobLeash(s, proxy).ok, false);
});
