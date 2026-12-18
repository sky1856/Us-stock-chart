// crafted_recipes.js — 4대 크래프트(혈액·시전자·명중·안전) 레시피 (MUSE, L 모듈)
// 순수 로직 전용: DOM·전역 난수 없음, 외부 import 없음.
// RNG는 함수형 () => v 와 엔진형 { next: () => v } 양쪽을 받는다.
//
// 핵심 규칙 (CHOCO 배정 L + DOT 경계):
// - 재료: 부위가 맞는 매직 장비 1개 + 지정 룬 1개 + 최상급(perfect) 보석
//   1개 + 주얼 1개. 일반·레어·유니크·세트·크래프트 장비는 거부한다.
// - 재료는 개체 ID(instanceId) 단위로 소유 검증·차감한다. 차감된 개체
//   ID는 소비 원장(ledger)에 남으므로, 같은 주얼/장비 개체를 다시 쓰는
//   것은 JSON 저장·재로드 후에도 차단된다. #119 큐브도 같은 소유·차감
//   경로(planInstanceConsumption / consumedInstanceIds)를 공유할 수 있다.
// - 완료 결과물과 재료 차감은 한 state 단위로 원자적으로 묶인다.
//   거부 시 재료·은화 차감은 0이고 입력 state는 변경하지 않는다.
// - 은화 0원 규칙: 제작은 은화를 전혀 건드리지 않는다. 소수 은화
//   잔액(예: 287.2089609)은 비트 단위 그대로 보존되며, 어떤 반올림도
//   실제 잔액에 적용하지 않는다.
// - 같은 craftId 재전송은 멱등(idempotent)하게 무변경으로 처리한다.
//   같은 craftId를 다른 레시피/재료로 재사용하면 거부한다.
// - 결과물 처분(disposition): 결과물이 인벤토리에서 제거(판매·파괴 등)
//   돼도 저장은 깨지지 않는다. 원장의 소비 기록·영수증(craftId·재료·
//   결과 ID·접사 수)은 그대로 남고 처분 상태만 'disposed'로 기록되며,
//   처분된 결과물을 다시 끼워 넣은 저장본이나 같은 craftId 재전송으로
//   결과물이 되살아나지 않는다.
// - 결과물: 고정 접두/접미 옵션(종류 고정, 수치는 범위 내 굴림) +
//   랜덤 접사 1~4줄(시드 결정론 RNG). 접사별 수치 범위·상한(cap)은
//   데이터에 명시되어 있다.

export const CRAFTED_STATE_VERSION = 1;
export const MIN_RANDOM_AFFIXES = 1;
export const MAX_RANDOM_AFFIXES = 4;
export const MAX_REQUIRED_LEVEL = 99;

export const CRAFTED_FAMILIES = Object.freeze([
  Object.freeze({ id: 'blood', name: '혈액', nameEn: 'Blood' }),
  Object.freeze({ id: 'caster', name: '시전자', nameEn: 'Caster' }),
  Object.freeze({ id: 'hit_power', name: '명중', nameEn: 'Hit Power' }),
  Object.freeze({ id: 'safety', name: '안전', nameEn: 'Safety' }),
]);

export const EQUIPMENT_SLOTS = Object.freeze([
  'gloves', 'belt', 'boots', 'helm', 'amulet', 'ring', 'armor', 'weapon', 'shield',
]);
export const EQUIPMENT_GRADES = Object.freeze([
  'normal', 'magic', 'rare', 'unique', 'set', 'crafted',
]);
export const MATERIAL_KINDS = Object.freeze(['equipment', 'rune', 'gem', 'jewel']);

// 스탯별 총합 상한: 고정+랜덤 접사를 합산할 때 이 값을 넘지 않는다.
export const STAT_CAPS = Object.freeze({
  life_leech: 5, life: 45, faster_cast_rate: 15, mana_regen: 15, mana: 45,
  knockback: 1, attacker_takes_damage: 10,
  magic_damage_reduced: 4, damage_reduced: 6,
  increased_attack_speed: 15, strength: 20, faster_run_walk: 30,
  enhanced_defense: 60, dexterity: 20, vitality: 20, energy: 20,
  all_resist: 20, fire_resist: 35, cold_resist: 35, lightning_resist: 35,
  attack_rating: 200, magic_find: 20, gold_find: 50, faster_hit_recovery: 30,
});

// 랜덤 접사 카탈로그: 수치 범위(min~max)와 상한(cap), 요구 레벨 명시.
export const CRAFTED_AFFIXES = Object.freeze([
  { affixId: 'affix_strength', kind: 'prefix', stat: 'strength', min: 5, max: 15, cap: 15, levelReq: 18 },
  { affixId: 'affix_dexterity', kind: 'prefix', stat: 'dexterity', min: 5, max: 15, cap: 15, levelReq: 18 },
  { affixId: 'affix_vitality', kind: 'prefix', stat: 'vitality', min: 5, max: 15, cap: 15, levelReq: 18 },
  { affixId: 'affix_energy', kind: 'prefix', stat: 'energy', min: 5, max: 15, cap: 15, levelReq: 18 },
  { affixId: 'affix_life', kind: 'suffix', stat: 'life', min: 10, max: 30, cap: 30, levelReq: 20 },
  { affixId: 'affix_mana', kind: 'suffix', stat: 'mana', min: 10, max: 30, cap: 30, levelReq: 20 },
  { affixId: 'affix_all_resist', kind: 'prefix', stat: 'all_resist', min: 5, max: 15, cap: 15, levelReq: 25 },
  { affixId: 'affix_fire_resist', kind: 'prefix', stat: 'fire_resist', min: 10, max: 30, cap: 30, levelReq: 16 },
  { affixId: 'affix_cold_resist', kind: 'prefix', stat: 'cold_resist', min: 10, max: 30, cap: 30, levelReq: 16 },
  { affixId: 'affix_lightning_resist', kind: 'prefix', stat: 'lightning_resist', min: 10, max: 30, cap: 30, levelReq: 16 },
  { affixId: 'affix_attack_rating', kind: 'prefix', stat: 'attack_rating', min: 50, max: 150, cap: 150, levelReq: 20 },
  { affixId: 'affix_enhanced_defense', kind: 'prefix', stat: 'enhanced_defense', min: 10, max: 40, cap: 40, levelReq: 18 },
  { affixId: 'affix_faster_run_walk', kind: 'suffix', stat: 'faster_run_walk', min: 10, max: 20, cap: 20, levelReq: 14 },
  { affixId: 'affix_magic_find', kind: 'suffix', stat: 'magic_find', min: 5, max: 15, cap: 15, levelReq: 22 },
  { affixId: 'affix_gold_find', kind: 'suffix', stat: 'gold_find', min: 10, max: 40, cap: 40, levelReq: 14 },
  { affixId: 'affix_faster_hit_recovery', kind: 'suffix', stat: 'faster_hit_recovery', min: 10, max: 20, cap: 20, levelReq: 18 },
].map((a) => Object.freeze(a)));

const AFFIX_BY_ID = new Map(CRAFTED_AFFIXES.map((a) => [a.affixId, a]));

// 계열별 고정 옵션(접두/접미) + 부위별 고정 옵션 1줄.
const FAMILY_FIXED = {
  blood: [
    { affixId: 'fixed_blood_life_leech', kind: 'suffix', stat: 'life_leech', min: 1, max: 3, cap: 3, levelReq: 15 },
    { affixId: 'fixed_blood_life', kind: 'prefix', stat: 'life', min: 10, max: 20, cap: 20, levelReq: 15 },
  ],
  caster: [
    { affixId: 'fixed_caster_cast_rate', kind: 'prefix', stat: 'faster_cast_rate', min: 5, max: 10, cap: 10, levelReq: 18 },
    { affixId: 'fixed_caster_mana_regen', kind: 'suffix', stat: 'mana_regen', min: 4, max: 10, cap: 10, levelReq: 15 },
  ],
  hit_power: [
    { affixId: 'fixed_hit_knockback', kind: 'suffix', stat: 'knockback', min: 1, max: 1, cap: 1, levelReq: 12 },
    { affixId: 'fixed_hit_attacker_damage', kind: 'prefix', stat: 'attacker_takes_damage', min: 3, max: 7, cap: 7, levelReq: 12 },
  ],
  safety: [
    { affixId: 'fixed_safety_magic_reduced', kind: 'prefix', stat: 'magic_damage_reduced', min: 1, max: 2, cap: 2, levelReq: 15 },
    { affixId: 'fixed_safety_damage_reduced', kind: 'suffix', stat: 'damage_reduced', min: 1, max: 4, cap: 4, levelReq: 15 },
  ],
};
const SLOT_FIXED = {
  gloves: { affixId: 'fixed_slot_gloves_attack_speed', kind: 'prefix', stat: 'increased_attack_speed', min: 5, max: 10, cap: 10, levelReq: 20 },
  belt: { affixId: 'fixed_slot_belt_strength', kind: 'suffix', stat: 'strength', min: 5, max: 10, cap: 10, levelReq: 16 },
  boots: { affixId: 'fixed_slot_boots_run_walk', kind: 'suffix', stat: 'faster_run_walk', min: 10, max: 20, cap: 20, levelReq: 14 },
  helm: { affixId: 'fixed_slot_helm_defense', kind: 'prefix', stat: 'enhanced_defense', min: 10, max: 30, cap: 30, levelReq: 18 },
};
const FAMILY_POOL = {
  blood: ['affix_strength', 'affix_vitality', 'affix_life', 'affix_attack_rating',
    'affix_enhanced_defense', 'affix_fire_resist', 'affix_faster_hit_recovery', 'affix_magic_find'],
  caster: ['affix_energy', 'affix_mana', 'affix_all_resist', 'affix_lightning_resist',
    'affix_magic_find', 'affix_gold_find', 'affix_dexterity', 'affix_faster_hit_recovery'],
  hit_power: ['affix_strength', 'affix_dexterity', 'affix_attack_rating', 'affix_enhanced_defense',
    'affix_life', 'affix_fire_resist', 'affix_faster_run_walk', 'affix_magic_find'],
  safety: ['affix_vitality', 'affix_life', 'affix_all_resist', 'affix_cold_resist',
    'affix_enhanced_defense', 'affix_faster_hit_recovery', 'affix_energy', 'affix_gold_find'],
};

// 레시피 16종: 4계열 × 4부위. 매직 장비(부위 지정)+지정 룬+최상급 보석+주얼.
const RECIPE_ROWS = [
  // id, family, slot, name, runeId, gemId, baseRequiredLevel
  ['blood_gloves', 'blood', 'gloves', '피의 장갑', 'rune_nef', 'gem_perfect_ruby', 20],
  ['blood_belt', 'blood', 'belt', '피의 벨트', 'rune_tal', 'gem_perfect_ruby', 22],
  ['blood_boots', 'blood', 'boots', '피의 부츠', 'rune_eth', 'gem_perfect_ruby', 24],
  ['blood_helm', 'blood', 'helm', '피의 투구', 'rune_ral', 'gem_perfect_ruby', 26],
  ['caster_gloves', 'caster', 'gloves', '시전자의 장갑', 'rune_tir', 'gem_perfect_amethyst', 20],
  ['caster_belt', 'caster', 'belt', '시전자의 벨트', 'rune_ith', 'gem_perfect_amethyst', 22],
  ['caster_boots', 'caster', 'boots', '시전자의 부츠', 'rune_thul', 'gem_perfect_amethyst', 24],
  ['caster_helm', 'caster', 'helm', '시전자의 투구', 'rune_nef', 'gem_perfect_amethyst', 26],
  ['hit_power_gloves', 'hit_power', 'gloves', '명중의 장갑', 'rune_ort', 'gem_perfect_sapphire', 20],
  ['hit_power_belt', 'hit_power', 'belt', '명중의 벨트', 'rune_tal', 'gem_perfect_sapphire', 22],
  ['hit_power_boots', 'hit_power', 'boots', '명중의 부츠', 'rune_ral', 'gem_perfect_sapphire', 24],
  ['hit_power_helm', 'hit_power', 'helm', '명중의 투구', 'rune_ith', 'gem_perfect_sapphire', 26],
  ['safety_gloves', 'safety', 'gloves', '안전의 장갑', 'rune_ral', 'gem_perfect_emerald', 20],
  ['safety_belt', 'safety', 'belt', '안전의 벨트', 'rune_tal', 'gem_perfect_emerald', 22],
  ['safety_boots', 'safety', 'boots', '안전의 부츠', 'rune_ort', 'gem_perfect_emerald', 24],
  ['safety_helm', 'safety', 'helm', '안전의 투구', 'rune_ith', 'gem_perfect_emerald', 26],
];

export const CRAFTED_RECIPES = Object.freeze(RECIPE_ROWS.map(
  ([id, family, slot, name, runeId, gemId, baseRequiredLevel]) => Object.freeze({
    id,
    family,
    slot,
    name,
    equipmentGrade: 'magic',
    runeId,
    gemId,
    jewelRequired: true,
    baseRequiredLevel,
    minRandomAffixes: MIN_RANDOM_AFFIXES,
    maxRandomAffixes: MAX_RANDOM_AFFIXES,
    fixedAffixes: Object.freeze(
      [...FAMILY_FIXED[family], SLOT_FIXED[slot]].map((a) => Object.freeze({ ...a })),
    ),
    randomAffixPool: Object.freeze([...FAMILY_POOL[family]]),
  }),
));

const RECIPE_BY_ID = new Map(CRAFTED_RECIPES.map((r) => [r.id, r]));
const POLLUTED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,63}$/;
const RUNE_PATTERN = /^rune_[a-z]+$/;
const GEM_PATTERN = /^gem_(chipped|flawed|normal|flawless|perfect)_[a-z]+$/;
const JEWEL_PATTERN = /^jewel_[a-z0-9_]+$/;

export function getRecipe(recipeId) {
  return (typeof recipeId === 'string' && RECIPE_BY_ID.get(recipeId)) || null;
}

export function listRecipes(family) {
  if (family === undefined) return [...CRAFTED_RECIPES];
  if (!CRAFTED_FAMILIES.some((f) => f.id === family)) return null;
  return CRAFTED_RECIPES.filter((r) => r.family === family);
}

export function getAffix(affixId) {
  return (typeof affixId === 'string' && AFFIX_BY_ID.get(affixId)) || null;
}

// ---------- 입력 검증 헬퍼 (예외 없이 거부) ----------

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function hasOnlyKeys(obj, allowed) {
  return Object.keys(obj).every((k) => allowed.has(k) && !POLLUTED_KEYS.has(k));
}

function isValidId(v) {
  return typeof v === 'string' && ID_PATTERN.test(v);
}

function isItemLevel(v) {
  return Number.isSafeInteger(v) && v >= 1 && v <= MAX_REQUIRED_LEVEL;
}

// RNG 1회 추첨. 함수형/{next()} 양쪽 호환.
// 비정상(NaN·무한·범위 밖·비숫자·예외·없음)이면 null — 호출자는 무변경 거부한다.
export function drawRng(rng) {
  let v;
  try {
    if (typeof rng === 'function') v = rng();
    else if (rng && typeof rng.next === 'function') v = rng.next();
    else return null;
  } catch {
    return null;
  }
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v >= 1) return null;
  return v;
}

// ---------- 레벨 요구치 ----------
// requiredLevel = min(99, max(레시피 기본, 입력 아이템레벨의 3/4 올림,
// 고정·랜덤 접사 요구 레벨 중 최대값))

function requiredLevelFrom(recipe, inputItemLevel, affixLevelReqs) {
  return Math.min(MAX_REQUIRED_LEVEL, Math.max(
    recipe.baseRequiredLevel,
    Math.ceil(inputItemLevel * 0.75),
    ...affixLevelReqs,
  ));
}

// affixes: 접사 객체({affixId}) 또는 affixId 문자열 배열.
// NaN·음수·비정수 입력이면 null.
export function computeRequiredLevel(recipeId, inputItemLevel, affixes) {
  const recipe = getRecipe(recipeId);
  if (!recipe || !isItemLevel(inputItemLevel)) return null;
  if (affixes !== undefined && !Array.isArray(affixes)) return null;
  const levelReqs = [];
  for (const entry of affixes ?? []) {
    const affixId = typeof entry === 'string' ? entry : entry?.affixId;
    const def = AFFIX_BY_ID.get(affixId)
      ?? recipe.fixedAffixes.find((a) => a.affixId === affixId);
    if (!def) return null;
    levelReqs.push(def.levelReq);
  }
  return requiredLevelFrom(recipe, inputItemLevel, levelReqs);
}

// ---------- 개체(item instance) 검증·정규화 ----------

const AFFIX_ENTRY_KEYS = new Set(['affixId', 'kind', 'stat', 'value']);
const BASE_EQUIPMENT_KEYS = new Set(['instanceId', 'kind', 'slot', 'grade', 'itemLevel']);
const CRAFTED_ITEM_KEYS = new Set([
  'instanceId', 'kind', 'slot', 'grade', 'family', 'recipeId',
  'itemLevel', 'requiredLevel', 'fixedAffixes', 'randomAffixes',
]);

function normalizeAffixEntry(raw, def) {
  if (!isPlainObject(raw) || !hasOnlyKeys(raw, AFFIX_ENTRY_KEYS)) return null;
  if (raw.affixId !== def.affixId || raw.kind !== def.kind || raw.stat !== def.stat) return null;
  if (!Number.isSafeInteger(raw.value)
    || raw.value < def.min || raw.value > def.max || raw.value > def.cap) return null;
  return { affixId: raw.affixId, kind: raw.kind, stat: raw.stat, value: raw.value };
}

// 크래프트 결과물 단독 검증: 레시피 고정 옵션·랜덤 풀·줄 수·레벨 요구치 교차 확인.
export function normalizeCraftedItem(raw) {
  if (!isPlainObject(raw) || !hasOnlyKeys(raw, CRAFTED_ITEM_KEYS)) return null;
  if (!isValidId(raw.instanceId) || raw.kind !== 'equipment' || raw.grade !== 'crafted') return null;
  const recipe = getRecipe(raw.recipeId);
  if (!recipe || raw.family !== recipe.family || raw.slot !== recipe.slot) return null;
  if (!isItemLevel(raw.itemLevel)) return null;

  if (!Array.isArray(raw.fixedAffixes)
    || raw.fixedAffixes.length !== recipe.fixedAffixes.length) return null;
  const fixedAffixes = [];
  for (let i = 0; i < recipe.fixedAffixes.length; i += 1) {
    const entry = normalizeAffixEntry(raw.fixedAffixes[i], recipe.fixedAffixes[i]);
    if (!entry) return null;
    fixedAffixes.push(entry);
  }

  if (!Array.isArray(raw.randomAffixes)
    || raw.randomAffixes.length < MIN_RANDOM_AFFIXES
    || raw.randomAffixes.length > MAX_RANDOM_AFFIXES) return null;
  const randomAffixes = [];
  const seen = new Set();
  for (const rawEntry of raw.randomAffixes) {
    if (!isPlainObject(rawEntry) || !recipe.randomAffixPool.includes(rawEntry.affixId)) return null;
    if (seen.has(rawEntry.affixId)) return null;
    seen.add(rawEntry.affixId);
    const entry = normalizeAffixEntry(rawEntry, AFFIX_BY_ID.get(rawEntry.affixId));
    if (!entry) return null;
    randomAffixes.push(entry);
  }

  const levelReqs = [
    ...recipe.fixedAffixes.map((a) => a.levelReq),
    ...randomAffixes.map((a) => AFFIX_BY_ID.get(a.affixId).levelReq),
  ];
  if (raw.requiredLevel !== requiredLevelFrom(recipe, raw.itemLevel, levelReqs)) return null;

  return {
    instanceId: raw.instanceId,
    kind: 'equipment',
    slot: raw.slot,
    grade: 'crafted',
    family: raw.family,
    recipeId: raw.recipeId,
    itemLevel: raw.itemLevel,
    requiredLevel: raw.requiredLevel,
    fixedAffixes,
    randomAffixes,
  };
}

function normalizeItem(raw) {
  if (!isPlainObject(raw) || !isValidId(raw.instanceId)) return null;
  if (raw.kind === 'equipment') {
    if (raw.grade === 'crafted') return normalizeCraftedItem(raw);
    if (!hasOnlyKeys(raw, BASE_EQUIPMENT_KEYS)) return null;
    if (!EQUIPMENT_SLOTS.includes(raw.slot)) return null;
    if (!EQUIPMENT_GRADES.includes(raw.grade)) return null;
    if (!isItemLevel(raw.itemLevel)) return null;
    return {
      instanceId: raw.instanceId, kind: 'equipment',
      slot: raw.slot, grade: raw.grade, itemLevel: raw.itemLevel,
    };
  }
  if (raw.kind === 'rune') {
    if (!hasOnlyKeys(raw, new Set(['instanceId', 'kind', 'runeId']))) return null;
    if (typeof raw.runeId !== 'string' || !RUNE_PATTERN.test(raw.runeId)) return null;
    return { instanceId: raw.instanceId, kind: 'rune', runeId: raw.runeId };
  }
  if (raw.kind === 'gem') {
    if (!hasOnlyKeys(raw, new Set(['instanceId', 'kind', 'gemId']))) return null;
    if (typeof raw.gemId !== 'string' || !GEM_PATTERN.test(raw.gemId)) return null;
    return { instanceId: raw.instanceId, kind: 'gem', gemId: raw.gemId };
  }
  if (raw.kind === 'jewel') {
    if (!hasOnlyKeys(raw, new Set(['instanceId', 'kind', 'jewelId']))) return null;
    if (typeof raw.jewelId !== 'string' || !JEWEL_PATTERN.test(raw.jewelId)) return null;
    return { instanceId: raw.instanceId, kind: 'jewel', jewelId: raw.jewelId };
  }
  return null;
}

// ---------- state 검증·정규화 ----------
// 유효하면 알려진 필드만으로 재구성한 복제본, 오염/불일치면 null.
// 원장 교차 검증: 차감된 개체는 인벤토리에 없어야 하고, 보유 중인
// 크래프트 결과물은 원장과 1:1로 대응해야 하므로, 원장만 지운 저장본으로
// 재료를 되살리거나 같은 개체를 두 번 소비할 수 없다. 반대로 결과물이
// 인벤토리에 없는 것은 처분(disposed)으로 정상 처리한다 — 소비 원장과
// 영수증은 보존되고, 처분으로 표시된 결과물이 인벤토리에 다시 나타나면
// (되살리기) 거부한다.

const STATE_KEYS = new Set(['version', 'silver', 'items', 'ledger']);
const LEDGER_KEYS = new Set([
  'seq', 'type', 'craftId', 'recipeId', 'consumedInstanceIds', 'resultInstanceId',
  'resultDisposition', 'resultAffixCount',
]);
export const RESULT_DISPOSITIONS = Object.freeze(['held', 'disposed']);

export function normalizeCraftedState(state) {
  if (!isPlainObject(state) || !hasOnlyKeys(state, STATE_KEYS)) return null;
  if (state.version !== CRAFTED_STATE_VERSION) return null;
  // 소수 은화 보존: 유한한 0 이상 숫자만, 값은 그대로 복사한다(반올림 금지).
  if (typeof state.silver !== 'number'
    || !Number.isFinite(state.silver) || state.silver < 0) return null;

  if (!Array.isArray(state.items) || state.items.length > 100000) return null;
  const items = [];
  const itemById = new Map();
  for (const raw of state.items) {
    const item = normalizeItem(raw);
    if (!item || itemById.has(item.instanceId)) return null;
    itemById.set(item.instanceId, item);
    items.push(item);
  }

  if (!Array.isArray(state.ledger) || state.ledger.length > 100000) return null;
  const ledger = [];
  const craftIds = new Set();
  const consumedIds = new Set();
  const resultIds = new Set();
  for (let i = 0; i < state.ledger.length; i += 1) {
    const e = state.ledger[i];
    if (!isPlainObject(e) || !hasOnlyKeys(e, LEDGER_KEYS)) return null;
    if (e.seq !== i + 1 || e.type !== 'craft') return null;
    if (!isValidId(e.craftId) || craftIds.has(e.craftId)) return null;
    craftIds.add(e.craftId);
    const recipe = getRecipe(e.recipeId);
    if (!recipe) return null;
    if (!Array.isArray(e.consumedInstanceIds) || e.consumedInstanceIds.length !== 4) return null;
    const consumed = [];
    for (const id of e.consumedInstanceIds) {
      // 같은 개체 중복 소비·이미 차감된 개체의 재등장·보유 중 개체의
      // 차감 기록은 모두 불일치로 거부한다.
      if (!isValidId(id) || consumedIds.has(id) || itemById.has(id)) return null;
      consumedIds.add(id);
      consumed.push(id);
    }
    if (!isValidId(e.resultInstanceId) || resultIds.has(e.resultInstanceId)
      || consumedIds.has(e.resultInstanceId)) return null;
    resultIds.add(e.resultInstanceId);
    // 처분 상태: 구버전 저장본(필드 없음)도 받는다. 인벤토리에 결과물이
    // 없으면 외부에서 제거된 것으로 보고 'disposed'로 확정한다(저장 가능).
    // 'disposed'로 기록된 결과물이 인벤토리에 있으면 되살리기로 거부한다.
    if (e.resultDisposition !== undefined
      && !RESULT_DISPOSITIONS.includes(e.resultDisposition)) return null;
    if (e.resultAffixCount !== undefined
      && !(Number.isSafeInteger(e.resultAffixCount)
        && e.resultAffixCount >= MIN_RANDOM_AFFIXES
        && e.resultAffixCount <= MAX_RANDOM_AFFIXES)) return null;
    const result = itemById.get(e.resultInstanceId);
    let disposition;
    let affixCount = e.resultAffixCount;
    if (result) {
      if (result.grade !== 'crafted' || result.recipeId !== recipe.id) return null;
      if (e.resultDisposition === 'disposed') return null;
      disposition = 'held';
      if (affixCount !== undefined && affixCount !== result.randomAffixes.length) return null;
      affixCount = result.randomAffixes.length;
    } else {
      disposition = 'disposed';
    }
    const entry = {
      seq: e.seq, type: 'craft', craftId: e.craftId, recipeId: e.recipeId,
      consumedInstanceIds: consumed, resultInstanceId: e.resultInstanceId,
      resultDisposition: disposition,
    };
    // 영수증의 접사 수는 처분 후에도 재전송 충돌 판정에 쓰인다.
    // 구버전 처분 저장본처럼 알 수 없으면 필드를 만들지 않는다.
    if (affixCount !== undefined) entry.resultAffixCount = affixCount;
    ledger.push(entry);
  }
  // 보유 중인 크래프트 결과물은 원장의 'held' 결과물과 정확히 1:1.
  // 처분된 결과물은 인벤토리에 없어야 하며(위에서 강제), 원장 없는
  // 결과물은 거부한다.
  const heldResultIds = new Set(
    ledger.filter((e) => e.resultDisposition === 'held').map((e) => e.resultInstanceId),
  );
  for (const item of items) {
    if (item.grade === 'crafted' && !heldResultIds.has(item.instanceId)) return null;
  }
  if (heldResultIds.size !== items.filter((it) => it.grade === 'crafted').length) return null;

  return { version: CRAFTED_STATE_VERSION, silver: state.silver, items, ledger };
}

export function createCraftedState(init) {
  const base = { version: CRAFTED_STATE_VERSION, silver: 0, items: [], ledger: [] };
  if (init === undefined) return base;
  if (!isPlainObject(init) || !hasOnlyKeys(init, new Set(['silver', 'items']))) return null;
  if (init.silver !== undefined) base.silver = init.silver;
  if (init.items !== undefined) base.items = init.items;
  return normalizeCraftedState(base);
}

// JSON 저장·재로드: 재로드 시 전체 교차 검증을 다시 통과해야 한다.
export function serializeCraftedState(state) {
  const clean = normalizeCraftedState(state);
  return clean ? JSON.stringify(clean) : null;
}

export function deserializeCraftedState(json) {
  if (typeof json !== 'string') return null;
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  return normalizeCraftedState(parsed);
}

// 결과물 처분: 인벤토리에서 제거하고 원장 영수증에 'disposed'를 남긴다.
// 소비 원장·은화는 그대로 보존된다. 이미 처분됐으면 멱등 무변경,
// 원장에 없는 개체(일반 아이템 포함)는 거부한다. 외부 시스템이 아이템만
// 제거한 state도 normalize/serialize에서 같은 처분으로 처리된다.
export function disposeCraftedItem(state, resultInstanceId) {
  const clean = normalizeCraftedState(state);
  if (!clean) return { ok: false, reason: 'invalid_state', state };
  if (!isValidId(resultInstanceId)) {
    return { ok: false, reason: 'invalid_instance_id', state: clean };
  }
  const entry = clean.ledger.find((e) => e.resultInstanceId === resultInstanceId);
  if (!entry) return { ok: false, reason: 'result_not_found', state: clean };
  if (entry.resultDisposition === 'disposed') {
    return {
      ok: true, reason: null, duplicate: true, disposed: true,
      craftId: entry.craftId, resultInstanceId, state: clean,
    };
  }
  clean.items = clean.items.filter((it) => it.instanceId !== resultInstanceId);
  entry.resultDisposition = 'disposed';
  const verified = normalizeCraftedState(clean);
  if (!verified) return { ok: false, reason: 'invalid_state', state: normalizeCraftedState(state) };
  return {
    ok: true, reason: null, duplicate: false, disposed: true,
    craftId: entry.craftId, resultInstanceId, state: verified,
  };
}

export function isCraftedItemDisposed(state, resultInstanceId) {
  const clean = normalizeCraftedState(state);
  if (!clean || !isValidId(resultInstanceId)) return null;
  const entry = clean.ledger.find((e) => e.resultInstanceId === resultInstanceId);
  return entry ? entry.resultDisposition === 'disposed' : null;
}

// ---------- 재료 소유·차감 공유 경로 (#119 큐브와 공유 가능) ----------

function consumedIdSet(clean) {
  const set = new Set();
  for (const e of clean.ledger) {
    for (const id of e.consumedInstanceIds) set.add(id);
  }
  return set;
}

// 이미 소비된 개체 ID 목록. 오염 state면 null.
export function consumedInstanceIds(state) {
  const clean = normalizeCraftedState(state);
  return clean ? [...consumedIdSet(clean)] : null;
}

export function isInstanceConsumed(state, instanceId) {
  const clean = normalizeCraftedState(state);
  if (!clean || !isValidId(instanceId)) return null;
  return consumedIdSet(clean).has(instanceId);
}

export function findItemInstance(state, instanceId) {
  const clean = normalizeCraftedState(state);
  if (!clean || !isValidId(instanceId)) return null;
  return clean.items.find((it) => it.instanceId === instanceId) ?? null;
}

// 개체 단위 차감 계획: 소유·중복·기소비 검증만 하고 state는 바꾸지 않는다.
// 큐브 등 다른 소비 경로도 이 계획을 통과한 개체만 원장에 기록해
// 차감하면 같은 개체의 이중 소비를 막을 수 있다.
function planOnClean(clean, instanceIds) {
  if (!Array.isArray(instanceIds) || instanceIds.length === 0
    || instanceIds.length > 1000) {
    return { ok: false, reason: 'invalid_materials' };
  }
  const seen = new Set();
  for (const id of instanceIds) {
    if (!isValidId(id)) return { ok: false, reason: 'invalid_materials' };
    if (seen.has(id)) return { ok: false, reason: 'duplicate_instance', instanceId: id };
    seen.add(id);
  }
  const consumed = consumedIdSet(clean);
  const already = instanceIds.filter((id) => consumed.has(id));
  if (already.length > 0) {
    return { ok: false, reason: 'instance_already_consumed', instanceIds: already };
  }
  const byId = new Map(clean.items.map((it) => [it.instanceId, it]));
  const missing = instanceIds.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    return { ok: false, reason: 'material_not_owned', missing };
  }
  return {
    ok: true, reason: null,
    instanceIds: [...instanceIds],
    items: instanceIds.map((id) => byId.get(id)),
  };
}

export function planInstanceConsumption(state, instanceIds) {
  const clean = normalizeCraftedState(state);
  if (!clean) return { ok: false, reason: 'invalid_state' };
  return planOnClean(clean, instanceIds);
}

// ---------- 재료 조합 검증 ----------

const MATERIAL_KEYS = new Set([
  'equipmentInstanceId', 'runeInstanceId', 'gemInstanceId', 'jewelInstanceId',
]);

function validateMaterialsShape(materials) {
  if (!isPlainObject(materials) || !hasOnlyKeys(materials, MATERIAL_KEYS)) {
    return { ok: false, reason: 'invalid_materials' };
  }
  if (materials.jewelInstanceId === undefined) {
    return { ok: false, reason: 'missing_jewel' };
  }
  const ids = [
    materials.equipmentInstanceId, materials.runeInstanceId,
    materials.gemInstanceId, materials.jewelInstanceId,
  ];
  if (ids.some((id) => id === undefined)) return { ok: false, reason: 'missing_material' };
  if (ids.some((id) => !isValidId(id))) return { ok: false, reason: 'invalid_materials' };
  if (new Set(ids).size !== ids.length) return { ok: false, reason: 'duplicate_instance' };
  return { ok: true, ids };
}

function validateOnClean(clean, recipe, materials) {
  const shape = validateMaterialsShape(materials);
  if (!shape.ok) return shape;
  const plan = planOnClean(clean, shape.ids);
  if (!plan.ok) return plan;
  const [equipment, rune, gem, jewel] = plan.items;
  if (equipment.kind !== 'equipment') return { ok: false, reason: 'material_type_mismatch', role: 'equipment' };
  if (equipment.slot !== recipe.slot) return { ok: false, reason: 'slot_mismatch', role: 'equipment' };
  if (equipment.grade !== 'magic') return { ok: false, reason: 'grade_mismatch', role: 'equipment' };
  if (rune.kind !== 'rune' || rune.runeId !== recipe.runeId) {
    return { ok: false, reason: 'rune_mismatch', role: 'rune' };
  }
  if (gem.kind !== 'gem' || gem.gemId !== recipe.gemId) {
    return { ok: false, reason: 'gem_mismatch', role: 'gem' };
  }
  if (jewel.kind !== 'jewel') return { ok: false, reason: 'jewel_mismatch', role: 'jewel' };
  return {
    ok: true, reason: null, ids: shape.ids,
    items: { equipment, rune, gem, jewel },
  };
}

// 제작 가능 여부만 검증한다(state 무변경). 오염 입력이면 ok:false.
export function validateCraftMaterials(state, recipeId, materials) {
  const clean = normalizeCraftedState(state);
  if (!clean) return { ok: false, reason: 'invalid_state' };
  const recipe = getRecipe(recipeId);
  if (!recipe) return { ok: false, reason: 'unknown_recipe' };
  return validateOnClean(clean, recipe, materials);
}

export function canCraft(state, recipeId, materials) {
  return validateCraftMaterials(state, recipeId, materials).ok;
}

// ---------- 접사 굴림 (결정론 RNG) ----------

function isAffixCount(v) {
  return Number.isSafeInteger(v) && v >= MIN_RANDOM_AFFIXES && v <= MAX_RANDOM_AFFIXES;
}

function rollValue(def, rng) {
  const v = drawRng(rng);
  if (v === null) return null;
  return Math.min(def.cap, def.min + Math.floor(v * (def.max - def.min + 1)));
}

// 굴림 순서(결정론): [줄 수(미지정 시)] → 고정 접사 수치(레시피 순서)
// → 랜덤 접사마다 [풀에서 선택, 수치]. 중복 접사는 뽑지 않는다.
// options.affixCount 지정 시 1~4 정수만 허용(0/5/NaN/음수/소수 거부).
export function rollCraftedAffixes(recipeId, rng, options) {
  const recipe = getRecipe(recipeId);
  if (!recipe) return { ok: false, reason: 'unknown_recipe' };
  if (options !== undefined
    && (!isPlainObject(options) || !hasOnlyKeys(options, new Set(['affixCount'])))) {
    return { ok: false, reason: 'invalid_options' };
  }
  let count = options?.affixCount;
  if (count !== undefined && !isAffixCount(count)) {
    return { ok: false, reason: 'invalid_affix_count' };
  }
  if (count === undefined) {
    const v = drawRng(rng);
    if (v === null) return { ok: false, reason: 'invalid_rng' };
    count = MIN_RANDOM_AFFIXES
      + Math.floor(v * (MAX_RANDOM_AFFIXES - MIN_RANDOM_AFFIXES + 1));
  }
  const fixedAffixes = [];
  for (const def of recipe.fixedAffixes) {
    const value = rollValue(def, rng);
    if (value === null) return { ok: false, reason: 'invalid_rng' };
    fixedAffixes.push({ affixId: def.affixId, kind: def.kind, stat: def.stat, value });
  }
  const pool = [...recipe.randomAffixPool];
  const randomAffixes = [];
  for (let i = 0; i < count; i += 1) {
    const pick = drawRng(rng);
    if (pick === null) return { ok: false, reason: 'invalid_rng' };
    const def = AFFIX_BY_ID.get(pool.splice(Math.floor(pick * pool.length), 1)[0]);
    const value = rollValue(def, rng);
    if (value === null) return { ok: false, reason: 'invalid_rng' };
    randomAffixes.push({ affixId: def.affixId, kind: def.kind, stat: def.stat, value });
  }
  return { ok: true, reason: null, fixedAffixes, randomAffixes };
}

// 고정+랜덤 접사 스탯 합산(스탯별 상한 적용). 오염 결과물이면 null.
export function summarizeCraftedStats(item) {
  const clean = normalizeCraftedItem(item);
  if (!clean) return null;
  const stats = {};
  const cappedStats = [];
  for (const entry of [...clean.fixedAffixes, ...clean.randomAffixes]) {
    const cap = STAT_CAPS[entry.stat];
    const sum = (stats[entry.stat] ?? 0) + entry.value;
    if (sum > cap && !cappedStats.includes(entry.stat)) cappedStats.push(entry.stat);
    stats[entry.stat] = Math.min(sum, cap);
  }
  return { stats, cappedStats };
}

// ---------- 제작 (차감+결과+원장 원자적, 은화 무변경) ----------

// options: { craftId?, resultInstanceId?, affixCount? }
// 같은 craftId 재전송(같은 레시피·같은 재료 개체 집합)은 멱등 무변경,
// 다른 레시피/재료로 재사용하면 craft_id_conflict로 거부한다.
export function craftItem(state, recipeId, materials, rng, options) {
  const clean = normalizeCraftedState(state);
  if (!clean) return { ok: false, reason: 'invalid_state', state };
  const recipe = getRecipe(recipeId);
  if (!recipe) return { ok: false, reason: 'unknown_recipe', state: clean };
  if (options !== undefined && (!isPlainObject(options)
    || !hasOnlyKeys(options, new Set(['craftId', 'resultInstanceId', 'affixCount'])))) {
    return { ok: false, reason: 'invalid_options', state: clean };
  }
  const givenCraftId = options?.craftId;
  const givenResultId = options?.resultInstanceId;
  if (givenCraftId !== undefined && !isValidId(givenCraftId)) {
    return { ok: false, reason: 'invalid_craft_id', state: clean };
  }
  if (givenResultId !== undefined && !isValidId(givenResultId)) {
    return { ok: false, reason: 'invalid_result_id', state: clean };
  }
  if (options?.affixCount !== undefined && !isAffixCount(options.affixCount)) {
    return { ok: false, reason: 'invalid_affix_count', state: clean };
  }
  const shape = validateMaterialsShape(materials);
  if (!shape.ok) return { ok: false, reason: shape.reason, state: clean };

  // 멱등 재전송: 재료는 이미 차감됐으므로 소유 검증 전에 원장으로 판정한다.
  if (givenCraftId !== undefined) {
    const prior = clean.ledger.find((e) => e.craftId === givenCraftId);
    if (prior) {
      const sameMaterials = [...prior.consumedInstanceIds].sort().join(',')
        === [...shape.ids].sort().join(',');
      const priorResult = clean.items.find((it) => it.instanceId === prior.resultInstanceId);
      const disposed = prior.resultDisposition === 'disposed';
      // 처분 후에도 영수증의 접사 수로 충돌을 판정한다(구버전 처분
      // 저장본은 접사 수를 알 수 없어 그 항목만 판정을 생략한다).
      const receiptCount = prior.resultAffixCount ?? priorResult?.randomAffixes.length;
      const sameCount = options?.affixCount === undefined
        || receiptCount === undefined
        || options.affixCount === receiptCount;
      const sameResultId = givenResultId === undefined
        || givenResultId === prior.resultInstanceId;
      if (prior.recipeId !== recipe.id || !sameMaterials || !sameCount || !sameResultId) {
        return { ok: false, reason: 'craft_id_conflict', state: clean };
      }
      // 처분된 결과물은 재전송으로 되살아나지 않는다: result는 null,
      // state는 무변경이며 소비 원장·영수증만 그대로 확인해 준다.
      return {
        ok: true, reason: null, duplicate: true,
        craftId: givenCraftId, result: priorResult ?? null,
        disposed, resultDisposition: prior.resultDisposition,
        resultInstanceId: prior.resultInstanceId,
        consumedInstanceIds: [...prior.consumedInstanceIds], state: clean,
      };
    }
  }

  const valid = validateOnClean(clean, recipe, materials);
  if (!valid.ok) return { ok: false, reason: valid.reason, state: clean };

  // 최종 ID 확정: 자동 ID는 점유된 후보를 건너뛰어 저장본이 무효가 되지 않는다.
  const usedIds = new Set([
    ...clean.items.map((it) => it.instanceId),
    ...consumedIdSet(clean),
    // 처분된 결과물 ID도 재사용 금지: 영수증과 충돌해 되살리기가 된다.
    ...clean.ledger.map((e) => e.resultInstanceId),
  ]);
  let craftId = givenCraftId;
  let resultInstanceId = givenResultId;
  if (craftId === undefined) {
    let n = clean.ledger.length + 1;
    craftId = `craft:${n}`;
    while (clean.ledger.some((e) => e.craftId === craftId)
      || (resultInstanceId === undefined && usedIds.has(`crafted:${craftId}`))) {
      n += 1;
      craftId = `craft:${n}`;
    }
  }
  if (resultInstanceId === undefined) resultInstanceId = `crafted:${craftId}`;
  if (usedIds.has(resultInstanceId) || shape.ids.includes(resultInstanceId)) {
    return { ok: false, reason: 'result_id_conflict', state: clean };
  }

  // 굴림이 성공해야만 차감까지 반영한다 (원자적). 은화는 건드리지 않는다.
  const rolled = rollCraftedAffixes(recipe.id, rng, { affixCount: options?.affixCount });
  if (!rolled.ok) return { ok: false, reason: rolled.reason, state: clean };

  const levelReqs = [
    ...recipe.fixedAffixes.map((a) => a.levelReq),
    ...rolled.randomAffixes.map((a) => AFFIX_BY_ID.get(a.affixId).levelReq),
  ];
  const result = {
    instanceId: resultInstanceId,
    kind: 'equipment',
    slot: recipe.slot,
    grade: 'crafted',
    family: recipe.family,
    recipeId: recipe.id,
    itemLevel: valid.items.equipment.itemLevel,
    requiredLevel: requiredLevelFrom(recipe, valid.items.equipment.itemLevel, levelReqs),
    fixedAffixes: rolled.fixedAffixes,
    randomAffixes: rolled.randomAffixes,
  };

  const consumedSet = new Set(shape.ids);
  clean.items = clean.items.filter((it) => !consumedSet.has(it.instanceId));
  clean.items.push(result);
  clean.ledger.push({
    seq: clean.ledger.length + 1, type: 'craft', craftId,
    recipeId: recipe.id, consumedInstanceIds: [...shape.ids],
    resultInstanceId, resultDisposition: 'held',
    resultAffixCount: result.randomAffixes.length,
  });
  // 최종 방어: 반환 state는 반드시 정규화(저장·재로드 검증)를 통과한다.
  const verified = normalizeCraftedState(clean);
  if (!verified) {
    return { ok: false, reason: 'result_id_conflict', state: normalizeCraftedState(state) };
  }
  return {
    ok: true, reason: null, duplicate: false, craftId,
    disposed: false, resultDisposition: 'held', resultInstanceId,
    result: verified.items.find((it) => it.instanceId === resultInstanceId),
    consumedInstanceIds: [...shape.ids], state: verified,
  };
}
