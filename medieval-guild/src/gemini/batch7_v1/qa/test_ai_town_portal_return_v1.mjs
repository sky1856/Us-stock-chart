import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTownPortalState, stepTownPortal } from '../modules/ai_town_portal_return_v1.js';

test('Cancels channel on damage, teleports after 3s, and applies 30s cooldown', () => {
  let s = createTownPortalState().state;
  assert.equal(stepTownPortal(s, { action: 'start_channel', currentZone: 'village_square' }).reason, 'ALREADY_IN_VILLAGE');
  s = stepTownPortal(s, { action: 'start_channel', currentZone: 'dungeon_crypt' }).state;
  const hit = stepTownPortal(s, { action: 'take_damage' });
  assert.equal(hit.state.channeling, false);
  assert.ok(hit.events.includes('PORTAL_CANCELLED_BY_DAMAGE'));
  s = stepTownPortal(hit.state, { action: 'start_channel', currentZone: 'dungeon_crypt' }).state;
  const done = stepTownPortal(s, { action: 'tick', dt: 3.0 });
  assert.ok(done.events.includes('PORTAL_TELEPORT_TO_VILLAGE'));
  assert.equal(done.state.cooldownRemainingSec, 30.0);
  assert.equal(stepTownPortal(done.state, { action: 'start_channel', currentZone: 'hunting_field' }).reason, 'PORTAL_ON_COOLDOWN');
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const s = createTownPortalState().state;
  const bad = {};
  Object.defineProperty(bad, 'action', { get() { throw new Error('boom'); } });
  assert.equal(stepTownPortal(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepTownPortal(s, proxy).ok, false);
});
