// 《다크 솔트》 AA3 — 무한 지옥물결(infinite helltide) 독립 순수 엔진.
//
// 연결 descriptor: 이 모듈은 기존 필드/전투/인벤토리 규칙을 복제하지 않는다.
// 호출 측은 처치·사망·궤짝 사건을 아래 이벤트 형태로 전달하고, 반환된
// state(ember/silver 잔액 + 처리 기록)를 저장한 뒤 잔액을 자기 시스템에
// 반영한다. DOM/window/Math.random 을 사용하지 않는다.
//
// 경계 규칙(명시): 지옥물결 구간은 [startsAtMs, endsAtMs) — 시작 시각 포함,
// 종료 시각 제외. 만료 직전(endsAtMs-1)은 활성, 만료 정각(endsAtMs)은 비활성.
//
// 멱등 규칙: 성공적으로 판정된 처치/사망/궤짝 기록은 state 에 남는다.
// 저장 후 같은 기록을 다시 보내도(만료 후 재전송 포함) 재지급·재차감 없이
// duplicate 로 원래 결과를 돌려준다. 같은 ID 에 다른 payload 는 conflict 로
// 거부하고 상태를 바꾸지 않는다.
//
// 수치(테스트 가설, 확정 밸런스 아님): 60분 주기 중 처음 15분 활성, Act I→II→III
// 순환. 변형 몬스터 처치 시 잉걸불 드롭 확률 35%, 드롭량 1~3. 수수께끼의 궤짝
// 비용 잉걸불 10, 은화 보상 12.5 / 37.25 / 101.75. 지옥물결 중 사망 시
// 보유 잉걸불의 정확히 50% 손실. 소수 잔액은 십진 문자열로 완전 보존한다
// (반올림 금지, 부동소수 누적 금지).

export const HELLTIDE_FIELDS = Object.freeze(['act_i_field', 'act_ii_field', 'act_iii_field']);

export const HELLTIDE_DESCRIPTOR = Object.freeze({
  id: 'infinite_helltide',
  version: 1,
  kind: 'independent_pure_engine',
  connectsTo: Object.freeze([
    'field_system: supplies fieldId + atMs per event; this module owns only the helltide rotation',
    'combat_system: supplies killId/deathId events; this module owns ember grant/loss adjudication',
    'inventory_economy: caller persists returned state and mirrors ember/silver balances',
  ]),
  boundary: '[startsAtMs, endsAtMs) — start inclusive, end exclusive',
  hypothesis: Object.freeze({
    cycleMs: 3600000,
    durationMs: 900000,
    emberDropChance: 0.35,
    emberDropMin: 1,
    emberDropMax: 3,
    chestCostEmber: '10',
    chestSilverTiers: Object.freeze(['12.5', '37.25', '101.75']),
    deathEmberLossRate: '0.5',
  }),
});

const CYCLE_MS = HELLTIDE_DESCRIPTOR.hypothesis.cycleMs;
const DURATION_MS = HELLTIDE_DESCRIPTOR.hypothesis.durationMs;
const DROP_CHANCE = HELLTIDE_DESCRIPTOR.hypothesis.emberDropChance;
const CHEST_COST = HELLTIDE_DESCRIPTOR.hypothesis.chestCostEmber;

// ---------- 십진 문자열 연산 (BigInt 스케일, 반올림 없음) ----------

// number|string 십진 입력을 정규 십진 문자열로. 무효면 null.
function parseDecimal(value) {
  let s;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    s = String(value);
  } else if (typeof value === 'string') {
    s = value.trim();
  } else {
    return null;
  }
  const m = /^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(s);
  if (!m) return null;
  const [, sign, intPart, fracPart = '', expPart] = m;
  let digits = (intPart + fracPart).replace(/^0+(?=\d)/, '');
  let scale = fracPart.length - (expPart ? Number(expPart) : 0);
  if (!Number.isSafeInteger(scale) || Math.abs(scale) > 1000) return null;
  if (scale < 0) {
    digits += '0'.repeat(-scale);
    scale = 0;
  }
  // 뒤쪽 0 정규화 (값 보존, 표기만 축소)
  while (scale > 0 && digits.endsWith('0')) {
    digits = digits.slice(0, -1);
    scale -= 1;
  }
  if (/^0+$/.test(digits)) return '0';
  const padded = digits.padStart(scale + 1, '0');
  const out = scale === 0
    ? padded
    : `${padded.slice(0, padded.length - scale)}.${padded.slice(padded.length - scale)}`;
  return sign === '-' ? `-${out}` : out;
}

function toScaled(decStr) {
  const neg = decStr.startsWith('-');
  const [i, f = ''] = (neg ? decStr.slice(1) : decStr).split('.');
  return { units: BigInt(i + f) * (neg ? -1n : 1n), scale: f.length };
}

function fromScaled(units, scale) {
  const neg = units < 0n;
  let digits = (neg ? -units : units).toString();
  while (scale > 0 && digits.endsWith('0')) {
    digits = digits.slice(0, -1);
    scale -= 1;
  }
  if (digits === '0') return '0';
  const padded = digits.padStart(scale + 1, '0');
  const out = scale === 0
    ? padded
    : `${padded.slice(0, padded.length - scale)}.${padded.slice(padded.length - scale)}`;
  return neg ? `-${out}` : out;
}

function addDecimal(a, b) {
  const x = toScaled(a);
  const y = toScaled(b);
  const scale = Math.max(x.scale, y.scale);
  const units = x.units * 10n ** BigInt(scale - x.scale)
    + y.units * 10n ** BigInt(scale - y.scale);
  return fromScaled(units, scale);
}

function subDecimal(a, b) {
  return addDecimal(a, b.startsWith('-') ? b.slice(1) : `-${b}`);
}

function cmpDecimal(a, b) {
  const d = subDecimal(a, b);
  return d === '0' ? 0 : d.startsWith('-') ? -1 : 1;
}

// 정확히 절반 (홀수 마지막 자리도 십진으로 완전 표현, 반올림 없음)
function halfDecimal(a) {
  const { units, scale } = toScaled(a);
  if (units % 2n === 0n) return fromScaled(units / 2n, scale);
  return fromScaled(units * 5n, scale + 1);
}

// ---------- 입력 검증 헬퍼 (오염 입력: 예외 없이 거부) ----------

function isPlainObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function hasOnlyKeys(obj, allowed) {
  for (const k of Object.keys(obj)) {
    if (DANGEROUS_KEYS.has(k) || !allowed.has(k)) return false;
  }
  return true;
}

function isValidId(v) {
  return typeof v === 'string' && v.length > 0 && v.length <= 256;
}

function isValidAtMs(v) {
  // 시간 기록 누락을 0 으로 대체하지 않는다: undefined/null/문자열은 거부.
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
}

function isValidFieldId(v) {
  return HELLTIDE_FIELDS.includes(v);
}

// 기록 키에 접두사를 붙여 "__proto__" 같은 ID 값도 프로토타입 오염 없이 저장.
function recordKey(id) {
  return `id:${id}`;
}

function getRecord(map, id) {
  const key = recordKey(id);
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;
}

function isValidRecordMap(map, valueFields) {
  if (!isPlainObject(map)) return false;
  for (const [key, rec] of Object.entries(map)) {
    if (!key.startsWith('id:') || DANGEROUS_KEYS.has(key)) return false;
    if (!isPlainObject(rec)) return false;
    if (!hasOnlyKeys(rec, new Set(['fingerprint', ...valueFields]))) return false;
    if (typeof rec.fingerprint !== 'string') return false;
    for (const f of valueFields) {
      if (f === 'atMs') {
        if (!isValidAtMs(rec[f])) return false;
      } else if (f === 'fieldId') {
        if (!isValidFieldId(rec[f])) return false;
      } else if (f === 'active') {
        if (typeof rec[f] !== 'boolean') return false;
      } else if (parseDecimal(rec[f]) === null || parseDecimal(rec[f]).startsWith('-')) {
        return false;
      }
    }
  }
  return true;
}

function validateState(state) {
  if (!isPlainObject(state)) return false;
  if (!hasOnlyKeys(state, new Set(['version', 'ember', 'silver', 'kills', 'deaths', 'chests']))) return false;
  if (state.version !== 1) return false;
  for (const bal of ['ember', 'silver']) {
    const parsed = parseDecimal(state[bal]);
    if (parsed === null || parsed.startsWith('-') || typeof state[bal] !== 'string') return false;
  }
  return isValidRecordMap(state.kills, ['atMs', 'fieldId', 'active', 'emberGranted'])
    && isValidRecordMap(state.deaths, ['atMs', 'fieldId', 'active', 'emberLost'])
    && isValidRecordMap(state.chests, ['atMs', 'fieldId', 'emberSpent', 'silverGranted']);
}

function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}

function rejected(state, code, extra = {}) {
  return { ok: false, status: 'rejected', code, state: isPlainObject(state) ? cloneStateSafe(state) : state, ...extra };
}

function cloneStateSafe(state) {
  try {
    return JSON.parse(JSON.stringify(state));
  } catch {
    return state;
  }
}

// RNG: 함수 또는 { next() } 주입. [0,1) 밖/예외/누락이면 null → 원자 거부.
function drawRng(rng) {
  let r;
  try {
    if (typeof rng === 'function') r = rng();
    else if (isPlainObject(rng) && typeof rng.next === 'function') r = rng.next();
    else return null;
  } catch {
    return null;
  }
  if (typeof r !== 'number' || !Number.isFinite(r) || r < 0 || r >= 1) return null;
  return r;
}

// ---------- 상태 생성 ----------

export function createHelltideState(init = {}) {
  if (!isPlainObject(init) || !hasOnlyKeys(init, new Set(['ember', 'silver']))) return null;
  const ember = init.ember === undefined ? '0' : parseDecimal(init.ember);
  const silver = init.silver === undefined ? '0' : parseDecimal(init.silver);
  if (ember === null || silver === null || ember.startsWith('-') || silver.startsWith('-')) return null;
  return { version: 1, ember, silver, kills: {}, deaths: {}, chests: {} };
}

// ---------- 지옥물결 일정 ----------

export function getHelltideStatus(atMs) {
  if (!isValidAtMs(atMs)) return null;
  const cycleIndex = Math.floor(atMs / CYCLE_MS);
  const startsAtMs = cycleIndex * CYCLE_MS;
  const endsAtMs = startsAtMs + DURATION_MS;
  const fieldId = HELLTIDE_FIELDS[cycleIndex % HELLTIDE_FIELDS.length];
  if (atMs < endsAtMs) {
    // [startsAtMs, endsAtMs): 시작 포함, 종료 제외
    return { active: true, fieldId, cycleIndex, startsAtMs, endsAtMs };
  }
  const nextCycle = cycleIndex + 1;
  return {
    active: false,
    fieldId: null,
    cycleIndex,
    startsAtMs: null,
    endsAtMs: null,
    nextFieldId: HELLTIDE_FIELDS[nextCycle % HELLTIDE_FIELDS.length],
    nextStartsAtMs: nextCycle * CYCLE_MS,
    nextEndsAtMs: nextCycle * CYCLE_MS + DURATION_MS,
  };
}

export function isHelltideActive(fieldId, atMs) {
  if (!isValidFieldId(fieldId) || !isValidAtMs(atMs)) return false;
  const status = getHelltideStatus(atMs);
  return status.active && status.fieldId === fieldId;
}

// ---------- 공통 사건 처리 골격 ----------

function validateEvent(event, idField) {
  if (!isPlainObject(event)) return false;
  if (!hasOnlyKeys(event, new Set([idField, 'fieldId', 'atMs']))) return false;
  return isValidId(event[idField]) && isValidFieldId(event.fieldId) && isValidAtMs(event.atMs);
}

function fingerprint(event, idField) {
  return JSON.stringify([event[idField], event.fieldId, event.atMs]);
}

// ---------- 처치: 변형 잉걸불 드롭 ----------

export function applyKill(state, event, rng) {
  if (!validateState(state)) return rejected(state, 'INVALID_STATE');
  if (!validateEvent(event, 'killId')) return rejected(state, 'INVALID_INPUT');

  const fp = fingerprint(event, 'killId');
  const prior = getRecord(state.kills, event.killId);
  if (prior) {
    if (prior.fingerprint !== fp) return { ok: false, status: 'conflict', code: 'ID_PAYLOAD_CONFLICT', state: cloneState(state) };
    // 만료 후 재전송이어도 재지급 없이 원래 결과 반환
    return { ok: true, status: 'duplicate', state: cloneState(state), emberGranted: prior.emberGranted, active: prior.active };
  }

  const active = isHelltideActive(event.fieldId, event.atMs);
  let emberGranted = '0';
  if (active) {
    const chanceRoll = drawRng(rng);
    if (chanceRoll === null) return rejected(state, 'INVALID_RNG'); // 기록도 지급도 없음(원자 거부)
    if (chanceRoll < DROP_CHANCE) {
      const amountRoll = drawRng(rng);
      if (amountRoll === null) return rejected(state, 'INVALID_RNG');
      const span = HELLTIDE_DESCRIPTOR.hypothesis.emberDropMax - HELLTIDE_DESCRIPTOR.hypothesis.emberDropMin + 1;
      emberGranted = String(HELLTIDE_DESCRIPTOR.hypothesis.emberDropMin + Math.floor(amountRoll * span));
    }
  }
  // 비활성 처치도 판정 기록을 남긴다: 같은 killId 를 활성 구간으로 바꿔 재사용 불가.

  const next = cloneState(state);
  next.ember = addDecimal(next.ember, emberGranted);
  next.kills[recordKey(event.killId)] = {
    fingerprint: fp, atMs: event.atMs, fieldId: event.fieldId, active, emberGranted,
  };
  return { ok: true, status: 'applied', state: next, emberGranted, active };
}

// ---------- 사망: 잉걸불 50% 손실 ----------

export function applyDeath(state, event) {
  if (!validateState(state)) return rejected(state, 'INVALID_STATE');
  if (!validateEvent(event, 'deathId')) return rejected(state, 'INVALID_INPUT');

  const fp = fingerprint(event, 'deathId');
  const prior = getRecord(state.deaths, event.deathId);
  if (prior) {
    if (prior.fingerprint !== fp) return { ok: false, status: 'conflict', code: 'ID_PAYLOAD_CONFLICT', state: cloneState(state) };
    return { ok: true, status: 'duplicate', state: cloneState(state), emberLost: prior.emberLost, active: prior.active };
  }

  const active = isHelltideActive(event.fieldId, event.atMs);
  const emberLost = active ? halfDecimal(state.ember) : '0';

  const next = cloneState(state);
  next.ember = subDecimal(next.ember, emberLost);
  next.deaths[recordKey(event.deathId)] = {
    fingerprint: fp, atMs: event.atMs, fieldId: event.fieldId, active, emberLost,
  };
  return { ok: true, status: 'applied', state: next, emberLost, active };
}

// ---------- 수수께끼의 궤짝 개봉 ----------

export function openMysteryChest(state, event, rng) {
  if (!validateState(state)) return rejected(state, 'INVALID_STATE');
  if (!validateEvent(event, 'chestId')) return rejected(state, 'INVALID_INPUT');

  const fp = fingerprint(event, 'chestId');
  const prior = getRecord(state.chests, event.chestId);
  if (prior) {
    if (prior.fingerprint !== fp) return { ok: false, status: 'conflict', code: 'ID_PAYLOAD_CONFLICT', state: cloneState(state) };
    // 만료 후 재전송이어도 재차감·재지급 없이 원래 결과 반환
    return {
      ok: true, status: 'duplicate', state: cloneState(state),
      emberSpent: prior.emberSpent, silverGranted: prior.silverGranted,
    };
  }

  if (!isHelltideActive(event.fieldId, event.atMs)) {
    // 실패는 기록하지 않는다: 같은 궤짝을 활성 구간에 다시 시도할 수 있어야 한다.
    return { ok: false, status: 'inactive', code: 'HELLTIDE_INACTIVE', state: cloneState(state) };
  }
  if (cmpDecimal(state.ember, CHEST_COST) < 0) {
    return { ok: false, status: 'insufficient', code: 'INSUFFICIENT_EMBER', state: cloneState(state) };
  }
  const roll = drawRng(rng);
  if (roll === null) return rejected(state, 'INVALID_RNG'); // 차감 전 원자 거부, 대체 지급 없음

  const tiers = HELLTIDE_DESCRIPTOR.hypothesis.chestSilverTiers;
  const silverGranted = roll < 0.6 ? tiers[0] : roll < 0.9 ? tiers[1] : tiers[2];

  const next = cloneState(state);
  next.ember = subDecimal(next.ember, CHEST_COST);
  next.silver = addDecimal(next.silver, silverGranted);
  next.chests[recordKey(event.chestId)] = {
    fingerprint: fp, atMs: event.atMs, fieldId: event.fieldId,
    emberSpent: CHEST_COST, silverGranted,
  };
  return { ok: true, status: 'applied', state: next, emberSpent: CHEST_COST, silverGranted };
}
