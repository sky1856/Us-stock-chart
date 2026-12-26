import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VERSION,
  SAFE_ZONE_ID,
  VILLAGE_SAFE_ZONE,
  isInsideSafeZone,
  createMobLeashState,
  stepMobLeash,
} from '../modules/ai_village_safe_zone_leash_v1.js';

test('v1.1.0 canonical safe zone: ellipse, bulge, and four gate corridors', () => {
  assert.equal(VERSION, '1.1.0');
  assert.equal(isInsideSafeZone(0, 0), true);
  assert.equal(isInsideSafeZone(25, 0), false);
  assert.equal(isInsideSafeZone(-25, 0), false);
  // Ellipse edge: rx 19.5 at cz, so x=19.4 inside, x=20 outside.
  assert.equal(isInsideSafeZone(19.4, -0.5), true);
  assert.equal(isInsideSafeZone(20, -0.5), false);
  // Bulge at phi 0.58 pushes the palisade out past the plain ellipse.
  const bx = Math.cos(0.58);
  const bz = Math.sin(0.58);
  assert.equal(isInsideSafeZone(bx * 22, -0.5 + bz * 22), true);
  assert.equal(isInsideSafeZone(bx * 24.5, -0.5 + bz * 24.5), false);
  // Every gate corridor counts as inside up to gateDepth, outside beyond it.
  for (const gate of VILLAGE_SAFE_ZONE.gates) {
    const inX = gate.x + gate.dirX * 2;
    const inZ = gate.z + gate.dirZ * 2;
    const outX = gate.x + gate.dirX * 4;
    const outZ = gate.z + gate.dirZ * 4;
    assert.equal(isInsideSafeZone(inX, inZ), true, `${gate.id} corridor`);
    assert.equal(isInsideSafeZone(outX, outZ), false, `${gate.id} beyond corridor`);
  }
  // Margin widens the zone; negative/invalid margin fails closed (blocked).
  assert.equal(isInsideSafeZone(20, -0.5, 1), true);
  assert.equal(isInsideSafeZone(25, 0, -1), true);
  assert.equal(isInsideSafeZone(25, 0, NaN), true);
  assert.equal(isInsideSafeZone(NaN, 0), true);
});

test('Blocks 100% mob entry into village safe zone, resets leash, and regenerates at spawn', () => {
  assert.equal(createMobLeashState(5, 5).reason, 'SPAWN_INSIDE_SAFE_ZONE');
  let s = createMobLeashState(26, 0, 200).state;
  assert.equal(s.safeZoneId, SAFE_ZONE_ID);
  const hurt = stepMobLeash(s, { nextX: 25, nextZ: 0, dt: 0.1, hp: 80, hostReceipt: { hp: 80 } });
  assert.equal(hurt.state.hp, 80);
  const blocked = stepMobLeash(hurt.state, { nextX: 10, nextZ: 0, dt: 0.1 });
  assert.equal(isInsideSafeZone(blocked.state.x, blocked.state.z), false);
  assert.equal(blocked.state.fsm, 'Leashing');
  assert.ok(blocked.events.includes('SAFE_ZONE_BLOCKED'));
  const regen = stepMobLeash(blocked.state, { nextX: 25, nextZ: 0, dt: 4.0 });
  assert.equal(regen.state.x, 26);
  assert.equal(regen.state.z, 0);
  assert.equal(regen.state.hp, 200);
  assert.equal(regen.state.fsm, 'Idle');
});

test('Counterexample: spawn (25,0) -> (0,0) blocks at last outside point, not centre', () => {
  const s = createMobLeashState(25, 0).state;
  const r = stepMobLeash(s, { nextX: 0, nextZ: 0, dt: 0.1 });
  assert.equal(r.ok, true);
  assert.ok(r.events.includes('SAFE_ZONE_BLOCKED'));
  assert.equal(r.state.fsm, 'Leashing');
  assert.ok(r.state.x > 19 && r.state.x < 20, `blocked x=${r.state.x}`);
  assert.equal(isInsideSafeZone(r.state.x, r.state.z), false);
});

test('Counterexample: single step (25,0) -> (-25,0) cannot jump through the zone', () => {
  const s = createMobLeashState(25, 0).state;
  const r = stepMobLeash(s, { nextX: -25, nextZ: 0, dt: 0.1 });
  assert.equal(r.ok, true);
  assert.ok(r.events.includes('SAFE_ZONE_BLOCKED'));
  assert.equal(r.state.fsm, 'Leashing');
  assert.ok(r.state.x > 19, `blocked x=${r.state.x}`);
  assert.equal(isInsideSafeZone(r.state.x, r.state.z), false);
});

test('Segment through a gate corridor is blocked even outside the ellipse', () => {
  const gate = VILLAGE_SAFE_ZONE.gates[0]; // east
  const startX = gate.x + gate.dirX * 6;
  const startZ = gate.z + gate.dirZ * 6;
  const s = createMobLeashState(startX, startZ).state;
  const r = stepMobLeash(s, {
    nextX: gate.x + gate.dirX * 1,
    nextZ: gate.z + gate.dirZ * 1,
    dt: 0.1,
  });
  assert.ok(r.events.includes('SAFE_ZONE_BLOCKED'));
  assert.equal(r.state.fsm, 'Leashing');
  assert.equal(isInsideSafeZone(r.state.x, r.state.z), false);
});

test('Counterexample: safeRadius=0 tampering cannot open the centre', () => {
  const s = createMobLeashState(25, 0).state;
  const tampered = { ...s, safeRadius: 0 };
  const r = stepMobLeash(tampered, { nextX: 0, nextZ: 0, dt: 0.1 });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'INVALID_STATE');
});

test('State consistency: safeZoneId, spawn, position, hp/maxHp, fsm tampering fails closed', () => {
  const s = createMobLeashState(25, 0, 200).state;
  const input = { nextX: 24, nextZ: 0, dt: 0.1 };
  assert.equal(stepMobLeash({ ...s, safeZoneId: 'OTHER' }, input).ok, false);
  assert.equal(stepMobLeash({ ...s, spawnX: 0, spawnZ: 0 }, input).ok, false);
  assert.equal(stepMobLeash({ ...s, x: 0, z: 0 }, input).ok, false);
  assert.equal(stepMobLeash({ ...s, hp: 201 }, input).ok, false);
  assert.equal(stepMobLeash({ ...s, hp: -1 }, input).ok, false);
  assert.equal(stepMobLeash({ ...s, maxHp: 0 }, input).ok, false);
  assert.equal(stepMobLeash({ ...s, fsm: 'Teleport' }, input).ok, false);
  assert.equal(stepMobLeash({ ...s, expansionTierIndex: 9 }, input).ok, false);
  const { safeZoneId, ...missingId } = s;
  assert.equal(stepMobLeash(missingId, input).ok, false);
});

test('Counterexample: hp input without hostReceipt cannot heal (or damage)', () => {
  const s = createMobLeashState(25, 0, 200).state;
  const hurt = stepMobLeash(s, { nextX: 24, nextZ: 0, dt: 0.1, hp: 50, hostReceipt: { hp: 50 } });
  assert.equal(hurt.state.hp, 50);
  const cheat = stepMobLeash(hurt.state, { nextX: 24, nextZ: 0, dt: 0.1, hp: 200 });
  assert.equal(cheat.state.hp, 50);
  assert.ok(cheat.events.includes('HP_INPUT_IGNORED_NO_HOST_RECEIPT'));
  const healed = stepMobLeash(hurt.state, { nextX: 24, nextZ: 0, dt: 0.1, hp: 200, hostReceipt: { hp: 200 } });
  assert.equal(healed.state.hp, 200);
  const mismatched = stepMobLeash(hurt.state, { nextX: 24, nextZ: 0, dt: 0.1, hp: 200, hostReceipt: { hp: 50 } });
  assert.equal(mismatched.ok, false);
});

test('Leash never crosses the safe zone and regen only happens near spawn', () => {
  const base = createMobLeashState(25, 0, 200).state;
  // Mob ended up on the far side, leashing home would cross the village.
  const far = { ...base, fsm: 'Leashing', x: -25, z: 0, hp: 50 };
  const held = stepMobLeash(far, { nextX: -25, nextZ: 0, dt: 10 });
  assert.equal(held.ok, true);
  assert.equal(held.state.fsm, 'Leashing');
  assert.equal(held.state.x, -25);
  assert.equal(held.state.hp, 50, 'no regen away from spawn');
  assert.ok(held.events.includes('LEASH_PATH_BLOCKED'));
  // Host waypoint around the palisade is followed, still no regen.
  const around = stepMobLeash(far, { nextX: -25, nextZ: -25, dt: 10 });
  assert.equal(around.state.z, -25);
  assert.equal(around.state.hp, 50);
  // At spawn, regen ticks up and completes to Idle.
  const home = { ...base, fsm: 'Leashing', hp: 50 };
  const tick = stepMobLeash(home, { nextX: 25, nextZ: 0, dt: 1 });
  assert.equal(tick.state.hp, 100);
  assert.equal(tick.state.fsm, 'Leashing');
  const done = stepMobLeash(tick.state, { nextX: 25, nextZ: 0, dt: 2 });
  assert.equal(done.state.hp, 200);
  assert.equal(done.state.fsm, 'Idle');
});

test('Expansion tiers scale the ellipse and are validated as optional input', () => {
  assert.equal(isInsideSafeZone(24, 0, 0, 0), false);
  assert.equal(isInsideSafeZone(24, 0, 0, 1), true);
  assert.equal(isInsideSafeZone(24, 0, 0, 4), true, 'invalid tier fails closed');
  assert.equal(createMobLeashState(24, 0, 200, 1).reason, 'SPAWN_INSIDE_SAFE_ZONE');
  assert.equal(createMobLeashState(40, 0, 200, 4).ok, false);
  assert.equal(createMobLeashState(40, 0, 200, -1).ok, false);
  assert.equal(createMobLeashState(40, 0, 200, 1.5).ok, false);
  const s = createMobLeashState(40, 0, 200, 1).state;
  assert.equal(s.expansionTierIndex, 1);
  assert.equal(s.safeRadius, 24);
  // A step cannot shrink the zone by claiming a lower tier.
  assert.equal(stepMobLeash(s, { nextX: 39, nextZ: 0, dt: 0.1, expansionTierIndex: 0 }).ok, false);
  assert.equal(stepMobLeash(s, { nextX: 39, nextZ: 0, dt: 0.1, expansionTierIndex: 9 }).ok, false);
  assert.equal(stepMobLeash(s, { nextX: 39, nextZ: 0, dt: 0.1, expansionTierIndex: 1 }).ok, true);
});

test('Fails closed on getter and throwing Proxy inputs and state', () => {
  const s = createMobLeashState(26, 0).state;
  const bad = {};
  Object.defineProperty(bad, 'nextX', { get() { throw new Error('boom'); } });
  assert.equal(stepMobLeash(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepMobLeash(s, proxy).ok, false);
  assert.equal(stepMobLeash(proxy, { nextX: 25, nextZ: 0, dt: 0.1 }).ok, false);
  let getterCalled = false;
  const getterState = { ...s };
  Object.defineProperty(getterState, 'fsm', {
    get() { getterCalled = true; return 'Chase'; },
  });
  assert.equal(stepMobLeash(getterState, { nextX: 25, nextZ: 0, dt: 0.1 }).ok, false);
  assert.equal(getterCalled, false);
  const badReceipt = new Proxy({}, { ownKeys() { throw new Error('trap'); } });
  assert.equal(
    stepMobLeash(s, { nextX: 25, nextZ: 0, dt: 0.1, hp: 200, hostReceipt: badReceipt }).ok,
    false,
  );
});
