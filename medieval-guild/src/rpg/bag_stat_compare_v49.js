// PPP1 bag_stat_compare_v49.js — 현재 장착 vs 가방 아이템 스탯 증감·전투력 변화 계산기
// 배정: sky1856/Us-stock-chart PR #1 댓글 7914005697 (신규 독립 모듈, 본편 미연결)
// 순수 ES module. DOM·난수 없음. 숫자·가중치는 전부 테스트 가설이며
// 본편 통합·실기기 표시는 미검증이다.
// 오염 입력은 descriptor 스냅샷으로 fail-closed 처리한다:
//   - accessor(getter/setter)는 실행하지 않고 거부한다(던지는 getter 포함).
//   - sparse 배열, 심볼/비열거 키, __proto__/constructor/prototype 키,
//     클래스 인스턴스, 미등록 키/스탯, NaN/Infinity, 거대 수치,
//     표시 자릿수를 넘는 소수는 전부 거부한다.
// 소수점 정확성: 스탯값은 표시 자릿수만큼 스케일한 정수로만 계산하고,
//   전투력은 milli 단위 정수(BigInt 경유)로 누적해 부동소수 오차를 만들지 않는다.
//   예) 치명타율 12.3 - 10.1 = 2.2 (float 뺄셈의 2.1999…가 아님).

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'unverified',
  device: 'unverified',
});

// 장비 슬롯 등록 목록(비교는 같은 슬롯끼리만 허용).
export const EQUIP_SLOTS = Object.freeze([
  'weapon', 'offhand', 'helmet', 'shoulders', 'chest', 'gloves',
  'belt', 'boots', 'amulet', 'ring_left', 'ring_right', 'charm',
]);
const SLOT_SET = new Set(EQUIP_SLOTS);

// 스탯 등록 목록(표시 순서 고정). decimals=허용 소수 자릿수,
// powerWeight=스탯 1단위당 전투력(테스트 가설), maxAbs=허용 절댓값 상한.
export const STAT_DEFS = Object.freeze([
  Object.freeze({ id: 'atk', label: '공격력', unit: '', decimals: 0, powerWeight: 10, maxAbs: 100000 }),
  Object.freeze({ id: 'def', label: '방어력', unit: '', decimals: 0, powerWeight: 8, maxAbs: 100000 }),
  Object.freeze({ id: 'hp', label: '체력', unit: '', decimals: 0, powerWeight: 0.5, maxAbs: 1000000 }),
  Object.freeze({ id: 'mp', label: '마나', unit: '', decimals: 0, powerWeight: 0.3, maxAbs: 1000000 }),
  Object.freeze({ id: 'crit_rate', label: '치명타율', unit: '%', decimals: 1, powerWeight: 12, maxAbs: 1000 }),
  Object.freeze({ id: 'crit_damage', label: '치명타피해', unit: '%', decimals: 1, powerWeight: 3, maxAbs: 10000 }),
  Object.freeze({ id: 'attack_speed', label: '공격속도', unit: '', decimals: 2, powerWeight: 400, maxAbs: 100 }),
  Object.freeze({ id: 'move_speed', label: '이동속도', unit: '%', decimals: 1, powerWeight: 5, maxAbs: 1000 }),
  Object.freeze({ id: 'accuracy', label: '명중률', unit: '%', decimals: 1, powerWeight: 6, maxAbs: 1000 }),
  Object.freeze({ id: 'evasion', label: '회피율', unit: '%', decimals: 1, powerWeight: 9, maxAbs: 1000 }),
  Object.freeze({ id: 'lifesteal', label: '생명력흡수', unit: '%', decimals: 1, powerWeight: 20, maxAbs: 1000 }),
  Object.freeze({ id: 'cooldown_reduction', label: '쿨타임감소', unit: '%', decimals: 1, powerWeight: 15, maxAbs: 1000 }),
]);
const STAT_BY_ID = new Map(STAT_DEFS.map((d) => [d.id, d]));
export const POWER_WEIGHTS = Object.freeze(
  Object.fromEntries(STAT_DEFS.map((d) => [d.id, d.powerWeight])),
);

export const LIMITS = Object.freeze({
  maxCandidates: 200,
  maxNameChars: 30,
  maxSnapshotDepth: 6,
  maxSnapshotNodes: 4096,
});

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_:-]{0,127}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// ---- descriptor 스냅샷 (getter 미실행, fail-closed) ----
// 성공 시 null-prototype 복제본, 실패 시 null. 원본은 건드리지 않는다.
function snapshot(value, depth, budget) {
  if (depth > LIMITS.maxSnapshotDepth) return null;
  budget.nodes += 1;
  if (budget.nodes > LIMITS.maxSnapshotNodes) return null;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return value; // NaN/Infinity는 값 검증 단계에서 거부
  if (typeof value !== 'object') return null; // undefined/function/symbol/bigint 거부

  let descriptors;
  let symbols;
  try {
    const proto = Object.getPrototypeOf(value);
    const isArr = Array.isArray(value);
    if (!isArr && proto !== Object.prototype && proto !== null) return null;
    if (isArr && proto !== Array.prototype) return null;
    descriptors = Object.getOwnPropertyDescriptors(value);
    symbols = Object.getOwnPropertySymbols(value);
  } catch {
    return null; // Proxy 등에서 던져도 fail-closed
  }
  if (symbols.length > 0) return null;

  if (Array.isArray(value)) {
    const lenDesc = descriptors.length;
    if (!lenDesc || !('value' in lenDesc)) return null;
    const len = lenDesc.value;
    if (!Number.isSafeInteger(len) || len < 0 || len > LIMITS.maxCandidates) return null;
    const out = [];
    for (const key of Object.keys(descriptors)) {
      if (key === 'length') continue;
      if (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= len) return null; // 배열 추가 속성 거부
    }
    for (let i = 0; i < len; i += 1) {
      const desc = descriptors[String(i)];
      if (!desc || !('value' in desc) || desc.enumerable !== true) return null; // sparse/accessor 거부
      const child = snapshot(desc.value, depth + 1, budget);
      if (child === null && desc.value !== null) return null;
      out.push(child);
    }
    return out;
  }

  const out = Object.create(null);
  for (const [key, desc] of Object.entries(descriptors)) {
    if (FORBIDDEN_KEYS.has(key)) return null;
    if (!('value' in desc) || desc.enumerable !== true) return null; // accessor·비열거 거부
    const child = snapshot(desc.value, depth + 1, budget);
    if (child === null && desc.value !== null) return null;
    out[key] = child;
  }
  return out;
}

function snapInput(raw) {
  const budget = { nodes: 0 };
  const snapped = snapshot(raw, 0, budget);
  if (!snapped || typeof snapped !== 'object' || Array.isArray(snapped)) return null;
  return snapped;
}

function hasOnlyKeys(obj, allowed) {
  return Object.keys(obj).every((k) => allowed.includes(k));
}

// ---- 소수점 정확 변환: 값 -> 스케일 정수 ----
// 표시 자릿수를 넘는 소수(예: atk 10.5, crit_rate 12.55, attack_speed 1.005)는 거부.
// 0.29처럼 이진 표현 오차만 있는 값은 정확한 스케일 정수로 정규화한다.
function toScaled(value, def) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (Math.abs(value) > def.maxAbs) return null; // 거대 수치 거부
  const scale = 10 ** def.decimals;
  const raw = value * scale;
  const rounded = Math.round(raw);
  if (!Number.isSafeInteger(rounded)) return null;
  if (Math.abs(raw - rounded) > 1e-6) return null; // 허용 자릿수 초과
  return rounded === 0 ? 0 : rounded; // -0 정규화
}

function fromScaled(scaled, def) {
  return scaled / (10 ** def.decimals);
}

// 스케일 정수를 부동소수 없이 문자열로. sign=true면 양수에 '+'를 붙인다.
function formatScaled(scaled, decimals, sign) {
  const neg = scaled < 0;
  const abs = Math.abs(scaled);
  const scale = 10 ** decimals;
  const intPart = Math.floor(abs / scale);
  let text = String(intPart);
  if (decimals > 0) {
    text += `.${String(abs % scale).padStart(decimals, '0')}`;
  }
  if (neg) return `-${text}`;
  return sign && scaled > 0 ? `+${text}` : text;
}

// 전투력 milli 단위: 스케일 정수 1단위당 기여.
// powerWeight*1000이 10^decimals로 나누어떨어지도록 가중치를 골라 항상 정수다.
function powerMilliPerScaledUnit(def) {
  return Math.round(def.powerWeight * 1000) / (10 ** def.decimals);
}

// milli 전투력 -> 표시 문자열(소수 최대 3자리, 끝 0 제거). 부호 규칙은 formatScaled와 동일.
function formatPowerMilli(milli, sign) {
  if (milli === 0) return '0';
  const text = formatScaled(milli, 3, sign);
  return text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text;
}

// ---- 입력 검증/정규화 ----
// stats 객체 -> Map(statId -> 스케일 정수). 실패 시 null.
function parseStats(rawStats, { allowNegative }) {
  if (!rawStats || typeof rawStats !== 'object' || Array.isArray(rawStats)) return null;
  const out = new Map();
  for (const [key, value] of Object.entries(rawStats)) {
    const def = STAT_BY_ID.get(key);
    if (!def) return null; // 미등록 스탯 거부
    const scaled = toScaled(value, def);
    if (scaled === null) return null;
    if (!allowNegative && scaled < 0) return null;
    out.set(key, scaled);
  }
  return out;
}

// 아이템 스냅샷 -> {id, slot, name, stats:Map}. 실패 시 null.
function parseItem(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!hasOnlyKeys(raw, ['id', 'slot', 'name', 'stats'])) return null;
  if (typeof raw.id !== 'string' || !ID_PATTERN.test(raw.id)) return null;
  if (typeof raw.slot !== 'string' || !SLOT_SET.has(raw.slot)) return null;
  let name = null;
  if ('name' in raw) {
    if (typeof raw.name !== 'string' || raw.name.length < 1
      || raw.name.length > LIMITS.maxNameChars || /[\u0000-\u001f\u007f]/.test(raw.name)) return null;
    name = raw.name;
  }
  if (!('stats' in raw)) return null;
  const stats = parseStats(raw.stats, { allowNegative: true }); // 저주 아이템 음수 허용
  if (!stats) return null;
  return { id: raw.id, slot: raw.slot, name, stats };
}

function powerMilliOf(statsMap) {
  let total = 0n;
  for (const [id, scaled] of statsMap) {
    total += BigInt(scaled) * BigInt(powerMilliPerScaledUnit(STAT_BY_ID.get(id)));
  }
  // 스탯 상한 덕에 항상 안전 정수 범위 안이다.
  return Number(total);
}

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

function fail(reason) {
  return deepFreeze({ ok: false, reason });
}

// ---- 공개 API ----

export function getStatDef(statId) {
  return typeof statId === 'string' ? (STAT_BY_ID.get(statId) ?? null) : null;
}

export function listStats() {
  return STAT_DEFS.map((d) => ({ ...d }));
}

// 단일 델타 표시: ▲+값 / ▼-값 / 동일. delta는 표시 단위 숫자(자릿수 규칙 동일 적용).
export function formatStatDelta(statId, delta) {
  const def = getStatDef(statId);
  if (!def) return null;
  const scaled = toScaled(delta, def);
  if (scaled === null) return null;
  if (scaled === 0) return '동일';
  const arrow = scaled > 0 ? '▲' : '▼';
  return `${arrow}${formatScaled(scaled, def.decimals, true)}${def.unit}`;
}

// 핵심 비교(정규화된 입력 전용).
function compareParsed(equipped, candidate, baseStats) {
  const rows = [];
  let upCount = 0;
  let downCount = 0;
  let sameCount = 0;
  for (const def of STAT_DEFS) {
    const inEquipped = equipped ? equipped.stats.has(def.id) : false;
    const inCandidate = candidate.stats.has(def.id);
    if (!inEquipped && !inCandidate) continue; // 양쪽 다 없는 스탯은 표시하지 않음
    const fromScaledVal = inEquipped ? equipped.stats.get(def.id) : 0;
    const toScaledValue = inCandidate ? candidate.stats.get(def.id) : 0;
    const deltaScaled = toScaledValue - fromScaledVal;
    const trend = deltaScaled > 0 ? 'up' : deltaScaled < 0 ? 'down' : 'same';
    if (trend === 'up') upCount += 1;
    else if (trend === 'down') downCount += 1;
    else sameCount += 1;
    rows.push({
      stat: def.id,
      label: def.label,
      unit: def.unit,
      from: fromScaled(fromScaledVal, def),
      to: fromScaled(toScaledValue, def),
      delta: fromScaled(deltaScaled, def),
      trend,
      symbol: trend === 'up' ? '▲' : trend === 'down' ? '▼' : '—',
      text: deltaScaled === 0
        ? '동일'
        : `${trend === 'up' ? '▲' : '▼'}${formatScaled(deltaScaled, def.decimals, true)}${def.unit}`,
      powerDeltaMilli: deltaScaled * powerMilliPerScaledUnit(def),
    });
  }

  const itemPowerBeforeMilli = equipped ? powerMilliOf(equipped.stats) : 0;
  const itemPowerAfterMilli = powerMilliOf(candidate.stats);
  const basePowerMilli = powerMilliOf(baseStats);
  const powerBeforeMilli = basePowerMilli + itemPowerBeforeMilli;
  const powerAfterMilli = basePowerMilli + itemPowerAfterMilli;
  const powerDeltaMilli = powerAfterMilli - powerBeforeMilli;

  // 변화율: 기준 전투력이 0 이하이면 Infinity/왜곡 수치를 만들지 않고 null.
  // 백분율 소수 2자리, BigInt 유리수 반올림(0에서 먼 쪽).
  let powerDeltaPercent = null;
  if (powerBeforeMilli > 0) {
    const num = BigInt(powerDeltaMilli) * 10000n;
    const den = BigInt(powerBeforeMilli);
    const neg = num < 0n;
    const absNum = neg ? -num : num;
    let hundredths = absNum / den;
    if ((absNum % den) * 2n >= den) hundredths += 1n;
    powerDeltaPercent = Number(neg ? -hundredths : hundredths) / 100;
    if (powerDeltaPercent === 0) powerDeltaPercent = 0;
  }

  const verdict = !equipped
    ? 'equip-empty'
    : powerDeltaMilli > 0 ? 'upgrade' : powerDeltaMilli < 0 ? 'downgrade' : 'sidegrade';

  return deepFreeze({
    ok: true,
    slot: candidate.slot,
    equippedId: equipped ? equipped.id : null,
    candidateId: candidate.id,
    rows,
    summary: { upCount, downCount, sameCount, hasTradeoff: upCount > 0 && downCount > 0 },
    itemPowerBefore: itemPowerBeforeMilli / 1000,
    itemPowerAfter: itemPowerAfterMilli / 1000,
    powerBefore: powerBeforeMilli / 1000,
    powerAfter: powerAfterMilli / 1000,
    powerBeforeMilli,
    powerAfterMilli,
    powerDelta: powerDeltaMilli / 1000,
    powerDeltaMilli,
    powerDeltaText: powerDeltaMilli === 0
      ? '동일'
      : `${powerDeltaMilli > 0 ? '▲' : '▼'}${formatPowerMilli(powerDeltaMilli, true)}`,
    powerDeltaPercent,
    verdict,
  });
}

// 현재 장착(equipped, 빈 슬롯이면 null) vs 가방 아이템(candidate) 비교.
// baseStats(선택): 캐릭터 기본 스탯. 총 전투력 변화율의 기준에 포함된다.
export function compareBagItem(rawInput) {
  const input = snapInput(rawInput);
  if (!input || !hasOnlyKeys(input, ['equipped', 'candidate', 'baseStats'])) return fail('shape');
  if (!('candidate' in input) || !('equipped' in input)) return fail('shape');

  const candidate = parseItem(input.candidate);
  if (!candidate) return fail('candidate');
  let equipped = null;
  if (input.equipped !== null) {
    equipped = parseItem(input.equipped);
    if (!equipped) return fail('equipped');
    if (equipped.slot !== candidate.slot) return fail('slot-mismatch');
    if (equipped.id === candidate.id) return fail('same-item');
  }
  let baseStats = new Map();
  if ('baseStats' in input) {
    baseStats = parseStats(input.baseStats, { allowNegative: false });
    if (!baseStats) return fail('base-stats');
  }
  if (candidate.stats.size === 0 && (!equipped || equipped.stats.size === 0)) {
    return fail('empty-stats');
  }
  return compareParsed(equipped, candidate, baseStats);
}

// 가방 후보 여러 개를 같은 장착 아이템과 비교해 전투력 변화 내림차순 정렬.
// 동률이면 candidateId 오름차순(코드포인트)으로 결정적으로 정렬한다.
export function compareBagItems(rawInput) {
  const input = snapInput(rawInput);
  if (!input || !hasOnlyKeys(input, ['equipped', 'candidates', 'baseStats'])) return fail('shape');
  if (!('candidates' in input) || !('equipped' in input)) return fail('shape');
  if (!Array.isArray(input.candidates)
    || input.candidates.length < 1
    || input.candidates.length > LIMITS.maxCandidates) return fail('candidates');

  let equipped = null;
  if (input.equipped !== null) {
    equipped = parseItem(input.equipped);
    if (!equipped) return fail('equipped');
  }
  let baseStats = new Map();
  if ('baseStats' in input) {
    baseStats = parseStats(input.baseStats, { allowNegative: false });
    if (!baseStats) return fail('base-stats');
  }

  const seen = new Set();
  const results = [];
  for (const rawCandidate of input.candidates) {
    const candidate = parseItem(rawCandidate);
    if (!candidate) return fail('candidate');
    if (seen.has(candidate.id)) return fail('duplicate-candidate');
    seen.add(candidate.id);
    if (equipped) {
      if (equipped.slot !== candidate.slot) return fail('slot-mismatch');
      if (equipped.id === candidate.id) return fail('same-item');
    }
    if (candidate.stats.size === 0 && (!equipped || equipped.stats.size === 0)) {
      return fail('empty-stats');
    }
    results.push(compareParsed(equipped, candidate, baseStats));
  }
  results.sort((a, b) => (b.powerDeltaMilli - a.powerDeltaMilli)
    || (a.candidateId < b.candidateId ? -1 : a.candidateId > b.candidateId ? 1 : 0));
  return deepFreeze({
    ok: true,
    slot: results[0].slot,
    equippedId: equipped ? equipped.id : null,
    ranked: results.map((r, i) => ({ rank: i + 1, ...r })),
    bestCandidateId: results[0].candidateId,
  });
}
