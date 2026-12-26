// craft_forge_recipes_v1 — 대장간 제작/분해 레시피, Lv1→50 구간별 장비.
// DOT 8063350493 보완: 제작/분해 instanceId는 인벤토리 원장(itemIds/
// consumedInstanceIds)으로 1회만 소비, 제작품에 job/weaponType/affixes 정본 부여,
// constructor 방어, mutable 입력 동결 금지(clone 후 freeze).
// 순수 로직·fail-closed. 호스트는 반환 인벤토리/영수증을 정본으로 저장해야 한다
// (옛 스냅샷 재사용 차단은 호스트 원장 몫). 난수/시계/I/O 없음.
// 반례2: 비plain/순환 입력 동결·throw 금지, 소켓 projection 위조/amount/classes 불일치 분해 거부.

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
  'helm', 'cloak', 'armor', 'pants', 'gloves', 'boots',
  'weapon', 'offhand', 'belt', 'amulet', 'ring1', 'ring2',
]);
export const POTION_SLOTS = Object.freeze(['potion_hp', 'potion_mp']);
// #749/#790 단일 공유 장비 스펙(본편 12+2, 초기 상의·바지·신발).
export const SHARED_EQUIP_SPEC = deepFreeze({ equipmentSlots: [...EQUIPMENT_SLOTS], potionSlots: [...POTION_SLOTS], equipmentCount: 12, potionCount: 2, initialGrantSlots: ['armor', 'pants', 'boots'], initialGrantItemIds: ['cloth_tunic', 'cloth_pants', 'cloth_shoes'] });

export const JOBS = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
export const STAT_KEYS = Object.freeze(['attack', 'defense', 'hp', 'mp', 'critBp', 'speed', 'strength', 'dexterity', 'intelligence', 'vitality']);
export const RARITY_AFFIX_COUNT = deepFreeze({ common: 0, fine: 1, rare: 2, legendary: 3 });
export const RARITY_MULTIPLIER_PCT = deepFreeze({ common: 100, fine: 120, rare: 150, legendary: 200 });
export const WEAPON_TYPE_DEFS = deepFreeze({
  sword: { slot: 'weapon', jobs: ['warrior', 'rogue'] },
  axe: { slot: 'weapon', jobs: ['warrior'] },
  mace: { slot: 'weapon', jobs: ['warrior'] },
  dagger: { slot: 'weapon', jobs: ['rogue'] },
  bow: { slot: 'weapon', jobs: ['ranger'] },
  staff: { slot: 'weapon', jobs: ['mage'] },
  wand: { slot: 'weapon', jobs: ['mage'] },
  shield: { slot: 'offhand', jobs: ['warrior'] },
  orb: { slot: 'offhand', jobs: ['mage'] },
  quiver: { slot: 'offhand', jobs: ['ranger'] },
  buckler: { slot: 'offhand', jobs: ['rogue', 'ranger'] },
});
export const STAT_CAPS_LV50 = deepFreeze({ attack: 160, defense: 160, hp: 1200, mp: 900, critBp: 3500, speed: 80, strength: 140, dexterity: 140, intelligence: 140, vitality: 140 });
// 3D 소켓 anchor 정본(equipped_state SLOT_SOCKETS와 동일, 교차 QA로 고정).
export const SLOT_SOCKETS = deepFreeze({
  helm: 'socket_head', cloak: 'socket_back', armor: 'socket_torso', pants: 'socket_legs', gloves: 'socket_hands',
  boots: 'socket_feet', weapon: 'socket_hand_r', offhand: 'socket_hand_l', belt: 'socket_waist',
  amulet: 'socket_neck', ring1: 'socket_finger_r', ring2: 'socket_finger_l',
  potion_hp: 'socket_belt_hp', potion_mp: 'socket_belt_mp',
});
function socketMatches(item) {
  if (item.socket === undefined) return true;
  const slots = item.slot === 'ring' ? ['ring1', 'ring2'] : [item.slot];
  return slots.some((slot) => {
    const s = item.socket;
    return isPlainObject(s) && Object.keys(s).length === 4
      && s.slot === slot && s.anchor === SLOT_SOCKETS[slot]
      && s.itemId === item.id && s.weaponType === (item.weaponType ?? null);
  });
}

export const AFFIX_DEFS = deepFreeze([
  { id: 'sharp', nameKo: '예리한', stat: 'attack', min: 2, max: 5, levelTenths: 6, slots: ['weapon', 'gloves', 'amulet', 'ring1', 'ring2'] },
  { id: 'sturdy', nameKo: '견고한', stat: 'defense', min: 2, max: 5, levelTenths: 5, slots: ['helm', 'cloak', 'armor', 'pants', 'gloves', 'boots', 'belt', 'offhand'] },
  { id: 'vital', nameKo: '생명력의', stat: 'hp', min: 8, max: 20, levelTenths: 30, slots: [...EQUIPMENT_SLOTS] },
  { id: 'arcane', nameKo: '비전의', stat: 'mp', min: 6, max: 15, levelTenths: 20, slots: ['helm', 'cloak', 'armor', 'pants', 'weapon', 'offhand', 'amulet', 'ring1', 'ring2'] },
  { id: 'deadly', nameKo: '치명적인', stat: 'critBp', min: 50, max: 150, levelTenths: 20, slots: ['weapon', 'gloves', 'helm', 'amulet', 'ring1', 'ring2'] },
  { id: 'swift', nameKo: '날렵한', stat: 'speed', min: 1, max: 3, levelTenths: 1, slots: ['boots', 'cloak', 'gloves', 'belt'] },
  { id: 'mighty', nameKo: '완력의', stat: 'strength', min: 2, max: 6, levelTenths: 4, slots: ['weapon', 'armor', 'pants', 'gloves', 'belt', 'offhand', 'boots', 'helm'], jobs: ['warrior'] },
  { id: 'nimble', nameKo: '민첩한', stat: 'dexterity', min: 2, max: 6, levelTenths: 4, slots: ['weapon', 'gloves', 'boots', 'pants', 'cloak', 'belt', 'ring1', 'ring2'], jobs: ['rogue', 'ranger'] },
  { id: 'wise', nameKo: '지혜로운', stat: 'intelligence', min: 2, max: 6, levelTenths: 4, slots: ['weapon', 'helm', 'cloak', 'offhand', 'amulet', 'ring1', 'ring2'], jobs: ['mage'] },
  { id: 'hardy', nameKo: '강인한', stat: 'vitality', min: 2, max: 6, levelTenths: 4, slots: ['armor', 'pants', 'belt', 'boots', 'helm', 'offhand', 'amulet'] },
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
const JOB_SET = new Set(JOBS);
const STAT_SET = new Set(STAT_KEYS);
const WEAPON_TYPE_MAP = new Map(Object.entries(WEAPON_TYPE_DEFS));
const AFFIX_MAP = new Map(AFFIX_DEFS.map((a) => [a.id, a]));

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

// plain data만 깊게 clone한다. 비plain 객체(Date/Map/클래스 인스턴스 등)는
// 원본 참조를 반환하면 deepFreeze가 외부 mutable 입력을 동결하므로 null로
// 치환하고, 순환 참조는 null로 끊는다(fail-closed, throw 금지).
function cloneData(v, seen = new WeakMap()) {
  if (Array.isArray(v) || isPlainObject(v)) {
    if (seen.has(v)) return null;
    seen.set(v, true);
    const out = Array.isArray(v) ? [] : {};
    for (const k of Object.keys(v)) {
      // '__proto__' 키가 prototype을 바꾸지 않도록 defineProperty로 기록
      Object.defineProperty(out, k, { value: cloneData(v[k], seen), enumerable: true, writable: true, configurable: true });
    }
    seen.delete(v);
    return out;
  }
  if (v === null || v === undefined || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v;
  return null; // bigint/symbol/function/비plain 객체: 원본 참조·동결 금지
}
function fail(reason, details) {
  const result = { ok: false, reason };
  if (details !== undefined) result.details = cloneData(details);
  return deepFreeze(result);
}
function succeed(fields) { return deepFreeze(cloneData({ ok: true, ...fields })); }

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


// 인벤토리 원장: { ownerId?, gold, materials, itemIds?, consumedInstanceIds? }
// itemIds=보유 인스턴스, consumed=제작/분해로 이미 소비된 id. 서로 겹칠 수 없다.
export function validateInventory(inventory) {
  if (!isPlainObject(inventory)) return fail('INVALID_INVENTORY');
  for (const k of Object.keys(inventory)) {
    if (!['ownerId', 'gold', 'materials', 'itemIds', 'consumedInstanceIds'].includes(k)) return fail('INVALID_INVENTORY', { unknownKey: k });
  }
  if (!('gold' in inventory) || !('materials' in inventory)) return fail('INVALID_INVENTORY');
  if (inventory.ownerId !== undefined && (typeof inventory.ownerId !== 'string' || !ID_PATTERN.test(inventory.ownerId))) return fail('INVALID_OWNER_ID');
  if (!Number.isInteger(inventory.gold) || inventory.gold < 0 || inventory.gold > MAX_GOLD) return fail('INVALID_GOLD', { gold: inventory.gold ?? null });
  if (!isPlainObject(inventory.materials)) return fail('INVALID_MATERIALS');
  for (const [id, qty] of Object.entries(inventory.materials)) {
    if (!MATERIAL_SET.has(id)) return fail('UNKNOWN_MATERIAL', { material: id });
    if (!Number.isInteger(qty) || qty < 0 || qty > MAX_MATERIAL) return fail('INVALID_MATERIAL_QTY', { material: id, qty });
  }
  const seen = new Set();
  for (const field of ['itemIds', 'consumedInstanceIds']) {
    const list = inventory[field];
    if (list === undefined) continue;
    if (!Array.isArray(list) || list.length > 10000) return fail('INVALID_INSTANCE_LEDGER', { field });
    for (const id of list) {
      if (typeof id !== 'string' || !ID_PATTERN.test(id)) return fail('INVALID_INSTANCE_LEDGER', { field, instanceId: id ?? null });
      if (seen.has(id)) return fail('DUPLICATE_INSTANCE_ID', { instanceId: id });
      seen.add(id);
    }
  }
  return succeed({ ownerId: inventory.ownerId ?? null, itemCount: (inventory.itemIds ?? []).length });
}
function cloneInventory(inventory, ownerId) {
  return {
    ownerId: ownerId ?? inventory.ownerId ?? null,
    gold: inventory.gold,
    materials: { ...inventory.materials },
    itemIds: [...(inventory.itemIds ?? [])],
    consumedInstanceIds: [...(inventory.consumedInstanceIds ?? [])],
  };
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
  if (inventory.gold < recipe.goldCost) return fail('INSUFFICIENT_GOLD', { required: recipe.goldCost, gold: inventory.gold });
  return succeed({ recipeId: recipe.id, goldCost: recipe.goldCost, materials: { ...recipe.materials } });
}
function validateCraftAffixes(affixes, recipe, job) {
  if (affixes === undefined) return succeed({ affixes: [], stats: {} });
  if (!Array.isArray(affixes)) return fail('INVALID_AFFIXES');
  if (affixes.length > 3) return fail('INVALID_AFFIXES');
  const seen = new Set(); const stats = {};
  for (const a of affixes) {
    if (!isPlainObject(a)) return fail('INVALID_AFFIXES');
    for (const k of Object.keys(a)) if (!['id', 'nameKo', 'stat', 'value'].includes(k)) return fail('INVALID_AFFIXES', { unknownKey: k });
    const def = AFFIX_MAP.get(a.id);
    if (!def) return fail('UNKNOWN_AFFIX', { affixId: a.id ?? null });
    if (seen.has(def.id)) return fail('DUPLICATE_AFFIX', { affixId: def.id });
    seen.add(def.id);
    if (a.stat !== def.stat || a.nameKo !== def.nameKo) return fail('AFFIX_STAT_MISMATCH', { affixId: def.id });
    if (!def.slots.includes(recipe.slot)) return fail('AFFIX_SLOT_MISMATCH', { affixId: def.id, slot: recipe.slot });
    if (def.jobs && !def.jobs.includes(job)) return fail('AFFIX_JOB_MISMATCH', { affixId: def.id, job });
    const mult = RARITY_MULTIPLIER_PCT[recipe.rarity];
    const lo = Math.max(1, Math.floor(((def.min * 10 + recipe.requiredLevel * def.levelTenths) * mult) / 1000));
    const hi = Math.max(1, Math.floor(((def.max * 10 + recipe.requiredLevel * def.levelTenths) * mult) / 1000));
    if (!Number.isInteger(a.value) || a.value < lo || a.value > hi) return fail('INVALID_AFFIX_VALUE', { affixId: def.id, value: a.value ?? null, min: lo, max: hi });
    stats[def.stat] = (stats[def.stat] ?? 0) + a.value;
  }
  if (affixes.length > RARITY_AFFIX_COUNT[recipe.rarity]) return fail('AFFIX_COUNT_EXCEEDS_RARITY', { max: RARITY_AFFIX_COUNT[recipe.rarity] });
  return succeed({ affixes: affixes.map((a) => ({ ...a })), stats });
}

// 제작: { recipeId, level, inventory, instanceId, ownerId, job, weaponType?, affixes? }
// instanceId는 원장에 없을 때만 1회 사용되고, 반환 인벤토리 itemIds에 기록된다.
export function craft(request) {
  if (!isPlainObject(request)) return fail('INVALID_REQUEST');
  for (const k of Object.keys(request)) {
    if (!['recipeId', 'level', 'inventory', 'instanceId', 'ownerId', 'job', 'weaponType', 'affixes'].includes(k)) return fail('INVALID_REQUEST', { unknownKey: k });
  }
  if (typeof request.instanceId !== 'string' || !ID_PATTERN.test(request.instanceId)) return fail('INVALID_INSTANCE_ID');
  if (typeof request.ownerId !== 'string' || !ID_PATTERN.test(request.ownerId)) return fail('OWNER_REQUIRED');
  if (!JOB_SET.has(request.job)) return fail('UNKNOWN_JOB', { job: request.job ?? null });
  const check = canCraft(request.recipeId, request.level, request.inventory);
  if (!check.ok) return check;
  const recipe = RECIPE_BY_ID.get(request.recipeId);
  if (request.inventory.ownerId !== undefined && request.inventory.ownerId !== null && request.inventory.ownerId !== request.ownerId) {
    return fail('OWNER_MISMATCH', { ownerId: request.ownerId });
  }
  const owned = request.inventory.itemIds ?? [];
  const consumed = request.inventory.consumedInstanceIds ?? [];
  if (owned.includes(request.instanceId) || consumed.includes(request.instanceId)) {
    return fail('DUPLICATE_INSTANCE_ID', { instanceId: request.instanceId });
  }
  let weaponType = null;
  if (recipe.slot === 'weapon' || recipe.slot === 'offhand') {
    const def = WEAPON_TYPE_MAP.get(request.weaponType); // 'constructor' 방어
    if (!def) return fail('UNKNOWN_WEAPON_TYPE', { weaponType: request.weaponType ?? null });
    if (def.slot !== recipe.slot) return fail('WEAPON_TYPE_SLOT_MISMATCH', { slot: recipe.slot, weaponType: request.weaponType, requiredSlot: def.slot });
    if (!def.jobs.includes(request.job)) return fail('CLASS_RESTRICTED', { job: request.job, weaponType: request.weaponType, classes: [...def.jobs] });
    weaponType = request.weaponType;
  } else if (request.weaponType !== undefined && request.weaponType !== null) {
    return fail('WEAPON_TYPE_SLOT_MISMATCH', { slot: recipe.slot, weaponType: request.weaponType });
  }
  const affixCheck = validateCraftAffixes(request.affixes, recipe, request.job);
  if (!affixCheck.ok) return affixCheck;
  const inventory = cloneInventory(request.inventory, request.ownerId);
  for (const [id, qty] of Object.entries(recipe.materials)) inventory.materials[id] -= qty;
  inventory.gold -= recipe.goldCost;
  inventory.itemIds.push(request.instanceId);
  const stats = { ...recipe.resultStats };
  for (const [k, v] of Object.entries(affixCheck.stats)) stats[k] = (stats[k] ?? 0) + v;
  for (const [k, v] of Object.entries(stats)) {
    const cap = Math.ceil((STAT_CAPS_LV50[k] * recipe.requiredLevel) / 50);
    if (v > cap) return fail('STAT_OUT_OF_RANGE', { stat: k, value: v, max: cap });
  }
  const item = {
    id: request.instanceId, slot: recipe.slot, name: recipe.nameKo, rarity: recipe.rarity,
    level: recipe.requiredLevel, isHeirloom: false, classes: [request.job],
    weaponType, stats, affixes: affixCheck.affixes,
  };
  return succeed({
    item, inventory, recipeId: recipe.id, goldSpent: recipe.goldCost,
    receipt: { kind: 'craft', instanceId: request.instanceId, recipeId: recipe.id, ownerId: request.ownerId, job: request.job },
  });
}

function validateDismantleItem(item) {
  if (!isPlainObject(item)) return fail('INVALID_ITEM');
  for (const k of Object.keys(item)) {
    if (!['id', 'slot', 'name', 'rarity', 'level', 'isHeirloom', 'classes', 'weaponType', 'stats', 'affixes', 'amount', 'socket'].includes(k)) return fail('INVALID_ITEM', { unknownKey: k });
  }
  if (typeof item.id !== 'string' || !ID_PATTERN.test(item.id)) return fail('INVALID_ITEM_ID');
  if (item.isHeirloom !== undefined && typeof item.isHeirloom !== 'boolean') return fail('INVALID_HEIRLOOM_FLAG');
  if (item.isHeirloom === true) return fail('HEIRLOOM_PROTECTED', { itemId: item.id, action: 'dismantle' });
  if (item.name !== undefined && item.name !== null && (typeof item.name !== 'string' || item.name.length < 1 || item.name.length > 40)) return fail('INVALID_ITEM_NAME');
  if (item.slot === 'lantern') return fail('LANTERN_NOT_EQUIPMENT');
  if (item.slot === 'potion_hp' || item.slot === 'potion_mp') return fail('NOT_DISMANTLABLE', { itemId: item.id });
  if (!SLOT_SET.has(item.slot) && item.slot !== 'ring') return fail('UNKNOWN_SLOT', { slot: item.slot ?? null });
  if (item.amount != null) return fail('INVALID_AMOUNT');
  if (!RARITY_SET.has(item.rarity)) return fail('INVALID_RARITY', { rarity: item.rarity ?? null });
  const band = bandForLevel(item.level);
  if (!band) return fail('INVALID_ITEM_LEVEL', { level: item.level ?? null });
  if (item.classes != null) {
    if (!Array.isArray(item.classes) || item.classes.length === 0) return fail('INVALID_CLASSES');
    const seen = new Set();
    for (const j of item.classes) { if (!JOB_SET.has(j) || seen.has(j)) return fail('INVALID_CLASSES'); seen.add(j); }
  }
  if (item.weaponType != null) {
    const def = WEAPON_TYPE_MAP.get(item.weaponType);
    if (!def) return fail('UNKNOWN_WEAPON_TYPE', { weaponType: item.weaponType });
    if (def.slot !== item.slot) return fail('WEAPON_TYPE_SLOT_MISMATCH', { slot: item.slot, weaponType: item.weaponType, requiredSlot: def.slot });
    if (item.classes && !item.classes.every((j) => def.jobs.includes(j))) return fail('WEAPON_TYPE_CLASS_MISMATCH', { weaponType: item.weaponType });
  } else if (item.slot === 'weapon' || item.slot === 'offhand') return fail('WEAPON_TYPE_REQUIRED', { slot: item.slot });
  if (!socketMatches(item)) return fail('SOCKET_PROJECTION_MISMATCH', { itemId: item.id });
  if (item.stats !== undefined && !isPlainObject(item.stats)) return fail('INVALID_STATS');
  for (const [k, v] of Object.entries(item.stats ?? {})) {
    if (!STAT_SET.has(k)) return fail('INVALID_STATS', { unknownStat: k });
    const cap = Math.ceil((STAT_CAPS_LV50[k] * item.level) / 50);
    if (!Number.isInteger(v) || v < -100 || v > cap) return fail('STAT_OUT_OF_RANGE', { stat: k, value: v, max: cap });
  }
  if (item.affixes !== undefined) {
    const recipeLike = { rarity: item.rarity, requiredLevel: item.level, slot: item.slot === 'ring' ? 'ring1' : item.slot };
    const job = item.classes?.[0] ?? 'warrior';
    // 직업 전용 옵션은 classes 중 하나라도 허용하면 통과하도록 job별로 시도
    const jobsToTry = item.classes ?? [...JOBS];
    let okAffix = null;
    for (const j of jobsToTry) { const r = validateCraftAffixes(item.affixes, recipeLike, j); if (r.ok) { okAffix = r; break; } }
    if (!okAffix) return validateCraftAffixes(item.affixes, recipeLike, job);
  }
  return succeed({ bandId: band.id });
}

// 분해 산출 미리보기(소비 없음). 실제 분해는 dismantle()만 원장을 소비한다.
export function dismantleYield(item) {
  const checked = validateDismantleItem(item);
  if (!checked.ok) return checked;
  const band = bandForLevel(item.level);
  const rarityIndex = RARITIES.indexOf(item.rarity);
  const bandIndex = LEVEL_BANDS.indexOf(band);
  const recipe = RECIPES.find((r) => r.bandId === band.id && r.slot === item.slot);
  const materials = {};
  if (recipe) {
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
  return succeed({ itemId: item.id, materials, previewOnly: true });
}

// 실제 분해: ownerId 필수 + itemIds 보유 확인 후 1회 소비(consumed로 이동).
export function dismantle(item, inventory, options) {
  if (!isPlainObject(options) || typeof options.ownerId !== 'string' || !ID_PATTERN.test(options.ownerId)) return fail('OWNER_REQUIRED');
  for (const k of Object.keys(options)) if (k !== 'ownerId') return fail('INVALID_OPTIONS', { unknownKey: k });
  const invCheck = validateInventory(inventory);
  if (!invCheck.ok) return invCheck;
  if (inventory.ownerId !== undefined && inventory.ownerId !== null && inventory.ownerId !== options.ownerId) return fail('OWNER_MISMATCH', { ownerId: options.ownerId });
  const yielded = dismantleYield(item);
  if (!yielded.ok) return yielded;
  const owned = inventory.itemIds ?? [];
  const consumed = inventory.consumedInstanceIds ?? [];
  if (consumed.includes(item.id)) return fail('INSTANCE_ALREADY_CONSUMED', { instanceId: item.id });
  if (!owned.includes(item.id)) return fail('INSTANCE_NOT_OWNED', { instanceId: item.id });
  const next = cloneInventory(inventory, options.ownerId);
  for (const [id, qty] of Object.entries(yielded.materials)) {
    const total = (next.materials[id] ?? 0) + qty;
    if (total > MAX_MATERIAL) return fail('MATERIAL_OVERFLOW', { material: id, max: MAX_MATERIAL });
    next.materials[id] = total;
  }
  next.itemIds = next.itemIds.filter((id) => id !== item.id);
  next.consumedInstanceIds.push(item.id);
  return succeed({
    inventory: next, materials: { ...yielded.materials }, itemId: item.id,
    receipt: { kind: 'dismantle', instanceId: item.id, ownerId: options.ownerId },
  });
}
