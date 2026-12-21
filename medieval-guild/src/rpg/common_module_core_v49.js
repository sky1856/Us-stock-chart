// common_module_core_v49.js — 반복 모듈 코드 공용 코어 (신규, 본편 미연결)
//
// 목적: 최근 순수 로직 모듈마다 복제되던 descriptor 스냅샷, 기본 검증,
// 은화 센트 연산, 영수증 장부, 카탈로그 중복 검사, RNG 정규화, ISO 주차,
// 직업·보스 정본, 모바일 상한, 저장 용량 검사를 한곳에서 제공한다.
//
// 사용 원칙 (CHOCO 규격 확정 반영):
// - 순수 ES module, 위치는 medieval-guild/src/rpg/*_v49.js 를 유지한다.
// - 모든 블록은 BLOCK_META(freeze: id·version·deps·kind)를 선언한다.
//   kind='pure'는 상태 없는 순수 함수, kind='lifecycle'만
//   init/update/dispose(멱등)를 가진다.
// - 블록 간 직접 import 대신 이 공용 코어 import 또는 deps 주입만 쓴다.
// - 실패는 throw 없이 fail-closed { ok:false, reason } 로 반환한다.
// - 새 모듈은 입력을 먼저 snapshotData()로 복사한 뒤 검증한다. getter는 실행하지 않는다.
// - 보상 영수증 키는 receiptKey()로 내부 생성하고 외부 receiptId 주입은 거부한다.
// - 공유 장부에서는 타 시스템 영수증을 무시하되, 자기 네임스페이스 위조는 fail-closed 한다.
// - 은화 장부 정본은 정수 단위(silverUnits)·십진 문자열(silverText)이다.
//   Number 은화는 왕복이 증명되는 범위에서만 레거시 입력으로 받고,
//   화면 표시는 정수 내림으로 분리한다.
// - 성공 계획은 planLedgerAppend()/validateSaveCapacity()로 저장 가능 여부를 먼저 확인한다.
// - 이 파일은 DOM/Math.random/네트워크/저장소에 접근하지 않는 순수 ES module이다.
// - 신규 블록부터 이 규격을 적용하고, 기존 모듈은 통합 시 일괄 이관한다.

export const MODULE_ID = 'common_module_core';
export const MODULE_VERSION = 49;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  deps: Object.freeze([]),
  kind: 'pure',
});
// 블록당 예산 계약: 저장 직렬화·장부 상한, 모바일은 전 축 데스크톱 이하.
export const BLOCK_BUDGET = Object.freeze({
  saveMaxChars: 100000,
  ledgerCap: 1000,
  mobileWithinDesktop: true,
  disposeLeak: 0,
});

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
  Object.freeze({ pattern: 'silver-canonical-units', api: 'parseSilverBalance/planSilverDelta' }),
  Object.freeze({ pattern: 'receipt-ledger', api: 'parseReceiptLedger/planLedgerAppend' }),
  Object.freeze({ pattern: 'atomic-commit', api: 'planSilverLedgerCommit' }),
  Object.freeze({ pattern: 'block-meta-lifecycle', api: 'defineBlockMeta/createLifecycleBlock' }),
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

// 블록 메타 규격: BLOCK_META = freeze({id, version, deps, kind}).
// kind 'pure' = 상태 없는 순수 함수 블록, 'lifecycle' = init/update/dispose 보유.
export function defineBlockMeta(raw) {
  const snap = snapshotData(raw);
  if (!snap.ok || !isPlainObject(snap.value)) return fail('block-meta-shape');
  const { id, version = 49, deps = [], kind = 'pure' } = snap.value;
  if (!isId(id) || !isInt(version, 1, 999)
    || !Array.isArray(deps) || !deps.every((d) => isId(d))
    || new Set(deps).size !== deps.length || deps.includes(id)
    || !['pure', 'lifecycle'].includes(kind)) return fail('block-meta-shape');
  return {
    ok: true,
    meta: Object.freeze({
      id, version, deps: Object.freeze(deps.slice()), kind,
    }),
  };
}

// 생명주기 블록 래퍼: init/update/dispose 모두 멱등이다.
// - init 재호출은 no-op 성공, dispose 재호출도 no-op 성공.
// - init 전·dispose 후 update는 fail-closed.
// - init 중 ctx.onDispose(fn)로 등록한 자원은 dispose에서 역순 해제되고,
//   dispose 후 resourceCount()는 0이어야 한다(누수 0 계약).
// - init hook이 throw하면 등록된 자원을 롤백하고 실패를 반환한다.
export function createLifecycleBlock(rawMeta, rawHooks) {
  const defined = defineBlockMeta(rawMeta);
  if (!defined.ok) return defined;
  if (defined.meta.kind !== 'lifecycle') return fail('block-meta-kind');
  const hooks = {};
  for (const name of ['init', 'update', 'dispose']) {
    const d = rawHooks && typeof rawHooks === 'object'
      ? Object.getOwnPropertyDescriptor(rawHooks, name) : undefined;
    if (d && (!('value' in d) || typeof d.value !== 'function')) return fail('lifecycle-shape');
    hooks[name] = d ? d.value : null;
  }
  let state = 'created'; // created | initialized | disposed
  let disposers = [];
  const runDisposers = () => {
    const pending = disposers;
    disposers = [];
    let failed = false;
    for (let i = pending.length - 1; i >= 0; i -= 1) {
      try { pending[i](); } catch { failed = true; }
    }
    return !failed;
  };
  const block = {
    meta: defined.meta,
    state: () => state,
    resourceCount: () => disposers.length,
    init(rawDeps) {
      if (state === 'initialized') return { ok: true, already: true, state };
      if (state === 'disposed') return fail('lifecycle-disposed');
      const ctx = Object.freeze({
        deps: rawDeps ?? Object.freeze({}),
        onDispose(fn) {
          if (typeof fn !== 'function') return fail('lifecycle-shape');
          disposers.push(fn);
          return { ok: true, resourceCount: disposers.length };
        },
      });
      try {
        const result = hooks.init ? hooks.init(ctx) : { ok: true };
        if (result && result.ok === false) {
          runDisposers();
          return fail(typeof result.reason === 'string' ? result.reason : 'lifecycle-init');
        }
      } catch {
        runDisposers();
        return fail('lifecycle-init-threw');
      }
      state = 'initialized';
      return { ok: true, already: false, state, resourceCount: disposers.length };
    },
    update(rawInput) {
      if (state === 'created') return fail('lifecycle-not-initialized');
      if (state === 'disposed') return fail('lifecycle-disposed');
      try {
        const result = hooks.update ? hooks.update(rawInput) : { ok: true };
        if (result && result.ok === false) {
          return fail(typeof result.reason === 'string' ? result.reason : 'lifecycle-update');
        }
        return { ok: true, state, ...(isPlainObject(result) ? result : {}) };
      } catch {
        return fail('lifecycle-update-threw');
      }
    },
    dispose() {
      if (state === 'disposed') return { ok: true, already: true, state, resourceCount: 0 };
      let hookFailed = false;
      try {
        if (hooks.dispose) hooks.dispose();
      } catch { hookFailed = true; }
      const released = runDisposers();
      state = 'disposed';
      if (hookFailed || !released) return fail('lifecycle-dispose-threw');
      return { ok: true, already: false, state, resourceCount: 0 };
    },
  };
  return { ok: true, block: Object.freeze(block) };
}

// 은화 장부 정본 (DOT 지적 반영):
// - 정본은 정수 단위 silverUnits(1은화 = 10^8 단위, 최대 소수 8자리,
//   예: 287.20896 = 28720896000 단위)와 그 십진 문자열 silverText다.
//   두 표현은 SILVER_MAX_UNITS까지 왕복이 정확하다.
// - Number 은화는 정본이 아니다. ±1 단위를 Number로 구분할 수 없는
//   구간(예: 90071992.54740990과 ...991 단위는 같은 Number)에서는
//   레거시 Number 입력을 fail-closed로 거부한다. 반례:
//   Number 9007199254740991을 은화로 저장·복원하면 ...990으로 깨진다.
// - 화면 표시는 정수 내림(silverDisplay)으로 분리한다.
export const SILVER_DECIMAL_PLACES = 8;
export const SILVER_UNITS_PER_SILVER = 10 ** SILVER_DECIMAL_PLACES;
export const SILVER_MAX_UNITS = Number.MAX_SAFE_INTEGER;
export const SILVER_MAX_TEXT = '90071992.54740991';

// 십진 문자열(정본) -> 단위 정수. 소수 8자리 초과·상한 초과는 null.
export function silverTextToUnits(text) {
  if (typeof text !== 'string' || text.length > 32) return null;
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) return null;
  const frac = match[2] ?? '';
  if (frac.length > SILVER_DECIMAL_PLACES) return null;
  const unitsText = (match[1] + frac.padEnd(SILVER_DECIMAL_PLACES, '0'))
    .replace(/^0+(?=\d)/, '');
  if (unitsText.length > 16) return null;
  const units = Number(unitsText);
  return Number.isSafeInteger(units) && units <= SILVER_MAX_UNITS ? units : null;
}

// 단위 정수 -> 십진 문자열(정본). 뒤 0은 잘라 정규형으로 만든다.
export function unitsToSilverText(units) {
  if (!isInt(units, 0, SILVER_MAX_UNITS)) return null;
  const digits = String(units).padStart(SILVER_DECIMAL_PLACES + 1, '0');
  const whole = digits.slice(0, -SILVER_DECIMAL_PLACES);
  const frac = digits.slice(-SILVER_DECIMAL_PLACES).replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : whole;
}

// 레거시 Number 은화 -> 단위 정수. 왕복이 증명될 때만 허용한다:
// 파싱한 단위의 정규 문자열이 같은 Number로 돌아오고, ±1 단위가
// 다른 Number로 구분되어야 한다. 구분 불가 구간은 null(fail-closed).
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
  if (!Number.isSafeInteger(units) || units > SILVER_MAX_UNITS) return null;
  if (Number(unitsToSilverText(units)) !== silver) return null;
  const asNumber = (u) => Number(unitsToSilverText(u));
  if (units > 0 && asNumber(units - 1) === silver) return null;
  if (units < SILVER_MAX_UNITS && asNumber(units + 1) === silver) return null;
  return units;
}

// Number 은화는 표시·호환용 파생값일 뿐 정본이 아니다. 상한 근처에서는
// ±1 단위가 같은 Number가 될 수 있으므로 저장에는 silverUnits/Text를 쓴다.
export function unitsToSilver(units) {
  const text = unitsToSilverText(units);
  return text === null ? null : Number(text);
}

// Number 파생값이 단위를 정확히 구분하는지 여부.
export function silverNumberIsExact(units) {
  if (!isInt(units, 0, SILVER_MAX_UNITS)) return false;
  return silverToUnits(unitsToSilver(units)) === units;
}

// 잔액 입력 정규화: silverUnits(정수) | silverText(십진 문자열) |
// silver(레거시 Number, 왕복 가능 범위만). 여럿이 오면 서로 일치해야 한다.
export function parseSilverBalance(raw) {
  const snap = snapshotData(raw);
  if (!snap.ok || !isPlainObject(snap.value)) return fail('wallet-shape');
  const { silver, silverText, silverUnits } = snap.value;
  const candidates = [];
  if (silverUnits !== undefined) {
    if (!isInt(silverUnits, 0, SILVER_MAX_UNITS)) return fail('wallet-shape');
    candidates.push(silverUnits);
  }
  if (silverText !== undefined) {
    const units = silverTextToUnits(silverText);
    if (units === null) {
      const huge = typeof silverText === 'string' && /^\d{9,}/.test(silverText);
      return fail(huge ? 'save-capacity' : 'wallet-shape');
    }
    candidates.push(units);
  }
  if (silver !== undefined) {
    const units = silverToUnits(silver);
    if (units === null) {
      const huge = isFiniteNumber(silver, 0)
        && silver > SILVER_MAX_UNITS / SILVER_UNITS_PER_SILVER;
      return fail(huge ? 'save-capacity' : 'wallet-shape');
    }
    candidates.push(units);
  }
  if (candidates.length === 0) return fail('wallet-shape');
  if (!candidates.every((u) => u === candidates[0])) return fail('wallet-shape');
  const units = candidates[0];
  return {
    ok: true,
    silverUnits: units,
    silverText: unitsToSilverText(units),
    silver: unitsToSilver(units),
    silverDisplay: Math.floor(units / SILVER_UNITS_PER_SILVER),
    silverNumberExact: silverNumberIsExact(units),
  };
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
// Number·십진 문자열·단위 정수 어느 정본 입력이든 표시값은 같다.
export function silverDisplay(silver) {
  if (typeof silver === 'string') {
    const units = silverTextToUnits(silver);
    return units === null ? null : Math.floor(units / SILVER_UNITS_PER_SILVER);
  }
  return isFiniteNumber(silver, 0) ? Math.floor(silver) : null;
}

// 레거시 Number 증감 -> 단위 정수. 센트(소수 2자리)까지만 허용.
function deltaSilverToUnits(deltaSilver) {
  if (!isFiniteNumber(deltaSilver)) return null;
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/.exec(String(deltaSilver));
  if (!match) return null;
  const frac = match[3] ?? '';
  const exponent = Number(match[4] ?? 0) - frac.length + SILVER_DECIMAL_PLACES;
  if (exponent < SILVER_DECIMAL_PLACES - 2) return null; // 센트 미만
  const unitsText = (match[2] + frac).replace(/^0+(?=\d)/, '') + '0'.repeat(exponent);
  if (unitsText.length > 16) return null;
  const units = Number(unitsText);
  if (!Number.isSafeInteger(units)) return null;
  return match[1] === '-' ? -units : units;
}

// 증감 계획. 잔액은 silverUnits/silverText/silver(레거시) 중 하나,
// 증감은 deltaUnits(정수 단위, 1단위=10^-8은화까지 정확) 또는
// deltaSilver(센트 단위로 떨어지는 레거시 Number) 중 하나다.
// 둘 다 오면 일치해야 한다. 성공해도 잔액이 그대로인 경우는
// delta 0뿐이며, 상한 초과는 잔액 불변 실패로 끝난다(조용한 무변화 금지).
export function planSilverDelta(raw) {
  const snap = snapshotData(raw);
  if (!snap.ok || !isPlainObject(snap.value)) return fail('wallet-shape');
  const balance = parseSilverBalance(snap.value);
  if (!balance.ok) return balance;
  const { deltaSilver, deltaUnits } = snap.value;
  const candidates = [];
  if (deltaUnits !== undefined) {
    if (!isInt(deltaUnits)) return fail('wallet-shape');
    candidates.push(deltaUnits);
  }
  if (deltaSilver !== undefined) {
    // 레거시 Number 증감은 센트 단위로 정확히 떨어질 때만 허용한다.
    // 십진 문자열로 판정해 0.00000001 같은 센트 미만이 허용 오차로
    // 새어 성공+잔액 무변화가 되는 일을 막는다.
    const deltaUnitsFromSilver = deltaSilverToUnits(deltaSilver);
    if (deltaUnitsFromSilver === null) return fail('wallet-shape');
    candidates.push(deltaUnitsFromSilver);
  }
  if (candidates.length === 0) return fail('wallet-shape');
  if (!candidates.every((u) => u === candidates[0])) return fail('wallet-shape');
  const delta = candidates[0];
  const unchanged = {
    silver: balance.silver,
    silverUnits: balance.silverUnits,
    silverText: balance.silverText,
    silverDisplay: balance.silverDisplay,
  };
  const nextUnits = balance.silverUnits + delta;
  if (!Number.isSafeInteger(nextUnits) || nextUnits > SILVER_MAX_UNITS) {
    return fail('save-capacity', unchanged);
  }
  if (nextUnits < 0) return fail('insufficient-silver', unchanged);
  return {
    ok: true,
    ...unchanged,
    deltaUnits: delta,
    deltaSilver: delta / SILVER_UNITS_PER_SILVER,
    nextSilverUnits: nextUnits,
    nextSilverText: unitsToSilverText(nextUnits),
    nextSilver: unitsToSilver(nextUnits),
    nextSilverDisplay: Math.floor(nextUnits / SILVER_UNITS_PER_SILVER),
    nextSilverNumberExact: silverNumberIsExact(nextUnits),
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

// 원자 커밋 계약 (DOT 지적 반영): 잔액과 영수증은 실제 저장 한 번으로
// 함께 커밋한다. 저장 실패 시 옛 상태가 정본이며, 같은 거래ID로
// 재접속·재시도하면 같은 커밋이 다시 계획된다. 저장 성공 후 재시도는
// 중복(지급 0)으로 끝난다. 어느 쪽이든 이중 지급은 없다.
export const COMMIT_CONTRACT = Object.freeze({
  commitOnce: 'silverUnits+silverText+receiptIds를 한 번의 저장으로 원자 반영',
  onSaveFailure: '옛 상태가 정본, 확정 표시 금지, 같은 거래ID로 재시도',
  onRetryAfterSave: '중복으로 판정해 지급 0, 잔액·장부 불변',
  transactionIdRequired: true,
});

// 은화 변경의 유일한 공용 경로. 거래ID(내부 생성 영수증 키)가 없으면
// 거부한다. 조회(query) 경로는 이 함수를 호출하지 않는다.
// 입력: {silver|silverText|silverUnits, deltaSilver|deltaUnits,
//        receiptIds, receipt:{prefix,parts} | transactionId+prefix,
//        cap?, validSuffixes?}
export function planSilverLedgerCommit(raw) {
  if (hasExternalReceiptId(raw)) return fail('external-receipt-id');
  const snap = snapshotData(raw, { maxArrayLength: 100000 });
  if (!snap.ok || !isPlainObject(snap.value)) return fail('commit-shape');
  const input = snap.value;
  let transactionId = null;
  let prefix = null;
  if (isPlainObject(input.receipt)) {
    prefix = input.receipt.prefix;
    if (!Array.isArray(input.receipt.parts)) return fail('commit-shape');
    transactionId = receiptKey(prefix, ...input.receipt.parts);
    if (!transactionId) return fail('receipt-forged');
  }
  if (input.transactionId !== undefined) {
    if (typeof input.transactionId !== 'string'
      || typeof input.prefix !== 'string'
      || !input.transactionId.startsWith(input.prefix)) {
      return fail('transaction-id-required');
    }
    if (transactionId !== null && transactionId !== input.transactionId) {
      return fail('transaction-id-required');
    }
    transactionId = input.transactionId;
    prefix = input.prefix;
  }
  if (!transactionId || !prefix) return fail('transaction-id-required');
  if (!Array.isArray(input.receiptIds)) return fail('ledger-shape');
  const balance = parseSilverBalance(input);
  if (!balance.ok) return balance;
  const appended = planLedgerAppend({
    receiptIds: input.receiptIds,
    receiptId: transactionId,
    prefix,
    cap: input.cap ?? LEDGER_CAP,
    validSuffixes: input.validSuffixes ?? null,
  });
  if (!appended.ok) {
    return { ...appended, paidUnits: 0, transactionId, ...balanceFields(balance) };
  }
  if (appended.duplicate) {
    return {
      ok: true,
      duplicate: true,
      paidUnits: 0,
      paid: 0,
      transactionId,
      ...balanceFields(balance),
      nextSilverUnits: balance.silverUnits,
      nextSilverText: balance.silverText,
      nextSilver: balance.silver,
      nextSilverDisplay: balance.silverDisplay,
      nextReceiptIds: appended.nextReceiptIds,
      commit: commitOf(balance.silverUnits, appended.nextReceiptIds, transactionId),
      contract: COMMIT_CONTRACT,
    };
  }
  const moved = planSilverDelta(input);
  if (!moved.ok) return { ...moved, paidUnits: 0, transactionId };
  const commit = commitOf(moved.nextSilverUnits, appended.nextReceiptIds, transactionId);
  const capacity = validateSaveCapacity({
    serialized: JSON.stringify(commit),
    receiptIds: appended.nextReceiptIds,
  });
  if (!capacity.ok) return { ...capacity, paidUnits: 0, transactionId, ...balanceFields(balance) };
  return {
    ok: true,
    duplicate: false,
    paidUnits: moved.deltaUnits,
    paid: moved.deltaSilver,
    transactionId,
    ...moved,
    nextReceiptIds: appended.nextReceiptIds,
    commit,
    contract: COMMIT_CONTRACT,
  };
}

function balanceFields(balance) {
  return {
    silver: balance.silver,
    silverUnits: balance.silverUnits,
    silverText: balance.silverText,
    silverDisplay: balance.silverDisplay,
  };
}

function commitOf(silverUnits, receiptIds, transactionId) {
  return Object.freeze({
    silverUnits,
    silverText: unitsToSilverText(silverUnits),
    silverDisplay: Math.floor(silverUnits / SILVER_UNITS_PER_SILVER),
    receiptIds: Object.freeze(receiptIds.slice()),
    transactionId,
  });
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
