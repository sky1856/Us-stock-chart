// GEMINI 8번 일감: 1막→2막 세이브 스키마 검증·마이그레이션·체크섬 순수 모듈.
// 순수 ES module: import 0, 외부 의존성 0, DOM 0, Math.random 0.
// v1→v2 마이그레이션은 2회 이상 실행해도 결과가 동일한 idempotent 함수다.
// 프로토타입 오염(__proto__, constructor, prototype), 던지는 getter, 변조된 체크섬을 fail-closed 거부한다.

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
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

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

function toPlainObject(obj) {
  const out = {};
  for (const key of Object.keys(obj)) {
    const val = obj[key];
    if (Array.isArray(val)) {
      out[key] = val.map((item) =>
        item !== null && typeof item === 'object' ? toPlainObject(item) : item
      );
    } else if (val !== null && typeof val === 'object') {
      out[key] = toPlainObject(val);
    } else {
      out[key] = val;
    }
  }
  return out;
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
    if (typeof s.bridgeState !== 'string') {
      errors.push('save.bridgeState:invalid');
    }
    if (!Array.isArray(s.inventory)) {
      errors.push('save.inventory:invalid');
    }
    if (s.questState === null || typeof s.questState !== 'object' || Array.isArray(s.questState)) {
      errors.push('save.questState:invalid');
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

  // 이미 v2이면 무결성 검증 후 그대로(idempotent) 반환한다.
  if (s.schemaVersion === 2) {
    const check = validateSaveSchema(s);
    if (!check.ok) {
      return { ok: false, error: `invalid-v2:${check.errors[0]}` };
    }
    return {
      ok: true,
      migrated: false,
      save: toPlainObject(s),
    };
  }

  // v1 기본 검증 (누락된 선택 필드는 v2 기본값으로 보정)
  const v1Check = validateSaveSchema(s);
  if (!v1Check.ok) {
    return { ok: false, error: `invalid-v1:${v1Check.errors[0]}` };
  }

  const records = Array.isArray(s.records) ? [...new Set(s.records)] : [];
  const act1Cleared = records.includes('boss_defeat:blood_lord');
  const migratedAct =
    s.act === 2 || (act1Cleared && s.level >= 12) ? 2 : 1;
  const bridgeState =
    typeof s.bridgeState === 'string'
      ? s.bridgeState
      : migratedAct === 2
        ? 'arrived'
        : 'not_started';

  const inventory = Array.isArray(s.inventory)
    ? s.inventory.filter((x) => typeof x === 'string')
    : [];

  const questState =
    s.questState && typeof s.questState === 'object' && !Array.isArray(s.questState)
      ? toPlainObject(s.questState)
      : { claimedRewards: {}, active: [], completed: [] };

  const body = {
    schemaVersion: CURRENT_SAVE_VERSION,
    playerId: s.playerId,
    level: s.level,
    silver: s.silver,
    xp: s.xp,
    act: migratedAct,
    bridgeState,
    records: records.sort(),
    inventory,
    questState,
  };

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
