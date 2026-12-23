// darkchoco_cutscene_v48.js — 《다크 솔트》 다크초코 3D 엔진 v4.8 「실시간 3D 컷신 카메라 감독」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 1막 완성 집중 + v4.8 다크엔진 업그레이드 — 실시간 컷신 카메라 연출(키프레임 보간 · 셰이크 · 자막 · 스킵)
//
// 본편(dungeon3d.js · index.html) 무수정 · THREE 를 인자로 주입받는(import 없음) 독립 모듈.
// 외부 의존 0 · Three.js r147 호환 · 결정론(Math.random 없음) · DOM 없음.
//
//  ■ createCutsceneDirector(THREE, { camera, controls, ... }) — 실시간 컷신 카메라 감독
//    · 1막 핵심 4종 시퀀스 프리셋:
//        goddess_awakening  — 초코 여신 강림 (성소 금빛 강림 · 로우앵글 푸시인)
//        ash_gate_departure — 잿빛 성문 출정 (성문을 향한 웅장한 저앵글 틸트업)
//        catacomb_unseal    — 카타콤 봉인 해제 (봉인문으로의 나선 푸시인 + 진동)
//        azgoras_entrance   — 아즈고라스 등장 (옥좌로 내려앉는 강하 + 측면 푸시인 + 강한 셰이크)
//    · 각 키프레임: 위치(pos) · 시선(look) · FOV · 롤(roll) · 셰이크(shk) + 구간 이징(ease)
//        ease ∈ 'linear' | 'smoothstep' | 'cubic' (cubic = 3차 ease-in-out)
//        evaluateCutscene(seq, t) 가 시간의 순수 함수로 카메라 자세를 계산 — 프레임률·호출 이력 무관 결정론.
//    · play(id, playOpts?) → update(dt) → (자연 종료 또는 skip())
//        - play 시 현재 카메라 자세(position · quaternion · fov · zoom)를 저장하고 controls.enabled = false 잠금.
//        - update(dt): 타임라인 진행 → 위치·시선(lookAt)·FOV(updateProjectionMatrix)·롤(rotateZ) 적용
//          + 키프레임 셰이크(다중 사인 결정론 노이즈, reducedMotion 이면 0)
//          + 자막 큐 진입/종료 시 onSubtitle(payload | null) 콜백.
//        - 자연 종료 시 카메라를 저장 자세로 정확히 복원 + controls 잠금 해제 + onComplete({ id, duration }).
//        - skip(): 어느 시점에서든 즉시 원위치 복원 · 조작 잠금 안전 해제(멱등) · onSubtitle(null) 통지.
//          skip 은 onComplete 를 부르지 않는다(자연 종료에서만).
//    · seek(t) 로 특정 시각의 자세를 즉시 샘플(프리뷰·QA·연출 점프), getState()/getSubtitle() 로 현재 상태 조회.
//    · dispose(): 진행 중이면 skip 복원 후 종료(멱등). GPU 자원 없음.
//    · 콜백 예외는 격리(엔진을 깨뜨리지 않음) · 잘못된 런타임 입력(NaN·음수 dt·미지의 id)은 무시/거부(예외 없음).
//    · 생성 옵션은 fail-closed(알 수 없는 키 · 범위 밖 · 잘못된 타입 → 예외).
//  · 검증: qa/qa_v48_cutscene_arena.mjs (Node · 실제 r147 three.min.js)
//          qa/v48_cutscene_arena_preview.html + qa/smoke_darkchoco_v48_cutscene_arena.py (Playwright WebGL2 1920×1080 1컷)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_cutscene_v48';
export const MODULE_VERSION = '48.0.0';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/* ════════════════════════════════════════════════════════════════════════
   0. 공개 규격 — 이징 · 기본값 · 범위
   ════════════════════════════════════════════════════════════════════════ */
export const EASING_IDS = Object.freeze(['linear', 'smoothstep', 'cubic']);
export const EASE_FN = Object.freeze({
  linear: (t) => t,
  smoothstep: (t) => t * t * (3 - 2 * t),
  cubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
});

export const CUTSCENE_DEFAULTS = Object.freeze({
  timeScale: 1,
  reducedMotion: false,
  maxShake: 0.42,       // m — 키프레임 셰이크(0..1) × maxShake = 최대 진폭
  shakeFrequency: 1.0,  // 셰이크 노이즈 주파수 배율
});

export const CUTSCENE_RANGES = Object.freeze({
  timeScale: Object.freeze({ min: 0.1, max: 4 }),
  maxShake: Object.freeze({ min: 0, max: 1.5 }),
  shakeFrequency: Object.freeze({ min: 0.25, max: 4 }),
});

export const KEYFRAME_RANGES = Object.freeze({
  pos: Object.freeze({ min: -500, max: 500 }),
  look: Object.freeze({ min: -500, max: 500 }),
  fov: Object.freeze({ min: 20, max: 100 }),
  roll: Object.freeze({ min: -Math.PI / 2, max: Math.PI / 2 }),
  shake: Object.freeze({ min: 0, max: 1 }),
});

/** 구간 이징 평가(0..1 포화). 알 수 없는 이름은 'cubic' 로 폴백하지 않고 null 을 돌려준다. */
export function easeCutscene(name, t) {
  if (typeof name !== 'string' || !hasOwn(EASE_FN, name)) return null;
  return EASE_FN[name](clamp(isFiniteNum(t) ? t : 0, 0, 1));
}

/* ════════════════════════════════════════════════════════════════════════
   1. 1막 핵심 4종 시퀀스 프리셋 (좌표는 원점 기준 — play(id, { origin:[x,y,z] }) 로 오프셋)
   ════════════════════════════════════════════════════════════════════════ */
const RAW_SEQUENCES = [
  {
    id: 'goddess_awakening',
    ko: '초코 여신 강림',
    act: 1,
    desc: '아르덴 성 성소 — 검은 소금이 잠든 새벽, 금빛으로 깨어나는 초코 여신. 와이드 → 로우앵글 푸시인 → 경건한 상승.',
    keyframes: [
      { t: 0.0, pos: [0.0, 3.0, 12.8], look: [0.0, 3.6, 0.0], fov: 46, ease: 'smoothstep', shake: 0.0, roll: 0.0 },
      { t: 3.2, pos: [4.8, 2.2, 8.2], look: [0.0, 3.2, 0.0], fov: 40, ease: 'cubic', shake: 0.05, roll: -0.035 },
      { t: 6.4, pos: [1.3, 1.6, 5.0], look: [0.0, 4.0, 0.0], fov: 34, ease: 'cubic', shake: 0.1, roll: 0.04 },
      { t: 10.0, pos: [0.0, 3.4, 7.6], look: [0.0, 3.4, 0.0], fov: 42, ease: 'smoothstep', shake: 0.02, roll: 0.0 },
    ],
    subtitles: [
      { at: 0.5, dur: 2.9, speaker: '나레이션', speakerId: 'narrator', text: '검은 소금이 잠든 새벽, 아르덴 성의 성소가 금빛으로 물들었다.' },
      { at: 3.6, dur: 3.0, speaker: '초코 여신', speakerId: 'choco_goddess', text: '잠에서 깨어난 아이야. 네 아비의 저주는 아직 끝나지 않았다.' },
      { at: 6.8, dur: 2.9, speaker: '초코 여신', speakerId: 'choco_goddess', text: '나의 축복을 받아라. 잿빛 성문 너머, 검은 소금의 진실이 너를 기다린다.' },
    ],
  },
  {
    id: 'ash_gate_departure',
    ko: '잿빛 성문 출정',
    act: 1,
    desc: '마을 서쪽 잿빛 성문 — 원점이 성문 입구. 출정하는 일행 뒤에서 성문을 향해 밀고 들어가 올려다보는 틸트업.',
    keyframes: [
      { t: 0.0, pos: [7.6, 3.2, 5.8], look: [0.0, 2.6, 0.0], fov: 46, ease: 'smoothstep', shake: 0.0, roll: 0.0 },
      { t: 2.9, pos: [4.4, 1.9, 4.0], look: [0.0, 3.1, 0.0], fov: 40, ease: 'cubic', shake: 0.03, roll: 0.025 },
      { t: 5.7, pos: [3.3, 1.35, 2.6], look: [0.0, 4.6, 0.0], fov: 34, ease: 'cubic', shake: 0.07, roll: -0.03 },
      { t: 8.6, pos: [8.4, 4.4, 6.8], look: [0.0, 2.4, 0.0], fov: 46, ease: 'smoothstep', shake: 0.0, roll: 0.0 },
    ],
    subtitles: [
      { at: 0.4, dur: 2.8, speaker: '아셀', speakerId: 'asel', text: '아버지가 남긴 마지막 기록. 잿빛 성소의 봉인이 흔들리고 있었다.' },
      { at: 3.4, dur: 2.5, speaker: '리아', speakerId: 'ria', text: '검은 소금을 먹은 광부들이… 사라지고 있어요.' },
      { at: 6.1, dur: 2.3, speaker: '코르반', speakerId: 'korban', text: '잿빛 성문을 넘어라. 심연의 균열 너머에 답이 있다.' },
    ],
  },
  {
    id: 'catacomb_unseal',
    ko: '카타콤 봉인 해제',
    act: 2,
    desc: '고딕 지하묘지 봉인문 — 원점이 봉인문. 나선으로 조여드는 푸시인, 봉인이 풀리는 순간의 진동.',
    keyframes: [
      { t: 0.0, pos: [0.0, 3.6, 10.2], look: [0.0, 2.8, 0.0], fov: 42, ease: 'smoothstep', shake: 0.0, roll: 0.0 },
      { t: 3.0, pos: [3.1, 2.2, 6.2], look: [0.0, 2.5, 0.0], fov: 36, ease: 'cubic', shake: 0.04, roll: 0.03 },
      { t: 5.8, pos: [0.9, 1.35, 3.5], look: [0.0, 2.2, 0.0], fov: 30, ease: 'cubic', shake: 0.13, roll: -0.045 },
      { t: 9.2, pos: [0.0, 2.7, 6.8], look: [0.0, 2.1, 0.0], fov: 40, ease: 'smoothstep', shake: 0.02, roll: 0.0 },
    ],
    subtitles: [
      { at: 0.4, dur: 2.8, speaker: '카엘라', speakerId: 'kaela', text: '아르덴 성 아래, 잊힌 성자들의 묘역이다. 봉인 문양이 긁혀 있어.' },
      { at: 3.4, dur: 2.8, speaker: '나레이션', speakerId: 'narrator', text: '카타콤의 봉인이 금빛 균열을 내며 하나둘 풀리기 시작했다.' },
      { at: 6.4, dur: 2.6, speaker: '아셀', speakerId: 'asel', text: '무덤이 오염됐어. 이 아래에 심연의 군주가 잠들어 있다.' },
    ],
  },
  {
    id: 'azgoras_entrance',
    ko: '아즈고라스 등장',
    act: 3,
    desc: '불타는 심연 제단 옥좌 — 원점이 옥좌. 높은 곳에서 내려앉아 측면 로우앵글로 밀어붙이며 바닥이 흔들린다.',
    keyframes: [
      { t: 0.0, pos: [0.0, 6.2, 15.2], look: [0.0, 1.4, 0.0], fov: 48, ease: 'smoothstep', shake: 0.0, roll: 0.0 },
      { t: 3.4, pos: [3.2, 2.6, 9.6], look: [0.0, 1.8, 0.0], fov: 42, ease: 'cubic', shake: 0.05, roll: 0.03 },
      { t: 6.8, pos: [0.85, 1.75, 5.4], look: [0.0, 2.3, 0.0], fov: 34, ease: 'cubic', shake: 0.2, roll: -0.05 },
      { t: 11.0, pos: [0.0, 3.0, 8.2], look: [0.0, 2.2, 0.0], fov: 40, ease: 'smoothstep', shake: 0.05, roll: 0.0 },
    ],
    subtitles: [
      { at: 0.4, dur: 2.8, speaker: '나레이션', speakerId: 'narrator', text: '불타는 심연 제단. 옥좌 위에서 검은 소금의 주인이 천천히 고개를 들었다.' },
      { at: 3.4, dur: 3.6, speaker: '아즈고라스', speakerId: 'azgorath', text: '……검은 소금의 채무는 내가 시작했고, 네 아비의 장부도 나를 위해 쓰였다.' },
      { at: 7.2, dur: 3.4, speaker: '발렌', speakerId: 'valen', text: '이 창은 아즈고라스를 찌르기 위해 남겨두었다. 물러서지 마라!' },
    ],
  },
];

function freezeVec3(v, label) {
  if (!Array.isArray(v) || v.length !== 3) throw new RangeError(label + ': [x, y, z] 3원소 배열이어야 합니다');
  for (let i = 0; i < 3; i += 1) {
    if (!isFiniteNum(v[i])) throw new RangeError(label + '[' + i + ']: 유한한 숫자여야 합니다');
    if (v[i] < KEYFRAME_RANGES.pos.min || v[i] > KEYFRAME_RANGES.pos.max) {
      throw new RangeError(label + '[' + i + ']: ' + KEYFRAME_RANGES.pos.min + '..' + KEYFRAME_RANGES.pos.max + ' 범위 밖 — ' + v[i]);
    }
  }
  return Object.freeze([v[0], v[1], v[2]]);
}

/** 시퀀스 스펙 검증 — 문제 문자열 배열 반환(빈 배열 = 정상). */
export function validateSequence(seq) {
  const errors = [];
  if (!isPlainObject(seq)) return ['sequence: 객체가 아닙니다'];
  if (typeof seq.id !== 'string' || !/^[a-z][a-z0-9_]*$/.test(seq.id)) errors.push('id');
  if (typeof seq.ko !== 'string' || seq.ko.length < 2) errors.push('ko');
  if (!isFiniteNum(seq.duration) || seq.duration <= 0) errors.push('duration');
  const keys = seq.keyframes;
  if (!Array.isArray(keys) || keys.length < 2) {
    errors.push('keyframes: 2개 이상 필요');
  } else {
    let prevT = -1;
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      const lab = 'keyframes[' + i + ']';
      if (!isPlainObject(k)) { errors.push(lab); continue; }
      if (!isFiniteNum(k.t) || k.t < 0) errors.push(lab + '.t');
      else if (k.t <= prevT) errors.push(lab + '.t: 시간은 엄격히 증가해야 합니다');
      else prevT = k.t;
      for (const f of ['pos', 'look']) {
        if (!Array.isArray(k[f]) || k[f].length !== 3 || k[f].some((x) => !isFiniteNum(x))) errors.push(lab + '.' + f);
      }
      if (!isFiniteNum(k.fov) || k.fov < KEYFRAME_RANGES.fov.min || k.fov > KEYFRAME_RANGES.fov.max) errors.push(lab + '.fov');
      if (!isFiniteNum(k.roll) || k.roll < KEYFRAME_RANGES.roll.min || k.roll > KEYFRAME_RANGES.roll.max) errors.push(lab + '.roll');
      if (!isFiniteNum(k.shake) || k.shake < 0 || k.shake > 1) errors.push(lab + '.shake');
      if (typeof k.ease !== 'string' || EASING_IDS.indexOf(k.ease) < 0) errors.push(lab + '.ease');
    }
    if (keys.length >= 2) {
      if (isFiniteNum(seq.duration) && keys[keys.length - 1].t !== seq.duration) errors.push('duration: 마지막 키프레임 t 와 같아야 합니다');
      if (keys[0].t !== 0) errors.push('keyframes[0].t: 0 에서 시작해야 합니다');
    }
  }
  const subs = seq.subtitles;
  if (!Array.isArray(subs)) {
    errors.push('subtitles');
  } else {
    for (let i = 0; i < subs.length; i += 1) {
      const s = subs[i];
      const lab = 'subtitles[' + i + ']';
      if (!isPlainObject(s)) { errors.push(lab); continue; }
      if (!isFiniteNum(s.at) || s.at < 0 || s.at > seq.duration) errors.push(lab + '.at');
      if (!isFiniteNum(s.dur) || s.dur <= 0) errors.push(lab + '.dur');
      if (isFiniteNum(s.at) && isFiniteNum(s.dur) && isFiniteNum(seq.duration) && s.at + s.dur > seq.duration + 1e-9) errors.push(lab + ': 시퀀스 길이 초과');
      if (typeof s.speaker !== 'string' || !s.speaker) errors.push(lab + '.speaker');
      if (typeof s.speakerId !== 'string' || !/^[a-z][a-z0-9_]*$/.test(s.speakerId)) errors.push(lab + '.speakerId');
      if (typeof s.text !== 'string' || s.text.length < 2) errors.push(lab + '.text');
      if (i > 0 && isFiniteNum(s.at) && isFiniteNum(subs[i - 1].at) && isFiniteNum(subs[i - 1].dur) && s.at < subs[i - 1].at + subs[i - 1].dur - 1e-9) {
        errors.push(lab + ': 이전 자막과 겹칩니다');
      }
    }
  }
  return errors;
}

function buildSequence(raw) {
  const errs = validateSequence(raw);
  if (errs.length > 0) throw new Error('darkchoco_cutscene_v48: 프리셋 ' + raw.id + ' 검증 실패 — ' + errs.join(', '));
  const keyframes = Object.freeze(raw.keyframes.map((k, i) => Object.freeze({
    t: k.t,
    pos: freezeVec3(k.pos, raw.id + '.keyframes[' + i + '].pos'),
    look: freezeVec3(k.look, raw.id + '.keyframes[' + i + '].look'),
    fov: k.fov,
    ease: k.ease,
    shake: k.shake,
    roll: k.roll,
  })));
  const subtitles = Object.freeze(raw.subtitles.map((s) => Object.freeze({
    at: s.at, dur: s.dur, speaker: s.speaker, speakerId: s.speakerId, text: s.text,
  })));
  return Object.freeze({
    id: raw.id, ko: raw.ko, act: raw.act, desc: raw.desc,
    duration: raw.duration !== undefined ? raw.duration : raw.keyframes[raw.keyframes.length - 1].t,
    keyframes, subtitles,
  });
}

export const SEQUENCES = Object.freeze(RAW_SEQUENCES.reduce((acc, raw) => {
  const copy = Object.assign({}, raw, { duration: raw.keyframes[raw.keyframes.length - 1].t });
  acc[raw.id] = buildSequence(copy);
  return acc;
}, {}));
export const SEQUENCE_IDS = Object.freeze(Object.keys(SEQUENCES));
export const SEQUENCE_INDEX = Object.freeze(SEQUENCE_IDS.reduce((acc, id, i) => { acc[id] = i; return acc; }, {}));

/** 프리셋 스펙 조회(없으면 null). */
export function getSequence(id) {
  if (typeof id !== 'string' || !hasOwn(SEQUENCES, id)) return null;
  return SEQUENCES[id];
}

/* ════════════════════════════════════════════════════════════════════════
   2. 타임라인 평가 — 시간의 순수 함수
   ════════════════════════════════════════════════════════════════════════ */
/**
 * evaluateCutscene(seq, t) → { time, position:[x,y,z], look:[x,y,z], fov, roll, shake, segment, localT, eased }
 * 키프레임 사이를 구간 이징(출발 키프레임의 ease)으로 보간한다. t 는 [0, duration] 으로 포화.
 */
export function evaluateCutscene(seq, t) {
  if (!seq || !Array.isArray(seq.keyframes) || seq.keyframes.length < 2) return null;
  const keys = seq.keyframes;
  const dur = seq.duration;
  const tt = isFiniteNum(t) ? clamp(t, 0, dur) : 0;
  let i = 0;
  while (i < keys.length - 2 && tt >= keys[i + 1].t) i += 1;
  const k0 = keys[i];
  const k1 = keys[i + 1];
  const span = k1.t - k0.t;
  const u = span > 0 ? clamp((tt - k0.t) / span, 0, 1) : 1;
  const eased = easeCutscene(k0.ease, u);
  const position = [lerp(k0.pos[0], k1.pos[0], eased), lerp(k0.pos[1], k1.pos[1], eased), lerp(k0.pos[2], k1.pos[2], eased)];
  const look = [lerp(k0.look[0], k1.look[0], eased), lerp(k0.look[1], k1.look[1], eased), lerp(k0.look[2], k1.look[2], eased)];
  return {
    time: tt,
    position,
    look,
    fov: lerp(k0.fov, k1.fov, eased),
    roll: lerp(k0.roll, k1.roll, eased),
    shake: lerp(k0.shake, k1.shake, eased),
    segment: i,
    localT: u,
    eased,
  };
}

/** 샘플 편의 — id 로 프리셋을 평가(미지의 id → null). */
export function sampleCutscene(id, t) {
  const seq = getSequence(id);
  return seq ? evaluateCutscene(seq, t) : null;
}

/* ════════════════════════════════════════════════════════════════════════
   3. 결정론 셰이크 노이즈 — 다중 사인(비정수배) 합, 시간의 순수 함수
   ════════════════════════════════════════════════════════════════════════ */
const NOISE_NORM = 1.0 + 0.5 + 0.25;
function shakeNoise(phase) {
  return (Math.sin(phase) + 0.5 * Math.sin(phase * 2.13 + 0.7) + 0.25 * Math.sin(phase * 4.31 + 2.1)) / NOISE_NORM;
}
export function cutsceneShakeOffset(t, amplitude, frequency) {
  const amp = isFiniteNum(amplitude) ? clamp(amplitude, 0, 1) : 0;
  if (amp <= 0) return { x: 0, y: 0, z: 0, roll: 0 };
  const tt = isFiniteNum(t) ? t : 0;
  const f = isFiniteNum(frequency) ? frequency : 1;
  const p = tt * f * 37.0;
  return {
    x: amp * shakeNoise(p + 1.7),
    y: amp * shakeNoise(p * 1.31 + 4.2) * 0.8,
    z: amp * shakeNoise(p * 0.87 + 7.9) * 0.6,
    roll: amp * shakeNoise(p * 1.19 + 11.3) * 0.35,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   4. 옵션 검증 (fail-closed)
   ════════════════════════════════════════════════════════════════════════ */
const DIRECTOR_OPTION_KEYS = Object.freeze([
  'camera', 'controls', 'onSubtitle', 'onComplete',
  'timeScale', 'reducedMotion', 'maxShake', 'shakeFrequency',
]);
const PLAY_OPTION_KEYS = Object.freeze(['onSubtitle', 'onComplete', 'reducedMotion', 'timeScale', 'origin']);

function checkOptionKeys(input, allowed, label) {
  if (input === undefined || input === null) return {};
  if (!isPlainObject(input)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(input)) {
    if (allowed.indexOf(k) < 0) throw new TypeError(label + ': 알 수 없는 옵션 — ' + k);
  }
  return input;
}

function numOpt(opts, key, spec, def, label) {
  if (!hasOwn(opts, key) || opts[key] === undefined) return def;
  const v = opts[key];
  if (!isFiniteNum(v)) throw new TypeError(label + '.' + key + ': 유한한 숫자여야 합니다');
  if (v < spec.min || v > spec.max) throw new RangeError(label + '.' + key + ': ' + spec.min + '..' + spec.max + ' 범위 밖 — ' + v);
  return v;
}

function boolOpt(opts, key, def, label) {
  if (!hasOwn(opts, key) || opts[key] === undefined) return def;
  if (typeof opts[key] !== 'boolean') throw new TypeError(label + '.' + key + ': boolean 이어야 합니다');
  return opts[key];
}

function fnOpt(opts, key, label) {
  if (!hasOwn(opts, key) || opts[key] === undefined || opts[key] === null) return null;
  if (typeof opts[key] !== 'function') throw new TypeError(label + '.' + key + ': 함수여야 합니다');
  return opts[key];
}

/** 감독 생성 옵션 정규화(fail-closed). camera 는 { position.set, quaternion.set, lookAt, fov } 필수. */
export function normalizeDirectorOptions(opts) {
  const label = 'createCutsceneDirector';
  const o = checkOptionKeys(opts, DIRECTOR_OPTION_KEYS, label);
  const camera = o.camera;
  if (!camera || typeof camera !== 'object') throw new TypeError(label + ': camera 가 필요합니다');
  if (!camera.position || typeof camera.position.set !== 'function') throw new TypeError(label + ': camera.position.set 이 필요합니다');
  if (!camera.quaternion || typeof camera.quaternion.set !== 'function') throw new TypeError(label + ': camera.quaternion 이 필요합니다');
  if (typeof camera.lookAt !== 'function') throw new TypeError(label + ': camera.lookAt 이 필요합니다');
  if (typeof camera.rotateZ !== 'function') throw new TypeError(label + ': camera.rotateZ 가 필요합니다');
  if (!isFiniteNum(camera.fov)) throw new TypeError(label + ': camera.fov 가 유한한 숫자여야 합니다');
  let controls = null;
  if (o.controls !== undefined && o.controls !== null) {
    if (typeof o.controls !== 'object') throw new TypeError(label + ': controls 는 객체여야 합니다');
    controls = o.controls;
  }
  return {
    camera,
    controls,
    onSubtitle: fnOpt(o, 'onSubtitle', label),
    onComplete: fnOpt(o, 'onComplete', label),
    timeScale: numOpt(o, 'timeScale', CUTSCENE_RANGES.timeScale, CUTSCENE_DEFAULTS.timeScale, label),
    reducedMotion: boolOpt(o, 'reducedMotion', CUTSCENE_DEFAULTS.reducedMotion, label),
    maxShake: numOpt(o, 'maxShake', CUTSCENE_RANGES.maxShake, CUTSCENE_DEFAULTS.maxShake, label),
    shakeFrequency: numOpt(o, 'shakeFrequency', CUTSCENE_RANGES.shakeFrequency, CUTSCENE_DEFAULTS.shakeFrequency, label),
  };
}

function normalizePlayOptions(opts, base) {
  if (opts === undefined || opts === null) opts = {};
  if (!isPlainObject(opts)) return null;
  for (const k of Object.keys(opts)) if (PLAY_OPTION_KEYS.indexOf(k) < 0) return null;
  let onSubtitle = base.onSubtitle;
  if (hasOwn(opts, 'onSubtitle') && opts.onSubtitle !== undefined) {
    if (opts.onSubtitle !== null && typeof opts.onSubtitle !== 'function') return null;
    onSubtitle = opts.onSubtitle;
  }
  let onComplete = base.onComplete;
  if (hasOwn(opts, 'onComplete') && opts.onComplete !== undefined) {
    if (opts.onComplete !== null && typeof opts.onComplete !== 'function') return null;
    onComplete = opts.onComplete;
  }
  let reducedMotion = base.reducedMotion;
  if (hasOwn(opts, 'reducedMotion') && opts.reducedMotion !== undefined) {
    if (typeof opts.reducedMotion !== 'boolean') return null;
    reducedMotion = opts.reducedMotion;
  }
  let timeScale = base.timeScale;
  if (hasOwn(opts, 'timeScale') && opts.timeScale !== undefined) {
    if (!isFiniteNum(opts.timeScale) || opts.timeScale < CUTSCENE_RANGES.timeScale.min || opts.timeScale > CUTSCENE_RANGES.timeScale.max) return null;
    timeScale = opts.timeScale;
  }
  let origin = [0, 0, 0];
  if (hasOwn(opts, 'origin') && opts.origin !== undefined) {
    if (!Array.isArray(opts.origin) || opts.origin.length !== 3 || opts.origin.some((v) => !isFiniteNum(v) || v < -500 || v > 500)) return null;
    origin = [opts.origin[0], opts.origin[1], opts.origin[2]];
  }
  return { onSubtitle, onComplete, reducedMotion, timeScale, origin };
}

/* ════════════════════════════════════════════════════════════════════════
   5. createCutsceneDirector — 실시간 3D 컷신 카메라 감독
   ════════════════════════════════════════════════════════════════════════ */
const THREE_REQUIRED = Object.freeze(['Vector3']);

export function createCutsceneDirector(THREE, opts) {
  if (!THREE || typeof THREE !== 'object' || THREE_REQUIRED.some((k) => typeof THREE[k] !== 'function')) {
    throw new TypeError('darkchoco_cutscene_v48: THREE (Three.js r147) 를 주입해야 합니다');
  }
  const o = normalizeDirectorOptions(opts);
  const camera = o.camera;
  const controls = o.controls;

  let disposed = false;
  let timeScale = o.timeScale;
  let reducedMotion = o.reducedMotion;
  let active = null;      // { id, seq, time, subIndex, onSubtitle, onComplete, origin, pose }
  let saved = null;       // { px,py,pz, qx,qy,qz,qw, fov, zoom, hasZoom, controlsEnabled, lockedControls }
  let callbackErrors = 0;
  let lastPose = Object.freeze({ position: Object.freeze([0, 0, 0]), look: Object.freeze([0, 0, 0]), fov: camera.fov, roll: 0, shake: 0 });

  function callSafe(fn, arg) {
    if (typeof fn !== 'function') return false;
    try { fn(arg); return true; } catch (e) { callbackErrors += 1; return false; }
  }

  function captureCamera() {
    const p = camera.position;
    const q = camera.quaternion;
    const snap = {
      px: p.x, py: p.y, pz: p.z,
      qx: q.x, qy: q.y, qz: q.z, qw: q.w,
      fov: camera.fov,
      zoom: isFiniteNum(camera.zoom) ? camera.zoom : 1,
      lockedControls: false,
      controlsEnabled: true,
    };
    if (controls && typeof controls === 'object' && 'enabled' in controls) {
      snap.controlsEnabled = controls.enabled;
      snap.lockedControls = true;
      controls.enabled = false;
    }
    return snap;
  }

  function restoreCamera() {
    if (!saved) return false;
    camera.position.set(saved.px, saved.py, saved.pz);
    camera.quaternion.set(saved.qx, saved.qy, saved.qz, saved.qw);
    camera.fov = saved.fov;
    if (isFiniteNum(camera.zoom)) camera.zoom = saved.zoom;
    if (typeof camera.updateProjectionMatrix === 'function') camera.updateProjectionMatrix();
    if (saved.lockedControls && controls && typeof controls === 'object') {
      controls.enabled = saved.controlsEnabled;
    }
    saved = null;
    return true;
  }

  function applyPose(ev, origin, useReducedMotion) {
    const pos = ev.position;
    const look = ev.look;
    const amp = useReducedMotion ? 0 : clamp(ev.shake, 0, 1) * o.maxShake;
    const s = cutsceneShakeOffset(ev.time, amp, o.shakeFrequency);
    camera.position.set(origin[0] + pos[0] + s.x, origin[1] + pos[1] + s.y, origin[2] + pos[2] + s.z);
    camera.lookAt(origin[0] + look[0], origin[1] + look[1], origin[2] + look[2]);
    const roll = ev.roll + s.roll;
    if (roll !== 0) camera.rotateZ(roll);
    if (camera.fov !== ev.fov) {
      camera.fov = ev.fov;
      if (typeof camera.updateProjectionMatrix === 'function') camera.updateProjectionMatrix();
    }
    lastPose = Object.freeze({
      position: Object.freeze([camera.position.x, camera.position.y, camera.position.z]),
      look: Object.freeze([origin[0] + look[0], origin[1] + look[1], origin[2] + look[2]]),
      fov: camera.fov,
      roll,
      shake: amp,
    });
    return lastPose;
  }

  function subtitlePayload(index, time) {
    const cue = active.seq.subtitles[index];
    return Object.freeze({
      sequenceId: active.id,
      index,
      speaker: cue.speaker,
      speakerId: cue.speakerId,
      text: cue.text,
      at: cue.at,
      duration: cue.dur,
      time,
      progress: clamp((time - cue.at) / cue.dur, 0, 1),
    });
  }

  function activeSubtitleIndex(seq, time) {
    const subs = seq.subtitles;
    for (let i = 0; i < subs.length; i += 1) {
      const s = subs[i];
      if (time >= s.at && time < s.at + s.dur) return i;
    }
    return -1;
  }

  function syncSubtitles(time) {
    if (!active) return;
    const idx = activeSubtitleIndex(active.seq, time);
    if (idx === active.subIndex) return;
    const prev = active.subIndex;
    active.subIndex = idx;
    if (idx >= 0) {
      callSafe(active.onSubtitle, subtitlePayload(idx, time));
    } else if (prev >= 0) {
      callSafe(active.onSubtitle, null);
    }
  }

  function getSubtitle() {
    if (!active || active.subIndex < 0) return null;
    return subtitlePayload(active.subIndex, active.time);
  }

  function stateSnapshot(extra) {
    const playing = !!active;
    const out = {
      playing,
      id: playing ? active.id : null,
      time: playing ? active.time : 0,
      duration: playing ? active.seq.duration : 0,
      progress: playing ? clamp(active.time / active.seq.duration, 0, 1) : 0,
      subtitle: getSubtitle(),
      pose: lastPose,
      locked: !!(saved && saved.lockedControls),
      timeScale,
      reducedMotion,
    };
    if (extra) Object.assign(out, extra);
    return Object.freeze(out);
  }

  /** 컷신 시작. 미지의 id · 잘못된 옵션이면 false(기존 진행 상태는 건드리지 않는다). */
  function play(id, playOpts) {
    if (disposed) return false;
    const seq = getSequence(id);
    if (!seq) return false;
    const po = normalizePlayOptions(playOpts, {
      onSubtitle: o.onSubtitle, onComplete: o.onComplete,
      reducedMotion, timeScale, origin: [0, 0, 0],
    });
    if (!po) return false;
    if (active) { // 진행 중 교체 — 이전 컷신은 조용히 원위치 복원
      const oldOnSub = active.onSubtitle;
      if (active.subIndex >= 0) callSafe(oldOnSub, null);
      restoreCamera();
      active = null;
    }
    saved = captureCamera();
    active = {
      id, seq, time: 0, subIndex: -1,
      onSubtitle: po.onSubtitle, onComplete: po.onComplete,
      origin: po.origin, reducedMotion: po.reducedMotion, timeScale: po.timeScale,
    };
    applyPose(evaluateCutscene(seq, 0), po.origin, po.reducedMotion);
    syncSubtitles(0);
    return Object.freeze({ ok: true, id, ko: seq.ko, duration: seq.duration });
  }

  /** 진행. dt(초) 누적 → 자세 적용 → 자막 통지 → 종료 시 복원. dt<0 · NaN 은 무시. */
  function update(dt) {
    if (disposed) return stateSnapshot({ updated: false, completed: false });
    if (!active) return stateSnapshot({ updated: false, completed: false });
    if (!isFiniteNum(dt) || dt < 0) return stateSnapshot({ updated: false, completed: false });
    const seq = active.seq;
    active.time = Math.min(seq.duration, active.time + dt * active.timeScale);
    applyPose(evaluateCutscene(seq, active.time), active.origin, active.reducedMotion);
    syncSubtitles(active.time);
    if (active.time >= seq.duration) {
      const id = active.id;
      const onComplete = active.onComplete;
      if (active.subIndex >= 0) {
        active.subIndex = -1;
        callSafe(active.onSubtitle, null);
      }
      restoreCamera();
      active = null;
      callSafe(onComplete, Object.freeze({ id, duration: seq.duration }));
      return stateSnapshot({ updated: true, completed: true });
    }
    return stateSnapshot({ updated: true, completed: false });
  }

  /** 즉시 원위치 복원 · 조작 잠금 안전 해제(멱등). onComplete 는 부르지 않는다. */
  function skip() {
    if (disposed || !active) {
      if (saved) restoreCamera();
      return Object.freeze({ ok: false, skipped: false, id: null, time: 0, restored: false, controlsRestored: false });
    }
    const id = active.id;
    const time = active.time;
    const hadSubtitle = active.subIndex >= 0;
    const onSub = active.onSubtitle;
    active.subIndex = -1;
    if (hadSubtitle) callSafe(onSub, null);
    const lockedControls = !!(saved && saved.lockedControls);
    restoreCamera();
    active = null;
    return Object.freeze({ ok: true, skipped: true, id, time, restored: true, controlsRestored: lockedControls });
  }

  /** 특정 시각으로 이동(자세 즉시 적용 · 자막 동기화). 종료 시각이라도 자동 종료하지 않는다. */
  function seek(t) {
    if (disposed || !active) return false;
    if (!isFiniteNum(t)) return false;
    active.time = clamp(t, 0, active.seq.duration);
    applyPose(evaluateCutscene(active.seq, active.time), active.origin, active.reducedMotion);
    syncSubtitles(active.time);
    return true;
  }

  function setTimeScale(v) {
    if (disposed || !isFiniteNum(v) || v < CUTSCENE_RANGES.timeScale.min || v > CUTSCENE_RANGES.timeScale.max) return timeScale;
    timeScale = v;
    if (active) active.timeScale = v;
    return timeScale;
  }

  function setReducedMotion(v) {
    if (disposed || typeof v !== 'boolean') return reducedMotion;
    reducedMotion = v;
    if (active) active.reducedMotion = v;
    return reducedMotion;
  }

  function getState() { return stateSnapshot({ updated: false, completed: false }); }
  function isPlaying() { return !!active && !disposed; }
  function getActiveId() { return active ? active.id : null; }
  function getTime() { return active ? active.time : 0; }
  function getDuration() { return active ? active.seq.duration : 0; }
  function getProgress() { return active ? clamp(active.time / active.seq.duration, 0, 1) : 0; }

  function dispose() {
    if (disposed) return Object.freeze({ disposed: true, alreadyDisposed: true, sequences: SEQUENCE_IDS.length });
    if (active) skip();
    if (saved) restoreCamera();
    active = null;
    disposed = true;
    return Object.freeze({ disposed: true, alreadyDisposed: false, sequences: SEQUENCE_IDS.length });
  }

  const stats = Object.freeze({
    sequences: SEQUENCE_IDS.length,
    maxShake: o.maxShake,
    shakeFrequency: o.shakeFrequency,
    hasControls: !!controls,
  });

  return {
    kind: 'cutscene_director',
    moduleId: MODULE_ID,
    moduleVersion: MODULE_VERSION,
    camera,
    controls,
    stats,
    play, update, skip, seek,
    setTimeScale, setReducedMotion,
    getState, getSubtitle, isPlaying, getActiveId, getTime, getDuration, getProgress,
    getLastPose() { return lastPose; },
    getTimeScale() { return timeScale; },
    getReducedMotion() { return reducedMotion; },
    getCallbackErrors() { return callbackErrors; },
    dispose,
    isDisposed() { return disposed; },
  };
}

export default {
  MODULE_ID, MODULE_VERSION,
  EASING_IDS, EASE_FN, CUTSCENE_DEFAULTS, CUTSCENE_RANGES, KEYFRAME_RANGES,
  SEQUENCES, SEQUENCE_IDS, SEQUENCE_INDEX,
  easeCutscene, getSequence, validateSequence, evaluateCutscene, sampleCutscene,
  cutsceneShakeOffset, normalizeDirectorOptions, createCutsceneDirector,
};
