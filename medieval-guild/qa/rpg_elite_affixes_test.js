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
  applyAffixesToMonster,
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

console.log(`\n${passed} passed`);
