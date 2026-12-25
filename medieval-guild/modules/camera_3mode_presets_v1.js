// camera_3mode_presets_v1 — 《다크 솔트》 확정 3단 카메라 순수 프리셋 모듈 (Draft 전용, 본편 배선 아님).
//
// 확정 모드 순서: 3인칭 백뷰(third_person_back) <-> 기본 쿼터뷰(quarter) <-> 넓은 전체뷰(wide_overview).
// 아래 모든 숫자는 테스트 가설값이다. 실기기·본편 검증값이 아니며, 호스트 적용 전
// 별도 검증이 필요하다. 그래서 모든 성공 반환은 applied:false, verified:false 를 명시한다.
//
// 순수 모듈 규약:
// - 외부 상태·입출력·난수·시계에 의존하지 않고, 입력 객체를 변형하지 않는다.
// - 객체 입력은 descriptor snapshot 으로만 읽는다. getter/setter, 열거 불가 속성,
//   심볼 키, 추가 키, 누락 키, plain object 가 아닌 입력은 거부한다(fail-closed).
//   descriptor 조회 자체가 throw 하는 입력(예: throw 하는 Proxy)도 거부한다.
// - 모든 반환 객체는 deep-freeze 된 복사본이다. 내부 프리셋 원본을 그대로 넘기지 않는다.
// - 실패는 항상 { ok:false, reason } 형태이며 예외를 밖으로 던지지 않는다.
//
// 좌표 규약 (planCameraPose):
// - yawDeg 는 도(degree) 단위이며 반환 시 [0, 360) 범위로 정규화한다.
// - forward = (sin(yaw), 0, cos(yaw))   (yaw 를 라디안으로 변환해 계산)
// - camera position = target - forward * effectiveDistance + (0, height, 0)
// - lookAt = target + (0, lookAtHeight, 0)
// - pitchDeg 는 pose 파생값이다: atan2(height-lookAtHeight, distance) 를
//   소수 1자리로 반올림한 값(wide 39.2 / quarter 35.5 / back 7.0)이며,
//   독립 기술값이 아니다. validatePresetCatalog 가 pose 와의 정합을 검증하고,
//   planCameraPose 는 실제 position/lookAt 에서 계산한 pitchDeg 를 돌려준다
//   (pull-in 으로 거리가 줄면 pitch 는 그만큼 가팔라진다).
//
// 충돌 오프셋 규약 (planCameraPose, 카메라 구 반경 기준):
// - obstructionDistance 는 target 에서 카메라 방향으로 잰 장애물까지의 거리(선택 입력).
// - 카메라 구가 닿으면(obstructionDistance < distance + radius)
//     effectiveDistance = max(collision.minDistance, obstructionDistance - collision.radius)
//   로 카메라를 당긴다(pull-in). clipped = effectiveDistance < distance.
// - stillClipped 는 중심이 아니라 구 반경 기준이다:
//     effectiveDistance + radius > obstructionDistance 이면 true.
//   예: wide obstruction 8.1, minDistance 8, radius 0.7 -> 중심 8 < 8.1 이어도
//   구가 8.7 까지 닿으므로 stillClipped=true.
// - stillClipped 면 safeAlternative 로 minDistance 아래 pull-in 후보 거리/
//   위치와 재배치 필요 표시(relocationRequired)를 함께 준다. 예: wide
//   obstruction 4.1 -> 후보 거리 3.4(=4.1-0.7, minDistance 8 아래).
// - 이것은 오프셋 계산일 뿐 실제 충돌 해소가 아니다. sweep 입력(sweep /
//   sweepTemplate)을 호스트 raycast/sphere-sweep 에 넘겨 실제 해소는 호스트가 한다.

export const MODULE_ID = 'camera_3mode_presets_v1';
export const MODULE_VERSION = '1.1.0';

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) {
      deepFreeze(value[key]);
    }
    Object.freeze(value);
  }
  return value;
}

export const BLOCK_META = deepFreeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  kind: 'pure',
  deps: [],
});

export const CAMERA_MODE_ORDER = deepFreeze([
  'third_person_back',
  'quarter',
  'wide_overview',
]);

export const CAMERA_MODE_LABELS_KO = deepFreeze({
  third_person_back: '3인칭 백뷰',
  quarter: '기본 쿼터뷰',
  wide_overview: '넓은 전체뷰',
});

// 테스트 가설값. 검증된 수치가 아니다.
export const CAMERA_PRESETS = deepFreeze({
  third_person_back: {
    distance: 6.5,
    height: 2.2,
    pitchDeg: 7.0, // pose 파생: atan2(2.2-1.4, 6.5)
    fovDeg: 58,
    lookAtHeight: 1.4,
    near: 0.1,
    far: 220,
    collision: { minDistance: 1.6, radius: 0.35 },
    transitionMs: 650,
  },
  quarter: {
    distance: 14,
    height: 11,
    pitchDeg: 35.5, // pose 파생: atan2(11-1.0, 14)
    fovDeg: 50,
    lookAtHeight: 1.0,
    near: 0.1,
    far: 320,
    collision: { minDistance: 4, radius: 0.5 },
    transitionMs: 800,
  },
  wide_overview: {
    distance: 26,
    height: 22,
    pitchDeg: 39.2, // pose 파생: atan2(22-0.8, 26)
    fovDeg: 46,
    lookAtHeight: 0.8,
    near: 0.1,
    far: 480,
    collision: { minDistance: 8, radius: 0.7 },
    transitionMs: 950,
  },
});

const PRESET_NUMERIC_FIELDS = deepFreeze([
  'distance',
  'height',
  'pitchDeg',
  'fovDeg',
  'lookAtHeight',
  'near',
  'far',
  'transitionMs',
]);

const MAX_COORDINATE_ABS = 100000;
const MAX_OBSTRUCTION_DISTANCE = 1000;

function fail(reason) {
  return deepFreeze({ ok: false, reason });
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function cleanZero(value) {
  return value === 0 ? 0 : value;
}

function isKnownMode(modeId) {
  return typeof modeId === 'string' && CAMERA_MODE_ORDER.includes(modeId);
}

// 객체 입력을 descriptor snapshot 으로 복사한다.
// 성공 시 { ok:true, value:{...} }, 실패 시 { ok:false, reason }.
function snapshotObject(input, allowedKeys, requiredKeys) {
  try {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
      return { ok: false, reason: 'input_must_be_plain_object' };
    }
    const proto = Object.getPrototypeOf(input);
    if (proto !== Object.prototype && proto !== null) {
      return { ok: false, reason: 'input_must_be_plain_object' };
    }
    const descriptors = Object.getOwnPropertyDescriptors(input);
    const keys = Reflect.ownKeys(descriptors);
    for (const key of keys) {
      if (typeof key !== 'string' || !allowedKeys.includes(key)) {
        return { ok: false, reason: 'unexpected_input_key' };
      }
      const descriptor = descriptors[key];
      // getter/setter 는 호출하지 않고 거부한다.
      if (!('value' in descriptor) || descriptor.enumerable !== true) {
        return { ok: false, reason: 'input_accessor_or_hidden_key_rejected' };
      }
    }
    for (const key of requiredKeys) {
      if (!Object.prototype.hasOwnProperty.call(descriptors, key)) {
        return { ok: false, reason: 'missing_input_key' };
      }
    }
    const value = {};
    for (const key of keys) {
      value[key] = descriptors[key].value;
    }
    return { ok: true, value };
  } catch {
    // descriptor 조회가 throw 하는 입력(예: throw 하는 Proxy)은 거부한다.
    return { ok: false, reason: 'input_descriptor_rejected' };
  }
}

function copyPreset(preset) {
  return {
    distance: preset.distance,
    height: preset.height,
    pitchDeg: preset.pitchDeg,
    fovDeg: preset.fovDeg,
    lookAtHeight: preset.lookAtHeight,
    near: preset.near,
    far: preset.far,
    collision: {
      minDistance: preset.collision.minDistance,
      radius: preset.collision.radius,
    },
    transitionMs: preset.transitionMs,
  };
}

export const PITCH_BASIS = 'pose-derived';
export const PITCH_TOLERANCE_DEG = 0.06; // 소수 1자리 반올림 오차 허용

function pitchDegFromGeometry(distance, height, lookAtHeight) {
  return (Math.atan2(height - lookAtHeight, distance) * 180) / Math.PI;
}

function round1(value) {
  return cleanZero(Math.round(value * 10) / 10);
}

// 프리셋 형태({distance,height,lookAtHeight})에서 pose pitch 를 계산한다.
export function derivePitchDeg(input) {
  if (arguments.length !== 1) return fail('invalid_arguments');
  const snapshot = snapshotObject(
    input,
    ['distance', 'height', 'lookAtHeight'],
    ['distance', 'height', 'lookAtHeight'],
  );
  if (!snapshot.ok) return fail(snapshot.reason);
  const { distance, height, lookAtHeight } = snapshot.value;
  if (![distance, height, lookAtHeight].every(isFiniteNumber) || distance <= 0) {
    return fail('pitch_geometry_must_be_finite_positive_distance');
  }
  const pitchDeg = pitchDegFromGeometry(distance, height, lookAtHeight);
  return deepFreeze({
    ok: true,
    pitchDeg: cleanZero(pitchDeg),
    pitchDegRounded: round1(pitchDeg),
    pitchBasis: PITCH_BASIS,
    applied: false,
    verified: false,
  });
}

function snapshotPoint(value) {
  const snapshot = snapshotObject(value, ['x', 'y', 'z'], ['x', 'y', 'z']);
  if (!snapshot.ok) return null;
  const { x, y, z } = snapshot.value;
  if (![x, y, z].every(isFiniteNumber)) return null;
  return { x, y, z };
}

// 실제 pose(position/lookAt)의 pitch 가 기대값과 정합하는지 검증한다.
// verified 는 본편/실기기 검증이 아니므로 계속 false, 판정은 pitchMatches.
export function verifyCameraPosePitch(input) {
  if (arguments.length !== 1) return fail('invalid_arguments');
  const snapshot = snapshotObject(
    input,
    ['position', 'lookAt', 'expectedPitchDeg', 'toleranceDeg'],
    ['position', 'lookAt', 'expectedPitchDeg'],
  );
  if (!snapshot.ok) return fail(snapshot.reason);
  const position = snapshotPoint(snapshot.value.position);
  const lookAt = snapshotPoint(snapshot.value.lookAt);
  const { expectedPitchDeg } = snapshot.value;
  const toleranceDeg = Object.prototype.hasOwnProperty.call(snapshot.value, 'toleranceDeg')
    ? snapshot.value.toleranceDeg
    : PITCH_TOLERANCE_DEG;
  if (position === null || lookAt === null || !isFiniteNumber(expectedPitchDeg)
    || !isFiniteNumber(toleranceDeg) || toleranceDeg < 0) {
    return fail('pitch_verify_input_invalid');
  }
  const horizontal = Math.hypot(position.x - lookAt.x, position.z - lookAt.z);
  if (horizontal <= 0) return fail('pitch_verify_input_invalid');
  const actualPitchDeg = (Math.atan2(position.y - lookAt.y, horizontal) * 180) / Math.PI;
  const deltaDeg = actualPitchDeg - expectedPitchDeg;
  return deepFreeze({
    ok: true,
    actualPitchDeg: cleanZero(actualPitchDeg),
    expectedPitchDeg,
    deltaDeg: cleanZero(deltaDeg),
    toleranceDeg,
    pitchMatches: Math.abs(deltaDeg) <= toleranceDeg,
    pitchBasis: PITCH_BASIS,
    applied: false,
    verified: false,
  });
}

export function getCameraPreset(modeId) {
  if (arguments.length !== 1 || !isKnownMode(modeId)) {
    return fail('unknown_camera_mode');
  }
  const preset = CAMERA_PRESETS[modeId];
  return deepFreeze({
    ok: true,
    modeId,
    labelKo: CAMERA_MODE_LABELS_KO[modeId],
    preset: copyPreset(preset),
    pitchBasis: PITCH_BASIS,
    derivedPitchDeg: cleanZero(
      pitchDegFromGeometry(preset.distance, preset.height, preset.lookAtHeight),
    ),
    applied: false,
    verified: false,
  });
}

export function nextCameraMode(modeId, direction) {
  if (arguments.length !== 2 || !isKnownMode(modeId)) {
    return fail('unknown_camera_mode');
  }
  if (direction !== 1 && direction !== -1) {
    return fail('direction_must_be_1_or_minus_1');
  }
  const count = CAMERA_MODE_ORDER.length;
  const index = CAMERA_MODE_ORDER.indexOf(modeId);
  const toMode = CAMERA_MODE_ORDER[(index + direction + count) % count];
  return deepFreeze({
    ok: true,
    modeId: toMode,
    fromMode: modeId,
    toMode,
    direction,
    labelKo: CAMERA_MODE_LABELS_KO[toMode],
    applied: false,
    verified: false,
  });
}

export function interpolateCameraPresets(input) {
  if (arguments.length !== 1) {
    return fail('invalid_arguments');
  }
  const snapshot = snapshotObject(
    input,
    ['fromMode', 'toMode', 't'],
    ['fromMode', 'toMode', 't'],
  );
  if (!snapshot.ok) {
    return fail(snapshot.reason);
  }
  const { fromMode, toMode, t } = snapshot.value;
  if (!isKnownMode(fromMode) || !isKnownMode(toMode)) {
    return fail('unknown_camera_mode');
  }
  if (!isFiniteNumber(t) || t < 0 || t > 1) {
    return fail('t_must_be_finite_0_to_1');
  }

  // smoothstep 이징: 양끝 기울기 0, t=0 -> 0, t=1 -> 1 을 정확히 유지한다.
  const easedT = cleanZero(t * t * (3 - 2 * t));
  const from = CAMERA_PRESETS[fromMode];
  const to = CAMERA_PRESETS[toMode];
  const lerp = (a, b) => cleanZero(a + (b - a) * easedT);

  const lerped = {};
  for (const field of PRESET_NUMERIC_FIELDS) {
    if (field === 'transitionMs' || field === 'pitchDeg') {
      continue; // pitchDeg 는 보간하지 않고 pose 로부터 파생한다
    }
    lerped[field] = lerp(from[field], to[field]);
  }
  const preset = {
    distance: lerped.distance,
    height: lerped.height,
    pitchDeg: round1(
      pitchDegFromGeometry(lerped.distance, lerped.height, lerped.lookAtHeight),
    ),
    fovDeg: lerped.fovDeg,
    lookAtHeight: lerped.lookAtHeight,
    near: lerped.near,
    far: lerped.far,
  };
  preset.collision = {
    minDistance: lerp(from.collision.minDistance, to.collision.minDistance),
    radius: lerp(from.collision.radius, to.collision.radius),
  };
  preset.transitionMs = lerp(from.transitionMs, to.transitionMs);

  return deepFreeze({
    ok: true,
    fromMode,
    toMode,
    t: cleanZero(t),
    easedT,
    preset,
    pitchBasis: PITCH_BASIS,
    // 호스트 raycast/sphere-sweep 입력 템플릿. target/yaw 가 있어야 실제
    // origin/direction 이 되므로 planCameraSweep 으로 완성해 넘긴다.
    sweepTemplate: {
      kind: 'sphere-sweep',
      sphereRadius: preset.collision.radius,
      minDistance: preset.collision.minDistance,
      maxDistance: cleanZero(Math.hypot(
        preset.distance,
        preset.height - preset.lookAtHeight,
      )),
      horizontalDistance: preset.distance,
      pitchDeg: preset.pitchDeg,
      requiresTargetAndYaw: true,
    },
    applied: false,
    verified: false,
  });
}

function normalizeYawDeg(yawDeg) {
  const normalized = ((yawDeg % 360) + 360) % 360;
  return cleanZero(normalized);
}

// preset(카탈로그 또는 보간 결과) + target/yaw/장애물로 pose 와 호스트
// sphere-sweep 입력을 만든다. stillClipped 는 구 반경 기준이다.
function buildPose(preset, identity, target, yawDeg, hasObstruction, obstructionDistance) {
  const { x, y, z } = target;
  const { minDistance, radius } = preset.collision;
  let effectiveDistance = preset.distance;
  let clipped = false;
  let stillClipped = false;
  if (hasObstruction && obstructionDistance < preset.distance + radius) {
    effectiveDistance = Math.max(minDistance, obstructionDistance - radius);
    clipped = effectiveDistance < preset.distance;
    // 중심이 아니라 구가 장애물에 닿는가: wide 8.1/min8/r.7 -> 8.7>8.1 true.
    stillClipped = effectiveDistance + radius > obstructionDistance + 1e-9;
  }

  const normalizedYawDeg = normalizeYawDeg(yawDeg);
  const yawRad = (normalizedYawDeg * Math.PI) / 180;
  const forwardX = Math.sin(yawRad);
  const forwardZ = Math.cos(yawRad);
  const positionAt = (distance) => ({
    x: cleanZero(x - forwardX * distance),
    y: cleanZero(y + preset.height),
    z: cleanZero(z - forwardZ * distance),
  });
  const position = positionAt(effectiveDistance);
  const lookAt = {
    x: cleanZero(x),
    y: cleanZero(y + preset.lookAtHeight),
    z: cleanZero(z),
  };
  const actualPitchDeg = pitchDegFromGeometry(
    effectiveDistance,
    preset.height,
    preset.lookAtHeight,
  );

  // stillClipped 면 minDistance 하한을 깨는 pull-in 후보를 안전 대체안으로
  // 표시한다. 실제 재배치(yaw 변경 등)와 최종 판정은 호스트 sweep 몫이다.
  let safeAlternative = null;
  if (stillClipped) {
    const suggestedDistance = Math.max(0, obstructionDistance - radius);
    safeAlternative = {
      kind: 'pull-in-below-min-distance-or-relocate',
      suggestedEffectiveDistance: cleanZero(suggestedDistance),
      belowMinDistance: suggestedDistance < minDistance,
      minDistance,
      sphereRadius: radius,
      obstructionDistance,
      position: positionAt(suggestedDistance),
      lookAt,
      requiresHostRelocation: true,
      requiresHostRaycast: true,
    };
  }

  // lookAt -> camera 중심 sphere-sweep 입력(호스트 raycast 그대로 사용).
  const sweepVector = {
    x: position.x - lookAt.x,
    y: position.y - lookAt.y,
    z: position.z - lookAt.z,
  };
  const sweepLength = Math.hypot(sweepVector.x, sweepVector.y, sweepVector.z);

  return deepFreeze({
    ok: true,
    ...identity,
    yawDeg: normalizedYawDeg,
    position,
    lookAt,
    pitchDeg: cleanZero(actualPitchDeg),
    presetPitchDeg: preset.pitchDeg,
    pitchBasis: PITCH_BASIS,
    fovDeg: preset.fovDeg,
    near: preset.near,
    far: preset.far,
    effectiveDistance: cleanZero(effectiveDistance),
    clipped,
    stillClipped,
    relocationRequired: stillClipped,
    safeAlternative,
    sweep: {
      kind: 'sphere-sweep',
      origin: lookAt,
      end: position,
      direction: {
        x: cleanZero(sweepVector.x / sweepLength),
        y: cleanZero(sweepVector.y / sweepLength),
        z: cleanZero(sweepVector.z / sweepLength),
      },
      maxDistance: cleanZero(sweepLength),
      sphereRadius: radius,
      minDistance,
    },
    applied: false,
    verified: false,
  });
}

function validatePoseInputs(snapshotValue) {
  const { target, yawDeg, obstructionDistance } = snapshotValue;
  if (!isFiniteNumber(yawDeg)) return { ok: false, reason: 'yaw_deg_must_be_finite' };
  const hasObstruction = Object.prototype.hasOwnProperty.call(
    snapshotValue,
    'obstructionDistance',
  );
  if (
    hasObstruction &&
    (!isFiniteNumber(obstructionDistance) ||
      obstructionDistance < 0 ||
      obstructionDistance > MAX_OBSTRUCTION_DISTANCE)
  ) {
    return { ok: false, reason: 'obstruction_distance_must_be_finite_0_to_1000' };
  }
  const targetSnapshot = snapshotObject(target, ['x', 'y', 'z'], ['x', 'y', 'z']);
  if (!targetSnapshot.ok) return { ok: false, reason: targetSnapshot.reason };
  const { x, y, z } = targetSnapshot.value;
  for (const coordinate of [x, y, z]) {
    if (!isFiniteNumber(coordinate) || Math.abs(coordinate) > MAX_COORDINATE_ABS) {
      return { ok: false, reason: 'target_coordinate_out_of_range' };
    }
  }
  return {
    ok: true,
    target: { x, y, z },
    yawDeg,
    hasObstruction,
    obstructionDistance,
  };
}

export function planCameraPose(input) {
  if (arguments.length !== 1) {
    return fail('invalid_arguments');
  }
  const snapshot = snapshotObject(
    input,
    ['modeId', 'target', 'yawDeg', 'obstructionDistance'],
    ['modeId', 'target', 'yawDeg'],
  );
  if (!snapshot.ok) {
    return fail(snapshot.reason);
  }
  const { modeId } = snapshot.value;
  if (!isKnownMode(modeId)) {
    return fail('unknown_camera_mode');
  }
  const poseInputs = validatePoseInputs(snapshot.value);
  if (!poseInputs.ok) return fail(poseInputs.reason);
  return buildPose(
    CAMERA_PRESETS[modeId],
    { modeId },
    poseInputs.target,
    poseInputs.yawDeg,
    poseInputs.hasObstruction,
    poseInputs.obstructionDistance,
  );
}

// 보간 preset 을 target/yaw 와 결합해 호스트 raycast/sphere-sweep 입력
// 형태(sweep.origin/direction/maxDistance/sphereRadius)로 완성한다.
export function planCameraSweep(input) {
  if (arguments.length !== 1) return fail('invalid_arguments');
  const snapshot = snapshotObject(
    input,
    ['fromMode', 'toMode', 't', 'target', 'yawDeg', 'obstructionDistance'],
    ['fromMode', 'toMode', 't', 'target', 'yawDeg'],
  );
  if (!snapshot.ok) return fail(snapshot.reason);
  const { fromMode, toMode, t } = snapshot.value;
  const interpolated = interpolateCameraPresets({ fromMode, toMode, t });
  if (!interpolated.ok) return interpolated;
  const poseInputs = validatePoseInputs(snapshot.value);
  if (!poseInputs.ok) return fail(poseInputs.reason);
  const pose = buildPose(
    interpolated.preset,
    { fromMode, toMode, t: interpolated.t, easedT: interpolated.easedT },
    poseInputs.target,
    poseInputs.yawDeg,
    poseInputs.hasObstruction,
    poseInputs.obstructionDistance,
  );
  return deepFreeze({ ...pose, preset: interpolated.preset });
}

export function validatePresetCatalog() {
  if (arguments.length !== 0) {
    return deepFreeze({
      ok: false,
      reason: 'invalid_arguments',
      errors: ['invalid_arguments'],
    });
  }
  const errors = [];

  if (CAMERA_MODE_ORDER.length !== 3) {
    errors.push('mode_order_length_must_be_3');
  }
  if (new Set(CAMERA_MODE_ORDER).size !== CAMERA_MODE_ORDER.length) {
    errors.push('mode_order_must_be_unique');
  }

  let previous = null;
  for (const modeId of CAMERA_MODE_ORDER) {
    const label = CAMERA_MODE_LABELS_KO[modeId];
    if (typeof label !== 'string' || label.length === 0) {
      errors.push(`missing_label:${modeId}`);
    }
    const preset = CAMERA_PRESETS[modeId];
    if (!preset) {
      errors.push(`missing_preset:${modeId}`);
      continue;
    }
    for (const field of PRESET_NUMERIC_FIELDS) {
      if (!isFiniteNumber(preset[field])) {
        errors.push(`non_finite_field:${modeId}.${field}`);
      }
    }
    if (!preset.collision || typeof preset.collision !== 'object') {
      errors.push(`missing_collision:${modeId}`);
      continue;
    }
    if (!isFiniteNumber(preset.collision.minDistance)) {
      errors.push(`non_finite_field:${modeId}.collision.minDistance`);
    }
    if (!isFiniteNumber(preset.collision.radius)) {
      errors.push(`non_finite_field:${modeId}.collision.radius`);
    }
    if (!(preset.distance > 0)) {
      errors.push(`distance_must_be_positive:${modeId}`);
    }
    if (!(preset.height >= 0)) {
      errors.push(`height_must_be_non_negative:${modeId}`);
    }
    if (!(preset.pitchDeg >= 0 && preset.pitchDeg <= 90)) {
      errors.push(`pitch_out_of_range:${modeId}`);
    }
    // pitchDeg 는 pose 파생값이어야 한다(독립 기술값 금지).
    if (isFiniteNumber(preset.distance) && preset.distance > 0
      && isFiniteNumber(preset.height) && isFiniteNumber(preset.lookAtHeight)
      && isFiniteNumber(preset.pitchDeg)) {
      const derived = pitchDegFromGeometry(
        preset.distance,
        preset.height,
        preset.lookAtHeight,
      );
      if (Math.abs(derived - preset.pitchDeg) > PITCH_TOLERANCE_DEG) {
        errors.push(`pitch_pose_mismatch:${modeId}`);
      }
    }
    if (!(preset.fovDeg >= 30 && preset.fovDeg <= 90)) {
      errors.push(`fov_out_of_range:${modeId}`);
    }
    if (!(preset.lookAtHeight >= 0)) {
      errors.push(`look_at_height_must_be_non_negative:${modeId}`);
    }
    if (!(preset.near > 0 && preset.far > preset.near)) {
      errors.push(`near_far_invalid:${modeId}`);
    }
    if (!(preset.collision.minDistance > 0)) {
      errors.push(`min_distance_must_be_positive:${modeId}`);
    }
    if (!(preset.distance > preset.collision.minDistance)) {
      errors.push(`distance_must_exceed_min_distance:${modeId}`);
    }
    if (!(preset.collision.radius >= 0)) {
      errors.push(`collision_radius_must_be_non_negative:${modeId}`);
    }
    if (!(preset.transitionMs > 0)) {
      errors.push(`transition_ms_must_be_positive:${modeId}`);
    }
    // 3단 순서대로 더 멀고·높고·넓게 보는 단조성.
    if (previous !== null) {
      if (!(preset.distance > previous.distance)) {
        errors.push(`distance_not_increasing:${modeId}`);
      }
      if (!(preset.height > previous.height)) {
        errors.push(`height_not_increasing:${modeId}`);
      }
      if (!(preset.far > previous.far)) {
        errors.push(`far_not_increasing:${modeId}`);
      }
    }
    previous = preset;
  }

  if (errors.length > 0) {
    return deepFreeze({
      ok: false,
      reason: 'invalid_preset_catalog',
      errors,
    });
  }
  return deepFreeze({ ok: true, errors: [] });
}
