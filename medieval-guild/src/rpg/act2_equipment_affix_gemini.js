// GEMINI 6번 일감: 2막 장비 어픽스·세트 보너스·분해 가치 계산 순수 모듈.
// 순수 ES module: import 0, 외부 의존성 0, DOM 0, Math.random 0 (Mulberry32 시드 PRNG).
// 오염 입력(undefined/null/던지는 getter/접근자/sparse/순환/프로토타입 키/비유한 수치)은
// Object.getOwnPropertyDescriptor 값만 읽는 스냅샷으로 fail-closed 거부한다.

export const MODULE_ID = 'act2_equipment_affix_gemini';
export const MODULE_VERSION = '1.0.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  kind: 'pure',
  deps: Object.freeze([]),
});

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});

export const RARITY_RULES = Object.freeze({
  common: Object.freeze({ minAffixes: 0, maxAffixes: 1, salvageSilver: 18, salvageMaterial: 'iron_scrap', materialMin: 1, materialMax: 1 }),
  magic: Object.freeze({ minAffixes: 1, maxAffixes: 2, salvageSilver: 45, salvageMaterial: 'salt_dust', materialMin: 1, materialMax: 2 }),
  rare: Object.freeze({ minAffixes: 2, maxAffixes: 3, salvageSilver: 110, salvageMaterial: 'salt_dust', materialMin: 2, materialMax: 4 }),
  epic: Object.freeze({ minAffixes: 3, maxAffixes: 4, salvageSilver: 260, salvageMaterial: 'tide_crystal', materialMin: 2, materialMax: 3 }),
  legendary: Object.freeze({ minAffixes: 4, maxAffixes: 4, salvageSilver: 520, salvageMaterial: 'abyssal_core', materialMin: 1, materialMax: 2 }),
});

export const AFFIX_POOL = Object.freeze([
  Object.freeze({ id: 'atk_flat', stat: 'attack', min: 4, max: 14, tier: 1 }),
  Object.freeze({ id: 'def_flat', stat: 'defense', min: 3, max: 12, tier: 1 }),
  Object.freeze({ id: 'hp_flat', stat: 'maxHp', min: 25, max: 85, tier: 1 }),
  Object.freeze({ id: 'crit_pct', stat: 'critRate', min: 2, max: 8, tier: 2 }),
  Object.freeze({ id: 'crit_dmg', stat: 'critDamage', min: 8, max: 24, tier: 2 }),
  Object.freeze({ id: 'fire_res', stat: 'fireRes', min: 4, max: 14, tier: 1 }),
  Object.freeze({ id: 'cold_res', stat: 'coldRes', min: 4, max: 14, tier: 1 }),
  Object.freeze({ id: 'light_res', stat: 'lightningRes', min: 4, max: 14, tier: 1 }),
  Object.freeze({ id: 'holy_res', stat: 'holyRes', min: 3, max: 11, tier: 2 }),
  Object.freeze({ id: 'dark_res', stat: 'darkRes', min: 3, max: 11, tier: 2 }),
  Object.freeze({ id: 'armor_pen', stat: 'armorPen', min: 2, max: 10, tier: 2 }),
  Object.freeze({ id: 'salt_drop', stat: 'silverFind', min: 3, max: 12, tier: 1 }),
]);

export const EQUIPMENT_SETS = Object.freeze({
  harbor_warden: Object.freeze({
    id: 'harbor_warden',
    nameKo: '항구 파수꾼',
    thresholds: Object.freeze([
      Object.freeze({ count: 2, bonus: Object.freeze({ defense: 18, maxHp: 60 }) }),
      Object.freeze({ count: 4, bonus: Object.freeze({ defense: 40, coldRes: 15, darkRes: 10 }) }),
    ]),
  }),
  salt_reaver: Object.freeze({
    id: 'salt_reaver',
    nameKo: '소금 약탈자',
    thresholds: Object.freeze([
      Object.freeze({ count: 2, bonus: Object.freeze({ attack: 16, critRate: 5 }) }),
      Object.freeze({ count: 4, bonus: Object.freeze({ attack: 34, critDamage: 25, armorPen: 8 }) }),
    ]),
  }),
  tide_cantor: Object.freeze({
    id: 'tide_cantor',
    nameKo: '조수 성가대',
    thresholds: Object.freeze([
      Object.freeze({ count: 2, bonus: Object.freeze({ holyRes: 12, darkRes: 12 }) }),
      Object.freeze({ count: 4, bonus: Object.freeze({ maxHp: 120, holyRes: 20, critRate: 6 }) }),
    ]),
  }),
});

const AFFIX_MAP = new Map(AFFIX_POOL.map((a) => [a.id, a]));
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function safeSnapshot(value, path, errors, seen) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      errors.push(`${path}:non-finite`);
      return undefined;
    }
    return value;
  }
  if (typeof value !== 'object') {
    errors.push(`${path}:unsupported-type`);
    return undefined;
  }
  if (seen.has(value)) {
    errors.push(`${path}:cycle`);
    return undefined;
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (Object.keys(value).length !== value.length) {
        errors.push(`${path}:sparse-or-extra`);
        return undefined;
      }
      const out = [];
      for (let i = 0; i < value.length; i += 1) {
        const desc = Object.getOwnPropertyDescriptor(value, String(i));
        if (!desc || !('value' in desc)) {
          errors.push(`${path}[${i}]:accessor`);
          return undefined;
        }
        const item = safeSnapshot(desc.value, `${path}[${i}]`, errors, seen);
        if (item === undefined && errors.length > 0) return undefined;
        out.push(item);
      }
      return out;
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      errors.push(`${path}:not-plain-object`);
      return undefined;
    }
    const out = Object.create(null);
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) {
        errors.push(`${path}.${key}:forbidden-key`);
        return undefined;
      }
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc || !('value' in desc)) {
        errors.push(`${path}.${key}:accessor`);
        return undefined;
      }
      const item = safeSnapshot(desc.value, `${path}.${key}`, errors, seen);
      if (item === undefined && errors.length > 0) return undefined;
      out[key] = item;
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function readCleanObject(raw, label) {
  if (raw === undefined || raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: `${label}:must-be-plain-object` };
  }
  const errors = [];
  const data = safeSnapshot(raw, label, errors, new WeakSet());
  if (errors.length > 0) return { ok: false, error: errors[0] };
  return { ok: true, data };
}

function validateRarity(rarity) {
  if (typeof rarity !== 'string' || !Object.prototype.hasOwnProperty.call(RARITY_RULES, rarity)) {
    return { ok: false, error: `invalid-rarity:${String(rarity)}` };
  }
  return { ok: true, rule: RARITY_RULES[rarity] };
}

export function rollEquipmentAffixes(rawInput) {
  const snap = readCleanObject(rawInput, 'input');
  if (!snap.ok) return { ok: false, error: snap.error };
  const input = snap.data;

  const r = validateRarity(input.rarity);
  if (!r.ok) return r;
  const itemLevel = input.itemLevel === undefined ? 15 : input.itemLevel;
  if (!Number.isInteger(itemLevel) || itemLevel < 1 || itemLevel > 100) {
    return { ok: false, error: 'input.itemLevel:invalid' };
  }
  const seed = input.seed;
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return { ok: false, error: 'input.seed:invalid' };
  }
  const rule = r.rule;
  const rng = mulberry32(seed);
  const count =
    rule.minAffixes + Math.floor(rng() * (rule.maxAffixes - rule.minAffixes + 1));

  // Fisher-Yates shuffle on copy to guarantee zero duplicate affix IDs/stats.
  const candidates = AFFIX_POOL.map((a) => a);
  for (let i = candidates.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = candidates[i];
    candidates[i] = candidates[j];
    candidates[j] = tmp;
  }

  const levelScale = 1 + Math.max(0, itemLevel - 12) * 0.04;
  const affixes = [];
  const usedStats = new Set();
  for (const def of candidates) {
    if (affixes.length >= count) break;
    if (usedStats.has(def.stat)) continue;
    usedStats.add(def.stat);
    const rawVal = def.min + rng() * (def.max - def.min);
    const scaled = Math.max(1, Math.round(rawVal * levelScale));
    affixes.push(Object.freeze({ id: def.id, stat: def.stat, value: scaled, tier: def.tier }));
  }

  return {
    ok: true,
    rarity: input.rarity,
    itemLevel,
    affixCount: affixes.length,
    affixes: Object.freeze(affixes),
  };
}

export function calculateSetBonuses(rawItems) {
  if (!Array.isArray(rawItems)) {
    return { ok: false, error: 'items:must-be-array' };
  }
  const errors = [];
  const items = safeSnapshot(rawItems, 'items', errors, new WeakSet());
  if (errors.length > 0) return { ok: false, error: errors[0] };
  if (items.length > 20) return { ok: false, error: 'items:exceeds-max-slots' };

  // 장착 유일성 강제(DOT #573 반례): 같은 uid 또는 같은 slot을 중복 장착하면 세트 보너스를 지급하지 않는다.
  // 모든 장착 아이템은 uid 또는 slot 중 하나 이상으로 식별 가능해야 한다.
  const seenUids = new Set();
  const seenSlots = new Set();
  const counts = Object.create(null);
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: `items[${i}]:invalid-item` };
    }
    const hasUid = item.uid !== undefined && item.uid !== null;
    const hasSlot = item.slot !== undefined && item.slot !== null;
    if (!hasUid && !hasSlot) {
      return { ok: false, error: `items[${i}]:missing-uid-or-slot` };
    }
    if (hasUid) {
      if (typeof item.uid !== 'string' || item.uid.trim().length === 0 || item.uid.length > 64) {
        return { ok: false, error: `items[${i}].uid:invalid` };
      }
      if (seenUids.has(item.uid)) {
        return { ok: false, error: `items[${i}].uid:duplicate:${item.uid}` };
      }
      seenUids.add(item.uid);
    }
    if (hasSlot) {
      if (typeof item.slot !== 'string' || item.slot.trim().length === 0 || item.slot.length > 32) {
        return { ok: false, error: `items[${i}].slot:invalid` };
      }
      if (seenSlots.has(item.slot)) {
        return { ok: false, error: `items[${i}].slot:duplicate:${item.slot}` };
      }
      seenSlots.add(item.slot);
    }
    if (item.setId === null || item.setId === undefined) continue;
    if (typeof item.setId !== 'string' || !Object.prototype.hasOwnProperty.call(EQUIPMENT_SETS, item.setId)) {
      return { ok: false, error: `items[${i}].setId:unknown:${String(item.setId)}` };
    }
    counts[item.setId] = (counts[item.setId] || 0) + 1;
  }

  const activeSets = [];
  const totalBonus = {};
  for (const setId of Object.keys(counts).sort()) {
    const def = EQUIPMENT_SETS[setId];
    const count = counts[setId];
    const unlockedThresholds = def.thresholds.filter((t) => count >= t.count);
    if (unlockedThresholds.length === 0) continue;
    const setBonus = {};
    for (const th of unlockedThresholds) {
      for (const stat of Object.keys(th.bonus)) {
        setBonus[stat] = (setBonus[stat] || 0) + th.bonus[stat];
        totalBonus[stat] = (totalBonus[stat] || 0) + th.bonus[stat];
      }
    }
    activeSets.push(
      Object.freeze({
        setId,
        equippedCount: count,
        activeTiers: Object.freeze(unlockedThresholds.map((t) => t.count)),
        bonus: Object.freeze(setBonus),
      })
    );
  }

  return {
    ok: true,
    activeSets: Object.freeze(activeSets),
    totalBonus: Object.freeze(totalBonus),
  };
}

export function calculateSalvageValue(rawItem) {
  const snap = readCleanObject(rawItem, 'item');
  if (!snap.ok) return { ok: false, error: snap.error };
  const item = snap.data;

  const r = validateRarity(item.rarity);
  if (!r.ok) return r;
  const rule = r.rule;

  const itemLevel = item.itemLevel === undefined ? 12 : item.itemLevel;
  if (!Number.isInteger(itemLevel) || itemLevel < 1 || itemLevel > 100) {
    return { ok: false, error: 'item.itemLevel:invalid' };
  }

  const affixes = item.affixes === undefined ? [] : item.affixes;
  if (!Array.isArray(affixes)) {
    return { ok: false, error: 'item.affixes:must-be-array' };
  }
  const seenAffixIds = new Set();
  for (let i = 0; i < affixes.length; i += 1) {
    const af = affixes[i];
    if (af === null || typeof af !== 'object' || Array.isArray(af)) {
      return { ok: false, error: `item.affixes[${i}]:invalid` };
    }
    if (typeof af.id !== 'string' || !AFFIX_MAP.has(af.id)) {
      return { ok: false, error: `item.affixes[${i}].id:unknown` };
    }
    if (seenAffixIds.has(af.id)) {
      return { ok: false, error: `item.affixes[${i}].id:duplicate` };
    }
    seenAffixIds.add(af.id);
    if (!Number.isFinite(af.value) || af.value < 0) {
      return { ok: false, error: `item.affixes[${i}].value:invalid` };
    }
  }

  const enhanceLevel = item.enhanceLevel === undefined ? 0 : item.enhanceLevel;
  if (!Number.isInteger(enhanceLevel) || enhanceLevel < 0 || enhanceLevel > 15) {
    return { ok: false, error: 'item.enhanceLevel:invalid' };
  }

  const levelMult = 1 + Math.max(0, itemLevel - 12) * 0.05;
  const affixBonus = affixes.length * 14;
  const enhanceBonus = enhanceLevel * 22;
  const expectedSilver = Math.round((rule.salvageSilver + affixBonus + enhanceBonus) * levelMult);
  const expectedMaterialCount = (rule.materialMin + rule.materialMax) / 2;

  return {
    ok: true,
    rarity: item.rarity,
    expectedSilver,
    materialId: rule.salvageMaterial,
    materialMin: rule.materialMin,
    materialMax: rule.materialMax,
    expectedMaterialCount,
  };
}
