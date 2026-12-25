import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDungeonPuzzleState, stepDungeonPuzzle } from '../modules/ai_dungeon_puzzle_lever_v1.js';

test('Gates hidden room behind fork, shortcut behind iron gate lever, and lights brazier once', () => {
  let s = createDungeonPuzzleState('forgotten_crypt').state;
  assert.equal(stepDungeonPuzzle(s, { action: 'unlock_hidden_room' }).reason, 'FORK_NOT_VISITED');
  assert.equal(stepDungeonPuzzle(s, { action: 'open_shortcut' }).reason, 'GATE_CLOSED');
  s = stepDungeonPuzzle(s, { action: 'visit_fork' }).state;
  s = stepDungeonPuzzle(s, { action: 'unlock_hidden_room' }).state;
  assert.equal(s.hiddenRoomUnlocked, true);
  s = stepDungeonPuzzle(s, { action: 'pull_lever' }).state;
  s = stepDungeonPuzzle(s, { action: 'open_shortcut' }).state;
  assert.equal(s.shortcutOpen, true);
  s = stepDungeonPuzzle(s, { action: 'light_brazier' }).state;
  assert.equal(s.brazierLit, true);
  assert.equal(stepDungeonPuzzle(s, { action: 'light_brazier' }).reason, 'BRAZIER_ALREADY_LIT');
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const s = createDungeonPuzzleState().state;
  const bad = {};
  Object.defineProperty(bad, 'action', { get() { throw new Error('boom'); } });
  assert.equal(stepDungeonPuzzle(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepDungeonPuzzle(s, proxy).ok, false);
});
