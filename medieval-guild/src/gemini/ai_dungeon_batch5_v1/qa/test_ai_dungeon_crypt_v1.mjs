import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CRYPT_LOOT_TABLE, createCryptState, stepCrypt } from '../modules/ai_dungeon_crypt_v1.js';

test('Requires iron gate lever before boss fight and drops deterministic loot', () => {
  let s = createCryptState(7301).state;
  assert.equal(stepCrypt(s, { action: 'defeat_boss' }).reason, 'GATE_CLOSED');
  s = stepCrypt(s, { action: 'pull_lever' }).state;
  assert.equal(s.ironGateOpen, true);
  assert.equal(stepCrypt(s, { action: 'pull_lever' }).reason, 'LEVER_ALREADY_PULLED');
  const win = stepCrypt(s, { action: 'defeat_boss' });
  assert.equal(win.state.cleared, true);
  assert.ok(CRYPT_LOOT_TABLE.includes(win.state.drops[0]));
  assert.equal(stepCrypt(win.state, { action: 'defeat_boss' }).reason, 'ALREADY_CLEARED');
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const s = createCryptState().state;
  const bad = {};
  Object.defineProperty(bad, 'action', { get() { throw new Error('boom'); } });
  assert.equal(stepCrypt(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepCrypt(s, proxy).ok, false);
});
