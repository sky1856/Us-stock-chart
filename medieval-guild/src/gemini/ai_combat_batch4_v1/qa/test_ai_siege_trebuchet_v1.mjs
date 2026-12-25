import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WALL_DAMAGE_PER_HIT,
  createTrebuchetState,
  stepTrebuchet,
} from '../modules/ai_siege_trebuchet_v1.js';

test('Fires parabolic shot, emits impact warning, damages wall, and reloads', () => {
  let s = createTrebuchetState(600).state;
  const fired = stepTrebuchet(s, { dt: 0.1, fire: true, targetX: 12, targetZ: -8 });
  assert.equal(fired.state.fsm, 'InFlight');
  assert.ok(fired.events.includes('TREBUCHET_FIRED'));
  s = fired.state;

  let events = [];
  for (let i = 0; i < 15; i += 1) {
    const step = stepTrebuchet(s, { dt: 0.25 });
    s = step.state;
    events = events.concat(step.events);
  }
  assert.ok(events.includes('IMPACT_WARNING_ON'));
  assert.ok(events.includes('TREBUCHET_IMPACT'));
  assert.equal(s.wallHp, 600 - WALL_DAMAGE_PER_HIT);
  assert.equal(s.fsm, 'Reloading');
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const s = createTrebuchetState(500).state;
  const bad = {};
  Object.defineProperty(bad, 'dt', { get() { throw new Error('boom'); } });
  assert.equal(stepTrebuchet(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepTrebuchet(s, proxy).ok, false);
});
