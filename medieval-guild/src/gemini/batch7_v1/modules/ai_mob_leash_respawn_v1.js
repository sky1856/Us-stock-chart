// ai_mob_leash_respawn_v1 — v1.1.0
//
// v1.1.0 (닷 반례 보완):
// - 안전지대 정본 입력 필수(fail-closed): inVillageSafeZone은 생략 불가,
//   strict boolean만 허용. 누락/'true'/1이면 allowChase를 내지 않고 거부.
// - cap·리스폰 직렬 host 검증 계약: evaluateAggroCap/evaluateRespawnQueue는
//   host receipt {id, kind, serial, ...판정 입력값} 필수이며 receipt 값이
//   입력과 정확히 일치해야 한다. serial은 양의 안전 정수. 이 모듈은
//   상태 없는 판정 함수라 같은 receipt 재제출은 같은 판정을 돌려줄 뿐
//   부수효과가 없으며, serial 단조성 보장은 호스트 책임이다(README 명시).
// - 리쉬: distanceFromSpawn/maxLeashDist 필수 입력. 스폰 기준 리쉬 거리
//   초과 시 LEASH_RETURN(안전지대 다음 우선순위).
// - seed는 strict: 0..2^31-1 안전 정수만. valueOf/getter가 있는 객체,
//   문자열, NaN/Infinity는 코어션 없이 거부되며 seededRespawnDelay도
//   예외 없이 null을 반환한다.
// - 입력/receipt descriptor snapshot, 여분/누락 필드, getter/revoked
//   Proxy는 예외 없이 {ok:false}. 수치 범위 상한으로 위조 거대값 거부.
// - 본편 어그로 반경(타입별 5.2/4.2/6.2)·리스폰 범위·팝인 가드와의
//   정합 및 실기기 검증은 미검증(README 참조).

export const MODULE_ID = 'ai_mob_leash_respawn_v1';
export const VERSION = '1.1.0';

export const DEFAULT_AGGRO_RADIUS = 8.5;
export const MAX_CONCURRENT_CHASERS = 3;
export const RESPAWN_MIN_SEC = 18;
export const RESPAWN_MAX_SEC = 25;
export const POPIN_GUARD_DIST = 14.0;
export const MAX_SEED = 2147483647;

const AGGRO_INPUT_KEYS = [
  'distanceToPlayer', 'activeChasers', 'maxChasers', 'inVillageSafeZone',
  'distanceFromSpawn', 'maxLeashDist', 'hostReceipt',
];
const RESPAWN_INPUT_KEYS = ['elapsedSec', 'seed', 'playerDistToSpawn', 'hostReceipt'];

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

function isValidSeed(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= MAX_SEED;
}

function snapshotInput(input, expectedKeys) {
  const snap = snapshotPlainObject(input, expectedKeys);
  if (!snap.ok) {
    return {
      ok: false,
      reason: snap.reason === 'ACCESSOR_OR_PROXY_FORBIDDEN'
        ? snap.reason : 'INVALID_INPUT',
    };
  }
  return snap;
}

function validateReceipt(rawReceipt, kind, boundFields) {
  const keys = ['id', 'kind', 'serial', ...Object.keys(boundFields)];
  const snap = snapshotPlainObject(rawReceipt, keys);
  if (!snap.ok) return { ok: false, reason: 'INVALID_HOST_RECEIPT' };
  const r = snap.values;
  if (!isValidId(r.id) || r.kind !== kind || !isValidSerial(r.serial)) {
    return { ok: false, reason: 'INVALID_HOST_RECEIPT' };
  }
  for (const key of Object.keys(boundFields)) {
    if (r[key] !== boundFields[key]) {
      return { ok: false, reason: 'HOST_RECEIPT_MISMATCH' };
    }
  }
  return { ok: true, serial: r.serial };
}

function decision(fields) {
  return Object.freeze({ ok: true, moduleId: MODULE_ID, version: VERSION, ...fields });
}

// 유효하지 않은 seed에는 예외/코어션 없이 null. 유효 seed는 18..25 정수.
export function seededRespawnDelay(seed) {
  try {
    if (!isValidSeed(seed)) return null;
    const s = (seed * 1664525 + 1013904223) >>> 0;
    const span = RESPAWN_MAX_SEC - RESPAWN_MIN_SEC + 1;
    return RESPAWN_MIN_SEC + (s % span);
  } catch {
    return null;
  }
}

export function evaluateAggroCap(input) {
  try {
    const snap = snapshotInput(input, AGGRO_INPUT_KEYS);
    if (!snap.ok) return fail(snap.reason);
    const v = snap.values;

    // 안전지대 정본 입력: 누락은 snapshot 단계에서, 비boolean은 여기서 거부.
    if (typeof v.inVillageSafeZone !== 'boolean') {
      return fail('INVALID_SAFE_ZONE_FLAG');
    }
    if (!isBoundedNumber(v.distanceToPlayer, 0, 1000) ||
        !Number.isInteger(v.activeChasers) || v.activeChasers < 0 ||
        v.activeChasers > 100 ||
        !isBoundedNumber(v.distanceFromSpawn, 0, 1000) ||
        !isBoundedNumber(v.maxLeashDist, 0, 1000) || v.maxLeashDist === 0) {
      return fail('INVALID_PARAMS');
    }
    if (!Number.isInteger(v.maxChasers) || v.maxChasers < 1 ||
        v.maxChasers > MAX_CONCURRENT_CHASERS) {
      return fail('INVALID_CHASE_CAP');
    }
    const receipt = validateReceipt(v.hostReceipt, 'aggro_host_state', {
      distanceToPlayer: v.distanceToPlayer,
      activeChasers: v.activeChasers,
      maxChasers: v.maxChasers,
      inVillageSafeZone: v.inVillageSafeZone,
      distanceFromSpawn: v.distanceFromSpawn,
      maxLeashDist: v.maxLeashDist,
    });
    if (!receipt.ok) return fail(receipt.reason);

    if (v.inVillageSafeZone) {
      return decision({ allowChase: false, reason: 'SAFE_ZONE_LEASH_RETURN' });
    }
    if (v.distanceFromSpawn > v.maxLeashDist) {
      return decision({ allowChase: false, reason: 'LEASH_RETURN' });
    }
    if (v.distanceToPlayer > DEFAULT_AGGRO_RADIUS) {
      return decision({ allowChase: false, reason: 'OUT_OF_AGGRO_RADIUS' });
    }
    if (v.activeChasers >= v.maxChasers) {
      return decision({ allowChase: false, reason: 'CONCURRENT_CHASE_CAP_REACHED' });
    }
    return decision({ allowChase: true, reason: 'CHASE_ALLOWED' });
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}

export function evaluateRespawnQueue(input) {
  try {
    const snap = snapshotInput(input, RESPAWN_INPUT_KEYS);
    if (!snap.ok) return fail(snap.reason);
    const v = snap.values;

    if (!isBoundedNumber(v.elapsedSec, 0, 3600) ||
        !isBoundedNumber(v.playerDistToSpawn, 0, 1000)) {
      return fail('INVALID_PARAMS');
    }
    if (!isValidSeed(v.seed)) return fail('INVALID_SEED');
    const receipt = validateReceipt(v.hostReceipt, 'respawn_host_state', {
      elapsedSec: v.elapsedSec,
      seed: v.seed,
      playerDistToSpawn: v.playerDistToSpawn,
    });
    if (!receipt.ok) return fail(receipt.reason);

    const requiredDelaySec = seededRespawnDelay(v.seed);
    if (v.elapsedSec < requiredDelaySec) {
      return decision({
        spawnReady: false, requiredDelaySec, reason: 'WAITING_RESPAWN_TIMER',
      });
    }
    if (v.playerDistToSpawn < POPIN_GUARD_DIST) {
      return decision({
        spawnReady: false, requiredDelaySec, reason: 'DEFERRED_POPIN_GUARD',
      });
    }
    return decision({ spawnReady: true, requiredDelaySec, reason: 'RESPAWN_ALLOWED' });
  } catch {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
}
