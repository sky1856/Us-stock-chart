import assert from 'node:assert/strict';
import {
  TOTAL_WAVES,
  ENCIRCLE_SLOTS,
  createCourtyardSkirmishState,
  stepCourtyardSkirmish,
} from '../modules/ai_courtyard_skirmish_v1.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('Generates encircled slots and progresses through all 3 waves to cleared', () => {
  let s = createCourtyardSkirmishState(5201).state;
  const r1 = stepCourtyardSkirmish(s, { enemiesDefeatedThisTick: 0, anchorX: 10, anchorZ: -4 });
  assert.equal(r1.ok, true);
  assert.equal(r1.state.encircleAssignments.length, ENCIRCLE_SLOTS);
  s = r1.state;

  // Clear wave 1 -> wave 2 -> wave 3 -> cleared
  const w2 = stepCourtyardSkirmish(s, { enemiesDefeatedThisTick: 6 });
  assert.ok(w2.events.includes('WAVE_START:2'));
  const w3 = stepCourtyardSkirmish(w2.state, { enemiesDefeatedThisTick: 8 });
  assert.ok(w3.events.includes('WAVE_START:3'));
  assert.equal(w3.state.waveIndex, TOTAL_WAVES - 1);
  const done = stepCourtyardSkirmish(w3.state, { enemiesDefeatedThisTick: 10 });
  assert.equal(done.state.status, 'cleared');
  assert.ok(done.events.includes('COURTYARD_CLEARED'));
});

test('Rejects negative defeated count and throwing getters fail-closed', () => {
  const s = createCourtyardSkirmishState(1).state;
  assert.equal(stepCourtyardSkirmish(s, { enemiesDefeatedThisTick: -1 }).ok, false);
  const bad = {};
  Object.defineProperty(bad, 'anchorX', { get() { throw new Error('boom'); } });
  assert.equal(stepCourtyardSkirmish(s, bad).ok, false);
});

console.log(`AI_COURTYARD_SKIRMISH_V1_QA_TOTAL: ${passed}/2 PASS`);
