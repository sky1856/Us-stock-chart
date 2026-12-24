// act1_swept_projectiles_v49.js — Act I 스윕 투사체 프리셋·판정 (III4, v49)
//
// 범위: 화살·화염구·마법탄·보스 투사체의 속도/반경/관통/트레일 프리셋과
//       선분-원 스윕 충돌, 터널링 방지 서브스텝, 관통 소모, FPS 무관 고정 스텝의
//       순수 함수만 제공한다. DOM·Math.random·타이머 없음. 본편 통합 아님.
//
// 보스 투사체는 정본 보스 id `blood_lord` 에 연계된다(ownerId). 다른 프리셋이
// ownerId 를 위조하거나 보스 프리셋이 다른 owner 를 주장하면 검증에서 거부한다.
//
// 숫자 가설(밸런스 미검증): 단위 m, m/s, s. 속도 26~42 m/s, 반경 0.12~0.55 m,
// 관통 0~3회, 수명 2~4 s, 중력 배율 0~0.35 (기준 중력 9.8 m/s^2), 트레일 길이
// 1.2~3.0 m, 투명도 0.55~0.85, 트레일 세그먼트 desktop 16~40 / mobile 8~20
// (mobile <= desktop). 실제 판정·렌더·실기기 성능은 이 모듈로 검증되지 않는다.

export const VERIFICATION_LEVELS = Object.freeze({
  MODULE_QA: 'module_qa', // 이 파일 + Node QA 로 검증됨
  INTEGRATION: 'integration_unverified', // 본편(index/dungeon3d/town) 통합 미검증
  RENDER_AND_DEVICE: 'render_device_unverified', // 실제 렌더·실기기 미검증
});

export const CANONICAL_BOSS_ID = 'blood_lord';
export const FIXED_DT_SECONDS = 1 / 60;
export const BASE_GRAVITY_MPS2 = 9.8;

export const NUMERIC_HYPOTHESES = Object.freeze({
  units: 'meters_seconds',
  speedRangeMps: Object.freeze([26, 42]),
  radiusRangeM: Object.freeze([0.12, 0.55]),
  pierceRange: Object.freeze([0, 3]),
  lifetimeRangeSeconds: Object.freeze([2, 4]),
  gravityScaleRange: Object.freeze([0, 0.35]),
  trailLengthRangeM: Object.freeze([1.2, 3.0]),
  trailOpacityRange: Object.freeze([0.55, 0.85]),
  balanceVerified: false,
});

// ---------------------------------------------------------------------------
// descriptor 스냅샷 (fail-closed): getter 를 실행하지 않고 own data descriptor
// 만 읽는다. 접근자·비열거·심볼 키·프로토타입 키·sparse·누락/중복/여분 키 거부.
// ---------------------------------------------------------------------------

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function fail(message) {
  throw new TypeError(`act1_swept_projectiles_v49: ${message}`);
}

function snapshotObject(input, allowedKeys, label) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    fail(`${label} must be a plain object`);
  }
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) {
    fail(`${label} must have a plain prototype`);
  }
  const keys = Reflect.ownKeys(input);
  for (const key of keys) {
    if (typeof key !== 'string') fail(`${label} must not have symbol keys`);
    if (FORBIDDEN_KEYS.has(key)) fail(`${label} has forbidden key: ${key}`);
    if (!allowedKeys.includes(key)) fail(`${label} has unexpected key: ${key}`);
  }
  const out = {};
  for (const key of allowedKeys) {
    const desc = Object.getOwnPropertyDescriptor(input, key);
    if (!desc) fail(`${label} is missing key: ${key}`);
    if (!('value' in desc)) fail(`${label}.${key} must be a data property, not an accessor`);
    if (!desc.enumerable) fail(`${label}.${key} must be enumerable`);
    out[key] = desc.value;
  }
  return out;
}

function snapshotArray(input, label, maxLength) {
  if (!Array.isArray(input)) fail(`${label} must be an array`);
  if (Object.getPrototypeOf(input) !== Array.prototype) fail(`${label} must be a plain array`);
  const lengthDesc = Object.getOwnPropertyDescriptor(input, 'length');
  if (!lengthDesc || !('value' in lengthDesc)) fail(`${label}.length must be a data property`);
  const length = lengthDesc.value;
  if (!Number.isInteger(length) || length < 0 || length > maxLength) {
    fail(`${label} length out of bounds`);
  }
  for (const key of Reflect.ownKeys(input)) {
    if (key === 'length') continue;
    if (typeof key !== 'string' || !/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= length) {
      fail(`${label} has unexpected key: ${String(key)}`);
    }
  }
  const out = new Array(length);
  for (let i = 0; i < length; i += 1) {
    const desc = Object.getOwnPropertyDescriptor(input, String(i));
    if (!desc) fail(`${label} must not be sparse (hole at ${i})`);
    if (!('value' in desc)) fail(`${label}[${i}] must be a data property, not an accessor`);
    if (!desc.enumerable) fail(`${label}[${i}] must be enumerable`);
    out[i] = desc.value;
  }
  return out;
}

function finiteNumber(value, label, min, max, { exclusiveMin = false } = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(`${label} must be a finite number`);
  }
  if (exclusiveMin ? value <= min : value < min) fail(`${label} below allowed range`);
  if (value > max) fail(`${label} above allowed range`);
  return value;
}

function boundedInteger(value, label, min, max) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    fail(`${label} must be an integer in [${min}, ${max}]`);
  }
  return value;
}

// ---------------------------------------------------------------------------
// 프리셋 검증
// ---------------------------------------------------------------------------

const PRESET_KEYS = Object.freeze([
  'id', 'nameKo', 'ownerId', 'speedMps', 'radiusM', 'pierceCount',
  'lifetimeSeconds', 'gravityScale', 'trailColor', 'trailLengthM',
  'trailOpacity', 'trailSegmentsDesktop', 'trailSegmentsMobile',
]);

const REQUIRED_PRESET_IDS = Object.freeze([
  'arrow', 'fireball', 'magic_bolt', 'blood_lord_projectile',
]);

const ID_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;
// 한글 이름만: 숫자·영어·기호 거부, 내부 단일 공백만 허용.
const NAME_KO_PATTERN = /^[가-힣]+( [가-힣]+)*$/;
// #rrggbb 만 허용: 이름색·rgb()·#rgb·공백 패딩 등 위조 거부.
const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

function validatePreset(raw, index) {
  const label = `presets[${index}]`;
  const p = snapshotObject(raw, PRESET_KEYS, label);

  if (typeof p.id !== 'string' || !ID_PATTERN.test(p.id)) fail(`${label}.id is invalid`);
  if (typeof p.nameKo !== 'string' || p.nameKo.length > 32 || !NAME_KO_PATTERN.test(p.nameKo)) {
    fail(`${label}.nameKo must be Korean text without digits or Latin letters`);
  }
  if (p.id === 'blood_lord_projectile') {
    if (p.ownerId !== CANONICAL_BOSS_ID) {
      fail(`${label}.ownerId must be the canonical boss id ${CANONICAL_BOSS_ID}`);
    }
  } else if (p.ownerId !== null) {
    fail(`${label}.ownerId must be null for non-boss projectiles`);
  }
  if (typeof p.trailColor !== 'string' || !COLOR_PATTERN.test(p.trailColor)) {
    fail(`${label}.trailColor must be #rrggbb`);
  }

  const desktop = boundedInteger(p.trailSegmentsDesktop, `${label}.trailSegmentsDesktop`, 1, 128);
  const mobile = boundedInteger(p.trailSegmentsMobile, `${label}.trailSegmentsMobile`, 1, 128);
  if (mobile > desktop) fail(`${label} mobile trail segments must be <= desktop`);

  return Object.freeze({
    id: p.id,
    nameKo: p.nameKo,
    ownerId: p.ownerId,
    speedMps: finiteNumber(p.speedMps, `${label}.speedMps`, 0, 200, { exclusiveMin: true }),
    radiusM: finiteNumber(p.radiusM, `${label}.radiusM`, 0, 5, { exclusiveMin: true }),
    pierceCount: boundedInteger(p.pierceCount, `${label}.pierceCount`, 0, 10),
    lifetimeSeconds: finiteNumber(p.lifetimeSeconds, `${label}.lifetimeSeconds`, 0, 30, { exclusiveMin: true }),
    gravityScale: finiteNumber(p.gravityScale, `${label}.gravityScale`, 0, 3),
    trailColor: p.trailColor.toLowerCase(),
    trailLengthM: finiteNumber(p.trailLengthM, `${label}.trailLengthM`, 0, 10, { exclusiveMin: true }),
    trailOpacity: finiteNumber(p.trailOpacity, `${label}.trailOpacity`, 0, 1, { exclusiveMin: true }),
    trailSegmentsDesktop: desktop,
    trailSegmentsMobile: mobile,
  });
}

// 정확히 정본 4종(중복·누락·여분 거부)을 검증해 동결 스냅샷을 반환한다.
export function validateProjectilePresets(input) {
  const list = snapshotArray(input, 'presets', REQUIRED_PRESET_IDS.length);
  if (list.length !== REQUIRED_PRESET_IDS.length) {
    fail(`presets must contain exactly ${REQUIRED_PRESET_IDS.length} entries`);
  }
  const validated = list.map((raw, i) => validatePreset(raw, i));
  const ids = new Set();
  const names = new Set();
  for (const preset of validated) {
    if (ids.has(preset.id)) fail(`duplicate preset id: ${preset.id}`);
    if (names.has(preset.nameKo)) fail(`duplicate preset nameKo: ${preset.nameKo}`);
    ids.add(preset.id);
    names.add(preset.nameKo);
  }
  for (const required of REQUIRED_PRESET_IDS) {
    if (!ids.has(required)) fail(`missing required preset: ${required}`);
  }
  return Object.freeze(validated);
}

export const PROJECTILE_PRESETS = validateProjectilePresets([
  {
    id: 'arrow', nameKo: '화살', ownerId: null,
    speedMps: 42, radiusM: 0.12, pierceCount: 1, lifetimeSeconds: 2.5,
    gravityScale: 0.35, trailColor: '#d8c9a3', trailLengthM: 1.2,
    trailOpacity: 0.55, trailSegmentsDesktop: 16, trailSegmentsMobile: 8,
  },
  {
    id: 'fireball', nameKo: '화염구', ownerId: null,
    speedMps: 26, radiusM: 0.45, pierceCount: 0, lifetimeSeconds: 3,
    gravityScale: 0, trailColor: '#ff7a2f', trailLengthM: 2.4,
    trailOpacity: 0.8, trailSegmentsDesktop: 32, trailSegmentsMobile: 16,
  },
  {
    id: 'magic_bolt', nameKo: '마법탄', ownerId: null,
    speedMps: 36, radiusM: 0.22, pierceCount: 2, lifetimeSeconds: 2,
    gravityScale: 0, trailColor: '#7ab8ff', trailLengthM: 1.8,
    trailOpacity: 0.7, trailSegmentsDesktop: 24, trailSegmentsMobile: 12,
  },
  {
    id: 'blood_lord_projectile', nameKo: '혈군주 투사체', ownerId: CANONICAL_BOSS_ID,
    speedMps: 30, radiusM: 0.55, pierceCount: 3, lifetimeSeconds: 4,
    gravityScale: 0.15, trailColor: '#c1122f', trailLengthM: 3.0,
    trailOpacity: 0.85, trailSegmentsDesktop: 40, trailSegmentsMobile: 20,
  },
]);

export function getProjectilePreset(id) {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) fail('preset id is invalid');
  const preset = PROJECTILE_PRESETS.find((p) => p.id === id);
  if (!preset) fail(`unknown preset id: ${id}`);
  return preset;
}

// ---------------------------------------------------------------------------
// 스윕 판정: 선분-원 충돌 (경계 접촉 = 명중, t 는 선분 매개변수 0..1)
// ---------------------------------------------------------------------------

const POINT_KEYS = Object.freeze(['x', 'y']);
const COORD_LIMIT = 1e6;

function snapshotPoint(input, label) {
  const p = snapshotObject(input, POINT_KEYS, label);
  return {
    x: finiteNumber(p.x, `${label}.x`, -COORD_LIMIT, COORD_LIMIT),
    y: finiteNumber(p.y, `${label}.y`, -COORD_LIMIT, COORD_LIMIT),
  };
}

export function segmentCircleSweep(fromInput, toInput, centerInput, radiusInput) {
  const from = snapshotPoint(fromInput, 'from');
  const to = snapshotPoint(toInput, 'to');
  const center = snapshotPoint(centerInput, 'center');
  const radius = finiteNumber(radiusInput, 'radius', 0, 1e4, { exclusiveMin: true });

  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const lengthSq = dx * dx + dy * dy;
  let t = 0;
  if (lengthSq > 0) {
    t = ((center.x - from.x) * dx + (center.y - from.y) * dy) / lengthSq;
    t = Math.min(1, Math.max(0, t));
  }
  const closestX = from.x + dx * t;
  const closestY = from.y + dy * t;
  const distSq = (center.x - closestX) ** 2 + (center.y - closestY) ** 2;
  // 경계 접촉 포함. 상대 오차 1e-12 만 허용해 명백히 바깥인 점은 명중시키지 않는다.
  const hit = distSq <= radius * radius * (1 + 1e-12) + 1e-12;
  return Object.freeze({
    hit,
    t,
    closestX,
    closestY,
    distanceM: Math.sqrt(distSq),
    radiusM: radius,
  });
}

// ---------------------------------------------------------------------------
// 터널링 방지 서브스텝: 한 서브스텝 이동 거리 <= 투사체 반경 을 강제한다.
// 상한 초과 시 조용히 터널링하지 않고 fail-closed 로 던진다.
// ---------------------------------------------------------------------------

const MAX_SUBSTEPS = 512;
const SUBSTEP_KEYS = Object.freeze(['speedMps', 'dtSeconds', 'radiusM']);

export function planSubsteps(input) {
  const s = snapshotObject(input, SUBSTEP_KEYS, 'substepInput');
  const speed = finiteNumber(s.speedMps, 'speedMps', 0, 1000, { exclusiveMin: true });
  const dt = finiteNumber(s.dtSeconds, 'dtSeconds', 0, 1, { exclusiveMin: true });
  const radius = finiteNumber(s.radiusM, 'radiusM', 0, 5, { exclusiveMin: true });
  const distanceM = speed * dt;
  const substeps = Math.max(1, Math.ceil(distanceM / radius - 1e-12));
  if (substeps > MAX_SUBSTEPS) {
    throw new RangeError(
      `act1_swept_projectiles_v49: substeps ${substeps} exceeds cap ${MAX_SUBSTEPS}; refusing to tunnel`,
    );
  }
  return Object.freeze({
    substeps,
    substepDtSeconds: dt / substeps,
    stepDistanceM: distanceM / substeps,
    distanceM,
  });
}

export function planPresetSubsteps(presetId, dtSeconds) {
  const preset = getProjectilePreset(presetId);
  return planSubsteps({ speedMps: preset.speedMps, dtSeconds, radiusM: preset.radiusM });
}

// ---------------------------------------------------------------------------
// 관통 소모: pierceCount = 첫 명중 뒤 추가로 통과할 수 있는 대상 수.
// 같은 대상 재명중은 소모 없이 duplicate 로 돌려준다(중복 소모 방지).
// ---------------------------------------------------------------------------

const PIERCE_KEYS = Object.freeze(['pierceRemaining', 'hitTargetIds', 'targetId']);

export function consumePierce(input) {
  const s = snapshotObject(input, PIERCE_KEYS, 'pierceInput');
  const remaining = boundedInteger(s.pierceRemaining, 'pierceRemaining', 0, 10);
  const hitIds = snapshotArray(s.hitTargetIds, 'hitTargetIds', 64);
  const seen = new Set();
  for (const [i, id] of hitIds.entries()) {
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) fail(`hitTargetIds[${i}] is invalid`);
    if (seen.has(id)) fail(`hitTargetIds has duplicate: ${id}`);
    seen.add(id);
  }
  if (typeof s.targetId !== 'string' || !ID_PATTERN.test(s.targetId)) fail('targetId is invalid');

  if (seen.has(s.targetId)) {
    return Object.freeze({
      duplicate: true,
      terminated: false,
      pierceRemaining: remaining,
      hitTargetIds: Object.freeze([...hitIds]),
    });
  }
  const nextHitIds = Object.freeze([...hitIds, s.targetId]);
  if (remaining > 0) {
    return Object.freeze({
      duplicate: false,
      terminated: false,
      pierceRemaining: remaining - 1,
      hitTargetIds: nextHitIds,
    });
  }
  return Object.freeze({
    duplicate: false,
    terminated: true,
    pierceRemaining: 0,
    hitTargetIds: nextHitIds,
  });
}

// ---------------------------------------------------------------------------
// FPS 무관 고정 스텝: 누적기를 들고 다니면 30/60/144fps 모두 같은 총 스텝 수.
// maxSteps 초과분은 나선 방지를 위해 버리고 droppedSeconds 로 보고한다.
// ---------------------------------------------------------------------------

const FIXED_STEP_KEYS = Object.freeze([
  'elapsedSeconds', 'accumulatorSeconds', 'fixedDtSeconds', 'maxSteps',
]);

export function fixedStepPlan(input) {
  const s = snapshotObject(input, FIXED_STEP_KEYS, 'fixedStepInput');
  const elapsed = finiteNumber(s.elapsedSeconds, 'elapsedSeconds', 0, 10);
  const accumulator = finiteNumber(s.accumulatorSeconds, 'accumulatorSeconds', 0, 10);
  const fixedDt = finiteNumber(s.fixedDtSeconds, 'fixedDtSeconds', 0, 1, { exclusiveMin: true });
  const maxSteps = boundedInteger(s.maxSteps, 'maxSteps', 1, 600);

  const total = accumulator + elapsed;
  let steps = Math.floor(total / fixedDt + 1e-9);
  let droppedSeconds = 0;
  let remainderSeconds;
  if (steps > maxSteps) {
    droppedSeconds = total - maxSteps * fixedDt;
    steps = maxSteps;
    remainderSeconds = 0;
  } else {
    remainderSeconds = total - steps * fixedDt;
    if (remainderSeconds < 0 && remainderSeconds > -1e-9) remainderSeconds = 0;
  }
  return Object.freeze({
    steps,
    fixedDtSeconds: fixedDt,
    simulatedSeconds: steps * fixedDt,
    remainderSeconds,
    droppedSeconds,
  });
}

// ---------------------------------------------------------------------------
// 한 스텝 전진(순수): 중력 적용, 수명 만료, 스윕 구간과 서브스텝 계획 반환.
// 충돌 대상 판정 자체는 호출자가 segmentCircleSweep 으로 수행한다(미통합).
// ---------------------------------------------------------------------------

const STEP_KEYS = Object.freeze([
  'presetId', 'x', 'y', 'vx', 'vy', 'ageSeconds', 'dtSeconds',
]);

export function stepProjectile(input) {
  const s = snapshotObject(input, STEP_KEYS, 'stepInput');
  const preset = getProjectilePreset(s.presetId);
  const x = finiteNumber(s.x, 'x', -COORD_LIMIT, COORD_LIMIT);
  const y = finiteNumber(s.y, 'y', -COORD_LIMIT, COORD_LIMIT);
  const vx = finiteNumber(s.vx, 'vx', -1000, 1000);
  const vy = finiteNumber(s.vy, 'vy', -1000, 1000);
  const age = finiteNumber(s.ageSeconds, 'ageSeconds', 0, 3600);
  const dt = finiteNumber(s.dtSeconds, 'dtSeconds', 0, 0.25, { exclusiveMin: true });

  const nextVy = vy - BASE_GRAVITY_MPS2 * preset.gravityScale * dt;
  const nextX = x + vx * dt;
  const nextY = y + ((vy + nextVy) / 2) * dt; // 사다리꼴 적분: 고정 스텝에서 결정적
  const nextAge = age + dt;
  const speed = Math.hypot(vx, nextVy);
  const substepPlan = speed > 0
    ? planSubsteps({ speedMps: speed, dtSeconds: dt, radiusM: preset.radiusM })
    : Object.freeze({ substeps: 1, substepDtSeconds: dt, stepDistanceM: 0, distanceM: 0 });

  return Object.freeze({
    presetId: preset.id,
    from: Object.freeze({ x, y }),
    to: Object.freeze({ x: nextX, y: nextY }),
    vx,
    vy: nextVy,
    ageSeconds: nextAge,
    expired: nextAge >= preset.lifetimeSeconds,
    substeps: substepPlan.substeps,
  });
}
