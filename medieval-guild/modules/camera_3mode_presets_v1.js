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
// - pitchDeg 는 프리셋 기술값이다. 실제 카메라 방향은 position/lookAt 쌍이 정한다.
//
// 충돌 오프셋 규약 (planCameraPose):
// - obstructionDistance 는 target 에서 카메라 방향으로 잰 장애물까지의 거리(선택 입력).
// - obstructionDistance < distance 이면
//     effectiveDistance = max(collision.minDistance, obstructionDistance - collision.radius)
//   로 카메라를 당긴다(pull-in). clipped = effectiveDistance < distance.
// - 장애물이 minDistance 보다 가까우면 하한 때문에 카메라가 장애물 너머에 남으므로
//   stillClipped = true 로 표시한다(effectiveDistance > obstructionDistance 와 동치).
// - 이것은 오프셋 계산일 뿐 실제 충돌 해소가 아니다. 레이캐스트·실제 해소는 호스트 몫이다.

export const MODULE_ID = 'camera_3mode_presets_v1';
export const MODULE_VERSION = '1.0.0';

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
    pitchDeg: 12,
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
    pitchDeg: 48,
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
    pitchDeg: 55,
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

export function getCameraPreset(modeId) {
  if (arguments.length !== 1 || !isKnownMode(modeId)) {
    return fail('unknown_camera_mode');
  }
  return deepFreeze({
    ok: true,
    modeId,
    labelKo: CAMERA_MODE_LABELS_KO[modeId],
    preset: copyPreset(CAMERA_PRESETS[modeId]),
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

  const preset = {};
  for (const field of PRESET_NUMERIC_FIELDS) {
    if (field === 'transitionMs') {
      continue;
    }
    preset[field] = lerp(from[field], to[field]);
  }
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
    applied: false,
    verified: false,
  });
}

function normalizeYawDeg(yawDeg) {
  const normalized = ((yawDeg % 360) + 360) % 360;
  return cleanZero(normalized);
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
  const { modeId, target, yawDeg, obstructionDistance } = snapshot.value;
  if (!isKnownMode(modeId)) {
    return fail('unknown_camera_mode');
  }
  if (!isFiniteNumber(yawDeg)) {
    return fail('yaw_deg_must_be_finite');
  }
  const hasObstruction = Object.prototype.hasOwnProperty.call(
    snapshot.value,
    'obstructionDistance',
  );
  if (
    hasObstruction &&
    (!isFiniteNumber(obstructionDistance) ||
      obstructionDistance < 0 ||
      obstructionDistance > MAX_OBSTRUCTION_DISTANCE)
  ) {
    return fail('obstruction_distance_must_be_finite_0_to_1000');
  }

  const targetSnapshot = snapshotObject(target, ['x', 'y', 'z'], ['x', 'y', 'z']);
  if (!targetSnapshot.ok) {
    return fail(targetSnapshot.reason);
  }
  const { x, y, z } = targetSnapshot.value;
  for (const coordinate of [x, y, z]) {
    if (!isFiniteNumber(coordinate) || Math.abs(coordinate) > MAX_COORDINATE_ABS) {
      return fail('target_coordinate_out_of_range');
    }
  }

  const preset = CAMERA_PRESETS[modeId];
  let effectiveDistance = preset.distance;
  let clipped = false;
  let stillClipped = false;
  if (hasObstruction && obstructionDistance < preset.distance) {
    effectiveDistance = Math.max(
      preset.collision.minDistance,
      obstructionDistance - preset.collision.radius,
    );
    clipped = effectiveDistance < preset.distance;
    // 하한 때문에 카메라가 장애물 너머에 남는 경우.
    stillClipped = effectiveDistance > obstructionDistance;
  }

  const normalizedYawDeg = normalizeYawDeg(yawDeg);
  const yawRad = (normalizedYawDeg * Math.PI) / 180;
  const forwardX = Math.sin(yawRad);
  const forwardZ = Math.cos(yawRad);

  return deepFreeze({
    ok: true,
    modeId,
    yawDeg: normalizedYawDeg,
    position: {
      x: cleanZero(x - forwardX * effectiveDistance),
      y: cleanZero(y + preset.height),
      z: cleanZero(z - forwardZ * effectiveDistance),
    },
    lookAt: {
      x: cleanZero(x),
      y: cleanZero(y + preset.lookAtHeight),
      z: cleanZero(z),
    },
    fovDeg: preset.fovDeg,
    near: preset.near,
    far: preset.far,
    effectiveDistance: cleanZero(effectiveDistance),
    clipped,
    stillClipped,
    applied: false,
    verified: false,
  });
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
