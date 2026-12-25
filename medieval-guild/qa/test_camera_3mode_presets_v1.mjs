// QA for camera_3mode_presets_v1 — 숫자는 테스트 가설값의 고정 검증일 뿐,
// 실기기·본편 검증이 아니다.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  MODULE_ID,
  MODULE_VERSION,
  BLOCK_META,
  CAMERA_MODE_ORDER,
  CAMERA_MODE_LABELS_KO,
  CAMERA_PRESETS,
  getCameraPreset,
  nextCameraMode,
  interpolateCameraPresets,
  planCameraPose,
  planCameraSweep,
  derivePitchDeg,
  verifyCameraPosePitch,
  validatePresetCatalog,
  PITCH_BASIS,
} from '../modules/camera_3mode_presets_v1.js';

const BACK = {
  distance: 6.5,
  height: 2.2,
  pitchDeg: 7.0,
  fovDeg: 58,
  lookAtHeight: 1.4,
  near: 0.1,
  far: 220,
  collision: { minDistance: 1.6, radius: 0.35 },
  transitionMs: 650,
};
const QUARTER = {
  distance: 14,
  height: 11,
  pitchDeg: 35.5,
  fovDeg: 50,
  lookAtHeight: 1.0,
  near: 0.1,
  far: 320,
  collision: { minDistance: 4, radius: 0.5 },
  transitionMs: 800,
};
const WIDE = {
  distance: 26,
  height: 22,
  pitchDeg: 39.2,
  fovDeg: 46,
  lookAtHeight: 0.8,
  near: 0.1,
  far: 480,
  collision: { minDistance: 8, radius: 0.7 },
  transitionMs: 950,
};

function assertFail(result) {
  assert.equal(result.ok, false);
  assert.equal(typeof result.reason, 'string');
  assert.ok(result.reason.length > 0);
  assert.ok(Object.isFrozen(result));
}

function assertDeepFrozen(value) {
  if (value !== null && typeof value === 'object') {
    assert.ok(Object.isFrozen(value));
    for (const key of Object.keys(value)) {
      assertDeepFrozen(value[key]);
    }
  }
}

function closeTo(actual, expected, epsilon = 1e-9) {
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    `expected ${actual} to be within ${epsilon} of ${expected}`,
  );
}

test('module meta, mode order and Korean labels', () => {
  assert.equal(MODULE_ID, 'camera_3mode_presets_v1');
  assert.equal(MODULE_VERSION, '1.1.0');
  assert.deepEqual(BLOCK_META, {
    id: 'camera_3mode_presets_v1',
    version: '1.1.0',
    kind: 'pure',
    deps: [],
  });
  assertDeepFrozen(BLOCK_META);
  assert.deepEqual(CAMERA_MODE_ORDER, [
    'third_person_back',
    'quarter',
    'wide_overview',
  ]);
  assert.deepEqual(CAMERA_MODE_LABELS_KO, {
    third_person_back: '3인칭 백뷰',
    quarter: '기본 쿼터뷰',
    wide_overview: '넓은 전체뷰',
  });
  assertDeepFrozen(CAMERA_MODE_ORDER);
  assertDeepFrozen(CAMERA_PRESETS);
});

test('hypothesis presets are exact and returned as frozen copies', () => {
  assert.deepEqual(getCameraPreset('third_person_back').preset, BACK);
  assert.deepEqual(getCameraPreset('quarter').preset, QUARTER);
  assert.deepEqual(getCameraPreset('wide_overview').preset, WIDE);

  const first = getCameraPreset('quarter');
  const second = getCameraPreset('quarter');
  assert.equal(first.ok, true);
  assert.equal(first.modeId, 'quarter');
  assert.equal(first.labelKo, '기본 쿼터뷰');
  assert.equal(first.applied, false);
  assert.equal(first.verified, false);
  assert.notEqual(first, second);
  assert.notEqual(first.preset, second.preset);
  assert.notEqual(first.preset.collision, second.preset.collision);
  assertDeepFrozen(first);
  assert.throws(() => {
    first.preset.distance = 999;
  }, TypeError);
  assert.throws(() => {
    first.preset.collision.radius = 999;
  }, TypeError);
  // 원본 카탈로그는 변하지 않는다.
  assert.equal(getCameraPreset('quarter').preset.distance, 14);
});

test('getCameraPreset rejects unknown modes (fail-closed)', () => {
  for (const bad of ['', 'back', 'QUARTER', null, undefined, 1, true, {}, [], '__proto__', 'constructor']) {
    assertFail(getCameraPreset(bad));
  }
  assertFail(getCameraPreset());
  assertFail(getCameraPreset('quarter', 'extra'));
});

test('nextCameraMode cycles in both directions', () => {
  assert.equal(nextCameraMode('third_person_back', 1).modeId, 'quarter');
  assert.equal(nextCameraMode('quarter', 1).modeId, 'wide_overview');
  assert.equal(nextCameraMode('wide_overview', 1).modeId, 'third_person_back');
  assert.equal(nextCameraMode('third_person_back', -1).modeId, 'wide_overview');
  assert.equal(nextCameraMode('quarter', -1).modeId, 'third_person_back');
  assert.equal(nextCameraMode('wide_overview', -1).modeId, 'quarter');

  const result = nextCameraMode('quarter', 1);
  assert.equal(result.fromMode, 'quarter');
  assert.equal(result.toMode, 'wide_overview');
  assert.equal(result.direction, 1);
  assert.equal(result.labelKo, '넓은 전체뷰');
  assert.equal(result.applied, false);
  assert.equal(result.verified, false);
  assertDeepFrozen(result);
});

test('nextCameraMode rejects bad direction and unknown mode', () => {
  for (const bad of [0, 2, -2, 1.5, '1', NaN, Infinity, null, true, undefined]) {
    assertFail(nextCameraMode('quarter', bad));
  }
  assertFail(nextCameraMode('nope', 1));
  assertFail(nextCameraMode('quarter'));
});

test('interpolate endpoints t=0 and t=1 match presets exactly', () => {
  const at0 = interpolateCameraPresets({
    fromMode: 'third_person_back',
    toMode: 'wide_overview',
    t: 0,
  });
  assert.equal(at0.ok, true);
  assert.equal(at0.easedT, 0);
  assert.deepEqual(at0.preset, BACK);

  const at1 = interpolateCameraPresets({
    fromMode: 'third_person_back',
    toMode: 'wide_overview',
    t: 1,
  });
  assert.equal(at1.easedT, 1);
  assert.deepEqual(at1.preset, WIDE);
  assert.equal(at1.applied, false);
  assert.equal(at1.verified, false);
  assertDeepFrozen(at1);
});

test('interpolate uses smoothstep easing and lerps collision fields', () => {
  const mid = interpolateCameraPresets({
    fromMode: 'third_person_back',
    toMode: 'quarter',
    t: 0.5,
  });
  assert.equal(mid.easedT, 0.5);
  closeTo(mid.preset.distance, (6.5 + 14) / 2);
  closeTo(mid.preset.fovDeg, (58 + 50) / 2);
  closeTo(mid.preset.collision.minDistance, (1.6 + 4) / 2);
  closeTo(mid.preset.collision.radius, (0.35 + 0.5) / 2);
  closeTo(mid.preset.transitionMs, (650 + 800) / 2);

  // smoothstep(0.25) = 0.15625, 선형 0.25 와 다르다.
  const quarterT = interpolateCameraPresets({
    fromMode: 'third_person_back',
    toMode: 'quarter',
    t: 0.25,
  });
  closeTo(quarterT.easedT, 0.15625);
  closeTo(quarterT.preset.distance, 6.5 + (14 - 6.5) * 0.15625);

  // 같은 모드끼리는 상수.
  const same = interpolateCameraPresets({
    fromMode: 'quarter',
    toMode: 'quarter',
    t: 0.37,
  });
  assert.deepEqual(same.preset, QUARTER);
});

test('interpolate rejects out-of-range t and malformed input', () => {
  const base = { fromMode: 'third_person_back', toMode: 'quarter' };
  for (const t of [-0.001, 1.001, NaN, Infinity, -Infinity, '0.5', null, true]) {
    assertFail(interpolateCameraPresets({ ...base, t }));
  }
  assertFail(interpolateCameraPresets({ fromMode: 'nope', toMode: 'quarter', t: 0.5 }));
  assertFail(interpolateCameraPresets({ fromMode: 'quarter', toMode: 'nope', t: 0.5 }));
  assertFail(interpolateCameraPresets({ fromMode: 'quarter', t: 0.5 }));
  assertFail(interpolateCameraPresets({ ...base, t: 0.5, extra: 1 }));
  assertFail(interpolateCameraPresets({ ...base, t: 0.5, [Symbol('x')]: 1 }));
  assertFail(interpolateCameraPresets(null));
  assertFail(interpolateCameraPresets([]));
  assertFail(interpolateCameraPresets('quarter'));
});

test('descriptor snapshot: getters are not invoked, throwing Proxy rejected', () => {
  let getterCalls = 0;
  const withGetter = { fromMode: 'third_person_back', toMode: 'quarter' };
  Object.defineProperty(withGetter, 't', {
    enumerable: true,
    get() {
      getterCalls += 1;
      return 0.5;
    },
  });
  assertFail(interpolateCameraPresets(withGetter));
  assert.equal(getterCalls, 0);

  const throwingProxy = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('trap');
      },
      ownKeys() {
        throw new Error('trap');
      },
      getOwnPropertyDescriptor() {
        throw new Error('trap');
      },
    },
  );
  assertFail(interpolateCameraPresets(throwingProxy));
  assertFail(
    planCameraPose({ modeId: 'quarter', target: throwingProxy, yawDeg: 0 }),
  );

  // 열거 불가 속성도 거부한다.
  const hidden = { fromMode: 'third_person_back', toMode: 'quarter' };
  Object.defineProperty(hidden, 't', { enumerable: false, value: 0.5 });
  assertFail(interpolateCameraPresets(hidden));

  // class 인스턴스는 plain object 가 아니다.
  class Fake {
    constructor() {
      this.fromMode = 'third_person_back';
      this.toMode = 'quarter';
      this.t = 0.5;
    }
  }
  assertFail(interpolateCameraPresets(new Fake()));
});

test('interpolate does not mutate input and accepts frozen input', () => {
  const input = { fromMode: 'third_person_back', toMode: 'wide_overview', t: 0.3 };
  const before = JSON.stringify(input);
  const result = interpolateCameraPresets(input);
  assert.equal(result.ok, true);
  assert.equal(JSON.stringify(input), before);
  assert.equal(Object.isFrozen(input), false);

  const frozenInput = Object.freeze({
    fromMode: 'quarter',
    toMode: 'wide_overview',
    t: 0.3,
  });
  assert.equal(interpolateCameraPresets(frozenInput).ok, true);
});

test('planCameraPose yaw=0 places camera behind target (-z)', () => {
  const pose = planCameraPose({
    modeId: 'third_person_back',
    target: { x: 0, y: 0, z: 0 },
    yawDeg: 0,
  });
  assert.equal(pose.ok, true);
  assert.equal(pose.yawDeg, 0);
  assert.deepEqual(pose.position, { x: 0, y: 2.2, z: -6.5 });
  assert.deepEqual(pose.lookAt, { x: 0, y: 1.4, z: 0 });
  assert.equal(pose.fovDeg, 58);
  assert.equal(pose.near, 0.1);
  assert.equal(pose.far, 220);
  assert.equal(pose.effectiveDistance, 6.5);
  assert.equal(pose.clipped, false);
  assert.equal(pose.stillClipped, false);
  assert.equal(pose.applied, false);
  assert.equal(pose.verified, false);
  assertDeepFrozen(pose);
});

test('planCameraPose forward convention at yaw=90 and offset target', () => {
  // forward = (sin90, 0, cos90) = (1, 0, 0) -> camera = target - forward*distance.
  const pose = planCameraPose({
    modeId: 'quarter',
    target: { x: 10, y: 3, z: -4 },
    yawDeg: 90,
  });
  closeTo(pose.position.x, 10 - 14);
  closeTo(pose.position.y, 3 + 11);
  closeTo(pose.position.z, -4);
  assert.deepEqual(pose.lookAt, { x: 10, y: 4, z: -4 });
});

test('planCameraPose normalizes yawDeg into [0, 360)', () => {
  const target = { x: 1, y: 2, z: 3 };
  const wrapped = planCameraPose({ modeId: 'quarter', target, yawDeg: 370 });
  const plain = planCameraPose({ modeId: 'quarter', target, yawDeg: 10 });
  assert.equal(wrapped.yawDeg, 10);
  assert.deepEqual(wrapped.position, plain.position);

  assert.equal(planCameraPose({ modeId: 'quarter', target, yawDeg: -90 }).yawDeg, 270);
  assert.equal(planCameraPose({ modeId: 'quarter', target, yawDeg: 360 }).yawDeg, 0);
  assert.equal(planCameraPose({ modeId: 'quarter', target, yawDeg: -360 }).yawDeg, 0);
  assert.equal(planCameraPose({ modeId: 'quarter', target, yawDeg: 720.5 }).yawDeg, 0.5);
});

test('planCameraPose collision pull-in respects radius and min floor', () => {
  const target = { x: 0, y: 0, z: 0 };

  // 장애물 3 < distance 6.5 -> max(1.6, 3 - 0.35) = 2.65
  const pulled = planCameraPose({
    modeId: 'third_person_back',
    target,
    yawDeg: 0,
    obstructionDistance: 3,
  });
  closeTo(pulled.effectiveDistance, 2.65);
  assert.equal(pulled.clipped, true);
  assert.equal(pulled.stillClipped, false);
  closeTo(pulled.position.z, -2.65);

  // 장애물 1 < minDistance 1.6 -> 하한 1.6, 여전히 장애물 너머.
  const floored = planCameraPose({
    modeId: 'third_person_back',
    target,
    yawDeg: 0,
    obstructionDistance: 1,
  });
  assert.equal(floored.effectiveDistance, 1.6);
  assert.equal(floored.clipped, true);
  assert.equal(floored.stillClipped, true);

  // 장애물 0 도 하한에서 멈추고 stillClipped.
  const zero = planCameraPose({
    modeId: 'third_person_back',
    target,
    yawDeg: 0,
    obstructionDistance: 0,
  });
  assert.equal(zero.effectiveDistance, 1.6);
  assert.equal(zero.stillClipped, true);

  // minDistance 와 같은 장애물: 중심은 하한과 같지만 구 반경(0.35)이
  // 닿으므로 반경 기준 stillClipped=true 다.
  const atMin = planCameraPose({
    modeId: 'third_person_back',
    target,
    yawDeg: 0,
    obstructionDistance: 1.6,
  });
  assert.equal(atMin.effectiveDistance, 1.6);
  assert.equal(atMin.clipped, true);
  assert.equal(atMin.stillClipped, true);

  // distance 와 같아도 구가 닿으면(6.5 < 6.5+0.35) 반경만큼 당긴다.
  const atDistance = planCameraPose({
    modeId: 'third_person_back',
    target,
    yawDeg: 0,
    obstructionDistance: 6.5,
  });
  closeTo(atDistance.effectiveDistance, 6.15);
  assert.equal(atDistance.clipped, true);
  assert.equal(atDistance.stillClipped, false);

  // distance+radius 이상이면 당기지 않는다.
  for (const obstructionDistance of [6.85, 7, 1000]) {
    const clear = planCameraPose({
      modeId: 'third_person_back',
      target,
      yawDeg: 0,
      obstructionDistance,
    });
    assert.equal(clear.effectiveDistance, 6.5);
    assert.equal(clear.clipped, false);
    assert.equal(clear.stillClipped, false);
  }
});

test('planCameraPose rejects bad coordinates, yaw and obstruction', () => {
  const target = { x: 0, y: 0, z: 0 };
  for (const badTarget of [
    { x: NaN, y: 0, z: 0 },
    { x: 0, y: Infinity, z: 0 },
    { x: 0, y: 0, z: -Infinity },
    { x: 100001, y: 0, z: 0 },
    { x: 0, y: -100001, z: 0 },
    { x: '0', y: 0, z: 0 },
    { x: 0, y: 0 },
    { x: 0, y: 0, z: 0, w: 0 },
    null,
    [0, 0, 0],
  ]) {
    assertFail(planCameraPose({ modeId: 'quarter', target: badTarget, yawDeg: 0 }));
  }
  // 경계값 ±100000 은 허용한다.
  assert.equal(
    planCameraPose({
      modeId: 'quarter',
      target: { x: 100000, y: -100000, z: 100000 },
      yawDeg: 0,
    }).ok,
    true,
  );

  for (const yawDeg of [NaN, Infinity, -Infinity, '90', null, true]) {
    assertFail(planCameraPose({ modeId: 'quarter', target, yawDeg }));
  }
  for (const obstructionDistance of [-1, 1001, NaN, Infinity, '3', null, undefined]) {
    assertFail(
      planCameraPose({ modeId: 'quarter', target, yawDeg: 0, obstructionDistance }),
    );
  }
  assertFail(planCameraPose({ modeId: 'nope', target, yawDeg: 0 }));
  assertFail(planCameraPose({ modeId: 'quarter', target, yawDeg: 0, extra: 1 }));
  assertFail(planCameraPose({ modeId: 'quarter', yawDeg: 0 }));
  assertFail(planCameraPose(null));
});

test('planCameraPose rejects getters and does not mutate input', () => {
  let getterCalls = 0;
  const target = { y: 0, z: 0 };
  Object.defineProperty(target, 'x', {
    enumerable: true,
    get() {
      getterCalls += 1;
      return 0;
    },
  });
  assertFail(planCameraPose({ modeId: 'quarter', target, yawDeg: 0 }));
  assert.equal(getterCalls, 0);

  const input = {
    modeId: 'wide_overview',
    target: { x: 5, y: 6, z: 7 },
    yawDeg: 45,
    obstructionDistance: 10,
  };
  const before = JSON.stringify(input);
  const pose = planCameraPose(input);
  assert.equal(pose.ok, true);
  // wide: max(8, 10 - 0.7) = 9.3
  closeTo(pose.effectiveDistance, 9.3);
  assert.equal(pose.clipped, true);
  assert.equal(JSON.stringify(input), before);
  assert.equal(Object.isFrozen(input), false);
  assert.equal(Object.isFrozen(input.target), false);
  assertDeepFrozen(pose);
  assert.throws(() => {
    pose.position.x = 999;
  }, TypeError);
});

test('validatePresetCatalog passes with no errors', () => {
  const result = validatePresetCatalog();
  assert.deepEqual(result, { ok: true, errors: [] });
  assertDeepFrozen(result);
  assert.equal(validatePresetCatalog('extra').ok, false);
});

test('wide obstruction 8.1: 반경 기준 stillClipped=true', () => {
  // minDistance 8, radius 0.7: 중심 8 < 8.1 이어도 구가 8.7 까지 닿는다.
  const pose = planCameraPose({
    modeId: 'wide_overview',
    target: { x: 0, y: 0, z: 0 },
    yawDeg: 0,
    obstructionDistance: 8.1,
  });
  assert.equal(pose.effectiveDistance, 8);
  assert.equal(pose.clipped, true);
  assert.equal(pose.stillClipped, true);
  assert.equal(pose.relocationRequired, true);
  assert.equal(pose.applied, false);
  assert.equal(pose.verified, false);
  closeTo(pose.safeAlternative.suggestedEffectiveDistance, 7.4);
  assert.equal(pose.safeAlternative.belowMinDistance, true);
  assert.equal(pose.safeAlternative.requiresHostRelocation, true);
  assertDeepFrozen(pose);
});

test('wide obstruction 4.1: 안전 대체 거리 3.4 와 재배치 표시', () => {
  const pose = planCameraPose({
    modeId: 'wide_overview',
    target: { x: 0, y: 0, z: 0 },
    yawDeg: 0,
    obstructionDistance: 4.1,
  });
  assert.equal(pose.effectiveDistance, 8); // minDistance 하한
  assert.equal(pose.stillClipped, true);
  assert.equal(pose.relocationRequired, true);
  closeTo(pose.safeAlternative.suggestedEffectiveDistance, 3.4); // 4.1-0.7
  assert.equal(pose.safeAlternative.belowMinDistance, true);
  assert.equal(pose.safeAlternative.minDistance, 8);
  closeTo(pose.safeAlternative.position.z, -3.4);
  assert.equal(pose.safeAlternative.requiresHostRaycast, true);

  // 닿지 않으면 대체안 없음.
  const clear = planCameraPose({
    modeId: 'wide_overview',
    target: { x: 0, y: 0, z: 0 },
    yawDeg: 0,
    obstructionDistance: 30,
  });
  assert.equal(clear.stillClipped, false);
  assert.equal(clear.relocationRequired, false);
  assert.equal(clear.safeAlternative, null);
});

test('preset pitch 는 pose 파생값 39.2/35.5/7.0 과 정합', () => {
  assert.equal(PITCH_BASIS, 'pose-derived');
  const expected = { third_person_back: 7.0, quarter: 35.5, wide_overview: 39.2 };
  for (const modeId of CAMERA_MODE_ORDER) {
    const { preset, pitchBasis, derivedPitchDeg } = getCameraPreset(modeId);
    assert.equal(preset.pitchDeg, expected[modeId], modeId);
    assert.equal(pitchBasis, 'pose-derived');
    closeTo(derivedPitchDeg, expected[modeId], 0.06);
    const derived = derivePitchDeg({
      distance: preset.distance,
      height: preset.height,
      lookAtHeight: preset.lookAtHeight,
    });
    assert.equal(derived.pitchDegRounded, expected[modeId], modeId);
    assert.equal(derived.applied, false);
    assert.equal(derived.verified, false);

    // 실제 pose pitch 도 preset 과 정합한다.
    const pose = planCameraPose({
      modeId, target: { x: 0, y: 0, z: 0 }, yawDeg: 30,
    });
    closeTo(pose.pitchDeg, expected[modeId], 0.06);
    assert.equal(pose.presetPitchDeg, expected[modeId]);
    const verified = verifyCameraPosePitch({
      position: pose.position,
      lookAt: pose.lookAt,
      expectedPitchDeg: preset.pitchDeg,
    });
    assert.equal(verified.pitchMatches, true, modeId);
    assert.equal(verified.verified, false);
  }
  // 옛 기술값 55도는 pose 와 불일치로 판정된다.
  const wide = planCameraPose({
    modeId: 'wide_overview', target: { x: 0, y: 0, z: 0 }, yawDeg: 0,
  });
  assert.equal(verifyCameraPosePitch({
    position: wide.position, lookAt: wide.lookAt, expectedPitchDeg: 55,
  }).pitchMatches, false);
  assert.deepEqual(validatePresetCatalog(), { ok: true, errors: [] });
  assertFail(derivePitchDeg({ distance: 0, height: 1, lookAtHeight: 0 }));
  assertFail(verifyCameraPosePitch({
    position: { x: 0, y: 1, z: 0 }, lookAt: { x: 0, y: 0, z: 0 },
    expectedPitchDeg: 10,
  }));
});

test('보간 preset: pitch 파생 + sphere-sweep 입력 형태', () => {
  const mid = interpolateCameraPresets({
    fromMode: 'quarter', toMode: 'wide_overview', t: 0.5,
  });
  assert.equal(mid.ok, true);
  // 보간 기하(distance20,height16.5,lookAt0.9)에서 파생한 pitch.
  const derived = derivePitchDeg({
    distance: mid.preset.distance,
    height: mid.preset.height,
    lookAtHeight: mid.preset.lookAtHeight,
  });
  assert.equal(mid.preset.pitchDeg, derived.pitchDegRounded);
  assert.equal(mid.sweepTemplate.kind, 'sphere-sweep');
  closeTo(mid.sweepTemplate.sphereRadius, 0.6);
  closeTo(mid.sweepTemplate.minDistance, 6);
  closeTo(mid.sweepTemplate.maxDistance, Math.hypot(20, 15.6));
  assert.equal(mid.sweepTemplate.requiresTargetAndYaw, true);
  assert.equal(mid.applied, false);
  assert.equal(mid.verified, false);

  // target/yaw 결합 시 호스트 raycast 입력으로 완성된다.
  const sweep = planCameraSweep({
    fromMode: 'quarter',
    toMode: 'wide_overview',
    t: 0.5,
    target: { x: 1, y: 2, z: 3 },
    yawDeg: 0,
  });
  assert.equal(sweep.ok, true);
  assert.deepEqual(sweep.preset, mid.preset);
  assert.equal(sweep.sweep.kind, 'sphere-sweep');
  assert.deepEqual(sweep.sweep.origin, sweep.lookAt);
  assert.deepEqual(sweep.sweep.end, sweep.position);
  closeTo(sweep.sweep.sphereRadius, 0.6);
  const directionLength = Math.hypot(
    sweep.sweep.direction.x, sweep.sweep.direction.y, sweep.sweep.direction.z,
  );
  closeTo(directionLength, 1);
  closeTo(sweep.sweep.maxDistance, Math.hypot(20, 15.6));
  assert.equal(sweep.applied, false);
  assert.equal(sweep.verified, false);
  assertDeepFrozen(sweep);
  assertFail(planCameraSweep({
    fromMode: 'quarter', toMode: 'wide_overview', t: 2,
    target: { x: 0, y: 0, z: 0 }, yawDeg: 0,
  }));
});
