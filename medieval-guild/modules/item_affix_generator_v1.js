// item_affix_generator_v1 — 희귀도 4단 + 결정론 시드 옵션 롤러 + 4직업 착용 제한.
// DOT 8063350493 보완: constructor 등 상속 키 방어(Map 조회), shield→weapon 차단,
// canEquip 정본 item+job+level 필수, aggregate는 level/rarity/slot 문맥으로
// 생성 가능한 값 범위만 허용(sharp attack=10000 차단), 중복 옵션 차단.
// 순수 로직·입력 불변(동결 금지)·반환 clone 동결·fail-closed.
// 반례2: 비plain/순환 입력 동결·throw 금지, 소켓 projection 위조 거부(SLOT_SOCKETS 정본 공유).

export const VERSION = 1;
export const RARITIES = deepFreeze([
  { id: 'common', nameKo: '일반', affixCount: 0, multiplierPct: 100 },
  { id: 'fine', nameKo: '고급', affixCount: 1, multiplierPct: 120 },
  { id: 'rare', nameKo: '희귀', affixCount: 2, multiplierPct: 150 },
  { id: 'legendary', nameKo: '전설', affixCount: 3, multiplierPct: 200 },
]);
export const JOBS = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
export const EQUIPMENT_SLOTS = Object.freeze(['helm', 'cloak', 'armor', 'pants', 'gloves', 'boots', 'weapon', 'offhand', 'belt', 'amulet', 'ring1', 'ring2']);
export const POTION_SLOTS = Object.freeze(['potion_hp', 'potion_mp']);
// #749/#790 단일 공유 장비 스펙(본편 12+2, 초기 상의·바지·신발).
export const SHARED_EQUIP_SPEC = deepFreeze({ equipmentSlots: [...EQUIPMENT_SLOTS], potionSlots: [...POTION_SLOTS], equipmentCount: 12, potionCount: 2, initialGrantSlots: ['armor', 'pants', 'boots'], initialGrantItemIds: ['cloth_tunic', 'cloth_pants', 'cloth_shoes'] });
export const STAT_KEYS = Object.freeze(['attack', 'defense', 'hp', 'mp', 'critBp', 'speed', 'strength', 'dexterity', 'intelligence', 'vitality']);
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

export const AFFIXES = deepFreeze([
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

export const WEAPON_TYPE_JOBS = deepFreeze(Object.fromEntries(Object.entries(WEAPON_TYPE_DEFS).map(([k, v]) => [k, [...v.jobs]])));

const RARITY_BY_ID = new Map(RARITIES.map((r) => [r.id, r]));
const AFFIX_BY_ID = new Map(AFFIXES.map((a) => [a.id, a]));
const WEAPON_TYPE_MAP = new Map(Object.entries(WEAPON_TYPE_DEFS));
const JOB_SET = new Set(JOBS);
const SLOT_SET = new Set(EQUIPMENT_SLOTS);
const STAT_SET = new Set(STAT_KEYS);
const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

function deepFreeze(v) {
  if (v !== null && typeof v === 'object' && !Object.isFrozen(v)) {
    for (const k of Object.keys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
}
function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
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
  const r = { ok: false, reason };
  if (details !== undefined) r.details = cloneData(details);
  return deepFreeze(r);
}
function succeed(fields) { return deepFreeze(cloneData({ ok: true, ...fields })); }

export function getRarity(rarityId) { return RARITY_BY_ID.get(rarityId) ?? null; }
export function maxStatFor(stat, level) {
  if (!STAT_SET.has(stat) || !Number.isInteger(level) || level < 1 || level > 50) return null;
  return Math.ceil((STAT_CAPS_LV50[stat] * level) / 50);
}
export function affixValueRange(affixId, level, rarity) {
  const def = AFFIX_BY_ID.get(affixId);
  const r = RARITY_BY_ID.get(rarity);
  if (!def || !r || !Number.isInteger(level) || level < 1 || level > 50) return null;
  return deepFreeze({
    min: Math.max(1, Math.floor(((def.min * 10 + level * def.levelTenths) * r.multiplierPct) / 1000)),
    max: Math.max(1, Math.floor(((def.max * 10 + level * def.levelTenths) * r.multiplierPct) / 1000)),
  });
}
export function normalizeSeed(seed) {
  if (Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff) return succeed({ seed: seed >>> 0 });
  if (typeof seed === 'string' && seed.length >= 1 && seed.length <= 64) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < seed.length; i += 1) { hash ^= seed.charCodeAt(i); hash = Math.imul(hash, 0x01000193) >>> 0; }
    return succeed({ seed: hash >>> 0 });
  }
  return fail('INVALID_SEED');
}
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
  return Math.max(1, Math.floor(((base * 10 + level * def.levelTenths) * multiplierPct) / 1000));
}
export function rollAffixes(request) {
  if (!isPlainObject(request)) return fail('INVALID_REQUEST');
  for (const k of Object.keys(request)) if (!['seed', 'rarity', 'slot', 'level', 'job'].includes(k)) return fail('INVALID_REQUEST', { unknownKey: k });
  const seedCheck = normalizeSeed(request.seed);
  if (!seedCheck.ok) return seedCheck;
  const rarity = RARITY_BY_ID.get(request.rarity);
  if (!rarity) return fail('INVALID_RARITY', { rarity: request.rarity ?? null });
  if (request.slot === 'lantern') return fail('LANTERN_NOT_EQUIPMENT');
  if (request.slot === 'potion_hp' || request.slot === 'potion_mp') return fail('POTION_NO_AFFIX');
  if (!SLOT_SET.has(request.slot)) return fail('UNKNOWN_SLOT', { slot: request.slot ?? null });
  if (!Number.isInteger(request.level) || request.level < 1 || request.level > 50) return fail('INVALID_LEVEL', { level: request.level ?? null });
  if (request.job !== undefined && !JOB_SET.has(request.job)) return fail('UNKNOWN_JOB', { job: request.job });
  const pool = AFFIXES.filter((d) => d.slots.includes(request.slot)
    && (request.job === undefined || d.jobs === undefined || d.jobs.includes(request.job)));
  if (pool.length < rarity.affixCount) return fail('AFFIX_POOL_TOO_SMALL', { poolSize: pool.length });
  const next = makeRng(seedCheck.seed);
  const order = pool.map((d) => d.id);
  for (let i = order.length - 1; i > 0; i -= 1) { const j = next() % (i + 1); [order[i], order[j]] = [order[j], order[i]]; }
  const affixes = []; const stats = {};
  for (const id of order.slice(0, rarity.affixCount)) {
    const def = AFFIX_BY_ID.get(id);
    const value = affixValue(def, next(), request.level, rarity.multiplierPct);
    affixes.push({ id: def.id, nameKo: def.nameKo, stat: def.stat, value });
    stats[def.stat] = (stats[def.stat] ?? 0) + value;
  }
  return succeed({ seed: seedCheck.seed, rarity: rarity.id, rarityNameKo: rarity.nameKo, slot: request.slot, level: request.level, job: request.job ?? null, affixes, stats });
}

// 옵션 검증 공통: 중복·슬롯·직업·희귀도 개수·생성 가능 값 범위.
export function validateAffixes(affixes, context) {
  if (!isPlainObject(context)) return fail('AFFIX_CONTEXT_REQUIRED', { required: ['level', 'rarity', 'slot'] });
  for (const k of Object.keys(context)) if (!['level', 'rarity', 'slot', 'job'].includes(k)) return fail('INVALID_AFFIX_CONTEXT', { unknownKey: k });
  const rarity = RARITY_BY_ID.get(context.rarity);
  if (!rarity) return fail('INVALID_RARITY', { rarity: context.rarity ?? null });
  if (!Number.isInteger(context.level) || context.level < 1 || context.level > 50) return fail('INVALID_LEVEL', { level: context.level ?? null });
  const slotOk = SLOT_SET.has(context.slot) || context.slot === 'ring';
  if (!slotOk) return fail('UNKNOWN_SLOT', { slot: context.slot ?? null });
  if (context.job !== undefined && !JOB_SET.has(context.job)) return fail('UNKNOWN_JOB', { job: context.job });
  if (!Array.isArray(affixes)) return fail('INVALID_AFFIXES');
  if (affixes.length > 3) return fail('INVALID_AFFIXES');
  const seen = new Set(); const stats = {};
  for (const a of affixes) {
    if (!isPlainObject(a)) return fail('INVALID_AFFIXES');
    for (const k of Object.keys(a)) if (!['id', 'nameKo', 'stat', 'value'].includes(k)) return fail('INVALID_AFFIXES', { unknownKey: k });
    const def = AFFIX_BY_ID.get(a.id);
    if (!def) return fail('UNKNOWN_AFFIX', { affixId: a.id ?? null });
    if (seen.has(def.id)) return fail('DUPLICATE_AFFIX', { affixId: def.id });
    seen.add(def.id);
    if (a.stat !== def.stat || a.nameKo !== def.nameKo) return fail('AFFIX_STAT_MISMATCH', { affixId: def.id });
    const slots = context.slot === 'ring' ? ['ring1', 'ring2'] : [context.slot];
    if (!slots.some((s) => def.slots.includes(s))) return fail('AFFIX_SLOT_MISMATCH', { affixId: def.id, slot: context.slot });
    if (def.jobs && context.job !== undefined && !def.jobs.includes(context.job)) return fail('AFFIX_JOB_MISMATCH', { affixId: def.id, job: context.job });
    const range = affixValueRange(def.id, context.level, context.rarity);
    if (!Number.isInteger(a.value) || a.value < range.min || a.value > range.max) {
      return fail('INVALID_AFFIX_VALUE', { affixId: def.id, value: a.value ?? null, min: range.min, max: range.max });
    }
    stats[def.stat] = (stats[def.stat] ?? 0) + a.value;
  }
  if (affixes.length > rarity.affixCount) return fail('AFFIX_COUNT_EXCEEDS_RARITY', { affixCount: affixes.length, max: rarity.affixCount });
  return succeed({ stats, affixCount: affixes.length });
}
export function aggregateAffixStats(affixes, context) { return validateAffixes(affixes, context); }

// 착용 제한: 정본 item(id/slot/rarity/level 필수) + job + level 전부 필수.
export function canEquip(item, job, level) {
  if (!isPlainObject(item)) return fail('INVALID_ITEM');
  for (const k of Object.keys(item)) {
    if (!['id', 'slot', 'name', 'rarity', 'level', 'isHeirloom', 'classes', 'weaponType', 'stats', 'affixes', 'amount', 'socket'].includes(k)) {
      return fail('INVALID_ITEM', { unknownKey: k });
    }
  }
  if (typeof item.id !== 'string' || !ID_PATTERN.test(item.id)) return fail('INVALID_ITEM_ID');
  if (item.slot === 'lantern') return fail('LANTERN_NOT_EQUIPMENT');
  if (!SLOT_SET.has(item.slot) && item.slot !== 'ring') return fail('UNKNOWN_SLOT', { slot: item.slot ?? null });
  if (!JOB_SET.has(job)) return fail('UNKNOWN_JOB', { job: job ?? null });
  if (!Number.isInteger(level) || level < 1 || level > 50) return fail('LEVEL_REQUIRED', { level: level ?? null });
  if (!RARITY_BY_ID.has(item.rarity)) return fail('INVALID_RARITY', { rarity: item.rarity ?? null });
  if (!Number.isInteger(item.level) || item.level < 1 || item.level > 50) return fail('INVALID_ITEM_LEVEL', { level: item.level ?? null });
  if (item.isHeirloom !== undefined && typeof item.isHeirloom !== 'boolean') return fail('INVALID_HEIRLOOM_FLAG');
  if (item.name !== undefined && item.name !== null && (typeof item.name !== 'string' || item.name.length < 1 || item.name.length > 40)) return fail('INVALID_ITEM_NAME');
  if (item.amount != null) return fail('INVALID_AMOUNT');
  if (item.classes != null) {
    if (!Array.isArray(item.classes) || item.classes.length === 0) return fail('INVALID_CLASSES');
    const seen = new Set();
    for (const e of item.classes) { if (!JOB_SET.has(e) || seen.has(e)) return fail('INVALID_CLASSES'); seen.add(e); }
    if (!item.classes.includes(job)) return fail('CLASS_RESTRICTED', { job, classes: [...item.classes] });
  }
  if (item.weaponType != null) {
    const def = WEAPON_TYPE_MAP.get(item.weaponType); // 'constructor' 방어
    if (!def) return fail('UNKNOWN_WEAPON_TYPE', { weaponType: item.weaponType });
    if (def.slot !== item.slot) return fail('WEAPON_TYPE_SLOT_MISMATCH', { slot: item.slot, weaponType: item.weaponType, requiredSlot: def.slot });
    if (item.classes && !item.classes.every((j) => def.jobs.includes(j))) return fail('WEAPON_TYPE_CLASS_MISMATCH', { weaponType: item.weaponType });
    if (!def.jobs.includes(job)) return fail('CLASS_RESTRICTED', { job, weaponType: item.weaponType, classes: [...def.jobs] });
  } else if (item.slot === 'weapon' || item.slot === 'offhand') {
    return fail('WEAPON_TYPE_REQUIRED', { slot: item.slot });
  }
  if (item.stats !== undefined && !isPlainObject(item.stats)) return fail('INVALID_STATS');
  for (const [k, v] of Object.entries(item.stats ?? {})) {
    if (!STAT_SET.has(k)) return fail('INVALID_STATS', { unknownStat: k });
    const cap = maxStatFor(k, item.level);
    if (!Number.isInteger(v) || v < -100 || v > cap) return fail('STAT_OUT_OF_RANGE', { stat: k, value: v, max: cap, level: item.level });
  }
  if (item.affixes !== undefined) {
    const checked = validateAffixes(item.affixes, { level: item.level, rarity: item.rarity, slot: item.slot, job });
    if (!checked.ok) return checked;
  }
  if (!socketMatches(item)) return fail('SOCKET_PROJECTION_MISMATCH', { itemId: item.id });
  if (item.level > level) return fail('LEVEL_TOO_LOW', { required: item.level, level });
  return succeed({ job, level, slot: item.slot, itemId: item.id });
}
export function affixPoolFor(slot, job) {
  if (!SLOT_SET.has(slot)) return fail('UNKNOWN_SLOT', { slot: slot ?? null });
  if (job !== undefined && !JOB_SET.has(job)) return fail('UNKNOWN_JOB', { job });
  const pool = AFFIXES.filter((d) => d.slots.includes(slot)
    && (job === undefined || d.jobs === undefined || d.jobs.includes(job))).map((d) => d.id);
  return succeed({ slot, job: job ?? null, pool });
}
