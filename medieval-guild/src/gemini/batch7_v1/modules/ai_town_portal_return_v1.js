// ai_town_portal_return_v1 — v1.1.0
//
// v1.1.0 (닷 반례 보완):
// - zone allow-list: 출발 zone은 PORTAL_SOURCE_ZONE_IDS만 허용.
//   'unknown'/누락/비문자열은 채널 시작 거부, 마을 zone은 ALREADY_IN_VILLAGE.
// - 채널 시작·피격·쿨다운 진행(tick)은 전부 host receipt 필수:
//   {id, kind:'portal_host_state', serial, action, ...바인딩 값}.
//   start는 currentZone+cooldownRemainingSec, take_damage는 damage(>0),
//   tick은 dt가 receipt와 정확히 일치해야 하고 serial 단조 증가만 허용.
// - dt는 0<dt<=1초. dt=0/거대 dt 한 방 전송 불가.
// - 위조 state 거부: channeling이면 elapsed<3·cooldown=0·channelReceiptId
//   존재·lastZoneId가 출발 zone, 아니면 elapsed=0·channelReceiptId=null.
//   returnSpawn은 정본 좌표와 정확히 일치해야 한다. 저장/복원 시
//   validateTownPortalState로 검증한다(저장 receipt 계약).
// - 복귀 좌표 정본: VILLAGE_RETURN_SPAWN (0,0) village_square.
//   main 광장 좌표와의 정합·본편 배선·실기기는 미검증(README 참조).

export const MODULE_ID = 'ai_town_portal_return_v1';
export const VERSION = '1.1.0';

export const CHANNEL_DURATION_SEC = 3.0;
export const PORTAL_COOLDOWN_SEC = 30.0;
export const MAX_TICK_DT_SEC = 1.0;
export const VILLAGE_RETURN_SPAWN = Object.freeze({ x: 0, z: 0, zoneId: 'village_square' });

export const PORTAL_SOURCE_ZONE_IDS = Object.freeze([
  'hunting_field', 'meadow', 'pinehill', 'watchtower', 'east_field',
  'dungeon_wolf_den', 'dungeon_ore_vein', 'dungeon_crypt', 'boss_arena',
]);
export const VILLAGE_ZONE_IDS = Object.freeze(['village', 'village_square']);

const SOURCE_ZONE_SET = new Set(PORTAL_SOURCE_ZONE_IDS);
const VILLAGE_ZONE_SET = new Set(VILLAGE_ZONE_IDS);
const STATE_KEYS = [
  'channeling', 'channelElapsedSec', 'cooldownRemainingSec', 'lastZoneId',
  'returnSpawn', 'channelReceiptId', 'lastHostSerial',
];
const ACTION_INPUT_KEYS = {
  start_channel: ['action', 'currentZone', 'hostReceipt'],
  take_damage: ['action', 'hostReceipt'],
  tick: ['action', 'dt', 'hostReceipt'],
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

function isBoundedNumber(value, min, max) {
  return typeof value === 'number' && Number.isFinite(value) &&
    value >= min && value <= max && !Object.is(value, -0);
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
  if (typeof v.channeling !== 'boolean') return { ok: false, reason: 'INVALID_STATE' };
  if (!isBoundedNumber(v.channelElapsedSec, 0, CHANNEL_DURATION_SEC) ||
      v.channelElapsedSec >= CHANNEL_DURATION_SEC) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if (!isBoundedNumber(v.cooldownRemainingSec, 0, PORTAL_COOLDOWN_SEC)) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if (!SOURCE_ZONE_SET.has(v.lastZoneId) && !VILLAGE_ZONE_SET.has(v.lastZoneId)) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  if (!Number.isSafeInteger(v.lastHostSerial) || v.lastHostSerial < 0) {
    return { ok: false, reason: 'INVALID_STATE' };
  }
  const spawnSnap = snapshotPlainObject(v.returnSpawn, ['x', 'z', 'zoneId']);
  if (!spawnSnap.ok ||
      spawnSnap.values.x !== VILLAGE_RETURN_SPAWN.x ||
      spawnSnap.values.z !== VILLAGE_RETURN_SPAWN.z ||
      spawnSnap.values.zoneId !== VILLAGE_RETURN_SPAWN.zoneId) {
    return { ok: false, reason: 'INCONSISTENT_STATE' };
  }

  if (v.channeling) {
    if (!isValidId(v.channelReceiptId) ||
        v.cooldownRemainingSec !== 0 ||
        !SOURCE_ZONE_SET.has(v.lastZoneId)) {
      return { ok: false, reason: 'INCONSISTENT_STATE' };
    }
  } else {
    if (v.channelElapsedSec !== 0 || v.channelReceiptId !== null) {
      return { ok: false, reason: 'INCONSISTENT_STATE' };
    }
  }
  if (v.cooldownRemainingSec > 0 && v.lastZoneId !== 'village_square') {
    return { ok: false, reason: 'INCONSISTENT_STATE' };
  }

  return {
    ok: true,
    state: {
      channeling: v.channeling,
      channelElapsedSec: v.channelElapsedSec,
      cooldownRemainingSec: v.cooldownRemainingSec,
      lastZoneId: v.lastZoneId,
      returnSpawn: VILLAGE_RETURN_SPAWN,
      channelReceiptId: v.channelReceiptId,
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

export function createTownPortalState() {
  try {
    return okResult({
      channeling: false, channelElapsedSec: 0, cooldownRemainingSec: 0,
      lastZoneId: 'hunting_field', returnSpawn: VILLAGE_RETURN_SPAWN,
      channelReceiptId: null, lastHostSerial: 0,
    }, []);
  } catch {
    return fail('INTERNAL_FAIL_CLOSED');
  }
}

// 저장/복원 시 호스트가 호출하는 state 검증. 위조 저장 state는 거부된다.
export function validateTownPortalState(state) {
  try {
    const snap = snapshotState(state);
    if (!snap.ok) return fail(snap.reason);
    return okResult(snap.state, []);
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}

function validateReceipt(rawReceipt, action, boundFields, cur) {
  const keys = ['id', 'kind', 'serial', 'action', ...Object.keys(boundFields)];
  const snap = snapshotPlainObject(rawReceipt, keys);
  if (!snap.ok) return { ok: false, reason: 'INVALID_HOST_RECEIPT' };
  const r = snap.values;
  if (!isValidId(r.id) || r.kind !== 'portal_host_state' || !isValidSerial(r.serial)) {
    return { ok: false, reason: 'INVALID_HOST_RECEIPT' };
  }
  if (r.action !== action) return { ok: false, reason: 'HOST_RECEIPT_MISMATCH' };
  for (const key of Object.keys(boundFields)) {
    if (r[key] !== boundFields[key]) {
      return { ok: false, reason: 'HOST_RECEIPT_MISMATCH' };
    }
  }
  if (r.serial <= cur.lastHostSerial) return { ok: false, reason: 'STALE_HOST_SERIAL' };
  return { ok: true, receipt: { id: r.id, serial: r.serial, values: r } };
}

export function stepTownPortal(state, input) {
  try {
    const stateSnap = snapshotState(state);
    if (!stateSnap.ok) return fail(stateSnap.reason);
    const cur = stateSnap.state;
    const inputSnap = snapshotActionInput(input, ACTION_INPUT_KEYS);
    if (!inputSnap.ok) return fail(inputSnap.reason);
    const { action, values: v } = inputSnap;

    let { channeling, channelElapsedSec, cooldownRemainingSec, lastZoneId } = cur;
    let channelReceiptId = cur.channelReceiptId;
    const events = [];
    let serial;

    if (action === 'start_channel') {
      if (typeof v.currentZone !== 'string' ||
          (!SOURCE_ZONE_SET.has(v.currentZone) && !VILLAGE_ZONE_SET.has(v.currentZone))) {
        return fail('UNKNOWN_ZONE');
      }
      const receipt = validateReceipt(v.hostReceipt, action, {
        currentZone: v.currentZone,
        cooldownRemainingSec: cur.cooldownRemainingSec,
      }, cur);
      if (!receipt.ok) return fail(receipt.reason);
      if (VILLAGE_ZONE_SET.has(v.currentZone)) return fail('ALREADY_IN_VILLAGE');
      if (cooldownRemainingSec > 0) return fail('PORTAL_ON_COOLDOWN');
      if (channeling) return fail('ALREADY_CHANNELING');
      serial = receipt.receipt.serial;
      channeling = true;
      channelElapsedSec = 0;
      lastZoneId = v.currentZone;
      channelReceiptId = receipt.receipt.id;
      events.push('PORTAL_CHANNEL_STARTED');
    } else if (action === 'take_damage') {
      const receiptSnap = snapshotPlainObject(
        v.hostReceipt, ['id', 'kind', 'serial', 'action', 'damage'],
      );
      if (!receiptSnap.ok) return fail('INVALID_HOST_RECEIPT');
      if (!isBoundedNumber(receiptSnap.values.damage, 0, 100000) ||
          receiptSnap.values.damage === 0) {
        return fail('INVALID_DAMAGE');
      }
      const receipt = validateReceipt(v.hostReceipt, action, {
        damage: receiptSnap.values.damage,
      }, cur);
      if (!receipt.ok) return fail(receipt.reason);
      if (!channeling) return fail('NOT_CHANNELING');
      serial = receipt.receipt.serial;
      channeling = false;
      channelElapsedSec = 0;
      channelReceiptId = null;
      events.push('PORTAL_CANCELLED_BY_DAMAGE');
    } else if (action === 'tick') {
      if (!isBoundedNumber(v.dt, 0, MAX_TICK_DT_SEC) || v.dt === 0) {
        return fail('INVALID_DT');
      }
      const receipt = validateReceipt(v.hostReceipt, action, { dt: v.dt }, cur);
      if (!receipt.ok) return fail(receipt.reason);
      serial = receipt.receipt.serial;
      cooldownRemainingSec = Math.max(
        0, Number((cooldownRemainingSec - v.dt).toFixed(4)),
      );
      if (channeling) {
        channelElapsedSec = Number((channelElapsedSec + v.dt).toFixed(4));
        if (channelElapsedSec >= CHANNEL_DURATION_SEC) {
          channeling = false;
          channelElapsedSec = 0;
          channelReceiptId = null;
          cooldownRemainingSec = PORTAL_COOLDOWN_SEC;
          lastZoneId = 'village_square';
          events.push('PORTAL_TELEPORT_TO_VILLAGE');
        }
      }
    }

    return okResult({
      channeling, channelElapsedSec, cooldownRemainingSec, lastZoneId,
      returnSpawn: VILLAGE_RETURN_SPAWN, channelReceiptId, lastHostSerial: serial,
    }, events);
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}
