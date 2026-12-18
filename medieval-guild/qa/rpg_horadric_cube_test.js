// rpg_horadric_cube_test.js — 심연의 큐브 반례 테스트
// 실행: node medieval-guild/qa/rpg_horadric_cube_test.js

import assert from 'node:assert/strict';
import cube, {
  RUNES,
  GEM_GRADES,
  AFFIX_POOLS,
  rerollSilverCost,
  createCubeState,
  restoreCubeState,
  loadCubeState,
  serializeCubeState,
  previewRecipe,
  transmute,
} from '../src/rpg/horadric_cube.js';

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

function sword() {
  return {
    id: 'sword-1',
    slot: 'weapon',
    level: 10,
    affixes: [
      { key: 'damage_pct', value: 10 },
      { key: 'crit_chance_pct', value: 3 },
    ],
  };
}

// ---- 룬 합성 ---------------------------------------------------------------

check('룬 3개 -> 상위 룬 1개, 재료 차감', () => {
  const s = createCubeState({ inventory: { 'rune:el': 5 }, silver: 100 });
  const r = transmute(s, { txId: 't1', ingredients: ['rune:el', 'rune:el', 'rune:el'] });
  assert.equal(r.ok, true);
  assert.equal(r.recipe, 'rune_upgrade');
  assert.deepEqual(r.produced, { 'rune:eld': 1 });
  assert.equal(r.state.inventory['rune:el'], 2);
  assert.equal(r.state.inventory['rune:eld'], 1);
  assert.equal(r.draws, 0);
});

check('{id,count} 형태 재료도 동일하게 동작', () => {
  const s = createCubeState({ inventory: { 'rune:tal': 3 } });
  const r = transmute(s, { txId: 't2', ingredients: [{ id: 'rune:tal', count: 3 }] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.produced, { 'rune:ral': 1 });
  assert.equal(r.state.inventory['rune:tal'], undefined);
});

check('룬 2개는 미지 레시피, 무변경', () => {
  const s = createCubeState({ inventory: { 'rune:el': 2 } });
  const r = transmute(s, { txId: 't3', ingredients: ['rune:el', 'rune:el'] });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'unknown_recipe');
  assert.equal(r.state, s);
  assert.equal(s.inventory['rune:el'], 2);
});

check('룬 4개는 미지 레시피, 무변경', () => {
  const s = createCubeState({ inventory: { 'rune:el': 4 } });
  const r = transmute(s, {
    txId: 't4',
    ingredients: ['rune:el', 'rune:el', 'rune:el', 'rune:el'],
  });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'unknown_recipe');
  assert.equal(r.state, s);
});

check('서로 다른 룬 혼합(2+1)은 미지 레시피', () => {
  const s = createCubeState({ inventory: { 'rune:el': 2, 'rune:eld': 1 } });
  const r = transmute(s, { txId: 't5', ingredients: ['rune:el', 'rune:el', 'rune:eld'] });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'unknown_recipe');
  assert.equal(r.state, s);
});

check('서로 다른 룬 3종 혼합도 미지 레시피', () => {
  const s = createCubeState({ inventory: { 'rune:el': 1, 'rune:eld': 1, 'rune:tir': 1 } });
  const r = transmute(s, { txId: 't6', ingredients: ['rune:el', 'rune:eld', 'rune:tir'] });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'unknown_recipe');
});

check('최고 룬 zod 3개는 max_grade, 차감 없음', () => {
  const s = createCubeState({ inventory: { 'rune:zod': 3 } });
  const r = transmute(s, { txId: 't7', ingredients: [{ id: 'rune:zod', count: 3 }] });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'max_grade');
  assert.equal(r.state, s);
  assert.equal(s.inventory['rune:zod'], 3);
});

check('룬 사다리 끝단: cham 3개 -> zod', () => {
  const s = createCubeState({ inventory: { 'rune:cham': 3 } });
  const r = transmute(s, { txId: 't8', ingredients: [{ id: 'rune:cham', count: 3 }] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.produced, { 'rune:zod': 1 });
  assert.equal(RUNES[RUNES.length - 1], 'zod');
});

check('재료 부족 시 차감 없이 실패(원자성)', () => {
  const s = createCubeState({ inventory: { 'rune:el': 2 } });
  const r = transmute(s, { txId: 't9', ingredients: [{ id: 'rune:el', count: 3 }] });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'insufficient_materials');
  assert.equal(r.state, s);
  assert.deepEqual(s.inventory, { 'rune:el': 2 });
  assert.deepEqual(s.ledger, {});
});

// ---- 보석 업그레이드 ---------------------------------------------------------

check('보석 3개 -> 다음 등급', () => {
  const s = createCubeState({ inventory: { 'gem:ruby:chipped': 3 } });
  const r = transmute(s, { txId: 'g1', ingredients: [{ id: 'gem:ruby:chipped', count: 3 }] });
  assert.equal(r.ok, true);
  assert.equal(r.recipe, 'gem_upgrade');
  assert.deepEqual(r.produced, { 'gem:ruby:flawed': 1 });
});

check('보석 등급 사다리 전체: flawed->normal->flawless->perfect', () => {
  let s = createCubeState({ inventory: { 'gem:diamond:flawed': 27 } });
  // 27 flawed -> 9 normal -> 3 flawless -> 1 perfect
  let n = 0;
  const step = (id) => {
    const r = transmute(s, { txId: 'ladder-' + (n++), ingredients: [{ id, count: 3 }] });
    assert.equal(r.ok, true, id);
    s = r.state;
  };
  for (let i = 0; i < 9; i++) step('gem:diamond:flawed');
  for (let i = 0; i < 3; i++) step('gem:diamond:normal');
  step('gem:diamond:flawless');
  assert.equal(s.inventory['gem:diamond:perfect'], 1);
  assert.equal(GEM_GRADES[GEM_GRADES.length - 1], 'perfect');
});

check('perfect 보석 3개는 max_grade', () => {
  const s = createCubeState({ inventory: { 'gem:ruby:perfect': 3 } });
  const r = transmute(s, { txId: 'g2', ingredients: [{ id: 'gem:ruby:perfect', count: 3 }] });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'max_grade');
  assert.equal(r.state, s);
});

check('보석 종류 혼합은 미지 레시피', () => {
  const s = createCubeState({ inventory: { 'gem:ruby:chipped': 2, 'gem:sapphire:chipped': 1 } });
  const r = transmute(s, {
    txId: 'g3',
    ingredients: ['gem:ruby:chipped', 'gem:ruby:chipped', 'gem:sapphire:chipped'],
  });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'unknown_recipe');
});

check('보석 등급 혼합은 미지 레시피', () => {
  const s = createCubeState({ inventory: { 'gem:ruby:chipped': 2, 'gem:ruby:flawed': 1 } });
  const r = transmute(s, {
    txId: 'g4',
    ingredients: ['gem:ruby:chipped', 'gem:ruby:chipped', 'gem:ruby:flawed'],
  });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'unknown_recipe');
});

// ---- 물약 합성 ---------------------------------------------------------------

check('물약 3개 -> 다음 등급', () => {
  const s = createCubeState({ inventory: { 'potion:health:minor': 3 } });
  const r = transmute(s, { txId: 'p1', ingredients: [{ id: 'potion:health:minor', count: 3 }] });
  assert.equal(r.ok, true);
  assert.equal(r.recipe, 'potion_upgrade');
  assert.deepEqual(r.produced, { 'potion:health:normal': 1 });
});

check('super 물약 3개는 max_grade', () => {
  const s = createCubeState({ inventory: { 'potion:mana:super': 3 } });
  const r = transmute(s, { txId: 'p2', ingredients: [{ id: 'potion:mana:super', count: 3 }] });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'max_grade');
});

check('체력+마나(같은 등급) -> 회복 물약', () => {
  const s = createCubeState({ inventory: { 'potion:health:normal': 1, 'potion:mana:normal': 1 } });
  const r = transmute(s, {
    txId: 'p3',
    ingredients: ['potion:health:normal', 'potion:mana:normal'],
  });
  assert.equal(r.ok, true);
  assert.equal(r.recipe, 'potion_rejuvenation');
  assert.deepEqual(r.produced, { 'potion:rejuvenation:minor': 1 });
});

check('greater 체력+마나 -> 완전 회복 물약', () => {
  const s = createCubeState({ inventory: { 'potion:health:greater': 1, 'potion:mana:greater': 1 } });
  const r = transmute(s, {
    txId: 'p4',
    ingredients: ['potion:mana:greater', 'potion:health:greater'],
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.produced, { 'potion:rejuvenation:full': 1 });
});

check('체력+마나 등급 불일치는 미지 레시피', () => {
  const s = createCubeState({ inventory: { 'potion:health:minor': 1, 'potion:mana:super': 1 } });
  const r = transmute(s, {
    txId: 'p5',
    ingredients: ['potion:health:minor', 'potion:mana:super'],
  });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'unknown_recipe');
  assert.equal(r.state, s);
});

check('체력 물약 2개만으로는 합성 불가', () => {
  const s = createCubeState({ inventory: { 'potion:health:normal': 2 } });
  const r = transmute(s, {
    txId: 'p6',
    ingredients: ['potion:health:normal', 'potion:health:normal'],
  });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'unknown_recipe');
});

check('회복 물약 3개는 재합성 불가', () => {
  const s = createCubeState({ inventory: { 'potion:rejuvenation:minor': 3 } });
  const r = transmute(s, {
    txId: 'p7',
    ingredients: [{ id: 'potion:rejuvenation:minor', count: 3 }],
  });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'unknown_recipe');
});

// ---- 장비 재연성 -------------------------------------------------------------

check('재연성 성공: perfect 보석+은화 차감, 옵션 교체, 추첨 횟수 결정론', () => {
  const s = createCubeState({ inventory: { 'gem:ruby:perfect': 1 }, silver: 100 });
  const rng = seqRng([0, 0.5, 0, 0.5]);
  const r = transmute(s, { txId: 'r1', ingredients: ['gem:ruby:perfect'], equipment: sword() }, rng);
  assert.equal(r.ok, true);
  assert.equal(r.recipe, 'equipment_reroll');
  assert.equal(r.draws, 4); // 옵션 2개 x 2
  assert.equal(rng.calls(), 4);
  assert.equal(r.silverCost, rerollSilverCost(10)); // 22.5
  assert.equal(r.state.silver, 77.5);
  assert.equal(r.state.inventory['gem:ruby:perfect'], undefined);
  assert.equal(r.equipment.affixes.length, 2);
  assert.equal(r.equipment.rerollCount, 1);
  assert.equal(r.equipment.id, 'sword-1');
});

check('재연성 결정론: 같은 RNG 수열 -> 같은 결과', () => {
  const mk = () => createCubeState({ inventory: { 'gem:skull:perfect': 1 }, silver: 1000 });
  const a = transmute(mk(), { txId: 'r2', ingredients: ['gem:skull:perfect'], equipment: sword() },
    seqRng([0.1, 0.2, 0.3, 0.4]));
  const b = transmute(mk(), { txId: 'r2', ingredients: ['gem:skull:perfect'], equipment: sword() },
    seqRng([0.1, 0.2, 0.3, 0.4]));
  assert.deepEqual(a.equipment, b.equipment);
  assert.deepEqual(a.state, b.state);
});

check('재연성 옵션은 중복 없고 풀 범위 안', () => {
  const pool = new Map(AFFIX_POOLS.weapon.map((a) => [a.key, a]));
  for (let seed = 0; seed < 50; seed++) {
    const s = createCubeState({ inventory: { 'gem:topaz:perfect': 1 }, silver: 1000 });
    let x = seed + 1;
    const rng = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
    const r = transmute(s, { txId: 'rr' + seed, ingredients: ['gem:topaz:perfect'], equipment: sword() }, rng);
    assert.equal(r.ok, true);
    const keys = r.equipment.affixes.map((a) => a.key);
    assert.equal(new Set(keys).size, keys.length);
    for (const affix of r.equipment.affixes) {
      const def = pool.get(affix.key);
      assert.ok(def, affix.key);
      assert.ok(affix.value >= def.min && affix.value <= def.max, affix.key + '=' + affix.value);
    }
  }
});

check('재연성 경계값: RNG 0 -> 풀 첫 옵션 최소값, 0.999... -> 최대값', () => {
  const s = createCubeState({ inventory: { 'gem:ruby:perfect': 1 }, silver: 1000 });
  const low = transmute(s, { txId: 'rb1', ingredients: ['gem:ruby:perfect'], equipment: sword() },
    seqRng([0, 0, 0, 0]));
  assert.deepEqual(low.equipment.affixes[0], { key: 'damage_pct', value: 5 });
  const s2 = createCubeState({ inventory: { 'gem:ruby:perfect': 1 }, silver: 1000 });
  const high = transmute(s2, { txId: 'rb2', ingredients: ['gem:ruby:perfect'], equipment: sword() },
    seqRng([0.999999, 0.999999, 0.999999, 0.999999]));
  assert.equal(high.equipment.affixes[0].key, 'strength');
  assert.equal(high.equipment.affixes[0].value, 15);
});

check('{next()} 객체형 RNG 호환', () => {
  const s = createCubeState({ inventory: { 'gem:ruby:perfect': 1 }, silver: 1000 });
  const values = [0.2, 0.2, 0.2, 0.2];
  let i = 0;
  const r = transmute(s, { txId: 'r3', ingredients: ['gem:ruby:perfect'], equipment: sword() },
    { next: () => values[i++] });
  assert.equal(r.ok, true);
  assert.equal(i, 4);
});

check('perfect 아닌 보석으로는 재연성 불가', () => {
  const s = createCubeState({ inventory: { 'gem:ruby:flawless': 1 }, silver: 1000 });
  const r = transmute(s, { txId: 'r4', ingredients: ['gem:ruby:flawless'], equipment: sword() },
    seqRng([0, 0, 0, 0]));
  assert.equal(r.ok, false);
  assert.equal(r.error, 'unknown_recipe');
  assert.equal(r.state, s);
});

check('장비 없이 perfect 보석만 넣으면 미지 레시피', () => {
  const s = createCubeState({ inventory: { 'gem:ruby:perfect': 1 }, silver: 1000 });
  const r = transmute(s, { txId: 'r5', ingredients: ['gem:ruby:perfect'] }, seqRng([0]));
  assert.equal(r.ok, false);
  assert.equal(r.error, 'unknown_recipe');
});

check('은화 부족 시 재연성 실패, 보석·은화 무변경, RNG 미소비', () => {
  const s = createCubeState({ inventory: { 'gem:ruby:perfect': 1 }, silver: 22.49 });
  const rng = seqRng([0, 0, 0, 0]);
  const r = transmute(s, { txId: 'r6', ingredients: ['gem:ruby:perfect'], equipment: sword() }, rng);
  assert.equal(r.ok, false);
  assert.equal(r.error, 'insufficient_silver');
  assert.equal(r.state, s);
  assert.equal(rng.calls(), 0);
});

check('소수 은화 보존: 287.20896은 내림 없이 그대로 유지/차감', () => {
  const s = createCubeState({ inventory: { 'rune:el': 3 }, silver: 287.20896 });
  const r = transmute(s, { txId: 's1', ingredients: [{ id: 'rune:el', count: 3 }] });
  assert.equal(r.ok, true);
  assert.equal(r.state.silver, 287.20896);

  const s2 = createCubeState({ inventory: { 'gem:ruby:perfect': 1 }, silver: 287.20896 });
  const r2 = transmute(s2, { txId: 's2', ingredients: ['gem:ruby:perfect'], equipment: sword() },
    seqRng([0, 0, 0, 0]));
  assert.equal(r2.ok, true);
  assert.equal(r2.state.silver, 287.20896 - 22.5);
  assert.ok(r2.state.silver > 264 && r2.state.silver < 265);
});

// ---- RNG 거부 (클램프 없음, 전부 무변경) --------------------------------------

for (const [name, rng] of [
  ['누락 RNG', undefined],
  ['null RNG', null],
  ['숫자 RNG', 42],
  ['next 없는 객체', {}],
  ['NaN 반환', () => NaN],
  ['Infinity 반환', () => Infinity],
  ['-Infinity 반환', () => -Infinity],
  ['1 반환(범위 밖)', () => 1],
  ['음수 반환', () => -0.1],
  ['문자열 반환', () => '0.5'],
  ['예외 던지는 RNG', () => { throw new Error('boom'); }],
]) {
  check('invalid_rng 거부: ' + name, () => {
    const s = createCubeState({ inventory: { 'gem:ruby:perfect': 1 }, silver: 1000 });
    const before = JSON.stringify(s);
    const r = transmute(s, { txId: 'bad-rng', ingredients: ['gem:ruby:perfect'], equipment: sword() }, rng);
    assert.equal(r.ok, false);
    assert.equal(r.error, 'invalid_rng');
    assert.equal(r.state, s);
    assert.equal(JSON.stringify(s), before); // 재료·은화·원장 전부 무변경
  });
}

check('추첨 중간에 NaN이 나와도 재료·원장 무변경', () => {
  const s = createCubeState({ inventory: { 'gem:ruby:perfect': 1 }, silver: 1000 });
  const before = JSON.stringify(s);
  const r = transmute(s, { txId: 'mid-nan', ingredients: ['gem:ruby:perfect'], equipment: sword() },
    seqRng([0.5, 0.5, NaN, 0.5]));
  assert.equal(r.ok, false);
  assert.equal(r.error, 'invalid_rng');
  assert.equal(JSON.stringify(s), before);
  // 같은 txId로 정상 RNG 재시도 가능(실패는 원장에 남지 않음)
  const retry = transmute(s, { txId: 'mid-nan', ingredients: ['gem:ruby:perfect'], equipment: sword() },
    seqRng([0.5, 0.5, 0.5, 0.5]));
  assert.equal(retry.ok, true);
});

check('RNG 불필요 레시피는 RNG 없이 성공', () => {
  const s = createCubeState({ inventory: { 'gem:ruby:chipped': 3 } });
  const r = transmute(s, { txId: 'no-rng', ingredients: [{ id: 'gem:ruby:chipped', count: 3 }] });
  assert.equal(r.ok, true);
  assert.equal(r.draws, 0);
});

// ---- 멱등성 / 원장 -------------------------------------------------------------

check('같은 txId 재시도: 중복 차감/지급 없이 재생', () => {
  const s = createCubeState({ inventory: { 'rune:el': 6 } });
  const req = { txId: 'dup-1', ingredients: [{ id: 'rune:el', count: 3 }] };
  const first = transmute(s, req);
  assert.equal(first.ok, true);
  assert.equal(first.duplicate, false);
  const second = transmute(first.state, req);
  assert.equal(second.ok, true);
  assert.equal(second.duplicate, true);
  assert.deepEqual(second.produced, { 'rune:eld': 1 });
  assert.equal(second.state, first.state); // 상태 무변경
  assert.equal(second.state.inventory['rune:el'], 3);
  assert.equal(second.state.inventory['rune:eld'], 1);
});

check('재료가 다 떨어진 뒤 같은 txId 재시도도 재생 성공', () => {
  const s = createCubeState({ inventory: { 'rune:el': 3 } });
  const req = { txId: 'dup-2', ingredients: [{ id: 'rune:el', count: 3 }] };
  const first = transmute(s, req);
  const second = transmute(first.state, req);
  assert.equal(second.ok, true);
  assert.equal(second.duplicate, true);
});

check('같은 txId에 다른 요청은 tx_conflict, 무변경', () => {
  const s = createCubeState({ inventory: { 'rune:el': 3, 'rune:eld': 3 } });
  const first = transmute(s, { txId: 'dup-3', ingredients: [{ id: 'rune:el', count: 3 }] });
  const conflict = transmute(first.state, { txId: 'dup-3', ingredients: [{ id: 'rune:eld', count: 3 }] });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.error, 'tx_conflict');
  assert.equal(conflict.state, first.state);
});

check('재연성 멱등: 재시도 시 RNG 재소비·재차감 없음', () => {
  const s = createCubeState({ inventory: { 'gem:ruby:perfect': 1 }, silver: 1000 });
  const req = { txId: 'dup-reroll', ingredients: ['gem:ruby:perfect'], equipment: sword() };
  const first = transmute(s, req, seqRng([0.1, 0.2, 0.3, 0.4]));
  assert.equal(first.ok, true);
  const rng2 = seqRng([0.9, 0.9, 0.9, 0.9]);
  const second = transmute(first.state, req, rng2);
  assert.equal(second.ok, true);
  assert.equal(second.duplicate, true);
  assert.deepEqual(second.equipment, first.equipment);
  assert.equal(rng2.calls(), 0);
  assert.equal(second.state.silver, first.state.silver);
});

check('JSON 저장/재로드 후에도 멱등 유지', () => {
  const s = createCubeState({ inventory: { 'rune:el': 6 }, silver: 287.20896 });
  const req = { txId: 'json-1', ingredients: [{ id: 'rune:el', count: 3 }] };
  const first = transmute(s, req);
  const reloaded = JSON.parse(JSON.stringify(first.state));
  const second = transmute(reloaded, req);
  assert.equal(second.ok, true);
  assert.equal(second.duplicate, true);
  assert.equal(second.state.inventory['rune:eld'], 1);
  assert.equal(second.state.silver, 287.20896);
});

check('실패한 txId는 원장에 남지 않아 재시도 가능', () => {
  const s = createCubeState({ inventory: { 'rune:el': 2 } });
  const req = { txId: 'retry-1', ingredients: [{ id: 'rune:el', count: 3 }] };
  assert.equal(transmute(s, req).ok, false);
  const richer = createCubeState({ inventory: { 'rune:el': 3 } });
  assert.equal(transmute(richer, req).ok, true);
});

// ---- 입력 불변 / 오염 입력 ------------------------------------------------------

check('입력 state/request/equipment 불변 (deep freeze)', () => {
  const s = createCubeState({ inventory: { 'gem:ruby:perfect': 1 }, silver: 1000 });
  const req = { txId: 'frozen', ingredients: ['gem:ruby:perfect'], equipment: sword() };
  const deepFreeze = (o) => {
    if (o && typeof o === 'object') { Object.values(o).forEach(deepFreeze); Object.freeze(o); }
    return o;
  };
  deepFreeze(s); deepFreeze(req);
  const r = transmute(s, req, seqRng([0.1, 0.2, 0.3, 0.4]));
  assert.equal(r.ok, true);
  assert.equal(s.inventory['gem:ruby:perfect'], 1);
  assert.equal(req.equipment.affixes[0].value, 10);
});

const pollutedStates = [
  ['state null', null],
  ['state 배열', []],
  ['inventory 배열', { inventory: [], silver: 0, ledger: {} }],
  ['개수 NaN', { inventory: { 'rune:el': NaN }, silver: 0, ledger: {} }],
  ['개수 음수', { inventory: { 'rune:el': -1 }, silver: 0, ledger: {} }],
  ['개수 소수', { inventory: { 'rune:el': 1.5 }, silver: 0, ledger: {} }],
  ['개수 문자열', { inventory: { 'rune:el': '3' }, silver: 0, ledger: {} }],
  ['개수 Infinity', { inventory: { 'rune:el': Infinity }, silver: 0, ledger: {} }],
  ['은화 NaN', { inventory: {}, silver: NaN, ledger: {} }],
  ['은화 음수', { inventory: {}, silver: -5, ledger: {} }],
  ['은화 Infinity', { inventory: {}, silver: Infinity, ledger: {} }],
  ['원장 오염', { inventory: {}, silver: 0, ledger: { x: 'junk' } }],
  ['__proto__ 재료 키', JSON.parse('{"inventory":{"__proto__":3},"silver":0,"ledger":{}}')],
];
for (const [name, badState] of pollutedStates) {
  check('오염 state 무예외 거부: ' + name, () => {
    const r = transmute(badState, { txId: 'x', ingredients: [{ id: 'rune:el', count: 3 }] });
    assert.equal(r.ok, false);
    assert.equal(r.error, 'invalid_input');
  });
}

const pollutedRequests = [
  ['request null', null],
  ['txId 누락', { ingredients: ['rune:el'] }],
  ['txId 빈 문자열', { txId: '', ingredients: ['rune:el'] }],
  ['txId __proto__', { txId: '__proto__', ingredients: ['rune:el'] }],
  ['재료 빈 배열', { txId: 'x', ingredients: [] }],
  ['재료 개수 0', { txId: 'x', ingredients: [{ id: 'rune:el', count: 0 }] }],
  ['재료 개수 음수', { txId: 'x', ingredients: [{ id: 'rune:el', count: -3 }] }],
  ['재료 개수 NaN', { txId: 'x', ingredients: [{ id: 'rune:el', count: NaN }] }],
  ['재료 개수 소수', { txId: 'x', ingredients: [{ id: 'rune:el', count: 2.5 }] }],
  ['재료 숫자 항목', { txId: 'x', ingredients: [42] }],
  ['재료 null 항목', { txId: 'x', ingredients: [null] }],
  ['큐브 용량 초과', { txId: 'x', ingredients: [{ id: 'rune:el', count: 13 }] }],
  ['장비 슬롯 오염', { txId: 'x', ingredients: ['gem:ruby:perfect'], equipment: { ...sword(), slot: 'hat' } }],
  ['장비 레벨 NaN', { txId: 'x', ingredients: ['gem:ruby:perfect'], equipment: { ...sword(), level: NaN } }],
  ['장비 레벨 0', { txId: 'x', ingredients: ['gem:ruby:perfect'], equipment: { ...sword(), level: 0 } }],
  ['장비 옵션 없음', { txId: 'x', ingredients: ['gem:ruby:perfect'], equipment: { ...sword(), affixes: [] } }],
  ['장비 옵션 중복', {
    txId: 'x', ingredients: ['gem:ruby:perfect'],
    equipment: { ...sword(), affixes: [{ key: 'damage_pct', value: 10 }, { key: 'damage_pct', value: 12 }] },
  }],
  ['장비 옵션 범위 밖 값', {
    txId: 'x', ingredients: ['gem:ruby:perfect'],
    equipment: { ...sword(), affixes: [{ key: 'damage_pct', value: 999 }] },
  }],
  ['장비 옵션 NaN 값', {
    txId: 'x', ingredients: ['gem:ruby:perfect'],
    equipment: { ...sword(), affixes: [{ key: 'damage_pct', value: NaN }] },
  }],
  ['장비 옵션 슬롯 불일치', {
    txId: 'x', ingredients: ['gem:ruby:perfect'],
    equipment: { ...sword(), affixes: [{ key: 'defense_pct', value: 10 }] },
  }],
];
for (const [name, badReq] of pollutedRequests) {
  check('오염 request 무예외 거부: ' + name, () => {
    const s = createCubeState({ inventory: { 'rune:el': 99, 'gem:ruby:perfect': 1 }, silver: 1000 });
    const before = JSON.stringify(s);
    const r = transmute(s, badReq, seqRng([0, 0, 0, 0]));
    assert.equal(r.ok, false);
    assert.equal(r.error, 'invalid_input');
    assert.equal(JSON.stringify(s), before);
  });
}

check('순환 참조 장비 무예외 거부', () => {
  const eq = sword();
  eq.self = eq;
  const s = createCubeState({ inventory: { 'gem:ruby:perfect': 1 }, silver: 1000 });
  const r = transmute(s, { txId: 'circ', ingredients: ['gem:ruby:perfect'], equipment: eq },
    seqRng([0, 0, 0, 0]));
  assert.equal(r.ok, false);
  assert.equal(r.error, 'invalid_input');
});

check('미지 아이템 id는 unknown_recipe', () => {
  const s = createCubeState({ inventory: { 'rune:unknown': 3, 'junk': 3 } });
  assert.equal(transmute(s, { txId: 'u1', ingredients: [{ id: 'rune:unknown', count: 3 }] }).error,
    'unknown_recipe');
  assert.equal(transmute(s, { txId: 'u2', ingredients: [{ id: 'junk', count: 3 }] }).error,
    'unknown_recipe');
});

check('createCubeState 오염 입력은 null', () => {
  assert.equal(createCubeState({ inventory: { 'rune:el': -1 } }), null);
  assert.equal(createCubeState({ silver: NaN }), null);
  assert.equal(createCubeState('junk'), null);
  assert.deepEqual(createCubeState(), { inventory: {}, silver: 0, ledger: {} });
});

check('previewRecipe: 차감 없이 레시피/비용/추첨수 안내', () => {
  assert.deepEqual(
    previewRecipe({ ingredients: [{ id: 'rune:el', count: 3 }] }),
    {
      ok: true, recipe: 'rune_upgrade',
      consumed: { 'rune:el': 3 }, produced: { 'rune:eld': 1 },
      silverCost: 0, draws: 0,
    },
  );
  const reroll = previewRecipe({ ingredients: ['gem:ruby:perfect'], equipment: sword() });
  assert.equal(reroll.ok, true);
  assert.equal(reroll.silverCost, 22.5);
  assert.equal(reroll.draws, 4);
  assert.equal(previewRecipe({ ingredients: ['rune:el'] }).error, 'unknown_recipe');
  assert.equal(previewRecipe(null).error, 'invalid_input');
});

check('default export로도 동일 API 사용 가능', () => {
  assert.equal(typeof cube.transmute, 'function');
  assert.equal(typeof cube.restoreCubeState, 'function');
  assert.equal(typeof cube.loadCubeState, 'function');
  assert.equal(typeof cube.serializeCubeState, 'function');
  assert.equal(cube.RUNES.length, 33);
});

// ---- 저장/재로드 · 원자 정산 (닷 보완 7838758067) ---------------------------
// 본편 계약: 차감·결과 아이템·거래 원장은 한 저장 객체(save)로 한 번에
// 영속화하고, 재로드는 restoreCubeState만 쓴다. createCubeState는 신규
// 게임 전용이며 저장본을 넘기면 거부된다(빈 원장 재생성 방지).

check('원자 정산: save 한 객체에 차감·결과·은화·원장 전부 반영', () => {
  const s = createCubeState({ inventory: { 'gem:ruby:perfect': 1, 'rune:el': 3 }, silver: 287.20896 });
  const r = transmute(s, { txId: 'atomic-1', ingredients: ['gem:ruby:perfect'], equipment: sword() },
    seqRng([0.1, 0.2, 0.3, 0.4]));
  assert.equal(r.ok, true);
  assert.deepEqual(r.save, r.state);
  assert.notEqual(r.save, r.state); // 깊은 사본
  assert.equal(r.save.inventory['gem:ruby:perfect'], undefined); // 재료 차감
  assert.equal(r.save.inventory['rune:el'], 3);
  assert.equal(r.save.silver, 287.20896 - 22.5); // 은화 차감(소수 보존)
  assert.deepEqual(r.save.ledger['atomic-1'].consumed, { 'gem:ruby:perfect': 1 });
  assert.equal(r.save.ledger['atomic-1'].silverCost, 22.5);
  assert.deepEqual(r.save.ledger['atomic-1'].equipment, r.equipment); // 결과 장비
  r.save.inventory['rune:el'] = 999; // save를 고쳐도 state 무영향
  assert.equal(r.state.inventory['rune:el'], 3);
});

check('원자 정산: 룬 합성 save에 차감+결과 아이템+원장 동시 반영', () => {
  const s = createCubeState({ inventory: { 'rune:el': 5 } });
  const r = transmute(s, { txId: 'atomic-2', ingredients: [{ id: 'rune:el', count: 3 }] });
  assert.equal(r.save.inventory['rune:el'], 2);
  assert.equal(r.save.inventory['rune:eld'], 1);
  assert.deepEqual(r.save.ledger['atomic-2'].produced, { 'rune:eld': 1 });
  assert.deepEqual(restoreCubeState(JSON.stringify(r.save)), r.state);
});

check('실패 시 save는 null (저장할 정산 없음), duplicate는 같은 save 재생', () => {
  const s = createCubeState({ inventory: { 'rune:el': 3 } });
  const fail = transmute(s, { txId: 'atomic-3', ingredients: [{ id: 'rune:eld', count: 3 }] });
  assert.equal(fail.ok, false);
  assert.equal(fail.save, null);
  const req = { txId: 'atomic-4', ingredients: [{ id: 'rune:el', count: 3 }] };
  const first = transmute(s, req);
  const dup = transmute(restoreCubeState(JSON.stringify(first.save)), req);
  assert.equal(dup.duplicate, true);
  assert.deepEqual(dup.save, first.save);
});

check('본편 시뮬레이션: 한 슬롯 저장 -> 재로드 -> 재시도해도 중복 차감 없음', () => {
  let disk = null; // 본편 저장 슬롯 1개
  const commit = (r) => { if (r.ok) disk = JSON.stringify(r.save); };
  let state = createCubeState({ inventory: { 'rune:el': 6, 'gem:ruby:perfect': 1 }, silver: 100 });
  const req1 = { txId: 'main-1', ingredients: [{ id: 'rune:el', count: 3 }] };
  commit(transmute(state, req1));
  // 재로드: createCubeState가 아니라 restoreCubeState만 사용
  state = restoreCubeState(disk);
  assert.notEqual(state, null);
  assert.equal(Object.keys(state.ledger).length, 1); // 원장 복원됨
  const retry = transmute(state, req1); // 저장 후 응답 유실 재시도
  assert.equal(retry.duplicate, true);
  commit(retry);
  state = restoreCubeState(disk);
  assert.equal(state.inventory['rune:el'], 3); // 한 번만 차감
  assert.equal(state.inventory['rune:eld'], 1); // 한 번만 지급
  // 재연성도 재로드 후 RNG 재소비·재차감 없이 재생
  const req2 = { txId: 'main-2', ingredients: ['gem:ruby:perfect'], equipment: sword() };
  const reroll = transmute(state, req2, seqRng([0.1, 0.2, 0.3, 0.4]));
  commit(reroll);
  state = restoreCubeState(disk);
  const rng = seqRng([0.9, 0.9, 0.9, 0.9]);
  const rerollRetry = transmute(state, req2, rng);
  assert.equal(rerollRetry.duplicate, true);
  assert.equal(rng.calls(), 0);
  assert.equal(state.silver, 100 - 22.5);
  assert.deepEqual(rerollRetry.equipment, reroll.equipment);
  // 재로드 후에도 같은 txId 다른 요청은 tx_conflict
  const conflict = transmute(state, { txId: 'main-1', ingredients: [{ id: 'rune:eld', count: 3 }] });
  assert.equal(conflict.error, 'tx_conflict');
  assert.equal(conflict.save, null);
});

check('저장 전 크래시: 옛 저장본 재로드 후 재시도는 정확히 한 번만 정산', () => {
  const s = createCubeState({ inventory: { 'rune:el': 3 } });
  const diskBefore = JSON.stringify(serializeCubeState(s));
  const req = { txId: 'crash-1', ingredients: [{ id: 'rune:el', count: 3 }] };
  transmute(s, req); // 정산했지만 저장 전에 크래시 (결과 폐기)
  const reloaded = restoreCubeState(diskBefore);
  const retry = transmute(reloaded, req);
  assert.equal(retry.ok, true);
  assert.equal(retry.duplicate, false);
  assert.equal(retry.save.inventory['rune:el'], undefined);
  assert.equal(retry.save.inventory['rune:eld'], 1);
});

check('createCubeState는 신규 전용: 저장본/ledger 입력 거부', () => {
  const s = createCubeState({ inventory: { 'rune:el': 3 } });
  const r = transmute(s, { txId: 'new-only', ingredients: [{ id: 'rune:el', count: 3 }] });
  assert.equal(createCubeState(r.save), null); // 저장본을 넘기면 원장 소실 대신 거부
  assert.equal(createCubeState({ inventory: {}, silver: 0, ledger: {} }), null);
  assert.equal(createCubeState({ inventory: {}, unknown: 1 }), null);
  assert.deepEqual(createCubeState({ inventory: { 'rune:el': 1 } }).ledger, {});
});

check('restore: 필드 누락 시 빈 원장을 만들지 않고 null', () => {
  assert.equal(restoreCubeState({ inventory: {}, silver: 0 }), null); // ledger 누락
  assert.equal(restoreCubeState({ silver: 0, ledger: {} }), null);
  assert.equal(restoreCubeState({ inventory: {}, ledger: {} }), null);
  assert.equal(restoreCubeState({ inventory: {}, silver: 0, ledger: null }), null);
  assert.equal(restoreCubeState({ inventory: {}, silver: 0, ledger: [] }), null);
  assert.equal(restoreCubeState('{"inventory":{},"silver":0}'), null);
  assert.equal(restoreCubeState('{broken json'), null);
  assert.equal(restoreCubeState(null), null);
  assert.equal(restoreCubeState(42), null);
  assert.equal(restoreCubeState(undefined), null);
  // 거래 전 신규 게임 저장본(진짜 빈 원장)은 정상 복원
  const fresh = serializeCubeState(createCubeState({ inventory: { 'rune:el': 1 }, silver: 5 }));
  assert.deepEqual(restoreCubeState(JSON.stringify(fresh)),
    { inventory: { 'rune:el': 1 }, silver: 5, ledger: {} });
  assert.equal(loadCubeState, restoreCubeState);
});

check('restore: 깊은 사본이라 저장본과 서로 영향 없음', () => {
  const s = createCubeState({ inventory: { 'rune:el': 3 } });
  const save = transmute(s, { txId: 'copy-1', ingredients: [{ id: 'rune:el', count: 3 }] }).save;
  const restored = restoreCubeState(save);
  save.inventory['rune:eld'] = 99;
  save.ledger['copy-1'].produced['rune:eld'] = 99;
  assert.equal(restored.inventory['rune:eld'], 1);
  assert.equal(restored.ledger['copy-1'].produced['rune:eld'], 1);
  restored.inventory['rune:eld'] = 7;
  assert.equal(save.inventory['rune:eld'], 99);
});

function runeSave() {
  const s = createCubeState({ inventory: { 'rune:el': 6 }, silver: 10 });
  return transmute(s, { txId: 'tamper', ingredients: [{ id: 'rune:el', count: 3 }] }).save;
}
function rerollSave() {
  const s = createCubeState({ inventory: { 'gem:ruby:perfect': 1 }, silver: 100 });
  return transmute(s, { txId: 'tamper-r', ingredients: ['gem:ruby:perfect'], equipment: sword() },
    seqRng([0.1, 0.2, 0.3, 0.4])).save;
}
const tamperedSaves = [
  ['개수 음수', () => { const v = runeSave(); v.inventory['rune:el'] = -1; return v; }],
  ['개수 소수', () => { const v = runeSave(); v.inventory['rune:el'] = 1.5; return v; }],
  ['은화 NaN', () => { const v = runeSave(); v.silver = NaN; return v; }],
  ['여분 최상위 키', () => { const v = runeSave(); v.extra = 1; return v; }],
  ['원장 기록 junk', () => { const v = runeSave(); v.ledger.tamper = 'junk'; return v; }],
  ['produced 위조(2개)', () => { const v = runeSave(); v.ledger.tamper.produced['rune:eld'] = 2; return v; }],
  ['produced 소수', () => { const v = runeSave(); v.ledger.tamper.produced['rune:eld'] = 0.5; return v; }],
  ['consumed 위조', () => { const v = runeSave(); v.ledger.tamper.consumed['rune:el'] = 1; return v; }],
  ['recipe 위조', () => { const v = runeSave(); v.ledger.tamper.recipe = 'gem_upgrade'; return v; }],
  ['미지 recipe', () => { const v = runeSave(); v.ledger.tamper.recipe = 'free_lunch'; return v; }],
  ['fingerprint 쓰레기', () => { const v = runeSave(); v.ledger.tamper.fingerprint = 'x'; return v; }],
  ['fingerprint 재료 불일치', () => {
    const v = runeSave();
    v.ledger.tamper.fingerprint = '{"equipment":null,"ingredients":{"rune:eld":3}}';
    return v;
  }],
  ['기록 여분 키', () => { const v = runeSave(); v.ledger.tamper.bonus = 1; return v; }],
  ['기록 필드 누락', () => { const v = runeSave(); delete v.ledger.tamper.draws; return v; }],
  ['비재연성인데 silverCost>0', () => { const v = runeSave(); v.ledger.tamper.silverCost = 5; return v; }],
  ['비재연성인데 장비 존재', () => { const v = runeSave(); v.ledger.tamper.equipment = sword(); return v; }],
  ['__proto__ 원장 키', () => JSON.parse(
    '{"inventory":{},"silver":0,"ledger":{"__proto__":' +
    JSON.stringify(runeSave().ledger.tamper) + '}}')],
  ['__proto__ 재료 키', () => JSON.parse(
    '{"inventory":{"__proto__":3},"silver":0,"ledger":{}}')],
  ['재연성 silverCost 위조', () => { const v = rerollSave(); v.ledger['tamper-r'].silverCost = 0; return v; }],
  ['재연성 draws 위조', () => { const v = rerollSave(); v.ledger['tamper-r'].draws = 0; return v; }],
  ['재연성 장비 레벨 위조', () => { const v = rerollSave(); v.ledger['tamper-r'].equipment.level = 99; return v; }],
  ['재연성 장비 옵션 범위 밖', () => {
    const v = rerollSave(); v.ledger['tamper-r'].equipment.affixes[0].value = 9999; return v;
  }],
  ['재연성 rerollCount 위조', () => { const v = rerollSave(); v.ledger['tamper-r'].equipment.rerollCount = 5; return v; }],
];
for (const [name, make] of tamperedSaves) {
  check('오염/위조 저장본 거부: ' + name, () => {
    assert.equal(restoreCubeState(make()), null);
    assert.equal(serializeCubeState(make()), null);
  });
}

check('serialize: 오염/누락 상태는 null, 정상 상태는 깊은 사본', () => {
  assert.equal(serializeCubeState({ inventory: {}, silver: 0 }), null); // ledger 누락
  assert.equal(serializeCubeState(null), null);
  assert.equal(serializeCubeState({ inventory: { 'rune:el': -1 }, silver: 0, ledger: {} }), null);
  const s = createCubeState({ inventory: { 'rune:el': 2 }, silver: 3 });
  const save = serializeCubeState(s);
  assert.deepEqual(save, s);
  assert.notEqual(save, s);
});

check('transmute: ledger 없는 state는 빈 원장 없이 invalid_input', () => {
  const r = transmute({ inventory: { 'rune:el': 3 }, silver: 0 },
    { txId: 'no-ledger', ingredients: [{ id: 'rune:el', count: 3 }] });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'invalid_input');
  assert.equal(r.save, null);
});


console.log('\n' + passed + ' tests passed');
