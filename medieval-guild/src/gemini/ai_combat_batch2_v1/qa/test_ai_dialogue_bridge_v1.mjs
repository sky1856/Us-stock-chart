import assert from 'node:assert/strict';
import { resolveDynamicDialogue } from '../modules/ai_dialogue_bridge_v1.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('Returns deterministic Korean dialogue for known NPCs and weather', () => {
  const a = resolveDynamicDialogue({ npcId: 'blacksmith_bran', timeOfDay: 'day', weather: 'clear', act: 1, seed: 100 });
  const b = resolveDynamicDialogue({ npcId: 'blacksmith_bran', timeOfDay: 'day', weather: 'clear', act: 1, seed: 100 });
  assert.equal(a.ok, true);
  assert.equal(a.lineKo, b.lineKo);
  assert.equal(a.tone, 'warm');
  const siege = resolveDynamicDialogue({ npcId: 'village_chief', timeOfDay: 'night', weather: 'siege', act: 5, seed: 1 });
  assert.equal(siege.ok, true);
  assert.equal(siege.tone, 'urgent');
});

test('Covers canonical inn, merchant, dog, and goddess NPC IDs', () => {
  for (const id of ['inn_ashboar', 'general_merchant', 'campfire_dog_ash', 'goddess_choco']) {
    const r = resolveDynamicDialogue({ npcId: id, timeOfDay: 'dusk', weather: 'rain', act: 2, seed: 9 });
    assert.equal(r.ok, true);
    assert.ok(r.lineKo.length > 0);
  }
});

test('Rejects prototype keys and invalid enums', () => {
  assert.equal(resolveDynamicDialogue({ npcId: 'constructor' }).ok, false);
  assert.equal(resolveDynamicDialogue({ npcId: '__proto__' }).ok, false);
  assert.equal(resolveDynamicDialogue({ npcId: 'village_chief', weather: 'tornado' }).ok, false);
  assert.equal(resolveDynamicDialogue({ npcId: 'village_chief', act: 9 }).ok, false);
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const bad = {};
  Object.defineProperty(bad, 'npcId', { get() { throw new Error('boom'); } });
  assert.equal(resolveDynamicDialogue(bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(resolveDynamicDialogue(proxy).ok, false);
});

console.log(`AI_DIALOGUE_BRIDGE_V1_QA_TOTAL: ${passed}/4 PASS`);
