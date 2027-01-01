// act1_foot_ik_terrain_v49.js — III2 (배정 PR #1 댓글 7909131189)
// 아르덴 성 계단·언덕·카타콤 경사로 높이 샘플러 + FootIK 발맞춤 구간 테이블.
// 순수 ES module: DOM 없음, Math.random 없음, 외부 상태 없음. 입력은 descriptor
// 스냅샷으로만 읽는다 — accessor(getter)는 실행하지 않고 fail-closed로 거부한다.
//
// 좌표계(가설): s = 경로를 따라 잰 거리(m), height = 월드 높이(m).
// 구간 소유권: [startS, endS), 마지막 구간만 endS 포함. 구간은 빈틈/겹침 없이
// 연속(contiguous)이고 경계 높이가 이어져야 한다. 역방향 구간(endS<=startS) 거부.
// 계단 규격: tread i(0-based) 윗면 높이 = startHeight + i*부호있는단높이,
// 구간 끝(endS)은 착지면(landing) 높이 = endHeight. 길이 = 단수*단깊이,
// 총상승 = 단수*단높이(부호 포함)여야 한다.

export const VERIFICATION_LEVELS = Object.freeze({
  moduleQa: 'module-qa', // 이 파일 + Node QA로 검증됨
  mainIntegration: 'not-verified', // 본편(index/dungeon3d/town) 통합 미검증
  realIkSolver: 'not-verified', // 실제 IK 솔버/애니메이션 적용 미검증
  realDevice: 'not-verified', // 실기기(iPhone Safari 등) 미검증
});

// 숫자 가설: 실제 레벨 지오메트리가 아닌 설계 가설값. 통합 시 실측으로 교체해야 한다.
export const NUMERIC_HYPOTHESES = Object.freeze([
  Object.freeze({ id: 'castle_stair_riser_m', value: 0.17, note: '아르덴 성 계단 단높이 가설' }),
  Object.freeze({ id: 'castle_stair_tread_m', value: 0.3, note: '아르덴 성 계단 단깊이 가설' }),
  Object.freeze({ id: 'hill_grade', value: 0.2, note: '언덕 경사 기울기(rise/run) 가설' }),
  Object.freeze({ id: 'catacomb_ramp_grade', value: -0.3, note: '카타콤 경사로 기울기 가설' }),
  Object.freeze({ id: 'max_step_height_m', value: 0.45, note: 'FootIK 허용 최대 단차 기본값 가설' }),
  Object.freeze({ id: 'max_slope_align_deg', value: 25, note: '발 경사 정렬 각도 클램프 기본값 가설' }),
  Object.freeze({ id: 'max_knee_bend_deg', value: 80, note: '무릎 굽힘 한계 기본값 가설' }),
]);

export const LIMITS = Object.freeze({
  maxSegments: 64,
  coordinateAbsMax: 10000,
  heightAbsMax: 1000,
  segmentLengthMin: 0.1,
  segmentLengthMax: 1000,
  stepHeightMin: 0.05,
  stepHeightMax: 0.5,
  stepDepthMin: 0.15,
  stepDepthMax: 1.0,
  slopeGradeAbsMax: 0.8, // 언덕
  rampGradeAbsMax: 0.6, // 경사로(계단 대체 통로라 더 완만하게 제한)
  continuityEpsilon: 1e-9,
  stairConsistencyEpsilon: 1e-6,
});

const KINDS = new Set(['flat', 'stairs', 'slope', 'ramp']);
const RESERVED_IDS = new Set([
  '__proto__', 'constructor', 'prototype', 'toString', 'valueOf',
  'hasOwnProperty', 'isPrototypeOf', 'propertyIsEnumerable', '__defineGetter__',
  '__defineSetter__', '__lookupGetter__', '__lookupSetter__',
]);
const ID_RE = /^[a-z][a-z0-9_]{2,63}$/;
// 한글 이름만 허용: 숫자 이름·영어 이름 거부. 한글 음절 + 단일 공백.
const NAME_RE = /^[가-힣]+(?: [가-힣]+)*$/;

function fail(code, message) {
  const err = new TypeError(`${code}: ${message}`);
  err.code = code;
  throw err;
}
function rangeFail(code, message) {
  const err = new RangeError(`${code}: ${message}`);
  err.code = code;
  throw err;
}

// --- descriptor 스냅샷 (fail-closed, getter 미실행) ---
function snapshotRecord(input, label, allowedKeys, requiredKeys) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    fail('NOT_PLAIN_OBJECT', `${label} must be a plain object`);
  }
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) {
    fail('NOT_PLAIN_OBJECT', `${label} prototype must be Object.prototype or null`);
  }
  const descriptors = Object.getOwnPropertyDescriptors(input);
  const out = Object.create(null);
  for (const key of Reflect.ownKeys(descriptors)) {
    if (typeof key !== 'string') fail('SYMBOL_KEY', `${label} symbol keys rejected`);
    if (!allowedKeys.has(key)) fail('UNKNOWN_KEY', `${label} unknown key "${key}"`);
    const desc = descriptors[key];
    if (!('value' in desc)) fail('ACCESSOR_REJECTED', `${label}.${key} accessor rejected without invoking getter`);
    if (!desc.enumerable) fail('NON_ENUMERABLE', `${label}.${key} must be enumerable`);
    out[key] = desc.value;
  }
  for (const key of requiredKeys) {
    if (!(key in out)) fail('MISSING_KEY', `${label}.${key} is required`);
  }
  return out;
}

function snapshotArray(input, label, maxLength) {
  if (!Array.isArray(input)) fail('NOT_ARRAY', `${label} must be an array`);
  if (input.length < 1 || input.length > maxLength) {
    rangeFail('ARRAY_LENGTH', `${label} length must be 1..${maxLength}`);
  }
  const descriptors = Object.getOwnPropertyDescriptors(input);
  for (const key of Reflect.ownKeys(descriptors)) {
    if (key === 'length') continue;
    if (typeof key !== 'string' || !/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= input.length) {
      fail('UNKNOWN_KEY', `${label} extra key "${String(key)}" rejected`);
    }
  }
  const out = new Array(input.length);
  for (let i = 0; i < input.length; i += 1) {
    const desc = descriptors[String(i)];
    if (!desc) fail('SPARSE_ARRAY', `${label}[${i}] missing (sparse array rejected)`);
    if (!('value' in desc)) fail('ACCESSOR_REJECTED', `${label}[${i}] accessor rejected without invoking getter`);
    if (!desc.enumerable) fail('NON_ENUMERABLE', `${label}[${i}] must be enumerable`);
    out[i] = desc.value;
  }
  return out;
}

function finiteNumber(value, label, absMax) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail('NOT_FINITE_NUMBER', `${label} must be a finite number`);
  }
  if (Math.abs(value) > absMax) rangeFail('NUMBER_TOO_LARGE', `${label} exceeds ±${absMax}`);
  return value === 0 ? 0 : value; // -0 정규화
}
function boundedNumber(value, label, min, max) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail('NOT_FINITE_NUMBER', `${label} must be a finite number`);
  }
  const v = value === 0 ? 0 : value;
  if (v < min || v > max) rangeFail('NUMBER_OUT_OF_RANGE', `${label} must be ${min}..${max}`);
  return v;
}

const SEGMENT_BASE_KEYS = new Set(['id', 'name', 'kind', 'startS', 'endS', 'startHeight', 'endHeight']);
const SEGMENT_STAIR_KEYS = new Set([...SEGMENT_BASE_KEYS, 'stepHeight', 'stepDepth']);

function validateSegment(raw, index) {
  const label = `segments[${index}]`;
  // kind를 먼저 알아야 허용 키 집합이 정해지므로, 1차로 계단 키까지 허용해 스냅샷한 뒤 좁힌다.
  const rec = snapshotRecord(raw, label, SEGMENT_STAIR_KEYS, [...SEGMENT_BASE_KEYS]);
  const { id, name, kind } = rec;
  if (typeof id !== 'string' || !ID_RE.test(id) || RESERVED_IDS.has(id)) {
    fail('INVALID_ID', `${label}.id must be snake_case and not a reserved/prototype key`);
  }
  if (typeof name !== 'string' || name.length < 2 || name.length > 40 || !NAME_RE.test(name)) {
    fail('INVALID_NAME', `${label}.name must be a Korean (Hangul) name; numeric/English names rejected`);
  }
  if (typeof kind !== 'string' || !KINDS.has(kind)) {
    fail('INVALID_KIND', `${label}.kind must be flat|stairs|slope|ramp`);
  }
  const startS = finiteNumber(rec.startS, `${label}.startS`, LIMITS.coordinateAbsMax);
  const endS = finiteNumber(rec.endS, `${label}.endS`, LIMITS.coordinateAbsMax);
  const startHeight = finiteNumber(rec.startHeight, `${label}.startHeight`, LIMITS.heightAbsMax);
  const endHeight = finiteNumber(rec.endHeight, `${label}.endHeight`, LIMITS.heightAbsMax);
  if (!(endS > startS)) rangeFail('REVERSE_SEGMENT', `${label} endS must be > startS (reverse/zero-length rejected)`);
  const length = endS - startS;
  if (length < LIMITS.segmentLengthMin || length > LIMITS.segmentLengthMax) {
    rangeFail('SEGMENT_LENGTH', `${label} length must be ${LIMITS.segmentLengthMin}..${LIMITS.segmentLengthMax}`);
  }
  const rise = endHeight - startHeight;
  const base = { id, name, kind, startS, endS, startHeight, endHeight, length, rise };

  if (kind === 'stairs') {
    if (!('stepHeight' in rec) || !('stepDepth' in rec)) {
      fail('MISSING_KEY', `${label} stairs requires stepHeight and stepDepth`);
    }
    const stepHeight = boundedNumber(rec.stepHeight, `${label}.stepHeight`, LIMITS.stepHeightMin, LIMITS.stepHeightMax);
    const stepDepth = boundedNumber(rec.stepDepth, `${label}.stepDepth`, LIMITS.stepDepthMin, LIMITS.stepDepthMax);
    if (rise === 0) rangeFail('STAIR_FLAT', `${label} stairs rise must be non-zero`);
    const steps = Math.round(Math.abs(rise) / stepHeight);
    if (steps < 1
      || Math.abs(steps * stepHeight - Math.abs(rise)) > LIMITS.stairConsistencyEpsilon
      || Math.abs(steps * stepDepth - length) > LIMITS.stairConsistencyEpsilon) {
      rangeFail('STAIR_INCONSISTENT', `${label} length/rise must equal steps*stepDepth / steps*stepHeight`);
    }
    return Object.freeze({ ...base, stepHeight, stepDepth, steps, signedStepHeight: Math.sign(rise) * stepHeight });
  }
  if ('stepHeight' in rec || 'stepDepth' in rec) {
    fail('UNKNOWN_KEY', `${label} stepHeight/stepDepth only allowed for stairs`);
  }
  if (kind === 'flat' && rise !== 0) rangeFail('FLAT_RISE', `${label} flat segment must have zero rise`);
  if (kind !== 'flat' && rise === 0) rangeFail('ZERO_RISE', `${label} ${kind} segment must have non-zero rise`);
  const grade = rise / length;
  const gradeMax = kind === 'ramp' ? LIMITS.rampGradeAbsMax : LIMITS.slopeGradeAbsMax;
  if (kind !== 'flat' && Math.abs(grade) > gradeMax) {
    rangeFail('GRADE_TOO_STEEP', `${label} |grade| ${Math.abs(grade)} exceeds ${gradeMax}`);
  }
  return Object.freeze({ ...base, grade });
}

/**
 * 지형 구간 테이블 검증 + 동결 스냅샷 반환. 중복 id/이름, 누락(간격),
 * 겹침, 높이 불연속, 역방향, 프로토타입 키, 거대/비유한 수치는 전부 거부.
 */
export function validateTerrainSegments(input) {
  const rawList = snapshotArray(input, 'segments', LIMITS.maxSegments);
  const segments = rawList.map((raw, i) => validateSegment(raw, i));
  const seenIds = new Set();
  const seenNames = new Set();
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (seenIds.has(seg.id)) fail('DUPLICATE_ID', `duplicate segment id "${seg.id}"`);
    if (seenNames.has(seg.name)) fail('DUPLICATE_NAME', `duplicate segment name "${seg.name}"`);
    seenIds.add(seg.id);
    seenNames.add(seg.name);
    if (i > 0) {
      const prev = segments[i - 1];
      if (seg.startS < prev.endS - LIMITS.continuityEpsilon) {
        rangeFail('SEGMENT_OVERLAP', `segments[${i}] overlaps previous segment`);
      }
      if (seg.startS > prev.endS + LIMITS.continuityEpsilon) {
        rangeFail('SEGMENT_GAP', `gap before segments[${i}] (missing segment rejected)`);
      }
      if (Math.abs(seg.startHeight - prev.endHeight) > LIMITS.continuityEpsilon) {
        rangeFail('HEIGHT_DISCONTINUITY', `height discontinuity before segments[${i}]`);
      }
    }
  }
  return Object.freeze(segments);
}

// 기본 구간 테이블(숫자 가설). s: 0..42m, 높이 연속.
export const TERRAIN_SEGMENTS = validateTerrainSegments([
  { id: 'arden_castle_stairs', name: '아르덴 성 계단', kind: 'stairs', startS: 0, endS: 6, startHeight: 0, endHeight: 3.4, stepHeight: 0.17, stepDepth: 0.3 },
  { id: 'arden_hill_slope', name: '아르덴 언덕 경사', kind: 'slope', startS: 6, endS: 18, startHeight: 3.4, endHeight: 5.8 },
  { id: 'castle_gate_flat', name: '성문 앞 평지', kind: 'flat', startS: 18, endS: 22, startHeight: 5.8, endHeight: 5.8 },
  { id: 'catacomb_ramp', name: '카타콤 경사로', kind: 'ramp', startS: 22, endS: 34, startHeight: 5.8, endHeight: 2.2 },
  { id: 'catacomb_stairs', name: '카타콤 계단', kind: 'stairs', startS: 34, endS: 37, startHeight: 2.2, endHeight: 0.4, stepHeight: 0.18, stepDepth: 0.3 },
  { id: 'catacomb_floor', name: '카타콤 바닥', kind: 'flat', startS: 37, endS: 42, startHeight: 0.4, endHeight: 0.4 },
]);

function resolveSegments(segments) {
  return segments === undefined ? TERRAIN_SEGMENTS : validateTerrainSegments(segments);
}

/**
 * 높이 샘플링 상세. 범위 밖은 외삽/클램프하지 않고 fail-closed로 던진다.
 * 계단은 tread 윗면으로 스냅(floor), 경사/경사로/평지는 선형 보간.
 */
export function sampleTerrain(s, segments) {
  const segs = resolveSegments(segments);
  const pos = finiteNumber(s, 's', LIMITS.coordinateAbsMax);
  const first = segs[0];
  const last = segs[segs.length - 1];
  if (pos < first.startS || pos > last.endS) {
    rangeFail('OUT_OF_RANGE', `s=${pos} outside terrain range ${first.startS}..${last.endS} (no extrapolation)`);
  }
  let seg = last;
  for (const candidate of segs) {
    if (pos < candidate.endS) { seg = candidate; break; }
  }
  const local = pos - seg.startS;
  const t = local / seg.length;
  let height;
  let stepIndex = null;
  let surfaceAngleDeg;
  if (seg.kind === 'stairs') {
    if (pos === seg.endS) {
      stepIndex = seg.steps; // 착지면
      height = seg.endHeight;
    } else {
      stepIndex = Math.min(seg.steps - 1, Math.floor((local + 1e-9) / seg.stepDepth)); // 경계 부동소수 보정
      height = seg.startHeight + stepIndex * seg.signedStepHeight;
    }
    surfaceAngleDeg = 0; // tread 윗면은 평평 — 발 정렬은 0도
  } else {
    height = seg.startHeight + seg.rise * t;
    surfaceAngleDeg = Math.atan(seg.grade) * 180 / Math.PI;
  }
  return Object.freeze({
    segmentId: seg.id,
    segmentName: seg.name,
    kind: seg.kind,
    s: pos,
    height,
    normalized: t,
    stepIndex,
    surfaceAngleDeg,
    routeGrade: seg.rise / seg.length,
  });
}

export function sampleHeight(s, segments) {
  return sampleTerrain(s, segments).height;
}

const PLAN_KEYS = new Set([
  'leftS', 'rightS', 'segments',
  'legLength', 'nominalPelvisHeight', 'maxPelvisDrop',
  'maxStepHeight', 'maxKneeBendDeg', 'maxSlopeAlignDeg', 'maxFootSpread',
]);

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * FootIK 발맞춤 계획(순수 함수). 좌/우 발 목표 높이, 골반 오프셋,
 * 무릎 굽힘(등길이 2분절 근사: bend = 2*acos(수직거리/다리길이)),
 * 경사 정렬 각도 클램프를 계산한다.
 * 최대 단차/무릎 한계/다리 도달/발 간격 초과 시 클램프로 숨기지 않고
 * { ok:false, reason, ... } 로 fail-closed 반환한다(목표값 null).
 */
export function planFootIk(input) {
  const rec = snapshotRecord(input, 'plan', PLAN_KEYS, ['leftS', 'rightS']);
  const segments = rec.segments === undefined ? undefined : rec.segments;
  const legLength = rec.legLength === undefined ? 1.1 : boundedNumber(rec.legLength, 'plan.legLength', 0.3, 2.5);
  const nominalPelvisHeight = rec.nominalPelvisHeight === undefined
    ? 0.95 : boundedNumber(rec.nominalPelvisHeight, 'plan.nominalPelvisHeight', 0.2, 2.4);
  const maxPelvisDrop = rec.maxPelvisDrop === undefined
    ? 0.25 : boundedNumber(rec.maxPelvisDrop, 'plan.maxPelvisDrop', 0, 0.6);
  const maxStepHeight = rec.maxStepHeight === undefined
    ? 0.45 : boundedNumber(rec.maxStepHeight, 'plan.maxStepHeight', 0.05, 1.0);
  const maxKneeBendDeg = rec.maxKneeBendDeg === undefined
    ? 80 : boundedNumber(rec.maxKneeBendDeg, 'plan.maxKneeBendDeg', 1, 150);
  const maxSlopeAlignDeg = rec.maxSlopeAlignDeg === undefined
    ? 25 : boundedNumber(rec.maxSlopeAlignDeg, 'plan.maxSlopeAlignDeg', 0, 60);
  const maxFootSpread = rec.maxFootSpread === undefined
    ? 1.2 : boundedNumber(rec.maxFootSpread, 'plan.maxFootSpread', 0.1, 3.0);
  if (nominalPelvisHeight > legLength) {
    rangeFail('PELVIS_ABOVE_LEG', 'plan.nominalPelvisHeight must be <= legLength');
  }

  const left = sampleTerrain(rec.leftS, segments);
  const right = sampleTerrain(rec.rightS, segments);
  const heightDelta = left.height - right.height;
  const footSpread = Math.abs(left.s - right.s);

  const footPlan = (sample) => {
    const pitchDeg = clamp(sample.surfaceAngleDeg, -maxSlopeAlignDeg, maxSlopeAlignDeg);
    return Object.freeze({
      s: sample.s,
      segmentId: sample.segmentId,
      kind: sample.kind,
      targetHeight: sample.height,
      surfaceAngleDeg: sample.surfaceAngleDeg,
      footPitchDeg: pitchDeg,
      pitchClamped: pitchDeg !== sample.surfaceAngleDeg,
    });
  };
  const measured = Object.freeze({
    heightDelta,
    absHeightDelta: Math.abs(heightDelta),
    footSpread,
    maxStepHeight,
    maxKneeBendDeg,
    maxSlopeAlignDeg,
  });
  const reject = (reason) => Object.freeze({
    ok: false, reason, left: footPlan(left), right: footPlan(right),
    pelvisTargetY: null, pelvisOffsetY: null, kneeBendDeg: null, measured,
  });

  if (footSpread > maxFootSpread) return reject('MAX_FOOT_SPREAD_EXCEEDED');
  if (Math.abs(heightDelta) > maxStepHeight) return reject('MAX_STEP_HEIGHT_EXCEEDED');

  const higherFootY = Math.max(left.height, right.height);
  // 골반은 단차의 절반만큼 낮춰 양다리 굽힘을 나눈다(상한 클램프 명시).
  const pelvisDrop = Math.min(Math.abs(heightDelta) / 2, maxPelvisDrop);
  const pelvisTargetY = higherFootY + nominalPelvisHeight - pelvisDrop;
  const pelvisOffsetY = pelvisDrop === 0 ? 0 : -pelvisDrop; // 높은 발 기준 명목 골반 높이 대비 오프셋

  const kneeFor = (footY) => {
    const vertical = pelvisTargetY - footY;
    if (vertical > legLength) return null; // 다리 도달 불가
    if (vertical < 0) return null;
    return 2 * Math.acos(clamp(vertical / legLength, -1, 1)) * 180 / Math.PI;
  };
  const leftKnee = kneeFor(left.height);
  const rightKnee = kneeFor(right.height);
  if (leftKnee === null || rightKnee === null) return reject('LEG_REACH_EXCEEDED');
  if (leftKnee > maxKneeBendDeg || rightKnee > maxKneeBendDeg) return reject('KNEE_BEND_LIMIT_EXCEEDED');

  return Object.freeze({
    ok: true,
    reason: null,
    left: footPlan(left),
    right: footPlan(right),
    pelvisTargetY,
    pelvisOffsetY,
    pelvisDropClamped: Math.abs(heightDelta) / 2 > maxPelvisDrop,
    kneeBendDeg: Object.freeze({ left: leftKnee, right: rightKnee }),
    measured,
  });
}
