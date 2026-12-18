// horadric_cube.js — 심연의 큐브(Horadric Cube) 조합 모듈 (디아블로 블록 B)
//
// 순수 함수 모듈: 상태를 저장하지 않으며 입력(state/request)을 절대 변경하지 않는다.
// 호출자는 반환된 새 state를 보관했다가 다음 호출에 다시 넘긴다.
//
// 레시피
//   1. 룬 합성    : 같은 하위 룬 3개 -> 바로 위 등급 룬 1개 (최고 룬 zod는 불가)
//   2. 보석 업그레이드: 같은 종류·등급 보석 3개 -> 다음 등급 1개 (perfect는 불가)
//   3. 물약 합성  : 같은 종류·등급 물약 3개 -> 다음 등급 1개 (super는 불가)
//                   체력+마나(같은 등급) -> 회복 물약(rejuvenation)
//   4. 장비 재연성: 장비 1개 + perfect 보석 1개 + 은화 비용 -> 옵션 재추첨 (RNG 주입)
//
// 원자성: 재료 부족 / 미지 레시피 / 최고 등급 초과 / 잘못된 RNG / 오염 입력은
//         차감·지급·원장 기록 없이 실패를 반환하고 입력 state를 그대로 돌려준다.
// 멱등성: state.ledger에 txId가 기록되며, 같은 txId+같은 요청 재시도는
//         중복 차감/지급 없이 기록된 결과를 duplicate:true로 재생한다.
//         같은 txId에 다른 요청이 오면 tx_conflict로 거부한다.
// RNG   : 함수형 (() => number) 또는 { next() } 객체를 받는다.
//         각 추첨값은 유한한 [0, 1) 숫자여야 하며, NaN/Infinity/범위 밖/누락/
//         예외를 던지는 RNG는 클램프 없이 invalid_rng로 거부한다.
//         재연성 추첨 횟수는 옵션 개수 x 2로 결정론적이며, 그 외 레시피는 0회다.
// 은화  : 소수 은화를 그대로 보존한다(내림/절삭 없음).

export const RUNES = Object.freeze([
  'el', 'eld', 'tir', 'nef', 'eth', 'ith', 'tal', 'ral', 'ort', 'thul',
  'amn', 'sol', 'shael', 'dol', 'hel', 'io', 'lum', 'ko', 'fal', 'lem',
  'pul', 'um', 'mal', 'ist', 'gul', 'vex', 'ohm', 'lo', 'sur', 'ber',
  'jah', 'cham', 'zod',
]);

export const GEM_TYPES = Object.freeze([
  'ruby', 'sapphire', 'emerald', 'topaz', 'amethyst', 'diamond', 'skull',
]);

export const GEM_GRADES = Object.freeze([
  'chipped', 'flawed', 'normal', 'flawless', 'perfect',
]);

export const POTION_KINDS = Object.freeze(['health', 'mana']);
export const POTION_GRADES = Object.freeze(['minor', 'normal', 'greater', 'super']);

// 체력+마나 -> 회복 물약 등급표 (같은 등급끼리만)
const REJUVENATION_BY_GRADE = Object.freeze({
  minor: 'minor',
  normal: 'minor',
  greater: 'full',
  super: 'full',
});

export const EQUIPMENT_SLOTS = Object.freeze(['weapon', 'armor', 'jewelry']);

// 슬롯별 재연성 옵션 풀: [key, min, max] (정수 값, 양끝 포함)
export const AFFIX_POOLS = Object.freeze({
  weapon: Object.freeze([
    Object.freeze({ key: 'damage_pct', min: 5, max: 30 }),
    Object.freeze({ key: 'attack_speed_pct', min: 5, max: 20 }),
    Object.freeze({ key: 'crit_chance_pct', min: 1, max: 10 }),
    Object.freeze({ key: 'life_steal_pct', min: 1, max: 8 }),
    Object.freeze({ key: 'fire_damage', min: 3, max: 25 }),
    Object.freeze({ key: 'strength', min: 2, max: 15 }),
  ]),
  armor: Object.freeze([
    Object.freeze({ key: 'defense_pct', min: 5, max: 40 }),
    Object.freeze({ key: 'vitality', min: 2, max: 20 }),
    Object.freeze({ key: 'resist_all_pct', min: 3, max: 15 }),
    Object.freeze({ key: 'life_regen', min: 1, max: 10 }),
    Object.freeze({ key: 'damage_reduction', min: 1, max: 8 }),
    Object.freeze({ key: 'dexterity', min: 2, max: 15 }),
  ]),
  jewelry: Object.freeze([
    Object.freeze({ key: 'magic_find_pct', min: 5, max: 35 }),
    Object.freeze({ key: 'mana_regen_pct', min: 5, max: 25 }),
    Object.freeze({ key: 'resist_all_pct', min: 3, max: 12 }),
    Object.freeze({ key: 'energy', min: 2, max: 15 }),
    Object.freeze({ key: 'gold_find_pct', min: 10, max: 50 }),
    Object.freeze({ key: 'crit_damage_pct', min: 5, max: 25 }),
  ]),
});

export const MAX_CUBE_ITEMS = 12; // 큐브에 한 번에 넣을 수 있는 재료 총량
export const MAX_AFFIXES = 4;

// 재연성 은화 비용: 기본 10 + 장비 레벨 x 1.25 (소수 보존)
export function rerollSilverCost(level) {
  if (!isValidLevel(level)) return null;
  return 10 + level * 1.25;
}

function isValidLevel(level) {
  return Number.isSafeInteger(level) && level >= 1 && level <= 99;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isSafeKey(key) {
  return typeof key === 'string' && key.length > 0 && key.length <= 128 && !DANGEROUS_KEYS.has(key);
}

function isValidCount(count) {
  return Number.isSafeInteger(count) && count >= 0;
}

// 키 정렬 안정 직렬화. 순환/직렬화 불가 입력은 null.
function stableStringify(value, seen) {
  if (value === null) return 'null';
  const type = typeof value;
  if (type === 'number') return Number.isFinite(value) ? String(value) : null;
  if (type === 'string') return JSON.stringify(value);
  if (type === 'boolean') return value ? 'true' : 'false';
  if (type !== 'object') return null;
  if (seen.has(value)) return null;
  seen.add(value);
  let out = null;
  if (Array.isArray(value)) {
    const parts = [];
    for (const item of value) {
      const s = stableStringify(item, seen);
      if (s === null) { seen.delete(value); return null; }
      parts.push(s);
    }
    out = '[' + parts.join(',') + ']';
  } else if (isPlainObject(value)) {
    const parts = [];
    for (const key of Object.keys(value).sort()) {
      const s = stableStringify(value[key], seen);
      if (s === null) { seen.delete(value); return null; }
      parts.push(JSON.stringify(key) + ':' + s);
    }
    out = '{' + parts.join(',') + '}';
  }
  seen.delete(value);
  return out;
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

// ---- 입력 검증 ------------------------------------------------------------
// 검증 실패 시 null, 성공 시 정규화된 사본(입력 무변경)을 반환한다.

function validateState(state) {
  if (!isPlainObject(state)) return null;
  const inventory = state.inventory === undefined ? {} : state.inventory;
  const silver = state.silver === undefined ? 0 : state.silver;
  const ledger = state.ledger === undefined ? {} : state.ledger;
  if (!isPlainObject(inventory) || !isPlainObject(ledger)) return null;
  if (typeof silver !== 'number' || !Number.isFinite(silver) || silver < 0) return null;
  for (const key of Object.keys(inventory)) {
    if (!isSafeKey(key) || !isValidCount(inventory[key])) return null;
  }
  for (const key of Object.keys(ledger)) {
    if (!isSafeKey(key) || !isPlainObject(ledger[key])) return null;
    const rec = ledger[key];
    if (typeof rec.fingerprint !== 'string' || typeof rec.recipe !== 'string') return null;
    if (!isPlainObject(rec.consumed) || !isPlainObject(rec.produced)) return null;
    if (typeof rec.silverCost !== 'number' || !Number.isFinite(rec.silverCost) || rec.silverCost < 0) return null;
    if (!Number.isSafeInteger(rec.draws) || rec.draws < 0) return null;
    if (rec.equipment !== null && rec.equipment !== undefined && !isPlainObject(rec.equipment)) return null;
  }
  return { inventory, silver, ledger };
}

// ingredients: ['rune:el', ...] 또는 [{ id: 'rune:el', count: 3 }, ...] 혼용 가능.
// 정규화 결과: { 'rune:el': 3 } 형태의 맵. 실패 시 null.
function normalizeIngredients(ingredients) {
  if (!Array.isArray(ingredients) || ingredients.length === 0) return null;
  const map = {};
  let total = 0;
  for (const entry of ingredients) {
    let id;
    let count;
    if (typeof entry === 'string') {
      id = entry;
      count = 1;
    } else if (isPlainObject(entry)) {
      id = entry.id;
      count = entry.count === undefined ? 1 : entry.count;
    } else {
      return null;
    }
    if (!isSafeKey(id)) return null;
    if (!Number.isSafeInteger(count) || count < 1) return null;
    total += count;
    if (total > MAX_CUBE_ITEMS) return null;
    map[id] = (map[id] || 0) + count;
  }
  return map;
}

function validateEquipment(equipment) {
  if (!isPlainObject(equipment)) return null;
  if (!isSafeKey(equipment.id)) return null;
  if (!EQUIPMENT_SLOTS.includes(equipment.slot)) return null;
  if (!isValidLevel(equipment.level)) return null;
  if (!Array.isArray(equipment.affixes)) return null;
  if (equipment.affixes.length < 1 || equipment.affixes.length > MAX_AFFIXES) return null;
  const poolKeys = new Set(AFFIX_POOLS[equipment.slot].map((a) => a.key));
  const seenKeys = new Set();
  for (const affix of equipment.affixes) {
    if (!isPlainObject(affix) || !poolKeys.has(affix.key) || seenKeys.has(affix.key)) return null;
    seenKeys.add(affix.key);
    if (!Number.isSafeInteger(affix.value)) return null;
    const def = AFFIX_POOLS[equipment.slot].find((a) => a.key === affix.key);
    if (affix.value < def.min || affix.value > def.max) return null;
  }
  if (equipment.rerollCount !== undefined &&
      (!Number.isSafeInteger(equipment.rerollCount) || equipment.rerollCount < 0)) return null;
  // 장비 전체가 JSON 직렬화 가능해야 원장에 기록할 수 있다.
  if (stableStringify(equipment, new Set()) === null) return null;
  return equipment;
}

// ---- 레시피 매칭 ----------------------------------------------------------
// 반환: { recipe, produced } | { error: 'unknown_recipe' | 'max_grade' }

function parseItemId(id) {
  const parts = id.split(':');
  if (parts[0] === 'rune' && parts.length === 2 && RUNES.includes(parts[1])) {
    return { kind: 'rune', name: parts[1] };
  }
  if (parts[0] === 'gem' && parts.length === 3 &&
      GEM_TYPES.includes(parts[1]) && GEM_GRADES.includes(parts[2])) {
    return { kind: 'gem', type: parts[1], grade: parts[2] };
  }
  if (parts[0] === 'potion' && parts.length === 3 &&
      POTION_KINDS.includes(parts[1]) && POTION_GRADES.includes(parts[2])) {
    return { kind: 'potion', type: parts[1], grade: parts[2] };
  }
  if (id === 'potion:rejuvenation:minor' || id === 'potion:rejuvenation:full') {
    return { kind: 'rejuvenation', grade: parts[2] };
  }
  return null;
}

function matchRecipe(consumed, hasEquipment) {
  const ids = Object.keys(consumed);

  if (hasEquipment) {
    // 장비 재연성: perfect 보석 정확히 1개만 재료로 받는다.
    if (ids.length === 1 && consumed[ids[0]] === 1) {
      const parsed = parseItemId(ids[0]);
      if (parsed && parsed.kind === 'gem' && parsed.grade === 'perfect') {
        return { recipe: 'equipment_reroll', produced: {} };
      }
    }
    return { error: 'unknown_recipe' };
  }

  // 같은 아이템 3개 -> 상위 등급 (룬/보석/물약)
  if (ids.length === 1 && consumed[ids[0]] === 3) {
    const parsed = parseItemId(ids[0]);
    if (!parsed) return { error: 'unknown_recipe' };
    if (parsed.kind === 'rune') {
      const idx = RUNES.indexOf(parsed.name);
      if (idx >= RUNES.length - 1) return { error: 'max_grade' };
      return { recipe: 'rune_upgrade', produced: { ['rune:' + RUNES[idx + 1]]: 1 } };
    }
    if (parsed.kind === 'gem') {
      const idx = GEM_GRADES.indexOf(parsed.grade);
      if (idx >= GEM_GRADES.length - 1) return { error: 'max_grade' };
      return {
        recipe: 'gem_upgrade',
        produced: { ['gem:' + parsed.type + ':' + GEM_GRADES[idx + 1]]: 1 },
      };
    }
    if (parsed.kind === 'potion') {
      const idx = POTION_GRADES.indexOf(parsed.grade);
      if (idx >= POTION_GRADES.length - 1) return { error: 'max_grade' };
      return {
        recipe: 'potion_upgrade',
        produced: { ['potion:' + parsed.type + ':' + POTION_GRADES[idx + 1]]: 1 },
      };
    }
    return { error: 'unknown_recipe' }; // 회복 물약은 더 합성 불가
  }

  // 체력 물약 1 + 마나 물약 1 (같은 등급) -> 회복 물약
  if (ids.length === 2 && consumed[ids[0]] === 1 && consumed[ids[1]] === 1) {
    const a = parseItemId(ids[0]);
    const b = parseItemId(ids[1]);
    if (a && b && a.kind === 'potion' && b.kind === 'potion' &&
        a.type !== b.type && a.grade === b.grade) {
      return {
        recipe: 'potion_rejuvenation',
        produced: { ['potion:rejuvenation:' + REJUVENATION_BY_GRADE[a.grade]]: 1 },
      };
    }
    return { error: 'unknown_recipe' };
  }

  return { error: 'unknown_recipe' };
}

// 레시피 미리보기(차감 없음). 오염 입력은 invalid_input.
export function previewRecipe(request) {
  try {
    if (!isPlainObject(request)) return { ok: false, error: 'invalid_input' };
    const consumed = normalizeIngredients(request.ingredients);
    if (!consumed) return { ok: false, error: 'invalid_input' };
    const hasEquipment = request.equipment !== undefined && request.equipment !== null;
    if (hasEquipment && !validateEquipment(request.equipment)) {
      return { ok: false, error: 'invalid_input' };
    }
    const matched = matchRecipe(consumed, hasEquipment);
    if (matched.error) return { ok: false, error: matched.error, consumed };
    return {
      ok: true,
      recipe: matched.recipe,
      consumed,
      produced: matched.produced,
      silverCost: hasEquipment ? rerollSilverCost(request.equipment.level) : 0,
      draws: hasEquipment ? request.equipment.affixes.length * 2 : 0,
    };
  } catch {
    return { ok: false, error: 'invalid_input' };
  }
}

// ---- RNG ------------------------------------------------------------------
// 함수형 또는 { next() } 양쪽 호환. 잘못된 값은 클램프 없이 거부한다.

function makeDrawer(rng) {
  let nextFn = null;
  if (typeof rng === 'function') nextFn = rng;
  else if (rng !== null && typeof rng === 'object' && typeof rng.next === 'function') {
    nextFn = () => rng.next();
  }
  if (!nextFn) return null;
  let draws = 0;
  return {
    get draws() { return draws; },
    draw() {
      let value;
      try {
        value = nextFn();
      } catch {
        return null;
      }
      draws += 1;
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value >= 1) {
        return null;
      }
      return value;
    },
  };
}

// 옵션 재추첨: 옵션마다 (풀 선택 1회 + 값 1회) = 옵션 수 x 2회 결정론적 추첨.
function rerollAffixes(equipment, drawer) {
  const remaining = AFFIX_POOLS[equipment.slot].slice();
  const affixes = [];
  for (let i = 0; i < equipment.affixes.length; i += 1) {
    const pick = drawer.draw();
    if (pick === null) return null;
    const index = Math.floor(pick * remaining.length);
    const def = remaining.splice(index, 1)[0];
    const roll = drawer.draw();
    if (roll === null) return null;
    const value = def.min + Math.floor(roll * (def.max - def.min + 1));
    affixes.push({ key: def.key, value });
  }
  return affixes;
}

// ---- 상태 생성 헬퍼 ---------------------------------------------------------

export function createCubeState(init) {
  try {
    const source = init === undefined ? {} : init;
    if (!isPlainObject(source)) return null;
    const candidate = {
      inventory: source.inventory === undefined ? {} : source.inventory,
      silver: source.silver === undefined ? 0 : source.silver,
      ledger: {},
    };
    if (!validateState(candidate)) return null;
    return {
      inventory: { ...candidate.inventory },
      silver: candidate.silver,
      ledger: {},
    };
  } catch {
    return null;
  }
}

// ---- 본체: transmute --------------------------------------------------------
// transmute(state, request, rng?)
//   state   : { inventory: {itemId: count}, silver: number, ledger: {txId: record} }
//   request : { txId, ingredients, equipment? }
//   rng     : (() => number) | { next(): number }  (재연성에만 필요)
// 반환 성공: { ok:true, duplicate, recipe, consumed, produced, silverCost,
//              draws, equipment|null, state: 새 state }
// 반환 실패: { ok:false, error, consumed:{}, produced:{}, silverCost:0,
//              draws:0, equipment:null, state: 입력 state 그대로 }

function failure(error, state) {
  return {
    ok: false,
    error,
    duplicate: false,
    recipe: null,
    consumed: {},
    produced: {},
    silverCost: 0,
    draws: 0,
    equipment: null,
    state,
  };
}

export function transmute(state, request, rng) {
  try {
    const valid = validateState(state);
    if (!valid) return failure('invalid_input', state);
    if (!isPlainObject(request) || !isSafeKey(request.txId)) {
      return failure('invalid_input', state);
    }
    const consumed = normalizeIngredients(request.ingredients);
    if (!consumed) return failure('invalid_input', state);
    const hasEquipment = request.equipment !== undefined && request.equipment !== null;
    const equipment = hasEquipment ? validateEquipment(request.equipment) : null;
    if (hasEquipment && !equipment) return failure('invalid_input', state);

    const fingerprint = stableStringify(
      { ingredients: consumed, equipment: equipment || null },
      new Set(),
    );
    if (fingerprint === null) return failure('invalid_input', state);

    // 멱등 재생: 같은 txId + 같은 요청이면 차감/지급 없이 기록 결과 반환.
    const recorded = valid.ledger[request.txId];
    if (recorded) {
      if (recorded.fingerprint !== fingerprint) return failure('tx_conflict', state);
      return {
        ok: true,
        duplicate: true,
        recipe: recorded.recipe,
        consumed: cloneJson(recorded.consumed),
        produced: cloneJson(recorded.produced),
        silverCost: recorded.silverCost,
        draws: recorded.draws,
        equipment: recorded.equipment ? cloneJson(recorded.equipment) : null,
        state,
      };
    }

    const matched = matchRecipe(consumed, hasEquipment);
    if (matched.error) return failure(matched.error, state);

    // 재료·은화 부족 검사 (차감 전에 전부 확인 = 원자성)
    for (const id of Object.keys(consumed)) {
      if ((valid.inventory[id] || 0) < consumed[id]) {
        return failure('insufficient_materials', state);
      }
    }
    const silverCost = hasEquipment ? rerollSilverCost(equipment.level) : 0;
    if (valid.silver < silverCost) return failure('insufficient_silver', state);

    // 재연성은 여기서만 RNG를 소비한다. 잘못된 RNG면 아무것도 바뀌지 않는다.
    let newEquipment = null;
    let draws = 0;
    if (hasEquipment) {
      const drawer = makeDrawer(rng);
      if (!drawer) return failure('invalid_rng', state);
      const affixes = rerollAffixes(equipment, drawer);
      if (!affixes) return failure('invalid_rng', state);
      draws = drawer.draws;
      newEquipment = cloneJson(equipment);
      newEquipment.affixes = affixes;
      newEquipment.rerollCount = (equipment.rerollCount || 0) + 1;
    }

    // 적용: 새 state를 만들어 반환하고 입력은 건드리지 않는다.
    const inventory = { ...valid.inventory };
    for (const id of Object.keys(consumed)) {
      inventory[id] -= consumed[id];
      if (inventory[id] === 0) delete inventory[id];
    }
    for (const id of Object.keys(matched.produced)) {
      inventory[id] = (inventory[id] || 0) + matched.produced[id];
    }
    const ledger = cloneJson(valid.ledger);
    ledger[request.txId] = {
      fingerprint,
      recipe: matched.recipe,
      consumed: { ...consumed },
      produced: { ...matched.produced },
      silverCost,
      draws,
      equipment: newEquipment ? cloneJson(newEquipment) : null,
    };

    return {
      ok: true,
      duplicate: false,
      recipe: matched.recipe,
      consumed: { ...consumed },
      produced: { ...matched.produced },
      silverCost,
      draws,
      equipment: newEquipment,
      state: {
        inventory,
        silver: valid.silver - silverCost, // 소수 은화 그대로 보존
        ledger,
      },
    };
  } catch {
    return failure('invalid_input', state);
  }
}

export default {
  RUNES,
  GEM_TYPES,
  GEM_GRADES,
  POTION_KINDS,
  POTION_GRADES,
  EQUIPMENT_SLOTS,
  AFFIX_POOLS,
  MAX_CUBE_ITEMS,
  MAX_AFFIXES,
  rerollSilverCost,
  createCubeState,
  previewRecipe,
  transmute,
};
