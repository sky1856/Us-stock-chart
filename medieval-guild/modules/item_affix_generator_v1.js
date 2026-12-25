// item_affix_generator_v1 — 희귀도 4단 + 결정론 시드 옵션 롤러 + 4직업 착용 제한.
// 순수 로직: 같은 시드·조건이면 항상 같은 결과. 난수/시계/브라우저 전역/I/O 없음.
// 입력 불변·반환 동결·fail-closed { ok:false, reason }.

export const VERSION = 1;

export const RARITIES = deepFreeze([
  { id: 'common', nameKo: '일반', affixCount: 0, multiplierPct: 100 },
  { id: 'fine', nameKo: '고급', affixCount: 1, multiplierPct: 120 },
  { id: 'rare', nameKo: '희귀', affixCount: 2, multiplierPct: 150 },
  { id: 'legendary', nameKo: '전설', affixCount: 3, multiplierPct: 200 },
]);

export const JOBS = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);

// 장비 11슬롯만 옵션 대상. 등불·물약 제외.
export const EQUIPMENT_SLOTS = Object.freeze([
  'helm', 'cloak', 'armor', 'gloves', 'boots',
  'weapon', 'offhand', 'belt', 'amulet', 'ring1', 'ring2',
]);

export const STAT_KEYS = Object.freeze([
  'attack', 'defense', 'hp', 'mp', 'critBp', 'speed',
  'strength', 'dexterity', 'intelligence', 'vitality',
]);

// 무기/보조무기 종류별 직업 제한. classes가 따로 있으면 둘 다 통과해야 한다.
export const WEAPON_TYPE_JOBS = deepFreeze({
  sword: ['warrior', 'rogue'],
  axe: ['warrior'],
  mace: ['warrior'],
  dagger: ['rogue'],
  bow: ['ranger'],
  staff: ['mage'],
  wand: ['mage'],
  shield: ['warrior'],
  orb: ['mage'],
  quiver: ['ranger'],
  buckler: ['rogue', 'ranger'],
});

// 옵션 풀. jobs가 없으면 전 직업 공용. value는 레벨·희귀도로 정수 스케일.
export const AFFIXES = deepFreeze([
  { id: 'sharp', nameKo: '예리한', stat: 'attack', min: 2, max: 5, levelTenths: 6,
    slots: ['weapon', 'gloves', 'amulet', 'ring1', 'ring2'] },
  { id: 'sturdy', nameKo: '견고한', stat: 'defense', min: 2, max: 5, levelTenths: 5,
    slots: ['helm', 'cloak', 'armor', 'gloves', 'boots', 'belt', 'offhand'] },
  { id: 'vital', nameKo: '생명력의', stat: 'hp', min: 8, max: 20, levelTenths: 30,
    slots: [...EQUIPMENT_SLOTS] },
  { id: 'arcane', nameKo: '비전의', stat: 'mp', min: 6, max: 15, levelTenths: 20,
    slots: ['helm', 'cloak', 'armor', 'weapon', 'offhand', 'amulet', 'ring1', 'ring2'] },
  { id: 'deadly', nameKo: '치명적인', stat: 'critBp', min: 50, max: 150, levelTenths: 20,
    slots: ['weapon', 'gloves', 'helm', 'amulet', 'ring1', 'ring2'] },
  { id: 'swift', nameKo: '날렵한', stat: 'speed', min: 1, max: 3, levelTenths: 1,
    slots: ['boots', 'cloak', 'gloves', 'belt'] },
  { id: 'mighty', nameKo: '완력의', stat: 'strength', min: 2, max: 6, levelTenths: 4,
    slots: ['weapon', 'armor', 'gloves', 'belt', 'offhand', 'boots', 'helm'],
    jobs: ['warrior'] },
  { id: 'nimble', nameKo: '민첩한', stat: 'dexterity', min: 2, max: 6, levelTenths: 4,
    slots: ['weapon', 'gloves', 'boots', 'cloak', 'belt', 'ring1', 'ring2'],
    jobs: ['rogue', 'ranger'] },
  { id: 'wise', nameKo: '지혜로운', stat: 'intelligence', min: 2, max: 6, levelTenths: 4,
    slots: ['weapon', 'helm', 'cloak', 'offhand', 'amulet', 'ring1', 'ring2'],
    jobs: ['mage'] },
  { id: 'hardy', nameKo: '강인한', stat: 'vitality', min: 2, max: 6, levelTenths: 4,
    slots: ['armor', 'belt', 'boots', 'helm', 'offhand', 'amulet'] },
]);

const RARITY_BY_ID = new Map(RARITIES.map((r) => [r.id, r]));
const AFFIX_BY_ID = new Map(AFFIXES.map((a) => [a.id, a]));
const JOB_SET = new Set(JOBS);
const SLOT_SET = new Set(EQUIPMENT_SLOTS);
const STAT_SET = new Set(STAT_KEYS);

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

export function getRarity(rarityId) {
  return RARITY_BY_ID.get(rarityId) ?? null;
}

// 시드 정규화: uint32 정수 또는 1~64자 문자열(FNV-1a 해시). 그 외 거부.
export function normalizeSeed(seed) {
  if (Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff) return succeed({ seed: seed >>> 0 });
  if (typeof seed === 'string' && seed.length >= 1 && seed.length <= 64) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return succeed({ seed: hash >>> 0 });
  }
  return fail('INVALID_SEED');
}

// mulberry32: 결정론 PRNG (호출자가 준 시드에서만 진행).
function makeRng(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0);
  };
}

function affixValue(def, roll, level, multiplierPct) {
  const base = def.min + (roll % (def.max - def.min + 1));
  const rawTenths = base * 10 + level * def.levelTenths;
  return Math.max(1, Math.floor((rawTenths * multiplierPct) / 1000));
}

// 옵션 롤: { seed, rarity, slot, level(1~50), job? }
// job을 주면 그 직업이 못 쓰는 직업 전용 옵션은 풀에서 제외한다.
export function rollAffixes(request) {
  if (!isPlainObject(request)) return fail('INVALID_REQUEST');
  for (const key of Object.keys(request)) {
    if (!['seed', 'rarity', 'slot', 'level', 'job'].includes(key)) {
      return fail('INVALID_REQUEST', { unknownKey: key });
    }
  }
  const seedCheck = normalizeSeed(request.seed);
  if (!seedCheck.ok) return seedCheck;
  const rarity = RARITY_BY_ID.get(request.rarity);
  if (!rarity) return fail('INVALID_RARITY', { rarity: request.rarity ?? null });
  if (request.slot === 'lantern') return fail('LANTERN_NOT_EQUIPMENT');
  if (request.slot === 'potion_hp' || request.slot === 'potion_mp') return fail('POTION_NO_AFFIX');
  if (!SLOT_SET.has(request.slot)) return fail('UNKNOWN_SLOT', { slot: request.slot ?? null });
  if (!Number.isInteger(request.level) || request.level < 1 || request.level > 50) {
    return fail('INVALID_LEVEL', { level: request.level ?? null });
  }
  if (request.job !== undefined && !JOB_SET.has(request.job)) return fail('UNKNOWN_JOB', { job: request.job });

  const pool = AFFIXES.filter((def) => def.slots.includes(request.slot)
    && (request.job === undefined || def.jobs === undefined || def.jobs.includes(request.job)));
  if (pool.length < rarity.affixCount) return fail('AFFIX_POOL_TOO_SMALL', { poolSize: pool.length });

  const next = makeRng(seedCheck.seed);
  // 결정론 셔플 후 앞에서 affixCount개 — 중복 옵션 없음.
  const order = pool.map((def) => def.id);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = next() % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  const affixes = [];
  const stats = {};
  for (const affixId of order.slice(0, rarity.affixCount)) {
    const def = AFFIX_BY_ID.get(affixId);
    const value = affixValue(def, next(), request.level, rarity.multiplierPct);
    affixes.push({ id: def.id, nameKo: def.nameKo, stat: def.stat, value });
    stats[def.stat] = (stats[def.stat] ?? 0) + value;
  }
  return succeed({
    seed: seedCheck.seed,
    rarity: rarity.id,
    rarityNameKo: rarity.nameKo,
    slot: request.slot,
    level: request.level,
    job: request.job ?? null,
    affixes,
    stats,
  });
}

// 착용 제한 검증: item { slot, level?, classes?, weaponType? }, job, level?
export function canEquip(item, job, level) {
  if (!isPlainObject(item)) return fail('INVALID_ITEM');
  for (const key of Object.keys(item)) {
    if (!['id', 'slot', 'level', 'classes', 'weaponType', 'rarity', 'isHeirloom', 'name', 'stats'].includes(key)) {
      return fail('INVALID_ITEM', { unknownKey: key });
    }
  }
  if (item.slot === 'lantern') return fail('LANTERN_NOT_EQUIPMENT');
  const slotOk = SLOT_SET.has(item.slot) || item.slot === 'ring';
  if (!slotOk) return fail('UNKNOWN_SLOT', { slot: item.slot ?? null });
  if (!JOB_SET.has(job)) return fail('UNKNOWN_JOB', { job: job ?? null });
  if (item.rarity !== undefined && !RARITY_BY_ID.has(item.rarity)) return fail('INVALID_RARITY');
  if (item.level !== undefined && (!Number.isInteger(item.level) || item.level < 1 || item.level > 50)) {
    return fail('INVALID_ITEM_LEVEL');
  }
  if (item.classes !== undefined) {
    if (!Array.isArray(item.classes) || item.classes.length === 0) return fail('INVALID_CLASSES');
    const seen = new Set();
    for (const entry of item.classes) {
      if (!JOB_SET.has(entry) || seen.has(entry)) return fail('INVALID_CLASSES');
      seen.add(entry);
    }
    if (!item.classes.includes(job)) return fail('CLASS_RESTRICTED', { job, classes: [...item.classes] });
  }
  if (item.weaponType !== undefined) {
    const allowed = WEAPON_TYPE_JOBS[item.weaponType];
    if (!allowed) return fail('UNKNOWN_WEAPON_TYPE', { weaponType: item.weaponType });
    if (item.slot !== 'weapon' && item.slot !== 'offhand') {
      return fail('WEAPON_TYPE_SLOT_MISMATCH', { slot: item.slot, weaponType: item.weaponType });
    }
    if (!allowed.includes(job)) return fail('CLASS_RESTRICTED', { job, weaponType: item.weaponType, classes: [...allowed] });
  }
  if (level !== undefined) {
    if (!Number.isInteger(level) || level < 1 || level > 50) return fail('INVALID_LEVEL');
    if (item.level !== undefined && item.level > level) {
      return fail('LEVEL_TOO_LOW', { required: item.level, level });
    }
  }
  return succeed({ job, slot: item.slot });
}

// 옵션 목록 → 스탯 합산. 알 수 없는 옵션/음수/중복은 거부.
export function aggregateAffixStats(affixes) {
  if (!Array.isArray(affixes) || affixes.length > 3) return fail('INVALID_AFFIXES');
  const seen = new Set();
  const stats = {};
  for (const affix of affixes) {
    if (!isPlainObject(affix)) return fail('INVALID_AFFIXES');
    const def = AFFIX_BY_ID.get(affix.id);
    if (!def) return fail('UNKNOWN_AFFIX', { affixId: affix.id ?? null });
    if (seen.has(def.id)) return fail('DUPLICATE_AFFIX', { affixId: def.id });
    seen.add(def.id);
    if (affix.stat !== def.stat || !STAT_SET.has(affix.stat)) return fail('AFFIX_STAT_MISMATCH', { affixId: def.id });
    if (!Number.isInteger(affix.value) || affix.value < 1 || affix.value > 10000) {
      return fail('INVALID_AFFIX_VALUE', { affixId: def.id });
    }
    stats[def.stat] = (stats[def.stat] ?? 0) + affix.value;
  }
  return succeed({ stats, affixCount: affixes.length });
}

export function affixPoolFor(slot, job) {
  if (!SLOT_SET.has(slot)) return fail('UNKNOWN_SLOT', { slot: slot ?? null });
  if (job !== undefined && !JOB_SET.has(job)) return fail('UNKNOWN_JOB', { job });
  const pool = AFFIXES
    .filter((def) => def.slots.includes(slot)
      && (job === undefined || def.jobs === undefined || def.jobs.includes(job)))
    .map((def) => def.id);
  return succeed({ slot, job: job ?? null, pool });
}
