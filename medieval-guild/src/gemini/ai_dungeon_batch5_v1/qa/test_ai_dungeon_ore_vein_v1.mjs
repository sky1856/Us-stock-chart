import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_BLUE_ORE_NODES, createOreVeinState, stepOreVein } from '../modules/ai_dungeon_ore_vein_v1.js';

test('Mines blue ore nodes, enforces daily once cap, and resets on new day', () => {
  let s = createOreVeinState('day_1', 7201).state;
  for (let i = 0; i < MAX_BLUE_ORE_NODES; i += 1) {
    s = stepOreVein(s, { action: 'mine_blue_ore' }).state;
  }
  assert.equal(stepOreVein(s, { action: 'mine_blue_ore' }).reason, 'ORE_NODES_DEPLETED');
  const beat = stepOreVein(s, { action: 'defeat_boss' });
  assert.equal(beat.state.dailyCompleted, true);
  assert.equal(stepOreVein(beat.state, { action: 'defeat_boss' }).reason, 'DAILY_LIMIT_REACHED');
  assert.equal(stepOreVein(beat.state, { action: 'daily_reset', dayKey: 'day_1' }).reason, 'ALREADY_RESET_TODAY');
  const reset = stepOreVein(beat.state, { action: 'daily_reset', dayKey: 'day_2' });
  assert.equal(reset.state.blueOreMined, 0);
  assert.equal(reset.state.dailyCompleted, false);
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const s = createOreVeinState().state;
  const bad = {};
  Object.defineProperty(bad, 'action', { get() { throw new Error('boom'); } });
  assert.equal(stepOreVein(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepOreVein(s, proxy).ok, false);
});
