// ai_equip_auto_slot_v1 — v1.3.0
//
// v1.3.0 (닷 8087683767 경계):
// - createEquipState는 초기 상의·바지·신발 3종 장착 상태다(#749
//   createEquippedState의 빈 컨테이너 0장착과 다름). 오용 방지를 위해
//   createInitialGrantEquipState 명시 이름과 반환 meta를 추가하고,
//   기존 이름은 하위호환 alias로 유지한다. UID는 템플릿 값이라
//   호스트가 캐릭터별 UID로 교체해 단일 원장에 기록하기 전에는
//   실제 지급이 아니다(exactly-once 계약은 공통 계약 모듈 참조).
// - SHARED_EQUIP_SPEC/SLOT_SOCKETS/슬롯 표/초기 지급 정본은 사본이
//   아니라 ../../../../modules/shared_equip_contract_v1.js(#749와
//   동일 경로·동일 내용으로 추가돼 머지 시 단일 파일로 수렴)를
//   import해 그대로 재노출한다. 각 Draft 단독 QA도 상대 브랜치
//   파일 없이 돈다. 한계: 머지 전 한쪽 사본만 고치면 갈라지므로
//   contractId/specVersion 핀과 교차 QA 바이트 동일성으로 막는다.
//
// v1.2.0 (#790 P1):
// - 자칭 item_acquire receipt는 권위가 아니다. 아이템 카탈로그 대조와
//   host 발급·소비 원장이 연결되기 전에는 acquire를 전부
//   UNVERIFIED_CATALOG_HOST_LEDGER로 차단한다(verified=false).
//   made-up 아이템+맞춤 receipt로 ok가 나올 수 없다. 같은 이유로
//   초기 지급 3종 외 아이템이 든 state도 위조로 거부한다.
// - 정본 슬롯: 본편 12장비(helm/cloak/armor/pants/gloves/boots/weapon/
//   offhand/belt/amulet/ring1/ring2) + 물약 2(potion_hp/potion_mp).
//   #749와 SHARED_EQUIP_SPEC 하나로 공유한다. 임의 슬롯 신설 금지.
// - 초기 지급: 상의(cloth_tunic/armor)·바지(cloth_pants/pants)·
//   신발(cloth_shoes/boots) 3종만 장착 상태로 시작한다.
//
// v1.1.0 (닷 반례 보완):
// - 호환 슬롯만 자동 장착: 목걸이(amulet/necklace)->amulet, 반지(ring)->
//   ring1->ring2 순서의 빈 호환 슬롯, 도구(tool)/방패(shield)->offhand,
//   망토(cloak)->cape, 물약(potion)->potion1->potion2.
//   종류가 모호한 'accessory'는 무조건 순차 장착하지 않고 거부한다.
// - 아이템은 UID 필수. 같은 UID 재획득(복제) 거부. 스탯은 정수 상한
//   (atk/def 각 0..1000)이라 atkBonus=99999999 같은 위조 수치는 거부된다.
// - acquire는 host receipt 필수: {id, kind:'item_acquire', serial, uid,
//   itemId, atkBonus, defBonus}가 아이템과 정확히 일치해야 하고 serial은
//   state.lastHostSerial보다 커야 하며 receipt id 재사용은 거부된다.
//   실패한 액션은 receipt/serial을 소모하지 않는다.
// - 초기 장비는 천옷(cloth_tunic, armor) 1벌만. 천옷/유품은 전체에서
//   각 1개만 존재할 수 있고 유품(정본 4종)은 weapon 종류만 허용된다.
// - 빈 호환 슬롯이면 자동 장착, 찬 슬롯뿐이면 가방 보관, swap_from_bag은
//   빈 호환 슬롯 우선 장착/아니면 첫 호환 슬롯과 교체, unequip은 가방행.
//   모든 성공 액션은 totalAtk/totalDef/visuals를 재계산해
//   SYNC_STATS_AND_VISUALS 이벤트와 함께 반환한다(시각 동기 계약).
// - state/input/item/receipt는 descriptor snapshot으로만 읽는다.
//   getter/setter, 던지는/revoked Proxy, 여분/누락 필드, 비plain 객체,
//   bag:null 같은 위조 state, totals/visuals 불일치, UID 중복,
//   아이템 수 != 1+소모 receipt 수인 state는 예외 없이 {ok:false}로 거부.
// - 본편 배선·실기기·실제 아이템 카탈로그 대조는 미검증(README 참조).

import {
  ALL_SLOTS as CONTRACT_ALL_SLOTS,
  EQUIPMENT_SLOTS as CONTRACT_EQUIPMENT_SLOTS,
  INITIAL_GRANT_DEFS,
  POTION_SLOTS as CONTRACT_POTION_SLOTS,
  SHARED_EQUIP_CONTRACT_ID,
  SHARED_EQUIP_SPEC as CONTRACT_SHARED_EQUIP_SPEC,
  SHARED_EQUIP_SPEC_VERSION,
  SLOT_SOCKETS as CONTRACT_SLOT_SOCKETS,
} from '../../../../modules/shared_equip_contract_v1.js';

export {
  INITIAL_GRANT_DEFS, SHARED_EQUIP_CONTRACT_ID, SHARED_EQUIP_SPEC_VERSION,
};
export {
  EQUIP_BOUNDARY,
  HOST_LEDGER_REQUIREMENTS,
  SELF_CLAIMED_RECEIPT_VERIFIED,
  evaluateInitialGrant,
  verifyInitialGrantSync,
} from '../../../../modules/shared_equip_contract_v1.js';

export const MODULE_ID = 'ai_equip_auto_slot_v1';
export const VERSION = '1.3.0';

export const EQUIP_SLOTS = CONTRACT_EQUIPMENT_SLOTS;
export const EQUIPMENT_SLOTS = EQUIP_SLOTS;
export const POTION_SLOTS = CONTRACT_POTION_SLOTS;
// #749와 공유하는 단일 장비 스펙. 공통 계약 모듈의 객체를 그대로
// 재노출한다(사본 표 아님). 카탈로그/host 원장 미연결이라 unverified.
export const SHARED_EQUIP_SPEC = CONTRACT_SHARED_EQUIP_SPEC;
export const SLOT_SOCKETS = CONTRACT_SLOT_SOCKETS;
export const ITEM_CATALOG_VERIFIED = false;
export const HOST_LEDGER_VERIFIED = false;
export const ACQUIRE_VERIFIED = false;
export const UNVERIFIED_REASON = 'UNVERIFIED_CATALOG_HOST_LEDGER';
export const ALL_SLOTS = CONTRACT_ALL_SLOTS;

// 아이템 종류 -> 장착 가능한 정본 슬롯(순서 = 자동 장착 우선순위).
export const ITEM_KIND_SLOTS = Object.freeze({
  helm: Object.freeze(['helm']),
  cape: Object.freeze(['cloak']),
  cloak: Object.freeze(['cloak']),
  armor: Object.freeze(['armor']),
  pants: Object.freeze(['pants']),
  legs: Object.freeze(['pants']),
  gloves: Object.freeze(['gloves']),
  boots: Object.freeze(['boots']),
  shoes: Object.freeze(['boots']),
  weapon: Object.freeze(['weapon']),
  offhand: Object.freeze(['offhand']),
  shield: Object.freeze(['offhand']),
  tool: Object.freeze(['offhand']),
  belt: Object.freeze(['belt']),
  amulet: Object.freeze(['amulet']),
  necklace: Object.freeze(['amulet']),
  ring: Object.freeze(['ring1', 'ring2']),
  ring1: Object.freeze(['ring1']),
  ring2: Object.freeze(['ring2']),
  potion_hp: Object.freeze(['potion_hp']),
  potion_mp: Object.freeze(['potion_mp']),
});

export const HEIRLOOM_ITEM_IDS = Object.freeze([
  'heirloom_rusty_sword',
  'heirloom_oak_staff',
  'heirloom_tooth_daggers',
  'heirloom_hunt_bow',
]);

export const MAX_ATK_BONUS = 1000;
export const MAX_DEF_BONUS = 1000;
export const MAX_BAG_ITEMS = 60;

// 초기 지급 템플릿. 정본 값은 공통 계약 INITIAL_GRANT_DEFS에서 파생한다.
// uid는 템플릿 값이라 호스트가 캐릭터별 UID로 교체해야 실제 지급이 된다.
function initialGrantTemplate(def) {
  return Object.freeze({
    uid: def.templateUid, id: def.itemId, kind: def.kind,
    nameKo: def.nameKo, atkBonus: 0, defBonus: def.defense,
    visualId: def.visualId,
  });
}
export const INITIAL_GRANT_ITEMS = Object.freeze(
  INITIAL_GRANT_DEFS.map(initialGrantTemplate),
);
export const DEFAULT_CLOTH_TUNIC = INITIAL_GRANT_ITEMS[0];
export const DEFAULT_CLOTH_PANTS = INITIAL_GRANT_ITEMS[1];
export const DEFAULT_CLOTH_SHOES = INITIAL_GRANT_ITEMS[2];
const INITIAL_BY_ID = new Map(INITIAL_GRANT_ITEMS.map((i) => [i.id, i]));

const SLOT_SET = new Set(ALL_SLOTS);
const HEIRLOOM_SET = new Set(HEIRLOOM_ITEM_IDS);
const ITEM_KEYS = ['uid', 'id', 'kind', 'nameKo', 'atkBonus', 'defBonus', 'visualId'];
const STATE_KEYS = [
  'equipped', 'bag', 'totalAtk', 'totalDef', 'visuals',
  'consumedReceiptIds', 'lastHostSerial',
];
const ACTION_INPUT_KEYS = {
  acquire: ['action', 'item', 'hostReceipt'],
  swap_from_bag: ['action', 'bagIndex'],
  unequip: ['action', 'slot'],
};

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

function fail(reason) {
  return Object.freeze({ ok: false, reason });
}

function isValidId(value) {
  return typeof value === 'string' && ID_PATTERN.test(value);
}

function isPlainSnapshotTarget(obj) {
  if (obj === null || typeof obj !== 'object') return false;
  try {
    if (Array.isArray(obj)) return false;
    const proto = Object.getPrototypeOf(obj);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

// plain object를 descriptor snapshot으로 복사한다. getter/setter, 던지는
// Proxy, symbol 키, 비열거 필드는 거부. expectedKeys가 있으면 정확한
// 키 집합을 요구한다.
function snapshotPlainObject(obj, expectedKeys) {
  if (!isPlainSnapshotTarget(obj)) return { ok: false, reason: 'INVALID_OBJECT' };
  let keys;
  try {
    keys = Reflect.ownKeys(obj);
  } catch {
    return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
  }
  if (keys.length > 32) return { ok: false, reason: 'INVALID_OBJECT' };
  const values = Object.create(null);
  for (const key of keys) {
    if (typeof key !== 'string') return { ok: false, reason: 'INVALID_OBJECT' };
    let desc;
    try {
      desc = Object.getOwnPropertyDescriptor(obj, key);
    } catch {
      return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    }
    if (!desc) return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    if (typeof desc.get === 'function' || typeof desc.set === 'function') {
      return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    }
    if (!desc.enumerable) return { ok: false, reason: 'INVALID_OBJECT' };
    values[key] = desc.value;
  }
  if (expectedKeys) {
    if (keys.length !== expectedKeys.length) return { ok: false, reason: 'INVALID_OBJECT' };
    for (const key of expectedKeys) {
      if (!Object.prototype.hasOwnProperty.call(values, key)) {
        return { ok: false, reason: 'INVALID_OBJECT' };
      }
    }
  }
  return { ok: true, values };
}

function snapshotArray(arr, maxLength) {
  let isArr;
  try {
    isArr = Array.isArray(arr);
  } catch {
    return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
  }
  if (!isArr) return { ok: false, reason: 'INVALID_STATE' };
  let proto;
  let lengthDesc;
  let keys;
  try {
    proto = Object.getPrototypeOf(arr);
    lengthDesc = Object.getOwnPropertyDescriptor(arr, 'length');
    keys = Reflect.ownKeys(arr);
  } catch {
    return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
  }
  if (proto !== Array.prototype) return { ok: false, reason: 'INVALID_STATE' };
  if (
    !lengthDesc ||
    typeof lengthDesc.get === 'function' ||
    typeof lengthDesc.set === 'function' ||
    !Number.isInteger(lengthDesc.value) ||
    lengthDesc.value < 0 ||
    lengthDesc.value > maxLength
  ) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  const length = lengthDesc.value;
  if (keys.length !== length + 1) return { ok: false, reason: 'INVALID_STATE' };
  const items = [];
  for (let i = 0; i < length; i += 1) {
    let desc;
    try {
      desc = Object.getOwnPropertyDescriptor(arr, String(i));
    } catch {
      return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    }
    if (!desc) return { ok: false, reason: 'INVALID_STATE' };
    if (typeof desc.get === 'function' || typeof desc.set === 'function') {
      return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
    }
    if (!desc.enumerable) return { ok: false, reason: 'INVALID_STATE' };
    items.push(desc.value);
  }
  return { ok: true, items };
}

// 액션별 정확한 input 키 집합 검증. 알 수 없는 액션/여분 필드 거부.
function snapshotActionInput(input, actionInputKeys) {
  const snap = snapshotPlainObject(input);
  if (!snap.ok) return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
  const action = snap.values.action;
  if (typeof action !== 'string' ||
      !Object.prototype.hasOwnProperty.call(actionInputKeys, action)) {
    return { ok: false, reason: 'INVALID_ACTION' };
  }
  const expectedKeys = actionInputKeys[action];
  const keys = Object.keys(snap.values);
  if (keys.length !== expectedKeys.length ||
      !expectedKeys.every((k) => Object.prototype.hasOwnProperty.call(snap.values, k))) {
    return { ok: false, reason: 'INVALID_INPUT' };
  }
  return { ok: true, action, values: snap.values };
}

function isValidSerial(value) {
  return Number.isSafeInteger(value) && value >= 1;
}

function validateItem(rawItem) {
  const snap = snapshotPlainObject(rawItem, ITEM_KEYS);
  if (!snap.ok) {
    return {
      ok: false,
      reason: snap.reason === 'ACCESSOR_OR_PROXY_FORBIDDEN' ? snap.reason : 'INVALID_ITEM',
    };
  }
  const v = snap.values;
  if (!isValidId(v.uid)) return { ok: false, reason: 'INVALID_ITEM_UID' };
  if (!isValidId(v.id)) return { ok: false, reason: 'INVALID_ITEM_ID' };
  if (typeof v.kind !== 'string' ||
      !Object.prototype.hasOwnProperty.call(ITEM_KIND_SLOTS, v.kind)) {
    return {
      ok: false,
      reason: v.kind === 'accessory' ? 'AMBIGUOUS_ACCESSORY_KIND'
        : v.kind === 'potion' ? 'AMBIGUOUS_POTION_KIND' : 'UNKNOWN_ITEM_KIND',
    };
  }
  if (typeof v.nameKo !== 'string' || v.nameKo.length < 1 || v.nameKo.length > 64 ||
      /[\u0000-\u001f\u007f]/.test(v.nameKo)) {
    return { ok: false, reason: 'INVALID_ITEM_NAME' };
  }
  if (!Number.isInteger(v.atkBonus) || v.atkBonus < 0 || v.atkBonus > MAX_ATK_BONUS ||
      !Number.isInteger(v.defBonus) || v.defBonus < 0 || v.defBonus > MAX_DEF_BONUS) {
    return { ok: false, reason: 'INVALID_ITEM_STATS' };
  }
  if (!isValidId(v.visualId)) return { ok: false, reason: 'INVALID_VISUAL_ID' };
  const initial = INITIAL_BY_ID.get(v.id);
  if (initial && (v.kind !== initial.kind || v.atkBonus !== initial.atkBonus ||
      v.defBonus !== initial.defBonus || v.visualId !== initial.visualId)) {
    return { ok: false, reason: 'INVALID_INITIAL_GRANT_ITEM' };
  }
  if (v.id.indexOf('heirloom') !== -1) {
    if (!HEIRLOOM_SET.has(v.id)) return { ok: false, reason: 'UNKNOWN_HEIRLOOM_ID' };
    if (v.kind !== 'weapon') return { ok: false, reason: 'HEIRLOOM_MUST_BE_WEAPON' };
  }
  return {
    ok: true,
    item: {
      uid: v.uid, id: v.id, kind: v.kind, nameKo: v.nameKo,
      atkBonus: v.atkBonus, defBonus: v.defBonus, visualId: v.visualId,
    },
  };
}

function computeTotals(equipped) {
  let totalAtk = 0;
  let totalDef = 0;
  const visuals = {};
  for (const slot of ALL_SLOTS) {
    const item = equipped[slot];
    if (item) {
      totalAtk += item.atkBonus;
      totalDef += item.defBonus;
      visuals[slot] = item.visualId;
    } else {
      visuals[slot] = null;
    }
  }
  return { totalAtk, totalDef, visuals };
}

function snapshotState(state) {
  const snap = snapshotPlainObject(state, STATE_KEYS);
  if (!snap.ok) {
    return {
      ok: false,
      reason: snap.reason === 'ACCESSOR_OR_PROXY_FORBIDDEN' ? snap.reason : 'INVALID_STATE',
    };
  }
  const v = snap.values;
  const eqSnap = snapshotPlainObject(v.equipped, ALL_SLOTS);
  if (!eqSnap.ok) return { ok: false, reason: 'INVALID_STATE' };
  const visSnap = snapshotPlainObject(v.visuals, ALL_SLOTS);
  if (!visSnap.ok) return { ok: false, reason: 'INVALID_STATE' };
  const bagSnap = snapshotArray(v.bag, MAX_BAG_ITEMS);
  if (!bagSnap.ok) return bagSnap;
  const receiptSnap = snapshotArray(v.consumedReceiptIds, MAX_BAG_ITEMS + ALL_SLOTS.length);
  if (!receiptSnap.ok) return receiptSnap;
  if (!Number.isSafeInteger(v.lastHostSerial) || v.lastHostSerial < 0) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if (!Number.isInteger(v.totalAtk) || !Number.isInteger(v.totalDef)) {
    return { ok: false, reason: 'INVALID_STATE' };
  }

  const equipped = {};
  const seenUids = new Set();
  const seenInitialIds = new Set();
  let itemCount = 0;
  const register = (item) => {
    if (seenUids.has(item.uid)) return false;
    // 카탈로그/host 원장 전에는 초기 지급 3종 외 아이템의 존재 자체가
    // 검증 불가다. 자칭 receipt 원장을 붙인 위조 state도 여기서 막힌다.
    if (!INITIAL_BY_ID.has(item.id) || seenInitialIds.has(item.id)) return false;
    seenUids.add(item.uid);
    seenInitialIds.add(item.id);
    itemCount += 1;
    return true;
  };

  for (const slot of ALL_SLOTS) {
    const raw = eqSnap.values[slot];
    if (raw === null) {
      equipped[slot] = null;
      continue;
    }
    const parsed = validateItem(raw);
    if (!parsed.ok) return { ok: false, reason: 'INVALID_STATE' };
    if (ITEM_KIND_SLOTS[parsed.item.kind].indexOf(slot) === -1) {
      return { ok: false, reason: 'INCONSISTENT_STATE' };
    }
    if (!register(parsed.item)) return { ok: false, reason: 'INCONSISTENT_STATE' };
    equipped[slot] = parsed.item;
  }

  const bag = [];
  for (const raw of bagSnap.items) {
    const parsed = validateItem(raw);
    if (!parsed.ok) return { ok: false, reason: 'INVALID_STATE' };
    if (!register(parsed.item)) return { ok: false, reason: 'INCONSISTENT_STATE' };
    bag.push(parsed.item);
  }

  const consumedReceiptIds = [];
  const seenReceipts = new Set();
  for (const id of receiptSnap.items) {
    if (!isValidId(id) || seenReceipts.has(id)) {
      return { ok: false, reason: 'INCONSISTENT_STATE' };
    }
    seenReceipts.add(id);
    consumedReceiptIds.push(id);
  }
  // 초기 지급 3종이 정확히 1개씩, 소모 receipt·serial은 아직 없어야 한다.
  if (itemCount !== INITIAL_GRANT_ITEMS.length ||
      consumedReceiptIds.length !== 0 || v.lastHostSerial !== 0) {
    return { ok: false, reason: 'INCONSISTENT_STATE' };
  }

  const totals = computeTotals(equipped);
  if (totals.totalAtk !== v.totalAtk || totals.totalDef !== v.totalDef) {
    return { ok: false, reason: 'INCONSISTENT_STATE' };
  }
  for (const slot of ALL_SLOTS) {
    if (visSnap.values[slot] !== totals.visuals[slot]) {
      return { ok: false, reason: 'INCONSISTENT_STATE' };
    }
  }
  return {
    ok: true,
    state: {
      equipped, bag,
      totalAtk: totals.totalAtk, totalDef: totals.totalDef, visuals: totals.visuals,
      consumedReceiptIds, lastHostSerial: v.lastHostSerial,
    },
  };
}

function freezeState(state) {
  for (const slot of ALL_SLOTS) {
    if (state.equipped[slot]) Object.freeze(state.equipped[slot]);
  }
  Object.freeze(state.equipped);
  for (const item of state.bag) Object.freeze(item);
  Object.freeze(state.bag);
  Object.freeze(state.visuals);
  Object.freeze(state.consumedReceiptIds);
  return Object.freeze(state);
}

function okResult(state, events, meta) {
  const result = {
    ok: true, moduleId: MODULE_ID, version: VERSION, verified: false,
    contractId: SHARED_EQUIP_CONTRACT_ID,
    specVersion: SHARED_EQUIP_SPEC_VERSION,
    events: Object.freeze(events), state: freezeState(state),
  };
  if (meta !== undefined) result.meta = Object.freeze(meta);
  return Object.freeze(result);
}

function buildState(equipped, bag, consumedReceiptIds, lastHostSerial) {
  const totals = computeTotals(equipped);
  return {
    equipped, bag,
    totalAtk: totals.totalAtk, totalDef: totals.totalDef, visuals: totals.visuals,
    consumedReceiptIds, lastHostSerial,
  };
}

// 초기 상의·바지·신발 3종 장착 상태(#749 빈 컨테이너와 다름).
// UID는 템플릿 값이며, 호스트가 캐릭터별 UID로 교체해 단일 원장에
// exactly-once 기록하기 전에는 실제 지급이 아니다.
export function createInitialGrantEquipState() {
  try {
    const equipped = {};
    for (const slot of ALL_SLOTS) equipped[slot] = null;
    for (const def of INITIAL_GRANT_DEFS) {
      const template = INITIAL_GRANT_ITEMS.find((item) => item.id === def.itemId);
      equipped[def.slot] = { ...template };
    }
    return okResult(buildState(equipped, [], [], 0), [], {
      boundary: 'initial_grant_state',
      equippedCount: INITIAL_GRANT_DEFS.length,
      grantsInitialItems: true,
      templateUidsMustBeReplacedByHost: true,
      contractId: SHARED_EQUIP_CONTRACT_ID,
      specVersion: SHARED_EQUIP_SPEC_VERSION,
      nextStep: 'host_single_ledger_initial_grant',
    });
  } catch {
    return fail('INTERNAL_FAIL_CLOSED');
  }
}

// 하위호환 alias. 빈 컨테이너가 아니라 초기 3종 장착 상태를 만든다.
export function createEquipState() {
  return createInitialGrantEquipState();
}

// 신규 캐릭터 초기 지급 동기 검증용 projection. 초기 3종만 장착되고
// 가방이 빈 상태가 아니면 거부한다. 소켓 필드가 없어 socketAnchor/
// socketItemId는 null이며, 소켓 동기는 #749 projection이 담당한다.
export function projectInitialGrant(state) {
  try {
    const snap = snapshotState(state);
    if (!snap.ok) return fail(snap.reason);
    const cur = snap.state;
    if (cur.bag.length !== 0) return fail('NOT_INITIAL_GRANT_STATE');
    const grantSlots = new Set(INITIAL_GRANT_DEFS.map((d) => d.slot));
    for (const slot of ALL_SLOTS) {
      if (grantSlots.has(slot) && cur.equipped[slot] === null) {
        return fail('NOT_INITIAL_GRANT_STATE');
      }
      if (!grantSlots.has(slot) && cur.equipped[slot] !== null) {
        return fail('NOT_INITIAL_GRANT_STATE');
      }
    }
    const entries = INITIAL_GRANT_DEFS.map((def) => {
      const item = cur.equipped[def.slot];
      return Object.freeze({
        slot: def.slot, itemId: item.id, uid: item.uid,
        socketAnchor: null, socketItemId: null,
        visualId: item.visualId, defense: item.defBonus,
      });
    });
    return Object.freeze({
      ok: true, verified: false,
      contractId: SHARED_EQUIP_CONTRACT_ID,
      specVersion: SHARED_EQUIP_SPEC_VERSION,
      projection: Object.freeze({
        source: MODULE_ID, entries: Object.freeze(entries),
      }),
    });
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}

// 저장/복원 시 호스트가 호출하는 state 검증. 위조 state는 거부된다.
export function validateEquipState(state) {
  try {
    const snap = snapshotState(state);
    if (!snap.ok) return fail(snap.reason);
    return okResult(snap.state, []);
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}

function validateAcquireReceipt(rawReceipt, item, cur) {
  const snap = snapshotPlainObject(
    rawReceipt, ['id', 'kind', 'serial', 'uid', 'itemId', 'atkBonus', 'defBonus'],
  );
  if (!snap.ok) return { ok: false, reason: 'INVALID_HOST_RECEIPT' };
  const r = snap.values;
  if (!isValidId(r.id) || r.kind !== 'item_acquire' || !isValidSerial(r.serial)) {
    return { ok: false, reason: 'INVALID_HOST_RECEIPT' };
  }
  if (r.uid !== item.uid || r.itemId !== item.id ||
      r.atkBonus !== item.atkBonus || r.defBonus !== item.defBonus) {
    return { ok: false, reason: 'HOST_RECEIPT_MISMATCH' };
  }
  if (cur.consumedReceiptIds.indexOf(r.id) !== -1) {
    return { ok: false, reason: 'DUPLICATE_RECEIPT_ID' };
  }
  if (r.serial <= cur.lastHostSerial) return { ok: false, reason: 'STALE_HOST_SERIAL' };
  return { ok: true, receipt: { id: r.id, serial: r.serial } };
}

export function stepEquip(state, input) {
  try {
    const stateSnap = snapshotState(state);
    if (!stateSnap.ok) return fail(stateSnap.reason);
    const cur = stateSnap.state;
    const inputSnap = snapshotActionInput(input, ACTION_INPUT_KEYS);
    if (!inputSnap.ok) return fail(inputSnap.reason);
    const { action, values: v } = inputSnap;

    const equipped = {};
    for (const slot of ALL_SLOTS) {
      equipped[slot] = cur.equipped[slot] ? { ...cur.equipped[slot] } : null;
    }
    const bag = cur.bag.map((item) => ({ ...item }));
    const events = [];
    let consumedReceiptIds = [...cur.consumedReceiptIds];
    let lastHostSerial = cur.lastHostSerial;

    if (action === 'acquire') {
      const parsed = validateItem(v.item);
      if (!parsed.ok) return fail(parsed.reason);
      const item = parsed.item;
      const receipt = validateAcquireReceipt(v.hostReceipt, item, cur);
      if (!receipt.ok) return fail(receipt.reason);

      const allItems = [...bag];
      for (const slot of ALL_SLOTS) if (equipped[slot]) allItems.push(equipped[slot]);
      if (allItems.some((owned) => owned.uid === item.uid)) {
        return fail('DUPLICATE_ITEM_UID');
      }
      if (INITIAL_BY_ID.has(item.id) &&
          allItems.some((owned) => owned.id === item.id)) {
        return fail('DUPLICATE_INITIAL_GRANT_ITEM');
      }
      if (HEIRLOOM_SET.has(item.id) &&
          allItems.some((owned) => HEIRLOOM_SET.has(owned.id))) {
        return fail('DUPLICATE_HEIRLOOM');
      }

      // P1: receipt 형태·바인딩이 맞아도 자칭일 수 있다. 카탈로그 대조와
      // host 발급·소비 원장이 연결되기 전에는 어떤 아이템도 ok로 만들지
      // 않는다. receipt/serial도 소모하지 않는다.
      return Object.freeze({
        ok: false, reason: UNVERIFIED_REASON, verified: false,
        unverified: Object.freeze([
          'item_catalog', 'host_issuance_ledger', 'host_consumption_ledger',
        ]),
      });
    } else if (action === 'swap_from_bag') {
      const idx = v.bagIndex;
      if (!Number.isInteger(idx) || idx < 0 || idx >= bag.length) {
        return fail('INVALID_BAG_INDEX');
      }
      const incoming = bag[idx];
      const compatible = ITEM_KIND_SLOTS[incoming.kind];
      const emptySlot = compatible.find((slot) => equipped[slot] === null);
      if (emptySlot) {
        equipped[emptySlot] = incoming;
        bag.splice(idx, 1);
        events.push(`EQUIPPED:${emptySlot}:${incoming.id}`);
      } else {
        const slot = compatible[0];
        const previous = equipped[slot];
        equipped[slot] = incoming;
        bag[idx] = previous;
        events.push(`SWAPPED:${slot}:${incoming.id}:${previous.id}`);
      }
    } else if (action === 'unequip') {
      const slot = v.slot;
      if (typeof slot !== 'string' || !SLOT_SET.has(slot)) return fail('UNKNOWN_SLOT');
      if (!equipped[slot]) return fail('SLOT_ALREADY_EMPTY');
      if (bag.length >= MAX_BAG_ITEMS) return fail('BAG_FULL');
      const removed = equipped[slot];
      equipped[slot] = null;
      bag.push(removed);
      events.push(`UNEQUIPPED:${slot}:${removed.id}`);
    }

    events.push('SYNC_STATS_AND_VISUALS');
    return okResult(buildState(equipped, bag, consumedReceiptIds, lastHostSerial), events);
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}
