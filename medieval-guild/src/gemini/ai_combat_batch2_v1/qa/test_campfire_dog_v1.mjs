import assert from 'node:assert/strict';
import {
  DOG_NAME_KO,
  createCampfireDogState,
  stepCampfireDog,
} from '../modules/campfire_dog_v1.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('Starts resting by campfire with canonical name 잿빛', () => {
  const init = createCampfireDogState(2026);
  assert.equal(init.ok, true);
  assert.equal(init.state.nameKo, DOG_NAME_KO);
  assert.equal(init.state.fsm, 'CampfireRest');
});

test('Sniffs, digs, and barks when treasure is within radius', () => {
  let s = createCampfireDogState(77).state;
  const treasures = [{ id: 'chest_1', x: 3.0, y: 0.0, discovered: false }];
  let events = [];
  for (let i = 0; i < 40; i += 1) {
    const r = stepCampfireDog(s, { dt: 0.25, playerX: 1, playerY: 0, treasures });
    assert.equal(r.ok, true);
    s = r.state;
    events = events.concat(r.events);
  }
  assert.ok(events.includes('SNIFF_DETECTED:chest_1'));
  assert.ok(events.some((e) => e.startsWith('TREASURE_FOUND')));
  assert.equal(s.treasuresFoundToday, 1);
  assert.ok(s.discoveredIds.includes('chest_1'));
});

test('Returns to camp when player exceeds leash distance', () => {
  let s = createCampfireDogState(5).state;
  const r = stepCampfireDog(s, { dt: 0.5, playerX: 50, playerY: 0, treasures: [] });
  assert.equal(r.ok, true);
  assert.equal(r.state.fsm, 'ReturnToCamp');
  assert.ok(r.events.includes('LEASH_RETURN_TO_CAMP'));
});

test('Rejects sparse arrays and accessor treasure items fail-closed', () => {
  const s = createCampfireDogState(5).state;
  const sparse = [];
  sparse.length = 2;
  assert.equal(stepCampfireDog(s, { dt: 0.1, playerX: 0, playerY: 0, treasures: sparse }).ok, false);
  const bad = {};
  Object.defineProperty(bad, 'id', { get() { throw new Error('boom'); } });
  assert.equal(stepCampfireDog(s, { dt: 0.1, playerX: 0, playerY: 0, treasures: [bad] }).ok, false);
});

console.log(`CAMPFIRE_DOG_V1_QA_TOTAL: ${passed}/4 PASS`);
