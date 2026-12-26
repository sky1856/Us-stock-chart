// equipped_state_11plus2_v1 — A안 3단 가방 단일 착용 기준, 순수 로직.
// DOT 8063350493 보완: equip owner/job/level 필수, 전체 item·3D 소켓 projection
// mirror 비교, weaponType 슬롯 범주(shield→weapon 차단), constructor 방어,
// 실패 시 외부 mutable state를 clone한 뒤에만 freeze(입력 동결 금지).
// 장비 12슬롯(등불 제외)+물약2. 결정론·fail-closed. 난수/시계/I/O 없음.
// 반례2: 비plain/순환 입력 동결·throw 금지, 실패 state도 projection 정본, 물약 affixes 비배열 거부.
//
// v1.1.0 (닷 8087683767 경계):
// - createEquippedState는 빈 컨테이너(장착 0개)다. 초기 상의·바지·신발
//   지급은 이 모듈이 하지 않으며, 신규 캐릭터 지급은 호스트 단일 원장이
//   shared_equip_contract_v1 계약으로 exactly-once 수행한다. 오용 방지를
//   위해 createEmptyEquippedState 명시 이름과 반환 meta를 추가하고,
//   기존 이름은 하위호환 alias로 유지한다.
// - SHARED_EQUIP_SPEC/SLOT_SOCKETS/슬롯 표는 사본이 아니라
//   ./shared_equip_contract_v1.js(#790과 동일 경로·동일 내용으로 추가돼
//   머지 시 단일 파일로 수렴)를 import해 그대로 재노출한다.
// - VERSION(=STATE_VERSION)은 저장 state 스키마 버전이라 1로 유지하고,
//   모듈 버전은 MODULE_VERSION으로 bump한다(기존 state 하위호환).

import {
  ALL_SLOTS as CONTRACT_ALL_SLOTS,
  EQUIPMENT_SLOTS as CONTRACT_EQUIPMENT_SLOTS,
  INITIAL_GRANT_DEFS,
  POTION_SLOTS as CONTRACT_POTION_SLOTS,
  SHARED_EQUIP_CONTRACT_ID,
  SHARED_EQUIP_SPEC as CONTRACT_SHARED_EQUIP_SPEC,
  SHARED_EQUIP_SPEC_VERSION,
  SLOT_SOCKETS as CONTRACT_SLOT_SOCKETS,
} from './shared_equip_contract_v1.js';

export { INITIAL_GRANT_DEFS, SHARED_EQUIP_CONTRACT_ID, SHARED_EQUIP_SPEC_VERSION };
export {
  EQUIP_BOUNDARY,
  HOST_LEDGER_REQUIREMENTS,
  HOST_LEDGER_VERIFIED,
  SELF_CLAIMED_RECEIPT_VERIFIED,
  evaluateInitialGrant,
  verifyInitialGrantSync,
} from './shared_equip_contract_v1.js';

export const MODULE_VERSION = '1.1.0';
export const VERSION = 1;
export const STATE_VERSION = VERSION;
export const LEFT_SLOTS = Object.freeze(['helm', 'cloak', 'armor', 'pants', 'gloves', 'boots']);
export const RIGHT_SLOTS = Object.freeze(['weapon', 'offhand', 'belt', 'amulet', 'ring1', 'ring2']);
export const EQUIPMENT_SLOTS = CONTRACT_EQUIPMENT_SLOTS;
export const POTION_SLOTS = CONTRACT_POTION_SLOTS;
export const ALL_SLOTS = CONTRACT_ALL_SLOTS;
export const BAG_LAYOUT = deepFreeze({ left: [...LEFT_SLOTS], right: [...RIGHT_SLOTS], bottom: [...POTION_SLOTS], equipmentCount: 12, potionCount: 2 });
// #790과 공유하는 단일 장비 스펙(본편 12장비+2물약, 초기 상의·바지·신발).
// 공통 계약 모듈의 객체를 그대로 재노출한다(사본 표 아님).
export const SHARED_EQUIP_SPEC = CONTRACT_SHARED_EQUIP_SPEC;
export const STAT_KEYS = Object.freeze(['attack', 'defense', 'hp', 'mp', 'critBp', 'speed', 'strength', 'dexterity', 'intelligence', 'vitality']);
export const JOBS = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
export const RARITIES = Object.freeze(['common', 'fine', 'rare', 'legendary']);
export const RARITY_AFFIX_COUNT = deepFreeze({ common: 0, fine: 1, rare: 2, legendary: 3 });

// 정본 무기 종류: 슬롯 범주 + 허용 직업. item_affix/craft와 동일 표(교차 QA로 고정).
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
export const WEAPON_TYPE_JOBS = deepFreeze(Object.fromEntries(Object.entries(WEAPON_TYPE_DEFS).map(([k, v]) => [k, [...v.jobs]])));

// 정본 옵션 표(item_affix_generator_v1 AFFIXES와 동일 수치).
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
export const RARITY_MULTIPLIER_PCT = deepFreeze({ common: 100, fine: 120, rare: 150, legendary: 200 });

// 3D 소켓 anchor 정본. 공통 계약 모듈의 객체를 그대로 재노출한다.
export const SLOT_SOCKETS = CONTRACT_SLOT_SOCKETS;

// Lv50 기준 스탯 상한(레벨 비례). attack=10000 같은 생성 불가능 값 차단.
export const STAT_CAPS_LV50 = deepFreeze({ attack: 160, defense: 160, hp: 1200, mp: 900, critBp: 3500, speed: 80, strength: 140, dexterity: 140, intelligence: 140, vitality: 140 });

const SLOT_SET = new Set(ALL_SLOTS);
const EQUIPMENT_SET = new Set(EQUIPMENT_SLOTS);
const STAT_SET = new Set(STAT_KEYS);
const JOB_SET = new Set(JOBS);
const RARITY_SET = new Set(RARITIES);
const WEAPON_TYPE_MAP = new Map(Object.entries(WEAPON_TYPE_DEFS));
const AFFIX_MAP = new Map(AFFIX_DEFS.map((a) => [a.id, a]));
const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const ITEM_KEYS = new Set(['id', 'slot', 'name', 'rarity', 'level', 'isHeirloom', 'classes', 'weaponType', 'stats', 'affixes', 'amount', 'socket']);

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
// 외부 mutable 입력을 절대 동결하지 않는다: plain data만 깊게 clone.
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
function fail(reason, state, details) {
  const r = { ok: false, reason };
  if (details !== undefined) r.details = cloneData(details);
  if (state !== undefined) r.state = canonicalState(state); // projection clone 후 freeze(입력 동결 금지)
  return deepFreeze(r);
}
function succeed(fields) { return deepFreeze(cloneData({ ok: true, ...fields })); }
// 실패 시 반환 state도 성공 state와 같은 전체 item·소켓 projection 정본.
// (validateState를 통과한 state에만 쓰인다. 그 외 형태는 안전 clone으로 폴백.)
function canonicalState(state) {
  if (!isPlainObject(state) || !isPlainObject(state.slots)) return cloneData(state);
  const slots = {};
  for (const slot of ALL_SLOTS) {
    const item = state.slots[slot];
    slots[slot] = item === null || item === undefined ? null : cloneItem(item, slot);
  }
  return { version: VERSION, ownerId: state.ownerId, slots };
}

export function maxStatFor(stat, level) {
  if (!STAT_SET.has(stat) || !Number.isInteger(level) || level < 1 || level > 50) return null;
  return Math.ceil((STAT_CAPS_LV50[stat] * level) / 50);
}
export function affixValueRange(affixId, level, rarity) {
  const def = AFFIX_MAP.get(affixId);
  if (!def || !RARITY_SET.has(rarity) || !Number.isInteger(level) || level < 1 || level > 50) return null;
  const mult = RARITY_MULTIPLIER_PCT[rarity];
  const lo = Math.max(1, Math.floor(((def.min * 10 + level * def.levelTenths) * mult) / 1000));
  const hi = Math.max(1, Math.floor(((def.max * 10 + level * def.levelTenths) * mult) / 1000));
  return deepFreeze({ min: lo, max: hi });
}

function socketFor(slot, item) {
  return { slot, anchor: SLOT_SOCKETS[slot], itemId: item.id, weaponType: item.weaponType ?? null };
}

// 정본 projection: 기본값 정규화 + 소켓. mirror는 이 전체를 비교한다.
function projectItem(item, slot) {
  const stats = {};
  for (const k of STAT_KEYS) if (item.stats?.[k] !== undefined) stats[k] = item.stats[k];
  return {
    id: item.id, slot: item.slot, name: item.name ?? null,
    rarity: item.rarity ?? null, level: item.level ?? null,
    isHeirloom: item.isHeirloom === true,
    classes: item.classes ? [...item.classes].sort() : null,
    weaponType: item.weaponType ?? null,
    stats,
    affixes: (Array.isArray(item.affixes) ? item.affixes : []).map((a) => ({ id: a.id, nameKo: a.nameKo, stat: a.stat, value: a.value }))
      .sort((a, b) => (a.id < b.id ? -1 : 1)),
    amount: item.amount ?? null,
    socket: socketFor(slot, item),
  };
}
function cloneItem(item, slot) { return projectItem(item, slot ?? (item.slot === 'ring' ? 'ring1' : item.slot)); }

function validateAffixes(item, slot) {
  if (item.affixes === undefined) return null;
  if (!Array.isArray(item.affixes)) return fail('INVALID_AFFIXES');
  if (item.affixes.length > 3) return fail('INVALID_AFFIXES');
  const seen = new Set();
  for (const a of item.affixes) {
    if (!isPlainObject(a)) return fail('INVALID_AFFIXES');
    for (const k of Object.keys(a)) if (!['id', 'nameKo', 'stat', 'value'].includes(k)) return fail('INVALID_AFFIXES', undefined, { unknownKey: k });
    const def = AFFIX_MAP.get(a.id);
    if (!def) return fail('UNKNOWN_AFFIX', undefined, { affixId: a.id ?? null });
    if (seen.has(def.id)) return fail('DUPLICATE_AFFIX', undefined, { affixId: def.id });
    seen.add(def.id);
    if (a.stat !== def.stat || a.nameKo !== def.nameKo) return fail('AFFIX_STAT_MISMATCH', undefined, { affixId: def.id });
    const effectiveSlot = slot ?? item.slot;
    const slotsToCheck = effectiveSlot === 'ring' ? ['ring1', 'ring2'] : [effectiveSlot];
    if (!slotsToCheck.some((s) => def.slots.includes(s))) return fail('AFFIX_SLOT_MISMATCH', undefined, { affixId: def.id, slot: effectiveSlot });
    const effectiveJobs = item.classes ?? (item.weaponType ? WEAPON_TYPE_MAP.get(item.weaponType)?.jobs : null);
    if (def.jobs && effectiveJobs && !effectiveJobs.some((j) => def.jobs.includes(j))) {
      return fail('AFFIX_JOB_MISMATCH', undefined, { affixId: def.id });
    }
    const range = affixValueRange(def.id, item.level, item.rarity);
    if (!Number.isInteger(a.value) || a.value < range.min || a.value > range.max) {
      return fail('INVALID_AFFIX_VALUE', undefined, { affixId: def.id, value: a.value ?? null, min: range.min, max: range.max });
    }
  }
  if (item.affixes.length > RARITY_AFFIX_COUNT[item.rarity]) return fail('AFFIX_COUNT_EXCEEDS_RARITY');
  return null;
}

// 정본 item 검증. 장비는 rarity/level 필수, weaponType은 슬롯 범주 일치 필수.
export function validateItem(item, slot) {
  if (!isPlainObject(item)) return fail('INVALID_ITEM');
  for (const k of Object.keys(item)) if (!ITEM_KEYS.has(k)) return fail('INVALID_ITEM', undefined, { unknownKey: k });
  if (typeof item.id !== 'string' || !ID_PATTERN.test(item.id)) return fail('INVALID_ITEM_ID');
  if (typeof item.slot !== 'string') return fail('INVALID_ITEM_SLOT');
  if (item.slot === 'lantern') return fail('LANTERN_NOT_EQUIPMENT');
  if (!SLOT_SET.has(item.slot) && item.slot !== 'ring') return fail('INVALID_ITEM_SLOT', undefined, { slot: item.slot });
  if (item.name !== undefined && item.name !== null && (typeof item.name !== 'string' || item.name.length < 1 || item.name.length > 40)) return fail('INVALID_ITEM_NAME');
  if (item.isHeirloom !== undefined && typeof item.isHeirloom !== 'boolean') return fail('INVALID_HEIRLOOM_FLAG');
  const isPotion = POTION_SLOTS.includes(item.slot);
  if (isPotion) {
    if (!Number.isInteger(item.amount) || item.amount < 1 || item.amount > 999) return fail('INVALID_POTION_AMOUNT');
    if (item.rarity != null || item.level != null || item.classes != null || item.weaponType != null || (item.affixes !== undefined && (!Array.isArray(item.affixes) || item.affixes.length > 0))) return fail('INVALID_POTION_ITEM');
    if (item.isHeirloom === true) return fail('INVALID_POTION_ITEM');
    if (item.stats !== undefined && (!isPlainObject(item.stats) || Object.keys(item.stats).length > 0)) return fail('INVALID_POTION_STATS');
  } else {
    if (item.amount != null) return fail('INVALID_AMOUNT');
    if (!RARITY_SET.has(item.rarity)) return fail('INVALID_RARITY', undefined, { rarity: item.rarity ?? null });
    if (!Number.isInteger(item.level) || item.level < 1 || item.level > 50) return fail('INVALID_ITEM_LEVEL', undefined, { level: item.level ?? null });
    if (item.classes != null) {
      if (!Array.isArray(item.classes) || item.classes.length === 0) return fail('INVALID_CLASSES');
      const seen = new Set();
      for (const j of item.classes) { if (!JOB_SET.has(j) || seen.has(j)) return fail('INVALID_CLASSES'); seen.add(j); }
    }
    if (item.weaponType != null) {
      const def = WEAPON_TYPE_MAP.get(item.weaponType); // 'constructor' 등 상속 키 방어
      if (!def) return fail('UNKNOWN_WEAPON_TYPE', undefined, { weaponType: item.weaponType });
      if (def.slot !== item.slot) return fail('WEAPON_TYPE_SLOT_MISMATCH', undefined, { slot: item.slot, weaponType: item.weaponType, requiredSlot: def.slot });
      if (item.classes && !item.classes.every((j) => def.jobs.includes(j))) return fail('WEAPON_TYPE_CLASS_MISMATCH', undefined, { weaponType: item.weaponType });
    } else if (item.slot === 'weapon' || item.slot === 'offhand') {
      return fail('WEAPON_TYPE_REQUIRED', undefined, { slot: item.slot });
    }
    if (item.stats !== undefined && !isPlainObject(item.stats)) return fail('INVALID_STATS');
    for (const [k, v] of Object.entries(item.stats ?? {})) {
      if (!STAT_SET.has(k)) return fail('INVALID_STATS', undefined, { unknownStat: k });
      const cap = maxStatFor(k, item.level);
      if (!Number.isInteger(v) || v < -100 || v > cap) return fail('STAT_OUT_OF_RANGE', undefined, { stat: k, value: v, max: cap, level: item.level });
    }
    const affixErr = validateAffixes(item, slot);
    if (affixErr) return affixErr;
  }
  if (slot !== undefined) {
    if (slot === 'lantern') return fail('LANTERN_NOT_EQUIPMENT');
    if (!SLOT_SET.has(slot)) return fail('UNKNOWN_SLOT', undefined, { slot });
    const fits = item.slot === slot || (item.slot === 'ring' && (slot === 'ring1' || slot === 'ring2'));
    if (!fits) return fail('SLOT_MISMATCH', undefined, { slot, itemSlot: item.slot });
  }
  const effectiveSlot = slot ?? (item.slot === 'ring' ? 'ring1' : item.slot);
  const projected = projectItem(item, effectiveSlot);
  if (item.socket !== undefined && JSON.stringify(cloneData(item.socket)) !== JSON.stringify(projected.socket)) {
    return fail('SOCKET_PROJECTION_MISMATCH', undefined, { expected: projected.socket });
  }
  return succeed({ item: projected });
}

function emptySlots() { const s = {}; for (const slot of ALL_SLOTS) s[slot] = null; return s; }

// 빈 컨테이너 생성. 장착 0개이며 초기 상의·바지·신발을 지급하지 않는다.
// 신규 캐릭터 지급은 호스트 단일 원장이 공통 계약으로 수행한다.
export function createEmptyEquippedState(ownerId) {
  if (typeof ownerId !== 'string' || !ID_PATTERN.test(ownerId)) return fail('INVALID_OWNER_ID');
  return succeed({
    state: { version: VERSION, ownerId, slots: emptySlots() },
    meta: {
      boundary: 'empty_container',
      equippedCount: 0,
      grantsInitialItems: false,
      contractId: SHARED_EQUIP_CONTRACT_ID,
      specVersion: SHARED_EQUIP_SPEC_VERSION,
      moduleVersion: MODULE_VERSION,
      nextStep: 'host_single_ledger_initial_grant',
    },
  });
}

// 하위호환 alias. 이름과 달리 초기 지급 상태가 아니라 빈 컨테이너를 만든다.
export function createEquippedState(ownerId) {
  return createEmptyEquippedState(ownerId);
}

export function isEmptyEquippedState(state) {
  const checked = validateState(state);
  if (!checked.ok) return false;
  return ALL_SLOTS.every((slot) => state.slots[slot] === null);
}

// 신규 캐릭터 초기 지급 동기 검증용 projection. 초기 3종만 장착되고
// 나머지가 빈 상태가 아니면 거부한다. item.id는 인스턴스 UID이며
// socket.itemId와 같아야 하고, 카탈로그 id/visual은 이 state에 없어 null이다.
export function projectInitialGrant(state) {
  const checked = validateState(state);
  if (!checked.ok) return fail(checked.reason, undefined, checked.details);
  const grantSlots = new Set(INITIAL_GRANT_DEFS.map((d) => d.slot));
  for (const slot of ALL_SLOTS) {
    const item = state.slots[slot];
    if (grantSlots.has(slot) && item === null) {
      return fail('NOT_INITIAL_GRANT_STATE', undefined, { slot });
    }
    if (!grantSlots.has(slot) && item !== null) {
      return fail('NOT_INITIAL_GRANT_STATE', undefined, { slot });
    }
  }
  const entries = [];
  for (const def of INITIAL_GRANT_DEFS) {
    const item = cloneItem(state.slots[def.slot], def.slot);
    if (item.rarity !== def.rarity || item.level !== def.level ||
        item.isHeirloom !== false || item.classes !== null ||
        item.weaponType !== null || item.affixes.length !== 0 ||
        (item.stats.defense ?? null) !== def.defense ||
        Object.keys(item.stats).length !== 1) {
      return fail('NOT_INITIAL_GRANT_STATE', undefined, { slot: def.slot });
    }
    entries.push({
      slot: def.slot, itemId: null, uid: item.id,
      socketAnchor: item.socket.anchor, socketItemId: item.socket.itemId,
      visualId: null, defense: item.stats.defense,
    });
  }
  return succeed({
    ownerId: state.ownerId,
    projection: { source: 'equipped_state_11plus2_v1', entries },
  });
}

export function validateState(state) {
  if (!isPlainObject(state)) return fail('INVALID_STATE');
  if (Object.keys(state).length !== 3 || state.version !== VERSION || !isPlainObject(state.slots)) return fail('INVALID_STATE');
  if (typeof state.ownerId !== 'string' || !ID_PATTERN.test(state.ownerId)) return fail('INVALID_OWNER_ID');
  if (Object.keys(state.slots).length !== ALL_SLOTS.length) return fail('INVALID_STATE');
  const seen = new Set();
  for (const slot of ALL_SLOTS) {
    if (!Object.prototype.hasOwnProperty.call(state.slots, slot)) return fail('INVALID_STATE', undefined, { missingSlot: slot });
    const item = state.slots[slot];
    if (item === null) continue;
    const checked = validateItem(item, slot);
    if (!checked.ok) return fail('INVALID_STATE', undefined, { slot, cause: checked.reason });
    if (seen.has(item.id)) return fail('DUPLICATE_ITEM', undefined, { itemId: item.id });
    seen.add(item.id);
  }
  return succeed({ ownerId: state.ownerId });
}

function nextState(state, slot, item) {
  const slots = {};
  for (const s of ALL_SLOTS) {
    const cur = s === slot ? item : state.slots[s];
    slots[s] = cur === null ? null : cloneItem(cur, s);
  }
  return { version: VERSION, ownerId: state.ownerId, slots };
}

// equip: options { ownerId, job, level } 전부 필수(생략 시 제한 우회 불가).
export function equip(state, slot, item, options) {
  const sc = validateState(state);
  if (!sc.ok) return fail(sc.reason, undefined, sc.details);
  if (slot === 'lantern') return fail('LANTERN_NOT_EQUIPMENT', state);
  if (!SLOT_SET.has(slot)) return fail('UNKNOWN_SLOT', state, { slot });
  if (item === null || item === undefined) return fail('EMPTY_ITEM', state);
  if (!isPlainObject(options)) return fail('OPTIONS_REQUIRED', state, { required: ['ownerId', 'job', 'level'] });
  for (const k of Object.keys(options)) if (!['ownerId', 'job', 'level'].includes(k)) return fail('INVALID_OPTIONS', state, { unknownKey: k });
  if (options.ownerId === undefined || options.job === undefined || options.level === undefined) {
    return fail('OPTIONS_REQUIRED', state, { required: ['ownerId', 'job', 'level'] });
  }
  if (options.ownerId !== state.ownerId) return fail('OWNER_MISMATCH', state, { ownerId: options.ownerId });
  if (!JOB_SET.has(options.job)) return fail('UNKNOWN_JOB', state, { job: options.job });
  if (!Number.isInteger(options.level) || options.level < 1 || options.level > 50) return fail('INVALID_LEVEL', state, { level: options.level });
  const ic = validateItem(item, slot);
  if (!ic.ok) return fail(ic.reason, state, ic.details);
  const canonical = ic.item;
  if (!POTION_SLOTS.includes(slot)) {
    if (canonical.classes && !canonical.classes.includes(options.job)) return fail('CLASS_RESTRICTED', state, { job: options.job, classes: canonical.classes });
    if (canonical.weaponType) {
      const def = WEAPON_TYPE_MAP.get(canonical.weaponType);
      if (!def.jobs.includes(options.job)) return fail('CLASS_RESTRICTED', state, { job: options.job, weaponType: canonical.weaponType, classes: [...def.jobs] });
    }
    for (const a of canonical.affixes) {
      const def = AFFIX_MAP.get(a.id);
      if (def.jobs && !def.jobs.includes(options.job)) return fail('AFFIX_JOB_MISMATCH', state, { affixId: a.id, job: options.job });
    }
    if (canonical.level > options.level) return fail('LEVEL_TOO_LOW', state, { required: canonical.level, level: options.level });
  }
  for (const s of ALL_SLOTS) {
    const cur = state.slots[s];
    if (cur !== null && cur.id === canonical.id) return fail(s === slot ? 'ALREADY_EQUIPPED' : 'DUPLICATE_ITEM', state, { itemId: canonical.id, slot: s });
  }
  const previous = state.slots[slot] === null ? null : cloneItem(state.slots[slot], slot);
  return succeed({ state: nextState(state, slot, canonical), slot, equipped: canonical, previous, replaced: previous !== null });
}

export function unequip(state, slot) {
  const sc = validateState(state);
  if (!sc.ok) return fail(sc.reason, undefined, sc.details);
  if (slot === 'lantern') return fail('LANTERN_NOT_EQUIPMENT', state);
  if (!SLOT_SET.has(slot)) return fail('UNKNOWN_SLOT', state, { slot });
  const cur = state.slots[slot];
  if (cur === null) return fail('EMPTY_SLOT', state, { slot });
  return succeed({ state: nextState(state, slot, null), slot, removed: cloneItem(cur, slot) });
}
export function getEquipped(state, slot) {
  const sc = validateState(state);
  if (!sc.ok) return fail(sc.reason, undefined, sc.details);
  if (!SLOT_SET.has(slot)) return fail('UNKNOWN_SLOT', state, { slot });
  const item = state.slots[slot];
  return succeed({ slot, item: item === null ? null : cloneItem(item, slot), empty: item === null });
}
export function listEquipped(state) {
  const sc = validateState(state);
  if (!sc.ok) return fail(sc.reason, undefined, sc.details);
  return succeed({ ownerId: state.ownerId, entries: ALL_SLOTS.map((slot) => ({
    slot, side: LEFT_SLOTS.includes(slot) ? 'left' : RIGHT_SLOTS.includes(slot) ? 'right' : 'bottom',
    item: state.slots[slot] === null ? null : cloneItem(state.slots[slot], slot),
  })) });
}
// 호스트 3D용 projection 맵(전체 item+소켓).
export function projectSlots(state) {
  const sc = validateState(state);
  if (!sc.ok) return fail(sc.reason, undefined, sc.details);
  const slots = {};
  for (const slot of ALL_SLOTS) slots[slot] = state.slots[slot] === null ? null : cloneItem(state.slots[slot], slot);
  return succeed({ ownerId: state.ownerId, slots });
}
export function totalStats(state) {
  const sc = validateState(state);
  if (!sc.ok) return fail(sc.reason, undefined, sc.details);
  const stats = {}; for (const k of STAT_KEYS) stats[k] = 0;
  let equippedCount = 0;
  for (const slot of EQUIPMENT_SLOTS) {
    const item = state.slots[slot];
    if (item === null) continue;
    equippedCount += 1;
    for (const [k, v] of Object.entries(item.stats ?? {})) stats[k] += v;
  }
  let potionCount = 0;
  for (const slot of POTION_SLOTS) if (state.slots[slot] !== null) potionCount += 1;
  return succeed({ stats, equippedCount, emptyEquipmentSlots: 11 - equippedCount, potionCount });
}
export function canSell(item) {
  const c = validateItem(item);
  if (!c.ok) return fail(c.reason, undefined, c.details);
  if (c.item.isHeirloom) return fail('HEIRLOOM_PROTECTED', undefined, { itemId: c.item.id, action: 'sell' });
  return succeed({ itemId: c.item.id, action: 'sell' });
}
export function canDismantle(item) {
  const c = validateItem(item);
  if (!c.ok) return fail(c.reason, undefined, c.details);
  if (c.item.isHeirloom) return fail('HEIRLOOM_PROTECTED', undefined, { itemId: c.item.id, action: 'dismantle' });
  if (POTION_SLOTS.includes(c.item.slot)) return fail('NOT_DISMANTLABLE', undefined, { itemId: c.item.id });
  return succeed({ itemId: c.item.id, action: 'dismantle' });
}
export function releaseForSell(state, slot) { return release(state, slot, 'sell'); }
export function releaseForDismantle(state, slot) { return release(state, slot, 'dismantle'); }
function release(state, slot, action) {
  const sc = validateState(state);
  if (!sc.ok) return fail(sc.reason, undefined, sc.details);
  if (!SLOT_SET.has(slot)) return fail('UNKNOWN_SLOT', state, { slot });
  const cur = state.slots[slot];
  if (cur === null) return fail('EMPTY_SLOT', state, { slot });
  const guard = action === 'sell' ? canSell(cur) : canDismantle(cur);
  if (!guard.ok) return fail(guard.reason, state, guard.details);
  return succeed({ state: nextState(state, slot, null), slot, item: cloneItem(cur, slot), action });
}

function mirrorSide(input, label) {
  // { ownerId, slots } 상태 또는 projection 맵. 맵이면 ownerId 필수 인자로 결합.
  if (!isPlainObject(input)) return { error: fail('INVALID_MIRROR_MAP', undefined, { side: label }) };
  if (isPlainObject(input.slots) && 'ownerId' in input) {
    for (const k of Object.keys(input)) {
      if (!['version', 'ownerId', 'slots'].includes(k)) return { error: fail('INVALID_MIRROR_MAP', undefined, { side: label, unknownKey: k }) };
    }
    if (input.version !== undefined && input.version !== VERSION) return { error: fail('INVALID_STATE', undefined, { side: label }) };
    return { ownerId: input.ownerId, slots: input.slots };
  }
  return { ownerId: null, slots: input };
}

// 가방↔캐릭터 mirror: owner 동일 + 슬롯별 전체 item·소켓 projection 동일.
export function verifyBagCharacterMirror(bag, character, ownerId) {
  const sides = [['bag', bag], ['character', character]].map(([label, input]) => [label, mirrorSide(input, label)]);
  for (const [, side] of sides) if (side.error) return side.error;
  const owners = sides.map(([, s]) => s.ownerId).filter((o) => o !== null);
  if (ownerId !== undefined) owners.push(ownerId);
  if (owners.length === 0) return fail('OWNER_REQUIRED');
  if (new Set(owners).size !== 1 || typeof owners[0] !== 'string' || !ID_PATTERN.test(owners[0])) {
    return fail('OWNER_MISMATCH', undefined, { owners });
  }
  const projections = {};
  for (const [label, side] of sides) {
    for (const k of Object.keys(side.slots)) {
      if (k === 'lantern') return fail('LANTERN_NOT_EQUIPMENT', undefined, { side: label });
      if (!SLOT_SET.has(k)) return fail('UNKNOWN_SLOT', undefined, { side: label, slot: k });
    }
    const proj = {}; const seen = new Set();
    for (const slot of ALL_SLOTS) {
      if (!Object.prototype.hasOwnProperty.call(side.slots, slot)) return fail('MIRROR_SLOT_MISSING', undefined, { side: label, slot });
      const item = side.slots[slot];
      if (item === null) { proj[slot] = null; continue; }
      const checked = validateItem(item, slot);
      if (!checked.ok) return fail('INVALID_MIRROR_ITEM', undefined, { side: label, slot, cause: checked.reason });
      if (seen.has(checked.item.id)) return fail('DUPLICATE_ITEM', undefined, { side: label, itemId: checked.item.id });
      seen.add(checked.item.id);
      proj[slot] = checked.item;
    }
    projections[label] = proj;
  }
  const mismatches = [];
  for (const slot of ALL_SLOTS) {
    const b = projections.bag[slot]; const c = projections.character[slot];
    if (JSON.stringify(b) !== JSON.stringify(c)) {
      const fields = [];
      const keys = new Set([...Object.keys(b ?? {}), ...Object.keys(c ?? {})]);
      for (const k of keys) if (JSON.stringify(b?.[k] ?? null) !== JSON.stringify(c?.[k] ?? null)) fields.push(k);
      mismatches.push({ slot, bagItemId: b?.id ?? null, characterItemId: c?.id ?? null, fields });
    }
  }
  if (mismatches.length > 0) return fail('MIRROR_MISMATCH', undefined, { mismatches });
  return succeed({ ownerId: owners[0], slotCount: ALL_SLOTS.length, equipmentCount: 12, potionCount: 2, projection: projections.bag });
}
export function isEquipmentSlot(slot) { return EQUIPMENT_SET.has(slot); }
export function summarize(state) {
  const totals = totalStats(state);
  if (!totals.ok) return totals;
  let heirloomCount = 0;
  for (const slot of ALL_SLOTS) { const i = state.slots[slot]; if (i !== null && i.isHeirloom === true) heirloomCount += 1; }
  return succeed({ ownerId: state.ownerId, equipmentSlots: 11, potionSlots: 2, equippedCount: totals.equippedCount, potionCount: totals.potionCount, heirloomCount, stats: totals.stats });
}
