// GGG8 세트 보너스 v4.8 — 순수 로직 (DOM/Math.random 없음, 숫자 테스트 가설)
// 장비 세트 조각 수(2/3/5단계)에 따른 보너스 계산·상한·교체 미리보기.
// cape는 외형 전용이라 세트 조각으로 세지 않는다. 직업 정본 warrior/mage/rogue/ranger.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'main-game-integration-unverified',
  device: 'real-device-unverified',
});

export const SET_CLASSES = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
// 정본 단계는 2/3/5 고정 (GGG10 계약과 일치). 임의 단계 세트는 거부한다.
export const SET_TIER_PIECES = Object.freeze([2, 3, 5]);
export const SET_PIECE_COUNT = 5;
// UAL 14슬롯 중 cape(외형 전용)를 뺀 세트 조각 가능 슬롯
export const SET_PIECE_SLOTS = Object.freeze([
  'face', 'hair', 'helm', 'chest', 'shoulderL', 'shoulderR', 'gauntletL', 'gauntletR',
  'belt', 'greaveL', 'greaveR', 'weaponR', 'offhandL',
]);
export const SET_STAT_CAPS = Object.freeze({
  attackPct: 30, defensePct: 30, hpPct: 40, critChancePct: 20, critDamagePct: 60,
  moveSpeedPct: 15, cooldownPct: 20, lifestealPct: 10, elementalPct: 30, xpPct: 20, silverPct: 20,
});
const STAT_KEYS = Object.freeze(Object.keys(SET_STAT_CAPS));
const ID_RE = /^[a-z][a-z0-9_]{2,47}$/;
const KO_RE = /[가-힣]/;

function fail(reason) { return { ok: false, reason }; }

// descriptor 스냅샷: 접근자(getter)를 실행하지 않고 거부, sparse/프로토타입 오염 fail-closed
function snapshot(value, depth = 0) {
  if (depth > 6) return undefined;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (Array.isArray(value)) {
    if (value.length > 64) return undefined;
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d || !('value' in d)) return undefined; // hole/accessor
      const v = snapshot(d.value, depth + 1);
      if (v === undefined && d.value !== undefined) return undefined;
      out.push(v);
    }
    return out;
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return undefined;
    const out = {};
    for (const key of Object.keys(value)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') return undefined;
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) return undefined;
      const v = snapshot(d.value, depth + 1);
      if (v === undefined && d.value !== undefined) return undefined;
      out[key] = v;
    }
    // 비열거 접근자도 거부 (getter 미실행)
    for (const key of Object.getOwnPropertyNames(value)) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (d && !('value' in d)) return undefined;
    }
    return out;
  }
  return undefined;
}
function snapInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const s = snapshot(input);
  return s && typeof s === 'object' && !Array.isArray(s) ? s : null;
}
const isInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;

function validBonus(bonus) {
  if (!bonus || typeof bonus !== 'object' || Array.isArray(bonus)) return false;
  const keys = Object.keys(bonus);
  if (keys.length < 1 || keys.length > 4) return false;
  return keys.every((k) => STAT_KEYS.includes(k) && typeof bonus[k] === 'number'
    && Number.isFinite(bonus[k]) && bonus[k] > 0 && bonus[k] <= SET_STAT_CAPS[k]);
}

export function validateSet(raw) {
  const s = snapshot(raw);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return fail('set-shape');
  if (!ID_RE.test(s.id || '') || typeof s.nameKo !== 'string' || !KO_RE.test(s.nameKo)) return fail('set-identity');
  if (!SET_CLASSES.includes(s.classId)) return fail('set-class'); // archer/paladin 거부
  if (!isInt(s.minLevel, 1, 60)) return fail('set-level');
  if (!Array.isArray(s.pieces) || s.pieces.length !== SET_PIECE_COUNT) return fail('set-pieces');
  if (new Set(s.pieces).size !== s.pieces.length) return fail('set-pieces-duplicate');
  if (!s.pieces.every((p) => SET_PIECE_SLOTS.includes(p))) return fail('set-piece-slot'); // cape 포함 거부
  if (!Array.isArray(s.tiers) || s.tiers.length !== SET_TIER_PIECES.length) return fail('set-tiers');
  let prev = 1;
  for (let i = 0; i < s.tiers.length; i++) {
    const t = s.tiers[i];
    if (!t || typeof t !== 'object' || t.pieces !== SET_TIER_PIECES[i] || t.pieces <= prev) return fail('set-tier-order');
    if (typeof t.labelKo !== 'string' || !KO_RE.test(t.labelKo) || !validBonus(t.bonus)) return fail('set-tier-bonus');
    prev = t.pieces;
  }
  return { ok: true, set: s };
}

const SETS = [
  { id: 'ashen_knight', nameKo: '잿빛 기사', classId: 'warrior', minLevel: 8,
    pieces: ['helm', 'chest', 'shoulderL', 'gauntletL', 'greaveL'],
    tiers: [
      { pieces: 2, labelKo: '잿빛 결의', bonus: { defensePct: 6, hpPct: 8 } },
      { pieces: 3, labelKo: '성문 수호', bonus: { defensePct: 6, attackPct: 5 } },
      { pieces: 5, labelKo: '잿빛 맹세', bonus: { attackPct: 10, hpPct: 12, lifestealPct: 3 } },
    ] },
  { id: 'blood_warden', nameKo: '피의 수호병', classId: 'warrior', minLevel: 12,
    pieces: ['chest', 'belt', 'gauntletR', 'greaveR', 'weaponR'],
    tiers: [
      { pieces: 2, labelKo: '피의 각인', bonus: { attackPct: 6, lifestealPct: 2 } },
      { pieces: 3, labelKo: '회랑 돌파', bonus: { critChancePct: 5, hpPct: 8 } },
      { pieces: 5, labelKo: '심연 대적', bonus: { attackPct: 12, critDamagePct: 20 } },
    ] },
  { id: 'ember_mage', nameKo: '잿불 마법사', classId: 'mage', minLevel: 8,
    pieces: ['hair', 'chest', 'belt', 'gauntletL', 'weaponR'],
    tiers: [
      { pieces: 2, labelKo: '잿불 공명', bonus: { elementalPct: 8 } },
      { pieces: 3, labelKo: '화염 순환', bonus: { cooldownPct: 6, attackPct: 5 } },
      { pieces: 5, labelKo: '잿불 개화', bonus: { elementalPct: 14, critDamagePct: 18 } },
    ] },
  { id: 'frost_sage', nameKo: '서리 현자', classId: 'mage', minLevel: 12,
    pieces: ['face', 'chest', 'shoulderR', 'belt', 'offhandL'],
    tiers: [
      { pieces: 2, labelKo: '서리 장막', bonus: { defensePct: 6, hpPct: 6 } },
      { pieces: 3, labelKo: '냉기 집중', bonus: { elementalPct: 8, cooldownPct: 5 } },
      { pieces: 5, labelKo: '영원한 겨울', bonus: { attackPct: 10, elementalPct: 12, moveSpeedPct: 4 } },
    ] },
  { id: 'shadow_rogue', nameKo: '그림자 도적', classId: 'rogue', minLevel: 8,
    pieces: ['face', 'chest', 'belt', 'gauntletR', 'greaveL'],
    tiers: [
      { pieces: 2, labelKo: '그림자 걸음', bonus: { moveSpeedPct: 5, critChancePct: 4 } },
      { pieces: 3, labelKo: '급소 노림', bonus: { critDamagePct: 16 } },
      { pieces: 5, labelKo: '무음 처형', bonus: { attackPct: 10, critChancePct: 8 } },
    ] },
  { id: 'venom_rogue', nameKo: '독니 도적', classId: 'rogue', minLevel: 12,
    pieces: ['chest', 'shoulderL', 'gauntletL', 'belt', 'weaponR'],
    tiers: [
      { pieces: 2, labelKo: '독니 각인', bonus: { attackPct: 6 } },
      { pieces: 3, labelKo: '맹독 순환', bonus: { cooldownPct: 6, lifestealPct: 2 } },
      { pieces: 5, labelKo: '심연 독니', bonus: { attackPct: 12, critDamagePct: 20 } },
    ] },
  { id: 'wind_ranger', nameKo: '바람 궁수', classId: 'ranger', minLevel: 8,
    pieces: ['hair', 'chest', 'belt', 'greaveR', 'weaponR'],
    tiers: [
      { pieces: 2, labelKo: '바람의 결', bonus: { moveSpeedPct: 6, attackPct: 4 } },
      { pieces: 3, labelKo: '정조준', bonus: { critChancePct: 6 } },
      { pieces: 5, labelKo: '폭풍 사격', bonus: { attackPct: 10, cooldownPct: 8 } },
    ] },
  { id: 'thorn_ranger', nameKo: '가시 궁수', classId: 'ranger', minLevel: 12,
    pieces: ['face', 'chest', 'shoulderR', 'gauntletR', 'offhandL'],
    tiers: [
      { pieces: 2, labelKo: '가시 덤불', bonus: { defensePct: 5, hpPct: 6 } },
      { pieces: 3, labelKo: '숲의 보상', bonus: { xpPct: 6, silverPct: 6 } },
      { pieces: 5, labelKo: '가시 왕관', bonus: { attackPct: 10, critDamagePct: 18, xpPct: 6 } },
    ] },
];
export const SET_CATALOG = Object.freeze(SETS.map((s) => Object.freeze({
  ...s, pieces: Object.freeze([...s.pieces]),
  tiers: Object.freeze(s.tiers.map((t) => Object.freeze({ ...t, bonus: Object.freeze({ ...t.bonus }) }))),
})));
const BY_ID = new Map(SET_CATALOG.map((s) => [s.id, s]));
// 세트 조각 정본 itemId 등록부: 미등록 itemId는 setId를 붙여도 조각으로 세지 않고 거부한다.
export function setItemIdFor(setId, slot) {
  const set = BY_ID.get(setId);
  if (!set || !set.pieces.includes(slot)) return null;
  return `${setId}_${slot.toLowerCase()}`;
}
export const SET_ITEM_IDS = Object.freeze(SET_CATALOG.flatMap((s) => s.pieces.map((slot) => setItemIdFor(s.id, slot))));
const SET_ITEM_ID_SET = new Set(SET_ITEM_IDS);

export function validateCatalog(raw = SET_CATALOG) {
  const list = snapshot(raw);
  if (!Array.isArray(list) || list.length !== SET_CATALOG.length) return fail('catalog-size');
  const ids = new Set();
  for (const entry of list) {
    const v = validateSet(entry);
    if (!v.ok) return v;
    if (ids.has(v.set.id) || !BY_ID.has(v.set.id)) return fail('catalog-id');
    ids.add(v.set.id);
    const canon = BY_ID.get(v.set.id);
    if (v.set.classId !== canon.classId || v.set.minLevel !== canon.minLevel
      || JSON.stringify(v.set.pieces) !== JSON.stringify(canon.pieces)
      || JSON.stringify(v.set.tiers) !== JSON.stringify(canon.tiers)) return fail('catalog-tamper');
  }
  // 직업별 2종씩
  for (const c of SET_CLASSES) {
    if (list.filter((s) => s.classId === c).length !== 2) return fail('catalog-class-count');
  }
  return { ok: true, count: list.length };
}

export function getSet(setId) {
  if (typeof setId !== 'string' || !BY_ID.has(setId)) return null;
  return BY_ID.get(setId);
}
export function listSets(classId) {
  if (classId === undefined) return [...SET_CATALOG];
  if (!SET_CLASSES.includes(classId)) return [];
  return SET_CATALOG.filter((s) => s.classId === classId);
}

function parseEquipped(equipped) {
  if (!Array.isArray(equipped) || equipped.length > 14) return null;
  const seenSlots = new Set();
  const items = [];
  for (const item of equipped) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    if (!SET_PIECE_SLOTS.includes(item.slot) && item.slot !== 'cape') return null;
    if (seenSlots.has(item.slot)) return null; // 슬롯 중복 거부
    seenSlots.add(item.slot);
    if (typeof item.itemId !== 'string' || !ID_RE.test(item.itemId)) return null;
    if (item.setId !== null && item.setId !== undefined) {
      if (typeof item.setId !== 'string' || !BY_ID.has(item.setId)) return null; // constructor 등 거부
      if (item.slot === 'cape') return null; // 망토는 세트 조각 불가
      if (!BY_ID.get(item.setId).pieces.includes(item.slot)) return null; // 위조 조각 거부
      if (item.itemId !== setItemIdFor(item.setId, item.slot)) return null; // 미등록 itemId 거부
    } else if (SET_ITEM_ID_SET.has(item.itemId)) {
      return null; // 정본 세트 아이템은 setId 없이 장착 불가 (조각 누락 위장 방지)
    }
    items.push({ slot: item.slot, itemId: item.itemId, setId: item.setId ?? null });
  }
  return items;
}

function compute(classId, level, items) {
  const counts = new Map();
  for (const item of items) {
    if (item.setId) counts.set(item.setId, (counts.get(item.setId) || 0) + 1);
  }
  const totals = {}; const capped = []; const sets = [];
  for (const [setId, count] of [...counts.entries()].sort()) {
    const set = BY_ID.get(setId);
    const inactiveReason = set.classId !== classId ? 'class-mismatch'
      : level < set.minLevel ? 'level-gate' : null;
    const activeTiers = inactiveReason ? [] : set.tiers.filter((t) => count >= t.pieces).map((t) => t.pieces);
    if (!inactiveReason) {
      for (const t of set.tiers) {
        if (count < t.pieces) continue;
        for (const [k, v] of Object.entries(t.bonus)) totals[k] = (totals[k] || 0) + v;
      }
    }
    const next = set.tiers.find((t) => count < t.pieces) || null;
    sets.push({
      setId, nameKo: set.nameKo, count, totalPieces: set.pieces.length,
      activeTiers, inactiveReason,
      nextTier: next ? next.pieces : null,
      piecesNeeded: next ? next.pieces - count : 0,
    });
  }
  const bonus = {};
  for (const k of STAT_KEYS) {
    if (!totals[k]) continue;
    if (totals[k] > SET_STAT_CAPS[k]) capped.push(k);
    bonus[k] = Math.min(totals[k], SET_STAT_CAPS[k]);
  }
  return { bonus, capped, sets };
}

export function planSetBonus(raw) {
  const input = snapInput(raw);
  if (!input) return fail('input-shape');
  if (!SET_CLASSES.includes(input.classId)) return fail('class'); // archer/paladin 거부
  if (!isInt(input.level, 1, 60)) return fail('level');
  const items = parseEquipped(input.equipped);
  if (!items) return fail('equipped-shape');
  const { bonus, capped, sets } = compute(input.classId, input.level, items);
  return { ok: true, classId: input.classId, level: input.level, bonus, capped, sets, verification: VERIFICATION_LEVELS.module };
}

// 교체 미리보기: slot에 item 장착(item=null이면 해제) 시 보너스 증감·단계 획득/상실
export function planSwap(raw) {
  const input = snapInput(raw);
  if (!input) return fail('input-shape');
  if (!SET_CLASSES.includes(input.classId)) return fail('class');
  if (!isInt(input.level, 1, 60)) return fail('level');
  const items = parseEquipped(input.equipped);
  if (!items) return fail('equipped-shape');
  if (!SET_PIECE_SLOTS.includes(input.slot) && input.slot !== 'cape') return fail('slot');
  let nextItems = items.filter((i) => i.slot !== input.slot);
  if (input.item !== null && input.item !== undefined) {
    const parsed = parseEquipped([{ ...input.item, slot: input.slot }]);
    if (!parsed) return fail('item-shape');
    nextItems = [...nextItems, parsed[0]];
  }
  const before = compute(input.classId, input.level, items);
  const after = compute(input.classId, input.level, nextItems);
  const delta = {};
  for (const k of STAT_KEYS) {
    const d = (after.bonus[k] || 0) - (before.bonus[k] || 0);
    if (d !== 0) delta[k] = d;
  }
  const tierKey = (r) => new Set(r.sets.flatMap((s) => s.activeTiers.map((t) => `${s.setId}:${t}`)));
  const b = tierKey(before); const a = tierKey(after);
  return {
    ok: true, slot: input.slot, delta,
    gainedTiers: [...a].filter((x) => !b.has(x)).sort(),
    lostTiers: [...b].filter((x) => !a.has(x)).sort(),
    before: before.bonus, after: after.bonus, sets: after.sets,
    verification: VERIFICATION_LEVELS.module,
  };
}

// --- 본편 장비 ID 매핑 계약(닷 검수: 통합 시 본편 장비 ID 매핑 확인) ---
// 통합자는 정본 세트 itemId(40종) → 본편 장비 ID 매핑을 공급해야 한다.
// 매핑이 없거나 중복·미등록이면 세트 조각으로 세지 않고 fail-closed로 거부한다.
const CANONICAL_PIECE_BY_ITEM_ID = new Map(
  SET_CATALOG.flatMap((s) => s.pieces.map((slot) => [setItemIdFor(s.id, slot), { setId: s.id, slot }])),
);
export const EQUIPMENT_ID_MAPPING_SPEC =
  '정본 세트 itemId 40종 전체를 본편 장비 ID와 1:1로 매핑해야 하며, 누락·중복·미등록 키는 통합 거부';

export function validateEquipmentIdMapping(raw, options) {
  const mapping = snapInput(raw);
  if (!mapping) return fail('mapping-shape');
  const requireComplete = !options || options.requireComplete !== false;
  const mainIds = new Set();
  const mapped = [];
  for (const [canonicalId, mainId] of Object.entries(mapping)) {
    if (!SET_ITEM_ID_SET.has(canonicalId)) return fail('mapping-unknown-canonical');
    if (typeof mainId !== 'string' || !ID_RE.test(mainId)) return fail('mapping-main-id');
    if (mainIds.has(mainId)) return fail('mapping-duplicate-main-id');
    mainIds.add(mainId);
    mapped.push(canonicalId);
  }
  const unmapped = SET_ITEM_IDS.filter((id) => !mapped.includes(id));
  if (requireComplete && unmapped.length > 0) {
    return { ok: false, reason: 'mapping-incomplete', unmapped, mappedCount: mapped.length };
  }
  return { ok: true, mappedCount: mapped.length, unmapped, complete: unmapped.length === 0 };
}

// 본편 장비 ID → 정본 세트 조각. 매핑에 없으면 null(조각으로 세지 않음).
export function resolveMainEquipmentId(mainId, rawMapping) {
  const mapping = snapInput(rawMapping);
  if (!mapping || typeof mainId !== 'string') return null;
  for (const [canonicalId, mappedMainId] of Object.entries(mapping)) {
    if (mappedMainId === mainId && SET_ITEM_ID_SET.has(canonicalId)) {
      const pieceInfo = CANONICAL_PIECE_BY_ITEM_ID.get(canonicalId);
      return { itemId: canonicalId, setId: pieceInfo.setId, slot: pieceInfo.slot, mainId };
    }
  }
  return null;
}

// 본편 장착 목록(mainId 배열)을 정본 equipped 형태로 변환. 미매핑 ID가 하나라도 있으면 거부.
export function mapMainEquippedToCanonical(rawMainIds, rawMapping) {
  const mainIds = snapshot(rawMainIds);
  if (!Array.isArray(mainIds) || mainIds.length > 14) return fail('main-equipped-shape');
  const equipped = [];
  const seenSlots = new Set();
  for (const mainId of mainIds) {
    const resolved = resolveMainEquipmentId(mainId, rawMapping);
    if (!resolved) return fail('main-equipment-unmapped');
    if (seenSlots.has(resolved.slot)) return fail('main-equipped-duplicate-slot');
    seenSlots.add(resolved.slot);
    equipped.push({ slot: resolved.slot, itemId: resolved.itemId, setId: resolved.setId });
  }
  return { ok: true, equipped };
}
