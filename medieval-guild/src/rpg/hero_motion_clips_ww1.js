// WW1 hero motion clips: pure keyframe/timing data for the four main classes.
// Numbers are test hypotheses. No DOM, no Math.random, no rendering or
// combat judgement here: planClip scales timing once, and the existing
// combat clock remains the authority for hit judgement.
export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'not-verified',
  render: 'not-verified',
  device: 'not-verified',
});

export const CLASS_IDS = Object.freeze(['warrior', 'rogue', 'ranger', 'mage']);
export const CLIP_KINDS = Object.freeze([
  'combo_1', 'combo_2', 'combo_3', 'shield_block', 'bow_draw',
  'spell_cast', 'dodge_roll', 'victory', 'rest',
]);
export const REQUIRED_KINDS_BY_CLASS = Object.freeze({
  warrior: Object.freeze(['combo_1', 'combo_2', 'combo_3', 'shield_block', 'dodge_roll', 'victory', 'rest']),
  rogue: Object.freeze(['combo_1', 'combo_2', 'combo_3', 'dodge_roll', 'victory', 'rest']),
  ranger: Object.freeze(['combo_1', 'combo_2', 'combo_3', 'bow_draw', 'dodge_roll', 'victory', 'rest']),
  mage: Object.freeze(['combo_1', 'combo_2', 'combo_3', 'spell_cast', 'dodge_roll', 'victory', 'rest']),
});
const PHASES = new Set(['start', 'windup', 'strike', 'hold', 'recover', 'end']);
const EVENT_TYPES = new Set(['hit', 'sound', 'footstep', 'guard', 'release', 'cast', 'land']);
const LOOP_KINDS = new Set(['bow_draw', 'rest']);
const COMBO_KINDS = new Set(['combo_1', 'combo_2', 'combo_3']);
const CLASS_SET = new Set(CLASS_IDS);
const KIND_SET = new Set(CLIP_KINDS);
const CLIP_KEYS = ['id', 'classId', 'kind', 'nameKo', 'durationSec', 'loop',
  'blendInSec', 'blendOutSec', 'rootMotionM', 'hitWindowSec', 'cancelWindowSec',
  'iFrameWindowSec', 'keyframes', 'events'];
const ROOT_KEYS = ['forward', 'lateral', 'vertical'];
const KEYFRAME_KEYS = ['tSec', 'phase', 'rootOffsetM'];
const EVENT_KEYS = ['tSec', 'type'];
export const LIMITS = Object.freeze({
  durationSecMax: 6, blendSecMax: 0.5, rootMotionMMax: 4,
  keyframesMin: 3, keyframesMax: 12, eventsMax: 8, speedMin: 0.5, speedMax: 2,
});

// [classId, kind, nameKo, duration, forward, hitStart, hitEnd]
const ROWS = [
  ['warrior', 'combo_1', '전사 일격', 0.62, 0.7, 0.28, 0.40],
  ['warrior', 'combo_2', '전사 횡베기', 0.68, 0.8, 0.32, 0.45],
  ['warrior', 'combo_3', '전사 내려찍기', 0.92, 1.1, 0.48, 0.64],
  ['warrior', 'shield_block', '방패 막기', 0.55, 0.1, null, null],
  ['warrior', 'dodge_roll', '전사 회피 구르기', 0.72, 2.6, null, null],
  ['warrior', 'victory', '전사 승리 포즈', 1.8, 0, null, null],
  ['warrior', 'rest', '전사 휴식 포즈', 3.2, 0, null, null],
  ['rogue', 'combo_1', '도적 찌르기', 0.46, 0.8, 0.20, 0.30],
  ['rogue', 'combo_2', '도적 쌍베기', 0.52, 0.9, 0.24, 0.36],
  ['rogue', 'combo_3', '도적 급소 일격', 0.70, 1.2, 0.36, 0.48],
  ['rogue', 'dodge_roll', '도적 회피 구르기', 0.58, 2.9, null, null],
  ['rogue', 'victory', '도적 승리 포즈', 1.6, 0, null, null],
  ['rogue', 'rest', '도적 휴식 포즈', 3.0, 0, null, null],
  ['ranger', 'combo_1', '궁수 속사', 0.58, 0.1, 0.30, 0.36],
  ['ranger', 'combo_2', '궁수 연사', 0.66, 0.1, 0.34, 0.42],
  ['ranger', 'combo_3', '궁수 관통 사격', 0.88, 0.2, 0.50, 0.58],
  ['ranger', 'bow_draw', '활 시위 당기기', 1.2, 0, null, null],
  ['ranger', 'dodge_roll', '궁수 회피 구르기', 0.64, 2.7, null, null],
  ['ranger', 'victory', '궁수 승리 포즈', 1.7, 0, null, null],
  ['ranger', 'rest', '궁수 휴식 포즈', 3.1, 0, null, null],
  ['mage', 'combo_1', '마법사 마력탄', 0.66, 0.1, 0.36, 0.44],
  ['mage', 'combo_2', '마법사 화염 파동', 0.78, 0.2, 0.44, 0.54],
  ['mage', 'combo_3', '마법사 비전 폭발', 1.05, 0.2, 0.62, 0.76],
  ['mage', 'spell_cast', '마법 시전', 1.4, 0, null, null],
  ['mage', 'dodge_roll', '마법사 회피 구르기', 0.68, 2.4, null, null],
  ['mage', 'victory', '마법사 승리 포즈', 1.9, 0, null, null],
  ['mage', 'rest', '마법사 휴식 포즈', 3.4, 0, null, null],
];
const r3 = (n) => Math.round(n * 1000) / 1000;
function buildClip([classId, kind, nameKo, dur, fwd, hs, he]) {
  const combo = COMBO_KINDS.has(kind);
  const dodge = kind === 'dodge_roll';
  const hold = LOOP_KINDS.has(kind);
  const mid = combo ? hs : r3(dur * 0.45);
  const keyframes = [
    { tSec: 0, phase: 'start', rootOffsetM: 0 },
    { tSec: r3(dur * 0.3), phase: hold ? 'hold' : 'windup', rootOffsetM: r3(fwd * 0.25) },
    { tSec: mid, phase: combo ? 'strike' : (hold ? 'hold' : 'windup'), rootOffsetM: r3(fwd * 0.65) },
    { tSec: r3(dur * 0.8), phase: 'recover', rootOffsetM: r3(fwd * 0.92) },
    { tSec: dur, phase: 'end', rootOffsetM: fwd },
  ];
  const events = combo
    ? [{ tSec: hs, type: 'hit' }, { tSec: hs, type: 'sound' }]
    : kind === 'shield_block' ? [{ tSec: r3(dur * 0.3), type: 'guard' }]
    : kind === 'bow_draw' ? [{ tSec: r3(dur * 0.3), type: 'sound' }]
    : kind === 'spell_cast' ? [{ tSec: r3(dur * 0.45), type: 'cast' }, { tSec: r3(dur * 0.8), type: 'release' }]
    : dodge ? [{ tSec: r3(dur * 0.8), type: 'land' }]
    : [{ tSec: r3(dur * 0.3), type: 'sound' }];
  return Object.freeze({
    id: `${classId}_${kind}`, classId, kind, nameKo,
    durationSec: dur, loop: hold,
    blendInSec: 0.08, blendOutSec: 0.1,
    rootMotionM: Object.freeze({ forward: fwd, lateral: 0, vertical: dodge ? 0.25 : 0 }),
    hitWindowSec: combo ? Object.freeze([hs, he]) : null,
    cancelWindowSec: combo || dodge ? Object.freeze([r3(dur * 0.65), dur]) : null,
    iFrameWindowSec: dodge ? Object.freeze([r3(dur * 0.15), r3(dur * 0.7)]) : null,
    keyframes: Object.freeze(keyframes.map((k) => Object.freeze(k))),
    events: Object.freeze(events.map((e) => Object.freeze(e))),
  });
}
export const HERO_MOTION_CLIPS = Object.freeze(ROWS.map(buildClip));

// --- fail-closed snapshot helpers (never invoke accessors) ---
function snapshot(value, errors, path) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    const descs = Object.getOwnPropertyDescriptors(value);
    const out = new Array(value.length);
    for (let i = 0; i < value.length; i++) {
      const d = descs[String(i)];
      if (!d) { errors.push(`${path}:sparse`); return null; }
      if (!('value' in d)) { errors.push(`${path}:accessor`); return null; }
      out[i] = snapshot(d.value, errors, `${path}[${i}]`);
      if (errors.length) return null;
    }
    for (const k of Object.keys(descs)) {
      if (k !== 'length' && !/^(0|[1-9]\d*)$/.test(k)) { errors.push(`${path}:extra-key`); return null; }
    }
    return out;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) { errors.push(`${path}:prototype`); return null; }
  const descs = Object.getOwnPropertyDescriptors(value);
  const out = {};
  for (const k of Object.keys(descs)) {
    const d = descs[k];
    if (!('value' in d)) { errors.push(`${path}.${k}:accessor`); return null; }
    out[k] = snapshot(d.value, errors, `${path}.${k}`);
    if (errors.length) return null;
  }
  return out;
}
const isNum = (n, lo, hi) => typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi;
function exactKeys(obj, keys, errors, path) {
  const got = Object.keys(obj).sort().join(',');
  if (got !== [...keys].sort().join(',')) errors.push(`${path}:keys`);
}
function checkWindow(w, dur, errors, path) {
  if (!Array.isArray(w) || w.length !== 2 || !isNum(w[0], 0, dur) || !isNum(w[1], 0, dur) || w[0] >= w[1]) {
    errors.push(`${path}:window`);
  }
}

export function validateClip(input) {
  const errors = [];
  const clip = snapshot(input, errors, 'clip');
  if (errors.length || clip === null || typeof clip !== 'object' || Array.isArray(clip)) {
    return { ok: false, errors: errors.length ? errors : ['clip:not-object'] };
  }
  exactKeys(clip, CLIP_KEYS, errors, 'clip');
  if (!CLASS_SET.has(clip.classId)) errors.push('classId:unregistered');
  if (!KIND_SET.has(clip.kind)) errors.push('kind:unregistered');
  if (clip.id !== `${clip.classId}_${clip.kind}`) errors.push('id:mismatch');
  if (typeof clip.nameKo !== 'string' || !/[가-힣]/.test(clip.nameKo) || /[A-Za-z]/.test(clip.nameKo)
      || clip.nameKo.length < 2 || clip.nameKo.length > 24) errors.push('nameKo:invalid');
  const dur = clip.durationSec;
  if (!isNum(dur, 0.2, LIMITS.durationSecMax)) errors.push('durationSec:range');
  if (typeof clip.loop !== 'boolean' || clip.loop !== LOOP_KINDS.has(clip.kind)) errors.push('loop:kind-mismatch');
  for (const f of ['blendInSec', 'blendOutSec']) {
    if (!isNum(clip[f], 0, LIMITS.blendSecMax) || (isNum(dur, 0, 99) && clip[f] >= dur / 2)) {
      errors.push(`${f}:range`);
    }
  }
  const rm = clip.rootMotionM;
  if (rm === null || typeof rm !== 'object' || Array.isArray(rm)) errors.push('rootMotionM:not-object');
  else {
    exactKeys(rm, ROOT_KEYS, errors, 'rootMotionM');
    for (const f of ROOT_KEYS) if (!isNum(rm[f], -LIMITS.rootMotionMMax, LIMITS.rootMotionMMax)) errors.push(`rootMotionM.${f}:range`);
  }
  const combo = COMBO_KINDS.has(clip.kind);
  if (combo) checkWindow(clip.hitWindowSec, dur, errors, 'hitWindowSec');
  else if (clip.hitWindowSec !== null) errors.push('hitWindowSec:must-be-null');
  if (combo || clip.kind === 'dodge_roll') checkWindow(clip.cancelWindowSec, dur, errors, 'cancelWindowSec');
  else if (clip.cancelWindowSec !== null) errors.push('cancelWindowSec:must-be-null');
  if (clip.kind === 'dodge_roll') checkWindow(clip.iFrameWindowSec, dur, errors, 'iFrameWindowSec');
  else if (clip.iFrameWindowSec !== null) errors.push('iFrameWindowSec:must-be-null');

  const kf = clip.keyframes;
  if (!Array.isArray(kf) || kf.length < LIMITS.keyframesMin || kf.length > LIMITS.keyframesMax) {
    errors.push('keyframes:count');
  } else {
    let prev = -Infinity;
    kf.forEach((k, i) => {
      if (k === null || typeof k !== 'object' || Array.isArray(k)) { errors.push(`keyframes[${i}]:not-object`); return; }
      exactKeys(k, KEYFRAME_KEYS, errors, `keyframes[${i}]`);
      if (!isNum(k.tSec, 0, dur) || k.tSec <= prev) errors.push(`keyframes[${i}].tSec:order`);
      prev = k.tSec;
      if (!PHASES.has(k.phase)) errors.push(`keyframes[${i}].phase:unregistered`);
      if (!isNum(k.rootOffsetM, -LIMITS.rootMotionMMax, LIMITS.rootMotionMMax)) errors.push(`keyframes[${i}].rootOffsetM:range`);
    });
    if (kf[0]?.tSec !== 0 || kf[kf.length - 1]?.tSec !== dur) errors.push('keyframes:span');
    if (kf[0]?.phase !== 'start' || kf[kf.length - 1]?.phase !== 'end') errors.push('keyframes:endpoints');
  }
  const ev = clip.events;
  if (!Array.isArray(ev) || ev.length > LIMITS.eventsMax) errors.push('events:count');
  else {
    let prev = -Infinity;
    ev.forEach((e, i) => {
      if (e === null || typeof e !== 'object' || Array.isArray(e)) { errors.push(`events[${i}]:not-object`); return; }
      exactKeys(e, EVENT_KEYS, errors, `events[${i}]`);
      if (!isNum(e.tSec, 0, dur) || e.tSec < prev) errors.push(`events[${i}].tSec:order`);
      prev = e.tSec;
      if (!EVENT_TYPES.has(e.type)) errors.push(`events[${i}].type:unregistered`);
    });
    const hits = ev.filter((e) => e && e.type === 'hit');
    if (combo && (hits.length !== 1 || hits[0].tSec !== clip.hitWindowSec?.[0])) errors.push('events:hit-mismatch');
    if (!combo && hits.length) errors.push('events:hit-forbidden');
  }
  return { ok: errors.length === 0, errors };
}

export function validateCatalog(input = HERO_MOTION_CLIPS) {
  const errors = [];
  const clips = snapshot(input, errors, 'catalog');
  if (errors.length || !Array.isArray(clips)) return { ok: false, errors: errors.length ? errors : ['catalog:not-array'] };
  if (clips.length === 0) errors.push('catalog:empty');
  const seen = new Set();
  const byClass = new Map(CLASS_IDS.map((c) => [c, new Set()]));
  clips.forEach((clip, i) => {
    const r = validateClip(clip);
    if (!r.ok) errors.push(...r.errors.map((e) => `[${i}]${e}`));
    if (clip && typeof clip === 'object') {
      if (seen.has(clip.id)) errors.push(`duplicate:${clip.id}`);
      seen.add(clip.id);
      if (byClass.has(clip.classId)) {
        if (byClass.get(clip.classId).has(clip.kind)) errors.push(`duplicate-kind:${clip.id}`);
        byClass.get(clip.classId).add(clip.kind);
      }
    }
  });
  for (const classId of CLASS_IDS) {
    for (const kind of REQUIRED_KINDS_BY_CLASS[classId]) {
      if (!byClass.get(classId).has(kind)) errors.push(`missing:${classId}_${kind}`);
    }
    for (const kind of byClass.get(classId)) {
      if (!REQUIRED_KINDS_BY_CLASS[classId].includes(kind)) errors.push(`unexpected:${classId}_${kind}`);
    }
  }
  return { ok: errors.length === 0, errors, count: clips.length };
}

export function getClip(classId, kind) {
  if (!CLASS_SET.has(classId) || !KIND_SET.has(kind)) return null;
  return HERO_MOTION_CLIPS.find((c) => c.classId === classId && c.kind === kind) ?? null;
}
export function listClips(classId) {
  if (classId !== undefined && !CLASS_SET.has(classId)) return null;
  return HERO_MOTION_CLIPS.filter((c) => classId === undefined || c.classId === classId);
}

// Scale timing exactly once; hit judgement stays with the combat clock.
export function planClip(classId, kind, speed = 1) {
  const clip = getClip(classId, kind);
  if (!clip || !isNum(speed, LIMITS.speedMin, LIMITS.speedMax)) return null;
  const scale = (w) => (w === null ? null : [r3(w[0] / speed), r3(w[1] / speed)]);
  return Object.freeze({
    id: clip.id, classId, kind, speed,
    durationSec: r3(clip.durationSec / speed), loop: clip.loop,
    blendInSec: r3(clip.blendInSec / speed), blendOutSec: r3(clip.blendOutSec / speed),
    hitWindowSec: scale(clip.hitWindowSec),
    cancelWindowSec: scale(clip.cancelWindowSec),
    iFrameWindowSec: scale(clip.iFrameWindowSec),
    timingScaledOnce: true,
    judgementAuthority: 'existing-combat-clock',
  });
}

export function sampleClip(classId, kind, tSec) {
  const clip = getClip(classId, kind);
  if (!clip || !isNum(tSec, 0, clip.durationSec)) return null;
  let current = clip.keyframes[0];
  for (const k of clip.keyframes) if (k.tSec <= tSec) current = k;
  return Object.freeze({
    id: clip.id, tSec, phase: current.phase, rootOffsetM: current.rootOffsetM,
    inHitWindow: clip.hitWindowSec !== null && tSec >= clip.hitWindowSec[0] && tSec < clip.hitWindowSec[1],
    inIFrames: clip.iFrameWindowSec !== null && tSec >= clip.iFrameWindowSec[0] && tSec < clip.iFrameWindowSec[1],
  });
}
