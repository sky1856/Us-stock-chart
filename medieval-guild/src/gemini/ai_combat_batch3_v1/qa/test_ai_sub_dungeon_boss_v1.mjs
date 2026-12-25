import assert from 'node:assert/strict';
import {
  DUNGEON_BOSSES,
  createSubDungeonBossState,
  stepSubDungeonBoss,
} from '../modules/ai_sub_dungeon_boss_v1.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('Supports both sub-dungeons and rejects prototype keys', () => {
  assert.equal(createSubDungeonBossState('forgotten_crypt').ok, true);
  assert.equal(createSubDungeonBossState('hidden_vein').ok, true);
  assert.equal(createSubDungeonBossState('constructor').ok, false);
  assert.equal(createSubDungeonBossState('__proto__').ok, false);
});

test('Transitions to phase 2 at 50% HP and enters Dead at 0 HP', () => {
  const maxHp = DUNGEON_BOSSES.forgotten_crypt.maxHp;
  let s = createSubDungeonBossState('forgotten_crypt', 11).state;
  const p2 = stepSubDungeonBoss(s, { dt: 0.1, damageTaken: maxHp * 0.5, engage: true });
  assert.equal(p2.state.phase, 2);
  assert.ok(p2.events.includes('ENTER_PHASE_2'));
  const dead = stepSubDungeonBoss(p2.state, { dt: 0.1, damageTaken: maxHp });
  assert.equal(dead.state.fsm, 'Dead');
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const s = createSubDungeonBossState('hidden_vein', 3).state;
  const bad = {};
  Object.defineProperty(bad, 'dt', { get() { throw new Error('boom'); } });
  assert.equal(stepSubDungeonBoss(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepSubDungeonBoss(s, proxy).ok, false);
});

console.log(`AI_SUB_DUNGEON_BOSS_V1_QA_TOTAL: ${passed}/3 PASS`);
