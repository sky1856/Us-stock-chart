import assert from 'node:assert/strict';
import {
  listMonsterKeyMappings,
  toCanonicalMonsterId,
  toGameMonsterKey,
  adaptMonsterSpawnInput,
  adaptMonsterSnapshotToGame,
} from '../modules/ai_monster_fsm_adapter_v1.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('Maps all 4 host game keys bidirectionally', () => {
  assert.equal(listMonsterKeyMappings().length, 4);
  assert.equal(toCanonicalMonsterId('dog').canonicalId, 'wild_dog');
  assert.equal(toCanonicalMonsterId('slime').canonicalId, 'ash_slime');
  assert.equal(toCanonicalMonsterId('bandit').canonicalId, 'field_bandit');
  assert.equal(toCanonicalMonsterId('scout_captain').canonicalId, 'scout_captain');
  assert.equal(toGameMonsterKey('wild_dog').gameKey, 'dog');
  assert.equal(toGameMonsterKey('ash_slime').gameKey, 'slime');
  assert.equal(toGameMonsterKey('field_bandit').gameKey, 'bandit');
  assert.equal(toGameMonsterKey('scout_captain').gameKey, 'scout_captain');
});

test('Rejects prototype pollution keys and unknown monsters', () => {
  assert.equal(toCanonicalMonsterId('constructor').ok, false);
  assert.equal(toCanonicalMonsterId('__proto__').ok, false);
  assert.equal(toGameMonsterKey('toString').ok, false);
  assert.equal(toCanonicalMonsterId('dragon').ok, false);
});

test('Adapts spawn input and FSM snapshot cleanly', () => {
  const spawn = adaptMonsterSpawnInput({ type: 'dog', x: 10.5, y: -3.2, seed: 42 });
  assert.equal(spawn.ok, true);
  assert.equal(spawn.fsmSpawn.monsterId, 'wild_dog');
  assert.equal(spawn.fsmSpawn.gameKey, 'dog');
  const snap = adaptMonsterSnapshotToGame({ monsterId: 'field_bandit', state: 'Chase', hp: 120 });
  assert.equal(snap.ok, true);
  assert.equal(snap.gameEntity.type, 'bandit');
});

test('Fails closed on getter or throwing Proxy inputs', () => {
  const bad = {};
  Object.defineProperty(bad, 'type', { get() { throw new Error('boom'); } });
  assert.equal(adaptMonsterSpawnInput(bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(adaptMonsterSnapshotToGame(proxy).ok, false);
});

console.log(`AI_MONSTER_FSM_ADAPTER_V1_QA_TOTAL: ${passed}/4 PASS`);
