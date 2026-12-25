// 오디오 — Web Audio 합성. 파일 0개, 첫 제스처에서만 깨어난다.
// 계약(SOUND_DESIGN §9.5): init / play(id) / setEnabled('sfx', bool).
let ctx = null;
let master = null;
let comp = null;
let enabled = true;
let noise = null;
let lastAt = {};

function makeNoise(ac, dur = 0.4) {
  const buf = ac.createBuffer(1, Math.floor(ac.sampleRate * dur), ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.9;
  comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.ratio.value = 2.5;
  comp.attack.value = 0.005;
  comp.release.value = 0.12;
  master.connect(comp).connect(ctx.destination);
  noise = makeNoise(ctx);
  return ctx;
}

export function setEnabled(v) {
  enabled = !!v;
  if (master && ctx) master.gain.setTargetAtTime(v ? 0.9 : 0, ctx.currentTime, 0.02);
}
export function isEnabled() { return enabled; }

function tone({ freq = 440, type = 'sine', dur = 0.12, gain = 0.12, at = 0, slide = 0, pan = 0 }) {
  const t0 = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  const p = ctx.createStereoPanner();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  p.pan.value = pan;
  osc.connect(g).connect(p).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noiseHit({ dur = 0.14, gain = 0.08, type = 'bandpass', freq = 1800, q = 0.8, at = 0, sweep = 0 }) {
  const t0 = ctx.currentTime + at;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t0);
  if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(120, freq + sweep), t0 + dur);
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t0);
  src.stop(t0 + dur + 0.02);
}

const SFX = {
  tap() { tone({ freq: 980, type: 'triangle', dur: 0.045, gain: 0.05 }); },
  coin() {
    noiseHit({ dur: 0.05, gain: 0.05, freq: 4200, q: 1.4 });
    tone({ freq: 2460, type: 'triangle', dur: 0.09, gain: 0.07 });
    tone({ freq: 3320, type: 'triangle', dur: 0.13, gain: 0.05, at: 0.02 });
    tone({ freq: 1850, type: 'triangle', dur: 0.18, gain: 0.04, at: 0.05 });
  },
  paper() {
    noiseHit({ dur: 0.18, gain: 0.07, freq: 2600, sweep: -1900, q: 0.6 });
    noiseHit({ dur: 0.08, gain: 0.04, freq: 1200, at: 0.09, q: 0.5 });
  },
  seal() {
    tone({ freq: 120, type: 'sine', dur: 0.16, gain: 0.16, slide: -60 });
    noiseHit({ dur: 0.06, gain: 0.09, freq: 900, q: 0.4 });
  },
  rumor() {
    noiseHit({ dur: 0.22, gain: 0.05, freq: 3200, sweep: -2600, q: 0.7 });
    tone({ freq: 1560, type: 'sine', dur: 0.35, gain: 0.035, at: 0.04 });
    tone({ freq: 2340, type: 'sine', dur: 0.45, gain: 0.02, at: 0.08 });
  },
  depart() {
    noiseHit({ dur: 0.4, gain: 0.05, freq: 420, sweep: 180, type: 'lowpass', q: 0.3 });
    tone({ freq: 92, type: 'sine', dur: 0.22, gain: 0.1, at: 0.02 });
  },
  arrive() {
    tone({ freq: 660, type: 'sine', dur: 0.5, gain: 0.05 });
    tone({ freq: 990, type: 'sine', dur: 0.6, gain: 0.035, at: 0.06 });
    noiseHit({ dur: 0.3, gain: 0.03, freq: 300, type: 'lowpass' });
  },
  greed() {
    SFX.seal();
    tone({ freq: 196, type: 'triangle', dur: 0.5, gain: 0.05, at: 0.08, slide: -60 });
  },
  turn() {
    noiseHit({ dur: 0.16, gain: 0.045, freq: 2200, sweep: -1400 });
    tone({ freq: 520, type: 'sine', dur: 0.4, gain: 0.03, at: 0.05 });
  },
  ending() {
    [110, 164.8, 196, 261.6].forEach((f, i) => tone({ freq: f, type: 'sine', dur: 2.2, gain: 0.05, at: i * 0.12 }));
  },
  /* ── 심연 던전 — 다크 판타지 타격음·스킬음·전설 드롭 차임 (합성, 음원 0개) ── */
  hit() {
    noiseHit({ dur: 0.08, gain: 0.1, freq: 540, sweep: -380, q: 0.6 });
    tone({ freq: 130, type: 'triangle', dur: 0.08, gain: 0.1, slide: -50 });
  },
  crit() {
    noiseHit({ dur: 0.1, gain: 0.13, freq: 1400, sweep: -1100, q: 0.8 });
    tone({ freq: 220, type: 'square', dur: 0.1, gain: 0.07, slide: -90 });
    tone({ freq: 880, type: 'triangle', dur: 0.14, gain: 0.06, at: 0.01 });
  },
  hurt() {
    noiseHit({ dur: 0.12, gain: 0.1, freq: 300, sweep: -180, type: 'lowpass', q: 0.4 });
    tone({ freq: 92, type: 'sawtooth', dur: 0.14, gain: 0.07, slide: -36 });
  },
  whirl() {
    noiseHit({ dur: 0.42, gain: 0.08, freq: 620, sweep: 1500, type: 'bandpass', q: 1.2 });
    [180, 240, 300, 360].forEach((f, i) => tone({ freq: f, type: 'sawtooth', dur: 0.16, gain: 0.045, at: i * 0.09, slide: 120 }));
  },
  smash() {
    noiseHit({ dur: 0.35, gain: 0.13, freq: 240, sweep: -160, type: 'lowpass', q: 0.5 });
    tone({ freq: 70, type: 'sine', dur: 0.32, gain: 0.15, slide: -30 });
    noiseHit({ dur: 0.2, gain: 0.07, freq: 2400, sweep: -1800, at: 0.03 });
  },
  charge() {
    noiseHit({ dur: 0.26, gain: 0.08, freq: 420, sweep: 900, type: 'bandpass', q: 1 });
    tone({ freq: 150, type: 'triangle', dur: 0.22, gain: 0.08, slide: 130 });
  },
  roar() {
    tone({ freq: 84, type: 'sawtooth', dur: 0.55, gain: 0.13, slide: -30 });
    tone({ freq: 126, type: 'sawtooth', dur: 0.5, gain: 0.08, at: 0.04, slide: -36 });
    noiseHit({ dur: 0.5, gain: 0.05, freq: 360, sweep: -200, type: 'lowpass', q: 0.4 });
  },
  potion() {
    tone({ freq: 520, type: 'sine', dur: 0.16, gain: 0.06, slide: 260 });
    tone({ freq: 780, type: 'sine', dur: 0.22, gain: 0.045, at: 0.06 });
  },
  die() {
    noiseHit({ dur: 0.22, gain: 0.07, freq: 900, sweep: -650, q: 0.7 });
    [260, 200, 150, 110].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.16, gain: 0.05, at: i * 0.07 }));
  },
  die_elite() {
    SFX.die();
    tone({ freq: 98, type: 'sawtooth', dur: 0.4, gain: 0.08, slide: -40, at: 0.05 });
  },
  boss_die() {
    tone({ freq: 62, type: 'sawtooth', dur: 1.1, gain: 0.16, slide: -30 });
    noiseHit({ dur: 0.9, gain: 0.09, freq: 300, sweep: -220, type: 'lowpass', q: 0.4 });
    [196, 246.9, 293.7, 392].forEach((f, i) => tone({ freq: f, type: 'sine', dur: 0.9, gain: 0.05, at: 0.25 + i * 0.1 }));
  },
  rare() {
    [660, 880, 1320].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.3, gain: 0.06, at: i * 0.07 }));
    noiseHit({ dur: 0.12, gain: 0.04, freq: 5200, q: 1.6 });
  },
  legendary() {
    // 전설 드롭 차임 — 심연의 종소리 + 높은 하모니
    [392, 523.3, 659.3, 784, 1046.5, 1318.5].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 1.3, gain: 0.055, at: i * 0.085 }));
    [98, 147].forEach((f) => tone({ freq: f, type: 'sine', dur: 1.8, gain: 0.09 }));
    noiseHit({ dur: 0.5, gain: 0.035, freq: 6200, sweep: -3200, q: 1.2 });
  },
  portal() {
    noiseHit({ dur: 0.6, gain: 0.06, freq: 500, sweep: 1900, type: 'bandpass', q: 1.1 });
    [147, 196, 246.9].forEach((f, i) => tone({ freq: f, type: 'sine', dur: 0.9, gain: 0.055, at: i * 0.08 }));
  },
  descend() {
    tone({ freq: 110, type: 'sine', dur: 0.5, gain: 0.1, slide: -40 });
    noiseHit({ dur: 0.5, gain: 0.06, freq: 700, sweep: -450, q: 0.5 });
  },
  victory() {
    [261.6, 329.6, 392, 523.3, 659.3].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 1.5, gain: 0.06, at: i * 0.13 }));
    tone({ freq: 98, type: 'sine', dur: 1.6, gain: 0.1 });
  },
  defeat() {
    [196, 164.8, 130.8, 98].forEach((f, i) => tone({ freq: f, type: 'sine', dur: 1.1, gain: 0.07, at: i * 0.18 }));
  },
  boss_roar() {
    tone({ freq: 58, type: 'sawtooth', dur: 0.8, gain: 0.14, slide: -18 });
    noiseHit({ dur: 0.7, gain: 0.07, freq: 280, sweep: -160, type: 'lowpass', q: 0.5 });
  },
};

export function play(id) {
  if (!enabled) return;
  if (!ctx) initAudio();
  if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  const fn = SFX[id];
  if (!fn) return;
  const now = performance.now();
  if (lastAt[id] && now - lastAt[id] < 40) return;
  lastAt[id] = now;
  try { fn(); } catch { /* 사운드 때문에 게임이 멈추면 P0 */ }
}

export function suspend() { if (ctx && master) master.gain.setTargetAtTime(0, ctx.currentTime, 0.05); }
export function resume() { if (ctx && master) master.gain.setTargetAtTime(enabled ? 0.9 : 0, ctx.currentTime, 0.03); }
