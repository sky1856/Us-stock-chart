// equipment_slots_pack5.js — OO1 장착 슬롯 확장 규격 & 신규 장신구/벨트/망토 팩5 (MUSE).
//
// 기존 6칸에서 10칸(망토·벨트·부적·문장 확장 슬롯)으로 늘릴 때 바로 연동
// 가능한 슬롯 메타 규격과, 확장 슬롯용 희귀/전설 아이템 8종(스탯·세트 보너스·
// 3D 소켓 부착 메타 포함)을 순수 데이터 + 순수 함수로 정의한다.
//
// - 순수 ES module: DOM 없음, Math.random 없음, 입력 -> 반환만 한다.
// - 기존 본편 파일과 import 의존이 없다. 슬롯/소켓/재질 이름은 문자열 참조다.
// - 오염 입력 fail-closed: null/배열/빈 슬롯(sparse)/비유한 수치/오염 키
//   (__proto__ 등)/허용 외 키/알 수 없는 슬롯·아이템/슬롯-아이템 불일치/
//   같은 아이템 중복 장착은 예외 없이 거부한다(ok:false 또는 null).
// - 세트 보너스는 장착된 서로 다른 아이템 수로만 계산한다. 같은 아이템을
//   여러 칸에 넣어 세트 수를 부풀릴 수 없다(중복 장착 자체를 거부).
// - 레거시 6칸 마이그레이션은 기존 장착을 그대로 보존하고 확장 4칸만
//   빈 칸(null)으로 추가한다. 알 수 없는 레거시 키가 있으면 거부한다
//   (조용히 버려서 장비를 잃지 않는다).
// - 반환 객체는 깊은 복사 + 동결(freeze)되어 레지스트리를 오염시킬 수 없다.
// - 모든 숫자는 테스트 가설이다. 검증 범위는 데이터 정의뿐이며 로드/렌더/
//   장착 판정/세이브 마이그레이션 실연동은 미검증이다(VERIFICATION_LEVELS).
// - 발광은 아이템 자체 emissive 파라미터만 정의한다. 블룸은 엔진 담당.

export const VERIFICATION_LEVELS = Object.freeze([
  Object.freeze({
    id: 'data-definition', nameKo: '데이터 정의', verifiedByThisModule: true,
    note: '이 모듈 QA 범위: 슬롯 메타 정합, 아이템-슬롯 일치, 세트 보너스 계산, 마이그레이션 보존.',
  }),
  Object.freeze({
    id: 'load', nameKo: '로드', verifiedByThisModule: false,
    note: '본편/엔진이 이 데이터를 실제로 읽는지는 미검증.',
  }),
  Object.freeze({
    id: 'render', nameKo: '렌더', verifiedByThisModule: false,
    note: '제안 소켓(BackSocket 등) 부착과 실제 3D 화면 결과는 미검증.',
  }),
  Object.freeze({
    id: 'equip-judgment', nameKo: '장착 판정', verifiedByThisModule: false,
    note: '본편 장착/교체/재접속/구 세이브 마이그레이션 실연동은 미검증.',
  }),
]);

export const SLOT_COUNT_LEGACY = 6;
export const SLOT_COUNT_EXPANDED = 10;

// 스탯 키 화이트리스트. 이 밖의 스탯 키는 오염으로 거부한다.
export const STAT_KEYS = Object.freeze([
  'atk', 'def', 'hp', 'critPct', 'critDmgPct', 'movePct', 'goldPct', 'xpPct',
]);

// 스탯 키별 상한(테스트 가설). 유한하기만 한 거대값(예: 1e250)은 거부한다.
export const STAT_CAPS = Object.freeze({
  atk: 100, def: 100, hp: 1000,
  critPct: 20, critDmgPct: 50, movePct: 20, goldPct: 30, xpPct: 30,
});

// 슬롯 메타. legacy=true 인 6칸이 기존 칸, false 인 4칸이 확장 칸이다.
// socket3d: 기존 엔진 공용 소켓이면 proposed=false, 신규 제안 소켓이면
// proposed=true 로 구분한다(엔진에 아직 없다는 뜻이며 렌더 미검증).
// grid: 장착 UI 배치 제안(열/행, 0부터). uiOrder 와 함께 중복 없이 고정.
const SLOT_DEFS = [
  { id: 'weapon', nameKo: '무기', nameEn: 'Weapon', legacy: true, uiOrder: 0, grid: { col: 0, row: 1 }, socket3d: 'R_SwordSocket', socketProposed: false, statKeys: ['atk', 'critPct', 'critDmgPct'] },
  { id: 'offhand', nameKo: '보조무기', nameEn: 'Offhand', legacy: true, uiOrder: 1, grid: { col: 2, row: 1 }, socket3d: 'L_ShieldSocket', socketProposed: false, statKeys: ['def', 'hp', 'atk'] },
  { id: 'helm', nameKo: '투구', nameEn: 'Helm', legacy: true, uiOrder: 2, grid: { col: 1, row: 0 }, socket3d: 'HelmetSocket', socketProposed: false, statKeys: ['def', 'hp', 'xpPct'] },
  { id: 'chest', nameKo: '갑옷', nameEn: 'Chest', legacy: true, uiOrder: 3, grid: { col: 1, row: 1 }, socket3d: null, socketProposed: false, statKeys: ['def', 'hp'] },
  { id: 'gloves', nameKo: '장갑', nameEn: 'Gloves', legacy: true, uiOrder: 4, grid: { col: 0, row: 2 }, socket3d: null, socketProposed: false, statKeys: ['atk', 'critPct', 'goldPct'] },
  { id: 'boots', nameKo: '장화', nameEn: 'Boots', legacy: true, uiOrder: 5, grid: { col: 1, row: 3 }, socket3d: null, socketProposed: false, statKeys: ['def', 'movePct', 'hp'] },
  { id: 'cape', nameKo: '망토', nameEn: 'Cape', legacy: false, uiOrder: 6, grid: { col: 2, row: 0 }, socket3d: 'BackSocket', socketProposed: true, statKeys: ['def', 'movePct', 'critDmgPct'] },
  { id: 'belt', nameKo: '벨트', nameEn: 'Belt', legacy: false, uiOrder: 7, grid: { col: 1, row: 2 }, socket3d: 'WaistSocket', socketProposed: true, statKeys: ['hp', 'def', 'goldPct'] },
  { id: 'charm', nameKo: '부적', nameEn: 'Charm', legacy: false, uiOrder: 8, grid: { col: 2, row: 2 }, socket3d: 'CharmSocket', socketProposed: true, statKeys: ['critPct', 'critDmgPct', 'xpPct', 'goldPct'] },
  { id: 'emblem', nameKo: '문장', nameEn: 'Emblem', legacy: false, uiOrder: 9, grid: { col: 0, row: 0 }, socket3d: 'EmblemSocket', socketProposed: true, statKeys: ['atk', 'def', 'xpPct'] },
];

export const RARITIES = Object.freeze(['rare', 'legendary']);

// 세트 보너스: 서로 다른 장착 아이템 수 기준 단계. 수치는 테스트 가설.
export const SET_BONUSES = Object.freeze({
  salt_road: Object.freeze({
    id: 'salt_road', nameKo: '소금길 순례자', nameEn: 'Salt Road Pilgrim',
    tiers: Object.freeze([
      Object.freeze({ pieces: 2, stats: Object.freeze({ movePct: 4, goldPct: 5 }) }),
      Object.freeze({ pieces: 4, stats: Object.freeze({ movePct: 6, goldPct: 8, xpPct: 5 }) }),
    ]),
  }),
  ashen_oath: Object.freeze({
    id: 'ashen_oath', nameKo: '잿빛 맹세', nameEn: 'Ashen Oath',
    tiers: Object.freeze([
      Object.freeze({ pieces: 2, stats: Object.freeze({ atk: 8, critPct: 3 }) }),
      Object.freeze({ pieces: 4, stats: Object.freeze({ atk: 14, critDmgPct: 12, hp: 40 }) }),
    ]),
  }),
});

// 등록된 세트 ID만 허용한다. 'constructor'/'toString' 등 프로토타입 키는
// `in` 검사로 통과하지 않도록 Set 으로 대조한다.
export const SET_IDS = Object.freeze(Object.keys(SET_BONUSES));
const SET_ID_SET = new Set(SET_IDS);

// 확장 슬롯용 신규 아이템 8종: 슬롯당 희귀 1 + 전설 1.
// 희귀 4종 = salt_road 세트, 전설 4종 = ashen_oath 세트.
// socketMeta: 부착 소켓(제안), 오라 출처 태그(중복 가산 차단용), 발광.
const ITEM_DEFS = [
  {
    id: 'cape_salt_road', slot: 'cape', rarity: 'rare', setId: 'salt_road',
    nameKo: '소금길 순례 망토', nameEn: 'Salt Road Pilgrim Cape', itemLv: 18,
    stats: { def: 6, movePct: 3 },
    socketMeta: { socket: 'BackSocket', auraSource: 'cape_salt_road', emissive: 0.15, stdCode: 'MOSS' },
  },
  {
    id: 'cape_ashen_oath', slot: 'cape', rarity: 'legendary', setId: 'ashen_oath',
    nameKo: '잿빛 맹세의 장막', nameEn: 'Veil of the Ashen Oath', itemLv: 24,
    stats: { def: 11, movePct: 5, critDmgPct: 8 },
    socketMeta: { socket: 'BackSocket', auraSource: 'cape_ashen_oath', emissive: 0.45, stdCode: 'RUNE_GLOW' },
  },
  {
    id: 'belt_salt_road', slot: 'belt', rarity: 'rare', setId: 'salt_road',
    nameKo: '소금 상인의 허리띠', nameEn: 'Salt Merchant Belt', itemLv: 18,
    stats: { hp: 30, goldPct: 4 },
    socketMeta: { socket: 'WaistSocket', auraSource: 'belt_salt_road', emissive: 0.1, stdCode: 'PINE_WOOD' },
  },
  {
    id: 'belt_ashen_oath', slot: 'belt', rarity: 'legendary', setId: 'ashen_oath',
    nameKo: '잿빛 맹세의 전대', nameEn: 'War Belt of the Ashen Oath', itemLv: 24,
    stats: { hp: 55, def: 7 },
    socketMeta: { socket: 'WaistSocket', auraSource: 'belt_ashen_oath', emissive: 0.4, stdCode: 'DARK_IRON' },
  },
  {
    id: 'charm_salt_road', slot: 'charm', rarity: 'rare', setId: 'salt_road',
    nameKo: '소금 결정 부적', nameEn: 'Salt Crystal Charm', itemLv: 18,
    stats: { critPct: 2, xpPct: 3 },
    socketMeta: { socket: 'CharmSocket', auraSource: 'charm_salt_road', emissive: 0.3, stdCode: 'RUNE_GLOW' },
  },
  {
    id: 'charm_ashen_oath', slot: 'charm', rarity: 'legendary', setId: 'ashen_oath',
    nameKo: '재의 심장 부적', nameEn: 'Ashheart Charm', itemLv: 24,
    stats: { critPct: 4, critDmgPct: 6 },
    socketMeta: { socket: 'CharmSocket', auraSource: 'charm_ashen_oath', emissive: 0.6, stdCode: 'RUNE_GLOW' },
  },
  {
    id: 'emblem_salt_road', slot: 'emblem', rarity: 'rare', setId: 'salt_road',
    nameKo: '소금길 길드 문장', nameEn: 'Salt Road Guild Emblem', itemLv: 18,
    stats: { atk: 5, xpPct: 3 },
    socketMeta: { socket: 'EmblemSocket', auraSource: 'emblem_salt_road', emissive: 0.2, stdCode: 'GOLD_TRIM' },
  },
  {
    id: 'emblem_ashen_oath', slot: 'emblem', rarity: 'legendary', setId: 'ashen_oath',
    nameKo: '잿빛 군주의 문장', nameEn: 'Emblem of the Ashen Lord', itemLv: 24,
    stats: { atk: 12, def: 5 },
    socketMeta: { socket: 'EmblemSocket', auraSource: 'emblem_ashen_oath', emissive: 0.55, stdCode: 'GOLD_TRIM' },
  },
];

const ID_RE = /^[a-z][a-z0-9_]*$/;
const POLLUTED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SLOT_KEYS = new Set(['id', 'nameKo', 'nameEn', 'legacy', 'uiOrder', 'grid', 'socket3d', 'socketProposed', 'statKeys']);
const ITEM_KEYS = new Set(['id', 'slot', 'rarity', 'setId', 'nameKo', 'nameEn', 'itemLv', 'stats', 'socketMeta']);
const SOCKET_META_KEYS = new Set(['socket', 'auraSource', 'emissive', 'stdCode']);
const STD_CODES = new Set([
  'STEEL_BLADE', 'DARK_IRON', 'GOLD_TRIM', 'WET_COBBLE',
  'ANCIENT_STONE', 'PINE_WOOD', 'RUNE_GLOW', 'MOSS',
]);

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function hasPollutedKey(obj) {
  return Object.keys(obj).some((k) => POLLUTED_KEYS.has(k));
}

function deepFreezeCopy(v) {
  if (Array.isArray(v)) return Object.freeze(v.map(deepFreezeCopy));
  if (isPlainObject(v)) {
    const out = {};
    for (const k of Object.keys(v)) out[k] = deepFreezeCopy(v[k]);
    return Object.freeze(out);
  }
  return v;
}

const SLOT_BY_ID = new Map(SLOT_DEFS.map((s) => [s.id, s]));
const ITEM_BY_ID = new Map(ITEM_DEFS.map((i) => [i.id, i]));

export const SLOT_IDS = Object.freeze(SLOT_DEFS.map((s) => s.id));
export const LEGACY_SLOT_IDS = Object.freeze(SLOT_DEFS.filter((s) => s.legacy).map((s) => s.id));
export const EXPANSION_SLOT_IDS = Object.freeze(SLOT_DEFS.filter((s) => !s.legacy).map((s) => s.id));
export const ITEM_IDS = Object.freeze(ITEM_DEFS.map((i) => i.id));

// 제안 슬롯과 저장 슬롯 분리 매핑: 레거시 6칸만 현재 세이브에 저장되는
// 칸(persist=true, saveKey=슬롯 id)이고, 확장 4칸은 제안 단계라 아직
// 저장 키가 없다(persist=false, saveKey=null). 본편이 확장 슬롯을 실제
// 저장하기 시작하면 이 매핑에서만 saveKey 를 부여해 분리 상태를 푼다.
export const SAVED_SLOT_IDS = LEGACY_SLOT_IDS;
export const PROPOSED_SLOT_IDS = EXPANSION_SLOT_IDS;
export const SLOT_SAVE_MAPPING = Object.freeze(Object.fromEntries(
  SLOT_DEFS.map((s) => [s.id, Object.freeze({
    slotId: s.id,
    proposed: !s.legacy,
    persist: s.legacy,
    saveKey: s.legacy ? s.id : null,
  })]),
));

// 장착 상태를 저장분(레거시)과 제안분(확장)으로 분리한다. 잘못된 상태면
// null. 저장분에 제안 슬롯 값이 섞여 들어가지 않음을 구조로 보장한다.
export function splitLoadoutForSave(loadout) {
  const v = validateLoadout(loadout);
  if (!v.ok) return null;
  const saved = {};
  const proposed = {};
  for (const slotId of SAVED_SLOT_IDS) saved[slotId] = loadout[slotId] ?? null;
  for (const slotId of PROPOSED_SLOT_IDS) proposed[slotId] = loadout[slotId] ?? null;
  return deepFreezeCopy({ saved, proposed });
}

export function listSlots() {
  return deepFreezeCopy([...SLOT_DEFS].sort((a, b) => a.uiOrder - b.uiOrder));
}

export function getSlot(slotId) {
  if (typeof slotId !== 'string' || !SLOT_BY_ID.has(slotId)) return null;
  return deepFreezeCopy(SLOT_BY_ID.get(slotId));
}

export function getItem(itemId) {
  if (typeof itemId !== 'string' || !ITEM_BY_ID.has(itemId)) return null;
  return deepFreezeCopy(ITEM_BY_ID.get(itemId));
}

const FILTER_KEYS = new Set(['slot', 'rarity', 'setId']);

export function listItems(filter) {
  if (filter === undefined) return deepFreezeCopy(ITEM_DEFS);
  if (!isPlainObject(filter) || hasPollutedKey(filter)) return null;
  for (const k of Object.keys(filter)) if (!FILTER_KEYS.has(k)) return null;
  if ('slot' in filter && !SLOT_BY_ID.has(filter.slot)) return null;
  if ('rarity' in filter && !RARITIES.includes(filter.rarity)) return null;
  if ('setId' in filter && !SET_ID_SET.has(filter.setId)) return null;
  return deepFreezeCopy(ITEM_DEFS.filter((i) =>
    (!('slot' in filter) || i.slot === filter.slot)
    && (!('rarity' in filter) || i.rarity === filter.rarity)
    && (!('setId' in filter) || i.setId === filter.setId)));
}

// 아이템 정의 1건 검증(외부 주입 정의도 같은 규칙으로 검사).
export function validateItem(entry) {
  const errors = [];
  if (!isPlainObject(entry)) return Object.freeze({ ok: false, errors: Object.freeze(['not-plain-object']) });
  if (hasPollutedKey(entry)) errors.push('polluted-key');
  for (const k of Object.keys(entry)) if (!ITEM_KEYS.has(k)) errors.push(`unknown-key:${k}`);
  if (typeof entry.id !== 'string' || !ID_RE.test(entry.id)) errors.push('bad-id');
  const slot = SLOT_BY_ID.get(entry.slot);
  if (!slot) errors.push('unknown-slot');
  else if (slot.legacy) errors.push('legacy-slot-not-in-pack5');
  if (!RARITIES.includes(entry.rarity)) errors.push('bad-rarity');
  if (!SET_ID_SET.has(entry.setId)) errors.push('unknown-set');
  if (typeof entry.nameKo !== 'string' || entry.nameKo.length === 0) errors.push('bad-name-ko');
  if (typeof entry.nameEn !== 'string' || entry.nameEn.length === 0) errors.push('bad-name-en');
  if (!Number.isInteger(entry.itemLv) || entry.itemLv < 1 || entry.itemLv > 99) errors.push('bad-item-lv');

  if (!isPlainObject(entry.stats) || hasPollutedKey(entry.stats)) {
    errors.push('bad-stats');
  } else {
    const keys = Object.keys(entry.stats);
    if (keys.length === 0) errors.push('empty-stats');
    for (const k of keys) {
      if (!STAT_KEYS.includes(k)) errors.push(`unknown-stat:${k}`);
      else if (slot && !slot.statKeys.includes(k)) errors.push(`stat-not-allowed-in-slot:${k}`);
      const v = entry.stats[k];
      if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || v > STAT_CAPS[k]) errors.push(`bad-stat-value:${k}`);
    }
  }

  const sm = entry.socketMeta;
  if (!isPlainObject(sm) || hasPollutedKey(sm)) {
    errors.push('bad-socket-meta');
  } else {
    for (const k of Object.keys(sm)) if (!SOCKET_META_KEYS.has(k)) errors.push(`unknown-socket-meta-key:${k}`);
    if (slot && sm.socket !== slot.socket3d) errors.push('socket-slot-mismatch');
    if (typeof sm.auraSource !== 'string' || !ID_RE.test(sm.auraSource)) errors.push('bad-aura-source');
    if (typeof sm.emissive !== 'number' || !Number.isFinite(sm.emissive) || sm.emissive < 0 || sm.emissive > 1) {
      errors.push('bad-emissive');
    }
    if (!STD_CODES.has(sm.stdCode)) errors.push('unknown-std-code');
  }
  return Object.freeze({ ok: errors.length === 0, errors: Object.freeze(errors) });
}

// 카탈로그 전체 정합: 슬롯 10칸(레거시 6+확장 4), uiOrder/grid 중복 없음,
// 확장 슬롯마다 희귀 1+전설 1, 세트마다 4종, auraSource 중복 없음.
export function validateCatalog() {
  const errors = [];
  if (SLOT_DEFS.length !== SLOT_COUNT_EXPANDED) errors.push('slot-count');
  if (LEGACY_SLOT_IDS.length !== SLOT_COUNT_LEGACY) errors.push('legacy-slot-count');
  const orders = new Set();
  const grids = new Set();
  for (const s of SLOT_DEFS) {
    for (const k of Object.keys(s)) if (!SLOT_KEYS.has(k)) errors.push(`slot-unknown-key:${s.id}:${k}`);
    if (orders.has(s.uiOrder)) errors.push(`duplicate-ui-order:${s.uiOrder}`);
    orders.add(s.uiOrder);
    const g = `${s.grid.col},${s.grid.row}`;
    if (grids.has(g)) errors.push(`duplicate-grid:${g}`);
    grids.add(g);
    if (!s.legacy && s.socketProposed !== true) errors.push(`expansion-socket-not-proposed:${s.id}`);
    for (const k of s.statKeys) if (!STAT_KEYS.includes(k)) errors.push(`slot-unknown-stat:${s.id}:${k}`);
  }
  if (ITEM_DEFS.length !== 8) errors.push('item-count');
  const auraSeen = new Set();
  for (const item of ITEM_DEFS) {
    const v = validateItem(item);
    if (!v.ok) errors.push(`item-invalid:${item.id}:${v.errors.join(',')}`);
    if (auraSeen.has(item.socketMeta.auraSource)) errors.push(`duplicate-aura-source:${item.socketMeta.auraSource}`);
    auraSeen.add(item.socketMeta.auraSource);
  }
  for (const slotId of EXPANSION_SLOT_IDS) {
    for (const rarity of RARITIES) {
      const n = ITEM_DEFS.filter((i) => i.slot === slotId && i.rarity === rarity).length;
      if (n !== 1) errors.push(`slot-rarity-count:${slotId}:${rarity}:${n}`);
    }
  }
  for (const setId of Object.keys(SET_BONUSES)) {
    const n = ITEM_DEFS.filter((i) => i.setId === setId).length;
    if (n !== 4) errors.push(`set-count:${setId}:${n}`);
    for (const tier of SET_BONUSES[setId].tiers) {
      for (const k of Object.keys(tier.stats)) {
        if (!STAT_KEYS.includes(k)) errors.push(`set-unknown-stat:${setId}:${k}`);
        else if (!(tier.stats[k] > 0) || tier.stats[k] > STAT_CAPS[k]) errors.push(`set-stat-over-cap:${setId}:${k}`);
      }
    }
  }
  return Object.freeze({ ok: errors.length === 0, errors: Object.freeze(errors) });
}

// 장착 상태 검증: { slotId: itemId|null } 형태. 없는 슬롯 키는 빈 칸으로
// 본다. 알 수 없는 슬롯/아이템, 슬롯 불일치, 같은 아이템 중복은 거부.
// 레거시 슬롯 아이템은 이 팩 카탈로그에 없으므로, 레거시 칸 값은 문자열
// id 형태만 검사하고 카탈로그 대조는 하지 않는다(본편 소유). 단 팩5
// 아이템이 레거시 칸에 들어가면 슬롯 불일치로 거부한다.
export function validateLoadout(loadout) {
  const errors = [];
  if (!isPlainObject(loadout)) return Object.freeze({ ok: false, errors: Object.freeze(['not-plain-object']) });
  if (hasPollutedKey(loadout)) errors.push('polluted-key');
  const seenItems = new Set();
  for (const slotId of Object.keys(loadout)) {
    const slot = SLOT_BY_ID.get(slotId);
    if (!slot) { errors.push(`unknown-slot:${slotId}`); continue; }
    const itemId = loadout[slotId];
    if (itemId === null || itemId === undefined) continue;
    if (typeof itemId !== 'string' || !ID_RE.test(itemId)) { errors.push(`bad-item-id:${slotId}`); continue; }
    if (seenItems.has(itemId)) errors.push(`duplicate-item:${itemId}`);
    seenItems.add(itemId);
    const item = ITEM_BY_ID.get(itemId);
    if (item) {
      if (item.slot !== slotId) errors.push(`slot-mismatch:${slotId}:${itemId}`);
    } else if (!slot.legacy) {
      errors.push(`unknown-item:${itemId}`);
    }
  }
  return Object.freeze({ ok: errors.length === 0, errors: Object.freeze(errors) });
}

// 확장 슬롯 장착분 스탯 합산 + 세트 보너스. 잘못된 장착 상태면 null.
// 레거시 칸 스탯은 본편 소유라 합산하지 않는다(범위 명시).
export function computeExpansionStats(loadout) {
  const v = validateLoadout(loadout);
  if (!v.ok) return null;
  const totals = {};
  const setCounts = {};
  const equipped = [];
  for (const slotId of EXPANSION_SLOT_IDS) {
    const itemId = loadout[slotId];
    if (!itemId) continue;
    const item = ITEM_BY_ID.get(itemId);
    equipped.push(itemId);
    setCounts[item.setId] = (setCounts[item.setId] || 0) + 1;
    for (const [k, val] of Object.entries(item.stats)) totals[k] = (totals[k] || 0) + val;
  }
  const appliedTiers = [];
  for (const [setId, count] of Object.entries(setCounts)) {
    for (const tier of SET_BONUSES[setId].tiers) {
      if (count >= tier.pieces) {
        appliedTiers.push({ setId, pieces: tier.pieces });
        for (const [k, val] of Object.entries(tier.stats)) totals[k] = (totals[k] || 0) + val;
      }
    }
  }
  for (const k of Object.keys(totals)) {
    if (!Number.isFinite(totals[k])) return null;
  }
  return deepFreezeCopy({ totals, setCounts, appliedTiers, equipped });
}

// 장착 계획: 현재 상태에 팩5 아이템 장착 시 교체 대상을 알려준다.
// 실제 장착 실행/저장은 본편 담당이며, 여기서는 계획만 반환한다.
export function planEquip(loadout, itemId) {
  const item = typeof itemId === 'string' ? ITEM_BY_ID.get(itemId) : undefined;
  if (!item) return null;
  const v = validateLoadout(loadout);
  if (!v.ok) return null;
  for (const slotId of Object.keys(loadout)) {
    if (loadout[slotId] === itemId) return null; // 이미 장착됨(중복 장착 차단)
  }
  const replacedItemId = loadout[item.slot] || null;
  const next = { ...loadout, [item.slot]: itemId };
  return deepFreezeCopy({
    slot: item.slot,
    itemId,
    replacedItemId,
    nextLoadout: next,
    stats: computeExpansionStats(next),
  });
}

// 레거시 6칸 -> 확장 10칸 마이그레이션. 기존 장착 보존, 확장 칸은 null.
// 알 수 없는 키/오염/중복 아이템이 있으면 null(장비 유실 방지 fail-closed).
export function migrateLegacyLoadout(legacy) {
  if (!isPlainObject(legacy) || hasPollutedKey(legacy)) return null;
  const seen = new Set();
  const out = {};
  for (const slotId of SLOT_IDS) out[slotId] = null;
  for (const slotId of Object.keys(legacy)) {
    if (!LEGACY_SLOT_IDS.includes(slotId)) return null;
    const itemId = legacy[slotId];
    if (itemId === null || itemId === undefined) continue;
    if (typeof itemId !== 'string' || !ID_RE.test(itemId)) return null;
    if (ITEM_BY_ID.has(itemId)) return null; // 팩5 아이템이 레거시 세이브에 있을 수 없음
    if (seen.has(itemId)) return null;
    seen.add(itemId);
    out[slotId] = itemId;
  }
  return deepFreezeCopy(out);
}
