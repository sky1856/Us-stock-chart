import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VERSION,
  SAFE_ZONE_ID,
  VILLAGE_SAFE_ZONE,
  DEFAULT_MOB_RADIUS,
  isInsideSafeZone,
  createMobLeashState,
  stepMobLeash,
} from '../modules/ai_village_safe_zone_leash_v1.js';

const IDENTITY = { accountId: 'account-1', mobId: 'mob-1' };
// Host consumption-ledger port fixture: each eventId consumes once.
function makeHostPort() {
  const consumed = new Set();
  return {
    consumed,
    consumeHpReceipt(event) {
      if (consumed.has(event.eventId)) return false;
      consumed.add(event.eventId);
      return true;
    },
  };
}
let hpSeq = 0;
function hpReceipt(hp, overrides = {}) {
  hpSeq += 1;
  return {
    kind: 'mob_hp', eventId: `hp-event-${hpSeq}`,
    accountId: IDENTITY.accountId, mobId: IDENTITY.mobId, hp, ...overrides,
  };
}
function revokedProxy() {
  const p = Proxy.revocable({}, {});
  p.revoke();
  return p.proxy;
}

test('v1.2.0 canonical safe zone: ellipse, bulge, and four gate corridors', () => {
  assert.equal(VERSION, '1.2.0');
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
  let s = createMobLeashState(26, 0, 200, IDENTITY).state;
  assert.equal(s.safeZoneId, SAFE_ZONE_ID);
  assert.equal(s.mobRadius, DEFAULT_MOB_RADIUS);
  const port = makeHostPort();
  const hurt = stepMobLeash(s, {
    nextX: 25, nextZ: 0, dt: 0.1, hp: 80, hostReceipt: hpReceipt(80), hostPort: port,
  });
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
  assert.equal(stepMobLeash({ ...s, mobRadius: -1 }, input).ok, false);
  assert.equal(stepMobLeash({ ...s, mobRadius: 99 }, input).ok, false);
  assert.equal(stepMobLeash({ ...s, accountId: 'account-1' }, input).ok, false, 'half identity');
  assert.equal(
    stepMobLeash({ ...s, consumedHpEventIds: ['ev-1', 'ev-1'] }, input).ok, false,
  );
  assert.equal(stepMobLeash({ ...s, x: 19.8, z: 0 }, input).ok, false, 'position in margin');
  const { safeZoneId, ...missingId } = s;
  assert.equal(stepMobLeash(missingId, input).ok, false);
});

test('Counterexample: hp input without hostReceipt cannot heal (or damage)', () => {
  const s = createMobLeashState(25, 0, 200, IDENTITY).state;
  const port = makeHostPort();
  const hurt = stepMobLeash(s, {
    nextX: 24, nextZ: 0, dt: 0.1, hp: 50, hostReceipt: hpReceipt(50), hostPort: port,
  });
  assert.equal(hurt.state.hp, 50);
  const cheat = stepMobLeash(hurt.state, { nextX: 24, nextZ: 0, dt: 0.1, hp: 200 });
  assert.equal(cheat.state.hp, 50);
  assert.ok(cheat.events.includes('HP_INPUT_IGNORED_NO_HOST_RECEIPT'));
});

test('닷 반례 v1.2.0: 자칭 receipt({}, true, fake)는 hp 1->200 불가, 포트+바인딩+1회 소비 필수', () => {
  const base = createMobLeashState(25, 0, 200, IDENTITY).state;
  const s = { ...base, hp: 1 };
  const port = makeHostPort();
  // Self-claimed receipts of every shape are rejected, even with a port.
  for (const fake of [{}, true, 'fake', { hp: 200 }, 200, []]) {
    const r = stepMobLeash(s, {
      nextX: 25, nextZ: 0, dt: 0, hp: 200, hostReceipt: fake, hostPort: port,
    });
    assert.equal(r.ok, false, JSON.stringify(fake));
    assert.equal(r.reason, 'INVALID_HOST_RECEIPT');
  }
  // Structurally valid receipt but no host port: still self-claimed.
  const receipt = hpReceipt(200);
  assert.equal(
    stepMobLeash(s, { nextX: 25, nextZ: 0, dt: 0, hp: 200, hostReceipt: receipt }).reason,
    'HOST_PORT_REQUIRED',
  );
  // Binding: wrong account / mob / hp, and out-of-range hp, never consume.
  for (const [rc, reason] of [
    [hpReceipt(200, { accountId: 'account-2' }), 'RECEIPT_IDENTITY_MISMATCH'],
    [hpReceipt(200, { mobId: 'mob-2' }), 'RECEIPT_IDENTITY_MISMATCH'],
    [hpReceipt(199), 'RECEIPT_HP_MISMATCH'],
    [hpReceipt(201), 'RECEIPT_HP_MISMATCH'],
  ]) {
    const hp = rc.hp === 199 ? 200 : rc.hp;
    const r = stepMobLeash(s, {
      nextX: 25, nextZ: 0, dt: 0, hp, hostReceipt: rc, hostPort: port,
    });
    assert.equal(r.ok, false);
    assert.equal(r.reason, reason);
  }
  assert.equal(port.consumed.size, 0, 'rejected receipts must not consume');
  // Port must return exactly true; false / truthy / throwing all reject.
  for (const [badPort, reason] of [
    [{ consumeHpReceipt: () => false }, 'HOST_RECEIPT_NOT_CONSUMED'],
    [{ consumeHpReceipt: () => ({}) }, 'HOST_RECEIPT_NOT_CONSUMED'],
    [{ consumeHpReceipt: () => { throw new Error('ledger down'); } }, 'HOST_PORT_ERROR'],
    [{}, 'HOST_PORT_INVALID'],
    ['port', 'HOST_PORT_INVALID'],
  ]) {
    const r = stepMobLeash(s, {
      nextX: 25, nextZ: 0, dt: 0, hp: 200, hostReceipt: hpReceipt(200), hostPort: badPort,
    });
    assert.equal(r.ok, false);
    assert.equal(r.reason, reason);
  }
  // Valid bound receipt + consuming port applies exactly once.
  const healed = stepMobLeash(s, {
    nextX: 25, nextZ: 0, dt: 0, hp: 200, hostReceipt: receipt, hostPort: port,
  });
  assert.equal(healed.ok, true);
  assert.equal(healed.state.hp, 200);
  assert.deepEqual(healed.state.consumedHpEventIds, [receipt.eventId]);
  assert.ok(healed.events.includes('HOST_HP_APPLIED'));
  // Replay in the same state lineage is rejected before the port is asked,
  // even by a port that would happily consume again.
  const hurtAgain = { ...healed.state, hp: 1 };
  const replay = stepMobLeash(hurtAgain, {
    nextX: 25, nextZ: 0, dt: 0, hp: 200, hostReceipt: receipt,
    hostPort: { consumeHpReceipt: () => true },
  });
  assert.equal(replay.ok, false);
  assert.equal(replay.reason, 'RECEIPT_EVENT_DUPLICATE');
  // Replay against a fresh lineage is rejected by the port ledger itself.
  const replay2 = stepMobLeash(s, {
    nextX: 25, nextZ: 0, dt: 0, hp: 200, hostReceipt: receipt, hostPort: port,
  });
  assert.equal(replay2.ok, false);
  assert.equal(replay2.reason, 'HOST_RECEIPT_NOT_CONSUMED');
  // No identity on the state: no receipt can bind, HP change impossible.
  const anonymous = { ...createMobLeashState(25, 0, 200).state, hp: 1 };
  assert.equal(
    stepMobLeash(anonymous, {
      nextX: 25, nextZ: 0, dt: 0, hp: 200, hostReceipt: hpReceipt(200), hostPort: makeHostPort(),
    }).reason,
    'HOST_IDENTITY_REQUIRED',
  );
  // Unchanged hp does not consume the event.
  const port2 = makeHostPort();
  const same = stepMobLeash(base, {
    nextX: 25, nextZ: 0, dt: 0, hp: 200, hostReceipt: hpReceipt(200), hostPort: port2,
  });
  assert.equal(same.ok, true);
  assert.ok(same.events.includes('HOST_HP_UNCHANGED'));
  assert.equal(port2.consumed.size, 0);
  assert.deepEqual(same.state.consumedHpEventIds, []);
});

test('닷 반례 v1.2.0: 경계 접선 슬리버는 샘플링 없이 차단, 몹 반경 포함, 최종 위치 재검증', () => {
  const z = -18.999999999;
  assert.equal(isInsideSafeZone(0, z), true, 'segment midpoint is inside');
  // Default mob radius: the start point already overlaps the zone margin.
  assert.equal(createMobLeashState(-1.001, z, 200).reason, 'SPAWN_INSIDE_SAFE_ZONE');
  // Point mob (radius 0): the tangent segment still cannot slip through.
  const t = createMobLeashState(-1.001, z, 200, { mobRadius: 0 });
  assert.equal(t.ok, true);
  const step = stepMobLeash(t.state, { nextX: 0.102, nextZ: z, dt: 0.1 });
  assert.equal(step.ok, true);
  assert.equal(step.state.fsm, 'Leashing');
  assert.ok(step.events.includes('SAFE_ZONE_BLOCKED'));
  assert.ok(step.state.x < 0, `held before entry, x=${step.state.x}`);
  assert.equal(isInsideSafeZone(step.state.x, step.state.z), false);
  // Final position inside the mob-radius margin (but outside the bare
  // zone) is blocked and held outside the margin.
  const s = createMobLeashState(25, 0, 200).state;
  assert.equal(isInsideSafeZone(19.8, 0), false);
  assert.equal(isInsideSafeZone(19.8, 0, DEFAULT_MOB_RADIUS), true);
  const marginStep = stepMobLeash(s, { nextX: 19.8, nextZ: 0, dt: 0.1 });
  assert.equal(marginStep.state.fsm, 'Leashing');
  assert.equal(isInsideSafeZone(marginStep.state.x, marginStep.state.z, DEFAULT_MOB_RADIUS), false);
  // A mob held exactly on the margin boundary can still move away
  // (leash home) instead of being conservatively stuck.
  const depart = stepMobLeash(marginStep.state, { nextX: 30, nextZ: 0, dt: 0.1 });
  assert.equal(depart.ok, true);
  assert.equal(depart.state.x, 25);
  assert.equal(depart.state.fsm, 'Idle');
  // Spawn overlapping the margin is rejected; clear spawn is fine.
  assert.equal(createMobLeashState(19.8, 0, 200).reason, 'SPAWN_INSIDE_SAFE_ZONE');
  assert.equal(createMobLeashState(19.8, 0, 200, { mobRadius: 0 }).ok, true);
  assert.equal(createMobLeashState(25, 0, 200, { mobRadius: -1 }).ok, false);
  assert.equal(createMobLeashState(25, 0, 200, { mobRadius: NaN }).ok, false);
  // Grazing parallel move just outside the margin still chases.
  const graze = stepMobLeash(
    createMobLeashState(-10, -22.5, 200).state,
    { nextX: 10, nextZ: -22.5, dt: 0.1 },
  );
  assert.equal(graze.state.fsm, 'Chase');
  assert.equal(graze.state.x, 10);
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

test('닷 반례 v1.2.0: revoked Proxy 입력은 예외 전파 없이 fail-closed', () => {
  const s = createMobLeashState(25, 0, 200, IDENTITY).state;
  const hurt = { ...s, hp: 1 };
  const cases = [
    () => stepMobLeash(revokedProxy(), { nextX: 24, nextZ: 0, dt: 0.1 }),
    () => stepMobLeash(s, revokedProxy()),
    () => stepMobLeash(hurt, {
      nextX: 25, nextZ: 0, dt: 0, hp: 200, hostReceipt: revokedProxy(), hostPort: makeHostPort(),
    }),
    () => stepMobLeash(hurt, {
      nextX: 25, nextZ: 0, dt: 0, hp: 200, hostReceipt: hpReceipt(200), hostPort: revokedProxy(),
    }),
    () => createMobLeashState(25, 0, 200, revokedProxy()),
    () => stepMobLeash({ ...s, consumedHpEventIds: revokedProxy() }, { nextX: 24, nextZ: 0, dt: 0.1 }),
  ];
  for (const run of cases) {
    let r;
    assert.doesNotThrow(() => { r = run(); });
    assert.equal(r.ok, false);
  }
  assert.equal(isInsideSafeZone(25, 0, revokedProxy()), true, 'blocked');
});
