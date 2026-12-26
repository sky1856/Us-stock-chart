import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMountState, stepMount } from '../modules/ai_mount_old_warhorse_v1.js';

test('Unlocks mount on scout_captain, mounts outside village, auto-dismounts on village entry', () => {
  let s = createMountState().state;
  assert.equal(stepMount(s, { action: 'summon' }).reason, 'MOUNT_LOCKED');
  assert.equal(stepMount(s, { action: 'unlock_after_boss', bossId: 'wrong' }).reason, 'WRONG_BOSS_ID');
  s = stepMount(s, { action: 'unlock_after_boss', bossId: 'scout_captain' }).state;
  assert.equal(stepMount(s, { action: 'summon' }).reason, 'CANNOT_SUMMON_IN_VILLAGE');
  s = stepMount(s, { action: 'leave_village' }).state;
  s = stepMount(s, { action: 'summon' }).state;
  s = stepMount(s, { action: 'mount' }).state;
  assert.equal(s.mounted, true);
  assert.equal(s.speedMultiplier, 1.65);
  const enter = stepMount(s, { action: 'enter_village' });
  assert.equal(enter.state.mounted, false);
  assert.ok(enter.events.includes('AUTO_DISMOUNT_VILLAGE'));
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const s = createMountState().state;
  const bad = {};
  Object.defineProperty(bad, 'action', { get() { throw new Error('boom'); } });
  assert.equal(stepMount(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepMount(s, proxy).ok, false);
});
