import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MODULE_VERSION,
  ENCOUNTER_CAPS,
  ENEMY_AGGRO_PROFILES,
  evaluateAggroDirector,
} from '../aggro_leash_director_v1.js';

const enemy = (entityId, archetypeId, distToPlayerM, distFromHomeM, extra = {}) => ({
  entityId, archetypeId, distToPlayerM, distFromHomeM, provoked: false, alive: true, ...extra,
});
const run = (enemies, extra = {}) => evaluateAggroDirector({
  encounterType: 'field', inSafeZone: false, nowMs: 10000, seed: 777, enemies, ...extra,
});
const decision = (res, id) => res.decisions.find((d) => d.entityId === id);

test('canon: version 1.1.0, ids, aggro radii, per-profile leash order, scout field_boss, dungeon cap 4', () => {
  assert.equal(MODULE_VERSION, '1.1.0');
  assert.deepEqual(Object.keys(ENEMY_AGGRO_PROFILES), [
    'field_mouse', 'ash_slime', 'young_wolf', 'goblin', 'scout_captain', 'dungeon_elite', 'dungeon_boss',
  ]);
  // 프로필 선언 순서 리쉬 정본 12/12/12/13/14/13/14
  assert.deepEqual(
    Object.values(ENEMY_AGGRO_PROFILES).map((p) => p.leashRadiusM),
    [12, 12, 12, 13, 14, 13, 14],
  );
  assert.equal(ENEMY_AGGRO_PROFILES.young_wolf.aggroRangeM, 8.5);
  assert.equal(ENEMY_AGGRO_PROFILES.goblin.aggroRangeM, 9);
  assert.equal(ENEMY_AGGRO_PROFILES.goblin.nameKo, '떠돌이 고블린');
  assert.equal(ENEMY_AGGRO_PROFILES.scout_captain.aggroRangeM, 11);
  assert.equal(ENEMY_AGGRO_PROFILES.scout_captain.group, 'field_boss');
  assert.equal(ENEMY_AGGRO_PROFILES.scout_captain.isBoss, true);
  assert.equal(ENEMY_AGGRO_PROFILES.dungeon_elite.nameKo, '던전 정예');
  assert.equal(ENEMY_AGGRO_PROFILES.dungeon_boss.aggroRangeM, 11);
  assert.equal(ENEMY_AGGRO_PROFILES.field_mouse.aggressive, false);
  assert.equal(ENEMY_AGGRO_PROFILES.ash_slime.aggressive, false);
  assert.equal(ENCOUNTER_CAPS.field, 2);
  assert.equal(ENCOUNTER_CAPS.boss_with_adds, 3);
  assert.equal(ENCOUNTER_CAPS.dungeon, 4);

  // 구 id 는 정본 id 로 교체되어 거부된다
  for (const oldId of ['field_rat', 'dungeon_skeleton']) {
    const res = run([enemy('x1', oldId, 1, 1)]);
    assert.equal(res.ok, false, oldId);
    assert.equal(res.error, 'UNKNOWN_ENEMY_ARCHETYPE', oldId);
  }
});

test('revoked Proxy: input / enemies / enemy item never throw, fail closed', () => {
  const revokedInput = Proxy.revocable({}, {});
  revokedInput.revoke();
  assert.doesNotThrow(() => evaluateAggroDirector(revokedInput.proxy));
  assert.equal(evaluateAggroDirector(revokedInput.proxy).ok, false);

  const revokedEnemies = Proxy.revocable([], {});
  revokedEnemies.revoke();
  const r2 = run(revokedEnemies.proxy);
  assert.equal(r2.ok, false);

  const revokedItem = Proxy.revocable({}, {});
  revokedItem.revoke();
  const r3 = run([revokedItem.proxy]);
  assert.equal(r3.ok, false);

  // 트랩이 throw 하는 Proxy 도 동일하게 fail-closed
  const trap = new Proxy({}, { getPrototypeOf() { throw new Error('boom'); } });
  assert.equal(evaluateAggroDirector(trap).ok, false);
  assert.equal(run([trap]).ok, false);
});

test('provoked dist 1000: no chase, no attack; provoked bounded by leash/recognition, leash home, safe zone', () => {
  // dist 1000m provoked — 추적도, attackAtMs(=now 즉시 공격)도 금지
  const far = run([enemy('mouse1', 'field_mouse', 1000, 0, { provoked: true })]);
  assert.equal(far.ok, true);
  assert.deepEqual(far.activeChasers, []);
  assert.equal(decision(far, 'mouse1').state, 'idle');
  assert.equal(decision(far, 'mouse1').reason, 'PROVOKED_OUT_OF_RANGE');
  assert.equal(decision(far, 'mouse1').attackAtMs, null);

  const farWolf = run([enemy('wolf1', 'young_wolf', 1000, 0, { provoked: true })]);
  assert.deepEqual(farWolf.activeChasers, []);
  assert.equal(decision(farWolf, 'wolf1').attackAtMs, null);

  // 피격 인지 경계 = 프로필 리쉬 반경 (field_mouse 12m)
  const atEdge = run([enemy('mouse1', 'field_mouse', 12, 0, { provoked: true })]);
  assert.deepEqual(atEdge.activeChasers, ['mouse1']);
  assert.equal(decision(atEdge, 'mouse1').attackAtMs, 10400); // 첫 공격도 +400ms, attack0 금지
  const pastEdge = run([enemy('mouse1', 'field_mouse', 12.01, 0, { provoked: true })]);
  assert.deepEqual(pastEdge.activeChasers, []);

  // 비선공 미피격은 근접해도 idle, 피격 시 반격 추적
  assert.equal(decision(run([enemy('m', 'field_mouse', 1, 0)]), 'm').reason, 'PASSIVE_NEUTRAL');
  assert.deepEqual(run([enemy('m', 'ash_slime', 3, 1, { provoked: true })]).activeChasers, ['m']);

  // provoked 라도 홈 리쉬 초과면 leash_reset (young_wolf 리쉬 12m)
  const leashed = run([enemy('wolf1', 'young_wolf', 2, 12.01, { provoked: true })]);
  assert.equal(decision(leashed, 'wolf1').state, 'leash_reset');
  assert.deepEqual(leashed.leashResetIds, ['wolf1']);
  assert.deepEqual(leashed.activeChasers, []);

  // provoked 라도 안전지대면 즉시 해제 (보스 포함)
  const safe = run(
    [enemy('boss1', 'dungeon_boss', 2, 2, { provoked: true }), enemy('scout1', 'scout_captain', 2, 2, { provoked: true })],
    { inSafeZone: true },
  );
  assert.deepEqual(safe.activeChasers, []);
  assert.deepEqual(safe.leashResetIds, ['boss1', 'scout1']);
  assert.equal(decision(safe, 'boss1').reason, 'SAFE_ZONE_RELEASE');
  assert.equal(decision(safe, 'boss1').attackAtMs, null);
});

test('aggro radius canon boundaries (unprovoked): wolf 8.5 / goblin 9 / scout 11 / boss 11 / elite 9', () => {
  const cases = [
    ['young_wolf', 8.5], ['goblin', 9], ['scout_captain', 11], ['dungeon_boss', 11], ['dungeon_elite', 9],
  ];
  for (const [archetypeId, radius] of cases) {
    const inside = run([enemy('e1', archetypeId, radius, 0)]);
    assert.deepEqual(inside.activeChasers, ['e1'], `${archetypeId} at ${radius}`);
    const outside = run([enemy('e1', archetypeId, radius + 0.01, 0)]);
    assert.deepEqual(outside.activeChasers, [], `${archetypeId} at ${radius + 0.01}`);
    assert.equal(decision(outside, 'e1').reason, 'OUT_OF_AGGRO_RANGE', archetypeId);
  }
});

test('per-profile leash boundaries for all 7 profiles; global leashDistanceM does not override', () => {
  for (const profile of Object.values(ENEMY_AGGRO_PROFILES)) {
    const atEdge = run([enemy('e1', profile.id, 1, profile.leashRadiusM, { provoked: true })]);
    assert.deepEqual(atEdge.activeChasers, ['e1'], `${profile.id} home=${profile.leashRadiusM}`);
    const pastEdge = run([enemy('e1', profile.id, 1, profile.leashRadiusM + 0.01, { provoked: true })]);
    assert.equal(decision(pastEdge, 'e1').state, 'leash_reset', `${profile.id} home=${profile.leashRadiusM}+0.01`);
    assert.equal(decision(pastEdge, 'e1').leashRadiusM, profile.leashRadiusM);
  }
  // 전역 입력이 프로필 정본을 덮지 못한다: scout(14) 홈 13.5 는 전역 12 여도 추적,
  // young_wolf(12) 홈 12.5 는 전역 14 여도 복귀
  const scout = run([enemy('s1', 'scout_captain', 5, 13.5)], { leashDistanceM: 12 });
  assert.deepEqual(scout.activeChasers, ['s1']);
  assert.equal(scout.leashMode, 'per_profile');
  const wolf = run([enemy('w1', 'young_wolf', 5, 12.5)], { leashDistanceM: 14 });
  assert.equal(decision(wolf, 'w1').state, 'leash_reset');
});

test('attack stagger: slot-equal distribution, first +400ms, seed independent', () => {
  const mk = (n, seed) => run(
    Array.from({ length: n }, (_, i) => enemy(`g${i}`, 'goblin', 2 + i, 1)),
    { encounterType: 'dungeon', seed },
  );
  const offsets = (res) => res.activeChasers.map((id) => decision(res, id).staggerOffsetMs);
  assert.deepEqual(offsets(mk(1, 1)), [400]);
  assert.deepEqual(offsets(mk(2, 1)), [400, 700]);
  assert.deepEqual(offsets(mk(3, 1)), [400, 550, 700]);
  assert.deepEqual(offsets(mk(4, 1)), [400, 500, 600, 700]);
  assert.deepEqual(offsets(mk(4, 999999)), [400, 500, 600, 700]);
  const one = mk(1, 1);
  assert.equal(decision(one, 'g0').attackAtMs, 10400);
});

test('caps: field 2, scout field_boss raises field to boss cap 3, dungeon default 4', () => {
  const field = run([
    enemy('g1', 'goblin', 3, 1), enemy('g2', 'goblin', 4, 1), enemy('g3', 'goblin', 5, 1),
  ]);
  assert.equal(field.maxActiveChasers, 2);
  assert.deepEqual(field.activeChasers, ['g1', 'g2']);
  assert.deepEqual(field.queuedWaiters, ['g3']);
  assert.equal(decision(field, 'g3').state, 'circle_wait');
  assert.equal(decision(field, 'g3').attackAtMs, null);

  // scout_captain(field_boss) 후보가 있으면 field 라도 보스전 상한 3, 보스 우선 배정
  const bossField = run([
    enemy('g1', 'goblin', 3, 1), enemy('g2', 'goblin', 4, 1),
    enemy('g3', 'goblin', 5, 1), enemy('scout1', 'scout_captain', 9, 1),
  ]);
  assert.equal(bossField.baseEncounterCap, 2);
  assert.equal(bossField.maxActiveChasers, 3);
  assert.equal(bossField.bossEncounterApplied, true);
  assert.deepEqual(bossField.activeChasers, ['scout1', 'g1', 'g2']);
  assert.deepEqual(bossField.queuedWaiters, ['g3']);

  // 던전 기본 상한 4
  const dungeon = run(
    Array.from({ length: 5 }, (_, i) => enemy(`e${i}`, 'dungeon_elite', 2 + i, 1)),
    { encounterType: 'dungeon' },
  );
  assert.equal(dungeon.maxActiveChasers, 4);
  assert.equal(dungeon.activeChasers.length, 4);
  assert.deepEqual(dungeon.queuedWaiters, ['e4']);
});

test('regression guards: getter 0 hits, sparse array, coercion, dead priority', () => {
  let hits = 0;
  const evilEnemies = [];
  Object.defineProperty(evilEnemies, '0', {
    get() { hits++; return enemy('x', 'goblin', 1, 1); },
  });
  evilEnemies.length = 1;
  const evilRes = run(evilEnemies);
  assert.equal(evilRes.ok, false);
  assert.equal(evilRes.error, 'ACCESSOR_PROPERTY_FORBIDDEN');
  assert.equal(hits, 0);

  const sparse = [];
  sparse.length = 1;
  assert.equal(run(sparse).error, 'SPARSE_ARRAY_FORBIDDEN');

  let coerced = 0;
  const coerceRes = run([enemy('x', { toString() { coerced++; return 'goblin'; } }, 1, 1)]);
  assert.equal(coerceRes.ok, false);
  assert.equal(coerced, 0);

  const dead = run([enemy('d1', 'dungeon_boss', 1, 99, { provoked: true, alive: false })]);
  assert.equal(decision(dead, 'd1').state, 'dead');
  assert.deepEqual(dead.activeChasers, []);
});
