import assert from 'node:assert/strict';
import {
  MODULE_ID,
  VERSION,
  MONSTER_PROFILES,
  createMonsterState,
  stepMonsterFsm,
  allocateSurroundSlots,
} from '../modules/ai_monster_fsm_v1.js';

let pass = 0;
function ok(name, fn) {
  fn();
  pass += 1;
}

ok('module metadata frozen', () => {
  assert.equal(MODULE_ID, 'ai_monster_fsm_v1');
  assert.equal(VERSION, '1.0.0');
  assert.equal(Object.isFrozen(MONSTER_PROFILES), true);
});

ok('all 4 monster types created', () => {
  for (const t of ['wild_dog', 'ash_slime', 'field_bandit', 'scout_captain']) {
    const r = createMonsterState({ entityId: `m_${t}`, monsterType: t, home: { x: 0, z: 0 }, seed: 42 });
    assert.equal(r.ok, true);
    assert.equal(r.state.fsm, 'Idle');
    assert.equal(Object.isFrozen(r), true);
  }
});

ok('fail-closed on bad input and getter', () => {
  assert.equal(createMonsterState(null).ok, false);
  assert.equal(createMonsterState({ entityId: 'a', monsterType: 'dragon', home: { x: 0, z: 0 } }).ok, false);
  let called = 0;
  const evil = { monsterType: 'wild_dog', home: { x: 0, z: 0 } };
  Object.defineProperty(evil, 'entityId', { get() { called += 1; return 'x'; } });
  const r = createMonsterState(evil);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'ACCESSOR_FORBIDDEN');
  assert.equal(called, 0);
});

ok('full FSM cycle Idle -> Alert -> Chase -> Telegraph -> Attack -> Recover -> Dead', () => {
  let s = createMonsterState({ entityId: 'dog_1', monsterType: 'wild_dog', home: { x: 0, z: 0 }, seed: 7 }).state;
  s = stepMonsterFsm(s, { dt: 0.1, targetPos: { x: 5, z: 0 }, targetId: 'p1' }).state;
  assert.equal(s.fsm, 'Alert');
  s = stepMonsterFsm(s, { dt: 0.5, targetPos: { x: 5, z: 0 }, targetId: 'p1' }).state;
  assert.equal(s.fsm, 'Chase');
  s = stepMonsterFsm(s, { dt: 1.0, targetPos: { x: 5, z: 0 }, targetId: 'p1' }).state;
  assert.equal(s.fsm, 'Telegraph');
  s = stepMonsterFsm(s, { dt: 0.6, targetPos: { x: 5, z: 0 }, targetId: 'p1' }).state;
  assert.equal(s.fsm, 'Attack');
  assert.equal(s.attackCount, 1);
  s = stepMonsterFsm(s, { dt: 0.4, targetPos: { x: 5, z: 0 }, targetId: 'p1' }).state;
  assert.equal(s.fsm, 'Recover');
  s = stepMonsterFsm(s, { dt: 0.1, targetPos: { x: 5, z: 0 }, damageTaken: 999 }).state;
  assert.equal(s.fsm, 'Dead');
  assert.equal(s.hp, 0);
});

ok('leash resets monster back to home and full HP', () => {
  let s = createMonsterState({ entityId: 'dog_2', monsterType: 'wild_dog', home: { x: 0, z: 0 }, seed: 11 }).state;
  s = stepMonsterFsm(s, { dt: 0.1, targetPos: { x: 5, z: 0 }, targetId: 'p1' }).state;
  s = stepMonsterFsm(s, { dt: 0.5, targetPos: { x: 5, z: 0 }, targetId: 'p1' }).state;
  const farState = { ...s, pos: { x: 30, z: 0 }, hp: 10 };
  const reset = stepMonsterFsm(farState, { dt: 0.1, targetPos: { x: 31, z: 0 } });
  assert.equal(reset.state.fsm, 'Idle');
  assert.equal(reset.state.hp, MONSTER_PROFILES.wild_dog.maxHp);
  assert.equal(reset.state.pos.x, 0);
  assert.equal(reset.state.resetCount, 1);
});

ok('surround slots deterministic and separated', () => {
  const pack = [
    { entityId: 'd1', monsterType: 'wild_dog', fsm: 'Chase', pos: { x: 2, z: 0 }, seed: 1 },
    { entityId: 'd2', monsterType: 'wild_dog', fsm: 'Chase', pos: { x: 0, z: 2 }, seed: 2 },
    { entityId: 'd3', monsterType: 'wild_dog', fsm: 'Chase', pos: { x: -2, z: 0 }, seed: 3 },
  ];
  const r1 = allocateSurroundSlots({ x: 0, z: 0 }, pack);
  const r2 = allocateSurroundSlots({ x: 0, z: 0 }, pack);
  assert.equal(r1.ok, true);
  assert.equal(r1.count, 3);
  assert.deepEqual(r1, r2);
  const sparse = [pack[0], , pack[1]];
  assert.equal(allocateSurroundSlots({ x: 0, z: 0 }, sparse).ok, false);
});

console.log(`ai_monster_fsm_v1 QA: ${pass}/6 PASS`);
