import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isNightWindow,
  createNightHeraldState,
  stepNightHerald,
} from '../modules/ai_night_herald_event_v1.js';

test('Night window covers 19:30~06:00 and excludes daytime', () => {
  assert.equal(isNightWindow(19.5), true);
  assert.equal(isNightWindow(23.9), true);
  assert.equal(isNightWindow(5.99), true);
  assert.equal(isNightWindow(6.0), false);
  assert.equal(isNightWindow(12.0), false);
});

test('Delivers 3 decree fragments once per night and vanishes at dawn', () => {
  let s = createNightHeraldState(6101).state;
  const r1 = stepNightHerald(s, { hour: 20.0, nightId: 'n1', deliverFragment: true, preferredSpotId: 'watchtower_alcove' });
  assert.equal(r1.state.fsm, 'WaitingFragment');
  assert.equal(r1.state.activeSpotId, 'watchtower_alcove');
  const r2 = stepNightHerald(r1.state, { hour: 21.0, nightId: 'n1', deliverFragment: true });
  assert.equal(r2.state.decreeStage, 2);
  const r3 = stepNightHerald(r2.state, { hour: 22.0, nightId: 'n1', deliverFragment: true });
  assert.equal(r3.state.fsm, 'Completed');
  assert.ok(r3.events.includes('HERALD_DECREE_COMPLETE:n1'));
  const dawn = stepNightHerald(r3.state, { hour: 6.5, nightId: 'n1' });
  assert.equal(dawn.state.fsm, 'Hidden');
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const s = createNightHeraldState(1).state;
  const bad = {};
  Object.defineProperty(bad, 'hour', { get() { throw new Error('boom'); } });
  assert.equal(stepNightHerald(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepNightHerald(s, proxy).ok, false);
});
