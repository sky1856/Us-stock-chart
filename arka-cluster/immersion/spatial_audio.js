/* 《아르카 성단》 4대 몰입 키트 — ① 공간 사운드 엔진 (spatial_audio.js)
 * ─────────────────────────────────────────────────────────────────────────
 * 순수 WebAudio API 절차 합성 · 외부 음원(MP3/OGG/WAV) 0 · 추가 네트워크 요청 0.
 * 4개 공간 프리셋(cluster · aurelion_silo · selene_dock · mech_boot) + 크로스페이드
 * + 유압/물방울/공명 트리거 + iOS 제스처 언락 헬퍼 + master mute/volume.
 *
 * "오프라인 검증 가능" 설계:
 *   1) renderPresetOffline(id)  — WebAudio 없이도 같은 프리셋 표(PRESETS)로 결정적
 *      PCM(Float32Array · L/R)을 합성하는 순수 JS DSP. Node/Python 어디서든
 *      파형·스펙트럼·피크 클리핑(0)을 검증할 수 있다.
 *   2) renderPresetWithWebAudio(id) — 실제 WebAudio 그래프(라이브와 동일한
 *      buildVoiceGraph/playAccent 코드 경로)를 OfflineAudioContext로 렌더해
 *      실그래프의 피크·클리핑까지 확인한다.
 *
 * 통합(1분): arka-cluster/app.js 에서
 *   import { createSpatialAudio } from '../tools/arka-immersion-kit/spatial_audio.js';
 *   const audio = createSpatialAudio({ preset: 'cluster' });
 *   document.querySelector('#godbar [data-god="time"]')... (자세한 것은 README.md)
 * ─────────────────────────────────────────────────────────────────────────
 */

export const AUDIO_KIT_VERSION = '1.0.0';
export const BOOT_SEQUENCE_SECONDS = 9.8;

export const PRESET_IDS = Object.freeze(['cluster', 'aurelion_silo', 'selene_dock', 'mech_boot']);
export const TRIGGER_IDS = Object.freeze(['hydraulic', 'droplet', 'resonance']);

/* 프리셋 표 — 라이브 WebAudio 그래프와 오프라인 PCM 합성이 함께 읽는 단일 진실 원천. */
export const PRESETS = Object.freeze({
  cluster: Object.freeze({
    id: 'cluster', nameKo: '우주 성단', nameEn: 'CLUSTER · Deep Field Drone', glyph: '✦',
    tagline: '아득한 천체 저음 드론 + 간헐적 유리 하모닉스',
    droneHz: [55, 82.5, 110.3], droneGains: [0.30, 0.14, 0.085],
    glassHz: [1318.5, 1975.5, 2637.0], airCutoffHz: 170,
    expectedPeaksHz: [55, 82.5, 110.3], expectedToleranceHz: 4,
    analysisWindowSec: 1.38, accentPeriodSec: 2.6, accentFirstDelaySec: 1.1,
    accentKinds: ['glass'], color: '#8fb4ff', offlineDurationSec: 6.0
  }),
  aurelion_silo: Object.freeze({
    id: 'aurelion_silo', nameKo: '아우렐리온 원형 사일로', nameEn: 'AURELION · Circular Silo', glyph: '◈',
    tagline: '묵직한 지하 공조 저음 + 천창 바람 + 유압 암 서보/공압 히스',
    droneHz: [41.2, 62, 110], droneGains: [0.20, 0.10, 0.05],
    windBandHz: [380, 760], windCenterHz: 540, windQ: 1.25, windGain: 0.085,
    hissBandHz: 2900, servoHz: 165, hvacCutoffHz: 110,
    expectedPeaksHz: [41.2, 62], expectedToleranceHz: 3,
    analysisWindowSec: 2.6, accentPeriodSec: 3.8, accentFirstDelaySec: 0.9,
    accentKinds: ['hydraulic'], color: '#e8c47a', offlineDurationSec: 7.6
  }),
  selene_dock: Object.freeze({
    id: 'selene_dock', nameKo: '셀레네 수면 도크', nameEn: 'SELENE · Water Dock', glyph: '≈',
    tagline: '고요한 동굴 잔향 + 미세한 물방울·잔물결',
    droneHz: [48.5], droneGains: [0.075],
    dropHz: [1480, 920], waterBandHz: 1350, waterGain: 0.03, reverbMix: 0.55,
    expectedPeaksHz: [48.5], expectedToleranceHz: 2,
    analysisWindowSec: 0.60, accentPeriodSec: 1.7, accentFirstDelaySec: 0.55,
    accentKinds: ['droplet'], color: '#bcd4f2', offlineDurationSec: 5.1
  }),
  mech_boot: Object.freeze({
    id: 'mech_boot', nameKo: '기체 공명 · 기동', nameEn: 'MECH · Resonance Boot', glyph: '⬢',
    tagline: '9.8s 부트 시퀀스와 동기화된 서브베이스 스웰 + 종/크리스탈 하모닉스',
    droneHz: [36, 54, 72], droneGains: [0.42, 0.19, 0.105],
    bellHz: [523.25, 784, 1046.5, 1568, 2093, 3136], bellGains: [1, 0.5, 0.35, 0.22, 0.15, 0.08],
    bellTimesSec: [0.55, 4.15, 7.55], bellDecaySec: 1.4, sweepHz: [90, 180], sweepWindowSec: [2.2, 8.8],
    expectedPeaksHz: [36, 54, 72], expectedToleranceHz: 3,
    analysisWindowSec: 8.35, accentPeriodSec: BOOT_SEQUENCE_SECONDS, accentFirstDelaySec: 0.05,
    accentKinds: ['bell'], color: '#ffb45c', offlineDurationSec: BOOT_SEQUENCE_SECONDS
  })
});

export const TRIGGERS = Object.freeze({
  hydraulic: Object.freeze({ id: 'hydraulic', label: '유압 서보', nameEn: 'Hydraulic Servo', color: '#e8c47a' }),
  droplet: Object.freeze({ id: 'droplet', label: '물방울', nameEn: 'Water Droplet', color: '#bcd4f2' }),
  resonance: Object.freeze({ id: 'resonance', label: '공명', nameEn: 'Resonance Bell', color: '#ffb45c' })
});

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

/* ══════════════════════════════════════════════════════════════════════════
 * A. 순수 JS 오프라인 DSP (결정적 PCM — WebAudio 없이 검증 가능)
 * ══════════════════════════════════════════════════════════════════════════ */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** RBJ biquad (lp / hp / bp) — 순수 JS. */
class Biquad {
  constructor(sr, type, f0, q) {
    this.sr = sr; this.type = type; this.x1 = 0; this.x2 = 0; this.y1 = 0; this.y2 = 0;
    this.set(f0, q);
  }
  set(f0, q) {
    const w0 = TAU * Math.min(f0, this.sr * 0.45) / this.sr;
    const cw = Math.cos(w0), sw = Math.sin(w0), alpha = sw / (2 * Math.max(q, 1e-4));
    let b0, b1, b2; const a0 = 1 + alpha, a1 = -2 * cw, a2 = 1 - alpha;
    if (this.type === 'lp') { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = (1 - cw) / 2; }
    else if (this.type === 'hp') { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = (1 + cw) / 2; }
    else { b0 = alpha; b1 = 0; b2 = -alpha; }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  process(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

/** Schroeder 4-comb + 2-allpass 동굴 잔향 (wet only). */
class CaveReverb {
  constructor(sr, mix) {
    this.mix = mix;
    this.combs = [1687, 1601, 1559, 1493].map((d) => ({ buf: new Float32Array(Math.round(d * sr / 44100)), idx: 0, lp: 0 }));
    this.aps = [225, 556].map((d) => ({ buf: new Float32Array(Math.round(d * sr / 44100)), idx: 0 }));
    this.feedback = 0.80; this.damp = 0.36;
  }
  process(x) {
    let acc = 0;
    for (const c of this.combs) {
      const out = c.buf[c.idx];
      c.lp = out * (1 - this.damp) + c.lp * this.damp;
      c.buf[c.idx] = x + c.lp * this.feedback;
      c.idx = (c.idx + 1) % c.buf.length;
      acc += out;
    }
    acc *= 0.25;
    let y = acc;
    for (const a of this.aps) {
      const bo = a.buf[a.idx];
      const out = -y + bo;
      a.buf[a.idx] = y + bo * 0.5;
      a.idx = (a.idx + 1) % a.buf.length;
      y = out;
    }
    return y;
  }
}

function addStereo(L, R, i, v, pan) {
  const p = clamp(pan || 0, -1, 1);
  const a = (p + 1) * Math.PI * 0.25;
  L[i] += v * Math.cos(a);
  R[i] += v * Math.sin(a);
}

/* 각 프리셋의 결정적 합성기 — 4개 모두 "프리셋 표의 수치"를 그대로 사용한다. */
function synthCluster(L, R, sr, dur, seed) {
  const n = L.length; const rng = mulberry32(seed ^ 0x51C1);
  const P = PRESETS.cluster;
  const lpA = new Biquad(sr, 'lp', P.airCutoffHz, 0.7), lpB = new Biquad(sr, 'lp', P.airCutoffHz, 0.7);
  let brown = 0;
  const events = [];
  const count = Math.max(1, Math.floor((dur - 0.2) / P.accentPeriodSec));
  for (let k = 0; k < count; k++) {
    events.push({
      t: P.accentFirstDelaySec + k * P.accentPeriodSec,
      partial: P.glassHz[k % P.glassHz.length],
      amp: 0.05 + 0.035 * rng(), pan: (k % 2 ? 1 : -1) * (0.28 + 0.18 * rng()),
      decay: 1.6 + 0.5 * rng(), detune: 1 + (rng() - 0.5) * 0.004
    });
  }
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const lfo1 = 0.82 + 0.18 * Math.sin(TAU * 0.07 * t);
    const lfo2 = 0.78 + 0.22 * Math.sin(TAU * 0.045 * t + 1.3);
    let v = P.droneGains[0] * lfo1 * Math.sin(TAU * P.droneHz[0] * t)
      + P.droneGains[1] * lfo2 * Math.sin(TAU * P.droneHz[1] * t + 0.4)
      + P.droneGains[2] * (0.7 + 0.3 * Math.sin(TAU * 0.09 * t + 2.0)) * Math.sin(TAU * P.droneHz[2] * t);
    const w = rng() * 2 - 1;
    brown = brown * 0.996 + w * 0.04;
    v += lpA.process(lpB.process(brown)) * 0.15 * (0.55 + 0.45 * Math.sin(TAU * 0.05 * t));
    addStereo(L, R, i, v, 0);
    for (const e of events) {
      const dt = t - e.t; if (dt < 0 || dt > 3.4) continue;
      const att = Math.min(1, dt / 0.16); const env = att * att * Math.exp(-dt / e.decay);
      const ph = TAU * e.partial * e.detune * t;
      const g = env * e.amp * (Math.sin(ph) + 0.30 * Math.sin(ph * 2.003) + 0.12 * Math.sin(ph * 3.01));
      addStereo(L, R, i, g, e.pan);
    }
  }
}

function synthAurelion(L, R, sr, dur, seed) {
  const n = L.length; const rng = mulberry32(seed ^ 0xA0E1);
  const P = PRESETS.aurelion_silo;
  const lpA = new Biquad(sr, 'lp', P.hvacCutoffHz, 0.8), lpB = new Biquad(sr, 'lp', P.hvacCutoffHz, 0.8);
  const wind = new Biquad(sr, 'bp', P.windCenterHz, P.windQ);
  const hiss = new Biquad(sr, 'bp', P.hissBandHz, 0.95);
  const servo = new Biquad(sr, 'bp', 420, 2.2);
  let brown = 0, windPh = 0;
  const ev = [];
  const count = Math.max(1, Math.floor((dur - 0.2) / P.accentPeriodSec));
  for (let k = 0; k < count; k++) ev.push({ t: P.accentFirstDelaySec + k * P.accentPeriodSec, pan: (k % 2 ? -1 : 1) * 0.32 });
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    /* ① 지하 공조 저음 */
    const swell = 0.80 + 0.20 * Math.sin(TAU * 0.11 * t - 0.6);
    let v = P.droneGains[0] * swell * Math.sin(TAU * P.droneHz[0] * t)
      + P.droneGains[1] * swell * Math.sin(TAU * P.droneHz[1] * t + 0.7)
      + P.droneGains[2] * (0.6 + 0.4 * Math.sin(TAU * 0.08 * t)) * Math.sin(TAU * P.droneHz[2] * t);
    const w = rng() * 2 - 1;
    brown = brown * 0.996 + w * 0.045;
    v += lpA.process(lpB.process(brown)) * 0.52 * swell;
    /* ② 천창 바람 — 느리게 스윕하는 대역 통과 노이즈 */
    windPh += TAU * 0.05 / sr;
    const center = lerp(P.windBandHz[0], P.windBandHz[1], 0.5 + 0.5 * Math.sin(windPh));
    if ((i & 63) === 0) wind.set(center, P.windQ);
    const gust = 0.62 + 0.38 * Math.sin(TAU * 0.07 * t + 1.1);
    v += wind.process(w * 1.8) * P.windGain * gust;
    addStereo(L, R, i, v, 0);
    /* ③ 유압 암 서보/공압 히스 */
    for (const e of ev) {
      const dt = t - e.t; if (dt < 0 || dt > 1.15) continue;
      let a = 0;
      if (dt < 0.55) {
        /* 서보 톤: 190→140Hz 로 하강하는 톱니(하모닉 합) */
        const ph = TAU * (190 * dt - 45 * dt * dt / 0.55);
        const saw = Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.33 * Math.sin(3 * ph) + 0.25 * Math.sin(4 * ph);
        const env = Math.min(1, dt / 0.04) * (dt > 0.36 ? Math.max(0, 1 - (dt - 0.36) / 0.19) : 1);
        a += servo.process(saw) * 0.075 * env;
      }
      const hd = dt - 0.02; /* 공압 히스는 서보보다 살짝 늦게 */
      if (hd >= 0 && hd < 0.95) {
        const henv = Math.min(1, hd / 0.018) * Math.exp(-hd / 0.32);
        a += hiss.process((rng() * 2 - 1) * 1.6) * 0.085 * henv;
      }
      addStereo(L, R, i, a, e.pan);
    }
  }
}

function synthSelene(L, R, sr, dur, seed) {
  const n = L.length; const rng = mulberry32(seed ^ 0x5E1E);
  const P = PRESETS.selene_dock;
  const air = new Biquad(sr, 'lp', 220, 0.7);
  const water = new Biquad(sr, 'bp', P.waterBandHz, 0.9);
  const rev = new CaveReverb(sr, P.reverbMix);
  let brown = 0;
  const drops = [];
  const count = Math.max(1, Math.floor(dur / P.accentPeriodSec));
  for (let k = 0; k < count; k++) drops.push({ t: P.accentFirstDelaySec + k * P.accentPeriodSec, amp: 0.11 + 0.03 * rng(), pan: (k % 2 ? 1 : -1) * 0.34, f0: P.dropHz[0] * (0.94 + 0.12 * rng()) });
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let v = P.droneGains[0] * (0.82 + 0.18 * Math.sin(TAU * 0.06 * t)) * Math.sin(TAU * P.droneHz[0] * t);
    const w = rng() * 2 - 1;
    brown = brown * 0.997 + w * 0.03;
    v += air.process(brown) * 0.12;
    const bed = water.process(w * 1.4) * P.waterGain * (0.55 + 0.45 * Math.sin(TAU * 0.33 * t + 0.5));
    addStereo(L, R, i, v + bed, 0);
    let fx = bed * 0.4;
    for (const d of drops) {
      const dt = t - d.t; if (dt < 0 || dt > 1.6) continue;
      /* 물방울: 빠른 상승 어택 + 1480→920Hz 로 떨어지는 글라이드 + 동굴 에코 2회 */
      const f = P.dropHz[1] + (d.f0 - P.dropHz[1]) * Math.exp(-dt / 0.045);
      const env = Math.min(1, dt / 0.003) * Math.exp(-dt / 0.16);
      const plink = Math.sin(TAU * f * dt) * env * d.amp;
      fx += plink * (dt < 0.19 ? 1 : 0);
      const e1 = dt - 0.19;
      if (e1 >= 0) fx += Math.sin(TAU * f * e1) * Math.exp(-e1 / 0.20) * d.amp * 0.35;
      const e2 = dt - 0.38;
      if (e2 >= 0) fx += Math.sin(TAU * f * e2) * Math.exp(-e2 / 0.24) * d.amp * 0.18;
    }
    const wet = rev.process(fx);
    addStereo(L, R, i, wet * 0.9 + fx * 0.35, 0);
  }
}

function synthMechBoot(L, R, sr, dur, seed) {
  const n = L.length; const rng = mulberry32(seed ^ 0xB007);
  const P = PRESETS.mech_boot;
  const sweepLp = new Biquad(sr, 'lp', 900, 0.8);
  const T = BOOT_SEQUENCE_SECONDS;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const ct = t % T; /* 9.8s 주기 — duration 이 길면 다음 사이클 반복 */
    /* ① 서브베이스 스웰: 0→7.8s 상승, 7.8~8.6s 정점, 8.6~9.8s 감쇠 */
    let env;
    if (ct < 7.8) { const u = ct / 7.8; env = u * u * 0.92; }
    else if (ct < 8.6) env = 0.92 + 0.08 * Math.sin((ct - 7.8) / 0.8 * Math.PI);
    else env = 0.12 + 0.80 * Math.exp(-(ct - 8.6) / 0.36);
    const beat = 0.86 + 0.14 * Math.sin(TAU * 0.37 * t);
    let v = env * beat * (
      P.droneGains[0] * Math.sin(TAU * P.droneHz[0] * t) +
      P.droneGains[1] * Math.sin(TAU * P.droneHz[1] * t + 0.3) +
      P.droneGains[2] * Math.sin(TAU * P.droneHz[2] * t + 1.1)
    );
    /* ② 공명 상승 스윕 90→180Hz */
    const sw = P.sweepWindowSec;
    if (ct >= sw[0] && ct <= sw[1]) {
      const u = (ct - sw[0]) / (sw[1] - sw[0]);
      const f = lerp(P.sweepHz[0], P.sweepHz[1], u * u * (3 - 2 * u));
      v += 0.075 * u * Math.sin(TAU * f * (ct - sw[0]));
    }
    /* ③ 종/크리스탈 하모닉스 — 0.55s · 4.15s · 7.55s */
    for (let b = 0; b < P.bellTimesSec.length; b++) {
      const bt = P.bellTimesSec[b]; const dt = ct - bt; if (dt < 0 || dt > 3.6) continue;
      const att = Math.min(1, dt / 0.012); const decay = Math.exp(-dt / P.bellDecaySec);
      const vib = 1 + 0.0012 * Math.sin(TAU * 4.6 * t);
      let bell = 0;
      for (let k = 0; k < P.bellHz.length; k++) {
        bell += P.bellGains[k] * Math.sin(TAU * P.bellHz[k] * vib * dt + k * 0.7);
      }
      v += att * decay * bell * (0.052 + b * 0.008);
    }
    /* ④ 크리스탈 심머 7.9~9.6s */
    if (ct >= 7.9 && ct <= 9.6) {
      const u = (ct - 7.9) / 1.7;
      const sh = Math.min(1, u * 4) * (1 - u);
      v += sh * 0.030 * (Math.sin(TAU * 2637 * t) * (0.6 + 0.4 * Math.sin(TAU * 9.0 * t)) + 0.7 * Math.sin(TAU * 3136 * t + 0.4));
    }
    addStereo(L, R, i, sweepLp.process(v), 0);
  }
}

const SYNTHS = { cluster: synthCluster, aurelion_silo: synthAurelion, selene_dock: synthSelene, mech_boot: synthMechBoot };

/** 검증용 — 메모리 내 Float32Array 로 결정적 PCM 합성. (WebAudio 불필요) */
export function renderPresetOffline(presetId, opts = {}) {
  if (!SYNTHS[presetId]) throw new Error('unknown preset: ' + presetId);
  const sr = opts.sampleRate || 44100;
  const P = PRESETS[presetId];
  const dur = opts.duration || P.offlineDurationSec;
  const n = Math.max(1, Math.round(dur * sr));
  const L = new Float32Array(n), R = new Float32Array(n);
  SYNTHS[presetId](L, R, sr, dur, opts.seed == null ? 20270102 : opts.seed);
  /* 헤드룸 보호 — 0.95 초과 시에만 정규화(그 외 무변경). 클리핑(|x|≥1) 0 보장. */
  let peak = 0;
  for (let i = 0; i < n; i++) { const a = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (a > peak) peak = a; }
  let gain = 1;
  if (peak > 0.95) { gain = 0.95 / peak; for (let i = 0; i < n; i++) { L[i] *= gain; R[i] *= gain; } peak = 0.95; }
  const mono = new Float32Array(n);
  for (let i = 0; i < n; i++) mono[i] = (L[i] + R[i]) * 0.5;
  return {
    presetId, sampleRate: sr, duration: dur, gainApplied: +gain.toFixed(4),
    left: L, right: R, mono, peak: +peak.toFixed(4),
    analysisWindowSec: P.analysisWindowSec, expectedPeaksHz: P.expectedPeaksHz.slice()
  };
}

/** radix-2 FFT (Hann window) → 반 크기 진폭 스펙트럼. */
function fftMagnitude(samples, start, size) {
  let s = Math.max(0, start); const n = size;
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const idx = s + i;
    const w = 0.5 - 0.5 * Math.cos(TAU * i / (n - 1));
    re[i] = (idx < samples.length ? samples[idx] : 0) * w;
  }
  /* bit-reversal */
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { const tr = re[i]; re[i] = re[j]; re[j] = tr; const ti = im[i]; im[i] = im[j]; im[j] = ti; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -TAU / len; const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cwr = 1, cwi = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * cwr - im[i + k + len / 2] * cwi;
        const vi = re[i + k + len / 2] * cwi + im[i + k + len / 2] * cwr;
        re[i + k] = ur + vr; im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const nwr = cwr * wr - cwi * wi; cwi = cwr * wi + cwi * wr; cwr = nwr;
      }
    }
  }
  const half = n / 2; const mag = new Float64Array(half);
  for (let k = 1; k < half; k++) mag[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]) * 2 / (n * 0.5);
  return mag;
}

/** 신호 계측 — 피크 · RMS · 클리핑 수 · DC · 상위 스펙트럼 피크 · 대역 에너지. */
export function measureSignal(samples, sampleRate, opts = {}) {
  const n = samples.length; let peak = 0, sumSq = 0, dc = 0, clipping = 0;
  for (let i = 0; i < n; i++) {
    const x = samples[i]; const a = Math.abs(x);
    if (a > peak) peak = a;
    if (a >= 1.0) clipping++;
    sumSq += x * x; dc += x;
  }
  dc /= Math.max(1, n);
  const size = opts.fftSize || 32768; /* 저역(36~110Hz) 분해능 — 44.1kHz에서 1.35Hz/빈 */
  let start = opts.windowStartSec != null ? Math.floor(opts.windowStartSec * sampleRate) : Math.floor(Math.max(0, (n - size) / 2));
  if (start + size > n) start = Math.max(0, n - size);
  const mag = fftMagnitude(samples, start, size);
  const binHz = sampleRate / size;
  const rawPeaks = [];
  for (let k = 2; k < mag.length - 1; k++) {
    if (mag[k] > mag[k - 1] && mag[k] >= mag[k + 1]) rawPeaks.push({ hz: k * binHz, mag: mag[k] });
  }
  rawPeaks.sort((a, b) => b.mag - a.mag);
  const topPeaks = [];
  for (const p of rawPeaks) {
    if (topPeaks.length >= 8) break;
    if (topPeaks.some((q) => Math.abs(q.hz - p.hz) < 12)) continue;
    topPeaks.push({ hz: +p.hz.toFixed(1), mag: +p.mag.toFixed(4), db: +(20 * Math.log10(p.mag + 1e-9)).toFixed(1) });
  }
  let low = 0, mid = 0, high = 0;
  for (let k = 1; k < mag.length; k++) { const p = mag[k] * mag[k]; const f = k * binHz; if (f < 200) low += p; else if (f < 2000) mid += p; else high += p; }
  const tot = low + mid + high || 1;
  return {
    samples: n, peak: +peak.toFixed(4), peakDb: +(20 * Math.log10(peak + 1e-9)).toFixed(2),
    rms: +Math.sqrt(sumSq / Math.max(1, n)).toFixed(4), dc: +dc.toFixed(5),
    clipping, dominantHz: topPeaks.length ? topPeaks[0].hz : 0,
    topPeaks, bands: { low: +(low / tot).toFixed(3), mid: +(mid / tot).toFixed(3), high: +(high / tot).toFixed(3) }
  };
}

/** 0.25초 창별 RMS 엔벨로프 — mech_boot 9.8s 스웰 형태 검증용. */
export function rmsEnvelope(samples, sampleRate, windowSec = 0.25) {
  const w = Math.max(1, Math.round(windowSec * sampleRate)); const out = [];
  for (let i = 0; i < samples.length; i += w) {
    let s = 0, c = 0;
    for (let j = i; j < Math.min(samples.length, i + w); j++) { s += samples[j] * samples[j]; c++; }
    out.push(+Math.sqrt(s / Math.max(1, c)).toFixed(4));
  }
  return out;
}

/* ══════════════════════════════════════════════════════════════════════════
 * B. WebAudio 그래프 (라이브 AudioContext + OfflineAudioContext 공용)
 * ══════════════════════════════════════════════════════════════════════════ */

function makeNoiseBuffer(ctx, kind, seconds = 2.5) {
  const sr = ctx.sampleRate; const len = Math.max(1, Math.floor(sr * seconds));
  const buf = ctx.createBuffer(1, len, sr); const d = buf.getChannelData(0);
  const rng = mulberry32(kind === 'brown' ? 0xB0B : 0x5EED);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const w = rng() * 2 - 1;
    if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    else d[i] = w;
  }
  return buf;
}

function makeImpulseResponse(ctx, seconds = 2.8, decay = 3.2) {
  const sr = ctx.sampleRate; const len = Math.max(1, Math.floor(sr * seconds));
  const buf = ctx.createBuffer(2, len, sr);
  const rng = mulberry32(0xC0FFEE);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c); let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len; const w = rng() * 2 - 1;
      lp = lp * 0.55 + w * 0.45;
      d[i] = lp * Math.pow(1 - t, decay) * (i < 40 ? i / 40 : 1);
    }
  }
  return buf;
}

function nowOf(ctx) { return ctx.currentTime; }
function rampTo(param, value, t, mode = 'linear') {
  if (mode === 'exp' && value > 0) param.exponentialRampToValueAtTime(Math.max(value, 1e-4), t);
  else param.linearRampToValueAtTime(value, t);
}

/* 한 발짝짜리 트리거(유압·물방울·공명) — ctx/dest 를 받아 어디서든(라이브·오프라인) 재생. */
function playAccent(ctx, dest, kind, when, opts = {}) {
  const P = opts.preset || null; const noiseCache = opts.noiseCache || null; const reverbSend = opts.reverbSend || null;
  const nodes = [];
  const pan = opts.pan || 0;
  let out = dest;
  if (pan && typeof ctx.createStereoPanner === 'function') {
    const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(dest); out = p; nodes.push(p);
  }
  const sr = ctx.sampleRate;
  if (kind === 'hydraulic') {
    /* ① 낮은 클렁크 */
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(96, when); o.frequency.exponentialRampToValueAtTime(58, when + 0.14);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, when); g.gain.linearRampToValueAtTime(0.16, when + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, when + 0.18);
    o.connect(g); g.connect(out); o.start(when); o.stop(when + 0.22); nodes.push(o, g);
    /* ② 서보 톤 (톱니 → 밴드패스) */
    const s = ctx.createOscillator(); s.type = 'sawtooth'; s.frequency.setValueAtTime(190, when + 0.02); s.frequency.exponentialRampToValueAtTime(140, when + 0.48);
    const sf = ctx.createBiquadFilter(); sf.type = 'bandpass'; sf.frequency.value = 420; sf.Q.value = 2.2;
    const sg = ctx.createGain(); sg.gain.setValueAtTime(0.0001, when + 0.02); sg.gain.linearRampToValueAtTime(0.075, when + 0.07); sg.gain.setValueAtTime(0.075, when + 0.36); sg.gain.exponentialRampToValueAtTime(0.0001, when + 0.56);
    s.connect(sf); sf.connect(sg); sg.connect(out); s.start(when + 0.02); s.stop(when + 0.60); nodes.push(s, sf, sg);
    /* ③ 공압 히스 (화이트 노이즈 → 하이패스) */
    const n = ctx.createBufferSource(); n.buffer = (noiseCache && noiseCache.white) || makeNoiseBuffer(ctx, 'white', 1.0);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2200; hp.Q.value = 0.8;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.0001, when + 0.03); ng.gain.linearRampToValueAtTime(0.15, when + 0.05); ng.gain.exponentialRampToValueAtTime(0.0001, when + 0.40);
    n.connect(hp); hp.connect(ng); ng.connect(out); n.start(when + 0.03); n.stop(when + 0.46); nodes.push(n, hp, ng);
  } else if (kind === 'droplet') {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(1480, when); o.frequency.exponentialRampToValueAtTime(920, when + 0.075);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, when); g.gain.linearRampToValueAtTime(0.22, when + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, when + 0.24);
    o.connect(g); g.connect(out); o.start(when); o.stop(when + 0.28); nodes.push(o, g);
    if (reverbSend) { const rg = ctx.createGain(); rg.gain.value = 0.55; g.connect(rg); rg.connect(reverbSend); nodes.push(rg); }
  } else if (kind === 'resonance' || kind === 'bell') {
    const partials = kind === 'bell' ? PRESETS.mech_boot.bellHz : [523.25, 784, 1046.5, 1568, 2637];
    const gains = kind === 'bell' ? PRESETS.mech_boot.bellGains.map((x) => x * 0.075) : [0.10, 0.06, 0.045, 0.03, 0.018];
    for (let k = 0; k < partials.length; k++) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = partials[k];
      const g = ctx.createGain(); const decay = kind === 'bell' ? 1.4 : 2.0;
      g.gain.setValueAtTime(0.0001, when); g.gain.linearRampToValueAtTime(gains[k], when + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, when + decay);
      o.connect(g); g.connect(out); o.start(when); o.stop(when + decay + 0.05); nodes.push(o, g);
      if (reverbSend) { const rg = ctx.createGain(); rg.gain.value = 0.35; g.connect(rg); rg.connect(reverbSend); nodes.push(rg); }
    }
  }
  return nodes;
}

/* 9.8s 부트 사이클 예약 — mech_boot 전용 (서브 스웰 + 스윕 + 종 + 심머). */
function scheduleBootCycle(ctx, dest, t0, noiseCache) {
  const P = PRESETS.mech_boot; const T = BOOT_SEQUENCE_SECONDS; const nodes = [];
  /* 서브베이스 스웰 (36/54/72Hz) */
  for (let k = 0; k < P.droneHz.length; k++) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = P.droneHz[k];
    const g = ctx.createGain(); const a = P.droneGains[k];
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(a * 0.10, t0 + 0.5);
    g.gain.exponentialRampToValueAtTime(a * 0.65, t0 + 5.0);
    g.gain.linearRampToValueAtTime(a * 0.95, t0 + 8.3);
    g.gain.linearRampToValueAtTime(a * 0.16, t0 + T);
    o.connect(g); g.connect(dest); o.start(t0); o.stop(t0 + T + 0.05); nodes.push(o, g);
  }
  /* 공명 상승 스윕 90→180Hz */
  {
    const o = ctx.createOscillator(); o.type = 'sine';
    const sw = P.sweepWindowSec;
    o.frequency.setValueAtTime(P.sweepHz[0], t0 + sw[0]); o.frequency.exponentialRampToValueAtTime(P.sweepHz[1], t0 + sw[1]);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0 + sw[0]); g.gain.linearRampToValueAtTime(0.075, t0 + sw[1]); g.gain.exponentialRampToValueAtTime(0.0001, t0 + sw[1] + 0.5);
    o.connect(g); g.connect(dest); o.start(t0 + sw[0]); o.stop(t0 + sw[1] + 0.55); nodes.push(o, g);
  }
  /* 종 · 크리스탈 하모닉스 3회 */
  for (let b = 0; b < P.bellTimesSec.length; b++) {
    const when = t0 + P.bellTimesSec[b]; const lvl = 0.052 + b * 0.008;
    for (let k = 0; k < P.bellHz.length; k++) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = P.bellHz[k] * (1 + (b - 1) * 0.0012);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, when); g.gain.linearRampToValueAtTime(lvl * P.bellGains[k], when + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, when + P.bellDecaySec * 2.2);
      o.connect(g); g.connect(dest); o.start(when); o.stop(when + P.bellDecaySec * 2.3); nodes.push(o, g);
    }
  }
  /* 크리스탈 심머 (7.9~9.6s) */
  for (const f of [2637, 3136]) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0 + 7.9); g.gain.linearRampToValueAtTime(f === 2637 ? 0.03 : 0.02, t0 + 8.3); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 9.62);
    o.connect(g); g.connect(dest); o.start(t0 + 7.9); o.stop(t0 + 9.7); nodes.push(o, g);
  }
  return nodes;
}

/* 프리셋별 지속 보이스 그래프 — 라이브와 OfflineAudioContext 가 같은 함수를 쓴다. */
function buildVoiceGraph(ctx, presetId, outGain, env) {
  const P = PRESETS[presetId];
  const voice = { id: presetId, gain: outGain, sources: [], nodes: [], noise: env.noiseCache, frequencyLog: [] };
  const connectOut = (node) => node.connect(outGain);
  function osc(freq, gainValue, type = 'sine', lfo) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = ctx.createGain(); g.gain.value = gainValue;
    o.connect(g); g.connect(outGain); o.start(); voice.sources.push(o); voice.nodes.push(o, g);
    voice.frequencyLog.push(freq);
    if (lfo) {
      const lo = ctx.createOscillator(); lo.type = 'sine'; lo.frequency.value = lfo.hz;
      const lg = ctx.createGain(); lg.gain.value = lfo.depth;
      lo.connect(lg); lg.connect(g.gain); lo.start(); voice.sources.push(lo); voice.nodes.push(lo, lg);
    }
    return { o, g };
  }
  function loopNoise(kind, filterType, freq, q, gainValue, lfoHz, lfoDepth) {
    const n = ctx.createBufferSource(); n.buffer = env.noiseCache[kind]; n.loop = true;
    const f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = gainValue;
    n.connect(f); f.connect(g); g.connect(outGain); n.start();
    voice.sources.push(n); voice.nodes.push(n, f, g);
    if (lfoHz) {
      const lo = ctx.createOscillator(); lo.type = 'sine'; lo.frequency.value = lfoHz;
      const lg = ctx.createGain(); lg.gain.value = lfoDepth;
      lo.connect(lg); lg.connect(g.gain); lo.start(); voice.sources.push(lo); voice.nodes.push(lo, lg);
    }
    return { n, f, g };
  }

  if (presetId === 'cluster') {
    osc(P.droneHz[0], P.droneGains[0], 'sine', { hz: 0.07, depth: P.droneGains[0] * 0.18 });
    osc(P.droneHz[1], P.droneGains[1], 'sine', { hz: 0.045, depth: P.droneGains[1] * 0.22 });
    osc(P.droneHz[2], P.droneGains[2], 'sine', { hz: 0.09, depth: P.droneGains[2] * 0.30 });
    loopNoise('brown', 'lowpass', P.airCutoffHz, 0.7, 0.15, 0.05, 0.06);
    voice.accentKind = 'glass';
  } else if (presetId === 'aurelion_silo') {
    osc(P.droneHz[0], P.droneGains[0], 'sine', { hz: 0.11, depth: P.droneGains[0] * 0.20 });
    osc(P.droneHz[1], P.droneGains[1], 'sine', { hz: 0.11, depth: P.droneGains[1] * 0.20 }).g.gain.value = P.droneGains[1];
    osc(P.droneHz[2], P.droneGains[2], 'sine', { hz: 0.08, depth: P.droneGains[2] * 0.4 });
    loopNoise('brown', 'lowpass', P.hvacCutoffHz, 0.8, 0.5, 0.11, 0.1);
    /* 천창 바람 — 느리게 스윕하는 밴드패스 */
    const wind = loopNoise('white', 'bandpass', P.windCenterHz, P.windQ, P.windGain, 0.07, P.windGain * 0.35);
    const wl = ctx.createOscillator(); wl.type = 'sine'; wl.frequency.value = 0.05;
    const wlg = ctx.createGain(); wlg.gain.value = (P.windBandHz[1] - P.windBandHz[0]) * 0.5;
    wl.connect(wlg); wlg.connect(wind.f.frequency); wl.start(); voice.sources.push(wl); voice.nodes.push(wl, wlg);
    voice.accentKind = 'hydraulic';
  } else if (presetId === 'selene_dock') {
    osc(P.droneHz[0], P.droneGains[0], 'sine', { hz: 0.06, depth: P.droneGains[0] * 0.18 });
    loopNoise('brown', 'lowpass', 220, 0.7, 0.09, 0.04, 0.02);
    loopNoise('white', 'bandpass', P.waterBandHz, 0.9, P.waterGain, 0.33, P.waterGain * 0.42);
    voice.accentKind = 'droplet';
  } else if (presetId === 'mech_boot') {
    /* mech_boot 은 지속 드론 없이 9.8s 사이클 예약만 사용 (scheduleBootCycle) */
    voice.accentKind = 'bell';
    voice.isBoot = true;
  }
  return voice;
}

const GLASS_ACCENT = { /* cluster: 유리 하모닉스 — playAccent('glass') 로 재생 */
  partials: PRESETS.cluster.glassHz
};

function playGlassAccent(ctx, dest, when, partialIndex, level, reverbSend) {
  const f = GLASS_ACCENT.partials[partialIndex % GLASS_ACCENT.partials.length];
  const nodes = [];
  for (let k = 0; k < 2; k++) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * (k === 0 ? 1 : 2.003);
    const g = ctx.createGain();
    const gl = level * (k === 0 ? 1 : 0.3);
    g.gain.setValueAtTime(0.0001, when); g.gain.linearRampToValueAtTime(gl, when + 0.16); g.gain.exponentialRampToValueAtTime(0.0001, when + 2.4);
    o.connect(g); g.connect(dest); o.start(when); o.stop(when + 2.5); nodes.push(o, g);
    if (reverbSend) { const rg = ctx.createGain(); rg.gain.value = 0.3; g.connect(rg); rg.connect(reverbSend); nodes.push(rg); }
  }
  return nodes;
}

/* ══════════════════════════════════════════════════════════════════════════
 * C. 라이브 공간 사운드 엔진
 * ══════════════════════════════════════════════════════════════════════════ */

export function createSpatialAudio(options = {}) {
  const opt = Object.assign({
    preset: 'cluster', volume: 0.7, muted: false, crossfadeSec: 1.2,
    masterCeiling: 0.9, tickMs: 140, onState: null
  }, options);

  const AC = (typeof window !== 'undefined') ? (window.AudioContext || window.webkitAudioContext) : null;
  let ctx = opt.context || null;
  let master = null, limiter = null, fxBus = null, analyser = null, reverb = null, reverbIn = null;
  let unlocked = false;
  let activePreset = null;
  let pendingPreset = PRESET_IDS.indexOf(opt.preset) >= 0 ? opt.preset : 'cluster';
  let muted = !!opt.muted;
  let volume = clamp(Number(opt.volume), 0, 1);
  let ticker = null;
  let accentSeq = 0;
  let graphBuilt = false;
  const voices = {};
  const stats = { nodesCreated: 0, triggers: { hydraulic: 0, droplet: 0, resonance: 0 }, crossfades: 0, accents: 0 };
  const graphHistory = {}; /* 프리셋별 생성된 그래프 시그니처 — 검증 로그용 */
  const env = { noiseCache: null };

  function emit() { if (typeof opt.onState === 'function') { try { opt.onState(getState()); } catch (e) { /* listener 오류는 엔진을 막지 않는다 */ } } }

  function ensureContext() {
    if (ctx) return ctx;
    if (!AC) return null;
    ctx = new AC({ latencyHint: 'interactive' });
    return ctx;
  }

  function buildMaster() {
    if (graphBuilt || !ctx) return;
    graphBuilt = true;
    master = ctx.createGain(); master.gain.value = muted ? 0 : volume;
    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10; limiter.knee.value = 14; limiter.ratio.value = 10;
    limiter.attack.value = 0.004; limiter.release.value = 0.24;
    analyser = ctx.createAnalyser(); analyser.fftSize = 1024; analyser.smoothingTimeConstant = 0.82;
    fxBus = ctx.createGain(); fxBus.gain.value = 1;
    master.connect(limiter); limiter.connect(analyser); analyser.connect(ctx.destination);
    fxBus.connect(master);
    env.noiseCache = { white: makeNoiseBuffer(ctx, 'white'), brown: makeNoiseBuffer(ctx, 'brown') };
  }

  function ensureReverb() {
    if (reverb || !ctx) return reverb;
    reverb = ctx.createConvolver(); reverb.buffer = makeImpulseResponse(ctx, 2.8, 3.2);
    reverbIn = ctx.createGain(); reverbIn.gain.value = 1;
    reverbIn.connect(reverb); reverb.connect(master);
    return reverbIn;
  }

  function retire(voice, afterSec) {
    if (!voice) return;
    const ms = Math.max(0, afterSec * 1000) + 60;
    setTimeout(function () {
      for (const s of voice.sources) { try { s.stop(); } catch (e) { /* already stopped */ } }
      for (const n of voice.nodes) { try { n.disconnect(); } catch (e) { /* ignore */ } }
      if (voice.gain) { try { voice.gain.disconnect(); } catch (e) { /* ignore */ } }
    }, ms);
  }

  function startTicker() {
    if (ticker || typeof setInterval !== 'function') return;
    ticker = setInterval(tick, opt.tickMs);
  }

  function tick() {
    if (!ctx || ctx.state !== 'running' || !activePreset) return;
    const v = voices[activePreset]; if (!v) return;
    const now = ctx.currentTime;
    /* ① 간헐적 액센트 (유리 하모닉스 · 유압 서보 · 물방울) */
    if (!v.isBoot && v.nextAccentAt != null && now >= v.nextAccentAt - 0.02) {
      const P = PRESETS[activePreset];
      const kind = P.accentKinds[0];
      const when = Math.max(now + 0.01, v.nextAccentAt);
      if (kind === 'glass') {
        playGlassAccent(ctx, v.gain, when, accentSeq++, 0.085, ensureReverb());
      } else {
        playAccent(ctx, v.gain, kind, when, { noiseCache: env.noiseCache, reverbSend: ensureReverb() });
      }
      stats.accents++;
      v.nextAccentAt += P.accentPeriodSec;
      if (v.nextAccentAt < now) v.nextAccentAt = now + P.accentPeriodSec;
    }
    /* 9.8s 부트 사이클 재예약 */
    if (v.isBoot && v.boot && now >= v.boot.nextCycleAt - 0.06) {
      const t0 = Math.max(now + 0.02, v.boot.nextCycleAt);
      const nodes = scheduleBootCycle(ctx, v.gain, t0, env.noiseCache);
      stats.accents++;
      v.boot.cycleStart = t0; v.boot.nextCycleAt = t0 + BOOT_SEQUENCE_SECONDS;
      v.boot.nodes = (v.boot.nodes || []).concat(nodes);
    }
  }

  async function unlock() {
    const c = ensureContext(); if (!c) return { unlocked: false, reason: 'no-audiocontext' };
    buildMaster();
    try {
      if (c.state !== 'running') await c.resume();
      /* iOS Safari: 무음 1샘플 버퍼로 오디오 세션을 깨운다 */
      const b = c.createBuffer(1, 1, c.sampleRate); const s = c.createBufferSource(); s.buffer = b;
      s.connect(c.destination); s.start(0);
      unlocked = c.state === 'running';
    } catch (e) { unlocked = false; }
    if (pendingPreset && !activePreset) { const p = pendingPreset; pendingPreset = null; setPreset(p, { fade: 0.05 }); }
    startTicker(); emit();
    return getState();
  }

  function setPreset(id, opts = {}) {
    if (PRESET_IDS.indexOf(id) < 0) throw new Error('unknown preset: ' + id);
    const c = ensureContext();
    if (!c) { pendingPreset = id; return getState(); }
    buildMaster();
    if (activePreset === id) { if (c.state === 'suspended') unlock(); return getState(); }
    const fade = opts.fade != null ? Math.max(0.01, opts.fade) : opt.crossfadeSec;
    const now = c.currentTime;

    /* 이전 보이스 크로스페이드 아웃 */
    const prev = activePreset ? voices[activePreset] : null;
    if (prev) {
      try {
        prev.gain.gain.cancelScheduledValues(now);
        prev.gain.gain.setValueAtTime(prev.gain.gain.value, now);
        prev.gain.gain.linearRampToValueAtTime(0.0001, now + fade);
      } catch (e) { /* ignore */ }
      retire(prev, fade);
      delete voices[activePreset];
    }
    /* 새 보이스 */
    const g = c.createGain(); g.gain.value = 0.0001; g.connect(master);
    const v = buildVoiceGraph(c, id, g, env);
    v.gain.gain.cancelScheduledValues(now);
    v.gain.gain.setValueAtTime(0.0001, now);
    v.gain.gain.linearRampToValueAtTime(1, now + fade);
    const P = PRESETS[id];
    if (v.isBoot) { v.boot = { cycleStart: now, nextCycleAt: now + 0.05, nodes: [] }; }
    else { v.nextAccentAt = now + P.accentFirstDelaySec; }
    voices[id] = v;
    stats.nodesCreated += v.nodes.length;
    graphHistory[id] = {
      preset: id,
      frequencies: v.frequencyLog.slice(),
      scheduledHz: (P.droneHz || []).concat(P.bellHz || P.glassHz || []),
      accentKinds: P.accentKinds.slice(), accentFirstDelaySec: P.accentFirstDelaySec, accentPeriodSec: P.accentPeriodSec,
      bootSyncSec: v.isBoot ? BOOT_SEQUENCE_SECONDS : null,
      sources: v.sources.length, nodes: v.nodes.length,
      masterChain: ['voiceGain', 'fxBus', 'masterGain', 'DynamicsCompressor(limiter)', 'Analyser', 'destination']
    };
    activePreset = id; stats.crossfades++;
    if (c.state === 'suspended') unlock();
    startTicker(); emit();
    return getState();
  }

  function trigger(kind, opts = {}) {
    if (TRIGGER_IDS.indexOf(kind) < 0) throw new Error('unknown trigger: ' + kind);
    const c = ensureContext(); if (!c) return false;
    buildMaster();
    const now = c.currentTime;
    const when = now + 0.01;
    playAccent(c, fxBus, kind, when, { noiseCache: env.noiseCache, reverbSend: ensureReverb(), pan: opts.pan || 0 });
    stats.triggers[kind]++; stats.nodesCreated += 4;
    emit();
    return true;
  }

  function setVolume(v) {
    volume = clamp(Number(v) || 0, 0, 1);
    if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.03);
    emit(); return volume;
  }
  function setMuted(b) {
    muted = !!b;
    if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.03);
    emit(); return muted;
  }
  function toggleMute() { return setMuted(!muted); }

  function getSpectrum() {
    if (!analyser) return new Uint8Array(0);
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(data);
    return data;
  }

  function getBootPhase() {
    if (activePreset !== 'mech_boot' || !ctx) return null;
    const v = voices.mech_boot; if (!v || !v.boot) return null;
    const p = ((ctx.currentTime - v.boot.cycleStart) % BOOT_SEQUENCE_SECONDS + BOOT_SEQUENCE_SECONDS) % BOOT_SEQUENCE_SECONDS;
    return +(p / BOOT_SEQUENCE_SECONDS).toFixed(3);
  }

  function getState() {
    return {
      version: AUDIO_KIT_VERSION,
      unlocked, contextState: ctx ? ctx.state : 'none', sampleRate: ctx ? ctx.sampleRate : 0,
      preset: activePreset, pendingPreset, volume: +volume.toFixed(3), muted,
      masterGain: +(muted ? 0 : volume).toFixed(3), crossfadeSec: opt.crossfadeSec,
      bootPhase: getBootPhase(),
      stats: { nodesCreated: stats.nodesCreated, crossfades: stats.crossfades, accents: stats.accents, triggers: Object.assign({}, stats.triggers) }
    };
  }

  function getGraphReport() {
    return {
      context: ctx ? { state: ctx.state, sampleRate: ctx.sampleRate } : null,
      master: master ? { gain: master.gain.value, limiter: { threshold: limiter.threshold.value, ratio: limiter.ratio.value }, analyser: { fftSize: analyser.fftSize } } : null,
      activePreset,
      voices: Object.keys(voices).map((id) => ({ id, frequencies: voices[id].frequencyLog.slice(), sources: voices[id].sources.length, nodes: voices[id].nodes.length })),
      presetGraphs: JSON.parse(JSON.stringify(graphHistory)),
      triggerKinds: TRIGGER_IDS.slice(), presetIds: PRESET_IDS.slice(), stats: getState().stats
    };
  }

  function installIOSUnlockGesture(targets, events) {
    if (typeof document === 'undefined') return { remove() {} };
    const list = targets || [document];
    const evs = events || ['pointerdown', 'touchstart', 'touchend', 'click', 'keydown'];
    let removed = false;
    const handler = function () { unlock().then(function (st) { if (st && st.unlocked) remove(); }); };
    function remove() { if (removed) return; removed = true; for (const t of list) for (const e of evs) t.removeEventListener(e, handler); }
    for (const t of list) for (const e of evs) t.addEventListener(e, handler, { passive: true });
    return { remove, unlockNow: unlock };
  }

  function suspend() { if (ctx && ctx.state === 'running') { try { ctx.suspend(); } catch (e) { /* ignore */ } } }
  async function dispose() {
    if (ticker) { clearInterval(ticker); ticker = null; }
    if (ctx) { try { await ctx.close(); } catch (e) { /* ignore */ } }
    ctx = null; graphBuilt = false; activePreset = null; unlocked = false;
    for (const id of Object.keys(voices)) delete voices[id];
  }

  if (ctx) { buildMaster(); if (pendingPreset) setPreset(pendingPreset, { fade: 0.05 }); }

  return {
    PRESETS, PRESET_IDS, TRIGGER_IDS, BOOT_SEQUENCE_SECONDS,
    unlock, setPreset, trigger, setVolume, setMuted, toggleMute,
    getState, getGraphReport, getSpectrum, getBootPhase, installIOSUnlockGesture,
    suspend, dispose, tick,
    get preset() { return activePreset; },
    get volume() { return volume; },
    get muted() { return muted; },
    get context() { return ctx; }
  };
}

/** 실제 WebAudio 그래프를 OfflineAudioContext 로 렌더 — 라이브와 같은 buildVoiceGraph/playAccent 경로. */
export async function renderPresetWithWebAudio(presetId, opts = {}) {
  if (!PRESETS[presetId]) throw new Error('unknown preset: ' + presetId);
  const OAC = (typeof window !== 'undefined') ? (window.OfflineAudioContext || window.webkitOfflineAudioContext) : (typeof OfflineAudioContext !== 'undefined' ? OfflineAudioContext : null);
  if (!OAC) throw new Error('OfflineAudioContext unavailable');
  const P = PRESETS[presetId];
  const sr = opts.sampleRate || 44100;
  const dur = opts.duration || P.offlineDurationSec;
  const ctx = new OAC(2, Math.ceil(dur * sr), sr);
  const env = { noiseCache: { white: makeNoiseBuffer(ctx, 'white'), brown: makeNoiseBuffer(ctx, 'brown') } };

  /* 라이브와 동일한 마스터 체인: voice → master(0.85) → limiter → destination */
  const master = ctx.createGain(); master.gain.value = opts.masterGain != null ? opts.masterGain : 0.85;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -10; limiter.knee.value = 14; limiter.ratio.value = 10; limiter.attack.value = 0.004; limiter.release.value = 0.24;
  master.connect(limiter); limiter.connect(ctx.destination);
  const reverb = ctx.createConvolver(); reverb.buffer = makeImpulseResponse(ctx, 2.8, 3.2);
  const reverbIn = ctx.createGain(); reverbIn.gain.value = 1; reverbIn.connect(reverb); reverb.connect(master);

  if (presetId === 'mech_boot') {
    const g = ctx.createGain(); g.gain.value = 1; g.connect(master);
    scheduleBootCycle(ctx, g, 0.02, env.noiseCache);
  } else {
    const g = ctx.createGain(); g.gain.value = 1; g.connect(master);
    buildVoiceGraph(ctx, presetId, g, env);
    const kind = P.accentKinds[0];
    let seq = 0;
    for (let t = P.accentFirstDelaySec; t < dur - 0.05; t += P.accentPeriodSec) {
      if (kind === 'glass') playGlassAccent(ctx, g, t, seq++, 0.085, reverbIn);
      else playAccent(ctx, g, kind, t, { noiseCache: env.noiseCache, reverbSend: reverbIn });
    }
  }
  const buf = await ctx.startRendering();
  const L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
  const mono = new Float32Array(L.length);
  for (let i = 0; i < L.length; i++) mono[i] = (L[i] + R[i]) * 0.5;
  const m = measureSignal(mono, sr, { windowStartSec: P.analysisWindowSec });
  let peakLR = 0, clipLR = 0;
  for (let i = 0; i < L.length; i++) {
    const a = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    if (a > peakLR) peakLR = a;
    if (a >= 1.0) clipLR++;
  }
  return {
    presetId, sampleRate: sr, duration: dur, peak: +peakLR.toFixed(4), clipping: clipLR,
    rms: m.rms, dominantHz: m.dominantHz, topPeaks: m.topPeaks, envelope: rmsEnvelope(mono, sr, 0.5)
  };
}

/** WebAudio 없이도 동작하는 계측 헬퍼 — 프리셋 하나를 합성+계측해 요약. */
export function verifyPresetOffline(presetId, opts = {}) {
  const r = renderPresetOffline(presetId, opts);
  const P = PRESETS[presetId];
  const m = measureSignal(r.mono, r.sampleRate, { windowStartSec: P.analysisWindowSec });
  const tol = P.expectedToleranceHz;
  const peakChecks = P.expectedPeaksHz.map((hz) => {
    const hit = m.topPeaks.find((p) => Math.abs(p.hz - hz) <= Math.max(tol, hz * 0.04));
    return { hz, found: !!hit, at: hit ? hit.hz : null };
  });
  return {
    presetId, peak: r.peak, rms: m.rms, clipping: m.clipping, dc: m.dc,
    dominantHz: m.dominantHz, topPeaks: m.topPeaks, bands: m.bands,
    peakChecks, expected: P.expectedPeaksHz.slice(),
    envelope: rmsEnvelope(r.mono, r.sampleRate, 0.5)
  };
}

export default { createSpatialAudio, renderPresetOffline, renderPresetWithWebAudio, measureSignal, verifyPresetOffline, PRESETS, PRESET_IDS, TRIGGER_IDS, TRIGGERS };
