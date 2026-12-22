// II1 — material_state_blend (다크초코엔진 업그레이드 참고 모듈, 로컬 제작본)
//
// 목적: 구역(zone)·날씨(weather)·시간대(time) 상태 레이어를 가중 블렌딩해
// 재질의 최종 wetMask / aoStrength / rimPower(+ roughness 보정)를 산출한다.
// metalness는 상태 블렌딩 대상이 아니며 기본값을 그대로 통과시킨다.
//
// EE2 연동 규칙 (중요):
//   - EE2 재질 코드는 아래 문자열 참조만 둔다. EE2의 PBR 기본값
//     (roughness/metalness/wetMask/aoStrength/rimPower)은 이 파일에 복제하지 않는다.
//   - 기본 속성(base)은 호출자가 주입한다. 본편 연결 시에는 EE2 레지스트리
//     (material_code_registry)에서 materialCode로 기본값을 조회해 base로 주입할 것.
//   - 이 모듈은 순수 계산만 한다. 실제 렌더(셰이더/화면) 반영은 미검증이다.
//
// 계약:
//   - 순수 ES module. DOM 접근 없음, 난수 없음, 입력 무변경(동결 입력도 동작).
//   - 반환은 깊은 복사 + Object.freeze 동결.
//   - 오염/범위 밖 입력은 예외 없이 { ok:false, reason } 로 fail-closed 거부.
//   - 클램프는 명시 함수 clampMaterialValues() 에서만 한다. 기본 경로는 거부.
//   - 결정론: 같은 입력 → 같은 출력. 레이어 순서를 바꿔도 같은 출력(내부 정렬).
//   - 모든 레이어의 강도(intensity) 또는 가중치(weight)가 0이면 기본값 그대로.
//
// 사용 예:
//   const r = blendMaterialState({
//     materialCode: 'WET_COBBLE',
//     base: { roughness, metalness, wetMask, aoStrength, rimPower }, // EE2에서 조회해 주입
//     layers: [
//       { kind: 'zone',    value: 'town',  weight: 0.3 },
//       { kind: 'weather', value: 'rain',  weight: 0.5, intensity: 0.8 },
//       { kind: 'time',    value: 'night', weight: 0.2 },
//     ],
//   });
//   if (r.ok) { /* r.values.wetMask 등 사용 */ }
//
// 블렌딩 식: final[p] = base[p] + Σ(weight_i * intensity_i * delta_i[p])
//   - weight 합은 1 이하여야 한다(나머지는 기본 상태 몫). 합 초과는 거부.
//   - delta는 내장 상태 표(STATE_DELTAS)를 쓰거나, 레이어 modifiers로 명시 교체할 수 있다.
//   - 최종값이 허용 범위를 벗어나면 클램프하지 않고 거부한다(부동소수 오차
//     1e-9 이내의 경계 초과만 경계값으로 스냅).

// EE2 재질 코드 — 문자열 참조만. 기본값은 EE2 레지스트리가 단일 출처다.
export const MATERIAL_CODES = Object.freeze([
  'STEEL_BLADE',
  'WET_COBBLE',
  'ANCIENT_STONE',
  'PINE_WOOD',
  'DARK_IRON',
  'GOLD_TRIM',
  'RUNE_GLOW',
  'LEATHER_WORN',
]);

export const ZONES = Object.freeze([
  'town',
  'field',
  'forest',
  'coast',
  'desert',
  'cave',
  'monastery',
  'hell',
]);

export const WEATHERS = Object.freeze([
  'clear',
  'rain',
  'fog',
  'ash',
  'snow',
  'storm',
]);

export const TIMES_OF_DAY = Object.freeze(['dawn', 'day', 'dusk', 'night']);

export const LAYER_KINDS = Object.freeze(['zone', 'weather', 'time']);

// 기본 속성 허용 범위 (EE2와 동일한 의미: 단위 구간 PBR 계수 + rimPower 지수).
export const VALUE_RANGES = Object.freeze({
  roughness: Object.freeze([0, 1]),
  metalness: Object.freeze([0, 1]),
  wetMask: Object.freeze([0, 1]),
  aoStrength: Object.freeze([0, 1]),
  rimPower: Object.freeze([0, 8]),
});

const BASE_KEYS = Object.freeze([
  'roughness',
  'metalness',
  'wetMask',
  'aoStrength',
  'rimPower',
]);

// 블렌딩으로 보정되는 속성 (metalness 제외).
const BLEND_KEYS = Object.freeze(['roughness', 'wetMask', 'aoStrength', 'rimPower']);

// 레이어 delta 허용 범위.
const DELTA_RANGES = Object.freeze({
  roughness: Object.freeze([-1, 1]),
  wetMask: Object.freeze([-1, 1]),
  aoStrength: Object.freeze([-1, 1]),
  rimPower: Object.freeze([-8, 8]),
});

const MAX_LAYERS = 32;
const EPSILON = 1e-9;

function frozenDelta(roughness, wetMask, aoStrength, rimPower) {
  return Object.freeze({ roughness, wetMask, aoStrength, rimPower });
}

// 상태별 기본 delta 표. PBR 기본값이 아니라 "상태가 기본값에 더하는 보정량"이다.
// 양수 wetMask = 더 젖음, 음수 roughness = 젖어서 더 매끄러움 등.
export const STATE_DELTAS = Object.freeze({
  zone: Object.freeze({
    town: frozenDelta(0, 0, 0.05, 0),
    field: frozenDelta(0.02, 0.05, 0.1, 0.1),
    forest: frozenDelta(0, 0.15, 0.2, 0),
    coast: frozenDelta(-0.05, 0.3, 0.05, 0.2),
    desert: frozenDelta(0.1, -0.2, 0.05, 0.2),
    cave: frozenDelta(0, 0.2, 0.3, -0.1),
    monastery: frozenDelta(0, 0, 0.15, 0.1),
    hell: frozenDelta(-0.05, -0.3, 0.2, 0.8),
  }),
  weather: Object.freeze({
    clear: frozenDelta(0, 0, 0, 0),
    rain: frozenDelta(-0.2, 0.6, 0.1, 0.2),
    fog: frozenDelta(-0.05, 0.25, 0.15, -0.1),
    ash: frozenDelta(0.15, -0.1, 0.2, 0.1),
    snow: frozenDelta(0.1, 0.1, 0.05, 0.3),
    storm: frozenDelta(-0.25, 0.8, 0.15, 0.3),
  }),
  time: Object.freeze({
    dawn: frozenDelta(0, 0.05, 0.05, 0.4),
    day: frozenDelta(0, 0, 0, 0),
    dusk: frozenDelta(0, 0, 0.1, 0.6),
    night: frozenDelta(0, 0.05, 0.2, 0.3),
  }),
});

const KNOWN_VALUES = Object.freeze({
  zone: ZONES,
  weather: WEATHERS,
  time: TIMES_OF_DAY,
});

function fail(reason) {
  return Object.freeze({ ok: false, reason });
}

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

// 오염 입력 방어: plain object(Object.prototype 또는 null 프로토타입)만 허용하고,
// getter 같은 accessor 속성은 호출하지 않고 거부한다. 심볼 키도 거부한다.
// 반환: { ok:true, entries: Map } 또는 { ok:false, reason }
function readPlainObject(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return fail(`${label} must be a plain object`);
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return fail(`${label} must be a plain object`);
  }
  if (Object.getOwnPropertySymbols(value).length > 0) {
    return fail(`${label} must not have symbol keys`);
  }
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const entries = new Map();
  for (const key of Object.keys(descriptors)) {
    const desc = descriptors[key];
    if (!('value' in desc)) {
      return fail(`${label}.${key} must be a data property`);
    }
    entries.set(key, desc.value);
  }
  return { ok: true, entries };
}

function checkKeys(entries, allowed, required, label) {
  for (const key of entries.keys()) {
    if (!allowed.includes(key)) return fail(`${label} has unknown key: ${key}`);
  }
  for (const key of required) {
    if (!entries.has(key)) return fail(`${label} is missing key: ${key}`);
  }
  return null;
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function readBase(base, label) {
  const read = readPlainObject(base, label);
  if (!read.ok) return read;
  const keyError = checkKeys(read.entries, BASE_KEYS, BASE_KEYS, label);
  if (keyError) return keyError;
  const values = {};
  for (const key of BASE_KEYS) {
    const v = read.entries.get(key);
    if (!isFiniteNumber(v)) return fail(`${label}.${key} must be a finite number`);
    const [min, max] = VALUE_RANGES[key];
    if (v < min || v > max) {
      return fail(`${label}.${key} out of range [${min}, ${max}]: ${v}`);
    }
    values[key] = v === 0 ? 0 : v; // -0 정규화
  }
  return { ok: true, values };
}

export function isMaterialCode(code) {
  return typeof code === 'string' && MATERIAL_CODES.includes(code);
}

export function isKnownState(kind, value) {
  return (
    typeof kind === 'string' &&
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(KNOWN_VALUES, kind) &&
    KNOWN_VALUES[kind].includes(value)
  );
}

// 상태 delta 조회. 알 수 없는 kind/value는 거부. 반환 delta는 동결 복사본.
export function getStateDelta(kind, value) {
  if (!isKnownState(kind, value)) {
    return fail(`unknown state: ${String(kind)}/${String(value)}`);
  }
  const d = STATE_DELTAS[kind][value];
  return deepFreeze({
    ok: true,
    kind,
    value,
    delta: {
      roughness: d.roughness,
      wetMask: d.wetMask,
      aoStrength: d.aoStrength,
      rimPower: d.rimPower,
    },
  });
}

// 호출자가 주입한 기본 속성 검증. 성공 시 동결 복사본을 돌려준다.
export function validateMaterialBase(base) {
  const read = readBase(base, 'base');
  if (!read.ok) return read;
  return deepFreeze({ ok: true, values: read.values });
}

// 명시적 클램프 전용 함수. 기본 블렌딩 경로는 클램프하지 않고 거부한다.
// NaN/Infinity/누락/오염 입력은 여기서도 거부한다.
export function clampMaterialValues(values) {
  const read = readPlainObject(values, 'values');
  if (!read.ok) return read;
  const keyError = checkKeys(read.entries, BASE_KEYS, BASE_KEYS, 'values');
  if (keyError) return keyError;
  const clamped = {};
  for (const key of BASE_KEYS) {
    const v = read.entries.get(key);
    if (!isFiniteNumber(v)) return fail(`values.${key} must be a finite number`);
    const [min, max] = VALUE_RANGES[key];
    clamped[key] = Math.min(max, Math.max(min, v)) === 0 ? 0 : Math.min(max, Math.max(min, v));
  }
  return deepFreeze({ ok: true, values: clamped });
}

function readModifiers(modifiers, label) {
  const read = readPlainObject(modifiers, label);
  if (!read.ok) return read;
  const keyError = checkKeys(read.entries, BLEND_KEYS, [], label);
  if (keyError) return keyError;
  if (read.entries.size === 0) return fail(`${label} must not be empty`);
  const delta = { roughness: 0, wetMask: 0, aoStrength: 0, rimPower: 0 };
  for (const key of BLEND_KEYS) {
    if (!read.entries.has(key)) continue;
    const v = read.entries.get(key);
    if (!isFiniteNumber(v)) return fail(`${label}.${key} must be a finite number`);
    const [min, max] = DELTA_RANGES[key];
    if (v < min || v > max) {
      return fail(`${label}.${key} out of range [${min}, ${max}]: ${v}`);
    }
    delta[key] = v === 0 ? 0 : v;
  }
  return { ok: true, delta };
}

function readLayer(layer, index) {
  const label = `layers[${index}]`;
  const read = readPlainObject(layer, label);
  if (!read.ok) return read;
  const keyError = checkKeys(
    read.entries,
    ['kind', 'value', 'weight', 'intensity', 'modifiers'],
    ['kind', 'value', 'weight'],
    label,
  );
  if (keyError) return keyError;

  const kind = read.entries.get('kind');
  const value = read.entries.get('value');
  if (typeof kind !== 'string' || !LAYER_KINDS.includes(kind)) {
    return fail(`${label}.kind is unknown: ${String(kind)}`);
  }
  if (!isKnownState(kind, value)) {
    return fail(`${label}.value is unknown for ${kind}: ${String(value)}`);
  }

  const weight = read.entries.get('weight');
  if (!isFiniteNumber(weight)) return fail(`${label}.weight must be a finite number`);
  if (weight < 0 || weight > 1) return fail(`${label}.weight out of range [0, 1]: ${weight}`);

  let intensity = 1;
  if (read.entries.has('intensity')) {
    intensity = read.entries.get('intensity');
    if (!isFiniteNumber(intensity)) {
      return fail(`${label}.intensity must be a finite number`);
    }
    if (intensity < 0 || intensity > 1) {
      return fail(`${label}.intensity out of range [0, 1]: ${intensity}`);
    }
  }

  let delta;
  if (read.entries.has('modifiers')) {
    const mod = readModifiers(read.entries.get('modifiers'), `${label}.modifiers`);
    if (!mod.ok) return mod;
    delta = mod.delta;
  } else {
    const d = STATE_DELTAS[kind][value];
    delta = {
      roughness: d.roughness,
      wetMask: d.wetMask,
      aoStrength: d.aoStrength,
      rimPower: d.rimPower,
    };
  }

  return {
    ok: true,
    layer: {
      kind,
      value,
      weight: weight === 0 ? 0 : weight,
      intensity: intensity === 0 ? 0 : intensity,
      delta,
    },
  };
}

function readLayers(layers) {
  if (layers === undefined) return { ok: true, layers: [] };
  if (!Array.isArray(layers)) return fail('layers must be an array');
  if (Object.getOwnPropertySymbols(layers).length > 0) {
    return fail('layers must not have symbol keys');
  }
  // 배열에 얹힌 임의 속성/구멍(sparse) 거부.
  const descriptors = Object.getOwnPropertyDescriptors(layers);
  for (const key of Object.keys(descriptors)) {
    if (key === 'length') continue;
    const idx = Number(key);
    if (!Number.isInteger(idx) || idx < 0 || idx >= layers.length || String(idx) !== key) {
      return fail(`layers has unknown key: ${key}`);
    }
    if (!('value' in descriptors[key])) {
      return fail(`layers[${key}] must be a data property`);
    }
  }
  if (layers.length > MAX_LAYERS) {
    return fail(`layers length ${layers.length} exceeds max ${MAX_LAYERS}`);
  }
  const parsed = [];
  const seen = new Set();
  for (let i = 0; i < layers.length; i += 1) {
    if (!(i in layers)) return fail(`layers[${i}] is missing (sparse array)`);
    const read = readLayer(layers[i], i);
    if (!read.ok) return read;
    const id = `${read.layer.kind}:${read.layer.value}`;
    if (seen.has(id)) return fail(`duplicate layer: ${id}`);
    seen.add(id);
    parsed.push(read.layer);
  }
  return { ok: true, layers: parsed };
}

// 메인 API. 입력: { materialCode, base, layers? }
// 성공: { ok:true, materialCode, values, appliedWeight, layerCount, layers }
// 실패: { ok:false, reason } (예외 없음)
export function blendMaterialState(input) {
  const read = readPlainObject(input, 'input');
  if (!read.ok) return read;
  const keyError = checkKeys(
    read.entries,
    ['materialCode', 'base', 'layers'],
    ['materialCode', 'base'],
    'input',
  );
  if (keyError) return keyError;

  const materialCode = read.entries.get('materialCode');
  if (!isMaterialCode(materialCode)) {
    return fail(`unknown materialCode: ${String(materialCode)}`);
  }

  const baseRead = readBase(read.entries.get('base'), 'base');
  if (!baseRead.ok) return baseRead;
  const base = baseRead.values;

  const layersRead = readLayers(
    read.entries.has('layers') ? read.entries.get('layers') : undefined,
  );
  if (!layersRead.ok) return layersRead;

  // 순서 무관성: kind → value 순으로 정렬한 복사본으로 누적한다.
  const sorted = [...layersRead.layers].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind < b.kind ? -1 : 1;
    if (a.value !== b.value) return a.value < b.value ? -1 : 1;
    return 0;
  });

  let weightSum = 0;
  for (const layer of sorted) weightSum += layer.weight;
  if (weightSum > 1 + EPSILON) {
    return fail(`layer weights sum to ${weightSum}, exceeds 1`);
  }

  const totals = { roughness: 0, wetMask: 0, aoStrength: 0, rimPower: 0 };
  let effectiveSum = 0;
  const summary = [];
  for (const layer of sorted) {
    const effectiveWeight = layer.weight * layer.intensity;
    effectiveSum += effectiveWeight;
    for (const key of BLEND_KEYS) {
      totals[key] += effectiveWeight * layer.delta[key];
    }
    summary.push({
      kind: layer.kind,
      value: layer.value,
      weight: layer.weight,
      intensity: layer.intensity,
      effectiveWeight: effectiveWeight === 0 ? 0 : effectiveWeight,
    });
  }

  // 강도/가중치가 전부 0이거나 레이어가 없으면 기본값 그대로.
  if (effectiveSum === 0) {
    return deepFreeze({
      ok: true,
      materialCode,
      values: { ...base },
      appliedWeight: weightSum === 0 ? 0 : weightSum,
      layerCount: sorted.length,
      layers: summary,
    });
  }

  const values = { ...base };
  for (const key of BLEND_KEYS) {
    const next = base[key] + totals[key];
    const [min, max] = VALUE_RANGES[key];
    if (next < min - EPSILON || next > max + EPSILON) {
      return fail(
        `blended ${key} out of range [${min}, ${max}]: ${next} (no implicit clamp; use clampMaterialValues explicitly)`,
      );
    }
    const snapped = Math.min(max, Math.max(min, next));
    values[key] = snapped === 0 ? 0 : snapped;
  }

  return deepFreeze({
    ok: true,
    materialCode,
    values,
    appliedWeight: weightSum === 0 ? 0 : weightSum,
    layerCount: sorted.length,
    layers: summary,
  });
}
