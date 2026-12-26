// ai_mount_old_warhorse_v1 — v1.1.0
//
// v1.1.0 (닷 반례 보완):
// - bossId 문자열만으로는 해금되지 않는다. unlock_after_boss는 host receipt
//   {id, kind:'boss_defeated', serial, bossId:'scout_captain',
//   zoneId:'watchtower'} 필수(실제 격파·지역 바인딩).
// - summon/mount/dismount/enter_village/leave_village도 host receipt
//   {id, kind:'mount_host_state', serial, action, inVillage, zoneId} 필수.
//   inVillage는 strict boolean이어야 하고('true'/1 거부) zoneId allow-list와
//   일치해야 한다(마을 zone <-> inVillage:true). serial은 단조 증가만
//   허용되어 같은 receipt 재사용/역행이 거부된다(중복 방어).
// - 중복 소환/탑승은 ALREADY_SUMMONED/ALREADY_MOUNTED로 거부(중복 이벤트 없음).
// - 마을 진입 시 자동 하차 + 소환 해제. 마을 안 소환/탑승 거부.
// - state는 descriptor snapshot + 불변식 검증: mounted=>unlocked&&summoned
//   &&!inVillage, summoned=>unlocked&&!inVillage, speedMultiplier는 mounted와
//   정확히 연동, unlocked<=>unlockReceiptId 존재. 위조 state/getter/
//   revoked Proxy는 예외 없이 {ok:false}.
// - 본편 탑승 시스템 배선·실기기 검증은 미검증(README 참조).

export const MODULE_ID = 'ai_mount_old_warhorse_v1';
export const VERSION = '1.1.0';

export const MOUNT_ID = 'old_warhorse';
export const UNLOCK_BOSS_ID = 'scout_captain';
export const UNLOCK_ZONE_ID = 'watchtower';
export const MOUNT_SPEED_MULT = 1.65;

export const VILLAGE_ZONE_IDS = Object.freeze(['village', 'village_square']);
export const FIELD_ZONE_IDS = Object.freeze([
  'hunting_field', 'meadow', 'pinehill', 'watchtower', 'east_field',
  'dungeon_wolf_den', 'dungeon_ore_vein', 'dungeon_crypt', 'boss_arena',
]);

const VILLAGE_ZONE_SET = new Set(VILLAGE_ZONE_IDS);
const FIELD_ZONE_SET = new Set(FIELD_ZONE_IDS);
const STATE_KEYS = [
  'mountId', 'unlocked', 'summoned', 'mounted', 'inVillage',
  'speedMultiplier', 'unlockReceiptId', 'lastHostSerial',
];
const ACTION_INPUT_KEYS = {
  unlock_after_boss: ['action', 'hostReceipt'],
  summon: ['action', 'hostReceipt'],
  mount: ['action', 'hostReceipt'],
  dismount: ['action', 'hostReceipt'],
  enter_village: ['action', 'hostReceipt'],
  leave_village: ['action', 'hostReceipt'],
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

function snapshotState(state) {
  const snap = snapshotPlainObject(state, STATE_KEYS);
  if (!snap.ok) {
    return {
      ok: false,
      reason: snap.reason === 'ACCESSOR_OR_PROXY_FORBIDDEN' ? snap.reason : 'INVALID_STATE',
    };
  }
  const v = snap.values;
  if (v.mountId !== MOUNT_ID) return { ok: false, reason: 'INVALID_STATE' };
  for (const key of ['unlocked', 'summoned', 'mounted', 'inVillage']) {
    if (typeof v[key] !== 'boolean') return { ok: false, reason: 'INVALID_STATE' };
  }
  if (!Number.isSafeInteger(v.lastHostSerial) || v.lastHostSerial < 0) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if (v.unlocked) {
    if (!isValidId(v.unlockReceiptId)) return { ok: false, reason: 'INCONSISTENT_STATE' };
  } else if (v.unlockReceiptId !== null) {
    return { ok: false, reason: 'INCONSISTENT_STATE' };
  }
  if (v.mounted && !(v.unlocked && v.summoned && !v.inVillage)) {
    return { ok: false, reason: 'INCONSISTENT_STATE' };
  }
  if (v.summoned && !(v.unlocked && !v.inVillage)) {
    return { ok: false, reason: 'INCONSISTENT_STATE' };
  }
  if (v.speedMultiplier !== (v.mounted ? MOUNT_SPEED_MULT : 1.0)) {
    return { ok: false, reason: 'INCONSISTENT_STATE' };
  }
  if (v.lastHostSerial === 0 && v.unlocked) {
    return { ok: false, reason: 'INCONSISTENT_STATE' };
  }
  return {
    ok: true,
    state: {
      mountId: MOUNT_ID,
      unlocked: v.unlocked, summoned: v.summoned, mounted: v.mounted,
      inVillage: v.inVillage,
      speedMultiplier: v.mounted ? MOUNT_SPEED_MULT : 1.0,
      unlockReceiptId: v.unlockReceiptId,
      lastHostSerial: v.lastHostSerial,
    },
  };
}

function okResult(state, events) {
  return Object.freeze({
    ok: true, moduleId: MODULE_ID, version: VERSION,
    events: Object.freeze(events), state: Object.freeze(state),
  });
}

export function createMountState() {
  try {
    return okResult({
      mountId: MOUNT_ID, unlocked: false, summoned: false, mounted: false,
      inVillage: true, speedMultiplier: 1.0, unlockReceiptId: null, lastHostSerial: 0,
    }, []);
  } catch {
    return fail('INTERNAL_FAIL_CLOSED');
  }
}

export function validateMountState(state) {
  try {
    const snap = snapshotState(state);
    if (!snap.ok) return fail(snap.reason);
    return okResult(snap.state, []);
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}

function validateReceipt(rawReceipt, action, cur) {
  if (action === 'unlock_after_boss') {
    const snap = snapshotPlainObject(
      rawReceipt, ['id', 'kind', 'serial', 'bossId', 'zoneId'],
    );
    if (!snap.ok) return { ok: false, reason: 'INVALID_HOST_RECEIPT' };
    const r = snap.values;
    if (!isValidId(r.id) || r.kind !== 'boss_defeated' || !isValidSerial(r.serial)) {
      return { ok: false, reason: 'INVALID_HOST_RECEIPT' };
    }
    if (r.bossId !== UNLOCK_BOSS_ID) return { ok: false, reason: 'WRONG_BOSS_ID' };
    if (r.zoneId !== UNLOCK_ZONE_ID) return { ok: false, reason: 'WRONG_UNLOCK_ZONE' };
    if (r.serial <= cur.lastHostSerial) return { ok: false, reason: 'STALE_HOST_SERIAL' };
    return { ok: true, receipt: { id: r.id, serial: r.serial } };
  }
  const snap = snapshotPlainObject(
    rawReceipt, ['id', 'kind', 'serial', 'action', 'inVillage', 'zoneId'],
  );
  if (!snap.ok) return { ok: false, reason: 'INVALID_HOST_RECEIPT' };
  const r = snap.values;
  if (!isValidId(r.id) || r.kind !== 'mount_host_state' || !isValidSerial(r.serial)) {
    return { ok: false, reason: 'INVALID_HOST_RECEIPT' };
  }
  if (r.action !== action) return { ok: false, reason: 'HOST_RECEIPT_MISMATCH' };
  if (typeof r.inVillage !== 'boolean') {
    return { ok: false, reason: 'INVALID_IN_VILLAGE_FLAG' };
  }
  const zoneIsVillage = VILLAGE_ZONE_SET.has(r.zoneId);
  const zoneIsField = FIELD_ZONE_SET.has(r.zoneId);
  if (!zoneIsVillage && !zoneIsField) return { ok: false, reason: 'UNKNOWN_ZONE' };
  if (zoneIsVillage !== r.inVillage) return { ok: false, reason: 'HOST_RECEIPT_MISMATCH' };
  if (r.serial <= cur.lastHostSerial) return { ok: false, reason: 'STALE_HOST_SERIAL' };
  return {
    ok: true,
    receipt: { id: r.id, serial: r.serial, inVillage: r.inVillage, zoneId: r.zoneId },
  };
}

export function stepMount(state, input) {
  try {
    const stateSnap = snapshotState(state);
    if (!stateSnap.ok) return fail(stateSnap.reason);
    const cur = stateSnap.state;
    const inputSnap = snapshotActionInput(input, ACTION_INPUT_KEYS);
    if (!inputSnap.ok) return fail(inputSnap.reason);
    const { action, values: v } = inputSnap;

    const receiptResult = validateReceipt(v.hostReceipt, action, cur);
    if (!receiptResult.ok) return fail(receiptResult.reason);
    const receipt = receiptResult.receipt;

    let { unlocked, summoned, mounted, inVillage, unlockReceiptId } = cur;
    const events = [];

    if (action === 'unlock_after_boss') {
      if (unlocked) return fail('ALREADY_UNLOCKED');
      unlocked = true;
      unlockReceiptId = receipt.id;
      events.push('MOUNT_UNLOCKED:old_warhorse');
    } else if (action === 'summon') {
      if (!unlocked) return fail('MOUNT_LOCKED');
      if (receipt.inVillage) return fail('CANNOT_SUMMON_IN_VILLAGE');
      if (summoned) return fail('ALREADY_SUMMONED');
      inVillage = false;
      summoned = true;
      events.push('MOUNT_SUMMONED');
    } else if (action === 'mount') {
      if (!unlocked) return fail('MOUNT_LOCKED');
      if (receipt.inVillage) return fail('VILLAGE_NO_MOUNT');
      if (!summoned) return fail('NOT_SUMMONED');
      if (mounted) return fail('ALREADY_MOUNTED');
      inVillage = false;
      mounted = true;
      events.push('MOUNTED');
    } else if (action === 'dismount') {
      if (!mounted) return fail('NOT_MOUNTED');
      if (receipt.inVillage) return fail('HOST_RECEIPT_MISMATCH');
      inVillage = false;
      mounted = false;
      events.push('DISMOUNTED');
    } else if (action === 'enter_village') {
      if (!receipt.inVillage) return fail('HOST_RECEIPT_MISMATCH');
      inVillage = true;
      if (mounted) {
        mounted = false;
        events.push('AUTO_DISMOUNT_VILLAGE');
      }
      summoned = false;
      events.push('ENTERED_VILLAGE');
    } else if (action === 'leave_village') {
      if (receipt.inVillage) return fail('HOST_RECEIPT_MISMATCH');
      if (!inVillage && !summoned && !mounted) {
        // 이미 마을 밖: 상태 변화 없이 receipt만 소모하지 않고 거부한다.
        return fail('ALREADY_OUTSIDE_VILLAGE');
      }
      inVillage = false;
      events.push('LEFT_VILLAGE');
    }

    return okResult({
      mountId: MOUNT_ID, unlocked, summoned, mounted, inVillage,
      speedMultiplier: mounted ? MOUNT_SPEED_MULT : 1.0,
      unlockReceiptId, lastHostSerial: receipt.serial,
    }, events);
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}
