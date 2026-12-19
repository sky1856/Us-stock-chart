// rpg_monster_elites_minions_test.js — 챔피언/유니크 정예 팩 반례 테스트
// 실행: node medieval-guild/qa/rpg_monster_elites_minions_test.js

import assert from 'node:assert/strict';
import elites, {
  CHAMPION_COUNT,
  MINION_COUNT,
  NAMEPLATE_COLORS,
  createSeededRng,
  buildAffixDescriptor,
  createElitePackState,
  validateElitePackState,
  serializeElitePackState,
  restoreElitePackState,
  spawnElitePack,
  recordMonsterDeath,
  settleMonsterDeath,
  getElitePack,
  summarizeElitePackState,
} from '../src/rpg/monster_elites_minions.js';

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log('ok -', name);
}

const BASE = { typeId: 'salt_ghoul', nameKo: '소금 구울', maxHp: 100, damage: 10, xp: 20, silver: 7 };

function championInput(over = {}) {
  return {
    packId: 'field1:champ:1', kind: 'champion', floor: 1, difficulty: 'normal',
    zoneId: 'blood_wastes', baseMonster: { ...BASE }, seed: 'seed-1', ...over,
  };
}
function uniqueInput(over = {}) {
  return {
    packId: 'dungeon2:unique:1', kind: 'unique', floor: 10, difficulty: 'nightmare',
    zoneId: 'cursed_forest', baseMonster: { ...BASE }, seed: 'seed-2',
    uniqueName: '소금왕 그라크', ...over,
  };
}
function seqRng(values) {
  let i = 0;
  const rng = () => values[i++];
  rng.calls = () => i;
  return rng;
}

// ---- 팩 구성 -----------------------------------------------------------------

check('챔피언 팩: 파랑 3~4체, 전원 챔피언, 같은 descriptor 공유', () => {
  const r = spawnElitePack(createElitePackState(), championInput());
  assert.equal(r.ok, true);
  assert.equal(r.duplicate, false);
  assert.ok(r.monsters.length >= CHAMPION_COUNT.min);
  assert.ok(r.monsters.length <= CHAMPION_COUNT.max);
  for (const m of r.monsters) {
    assert.equal(m.role, 'champion');
    assert.equal(m.nameplateColor, 'blue');
    assert.equal(m.nameplateColor, NAMEPLATE_COLORS.champion);
    assert.equal(m.alive, true);
    assert.equal(m.hp, m.maxHp);
    assert.deepEqual(m.affixDescriptor, r.monsters[0].affixDescriptor);
  }
  assert.equal(r.pack.leaderId, r.monsters[0].id);
  assert.equal(new Set(r.monsters.map((m) => m.id)).size, r.monsters.length);
});

check('챔피언 명시 개수 3/4 허용, 2/5 거부(팩 미소모)', () => {
  for (const count of [3, 4]) {
    const r = spawnElitePack(createElitePackState(), championInput({ count }));
    assert.equal(r.ok, true);
    assert.equal(r.monsters.length, count);
    assert.equal(r.draws, 0);
  }
  for (const count of [2, 5, 3.5, '3', NaN]) {
    const s = createElitePackState();
    const r = spawnElitePack(s, championInput({ count }));
    assert.equal(r.ok, false, String(count));
    assert.equal(r.error, 'invalid_count');
    assert.deepEqual(r.state, s);
  }
});

check('유니크 팩: 노랑 유니크 1 + 미니언 4~7, 리더 중앙·미니언 링 배치', () => {
  const r = spawnElitePack(createElitePackState(),
    uniqueInput({ position: { x: 5, y: -3 } }));
  assert.equal(r.ok, true);
  const [leader, ...minions] = r.monsters;
  assert.equal(leader.role, 'unique');
  assert.equal(leader.nameKo, '소금왕 그라크');
  assert.equal(leader.nameplateColor, 'yellow');
  assert.deepEqual(leader.position, { x: 5, y: -3 });
  assert.ok(minions.length >= MINION_COUNT.min && minions.length <= MINION_COUNT.max);
  for (const m of minions) {
    assert.equal(m.role, 'minion');
    assert.equal(m.nameplateColor, 'yellow');
    assert.ok(m.maxHp < leader.maxHp);
    assert.deepEqual(m.affixDescriptor, leader.affixDescriptor);
    const dist = Math.hypot(m.position.x - 5, m.position.y + 3);
    assert.ok(Math.abs(dist - 2.2) < 0.01, String(dist));
  }
});

check('미니언 명시 개수 경계 4/7 허용, 3/8 거부', () => {
  for (const minionCount of [4, 7]) {
    const r = spawnElitePack(createElitePackState(), uniqueInput({ minionCount }));
    assert.equal(r.monsters.length, 1 + minionCount);
  }
  for (const minionCount of [3, 8]) {
    const r = spawnElitePack(createElitePackState(), uniqueInput({ minionCount }));
    assert.equal(r.error, 'invalid_count');
  }
});

check('스탯 배율: 챔피언 hp3/dmg1.5, 유니크 hp6/dmg2, 미니언 hp1.5 (층1 보통)', () => {
  const c = spawnElitePack(createElitePackState(), championInput({ count: 3 }));
  assert.equal(c.monsters[0].maxHp, 300);
  assert.equal(c.monsters[0].damage, 15);
  assert.deepEqual(
    { xp: c.monsters[0].reward.xp, silver: c.monsters[0].reward.silver },
    { xp: 60, silver: 21 });
  const u = spawnElitePack(createElitePackState(),
    uniqueInput({ floor: 1, difficulty: 'normal', minionCount: 4 }));
  assert.equal(u.monsters[0].maxHp, 600);
  assert.equal(u.monsters[0].damage, 20);
  assert.equal(u.monsters[1].maxHp, 150);
  assert.equal(u.monsters[1].damage, 11);
});

check('층/난이도 스케일과 캡: 51층 이상 층배율 2.0 고정, 지옥 1.5', () => {
  const a = spawnElitePack(createElitePackState(),
    championInput({ count: 3, floor: 51, difficulty: 'hell' }));
  const b = spawnElitePack(createElitePackState(),
    championInput({ count: 3, floor: 999, difficulty: 'hell' }));
  assert.equal(a.monsters[0].maxHp, Math.ceil(100 * 3 * 2 * 1.5));
  assert.equal(a.monsters[0].maxHp, b.monsters[0].maxHp);
});

// ---- 어픽스 #124 분리 descriptor ----------------------------------------------

check('descriptor는 #124 소유 표시만 담고 효과 수치를 계산하지 않는다', () => {
  const r = spawnElitePack(createElitePackState(), championInput({
    count: 3, affixIds: ['fire_enchanted', 'swift'],
  }));
  const d = r.monsters[0].affixDescriptor;
  assert.equal(d.ownerModule, 'elite_affixes');
  assert.equal(d.sourcePr, 124);
  assert.equal(d.mode, 'descriptor_only');
  assert.equal(d.rank, 'champion');
  assert.deepEqual(d.affixIds, ['fire_enchanted', 'swift']);
  for (const m of r.monsters) {
    assert.equal('affixEffects' in m, false);
    assert.equal('triggers' in m, false);
    assert.equal('damageMult' in m, false);
    assert.equal('lifeStealPct' in m, false);
  }
});

check('buildAffixDescriptor: 유니크 rank/한글 난이도, 오염 입력 null', () => {
  const d = buildAffixDescriptor(
    { rank: 'unique', floor: 5, difficulty: '악몽', seed: 's' });
  assert.equal(d.difficulty, 'nightmare');
  assert.equal(d.affixIds, null);
  assert.equal(buildAffixDescriptor({ rank: 'minion', floor: 5, difficulty: 'hell', seed: 's' }), null);
  assert.equal(buildAffixDescriptor(null), null);
  assert.equal(buildAffixDescriptor({ rank: 'unique', floor: 0, difficulty: 'hell', seed: 's' }), null);
});

check('affixIds 중복/빈 배열/과다 거부, 미지 id는 #124 판정이라 통과', () => {
  for (const affixIds of [[], ['swift', 'swift'], ['a', 'b', 'c', 'd', 'e', 'f'], [42]]) {
    const r = spawnElitePack(createElitePackState(), championInput({ affixIds }));
    assert.equal(r.error, 'invalid_affix_ids');
  }
  const r = spawnElitePack(createElitePackState(),
    championInput({ count: 3, affixIds: ['not_in_catalog'] }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.monsters[0].affixDescriptor.affixIds, ['not_in_catalog']);
});

// ---- 결정론 / 스폰 멱등 --------------------------------------------------------

check('같은 시드 같은 팩(개수·위치·descriptor), 시드 RNG 결정론', () => {
  const a = spawnElitePack(createElitePackState(), uniqueInput());
  const b = spawnElitePack(createElitePackState(), uniqueInput());
  assert.deepEqual(a.pack, b.pack);
  const rng1 = createSeededRng('x');
  const rng2 = createSeededRng('x');
  assert.deepEqual([rng1(), rng1(), rng1()], [rng2(), rng2(), rng2()]);
  assert.equal(createSeededRng(''), null);
  assert.equal(createSeededRng(NaN), null);
});

check('외부 RNG 개수 추첨 경계: 0->최소, 0.999->최대, 정확히 1회 소모', () => {
  const lo = seqRng([0]);
  const a = spawnElitePack(createElitePackState(),
    championInput({ seed: undefined, rng: lo }));
  assert.equal(a.monsters.length, 3);
  assert.equal(lo.calls(), 1);
  const hi = seqRng([0.999]);
  const b = spawnElitePack(createElitePackState(),
    uniqueInput({ seed: undefined, rng: hi }));
  assert.equal(b.monsters.length, 1 + 7);
  assert.equal(hi.calls(), 1);
});

check('비정상 RNG 거부: 상태 무변경, 같은 packId 재시도 가능', () => {
  const s = createElitePackState();
  for (const bad of [() => NaN, () => 1, () => -0.1, () => { throw new Error('x'); }]) {
    const r = spawnElitePack(s, championInput({ seed: undefined, rng: bad }));
    assert.equal(r.ok, false);
    assert.equal(r.error, 'invalid_rng');
    assert.deepEqual(r.state, s);
  }
  const retry = spawnElitePack(s, championInput({ count: 3 }));
  assert.equal(retry.ok, true);
});

check('스폰 재전송 멱등: 같은 요청 duplicate, RNG 미소모, 팩 1개 유지', () => {
  const first = spawnElitePack(createElitePackState(), championInput());
  const rng = seqRng([0]);
  const again = spawnElitePack(first.state,
    championInput({ seed: undefined, rng }));
  assert.equal(again.ok, true);
  assert.equal(again.duplicate, true);
  assert.equal(rng.calls(), 0);
  assert.deepEqual(again.pack, first.pack);
  assert.equal(again.state.packs.length, 1);
  // JSON 재로드 후 재전송도 동일
  const restored = restoreElitePackState(serializeElitePackState(first.state));
  const third = spawnElitePack(restored, championInput());
  assert.equal(third.duplicate, true);
  assert.equal(third.state.packs.length, 1);
});

check('같은 packId 다른 구성은 pack_id_conflict(종류/층/개수/시드)', () => {
  const first = spawnElitePack(createElitePackState(), championInput({ count: 3 }));
  for (const over of [
    { kind: 'unique' }, { floor: 2 }, { count: 4 }, { seed: 'other' },
    { difficulty: 'hell' }, { zoneId: 'elsewhere' },
  ]) {
    const r = spawnElitePack(first.state, championInput({ count: 3, ...over }));
    assert.equal(r.ok, false, JSON.stringify(over));
    assert.equal(r.error, 'pack_id_conflict');
    assert.deepEqual(r.state, first.state);
  }
});

// ---- 사망 정산 1회 -------------------------------------------------------------

check('챔피언 사망: 폭발 의도(#124 위임)+보상 1회, 미니언 의도 없음', () => {
  const spawned = spawnElitePack(createElitePackState(), championInput({ count: 3 }));
  const target = spawned.monsters[0];
  const r = recordMonsterDeath(spawned.state, {
    packId: spawned.pack.packId, monsterId: target.id,
    deathId: 'death:1', killerId: 'hero', tick: 10,
  });
  assert.equal(r.ok, true);
  assert.equal(r.duplicate, false);
  assert.equal(r.deathEffectIntent.ownerModule, 'elite_affixes');
  assert.equal(r.deathEffectIntent.executeVia, 'resolveDeathTriggersOnce');
  assert.equal(r.deathEffectIntent.deathId, 'death:1');
  assert.equal(r.deathEffectIntent.maxHp, target.maxHp);
  assert.deepEqual(r.deathEffectIntent.affixDescriptor, target.affixDescriptor);
  assert.equal('damage' in r.deathEffectIntent, false);
  assert.equal(r.minionIntent, null);
  assert.deepEqual(
    { xp: r.reward.xp, silver: r.reward.silver }, { xp: 60, silver: 21 });
  assert.equal(r.clearReward, null);
  assert.equal(r.remainingAlive, 2);
  assert.equal(r.monster.alive, false);
  // 입력 상태는 변경되지 않는다
  assert.equal(getElitePack(spawned.state, spawned.pack.packId).monsters[0].alive, true);
});

check('사망 재전달 차단: 같은 deathId/새 deathId 모두 의도 null·보상 0', () => {
  const spawned = spawnElitePack(createElitePackState(), championInput({ count: 3 }));
  const target = spawned.monsters[0];
  const first = recordMonsterDeath(spawned.state, {
    packId: spawned.pack.packId, monsterId: target.id, deathId: 'death:1',
  });
  for (const deathId of ['death:1', 'death:retry']) {
    const dup = recordMonsterDeath(first.state, {
      packId: spawned.pack.packId, monsterId: target.id, deathId,
    });
    assert.equal(dup.ok, true);
    assert.equal(dup.duplicate, true);
    assert.equal(dup.recordedDeathId, 'death:1');
    assert.equal(dup.deathEffectIntent, null);
    assert.equal(dup.minionIntent, null);
    assert.deepEqual(
      { xp: dup.reward.xp, silver: dup.reward.silver }, { xp: 0, silver: 0 });
    assert.equal(dup.clearReward, null);
    assert.deepEqual(dup.state, first.state);
  }
});

check('JSON 재로드 후 사망 재전달도 폭발·보상 재발행 없음', () => {
  const spawned = spawnElitePack(createElitePackState(), uniqueInput({ minionCount: 4 }));
  const leader = spawned.monsters[0];
  const first = recordMonsterDeath(spawned.state, {
    packId: spawned.pack.packId, monsterId: leader.id, deathId: 'death:leader',
  });
  assert.ok(first.minionIntent);
  const restored = restoreElitePackState(serializeElitePackState(first.state));
  assert.deepEqual(restored, first.state);
  const dup = recordMonsterDeath(restored, {
    packId: spawned.pack.packId, monsterId: leader.id, deathId: 'death:leader',
  });
  assert.equal(dup.duplicate, true);
  assert.equal(dup.deathEffectIntent, null);
  assert.equal(dup.minionIntent, null);
  assert.equal(dup.reward.xp, 0);
  assert.equal(dup.reward.silver, 0);
});

check('유니크 리더 사망: 살아 있는 미니언 명단 1회 발행, 죽은 미니언 분리', () => {
  let s = spawnElitePack(createElitePackState(), uniqueInput({ minionCount: 4 })).state;
  const pack = getElitePack(s, 'dungeon2:unique:1');
  const deadMinion = pack.monsters[1];
  s = recordMonsterDeath(s, {
    packId: pack.packId, monsterId: deadMinion.id, deathId: 'death:m1',
  }).state;
  const leaderDeath = recordMonsterDeath(s, {
    packId: pack.packId, monsterId: pack.monsters[0].id, deathId: 'death:leader',
  });
  assert.equal(leaderDeath.minionIntent.type, 'release_minions');
  assert.deepEqual(leaderDeath.minionIntent.alreadyDeadMinionIds, [deadMinion.id]);
  assert.deepEqual(leaderDeath.minionIntent.minionIds,
    pack.monsters.slice(2).map((m) => m.id));
  const dup = recordMonsterDeath(leaderDeath.state, {
    packId: pack.packId, monsterId: pack.monsters[0].id, deathId: 'death:leader2',
  });
  assert.equal(dup.minionIntent, null);
});

check('팩 전멸 보너스는 마지막 사망에 1회, 재전달 시 재발행 없음', () => {
  let r = spawnElitePack(createElitePackState(), championInput({ count: 3 }));
  let totalClearSilver = 0;
  let last = null;
  for (const m of r.monsters) {
    last = recordMonsterDeath(r.state, {
      packId: r.pack.packId, monsterId: m.id, deathId: `death:${m.id}`,
    });
    r = { ...r, state: last.state };
    if (last.clearReward) totalClearSilver += last.clearReward.silver;
  }
  assert.equal(last.packCleared, true);
  assert.equal(last.remainingAlive, 0);
  assert.deepEqual(
    { xp: last.clearReward.xp, silver: last.clearReward.silver },
    { xp: 40, silver: 14 });
  const dup = recordMonsterDeath(last.state, {
    packId: 'field1:champ:1', monsterId: 'field1:champ:1:2',
    deathId: 'death:field1:champ:1:2',
  });
  assert.equal(dup.clearReward, null);
  assert.equal(totalClearSilver, 14);
  // 재로드 후에도 전멸 상태 유지
  const restored = restoreElitePackState(serializeElitePackState(last.state));
  assert.equal(summarizeElitePackState(restored).clearedPacks, 1);
});

check('다른 개체의 deathId 재사용은 death_id_conflict, 상태 무변경', () => {
  const spawned = spawnElitePack(createElitePackState(), championInput({ count: 3 }));
  const first = recordMonsterDeath(spawned.state, {
    packId: spawned.pack.packId, monsterId: spawned.monsters[0].id,
    deathId: 'death:shared',
  });
  const conflict = recordMonsterDeath(first.state, {
    packId: spawned.pack.packId, monsterId: spawned.monsters[1].id,
    deathId: 'death:shared',
  });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.error, 'death_id_conflict');
  assert.deepEqual(conflict.state, first.state);
});

check('미지 팩/개체·오염 사망 입력 거부', () => {
  const spawned = spawnElitePack(createElitePackState(), championInput({ count: 3 }));
  const cases = [
    [{ packId: 'nope', monsterId: 'x', deathId: 'd' }, 'pack_not_found'],
    [{ packId: spawned.pack.packId, monsterId: 'nope', deathId: 'd' }, 'monster_not_found'],
    [{ packId: spawned.pack.packId, monsterId: spawned.monsters[0].id, deathId: '' }, 'invalid_death_id'],
    [{ packId: spawned.pack.packId, monsterId: spawned.monsters[0].id, deathId: 'd', tick: -1 }, 'invalid_tick'],
    [null, 'invalid_input'],
  ];
  for (const [input, error] of cases) {
    const r = recordMonsterDeath(spawned.state, input);
    assert.equal(r.ok, false);
    assert.equal(r.error, error);
    assert.deepEqual(r.state, spawned.state);
  }
});

// ---- 상태 검증/위조 ------------------------------------------------------------

check('위조 저장본 거부: 되살리기·원장 삭제·보상 변조·보너스 표시 지우기', () => {
  const spawned = spawnElitePack(createElitePackState(), championInput({ count: 3 }));
  let s = spawned.state;
  for (const m of spawned.monsters) {
    s = recordMonsterDeath(s, {
      packId: spawned.pack.packId, monsterId: m.id, deathId: `death:${m.id}`,
    }).state;
  }
  assert.equal(validateElitePackState(s).ok, true);
  const tamper = (fn) => {
    const copy = JSON.parse(serializeElitePackState(s));
    fn(copy);
    return copy;
  };
  const forged = [
    tamper((c) => { c.packs[0].monsters[0].alive = true; c.packs[0].monsters[0].hp = c.packs[0].monsters[0].maxHp; c.packs[0].monsters[0].deathId = null; }),
    tamper((c) => { c.deaths = c.deaths.slice(1); }),
    tamper((c) => { c.packs[0].monsters[0].reward.silver = 9999; }),
    tamper((c) => { c.packs[0].clearReward.issued = false; c.packs[0].clearReward.issuedByDeathId = null; }),
    tamper((c) => { c.packs[0].monsters[0].maxHp = 99999; }),
    tamper((c) => { c.deaths.push({ ...c.deaths[0] }); }),
    tamper((c) => { c.version = 99; }),
  ];
  for (const f of forged) {
    assert.equal(validateElitePackState(f).ok, false);
    assert.equal(restoreElitePackState(f), null);
    assert.equal(spawnElitePack(f, championInput({ packId: 'new' })).error, 'invalid_state');
  }
});

check('전투로 깎인 hp 저장/재로드 후에도 사망 정산 1회 유지', () => {
  const spawned = spawnElitePack(createElitePackState(), championInput({ count: 3 }));
  const damaged = JSON.parse(serializeElitePackState(spawned.state));
  damaged.packs[0].monsters[0].hp = 37;
  const restored = restoreElitePackState(damaged);
  assert.ok(restored);
  const death = recordMonsterDeath(restored, {
    packId: spawned.pack.packId, monsterId: spawned.monsters[0].id,
    deathId: 'death:damaged',
  });
  assert.equal(death.ok, true);
  assert.equal(death.reward.silver, 21);
  const zeroAlive = JSON.parse(serializeElitePackState(spawned.state));
  zeroAlive.packs[0].monsters[0].hp = 0;
  assert.equal(restoreElitePackState(zeroAlive), null);
});

check('프로토타입 키 packId/deathId도 안전하게 기록·차단', () => {
  const spawned = spawnElitePack(createElitePackState(),
    championInput({ packId: '__proto__', count: 3 }));
  assert.equal(spawned.ok, true);
  const death = recordMonsterDeath(spawned.state, {
    packId: '__proto__', monsterId: '__proto__:0', deathId: 'constructor',
  });
  assert.equal(death.ok, true);
  const restored = restoreElitePackState(serializeElitePackState(death.state));
  const dup = recordMonsterDeath(restored, {
    packId: '__proto__', monsterId: '__proto__:0', deathId: 'constructor',
  });
  assert.equal(dup.duplicate, true);
  assert.equal({}.polluted, undefined);
});

check('오염 스폰 입력 거부 묶음(예외 없음)', () => {
  const s = createElitePackState();
  const cases = [
    [null, 'invalid_input'],
    [championInput({ packId: '' }), 'invalid_pack_id'],
    [championInput({ kind: 'boss' }), 'invalid_kind'],
    [championInput({ floor: 0 }), 'invalid_floor'],
    [championInput({ floor: 1000 }), 'invalid_floor'],
    [championInput({ difficulty: 'hard' }), 'invalid_difficulty'],
    [championInput({ baseMonster: { ...BASE, maxHp: 0 } }), 'invalid_base_monster'],
    [championInput({ baseMonster: { ...BASE, silver: NaN } }), 'invalid_base_monster'],
    [championInput({ position: { x: Infinity, y: 0 } }), 'invalid_position'],
    [championInput({ seed: undefined }), 'invalid_seed'],
    [championInput({ seed: '' }), 'invalid_seed'],
  ];
  for (const [input, error] of cases) {
    const r = spawnElitePack(s, input);
    assert.equal(r.ok, false, error);
    assert.equal(r.error, error);
    assert.deepEqual(r.state, s);
  }
  const evil = {};
  Object.defineProperty(evil, 'packId', { get() { throw new Error('x'); } });
  assert.equal(spawnElitePack(s, evil).ok, false);
  assert.equal(spawnElitePack(null, championInput()).error, 'invalid_state');
});

check('요약/조회/별칭/default export', () => {
  let r = spawnElitePack(createElitePackState(), championInput({ count: 3 }));
  r = spawnElitePack(r.state, uniqueInput({ minionCount: 4 }));
  const pack = getElitePack(r.state, 'dungeon2:unique:1');
  assert.equal(pack.monsters.length, 5);
  assert.equal(getElitePack(r.state, 'nope'), null);
  const summary = summarizeElitePackState(r.state);
  assert.deepEqual(summary, {
    packs: 2, championPacks: 1, uniquePacks: 1,
    monstersAlive: 8, monstersDead: 0, clearedPacks: 0, deathsRecorded: 0,
  });
  assert.equal(settleMonsterDeath, recordMonsterDeath);
  assert.equal(elites.spawnElitePack, spawnElitePack);
  assert.equal(summarizeElitePackState(null), null);
});

console.log(`\nrpg_monster_elites_minions_test: ${passed}/${passed} checks passed`);
