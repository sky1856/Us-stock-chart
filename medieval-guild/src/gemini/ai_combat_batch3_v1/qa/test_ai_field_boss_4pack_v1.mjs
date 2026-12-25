import assert from 'node:assert/strict';
import {
  FIELD_BOSS_IDS,
  getFieldBossSpec,
  createFieldBossState,
  stepFieldBoss,
} from '../modules/ai_field_boss_4pack_v1.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('Includes all 4 canonical field bosses including 녹슨 곡괭이 거인', () => {
  assert.deepEqual(FIELD_BOSS_IDS, ['ash_fang', 'rusty_pickaxe_giant', 'swamp_black_knight', 'ash_commander']);
  assert.equal(getFieldBossSpec('rusty_pickaxe_giant').nameKo, '녹슨 곡괭이 거인');
  assert.equal(getFieldBossSpec('constructor'), null);
});

test('Enrages and executes signature attack, then resets on leash', () => {
  let s = createFieldBossState('ash_fang', 21).state;
  const r1 = stepFieldBoss(s, { dt: 0.1, distanceToTarget: 5, distanceFromHome: 2 });
  assert.equal(r1.state.fsm, 'Chase');
  const r2 = stepFieldBoss(r1.state, { dt: 0.1, damageTaken: 1600, distanceToTarget: 4, distanceFromHome: 2 });
  assert.equal(r2.state.enraged, true);
  assert.ok(r2.events.includes('ENRAGE:ash_fang'));
  const leash = stepFieldBoss(r2.state, { dt: 0.1, distanceToTarget: 4, distanceFromHome: 50 });
  assert.equal(leash.state.fsm, 'Idle');
  assert.equal(leash.state.hp, leash.state.maxHp);
  assert.ok(leash.events.includes('LEASH_RESET'));
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const s = createFieldBossState('ash_commander', 9).state;
  const bad = {};
  Object.defineProperty(bad, 'dt', { get() { throw new Error('boom'); } });
  assert.equal(stepFieldBoss(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepFieldBoss(s, proxy).ok, false);
});

console.log(`AI_FIELD_BOSS_4PACK_V1_QA_TOTAL: ${passed}/3 PASS`);
