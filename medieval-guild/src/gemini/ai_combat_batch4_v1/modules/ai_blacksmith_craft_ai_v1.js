export const MODULE_ID = 'ai_blacksmith_craft_ai_v1';
export const VERSION = '1.1.0';

export const HEIRLOOM_FORGE_COSTS = Object.freeze([0, 150, 600, 2000, 5000]);
export const HEIRLOOM_REQUIRED_LEVELS = Object.freeze([1, 12, 24, 36, 45]);
export const MAX_HEIRLOOM_TIER = 4; // 0..4 (5 stages)

// Canonical materials consumed when forging *into* each tier (index = nextTier).
export const HEIRLOOM_FORGE_MATERIALS = Object.freeze([
  Object.freeze({}),
  Object.freeze({ iron_fragment: 8, leather: 4 }),
  Object.freeze({ steel_ingot: 10, blue_gemstone: 3 }),
  Object.freeze({ holy_light_ore: 8, officer_token: 2 }),
  Object.freeze({ undying_ember: 1, relic_fragment: 3 }),
]);

const SALVAGE_TABLE = Object.create(null);
SALVAGE_TABLE.common = Object.freeze({ shards: 1, silver: 5 });
SALVAGE_TABLE.uncommon = Object.freeze({ shards: 3, silver: 15 });
SALVAGE_TABLE.rare = Object.freeze({ shards: 6, silver: 40 });
SALVAGE_TABLE.epic = Object.freeze({ shards: 12, silver: 100 });
SALVAGE_TABLE.legendary = Object.freeze({ shards: 25, silver: 250 });

// Grades that must never be salvaged, whatever isHeirloom claims.
const PROTECTED_GRADES = Object.create(null);
PROTECTED_GRADES.unique = true;
PROTECTED_GRADES.heirloom = true;

function readOwnValue(obj, key) {
  if (obj === null || typeof obj !== 'object') return { ok: false, reason: 'INVALID_OBJECT' };
  let desc;
  try {
    desc = Object.getOwnPropertyDescriptor(obj, key);
  } catch {
    return { ok: false, reason: 'PROXY_TRAP_ERROR' };
  }
  if (!desc) return { ok: true, exists: false, value: undefined };
  if (typeof desc.get === 'function' || typeof desc.set === 'function') {
    return { ok: false, reason: 'ACCESSOR_FORBIDDEN' };
  }
  return { ok: true, exists: true, value: desc.value };
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
  return value;
}

function fail(reason, extra) {
  return deepFreeze(Object.assign({ ok: false, moduleId: MODULE_ID, version: VERSION, verified: false, applied: false, reason }, extra || {}));
}

function isValidId(value) {
  return typeof value === 'string'
    && value.length >= 1 && value.length <= 128
    && value.trim().length >= 1
    && !/[\u0000-\u001f\u007f]/.test(value);
}

// Snapshot a plain materials object through descriptors only: no getters,
// no Proxy traps, no symbol/extra keys. Returns {ok, values} or {ok:false}.
function snapshotMaterials(materials, canonical) {
  if (materials === null || typeof materials !== 'object' || Array.isArray(materials)) {
    return { ok: false, reason: 'MATERIALS_REQUIRED' };
  }
  let keys;
  try {
    keys = Reflect.ownKeys(materials);
  } catch {
    return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
  }
  const values = Object.create(null);
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (typeof key !== 'string' || !Object.prototype.hasOwnProperty.call(canonical, key)) {
      return { ok: false, reason: 'UNKNOWN_MATERIAL' };
    }
    const r = readOwnValue(materials, key);
    if (!r.ok) return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    if (!Number.isSafeInteger(r.value) || r.value < 0) {
      return { ok: false, reason: 'INVALID_MATERIAL_COUNT' };
    }
    values[key] = r.value;
  }
  const requiredKeys = Object.keys(canonical);
  for (let i = 0; i < requiredKeys.length; i += 1) {
    const key = requiredKeys[i];
    if (!Object.prototype.hasOwnProperty.call(values, key) || values[key] < canonical[key]) {
      return { ok: false, reason: 'INSUFFICIENT_MATERIALS', material: key, required: canonical[key], provided: values[key] || 0 };
    }
  }
  return { ok: true, values };
}

export function evaluateSalvage(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return fail('INVALID_INPUT');
  }
  const rRarity = readOwnValue(input, 'rarity');
  const rGrade = readOwnValue(input, 'grade');
  const rProtected = readOwnValue(input, 'isHeirloom');
  const rItemUid = readOwnValue(input, 'itemUid');
  const rOwnerId = readOwnValue(input, 'ownerId');
  if (!rRarity.ok || !rGrade.ok || !rProtected.ok || !rItemUid.ok || !rOwnerId.ok) {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
  // Strict fail-closed: only an explicit boolean false is salvageable.
  // Missing, 'true', 0, null, etc. never fall through to ok.
  if (rProtected.value === true) return fail('HEIRLOOM_CANNOT_BE_SALVAGED');
  if (rProtected.value !== false) return fail('HEIRLOOM_FLAG_MUST_BE_FALSE');
  if (!isValidId(rItemUid.value)) return fail('ITEM_UID_REQUIRED');
  if (!isValidId(rOwnerId.value)) return fail('OWNER_ID_REQUIRED');
  const grade = rGrade.exists ? rGrade.value : rRarity.value;
  if ((typeof rRarity.value === 'string' && PROTECTED_GRADES[rRarity.value] === true)
    || (typeof grade === 'string' && PROTECTED_GRADES[grade] === true)) {
    return fail('PROTECTED_GRADE_CANNOT_BE_SALVAGED');
  }
  if (typeof rRarity.value !== 'string' || !Object.prototype.hasOwnProperty.call(SALVAGE_TABLE, rRarity.value)) {
    return fail('UNKNOWN_RARITY');
  }
  const yieldData = SALVAGE_TABLE[rRarity.value];
  // Plan/preview only: the host must verify item ownership/existence in its
  // ledger and apply the destruction + payout atomically. verified/applied
  // stay false so this result can never be mistaken for a settled salvage.
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    kind: 'SALVAGE_PLAN',
    preview: true,
    verified: false,
    applied: false,
    blacksmithId: 'blacksmith_bran',
    itemUid: rItemUid.value,
    ownerId: rOwnerId.value,
    rarity: rRarity.value,
    shardsReturned: yieldData.shards,
    silverReturned: yieldData.silver,
    plan: {
      action: 'SALVAGE',
      itemUid: rItemUid.value,
      ownerId: rOwnerId.value,
      rarity: rRarity.value,
      shardsReturned: yieldData.shards,
      silverReturned: yieldData.silver,
      verified: false,
      applied: false,
    },
  });
}

export function evaluateHeirloomForge(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return fail('INVALID_INPUT');
  }
  const rTier = readOwnValue(input, 'currentTier');
  const rGold = readOwnValue(input, 'gold');
  const rUid = readOwnValue(input, 'heirloomUid');
  const rOwnerId = readOwnValue(input, 'ownerId');
  const rReceiptId = readOwnValue(input, 'receiptId');
  const rMaterials = readOwnValue(input, 'materials');
  // Level may arrive as heirloomLevel (canonical), level, or weaponLevel;
  // every present alias is descriptor-read and all must agree.
  const levelReads = [
    readOwnValue(input, 'heirloomLevel'),
    readOwnValue(input, 'level'),
    readOwnValue(input, 'weaponLevel'),
  ];
  if (!rTier.ok || !rGold.ok || !rUid.ok || !rOwnerId.ok || !rReceiptId.ok || !rMaterials.ok
    || levelReads.some((r) => !r.ok)) {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
  if (!isValidId(rUid.value)) return fail('HEIRLOOM_UID_REQUIRED');
  if (!isValidId(rOwnerId.value)) return fail('OWNER_ID_REQUIRED');
  if (!isValidId(rReceiptId.value)) return fail('RECEIPT_ID_REQUIRED');
  if (!Number.isSafeInteger(rTier.value) || rTier.value < 0 || rTier.value >= MAX_HEIRLOOM_TIER) {
    return fail(rTier.value === MAX_HEIRLOOM_TIER ? 'ALREADY_MAX_TIER' : 'INVALID_TIER');
  }
  // Safe integer only: 1e30 and friends are integers to Number.isInteger but
  // cannot represent an exact balance or an exact remainder.
  if (!Number.isSafeInteger(rGold.value) || rGold.value < 0) {
    return fail('INVALID_GOLD');
  }
  const presentLevels = levelReads.filter((r) => r.exists).map((r) => r.value);
  if (presentLevels.length === 0) return fail('HEIRLOOM_LEVEL_REQUIRED');
  if (!presentLevels.every((v) => v === presentLevels[0])) return fail('LEVEL_FIELDS_MISMATCH');
  const level = presentLevels[0];
  if (!Number.isSafeInteger(level) || level < 1 || level > 50) return fail('INVALID_LEVEL');

  const nextTier = rTier.value + 1;
  const requiredLevel = HEIRLOOM_REQUIRED_LEVELS[nextTier];
  if (level < requiredLevel) {
    return fail('LEVEL_TOO_LOW_FOR_NEXT_TIER', { nextTier, requiredLevel, currentLevel: level });
  }
  const cost = HEIRLOOM_FORGE_COSTS[nextTier];
  if (rGold.value < cost) {
    return fail('INSUFFICIENT_GOLD', { requiredGold: cost, currentGold: rGold.value });
  }
  const canonical = HEIRLOOM_FORGE_MATERIALS[nextTier];
  if (!rMaterials.exists) return fail('MATERIALS_REQUIRED');
  const snapshot = snapshotMaterials(rMaterials.value, canonical);
  if (!snapshot.ok) {
    const extra = {};
    if (snapshot.material) {
      extra.material = snapshot.material;
      extra.required = snapshot.required;
      extra.provided = snapshot.provided;
    }
    return fail(snapshot.reason, extra);
  }
  const materialsConsumed = {};
  const remainingMaterials = {};
  for (const key of Object.keys(canonical)) {
    materialsConsumed[key] = canonical[key];
    remainingMaterials[key] = snapshot.values[key] - canonical[key];
  }
  const remainingGold = rGold.value - cost;
  // Preview only: the host ledger must re-verify balance/materials/ownership
  // and deduct atomically under receiptId. verified/applied stay false.
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    kind: 'HEIRLOOM_FORGE_PLAN',
    preview: true,
    verified: false,
    applied: false,
    blacksmithId: 'blacksmith_bran',
    guaranteed: true,
    heirloomUid: rUid.value,
    ownerId: rOwnerId.value,
    receiptId: rReceiptId.value,
    previousTier: rTier.value,
    nextTier,
    requiredLevel,
    currentLevel: level,
    costGold: cost,
    remainingGold,
    materialsConsumed,
    remainingMaterials,
    plan: {
      action: 'HEIRLOOM_FORGE',
      heirloomUid: rUid.value,
      ownerId: rOwnerId.value,
      receiptId: rReceiptId.value,
      previousTier: rTier.value,
      nextTier,
      requiredLevel,
      costGold: cost,
      remainingGold,
      materialsConsumed: Object.assign({}, materialsConsumed),
      verified: false,
      applied: false,
    },
  });
}
