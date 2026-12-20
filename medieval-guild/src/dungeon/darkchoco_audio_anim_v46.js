// darkchoco_audio_anim_v46.js — 《다크 솔트》 다크초코 3D 엔진 v4.6 「AUDIO · ANIMATION 모듈」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 박지훈 님 지시: "엔진개발 총력" · "지금까지 모은 자료로 개발해" — DARK ENGINE 9대 모듈 중
//   AUDIO(3D 공간 사운드 · SFX 풀 믹서) + ANIMATION(상태 머신 · 포즈 블렌딩 · 전투 타이밍) 독립 모듈.
//
//  ■ AUDIO — 외부 오디오 파일 0개. Web Audio API 프로시저럴 합성(오실레이터 + 노이즈 필터 엔벨로프).
//    1. calcSpatialGain(listenerX, listenerZ, srcX, srcZ, maxDist)
//         거리 감쇠 순수 함수 — nearDist(1.5m) 이내 1, maxDist(18m) 밖 0, 사이는 (1-t)^rolloff.
//    2. calcPan(listenerX, listenerZ, srcX, srcZ, maxDist, { facingYaw })
//         스테레오 패닝 순수 함수 — listener 정면(+Z 기준 yaw=atan2(dx,dz) 규약) 기준 오른쪽 성분 / maxDist → [-1,1].
//    3. createAudioEngine({ maxVoices: 12, masterVolume: 0.7 })
//         · iOS Safari unlock() — 첫 터치에서 AudioContext.resume() 안전 호출. 미지원/Headless/생성 실패는
//           전부 fail-closed(false · 예외 없음). resume() 거부(promise reject)도 삼키고 unlocked=false.
//         · 동시 발음 상한(maxVoices 1..32, 기본 12) — 가득 차면 새 소리가 가장 낮은 우선순위(같으면 가장 오래된)
//           보이스를 선점(priority 높을 때만), 아니면 voice-limit 로 거절.
//         · 동일 SFX 쿨다운 스로틀링 — 프리셋별 cooldown(ms). 연타로 찢어지지 않게 조용히 거절(cooldown).
//           force:true 로 우회 가능.
//         · 프로시저럴 프리셋 9종 — slash · hit · crit · fire · pickup · potion · bossRoar · step (+ ambient 환경음).
//           각 프리셋은 순수 데이터 레시피(레이어: osc 파형·주파수 스윕 / noise 필터·Q·주파수 스윕 + 엔벨로프).
//         · 좌표(x,z + listenerX,listenerZ)를 주면 거리 감쇠·패닝 자동 적용, maxDist 밖이면 보이스를 쓰지 않고 silent.
//         · 시간은 인자(advance(dt))로만 흐른다 — 실시간 시계 조회 없음(결정론 · Node 테스트 100%).
//    4. bindGestureUnlock(engine, target, opts) — 호스트가 넘긴 DOM 타깃(문서 아님)에 첫 제스처 1회 바인딩.
//    5. evaluateEnvelope(t, dur, attack) — 엔벨로프 커브 순수 함수(합성 스케줄과 동일 규칙).
//
//  ■ ANIMATION — 상태 머신 + 부드러운 포즈 블렌딩 + 전투 타이밍.
//    1. createAnimController({ initial: 'idle', onHitFrame, onStep, clips, walkMinSpeed, runMinSpeed })
//         · 상태 8종: idle · walk · run · attack · skill · hit · dodge · dead (ANIM_STATES).
//         · transitionTo(nextState, blendDuration, opts) — 현재 포즈 스냅샷(fromPose)에서 새 상태 포즈로
//           blendWeight = smoothstep(0..1) 보간. 같은 루프 상태 재진입은 무시, 원샷 재시작(연타 공격)은 허용.
//           dead 는 종결 상태(force 없으면 이탈 불가). 비정상 상태명 → false(fail-closed).
//         · update(dt, { speed, hitstopMs, autoLocomotion }) — speed 로 idle/walk/run 자동 전환,
//           히트스탑(stepHitstop)은 애니메이션 시간·블렌드·히트윈도우·보행 위상을 전부 동결.
//           원샷 상태(attack/skill/hit/dodge)는 duration 종료 시 returnState(또는 현재 속도의 보행 상태)로 복귀.
//         · hitWindow [start, end] (클립 정규화 0..1) — attack/skill 진행 중 구간 진입/통과 시 onHitFrame
//           정확히 1회 발화(히트스탑 중에는 시간 정지 → 발화 지연, 중복 없음). 이벤트 큐 drainEvents().
//         · stepPhase — 속도 연동 보행 위상(한 주기 = 두 걸음). advanceStepPhase(phase, speed, dt, stride)
//           순수 함수가 phase 0.5(왼발)·1.0(오른발) 교차를 계산 → onStep 이벤트. connectAnimToAudio 로
//           AUDIO 'step' 프리셋과 바로 연결 가능.
//    2. samplePose(state, clipT) · blendPose(from, to, weight) · keyframePose(keyframes, t) · smoothstep(t)
//         포즈는 8채널(bob·lean·twist·armL·armR·legL·legR·crouch, -1..1) 절차적 리그. 키프레임은 순수 데이터.
//
//  · 외부 파일·난수 없음 · 난수 생성기 없음(xorshift32 시드 노이즈) · DOM 전역 객체 직접 접근 없음(globalThis 만 조회).
//  · 입력 객체는 수정하지 않고 fail-closed(비유한 값 → 안전 기본값).
//  · 검증: qa/test_darkchoco_audio_anim_v46.js (Node 단위) · qa/audio_anim_v46_preview.html + qa/smoke_darkchoco_audio_anim_v46.py
// ════════════════════════════════════════════════════════════════════════════
'use strict';

import { stepHitstop, requestHitstop } from './hitstop_clock.js';

export const MODULE_ID = 'darkchoco_audio_anim_v46';
export const MODULE_VERSION = '46.0.0';
export const TAU = Math.PI * 2;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v, d = 0) => (isNum(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** 0..1 smoothstep — 가중치 보간 곡선(양 끝 미분 0). */
export function smoothstep(t) {
  const x = clamp(num(t, 0), 0, 1);
  return x * x * (3 - 2 * x);
}

/* ════════════════════════════════════════════════════════════════════════════
   1. AUDIO — 공간 순수 함수 · 프리셋 · 엔진
   ════════════════════════════════════════════════════════════════════════════ */
export const AUDIO_DEFAULTS = Object.freeze({
  maxVoices: 12,
  masterVolume: 0.7,
  maxVoicesCap: 32,
  maxVolume: 1,
  maxPlayVolume: 4,
  maxAdvanceDt: 2,
});

export const SPATIAL_DEFAULTS = Object.freeze({
  maxDist: 18,     // 기본 청취 반경(m) — 밖은 무음
  nearDist: 1.5,   // 이 거리 이내는 감쇠 없음(1.0)
  rolloff: 1.6,    // 감쇠 지수 — (1 - t)^rolloff
});

/**
 * 거리 감쇠 순수 함수. listener(청자) → src(음원) 평면 거리로 0..1 게인을 계산한다.
 *  · d ≤ nearDist(기본 1.5m) → 1.0
 *  · d ≥ maxDist(기본 18m)   → 0.0
 *  · 그 사이 → (1 - (d - near)/(maxDist - near)) ^ rolloff
 * opts(6번째 인자, 선택): { nearDist, rolloff }
 * 비유한 좌표 → 0 (fail-closed).
 */
export function calcSpatialGain(listenerX, listenerZ, srcX, srcZ, maxDist, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  if (!isNum(listenerX) || !isNum(listenerZ) || !isNum(srcX) || !isNum(srcZ)) return 0;
  const maxD = isNum(maxDist) ? maxDist : SPATIAL_DEFAULTS.maxDist;
  if (maxD <= 0) return 0;
  const nearRaw = isNum(o.nearDist) ? o.nearDist : SPATIAL_DEFAULTS.nearDist;
  const near = clamp(nearRaw, 0, maxD);
  const rolloff = isNum(o.rolloff) ? clamp(o.rolloff, 0.05, 8) : SPATIAL_DEFAULTS.rolloff;
  const dx = srcX - listenerX;
  const dz = srcZ - listenerZ;
  const d = Math.hypot(dx, dz);
  if (!isNum(d)) return 0;
  if (d <= near) return 1;
  if (d >= maxD) return 0;
  const t = (d - near) / Math.max(1e-9, maxD - near);
  return Math.pow(1 - t, rolloff);
}

/**
 * 스테레오 패닝 순수 함수. listener 시선(yaw, 0 = +Z, 전방 벡터 (sin yaw, cos yaw) —
 * physics 모듈 yaw 규약과 동일) 기준 오른쪽 단위벡터 (cos yaw, -sin yaw) 성분을 maxDist 로 정규화해 [-1, 1].
 *  · 오른쪽(+pan) / 왼쪽(-pan) / 정면·뒤(0)
 * opts(6번째 인자, 선택): { facingYaw | listenerYaw }
 * 비유한 좌표 → 0 (fail-closed).
 */
export function calcPan(listenerX, listenerZ, srcX, srcZ, maxDist, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  if (!isNum(listenerX) || !isNum(listenerZ) || !isNum(srcX) || !isNum(srcZ)) return 0;
  const maxD = isNum(maxDist) && maxDist > 0 ? maxDist : SPATIAL_DEFAULTS.maxDist;
  let yaw = 0;
  if (isNum(o.facingYaw)) yaw = o.facingYaw;
  else if (isNum(o.listenerYaw)) yaw = o.listenerYaw;
  if (!isNum(yaw)) yaw = 0;
  const dx = srcX - listenerX;
  const dz = srcZ - listenerZ;
  const lateral = dx * Math.cos(yaw) - dz * Math.sin(yaw); // 오른쪽 단위벡터 (cos yaw, -sin yaw) 와 내적
  if (!isNum(lateral)) return 0;
  return clamp(lateral / maxD, -1, 1);
}

/**
 * 엔벨로프 커브 순수 함수 — scheduleEnvelope 의 모델.
 * 0..attack: smoothstep 상승(0→1), attack..dur: (1-u)^2 감쇠(1→0). 범위 밖 0.
 */
export function evaluateEnvelope(t, dur, attack) {
  const d = num(dur, 0);
  const tt = num(t, 0);
  if (d <= 0 || tt <= 0 || tt >= d) return 0;
  const a = clamp(num(attack, 0.005), 0, d * 0.5);
  if (tt < a) return smoothstep(tt / a);
  const u = (tt - a) / Math.max(1e-9, d - a);
  const k = 1 - clamp(u, 0, 1);
  return k * k;
}

/* ── 프로시저럴 사운드 프리셋 (외부 파일 0) ───────────────────────────────── */
const OSC = 'osc';
const NOISE = 'noise';
const layer = (kind, cfg) => Object.freeze(Object.assign({ kind }, cfg));

export const SOUND_PRESETS = Object.freeze({
  // 검기 — 공기를 가르는 높은 밴드패스 스윕 + 짧은 삼각파 하강
  slash: Object.freeze({
    id: 'slash', dur: 0.18, cooldown: 70, gain: 1, priority: 6,
    layers: Object.freeze([
      layer(NOISE, { filter: 'bandpass', freq: 2400, freqEnd: 520, q: 1.1, dur: 0.16, attack: 0.01, gain: 0.11 }),
      layer(OSC, { wave: 'triangle', freq: 640, freqEnd: 300, dur: 0.12, attack: 0.005, gain: 0.05, delay: 0.01 }),
    ]),
  }),
  // 타격 — 둔탕한 저역 노이즈 + 삼각파 하강
  hit: Object.freeze({
    id: 'hit', dur: 0.12, cooldown: 45, gain: 1, priority: 5,
    layers: Object.freeze([
      layer(NOISE, { filter: 'lowpass', freq: 900, freqEnd: 180, q: 0.6, dur: 0.1, attack: 0.004, gain: 0.14 }),
      layer(OSC, { wave: 'triangle', freq: 150, freqEnd: 62, dur: 0.11, attack: 0.003, gain: 0.12 }),
    ]),
  }),
  // 치명타 — 날카로운 금속성 밴드패스 + 사각파 + 고음 종소리
  crit: Object.freeze({
    id: 'crit', dur: 0.22, cooldown: 80, gain: 1, priority: 8,
    layers: Object.freeze([
      layer(NOISE, { filter: 'bandpass', freq: 2800, freqEnd: 900, q: 1.4, dur: 0.13, attack: 0.004, gain: 0.16 }),
      layer(OSC, { wave: 'square', freq: 320, freqEnd: 140, dur: 0.1, attack: 0.003, gain: 0.07 }),
      layer(OSC, { wave: 'triangle', freq: 1180, freqEnd: 880, dur: 0.2, attack: 0.006, gain: 0.06, delay: 0.01 }),
      layer(NOISE, { filter: 'highpass', freq: 5200, q: 2, dur: 0.06, attack: 0.002, gain: 0.05, delay: 0.02 }),
    ]),
  }),
  // 화염 — 낮은 로우패스 포효 + 지글거리는 밴드패스 + 저음 사인
  fire: Object.freeze({
    id: 'fire', dur: 0.5, cooldown: 110, gain: 1, priority: 4,
    layers: Object.freeze([
      layer(NOISE, { filter: 'lowpass', freq: 950, freqEnd: 220, q: 0.5, dur: 0.46, attack: 0.03, gain: 0.13 }),
      layer(NOISE, { filter: 'bandpass', freq: 2300, freqEnd: 750, q: 0.9, dur: 0.22, attack: 0.01, gain: 0.05, delay: 0.02 }),
      layer(OSC, { wave: 'sine', freq: 92, freqEnd: 55, dur: 0.42, attack: 0.02, gain: 0.07 }),
    ]),
  }),
  // 습득 — 반짝이는 2음 차임 + 고역 틱
  pickup: Object.freeze({
    id: 'pickup', dur: 0.22, cooldown: 50, gain: 1, priority: 3,
    layers: Object.freeze([
      layer(OSC, { wave: 'triangle', freq: 880, dur: 0.1, attack: 0.004, gain: 0.07 }),
      layer(OSC, { wave: 'triangle', freq: 1318.5, dur: 0.16, attack: 0.004, gain: 0.05, delay: 0.055 }),
      layer(NOISE, { filter: 'highpass', freq: 4200, q: 1.8, dur: 0.05, attack: 0.002, gain: 0.03 }),
    ]),
  }),
  // 포션 — 물방울처럼 상승하는 사인 2연타 + 거품 밴드패스
  potion: Object.freeze({
    id: 'potion', dur: 0.32, cooldown: 120, gain: 1, priority: 3,
    layers: Object.freeze([
      layer(OSC, { wave: 'sine', freq: 420, freqEnd: 720, dur: 0.18, attack: 0.01, gain: 0.07 }),
      layer(OSC, { wave: 'sine', freq: 640, freqEnd: 980, dur: 0.2, attack: 0.01, gain: 0.05, delay: 0.09 }),
      layer(NOISE, { filter: 'bandpass', freq: 1700, q: 2.4, dur: 0.12, attack: 0.01, gain: 0.03, delay: 0.04 }),
    ]),
  }),
  // 보스 포효 — 낮게 갈라지는 톱니파 2겹 + 저역 포효 노이즈
  bossRoar: Object.freeze({
    id: 'bossRoar', dur: 0.95, cooldown: 900, gain: 1, priority: 10,
    layers: Object.freeze([
      layer(OSC, { wave: 'sawtooth', freq: 72, freqEnd: 42, dur: 0.88, attack: 0.03, gain: 0.17 }),
      layer(OSC, { wave: 'sawtooth', freq: 108, freqEnd: 64, dur: 0.78, attack: 0.04, gain: 0.09, delay: 0.05 }),
      layer(NOISE, { filter: 'lowpass', freq: 380, freqEnd: 130, q: 0.5, dur: 0.72, attack: 0.02, gain: 0.09 }),
    ]),
  }),
  // 발걸음 — 짧은 저역 스텝 + 둔한 노이즈
  step: Object.freeze({
    id: 'step', dur: 0.08, cooldown: 90, gain: 1, priority: 1,
    layers: Object.freeze([
      layer(NOISE, { filter: 'lowpass', freq: 480, freqEnd: 150, q: 0.4, dur: 0.06, attack: 0.003, gain: 0.07 }),
      layer(OSC, { wave: 'triangle', freq: 110, freqEnd: 68, dur: 0.05, attack: 0.002, gain: 0.04 }),
    ]),
  }),
  // 환경음 — 던전의 낮은 바람(저음 지속음 + 저역 노이즈). 게임 쪽에서 길게 깔 때 사용.
  ambient: Object.freeze({
    id: 'ambient', dur: 2.7, cooldown: 1500, gain: 1, priority: 0,
    layers: Object.freeze([
      layer(OSC, { wave: 'sine', freq: 55, dur: 2.5, attack: 0.4, gain: 0.045 }),
      layer(OSC, { wave: 'sine', freq: 82.4, freqEnd: 81.5, dur: 2.4, attack: 0.5, gain: 0.028 }),
      layer(NOISE, { filter: 'lowpass', freq: 260, freqEnd: 160, q: 0.4, dur: 2.6, attack: 0.6, gain: 0.035, delay: 0.05 }),
    ]),
  }),
});
export const SOUND_PRESET_NAMES = Object.freeze(Object.keys(SOUND_PRESETS));

/* ── Web Audio 노드 스케줄 헬퍼 ─────────────────────────────────────────── */
function setSweep(param, f0, f1, when, dur) {
  if (!param || !isNum(f0)) return;
  const start = Math.max(1, f0);
  try {
    if (typeof param.setValueAtTime === 'function') param.setValueAtTime(start, when);
    else param.value = start;
    if (isNum(f1) && f1 > 0 && f1 !== f0) {
      const end = Math.max(1, f1);
      if (typeof param.exponentialRampToValueAtTime === 'function') param.exponentialRampToValueAtTime(end, when + dur);
      else if (typeof param.linearRampToValueAtTime === 'function') param.linearRampToValueAtTime(end, when + dur);
    }
  } catch { /* 파라미터 미지원 — 기본값 유지 */ }
}

function scheduleEnvelope(param, when, attack, dur, peak) {
  if (!param) return;
  const p = Math.max(0.0001, isNum(peak) ? peak : 0.05);
  try {
    if (typeof param.setValueAtTime === 'function'
      && typeof param.linearRampToValueAtTime === 'function'
      && typeof param.exponentialRampToValueAtTime === 'function') {
      param.setValueAtTime(0.0001, when);
      param.linearRampToValueAtTime(p, when + attack);
      param.exponentialRampToValueAtTime(0.0001, when + dur);
    } else {
      param.value = p;
    }
  } catch {
    try { param.value = p; } catch { /* noop */ }
  }
}

/** 결정론적 화이트 노이즈 버퍼(xorshift32 — Math.random 없음). 컨텍스트당 1회 생성·캐시. */
function buildNoiseBuffer(ac, seconds = 1, seed = 0x9e3779b9) {
  if (!ac || typeof ac.createBuffer !== 'function') return null;
  const rate = isNum(ac.sampleRate) && ac.sampleRate > 0 ? ac.sampleRate : 44100;
  const len = Math.max(1, Math.floor(rate * seconds));
  const buf = ac.createBuffer(1, len, rate);
  if (!buf || typeof buf.getChannelData !== 'function') return null;
  const data = buf.getChannelData(0);
  let s = (seed >>> 0) || 1;
  for (let i = 0; i < len; i += 1) {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    data[i] = (s / 0xffffffff) * 2 - 1;
  }
  return buf;
}

function presetNeedsNoise(preset) {
  for (let i = 0; i < preset.layers.length; i += 1) if (preset.layers[i].kind === NOISE) return true;
  return false;
}

/**
 * 3D 공간 사운드 · SFX 풀 믹서 엔진.
 * opts: { maxVoices(기본 12, 1..32), masterVolume(기본 0.7, 0..1), audioContext?, contextFactory? }
 *  · audioContext/contextFactory 는 Node 테스트·호스트 주입용. 평소엔 globalThis.AudioContext(또는 webkitAudioContext).
 */
export function createAudioEngine(opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const initialMax = clamp(Math.floor(num(o.maxVoices, AUDIO_DEFAULTS.maxVoices)), 1, AUDIO_DEFAULTS.maxVoicesCap);
  const initialVol = clamp(num(o.masterVolume, AUDIO_DEFAULTS.masterVolume), 0, AUDIO_DEFAULTS.maxVolume);

  let ctx = o.audioContext && typeof o.audioContext === 'object' ? o.audioContext : null;
  let master = null;
  let comp = null;
  let noiseBuffer = null;
  let resumePending = null;
  let resumeEpoch = 0;
  let clockMs = 0;
  const voices = [];
  const lastPlayed = Object.create(null);

  function setupBus(ac) {
    if (!ac || typeof ac.createGain !== 'function') return false;
    try {
      master = ac.createGain();
      if (master && master.gain) master.gain.value = engine.masterVolume;
      if (typeof ac.createDynamicsCompressor === 'function') {
        try {
          comp = ac.createDynamicsCompressor();
          if (comp) {
            if (comp.threshold) comp.threshold.value = -18;
            if (comp.ratio) comp.ratio.value = 2.5;
            if (comp.attack) comp.attack.value = 0.005;
            if (comp.release) comp.release.value = 0.12;
            master.connect(comp);
            comp.connect(ac.destination);
            return true;
          }
        } catch { comp = null; }
      }
      if (ac.destination && typeof master.connect === 'function') { master.connect(ac.destination); return true; }
      return false;
    } catch {
      master = null;
      comp = null;
      return false;
    }
  }

  function safeResume(ac) {
    if (!ac) return false;
    if (ac.state === 'running') return true;
    if (ac.state === 'closed') return false;
    if (typeof ac.resume !== 'function') return false;
    if (resumePending) return true;
    try {
      const epoch = ++resumeEpoch;
      const p = ac.resume();
      if (p && typeof p.then === 'function') {
        resumePending = Promise.resolve(p).then(() => {
          if (ctx !== ac || resumeEpoch !== epoch) return false;
          resumePending = null;
          engine.unlocked = ac.state === 'running';
          return engine.unlocked;
        }, () => {
          if (ctx !== ac || resumeEpoch !== epoch) return false;
          resumePending = null;
          engine.stats.resumeErrors += 1;
          engine.unlocked = false;
          return false;
        });
      }
      return true;
    } catch {
      engine.stats.resumeErrors += 1;
      return false;
    }
  }

  /** 첫 터치 핸들러 — iOS Safari AudioContext.resume() 안전 호출. 미지원/Headless → false(fail-closed). */
  function unlock() {
    if (ctx && ctx.state === 'closed') dispose();
    if (resumePending) return true;
    if (ctx && engine.unlocked) {
      if (ctx.state === 'running') return true;
      if (resumePending) return true;
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        const ok = safeResume(ctx);
        if (!ok) { engine.stats.unlockFail += 1; return false; }
        engine.unlocked = ctx.state === 'running';
        return true;
      }
      return true;
    }
    if (!ctx) {
      let ac = null;
      try {
        if (typeof o.contextFactory === 'function') ac = o.contextFactory();
        else if (o.audioContext && typeof o.audioContext === 'object') ac = o.audioContext;
        else {
          const root = typeof globalThis !== 'undefined' ? globalThis : null;
          const AC = root ? (root.AudioContext || root.webkitAudioContext) : null;
          if (typeof AC === 'function') ac = new AC();
        }
      } catch {
        engine.stats.failed += 1;
        engine.stats.unlockFail += 1;
        return false;
      }
      if (!ac || typeof ac !== 'object') { engine.stats.unlockFail += 1; return false; }
      ctx = ac;
    }
    if (ctx.state === 'closed') { ctx = null; master = null; comp = null; engine.unlocked = false; engine.stats.unlockFail += 1; return false; }
    if (!master && !setupBus(ctx)) {
      // 주입된 컨텍스트라도 GainNode 를 만들 수 없는 불완전 객체면 fail-closed
      ctx = null; master = null; comp = null;
      engine.stats.unlockFail += 1;
      return false;
    }
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
      if (!safeResume(ctx)) { engine.unlocked = false; engine.stats.unlockFail += 1; return false; }
    } else if (ctx.state !== 'running') {
      // 비표준/미지원 상태 — resume() 가 있으면 시도, 없으면 fail-closed
      if (!safeResume(ctx)) { engine.stats.unlockFail += 1; return false; }
    }
    engine.unlocked = ctx.state === 'running';
    engine.stats.unlockOk += 1;
    return true;
  }

  function getNoise(ac) {
    if (!noiseBuffer) noiseBuffer = buildNoiseBuffer(ac, 1, 0x9e3779b9);
    return noiseBuffer;
  }

  /** 프리셋 레시피를 실제 Web Audio 노드로 합성해 bus 에 연결. 노드 생성 실패는 레이어 단위로 무시(fail-closed). */
  function spawnVoice(ac, bus, preset, voiceGain, pan) {
    if (!ac || typeof ac.createGain !== 'function') return null;
    let outNode = null;
    try {
      outNode = ac.createGain();
      if (outNode.gain) outNode.gain.value = clamp(voiceGain, 0, 4);
    } catch { return null; }

    let tail = outNode;
    if (Math.abs(pan) > 1e-4 && typeof ac.createStereoPanner === 'function') {
      try {
        const panner = ac.createStereoPanner();
        if (panner && panner.pan) panner.pan.value = clamp(pan, -1, 1);
        outNode.connect(panner);
        tail = panner;
      } catch { tail = outNode; }
    }
    try {
      if (bus && typeof tail.connect === 'function') tail.connect(bus);
      else if (ac.destination) tail.connect(ac.destination);
      else return null;
    } catch {
      try { outNode.disconnect(); } catch { /* noop */ }
      return null;
    }

    const nodes = [];
    const t0 = (isNum(ac.currentTime) ? ac.currentTime : 0) + 0.001;
    const noise = presetNeedsNoise(preset) ? getNoise(ac) : null;

    for (let i = 0; i < preset.layers.length; i += 1) {
      const l = preset.layers[i];
      const when = t0 + (isNum(l.delay) ? l.delay : 0);
      const dur = Math.max(0.01, isNum(l.dur) ? l.dur : 0.1);
      const attack = clamp(isNum(l.attack) ? l.attack : 0.005, 0.001, dur * 0.5);
      try {
        if (l.kind === OSC && typeof ac.createOscillator === 'function') {
          const osc = ac.createOscillator();
          osc.type = l.wave || 'sine';
          setSweep(osc.frequency, l.freq, l.freqEnd, when, dur);
          if (osc.detune && isNum(l.detune)) osc.detune.value = l.detune;
          const g = ac.createGain();
          scheduleEnvelope(g.gain, when, attack, dur, l.gain);
          osc.connect(g);
          g.connect(outNode);
          osc.start(when);
          osc.stop(when + dur + 0.02);
          nodes.push(osc);
        } else if (l.kind === NOISE && noise && typeof ac.createBufferSource === 'function') {
          const src = ac.createBufferSource();
          src.buffer = noise;
          if (src.playbackRate && isNum(l.rate)) src.playbackRate.value = l.rate;
          let head = src;
          if (typeof ac.createBiquadFilter === 'function') {
            const f = ac.createBiquadFilter();
            f.type = l.filter || 'bandpass';
            setSweep(f.frequency, l.freq, l.freqEnd, when, dur);
            if (f.Q) f.Q.value = isNum(l.q) ? l.q : 0.8;
            src.connect(f);
            head = f;
          }
          const g = ac.createGain();
          scheduleEnvelope(g.gain, when, attack, dur, l.gain);
          head.connect(g);
          g.connect(outNode);
          src.start(when);
          src.stop(when + dur + 0.02);
          nodes.push(src);
        }
      } catch { /* 레이어 하나 실패 무시 */ }
    }
    if (nodes.length === 0) {
      try { outNode.disconnect(); } catch { /* noop */ }
      return null;
    }
    return { outNode, gainNode: outNode, nodes };
  }

  function stopVoice(v) {
    if (!v || v.stopped) return;
    v.stopped = true;
    const t = ctx && isNum(ctx.currentTime) ? ctx.currentTime : 0;
    for (let i = 0; i < v.nodes.length; i += 1) {
      const n = v.nodes[i];
      try { if (n && typeof n.stop === 'function') n.stop(t + 0.005); } catch { /* noop */ }
    }
    try { if (v.outNode && typeof v.outNode.disconnect === 'function') v.outNode.disconnect(); } catch { /* noop */ }
  }

  /**
   * 사운드 1회 재생.
   * playOpts: { x, z, listenerX, listenerZ, facingYaw, maxDist, nearDist, rolloff,
   *             pan, volume(0..4), force(쿨다운 무시) }
   * 반환: { ok, reason: 'ok'|'locked'|'unknown-preset'|'silent'|'cooldown'|'voice-limit'|'synth-failed',
   *         preset, voices, spatial?, pan?, gain?, stolen?, durMs?, remainingMs?, maxVoices? }
   */
  function play(name, playOpts) {
    const preset = SOUND_PRESETS[name];
    if (!preset) {
      engine.stats.rejected += 1;
      return { ok: false, reason: 'unknown-preset', preset: String(name), voices: voices.length };
    }
    const p = playOpts && typeof playOpts === 'object' ? playOpts : {};
    if (!ctx || !engine.unlocked) {
      engine.stats.locked += 1;
      return { ok: false, reason: 'locked', preset: name, voices: voices.length };
    }
    let spatial = 1;
    let pan = 0;
    const hasSrc = isNum(p.x) && isNum(p.z);
    const hasListener = isNum(p.listenerX) && isNum(p.listenerZ);
    if (hasSrc && hasListener) {
      spatial = calcSpatialGain(p.listenerX, p.listenerZ, p.x, p.z, p.maxDist, p);
      pan = calcPan(p.listenerX, p.listenerZ, p.x, p.z, p.maxDist, p);
    } else if (isNum(p.pan)) {
      pan = clamp(p.pan, -1, 1);
    }
    if (hasSrc && hasListener && spatial <= 0) {
      engine.stats.silent += 1;
      return { ok: false, reason: 'silent', preset: name, voices: voices.length, spatial: 0, pan };
    }
    const volume = clamp(num(p.volume, 1), 0, AUDIO_DEFAULTS.maxPlayVolume);
    if (volume <= 0) {
      engine.stats.silent += 1;
      return { ok: false, reason: 'silent', preset: name, voices: voices.length, spatial, pan };
    }
    const now = clockMs;
    const last = lastPlayed[name];
    if (!p.force && last !== undefined && now - last < preset.cooldown) {
      engine.stats.throttled += 1;
      return {
        ok: false, reason: 'cooldown', preset: name, voices: voices.length,
        cooldownMs: preset.cooldown, remainingMs: preset.cooldown - (now - last),
      };
    }
    let stolen = false;
    if (voices.length >= engine.maxVoices) {
      let lowIdx = -1;
      let lowPrio = Infinity;
      let lowStart = Infinity;
      for (let i = 0; i < voices.length; i += 1) {
        const v = voices[i];
        if (v.priority < lowPrio || (v.priority === lowPrio && v.startMs < lowStart)) {
          lowPrio = v.priority; lowStart = v.startMs; lowIdx = i;
        }
      }
      if (lowIdx >= 0 && preset.priority > lowPrio) {
        stopVoice(voices[lowIdx]);
        voices.splice(lowIdx, 1);
        stolen = true;
        engine.stats.stolen += 1;
      } else {
        engine.stats.rejected += 1;
        return { ok: false, reason: 'voice-limit', preset: name, voices: voices.length, maxVoices: engine.maxVoices };
      }
    }
    const voiceGain = volume * spatial;
    const created = spawnVoice(ctx, master, preset, voiceGain, pan);
    if (!created) {
      engine.stats.failed += 1;
      return { ok: false, reason: 'synth-failed', preset: name, voices: voices.length };
    }
    const durMs = Math.max(1, preset.dur * 1000);
    voices.push({
      preset: name, priority: preset.priority, startMs: now, endMs: now + durMs,
      nodes: created.nodes, outNode: created.outNode, stopped: false,
    });
    lastPlayed[name] = now;
    engine.stats.played += 1;
    return {
      ok: true, reason: 'ok', preset: name, voices: voices.length,
      spatial, pan, gain: voiceGain * engine.masterVolume, stolen, durMs,
    };
  }

  /** 사운드 시계 진행(초) — 끝난 보이스 회수. 프레임 루프에서 호출. */
  function advance(dtSeconds) {
    const dt = isNum(dtSeconds) ? clamp(dtSeconds, 0, AUDIO_DEFAULTS.maxAdvanceDt) : 0;
    clockMs += dt * 1000;
    const now = clockMs;
    for (let i = voices.length - 1; i >= 0; i -= 1) {
      if (voices[i].endMs <= now) voices.splice(i, 1);
    }
    engine.clockMs = clockMs;
    return voices.length;
  }

  function setMasterVolume(v) {
    const nv = clamp(num(v, engine.masterVolume), 0, AUDIO_DEFAULTS.maxVolume);
    engine.masterVolume = nv;
    if (master && master.gain) {
      try {
        if (typeof master.gain.setTargetAtTime === 'function' && ctx && isNum(ctx.currentTime)) {
          master.gain.setTargetAtTime(nv, ctx.currentTime, 0.02);
        } else {
          master.gain.value = nv;
        }
      } catch {
        try { master.gain.value = nv; } catch { /* noop */ }
      }
    }
    return nv;
  }

  function setMaxVoices(n) {
    const nv = clamp(Math.floor(num(n, engine.maxVoices)), 1, AUDIO_DEFAULTS.maxVoicesCap);
    engine.maxVoices = nv;
    while (voices.length > nv) {
      const v = voices.shift();
      stopVoice(v);
      engine.stats.stolen += 1;
    }
    return nv;
  }

  function dispose() {
    while (voices.length) stopVoice(voices.pop());
    if (ctx && typeof ctx.close === 'function') {
      try {
        const p = ctx.close();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch { /* noop */ }
    }
    resumeEpoch += 1;
    ctx = null; master = null; comp = null; noiseBuffer = null; resumePending = null;
    engine.unlocked = false;
    return true;
  }

  const engine = {
    MODULE_ID,
    MODULE_VERSION,
    maxVoices: initialMax,
    masterVolume: initialVol,
    unlocked: false,
    clockMs: 0,
    stats: {
      played: 0, throttled: 0, rejected: 0, stolen: 0, locked: 0, silent: 0,
      failed: 0, unlockOk: 0, unlockFail: 0, resumeErrors: 0,
    },
    unlock,
    pendingUnlock() { return resumePending; },
    play,
    advance,
    setMasterVolume,
    setMaxVoices,
    dispose,
    isUnlocked() { return engine.unlocked === true; },
    activeVoices() { return voices.length; },
    hasContext() { return ctx !== null && master !== null; },
    getContext() { return ctx; },
  };
  return engine;
}

/**
 * 첫 제스처 1회로 engine.unlock() 을 안전 호출하는 바인더(호스트가 DOM 타깃을 주입 — 모듈은 DOM 전역을 모른다).
 * target: addEventListener/removeEventListener 를 가진 객체. opts: { events?, onUnlock? }
 * 반환: { disconnect(), trigger(), active } — 언락 성공 시 리스너 자동 해제.
 */
export function bindGestureUnlock(engine, target, opts = {}) {
  if (!engine || typeof engine.unlock !== 'function') return null;
  if (!target || typeof target.addEventListener !== 'function' || typeof target.removeEventListener !== 'function') return null;
  const o = opts && typeof opts === 'object' ? opts : {};
  const events = Array.isArray(o.events) && o.events.length
    ? o.events.filter((e) => typeof e === 'string')
    : ['pointerdown', 'touchstart', 'touchend', 'keydown', 'click'];
  if (!events.length) return null;
  let active = true;
  function teardown() {
    if (!active) return false;
    active = false;
    for (let i = 0; i < events.length; i += 1) {
      try { target.removeEventListener(events[i], handler); } catch { /* noop */ }
    }
    return true;
  }
  let observed = null;
  function confirm(ev) {
    if (!teardown()) return;
    if (typeof o.onUnlock === 'function') { try { o.onUnlock(ev); } catch { /* noop */ } }
  }
  function handler(ev) {
    if (!active) return false;
    try {
      if (engine.unlock() !== true) return false;
      const pending = typeof engine.pendingUnlock === 'function' ? engine.pendingUnlock() : null;
      if (typeof engine.isUnlocked === 'function' && engine.isUnlocked()) confirm(ev);
      else if (pending) {
        if (pending !== observed) {
          observed = pending;
          pending.then((running) => {
            if (pending === observed) { observed = null; if (running) confirm(ev); }
          });
        }
      } else if (typeof engine.isUnlocked !== 'function' || engine.isUnlocked()) confirm(ev);
      return true;
    } catch { return false; }
  }
  for (let i = 0; i < events.length; i += 1) {
    try {
      target.addEventListener(events[i], handler, { passive: true });
    } catch {
      try { target.addEventListener(events[i], handler); } catch { /* noop */ }
    }
  }
  return {
    disconnect: teardown,
    trigger: handler,
    get active() { return active; },
  };
}

/* ════════════════════════════════════════════════════════════════════════════
   2. ANIMATION — 상태 머신 · 포즈 블렌딩 · 전투 타이밍
   ════════════════════════════════════════════════════════════════════════════ */
export const ANIM_STATES = Object.freeze(['idle', 'walk', 'run', 'attack', 'skill', 'hit', 'dodge', 'dead']);
export const POSE_CHANNELS = Object.freeze(['bob', 'lean', 'twist', 'armL', 'armR', 'legL', 'legR', 'crouch']);

export const ANIM_CLIPS = Object.freeze({
  idle: Object.freeze({ duration: 2.4, loop: true, blend: 0.25, stride: 0, hitWindow: null, returnBlend: 0.2, hold: false }),
  walk: Object.freeze({ duration: 0.8, loop: true, blend: 0.18, stride: 1.5, hitWindow: null, returnBlend: 0.18, hold: false }),
  run: Object.freeze({ duration: 0.55, loop: true, blend: 0.14, stride: 2.6, hitWindow: null, returnBlend: 0.14, hold: false }),
  attack: Object.freeze({ duration: 0.42, loop: false, blend: 0.06, stride: 0, hitWindow: Object.freeze([0.35, 0.55]), returnBlend: 0.18, hold: false }),
  skill: Object.freeze({ duration: 0.68, loop: false, blend: 0.08, stride: 0, hitWindow: Object.freeze([0.45, 0.62]), returnBlend: 0.2, hold: false }),
  hit: Object.freeze({ duration: 0.26, loop: false, blend: 0.04, stride: 0, hitWindow: null, returnBlend: 0.14, hold: false }),
  dodge: Object.freeze({ duration: 0.34, loop: false, blend: 0.05, stride: 0, hitWindow: null, returnBlend: 0.12, hold: false }),
  dead: Object.freeze({ duration: 0.6, loop: false, blend: 0.12, stride: 0, hitWindow: null, returnBlend: 0.12, hold: true }),
});

export const LOCO_DEFAULTS = Object.freeze({ walkMinSpeed: 0.15, runMinSpeed: 4.2, maxSpeed: 30 });
export const ANIM_DEFAULTS = Object.freeze({
  blendDuration: 0.15, maxBlend: 2, maxDt: 0.25, minDuration: 0.02, maxDuration: 20,
  maxEvents: 64, maxStepsPerFrame: 4,
});

const LOCO_STATES = Object.freeze(['idle', 'walk', 'run']);
const isLoco = (s) => s === 'idle' || s === 'walk' || s === 'run';
const isHitState = (s) => s === 'attack' || s === 'skill';

/* ── 키프레임 포즈 데이터 (순수) ─────────────────────────────────────────── */
function fullPose(partial) {
  const p = {};
  for (let i = 0; i < POSE_CHANNELS.length; i += 1) {
    const ch = POSE_CHANNELS[i];
    p[ch] = isNum(partial && partial[ch]) ? clamp(partial[ch], -1, 1) : 0;
  }
  return Object.freeze(p);
}
function kf(t, partial) { return Object.freeze({ t, pose: fullPose(partial) }); }

export const ANIM_POSTURES = Object.freeze({
  idle: Object.freeze([
    kf(0, { bob: 0, armL: 0.04, armR: -0.04 }),
    kf(0.25, { bob: 0.45, armL: 0.1, armR: 0.02, lean: 0.03 }),
    kf(0.5, { bob: 0, armL: 0.04, armR: -0.04 }),
    kf(0.75, { bob: -0.15, armL: -0.02, armR: -0.1, lean: -0.02 }),
    kf(1, { bob: 0, armL: 0.04, armR: -0.04 }),
  ]),
  walk: Object.freeze([
    kf(0, { bob: 0, legL: 0.85, legR: -0.85, armL: -0.6, armR: 0.6, lean: 0.15, twist: 0.12 }),
    kf(0.25, { bob: 0.55, legL: 0, legR: 0, armL: 0, armR: 0, lean: 0.17, twist: 0 }),
    kf(0.5, { bob: 0, legL: -0.85, legR: 0.85, armL: 0.6, armR: -0.6, lean: 0.15, twist: -0.12 }),
    kf(0.75, { bob: 0.55, legL: 0, legR: 0, armL: 0, armR: 0, lean: 0.17, twist: 0 }),
    kf(1, { bob: 0, legL: 0.85, legR: -0.85, armL: -0.6, armR: 0.6, lean: 0.15, twist: 0.12 }),
  ]),
  run: Object.freeze([
    kf(0, { bob: 0.05, legL: 1, legR: -1, armL: -0.95, armR: 0.95, lean: 0.42, twist: 0.18, crouch: 0.1 }),
    kf(0.25, { bob: 0.8, legL: 0.1, legR: -0.1, armL: -0.1, armR: 0.1, lean: 0.46, twist: 0, crouch: 0.08 }),
    kf(0.5, { bob: 0.05, legL: -1, legR: 1, armL: 0.95, armR: -0.95, lean: 0.42, twist: -0.18, crouch: 0.1 }),
    kf(0.75, { bob: 0.8, legL: -0.1, legR: 0.1, armL: 0.1, armR: -0.1, lean: 0.46, twist: 0, crouch: 0.08 }),
    kf(1, { bob: 0.05, legL: 1, legR: -1, armL: -0.95, armR: 0.95, lean: 0.42, twist: 0.18, crouch: 0.1 }),
  ]),
  attack: Object.freeze([
    kf(0, { armR: 0.1, lean: 0.05 }),
    kf(0.22, { armR: -0.85, twist: -0.55, lean: -0.12, armL: 0.45, crouch: 0.15, legL: 0.2, legR: -0.2 }),
    kf(0.42, { armR: 1, twist: 0.65, lean: 0.4, armL: -0.35, crouch: 0.2, legL: -0.3, legR: 0.4 }),
    kf(0.62, { armR: 0.75, twist: 0.5, lean: 0.28, armL: -0.25, crouch: 0.12, legL: -0.2, legR: 0.3 }),
    kf(1, { armR: 0.15, twist: 0.1, lean: 0.08, crouch: 0.02 }),
  ]),
  skill: Object.freeze([
    kf(0, { armL: 0.1, armR: 0.1 }),
    kf(0.3, { armL: -0.7, armR: -0.7, lean: -0.25, crouch: 0.35, twist: 0.15, bob: -0.2 }),
    kf(0.5, { armL: 0.9, armR: 0.95, lean: 0.35, crouch: 0.1, twist: -0.2, bob: 0.35 }),
    kf(0.7, { armL: 0.6, armR: 0.7, lean: 0.2, crouch: 0.08, twist: -0.1 }),
    kf(1, { armL: 0.15, armR: 0.15, lean: 0.05 }),
  ]),
  hit: Object.freeze([
    kf(0, { lean: -0.55, twist: 0.3, armL: 0.5, armR: 0.35, crouch: 0.15, bob: -0.2 }),
    kf(0.4, { lean: -0.35, twist: 0.18, armL: 0.3, armR: 0.2, crouch: 0.1, bob: -0.1 }),
    kf(1, {}),
  ]),
  dodge: Object.freeze([
    kf(0, { crouch: 0.2 }),
    kf(0.3, { crouch: 0.9, lean: 0.55, twist: -0.6, legL: 0.6, legR: -0.5, armL: 0.3, armR: -0.3, bob: -0.4 }),
    kf(0.7, { crouch: 0.75, lean: 0.4, twist: -0.4, legL: 0.4, legR: -0.3, armL: 0.2, armR: -0.2, bob: -0.25 }),
    kf(1, { crouch: 0.1 }),
  ]),
  dead: Object.freeze([
    kf(0, { lean: -0.2, crouch: 0.2 }),
    kf(0.5, { lean: 0.8, crouch: 0.85, armL: 0.4, armR: 0.4, twist: 0.25, bob: -0.6 }),
    kf(1, { lean: 0.95, crouch: 1, armL: 0.55, armR: 0.55, twist: 0.35, bob: -0.85, legL: 0.2, legR: -0.2 }),
  ]),
});

/** 키프레임 배열을 t(0..1)에서 smoothstep 보간해 out 포즈에 기록(할당 없음·반환 out). */
export function keyframePose(keyframes, t, out) {
  const res = out && typeof out === 'object' ? out : {};
  const list = Array.isArray(keyframes) && keyframes.length ? keyframes : ANIM_POSTURES.idle;
  const tt = clamp(num(t, 0), 0, 1);
  let a = list[0];
  let b = list[list.length - 1];
  for (let i = 0; i < list.length - 1; i += 1) {
    if (tt >= list[i].t && tt <= list[i + 1].t) { a = list[i]; b = list[i + 1]; break; }
  }
  const span = b.t - a.t;
  const u = span > 1e-9 ? smoothstep((tt - a.t) / span) : 0;
  for (let c = 0; c < POSE_CHANNELS.length; c += 1) {
    const ch = POSE_CHANNELS[c];
    const va = num(a.pose[ch], 0);
    const vb = num(b.pose[ch], 0);
    res[ch] = clamp(va + (vb - va) * u, -1, 1);
  }
  return res;
}

/** 상태 포즈 샘플(순수) — clipT 0..1 (walk/run 은 보행 위상 stepPhase 를 넘긴다). */
export function samplePose(state, clipT, out) {
  const key = Object.prototype.hasOwnProperty.call(ANIM_POSTURES, state) ? state : 'idle';
  return keyframePose(ANIM_POSTURES[key], clipT, out);
}

/** 두 포즈를 weight(0..1, 이미 smoothstep 된 값)로 선형 보간해 out 에 기록. */
export function blendPose(fromPose, toPose, weight, out) {
  const res = out && typeof out === 'object' ? out : {};
  const w = clamp(num(weight, 0), 0, 1);
  const a = fromPose && typeof fromPose === 'object' ? fromPose : {};
  const b = toPose && typeof toPose === 'object' ? toPose : {};
  for (let c = 0; c < POSE_CHANNELS.length; c += 1) {
    const ch = POSE_CHANNELS[c];
    const va = clamp(num(a[ch], 0), -1, 1);
    const vb = clamp(num(b[ch], 0), -1, 1);
    res[ch] = va + (vb - va) * w;
  }
  return res;
}

/**
 * 속도 → 보행 상태. walkMinSpeed(기본 0.15) 이하 idle, runMinSpeed(기본 4.2) 미만 walk, 이상 run.
 * 비유한 속도 → 0(idle).
 */
export function locomotionForSpeed(speed, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const walkMin = isNum(o.walkMinSpeed) ? Math.max(0, o.walkMinSpeed) : LOCO_DEFAULTS.walkMinSpeed;
  const runMinRaw = isNum(o.runMinSpeed) ? o.runMinSpeed : LOCO_DEFAULTS.runMinSpeed;
  const runMin = Math.max(walkMin, runMinRaw);
  const s = isNum(speed) ? Math.max(0, speed) : 0;
  if (s <= walkMin) return 'idle';
  if (s < runMin) return 'walk';
  return 'run';
}

/**
 * 속도 연동 보행 위상(순수). 한 주기(0..1) = 두 걸음 — 위상 0.5(왼발)·1.0→0(오른발) 교차가 발걸음.
 * phase: 현재 위상(0..1) · speed: 이동 속도(m/s) · dt: 초 · stride: 한 주기 이동 거리(m)
 * 반환: { phase(0..1), steps(이번 dt 에 교차한 발걸음 수), side(첫 교차 발: 'left'|'right'|null),
 *         distance(이동 거리), cycles(완료 주기 수) }
 * 위상 0.5 교차 = 왼발(k 홀수), 1.0 교차 = 오른발(k 짝수).
 */
export function advanceStepPhase(phase, speed, dt, stride) {
  const p0raw = isNum(phase) ? phase : 0;
  const p0 = p0raw - Math.floor(p0raw);
  const s = isNum(speed) ? Math.max(0, speed) : 0;
  const d = isNum(dt) ? Math.max(0, dt) : 0;
  const L = isNum(stride) && stride > 0 ? stride : 0;
  if (s <= 0 || d <= 0 || L <= 0) return { phase: p0, steps: 0, side: null, distance: 0, cycles: 0 };
  const dist = s * d;
  const u0 = p0;
  const u1 = u0 + dist / L;
  const EPS = 1e-9;
  const k0 = Math.floor(2 * u0 + EPS);
  const k1 = Math.floor(2 * u1 + EPS);
  const steps = Math.max(0, k1 - k0);
  const firstK = k0 + 1;
  const side = steps > 0 ? ((firstK % 2 === 1) ? 'left' : 'right') : null;
  const cycles = Math.floor(u1 + EPS);
  const p = u1 - cycles;
  return { phase: p < 0 ? 0 : (p >= 1 ? 0 : p), steps, side, distance: dist, cycles };
}

function sanitizeHitWindow(w) {
  if (!Array.isArray(w) || w.length < 2) return null;
  let s = isNum(w[0]) ? clamp(w[0], 0, 1) : NaN;
  let e = isNum(w[1]) ? clamp(w[1], 0, 1) : NaN;
  if (!isNum(s) || !isNum(e)) return null;
  if (e < s) { const t = s; s = e; e = t; }
  return Object.freeze([s, e]);
}

function buildClips(overrides) {
  const out = {};
  for (let i = 0; i < ANIM_STATES.length; i += 1) {
    const st = ANIM_STATES[i];
    const base = ANIM_CLIPS[st];
    const ov = overrides && typeof overrides === 'object' && overrides[st] && typeof overrides[st] === 'object' ? overrides[st] : null;
    if (!ov) { out[st] = base; continue; }
    out[st] = Object.freeze({
      duration: clamp(isNum(ov.duration) ? ov.duration : base.duration, ANIM_DEFAULTS.minDuration, ANIM_DEFAULTS.maxDuration),
      loop: typeof ov.loop === 'boolean' ? ov.loop : base.loop,
      blend: clamp(isNum(ov.blend) ? ov.blend : base.blend, 0, ANIM_DEFAULTS.maxBlend),
      stride: isNum(ov.stride) && ov.stride >= 0 ? ov.stride : base.stride,
      hitWindow: ov.hitWindow !== undefined ? sanitizeHitWindow(ov.hitWindow) : base.hitWindow,
      returnBlend: clamp(isNum(ov.returnBlend) ? ov.returnBlend : base.returnBlend, 0, ANIM_DEFAULTS.maxBlend),
      hold: typeof ov.hold === 'boolean' ? ov.hold : base.hold,
    });
  }
  return out;
}

/**
 * 애니메이션 컨트롤러 — 상태 머신 + 포즈 블렌딩 + 전투 타이밍.
 * opts: { initial:'idle', onHitFrame(ev), onStep(ev), clips:{state:{...}}, walkMinSpeed, runMinSpeed }
 */
export function createAnimController(opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const clips = buildClips(o.clips);
  const locoOpts = {
    walkMinSpeed: isNum(o.walkMinSpeed) ? Math.max(0, o.walkMinSpeed) : LOCO_DEFAULTS.walkMinSpeed,
    runMinSpeed: isNum(o.runMinSpeed) ? Math.max(0, o.runMinSpeed) : LOCO_DEFAULTS.runMinSpeed,
  };
  const initState = ANIM_STATES.includes(o.initial) ? o.initial : 'idle';

  const fromPose = samplePose(initState, 0);
  const pose = samplePose(initState, 0);
  const tmpPose = samplePose(initState, 0);
  const events = [];
  let stateRevision = 0;

  function emit(ev, cb) {
    events.push(ev);
    if (events.length > ANIM_DEFAULTS.maxEvents) events.splice(0, events.length - ANIM_DEFAULTS.maxEvents);
    if (typeof cb === 'function') {
      try { cb(ev); } catch { /* 콜백 예외가 게임 루프를 멈추지 않게 */ }
    }
  }
  const copyPose = (src, dst) => {
    for (let c = 0; c < POSE_CHANNELS.length; c += 1) dst[POSE_CHANNELS[c]] = src[POSE_CHANNELS[c]];
    return dst;
  };

  const initClip = clips[initState];
  const ctrl = {
    MODULE_ID,
    MODULE_VERSION,
    state: initState,
    prevState: initState,
    stateTime: 0,
    clipT: 0,
    duration: initClip.duration,
    loop: initClip.loop,
    hold: initClip.hold,
    hitWindow: initClip.hitWindow,
    hitFired: false,
    returnState: null,
    returnBlend: initClip.returnBlend,
    fromPose,
    pose,
    blendDuration: 0,
    blendElapsed: 0,
    blendWeight: 1,
    stepPhase: 0,
    speed: 0,
    desiredLoco: isLoco(initState) ? initState : 'idle',
    hitstopMs: 0,
    frozen: false,
    frameScale: 1,
    animTime: 0,
    transitions: 0,
    onHitFrame: typeof o.onHitFrame === 'function' ? o.onHitFrame : null,
    onStep: typeof o.onStep === 'function' ? o.onStep : null,

    /**
     * 상태 전환 — 현재 포즈 스냅샷에서 새 상태 포즈로 blendDuration(초) 동안 smoothstep 보간.
     * opts: { duration, hitWindow, loop, force, returnState, returnBlend }
     */
    transitionTo(nextState, blendDuration, tOpts) {
      const t = tOpts && typeof tOpts === 'object' ? tOpts : {};
      if (!ANIM_STATES.includes(nextState)) return false;
      if (ctrl.state === 'dead' && nextState !== 'dead' && !t.force) return false;
      const clip = clips[nextState];
      if (nextState === ctrl.state) {
        if (clip.loop || nextState === 'dead') return false; // 루프 재진입·죽음 중복 무시
        if (nextState === 'dead' && !t.force) return false;
      }
      copyPose(ctrl.pose, ctrl.fromPose);
      ctrl.prevState = ctrl.state;
      ctrl.state = nextState;
      ctrl.stateTime = 0;
      ctrl.clipT = 0;
      ctrl.hitFired = false;
      ctrl.duration = clamp(isNum(t.duration) ? t.duration : clip.duration, ANIM_DEFAULTS.minDuration, ANIM_DEFAULTS.maxDuration);
      ctrl.loop = typeof t.loop === 'boolean' ? t.loop : clip.loop;
      ctrl.hold = clip.hold === true;
      ctrl.hitWindow = t.hitWindow !== undefined ? sanitizeHitWindow(t.hitWindow) : clip.hitWindow;
      ctrl.returnState = ANIM_STATES.includes(t.returnState) ? t.returnState : null;
      ctrl.returnBlend = clamp(isNum(t.returnBlend) ? t.returnBlend : clip.returnBlend, 0, ANIM_DEFAULTS.maxBlend);
      const bd = isNum(blendDuration) ? blendDuration : clip.blend;
      ctrl.blendDuration = clamp(bd, 0, ANIM_DEFAULTS.maxBlend);
      ctrl.blendElapsed = 0;
      if (isLoco(nextState)) ctrl.desiredLoco = nextState;
      if (ctrl.blendDuration <= 1e-6) {
        ctrl.blendWeight = 1;
        ctrl.blendElapsed = 0;
        samplePose(nextState, (nextState === 'walk' || nextState === 'run') ? ctrl.stepPhase : 0, ctrl.pose);
        copyPose(ctrl.pose, ctrl.fromPose);
      } else {
        ctrl.blendWeight = 0;
      }
      ctrl.transitions += 1;
      stateRevision += 1;
      return true;
    },

    /**
     * 1프레임 진행. opts: { speed, hitstopMs, autoLocomotion(기본 true) }
     * 히트스탑(stepHitstop)으로 동결된 시간만큼 애니메이션 시계·블렌드·히트윈도우·보행 위상이 멈춘다.
     * 반환: ctrl (체이닝).
     */
    update(dt, uOpts) {
      const u = uOpts && typeof uOpts === 'object' ? uOpts : {};
      const rawDt = isNum(dt) ? clamp(dt, 0, ANIM_DEFAULTS.maxDt) : 0;
      if (isNum(u.speed)) {
        ctrl.speed = clamp(u.speed, 0, LOCO_DEFAULTS.maxSpeed);
        ctrl.desiredLoco = locomotionForSpeed(ctrl.speed, locoOpts);
      }
      if (isNum(u.hitstopMs) && u.hitstopMs > 0) ctrl.hitstopMs = requestHitstop(ctrl.hitstopMs, u.hitstopMs);

      let animDt = rawDt;
      let scale = 1;
      if (rawDt > 0 && ctrl.hitstopMs > 0) {
        const hs = stepHitstop(ctrl.hitstopMs, rawDt);
        ctrl.hitstopMs = hs.hitstopT < 1e-6 ? 0 : hs.hitstopT; // 프레임 경계 부동소수 잔여 정리
        scale = clamp(hs.scale, 0, 1);
        animDt = rawDt * scale;
      }
      ctrl.frameScale = scale;
      ctrl.frozen = rawDt > 0 && animDt <= 1e-12;
      if (animDt <= 1e-12) { if (ctrl.frozen) ctrl.frameScale = 0; return ctrl; } // 히트스탑 완전 동결 — 시간 정지

      ctrl.animTime += animDt;
      const autoLoco = u.autoLocomotion !== false;
      if (autoLoco && isLoco(ctrl.state) && ctrl.desiredLoco !== ctrl.state) {
        ctrl.transitionTo(ctrl.desiredLoco, clips[ctrl.desiredLoco].blend);
      }

      const currentRevision = stateRevision;
      const previousStateTime = ctrl.stateTime;
      ctrl.stateTime += animDt;
      let clipT;
      if (ctrl.loop) {
        clipT = (ctrl.stateTime / ctrl.duration) % 1;
        if (clipT < 0) clipT += 1;
      } else {
        clipT = Math.min(1, ctrl.stateTime / ctrl.duration);
      }

      // ── hitWindow 1회 발화 (attack / skill) ──
      ctrl.clipT = clipT;
      if (!ctrl.hitFired && ctrl.hitWindow && isHitState(ctrl.state)) {
        const ws = ctrl.hitWindow[0];
        const we = ctrl.hitWindow[1];
        // Looping attack overrides still cross the first window when clipT wraps.
        if (previousStateTime <= we * ctrl.duration && ctrl.stateTime >= ws * ctrl.duration) {
          ctrl.hitFired = true;
          emit({ type: 'hit', state: ctrl.state, clipT, time: ctrl.animTime, window: [ws, we] }, ctrl.onHitFrame);
          if (stateRevision !== currentRevision) return ctrl;
        }
      }

      // ── 속도 연동 보행 위상 → 발걸음 이벤트 ──
      if (ctrl.state === 'walk' || ctrl.state === 'run') {
        const stride = clips[ctrl.state].stride;
        const res = advanceStepPhase(ctrl.stepPhase, ctrl.speed, animDt, stride);
        ctrl.stepPhase = res.phase;
        if (res.steps > 0 && res.side) {
          const n = Math.min(res.steps, ANIM_DEFAULTS.maxStepsPerFrame);
          let side = res.side;
          for (let i = 0; i < n; i += 1) {
            emit({ type: 'step', side, phase: ctrl.stepPhase, time: ctrl.animTime, speed: ctrl.speed, state: ctrl.state }, ctrl.onStep);
            if (stateRevision !== currentRevision) return ctrl;
            side = side === 'left' ? 'right' : 'left';
          }
        }
      }

      // ── 포즈 샘플(target) + smoothstep 블렌드 ──
      const poseT = (ctrl.state === 'walk' || ctrl.state === 'run') ? ctrl.stepPhase : clipT;
      samplePose(ctrl.state, poseT, tmpPose);
      if (ctrl.blendElapsed < ctrl.blendDuration) {
        ctrl.blendElapsed = Math.min(ctrl.blendDuration, ctrl.blendElapsed + animDt);
        ctrl.blendWeight = smoothstep(ctrl.blendElapsed / ctrl.blendDuration);
      } else {
        ctrl.blendWeight = 1;
      }
      blendPose(ctrl.fromPose, tmpPose, ctrl.blendWeight, ctrl.pose);

      // ── 원샷 상태 종료 → 복귀 ──
      if (!ctrl.loop && ctrl.stateTime >= ctrl.duration) {
        if (ctrl.hold) {
          ctrl.stateTime = ctrl.duration;
          ctrl.clipT = 1;
          samplePose(ctrl.state, 1, ctrl.pose);
          ctrl.blendWeight = 1;
          copyPose(ctrl.pose, ctrl.fromPose);
        } else {
          const next = ctrl.returnState || ctrl.desiredLoco || 'idle';
          ctrl.transitionTo(next, ctrl.returnBlend);
        }
      }
      return ctrl;
    },

    /** 히트스탑 요청(ms) — 기존 잔여와 최댓값(requestHitstop). */
    addHitstop(ms) {
      ctrl.hitstopMs = requestHitstop(ctrl.hitstopMs, ms);
      return ctrl.hitstopMs;
    },

    /** 이벤트 큐(hit·step) 꺼내기 — 꺼내면 비워진다. */
    drainEvents() {
      const out = events.slice();
      events.length = 0;
      return out;
    },

    /** 보행 속도만 갱신(다음 update 의 자동 보행 전환에 반영). */
    setSpeed(speed) {
      if (isNum(speed)) {
        ctrl.speed = clamp(speed, 0, LOCO_DEFAULTS.maxSpeed);
        ctrl.desiredLoco = locomotionForSpeed(ctrl.speed, locoOpts);
      }
      return ctrl.speed;
    },

    /** 하드 리셋 — 블렌드 없이 state 의 0프레임 포즈로. */
    reset(state) {
      stateRevision += 1;
      const next = ANIM_STATES.includes(state) ? state : 'idle';
      const clip = clips[next];
      ctrl.state = next;
      ctrl.prevState = next;
      ctrl.stateTime = 0;
      ctrl.clipT = 0;
      ctrl.duration = clip.duration;
      ctrl.loop = clip.loop;
      ctrl.hold = clip.hold;
      ctrl.hitWindow = clip.hitWindow;
      ctrl.hitFired = false;
      ctrl.returnState = null;
      ctrl.returnBlend = clip.returnBlend;
      ctrl.blendDuration = 0;
      ctrl.blendElapsed = 0;
      ctrl.blendWeight = 1;
      ctrl.stepPhase = 0;
      ctrl.speed = 0;
      ctrl.desiredLoco = isLoco(next) ? next : 'idle';
      ctrl.hitstopMs = 0;
      ctrl.frozen = false;
      ctrl.frameScale = 1;
      ctrl.animTime = 0;
      samplePose(next, 0, ctrl.pose);
      copyPose(ctrl.pose, ctrl.fromPose);
      events.length = 0;
      return ctrl;
    },

    /** 현재 상태 스냅샷(읽기용 새 객체 · 포즈는 복사). */
    getSnapshot() {
      const p = {};
      copyPose(ctrl.pose, p);
      return {
        state: ctrl.state,
        prevState: ctrl.prevState,
        stateTime: ctrl.stateTime,
        clipT: ctrl.clipT,
        duration: ctrl.duration,
        loop: ctrl.loop,
        hold: ctrl.hold,
        hitWindow: ctrl.hitWindow ? [ctrl.hitWindow[0], ctrl.hitWindow[1]] : null,
        hitFired: ctrl.hitFired,
        blendWeight: ctrl.blendWeight,
        blendDuration: ctrl.blendDuration,
        stepPhase: ctrl.stepPhase,
        speed: ctrl.speed,
        desiredLoco: ctrl.desiredLoco,
        hitstopMs: ctrl.hitstopMs,
        frozen: ctrl.frozen,
        frameScale: ctrl.frameScale,
        animTime: ctrl.animTime,
        transitions: ctrl.transitions,
        eventsPending: events.length,
        pose: p,
      };
    },
  };
  return ctrl;
}

/**
 * ANIMATION 컨트롤러 → AUDIO 엔진 연결 — onStep(발걸음)을 'step' 프리셋으로 재생.
 * opts: { getPosition(ev)→{x,z}, x, z, listener:{x,z,yaw}|{x,z,facingYaw}, stepVolume(기본 1) }
 * 반환: { disconnect() } | null
 */
export function connectAnimToAudio(anim, audio, opts = {}) {
  if (!anim || typeof anim !== 'object' || typeof anim.update !== 'function' || !audio || typeof audio.play !== 'function') return null;
  const o = opts && typeof opts === 'object' ? opts : {};
  const prevStep = typeof anim.onStep === 'function' ? anim.onStep : null;
  const getPos = typeof o.getPosition === 'function'
    ? o.getPosition
    : ((isNum(o.x) || isNum(o.z)) ? () => ({ x: o.x, z: o.z }) : null);
  const listener = o.listener && typeof o.listener === 'object' ? o.listener : null;
  const stepVolume = isNum(o.stepVolume) ? clamp(o.stepVolume, 0, 4) : 1;
  function wrapper(ev) {
    if (prevStep) { try { prevStep(ev); } catch { /* noop */ } }
    const playOpts = { volume: stepVolume * (ev && ev.state === 'run' ? 1.15 : 0.85) };
    if (getPos) {
      const pos = getPos(ev) || {};
      if (isNum(pos.x)) playOpts.x = pos.x;
      if (isNum(pos.z)) playOpts.z = pos.z;
      if (listener && isNum(listener.x) && isNum(listener.z)) {
        playOpts.listenerX = listener.x;
        playOpts.listenerZ = listener.z;
      }
    }
    if (listener) {
      if (isNum(listener.yaw)) playOpts.facingYaw = listener.yaw;
      else if (isNum(listener.facingYaw)) playOpts.facingYaw = listener.facingYaw;
    }
    try { return audio.play('step', playOpts); } catch { return null; }
  }
  anim.onStep = wrapper;
  return {
    disconnect() {
      if (anim.onStep === wrapper) anim.onStep = prevStep;
    },
  };
}
