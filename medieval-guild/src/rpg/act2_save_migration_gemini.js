// GEMINI 8번 일감: 1막→2막 세이브 스키마 검증·마이그레이션·체크섬 순수 모듈.
// 순수 ES module: import 0, 외부 의존성 0, DOM 0, Math.random 0.
// v1→v2 마이그레이션은 2회 이상 실행해도 결과가 동일한 idempotent 함수다.
// 프로토타입 오염(__proto__, constructor, prototype), 던지는 getter, 변조된 체크섬을 fail-closed 거부한다.
//
// v2 저장 스키마(명시):
//   schemaVersion(2), playerId, level, silver, xp, act(1|2), bridgeState, records[],
//   inventory[](문자열 id 또는 구조화 객체 { uid/id, ... } 항목 그대로),
//   questState(object, 중첩 array/object shape 그대로),
//   voyageReceipt? (QQ3 입항 영수증 증거, 있으면 act 2 판정의 유일 근거),
//   preserved? (v1의 equipment/quests/claimedReceiptIds 등 미지원·추가 최상위 키를 무손실 보존).
//
// 마이그레이션 규칙(무손실):
//   - 재귀 array/object shape를 보존한다(matrix: [[1,2]] 등을 객체로 변환하지 않는다).
//   - v1 inventory 항목은 조용히 필터링하지 않는다: 문자열 또는 { id|uid } 객체를 그대로 보존하고,
//     그 밖의 항목은 fail-closed 거부한다.
//   - v1의 equipment 등 알 수 없는 최상위 필드는 preserved 아래에 원형 그대로 보존한다.
//   - act 2 / bridgeState 'arrived'는 보스 record + 레벨만으로 자동 생성하지 않는다.
//     voyageReceipt(id, bridgeId, fromZoneId, toZoneId, rewardReceiptId, boardedSeq, arrivedSeq>boardedSeq)
//     검증 + level >= 12 일 때만 입항으로 인정한다.
//   - FNV-1a 체크섬은 무결성 확인용이며 인증(서명) 수단이 아니다.

export const MODULE_ID = 'act2_save_migration_gemini';
export const MODULE_VERSION = '1.0.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  kind: 'pure',
  deps: Object.freeze([]),
});

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});

export const CURRENT_SAVE_VERSION = 2;

export const BRIDGE_STATES = Object.freeze([
  'not_started', 'locked', 'ready', 'boarded', 'arrived', 'completed',
]);
export const ARRIVED_BRIDGE_STATES = Object.freeze(['arrived', 'completed']);
export const PRE_ARRIVAL_BRIDGE_STATES = Object.freeze(['not_started', 'locked', 'ready', 'boarded']);

// QQ3 act1_to_act2_bridge_v44.js VOYAGE_RECEIPT_SPEC와 동일한 경로·영수증 id.
export const VOYAGE_RECEIPT_ROUTE = Object.freeze({
  bridgeId: 'act1_to_act2_departure',
  fromZoneId: 'arden_castle_town',
  toZoneId: 'act2_harbor',
  rewardReceiptId: 'receipt_act1_to_act2_departure',
});
export const ACT2_MIN_LEVEL = 12;

const ARRIVED_STATE_SET = new Set(ARRIVED_BRIDGE_STATES);
const BRIDGE_STATE_SET = new Set(BRIDGE_STATES);
const V1_KNOWN_KEYS = new Set([
  'schemaVersion', 'playerId', 'level', 'silver', 'xp', 'records',
  'inventory', 'questState', 'voyageReceipt', 'bridgeState', 'act',
]);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const RECEIPT_ID_RE = /^[a-z][a-z0-9_]*$/;

function isPlainObjectLike(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function safeSnapshot(value, path, errors, seen) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      errors.push(`${path}:non-finite`);
      return undefined;
    }
    return value;
  }
  if (typeof value !== 'object') {
    errors.push(`${path}:unsupported-type`);
    return undefined;
  }
  if (seen.has(value)) {
    errors.push(`${path}:cycle`);
    return undefined;
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (Object.keys(value).length !== value.length) {
        errors.push(`${path}:sparse-or-extra`);
        return undefined;
      }
      const out = [];
      for (let i = 0; i < value.length; i += 1) {
        const desc = Object.getOwnPropertyDescriptor(value, String(i));
        if (!desc || !('value' in desc)) {
          errors.push(`${path}[${i}]:accessor`);
          return undefined;
        }
        const item = safeSnapshot(desc.value, `${path}[${i}]`, errors, seen);
        if (item === undefined && errors.length > 0) return undefined;
        out.push(item);
      }
      return out;
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      errors.push(`${path}:not-plain-object`);
      return undefined;
    }
    const out = Object.create(null);
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) {
        errors.push(`${path}.${key}:forbidden-key`);
        return undefined;
      }
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc || !('value' in desc)) {
        errors.push(`${path}.${key}:accessor`);
        return undefined;
      }
      const item = safeSnapshot(desc.value, `${path}.${key}`, errors, seen);
      if (item === undefined && errors.length > 0) return undefined;
      out[key] = item;
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function readCleanObject(raw, label) {
  if (raw === undefined || raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: `${label}:must-be-plain-object` };
  }
  const errors = [];
  const data = safeSnapshot(raw, label, errors, new WeakSet());
  if (errors.length > 0) return { ok: false, error: errors[0] };
  return { ok: true, data };
}

// 재귀 array/object shape를 보존하는 깊은 복사(plain object/array 산출).
function toPlainClone(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => toPlainClone(item));
  const out = {};
  for (const key of Object.keys(value)) {
    out[key] = toPlainClone(value[key]);
  }
  return out;
}

function canonicalStringify(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  const pairs = keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(value[k])}`);
  return `{${pairs.join(',')}}`;
}

// FNV-1a 32-bit checksum (pure deterministic hash, zero dependencies)
export function computeFnv1aChecksum(payloadObj) {
  const str = canonicalStringify(payloadObj);
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function stripChecksum(data) {
  const copy = Object.create(null);
  for (const key of Object.keys(data)) {
    if (key === 'checksum') continue;
    copy[key] = data[key];
  }
  return copy;
}

// QQ3 voyageReceipt 규격 검증(순수, import 0이라 내부 재구현).
export function validateVoyageReceipt(receipt) {
  if (!isPlainObjectLike(receipt)) return { ok: false, error: 'voyageReceipt:invalid' };
  if (typeof receipt.id !== 'string' || !RECEIPT_ID_RE.test(receipt.id)) {
    return { ok: false, error: 'voyageReceipt.id:invalid' };
  }
  if (receipt.bridgeId !== VOYAGE_RECEIPT_ROUTE.bridgeId) {
    return { ok: false, error: 'voyageReceipt.bridgeId:mismatch' };
  }
  if (receipt.fromZoneId !== VOYAGE_RECEIPT_ROUTE.fromZoneId) {
    return { ok: false, error: 'voyageReceipt.fromZoneId:mismatch' };
  }
  if (receipt.toZoneId !== VOYAGE_RECEIPT_ROUTE.toZoneId) {
    return { ok: false, error: 'voyageReceipt.toZoneId:mismatch' };
  }
  if (receipt.rewardReceiptId !== VOYAGE_RECEIPT_ROUTE.rewardReceiptId) {
    return { ok: false, error: 'voyageReceipt.rewardReceiptId:mismatch' };
  }
  if (!Number.isSafeInteger(receipt.boardedSeq) || receipt.boardedSeq < 1) {
    return { ok: false, error: 'voyageReceipt.boardedSeq:invalid' };
  }
  if (!Number.isSafeInteger(receipt.arrivedSeq) || receipt.arrivedSeq <= receipt.boardedSeq) {
    return { ok: false, error: 'voyageReceipt.arrivedSeq:invalid' };
  }
  return { ok: true };
}

function isValidInventoryEntry(entry) {
  if (typeof entry === 'string') return entry.length > 0 && entry.length <= 128;
  if (!isPlainObjectLike(entry)) return false;
  const hasId = typeof entry.id === 'string' && entry.id.length > 0 && entry.id.length <= 128;
  const hasUid = typeof entry.uid === 'string' && entry.uid.length > 0 && entry.uid.length <= 128;
  return hasId || hasUid;
}

export function validateSaveSchema(rawSave) {
  const snap = readCleanObject(rawSave, 'save');
  if (!snap.ok) return { ok: false, errors: [snap.error] };
  const s = snap.data;
  const errors = [];

  if (s.schemaVersion !== 1 && s.schemaVersion !== 2) {
    errors.push(`save.schemaVersion:unsupported:${String(s.schemaVersion)}`);
  }
  if (typeof s.playerId !== 'string' || s.playerId.trim().length === 0 || s.playerId.length > 64) {
    errors.push('save.playerId:invalid');
  }
  if (!Number.isInteger(s.level) || s.level < 1 || s.level > 100) {
    errors.push('save.level:invalid');
  }
  if (!Number.isFinite(s.silver) || s.silver < 0) {
    errors.push('save.silver:invalid');
  }
  if (!Number.isFinite(s.xp) || s.xp < 0) {
    errors.push('save.xp:invalid');
  }
  if (s.records !== undefined && (!Array.isArray(s.records) || !s.records.every((r) => typeof r === 'string'))) {
    errors.push('save.records:invalid');
  }

  if (s.schemaVersion === 2) {
    if (typeof s.act !== 'number' || (s.act !== 1 && s.act !== 2)) {
      errors.push('save.act:invalid');
    }
    if (typeof s.bridgeState !== 'string' || !BRIDGE_STATE_SET.has(s.bridgeState)) {
      errors.push('save.bridgeState:invalid');
    }
    if (!Array.isArray(s.inventory)) {
      errors.push('save.inventory:invalid');
    } else {
      for (let i = 0; i < s.inventory.length; i += 1) {
        if (!isValidInventoryEntry(s.inventory[i])) {
          errors.push(`save.inventory[${i}]:invalid`);
          break;
        }
      }
    }
    if (s.questState === null || typeof s.questState !== 'object' || Array.isArray(s.questState)) {
      errors.push('save.questState:invalid');
    }
    if (s.preserved !== undefined && !isPlainObjectLike(s.preserved)) {
      errors.push('save.preserved:invalid');
    }

    let receiptCheck = null;
    if (s.voyageReceipt !== undefined && s.voyageReceipt !== null) {
      receiptCheck = validateVoyageReceipt(s.voyageReceipt);
      if (!receiptCheck.ok) errors.push(`save.${receiptCheck.error}`);
    }
    if (s.act === 2) {
      if (Number.isInteger(s.level) && s.level < ACT2_MIN_LEVEL) {
        errors.push('save.level:below-act2-min-level');
      }
      if (typeof s.bridgeState === 'string' && !ARRIVED_STATE_SET.has(s.bridgeState)) {
        errors.push('save.bridgeState:act2-requires-arrived');
      }
      if (!receiptCheck || !receiptCheck.ok) {
        errors.push('save.voyageReceipt:required-for-act2');
      }
    } else if (s.act === 1) {
      if (typeof s.bridgeState === 'string' && ARRIVED_STATE_SET.has(s.bridgeState)) {
        errors.push('save.bridgeState:act1-with-arrived');
      }
    }

    if (typeof s.checksum !== 'string' || !/^[0-9a-f]{8}$/.test(s.checksum)) {
      errors.push('save.checksum:missing-or-invalid');
    } else {
      const expected = computeFnv1aChecksum(stripChecksum(s));
      if (s.checksum !== expected) {
        errors.push(`save.checksum:mismatch:expected=${expected}:actual=${s.checksum}`);
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

export function migrateSaveV1ToV2(rawSave) {
  const snap = readCleanObject(rawSave, 'save');
  if (!snap.ok) return { ok: false, error: snap.error };
  const s = snap.data;

  if (s.schemaVersion !== 1 && s.schemaVersion !== 2) {
    return { ok: false, error: `save.schemaVersion:unsupported:${String(s.schemaVersion)}` };
  }

  // 이미 v2이면 무결성 검증 후 shape를 보존해 그대로(idempotent) 반환한다.
  if (s.schemaVersion === 2) {
    const check = validateSaveSchema(s);
    if (!check.ok) {
      return { ok: false, error: `invalid-v2:${check.errors[0]}` };
    }
    return {
      ok: true,
      migrated: false,
      save: toPlainClone(s),
    };
  }

  // v1 기본 검증
  const v1Check = validateSaveSchema(s);
  if (!v1Check.ok) {
    return { ok: false, error: `invalid-v1:${v1Check.errors[0]}` };
  }

  // --- v1 추가 필드 명시 검증(조용한 삭제 금지) ---
  let inventory = [];
  if (s.inventory !== undefined) {
    if (!Array.isArray(s.inventory)) {
      return { ok: false, error: 'invalid-v1:save.inventory:invalid' };
    }
    for (let i = 0; i < s.inventory.length; i += 1) {
      if (!isValidInventoryEntry(s.inventory[i])) {
        return { ok: false, error: `invalid-v1:save.inventory[${i}]:unsupported-entry` };
      }
    }
    inventory = toPlainClone(s.inventory);
  }

  let questState;
  if (s.questState === undefined) {
    questState = { claimedRewards: {}, active: [], completed: [] };
  } else if (!isPlainObjectLike(s.questState)) {
    return { ok: false, error: 'invalid-v1:save.questState:invalid' };
  } else {
    questState = toPlainClone(s.questState);
  }

  let voyageReceipt = null;
  if (s.voyageReceipt !== undefined && s.voyageReceipt !== null) {
    const receiptCheck = validateVoyageReceipt(s.voyageReceipt);
    if (!receiptCheck.ok) {
      return { ok: false, error: `invalid-v1:save.${receiptCheck.error}` };
    }
    voyageReceipt = toPlainClone(s.voyageReceipt);
  }

  let providedBridgeState = null;
  if (s.bridgeState !== undefined) {
    if (typeof s.bridgeState !== 'string' || !BRIDGE_STATE_SET.has(s.bridgeState)) {
      return { ok: false, error: 'invalid-v1:save.bridgeState:invalid' };
    }
    providedBridgeState = s.bridgeState;
  }
  if (s.act !== undefined && s.act !== 1 && s.act !== 2) {
    return { ok: false, error: 'invalid-v1:save.act:invalid' };
  }

  // --- 입항 증거 판정: evidence(receipt) + level 만 인정. boss record+level만으로는 입항 불가. ---
  const hasArrivedEvidence = voyageReceipt !== null;
  if (s.act === 2 && !hasArrivedEvidence) {
    return { ok: false, error: 'invalid-v1:save.act:2-without-arrival-evidence' };
  }
  if (providedBridgeState !== null && ARRIVED_STATE_SET.has(providedBridgeState) && !hasArrivedEvidence) {
    return { ok: false, error: 'invalid-v1:save.bridgeState:arrived-without-arrival-evidence' };
  }

  let act = 1;
  let bridgeState = providedBridgeState === null ? 'not_started' : providedBridgeState;
  if (hasArrivedEvidence) {
    if (s.level < ACT2_MIN_LEVEL) {
      return { ok: false, error: 'invalid-v1:save.voyageReceipt:below-min-level' };
    }
    if (providedBridgeState !== null && !ARRIVED_STATE_SET.has(providedBridgeState)) {
      return { ok: false, error: 'invalid-v1:save.bridgeState:contradicts-voyage-receipt' };
    }
    act = 2;
    bridgeState = providedBridgeState === null ? 'arrived' : providedBridgeState;
  }

  const records = Array.isArray(s.records) ? [...new Set(s.records)].sort() : [];

  // v1의 미지원·추가 최상위 필드(equipment, quests, claimedReceiptIds, 기타)는 무손실 보존.
  const preserved = {};
  const putPreserved = (key, value) => {
    if (!(key in preserved)) {
      preserved[key] = value;
      return;
    }
    let n = 2;
    while (`${key}:${n}` in preserved) n += 1;
    preserved[`${key}:${n}`] = value;
  };
  for (const key of Object.keys(s)) {
    if (V1_KNOWN_KEYS.has(key)) continue;
    if (key === 'preserved' && isPlainObjectLike(s.preserved)) {
      for (const pk of Object.keys(s.preserved)) {
        putPreserved(pk, toPlainClone(s.preserved[pk]));
      }
    } else {
      putPreserved(key, toPlainClone(s[key]));
    }
  }

  const body = {
    schemaVersion: CURRENT_SAVE_VERSION,
    playerId: s.playerId,
    level: s.level,
    silver: s.silver,
    xp: s.xp,
    act,
    bridgeState,
    records,
    inventory,
    questState,
  };
  if (voyageReceipt !== null) body.voyageReceipt = voyageReceipt;
  if (Object.keys(preserved).length > 0) body.preserved = preserved;

  const checksum = computeFnv1aChecksum(body);
  return {
    ok: true,
    migrated: true,
    save: { ...body, checksum },
  };
}

export function verifySaveChecksum(rawSave) {
  const snap = readCleanObject(rawSave, 'save');
  if (!snap.ok) return { ok: false, valid: false, error: snap.error };
  const s = snap.data;
  if (typeof s.checksum !== 'string' || !/^[0-9a-f]{8}$/.test(s.checksum)) {
    return { ok: false, valid: false, error: 'save.checksum:missing-or-invalid' };
  }
  const expected = computeFnv1aChecksum(stripChecksum(s));
  return {
    ok: true,
    valid: s.checksum === expected,
    expected,
    actual: s.checksum,
  };
}
