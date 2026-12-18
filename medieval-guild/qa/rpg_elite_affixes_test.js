// rpg_elite_affixes_test.js — 챔피언/유니크 엘리트 수식어 반례 테스트
// 실행: node medieval-guild/qa/rpg_elite_affixes_test.js

import assert from 'node:assert/strict';
import elite, {
  AFFIXES,
  AFFIX_IDS,
  AFFIX_COUNT_BY_DIFFICULTY,
  CAPS,
  getAffix,
  affixPoolForFloor,
  createSeededRng,
  rollEliteAffixes,
  computeAffixEffects,
  calculateTriggerDamage,
  deathTriggers,
  createDeathTriggerLedger,
  serializeDeathTriggerLedger,
  restoreDeathTriggerLedger,
  isDeathProcessed,
  resolveDeathTriggersOnce,
  applyAffixesToMonster,
  RESISTANCE_UNIT,
  RESISTANCE_CAP,
} from '../src/rpg/elite_affixes.js';

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log('ok -', name);
}

function seqRng(values) {
  let i = 0;
  const rng = () => values[i++];
  rng.calls = () => i;
  return rng;
}

// ---- 정의 -------------------------------------------------------------------

check('수식어 15종, id 중복 없음, 필수 10종 포함', () => {
  assert.equal(AFFIXES.length, 15);
  assert.equal(new Set(AFFIX_IDS).size, 15);
  for (const id of ['swift', 'fire_enchanted', 'cold_enchanted', 'lightning_enchanted',
    'stone_skin', 'magic_resistant', 'cursed', 'vampiric', 'teleport', 'splitting']) {
    assert.ok(AFFIX_IDS.includes(id), id);
  }
  const names = AFFIXES.map((a) => a.nameKo);
  for (const ko of ['신속', '화염강화', '냉기강화', '번개방출', '돌피부',
    '마법저항', '저주', '흡혈', '순간이동', '분열']) assert.ok(names.includes(ko), ko);
});

check('getAffix: 미지/오염 id는 null', () => {
  assert.equal(getAffix('swift').nameKo, '신속');
  assert.equal(getAffix('nope'), null);
  assert.equal(getAffix(null), null);
  assert.equal(getAffix(42), null);
  assert.equal(getAffix('__proto__'), null);
});

check('층별 풀: 1층은 minFloor 1인 5종, 깊은 층은 15종 전부', () => {
  assert.deepEqual(affixPoolForFloor(1).map((a) => a.id),
    ['swift', 'fire_enchanted', 'cold_enchanted', 'stone_skin', 'extra_strong']);
  assert.equal(affixPoolForFloor(10).length, 15);
  assert.equal(affixPoolForFloor(0), null);
  assert.equal(affixPoolForFloor(1.5), null);
  assert.equal(affixPoolForFloor('3'), null);
});

// ---- 난이도별 개수 / 결정론 --------------------------------------------------

check('개수: 보통1·악몽2·지옥3 (한글 별칭 포함)', () => {
  assert.deepEqual({ ...AFFIX_COUNT_BY_DIFFICULTY }, { normal: 1, nightmare: 2, hell: 3 });
  assert.equal(rollEliteAffixes({ seed: 'a', floor: 10, difficulty: 'normal' }).affixIds.length, 1);
  assert.equal(rollEliteAffixes({ seed: 'a', floor: 10, difficulty: '악몽' }).affixIds.length, 2);
  assert.equal(rollEliteAffixes({ seed: 'a', floor: 10, difficulty: '지옥' }).affixIds.length, 3);
});

check('같은 시드+층+난이도+등급 = 같은 조합 (반복 100회)', () => {
  const first = rollEliteAffixes({ seed: 'boss-7', floor: 12, difficulty: 'hell', rank: 'unique' });
  for (let i = 0; i < 100; i += 1) {
    const r = rollEliteAffixes({ seed: 'boss-7', floor: 12, difficulty: 'hell', rank: 'unique' });
    assert.deepEqual(r.affixIds, first.affixIds);
  }
});

check('숫자 시드도 결정론, 다른 시드는 (대체로) 다른 조합', () => {
  const a = rollEliteAffixes({ seed: 12345, floor: 10, difficulty: 'hell' });
  const b = rollEliteAffixes({ seed: 12345, floor: 10, difficulty: 'hell' });
  assert.deepEqual(a.affixIds, b.affixIds);
  const combos = new Set();
  for (let s = 0; s < 50; s += 1) {
    combos.add(rollEliteAffixes({ seed: s, floor: 10, difficulty: 'hell' }).affixIds.join(','));
  }
  assert.ok(combos.size > 20, `조합 다양성 ${combos.size}`);
});

check('중복 없음: 시드 500개 x 지옥 전부 서로 다른 3종', () => {
  for (let s = 0; s < 500; s += 1) {
    const r = rollEliteAffixes({ seed: `s${s}`, floor: 20, difficulty: 'hell' });
    assert.equal(r.ok, true);
    assert.equal(new Set(r.affixIds).size, 3);
  }
});

check('1층 지옥도 풀 5종 안에서 중복 없이 3종', () => {
  for (let s = 0; s < 100; s += 1) {
    const r = rollEliteAffixes({ seed: s, floor: 1, difficulty: 'hell' });
    assert.equal(new Set(r.affixIds).size, 3);
    for (const id of r.affixIds) assert.ok(getAffix(id).minFloor <= 1);
  }
});

check('유니크도 개수 동일, 효과 배율만 1.25배', () => {
  const champ = rollEliteAffixes({ seed: 'x', floor: 10, difficulty: 'hell', rank: 'champion' });
  const uniq = computeAffixEffects(champ.affixIds, { floor: 10, difficulty: 'hell', rank: 'unique' });
  assert.equal(champ.affixIds.length, 3);
  assert.ok(uniq.effects.scale > champ.effects.scale);
  assert.equal(Math.round((uniq.effects.scale / champ.effects.scale) * 10000) / 10000, 1.25);
});

// ---- RNG 주입 ----------------------------------------------------------------

check('함수형 RNG: 추첨값대로 결정론 추출, draws=개수', () => {
  const rng = seqRng([0, 0, 0]);
  const r = rollEliteAffixes({ floor: 10, difficulty: 'hell', rng });
  assert.equal(r.ok, true);
  assert.deepEqual(r.affixIds, ['swift', 'fire_enchanted', 'cold_enchanted']);
  assert.equal(r.draws, 3);
  assert.equal(rng.calls(), 3);
});

check('{next()} RNG도 동일하게 동작', () => {
  const values = [0.999, 0.999, 0.999];
  let i = 0;
  const r = rollEliteAffixes({ floor: 10, difficulty: 'hell', rng: { next: () => values[i++] } });
  assert.equal(r.ok, true);
  assert.equal(new Set(r.affixIds).size, 3);
  assert.equal(r.affixIds[0], 'spectral_hit'); // 풀 마지막 원소와 교환
});

check('createSeededRng: 함수형/{next()} 양쪽, [0,1) 범위, 같은 시드 같은 수열', () => {
  const a = createSeededRng('seed');
  const b = createSeededRng('seed');
  for (let i = 0; i < 100; i += 1) {
    const v = a();
    assert.ok(v >= 0 && v < 1);
    assert.equal(v, b.next());
  }
  assert.equal(createSeededRng(null), null);
  assert.equal(createSeededRng(''), null);
  assert.equal(createSeededRng(NaN), null);
  assert.equal(createSeededRng({}), null);
});

check('비정상 RNG는 클램프 없이 전체 거부, 부분 조합 없음', () => {
  for (const bad of [() => NaN, () => Infinity, () => 1, () => -0.1, () => '0.5',
    () => { throw new Error('boom'); }, { next: () => undefined }, 42, 'rng', null]) {
    const r = rollEliteAffixes({ floor: 10, difficulty: 'hell', rng: bad });
    assert.equal(r.ok, false, String(bad));
    assert.equal(r.error, 'invalid_rng');
    assert.deepEqual(r.affixIds, []);
  }
});

check('중간 추첨이 비정상이면 거부하고 성공 추첨 수만 보고', () => {
  const rng = seqRng([0.5, NaN, 0.5]);
  const r = rollEliteAffixes({ floor: 10, difficulty: 'hell', rng });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'invalid_rng');
  assert.equal(r.draws, 1);
  assert.deepEqual(r.affixes, []);
});

check('rng가 있으면 seed보다 우선 (seed 오염이어도 rng로 진행)', () => {
  const r = rollEliteAffixes({ seed: null, floor: 10, difficulty: 'normal', rng: () => 0 });
  assert.equal(r.ok, true);
  assert.deepEqual(r.affixIds, ['swift']);
});

// ---- 오염 입력 ---------------------------------------------------------------

check('오염 입력 무예외 거부', () => {
  const cases = [
    [null, 'invalid_input'], [undefined, 'invalid_input'], ['x', 'invalid_input'],
    [[], 'invalid_input'], [{}, 'invalid_floor'],
    [{ seed: 'a', floor: 0, difficulty: 'normal' }, 'invalid_floor'],
    [{ seed: 'a', floor: 1000, difficulty: 'normal' }, 'invalid_floor'],
    [{ seed: 'a', floor: 1.5, difficulty: 'normal' }, 'invalid_floor'],
    [{ seed: 'a', floor: '3', difficulty: 'normal' }, 'invalid_floor'],
    [{ seed: 'a', floor: NaN, difficulty: 'normal' }, 'invalid_floor'],
    [{ seed: 'a', floor: 3, difficulty: 'hard' }, 'invalid_difficulty'],
    [{ seed: 'a', floor: 3 }, 'invalid_difficulty'],
    [{ seed: 'a', floor: 3, difficulty: 'hell', rank: 'boss' }, 'invalid_rank'],
    [{ floor: 3, difficulty: 'hell' }, 'invalid_seed'],
    [{ seed: '', floor: 3, difficulty: 'hell' }, 'invalid_seed'],
    [{ seed: {}, floor: 3, difficulty: 'hell' }, 'invalid_seed'],
    [{ seed: Infinity, floor: 3, difficulty: 'hell' }, 'invalid_seed'],
  ];
  for (const [input, error] of cases) {
    const r = rollEliteAffixes(input);
    assert.equal(r.ok, false, JSON.stringify(input));
    assert.equal(r.error, error, JSON.stringify(input));
  }
});

check('던지는 getter/Proxy 입력도 무예외', () => {
  const evil = {};
  Object.defineProperty(evil, 'floor', { get() { throw new Error('x'); } });
  assert.equal(rollEliteAffixes(evil).ok, false);
  const proxy = new Proxy({}, { get() { throw new Error('x'); } });
  assert.equal(rollEliteAffixes(proxy).ok, false);
  assert.equal(computeAffixEffects(['swift'], proxy).ok, false);
  assert.equal(calculateTriggerDamage(proxy, { maxHp: 100 }), null);
});

check('입력 무변경: 얼린 입력으로도 동작하고 원본 그대로', () => {
  const input = Object.freeze({ seed: 'frozen', floor: 10, difficulty: 'hell', rank: 'unique' });
  const r = rollEliteAffixes(input);
  assert.equal(r.ok, true);
  assert.deepEqual({ ...input }, { seed: 'frozen', floor: 10, difficulty: 'hell', rank: 'unique' });
  const ids = Object.freeze(['swift', 'extra_strong']);
  const ctx = Object.freeze({ floor: 10, difficulty: 'hell' });
  assert.equal(computeAffixEffects(ids, ctx).ok, true);
  assert.deepEqual([...ids], ['swift', 'extra_strong']);
});

// ---- 효과 산출 / 캡 ----------------------------------------------------------

check('신속: 공속·이속 배율 (1층 보통 = 기본값)', () => {
  const { effects } = computeAffixEffects(['swift'], { floor: 1, difficulty: 'normal' });
  assert.equal(effects.attackSpeedMult, 1.5);
  assert.equal(effects.moveSpeedMult, 1.4);
  assert.equal(effects.damageMult, 1);
});

check('저항 합산 + 캡 75: 화염강화50+마법저항30=80 -> 75 캡', () => {
  const a = computeAffixEffects(['fire_enchanted', 'magic_resistant'],
    { floor: 10, difficulty: 'hell' }).effects;
  assert.equal(a.resistances.fire, 75);
  assert.equal(a.resistances.magic, 60);
  assert.equal(a.resistances.cold, 30); // 마법저항분만
});

check('저항은 층/난이도 스케일을 받지 않는다', () => {
  const low = computeAffixEffects(['stone_skin'], { floor: 1, difficulty: 'normal' }).effects;
  const high = computeAffixEffects(['stone_skin'], { floor: 99, difficulty: 'hell', rank: 'unique' }).effects;
  assert.equal(low.resistances.physical, 50);
  assert.equal(high.resistances.physical, 50);
});

check('캡: 깊은 층 지옥 유니크에서도 모든 배율이 캡 이하', () => {
  const ids = ['swift', 'extra_strong', 'aura_enchanted'];
  const { effects } = computeAffixEffects(ids, { floor: 999, difficulty: 'hell', rank: 'unique' });
  assert.ok(effects.attackSpeedMult <= CAPS.attackSpeedMult);
  assert.ok(effects.moveSpeedMult <= CAPS.moveSpeedMult);
  assert.ok(effects.damageMult <= CAPS.damageMult);
  assert.equal(effects.attackSpeedMult, CAPS.attackSpeedMult); // 실제로 캡에 닿음
});

check('캡: 흡혈·저주·순간이동·마나연소·방어무시·원소피해', () => {
  const { effects } = computeAffixEffects(
    ['vampiric', 'cursed', 'teleport', 'mana_burn', 'spectral_hit', 'fire_enchanted'],
    { floor: 999, difficulty: 'hell', rank: 'unique' });
  assert.equal(effects.lifeStealPct, CAPS.lifeStealPct);
  assert.equal(effects.curse.chancePct, CAPS.curseChancePct);
  assert.ok(effects.curse.damageTakenMult <= CAPS.curseDamageTakenMult);
  assert.equal(effects.teleport.chancePct, CAPS.teleportChancePct);
  assert.equal(effects.manaBurnPct, CAPS.manaBurnPct);
  assert.equal(effects.armorIgnorePct, CAPS.armorIgnorePct);
  assert.equal(effects.elementalDamage.fire, CAPS.elementalDamage);
});

check('층 스케일 캡: 51층과 999층 효과 동일', () => {
  const a = computeAffixEffects(['extra_strong'], { floor: 51, difficulty: 'normal' }).effects;
  const b = computeAffixEffects(['extra_strong'], { floor: 999, difficulty: 'normal' }).effects;
  assert.equal(a.damageMult, b.damageMult);
  assert.equal(a.scale, 2);
});

check('중복/미지/빈 수식어 목록 거부 (이중 합산 없음)', () => {
  const ctx = { floor: 10, difficulty: 'hell' };
  assert.equal(computeAffixEffects(['swift', 'swift'], ctx).error, 'duplicate_affix');
  assert.equal(computeAffixEffects(['nope'], ctx).error, 'unknown_affix');
  assert.equal(computeAffixEffects([], ctx).error, 'invalid_input');
  assert.equal(computeAffixEffects('swift', ctx).error, 'invalid_input');
  assert.equal(computeAffixEffects([null], ctx).error, 'unknown_affix');
  assert.equal(computeAffixEffects(['swift'], null).error, 'invalid_input');
  assert.equal(computeAffixEffects(['swift'], { floor: 0, difficulty: 'hell' }).error, 'invalid_floor');
});

// ---- 트리거 ------------------------------------------------------------------

check('사망 폭발: 화염강화 트리거와 피해 산출', () => {
  const { effects } = computeAffixEffects(['fire_enchanted'], { floor: 1, difficulty: 'normal' });
  assert.equal(effects.triggers.length, 1);
  assert.equal(effects.triggers[0].type, 'death_explosion');
  const deaths = deathTriggers(effects, { maxHp: 1000 });
  assert.equal(deaths.length, 1);
  assert.equal(deaths[0].damage, 500); // 최대 체력 50%
  assert.equal(deaths[0].element, 'fire');
  assert.equal(deaths[0].radius, 3);
});

check('번개방출은 피격 트리거라 사망 트리거에서 제외', () => {
  const { effects } = computeAffixEffects(
    ['lightning_enchanted', 'cold_enchanted', 'splitting'],
    { floor: 10, difficulty: 'hell' });
  assert.equal(effects.triggers.length, 3);
  const deaths = deathTriggers(effects, { maxHp: 2000 });
  assert.deepEqual(deaths.map((d) => d.type), ['death_nova', 'split_spawn']);
  const split = deaths.find((d) => d.type === 'split_spawn');
  assert.equal(split.spawnCount, 3);
  assert.equal(split.damage, 0);
});

check('트리거 피해 캡: 배율이 캡을 넘어도 최대 체력 100% 이하', () => {
  const calc = calculateTriggerDamage(
    { type: 'death_explosion', element: 'fire', damageMult: 99, radius: 3 }, { maxHp: 800 });
  assert.equal(calc.damage, 800);
  const { effects } = computeAffixEffects(['fire_enchanted'],
    { floor: 999, difficulty: 'hell', rank: 'unique' });
  assert.ok(effects.triggers[0].damageMult <= CAPS.triggerDamageMult);
});

check('트리거 오염 입력은 null 무예외', () => {
  assert.equal(calculateTriggerDamage(null, { maxHp: 100 }), null);
  assert.equal(calculateTriggerDamage({ damageMult: NaN }, { maxHp: 100 }), null);
  assert.equal(calculateTriggerDamage({ damageMult: -1 }, { maxHp: 100 }), null);
  assert.equal(calculateTriggerDamage({ damageMult: 0.5 }, { maxHp: 0 }), null);
  assert.equal(calculateTriggerDamage({ damageMult: 0.5 }, { maxHp: '100' }), null);
  assert.equal(deathTriggers(null, { maxHp: 100 }), null);
  assert.equal(deathTriggers({ triggers: 'x' }, { maxHp: 100 }), null);
});

// ---- 몬스터 적용 -------------------------------------------------------------

check('applyAffixesToMonster: 새 객체, 입력 무변경, 배율 적용', () => {
  const monster = Object.freeze({ id: 'm1', hp: 500, maxHp: 500, damage: 100, attackSpeed: 1, moveSpeed: 2 });
  const { effects } = computeAffixEffects(['swift', 'extra_strong', 'stone_skin'],
    { floor: 1, difficulty: 'normal' });
  const out = applyAffixesToMonster(monster, effects);
  assert.notEqual(out, monster);
  assert.equal(monster.damage, 100);
  assert.equal(out.damage, 175);
  assert.equal(out.attackSpeed, 1.6); // 보너스 합산 0.5+0.1
  assert.deepEqual(out.eliteAffixes, ['swift', 'extra_strong', 'stone_skin']);
  assert.equal(out.resistances.physical, 50);
  assert.equal(out.id, 'm1');
});

check('applyAffixesToMonster 오염 입력은 null', () => {
  const { effects } = computeAffixEffects(['swift'], { floor: 1, difficulty: 'normal' });
  assert.equal(applyAffixesToMonster(null, effects), null);
  assert.equal(applyAffixesToMonster({ damage: NaN }, effects), null);
  assert.equal(applyAffixesToMonster({ damage: -5 }, effects), null);
  assert.equal(applyAffixesToMonster({ damage: 10 }, null), null);
  assert.equal(applyAffixesToMonster({ damage: 10 }, { damageMult: 'x' }), null);
});

check('roll 결과 effects가 조합과 일치', () => {
  const r = rollEliteAffixes({ seed: 'match', floor: 15, difficulty: 'nightmare' });
  assert.deepEqual(r.effects.affixIds, r.affixIds);
  assert.equal(r.effects.difficulty, 'nightmare');
  assert.equal(r.count, 2);
  assert.equal(elite.rollEliteAffixes, rollEliteAffixes);
});


// ---- 닷 보완: 저항 보존 합산 + 사망 멱등 ------------------------------------

check('닷 반례: 기본 화염저항 40 + 수식어 +10 = 50 (덮어쓰기 없음)', () => {
  const monster = Object.freeze({
    damage: 10, resistances: Object.freeze({ fire: 40, cold: 30 }),
  });
  const out = applyAffixesToMonster(monster, {
    damageMult: 1, attackSpeedMult: 1, moveSpeedMult: 1,
    resistances: { fire: 10 }, affixIds: [], triggers: [],
  });
  assert.equal(out.resistances.fire, 50);
  assert.equal(out.resistances.cold, 30); // 수식어 없는 원소도 기존값 보존
  assert.equal(monster.resistances.fire, 40); // 입력 무변경
  assert.equal(out.resistanceUnit, 'percentage_points');
});

check('저항 합산: 기본40 + 난이도5 + 수식어10 = 55 (%p, 출처 무관·이중합산 없음)', () => {
  const hand = { resistances: { fire: 10 }, affixIds: [], triggers: [] };
  const viaOptions = applyAffixesToMonster(
    { damage: 1, resistances: { fire: 40 } }, hand,
    { difficultyResistances: { fire: 5 } });
  assert.equal(viaOptions.resistances.fire, 55);
  const viaMonster = applyAffixesToMonster(
    { damage: 1, resistances: { fire: 40 }, difficultyResistances: { fire: 5 } }, hand);
  assert.equal(viaMonster.resistances.fire, 55);
  // 같은 난이도 저항이 몬스터와 effects 양쪽에 있어도 한 번만 합산
  const { effects } = computeAffixEffects(['magic_resistant'], {
    floor: 5, difficulty: 'normal',
    baseResistances: { fire: 40 }, difficultyResistances: { fire: 5 },
  });
  assert.equal(effects.finalResistances.fire, 75); // 40+5+30=75 캡 도달
  assert.equal(effects.resistanceUnit, RESISTANCE_UNIT);
  assert.equal(effects.resistanceCap, RESISTANCE_CAP);
  const applied = applyAffixesToMonster(
    { damage: 1, resistances: { fire: 40 }, difficultyResistances: { fire: 5 } }, effects);
  assert.equal(applied.resistances.fire, 75);
  const low = computeAffixEffects(['stone_skin'], {
    floor: 1, difficulty: 'normal',
    baseResistances: { physical: 10 }, difficultyResistances: { physical: 5 },
  }).effects;
  assert.equal(low.finalResistances.physical, 65); // 10+5+50
  assert.equal(low.affixResistances.physical, 50);
});

check('저항 캡/하한: 합산 후 75 캡, 음수 기본은 캡 전 델타로 합산', () => {
  const capped = applyAffixesToMonster(
    { damage: 1, resistances: { fire: 70 } },
    { resistances: { fire: 10 }, affixIds: [], triggers: [] },
    { difficultyResistances: { fire: 10 } });
  assert.equal(capped.resistances.fire, 75); // 90 -> 75
  // 화염강화50+마법저항30=원값80, 기본 -20이면 60 (먼저 75로 자르면 55 오류)
  const { effects } = computeAffixEffects(['fire_enchanted', 'magic_resistant'], {
    floor: 10, difficulty: 'hell', baseResistances: { fire: -20 },
  });
  assert.equal(effects.affixResistances.fire, 80);
  assert.equal(effects.resistances.fire, 75); // 호환용 캡값
  assert.equal(effects.finalResistances.fire, 60);
  const out = applyAffixesToMonster(
    { damage: 1, resistances: { fire: -20 } }, effects);
  assert.equal(out.resistances.fire, 60);
  const floor = applyAffixesToMonster(
    { damage: 1, resistances: { fire: -90 } },
    { resistances: { fire: -50 }, affixIds: [], triggers: [] });
  assert.equal(floor.resistances.fire, -100); // 하한
});

check('오염 저항은 무예외 거부 (NaN·미지 원소·범위 밖·던지는 getter)', () => {
  const hand = { resistances: { fire: 10 }, affixIds: [], triggers: [] };
  assert.equal(applyAffixesToMonster({ damage: 1, resistances: { fire: NaN } }, hand), null);
  assert.equal(applyAffixesToMonster({ damage: 1, resistances: { arcane: 10 } }, hand), null);
  assert.equal(applyAffixesToMonster({ damage: 1, resistances: { fire: 101 } }, hand), null);
  assert.equal(applyAffixesToMonster({ damage: 1, resistances: 'x' }, hand), null);
  const evil = {};
  Object.defineProperty(evil, 'fire', { enumerable: true, get() { throw new Error('x'); } });
  assert.equal(applyAffixesToMonster({ damage: 1, resistances: evil }, hand), null);
  const bad = computeAffixEffects(['swift'], {
    floor: 1, difficulty: 'normal', baseResistances: { fire: Infinity },
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'invalid_resistances');
  const badRoll = rollEliteAffixes({
    seed: 'a', floor: 1, difficulty: 'normal', difficultyResistances: { cold: 'x' },
  });
  assert.equal(badRoll.ok, false);
  assert.equal(badRoll.error, 'invalid_resistances');
  assert.equal(badRoll.draws, 0);
});

check('다른 스탯도 덮어쓰기 없음: 가산 합산+캡, 객체형·목록 보존', () => {
  const monster = {
    damage: 100, attackSpeed: 1, moveSpeed: 1,
    resistances: { physical: 10 },
    elementalDamage: { fire: 0.4 },
    lifeStealPct: 20, manaBurnPct: 40, armorIgnorePct: 60, splitSpawnCount: 5,
    curse: { chancePct: 45, durationSec: 8, damageTakenMult: 1.5 },
    teleport: { chancePct: 10, cooldownSec: 5 },
    aura: { radius: 5, damageMult: 1.2 },
    eliteAffixes: ['swift'],
    triggers: [{ affixId: 'old', type: 'death_nova', on: 'death', damageMult: 0.1, radius: 1 }],
  };
  const { effects } = computeAffixEffects(
    ['fire_enchanted', 'vampiric', 'mana_burn', 'spectral_hit', 'splitting', 'cursed', 'teleport'],
    { floor: 10, difficulty: 'normal' });
  const out = applyAffixesToMonster(monster, effects);
  assert.equal(out.elementalDamage.fire, 1.226); // 기존 0.4 + (화염0.5+스펙트럴0.2)*층스케일1.18
  assert.equal(out.lifeStealPct, CAPS.lifeStealPct); // 20+15 -> 캡 25
  assert.equal(out.manaBurnPct, CAPS.manaBurnPct); // 40+25 -> 캡 50
  assert.equal(out.armorIgnorePct, CAPS.armorIgnorePct); // 60+50 -> 캡 75
  assert.equal(out.splitSpawnCount, CAPS.splitSpawnCount); // 5+3 -> 캡 6
  assert.equal(out.curse.chancePct, 45); // 기존이 강하면 보존
  assert.equal(out.teleport.chancePct, 29.5); // 수식어 25*층스케일1.18이 강하면 수식어
  assert.equal(out.aura.radius, 5); // 수식어에 오라 없으면 기존 보존
  assert.ok(out.eliteAffixes.includes('swift'));
  assert.ok(out.eliteAffixes.includes('fire_enchanted'));
  assert.equal(out.triggers[0].affixId, 'old'); // 기존 트리거 보존
  assert.ok(out.triggers.length > 1);
  assert.equal(monster.lifeStealPct, 20); // 입력 무변경
  // 오염된 기존 가산 스탯은 조용히 덮지 않고 거부
  assert.equal(applyAffixesToMonster({ damage: 1, lifeStealPct: 'x' }, effects), null);
  assert.equal(applyAffixesToMonster({ damage: 1, elementalDamage: { fire: -1 } }, effects), null);
});

check('사망 멱등: 같은 사망 ID 재호출 시 1회만 발동, 다른 ID는 발동', () => {
  const { effects } = computeAffixEffects(['fire_enchanted'], { floor: 1, difficulty: 'normal' });
  const ledger0 = createDeathTriggerLedger();
  const first = resolveDeathTriggersOnce(effects, { maxHp: 1000, deathId: 'death-1' }, ledger0);
  assert.equal(first.ok, true);
  assert.equal(first.duplicate, false);
  assert.equal(first.triggers.length, 1);
  assert.equal(first.triggers[0].damage, 500);
  assert.deepEqual(ledger0, { processedDeathIds: [] }); // 입력 원장 무변경
  const second = resolveDeathTriggersOnce(effects, { maxHp: 1000, deathId: 'death-1' }, first.ledger);
  assert.equal(second.ok, true);
  assert.equal(second.duplicate, true);
  assert.deepEqual(second.triggers, []);
  const other = resolveDeathTriggersOnce(effects, { maxHp: 1000, deathId: 'death-2' }, second.ledger);
  assert.equal(other.duplicate, false);
  assert.equal(other.triggers.length, 1);
  assert.equal(isDeathProcessed(other.ledger, 'death-1'), true);
  assert.equal(isDeathProcessed(other.ledger, 'death-3'), false);
  // 숫자/문자열 ID 정규화: 7과 '7'은 같은 사망
  const num = resolveDeathTriggersOnce(effects, { maxHp: 100, deathId: 7 }, other.ledger);
  assert.equal(num.duplicate, false);
  const str = resolveDeathTriggersOnce(effects, { maxHp: 100, deathId: '7' }, num.ledger);
  assert.equal(str.duplicate, true);
});

check('사망 멱등: 저장/재로드(JSON) 후에도 중복 차단', () => {
  const { effects } = computeAffixEffects(['cold_enchanted', 'splitting'],
    { floor: 10, difficulty: 'normal' });
  const first = resolveDeathTriggersOnce(effects, { maxHp: 2000, deathId: 'save-1' },
    createDeathTriggerLedger());
  assert.equal(first.triggers.length, 2);
  const saved = serializeDeathTriggerLedger(first.ledger);
  assert.equal(typeof saved, 'string');
  const restored = restoreDeathTriggerLedger(saved);
  assert.deepEqual(restored, first.ledger);
  const again = resolveDeathTriggersOnce(effects, { maxHp: 2000, deathId: 'save-1' }, restored);
  assert.equal(again.duplicate, true);
  assert.deepEqual(again.triggers, []);
  // 이미 파싱된 객체로 복원해도 동일
  const restored2 = restoreDeathTriggerLedger(JSON.parse(saved));
  assert.equal(resolveDeathTriggersOnce(effects, { maxHp: 1, deathId: 'save-1' }, restored2).duplicate, true);
});

check('사망 멱등 오염/실패: 무예외, 실패 시 기록 안 해 재시도 가능', () => {
  const { effects } = computeAffixEffects(['fire_enchanted'], { floor: 1, difficulty: 'normal' });
  const ledger = createDeathTriggerLedger();
  for (const badId of [undefined, null, '', '   ', NaN, {}, []]) {
    const r = resolveDeathTriggersOnce(effects, { maxHp: 100, deathId: badId }, ledger);
    assert.equal(r.ok, false);
    assert.equal(r.error, 'invalid_death_id');
    assert.deepEqual(r.ledger, { processedDeathIds: [] });
  }
  assert.equal(resolveDeathTriggersOnce(effects, { maxHp: 100, deathId: 'x' },
    { processedDeathIds: 'x' }).error, 'invalid_ledger');
  assert.equal(createDeathTriggerLedger(['a', 'a', 'b']).processedDeathIds.length, 2);
  assert.equal(createDeathTriggerLedger([null]), null);
  assert.equal(restoreDeathTriggerLedger('{broken'), null);
  assert.equal(restoreDeathTriggerLedger('{"processedDeathIds":[null]}'), null);
  assert.equal(serializeDeathTriggerLedger(null), null);
  // 피해 산출 실패(maxHp 오염)는 원장에 남기지 않음 -> 올바른 재시도 발동
  const failed = resolveDeathTriggersOnce(effects, { maxHp: 0, deathId: 'retry-1' }, ledger);
  assert.equal(failed.ok, false);
  assert.deepEqual(failed.ledger, { processedDeathIds: [] });
  const retried = resolveDeathTriggersOnce(effects, { maxHp: 1000, deathId: 'retry-1' }, failed.ledger);
  assert.equal(retried.duplicate, false);
  assert.equal(retried.triggers.length, 1);
  // 사망 트리거 없는 수식어도 사망 1회로 기록
  const swift = computeAffixEffects(['swift'], { floor: 1, difficulty: 'normal' }).effects;
  const s1 = resolveDeathTriggersOnce(swift, { maxHp: 100, deathId: 'swift-1' }, ledger);
  assert.deepEqual(s1.triggers, []);
  assert.equal(resolveDeathTriggersOnce(swift, { maxHp: 100, deathId: 'swift-1' }, s1.ledger).duplicate, true);
});


console.log(`\n${passed} passed`);
