import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateResidentDay, createSettlerState, advanceSettler } from '../modules/ai_resident_npc_daily_v1.js';

test('Assigns all 5 residents across day/sunset/night and settles 1 household', () => {
  const day = evaluateResidentDay({ hour: 10 });
  assert.equal(day.timeBand, 'day');
  assert.equal(day.assignments.length, 5);
  const night = evaluateResidentDay({ hour: 22 });
  assert.equal(night.timeBand, 'night');
  assert.equal(night.assignments.find((n) => n.id === 'bran').activity, 'inn_hearth');

  let s = createSettlerState().state;
  assert.equal(advanceSettler(s, { action: 'complete_settlement' }).reason, 'INVALID_TRANSITION');
  s = advanceSettler(s, { action: 'assign_house' }).state;
  s = advanceSettler(s, { action: 'complete_settlement' }).state;
  assert.equal(s.stage, 'settled');
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const bad = {};
  Object.defineProperty(bad, 'hour', { get() { throw new Error('boom'); } });
  assert.equal(evaluateResidentDay(bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(evaluateResidentDay(proxy).ok, false);
});
