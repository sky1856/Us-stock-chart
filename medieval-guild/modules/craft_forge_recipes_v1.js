// craft_forge_recipes_v1 — 대장간 제작/분해 레시피, Lv1→50 구간별 장비.
// 순수 로직: 결정론, 입력 불변, 반환 동결, fail-closed { ok:false, reason }.
// 유품 분해 불가, 재료 부족·음수·미지 재료 거부. 난수/시계/브라우저 전역/I/O 없음.

export const VERSION = 1;
export const MAX_MATERIAL = 9999;
export const MAX_GOLD = 99999999;

export const MATERIALS = deepFreeze([
  { id: 'scrap_iron', nameKo: '고철' },
  { id: 'iron_ingot', nameKo: '철괴' },
  { id: 'steel_ingot', nameKo: '강철괴' },
  { id: 'mithril_ingot', nameKo: '미스릴괴' },
  { id: 'adamant_ingot', nameKo: '아다만트괴' },
  { id: 'dragonsteel_ingot', nameKo: '용강괴' },
  { id: 'leather', nameKo: '가죽' },
  { id: 'cloth', nameKo: '천' },
  { id: 'wood', nameKo: '목재' },
  { id: 'gem_shard', nameKo: '보석 조각' },
  { id: 'essence', nameKo: '정수' },
]);

// Lv 구간 6단. 마지막 구간은 50 전용.
export const LEVEL_BANDS = deepFreeze([
  { id: 'band_1_9', min: 1, max: 9, primary: 'scrap_iron', rarity: 'common' },
  { id: 'band_10_19', min: 10, max: 19, primary: 'iron_ingot', rarity: 'common' },
  { id: 'band_20_29', min: 20, max: 29, primary: 'steel_ingot', rarity: 'fine' },
  { id: 'band_30_39', min: 30, max: 39, primary: 'mithril_ingot', rarity: 'rare' },
  { id: 'band_40_49', min: 40, max: 49, primary: 'adamant_ingot', rarity: 'rare' },
  { id: 'band_50', min: 50, max: 50, primary: 'dragonsteel_ingot', rarity: 'legendary' },
]);

export const RARITIES = Object.freeze(['common', 'fine', 'rare', 'legendary']);
export const EQUIPMENT_SLOTS = Object.freeze([
  'helm', 'cloak', 'armor', 'gloves', 'boots',
  'weapon', 'offhand', 'belt', 'amulet', 'ring1', 'ring2',
]);

// 구간마다 제작 가능한 6슬롯. 나머지 슬롯은 드롭/상점 몫.
const CRAFT_SLOTS = [
  { slot: 'weapon', nameKo: '무기', secondary: 'wood', stat: 'attack', base: 6, perBand: 7, primaryQty: 4, secondaryQty: 2 },
  { slot: 'armor', nameKo: '갑옷', secondary: 'leather', stat: 'defense', base: 5, perBand: 6, primaryQty: 5, secondaryQty: 3 },
  { slot: 'helm', nameKo: '투구', secondary: 'leather', stat: 'defense', base: 3, perBand: 4, primaryQty: 3, secondaryQty: 1 },
  { slot: 'boots', nameKo: '장화', secondary: 'leather', stat: 'speed', base: 1, perBand: 1, primaryQty: 2, secondaryQty: 3 },
  { slot: 'offhand', nameKo: '보조무기', secondary: 'wood', stat: 'defense', base: 3, perBand: 4, primaryQty: 3, secondaryQty: 2 },
  { slot: 'amulet', nameKo: '목걸이', secondary: 'gem_shard', stat: 'hp', base: 10, perBand: 14, primaryQty: 1, secondaryQty: 2 },
];

const MATERIAL_SET = new Set(MATERIALS.map((m) => m.id));
const RARITY_SET = new Set(RARITIES);
const SLOT_SET = new Set(EQUIPMENT_SLOTS);
const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function fail(reason, details) {
  const result = { ok: false, reason };
  if (details !== undefined) result.details = details;
  return deepFreeze(result);
}

function succeed(fields) {
  return deepFreeze({ ok: true, ...fields });
}

function buildRecipes() {
  const recipes = [];
  LEVEL_BANDS.forEach((band, bandIndex) => {
    for (const spec of CRAFT_SLOTS) {
      const materials = {};
      materials[band.primary] = spec.primaryQty + bandIndex;
      materials[spec.secondary] = (materials[spec.secondary] ?? 0) + spec.secondaryQty + Math.floor(bandIndex / 2);
      if (bandIndex >= 3) materials.essence = bandIndex - 2;
      const stats = {};
      stats[spec.stat] = spec.base + spec.perBand * bandIndex;
      if (spec.slot === 'armor' || spec.slot === 'helm') stats.hp = 8 + 10 * bandIndex;
      if (spec.slot === 'weapon') stats.critBp = 50 * bandIndex;
      recipes.push({
        id: `forge_${band.id}_${spec.slot}`,
        nameKo: `${band.min}레벨 구간 ${spec.nameKo}`,
        slot: spec.slot,
        bandId: band.id,
        bandMin: band.min,
        bandMax: band.max,
        requiredLevel: band.min,
        rarity: band.rarity,
        materials,
        goldCost: 20 + 45 * bandIndex + spec.primaryQty * 5,
        resultStats: stats,
      });
    }
  });
  return recipes;
}

export const RECIPES = deepFreeze(buildRecipes());
const RECIPE_BY_ID = new Map(RECIPES.map((r) => [r.id, r]));

export function bandForLevel(level) {
  if (!Number.isInteger(level) || level < 1 || level > 50) return null;
  return LEVEL_BANDS.find((band) => level >= band.min && level <= band.max) ?? null;
}

export function getRecipe(recipeId) {
  return RECIPE_BY_ID.get(recipeId) ?? null;
}

export function listRecipes(filter) {
  if (filter === undefined) return succeed({ recipes: RECIPES });
  if (!isPlainObject(filter)) return fail('INVALID_FILTER');
  for (const key of Object.keys(filter)) {
    if (key !== 'level' && key !== 'slot') return fail('INVALID_FILTER', { unknownKey: key });
  }
  let recipes = RECIPES;
  if (filter.level !== undefined) {
    const band = bandForLevel(filter.level);
    if (!band) return fail('INVALID_LEVEL', { level: filter.level });
    recipes = recipes.filter((r) => r.bandId === band.id);
  }
  if (filter.slot !== undefined) {
    if (!SLOT_SET.has(filter.slot)) return fail('UNKNOWN_SLOT', { slot: filter.slot });
    recipes = recipes.filter((r) => r.slot === filter.slot);
  }
  return succeed({ recipes: [...recipes] });
}

// 인벤토리: { gold, materials:{ 재료id: 0..9999 } } — 음수/미지 재료/소수 거부.
export function validateInventory(inventory) {
  if (!isPlainObject(inventory)) return fail('INVALID_INVENTORY');
  const keys = Object.keys(inventory);
  if (keys.length !== 2 || !('gold' in inventory) || !('materials' in inventory)) return fail('INVALID_INVENTORY');
  if (!Number.isInteger(inventory.gold) || inventory.gold < 0 || inventory.gold > MAX_GOLD) {
    return fail('INVALID_GOLD', { gold: inventory.gold ?? null });
  }
  if (!isPlainObject(inventory.materials)) return fail('INVALID_MATERIALS');
  for (const [id, qty] of Object.entries(inventory.materials)) {
    if (!MATERIAL_SET.has(id)) return fail('UNKNOWN_MATERIAL', { material: id });
    if (!Number.isInteger(qty) || qty < 0 || qty > MAX_MATERIAL) {
      return fail('INVALID_MATERIAL_QTY', { material: id, qty });
    }
  }
  return succeed({});
}

function cloneInventory(inventory) {
  return { gold: inventory.gold, materials: { ...inventory.materials } };
}

function missingMaterials(inventory, materials) {
  const missing = {};
  for (const [id, qty] of Object.entries(materials)) {
    const have = inventory.materials[id] ?? 0;
    if (have < qty) missing[id] = qty - have;
  }
  return missing;
}

export function canCraft(recipeId, level, inventory) {
  const recipe = RECIPE_BY_ID.get(recipeId);
  if (!recipe) return fail('UNKNOWN_RECIPE', { recipeId: recipeId ?? null });
  if (!Number.isInteger(level) || level < 1 || level > 50) return fail('INVALID_LEVEL', { level: level ?? null });
  const invCheck = validateInventory(inventory);
  if (!invCheck.ok) return invCheck;
  if (level < recipe.requiredLevel) return fail('LEVEL_TOO_LOW', { required: recipe.requiredLevel, level });
  const missing = missingMaterials(inventory, recipe.materials);
  if (Object.keys(missing).length > 0) return fail('INSUFFICIENT_MATERIALS', { missing });
  if (inventory.gold < recipe.goldCost) {
    return fail('INSUFFICIENT_GOLD', { required: recipe.goldCost, gold: inventory.gold });
  }
  return succeed({ recipeId: recipe.id, goldCost: recipe.goldCost, materials: { ...recipe.materials } });
}

// 제작: instanceId는 호출자가 준다(결정론 유지). 재료·골드 차감 후 새 인벤토리 반환.
export function craft(request) {
  if (!isPlainObject(request)) return fail('INVALID_REQUEST');
  for (const key of Object.keys(request)) {
    if (!['recipeId', 'level', 'inventory', 'instanceId'].includes(key)) {
      return fail('INVALID_REQUEST', { unknownKey: key });
    }
  }
  if (typeof request.instanceId !== 'string' || !ID_PATTERN.test(request.instanceId)) {
    return fail('INVALID_INSTANCE_ID');
  }
  const check = canCraft(request.recipeId, request.level, request.inventory);
  if (!check.ok) return check;
  const recipe = RECIPE_BY_ID.get(request.recipeId);
  const inventory = cloneInventory(request.inventory);
  for (const [id, qty] of Object.entries(recipe.materials)) inventory.materials[id] -= qty;
  inventory.gold -= recipe.goldCost;
  const item = {
    id: request.instanceId,
    slot: recipe.slot,
    name: recipe.nameKo,
    rarity: recipe.rarity,
    level: recipe.requiredLevel,
    isHeirloom: false,
    stats: { ...recipe.resultStats },
  };
  return succeed({ item, inventory, recipeId: recipe.id, goldSpent: recipe.goldCost });
}

// 분해 산출 미리보기. 유품·물약·등불은 거부, 희귀도/구간으로 결정론 산출.
export function dismantleYield(item) {
  if (!isPlainObject(item)) return fail('INVALID_ITEM');
  for (const key of Object.keys(item)) {
    if (!['id', 'slot', 'name', 'rarity', 'level', 'isHeirloom', 'classes', 'stats', 'amount'].includes(key)) {
      return fail('INVALID_ITEM', { unknownKey: key });
    }
  }
  if (typeof item.id !== 'string' || !ID_PATTERN.test(item.id)) return fail('INVALID_ITEM_ID');
  if (item.isHeirloom === true) return fail('HEIRLOOM_PROTECTED', { itemId: item.id, action: 'dismantle' });
  if (item.isHeirloom !== undefined && typeof item.isHeirloom !== 'boolean') return fail('INVALID_HEIRLOOM_FLAG');
  if (item.slot === 'lantern') return fail('LANTERN_NOT_EQUIPMENT');
  if (item.slot === 'potion_hp' || item.slot === 'potion_mp') return fail('NOT_DISMANTLABLE', { itemId: item.id });
  const slotOk = SLOT_SET.has(item.slot) || item.slot === 'ring';
  if (!slotOk) return fail('UNKNOWN_SLOT', { slot: item.slot ?? null });
  if (!RARITY_SET.has(item.rarity)) return fail('INVALID_RARITY', { rarity: item.rarity ?? null });
  const band = bandForLevel(item.level);
  if (!band) return fail('INVALID_ITEM_LEVEL', { level: item.level ?? null });

  const rarityIndex = RARITIES.indexOf(item.rarity);
  const bandIndex = LEVEL_BANDS.indexOf(band);
  const recipe = RECIPES.find((r) => r.bandId === band.id && r.slot === item.slot);
  const materials = {};
  if (recipe) {
    // 제작 재료의 절반(내림), 최소 1개는 보장하지 않음 — 1개짜리는 0이 될 수 있다.
    for (const [id, qty] of Object.entries(recipe.materials)) {
      const back = Math.floor(qty / 2);
      if (back > 0) materials[id] = back;
    }
  } else {
    materials[band.primary] = 1 + rarityIndex;
    materials.leather = 1;
  }
  if (rarityIndex >= 2) materials.gem_shard = (materials.gem_shard ?? 0) + rarityIndex - 1;
  if (rarityIndex === 3) materials.essence = (materials.essence ?? 0) + 1 + Math.floor(bandIndex / 3);
  if (Object.keys(materials).length === 0) materials.scrap_iron = 1;
  return succeed({ itemId: item.id, materials });
}

export function dismantle(item, inventory) {
  const invCheck = validateInventory(inventory);
  if (!invCheck.ok) return invCheck;
  const yielded = dismantleYield(item);
  if (!yielded.ok) return yielded;
  const next = cloneInventory(inventory);
  for (const [id, qty] of Object.entries(yielded.materials)) {
    const total = (next.materials[id] ?? 0) + qty;
    if (total > MAX_MATERIAL) return fail('MATERIAL_OVERFLOW', { material: id, max: MAX_MATERIAL });
    next.materials[id] = total;
  }
  return succeed({ inventory: next, materials: { ...yielded.materials }, itemId: item.id });
}
