// act1_cinematic_cues_v49.js — Act I 보스 시네마틱 큐 타임라인 (MUSE, 블록 III9)
// 배정: PR #1 댓글 7909131189.
//
// 범위: 보스 등장/페이즈 전환/격노/처치 시네마틱의 레터박스·슬로우모션·
// 카메라 셰이크 타임라인 데이터와 순수 함수(validate/get/list, 시간 t 샘플링
// 보간, 큐 재생 계획)만 제공한다. DOM/Math.random/타이머/렌더러 없음.
// 실제 재생·본편 통합·실기기 확인은 이 모듈의 검증 범위가 아니다.
//
// 핵심 경계:
//  1. 처치 큐(boss_defeat)는 정본 기록 'boss_defeat:blood_lord'가 이미 있을
//     때만 재생 계획을 만든다. 이 모듈은 기록을 만들지 않으며 계획의
//     grantsRecord는 항상 null이다. 별칭 기록 'boss_defeat:azgorath'는
//     정본을 대신하지 못한다(단일 정본 매핑 원칙).
//  2. 격노(enrage)는 처치의 전제가 아니다. 격노를 보지 않고 처치해도
//     처치 큐 계획은 성립한다(enrageSeen은 정보용일 뿐 게이트가 아님).
//  3. reducedMotion이면 셰이크 강도를 1/4로, 슬로우모션의 감속 폭을 1/4로
//     줄인다(배율은 1에 가까워진다). 레터박스는 움직임이 아니므로 유지한다.
//  4. 모든 외부 입력은 descriptor 스냅샷으로 fail-closed 검증한다. getter는
//     실행하지 않고, sparse 배열/중복/누락/구간 역전·겹침/프로토타입 키/
//     거대 수치·NaN/숫자·영어 이름은 전부 거부한다.
//
// 숫자 가설 (실제 재생으로 검증되지 않은 설계 가설이다):
//  - letterboxRatio: 상·하단 바 각각의 높이/화면 높이, 0..0.20.
//    등장 피크 0.14, 페이즈 0.10, 격노 0.12, 처치 0.16.
//  - slowMotion: 시간 배율 0.10..1.00 (1=정상 속도).
//    등장 최저 0.35, 페이즈 0.50, 격노 0.60, 처치 0.25.
//  - shakeIntensity: 0..1 정규화 강도. 등장 피크 0.55, 페이즈 0.70,
//    격노 0.90, 처치 0.80. shakeDecayPerSec: 초당 지수 감쇠율 0..5.
//    샘플 셰이크 = 구간 보간값 × exp(-감쇠율 × 구간 경과초).
//  - 지속시간: 등장 3600ms, 페이즈 2400ms, 격노 2800ms, 처치 4200ms.
//    등장/처치는 스킵 가능, 페이즈/격노는 스킵 불가(전환 상태 동기화 보호).

export const ACT1_CINEMATIC_CUES_SCHEMA = 'act1_cinematic_cues_v49';
export const ACT1_CINEMATIC_CUES_VERSION = 49;

export const BOSS_DEFEAT_RECORD = 'boss_defeat:blood_lord';
export const BOSS_DEFEAT_ALIAS_RECORD = 'boss_defeat:azgorath';

// 검증 수준 구분: 이 모듈의 QA는 module_qa까지만 보증한다. 나머지는 미검증.
export const VERIFICATION_LEVELS = Object.freeze({
  module_qa: 'module_qa',
  main_integration: 'main_integration_unverified',
  real_playback: 'real_playback_unverified',
  real_device: 'real_device_unverified',
});
const UNVERIFIED = Object.freeze([
  VERIFICATION_LEVELS.main_integration,
  VERIFICATION_LEVELS.real_playback,
  VERIFICATION_LEVELS.real_device,
]);

export const CINEMATIC_LIMITS = Object.freeze({
  minDurationMs: 500,
  maxDurationMs: 8000,
  minSegmentMs: 100,
  minSegments: 2,
  maxSegments: 8,
  maxLetterboxRatio: 0.2,
  minSlowMotion: 0.1,
  maxSlowMotion: 1,
  maxShakeIntensity: 1,
  maxShakeDecayPerSec: 5,
  maxRecords: 256,
});

export const REDUCED_MOTION_FACTORS = Object.freeze({
  shakeScale: 0.25,
  slowMotionDepthScale: 0.25,
});

function seg(startMs, endMs, letterboxFrom, letterboxTo, slowFrom, slowTo,
  shakeFrom, shakeTo, shakeDecayPerSec) {
  return Object.freeze({
    startMs, endMs, letterboxFrom, letterboxTo, slowFrom, slowTo,
    shakeFrom, shakeTo, shakeDecayPerSec,
  });
}

function cue(id, nameKo, trigger, durationMs, skippable, requiresRecord, segments) {
  return Object.freeze({
    id, nameKo, trigger, durationMs, skippable, requiresRecord,
    segments: Object.freeze(segments),
  });
}

export const CINEMATIC_CUES = Object.freeze([
  cue('boss_entrance', '보스 등장', 'boss_entrance', 3600, true, null, [
    seg(0, 900, 0, 0.14, 1, 0.35, 0, 0.55, 0.6),
    seg(900, 2200, 0.14, 0.14, 0.35, 0.6, 0.55, 0.3, 1.2),
    seg(2200, 3600, 0.14, 0, 0.6, 1, 0.3, 0, 1.8),
  ]),
  cue('phase_transition', '페이즈 전환', 'phase_transition', 2400, false, null, [
    seg(0, 600, 0, 0.1, 1, 0.5, 0.2, 0.7, 0.8),
    seg(600, 1500, 0.1, 0.1, 0.5, 0.75, 0.7, 0.4, 1.4),
    seg(1500, 2400, 0.1, 0, 0.75, 1, 0.4, 0, 2),
  ]),
  cue('enrage', '격노', 'enrage', 2800, false, null, [
    seg(0, 700, 0, 0.12, 1, 0.6, 0.3, 0.9, 0.5),
    seg(700, 1800, 0.12, 0.12, 0.6, 0.85, 0.9, 0.5, 1),
    seg(1800, 2800, 0.12, 0, 0.85, 1, 0.5, 0, 1.6),
  ]),
  cue('boss_defeat', '보스 처치', 'boss_defeat', 4200, true, BOSS_DEFEAT_RECORD, [
    seg(0, 1000, 0, 0.16, 1, 0.25, 0.8, 0.8, 0.7),
    seg(1000, 2600, 0.16, 0.16, 0.25, 0.55, 0.8, 0.25, 1.1),
    seg(2600, 4200, 0.16, 0, 0.55, 1, 0.25, 0, 1.5),
  ]),
]);

const CUE_BY_ID = new Map(CINEMATIC_CUES.map((c) => [c.id, c]));
const EXPECTED = new Map([
  ['boss_entrance', { trigger: 'boss_entrance', skippable: true, requiresRecord: null }],
  ['phase_transition', { trigger: 'phase_transition', skippable: false, requiresRecord: null }],
  ['enrage', { trigger: 'enrage', skippable: false, requiresRecord: null }],
  ['boss_defeat', { trigger: 'boss_defeat', skippable: true, requiresRecord: BOSS_DEFEAT_RECORD }],
]);
const CUE_KEYS = ['id', 'nameKo', 'trigger', 'durationMs', 'skippable', 'requiresRecord', 'segments'];
const SEGMENT_KEYS = ['startMs', 'endMs', 'letterboxFrom', 'letterboxTo',
  'slowFrom', 'slowTo', 'shakeFrom', 'shakeTo', 'shakeDecayPerSec'];
const PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const KOREAN_NAME = /^[가-힣]+( [가-힣]+)*$/;
const RECORD_ID = /^[a-z][a-z0-9_]*:[a-z][a-z0-9_]*$/;

/* ── descriptor 스냅샷 (fail-closed, getter 미실행) ─────────────────────── */

const MAX_DEPTH = 8;
const MAX_NODES = 5000;

function snapshot(value) {
  const state = { nodes: 0, errors: [] };
  const copy = snapshotValue(value, 0, new Set(), state);
  if (state.errors.length > 0) return { ok: false, value: null, errors: state.errors };
  return { ok: true, value: copy, errors: [] };
}

function snapshotValue(value, depth, ancestors, state) {
  state.nodes += 1;
  if (state.nodes > MAX_NODES) { state.errors.push('input_too_large'); return null; }
  if (depth > MAX_DEPTH) { state.errors.push('input_too_deep'); return null; }
  if (value === null || typeof value === 'string' || typeof value === 'boolean'
    || typeof value === 'number') {
    return value;
  }
  if (typeof value !== 'object') { // undefined/function/symbol/bigint
    state.errors.push('unsupported_value_type');
    return null;
  }
  if (ancestors.has(value)) { state.errors.push('cyclic_input'); return null; }
  let keys;
  let isArray;
  try {
    isArray = Array.isArray(value);
    if (!isArray) {
      const proto = Object.getPrototypeOf(value);
      if (proto !== Object.prototype && proto !== null) {
        state.errors.push('non_plain_object');
        return null;
      }
    }
    keys = Reflect.ownKeys(value);
  } catch {
    state.errors.push('input_unreadable');
    return null;
  }
  ancestors.add(value);
  try {
    if (isArray) return snapshotArray(value, keys, depth, ancestors, state);
    return snapshotObject(value, keys, depth, ancestors, state);
  } finally {
    ancestors.delete(value);
  }
}

function readDataDescriptor(obj, key, state) {
  let desc;
  try {
    desc = Object.getOwnPropertyDescriptor(obj, key);
  } catch {
    state.errors.push('input_unreadable');
    return undefined;
  }
  if (!desc || !('value' in desc) || desc.enumerable !== true) {
    // accessor(getter/setter)·비열거 속성은 실행하지 않고 거부한다.
    state.errors.push('accessor_or_hidden_property');
    return undefined;
  }
  return desc.value;
}

function snapshotArray(arr, keys, depth, ancestors, state) {
  let lengthDesc;
  try {
    lengthDesc = Object.getOwnPropertyDescriptor(arr, 'length');
  } catch {
    state.errors.push('input_unreadable');
    return null;
  }
  const length = lengthDesc && 'value' in lengthDesc ? lengthDesc.value : NaN;
  if (!Number.isInteger(length) || length < 0 || length > 10000) {
    state.errors.push('invalid_array_length');
    return null;
  }
  for (const key of keys) {
    if (key === 'length') continue;
    if (typeof key !== 'string' || !/^(0|[1-9][0-9]*)$/.test(key)
      || Number(key) >= length) {
      state.errors.push('array_extra_property');
      return null;
    }
  }
  const out = new Array(length);
  for (let i = 0; i < length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(arr, i)) {
      state.errors.push('sparse_array');
      return null;
    }
    const raw = readDataDescriptor(arr, String(i), state);
    if (state.errors.length > 0) return null;
    out[i] = snapshotValue(raw, depth + 1, ancestors, state);
    if (state.errors.length > 0) return null;
  }
  return out;
}

function snapshotObject(obj, keys, depth, ancestors, state) {
  const out = Object.create(null);
  for (const key of keys) {
    if (typeof key !== 'string') {
      state.errors.push('symbol_key');
      return null;
    }
    const raw = readDataDescriptor(obj, key, state);
    if (state.errors.length > 0) return null;
    out[key] = snapshotValue(raw, depth + 1, ancestors, state);
    if (state.errors.length > 0) return null;
  }
  return out;
}

/* ── 검증 ──────────────────────────────────────────────────────────────── */

function isFiniteIn(value, min, max) {
  return typeof value === 'number' && Number.isFinite(value)
    && value >= min && value <= max;
}

function exactKeys(obj, expected, errors, code) {
  const keys = Object.keys(obj);
  for (const key of keys) {
    if (PROTO_KEYS.has(key)) errors.push(`prototype_key:${key}`);
    else if (!expected.includes(key)) errors.push(`${code}_extra_key:${key}`);
  }
  for (const key of expected) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) {
      errors.push(`${code}_missing_key:${key}`);
    }
  }
}

function validateSegmentList(cueData, errors) {
  const { segments, durationMs, id } = cueData;
  if (!Array.isArray(segments)) { errors.push(`segments_not_array:${id}`); return; }
  if (segments.length < CINEMATIC_LIMITS.minSegments
    || segments.length > CINEMATIC_LIMITS.maxSegments) {
    errors.push(`segment_count_out_of_range:${id}`);
    return;
  }
  let prev = null;
  segments.forEach((s, index) => {
    if (s === null || typeof s !== 'object' || Array.isArray(s)) {
      errors.push(`segment_not_object:${id}:${index}`);
      return;
    }
    exactKeys(s, SEGMENT_KEYS, errors, 'segment');
    if (!Number.isInteger(s.startMs) || !Number.isInteger(s.endMs)) {
      errors.push(`segment_time_not_integer:${id}:${index}`);
      return;
    }
    if (s.endMs <= s.startMs) errors.push(`segment_reversed:${id}:${index}`);
    if (s.endMs - s.startMs < CINEMATIC_LIMITS.minSegmentMs) {
      errors.push(`segment_too_short:${id}:${index}`);
    }
    if (index === 0 && s.startMs !== 0) errors.push(`segment_not_starting_at_zero:${id}`);
    if (prev !== null) {
      if (s.startMs < prev.endMs) errors.push(`segment_overlap:${id}:${index}`);
      else if (s.startMs > prev.endMs) errors.push(`segment_gap:${id}:${index}`);
      for (const [from, to] of [['letterboxFrom', 'letterboxTo'],
        ['slowFrom', 'slowTo'], ['shakeFrom', 'shakeTo']]) {
        if (typeof s[from] === 'number' && typeof prev[to] === 'number'
          && Math.abs(s[from] - prev[to]) > 1e-9) {
          errors.push(`segment_value_discontinuity:${id}:${index}:${from}`);
        }
      }
    }
    if (!isFiniteIn(s.letterboxFrom, 0, CINEMATIC_LIMITS.maxLetterboxRatio)
      || !isFiniteIn(s.letterboxTo, 0, CINEMATIC_LIMITS.maxLetterboxRatio)) {
      errors.push(`letterbox_out_of_range:${id}:${index}`);
    }
    if (!isFiniteIn(s.slowFrom, CINEMATIC_LIMITS.minSlowMotion, CINEMATIC_LIMITS.maxSlowMotion)
      || !isFiniteIn(s.slowTo, CINEMATIC_LIMITS.minSlowMotion, CINEMATIC_LIMITS.maxSlowMotion)) {
      errors.push(`slow_motion_out_of_range:${id}:${index}`);
    }
    if (!isFiniteIn(s.shakeFrom, 0, CINEMATIC_LIMITS.maxShakeIntensity)
      || !isFiniteIn(s.shakeTo, 0, CINEMATIC_LIMITS.maxShakeIntensity)) {
      errors.push(`shake_out_of_range:${id}:${index}`);
    }
    if (!isFiniteIn(s.shakeDecayPerSec, 0, CINEMATIC_LIMITS.maxShakeDecayPerSec)) {
      errors.push(`shake_decay_out_of_range:${id}:${index}`);
    }
    prev = s;
  });
  if (prev !== null && Number.isInteger(durationMs) && prev.endMs !== durationMs) {
    errors.push(`segments_do_not_cover_duration:${id}`);
  }
}

function validateCueSet(cues) {
  const errors = [];
  if (!Array.isArray(cues)) return ['cues_not_array'];
  const seen = new Set();
  for (const c of cues) {
    if (c === null || typeof c !== 'object' || Array.isArray(c)) {
      errors.push('cue_not_object');
      continue;
    }
    exactKeys(c, CUE_KEYS, errors, 'cue');
    if (typeof c.id !== 'string' || !EXPECTED.has(c.id)) {
      errors.push(`unknown_cue_id:${typeof c.id === 'string' ? c.id : typeof c.id}`);
      continue;
    }
    if (seen.has(c.id)) errors.push(`duplicate_cue_id:${c.id}`);
    seen.add(c.id);
    const expected = EXPECTED.get(c.id);
    if (typeof c.nameKo !== 'string' || c.nameKo.length < 2 || c.nameKo.length > 20
      || !KOREAN_NAME.test(c.nameKo)) {
      errors.push(`invalid_korean_name:${c.id}`);
    }
    if (c.trigger !== expected.trigger) errors.push(`trigger_mismatch:${c.id}`);
    if (c.skippable !== expected.skippable) errors.push(`skippable_mismatch:${c.id}`);
    if (c.requiresRecord !== expected.requiresRecord) {
      errors.push(`requires_record_mismatch:${c.id}`);
    }
    if (!Number.isInteger(c.durationMs)
      || c.durationMs < CINEMATIC_LIMITS.minDurationMs
      || c.durationMs > CINEMATIC_LIMITS.maxDurationMs) {
      errors.push(`duration_out_of_range:${c.id}`);
    }
    validateSegmentList(c, errors);
  }
  for (const id of EXPECTED.keys()) {
    if (!seen.has(id)) errors.push(`missing_cue_id:${id}`);
  }
  return errors;
}

// validateCinematicCues() = 내장 데이터 점검. 인자를 주면 그 큐 집합을
// descriptor 스냅샷으로 검증한다(원본은 건드리지 않고 getter도 실행 안 함).
export function validateCinematicCues(input) {
  if (input === undefined) {
    const errors = validateCueSet(CINEMATIC_CUES);
    return Object.freeze({
      ok: errors.length === 0,
      errors: Object.freeze(errors),
      cueCount: CINEMATIC_CUES.length,
      verificationLevel: VERIFICATION_LEVELS.module_qa,
      unverified: UNVERIFIED,
    });
  }
  const snap = snapshot(input);
  if (!snap.ok) {
    return Object.freeze({
      ok: false, errors: Object.freeze(snap.errors), cueCount: 0,
      verificationLevel: VERIFICATION_LEVELS.module_qa, unverified: UNVERIFIED,
    });
  }
  const errors = validateCueSet(snap.value);
  return Object.freeze({
    ok: errors.length === 0,
    errors: Object.freeze(errors),
    cueCount: Array.isArray(snap.value) ? snap.value.length : 0,
    verificationLevel: VERIFICATION_LEVELS.module_qa,
    unverified: UNVERIFIED,
  });
}

/* ── 조회 ──────────────────────────────────────────────────────────────── */

function cloneCue(c) {
  return Object.freeze({
    id: c.id,
    nameKo: c.nameKo,
    trigger: c.trigger,
    durationMs: c.durationMs,
    skippable: c.skippable,
    requiresRecord: c.requiresRecord,
    segments: Object.freeze(c.segments.map((s) => Object.freeze({ ...s }))),
  });
}

export function listCinematicCues() {
  return Object.freeze(CINEMATIC_CUES.map((c) => Object.freeze({
    id: c.id,
    nameKo: c.nameKo,
    trigger: c.trigger,
    durationMs: c.durationMs,
    skippable: c.skippable,
    requiresRecord: c.requiresRecord,
    segmentCount: c.segments.length,
  })));
}

export function getCinematicCue(cueId) {
  if (typeof cueId !== 'string') return null;
  const found = CUE_BY_ID.get(cueId);
  return found ? cloneCue(found) : null;
}

/* ── 샘플링 보간 ───────────────────────────────────────────────────────── */

function adjustSlow(slow, reducedMotion) {
  return reducedMotion
    ? 1 - (1 - slow) * REDUCED_MOTION_FACTORS.slowMotionDepthScale
    : slow;
}

function adjustShake(shake, reducedMotion) {
  return reducedMotion ? shake * REDUCED_MOTION_FACTORS.shakeScale : shake;
}

function parseOptions(options, allowedKeys) {
  if (options === undefined) return { ok: true, value: Object.create(null) };
  const snap = snapshot(options);
  if (!snap.ok) return { ok: false, errors: snap.errors };
  const value = snap.value;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, errors: ['options_not_object'] };
  }
  const errors = [];
  for (const key of Object.keys(value)) {
    if (PROTO_KEYS.has(key)) errors.push(`prototype_key:${key}`);
    else if (!allowedKeys.includes(key)) errors.push(`options_extra_key:${key}`);
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value };
}

function failSample(reason, errors) {
  return Object.freeze({
    ok: false, reason, errors: Object.freeze(errors || [reason]), sample: null,
    verificationLevel: VERIFICATION_LEVELS.module_qa, unverified: UNVERIFIED,
  });
}

// sampleCinematicCue(cueId, tMs, { reducedMotion }) — 구간 내 선형 보간.
// t는 [0, durationMs] 안의 유한수만 허용한다(클램프하지 않고 거부).
export function sampleCinematicCue(cueId, tMs, options) {
  if (typeof cueId !== 'string' || !CUE_BY_ID.has(cueId)) {
    return failSample('unknown_cue_id');
  }
  if (typeof tMs !== 'number' || !Number.isFinite(tMs)) {
    return failSample('invalid_time');
  }
  const parsed = parseOptions(options, ['reducedMotion']);
  if (!parsed.ok) return failSample('invalid_options', parsed.errors);
  const reducedMotion = parsed.value.reducedMotion === undefined
    ? false : parsed.value.reducedMotion;
  if (typeof reducedMotion !== 'boolean') return failSample('invalid_reduced_motion');

  const c = CUE_BY_ID.get(cueId);
  if (tMs < 0 || tMs > c.durationMs) return failSample('time_out_of_range');

  let index = c.segments.findIndex((s) => tMs >= s.startMs && tMs < s.endMs);
  if (index === -1) index = c.segments.length - 1; // tMs === durationMs
  const s = c.segments[index];
  const span = s.endMs - s.startMs;
  const u = span === 0 ? 1 : (tMs - s.startMs) / span;
  const lerp = (from, to) => from + (to - from) * u;
  const shakeBase = lerp(s.shakeFrom, s.shakeTo);
  const shakeDecayed = shakeBase
    * Math.exp(-s.shakeDecayPerSec * ((tMs - s.startMs) / 1000));

  return Object.freeze({
    ok: true,
    reason: null,
    errors: Object.freeze([]),
    sample: Object.freeze({
      cueId: c.id,
      tMs,
      segmentIndex: index,
      segmentProgress: u,
      letterboxRatio: lerp(s.letterboxFrom, s.letterboxTo),
      slowMotion: adjustSlow(lerp(s.slowFrom, s.slowTo), reducedMotion),
      shakeIntensity: adjustShake(shakeDecayed, reducedMotion),
      shakeDecayPerSec: s.shakeDecayPerSec,
      reducedMotion,
    }),
    verificationLevel: VERIFICATION_LEVELS.module_qa,
    unverified: UNVERIFIED,
  });
}

/* ── 재생 계획 ─────────────────────────────────────────────────────────── */

function failPlan(reason, errors, extra) {
  return Object.freeze({
    ok: false,
    reason,
    errors: Object.freeze(errors || [reason]),
    plan: null,
    grantsRecord: null,
    createsRecord: false,
    aliasRecordRejected: Boolean(extra && extra.aliasRecordRejected),
    verificationLevel: VERIFICATION_LEVELS.module_qa,
    unverified: UNVERIFIED,
  });
}

// planCinematicCue({ cueId, records, reducedMotion, enrageSeen, skipRequested })
// 순수 계획만 만든다: 기록 생성/소비 없음(grantsRecord=null), 격노는 전제가
// 아니며, 처치 큐는 정본 기록이 이미 있을 때만 계획을 낸다.
export function planCinematicCue(input) {
  const snap = snapshot(input);
  if (!snap.ok) return failPlan('invalid_input', snap.errors);
  const value = snap.value;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return failPlan('input_not_object');
  }
  const allowed = ['cueId', 'records', 'reducedMotion', 'enrageSeen', 'skipRequested'];
  const errors = [];
  for (const key of Object.keys(value)) {
    if (PROTO_KEYS.has(key)) errors.push(`prototype_key:${key}`);
    else if (!allowed.includes(key)) errors.push(`input_extra_key:${key}`);
  }
  if (!Object.prototype.hasOwnProperty.call(value, 'cueId')) {
    errors.push('input_missing_key:cueId');
  }
  if (errors.length > 0) return failPlan('invalid_input', errors);

  const { cueId } = value;
  if (typeof cueId !== 'string' || !CUE_BY_ID.has(cueId)) {
    return failPlan('unknown_cue_id');
  }
  for (const flag of ['reducedMotion', 'enrageSeen', 'skipRequested']) {
    if (value[flag] !== undefined && typeof value[flag] !== 'boolean') {
      return failPlan(`invalid_${flag}`);
    }
  }
  const reducedMotion = value.reducedMotion === true;
  const enrageSeen = value.enrageSeen === true;
  const skipRequested = value.skipRequested === true;

  const records = value.records === undefined ? [] : value.records;
  if (!Array.isArray(records)) return failPlan('records_not_array');
  if (records.length > CINEMATIC_LIMITS.maxRecords) {
    return failPlan('too_many_records');
  }
  const recordSet = new Set();
  for (const record of records) {
    if (typeof record !== 'string' || !RECORD_ID.test(record)) {
      return failPlan('invalid_record_id');
    }
    const [kind, target] = record.split(':');
    if (PROTO_KEYS.has(kind) || PROTO_KEYS.has(target)) {
      return failPlan('prototype_record_id');
    }
    if (recordSet.has(record)) return failPlan('duplicate_record');
    recordSet.add(record);
  }

  const c = CUE_BY_ID.get(cueId);
  const aliasPresent = recordSet.has(BOSS_DEFEAT_ALIAS_RECORD);
  if (c.requiresRecord !== null && !recordSet.has(c.requiresRecord)) {
    // 별칭만으로는 부족하다. 기록이 없으면 계획도 없고, 기록을 만들지도 않는다.
    return failPlan('missing_required_record', ['missing_required_record'],
      { aliasRecordRejected: aliasPresent });
  }

  const skipAllowed = c.skippable;
  const skipped = skipRequested && skipAllowed;
  const segments = c.segments.map((s) => Object.freeze({
    startMs: s.startMs,
    endMs: s.endMs,
    letterboxFrom: s.letterboxFrom,
    letterboxTo: s.letterboxTo,
    slowFrom: adjustSlow(s.slowFrom, reducedMotion),
    slowTo: adjustSlow(s.slowTo, reducedMotion),
    shakeFrom: adjustShake(s.shakeFrom, reducedMotion),
    shakeTo: adjustShake(s.shakeTo, reducedMotion),
    shakeDecayPerSec: s.shakeDecayPerSec,
  }));

  return Object.freeze({
    ok: true,
    reason: null,
    errors: Object.freeze([]),
    grantsRecord: null,
    createsRecord: false,
    aliasRecordRejected: false,
    plan: Object.freeze({
      cueId: c.id,
      nameKo: c.nameKo,
      trigger: c.trigger,
      durationMs: c.durationMs,
      effectiveDurationMs: skipped ? 0 : c.durationMs,
      playback: skipped ? 'skipped' : 'full',
      skippable: c.skippable,
      skipRequested,
      skipAllowed,
      skipDenied: skipRequested && !skipAllowed,
      requiresRecord: c.requiresRecord,
      requiredRecordPresent: c.requiresRecord === null
        ? null : recordSet.has(c.requiresRecord),
      aliasRecordPresent: aliasPresent,
      enrageSeen,
      enrageRequired: false,
      reducedMotion,
      segments: Object.freeze(segments),
    }),
    verificationLevel: VERIFICATION_LEVELS.module_qa,
    unverified: UNVERIFIED,
  });
}
