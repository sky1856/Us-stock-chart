// common_module_core_v49.js — 반복 모듈 코드 공용 코어 (신규, 본편 미연결)
//
// 목적: 최근 순수 로직 모듈마다 복제되던 descriptor 스냅샷, 기본 검증,
// 은화 센트 연산, 영수증 장부, 카탈로그 중복 검사, RNG 정규화, ISO 주차,
// 직업·보스 정본, 모바일 상한, 저장 용량 검사를 한곳에서 제공한다.
//
// 사용 원칙:
// - 새 모듈은 입력을 먼저 snapshotData()로 복사한 뒤 검증한다. getter는 실행하지 않는다.
// - 보상 영수증 키는 receiptKey()로 내부 생성하고 외부 receiptId 주입은 거부한다.
// - 공유 장부에서는 타 시스템 영수증을 무시하되, 자기 네임스페이스 위조는 fail-closed 한다.
// - 성공 계획은 planLedgerAppend()/validateSaveCapacity()로 저장 가능 여부를 먼저 확인한다.
// - 이 파일은 DOM/Math.random/네트워크/저장소에 접근하지 않는 순수 ES module이다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});

export const LEDGER_CAP = 1000;
export const SAVE_MAX_CHARS = 100000;
export const CLASS_IDS = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
export const ACT_BOSS_IDS = Object.freeze({
  act1: 'blood_lord',
  act2: 'fallen_archbishop',
  act3: 'abyss_avatar',
});
export const BOSS_ALIASES = Object.freeze({ azgorath: 'blood_lord' });

export const REPEATED_PATTERN_MAP = Object.freeze([
  Object.freeze({ pattern: 'descriptor-snapshot', api: 'snapshotData' }),
  Object.freeze({ pattern: 'basic-validation', api: 'isInt/isId/isKoreanLabel/isOneOf' }),
  Object.freeze({ pattern: 'silver-cents', api: 'silverToCents/planSilverDelta' }),
  Object.freeze({ pattern: 'receipt-ledger', api: 'parseReceiptLedger/planLedgerAppend' }),
  Object.freeze({ pattern: 'catalog-uniqueness', api: 'validateUniqueCatalog' }),
  Object.freeze({ pattern: 'rng-dual-format', api: 'drawRng' }),
  Object.freeze({ pattern: 'iso-week', api: 'isValidIsoWeekKey/kstIsoWeekKey' }),
  Object.freeze({ pattern: 'canonical-class-boss', api: 'canonicalClassId/bossDefeatRecord' }),
  Object.freeze({ pattern: 'mobile-budget', api: 'validateMobileWithinDesktop' }),
  Object.freeze({ pattern: 'save-capacity', api: 'validateSaveCapacity' }),
]);

const DEFAULT_SNAPSHOT_OPTIONS = Object.freeze({
  maxDepth: 6,
  maxArrayLength: LEDGER_CAP,
  maxKeys: 256,
  maxStringLength: 10000,
});

function readOptions(raw, defaults) {
  if (raw === undefined) return { ...defaults };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const proto = Object.getPrototypeOf(raw);
  if (proto !== Object.prototype && proto !== null) return null;
  const out = { ...defaults };
  for (const key of Object.keys(defaults)) {
    const d = Object.getOwnPropertyDescriptor(raw, key);
    if (!d) continue;
    if (!('value' in d)) return null;
    out[key] = d.value;
  }
  return out;
}

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function isInt(value, lo = Number.MIN_SAFE_INTEGER, hi = Number.MAX_SAFE_INTEGER) {
  return Number.isSafeInteger(value) && value >= lo && value <= hi;
}

export function isFiniteNumber(value, lo = -Number.MAX_VALUE, hi = Number.MAX_VALUE) {
  return typeof value === 'number' && Number.isFinite(value) && value >= lo && value <= hi;
}

export function isId(value, maxLength = 64) {
  return typeof value === 'string'
    && value.length >= 2
    && value.length <= maxLength
    && /^[a-z][a-z0-9_]*$/.test(value)
    && value !== 'constructor'
    && value !== 'prototype'
    && value !== '__proto__';
}

export function isKoreanLabel(value, maxLength = 60) {
  return typeof value === 'string'
    && value.length >= 1
    && value.length <= maxLength
    && /[가-힣]/.test(value)
    && !/^\d+$/.test(value.trim());
}

export function isOneOf(value, allowed) {
  return Array.isArray(allowed) && allowed.includes(value);
}

export function clampNumber(value, lo, hi) {
  if (!isFiniteNumber(value) || !isFiniteNumber(lo) || !isFiniteNumber(hi) || lo > hi) return null;
  return Math.min(hi, Math.max(lo, value));
}

export function clampInt(value, lo, hi) {
  if (!isInt(value) || !isInt(lo) || !isInt(hi) || lo > hi) return null;
  return Math.min(hi, Math.max(lo, value));
}

// descriptor만 읽어 plain data를 복사한다. 접근자·sparse·순환·클래스 인스턴스·
// 비유한 수·과대 입력은 실행 없이 거부한다. __proto__도 오염 없이 own data로 보존한다.
export function snapshotData(raw, rawOptions) {
  const options = readOptions(rawOptions, DEFAULT_SNAPSHOT_OPTIONS);
  if (!options
    || !isInt(options.maxDepth, 0, 32)
    || !isInt(options.maxArrayLength, 0, 100000)
    || !isInt(options.maxKeys, 0, 10000)
    || !isInt(options.maxStringLength, 0, 1000000)) {
    return { ok: false, reason: 'snapshot-options' };
  }

  const seen = new Set();
  const walk = (value, depth) => {
    if (value === null || typeof value === 'boolean' || value === undefined) return { ok: true, value };
    if (typeof value === 'string') {
      return value.length <= options.maxStringLength
        ? { ok: true, value }
        : { ok: false, reason: 'string-too-long' };
    }
    if (typeof value === 'number') {
      return Number.isFinite(value)
        ? { ok: true, value }
        : { ok: false, reason: 'non-finite-number' };
    }
    if (typeof value !== 'object') return { ok: false, reason: 'unsupported-type' };
    if (depth > options.maxDepth) return { ok: false, reason: 'too-deep' };
    if (seen.has(value)) return { ok: false, reason: 'cycle' };
    if (Object.getOwnPropertySymbols(value).length > 0) return { ok: false, reason: 'symbol-key' };

    seen.add(value);
    try {
      if (Array.isArray(value)) {
        if (Object.getPrototypeOf(value) !== Array.prototype) return { ok: false, reason: 'array-prototype' };
        if (value.length > options.maxArrayLength) return { ok: false, reason: 'array-too-long' };
        const out = [];
        for (let i = 0; i < value.length; i += 1) {
          const d = Object.getOwnPropertyDescriptor(value, String(i));
          if (!d || !('value' in d)) return { ok: false, reason: 'sparse-or-accessor' };
          const child = walk(d.value, depth + 1);
          if (!child.ok) return child;
          out.push(child.value);
        }
        for (const key of Object.getOwnPropertyNames(value)) {
          if (key === 'length') continue;
          if (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= value.length) {
            return { ok: false, reason: 'array-extra-key' };
          }
        }
        return { ok: true, value: out };
      }

      if (!isPlainObject(value)) return { ok: false, reason: 'not-plain-object' };
      const keys = Object.getOwnPropertyNames(value);
      if (keys.length > options.maxKeys) return { ok: false, reason: 'too-many-keys' };
      const out = {};
      for (const key of keys) {
        if (key.length > options.maxStringLength) return { ok: false, reason: 'key-too-long' };
        const d = Object.getOwnPropertyDescriptor(value, key);
        if (!d || !('value' in d)) return { ok: false, reason: 'accessor' };
        const child = walk(d.value, depth + 1);
        if (!child.ok) return child;
        Object.defineProperty(out, key, {
          value: child.value,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
      return { ok: true, value: out };
    } finally {
      seen.delete(value);
    }
  };

  return walk(raw, 0);
}

export function snapshotOrUndefined(raw, options) {
  const result = snapshotData(raw, options);
  return result.ok ? result.value : undefined;
}

export function deepFreezeData(raw, options) {
  const snap = snapshotData(raw, options);
  if (!snap.ok) return snap;
  const freeze = (value) => {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    for (const key of Object.keys(value)) freeze(value[key]);
    return Object.freeze(value);
  };
  return { ok: true, value: freeze(snap.value) };
}

export function fail(reason, extra) {
  if (extra === undefined) return { ok: false, reason };
  const snap = snapshotData(extra);
  if (!snap.ok || !isPlainObject(snap.value)) return { ok: false, reason: 'fail-extra-shape' };
  return { ok: false, reason, ...snap.value };
}

export function atomicSaveSpec(fields) {
  const snap = snapshotData(fields);
  if (!snap.ok || !Array.isArray(snap.value) || snap.value.length === 0
    || !snap.value.every((f) => typeof f === 'string' && /^[A-Za-z][A-Za-z0-9_]*$/.test(f))) {
    return null;
  }
  return `${snap.value.join('+')}를 한 번의 저장으로 원자 반영하고, 저장 성공 전에는 확정으로 표시하지 않는다.`;
}

// 은화: 장부는 기존 저장 정밀도(최대 소수 8자리, 예: 287.20896)를 그대로
// 보존하고, 화면 표시만 정수 내림으로 분리한다. 신규 증감(delta)은 센트
// 단위만 허용해 새 소수 잔여를 만들지 않는다.
export const SILVER_DECIMAL_PLACES = 8;
export const SILVER_UNITS_PER_SILVER = 10 ** SILVER_DECIMAL_PLACES;

// 십진 문자열 기준으로 파싱해 부동소수 오차 없이 단위 정수로 바꾼다.
export function silverToUnits(silver) {
  if (!isFiniteNumber(silver, 0)) return null;
  const text = String(silver);
  const match = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/.exec(text);
  if (!match) return null;
  const digits = match[1] + (match[2] ?? '');
  const exponent = Number(match[3] ?? 0) - (match[2] ?? '').length + SILVER_DECIMAL_PLACES;
  if (exponent < 0) return null; // 소수 8자리 초과 정밀도는 장부에 담을 수 없다
  const unitsText = digits.replace(/^0+(?=\d)/, '') + '0'.repeat(exponent);
  if (unitsText.length > 16) return null;
  const units = Number(unitsText);
  return Number.isSafeInteger(units) ? units : null;
}

export function unitsToSilver(units) {
  return isInt(units, 0) ? units / SILVER_UNITS_PER_SILVER : null;
}

// 센트 단위로 정확히 떨어지는 값만 변환한다(하위 정밀도 잔액은 null).
export function silverToCents(silver, maxSilver = Number.MAX_SAFE_INTEGER / 100) {
  if (!isFiniteNumber(silver, 0, maxSilver)) return null;
  const scaled = silver * 100;
  const cents = Math.round(scaled);
  if (!Number.isSafeInteger(cents) || Math.abs(scaled - cents) > 1e-6) return null;
  return cents;
}

export function centsToSilver(cents) {
  return isInt(cents, 0) ? cents / 100 : null;
}

// 화면 표시 전용: 장부 정밀도와 무관하게 정수 내림만 반환한다.
export function silverDisplay(silver) {
  return isFiniteNumber(silver, 0) ? Math.floor(silver) : null;
}

export function planSilverDelta(raw) {
  const snap = snapshotData(raw);
  if (!snap.ok || !isPlainObject(snap.value)) return fail('wallet-shape');
  const { silver, deltaSilver } = snap.value;
  const units = silverToUnits(silver);
  if (units === null) {
    const huge = isFiniteNumber(silver, 0)
      && silver > Number.MAX_SAFE_INTEGER / SILVER_UNITS_PER_SILVER;
    return fail(huge ? 'save-capacity' : 'wallet-shape');
  }
  if (!isFiniteNumber(deltaSilver)) return fail('wallet-shape');
  const deltaCents = Math.round(deltaSilver * 100);
  if (!Number.isSafeInteger(deltaCents)
    || Math.abs(deltaSilver * 100 - deltaCents) > 1e-6) return fail('wallet-shape');
  const nextUnits = units + deltaCents * (SILVER_UNITS_PER_SILVER / 100);
  if (!Number.isSafeInteger(nextUnits)) return fail('save-capacity');
  if (nextUnits < 0) return fail('insufficient-silver', { silver, silverDisplay: silverDisplay(silver) });
  const nextSilver = unitsToSilver(nextUnits);
  return {
    ok: true,
    silver,
    deltaSilver: deltaCents / 100,
    nextSilver,
    nextSilverDisplay: Math.floor(nextUnits / SILVER_UNITS_PER_SILVER),
  };
}

const RECEIPT_SEGMENT = /^[a-z0-9][a-z0-9_-]{0,79}$/;

export function receiptKey(prefix, ...parts) {
  if (typeof prefix !== 'string' || !/^[a-z][a-z0-9_]*:$/.test(prefix)) return null;
  if (parts.length === 0 || !parts.every((p) => typeof p === 'string' && RECEIPT_SEGMENT.test(p))) return null;
  return prefix + parts.join(':');
}

export function hasExternalReceiptId(raw) {
  const snap = snapshotData(raw);
  return snap.ok && isPlainObject(snap.value)
    && Object.prototype.hasOwnProperty.call(snap.value, 'receiptId');
}

// 공유 장부 파싱: 타 시스템 영수증은 무시, 자기 prefix의 위조·형식 오류·중복은 거부.
export function parseReceiptLedger(raw, rawOptions) {
  const defaults = { prefix: '', cap: LEDGER_CAP, validSuffixes: null };
  const options = readOptions(rawOptions, defaults);
  if (!options || typeof options.prefix !== 'string'
    || !/^[a-z][a-z0-9_]*:$/.test(options.prefix)
    || !isInt(options.cap, 0, 100000)) return fail('ledger-options');

  let validSuffixes = null;
  if (options.validSuffixes !== null && options.validSuffixes !== undefined) {
    const suffixSnap = snapshotData(options.validSuffixes, { maxArrayLength: 100000 });
    if (!suffixSnap.ok || !Array.isArray(suffixSnap.value)
      || !suffixSnap.value.every((s) => typeof s === 'string' && s.length > 0 && s.length <= 200)) {
      return fail('ledger-options');
    }
    validSuffixes = new Set(suffixSnap.value);
  }

  const snap = snapshotData(raw, { maxArrayLength: Math.max(options.cap, 0) });
  if (!snap.ok || !Array.isArray(snap.value)) {
    return fail(snap.reason === 'array-too-long' ? 'save-capacity' : 'ledger-shape');
  }
  const own = new Set();
  let foreignCount = 0;
  for (const receipt of snap.value) {
    if (typeof receipt !== 'string' || receipt.length === 0 || receipt.length > 240) {
      return fail('ledger-shape');
    }
    if (!receipt.startsWith(options.prefix)) {
      foreignCount += 1;
      continue;
    }
    const suffix = receipt.slice(options.prefix.length);
    const segments = suffix.split(':');
    if (!segments.every((s) => RECEIPT_SEGMENT.test(s))) return fail('receipt-forged');
    if (validSuffixes && !validSuffixes.has(suffix)) return fail('receipt-forged');
    if (own.has(receipt)) return fail('duplicate-receipt');
    own.add(receipt);
  }
  return {
    ok: true,
    receipts: snap.value.slice(),
    ownReceipts: [...own],
    ownCount: own.size,
    foreignCount,
    cap: options.cap,
  };
}

// 중복 확인을 용량 검사보다 먼저 해, 장부가 가득 차도 기존 영수증 재전송은 duplicate로 끝난다.
export function planLedgerAppend(raw) {
  const snap = snapshotData(raw, { maxArrayLength: 100000 });
  if (!snap.ok || !isPlainObject(snap.value)) return fail('ledger-shape');
  const {
    receiptIds,
    receiptId,
    prefix,
    cap = LEDGER_CAP,
    validSuffixes = null,
  } = snap.value;
  if (typeof receiptId !== 'string' || typeof prefix !== 'string'
    || !receiptId.startsWith(prefix)) return fail('receipt-forged');
  const parsed = parseReceiptLedger(receiptIds, { prefix, cap, validSuffixes });
  if (!parsed.ok) return parsed;
  const suffix = receiptId.slice(prefix.length);
  if (!suffix.split(':').every((s) => RECEIPT_SEGMENT.test(s))) return fail('receipt-forged');
  if (Array.isArray(validSuffixes) && !validSuffixes.includes(suffix)) return fail('receipt-forged');
  if (parsed.ownReceipts.includes(receiptId)) {
    return {
      ok: true,
      duplicate: true,
      receiptId,
      nextReceiptIds: parsed.receipts,
    };
  }
  if (parsed.receipts.length >= cap) return fail('save-capacity');
  return {
    ok: true,
    duplicate: false,
    receiptId,
    nextReceiptIds: [...parsed.receipts, receiptId],
  };
}

export function validateUniqueCatalog(raw, rawOptions) {
  const defaults = { idField: 'id', expectedIds: null, exact: false, maxItems: 10000 };
  const options = readOptions(rawOptions, defaults);
  if (!options || typeof options.idField !== 'string'
    || !/^[A-Za-z][A-Za-z0-9_]*$/.test(options.idField)
    || typeof options.exact !== 'boolean'
    || !isInt(options.maxItems, 0, 100000)) return fail('catalog-options');

  let expected = null;
  if (options.expectedIds !== null && options.expectedIds !== undefined) {
    const expectedSnap = snapshotData(options.expectedIds, { maxArrayLength: options.maxItems });
    if (!expectedSnap.ok || !Array.isArray(expectedSnap.value)
      || !expectedSnap.value.every((id) => isId(id))) return fail('catalog-options');
    if (new Set(expectedSnap.value).size !== expectedSnap.value.length) return fail('catalog-options');
    expected = new Set(expectedSnap.value);
  }

  const snap = snapshotData(raw, { maxArrayLength: options.maxItems });
  if (!snap.ok || !Array.isArray(snap.value)) return fail('catalog-shape');
  const seen = new Set();
  for (const item of snap.value) {
    if (!isPlainObject(item) || !isId(item[options.idField])) return fail('catalog-id');
    const id = item[options.idField];
    if (seen.has(id)) return fail('duplicate-id', { id });
    if (expected && !expected.has(id)) return fail('unknown-id', { id });
    seen.add(id);
  }
  if (options.exact && expected) {
    for (const id of expected) if (!seen.has(id)) return fail('missing-id', { id });
  }
  return { ok: true, count: seen.size, ids: [...seen], items: snap.value };
}

// RNG는 함수 또는 own data property next()만 허용한다. getter는 실행하지 않는다.
export function drawRng(rng) {
  let next = null;
  if (typeof rng === 'function') {
    next = rng;
  } else if (rng && typeof rng === 'object' && !Array.isArray(rng)) {
    const d = Object.getOwnPropertyDescriptor(rng, 'next');
    if (d && 'value' in d && typeof d.value === 'function') next = d.value;
  }
  if (!next) return fail('rng-shape');
  let value;
  try {
    value = next.call(rng);
  } catch {
    return fail('rng-threw');
  }
  if (!isFiniteNumber(value, 0, 1) || value >= 1) return fail('rng-range');
  return { ok: true, value };
}

export function hashString32(text) {
  if (typeof text !== 'string' || text.length > 10000) return null;
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function pickBySeed(rawList, seedText) {
  const snap = snapshotData(rawList);
  const hash = hashString32(seedText);
  if (!snap.ok || !Array.isArray(snap.value) || snap.value.length === 0 || hash === null) return null;
  return snap.value[hash % snap.value.length];
}

export function rotationIndex(dayIndex, period, offset = 0) {
  if (!isInt(dayIndex, 0, 10000000) || !isInt(period, 1, 100000) || !isInt(offset, -100000, 100000)) return null;
  return (((dayIndex + offset) % period) + period) % period;
}

export function isoWeeksInYear(year) {
  if (!isInt(year, 1, 9999)) return null;
  const jan1 = new Date(Date.UTC(year, 0, 1)).getUTCDay(); // 0=일
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return jan1 === 4 || (leap && jan1 === 3) ? 53 : 52;
}

export function isValidIsoWeekKey(key) {
  if (typeof key !== 'string') return false;
  const match = /^(\d{4})-W(\d{2})$/.exec(key);
  if (!match) return false;
  const year = Number(match[1]);
  const week = Number(match[2]);
  return week >= 1 && week <= isoWeeksInYear(year);
}

export function kstIsoWeekKey(serverEpochMs) {
  if (!isInt(serverEpochMs, 0)) return null;
  const kst = new Date(serverEpochMs + 9 * 60 * 60 * 1000);
  if (Number.isNaN(kst.getTime())) return null;
  // ISO week: 해당 주의 목요일이 속한 연도가 week-year.
  const date = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const year = date.getUTCFullYear();
  const yearStart = Date.UTC(year, 0, 1);
  const week = Math.ceil((((date.getTime() - yearStart) / 86400000) + 1) / 7);
  const key = `${String(year).padStart(4, '0')}-W${String(week).padStart(2, '0')}`;
  return isValidIsoWeekKey(key) ? key : null;
}

export function canonicalClassId(classId, rawOptions) {
  const options = readOptions(rawOptions, { allowArcherAlias: false });
  if (!options || typeof options.allowArcherAlias !== 'boolean') return null;
  if (CLASS_IDS.includes(classId)) return classId;
  if (options.allowArcherAlias && classId === 'archer') return 'ranger';
  return null;
}

export function canonicalBossId(bossId) {
  if (Object.values(ACT_BOSS_IDS).includes(bossId)) return bossId;
  return Object.prototype.hasOwnProperty.call(BOSS_ALIASES, bossId)
    ? BOSS_ALIASES[bossId]
    : null;
}

export function bossDefeatRecord(actOrBossId) {
  const bossId = Object.prototype.hasOwnProperty.call(ACT_BOSS_IDS, actOrBossId)
    ? ACT_BOSS_IDS[actOrBossId]
    : canonicalBossId(actOrBossId);
  return bossId ? `boss_defeat:${bossId}` : null;
}

export function hasCanonicalBossDefeat(records, actOrBossId) {
  const record = bossDefeatRecord(actOrBossId);
  const snap = snapshotData(records, { maxArrayLength: 100000 });
  return !!record && snap.ok && Array.isArray(snap.value) && snap.value.includes(record);
}

// 모바일 예산은 모든 축에서 데스크톱 이하여야 한다.
export function validateMobileWithinDesktop(rawMobile, rawDesktop, rawFields) {
  const mobile = snapshotData(rawMobile);
  const desktop = snapshotData(rawDesktop);
  const fields = snapshotData(rawFields);
  if (!mobile.ok || !desktop.ok || !fields.ok
    || !isPlainObject(mobile.value) || !isPlainObject(desktop.value)
    || !Array.isArray(fields.value) || fields.value.length === 0
    || !fields.value.every((f) => typeof f === 'string' && /^[A-Za-z][A-Za-z0-9_]*$/.test(f))) {
    return fail('budget-shape');
  }
  for (const field of fields.value) {
    const m = mobile.value[field];
    const d = desktop.value[field];
    if (!isFiniteNumber(m, 0) || !isFiniteNumber(d, 0)) return fail('budget-shape', { field });
    if (m > d) return fail('mobile-exceeds-desktop', { field, mobile: m, desktop: d });
  }
  return { ok: true, fields: fields.value.slice() };
}

export function validateSaveCapacity(raw) {
  const snap = snapshotData(raw, { maxStringLength: SAVE_MAX_CHARS + 1, maxArrayLength: 100000 });
  if (!snap.ok || !isPlainObject(snap.value)) return fail('save-shape');
  const {
    serialized = null,
    receiptIds = null,
    ledgerCap = LEDGER_CAP,
    maxChars = SAVE_MAX_CHARS,
  } = snap.value;
  if (!isInt(ledgerCap, 0, 100000) || !isInt(maxChars, 0, 10000000)) return fail('save-shape');
  if (serialized !== null && typeof serialized !== 'string') return fail('save-shape');
  if (typeof serialized === 'string' && serialized.length > maxChars) return fail('save-capacity');
  if (receiptIds !== null) {
    if (!Array.isArray(receiptIds)) return fail('save-shape');
    if (receiptIds.length > ledgerCap) return fail('save-capacity');
  }
  return {
    ok: true,
    serializedChars: typeof serialized === 'string' ? serialized.length : null,
    ledgerCount: Array.isArray(receiptIds) ? receiptIds.length : null,
    ledgerCap,
    maxChars,
  };
}
