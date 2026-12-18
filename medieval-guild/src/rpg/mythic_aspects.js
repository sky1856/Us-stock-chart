// 《다크 솔트》 전설 장비 위상(Aspect) 추출/도감/각인 — 독립 순수 엔진.
//
// 연결 descriptor (기존 장비 규칙을 복제하지 않는다. 호스트가 아래 형태만 맞춰 넘긴다):
//   state = {
//     version: 1,
//     silver: "123.456",                       // 십진 문자열. 부동소수점/반올림 없이 BigInt로 차감
//     materials: [{ materialId, quantity }],   // quantity는 안전한 정수
//     equipment: [{ id, locked?, equipped?, aspect, ...호스트필드 }],
//       aspect = null | { aspectId, value, min, max }  // value/min/max는 십진 문자열
//       호스트필드(name/slot/rarity/stats 등)는 검증 후 그대로 보존된다.
//     codex: [{ aspectId, min, max, bestValue, storedValues: ["..", ..] }],
//       storedValues = 추출로 쌓인 각인 가능 횟수(각 값 보존). 비어도 도감 기록(bestValue)은 남는다.
//     processedRequests: [{ requestId, operation, fingerprint, outcome }],
//   }
//   extract request = { requestId, equipmentId, cost? }
//   imprint request = { requestId, equipmentId, aspectId, overwrite?, valueMode?, cost? }
//     valueMode: "preserve"(기본, 저장된 최고 수치 그대로) | "reroll"(주입 RNG로 [min,max] 재굴림)
//   cost = { silver?, materials?: [{ materialId, quantity }] }  // 생략 시 아래 기본 비용
//
// 경계 규칙:
//   - 잠금(locked) 장비는 추출·각인 모두 불가. 장착(equipped) 장비는 추출(분해) 불가.
//   - 실패 시 장비·은화·재료·도감은 전혀 바뀌지 않는다(원본 state 참조 그대로 반환).
//   - 성공 시 원본 장비 소모 + 위상 도감 저장 + 비용 차감을 한 번에 적용한 새 state를 반환한다.
//   - 각인은 저장 횟수 1회를 소모한다. 기존 위상이 있는 장비는 overwrite:true 없이는 거부되며,
//     덮어쓰면 기존 위상은 반환되지 않고 소멸한다.
//   - 같은 requestId + 같은 payload 재전송은 재적용 없이 저장된 outcome을 반환한다(멱등).
//     같은 requestId + 다른 payload는 충돌로 거부한다. processedRequests가 state 안에 있어
//     JSON 저장/재로드 후에도 멱등이 유지된다.
//   - 오염 입력(순환, getter, 함수, NaN, __proto__/constructor/prototype 키, 클래스 인스턴스 등)은
//     예외 없이 거부한다. ID 값 자체가 "__proto__"인 경우는 배열 기반 저장이라 안전하게 허용한다.
//   - 입력은 절대 변경하지 않는다.
//
// 수치 주의: 아래 기본 비용은 테스트 가설 수치이며 확정 밸런스가 아니다.

export const MYTHIC_ASPECT_DESCRIPTOR = Object.freeze({
  module: 'mythic_aspects',
  stateVersion: 1,
  silver: 'decimal-string',
  aspectValue: 'decimal-string within [min, max]',
  equipmentFields: Object.freeze(['id', 'locked?', 'equipped?', 'aspect', '...hostFieldsPreserved']),
  aspectFields: Object.freeze(['aspectId', 'value', 'min', 'max']),
  operations: Object.freeze(['extract', 'imprint']),
});

// 테스트 가설 수치 (확정 밸런스 아님).
export const DEFAULT_EXTRACT_COST = Object.freeze({
  silver: '12.50',
  materials: Object.freeze([Object.freeze({ materialId: 'aspect-shard', quantity: 2 })]),
});
export const DEFAULT_IMPRINT_COST = Object.freeze({
  silver: '20.25',
  materials: Object.freeze([Object.freeze({ materialId: 'aspect-shard', quantity: 3 })]),
});

const STATE_KEYS = ['version', 'silver', 'materials', 'equipment', 'codex', 'processedRequests'];
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const DECIMAL_RE = /^-?(0|[1-9]\d*)(\.\d+)?$/;
const MAX_DEPTH = 32;
const MAX_NODES = 100000;
const MAX_ID_LENGTH = 128;
const MAX_DECIMAL_LENGTH = 80;
const MAX_FRACTION_DIGITS = 50;

// ---------- 십진 문자열 (BigInt) ----------

function parseDecimal(text) {
  if (typeof text !== 'string' || text.length === 0 || text.length > MAX_DECIMAL_LENGTH) return null;
  if (!DECIMAL_RE.test(text)) return null;
  const negative = text.startsWith('-');
  const body = negative ? text.slice(1) : text;
  const dot = body.indexOf('.');
  const intPart = dot === -1 ? body : body.slice(0, dot);
  const fracPart = dot === -1 ? '' : body.slice(dot + 1);
  if (fracPart.length > MAX_FRACTION_DIGITS) return null;
  let scaled = BigInt(intPart + fracPart);
  if (negative) scaled = -scaled;
  return { scaled, scale: fracPart.length };
}

function formatDecimal(scaled, scale) {
  const negative = scaled < 0n;
  let digits = (negative ? -scaled : scaled).toString();
  if (scale > 0) {
    digits = digits.padStart(scale + 1, '0');
    digits = `${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
  }
  if (scaled === 0n) return scale > 0 ? `0.${'0'.repeat(scale)}` : '0';
  return negative ? `-${digits}` : digits;
}

function alignScaled(dec, scale) {
  return dec.scaled * 10n ** BigInt(scale - dec.scale);
}

function compareDecimal(a, b) {
  const scale = Math.max(a.scale, b.scale);
  const av = alignScaled(a, scale);
  const bv = alignScaled(b, scale);
  return av < bv ? -1 : av > bv ? 1 : 0;
}

// 결과 scale은 두 피연산자 중 큰 쪽을 유지한다: "100.500" - "12.50" = "88.000" (소수 완전 보존).
function subtractDecimalText(aText, bText) {
  const a = parseDecimal(aText);
  const b = parseDecimal(bText);
  const scale = Math.max(a.scale, b.scale);
  return formatDecimal(alignScaled(a, scale) - alignScaled(b, scale), scale);
}

function canonicalDecimalText(text) {
  const dec = parseDecimal(text);
  let { scaled, scale } = dec;
  while (scale > 0 && scaled % 10n === 0n) {
    scaled /= 10n;
    scale -= 1;
  }
  return formatDecimal(scaled, scale);
}

function isNonNegativeDecimalText(text) {
  const dec = parseDecimal(text);
  return dec !== null && dec.scaled >= 0n;
}

// ---------- 오염 입력 검증 / 복제 ----------

// JSON으로 왕복 가능한 순수 데이터만 허용한다. getter/순환/함수/심볼/NaN/-0/
// 프로토타입 오염 키/클래스 인스턴스/희소 배열/추가 프로퍼티를 모두 거부한다.
function isPlainData(value, seen = new Set(), depth = 0, budget = { nodes: 0 }) {
  budget.nodes += 1;
  if (budget.nodes > MAX_NODES || depth > MAX_DEPTH) return false;
  if (value === null) return true;
  const type = typeof value;
  if (type === 'string') return value.length <= 10000;
  if (type === 'boolean') return true;
  if (type === 'number') return Number.isFinite(value) && !Object.is(value, -0);
  if (type !== 'object') return false;
  if (seen.has(value)) return false;
  seen.add(value);
  try {
    if (Object.getOwnPropertySymbols(value).length > 0) return false;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    if (Array.isArray(value)) {
      const keys = Object.keys(descriptors).filter((k) => k !== 'length');
      if (keys.length !== value.length) return false; // 희소 배열/추가 프로퍼티 거부
      for (let i = 0; i < value.length; i += 1) {
        const desc = descriptors[String(i)];
        if (!desc || !('value' in desc) || !desc.enumerable) return false;
        if (!isPlainData(desc.value, seen, depth + 1, budget)) return false;
      }
      return true;
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    for (const key of Object.keys(descriptors)) {
      if (FORBIDDEN_KEYS.has(key)) return false;
      const desc = descriptors[key];
      if (!('value' in desc) || !desc.enumerable) return false;
      if (!isPlainData(desc.value, seen, depth + 1, budget)) return false;
    }
    return true;
  } catch {
    return false;
  } finally {
    seen.delete(value);
  }
}

function clonePlain(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(clonePlain);
  const out = {};
  for (const key of Object.keys(value)) out[key] = clonePlain(value[key]);
  return out;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasOnlyKeys(obj, allowed) {
  return Object.keys(obj).every((k) => allowed.includes(k));
}

function isValidId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_ID_LENGTH;
}

function isSafeNonNegativeInt(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

// ---------- 스키마 검증 ----------

function validateAspect(aspect) {
  if (aspect === null) return true;
  if (!isRecord(aspect) || !hasOnlyKeys(aspect, ['aspectId', 'value', 'min', 'max'])) return false;
  if (!isValidId(aspect.aspectId)) return false;
  const value = parseDecimal(aspect.value);
  const min = parseDecimal(aspect.min);
  const max = parseDecimal(aspect.max);
  if (!value || !min || !max) return false;
  return compareDecimal(min, max) <= 0
    && compareDecimal(min, value) <= 0
    && compareDecimal(value, max) <= 0;
}

function validateMaterials(materials, { positiveOnly }) {
  if (!Array.isArray(materials)) return false;
  const ids = new Set();
  for (const entry of materials) {
    if (!isRecord(entry) || !hasOnlyKeys(entry, ['materialId', 'quantity'])) return false;
    if (!isValidId(entry.materialId) || ids.has(entry.materialId)) return false;
    ids.add(entry.materialId);
    if (!isSafeNonNegativeInt(entry.quantity)) return false;
    if (positiveOnly && entry.quantity === 0) return false;
  }
  return true;
}

function validateState(state) {
  if (!isPlainData(state) || !isRecord(state)) return false;
  if (!hasOnlyKeys(state, STATE_KEYS) || STATE_KEYS.some((k) => !(k in state))) return false;
  if (state.version !== 1) return false;
  if (!isNonNegativeDecimalText(state.silver)) return false;
  if (!validateMaterials(state.materials, { positiveOnly: false })) return false;

  if (!Array.isArray(state.equipment)) return false;
  const equipmentIds = new Set();
  for (const item of state.equipment) {
    if (!isRecord(item) || !isValidId(item.id) || equipmentIds.has(item.id)) return false;
    equipmentIds.add(item.id);
    if ('locked' in item && typeof item.locked !== 'boolean') return false;
    if ('equipped' in item && typeof item.equipped !== 'boolean') return false;
    if (!validateAspect('aspect' in item ? item.aspect : null)) return false;
  }

  if (!Array.isArray(state.codex)) return false;
  const aspectIds = new Set();
  for (const entry of state.codex) {
    if (!isRecord(entry) || !hasOnlyKeys(entry, ['aspectId', 'min', 'max', 'bestValue', 'storedValues'])) return false;
    if (!isValidId(entry.aspectId) || aspectIds.has(entry.aspectId)) return false;
    aspectIds.add(entry.aspectId);
    const min = parseDecimal(entry.min);
    const max = parseDecimal(entry.max);
    const best = parseDecimal(entry.bestValue);
    if (!min || !max || !best) return false;
    if (compareDecimal(min, max) > 0 || compareDecimal(min, best) > 0 || compareDecimal(best, max) > 0) return false;
    if (!Array.isArray(entry.storedValues)) return false;
    for (const stored of entry.storedValues) {
      const dec = parseDecimal(stored);
      if (!dec || compareDecimal(min, dec) > 0 || compareDecimal(dec, max) > 0) return false;
      if (compareDecimal(dec, best) > 0) return false; // bestValue는 저장값 이상이어야 한다
    }
  }

  if (!Array.isArray(state.processedRequests)) return false;
  const requestIds = new Set();
  for (const record of state.processedRequests) {
    if (!isRecord(record) || !hasOnlyKeys(record, ['requestId', 'operation', 'fingerprint', 'outcome'])) return false;
    if (!isValidId(record.requestId) || requestIds.has(record.requestId)) return false;
    requestIds.add(record.requestId);
    if (record.operation !== 'extract' && record.operation !== 'imprint') return false;
    if (typeof record.fingerprint !== 'string' || record.fingerprint.length === 0) return false;
    if (!isRecord(record.outcome)) return false;
  }
  return true;
}

function validateCost(cost) {
  if (!isRecord(cost) || !hasOnlyKeys(cost, ['silver', 'materials'])) return false;
  if ('silver' in cost && !isNonNegativeDecimalText(cost.silver)) return false;
  if ('materials' in cost && !validateMaterials(cost.materials, { positiveOnly: true })) return false;
  return true;
}

function normalizeCost(cost, fallback) {
  const source = cost === undefined ? fallback : cost;
  const materials = ('materials' in source ? source.materials : [])
    .map((m) => ({ materialId: m.materialId, quantity: m.quantity }))
    .sort((a, b) => (a.materialId < b.materialId ? -1 : a.materialId > b.materialId ? 1 : 0));
  return {
    silver: canonicalDecimalText('silver' in source ? source.silver : '0'),
    materials,
  };
}

// ---------- 결과 / 멱등 ----------

function fail(code, message, state) {
  return { ok: false, duplicate: false, code, message, state };
}

function canonicalStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(value[k])}`).join(',')}}`;
}

// 같은 requestId 재전송이면 저장된 결과를, 다른 payload면 충돌을 반환한다. 신규면 null.
function checkIdempotency(state, requestId, operation, fingerprint) {
  const prior = state.processedRequests.find((r) => r.requestId === requestId);
  if (!prior) return null;
  if (prior.operation === operation && prior.fingerprint === fingerprint) {
    return { ok: true, duplicate: true, state, outcome: clonePlain(prior.outcome) };
  }
  return fail('REQUEST_ID_CONFLICT', '같은 requestId에 다른 payload가 들어왔다.', state);
}

function canAfford(state, cost) {
  if (compareDecimal(parseDecimal(state.silver), parseDecimal(cost.silver)) < 0) {
    return fail('INSUFFICIENT_SILVER', '은화가 부족하다.', state);
  }
  for (const need of cost.materials) {
    const have = state.materials.find((m) => m.materialId === need.materialId);
    if (!have || have.quantity < need.quantity) {
      return fail('INSUFFICIENT_MATERIAL', `재료가 부족하다: ${need.materialId}`, state);
    }
  }
  return null;
}

// 복제본에만 적용한다. 호출 전에 canAfford를 통과했어야 한다.
function applyCost(next, cost) {
  next.silver = subtractDecimalText(next.silver, cost.silver);
  for (const need of cost.materials) {
    const entry = next.materials.find((m) => m.materialId === need.materialId);
    entry.quantity -= need.quantity;
  }
  next.materials = next.materials.filter((m) => m.quantity > 0);
}

// RNG는 함수이거나 { next() } 형태만 허용한다. 형태만 검사하고 호출하지 않는다.
function rngShapeValid(rng) {
  if (typeof rng === 'function') return true;
  if (rng !== null && typeof rng === 'object' && !Array.isArray(rng)) {
    try {
      return typeof rng.next === 'function';
    } catch {
      return false;
    }
  }
  return false;
}

// [min, max] 십진 격자 위에서 균일하게 한 칸을 뽑는다. 무효 출력/예외는 null.
function rollAspectValue(minText, maxText, rng) {
  const min = parseDecimal(minText);
  const max = parseDecimal(maxText);
  const scale = Math.max(min.scale, max.scale);
  const lo = alignScaled(min, scale);
  const hi = alignScaled(max, scale);
  const steps = hi - lo + 1n;
  if (steps > BigInt(Number.MAX_SAFE_INTEGER)) return { error: 'RANGE_TOO_WIDE' };
  let roll;
  try {
    roll = typeof rng === 'function' ? rng() : rng.next();
  } catch {
    return { error: 'INVALID_RNG' };
  }
  if (typeof roll !== 'number' || !Number.isFinite(roll) || roll < 0 || roll >= 1) {
    return { error: 'INVALID_RNG' };
  }
  const index = BigInt(Math.floor(roll * Number(steps)));
  return { value: formatDecimal(lo + index, scale) };
}

// ---------- 공개 API ----------

export function createMythicAspectState(initial) {
  if (initial === undefined) {
    return {
      ok: true,
      state: { version: 1, silver: '0', materials: [], equipment: [], codex: [], processedRequests: [] },
    };
  }
  if (!isPlainData(initial) || !isRecord(initial) || !hasOnlyKeys(initial, STATE_KEYS)) {
    return fail('INVALID_STATE', '초기 상태가 오염됐거나 형태가 잘못됐다.', null);
  }
  const state = {
    version: 'version' in initial ? initial.version : 1,
    silver: 'silver' in initial ? initial.silver : '0',
    materials: 'materials' in initial ? clonePlain(initial.materials) : [],
    equipment: 'equipment' in initial ? clonePlain(initial.equipment) : [],
    codex: 'codex' in initial ? clonePlain(initial.codex) : [],
    processedRequests: 'processedRequests' in initial ? clonePlain(initial.processedRequests) : [],
  };
  if (!validateState(state)) {
    return fail('INVALID_STATE', '초기 상태가 오염됐거나 형태가 잘못됐다.', null);
  }
  return { ok: true, state };
}

export function parseMythicAspectState(json) {
  if (typeof json !== 'string') return fail('INVALID_STATE', 'JSON 문자열이 아니다.', null);
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    return fail('INVALID_STATE', 'JSON 파싱에 실패했다.', null);
  }
  if (!validateState(parsed)) return fail('INVALID_STATE', '상태 형태가 잘못됐다.', null);
  return { ok: true, state: parsed };
}

export function extractAspect(state, request, rng) {
  if (!validateState(state)) return fail('INVALID_STATE', '상태가 오염됐거나 형태가 잘못됐다.', null);
  if (!isPlainData(request) || !isRecord(request)
    || !hasOnlyKeys(request, ['requestId', 'equipmentId', 'cost'])
    || !isValidId(request.requestId) || !isValidId(request.equipmentId)
    || ('cost' in request && !validateCost(request.cost))) {
    return fail('INVALID_REQUEST', '요청이 오염됐거나 형태가 잘못됐다.', state);
  }
  if (rng !== undefined && !rngShapeValid(rng)) {
    return fail('INVALID_RNG', 'RNG는 함수이거나 { next() } 형태여야 한다.', state);
  }

  const cost = normalizeCost(request.cost, DEFAULT_EXTRACT_COST);
  const fingerprint = canonicalStringify({ equipmentId: request.equipmentId, cost });
  const prior = checkIdempotency(state, request.requestId, 'extract', fingerprint);
  if (prior) return prior;

  const equipment = state.equipment.find((e) => e.id === request.equipmentId);
  if (!equipment) return fail('EQUIPMENT_NOT_FOUND', '장비를 찾을 수 없다.', state);
  if (equipment.locked === true) return fail('EQUIPMENT_LOCKED', '잠금 장비는 추출할 수 없다.', state);
  if (equipment.equipped === true) return fail('EQUIPMENT_EQUIPPED', '장착 장비는 추출할 수 없다.', state);
  const aspect = 'aspect' in equipment ? equipment.aspect : null;
  if (aspect === null) return fail('NO_ASPECT', '추출할 위상이 없다.', state);

  const existing = state.codex.find((c) => c.aspectId === aspect.aspectId);
  if (existing
    && (compareDecimal(parseDecimal(existing.min), parseDecimal(aspect.min)) !== 0
      || compareDecimal(parseDecimal(existing.max), parseDecimal(aspect.max)) !== 0)) {
    return fail('ASPECT_RANGE_MISMATCH', '도감에 기록된 수치 범위와 다르다.', state);
  }

  const affordError = canAfford(state, cost);
  if (affordError) return affordError;

  // 여기부터는 실패 지점이 없다: 원본 소모 + 도감 저장 + 비용을 한 번에 적용한다.
  const next = clonePlain(state);
  applyCost(next, cost);
  next.equipment = next.equipment.filter((e) => e.id !== request.equipmentId);
  let entry = next.codex.find((c) => c.aspectId === aspect.aspectId);
  if (!entry) {
    entry = { aspectId: aspect.aspectId, min: aspect.min, max: aspect.max, bestValue: aspect.value, storedValues: [] };
    next.codex.push(entry);
  }
  entry.storedValues.push(aspect.value);
  if (compareDecimal(parseDecimal(aspect.value), parseDecimal(entry.bestValue)) > 0) {
    entry.bestValue = aspect.value;
  }
  const outcome = {
    operation: 'extract',
    equipmentId: request.equipmentId,
    aspectId: aspect.aspectId,
    value: aspect.value,
    min: aspect.min,
    max: aspect.max,
    bestValue: entry.bestValue,
    charges: entry.storedValues.length,
    silverAfter: next.silver,
  };
  next.processedRequests.push({
    requestId: request.requestId, operation: 'extract', fingerprint, outcome: clonePlain(outcome),
  });
  return { ok: true, duplicate: false, state: next, outcome };
}

export function imprintAspect(state, request, rng) {
  if (!validateState(state)) return fail('INVALID_STATE', '상태가 오염됐거나 형태가 잘못됐다.', null);
  if (!isPlainData(request) || !isRecord(request)
    || !hasOnlyKeys(request, ['requestId', 'equipmentId', 'aspectId', 'overwrite', 'valueMode', 'cost'])
    || !isValidId(request.requestId) || !isValidId(request.equipmentId) || !isValidId(request.aspectId)
    || ('overwrite' in request && typeof request.overwrite !== 'boolean')
    || ('valueMode' in request && request.valueMode !== 'preserve' && request.valueMode !== 'reroll')
    || ('cost' in request && !validateCost(request.cost))) {
    return fail('INVALID_REQUEST', '요청이 오염됐거나 형태가 잘못됐다.', state);
  }
  if (rng !== undefined && !rngShapeValid(rng)) {
    return fail('INVALID_RNG', 'RNG는 함수이거나 { next() } 형태여야 한다.', state);
  }

  const overwrite = request.overwrite === true;
  const valueMode = 'valueMode' in request ? request.valueMode : 'preserve';
  const cost = normalizeCost(request.cost, DEFAULT_IMPRINT_COST);
  const fingerprint = canonicalStringify({
    equipmentId: request.equipmentId, aspectId: request.aspectId, overwrite, valueMode, cost,
  });
  const prior = checkIdempotency(state, request.requestId, 'imprint', fingerprint);
  if (prior) return prior;

  const equipment = state.equipment.find((e) => e.id === request.equipmentId);
  if (!equipment) return fail('EQUIPMENT_NOT_FOUND', '장비를 찾을 수 없다.', state);
  if (equipment.locked === true) return fail('EQUIPMENT_LOCKED', '잠금 장비에는 각인할 수 없다.', state);
  const currentAspect = 'aspect' in equipment ? equipment.aspect : null;
  if (currentAspect !== null && !overwrite) {
    return fail('OVERWRITE_NOT_CONFIRMED', '기존 위상이 있다. overwrite:true가 필요하다.', state);
  }

  const entry = state.codex.find((c) => c.aspectId === request.aspectId);
  if (!entry) return fail('ASPECT_NOT_IN_CODEX', '도감에 없는 위상이다.', state);
  if (entry.storedValues.length === 0) {
    return fail('NO_STORED_ASPECT', '각인 가능한 저장 횟수가 없다.', state);
  }

  const affordError = canAfford(state, cost);
  if (affordError) return affordError;

  // 소모할 저장값은 최고 수치부터. reroll이어도 횟수 1회는 소모된다.
  let bestIndex = 0;
  for (let i = 1; i < entry.storedValues.length; i += 1) {
    if (compareDecimal(parseDecimal(entry.storedValues[i]), parseDecimal(entry.storedValues[bestIndex])) > 0) {
      bestIndex = i;
    }
  }
  let appliedValue = entry.storedValues[bestIndex];
  if (valueMode === 'reroll') {
    if (rng === undefined) return fail('RNG_REQUIRED', 'reroll에는 RNG 주입이 필요하다.', state);
    const rolled = rollAspectValue(entry.min, entry.max, rng);
    if (rolled.error === 'RANGE_TOO_WIDE') {
      return fail('RANGE_TOO_WIDE', '수치 범위가 재굴림 격자로 표현하기에 너무 넓다.', state);
    }
    if (rolled.error) return fail('INVALID_RNG', 'RNG 출력이 [0, 1) 범위의 유한한 수가 아니다.', state);
    appliedValue = rolled.value;
  }

  // 여기부터는 실패 지점이 없다: 비용 + 횟수 소모 + 각인(덮어쓰기)을 한 번에 적용한다.
  const next = clonePlain(state);
  applyCost(next, cost);
  const nextEntry = next.codex.find((c) => c.aspectId === request.aspectId);
  nextEntry.storedValues.splice(bestIndex, 1);
  const target = next.equipment.find((e) => e.id === request.equipmentId);
  target.aspect = { aspectId: entry.aspectId, value: appliedValue, min: entry.min, max: entry.max };
  const outcome = {
    operation: 'imprint',
    equipmentId: request.equipmentId,
    aspectId: entry.aspectId,
    appliedValue,
    min: entry.min,
    max: entry.max,
    valueMode,
    overwrittenAspectId: currentAspect === null ? null : currentAspect.aspectId,
    chargesLeft: nextEntry.storedValues.length,
    silverAfter: next.silver,
  };
  next.processedRequests.push({
    requestId: request.requestId, operation: 'imprint', fingerprint, outcome: clonePlain(outcome),
  });
  return { ok: true, duplicate: false, state: next, outcome };
}
