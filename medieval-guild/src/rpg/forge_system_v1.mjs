// forge_system_v1.mjs
// Pure, deterministic forge logic for medieval-guild. No I/O, no ambient
// randomness, no clock reads: every outcome is a function of the inputs
// (recipe, stage timing values, seed, craftId).
//
// Fail-closed contract: public functions never throw. Invalid input,
// insufficient materials, locked hidden recipes, and conflicting craftId
// reuse all return { ok: false, code, message, state } where `state` is an
// unchanged clone of the caller's state (or null when the state itself is
// invalid). Inputs are never mutated.
//
// Ledger contract (v1.1.0, state version 2; DOT HOLD fix):
// - itemId is exactly `item_<craftId>`, so distinct craftIds always yield
//   distinct item UIDs (no hash collision). Hash-derived v1 itemIds and
//   state version 1 are rejected fail-closed: the host must migrate such a
//   save explicitly instead of this module guessing.
// - receipts and craftedItems must be 1:1 (same craftIds, unique itemIds),
//   and every receipt/item field (name, region, chapter, quality, score,
//   stageScores, materialsConsumed, stats) must match the recipe and the
//   deterministic recomputation from seed+craftId. Orphan, duplicate, or
//   forged records make the whole state INVALID_STATE; nothing is paid out.
// - Atomicity is the host's save contract: persist the returned state
//   (inventory deduction + receipt + item together) in one save; on save
//   failure retry with the same craftId. This module alone cannot make a
//   host save atomic.
// - Region/chapter access authorization is NOT checked here; the host must
//   verify the player may use that region's forge before calling craftItem.

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const MATERIAL_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;
const EVENT_PATTERN = /^event:[a-z][a-z0-9_]{0,79}$/;
export const FORGE_STATE_VERSION = 2;
// hidden_events_v1 blueprint id -> forge recipeId (cross-module contract;
// the same table is pinned in hidden_events_v1, cross-import test after
// both Drafts land on main).
export const BLUEPRINT_TO_RECIPE_ID = deepFreeze({
  shadow_weave_cloak: 'ash_inn_assassin_dagger',
  quenched_edge: 'mist_monastery_fire_rune_staff',
  royal_crest_blade: 'bell_tower_rally_shield',
});

function deepFreeze(value) {
  if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

export const QUALITIES = deepFreeze(['일반', '정교', '명품', '전설']);

const QUALITY_MULTIPLIERS = deepFreeze({
  '일반': 1,
  '정교': 1.15,
  '명품': 1.35,
  '전설': 1.6,
});

// The three forge stages, in mandatory order. `value` inputs are timing
// positions in [0, 1]; `ideal` is the perfect position for the stage.
export const FORGE_STAGES = deepFreeze([
  { id: 'heat', name: '달구기', ideal: 0.75, weight: 0.3 },
  { id: 'hammer', name: '망치질', ideal: 0.5, weight: 0.45 },
  { id: 'quench', name: '담금질', ideal: 0.65, weight: 0.25 },
]);

export const BLOCK_META = deepFreeze({
  id: 'forge_system_v1',
  version: '1.1.0',
  stateVersion: FORGE_STATE_VERSION,
  itemIdScheme: 'item_<craftId>',
  blueprintToRecipeId: { ...BLUEPRINT_TO_RECIPE_ID },
  regionAccess: 'host_responsibility',
  name: '지역 대장간 단조 시스템',
  deterministic: true,
  qualities: [...QUALITIES],
  stages: FORGE_STAGES.map((stage) => stage.id),
  regions: [
    { id: 'ash_inn', name: '잿빛여관', chapter: 1 },
    { id: 'mist_monastery', name: '안개수도원', chapter: 2 },
    { id: 'bell_tower_castle', name: '종탑고성', chapter: 3 },
  ],
  recipeCount: 9,
  hiddenRecipeCount: 3,
});

// Hidden recipes carry `recipeUnlockedByEvent`: the recipe is craftable only after
// that event id has been recorded via unlockRecipeByEvent (숨은도면 해금).
export const RECIPES = deepFreeze([
  // 1장 잿빛여관
  {
    id: 'ash_inn_iron_dagger',
    name: '잿빛 철단검',
    regionId: 'ash_inn',
    regionName: '잿빛여관',
    chapter: 1,
    hidden: false,
    recipeUnlockedByEvent: null,
    blueprintId: null,
    materials: { iron: 2, coal: 1, leather: 1 },
    baseStats: { attack: 8, speed: 6 },
    description: '여관 대장간에서 벼린 기본 단검.',
  },
  {
    id: 'ash_inn_guard_armor',
    name: '여관 경비 흉갑',
    regionId: 'ash_inn',
    regionName: '잿빛여관',
    chapter: 1,
    hidden: false,
    recipeUnlockedByEvent: null,
    blueprintId: null,
    materials: { iron: 4, coal: 2, leather: 2 },
    baseStats: { defense: 10, hp: 12 },
    description: '경비병 표준 흉갑.',
  },
  {
    id: 'ash_inn_assassin_dagger',
    name: '암살 강화단검',
    regionId: 'ash_inn',
    regionName: '잿빛여관',
    chapter: 1,
    hidden: true,
    recipeUnlockedByEvent: 'event:market_shadow_dealer',
    blueprintId: 'shadow_weave_cloak',
    materials: { iron: 3, coal: 2, leather: 1, venom_sac: 1 },
    baseStats: { attack: 14, speed: 11, crit: 8 },
    description: '숨은도면으로만 만들 수 있는 암살용 강화단검.',
  },
  // 2장 안개수도원
  {
    id: 'mist_monastery_purifying_mace',
    name: '정화 메이스',
    regionId: 'mist_monastery',
    regionName: '안개수도원',
    chapter: 2,
    hidden: false,
    recipeUnlockedByEvent: null,
    blueprintId: null,
    materials: { iron: 3, silver: 2, holy_water: 1 },
    baseStats: { attack: 11, magic: 6 },
    description: '수도원의 정화 의식을 거친 메이스.',
  },
  {
    id: 'mist_monastery_mist_robe',
    name: '안개 수도복',
    regionId: 'mist_monastery',
    regionName: '안개수도원',
    chapter: 2,
    hidden: false,
    recipeUnlockedByEvent: null,
    blueprintId: null,
    materials: { cloth: 4, mist_essence: 2, silver: 1 },
    baseStats: { defense: 7, magic: 9, hp: 8 },
    description: '안개 정수를 짜 넣은 수도복.',
  },
  {
    id: 'mist_monastery_fire_rune_staff',
    name: '화력 룬지팡이',
    regionId: 'mist_monastery',
    regionName: '안개수도원',
    chapter: 2,
    hidden: true,
    recipeUnlockedByEvent: 'event:smithy_quench_secret',
    blueprintId: 'quenched_edge',
    materials: { oak_wood: 2, fire_rune: 1, ruby: 1 },
    baseStats: { magic: 16, attack: 5 },
    description: '숨은도면으로만 만들 수 있는 화력 룬지팡이.',
  },
  // 3장 종탑고성
  {
    id: 'bell_tower_greatsword',
    name: '종탑 대검',
    regionId: 'bell_tower_castle',
    regionName: '종탑고성',
    chapter: 3,
    hidden: false,
    recipeUnlockedByEvent: null,
    blueprintId: null,
    materials: { steel: 5, iron: 2, coal: 3 },
    baseStats: { attack: 18, speed: 3 },
    description: '고성 대장간의 양손 대검.',
  },
  {
    id: 'bell_tower_plate_armor',
    name: '고성 판금갑옷',
    regionId: 'bell_tower_castle',
    regionName: '종탑고성',
    chapter: 3,
    hidden: false,
    recipeUnlockedByEvent: null,
    blueprintId: null,
    materials: { steel: 6, leather: 2, coal: 3 },
    baseStats: { defense: 16, hp: 18 },
    description: '종탑고성 기사단 판금갑옷.',
  },
  {
    id: 'bell_tower_rally_shield',
    name: '집결 방패',
    regionId: 'bell_tower_castle',
    regionName: '종탑고성',
    chapter: 3,
    hidden: true,
    recipeUnlockedByEvent: 'event:rusted_royal_crest',
    blueprintId: 'royal_crest_blade',
    materials: { steel: 4, bell_bronze: 2, oak_wood: 2 },
    baseStats: { defense: 14, hp: 14, focus: 10 },
    description: '숨은도면으로만 만들 수 있는 집결의 방패.',
  },
]);

const RECIPE_BY_ID = new Map(RECIPES.map((recipe) => [recipe.id, recipe]));
const KNOWN_UNLOCK_EVENTS = new Set(
  RECIPES.filter((recipe) => recipe.recipeUnlockedByEvent !== null).map(
    (recipe) => recipe.recipeUnlockedByEvent,
  ),
);

// ---------------------------------------------------------------------------
// Defensive snapshot: deep-clones plain data while rejecting accessors
// (getters are never invoked), symbol keys, non-plain prototypes, dangerous
// keys, cycles, and non-finite numbers.
// ---------------------------------------------------------------------------
function snapshot(value, depth = 0, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return { ok: true, value };
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? { ok: true, value } : { ok: false };
  }
  if (typeof value !== 'object' || depth > 16) return { ok: false };
  if (seen.has(value)) return { ok: false };
  seen.add(value);
  try {
    if (Object.getOwnPropertySymbols(value).length > 0) return { ok: false };
    const descriptors = Object.getOwnPropertyDescriptors(value);
    if (Array.isArray(value)) {
      const out = new Array(value.length);
      for (const key of Object.keys(descriptors)) {
        if (key === 'length') continue;
        const index = Number(key);
        if (!Number.isInteger(index) || index < 0 || index >= value.length || String(index) !== key) {
          return { ok: false };
        }
        const descriptor = descriptors[key];
        if (!('value' in descriptor) || !descriptor.enumerable) return { ok: false };
        const child = snapshot(descriptor.value, depth + 1, seen);
        if (!child.ok) return { ok: false };
        out[index] = child.value;
      }
      // Reject sparse arrays (holes read as undefined downstream).
      for (let i = 0; i < value.length; i += 1) {
        if (!(i in out)) return { ok: false };
      }
      return { ok: true, value: out };
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return { ok: false };
    const out = {};
    for (const key of Object.keys(descriptors)) {
      if (DANGEROUS_KEYS.has(key)) return { ok: false };
      const descriptor = descriptors[key];
      if (!('value' in descriptor) || !descriptor.enumerable) return { ok: false };
      const child = snapshot(descriptor.value, depth + 1, seen);
      if (!child.ok) return { ok: false };
      out[key] = child.value;
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false };
  } finally {
    seen.delete(value);
  }
}

function clonePlain(value) {
  const result = snapshot(value);
  return result.ok ? result.value : null;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasOnlyKeys(object, allowed) {
  return Object.keys(object).every((key) => allowed.includes(key));
}

function isNonNegativeSafeInt(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function isValidId(value) {
  return typeof value === 'string' && ID_PATTERN.test(value) && !DANGEROUS_KEYS.has(value);
}

function isValidEventId(value) {
  return typeof value === 'string' && EVENT_PATTERN.test(value);
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

// FNV-1a 32-bit: deterministic seed variance, no ambient randomness.
function hashString(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

// ---------------------------------------------------------------------------
// Validation / normalization of caller-supplied state.
// ---------------------------------------------------------------------------
function validateInventory(inventory) {
  if (!isPlainObject(inventory)) return false;
  for (const [materialId, count] of Object.entries(inventory)) {
    if (!MATERIAL_PATTERN.test(materialId) || DANGEROUS_KEYS.has(materialId)) return false;
    if (!isNonNegativeSafeInt(count)) return false;
  }
  return true;
}

function validateUnlockedEvents(events) {
  if (!Array.isArray(events)) return false;
  const seen = new Set();
  for (const eventId of events) {
    if (!isValidEventId(eventId) || seen.has(eventId)) return false;
    seen.add(eventId);
  }
  return true;
}

function validateStats(stats) {
  if (!isPlainObject(stats)) return false;
  for (const [key, value] of Object.entries(stats)) {
    if (!MATERIAL_PATTERN.test(key)) return false;
    if (!Number.isSafeInteger(value) || value < 0) return false;
  }
  return true;
}

function deepEqualPlain(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length
      && a.every((value, index) => deepEqualPlain(value, b[index]));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keysA = Object.keys(a);
    return keysA.length === Object.keys(b).length
      && keysA.every((key) => Object.prototype.hasOwnProperty.call(b, key)
        && deepEqualPlain(a[key], b[key]));
  }
  return false;
}

function expectedStats(recipe, craftId, seed, quality) {
  const variance = (hashString(`${recipe.id}|${craftId}|${seed}`) % 5) - 2;
  const multiplier = QUALITY_MULTIPLIERS[quality];
  const stats = {};
  for (const [key, base] of Object.entries(recipe.baseStats)) {
    stats[key] = Math.max(1, Math.round(base * multiplier) + variance);
  }
  return stats;
}

function qualityForScore(score) {
  return score >= 0.92 ? '전설' : score >= 0.78 ? '명품' : score >= 0.58 ? '정교' : '일반';
}

// Every receipt field must agree with the recipe and with the deterministic
// recomputation; a forged name/region/chapter/materials/quality/score/stats
// invalidates the whole state instead of being returned on duplicate replay.
function validateReceipt(receipt, expectedCraftId) {
  if (!isPlainObject(receipt)) return false;
  const allowed = [
    'craftId', 'recipeId', 'itemId', 'name', 'regionId', 'chapter',
    'quality', 'score', 'stageScores', 'seed', 'materialsConsumed', 'stats',
  ];
  if (!hasOnlyKeys(receipt, allowed) || Object.keys(receipt).length !== allowed.length) return false;
  if (receipt.craftId !== expectedCraftId || !isValidId(receipt.craftId)) return false;
  const recipe = RECIPE_BY_ID.get(receipt.recipeId);
  if (!recipe) return false;
  if (receipt.itemId !== `item_${receipt.craftId}`) return false;
  if (receipt.name !== recipe.name || receipt.regionId !== recipe.regionId
    || receipt.chapter !== recipe.chapter) return false;
  if (!QUALITIES.includes(receipt.quality)) return false;
  if (typeof receipt.score !== 'number' || receipt.score < 0 || receipt.score > 1) return false;
  if (qualityForScore(receipt.score) !== receipt.quality) return false;
  if (!isPlainObject(receipt.stageScores)) return false;
  if (!hasOnlyKeys(receipt.stageScores, FORGE_STAGES.map((stage) => stage.id))
    || Object.keys(receipt.stageScores).length !== FORGE_STAGES.length) return false;
  let weighted = 0;
  for (const stage of FORGE_STAGES) {
    const stageScore = receipt.stageScores[stage.id];
    if (typeof stageScore !== 'number' || stageScore < 0 || stageScore > 1) return false;
    weighted += stageScore * stage.weight;
  }
  // stageScores are stored rounded to 4 decimals, so allow that rounding slack.
  if (Math.abs(round4(weighted) - receipt.score) > 0.0001) return false;
  if (!isNonNegativeSafeInt(receipt.seed)) return false;
  if (!deepEqualPlain(receipt.materialsConsumed, recipe.materials)) return false;
  if (!validateStats(receipt.stats)) return false;
  return deepEqualPlain(
    receipt.stats,
    expectedStats(recipe, receipt.craftId, receipt.seed, receipt.quality),
  );
}

function validateCraftedItem(item, receipt) {
  if (!isPlainObject(item) || !receipt) return false;
  const allowed = ['id', 'craftId', 'recipeId', 'name', 'regionId', 'chapter', 'quality', 'stats'];
  if (!hasOnlyKeys(item, allowed) || Object.keys(item).length !== allowed.length) return false;
  return item.id === receipt.itemId
    && item.craftId === receipt.craftId
    && item.recipeId === receipt.recipeId
    && item.name === receipt.name
    && item.regionId === receipt.regionId
    && item.chapter === receipt.chapter
    && item.quality === receipt.quality
    && validateStats(item.stats)
    && deepEqualPlain(item.stats, receipt.stats);
}

// Returns a normalized deep clone of the state, or null when invalid.
// Missing optional sections default to empty so a fresh
// { inventory: {...} } literal is acceptable, but a present version must be
// the current state version (v1 saves are rejected, not silently migrated),
// and receipts/craftedItems must form an exact 1:1 ledger.
function normalizeState(rawState) {
  const snapped = snapshot(rawState);
  if (!snapped.ok || !isPlainObject(snapped.value)) return null;
  const state = snapped.value;
  const allowed = ['version', 'inventory', 'unlockedEvents', 'receipts', 'craftedItems'];
  if (!hasOnlyKeys(state, allowed)) return null;
  if (state.version !== undefined && state.version !== FORGE_STATE_VERSION) return null;

  const inventory = state.inventory === undefined ? {} : state.inventory;
  if (!validateInventory(inventory)) return null;

  const unlockedEvents = state.unlockedEvents === undefined ? [] : state.unlockedEvents;
  if (!validateUnlockedEvents(unlockedEvents)) return null;

  const receipts = state.receipts === undefined ? {} : state.receipts;
  if (!isPlainObject(receipts)) return null;
  for (const [craftId, receipt] of Object.entries(receipts)) {
    if (!validateReceipt(receipt, craftId)) return null;
    const recipe = RECIPE_BY_ID.get(receipt.recipeId);
    if (recipe.hidden && !unlockedEvents.includes(recipe.recipeUnlockedByEvent)) return null;
  }

  const craftedItems = state.craftedItems === undefined ? [] : state.craftedItems;
  if (!Array.isArray(craftedItems)) return null;
  if (craftedItems.length !== Object.keys(receipts).length) return null;
  const seenCraftIds = new Set();
  const seenItemIds = new Set();
  for (const item of craftedItems) {
    if (!isPlainObject(item) || !isValidId(item.craftId)) return null;
    if (seenCraftIds.has(item.craftId) || seenItemIds.has(item.id)) return null;
    seenCraftIds.add(item.craftId);
    seenItemIds.add(item.id);
    if (!validateCraftedItem(item, receipts[item.craftId])) return null;
  }

  return { version: FORGE_STATE_VERSION, inventory, unlockedEvents, receipts, craftedItems };
}

export function validateForgeState(state) {
  try {
    return normalizeState(state) !== null;
  } catch {
    return false;
  }
}

export function recipeIdForBlueprint(blueprintId) {
  try {
    if (typeof blueprintId !== 'string' || DANGEROUS_KEYS.has(blueprintId)) return null;
    return Object.prototype.hasOwnProperty.call(BLUEPRINT_TO_RECIPE_ID, blueprintId)
      ? BLUEPRINT_TO_RECIPE_ID[blueprintId] : null;
  } catch {
    return null;
  }
}

function failure(code, message, state) {
  return { ok: false, code, message, state };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function createForgeState(input = {}) {
  try {
    const snapped = snapshot(input);
    if (!snapped.ok || !isPlainObject(snapped.value)) return null;
    if (!hasOnlyKeys(snapped.value, ['inventory', 'unlockedEvents'])) return null;
    const state = normalizeState({
      inventory: snapped.value.inventory === undefined ? {} : snapped.value.inventory,
      unlockedEvents:
        snapped.value.unlockedEvents === undefined ? [] : snapped.value.unlockedEvents,
    });
    return state;
  } catch {
    return null;
  }
}

export function getRecipe(recipeId) {
  try {
    if (typeof recipeId !== 'string') return null;
    const recipe = RECIPE_BY_ID.get(recipeId);
    return recipe ? clonePlain(recipe) : null;
  } catch {
    return null;
  }
}

export function isRecipeUnlocked(recipeId, unlockedEvents = []) {
  try {
    if (typeof recipeId !== 'string') return false;
    const recipe = RECIPE_BY_ID.get(recipeId);
    if (!recipe) return false;
    if (!recipe.hidden) return true;
    const snapped = snapshot(unlockedEvents);
    if (!snapped.ok || !validateUnlockedEvents(snapped.value)) return false;
    return snapped.value.includes(recipe.recipeUnlockedByEvent);
  } catch {
    return false;
  }
}

// Locked hidden recipes are omitted unless includeLocked is true; every
// returned recipe is a copy annotated with `unlocked`.
export function listRecipes(options = {}) {
  try {
    const snapped = snapshot(options);
    if (!snapped.ok || !isPlainObject(snapped.value)) return [];
    const opts = snapped.value;
    if (!hasOnlyKeys(opts, ['regionId', 'unlockedEvents', 'includeLocked'])) return [];
    if (opts.regionId !== undefined && typeof opts.regionId !== 'string') return [];
    if (opts.includeLocked !== undefined && typeof opts.includeLocked !== 'boolean') return [];
    const unlockedEvents = opts.unlockedEvents === undefined ? [] : opts.unlockedEvents;
    if (!validateUnlockedEvents(unlockedEvents)) return [];

    const result = [];
    for (const recipe of RECIPES) {
      if (opts.regionId !== undefined && recipe.regionId !== opts.regionId) continue;
      const unlocked = !recipe.hidden || unlockedEvents.includes(recipe.recipeUnlockedByEvent);
      if (!unlocked && opts.includeLocked !== true) continue;
      const copy = clonePlain(recipe);
      copy.unlocked = unlocked;
      result.push(copy);
    }
    return result;
  } catch {
    return [];
  }
}

// Records a hidden-blueprint unlock event. Idempotent: re-recording the
// same event returns duplicate: true with an unchanged state clone.
export function unlockRecipeByEvent(state, eventId) {
  try {
    const normalized = normalizeState(state);
    if (normalized === null) return failure('INVALID_STATE', '상태가 유효하지 않습니다.', null);
    if (!isValidEventId(eventId) || !KNOWN_UNLOCK_EVENTS.has(eventId)) {
      return failure('UNKNOWN_EVENT', '알 수 없는 해금 이벤트입니다.', normalized);
    }
    if (normalized.unlockedEvents.includes(eventId)) {
      return { ok: true, duplicate: true, state: normalized, eventId };
    }
    normalized.unlockedEvents.push(eventId);
    return { ok: true, duplicate: false, state: normalized, eventId };
  } catch {
    return failure('INVALID_INPUT', '입력이 유효하지 않습니다.', null);
  }
}

// stages: [{ stage: 'heat', value }, { stage: 'hammer', value },
//          { stage: 'quench', value }] in exactly that order, value in [0,1].
export function evaluateForgeTiming(stages) {
  try {
    const snapped = snapshot(stages);
    if (!snapped.ok || !Array.isArray(snapped.value)) {
      return failure('INVALID_STAGES', '단조 단계 입력이 유효하지 않습니다.', null);
    }
    const list = snapped.value;
    if (list.length !== FORGE_STAGES.length) {
      return failure('INVALID_STAGES', '단조는 달구기→망치질→담금질 3단계여야 합니다.', null);
    }
    const stageScores = {};
    let weighted = 0;
    for (let i = 0; i < FORGE_STAGES.length; i += 1) {
      const expected = FORGE_STAGES[i];
      const entry = list[i];
      if (!isPlainObject(entry) || !hasOnlyKeys(entry, ['stage', 'value'])) {
        return failure('INVALID_STAGES', '단조 단계 형식이 유효하지 않습니다.', null);
      }
      if (entry.stage !== expected.id) {
        return failure('STAGE_ORDER', '단조 단계 순서가 잘못되었습니다.', null);
      }
      if (typeof entry.value !== 'number' || entry.value < 0 || entry.value > 1) {
        return failure('INVALID_TIMING', '타이밍 값은 0 이상 1 이하여야 합니다.', null);
      }
      const stageScore = Math.max(0, 1 - Math.abs(entry.value - expected.ideal) / 0.5);
      stageScores[expected.id] = round4(stageScore);
      weighted += stageScore * expected.weight;
    }
    const score = round4(weighted);
    const quality =
      score >= 0.92 ? '전설' : score >= 0.78 ? '명품' : score >= 0.58 ? '정교' : '일반';
    return { ok: true, score, quality, stageScores };
  } catch {
    return failure('INVALID_STAGES', '단조 단계 입력이 유효하지 않습니다.', null);
  }
}

export function getReceipt(state, craftId) {
  try {
    if (!isValidId(craftId)) return null;
    const normalized = normalizeState(state);
    if (normalized === null) return null;
    const receipt = normalized.receipts[craftId];
    return receipt ? clonePlain(receipt) : null;
  } catch {
    return null;
  }
}

// request: { craftId, recipeId, seed?, stages }
// Replaying the same craftId for the same recipe returns the original
// receipt with duplicate: true and deducts nothing again. Reusing a
// craftId for a different recipe fails closed (CRAFT_ID_CONFLICT).
export function craftItem(state, request) {
  try {
    const normalized = normalizeState(state);
    if (normalized === null) return failure('INVALID_STATE', '상태가 유효하지 않습니다.', null);

    const snapped = snapshot(request);
    if (!snapped.ok || !isPlainObject(snapped.value)) {
      return failure('INVALID_REQUEST', '제작 요청이 유효하지 않습니다.', normalized);
    }
    const req = snapped.value;
    if (!hasOnlyKeys(req, ['craftId', 'recipeId', 'seed', 'stages'])) {
      return failure('INVALID_REQUEST', '제작 요청에 알 수 없는 필드가 있습니다.', normalized);
    }
    if (!isValidId(req.craftId)) {
      return failure('INVALID_CRAFT_ID', 'craftId가 유효하지 않습니다.', normalized);
    }
    if (typeof req.recipeId !== 'string' || !RECIPE_BY_ID.has(req.recipeId)) {
      return failure('UNKNOWN_RECIPE', '알 수 없는 레시피입니다.', normalized);
    }
    const seed = req.seed === undefined ? 0 : req.seed;
    if (!isNonNegativeSafeInt(seed)) {
      return failure('INVALID_SEED', 'seed는 0 이상의 정수여야 합니다.', normalized);
    }
    const timing = evaluateForgeTiming(req.stages);
    if (!timing.ok) {
      return failure(timing.code, timing.message, normalized);
    }

    const existing = normalized.receipts[req.craftId];
    if (existing) {
      if (existing.recipeId !== req.recipeId) {
        return failure('CRAFT_ID_CONFLICT', '이미 다른 레시피에 사용된 craftId입니다.', normalized);
      }
      const item = normalized.craftedItems.find((entry) => entry.craftId === req.craftId);
      return {
        ok: true,
        duplicate: true,
        state: normalized,
        receipt: clonePlain(existing),
        item: item ? clonePlain(item) : null,
      };
    }

    const recipe = RECIPE_BY_ID.get(req.recipeId);
    if (recipe.hidden && !normalized.unlockedEvents.includes(recipe.recipeUnlockedByEvent)) {
      return failure('RECIPE_LOCKED', '숨은도면이 아직 해금되지 않았습니다.', normalized);
    }
    for (const [materialId, needed] of Object.entries(recipe.materials)) {
      const owned = normalized.inventory[materialId] === undefined
        ? 0
        : normalized.inventory[materialId];
      if (owned < needed) {
        return failure('INSUFFICIENT_MATERIALS', '재료가 부족합니다.', normalized);
      }
    }

    const stats = expectedStats(recipe, req.craftId, seed, timing.quality);

    for (const [materialId, needed] of Object.entries(recipe.materials)) {
      normalized.inventory[materialId] -= needed;
    }

    const itemId = `item_${req.craftId}`;
    if (normalized.craftedItems.some((entry) => entry.id === itemId)) {
      return failure('ITEM_ID_CONFLICT', '이미 존재하는 아이템 UID입니다.', normalized);
    }
    const item = {
      id: itemId,
      craftId: req.craftId,
      recipeId: recipe.id,
      name: recipe.name,
      regionId: recipe.regionId,
      chapter: recipe.chapter,
      quality: timing.quality,
      stats: clonePlain(stats),
    };
    const receipt = {
      craftId: req.craftId,
      recipeId: recipe.id,
      itemId,
      name: recipe.name,
      regionId: recipe.regionId,
      chapter: recipe.chapter,
      quality: timing.quality,
      score: timing.score,
      stageScores: clonePlain(timing.stageScores),
      seed,
      materialsConsumed: clonePlain(recipe.materials),
      stats: clonePlain(stats),
    };
    normalized.receipts[req.craftId] = receipt;
    normalized.craftedItems.push(item);

    return {
      ok: true,
      duplicate: false,
      state: normalized,
      receipt: clonePlain(receipt),
      item: clonePlain(item),
    };
  } catch {
    return failure('INVALID_INPUT', '입력이 유효하지 않습니다.', null);
  }
}
