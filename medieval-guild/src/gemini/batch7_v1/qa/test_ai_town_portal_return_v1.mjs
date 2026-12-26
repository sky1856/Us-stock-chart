import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VERSION, VILLAGE_RETURN_SPAWN,
  createTownPortalState, stepTownPortal, validateTownPortalState,
} from '../modules/ai_town_portal_return_v1.js';

let serial = 0;
function receipt(action, bound = {}, overrides = {}) {
  serial += 1;
  return {
    id: `receipt-${serial}`, kind: 'portal_host_state', serial, action,
    ...bound, ...overrides,
  };
}
function startChannel(state, currentZone) {
  return stepTownPortal(state, {
    action: 'start_channel', currentZone,
    hostReceipt: receipt('start_channel', {
      currentZone, cooldownRemainingSec: state.cooldownRemainingSec,
    }),
  });
}
function tick(state, dt) {
  return stepTownPortal(state, {
    action: 'tick', dt, hostReceipt: receipt('tick', { dt }),
  });
}
function takeDamage(state, damage = 5) {
  return stepTownPortal(state, {
    action: 'take_damage', hostReceipt: receipt('take_damage', { damage }),
  });
}

test('v1.1.0 damage cancels, 3s channel teleports, 30s cooldown', () => {
  assert.equal(VERSION, '1.1.0');
  assert.deepEqual({ ...VILLAGE_RETURN_SPAWN }, { x: 0, z: 0, zoneId: 'village_square' });
  serial = 0;
  let s = createTownPortalState().state;
  assert.equal(startChannel(s, 'village_square').reason, 'ALREADY_IN_VILLAGE');
  s = startChannel(s, 'dungeon_crypt').state;
  assert.equal(s.channeling, true);
  assert.ok(s.channelReceiptId);
  const hit = takeDamage(s);
  assert.equal(hit.state.channeling, false);
  assert.ok(hit.events.includes('PORTAL_CANCELLED_BY_DAMAGE'));
  assert.equal(takeDamage(hit.state).reason, 'NOT_CHANNELING');

  s = startChannel(hit.state, 'dungeon_crypt').state;
  s = tick(s, 1).state;
  s = tick(s, 1).state;
  assert.equal(s.channelElapsedSec, 2);
  const done = tick(s, 1);
  assert.ok(done.events.includes('PORTAL_TELEPORT_TO_VILLAGE'));
  assert.equal(done.state.cooldownRemainingSec, 30.0);
  assert.equal(done.state.lastZoneId, 'village_square');
  assert.deepEqual({ ...done.state.returnSpawn }, { x: 0, z: 0, zoneId: 'village_square' });
  assert.equal(startChannel(done.state, 'hunting_field').reason, 'PORTAL_ON_COOLDOWN');

  let cooled = done.state;
  for (let i = 0; i < 30; i += 1) cooled = tick(cooled, 1).state;
  assert.equal(cooled.cooldownRemainingSec, 0);
  assert.equal(startChannel(cooled, 'hunting_field').ok, true);
});

test('DOT: unknown zone cannot start, then teleport', () => {
  serial = 100;
  const s = createTownPortalState().state;
  for (const badZone of ['unknown', 'Village_Square', '', 123, null, undefined]) {
    const result = startChannel(s, badZone);
    assert.equal(result.ok, false, `zone=${String(badZone)}`);
    assert.equal(result.reason, 'UNKNOWN_ZONE');
  }
  assert.equal(startChannel(s, 'village').reason, 'ALREADY_IN_VILLAGE');
  // receipt 없는 시작/zone 불일치 receipt 거부.
  assert.equal(stepTownPortal(s, {
    action: 'start_channel', currentZone: 'hunting_field',
  }).ok, false);
  assert.equal(stepTownPortal(s, {
    action: 'start_channel', currentZone: 'hunting_field',
    hostReceipt: receipt('start_channel', {
      currentZone: 'dungeon_crypt', cooldownRemainingSec: 0,
    }),
  }).reason, 'HOST_RECEIPT_MISMATCH');
});

test('DOT: forged channeling/elapsed state and dt=0 cannot teleport', () => {
  serial = 200;
  const s = createTownPortalState().state;
  const forgedElapsed = { ...s, channeling: true, channelElapsedSec: 3 };
  assert.equal(validateTownPortalState(forgedElapsed).ok, false);
  assert.equal(tick(forgedElapsed, 0).ok, false);
  const forgedNoReceipt = { ...s, channeling: true, channelElapsedSec: 2.9 };
  assert.equal(validateTownPortalState(forgedNoReceipt).ok, false);
  assert.equal(tick(forgedNoReceipt, 1).ok, false);
  assert.equal(validateTownPortalState({
    ...s, returnSpawn: { x: 99, z: 99, zoneId: 'village_square' },
  }).ok, false);
  assert.equal(validateTownPortalState({ ...s, cooldownRemainingSec: 31 }).ok, false);
  assert.equal(validateTownPortalState(s).ok, true);

  const channeling = startChannel(s, 'hunting_field').state;
  assert.equal(tick(channeling, 0).reason, 'INVALID_DT');
  assert.equal(tick(channeling, 3).reason, 'INVALID_DT');
  assert.equal(tick(channeling, -1).reason, 'INVALID_DT');
  assert.equal(stepTownPortal(channeling, {
    action: 'tick', dt: 1,
    hostReceipt: receipt('tick', { dt: 0.5 }),
  }).reason, 'HOST_RECEIPT_MISMATCH');
  assert.equal(stepTownPortal(channeling, {
    action: 'tick', dt: 1,
    hostReceipt: receipt('tick', { dt: 1 }, { serial: 1 }),
  }).reason, 'STALE_HOST_SERIAL');
  assert.equal(takeDamage(channeling, 0).reason, 'INVALID_DAMAGE');
});

test('fails closed on getter, throwing Proxy and revoked Proxy (state and input)', () => {
  const s = createTownPortalState().state;
  const bad = {};
  Object.defineProperty(bad, 'action', { get() { throw new Error('boom'); } });
  assert.equal(stepTownPortal(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepTownPortal(s, proxy).ok, false);
  assert.equal(stepTownPortal(proxy, { action: 'tick' }).ok, false);
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.equal(stepTownPortal(revoked.proxy, { action: 'tick' }).ok, false);
  assert.equal(stepTownPortal(s, revoked.proxy).ok, false);
  assert.equal(validateTownPortalState(revoked.proxy).ok, false);
  const getterState = { ...s };
  Object.defineProperty(getterState, 'channeling', { get() { throw new Error('boom'); } });
  assert.equal(stepTownPortal(getterState, { action: 'tick' }).ok, false);
});
