import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VERSION, createMountState, stepMount, validateMountState,
} from '../modules/ai_mount_old_warhorse_v1.js';

let serial = 0;
function unlockReceipt(overrides = {}) {
  serial += 1;
  return {
    id: `receipt-${serial}`, kind: 'boss_defeated', serial,
    bossId: 'scout_captain', zoneId: 'watchtower', ...overrides,
  };
}
function hostReceipt(action, inVillage, zoneId, overrides = {}) {
  serial += 1;
  return {
    id: `receipt-${serial}`, kind: 'mount_host_state', serial,
    action, inVillage, zoneId, ...overrides,
  };
}
function unlockedState() {
  serial = 0;
  return stepMount(createMountState().state, {
    action: 'unlock_after_boss', hostReceipt: unlockReceipt(),
  }).state;
}

test('v1.1.0 unlock requires boss-defeated receipt; mount flow + auto dismount', () => {
  assert.equal(VERSION, '1.1.0');
  serial = 0;
  let s = createMountState().state;
  assert.equal(stepMount(s, {
    action: 'summon', hostReceipt: hostReceipt('summon', false, 'hunting_field'),
  }).reason, 'MOUNT_LOCKED');
  assert.equal(stepMount(s, {
    action: 'unlock_after_boss', hostReceipt: unlockReceipt({ bossId: 'wrong' }),
  }).reason, 'WRONG_BOSS_ID');
  assert.equal(stepMount(s, {
    action: 'unlock_after_boss', hostReceipt: unlockReceipt({ zoneId: 'village' }),
  }).reason, 'WRONG_UNLOCK_ZONE');

  s = stepMount(s, { action: 'unlock_after_boss', hostReceipt: unlockReceipt() }).state;
  assert.equal(s.unlocked, true);
  assert.ok(s.unlockReceiptId);
  assert.equal(stepMount(s, {
    action: 'unlock_after_boss', hostReceipt: unlockReceipt(),
  }).reason, 'ALREADY_UNLOCKED');

  assert.equal(stepMount(s, {
    action: 'summon', hostReceipt: hostReceipt('summon', true, 'village'),
  }).reason, 'CANNOT_SUMMON_IN_VILLAGE');
  s = stepMount(s, {
    action: 'leave_village', hostReceipt: hostReceipt('leave_village', false, 'meadow'),
  }).state;
  assert.equal(stepMount(s, {
    action: 'mount', hostReceipt: hostReceipt('mount', false, 'meadow'),
  }).reason, 'NOT_SUMMONED');
  s = stepMount(s, {
    action: 'summon', hostReceipt: hostReceipt('summon', false, 'meadow'),
  }).state;
  assert.equal(stepMount(s, {
    action: 'summon', hostReceipt: hostReceipt('summon', false, 'meadow'),
  }).reason, 'ALREADY_SUMMONED');
  s = stepMount(s, {
    action: 'mount', hostReceipt: hostReceipt('mount', false, 'meadow'),
  }).state;
  assert.equal(s.mounted, true);
  assert.equal(s.speedMultiplier, 1.65);
  assert.equal(stepMount(s, {
    action: 'mount', hostReceipt: hostReceipt('mount', false, 'meadow'),
  }).reason, 'ALREADY_MOUNTED');

  const enter = stepMount(s, {
    action: 'enter_village',
    hostReceipt: hostReceipt('enter_village', true, 'village_square'),
  });
  assert.equal(enter.state.mounted, false);
  assert.equal(enter.state.summoned, false);
  assert.equal(enter.state.speedMultiplier, 1.0);
  assert.ok(enter.events.includes('AUTO_DISMOUNT_VILLAGE'));
});

test('DOT: bossId string alone does not unlock; inVillage string rejected', () => {
  serial = 100;
  const s = createMountState().state;
  assert.equal(stepMount(s, {
    action: 'unlock_after_boss', bossId: 'scout_captain',
  }).ok, false);
  assert.equal(stepMount(s, { action: 'unlock_after_boss' }).ok, false);

  const unlocked = unlockedState();
  serial = 100;
  for (const badFlag of ['true', 'false', 1, 0, null]) {
    const result = stepMount(unlocked, {
      action: 'summon',
      hostReceipt: hostReceipt('summon', badFlag, 'village'),
    });
    assert.equal(result.ok, false, `inVillage=${String(badFlag)}`);
    assert.equal(result.reason, 'INVALID_IN_VILLAGE_FLAG');
  }
  // zone과 플래그 불일치, 미지 zone, receipt 재사용(serial 역행) 거부.
  assert.equal(stepMount(unlocked, {
    action: 'summon', hostReceipt: hostReceipt('summon', false, 'village'),
  }).reason, 'HOST_RECEIPT_MISMATCH');
  assert.equal(stepMount(unlocked, {
    action: 'summon', hostReceipt: hostReceipt('summon', false, 'unknown_zone'),
  }).reason, 'UNKNOWN_ZONE');
  assert.equal(stepMount(unlocked, {
    action: 'summon',
    hostReceipt: hostReceipt('summon', false, 'meadow', { serial: 1 }),
  }).reason, 'STALE_HOST_SERIAL');
});

test('DOT: forged mount state fails closed', () => {
  const s = createMountState().state;
  assert.equal(validateMountState({ ...s, mountId: 'evil_horse' }).ok, false);
  assert.equal(validateMountState({ ...s, unlocked: true }).ok, false);
  assert.equal(validateMountState({
    ...s, mounted: true, speedMultiplier: 1.65,
  }).ok, false);
  assert.equal(validateMountState({ ...s, speedMultiplier: 9 }).ok, false);
  assert.equal(validateMountState({ ...s, inVillage: 'true' }).ok, false);
  assert.equal(validateMountState(s).ok, true);
  assert.equal(stepMount({ ...s, unlocked: true }, {
    action: 'summon',
    hostReceipt: {
      id: 'r', kind: 'mount_host_state', serial: 9,
      action: 'summon', inVillage: false, zoneId: 'meadow',
    },
  }).ok, false);
});

test('fails closed on getter, throwing Proxy and revoked Proxy (state and input)', () => {
  const s = createMountState().state;
  const bad = {};
  Object.defineProperty(bad, 'action', { get() { throw new Error('boom'); } });
  assert.equal(stepMount(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepMount(s, proxy).ok, false);
  assert.equal(stepMount(proxy, { action: 'summon' }).ok, false);
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.equal(stepMount(revoked.proxy, { action: 'summon' }).ok, false);
  assert.equal(stepMount(s, revoked.proxy).ok, false);
  assert.equal(validateMountState(revoked.proxy).ok, false);
  const getterState = { ...s };
  Object.defineProperty(getterState, 'unlocked', { get() { throw new Error('boom'); } });
  assert.equal(stepMount(getterState, { action: 'summon' }).ok, false);
});
