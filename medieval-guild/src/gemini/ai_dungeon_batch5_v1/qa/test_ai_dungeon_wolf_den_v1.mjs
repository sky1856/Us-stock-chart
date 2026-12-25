import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWolfDenState, stepWolfDen } from '../modules/ai_dungeon_wolf_den_v1.js';

test('Progresses through 3 non-linear zones, defeats ash_fang, claims chest once, opens portal', () => {
  let s = createWolfDenState(1000).state;
  s = stepWolfDen(s, { action: 'enter_fork' }).state;
  assert.equal(s.zone, 'curved_stream_fork');
  assert.equal(stepWolfDen(s, { action: 'enter_boss' }).ok, false);
  s = stepWolfDen(s, { action: 'clear_fork' }).state;
  s = stepWolfDen(s, { action: 'enter_boss' }).state;
  assert.equal(s.zone, 'boss_hall');
  const tel = stepWolfDen(s, { action: 'boss_telegraph' });
  assert.ok(tel.events.includes('ASH_FANG_RED_TELEGRAPH'));
  const kill = stepWolfDen(tel.state, { action: 'boss_damage', damage: 1200 });
  assert.equal(kill.state.cleared, true);
  assert.equal(kill.state.returnPortalOpen, true);
  const chest = stepWolfDen(kill.state, { action: 'claim_chest' });
  assert.equal(chest.state.chestClaimed, true);
  assert.equal(stepWolfDen(chest.state, { action: 'claim_chest' }).reason, 'CHEST_ALREADY_CLAIMED');
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const s = createWolfDenState().state;
  const bad = {};
  Object.defineProperty(bad, 'action', { get() { throw new Error('boom'); } });
  assert.equal(stepWolfDen(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepWolfDen(s, proxy).ok, false);
});
