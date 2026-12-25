// QQQ5: QQQ1~QQQ4 방어구 카탈로그 + items_3d_weapons_pack2.js +
// OOO4(가방·마을·필드 3D 장비 동기화) 통합 매핑 계약.
// 병렬 제작 중인 QQQ1~QQQ4를 import하지 않는다. 통합자가 실제 모듈에서
// 뽑은 매니페스트/카탈로그를 넘기면 이 계약이 기대값과 대조해 fail-closed로
// 검증한다. 기대 파일명이 실제 파일명과 다르면 통과가 아니라 거부되며,
// 계약을 먼저 갱신해야 한다(조용한 이름 변경 금지).
// 순수 ES module. 브라우저 전역·난수·타이머·네트워크·I/O 없음.
// 모듈 QA 통과는 본편 통합·실기기 검증이 아니다(VERIFICATION_LEVELS 참조).

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa', integration: 'unverified', device: 'unverified',
});

// 4직업 고정. archer/paladin은 별칭이 아니라 명시적 거부 대상이다.
export const CLASSES = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
export const REJECTED_CLASSES = Object.freeze(['archer', 'paladin']);

// 등급과 등급별 방어력 상한(계약 가설 수치, 밸런스 확정 아님).
export const GRADES = Object.freeze([
  Object.freeze({ id: 'common', order: 1, defenseCap: 20 }),
  Object.freeze({ id: 'magic', order: 2, defenseCap: 40 }),
  Object.freeze({ id: 'rare', order: 3, defenseCap: 70 }),
  Object.freeze({ id: 'epic', order: 4, defenseCap: 110 }),
  Object.freeze({ id: 'legendary', order: 5, defenseCap: 160 }),
]);

// 슬롯별 기대 개수와 소켓(부착점) 집합. 소켓 집합은 슬롯마다 서로 겹치지
// 않으며(유일성), 아이템 내 중복 소켓도 거부한다. 유일한 예외는 무기팩의
// 양손/쌍검 정책이 L_ShieldSocket의 방패 표시를 억제하는 경우뿐이다.
// 망토(cape)는 카탈로그 개수에 들지 않는 외형 전용이다.
export const SLOT_CONTRACTS = Object.freeze({
  helm: Object.freeze({ count: 6, moduleId: 'QQQ1', sockets: Object.freeze(['HelmetSocket']), cosmeticOnly: false, savedSlot: true }),
  armor: Object.freeze({ count: 6, moduleId: 'QQQ2', sockets: Object.freeze(['L_PauldronSocket', 'R_PauldronSocket']), cosmeticOnly: false, savedSlot: true }),
  shield: Object.freeze({ count: 6, moduleId: 'QQQ3', sockets: Object.freeze(['L_ShieldSocket']), cosmeticOnly: false, savedSlot: true }),
  gloves: Object.freeze({ count: 4, moduleId: 'QQQ4', sockets: Object.freeze(['L_HandSocket', 'R_HandSocket']), cosmeticOnly: false, savedSlot: true }),
  boots: Object.freeze({ count: 4, moduleId: 'QQQ4', sockets: Object.freeze(['L_FootSocket', 'R_FootSocket']), cosmeticOnly: false, savedSlot: true }),
  weapon: Object.freeze({ count: 6, moduleId: 'WEAPONS_PACK2', sockets: Object.freeze(['R_SwordSocket']), cosmeticOnly: false, savedSlot: true }),
  cape: Object.freeze({ count: 0, moduleId: null, sockets: Object.freeze(['CapeSocket']), cosmeticOnly: true, savedSlot: false }),
});
export const ARMOR_SLOTS = Object.freeze(['helm', 'armor', 'shield', 'gloves', 'boots']);
export const ARMOR_ITEM_TOTAL = 26; // 투구6+갑옷6+방패6+장갑4+장화4

// 통합자 매니페스트 기대값: 순서·id·파일명·범주·개수 전부 일치해야 한다.
export const EXPECTED_MODULES = Object.freeze([
  Object.freeze({ id: 'QQQ1', file: 'helm_shapes_v49.js', category: 'helm', count: 6 }),
  Object.freeze({ id: 'QQQ2', file: 'armor_shapes_v49.js', category: 'armor', count: 6 }),
  Object.freeze({ id: 'QQQ3', file: 'shield_shapes_v49.js', category: 'shield', count: 6 }),
  Object.freeze({ id: 'QQQ4', file: 'boots_gloves_shapes_v49.js', category: 'gloves_boots', count: 8 }),
  Object.freeze({ id: 'WEAPONS_PACK2', file: 'items_3d_weapons_pack2.js', category: 'weapon', count: 6 }),
  Object.freeze({ id: 'OOO4', file: 'bag_field_3d_equip_sync_v49.js', category: 'equip-sync', count: 0 }),
]);

// 무기팩2 6종 매핑 기대값(팩 정의의 hands/정책/방패 억제와 1:1).
export const EXPECTED_WEAPONS = Object.freeze([
  Object.freeze({ id: 'hellfire_axe', hands: 2, socketPolicy: 'two_hand_main_shield_suppressed', suppressShield: true, sockets: Object.freeze(['R_SwordSocket']) }),
  Object.freeze({ id: 'frost_scythe', hands: 2, socketPolicy: 'two_hand_main_shield_suppressed', suppressShield: true, sockets: Object.freeze(['R_SwordSocket']) }),
  Object.freeze({ id: 'holy_light_mace', hands: 1, socketPolicy: 'single_hand_main', suppressShield: false, sockets: Object.freeze(['R_SwordSocket']) }),
  Object.freeze({ id: 'dark_crossbow', hands: 2, socketPolicy: 'two_hand_main_shield_suppressed', suppressShield: true, sockets: Object.freeze(['R_SwordSocket']) }),
  Object.freeze({ id: 'lightning_staff', hands: 1, socketPolicy: 'single_hand_main', suppressShield: false, sockets: Object.freeze(['R_SwordSocket']) }),
  Object.freeze({ id: 'blood_pact_twin_swords', hands: 2, socketPolicy: 'dual_wield_both_hands_shield_suppressed', suppressShield: true, sockets: Object.freeze(['R_SwordSocket', 'L_ShieldSocket']) }),
]);

// OOO4 가방 3D 동기화 매핑 기대값.
export const EXPECTED_BAG_SYNC = Object.freeze({
  file: 'bag_field_3d_equip_sync_v49.js',
  slots: Object.freeze(['weapon', 'shield', 'helm', 'armor', 'gloves', 'boots', 'ring', 'amulet']),
  syncTargets: Object.freeze(['bag3d', 'town3d', 'field3d']),
  capeCosmeticOnly: true,
  capeSavedSlot: false,
  atomicSave: Object.freeze(['equipped', 'appearanceVersion', 'processedEventIds']),
  duplicateEvent: 'idempotent',
});

const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, ...extra });
const MAX_ABS_NUMBER = 1_000_000; // 거대수치 거부 상한(개수/방어력 등 전부)
const MAX_STRING = 200;
const MAX_DEPTH = 8;
const PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// descriptor 스냅샷: 접근자를 호출하지 않고 own 데이터 프로퍼티만 복사한다.
// sparse 배열, 심볼/비열거 키, 프로토타입 키, 순환, 클래스 인스턴스,
// 비유한·거대 수치, 과길 문자열은 전부 undefined로 fail-closed.
function snap(v, d = 0, seen = new Set()) {
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v === 'string') return v.length <= MAX_STRING ? v : undefined;
  if (typeof v === 'number') {
    return Number.isFinite(v) && Math.abs(v) <= MAX_ABS_NUMBER ? v : undefined;
  }
  if (typeof v !== 'object' || d > MAX_DEPTH || seen.has(v)) return undefined;
  seen.add(v);
  try {
    const ownKeys = Reflect.ownKeys(v);
    if (ownKeys.some((k) => typeof k !== 'string')) return undefined;
    if (Array.isArray(v)) {
      // sparse/추가 프로퍼티 거부: own 키는 인덱스 + length뿐이어야 한다.
      if (ownKeys.length !== v.length + 1) return undefined;
      const out = [];
      for (let i = 0; i < v.length; i++) {
        const desc = Object.getOwnPropertyDescriptor(v, i);
        if (!desc || !('value' in desc) || !desc.enumerable) return undefined;
        const s = snap(desc.value, d + 1, seen);
        if (s === undefined) return undefined;
        out.push(s);
      }
      return out;
    }
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) return undefined;
    const out = {};
    for (const k of ownKeys) {
      if (PROTO_KEYS.has(k)) return undefined;
      const desc = Object.getOwnPropertyDescriptor(v, k);
      if (!desc || !('value' in desc) || !desc.enumerable) return undefined;
      const s = snap(desc.value, d + 1, seen);
      if (s === undefined) return undefined;
      out[k] = s;
    }
    return out;
  } catch {
    return undefined; // 프록시 등 descriptor 접근 실패도 fail-closed
  } finally {
    seen.delete(v);
  }
}
const input = (v) => {
  const s = snap(v);
  return s && typeof s === 'object' && !Array.isArray(s) ? s : null;
};
const isId = (v) => typeof v === 'string' && /^[a-z][a-z0-9_]{2,63}$/.test(v);
const exactKeys = (obj, keys) => {
  const ks = Object.keys(obj);
  return ks.length === keys.length && keys.every((k) => ks.includes(k));
};
const sameList = (a, b) => Array.isArray(a) && a.length === b.length
  && a.every((x, i) => x === b[i]);

function checkClasses(classes) {
  if (!Array.isArray(classes) || classes.length === 0 || classes.length > CLASSES.length) {
    return 'class-shape';
  }
  if (new Set(classes).size !== classes.length) return 'duplicate-class';
  for (const c of classes) {
    if (REJECTED_CLASSES.includes(c)) return 'class-rejected';
    if (!CLASSES.includes(c)) return 'class-unknown';
  }
  return null;
}

// 1) 통합자 매니페스트: 기대 모듈 6건과 순서·파일명·범주·개수 완전 일치.
export function validateQqqManifest(raw) {
  const c = snap(raw);
  if (!Array.isArray(c) || c.length !== EXPECTED_MODULES.length) return fail('manifest-shape');
  const files = new Set();
  const ids = new Set();
  for (const [i, x] of c.entries()) {
    const e = EXPECTED_MODULES[i];
    if (!x || typeof x !== 'object' || Array.isArray(x)
      || !exactKeys(x, ['id', 'file', 'category', 'count'])) return fail('manifest-entry');
    if (files.has(x.file) || ids.has(x.id)) return fail('duplicate-module');
    files.add(x.file); ids.add(x.id);
    if (x.id !== e.id || x.file !== e.file || x.category !== e.category || x.count !== e.count) {
      return fail('manifest-tampered', { moduleId: e.id });
    }
  }
  return Object.freeze({ ok: true, moduleCount: EXPECTED_MODULES.length, armorItemTotal: ARMOR_ITEM_TOTAL });
}

// 2) 방어구 카탈로그 26종: 슬롯별 개수, id 유일성, 소켓 집합 일치/유일성,
//    등급·방어력 상한, 직업 제한, 망토·외형전용 혼입 거부.
export function validateArmorCatalog(raw) {
  const c = snap(raw);
  if (!Array.isArray(c) || c.length !== ARMOR_ITEM_TOTAL) return fail('catalog-shape');
  const ids = new Set();
  const counts = { helm: 0, armor: 0, shield: 0, gloves: 0, boots: 0 };
  const socketOwner = new Map(); // 소켓 -> 슬롯 (슬롯 간 소켓 재사용 거부)
  for (const x of c) {
    if (!x || typeof x !== 'object' || Array.isArray(x)
      || !exactKeys(x, ['id', 'moduleId', 'slot', 'sockets', 'grade', 'classes', 'defense', 'cosmeticOnly'])) {
      return fail('catalog-entry');
    }
    if (!isId(x.id)) return fail('item-id');
    if (ids.has(x.id)) return fail('duplicate-item', { itemId: x.id });
    ids.add(x.id);
    if (x.slot === 'cape') return fail('cape-in-catalog', { itemId: x.id });
    const contract = SLOT_CONTRACTS[x.slot];
    if (!contract || !ARMOR_SLOTS.includes(x.slot)) return fail('slot-unknown', { itemId: x.id });
    if (x.moduleId !== contract.moduleId) return fail('module-mismatch', { itemId: x.id });
    if (x.cosmeticOnly !== false) return fail('armor-cosmetic-only', { itemId: x.id });
    if (!Array.isArray(x.sockets) || new Set(x.sockets).size !== x.sockets.length) {
      return fail('duplicate-socket', { itemId: x.id });
    }
    if (!sameList(x.sockets, contract.sockets)) return fail('socket-mismatch', { itemId: x.id });
    for (const s of x.sockets) {
      const owner = socketOwner.get(s);
      if (owner && owner !== x.slot) return fail('socket-reused', { itemId: x.id });
      socketOwner.set(s, x.slot);
    }
    const grade = GRADES.find((g) => g.id === x.grade);
    if (!grade) return fail('grade-unknown', { itemId: x.id });
    if (!Number.isSafeInteger(x.defense) || x.defense < 0 || x.defense > grade.defenseCap) {
      return fail('defense-out-of-range', { itemId: x.id });
    }
    const classErr = checkClasses(x.classes);
    if (classErr) return fail(classErr, { itemId: x.id });
    counts[x.slot] += 1;
  }
  for (const slot of ARMOR_SLOTS) {
    if (counts[slot] !== SLOT_CONTRACTS[slot].count) {
      return fail('slot-count', { slot, expected: SLOT_CONTRACTS[slot].count, actual: counts[slot] });
    }
  }
  return Object.freeze({ ok: true, total: ARMOR_ITEM_TOTAL, counts: Object.freeze(counts) });
}

// 3) 무기팩2 매핑: 6종 id/손/정책/방패 억제/소켓 완전 일치, 순서 무관하되
//    중복·누락·변조 거부. 쌍검만 L_ShieldSocket을 쓰며 방패를 억제한다.
export function validateWeaponPackMapping(raw) {
  const c = snap(raw);
  if (!Array.isArray(c) || c.length !== EXPECTED_WEAPONS.length) return fail('weapon-shape');
  const byId = new Map();
  for (const x of c) {
    if (!x || typeof x !== 'object' || Array.isArray(x)
      || !exactKeys(x, ['id', 'slot', 'hands', 'socketPolicy', 'suppressShield', 'sockets', 'classes'])) {
      return fail('weapon-entry');
    }
    if (byId.has(x.id)) return fail('duplicate-weapon', { itemId: x.id });
    byId.set(x.id, x);
    if (x.slot !== 'weapon') return fail('weapon-slot', { itemId: x.id });
    const classErr = checkClasses(x.classes);
    if (classErr) return fail(classErr, { itemId: x.id });
  }
  for (const e of EXPECTED_WEAPONS) {
    const x = byId.get(e.id);
    if (!x) return fail('weapon-missing', { itemId: e.id });
    if (x.hands !== e.hands || x.socketPolicy !== e.socketPolicy
      || x.suppressShield !== e.suppressShield || !sameList(x.sockets, e.sockets)) {
      return fail('weapon-tampered', { itemId: e.id });
    }
    if (new Set(x.sockets).size !== x.sockets.length) return fail('duplicate-socket', { itemId: e.id });
  }
  return Object.freeze({ ok: true, total: EXPECTED_WEAPONS.length, shieldSuppressedBy: Object.freeze(EXPECTED_WEAPONS.filter((w) => w.suppressShield).map((w) => w.id)) });
}

// 4) OOO4 가방 동기화 매핑: 저장 슬롯/동기화 대상/망토 외형전용/원자 저장 일치.
export function validateBagSyncMapping(raw) {
  const a = input(raw);
  if (!a || !exactKeys(a, Object.keys(EXPECTED_BAG_SYNC))) return fail('bag-sync-shape');
  if (a.file !== EXPECTED_BAG_SYNC.file
    || !sameList(a.slots, EXPECTED_BAG_SYNC.slots)
    || !sameList(a.syncTargets, EXPECTED_BAG_SYNC.syncTargets)
    || a.capeCosmeticOnly !== true || a.capeSavedSlot !== false
    || !sameList(a.atomicSave, EXPECTED_BAG_SYNC.atomicSave)
    || a.duplicateEvent !== 'idempotent') return fail('bag-sync-tampered');
  // 방어구 5슬롯+무기가 OOO4 저장 슬롯에 전부 있어야 동기화가 성립한다.
  for (const slot of [...ARMOR_SLOTS, 'weapon']) {
    if (!a.slots.includes(slot)) return fail('bag-sync-slot-missing', { slot });
  }
  if (a.slots.includes('cape')) return fail('cape-saved-slot');
  return Object.freeze({ ok: true, syncTargets: EXPECTED_BAG_SYNC.syncTargets });
}

// 5) 단일 장착 매핑 계획: 직업/슬롯/소켓/망토 규칙. 저장 슬롯 여부와
//    동기화 대상을 분리해 돌려준다(망토는 외형만, 저장 슬롯 없음).
export function planEquipMapping(raw) {
  const a = input(raw);
  if (!a || !exactKeys(a, ['itemId', 'slot', 'sockets', 'classId', 'classes', 'cosmeticOnly', 'defense'])) {
    return fail('input-shape');
  }
  if (!isId(a.itemId)) return fail('item-id');
  if (REJECTED_CLASSES.includes(a.classId)) return fail('class-rejected', { classId: a.classId });
  if (!CLASSES.includes(a.classId)) return fail('class-unknown', { classId: a.classId });
  const classErr = checkClasses(a.classes);
  if (classErr) return fail(classErr);
  const contract = SLOT_CONTRACTS[a.slot];
  if (!contract) return fail('slot-unknown');
  if (!Array.isArray(a.sockets) || new Set(a.sockets).size !== a.sockets.length) {
    return fail('duplicate-socket');
  }
  if (!sameList(a.sockets, contract.sockets)) return fail('socket-mismatch');
  if (!a.classes.includes(a.classId)) return fail('class-not-allowed', { classId: a.classId });
  if (a.slot === 'cape') {
    if (a.cosmeticOnly !== true || a.defense !== 0) return fail('cape-not-cosmetic-only');
    return Object.freeze({
      ok: true, itemId: a.itemId, slot: 'cape', cosmeticOnly: true, savedSlot: false,
      sockets: contract.sockets, syncTargets: EXPECTED_BAG_SYNC.syncTargets,
    });
  }
  if (a.cosmeticOnly !== false) return fail('armor-cosmetic-only');
  if (!Number.isSafeInteger(a.defense) || a.defense < 0 || a.defense > GRADES[GRADES.length - 1].defenseCap) {
    return fail('defense-out-of-range');
  }
  return Object.freeze({
    ok: true, itemId: a.itemId, slot: a.slot, cosmeticOnly: false, savedSlot: true,
    sockets: contract.sockets, syncTargets: EXPECTED_BAG_SYNC.syncTargets,
    atomicSave: EXPECTED_BAG_SYNC.atomicSave,
  });
}

// 6) 통합 계약: 매니페스트+카탈로그+무기팩+가방동기화를 한 번에 검증.
//    카탈로그 id와 무기 id의 전역 중복도 거부한다.
export function planQqqContract(raw) {
  const a = input(raw);
  if (!a || !exactKeys(a, ['manifest', 'armorItems', 'weapons', 'bagSync'])) return fail('input-shape');
  const manifest = validateQqqManifest(a.manifest);
  if (!manifest.ok) return manifest;
  const catalog = validateArmorCatalog(a.armorItems);
  if (!catalog.ok) return catalog;
  const weapons = validateWeaponPackMapping(a.weapons);
  if (!weapons.ok) return weapons;
  const bagSync = validateBagSyncMapping(a.bagSync);
  if (!bagSync.ok) return bagSync;
  const armorIds = new Set(a.armorItems.map((x) => x.id));
  for (const w of a.weapons) {
    if (armorIds.has(w.id)) return fail('duplicate-item-global', { itemId: w.id });
  }
  return Object.freeze({
    ok: true,
    moduleCount: manifest.moduleCount,
    armorTotal: catalog.total,
    counts: catalog.counts,
    weaponTotal: weapons.total,
    classes: CLASSES,
    verification: VERIFICATION_LEVELS,
  });
}

// 7) 게이트 분리: 모듈 QA / 본편 통합 / 실기기는 서로 대신할 수 없다.
export function planQqqGate(raw) {
  const a = input(raw);
  if (!a || !exactKeys(a, ['moduleQaPassed', 'integrationVerified', 'deviceVerified'])
    || typeof a.moduleQaPassed !== 'boolean'
    || typeof a.integrationVerified !== 'boolean'
    || typeof a.deviceVerified !== 'boolean') return fail('input-shape');
  return Object.freeze({
    ok: true,
    moduleReady: a.moduleQaPassed,
    integrationReady: a.moduleQaPassed && a.integrationVerified,
    releaseReady: a.moduleQaPassed && a.integrationVerified && a.deviceVerified,
    verification: VERIFICATION_LEVELS,
  });
}
