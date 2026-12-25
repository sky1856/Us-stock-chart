// darkchoco_skel_v47.js — 《다크 솔트》 다크초코 3D 엔진 v4.7 「SKELETAL GLB 관절 애니메이션 · 무기/방패 소켓 모듈」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 박지훈 님 지시: "거대 상용급 1단계" — DARK ENGINE v4.7 ① GLB 관절 애니메이션(AnimationMixer 크로스페이드)
//   + ② 본 소켓 부착 시스템(무기·방패·투구·망토). 본편(dungeon3d.js·index.html) 무수정 독립 모듈.
//
//  ■ ① createSkelAnimRig(THREE, rootObject, clips, opts) — THREE.AnimationMixer 래핑 상태 머신
//    · 상태 8종: idle · walk · run · attack · skill · hit · dodge · dead (v4.6 ANIM_STATES 와 동일 규약).
//    · 클립 자동 매핑 — 대소문자/구분자 무시 정규화('Idle'/'idle_loop'/'R_Attack' 등) + 별칭(CLIP_ALIASES).
//      opts.clipNames 로 상태별 클립 이름을 명시 지정할 수도 있다.
//    · walk 클립 부재 시 run 클립을 clone() 해 timeScale 0.65 로 자동 대체(walkFallback).
//    · T포즈 방지 — 생성 직후 초기 액션 reset().play() 후 mixer.update(0) 즉시 적용(initialPoseApplied).
//    · crossFadeTo(nextState, duration, opts) — next.reset().setEffectiveTimeScale().setEffectiveWeight(1).play()
//      후 prev.crossFadeTo(next, dur, warp). stop() 금지(가중치 합 1 유지 → T포즈 프레임 0).
//      walk↔run 은 warp=true(단, walk 대체 클립이면 warp off). 원샷(attack/skill/hit/dodge) 종료 시
//      mixer 'finished' 이벤트 + update() 시간 판정(이중 보완)으로 보행 상태(desiredLoco)에 자동 복귀.
//      dead 는 종결(hold · clampWhenFinished) — force 없이 이탈 불가(v4.6 규약 호환).
//    · update(dt, { speed, hitstopMs }) — speed 로 idle/walk/run 자동 전환, 속도 연동 timeScale(발 미끄러짐 보정).
//      히트스탑은 mixer.timeScale = 0 으로 동결 후 해제 시 원래 timeScale 로 복원(프레임 중 해제는 잔여 비율).
//    · dispose() — mixer.stopAllAction() + mixer.uncacheRoot(root). 이후 모든 메서드 fail-closed.
//
//  ■ ② 본 소켓 — findSkeletonSockets(THREE, root, opts) · attachToSocket · detachSocket · detachAllSockets
//    · GLB Skeleton/Bones 이름 패턴으로 소켓 본 자동 탐지 — hand_r(RightHand 등) · hand_l · weapon_r ·
//      shield · head · spine/chest · back. 대소문자/구분자 무시, exact → endsWith → includes 3단 매칭.
//    · 미탐지 소켓은 폴백 더미 본(THREE.Bone · userData.socketDummy) 자동 생성 — 정면(+Z)·신장 약 1.7m 기준
//      DUMMY_LAYOUT 근사 위치. weapon_r 은 hand_r, shield 는 hand_l 에 잇고, back 은 spine 에 잇는다.
//    · attachToSocket(rig|socketSet, slot, mesh, { position|offset, rotation|quaternion, scale, keepLocal }) —
//      본 로컬 좌표에 부착. 장착 대상이 본의 조상이면 순환 부모 그래프가 되므로 거부(null).
//      새 장비의 bone.add 성공 후에만 같은 슬롯의 이전 부착물을 원래 부모·로컬 변환으로 안전 복원 후 교체
//      (실패 시 기존 장비·슬롯 유지, 새 장비는 호출 전 상태로 원상복구).
//      다른 슬롯에 붙어 있던 메쉬를 다시 붙이면 최초 previous(원래 부모·변환)를 보존한 채 그 슬롯 기록을 정리한다.
//    · detachSocket(rig|socketSet, slot|object|attachment, { restore }) — 분리 후 원래 부모·변환 복원.
//
//  · 외부 의존 없음(THREE 는 인자 주입 · r147 호환). 난수·실시간 시계·DOM 전역 접근 없음(결정론 · Node 100%).
//  · 입력 객체는 수정하지 않고 비정상 입력은 전부 fail-closed(null/false · 예외 없음).
//  · 상태 규약 호환: v4.6 darkchoco_audio_anim_v46.js 의 ANIM_STATES · locomotionForSpeed · hitstop_clock 재사용.
//  · 검증: qa/test_darkchoco_skel_v47.js (Node · 실제 r147 three.min.js)
//          qa/skel_v47_preview.html + qa/smoke_darkchoco_skel_v47.py (실제 WebGL 스킨드 렌더 1컷)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

import {
  ANIM_STATES as V46_ANIM_STATES,
  ANIM_CLIPS as V46_ANIM_CLIPS,
  LOCO_DEFAULTS as V46_LOCO_DEFAULTS,
  locomotionForSpeed,
} from './darkchoco_audio_anim_v46.js';
import { stepHitstop, requestHitstop } from './hitstop_clock.js';

export const MODULE_ID = 'darkchoco_skel_v47';
export const MODULE_VERSION = '47.0.0';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/* ════════════════════════════════════════════════════════════════════════════
   0. 상태 · 기본값 · 전환 시간표 (v4.6 규약 호환)
   ════════════════════════════════════════════════════════════════════════════ */

/** 상태 8종 — v4.6 ANIM_STATES 와 동일 순서·이름. */
export const SKEL_STATES = Object.freeze(V46_ANIM_STATES.slice());
export const LOCO_STATES = Object.freeze(['idle', 'walk', 'run']);
/** 원샷(종료 시 보행 상태 자동 복귀). */
export const ONESHOT_STATES = Object.freeze(['attack', 'skill', 'hit', 'dodge']);
/** 종결(hold · clampWhenFinished · force 없이 이탈 불가). */
export const HOLD_STATES = Object.freeze(['dead']);

export const SKEL_DEFAULTS = Object.freeze({
  initial: 'idle',
  walkFallbackTimeScale: 0.65,   // walk 부재 시 run 클립 재생 배속
  walkSpeed: 1.7,                // 걷기 기준 속도(m/s)
  runSpeed: 4.3,                 // 달리기 기준 속도(m/s)
  walkMinSpeed: V46_LOCO_DEFAULTS.walkMinSpeed,
  runMinSpeed: V46_LOCO_DEFAULTS.runMinSpeed,
  minSpeedScale: 0.6,
  maxSpeedScale: 1.6,
  maxSpeed: 30,
  maxDt: 0.25,
  maxFade: 2,
  defaultFade: 0.15,
  maxHitstopMs: 2000,
  maxClips: 256,
});

/** 상태 전환 크로스페이드 시간표(s). exact → '{from}>*' → '*>{to}' → defaultFade 순으로 조회. */
export const TRANSITION_TIMES = Object.freeze({
  'idle>walk': 0.18,
  'walk>idle': 0.20,
  'walk>run': 0.22,
  'run>walk': 0.22,
  'idle>run': 0.18,
  'run>idle': 0.25,
  '*>attack': 0.10,
  '*>skill': 0.10,
  '*>hit': 0.06,
  '*>dodge': 0.08,
  '*>dead': 0.12,
  'attack>*': 0.18,
  'skill>*': 0.20,
  'hit>*': 0.14,
  'dodge>*': 0.12,
  'dead>*': 0.20,
});

/** 클립 이름 정규화 — 소문자 + 영숫자/한글만 남긴다. 'Right Hand' → 'righthand', 'R_Attack' → 'rattack'. */
export function normalizeClipName(name) {
  return typeof name === 'string' ? name.toLowerCase().replace(/[^a-z0-9\uac00-\ud7a3]/g, '') : '';
}

/* 정규화된 클립 별칭 — 우선순위 순. (상태 간 중복 없음 · walk←run 대체는 코드에서 처리) */
const aliases = (list) => Object.freeze(list.map((s) => normalizeClipName(s)));
export const CLIP_ALIASES = Object.freeze({
  idle: aliases(['idle', 'idle01', 'idle1', 'idleloop', 'breathing', 'breath', 'stand', 'wait', '대기']),
  walk: aliases(['walk', 'walking', 'walkforward', 'walkcycle', 'stride', 'jog']),
  run: aliases(['run', 'running', 'runforward', 'runcycle', 'sprint']),
  attack: aliases(['attack', 'attack1', 'attack01', 'attacklight', 'melee', 'slash', 'swing', 'strike']),
  skill: aliases(['skill', 'skill1', 'skill01', 'cast', 'casting', 'spell', 'ability', 'special']),
  hit: aliases(['hit', 'hurt', 'damage', 'stagger', 'hitreact', 'takehit', 'impact']),
  dodge: aliases(['dodge', 'roll', 'evade', 'dash', 'sidestep']),
  dead: aliases(['dead', 'death', 'die', 'dying', 'death1', 'ko', 'defeat']),
});

/**
 * 전환 크로스페이드 시간 조회(순수). from/to 가 상태 8종이 아니면 '*' 취급.
 */
export function transitionTime(from, to) {
  const a = SKEL_STATES.includes(from) ? from : '*';
  const b = SKEL_STATES.includes(to) ? to : '*';
  const k1 = a + '>' + b;
  if (Object.prototype.hasOwnProperty.call(TRANSITION_TIMES, k1)) return TRANSITION_TIMES[k1];
  const k2 = a + '>*';
  if (Object.prototype.hasOwnProperty.call(TRANSITION_TIMES, k2)) return TRANSITION_TIMES[k2];
  const k3 = '*>' + b;
  if (Object.prototype.hasOwnProperty.call(TRANSITION_TIMES, k3)) return TRANSITION_TIMES[k3];
  return SKEL_DEFAULTS.defaultFade;
}

/**
 * 클립 배열 → 상태별 매핑(순수). 상태당 클립 1개, 한 클립은 한 상태에만 배정.
 * opts: { clipNames: { idle: 'MyIdle', ... } }
 * 반환: { map: {state: clip|null}, matchedBy: {state: name}, unmatched: [name] }
 */
export function mapClipsToStates(clips, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const list = Array.isArray(clips) ? clips : [];
  const overrides = o.clipNames && typeof o.clipNames === 'object' ? o.clipNames : null;

  const entries = [];
  for (let i = 0; i < list.length && entries.length < SKEL_DEFAULTS.maxClips; i += 1) {
    const c = list[i];
    if (!c || typeof c !== 'object') continue;
    const rawName = typeof c.name === 'string' ? c.name : '';
    entries.push({ clip: c, rawName, norm: normalizeClipName(rawName) });
  }

  const map = {};
  const matchedBy = {};
  const used = new Set();
  for (let s = 0; s < SKEL_STATES.length; s += 1) { map[SKEL_STATES[s]] = null; matchedBy[SKEL_STATES[s]] = null; }

  // 1) 명시 지정(opts.clipNames) — 정확 일치 우선, 정규화 일치 차선
  if (overrides) {
    for (let s = 0; s < SKEL_STATES.length; s += 1) {
      const st = SKEL_STATES[s];
      const want = typeof overrides[st] === 'string' ? overrides[st] : null;
      if (!want) continue;
      const wn = normalizeClipName(want);
      let hit = null;
      for (let pass = 0; pass < 2 && !hit; pass += 1) {
        for (let i = 0; i < entries.length; i += 1) {
          const e = entries[i];
          if (used.has(e.clip)) continue;
          if (pass === 0 ? e.rawName === want : (wn && e.norm === wn)) { hit = e; break; }
        }
      }
      if (hit) { map[st] = hit.clip; matchedBy[st] = hit.rawName; used.add(hit.clip); }
    }
  }

  // 2) 별칭 매칭 — exact → endsWith → includes (별칭 순서 우선)
  for (let s = 0; s < SKEL_STATES.length; s += 1) {
    const st = SKEL_STATES[s];
    if (map[st]) continue;
    const list2 = CLIP_ALIASES[st];
    let found = null;
    for (let pass = 0; pass < 3 && !found; pass += 1) {
      for (let a = 0; a < list2.length && !found; a += 1) {
        const al = list2[a];
        if (!al) continue;
        for (let i = 0; i < entries.length; i += 1) {
          const e = entries[i];
          if (used.has(e.clip) || !e.norm) continue;
          const hit = pass === 0 ? e.norm === al : (pass === 1 ? e.norm.endsWith(al) : e.norm.includes(al));
          if (hit) { found = e; break; }
        }
      }
    }
    if (found) { map[st] = found.clip; matchedBy[st] = found.rawName; used.add(found.clip); }
  }

  const unmatched = [];
  for (let i = 0; i < entries.length; i += 1) if (!used.has(entries[i].clip)) unmatched.push(entries[i].rawName);
  return { map, matchedBy, unmatched };
}

/* ════════════════════════════════════════════════════════════════════════════
   1. SKELETAL ANIMATION RIG — THREE.AnimationMixer 상태 머신
   ════════════════════════════════════════════════════════════════════════════ */

/**
 * 스켈레탈 GLB 애니메이션 리그 생성.
 * @param {object} THREE  Three.js r147 전역(또는 동등 API). AnimationMixer 필수.
 * @param {object} rootObject  SkinnedMesh/Bone 을 포함한 Object3D 루트(믹서 루트와 동일).
 * @param {Array} clips  AnimationClip 배열.
 * @param {object} opts  { initial, clipNames, walkFallback, walkFallbackTimeScale, walkSpeed, runSpeed,
 *                         walkMinSpeed, runMinSpeed, timeScale, keepInitialPose?, onStateChange(ev),
 *                         sockets(기본 true), socketOpts }
 * @returns {object|null} rig | null(fail-closed)
 */
export function createSkelAnimRig(THREE, rootObject, clips, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  if (!THREE || typeof THREE !== 'object' || typeof THREE.AnimationMixer !== 'function') return null;
  if (!rootObject || typeof rootObject !== 'object' || rootObject.isObject3D !== true) return null;

  let mixer = null;
  try { mixer = new THREE.AnimationMixer(rootObject); } catch { return null; }
  if (!mixer || typeof mixer.update !== 'function' || typeof mixer.clipAction !== 'function') return null;

  const clipList = Array.isArray(clips) ? clips.slice() : [];
  const mapping = mapClipsToStates(clipList, o);

  const actions = {};
  const clipInfo = {};
  for (let s = 0; s < SKEL_STATES.length; s += 1) { actions[SKEL_STATES[s]] = null; clipInfo[SKEL_STATES[s]] = null; }

  const walkFallbackTS = isNum(o.walkFallbackTimeScale)
    ? clamp(o.walkFallbackTimeScale, 0.05, 3) : SKEL_DEFAULTS.walkFallbackTimeScale;
  const walkSpeed = isNum(o.walkSpeed) && o.walkSpeed > 0 ? clamp(o.walkSpeed, 0.1, 20) : SKEL_DEFAULTS.walkSpeed;
  const runSpeed = isNum(o.runSpeed) && o.runSpeed > 0 ? clamp(o.runSpeed, 0.2, 30) : SKEL_DEFAULTS.runSpeed;
  const locoSettings = {
    walkMinSpeed: isNum(o.walkMinSpeed) ? Math.max(0, o.walkMinSpeed) : SKEL_DEFAULTS.walkMinSpeed,
    runMinSpeed: isNum(o.runMinSpeed) ? Math.max(0, o.runMinSpeed) : SKEL_DEFAULTS.runMinSpeed,
  };
  const baseMixerScale = isNum(o.timeScale) && o.timeScale > 0 ? clamp(o.timeScale, 0.05, 4) : 1;
  const maxDt = isNum(o.maxDt) && o.maxDt > 0 ? clamp(o.maxDt, 0.01, 1) : SKEL_DEFAULTS.maxDt;
  const maxFade = isNum(o.maxFade) && o.maxFade >= 0 ? clamp(o.maxFade, 0, 10) : SKEL_DEFAULTS.maxFade;
  const minSpeedScale = isNum(o.minSpeedScale) ? clamp(o.minSpeedScale, 0.05, 2) : SKEL_DEFAULTS.minSpeedScale;
  const maxSpeedScale = isNum(o.maxSpeedScale) ? clamp(o.maxSpeedScale, 0.1, 4) : SKEL_DEFAULTS.maxSpeedScale;
  const maxHitstopMs = isNum(o.maxHitstopMs) ? clamp(o.maxHitstopMs, 0, 10000) : SKEL_DEFAULTS.maxHitstopMs;
  const onStateChange = typeof o.onStateChange === 'function' ? o.onStateChange : null;

  const LOOP_ONCE = typeof THREE.LoopOnce === 'number' ? THREE.LoopOnce : 2200;
  const LOOP_REPEAT = typeof THREE.LoopRepeat === 'number' ? THREE.LoopRepeat : 2201;

  function configureAction(action, state) {
    if (!action) return;
    const hold = ONESHOT_STATES.includes(state) || HOLD_STATES.includes(state);
    try {
      if (typeof action.setLoop === 'function') action.setLoop(hold ? LOOP_ONCE : LOOP_REPEAT, hold ? 1 : Infinity);
    } catch { /* 목 환경 무시 */ }
    try { action.clampWhenFinished = hold; } catch { /* noop */ }
  }

  /* ── 클립 → 액션 ── */
  for (let s = 0; s < SKEL_STATES.length; s += 1) {
    const st = SKEL_STATES[s];
    const clip = mapping.map[st];
    if (!clip) continue;
    let action = null;
    try { action = mixer.clipAction(clip); } catch { action = null; }
    if (!action) continue;
    configureAction(action, st);
    if (typeof action.setEffectiveTimeScale === 'function') { try { action.setEffectiveTimeScale(1); } catch { /* noop */ } }
    actions[st] = action;
    clipInfo[st] = { name: typeof clip.name === 'string' ? clip.name : '', clip, fallback: false, baseTimeScale: 1 };
  }

  /* ── walk 부재 → run 클립 clone ×0.65 대체 ── */
  let walkFallback = false;
  if (!actions.walk && actions.run && o.walkFallback !== false) {
    const runClip = clipInfo.run.clip;
    if (runClip && typeof runClip.clone === 'function') {
      let walkClip = null;
      try { walkClip = runClip.clone(); if (walkClip) walkClip.name = 'Walk__RunFallback'; } catch { walkClip = null; }
      if (walkClip) {
        let action = null;
        try { action = mixer.clipAction(walkClip); } catch { action = null; }
        if (action && action !== actions.run) {
          configureAction(action, 'walk');
          if (typeof action.setEffectiveTimeScale === 'function') {
            try { action.setEffectiveTimeScale(walkFallbackTS); } catch { /* noop */ }
          }
          actions.walk = action;
          walkFallback = true;
          clipInfo.walk = { name: clipInfo.run.name, clip: walkClip, fallback: true, baseTimeScale: walkFallbackTS };
        }
      }
    }
  }

  /* ── 상태 변수 ── */
  const FALLBACK_ORDER = ['idle', 'run', 'walk', 'attack', 'skill', 'hit', 'dodge', 'dead'];
  let state = SKEL_STATES.includes(o.initial) ? o.initial : SKEL_DEFAULTS.initial;
  let current = actions[state] || null;
  if (!current) {
    for (let s = 0; s < FALLBACK_ORDER.length; s += 1) {
      if (actions[FALLBACK_ORDER[s]]) { state = FALLBACK_ORDER[s]; current = actions[state]; break; }
    }
  }
  let prevState = state;
  let stateTime = 0;
  let animTime = 0;
  let transitions = 0;
  let speed = 0;
  let desiredLoco = LOCO_STATES.includes(state) ? state : 'idle';
  let hitstopMs = 0;
  let frozen = false;
  let frameScale = 1;
  let returnState = null;
  let returnBlend = SKEL_DEFAULTS.defaultFade;
  let disposed = false;
  let initialPoseApplied = false;

  /* ── 소켓 자동 탐지 ── */
  let sockets = null;
  if (o.sockets !== false) {
    try { sockets = findSkeletonSockets(THREE, rootObject, o.socketOpts && typeof o.socketOpts === 'object' ? o.socketOpts : {}); } catch { sockets = null; }
  }
  const attachments = sockets ? sockets.attachments : {};

  function safeCall(fn, ...args) { try { return fn(...args); } catch { return undefined; } }

  function defaultReturnFor(st) {
    const c = V46_ANIM_CLIPS[st];
    return c && isNum(c.returnBlend) ? clamp(c.returnBlend, 0, maxFade) : SKEL_DEFAULTS.defaultFade;
  }

  function emitChange(ev) {
    if (onStateChange) safeCall(onStateChange, ev);
  }

  /* ── T포즈 방지: 초기 액션 즉시 적용 ── */
  if (current) {
    safeCall(() => {
      current.reset();
      current.enabled = true;
      if (typeof current.setEffectiveWeight === 'function') current.setEffectiveWeight(1);
      if (typeof current.setEffectiveTimeScale === 'function') current.setEffectiveTimeScale(clipInfo[state].baseTimeScale);
      current.play();
    });
  }
  safeCall(() => { mixer.timeScale = baseMixerScale; mixer.update(0); initialPoseApplied = true; });

  /* ── finished 이벤트: 원샷 종료 → 보행 복귀 ── */
  function finishOneShot(fromState) {
    if (disposed) return false;
    let target = returnState && actions[returnState] ? returnState : null;
    returnState = null;
    if (!target) {
      if (actions[desiredLoco]) target = desiredLoco;
      else if (actions.idle) target = 'idle';
      else if (actions.walk) target = 'walk';
      else if (actions.run) target = 'run';
    }
    const blend = isNum(returnBlend) ? returnBlend : defaultReturnFor(fromState);
    returnBlend = SKEL_DEFAULTS.defaultFade;
    if (!target) return false;
    return crossFadeTo(target, blend, { warp: false });
  }

  function onFinished(ev) {
    if (disposed || !ev) return;
    const act = ev.action;
    if (!act) return;
    for (let s = 0; s < SKEL_STATES.length; s += 1) {
      const st = SKEL_STATES[s];
      if (actions[st] === act && ONESHOT_STATES.includes(st) && state === st) { finishOneShot(st); break; }
    }
  }
  if (typeof mixer.addEventListener === 'function') safeCall(() => mixer.addEventListener('finished', onFinished));

  /* ════════════════════════ 공개 메서드 ════════════════════════ */

  /**
   * 상태 전환 — 부드러운 크로스페이드.
   * @param {string} nextState  SKEL_STATES 중 하나
   * @param {number} [duration] 초(생략 시 TRANSITION_TIMES)
   * @param {object} [xOpts]    { warp, sync, force, returnState, returnBlend }
   * @returns {boolean}
   */
  function crossFadeTo(nextState, duration, xOpts) {
    if (disposed) return false;
    if (!SKEL_STATES.includes(nextState)) return false;
    const next = actions[nextState];
    if (!next) return false;
    const xo = xOpts && typeof xOpts === 'object' ? xOpts : {};
    if (state === 'dead' && nextState !== 'dead' && !xo.force) return false;

    const same = nextState === state;
    if (same) {
      const loopLike = LOCO_STATES.includes(nextState) || HOLD_STATES.includes(nextState);
      if (loopLike && !xo.force) return false;         // 루프 재진입 · dead 중복 무시
      // 원샷 재시작(연타 공격) — 같은 액션 reset 후 처음부터
      safeCall(() => {
        next.reset();
        next.enabled = true;
        if (typeof next.setEffectiveTimeScale === 'function') next.setEffectiveTimeScale(clipInfo[nextState].baseTimeScale);
        if (typeof next.setEffectiveWeight === 'function') next.setEffectiveWeight(1);
        next.play();
      });
      stateTime = 0;
      returnState = SKEL_STATES.includes(xo.returnState) ? xo.returnState : null;
      returnBlend = isNum(xo.returnBlend) ? clamp(xo.returnBlend, 0, maxFade) : defaultReturnFor(nextState);
      transitions += 1;
      safeCall(() => mixer.update(0));
      emitChange({ type: 'restart', from: state, to: nextState, duration: 0 });
      return true;
    }

    let dur = isNum(duration) ? clamp(duration, 0, maxFade) : transitionTime(state, nextState);
    if (!isNum(dur)) dur = SKEL_DEFAULTS.defaultFade;

    const prev = current;
    safeCall(() => {
      next.reset();
      next.enabled = true;
      if (typeof next.setEffectiveTimeScale === 'function') next.setEffectiveTimeScale(clipInfo[nextState].baseTimeScale);
      if (typeof next.setEffectiveWeight === 'function') next.setEffectiveWeight(1);
      next.play();
    });

    const walkRunPair = (state === 'walk' && nextState === 'run') || (state === 'run' && nextState === 'walk');
    const fallbackSide = walkFallback && (state === 'walk' || nextState === 'walk');
    const wantWarp = xo.warp !== undefined ? !!xo.warp : walkRunPair;
    const warp = !!(wantWarp && walkRunPair && !fallbackSide && prev && prev !== next);

    if (prev && prev !== next) {
      if (xo.sync && typeof next.syncWith === 'function' && typeof prev.timeScale === 'number' && prev.timeScale > 0) {
        safeCall(() => next.syncWith(prev));
        if (typeof next.setEffectiveTimeScale === 'function') safeCall(() => next.setEffectiveTimeScale(clipInfo[nextState].baseTimeScale));
      }
      if (typeof prev.crossFadeTo === 'function') safeCall(() => prev.crossFadeTo(next, dur, warp));
      else {
        if (typeof next.fadeIn === 'function') safeCall(() => next.fadeIn(dur));
        if (typeof prev.fadeOut === 'function') safeCall(() => prev.fadeOut(dur));
      }
    }

    prevState = state;
    state = nextState;
    current = next;
    stateTime = 0;
    returnState = SKEL_STATES.includes(xo.returnState) ? xo.returnState : null;
    returnBlend = isNum(xo.returnBlend) ? clamp(xo.returnBlend, 0, maxFade) : defaultReturnFor(nextState);
    if (LOCO_STATES.includes(nextState)) desiredLoco = nextState;
    transitions += 1;
    safeCall(() => mixer.update(0));   // 가중치·포즈 즉시 반영(0프레임 깜빡임 방지 · 페이드 시작 시 sum=1)
    emitChange({ type: 'transition', from: prevState, to: nextState, duration: dur, warp });
    return true;
  }

  /** 원샷 상태(attack/skill/hit/dodge) 진입 편의 함수. */
  function playOnce(nextState, xOpts) {
    if (!ONESHOT_STATES.includes(nextState)) return false;
    return crossFadeTo(nextState, undefined, xOpts);
  }

  /** 히트스탑 요청(ms) — 기존 잔여와 최댓값(v4.6 hitstop_clock.requestHitstop). */
  function addHitstop(ms) {
    if (disposed || !isNum(ms) || ms <= 0) return hitstopMs;
    hitstopMs = requestHitstop(hitstopMs, clamp(ms, 0, maxHitstopMs));
    return hitstopMs;
  }

  /** 보행 속도만 갱신(다음 update 의 자동 보행 전환에 반영). */
  function setSpeed(v) {
    if (!isNum(v)) return speed;
    speed = clamp(v, 0, SKEL_DEFAULTS.maxSpeed);
    desiredLoco = locomotionForSpeed(speed, locoSettings);
    return speed;
  }

  /**
   * 1프레임 진행.
   * @param {number} dt 초
   * @param {object} [uOpts] { speed, hitstopMs, autoLocomotion }
   */
  function update(dt, uOpts) {
    if (disposed) return rig;
    const u = uOpts && typeof uOpts === 'object' ? uOpts : {};
    const rawDt = isNum(dt) ? clamp(dt, 0, maxDt) : 0;

    if (isNum(u.speed)) {
      speed = clamp(u.speed, 0, SKEL_DEFAULTS.maxSpeed);
      desiredLoco = locomotionForSpeed(speed, locoSettings);
    }
    if (isNum(u.hitstopMs) && u.hitstopMs > 0) hitstopMs = requestHitstop(hitstopMs, clamp(u.hitstopMs, 0, maxHitstopMs));

    /* ── 히트스탑 — mixer.timeScale = 0 동결 → 해제 시 원복 ── */
    let scale = 1;
    if (hitstopMs > 0) {
      if (rawDt > 0) {
        const hs = stepHitstop(hitstopMs, rawDt);
        hitstopMs = hs.hitstopT < 1e-6 ? 0 : hs.hitstopT;
        scale = clamp(hs.scale, 0, 1);
      } else {
        scale = 0;
      }
    }
    frameScale = scale;
    frozen = scale <= 1e-12 && (rawDt > 0 || hitstopMs > 0);

    const animDt = rawDt * scale;
    stateTime += animDt;
    animTime += animDt;

    safeCall(() => { mixer.timeScale = baseMixerScale * scale; });
    safeCall(() => { mixer.update(rawDt); });

    const autoLoco = u.autoLocomotion !== false;
    if (autoLoco && LOCO_STATES.includes(state) && desiredLoco !== state && actions[desiredLoco]) {
      crossFadeTo(desiredLoco);
    }

    /* ── 원샷 시간 판정( finished 이벤트를 받지 못한 환경 보완 ) ── */
    if (current && ONESHOT_STATES.includes(state)) {
      const clip = typeof current.getClip === 'function' ? safeCall(() => current.getClip()) : (clipInfo[state] && clipInfo[state].clip);
      const dur = clip && isNum(clip.duration) ? clip.duration : 0;
      const actTime = isNum(current.time) ? current.time : 0;
      if (dur > 0 && (stateTime >= dur - 1e-6 || actTime >= dur - 1e-4)) finishOneShot(state);
    }

    /* ── 속도 연동 timeScale(페이드 완료 후에만 · warp 덮어쓰기 방지) ── */
    const cur = current;
    if (cur && (state === 'walk' || state === 'run')) {
      const w = typeof cur.getEffectiveWeight === 'function' ? safeCall(() => cur.getEffectiveWeight()) : 1;
      if (isNum(w) && w > 0.999) {
        const baseSpeed = state === 'walk' ? walkSpeed : runSpeed;
        const baseScale = clipInfo[state] ? clipInfo[state].baseTimeScale : 1;
        let ts = baseScale;
        if (speed > 0 && baseSpeed > 0) ts = baseScale * clamp(speed / baseSpeed, minSpeedScale, maxSpeedScale);
        if (typeof cur.setEffectiveTimeScale === 'function' && Math.abs((isNum(cur.timeScale) ? cur.timeScale : 0) - ts) > 1e-4) {
          safeCall(() => cur.setEffectiveTimeScale(ts));
        }
      }
    }
    return rig;
  }

  /** 하드 리셋 — 블렌드 없이 상태 0프레임으로. */
  function reset(nextState) {
    if (disposed) return rig;
    let ns = SKEL_STATES.includes(nextState) ? nextState : 'idle';
    if (!actions[ns]) {
      ns = 'idle';
      const order = ['idle', 'run', 'walk', 'attack', 'skill', 'hit', 'dodge', 'dead'];
      for (let s = 0; s < order.length; s += 1) { if (actions[order[s]]) { ns = order[s]; break; } }
    }
    safeCall(() => mixer.stopAllAction());
    current = actions[ns] || null;
    state = ns;
    prevState = ns;
    stateTime = 0;
    animTime = 0;
    speed = 0;
    desiredLoco = LOCO_STATES.includes(ns) ? ns : 'idle';
    hitstopMs = 0;
    frozen = false;
    frameScale = 1;
    returnState = null;
    returnBlend = SKEL_DEFAULTS.defaultFade;
    if (current) {
      safeCall(() => {
        current.reset();
        current.enabled = true;
        if (typeof current.setEffectiveWeight === 'function') current.setEffectiveWeight(1);
        if (typeof current.setEffectiveTimeScale === 'function') current.setEffectiveTimeScale(clipInfo[ns].baseTimeScale);
        current.play();
      });
    }
    safeCall(() => { mixer.timeScale = baseMixerScale; mixer.update(0); });
    emitChange({ type: 'reset', from: prevState, to: ns, duration: 0 });
    return rig;
  }

  /** 액션 하나의 현재 가중치 — 믹서에 활성화(예약)된 액션만 인정(미사용 액션의 기본 _effectiveWeight=1 오탐 방지). */
  function actionWeight(a) {
    if (!a) return 0;
    if (typeof a.isScheduled === 'function') {
      if (!safeCall(() => a.isScheduled())) return 0;
    } else if (typeof a.isRunning === 'function') {
      if (!safeCall(() => a.isRunning())) return 0;
    }
    const w = typeof a.getEffectiveWeight === 'function' ? safeCall(() => a.getEffectiveWeight()) : 1;
    return isNum(w) ? w : 0;
  }

  /** 가중치 합(디버그·T포즈 검증) — 활성 액션 가중치 총합. */
  function weightSum() {
    let sum = 0;
    for (let s = 0; s < SKEL_STATES.length; s += 1) sum += actionWeight(actions[SKEL_STATES[s]]);
    return sum;
  }

  /** 현재 상태 스냅샷(읽기용 새 객체). */
  function getSnapshot() {
    const clipsSnap = {};
    for (let s = 0; s < SKEL_STATES.length; s += 1) {
      const st = SKEL_STATES[s];
      const a = actions[st];
      const info = clipInfo[st];
      if (!info) { clipsSnap[st] = null; continue; }
      const w = actionWeight(a);
      const ts = a && isNum(a.timeScale) ? a.timeScale : 0;
      const tm = a && isNum(a.time) ? a.time : 0;
      clipsSnap[st] = {
        name: info.name,
        fallback: info.fallback,
        baseTimeScale: info.baseTimeScale,
        timeScale: isNum(ts) ? ts : 0,
        weight: isNum(w) ? w : 0,
        time: isNum(tm) ? tm : 0,
        running: a && typeof a.isRunning === 'function' ? !!safeCall(() => a.isRunning()) : false,
        enabled: a ? !!a.enabled : false,
      };
    }
    const att = {};
    for (const k of Object.keys(attachments)) {
      const rec = attachments[k];
      att[k] = rec && rec.object ? (typeof rec.object.name === 'string' ? rec.object.name : 'object') : 'object';
    }
    const cur = current;
    const curDur = cur && clipInfo[state] && clipInfo[state].clip && isNum(clipInfo[state].clip.duration) ? clipInfo[state].clip.duration : 0;
    return {
      state,
      prevState,
      stateTime,
      animTime,
      transitions,
      speed,
      desiredLoco,
      hitstopMs,
      frozen,
      frameScale,
      mixerTimeScale: isNum(mixer.timeScale) ? mixer.timeScale : 0,
      walkFallback,
      returnState,
      returnBlend,
      disposed,
      initialPoseApplied,
      weightSum: weightSum(),
      clipT: curDur > 0 ? clamp(stateTime / curDur, 0, 1) : 0,
      clips: clipsSnap,
      attachments: att,
    };
  }

  /** 해제 — mixer.stopAllAction() + mixer.uncacheRoot(). 이후 fail-closed. */
  function dispose() {
    if (disposed) return true;
    if (typeof mixer.removeEventListener === 'function') safeCall(() => mixer.removeEventListener('finished', onFinished));
    safeCall(() => mixer.stopAllAction());
    safeCall(() => mixer.uncacheRoot(rootObject));
    disposed = true;
    current = null;
    for (let s = 0; s < SKEL_STATES.length; s += 1) actions[SKEL_STATES[s]] = null;
    return true;
  }

  const rig = {
    MODULE_ID,
    MODULE_VERSION,
    isSkelRig: true,
    root: rootObject,
    mixer,
    actions,
    clipInfo,
    clipMapping: mapping,
    sockets,
    get attachments() { return attachments; },
    get state() { return state; },
    get prevState() { return prevState; },
    get currentAction() { return current; },
    get walkFallback() { return walkFallback; },
    get disposed() { return disposed; },
    get frozen() { return frozen; },
    get frameScale() { return frameScale; },
    get hitstopMs() { return hitstopMs; },
    get speed() { return speed; },
    get desiredLoco() { return desiredLoco; },
    get initialPoseApplied() { return initialPoseApplied; },
    crossFadeTo,
    playOnce,
    update,
    reset,
    addHitstop,
    setSpeed,
    weightSum,
    getSnapshot,
    attach(slot, object, xOpts) { return attachToSocket(sockets, slot, object, xOpts); },
    detach(slotOrObject, xOpts) { return detachSocket(sockets, slotOrObject, xOpts); },
    detachAll(xOpts) { return detachAllSockets(sockets, xOpts); },
    dispose,
  };
  return rig;
}

/* ════════════════════════════════════════════════════════════════════════════
   2. 본 소켓 부착 시스템 — findSkeletonSockets · attachToSocket · detachSocket
   ════════════════════════════════════════════════════════════════════════════ */

export const SOCKET_SLOTS = Object.freeze(['weapon_r', 'shield', 'hand_r', 'hand_l', 'head', 'spine', 'back']);

/* 정규화(소문자·영숫자만) 이름 패턴 — 우선순위 순. exact → endsWith → includes */
const pat = (list) => Object.freeze(list.map((s) => normalizeClipName(s)));
export const SOCKET_PATTERNS = Object.freeze({
  weapon_r: pat(['weapon_r', 'weaponright', 'RightWeapon', 'sword_r', 'r_swordsocket', 'mainhand', 'weapon_socket_r', 'weapon_socket', 'weapon']),
  hand_r: pat(['hand_r', 'RightHand', 'r_hand', 'hand_right', 'RightHandSocket', 'mixamorig:RightHand', 'Bip01_R_Hand', 'Bip01 R Hand', 'Wrist_R', 'right_wrist', 'RHand']),
  shield: pat(['shield', 'shield_l', 'l_shieldsocket', 'LeftShield', 'offhand', 'off_hand', 'shield_socket', 'buckler']),
  hand_l: pat(['hand_l', 'LeftHand', 'l_hand', 'hand_left', 'LeftHandSocket', 'mixamorig:LeftHand', 'Bip01_L_Hand', 'Bip01 L Hand', 'Wrist_L', 'left_wrist', 'LHand']),
  head: pat(['head', 'helmet', 'helm', 'helmet_socket', 'HelmetSocket', 'head_socket']),
  spine: pat(['chest', 'upperchest', 'spine2', 'spine_2', 'spine1', 'spine_1', 'spine', 'torso', 'body']),
  back: pat(['back', 'cape', 'cloak', 'back_socket', 'cape_socket', 'cloak_socket', 'CloakSocket']),
});

/** 폴백 더미 본 로컬 좌표(부모 기준) — 정면 +Z · 신장 약 1.7m 근사. */
export const DUMMY_LAYOUT = Object.freeze({
  hand_r: Object.freeze([-0.36, 1.30, 0.05]),
  hand_l: Object.freeze([0.36, 1.30, 0.05]),
  weapon_r: Object.freeze([0, 0, 0]),      // hand_r 자식
  shield: Object.freeze([0, 0, 0]),        // hand_l 자식
  head: Object.freeze([0, 1.62, 0]),
  spine: Object.freeze([0, 1.05, 0]),
  back: Object.freeze([0, 0.20, -0.12]),   // spine 자식
});

/**
 * GLB Skeleton/Bone 이름으로 소켓 본 자동 탐지 + 폴백 더미 본 생성.
 * @param {object} THREE  Three.js(r147). Bone/Object3D 생성에 사용.
 * @param {object} root   SkinnedMesh/Bone 을 포함한 Object3D.
 * @param {object} opts   { dummies:true, dummyLayout:{slot:[x,y,z]} }
 * @returns {object|null} socketSet | null(fail-closed)
 */
export function findSkeletonSockets(THREE, root, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  if (!THREE || typeof THREE !== 'object') return null;
  if (!root || typeof root !== 'object' || root.isObject3D !== true) return null;
  if (typeof root.traverse !== 'function') return null;

  const boneList = [];
  const seen = new Set();
  let skinnedMeshCount = 0;
  const addBone = (b) => {
    if (!b || typeof b !== 'object' || seen.has(b)) return;
    seen.add(b);
    boneList.push(b);
  };
  try {
    root.traverse((obj) => {
      if (!obj || typeof obj !== 'object') return;
      if (obj.isBone === true) addBone(obj);
      if (obj.isSkinnedMesh === true) {
        skinnedMeshCount += 1;
        const sk = obj.skeleton;
        if (sk && Array.isArray(sk.bones)) for (let i = 0; i < sk.bones.length; i += 1) addBone(sk.bones[i]);
      }
    });
  } catch { return null; }
  if (root.isBone === true) addBone(root);

  const named = [];
  for (let i = 0; i < boneList.length; i += 1) {
    const bone = boneList[i];
    const raw = typeof bone.name === 'string' ? bone.name : '';
    named.push({ bone, raw, norm: normalizeClipName(raw) });
  }

  const usedBones = new Set();
  function matchBone(slot) {
    const list = SOCKET_PATTERNS[slot];
    if (!list || !list.length) return null;
    for (let pass = 0; pass < 3; pass += 1) {
      for (let a = 0; a < list.length; a += 1) {
        const al = list[a];
        if (!al) continue;
        for (let i = 0; i < named.length; i += 1) {
          const e = named[i];
          if (!e.norm || usedBones.has(e.bone)) continue;
          // 이전 호출이 만든 폴백 더미 본(userData.socketDummy)은 실본으로 재탐지하지 않는다
          if (e.bone.userData && e.bone.userData.socketDummy === true) continue;
          const hit = pass === 0 ? e.norm === al : (pass === 1 ? e.norm.endsWith(al) : e.norm.includes(al));
          if (hit) return { bone: e.bone, name: e.raw, pattern: al, level: pass };
        }
      }
    }
    return null;
  }

  function makeDummy(slot, parent, localPos) {
    let b = null;
    try {
      if (typeof THREE.Bone === 'function') b = new THREE.Bone();
      else if (typeof THREE.Object3D === 'function') b = new THREE.Object3D();
    } catch { b = null; }
    if (!b) return null;
    try { b.name = 'Socket_' + slot; } catch { /* noop */ }
    try { if (b.userData && typeof b.userData === 'object') b.userData.socketDummy = true; } catch { /* noop */ }
    try { if (b.position && typeof b.position.set === 'function') b.position.set(localPos[0], localPos[1], localPos[2]); } catch { /* noop */ }
    if (parent && parent !== b && typeof parent.add === 'function') { try { parent.add(b); } catch { /* noop */ } }
    return b;
  }
  function layoutFor(slot) {
    const custom = o.dummyLayout && typeof o.dummyLayout === 'object' && Array.isArray(o.dummyLayout[slot]) ? o.dummyLayout[slot] : null;
    if (custom && custom.length >= 3 && isNum(custom[0]) && isNum(custom[1]) && isNum(custom[2])) return custom;
    return DUMMY_LAYOUT[slot] || [0, 0, 0];
  }

  const allowDummies = o.dummies !== false;
  const sockets = {};
  const missing = [];

  function assignReal(slot, m) {
    if (m) usedBones.add(m.bone);
    sockets[slot] = m
      ? { slot, bone: m.bone, name: m.name, source: 'bone', matched: m.pattern, aliasOf: null, isDummy: false }
      : null;
    if (m) return sockets[slot];
    return null;
  }
  function assignAlias(slot, aliasSlot) {
    const src = sockets[aliasSlot];
    if (!src || !src.bone) return null;
    sockets[slot] = { slot, bone: src.bone, name: src.name, source: 'alias', matched: null, aliasOf: aliasSlot, isDummy: false };
    return sockets[slot];
  }
  function assignDummy(slot, parent, localPos) {
    if (!allowDummies) { sockets[slot] = null; return null; }
    const b = makeDummy(slot, parent, localPos);
    if (!b) { sockets[slot] = null; return null; }
    sockets[slot] = { slot, bone: b, name: b.name, source: 'dummy', matched: null, aliasOf: null, isDummy: true };
    return sockets[slot];
  }

  /* 1) 손(좌/우) 실본 → 2) 무기/방패/머리/척추 실본 → 3) 별칭/더미 폴백 */
  assignReal('hand_r', matchBone('hand_r'));
  assignReal('hand_l', matchBone('hand_l'));
  assignReal('weapon_r', matchBone('weapon_r'));
  assignReal('shield', matchBone('shield'));
  assignReal('head', matchBone('head'));
  assignReal('spine', matchBone('spine'));
  assignReal('back', matchBone('back'));

  if (!sockets.weapon_r) {
    if (!assignAlias('weapon_r', 'hand_r')) {
      const hr = sockets.hand_r || assignDummy('hand_r', root, layoutFor('hand_r'));
      assignDummy('weapon_r', hr ? hr.bone : root, layoutFor('weapon_r'));
    }
  }
  if (!sockets.shield) {
    if (!assignAlias('shield', 'hand_l')) {
      const hl = sockets.hand_l || assignDummy('hand_l', root, layoutFor('hand_l'));
      assignDummy('shield', hl ? hl.bone : root, layoutFor('shield'));
    }
  }
  if (!sockets.hand_r) assignDummy('hand_r', root, layoutFor('hand_r'));
  if (!sockets.hand_l) assignDummy('hand_l', root, layoutFor('hand_l'));
  if (!sockets.head) assignDummy('head', root, layoutFor('head'));
  if (!sockets.spine) assignDummy('spine', root, layoutFor('spine'));
  if (!sockets.back) {
    if (sockets.spine && sockets.spine.source === 'bone') assignAlias('back', 'spine');
    else {
      const sp = sockets.spine || assignDummy('spine', root, layoutFor('spine'));
      assignDummy('back', sp ? sp.bone : root, layoutFor('back'));
    }
  }

  for (let i = 0; i < SOCKET_SLOTS.length; i += 1) {
    const slot = SOCKET_SLOTS[i];
    const s = sockets[slot];
    if (!s || s.source !== 'bone') missing.push(slot);
  }

  const skel = {
    MODULE_ID,
    MODULE_VERSION,
    isSkelSockets: true,
    root,
    sockets,
    slots: SOCKET_SLOTS.slice(),
    bones: named.map((e) => e.raw),
    boneCount: named.length,
    skinnedMeshCount,
    missing,
    attachments: {},
    attach(slot, object, xOpts) { return attachToSocket(skel, slot, object, xOpts); },
    detach(slotOrObject, xOpts) { return detachSocket(skel, slotOrObject, xOpts); },
    detachAll(xOpts) { return detachAllSockets(skel, xOpts); },
    get(slot) { return Object.prototype.hasOwnProperty.call(sockets, slot) ? sockets[slot] : null; },
  };
  return skel;
}

function resolveSocketSet(target) {
  if (!target || typeof target !== 'object') return null;
  if (target.isSkelSockets === true && target.sockets && target.attachments) return target;
  const inner = target.sockets;
  if (inner && typeof inner === 'object' && inner.isSkelSockets === true) return inner;
  return null;
}

function readVec3(v, def) {
  if (Array.isArray(v) && v.length >= 3) {
    return [isNum(v[0]) ? v[0] : def[0], isNum(v[1]) ? v[1] : def[1], isNum(v[2]) ? v[2] : def[2]];
  }
  if (v && typeof v === 'object') {
    return [isNum(v.x) ? v.x : def[0], isNum(v.y) ? v.y : def[1], isNum(v.z) ? v.z : def[2]];
  }
  return [def[0], def[1], def[2]];
}
function readQuat(v) {
  if (Array.isArray(v) && v.length >= 4 && isNum(v[0]) && isNum(v[1]) && isNum(v[2]) && isNum(v[3])) {
    return [v[0], v[1], v[2], v[3]];
  }
  if (v && typeof v === 'object' && isNum(v.x) && isNum(v.y) && isNum(v.z) && isNum(v.w)) return [v.x, v.y, v.z, v.w];
  return null;
}
function readScale(v) {
  if (isNum(v) && v !== 0) return [v, v, v];
  if (Array.isArray(v) && v.length >= 3) {
    return [isNum(v[0]) ? v[0] : 1, isNum(v[1]) ? v[1] : 1, isNum(v[2]) ? v[2] : 1];
  }
  if (v && typeof v === 'object') {
    return [isNum(v.x) ? v.x : 1, isNum(v.y) ? v.y : 1, isNum(v.z) ? v.z : 1];
  }
  return [1, 1, 1];
}

// 본의 조상 체인에 candidate 가 있는가 — candidate 를 이 본 아래에 넣으면 순환 부모 그래프가 된다.
function isAncestorOf(candidate, node) {
  let cur = node && typeof node === 'object' ? node.parent : null;
  let guard = 0;
  while (cur && guard < 100000) {
    if (cur === candidate) return true;
    cur = cur.parent || null;
    guard += 1;
  }
  return false;
}

// 현재 부모·로컬 변환 스냅샷(복사본) — 실패 시 원상복구·최초 previous 기록용
function snapshotLocal(obj) {
  const s = { parent: obj.parent || null, position: null, quaternion: null, scale: null };
  try {
    if (obj.position && typeof obj.position.clone === 'function') s.position = obj.position.clone();
    if (obj.quaternion && typeof obj.quaternion.clone === 'function') s.quaternion = obj.quaternion.clone();
    if (obj.scale && typeof obj.scale.clone === 'function') s.scale = obj.scale.clone();
  } catch { /* noop */ }
  return s;
}

// 장착 실패 시 새 메쉬를 호출 전 상태(부모·로컬 변환)로 되돌린다.
function restoreLocal(obj, s) {
  if (!obj || !s) return;
  try {
    if (obj.parent && obj.parent !== s.parent && typeof obj.parent.remove === 'function') obj.parent.remove(obj);
  } catch { /* noop */ }
  try {
    if (s.parent && obj.parent !== s.parent && typeof s.parent.add === 'function') s.parent.add(obj);
  } catch { /* noop */ }
  try {
    if (s.position && obj.position && typeof obj.position.copy === 'function') obj.position.copy(s.position);
    if (s.quaternion && obj.quaternion && typeof obj.quaternion.copy === 'function') obj.quaternion.copy(s.quaternion);
    if (s.scale && obj.scale && typeof obj.scale.copy === 'function') obj.scale.copy(s.scale);
  } catch { /* noop */ }
}

/**
 * 소켓 본에 메쉬를 본 로컬 좌표로 부착(교체 포함).
 * · 장착 대상이 이 본의 조상이면 순환 부모 그래프가 되므로 거부(null).
 * · 새 장비 장착(bone.add)에 성공한 뒤에만 같은 슬롯의 기존 장비를 안전 분리(실패 시 기존 장비·슬롯 유지).
 * · 다른 슬롯에서 옮긴 메쉬는 최초 previous(원래 부모·로컬 변환)를 이어받아 해제 시 그대로 복원한다.
 * @param {object} target  rig(createSkelAnimRig) 또는 socketSet(findSkeletonSockets)
 * @param {string} slot    SOCKET_SLOTS 중 하나
 * @param {object} object  Object3D(mesh) — isObject3D 필수
 * @param {object} [opts]  { position|offset:[x,y,z], rotation:[x,y,z](rad), quaternion:[x,y,z,w], scale:number|[x,y,z], keepLocal:boolean }
 * @returns {object|null} attachment | null(fail-closed · 이전 부착물 유지)
 */
export function attachToSocket(target, slot, object, opts = {}) {
  const skel = resolveSocketSet(target);
  if (!skel) return null;
  if (typeof slot !== 'string') return null;
  const sock = Object.prototype.hasOwnProperty.call(skel.sockets, slot) ? skel.sockets[slot] : null;
  if (!sock || !sock.bone) return null;
  if (!object || typeof object !== 'object' || object.isObject3D !== true) return null;
  const bone = sock.bone;
  if (object === bone) return null;
  if (typeof bone.add !== 'function') return null;
  // ③ 순환 부모 그래프 차단 — 장착 대상이 이 본의 조상이면 본의 부모 체인에 이미 있으므로 거부
  if (isAncestorOf(object, bone)) return null;
  const o = opts && typeof opts === 'object' ? opts : {};

  const oldSameSlot = skel.attachments[slot] || null;
  const reattachSame = !!(oldSameSlot && oldSameSlot.object === object);

  // 다른 슬롯에 붙어 있던 같은 메쉬 → 최초 previous(원래 부모·변환)를 이어받아 보존
  let inheritedPrev = null;
  if (reattachSame && oldSameSlot.previous) inheritedPrev = oldSameSlot.previous;
  const otherKeys = [];
  const keys = Object.keys(skel.attachments);
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    const rec = skel.attachments[k];
    if (k !== slot && rec && rec.object === object) {
      otherKeys.push(k);
      if (!inheritedPrev && rec.previous) inheritedPrev = rec.previous;
    }
  }

  // 호출 전 상태(실패 시 원상복구용)와 최초 previous 스냅샷
  const live = snapshotLocal(object);
  const prev = inheritedPrev && typeof inheritedPrev === 'object'
    ? {
        parent: inheritedPrev.parent || null,
        position: inheritedPrev.position || live.position,
        quaternion: inheritedPrev.quaternion || live.quaternion,
        scale: inheritedPrev.scale || live.scale,
      }
    : live;

  // ② 새 장비 장착을 먼저 시도 — 실패하면 기존 장비·슬롯·새 장비 상태를 그대로 둔다
  try { bone.add(object); } catch {
    restoreLocal(object, live);
    return null;
  }
  // 실제 r147 add() 는 이전 부모에서 자동 제거하지만, 호스트 구현이 남겨 두면 정리
  if (live.parent && live.parent !== bone) {
    try { if (typeof live.parent.remove === 'function') live.parent.remove(object); } catch { /* noop */ }
  }

  // 다른 슬롯의 이동 기록 정리(개체는 이미 새 본으로 옮겨짐 — detachSocket 은 호출하지 않는다)
  for (let i = 0; i < otherKeys.length; i += 1) delete skel.attachments[otherKeys[i]];

  // 같은 슬롯의 기존 장비(다른 개체)는 새 장비 장착 성공 후에만 안전 분리(원래 부모·변환 복원)
  if (oldSameSlot && !reattachSame) detachSocket(skel, slot, { restore: true });

  if (o.keepLocal !== true) {
    const pos = readVec3(o.position !== undefined ? o.position : o.offset, [0, 0, 0]);
    try { if (object.position && typeof object.position.set === 'function') object.position.set(pos[0], pos[1], pos[2]); } catch { /* noop */ }
    const quat = readQuat(o.quaternion);
    if (quat) {
      try { if (object.quaternion && typeof object.quaternion.set === 'function') object.quaternion.set(quat[0], quat[1], quat[2], quat[3]); } catch { /* noop */ }
    } else {
      const rot = readVec3(o.rotation, [0, 0, 0]);
      try { if (object.rotation && typeof object.rotation.set === 'function') object.rotation.set(rot[0], rot[1], rot[2]); } catch { /* noop */ }
    }
    const sc = readScale(o.scale);
    try { if (object.scale && typeof object.scale.set === 'function') object.scale.set(sc[0], sc[1], sc[2]); } catch { /* noop */ }
  }

  const rec = {
    slot,
    object,
    bone,
    boneName: sock.name || (typeof bone.name === 'string' ? bone.name : ''),
    source: sock.source,
    previous: prev,
  };
  skel.attachments[slot] = rec;
  return rec;
}
/**
 * 소켓에서 메쉬 분리 — 기본으로 원래 부모·로컬 변환 복원(opts.restore === false 면 복원 생략).
 * @param {object} target  rig 또는 socketSet
 * @param {string|object} slotOrObject  슬롯 이름 | 메쉬 | attachment 레코드
 * @returns {object|null} { slot, object, restored } | null
 */
export function detachSocket(target, slotOrObject, opts = {}) {
  const skel = resolveSocketSet(target);
  if (!skel) return null;
  const o = opts && typeof opts === 'object' ? opts : {};
  let key = null;
  if (typeof slotOrObject === 'string') {
    if (Object.prototype.hasOwnProperty.call(skel.attachments, slotOrObject)) key = slotOrObject;
  } else if (slotOrObject && typeof slotOrObject === 'object') {
    const keys = Object.keys(skel.attachments);
    for (let i = 0; i < keys.length; i += 1) {
      const rec = skel.attachments[keys[i]];
      if (rec && (rec === slotOrObject || rec.object === slotOrObject)) { key = keys[i]; break; }
    }
  }
  if (!key) return null;

  const rec = skel.attachments[key];
  const obj = rec.object;
  let restored = false;
  try { if (obj && obj.parent && typeof obj.parent.remove === 'function') obj.parent.remove(obj); } catch { /* noop */ }

  const prev = rec.previous;
  if (o.restore !== false && obj) {
    if (prev && prev.parent && typeof prev.parent.add === 'function') {
      try {
        prev.parent.add(obj);
        if (prev.position && obj.position && typeof obj.position.copy === 'function') obj.position.copy(prev.position);
        if (prev.quaternion && obj.quaternion && typeof obj.quaternion.copy === 'function') obj.quaternion.copy(prev.quaternion);
        if (prev.scale && obj.scale && typeof obj.scale.copy === 'function') obj.scale.copy(prev.scale);
        restored = true;
      } catch { restored = false; }
    } else {
      try {
        if (prev && prev.position && obj.position && typeof obj.position.copy === 'function') obj.position.copy(prev.position);
        if (prev && prev.quaternion && obj.quaternion && typeof obj.quaternion.copy === 'function') obj.quaternion.copy(prev.quaternion);
        if (prev && prev.scale && obj.scale && typeof obj.scale.copy === 'function') obj.scale.copy(prev.scale);
      } catch { /* noop */ }
    }
  }
  delete skel.attachments[key];
  return { slot: key, object: obj, restored };
}

/** 모든 소켓 부착물 분리 — 분리한 개수 반환. */
export function detachAllSockets(target, opts = {}) {
  const skel = resolveSocketSet(target);
  if (!skel) return 0;
  const keys = Object.keys(skel.attachments);
  let n = 0;
  for (let i = 0; i < keys.length; i += 1) {
    if (detachSocket(skel, keys[i], opts)) n += 1;
  }
  return n;
}
