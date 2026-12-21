// darkchoco_audio_v48.js — 《다크 솔트》 다크초코 3D 엔진 v4.8 「3D 공간 오디오 · 동적 BGM 크로스페이드 · iOS 언락」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 박지훈 님 지시: "아이폰 사파리에서도 소리가 바로 나야지 · 공간감 · 마을/필드/카타콤/보스 음악이 자연스럽게" —
//   독립 worktree(choco/v48-spatial-audio-bgm) · 본편(index.html · dungeon3d.js) 무수정 · 외부 오디오 파일 0(절차 합성) + 하이브리드 샘플 로드.
//
//  ■ 1. iOS Safari · 모바일 WebAudio 무결점 언락 & 보이스 풀링
//    · createAudioEngineV48({ maxVoices: 16, cooldownMs: 40, ... })
//        - 첫 터치/포인터다운(제스처 핸들러 안)에서 AudioContext.resume() + 무음 1샘플 버퍼 재생
//          (playSilentUnlockPulse)으로 iOS Safari 잠금을 즉시 해제. 상태 전이 locked → unlocking → unlocked.
//        - handleVisibility('hidden'|'visible') + bindVisibilityPause(engine, 문서객체) — 백그라운드 전환 시
//          자동 일시정지(ctx.suspend · BGM 시간 동결), 복귀 시 재개(ctx.resume · 상태 복원).
//        - 보이스 풀: 동시 발음 상한(maxVoices 기본 16, 1..32). 가득 차면 가장 낮은 우선순위 보이스를,
//          같으면 가장 오래된 보이스를 자동 스틸링(새 우선순위 ≥ 최저 우선순위일 때). 더 낮은 우선순위는 voice-limit 거절.
//        - 동일 효과음 쿨다운 스로틀: preset.cooldownMs 와 엔진 cooldownMs(기본 40ms) 중 큰 값.
//          연타 폭주를 조용히 거절(reason:'cooldown'), force:true 로 우회.
//    · bindIosUnlock(engine, target) — 호스트가 넘긴 DOM 타깃에 첫 제스처 1회 바인딩, 언락 확인 후 자동 해제.
//
//  ■ 2. 3D 공간 거리 감쇠 & 스테레오 패닝 + 절차/하이브리드 전투 SFX 합성기
//    · calcRolloffGain(listenerX, listenerZ, srcX, srcZ, opts) — 월드 좌표 (x, z) 기반 거리 감쇠.
//        power 모델: d ≤ nearDist → 1, d ≥ maxDist → 0, 사이 (1 - t)^rolloff.  inverse 모델: near / (near + rolloff·(d-near)).
//    · calcStereoPan(listenerX, listenerZ, srcX, srcZ, opts) — 청자 yaw(0=+Z 전방 · 오른쪽 단위벡터 (cos yaw, -sin yaw)) 기준 [-1,1].
//    · panToStereoGains(pan) — equal-power 좌/우 게인(L²+R²=1). spatialAudioParams(listener, source, opts) — 종합 파라미터.
//    · SFX_PRESETS 12종(필수 9종: slash · metalHit · crit · bowShot · cast · potion · levelUp · blessing · footstep,
//        추가 hit · bossRoar · death) — 오실레이터 + 시드 노이즈 레이어 레시피. 외부 파일 로드 실패/부재 시 즉시 합성 폴백.
//    · loadSamplePack(sources, opts) — 하이브리드: 외부 샘플(fetch → decodeAudioData) 성공 시 그 버퍼를, 실패 시
//        절차 합성으로 즉시 폴백(결과에 status:'procedural' · reason). 절대 reject 하지 않음.
//
//  ■ 3. 5개 존 동적 BGM 크로스페이드 컨트롤러
//    · BGM_ZONES: arden_town(마을 평화) · field_combat(필드 교전) · catacomb(카타콤 긴장) · boss_azgorath(보스 격렬) · cutscene(컷신 앰비언트)
//    · setZone(zone, { fadeSeconds, curve }) — 1.2~2.0s(트랙별 기본값) 클릭 없는 크로스페이드.
//        curve: linear · exponential · equalPower. AudioParam.setValueCurveAtTime 곡선 예약 + advance(dt) 논리 게인 동기.
//        완료 시 이전 트랙 게인 정확히 0 · 패드 오실레이터 stop · 게인 disconnect · 트랙 맵에서 제거(누수 0).
//        크로스페이드 도중 다른 존 요청 시 이전-이전 트랙 즉시 회수 · 진행 중 트랙에서 새 페이드(인터럽트).
//    · setBgmVolume / setSfxVolume / setBgmMuted / setSfxMuted / setMuted — BGM·SFX 독립 볼륨·음소거.
//
//  · 시간은 인자(advance(dt))로만 흐른다 — Date/performance 시계 조회 없음(결정론 · Node 테스트 100%).
//  · 난수 없음(xorshift32 시드 노이즈) · DOM 전역 직접 접근 없음(globalThis · 호스트 주입 타깃만) · 입력 객체 불변 · 전 API fail-closed.
//  · 검증: qa/qa_darkchoco_audio_v48.mjs (Node) · qa/audio_v48_preview.html + qa/smoke_darkchoco_audio_v48.py (Playwright WebGL2/WebAudio)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_audio_v48';
export const MODULE_VERSION = '48.0.0';

const TAU = Math.PI * 2;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v, d = 0) => (isNum(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/* ════════════════════════════════════════════════════════════════════════════
   1. 순수 수학 — 3D 거리 감쇠 · 스테레오 패닝 · 크로스페이드 곡선
   ════════════════════════════════════════════════════════════════════════════ */
export const SPATIAL_V48_DEFAULTS = Object.freeze({
  nearDist: 1.5,
  maxDist: 22,
  rolloff: 1.6,
  model: 'power', // 'power' | 'inverse'
});

export const AUDIO_V48_DEFAULTS = Object.freeze({
  maxVoices: 16,
  maxVoicesCap: 32,
  cooldownMs: 40,
  masterVolume: 0.8,
  bgmVolume: 0.55,
  sfxVolume: 0.85,
  crossfadeSeconds: 1.5,
  crossfadeCurve: 'equalPower',
  maxPlayVolume: 4,
  maxAdvanceDt: 2,
});

export const CROSSFADE_RANGE = Object.freeze({ minSeconds: 1.2, maxSeconds: 2.0, defaultSeconds: 1.5 });
export const CROSSFADE_CURVES = Object.freeze(['linear', 'exponential', 'equalPower']);
export const CROSSFADE_CURVE_POINTS = 32;

/**
 * 거리 감쇠 순수 함수 — 월드 평면 좌표 (x, z) 기반 0..1 게인.
 * opts: { nearDist=1.5, maxDist=22, rolloff=1.6, model='power'|'inverse' }
 *  · d ≤ nearDist → 1, d ≥ maxDist → 0
 *  · power:   (1 - t)^rolloff  (t = (d - near)/(max - near))
 *  · inverse: near / (near + rolloff · (d - near))
 * 비유한 좌표 → 0 (fail-closed).
 */
export function calcRolloffGain(listenerX, listenerZ, srcX, srcZ, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  if (!isNum(listenerX) || !isNum(listenerZ) || !isNum(srcX) || !isNum(srcZ)) return 0;
  const maxD = isNum(o.maxDist) ? o.maxDist : SPATIAL_V48_DEFAULTS.maxDist;
  if (!(maxD > 0)) return 0;
  const nearRaw = isNum(o.nearDist) ? o.nearDist : SPATIAL_V48_DEFAULTS.nearDist;
  const near = clamp(nearRaw, 0, maxD);
  const rolloff = isNum(o.rolloff) ? clamp(o.rolloff, 0.05, 8) : SPATIAL_V48_DEFAULTS.rolloff;
  const model = o.model === 'inverse' ? 'inverse' : 'power';
  const d = Math.hypot(srcX - listenerX, srcZ - listenerZ);
  if (!isNum(d)) return 0;
  if (d <= near) return 1;
  if (d >= maxD) return 0;
  if (model === 'inverse') {
    const denom = near + rolloff * (d - near);
    if (!(denom > 0)) return 0;
    return clamp(near / denom, 0, 1);
  }
  const t = (d - near) / Math.max(1e-9, maxD - near);
  return Math.pow(1 - t, rolloff);
}

/**
 * 스테레오 패닝 순수 함수 — 청자 yaw(0=+Z 전방, 전방 (sin yaw, cos yaw), 오른쪽 (cos yaw, -sin yaw)) 기준 [-1, 1].
 * opts: { facingYaw | listenerYaw, maxDist=22 }
 * 비유한 좌표 → 0.
 */
export function calcStereoPan(listenerX, listenerZ, srcX, srcZ, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  if (!isNum(listenerX) || !isNum(listenerZ) || !isNum(srcX) || !isNum(srcZ)) return 0;
  const maxD = isNum(o.maxDist) && o.maxDist > 0 ? o.maxDist : SPATIAL_V48_DEFAULTS.maxDist;
  let yaw = 0;
  if (isNum(o.facingYaw)) yaw = o.facingYaw;
  else if (isNum(o.listenerYaw)) yaw = o.listenerYaw;
  else if (isNum(o.yaw)) yaw = o.yaw;
  if (!isNum(yaw)) yaw = 0;
  const dx = srcX - listenerX;
  const dz = srcZ - listenerZ;
  const lateral = dx * Math.cos(yaw) - dz * Math.sin(yaw);
  if (!isNum(lateral)) return 0;
  return clamp(lateral / maxD, -1, 1);
}

/** equal-power 스테레오 게인 — pan -1(왼쪽) .. 0(중앙) .. +1(오른쪽). L² + R² = 1. */
export function panToStereoGains(pan) {
  const p = clamp(num(pan, 0), -1, 1);
  const angle = (p + 1) * (Math.PI / 4);
  return { gainL: Math.cos(angle), gainR: Math.sin(angle) };
}

/**
 * 공간 파라미터 종합 — listener { x, z, yaw? } · source { x, z } → { distance, gain, pan, gainL, gainR, audible }.
 * opts: { nearDist, maxDist, rolloff, model, facingYaw }
 */
export function spatialAudioParams(listener, source, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const lx = listener && isNum(listener.x) ? listener.x : NaN;
  const lz = listener && isNum(listener.z) ? listener.z : NaN;
  const sx = source && isNum(source.x) ? source.x : NaN;
  const sz = source && isNum(source.z) ? source.z : NaN;
  if (!isNum(lx) || !isNum(lz) || !isNum(sx) || !isNum(sz)) {
    return { distance: Infinity, gain: 0, pan: 0, gainL: Math.SQRT1_2, gainR: Math.SQRT1_2, audible: false };
  }
  const maxD = isNum(o.maxDist) ? o.maxDist : SPATIAL_V48_DEFAULTS.maxDist;
  const panOpts = {
    maxDist: maxD,
    facingYaw: isNum(o.facingYaw) ? o.facingYaw : (listener && (isNum(listener.yaw) ? listener.yaw : (isNum(listener.facingYaw) ? listener.facingYaw : 0))),
  };
  const distance = Math.hypot(sx - lx, sz - lz);
  const gain = calcRolloffGain(lx, lz, sx, sz, o);
  const pan = calcStereoPan(lx, lz, sx, sz, panOpts);
  const g = panToStereoGains(pan);
  return { distance, gain, pan, gainL: g.gainL, gainR: g.gainR, audible: gain > 0 };
}

/** 크로스페이드 곡선 순수 함수 — p(0..1)에서 { out, in }. 양 끝은 정확히 out=1/in=0 → out=0/in=1. */
export function evaluateCrossfade(p, curve) {
  const x = clamp(num(p, 0), 0, 1);
  if (x <= 0) return { out: 1, in: 0 };
  if (x >= 1) return { out: 0, in: 1 };
  if (curve === 'linear') return { out: 1 - x, in: x };
  if (curve === 'exponential') {
    const k = 4;
    const e = (v) => (Math.exp(k * v) - 1) / (Math.exp(k) - 1);
    return { out: e(1 - x), in: e(x) };
  }
  // equalPower (기본)
  return { out: Math.cos(x * Math.PI * 0.5), in: Math.sin(x * Math.PI * 0.5) };
}

/** 크로스페이드 시간(초) 페이드 — [1.2, 2.0] 클램프, 비유한 값은 기본 1.5. */
export function clampCrossfadeSeconds(seconds) {
  if (!isNum(seconds)) return CROSSFADE_RANGE.defaultSeconds;
  return clamp(seconds, CROSSFADE_RANGE.minSeconds, CROSSFADE_RANGE.maxSeconds);
}

/** AudioParam.setValueCurveAtTime 용 곡선 배열 생성(길이 n, p=i/(n-1)). key: 'out'|'in'. */
export function buildCrossfadeCurve(curve, key, n = CROSSFADE_CURVE_POINTS) {
  const len = clamp(Math.floor(num(n, CROSSFADE_CURVE_POINTS)), 2, 256);
  const arr = new Float32Array(len);
  const k = key === 'in' ? 'in' : 'out';
  for (let i = 0; i < len; i += 1) {
    arr[i] = evaluateCrossfade(i / (len - 1), curve)[k];
  }
  return arr;
}

/* ════════════════════════════════════════════════════════════════════════════
   2. 절차/하이브리드 SFX 프리셋 (외부 파일 0 으로도 즉시 소리)
   ════════════════════════════════════════════════════════════════════════════ */
const OSC = 'osc';
const NOISE = 'noise';
const layer = (kind, cfg) => Object.freeze(Object.assign({ kind }, cfg));
const oscL = (cfg) => layer(OSC, cfg);
const noiseL = (cfg) => layer(NOISE, cfg);

export const SFX_COOLDOWN_MIN_MS = 40;

export const SFX_PRESETS = Object.freeze({
  // 검격 스윙 — 공기를 가르는 밴드패스 스윕 + 짧은 삼각파 하강
  slash: Object.freeze({
    id: 'slash', label: '검격 스윙', dur: 0.18, cooldownMs: 40, priority: 6, gain: 1,
    layers: Object.freeze([
      noiseL({ filter: 'bandpass', freq: 3200, freqEnd: 480, q: 1.2, dur: 0.16, attack: 0.008, gain: 0.12 }),
      oscL({ wave: 'triangle', freq: 760, freqEnd: 250, dur: 0.12, attack: 0.005, gain: 0.055 }),
    ]),
  }),
  // 금속 타격 — 날카로운 메탈 링 + 둔한 저역
  metalHit: Object.freeze({
    id: 'metalHit', label: '금속 타격', dur: 0.24, cooldownMs: 50, priority: 7, gain: 1,
    layers: Object.freeze([
      noiseL({ filter: 'bandpass', freq: 4200, freqEnd: 2300, q: 2.4, dur: 0.12, attack: 0.002, gain: 0.13 }),
      oscL({ wave: 'square', freq: 940, freqEnd: 420, dur: 0.14, attack: 0.002, gain: 0.07 }),
      noiseL({ filter: 'lowpass', freq: 700, freqEnd: 160, q: 0.7, dur: 0.14, attack: 0.003, gain: 0.10 }),
      oscL({ wave: 'triangle', freq: 1760, freqEnd: 1320, dur: 0.22, attack: 0.004, gain: 0.035, delay: 0.01 }),
    ]),
  }),
  // 크리티컬 — 묵직한 저음 서브 임팩트 + 스파클
  crit: Object.freeze({
    id: 'crit', label: '크리티컬', dur: 0.44, cooldownMs: 90, priority: 9, gain: 1,
    layers: Object.freeze([
      oscL({ wave: 'sine', freq: 118, freqEnd: 36, dur: 0.42, attack: 0.004, gain: 0.26 }),
      noiseL({ filter: 'lowpass', freq: 560, freqEnd: 80, q: 0.6, dur: 0.26, attack: 0.002, gain: 0.20 }),
      oscL({ wave: 'square', freq: 300, freqEnd: 82, dur: 0.16, attack: 0.002, gain: 0.075 }),
      noiseL({ filter: 'highpass', freq: 5200, q: 2.2, dur: 0.08, attack: 0.002, gain: 0.06, delay: 0.015 }),
    ]),
  }),
  // 활 시위 — 퉁기는 톱니파 + 공기 가르는 하이패스
  bowShot: Object.freeze({
    id: 'bowShot', label: '활 시위', dur: 0.2, cooldownMs: 60, priority: 6, gain: 1,
    layers: Object.freeze([
      oscL({ wave: 'sawtooth', freq: 340, freqEnd: 130, dur: 0.14, attack: 0.003, gain: 0.10 }),
      noiseL({ filter: 'highpass', freq: 5600, q: 1.0, dur: 0.09, attack: 0.002, gain: 0.09 }),
      oscL({ wave: 'triangle', freq: 920, freqEnd: 480, dur: 0.1, attack: 0.002, gain: 0.04, delay: 0.01 }),
    ]),
  }),
  // 마법 시전 — 상승 사인 스윕 + 반짝이는 밴드패스
  cast: Object.freeze({
    id: 'cast', label: '마법 시전', dur: 0.6, cooldownMs: 80, priority: 7, gain: 1,
    layers: Object.freeze([
      oscL({ wave: 'sine', freq: 220, freqEnd: 1320, dur: 0.34, attack: 0.03, gain: 0.085 }),
      oscL({ wave: 'triangle', freq: 330, freqEnd: 1760, dur: 0.28, attack: 0.03, gain: 0.05, delay: 0.05 }),
      noiseL({ filter: 'bandpass', freq: 900, freqEnd: 3400, q: 3.2, dur: 0.5, attack: 0.08, gain: 0.07 }),
      oscL({ wave: 'sine', freq: 1568, freqEnd: 1568, dur: 0.25, attack: 0.01, gain: 0.035, delay: 0.28 }),
    ]),
  }),
  // 물약 — 보글거리는 3연 음 방울 + 부드러운 여운
  potion: Object.freeze({
    id: 'potion', label: '물약', dur: 0.38, cooldownMs: 120, priority: 4, gain: 1,
    layers: Object.freeze([
      oscL({ wave: 'sine', freq: 520, freqEnd: 780, dur: 0.1, attack: 0.008, gain: 0.09 }),
      oscL({ wave: 'sine', freq: 620, freqEnd: 940, dur: 0.1, attack: 0.008, gain: 0.085, delay: 0.09 }),
      oscL({ wave: 'sine', freq: 760, freqEnd: 1180, dur: 0.12, attack: 0.01, gain: 0.08, delay: 0.18 }),
      noiseL({ filter: 'lowpass', freq: 1200, freqEnd: 500, q: 1.5, dur: 0.3, attack: 0.05, gain: 0.05 }),
    ]),
  }),
  // 레벨업 — 상승 아르페지오 화음
  levelUp: Object.freeze({
    id: 'levelUp', label: '레벨업', dur: 0.9, cooldownMs: 250, priority: 10, gain: 1,
    layers: Object.freeze([
      oscL({ wave: 'triangle', freq: 523.25, dur: 0.28, attack: 0.01, gain: 0.11 }),
      oscL({ wave: 'triangle', freq: 659.25, dur: 0.28, attack: 0.01, gain: 0.11, delay: 0.14 }),
      oscL({ wave: 'triangle', freq: 783.99, dur: 0.3, attack: 0.01, gain: 0.11, delay: 0.28 }),
      oscL({ wave: 'sine', freq: 1046.5, dur: 0.46, attack: 0.012, gain: 0.12, delay: 0.42 }),
      oscL({ wave: 'sine', freq: 1568.0, dur: 0.4, attack: 0.012, gain: 0.05, delay: 0.44 }),
      noiseL({ filter: 'highpass', freq: 6200, q: 1.4, dur: 0.5, attack: 0.1, gain: 0.035, delay: 0.42 }),
    ]),
  }),
  // 여신 축복 — 따뜻한 장3화음 패드 + 반짝임
  blessing: Object.freeze({
    id: 'blessing', label: '여신 축복', dur: 1.1, cooldownMs: 300, priority: 10, gain: 1,
    layers: Object.freeze([
      oscL({ wave: 'sine', freq: 261.63, dur: 1.05, attack: 0.14, gain: 0.085 }),
      oscL({ wave: 'sine', freq: 329.63, dur: 1.05, attack: 0.16, gain: 0.075 }),
      oscL({ wave: 'sine', freq: 392.0, dur: 1.05, attack: 0.18, gain: 0.07 }),
      oscL({ wave: 'triangle', freq: 523.25, dur: 0.9, attack: 0.2, gain: 0.05, delay: 0.08 }),
      oscL({ wave: 'sine', freq: 783.99, dur: 0.8, attack: 0.2, gain: 0.04, delay: 0.18 }),
      oscL({ wave: 'sine', freq: 1046.5, dur: 0.55, attack: 0.05, gain: 0.035, delay: 0.45 }),
    ]),
  }),
  // 발소리 — 짧은 흙바닥 쿵 + 저역 사인
  footstep: Object.freeze({
    id: 'footstep', label: '발소리', dur: 0.13, cooldownMs: 40, priority: 2, gain: 1,
    layers: Object.freeze([
      noiseL({ filter: 'lowpass', freq: 300, freqEnd: 110, q: 0.8, dur: 0.11, attack: 0.002, gain: 0.11 }),
      oscL({ wave: 'sine', freq: 96, freqEnd: 54, dur: 0.1, attack: 0.002, gain: 0.09 }),
    ]),
  }),
  // 일반 타격
  hit: Object.freeze({
    id: 'hit', label: '타격', dur: 0.13, cooldownMs: 40, priority: 5, gain: 1,
    layers: Object.freeze([
      noiseL({ filter: 'lowpass', freq: 950, freqEnd: 170, q: 0.6, dur: 0.1, attack: 0.003, gain: 0.14 }),
      oscL({ wave: 'triangle', freq: 150, freqEnd: 60, dur: 0.11, attack: 0.003, gain: 0.12 }),
    ]),
  }),
  // 보스 포효
  bossRoar: Object.freeze({
    id: 'bossRoar', label: '보스 포효', dur: 0.95, cooldownMs: 400, priority: 10, gain: 1,
    layers: Object.freeze([
      oscL({ wave: 'sawtooth', freq: 72, freqEnd: 38, dur: 0.9, attack: 0.05, gain: 0.2 }),
      noiseL({ filter: 'lowpass', freq: 900, freqEnd: 180, q: 0.9, dur: 0.8, attack: 0.06, gain: 0.16 }),
      oscL({ wave: 'square', freq: 144, freqEnd: 60, dur: 0.5, attack: 0.03, gain: 0.08 }),
    ]),
  }),
  // 사망 — 하강 단음
  death: Object.freeze({
    id: 'death', label: '사망', dur: 0.5, cooldownMs: 150, priority: 6, gain: 1,
    layers: Object.freeze([
      oscL({ wave: 'triangle', freq: 330, freqEnd: 82, dur: 0.46, attack: 0.01, gain: 0.1 }),
      noiseL({ filter: 'lowpass', freq: 600, freqEnd: 120, q: 0.7, dur: 0.4, attack: 0.02, gain: 0.07 }),
    ]),
  }),
});

export const SFX_NAMES = Object.freeze(Object.keys(SFX_PRESETS));
export const SFX_REQUIRED_NAMES = Object.freeze(['slash', 'metalHit', 'crit', 'bowShot', 'cast', 'potion', 'levelUp', 'blessing', 'footstep']);

/* ════════════════════════════════════════════════════════════════════════════
   3. 5개 존 동적 BGM 트랙 정의 (절차 합성 — 외부 파일 0)
   ════════════════════════════════════════════════════════════════════════════ */
export const BGM_ZONES = Object.freeze(['arden_town', 'field_combat', 'catacomb', 'boss_azgorath', 'cutscene']);

const N = (beat, durBeats, hz, wave, gain) => Object.freeze({ kind: OSC, beat, durBeats, hz, wave, gain });
const NZ = (beat, durBeats, filter, freq, gain, q) => Object.freeze({ kind: NOISE, beat, durBeats, filter, freq, gain, q: q || 0.8 });

function padOscs(bpm, loopBeats, pattern) {
  // pattern: [[beat, durBeats, hz, wave, gain], ...]
  const out = [];
  for (let i = 0; i < pattern.length; i += 1) {
    const p = pattern[i];
    out.push(N(p[0], p[1], p[2], p[3], p[4]));
  }
  return out;
}

export const BGM_TRACKS = Object.freeze({
  // 아르덴 성 — 평화로운 장조 펜타토닉 멜로디 + 따뜻한 패드
  arden_town: Object.freeze({
    id: 'arden_town', label: '아르덴 성 · 마을 평화', labelKo: '마을 평화', bpm: 76, loopBeats: 8, crossfadeMs: 1600, color: '#ffd27a',
    pad: Object.freeze({ freqs: Object.freeze([130.81, 196.0, 261.63]), wave: 'sine', gain: 0.085, cutoff: 620 }),
    notes: Object.freeze([
      N(0, 0.9, 261.63, 'triangle', 0.055), N(1, 0.9, 293.66, 'triangle', 0.055), N(2, 0.9, 329.63, 'triangle', 0.055),
      N(3, 0.9, 392.0, 'triangle', 0.06), N(4, 0.9, 440.0, 'triangle', 0.06), N(5, 0.9, 392.0, 'triangle', 0.055),
      N(6, 0.9, 329.63, 'triangle', 0.055), N(7, 0.9, 293.66, 'triangle', 0.05),
      N(0, 1.6, 130.81, 'sine', 0.08), N(4, 1.6, 98.0, 'sine', 0.075),
      N(2.5, 1.2, 523.25, 'sine', 0.03), N(6.5, 1.2, 587.33, 'sine', 0.028),
    ]),
  }),
  // 필드 교전 — 긴박한 단조 오스티나토 + 드럼 펄스
  field_combat: Object.freeze({
    id: 'field_combat', label: '필드 교전', labelKo: '필드 교전', bpm: 118, loopBeats: 8, crossfadeMs: 1200, color: '#ff7a5c',
    pad: Object.freeze({ freqs: Object.freeze([98.0, 146.83]), wave: 'sawtooth', gain: 0.06, cutoff: 460 }),
    notes: Object.freeze(padOscs(118, 8, [
      [0, 0.4, 293.66, 'square', 0.045], [0.5, 0.4, 349.23, 'square', 0.045], [1, 0.4, 440.0, 'square', 0.045], [1.5, 0.4, 349.23, 'square', 0.045],
      [2, 0.4, 293.66, 'square', 0.045], [2.5, 0.4, 349.23, 'square', 0.045], [3, 0.4, 440.0, 'square', 0.045], [3.5, 0.4, 523.25, 'square', 0.045],
      [4, 0.4, 293.66, 'square', 0.045], [4.5, 0.4, 349.23, 'square', 0.045], [5, 0.4, 440.0, 'square', 0.045], [5.5, 0.4, 349.23, 'square', 0.045],
      [6, 0.4, 293.66, 'square', 0.045], [6.5, 0.4, 349.23, 'square', 0.045], [7, 0.4, 440.0, 'square', 0.045], [7.5, 0.4, 523.25, 'square', 0.045],
      [0, 0.35, 73.42, 'sine', 0.1], [1, 0.35, 73.42, 'sine', 0.09], [2, 0.35, 73.42, 'sine', 0.1], [3, 0.35, 73.42, 'sine', 0.09],
      [4, 0.35, 73.42, 'sine', 0.1], [5, 0.35, 73.42, 'sine', 0.09], [6, 0.35, 73.42, 'sine', 0.1], [7, 0.35, 73.42, 'sine', 0.09],
    ]).concat([
      NZ(0.5, 0.16, 'highpass', 1200, 0.05), NZ(1.5, 0.16, 'highpass', 1200, 0.05), NZ(2.5, 0.16, 'highpass', 1200, 0.05), NZ(3.5, 0.16, 'highpass', 1200, 0.05),
      NZ(4.5, 0.16, 'highpass', 1200, 0.05), NZ(5.5, 0.16, 'highpass', 1200, 0.05), NZ(6.5, 0.16, 'highpass', 1200, 0.05), NZ(7.5, 0.16, 'highpass', 1200, 0.05),
      NZ(0, 0.2, 'lowpass', 800, 0.06), NZ(2, 0.2, 'lowpass', 800, 0.06), NZ(4, 0.2, 'lowpass', 800, 0.06), NZ(6, 0.2, 'lowpass', 800, 0.06),
    ])),
  }),
  // 카타콤 — 저음 드론 + 불길한 종소리
  catacomb: Object.freeze({
    id: 'catacomb', label: '카타콤 · 지하 긴장', labelKo: '카타콤 긴장', bpm: 62, loopBeats: 8, crossfadeMs: 1800, color: '#8f7bd6',
    pad: Object.freeze({ freqs: Object.freeze([55.0, 110.0, 58.27]), wave: 'triangle', gain: 0.11, cutoff: 320 }),
    notes: Object.freeze([
      N(1.5, 2.2, 329.63, 'sine', 0.05), N(4.5, 2.0, 349.23, 'sine', 0.045), N(6.75, 1.8, 246.94, 'sine', 0.05),
      N(3.0, 1.6, 622.25, 'sine', 0.022), N(7.0, 1.6, 659.25, 'sine', 0.02),
      N(0, 0.35, 48.0, 'sine', 0.07), N(0.5, 0.35, 48.0, 'sine', 0.05), N(4, 0.35, 48.0, 'sine', 0.07), N(4.5, 0.35, 48.0, 'sine', 0.05),
    ]),
  }),
  // 아즈고라스 — 격렬한 고속 오스티나토 + 브라스 스탭
  boss_azgorath: Object.freeze({
    id: 'boss_azgorath', label: '아즈고라스 · 보스 격렬', labelKo: '보스 격렬', bpm: 152, loopBeats: 8, crossfadeMs: 1200, color: '#e0433a',
    pad: Object.freeze({ freqs: Object.freeze([73.42, 110.0, 146.83]), wave: 'sawtooth', gain: 0.075, cutoff: 560 }),
    notes: Object.freeze(padOscs(152, 8, [
      [0, 0.3, 146.83, 'square', 0.04], [0.5, 0.3, 146.83, 'square', 0.04], [1, 0.3, 174.61, 'square', 0.04], [1.5, 0.3, 146.83, 'square', 0.04],
      [2, 0.3, 207.65, 'square', 0.04], [2.5, 0.3, 146.83, 'square', 0.04], [3, 0.3, 220.0, 'square', 0.04], [3.5, 0.3, 174.61, 'square', 0.04],
      [4, 0.3, 146.83, 'square', 0.04], [4.5, 0.3, 146.83, 'square', 0.04], [5, 0.3, 174.61, 'square', 0.04], [5.5, 0.3, 146.83, 'square', 0.04],
      [6, 0.3, 207.65, 'square', 0.04], [6.5, 0.3, 146.83, 'square', 0.04], [7, 0.3, 220.0, 'square', 0.04], [7.5, 0.3, 261.63, 'square', 0.04],
      [0, 0.6, 293.66, 'sawtooth', 0.032], [0, 0.6, 349.23, 'sawtooth', 0.03], [0, 0.6, 415.3, 'sawtooth', 0.028],
      [2, 0.6, 293.66, 'sawtooth', 0.032], [2, 0.6, 349.23, 'sawtooth', 0.03], [2, 0.6, 415.3, 'sawtooth', 0.028],
      [4, 0.6, 293.66, 'sawtooth', 0.032], [4, 0.6, 349.23, 'sawtooth', 0.03], [4, 0.6, 415.3, 'sawtooth', 0.028],
      [6, 0.6, 293.66, 'sawtooth', 0.032], [6, 0.6, 349.23, 'sawtooth', 0.03], [6, 0.6, 415.3, 'sawtooth', 0.028],
      [0, 0.35, 73.42, 'sawtooth', 0.09], [1, 0.35, 73.42, 'sawtooth', 0.09], [2, 0.35, 73.42, 'sawtooth', 0.09], [3, 0.35, 73.42, 'sawtooth', 0.09],
      [4, 0.35, 73.42, 'sawtooth', 0.09], [5, 0.35, 73.42, 'sawtooth', 0.09], [6, 0.35, 73.42, 'sawtooth', 0.09], [7, 0.35, 73.42, 'sawtooth', 0.09],
    ]).concat([
      NZ(0.5, 0.12, 'highpass', 900, 0.055), NZ(1.5, 0.12, 'highpass', 900, 0.055), NZ(2.5, 0.12, 'highpass', 900, 0.055), NZ(3.5, 0.12, 'highpass', 900, 0.055),
      NZ(4.5, 0.12, 'highpass', 900, 0.055), NZ(5.5, 0.12, 'highpass', 900, 0.055), NZ(6.5, 0.12, 'highpass', 900, 0.055), NZ(7.5, 0.12, 'highpass', 900, 0.055),
      NZ(0, 0.18, 'lowpass', 700, 0.06), NZ(1, 0.18, 'lowpass', 700, 0.05), NZ(2, 0.18, 'lowpass', 700, 0.06), NZ(3, 0.18, 'lowpass', 700, 0.05),
      NZ(4, 0.18, 'lowpass', 700, 0.06), NZ(5, 0.18, 'lowpass', 700, 0.05), NZ(6, 0.18, 'lowpass', 700, 0.06), NZ(7, 0.18, 'lowpass', 700, 0.05),
    ])),
  }),
  // 컷신 — 신비로운 앰비언트 패드 + 고음 shimmer
  cutscene: Object.freeze({
    id: 'cutscene', label: '컷신 앰비언트', labelKo: '컷신 앰비언트', bpm: 54, loopBeats: 8, crossfadeMs: 2000, color: '#7fd4ff',
    pad: Object.freeze({ freqs: Object.freeze([174.61, 261.63, 349.23, 440.0]), wave: 'sine', gain: 0.07, cutoff: 950 }),
    notes: Object.freeze([
      N(0.5, 2.4, 1046.5, 'sine', 0.018), N(2.5, 2.4, 1318.5, 'sine', 0.016), N(4.5, 2.4, 880.0, 'sine', 0.018), N(6.5, 2.4, 1174.66, 'sine', 0.015),
      N(0, 4.0, 43.65, 'sine', 0.07), N(4, 3.5, 58.27, 'sine', 0.05),
      N(1.0, 1.6, 523.25, 'sine', 0.03), N(5.0, 1.6, 587.33, 'sine', 0.028),
    ]),
  }),
});

export const BGM_COMPILED = (() => {
  const out = {};
  for (let i = 0; i < BGM_ZONES.length; i += 1) {
    const z = BGM_ZONES[i];
    const def = BGM_TRACKS[z];
    const beatSec = 60 / def.bpm;
    const loopSeconds = def.loopBeats * beatSec;
    const events = def.notes.map((n) => Object.freeze({
      kind: n.kind, t: n.beat * beatSec, dur: Math.max(0.04, n.durBeats * beatSec),
      hz: n.hz, wave: n.wave, gain: n.gain, filter: n.filter, freq: n.freq, q: n.q,
    })).sort((a, b) => (a.t - b.t) || (a.dur - b.dur));
    out[z] = Object.freeze({ loopSeconds, events: Object.freeze(events), crossfadeSeconds: clampCrossfadeSeconds(def.crossfadeMs / 1000) });
  }
  return Object.freeze(out);
})();

/* ════════════════════════════════════════════════════════════════════════════
   4. WebAudio 헬퍼
   ════════════════════════════════════════════════════════════════════════════ */
function buildNoiseBuffer(ac, seconds = 1, seed = 0x9e3779b9) {
  const sr = isNum(ac.sampleRate) && ac.sampleRate > 0 ? ac.sampleRate : 48000;
  const len = Math.max(1, Math.floor(sr * seconds));
  const buf = ac.createBuffer(1, len, sr);
  const data = buf.getChannelData(0);
  let s = (seed >>> 0) || 0x9e3779b9;
  for (let i = 0; i < len; i += 1) {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    data[i] = (s / 4294967296) * 2 - 1;
  }
  return buf;
}

function setSweep(param, f0, f1, when, dur) {
  if (!param) return;
  try {
    const a = isNum(f0) ? Math.max(20, f0) : 440;
    const b = isNum(f1) ? Math.max(20, f1) : a;
    if (typeof param.setValueAtTime === 'function') param.setValueAtTime(a, when);
    else param.value = a;
    if (Math.abs(a - b) > 1e-3 && typeof param.linearRampToValueAtTime === 'function') {
      param.linearRampToValueAtTime(b, when + Math.max(0.01, dur));
    } else if (Math.abs(a - b) > 1e-3) {
      param.value = b;
    }
  } catch { /* noop */ }
}

function scheduleEnvelope(param, when, attack, dur, peak) {
  if (!param) return;
  try {
    const p = Math.max(0.0001, peak);
    if (typeof param.setValueAtTime === 'function') param.setValueAtTime(0.0001, when);
    if (typeof param.linearRampToValueAtTime === 'function') param.linearRampToValueAtTime(p, when + Math.max(0.001, attack));
    else param.value = p;
    if (typeof param.exponentialRampToValueAtTime === 'function') param.exponentialRampToValueAtTime(0.0001, when + Math.max(0.01, dur));
    if (typeof param.setValueAtTime === 'function') param.setValueAtTime(0, when + Math.max(0.01, dur) + 0.01);
  } catch { /* noop */ }
}

function applyBusGain(gainNode, value, ac) {
  if (!gainNode || !gainNode.gain) return;
  const p = gainNode.gain;
  try {
    p.value = value;
    if (ac && isNum(ac.currentTime) && typeof p.setValueAtTime === 'function') p.setValueAtTime(value, ac.currentTime);
  } catch {
    try { p.value = value; } catch { /* noop */ }
  }
}

function scheduleParamCurve(param, values, duration, ac, startingValue) {
  if (!param) return false;
  try {
    const t0 = ac && isNum(ac.currentTime) ? ac.currentTime : 0;
    if (typeof param.cancelScheduledValues === 'function') param.cancelScheduledValues(t0);
    if (typeof param.setValueAtTime === 'function') param.setValueAtTime(isNum(startingValue) ? startingValue : values[0], t0);
    if (typeof param.setValueCurveAtTime === 'function') {
      param.setValueCurveAtTime(values, t0, Math.max(0.01, duration));
      return true;
    }
    if (typeof param.linearRampToValueAtTime === 'function') {
      param.linearRampToValueAtTime(values[values.length - 1], t0 + Math.max(0.01, duration));
    }
  } catch { return false; }
  return false;
}

function decodeBuffer(ac, arr, customDecode) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (b) => {
      if (settled) return;
      settled = true;
      resolve(b && typeof b === 'object' ? b : null);
    };
    try {
      if (typeof customDecode === 'function') {
        const r = customDecode(arr);
        if (r && typeof r.then === 'function') r.then(done, () => done(null));
        else done(r);
        return;
      }
      if (!ac || typeof ac.decodeAudioData !== 'function') { done(null); return; }
      const maybe = ac.decodeAudioData(arr, (b) => done(b), () => done(null));
      if (maybe && typeof maybe.then === 'function') maybe.then((b) => done(b), () => done(null));
    } catch { done(null); }
  });
}

const errMsg = (e) => {
  try {
    if (e && typeof e.message === 'string' && e.message) return e.message.slice(0, 120);
    return String(e).slice(0, 120);
  } catch { return 'error'; }
};

/* ════════════════════════════════════════════════════════════════════════════
   5. 엔진 — iOS 언락 · 보이스 풀 · 공간 SFX · 동적 BGM 크로스페이드
   ════════════════════════════════════════════════════════════════════════════ */
export function createAudioEngineV48(options = {}) {
  const o = options && typeof options === 'object' ? options : {};
  const initialMaxVoices = clamp(Math.floor(num(o.maxVoices, AUDIO_V48_DEFAULTS.maxVoices)), 1, AUDIO_V48_DEFAULTS.maxVoicesCap);
  const initialMaster = clamp(num(o.masterVolume, AUDIO_V48_DEFAULTS.masterVolume), 0, 1);
  const initialBgm = clamp(num(o.bgmVolume, AUDIO_V48_DEFAULTS.bgmVolume), 0, 1);
  const initialSfx = clamp(num(o.sfxVolume, AUDIO_V48_DEFAULTS.sfxVolume), 0, 1);
  const cooldownMinMs = clamp(num(o.cooldownMs, AUDIO_V48_DEFAULTS.cooldownMs), 0, 500);

  let ctx = o.audioContext && typeof o.audioContext === 'object' ? o.audioContext : null;
  let masterGain = null;
  let compressor = null;
  let bgmBus = null;
  let sfxBus = null;
  let noiseBuffer = null;
  let silentBuffer = null;
  let resumePending = null;
  let resumeEpoch = 0;
  let resumeSource = 'gesture';
  let disposed = false;
  let pausedByVisibility = false;
  let clockMs = 0;
  let nextVoiceId = 1;

  const voices = [];
  const lastPlayedMs = Object.create(null);
  const samples = new Map();
  const sampleStatus = Object.create(null);

  const bgm = {
    desiredZone: null,
    current: null,        // 현재 크로스페이드 목표(또는 유일) 트랙 런타임
    fade: null,           // { from, to, elapsed, duration, curve, fromStart, toStart, fromCurve, toCurve }
    tracks: new Map(),    // zone -> runtime (활성 트랙)
    history: [],
  };

  const stats = {
    played: 0, throttled: 0, rejected: 0, stolen: 0, locked: 0, silent: 0, failed: 0,
    voicesCreated: 0, voicesReleased: 0, voicesStolen: 0,
    unlockOk: 0, unlockFail: 0, resumeErrors: 0, silentUnlockPulses: 0,
    bgPauses: 0, bgResumes: 0,
    sampleLoadSuccesses: 0, sampleLoadFailures: 0,
    bgmTracksCreated: 0, bgmTracksDisposed: 0, bgmNotesScheduled: 0,
    bgmCrossfadesStarted: 0, bgmCrossfadesCompleted: 0, bgmInterrupts: 0,
    disposeCalls: 0,
  };

  let unlockState = 'locked';
  const unlockHistory = [];

  function setUnlockState(next, reason) {
    if (unlockState === next) return;
    unlockState = next;
    unlockHistory.push({ state: next, reason: reason || '', clockMs });
    if (unlockHistory.length > 32) unlockHistory.shift();
    engine.unlockState = next;
    engine.unlocked = next === 'unlocked';
  }

  /* ── 버스 구성 ── */
  function setupBuses(ac) {
    if (!ac || typeof ac.createGain !== 'function') return false;
    try {
      masterGain = ac.createGain();
      if (masterGain && masterGain.gain) masterGain.gain.value = engine.masterMuted ? 0 : engine.masterVolume;
      let tail = masterGain;
      if (typeof ac.createDynamicsCompressor === 'function') {
        try {
          compressor = ac.createDynamicsCompressor();
          if (compressor) {
            if (compressor.threshold) compressor.threshold.value = -16;
            if (compressor.ratio) compressor.ratio.value = 2.2;
            if (compressor.attack) compressor.attack.value = 0.004;
            if (compressor.release) compressor.release.value = 0.14;
            masterGain.connect(compressor);
            tail = compressor;
          }
        } catch { compressor = null; }
      }
      if (ac.destination && typeof tail.connect === 'function') { tail.connect(ac.destination); }
      else return false;
      bgmBus = ac.createGain();
      sfxBus = ac.createGain();
      if (bgmBus && bgmBus.gain) bgmBus.gain.value = engine.bgmMuted ? 0 : engine.bgmVolume;
      if (sfxBus && sfxBus.gain) sfxBus.gain.value = engine.sfxMuted ? 0 : engine.sfxVolume;
      bgmBus.connect(masterGain);
      sfxBus.connect(masterGain);
      return true;
    } catch {
      masterGain = null; compressor = null; bgmBus = null; sfxBus = null;
      return false;
    }
  }

  /* ── iOS 무음 펄스 — 제스처 핸들러 안에서 동기 실행돼야 잠금이 풀린다 ── */
  function playSilentUnlockPulse(ac) {
    if (!ac || typeof ac.createBuffer !== 'function' || typeof ac.createBufferSource !== 'function') return false;
    try {
      if (!silentBuffer) silentBuffer = ac.createBuffer(1, 1, isNum(ac.sampleRate) && ac.sampleRate > 0 ? ac.sampleRate : 48000);
      const src = ac.createBufferSource();
      src.buffer = silentBuffer;
      if (typeof src.connect === 'function') src.connect(ac.destination);
      src.start(0);
      stats.silentUnlockPulses += 1;
      return true;
    } catch { return false; }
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
        // 동기적으로 이미 running 이 된 컨텍스트(일부 mock·브라우저)는 pending 을 남기지 않는다.
        if (ac.state === 'running') return true;
        let pending = null;
        pending = Promise.resolve(p).then(() => {
          if (disposed || ctx !== ac || resumeEpoch !== epoch || resumePending !== pending) return false;
          resumePending = null;
          if (ac.state === 'running' || ac.state === undefined) {
            setUnlockState('unlocked', 'resume-resolved');
            stats.unlockOk += 1;
            if (resumeSource === 'visibility') stats.bgResumes += 1;
            resumeSource = 'gesture';
            pausedByVisibility = false;
            startDeferredBgm();
            return true;
          }
          setUnlockState('locked', 'resume-not-running');
          return false;
        }, () => {
          if (disposed || ctx !== ac || resumeEpoch !== epoch || resumePending !== pending) return false;
          resumePending = null;
          resumeSource = 'gesture';
          stats.resumeErrors += 1;
          stats.unlockFail += 1;
          setUnlockState('locked', 'resume-rejected');
          return false;
        });
        resumePending = pending;
      }
      return true;
    } catch {
      stats.resumeErrors += 1;
      return false;
    }
  }

  /** 첫 터치 언락 — AudioContext 생성/재개 + 무음 버퍼 재생. 미지원/실패는 fail-closed(false, 예외 없음). */
  function unlock() {
    if (disposed) return false;
    if (ctx && unlockState === 'unlocked' && ctx.state === 'running') return true;
    if (ctx && ctx.state === 'closed') {
      stats.unlockFail += 1;
      setUnlockState('closed', 'context-closed');
      return false;
    }
    if (!ctx) {
      let ac = null;
      try {
        if (typeof o.contextFactory === 'function') ac = o.contextFactory();
        else {
          const root = typeof globalThis !== 'undefined' ? globalThis : null;
          const AC = root ? (root.AudioContext || root.webkitAudioContext) : null;
          if (typeof AC === 'function') ac = new AC();
        }
      } catch {
        stats.failed += 1;
        stats.unlockFail += 1;
        return false;
      }
      if (!ac || typeof ac !== 'object') { stats.unlockFail += 1; return false; }
      ctx = ac;
    }
    if (!masterGain && !setupBuses(ctx)) {
      ctx = null; masterGain = null; bgmBus = null; sfxBus = null;
      stats.unlockFail += 1;
      return false;
    }
    // iOS Safari: 제스처 안에서 무음 버퍼를 즉시 재생해야 잠금이 완전히 풀린다.
    playSilentUnlockPulse(ctx);
    if (ctx.state === 'running') {
      if (unlockState !== 'unlocked') {
        setUnlockState('unlocked', 'already-running');
        stats.unlockOk += 1;
      }
      pausedByVisibility = false;
      startDeferredBgm();
      return true;
    }
    if (unlockState !== 'unlocking') setUnlockState('unlocking', 'gesture');
    if (ctx.state === 'suspended' || ctx.state === 'interrupted' || ctx.state !== 'running') {
      resumeSource = 'gesture';
      const ok = safeResume(ctx);
      if (!ok) {
        stats.unlockFail += 1;
        setUnlockState('locked', 'resume-failed');
        return false;
      }
      // 동기 mock/브라우저 즉시 running 전환 대응
      if (ctx.state === 'running') {
        if (unlockState !== 'unlocked') {
          setUnlockState('unlocked', 'resumed-sync');
          stats.unlockOk += 1;
        }
        pausedByVisibility = false;
        startDeferredBgm();
      }
      return true;
    }
    return false;
  }

  /* ── 가시성(백그라운드) 일시정지/복귀 ── */
  function handleVisibility(visibility) {
    if (disposed) return false;
    const hidden = visibility === 'hidden' || visibility === 'prerender' || visibility === true;
    if (hidden) {
      if (!ctx || unlockState !== 'unlocked') return false;
      pausedByVisibility = true;
      setUnlockState('suspended', 'visibility-hidden');
      try {
        if (typeof ctx.suspend === 'function') {
          const p = ctx.suspend();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
      } catch { /* noop */ }
      stats.bgPauses += 1;
      return true;
    }
    if (visibility === 'visible' || visibility === false) {
      if (!pausedByVisibility || !ctx) return false;
      pausedByVisibility = false;
      setUnlockState('unlocking', 'visibility-visible');
      resumeSource = 'visibility';
      const ok = safeResume(ctx);
      if (!ok) {
        setUnlockState('suspended', 'visibility-resume-failed');
        return false;
      }
      if (ctx.state === 'running') {
        setUnlockState('unlocked', 'visibility-resumed');
        stats.bgResumes += 1;
        startDeferredBgm();
      }
      return true;
    }
    return false;
  }

  /* ── SFX 합성 ── */
  function getNoise(ac) {
    if (!noiseBuffer) noiseBuffer = buildNoiseBuffer(ac, 1, 0x9e3779b9);
    return noiseBuffer;
  }

  function spawnSfxVoice(ac, bus, preset, gainValue, pan, sampleBuffer) {
    if (!ac || typeof ac.createGain !== 'function') return null;
    let outNode = null;
    try {
      outNode = ac.createGain();
      if (outNode.gain) outNode.gain.value = clamp(gainValue, 0, AUDIO_V48_DEFAULTS.maxPlayVolume);
    } catch { return null; }

    let panner = null;
    let tail = outNode;
    if (typeof ac.createStereoPanner === 'function') {
      try {
        panner = ac.createStereoPanner();
        if (panner && panner.pan) panner.pan.value = clamp(pan, -1, 1);
        outNode.connect(panner);
        tail = panner;
      } catch { panner = null; tail = outNode; }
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

    if (sampleBuffer && typeof ac.createBufferSource === 'function') {
      try {
        const src = ac.createBufferSource();
        src.buffer = sampleBuffer;
        src.connect(outNode);
        src.start(t0);
        if (isNum(sampleBuffer.duration) && sampleBuffer.duration > 0) src.stop(t0 + sampleBuffer.duration + 0.02);
        nodes.push(src);
      } catch { /* 샘플 실패 시 아래 절차 합성으로 폴백 */ }
    }

    if (nodes.length === 0) {
      const noise = preset.layers.some((l) => l.kind === NOISE) ? getNoise(ac) : null;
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
    }

    if (nodes.length === 0) {
      try { outNode.disconnect(); } catch { /* noop */ }
      if (panner) { try { panner.disconnect(); } catch { /* noop */ } }
      return null;
    }
    return { outNode, panner, nodes };
  }

  function stopVoice(v, atTime) {
    if (!v || v.stopped) return;
    v.stopped = true;
    const t = isNum(atTime) ? atTime : ((ctx && isNum(ctx.currentTime)) ? ctx.currentTime : 0);
    for (let i = 0; i < v.nodes.length; i += 1) {
      const n = v.nodes[i];
      try { if (n && typeof n.stop === 'function') n.stop(t + 0.004); } catch { /* noop */ }
    }
    try { if (v.outNode && typeof v.outNode.disconnect === 'function') v.outNode.disconnect(); } catch { /* noop */ }
    try { if (v.panner && typeof v.panner.disconnect === 'function') v.panner.disconnect(); } catch { /* noop */ }
  }

  function getListener(p) {
    if (p.listener && typeof p.listener === 'object' && isNum(p.listener.x) && isNum(p.listener.z)) {
      return {
        x: p.listener.x, z: p.listener.z,
        yaw: isNum(p.listener.yaw) ? p.listener.yaw : (isNum(p.listener.facingYaw) ? p.listener.facingYaw : engine.listener.yaw),
      };
    }
    if (isNum(p.listenerX) && isNum(p.listenerZ)) {
      return {
        x: p.listenerX, z: p.listenerZ,
        yaw: isNum(p.facingYaw) ? p.facingYaw : (isNum(p.yaw) ? p.yaw : engine.listener.yaw),
      };
    }
    return { x: engine.listener.x, z: engine.listener.z, yaw: engine.listener.yaw };
  }

  /**
   * SFX 1회 재생 — 공간 좌표(x, z)를 주면 리스너 대비 거리 감쇠·스테레오 패닝 자동 적용.
   * playOpts: { x, z, listener?.{x,z,yaw}, listenerX, listenerZ, facingYaw, volume, force, maxDist, nearDist, rolloff, model, pan, sampleBuffer? }
   * 반환: { ok, reason, sfx, source:'sample'|'procedural', voices, spatial, pan, gain, stolen, stolenVoice?, durMs, cooldownMs }
   */
  function play(name, playOpts) {
    if (disposed) { stats.rejected += 1; return { ok: false, reason: 'disposed', sfx: String(name), voices: 0 }; }
    const preset = SFX_PRESETS[name];
    if (!preset) {
      stats.rejected += 1;
      return { ok: false, reason: 'unknown-sfx', sfx: String(name), voices: voices.length };
    }
    const p = playOpts && typeof playOpts === 'object' ? playOpts : {};
    if (!ctx || !masterGain || unlockState !== 'unlocked') {
      stats.locked += 1;
      return { ok: false, reason: 'locked', sfx: name, voices: voices.length };
    }
    let spatial = null;
    let spatialGain = 1;
    let pan = 0;
    const hasSrc = isNum(p.x) && isNum(p.z);
    if (hasSrc) {
      const l = getListener(p);
      const spOpts = {
        nearDist: p.nearDist, maxDist: p.maxDist, rolloff: p.rolloff, model: p.model,
        facingYaw: isNum(p.facingYaw) ? p.facingYaw : l.yaw,
      };
      spatial = spatialAudioParams(l, { x: p.x, z: p.z }, spOpts);
      spatialGain = spatial.gain;
      pan = spatial.pan;
      if (!spatial.audible) {
        stats.silent += 1;
        return { ok: false, reason: 'silent', sfx: name, voices: voices.length, spatial, pan, spatialGain: 0 };
      }
    } else if (isNum(p.pan)) {
      pan = clamp(p.pan, -1, 1);
    }
    const volume = clamp(num(p.volume, 1), 0, AUDIO_V48_DEFAULTS.maxPlayVolume);
    if (volume <= 0) {
      stats.silent += 1;
      return { ok: false, reason: 'silent', sfx: name, voices: voices.length, spatial, pan, spatialGain };
    }
    const now = clockMs;
    const effCooldown = Math.max(cooldownMinMs, isNum(preset.cooldownMs) ? preset.cooldownMs : 0);
    const last = lastPlayedMs[name];
    if (!p.force && last !== undefined && now - last < effCooldown) {
      stats.throttled += 1;
      return {
        ok: false, reason: 'cooldown', sfx: name, voices: voices.length, spatial, pan, spatialGain,
        cooldownMs: effCooldown, remainingMs: effCooldown - (now - last),
      };
    }

    // 보이스 풀 — 가득 차면 가장 낮은 우선순위(같으면 가장 오래된)를 스틸. 새 우선순위가 더 낮으면 거절.
    let stolen = false;
    let stolenVoice = null;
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
      if (lowIdx >= 0 && preset.priority >= lowPrio) {
        const victim = voices[lowIdx];
        stopVoice(victim);
        voices.splice(lowIdx, 1);
        stolen = true;
        stolenVoice = { id: victim.id, sfx: victim.sfx, priority: victim.priority, startMs: victim.startMs };
        stats.stolen += 1;
        stats.voicesStolen += 1;
      } else {
        stats.rejected += 1;
        return {
          ok: false, reason: 'voice-limit', sfx: name, voices: voices.length, maxVoices: engine.maxVoices,
          spatial, pan, spatialGain, lowestPriority: lowPrio, incomingPriority: preset.priority,
        };
      }
    }

    const voiceGain = volume * spatialGain;
    const buf = samples.get(name) || null;
    const created = spawnSfxVoice(ctx, sfxBus, preset, voiceGain, pan, buf);
    if (!created) {
      stats.failed += 1;
      return { ok: false, reason: 'synth-failed', sfx: name, voices: voices.length };
    }
    const source = (buf && created.nodes[0] && created.nodes[0].buffer === buf) ? 'sample' : 'procedural';
    const durMs = Math.max(1, preset.dur * 1000);
    const voice = {
      id: nextVoiceId++,
      sfx: name,
      priority: preset.priority,
      startMs: now,
      endMs: now + durMs,
      nodes: created.nodes,
      outNode: created.outNode,
      panner: created.panner,
      stopped: false,
      source,
    };
    voices.push(voice);
    stats.played += 1;
    stats.voicesCreated += 1;
    lastPlayedMs[name] = now;
    return {
      ok: true, reason: 'ok', sfx: name, source, voiceId: voice.id, voices: voices.length,
      spatial, spatialGain, pan, gain: voiceGain * engine.masterVolume * engine.sfxVolume, durMs,
      cooldownMs: effCooldown, stolen, stolenVoice,
    };
  }

  /* ── BGM 트랙 런타임 ── */
  const LOOKAHEAD = 0.25;

  function spawnBgmEvent(rt, ev, when) {
    if (!ctx || rt.disposed) return;
    try {
      if (ev.kind === OSC && typeof ctx.createOscillator === 'function') {
        const osc = ctx.createOscillator();
        osc.type = ev.wave || 'sine';
        if (osc.frequency) osc.frequency.value = Math.max(20, ev.hz);
        const g = ctx.createGain();
        scheduleEnvelope(g.gain, when, Math.min(0.02, ev.dur * 0.2), ev.dur, ev.gain);
        osc.connect(g);
        g.connect(rt.gainNode);
        osc.start(when);
        osc.stop(when + ev.dur + 0.03);
      } else if (ev.kind === NOISE && typeof ctx.createBufferSource === 'function') {
        const src = ctx.createBufferSource();
        src.buffer = getNoise(ctx);
        let head = src;
        if (typeof ctx.createBiquadFilter === 'function') {
          const f = ctx.createBiquadFilter();
          f.type = ev.filter || 'highpass';
          if (f.frequency) f.frequency.value = isNum(ev.freq) ? ev.freq : 900;
          if (f.Q) f.Q.value = isNum(ev.q) ? ev.q : 0.8;
          src.connect(f);
          head = f;
        }
        const g = ctx.createGain();
        scheduleEnvelope(g.gain, when, 0.003, ev.dur, ev.gain);
        head.connect(g);
        g.connect(rt.gainNode);
        src.start(when);
        src.stop(when + ev.dur + 0.03);
      }
    } catch { /* 한 이벤트 실패는 다음 이벤트에 영향 없음 */ }
  }

  function scheduleTrack(rt, horizon) {
    if (!ctx || rt.disposed) return 0;
    const comp = BGM_COMPILED[rt.zone];
    const events = comp.events;
    if (!events.length) return 0;
    let scheduled = 0;
    const baseTime = isNum(ctx.currentTime) ? ctx.currentTime : 0;
    let guard = 0;
    while (rt.scheduledUntil < rt.elapsed + horizon && guard < 64) {
      guard += 1;
      const ev = events[rt.nextEventIndex];
      const absT = rt.nextCycleBase + ev.t;
      if (absT >= rt.elapsed + horizon) { rt.scheduledUntil = absT; break; }
      const when = baseTime + Math.max(0.001, absT - rt.elapsed);
      spawnBgmEvent(rt, ev, when);
      rt.notesScheduled += 1;
      stats.bgmNotesScheduled += 1;
      scheduled += 1;
      rt.nextEventIndex += 1;
      if (rt.nextEventIndex >= events.length) {
        rt.nextEventIndex = 0;
        rt.nextCycleBase += comp.loopSeconds;
      }
      rt.scheduledUntil = absT;
    }
    return scheduled;
  }

  function startTrack(zone, startGain) {
    if (!ctx || !bgmBus) return null;
    const def = BGM_TRACKS[zone];
    if (!def) return null;
    let gainNode = null;
    try {
      gainNode = ctx.createGain();
      if (gainNode.gain) gainNode.gain.value = clamp(startGain, 0, 1);
      gainNode.connect(bgmBus);
    } catch { return null; }
    const rt = {
      zone, gainNode, gainParam: gainNode.gain, gainValue: clamp(startGain, 0, 1),
      padOscs: [], padGain: null, padFilter: null,
      elapsed: 0, scheduledUntil: 0, nextEventIndex: 0, nextCycleBase: 0,
      notesScheduled: 0, disposed: false, gainAfter: null, startedAtMs: clockMs,
    };
    const t0 = (isNum(ctx.currentTime) ? ctx.currentTime : 0) + 0.001;
    try {
      // 패드 체인: 오실레이터 → (로우패스 필터) → 패드 게인 → 트랙 게인 → BGM 버스
      let oscTarget = null;
      if (typeof ctx.createBiquadFilter === 'function') {
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        if (f.frequency) f.frequency.value = def.pad.cutoff;
        if (f.Q) f.Q.value = 0.7;
        rt.padFilter = f;
        oscTarget = f;
      }
      const pg = ctx.createGain();
      if (pg.gain) pg.gain.value = def.pad.gain;
      rt.padGain = pg;
      if (oscTarget) oscTarget.connect(pg);
      else oscTarget = pg;
      pg.connect(gainNode);
      for (let i = 0; i < def.pad.freqs.length; i += 1) {
        const osc = ctx.createOscillator();
        osc.type = def.pad.wave;
        if (osc.frequency) osc.frequency.value = def.pad.freqs[i];
        osc.connect(oscTarget);
        osc.start(t0);
        rt.padOscs.push(osc);
      }
    } catch { /* 패드 실패해도 노트 스케줄은 진행 */ }
    if (startGain <= 0) {
      applyBusGain(gainNode, 0, ctx);
      // 페이드 인 시작점 0
    } else if (startGain < 1) {
      applyBusGain(gainNode, startGain, ctx);
    }
    bgm.tracks.set(zone, rt);
    stats.bgmTracksCreated += 1;
    scheduleTrack(rt, LOOKAHEAD);
    return rt;
  }

  function disposeTrack(rt) {
    if (!rt || rt.disposed) return;
    rt.disposed = true;
    const t = (ctx && isNum(ctx.currentTime)) ? ctx.currentTime : 0;
    for (let i = 0; i < rt.padOscs.length; i += 1) {
      const osc = rt.padOscs[i];
      try { if (osc && typeof osc.stop === 'function') osc.stop(t + 0.004); } catch { /* noop */ }
    }
    try { if (rt.padFilter && typeof rt.padFilter.disconnect === 'function') rt.padFilter.disconnect(); } catch { /* noop */ }
    try { if (rt.padGain && typeof rt.padGain.disconnect === 'function') rt.padGain.disconnect(); } catch { /* noop */ }
    try { rt.gainAfter = rt.gainParam ? rt.gainParam.value : 0; } catch { rt.gainAfter = 0; }
    try { if (rt.gainNode && typeof rt.gainNode.disconnect === 'function') rt.gainNode.disconnect(); } catch { /* noop */ }
    if (bgm.tracks.get(rt.zone) === rt) bgm.tracks.delete(rt.zone);
    stats.bgmTracksDisposed += 1;
  }

  function startDeferredBgm() {
    if (disposed || !ctx || !bgmBus || unlockState !== 'unlocked') return false;
    if (bgm.current || bgm.fade) return false;
    if (!bgm.desiredZone) return false;
    const rt = startTrack(bgm.desiredZone, 1);
    if (!rt) return false;
    bgm.current = rt;
    bgm.history.push({ zone: bgm.desiredZone, clockMs, immediate: true });
    if (bgm.history.length > 32) bgm.history.shift();
    return true;
  }

  /**
   * 존 전환 — 1.2~2.0s 클릭 없는 크로스페이드.
   * opts: { fadeSeconds, curve:'linear'|'exponential'|'equalPower' }
   * 반환: { ok, zone, from, duration, curve, immediate, deferred, changed, reason? }
   */
  function setZone(zone, opts) {
    if (disposed) return { ok: false, reason: 'disposed', zone: String(zone) };
    if (!BGM_TRACKS[zone]) return { ok: false, reason: 'unknown-zone', zone: String(zone) };
    const p = opts && typeof opts === 'object' ? opts : {};
    const prevDesired = bgm.desiredZone;
    bgm.desiredZone = zone;

    if (!ctx || !bgmBus || unlockState !== 'unlocked') {
      bgm.currentZone = zone;
      return { ok: true, zone, from: null, immediate: false, deferred: true, changed: prevDesired !== zone };
    }

    // 진행 중 페이드의 목표와 같은 존 재요청 → 무시
    if (bgm.fade && bgm.fade.to && bgm.fade.to.zone === zone) {
      bgm.currentZone = zone;
      return { ok: true, zone, from: bgm.fade.from ? bgm.fade.from.zone : null, pending: true, changed: false, deferred: false };
    }
    if (!bgm.current && !bgm.fade) {
      const rt = startTrack(zone, 1);
      if (!rt) return { ok: false, reason: 'track-failed', zone };
      bgm.current = rt;
      bgm.currentZone = zone;
      bgm.history.push({ zone, clockMs, immediate: true, duration: 0 });
      if (bgm.history.length > 32) bgm.history.shift();
      return { ok: true, zone, from: null, immediate: true, deferred: false, changed: prevDesired !== zone, duration: 0 };
    }
    if (bgm.current && bgm.current.zone === zone && !bgm.fade) {
      bgm.currentZone = zone;
      return { ok: true, zone, from: null, immediate: false, pending: false, changed: false, deferred: false };
    }

    const curve = CROSSFADE_CURVES.includes(p.curve) ? p.curve : AUDIO_V48_DEFAULTS.crossfadeCurve;
    const defDur = BGM_TRACKS[zone].crossfadeMs / 1000;
    const duration = clampCrossfadeSeconds(isNum(p.fadeSeconds) ? p.fadeSeconds : defDur);

    // 인터럽트: 진행 중 페이드가 있으면 이전-이전(from) 트랙은 즉시 회수, 진행 중이던 to 트랙에서 새 페이드 시작
    let fromRt = bgm.current;
    let fromStart = fromRt ? fromRt.gainValue : 1;
    if (bgm.fade) {
      const oldFrom = bgm.fade.from;
      if (oldFrom) {
        if (oldFrom.gainParam) applyBusGain(oldFrom.gainNode, 0, ctx);
        oldFrom.gainValue = 0;
        disposeTrack(oldFrom);
      }
      fromRt = bgm.fade.to;
      fromStart = fromRt ? fromRt.gainValue : 1;
      stats.bgmInterrupts += 1;
    }

    const nextRt = startTrack(zone, 0);
    if (!nextRt) return { ok: false, reason: 'track-failed', zone };

    const fromCurve = new Float32Array(CROSSFADE_CURVE_POINTS);
    const toCurve = new Float32Array(CROSSFADE_CURVE_POINTS);
    for (let i = 0; i < CROSSFADE_CURVE_POINTS; i += 1) {
      const g = evaluateCrossfade(i / (CROSSFADE_CURVE_POINTS - 1), curve);
      fromCurve[i] = fromStart * g.out;
      toCurve[i] = g.in;
    }
    scheduleParamCurve(fromRt.gainParam, fromCurve, duration, ctx, fromStart);
    scheduleParamCurve(nextRt.gainParam, toCurve, duration, ctx, 0);

    bgm.fade = {
      from: fromRt, to: nextRt, elapsed: 0, duration, curve,
      fromStart, fromCurve: fromCurve.slice(), toCurve: toCurve.slice(),
    };
    bgm.current = nextRt;
    bgm.currentZone = zone;
    stats.bgmCrossfadesStarted += 1;
    bgm.history.push({ zone, from: fromRt.zone, clockMs, duration, curve });
    if (bgm.history.length > 32) bgm.history.shift();
    return {
      ok: true, zone, from: fromRt.zone, duration, curve, immediate: false, deferred: false, changed: true, pending: false,
    };
  }

  function updateBgm(dt) {
    if (!ctx) return;
    const running = unlockState === 'unlocked';
    if (!running) return;
    // 활성 트랙 시간 진행 + 노트 스케줄
    bgm.tracks.forEach((rt) => {
      if (rt.disposed) return;
      rt.elapsed += dt;
      scheduleTrack(rt, LOOKAHEAD);
    });
    const fade = bgm.fade;
    if (!fade) return;
    fade.elapsed += dt;
    const p = clamp(fade.elapsed / fade.duration, 0, 1);
    const g = evaluateCrossfade(p, fade.curve);
    const fromGain = fade.fromStart * g.out;
    const toGain = g.in;
    if (fade.from && !fade.from.disposed) {
      fade.from.gainValue = fromGain;
      if (fade.from.gainParam) {
        try { fade.from.gainParam.value = fromGain; } catch { /* noop */ }
      }
    }
    if (fade.to && !fade.to.disposed) {
      fade.to.gainValue = toGain;
      if (fade.to.gainParam) {
        try { fade.to.gainParam.value = toGain; } catch { /* noop */ }
      }
    }
    if (p >= 1) {
      // 완료: 이전 트랙 게인 정확히 0 → 정지·연결 해제·맵 제거 (누수 0)
      const from = fade.from;
      if (from && !from.disposed) {
        applyBusGain(from.gainNode, 0, ctx);
        from.gainValue = 0;
        disposeTrack(from);
      }
      if (fade.to && !fade.to.disposed) {
        applyBusGain(fade.to.gainNode, 1, ctx);
        fade.to.gainValue = 1;
      }
      bgm.fade = null;
      stats.bgmCrossfadesCompleted += 1;
    }
  }

  /* ── 볼륨·음소거 ── */
  function syncBusGains() {
    applyBusGain(masterGain, engine.muted ? 0 : engine.masterVolume, ctx);
    applyBusGain(bgmBus, engine.bgmMuted ? 0 : engine.bgmVolume, ctx);
    applyBusGain(sfxBus, engine.sfxMuted ? 0 : engine.sfxVolume, ctx);
  }

  function setMasterVolume(v) {
    engine.masterVolume = clamp(num(v, engine.masterVolume), 0, 1);
    syncBusGains();
    return engine.masterVolume;
  }
  function setBgmVolume(v) {
    engine.bgmVolume = clamp(num(v, engine.bgmVolume), 0, 1);
    syncBusGains();
    return engine.bgmVolume;
  }
  function setSfxVolume(v) {
    engine.sfxVolume = clamp(num(v, engine.sfxVolume), 0, 1);
    syncBusGains();
    return engine.sfxVolume;
  }
  function setMuted(flag) {
    engine.muted = !!flag;
    syncBusGains();
    return engine.muted;
  }
  function setBgmMuted(flag) {
    engine.bgmMuted = !!flag;
    syncBusGains();
    return engine.bgmMuted;
  }
  function setSfxMuted(flag) {
    engine.sfxMuted = !!flag;
    syncBusGains();
    return engine.sfxMuted;
  }

  function setMaxVoices(n) {
    const nv = clamp(Math.floor(num(n, engine.maxVoices)), 1, AUDIO_V48_DEFAULTS.maxVoicesCap);
    engine.maxVoices = nv;
    while (voices.length > nv) {
      const v = voices.shift();
      stopVoice(v);
      stats.stolen += 1;
      stats.voicesStolen += 1;
    }
    return nv;
  }

  function setListener(listener) {
    if (!listener || typeof listener !== 'object') return { ...engine.listener };
    const nx = isNum(listener.x) ? listener.x : engine.listener.x;
    const nz = isNum(listener.z) ? listener.z : engine.listener.z;
    let nyaw = engine.listener.yaw;
    if (isNum(listener.yaw)) nyaw = listener.yaw;
    else if (isNum(listener.facingYaw)) nyaw = listener.facingYaw;
    engine.listener = { x: nx, z: nz, yaw: nyaw };
    return { ...engine.listener };
  }

  /** 프레임 진행(초) — 보이스 회수 · BGM 노트 스케줄 · 크로스페이드 진행. */
  function advance(dtSeconds) {
    if (disposed) return 0;
    const dt = isNum(dtSeconds) ? clamp(dtSeconds, 0, AUDIO_V48_DEFAULTS.maxAdvanceDt) : 0;
    clockMs += dt * 1000;
    const now = clockMs;
    for (let i = voices.length - 1; i >= 0; i -= 1) {
      if (voices[i].endMs <= now) {
        const v = voices.splice(i, 1)[0];
        stopVoice(v);
        stats.voicesReleased += 1;
      }
    }
    updateBgm(dt);
    engine.clockMs = clockMs;
    return voices.length;
  }

  /* ── 하이브리드 샘플 로드 ── */
  function registerSample(name, buffer) {
    if (typeof name !== 'string' || !SFX_PRESETS[name]) return false;
    if (!buffer || typeof buffer !== 'object') return false;
    samples.set(name, buffer);
    sampleStatus[name] = { status: 'sample' };
    return true;
  }

  async function loadSamplePack(sources, opts) {
    const oo = opts && typeof opts === 'object' ? opts : {};
    const list = [];
    if (Array.isArray(sources)) {
      for (let i = 0; i < sources.length; i += 1) {
        const s = sources[i];
        if (s && typeof s === 'object' && typeof s.name === 'string') list.push({ name: s.name, url: s.url });
      }
    } else if (sources && typeof sources === 'object') {
      const keys = Object.keys(sources);
      for (let i = 0; i < keys.length; i += 1) list.push({ name: keys[i], url: sources[keys[i]] });
    }
    const results = [];
    const root = typeof globalThis !== 'undefined' ? globalThis : null;
    const fetchFn = typeof oo.fetch === 'function' ? oo.fetch
      : (typeof o.fetchImpl === 'function' ? o.fetchImpl
        : (root && typeof root.fetch === 'function' ? root.fetch.bind(root) : null));
    const customDecode = typeof oo.decode === 'function' ? oo.decode : null;
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i];
      if (!SFX_PRESETS[item.name]) { results.push({ name: item.name, status: 'unknown-sfx' }); continue; }
      if (typeof item.url !== 'string' || !item.url) {
        sampleStatus[item.name] = { status: 'procedural', reason: 'no-url' };
        stats.sampleLoadFailures += 1;
        results.push({ name: item.name, status: 'procedural', reason: 'no-url' });
        continue;
      }
      try {
        if (!fetchFn) throw new Error('fetch unavailable');
        const res = await fetchFn(item.url);
        if (!res || res.ok === false) throw new Error('http-' + (res && isNum(res.status) ? res.status : 'error'));
        if (typeof res.arrayBuffer !== 'function') throw new Error('no-arrayBuffer');
        const arr = await res.arrayBuffer();
        const buf = await decodeBuffer(ctx, arr, customDecode);
        if (!buf) throw new Error('decode-failed');
        samples.set(item.name, buf);
        sampleStatus[item.name] = { status: 'sample' };
        stats.sampleLoadSuccesses += 1;
        results.push({ name: item.name, status: 'sample' });
      } catch (err) {
        const reason = errMsg(err);
        sampleStatus[item.name] = { status: 'procedural', reason };
        stats.sampleLoadFailures += 1;
        results.push({ name: item.name, status: 'procedural', reason });
      }
    }
    const sampleCount = results.filter((r) => r.status === 'sample').length;
    const proceduralCount = results.filter((r) => r.status === 'procedural').length;
    return { ok: true, results, sampleCount, proceduralCount };
  }

  function dispose() {
    if (disposed) { engine.stats.disposeCalls += 1; return true; }
    disposed = true;
    stats.disposeCalls += 1;
    resumeEpoch += 1;
    resumePending = null;
    while (voices.length) {
      const v = voices.pop();
      stopVoice(v);
      stats.voicesReleased += 1;
    }
    if (bgm.fade) {
      const a = bgm.fade.from;
      const b = bgm.fade.to;
      if (a) { applyBusGain(a.gainNode, 0, ctx); a.gainValue = 0; disposeTrack(a); }
      if (b) { applyBusGain(b.gainNode, 0, ctx); b.gainValue = 0; disposeTrack(b); }
      bgm.fade = null;
    }
    bgm.tracks.forEach((rt) => { if (rt.gainParam) { try { rt.gainParam.value = 0; } catch { /* noop */ } } rt.gainValue = 0; disposeTrack(rt); });
    bgm.tracks.clear();
    bgm.current = null;
    bgm.currentZone = bgm.desiredZone;
    if (ctx && typeof ctx.close === 'function') {
      try {
        const p = ctx.close();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch { /* noop */ }
    }
    setUnlockState('closed', 'dispose');
    ctx = null; masterGain = null; bgmBus = null; sfxBus = null; compressor = null;
    noiseBuffer = null; silentBuffer = null;
    return true;
  }

  function getBgmState() {
    const gains = {};
    for (let i = 0; i < BGM_ZONES.length; i += 1) gains[BGM_ZONES[i]] = 0;
    bgm.tracks.forEach((rt, zone) => { gains[zone] = rt.gainValue; });
    const activeTracks = [];
    bgm.tracks.forEach((rt, zone) => { if (!rt.disposed) activeTracks.push(zone); });
    let fade = null;
    if (bgm.fade) {
      fade = {
        from: bgm.fade.from ? bgm.fade.from.zone : null,
        to: bgm.fade.to ? bgm.fade.to.zone : null,
        duration: bgm.fade.duration,
        curve: bgm.fade.curve,
        elapsed: bgm.fade.elapsed,
        progress: clamp(bgm.fade.elapsed / bgm.fade.duration, 0, 1),
      };
    }
    return {
      desiredZone: bgm.desiredZone,
      currentZone: bgm.current ? bgm.current.zone : bgm.currentZone || null,
      fade,
      gains,
      activeTracks,
      activeTrackCount: activeTracks.length,
      historyCount: bgm.history.length,
    };
  }

  function getState() {
    const bgmState = getBgmState();
    return {
      moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
      disposed,
      unlockState,
      unlocked: unlockState === 'unlocked',
      contextState: ctx ? ctx.state : 'none',
      pausedByVisibility,
      maxVoices: engine.maxVoices,
      activeVoices: voices.length,
      voices: voices.map((v) => ({ id: v.id, sfx: v.sfx, priority: v.priority, startMs: v.startMs, endMs: v.endMs, source: v.source })),
      clockMs,
      listener: { ...engine.listener },
      masterVolume: engine.masterVolume,
      bgmVolume: engine.bgmVolume,
      sfxVolume: engine.sfxVolume,
      muted: engine.muted,
      bgmMuted: engine.bgmMuted,
      sfxMuted: engine.sfxMuted,
      samples: Array.from(samples.keys()),
      sampleStatus: { ...sampleStatus },
      bgm: bgmState,
      stats: { ...stats },
      unlockHistory: unlockHistory.map((h) => ({ ...h })),
    };
  }

  const engine = {
    MODULE_ID,
    MODULE_VERSION,
    maxVoices: initialMaxVoices,
    masterVolume: initialMaster,
    bgmVolume: initialBgm,
    sfxVolume: initialSfx,
    muted: !!o.muted,
    bgmMuted: !!o.bgmMuted,
    sfxMuted: !!o.sfxMuted,
    unlocked: false,
    unlockState: 'locked',
    clockMs: 0,
    listener: { x: 0, z: 0, yaw: 0 },
    stats,
    unlock,
    pendingUnlock() { return resumePending; },
    handleVisibility,
    play,
    advance,
    setListener,
    setZone,
    setMasterVolume,
    setBgmVolume,
    setSfxVolume,
    setMuted,
    setBgmMuted,
    setSfxMuted,
    setMaxVoices,
    registerSample,
    loadSamplePack,
    dispose,
    isUnlocked() { return unlockState === 'unlocked'; },
    isDisposed() { return disposed; },
    activeVoices() { return voices.length; },
    hasContext() { return ctx !== null && masterGain !== null; },
    getContext() { return ctx; },
    getStats() { return { ...stats }; },
    getBgmState,
    getState,
  };
  engine.unlockState = unlockState;
  return engine;
}

/* ════════════════════════════════════════════════════════════════════════════
   6. DOM 바인더 — 첫 제스처 언락(iOS) · 가시성 일시정지 (호스트가 타깃 주입)
   ════════════════════════════════════════════════════════════════════════════ */
/**
 * 첫 제스처 1회로 engine.unlock() 을 호출하는 바인더(iOS Safari 언락 전용).
 * target: addEventListener/removeEventListener 를 가진 객체(호스트 주입).
 * opts: { events?, onUnlock?, keepAfterUnlock? }
 * 반환: { disconnect(), trigger(ev), active }
 */
export function bindIosUnlock(engine, target, opts = {}) {
  if (!engine || typeof engine.unlock !== 'function') return null;
  if (!target || typeof target.addEventListener !== 'function' || typeof target.removeEventListener !== 'function') return null;
  const o = opts && typeof opts === 'object' ? opts : {};
  const events = Array.isArray(o.events) && o.events.length
    ? o.events.filter((e) => typeof e === 'string')
    : ['pointerdown', 'touchstart', 'touchend', 'keydown', 'click'];
  if (!events.length) return null;
  let active = true;
  let unlocked = false;
  let observed = null;

  function teardown() {
    if (!active) return false;
    active = false;
    for (let i = 0; i < events.length; i += 1) {
      try { target.removeEventListener(events[i], handler); } catch { /* noop */ }
    }
    return true;
  }
  function confirm(ev) {
    if (unlocked) return;
    unlocked = true;
    if (typeof o.onUnlock === 'function') { try { o.onUnlock(ev); } catch { /* noop */ } }
    if (!o.keepAfterUnlock) teardown();
  }
  function handler(ev) {
    if (!active) return false;
    try {
      const ok = engine.unlock();
      const pending = typeof engine.pendingUnlock === 'function' ? engine.pendingUnlock() : null;
      const isUnlocked = typeof engine.isUnlocked === 'function' && engine.isUnlocked();
      if (ok !== true && !pending && !isUnlocked) return false;
      if (isUnlocked) { confirm(ev); return true; }
      if (pending) {
        if (pending !== observed) {
          observed = pending;
          pending.then((running) => {
            if (pending === observed) {
              observed = null;
              if (running) confirm(ev);
            }
          });
        }
        return true;
      }
      return ok === true;
    } catch { return false; }
  }
  for (let i = 0; i < events.length; i += 1) {
    try { target.addEventListener(events[i], handler, { passive: true }); }
    catch { try { target.addEventListener(events[i], handler); } catch { /* noop */ } }
  }
  return {
    disconnect: teardown,
    trigger: handler,
    get active() { return active; },
    get unlocked() { return unlocked; },
  };
}

/**
 * 페이지 가시성 변경(백그라운드/복귀)에 따라 engine.handleVisibility 를 호출하는 바인더.
 * doc: addEventListener/removeEventListener 를 가진 문서류 객체(호스트 주입).
 * opts: { onPause?, onResume? }
 * 반환: { disconnect(), trigger(visibility?), active }
 */
export function bindVisibilityPause(engine, doc, opts = {}) {
  if (!engine || typeof engine.handleVisibility !== 'function') return null;
  if (!doc || typeof doc.addEventListener !== 'function' || typeof doc.removeEventListener !== 'function') return null;
  const o = opts && typeof opts === 'object' ? opts : {};
  let active = true;
  function readVisibility() {
    try {
      if (doc.hidden === true) return 'hidden';
      if (typeof doc.visibilityState === 'string' && doc.visibilityState) return doc.visibilityState;
      if (doc.hidden === false) return 'visible';
    } catch { /* noop */ }
    return 'visible';
  }
  function handler(ev) {
    if (!active) return false;
    const vis = (ev && typeof ev === 'string') ? ev : readVisibility();
    const changed = engine.handleVisibility(vis);
    if (changed) {
      if (vis === 'hidden') { if (typeof o.onPause === 'function') { try { o.onPause(); } catch { /* noop */ } } }
      else { if (typeof o.onResume === 'function') { try { o.onResume(); } catch { /* noop */ } } }
    }
    return changed;
  }
  try { doc.addEventListener('visibilitychange', handler); } catch { /* noop */ }
  return {
    disconnect() {
      if (!active) return false;
      active = false;
      try { doc.removeEventListener('visibilitychange', handler); } catch { /* noop */ }
      return true;
    },
    trigger: handler,
    get active() { return active; },
  };
}

/* ════════════════════════════════════════════════════════════════════════════
   7. 복합 파사드 — 엔진 + 언락/가시성 바인더
   ════════════════════════════════════════════════════════════════════════════ */
export function createSpatialAudioSystem(options = {}) {
  const o = options && typeof options === 'object' ? options : {};
  const engine = o.engine && typeof o.engine.play === 'function' ? o.engine : createAudioEngineV48(o);
  const unlockBinder = o.target ? bindIosUnlock(engine, o.target, { events: o.events, onUnlock: o.onUnlock }) : null;
  const visibilityBinder = o.doc ? bindVisibilityPause(engine, o.doc, { onPause: o.onPause, onResume: o.onResume }) : null;
  return {
    engine,
    unlockBinder,
    visibilityBinder,
    unlock: () => engine.unlock(),
    play: (name, playOpts) => engine.play(name, playOpts),
    advance: (dt) => engine.advance(dt),
    setListener: (l) => engine.setListener(l),
    setZone: (zone, opts) => engine.setZone(zone, opts),
    setBgmVolume: (v) => engine.setBgmVolume(v),
    setSfxVolume: (v) => engine.setSfxVolume(v),
    setMasterVolume: (v) => engine.setMasterVolume(v),
    setMuted: (f) => engine.setMuted(f),
    setBgmMuted: (f) => engine.setBgmMuted(f),
    setSfxMuted: (f) => engine.setSfxMuted(f),
    handleVisibility: (v) => engine.handleVisibility(v),
    loadSamplePack: (s, op) => engine.loadSamplePack(s, op),
    getState: () => engine.getState(),
    getBgmState: () => engine.getBgmState(),
    dispose() {
      if (unlockBinder) unlockBinder.disconnect();
      if (visibilityBinder) visibilityBinder.disconnect();
      return engine.dispose();
    },
  };
}

const API = Object.freeze({
  MODULE_ID, MODULE_VERSION,
  SPATIAL_V48_DEFAULTS, AUDIO_V48_DEFAULTS, CROSSFADE_RANGE, CROSSFADE_CURVES, CROSSFADE_CURVE_POINTS,
  calcRolloffGain, calcStereoPan, panToStereoGains, spatialAudioParams,
  evaluateCrossfade, clampCrossfadeSeconds, buildCrossfadeCurve,
  SFX_COOLDOWN_MIN_MS, SFX_PRESETS, SFX_NAMES, SFX_REQUIRED_NAMES,
  BGM_ZONES, BGM_TRACKS, BGM_COMPILED,
  createAudioEngineV48, bindIosUnlock, bindVisibilityPause, createSpatialAudioSystem,
});
export default API;
