// trailer_v93.js — 《다크 솔트: 꺼져가는 등불의 순례》 28초 5컷 21:9 시네마틱 오프닝 트레일러
// ─────────────────────────────────────────────────────────────────────────────
// 기존 36초 mp4 트레일러를 charselect.css 수정 없이 전면 교체한다.
// · charselect.js 는 #trailerModal.hidden / ds:trailerSeen:v1 / #csTrailerBtn 계약과 배경 액션 가드만 소유한다.
// · 이 모듈은 같은 DOM id(#trailerModal·#trailerVideo·#trailerSkip·#trailerSound·#trailerTimer)를 유지한 채
//   컷 연출 · 21:9 레터박스 · WebAudio · 건너뛰기/종료 이벤트(ds:trailer-end) · 모달 계약(배경 inert+aria-hidden,
//   포커스 이동/Tab 트랩/복원)을 담당한다.
// · 모달이 열려 있는 동안 배경(body 자식들 — #charSelect·#app·#dungeon 등)은 inert + aria-hidden 이며
//   열기 직전 상태를 보존했다가 닫힘에서 그대로 복원한다(DOT #8034803460 · #702 공통 계약).
// · 유저 제스처 전 WebAudio 는 suspended 상태로 두고 차단돼도 에러 없이 조용히 넘어간다.
// · prefers-reduced-motion: 모션·파티클·효과음 없이 정적 2컷(키아트→타이틀, 총 6초)으로 존중하고
//   소리 버튼은 disabled + 저모션 무음 안내로 둔다.

const TRAILER_KEY = 'ds:trailerSeen:v1';
const TOTAL_MS = 28000;
const REDUCED_TOTAL_MS = 6000;
const REDUCED_CUT2_END = 2600;

const CUT_STARTS = [0, 6000, 13000, 20000, 25000];
const CUT_ENDS = [6000, 13000, 20000, 25000, 28000];
const SIL_STARTS = [13000, 15334, 17667];
const SIL_ENDS = [15334, 17667, 20000];

// 성벽 등불 3개 — 이미지 좌표(1344×756 기준 실측) + 꺼지는 시각(ms, 차례로)
const LAMPS = [
  { x: 0.3376, y: 0.4893, out: 2050 },
  { x: 0.5004, y: 0.4877, out: 3420 },
  { x: 0.6619, y: 0.4882, out: 4760 },
];

// 자막 — 콘티 문구 그대로
const SUBS = [
  { text: '왕이 흔적도 없이 사라진 밤,', in: 1350, out: 5450 },
  { text: '영지의 등불이 하나씩 꺼져 갔다.', in: 6900, out: 12350 },
  { text: '소문은 역병이라 했고, 귀족은 반란이라 했다.', in: 13650, out: 19450 },
  { text: '진실은, 아직 꺼지지 않은 마지막 불빛 너머에 있다.', in: 20450, out: 24350 },
];
const REDUCED_SUB = { text: SUBS[1].text, in: 350, out: 2350 };

const ASSET_WALL = './assets/trailer/trailer-cut1-wall-v93.webp';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
// 오디오 노이즈용 고정 시드 LCG — 게임 상태와 무관한 연출 난수(결정론 규율 준수)
let noiseSeed = 0x9e3779b9;
const noiseRand = () => { noiseSeed = (Math.imul(noiseSeed, 1664525) + 1013904223) >>> 0; return noiseSeed / 4294967296; };
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (a, b, x) => { if (a === b) return x >= b ? 1 : 0; const p = clamp01((x - a) / (b - a)); return p * p * (3 - 2 * p); };
const easeOut = (p) => 1 - Math.pow(1 - clamp01(p), 3);

let els = null;
let opts = {};
let open = false;
let startedAt = 0;
let pausedT = null;
let stillMode = false;
let rafId = 0;
let lastT = 0;
let totalMs = TOTAL_MS;
let reduced = false;
let curSub = '';
let lastReason = '';
let evLog = [];
let wallImg = null;
let wallReady = false;
let touchStart = { x: 0, y: 0, moved: false };
let lastTouchAt = -1e9;
let inited = false;
let savedBackground = null;   // 모달 열기 전 배경(body 자식)의 inert/aria-hidden 스냅샷 — 닫힘에서 복원
let prevFocus = null;         // 모달 열기 직전 포커스 — 닫힘에서 복원

function $(id) { return document.getElementById(id); }
function prefersReducedMotion() {
  try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
}
function getSeen() { try { return localStorage.getItem(TRAILER_KEY) === '1'; } catch (e) { return false; } }
function markSeen() { try { localStorage.setItem(TRAILER_KEY, '1'); } catch (e) { /* noop */ } }

function activeCut(t) {
  if (reduced) return t < REDUCED_CUT2_END ? 2 : 5;
  for (let i = CUT_STARTS.length - 1; i >= 0; i--) if (t >= CUT_STARTS[i]) return i + 1;
  return 1;
}

/* ── WebAudio — 유저 제스처 후 안전 재생(차단 시 무에러) ───────────────────── */
const audio = {
  ctx: null,
  master: null,
  voices: [],
  muted: false,
  armed: false,
  ensure() {
    if (this.ctx) return this.ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      const ctx = new AC();
      const master = ctx.createGain();
      master.gain.value = 0.6;
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
      ctx.onstatechange = () => {
        try {
          if (ctx.state === 'running' && open && !reduced && !this.armed) this.arm(getTimelineMs());
        } catch (e) { /* noop */ }
        updateSoundLabel();
      };
    } catch (e) { this.ctx = null; this.master = null; }
    return this.ctx;
  },
  running() { return !!(this.ctx && this.ctx.state === 'running'); },
  tryResume() {
    const ctx = this.ensure();
    if (!ctx) return null;
    try { return ctx.resume(); } catch (e) { return null; }
  },
  setMuted(m) {
    this.muted = !!m;
    if (this.master && this.ctx) {
      try { this.master.gain.setTargetAtTime(this.muted ? 0 : 0.6, this.ctx.currentTime, 0.03); } catch (e) { this.master.gain.value = this.muted ? 0 : 0.6; }
    }
  },
  stopVoices() {
    for (const v of this.voices) {
      try { if (v.stop) v.stop(); } catch (e) { /* noop */ }
      try { v.disconnect(); } catch (e) { /* noop */ }
    }
    this.voices = [];
    this.armed = false;
  },
  stop() { this.stopVoices(); },
  arm(fromMs) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || reduced) return;
    this.stopVoices();
    this.armed = true;
    const now = ctx.currentTime;
    const T = (ms) => now + Math.max(0, ms - fromMs) / 1000;
    const keep = (n) => { this.voices.push(n); return n; };
    const total = totalMs;
    try {
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setValueAtTime(this.muted ? 0 : 0.6, now);
      if (T(total - 1300) > now) {
        this.master.gain.setValueAtTime(this.muted ? 0 : 0.6, T(total - 1300));
        this.master.gain.linearRampToValueAtTime(0.0001, T(total));
      }
    } catch (e) { /* noop */ }

    // 1) 바람 — 필터된 노이즈 + 완만한 돌풍 LFO (전 컷 지속)
    try {
      const len = Math.floor(ctx.sampleRate * 2.5);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { const w = noiseRand() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 0.55;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.24, Math.max(now + 1.4, T(1400)));
      if (T(total - 1500) > now) {
        g.gain.setValueAtTime(0.24, T(total - 1500));
        g.gain.linearRampToValueAtTime(0.0001, T(total - 150));
      }
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.11;
      const lg = ctx.createGain(); lg.gain.value = 0.07;
      lfo.connect(lg); lg.connect(g.gain); lfo.start(now);
      src.connect(bp); bp.connect(g); g.connect(this.master); src.start(now);
      keep(src); keep(lfo);
    } catch (e) { /* noop */ }

    // 2) 낮은 현악 드론 — 6초대~25초, 2·3막에서 점층
    if (fromMs < 25200) {
      try {
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 230; lp.Q.value = 0.8;
        const dg = ctx.createGain();
        dg.gain.setValueAtTime(0.0001, now);
        const tPeak = Math.max(now + 0.5, T(7800));
        dg.gain.linearRampToValueAtTime(0.10, tPeak);
        dg.gain.setValueAtTime(0.10, Math.max(tPeak, T(18800)));
        dg.gain.linearRampToValueAtTime(0.0001, Math.max(tPeak, T(24800)));
        const startAt = Math.max(now, T(5600));
        for (const f of [55, 55.6, 82.4, 110.3]) {
          const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
          o.connect(lp); o.start(startAt); keep(o);
        }
        lp.connect(dg); dg.connect(this.master);
      } catch (e) { /* noop */ }
    }

    // 3) 컷 1 — 낮은 종소리 2회
    const bell = (ms, gain) => {
      if (ms < fromMs - 80) return;
      try {
        const t0 = T(ms);
        const out = ctx.createGain();
        out.gain.setValueAtTime(0.0001, t0);
        out.gain.exponentialRampToValueAtTime(gain, t0 + 0.025);
        out.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.8);
        for (const [mul, amp] of [[1, 1], [2.02, 0.42], [2.7, 0.26], [4.1, 0.14]]) {
          const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 98 * mul;
          const g2 = ctx.createGain(); g2.gain.value = amp;
          o.connect(g2); g2.connect(out); o.start(t0); o.stop(t0 + 2.9); keep(o);
        }
        out.connect(this.master);
      } catch (e) { /* noop */ }
    };
    if (fromMs < 6000) { bell(480, 0.24); bell(2940, 0.17); }

    // 4) 컷 3 — 점층 북소리(3박 → 2초 롤)
    const drum = (ms, gain, pitch) => {
      if (ms < fromMs - 30) return;
      try {
        const t0 = T(ms);
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(pitch || 96, t0);
        o.frequency.exponentialRampToValueAtTime(38, t0 + 0.22);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);
        o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + 0.5); keep(o);
      } catch (e) { /* noop */ }
    };
    if (fromMs < 20000) {
      drum(13150, 0.24, 96); drum(15050, 0.28, 96); drum(16950, 0.32, 92);
      [18250, 18550, 18820, 19050, 19240, 19400, 19530, 19640, 19730, 19810, 19880, 19940]
        .forEach((ms, i) => drum(ms, 0.15 + i * 0.018, 104 - i * 2));
    }

    // 5) 컷 4 — 짧은 쇠칼 울림(shing) 1회 + 불씨
    if (fromMs < 22100) {
      try {
        const t0 = T(21550);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.14, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.35);
        g.connect(this.master);
        [2140, 3210, 4380, 5870].forEach((f, i) => {
          const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
          const pg = ctx.createGain(); pg.gain.value = [1, 0.55, 0.35, 0.22][i];
          o.connect(pg); pg.connect(g); o.start(t0); o.stop(t0 + 1.4); keep(o);
        });
        const nLen = Math.floor(ctx.sampleRate * 0.18);
        const nb = ctx.createBuffer(1, nLen, ctx.sampleRate);
        const nd = nb.getChannelData(0);
        for (let i = 0; i < nLen; i++) nd[i] = (noiseRand() * 2 - 1) * Math.pow(1 - i / nLen, 3);
        const ns = ctx.createBufferSource(); ns.buffer = nb;
        const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2400;
        const ng = ctx.createGain(); ng.gain.value = 0.09;
        ns.connect(hp); hp.connect(ng); ng.connect(this.master); ns.start(t0); keep(ns);
      } catch (e) { /* noop */ }
    }

    // 6) 컷 5 — 타이틀 저음 붐
    if (fromMs < 26500) {
      try {
        const t0 = T(25100);
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(64, t0); o.frequency.exponentialRampToValueAtTime(34, t0 + 1.8);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.32, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.4);
        o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + 2.5); keep(o);
      } catch (e) { /* noop */ }
    }
  },
};

/* ── 파티클(씨드 고정 — 시크/리플레이에도 동일) ───────────────────────────── */
function makeParticles(n, seed) {
  const out = [];
  let s = seed >>> 0;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < n; i++) out.push({ x: rnd(), sp: 0.25 + rnd() * 0.75, off: rnd(), sz: 0.6 + rnd() * 1.8, ph: rnd() * Math.PI * 2, sw: 0.015 + rnd() * 0.05, a: 0.35 + rnd() * 0.6 });
  return out;
}
const FX_P = {
  cut2: makeParticles(46, 11),
  cut3: makeParticles(26, 23),
  cut4: makeParticles(30, 37),
  cut5: makeParticles(18, 53),
};

/* ── 캔버스 유틸 ─────────────────────────────────────────────────────────── */
function fitCanvas(cv) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, cv.clientWidth || 1);
  const h = Math.max(1, cv.clientHeight || 1);
  const W = Math.round(w * dpr), H = Math.round(h * dpr);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  return { w, h, dpr };
}
function drawCover(ctx, img, cw, ch, posY) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (!iw || !ih) return null;
  const s = Math.max(cw / iw, ch / ih);
  const dw = iw * s, dh = ih * s;
  const dx = (cw - dw) / 2;
  const dy = (ch - dh) * (posY == null ? 0.5 : posY);
  ctx.drawImage(img, dx, dy, dw, dh);
  return { dx, dy, dw, dh };
}

/* ── 컷 1 렌더 — 암전 → 성벽 → 등불 3개가 차례로 꺼짐 ─────────────────────── */
function renderCut1(t) {
  const cv = els.canvas1;
  if (!cv) return;
  const { w, h, dpr } = fitCanvas(cv);
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);

  const reveal = smooth(140, 1450, t);
  let rect = null;
  if (wallReady && wallImg) {
    ctx.save();
    ctx.globalAlpha = reveal * 0.96;
    rect = drawCover(ctx, wallImg, w, h, 0.5);
    ctx.restore();
  }
  if (!rect) {
    // 대체: 이미지 지연/실패 시에도 검은 배경 + 등불 위치는 유지
    rect = null;
  }
  for (let i = 0; i < LAMPS.length; i++) {
    const lamp = LAMPS[i];
    const px = rect ? rect.dx + lamp.x * rect.dw : lamp.x * w;
    const py = rect ? rect.dy + lamp.y * rect.dh : lamp.y * h;
    const alive = 1 - smooth(lamp.out - 300, lamp.out + 320, t);
    const flick = 0.84 + 0.10 * Math.sin(t * 0.009 + i * 2.3) + 0.06 * Math.sin(t * 0.027 + i * 1.1);
    const a = clamp01(alive * reveal * flick);

    // 원본 이미지에 박힌 불꽃을 꺼질 때 어둠으로 덮는다
    if (alive < 0.999) {
      const mr = Math.max(6, h * 0.017);
      const mg = ctx.createRadialGradient(px, py, 0, px, py, mr);
      mg.addColorStop(0, `rgba(0,0,0,${((1 - alive) * 0.98).toFixed(3)})`);
      mg.addColorStop(0.62, `rgba(0,0,0,${((1 - alive) * 0.86).toFixed(3)})`);
      mg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = mg;
      ctx.beginPath(); ctx.arc(px, py, mr, 0, Math.PI * 2); ctx.fill();
    }
    if (a > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const haloR = h * 0.21;
      let g = ctx.createRadialGradient(px, py, 0, px, py, haloR);
      g.addColorStop(0, `rgba(255,172,74,${(0.50 * a).toFixed(3)})`);
      g.addColorStop(0.35, `rgba(255,140,48,${(0.20 * a).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255,120,20,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, haloR, 0, Math.PI * 2); ctx.fill();
      const coreR = h * 0.022;
      g = ctx.createRadialGradient(px, py, 0, px, py, coreR);
      g.addColorStop(0, `rgba(255,236,190,${(0.95 * a).toFixed(3)})`);
      g.addColorStop(0.5, `rgba(255,180,84,${(0.58 * a).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255,140,40,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, coreR, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    // 꺼진 뒤 잠깐 피어오르는 연기
    const dt = t - (lamp.out + 120);
    if (dt > 0 && dt < 1350) {
      const sp = dt / 1350;
      ctx.save();
      for (let k = 0; k < 4; k++) {
        const rr = h * (0.012 + 0.032 * sp) * (1 + k * 0.35);
        const sx = px + Math.sin(dt * 0.004 + k * 1.9 + i) * h * 0.015 * sp;
        const sy = py - dt * 0.028 * (1 + k * 0.22);
        const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, rr);
        sg.addColorStop(0, `rgba(182,177,168,${(0.16 * (1 - sp)).toFixed(3)})`);
        sg.addColorStop(1, 'rgba(182,177,168,0)');
        ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sx, sy, rr, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }
}

/* 불씨 스프라이트 1회 캐시 — 프레임마다 radial gradient 를 새로 만들지 않는다 */
let emberSprite = null;
function getEmberSprite() {
  if (emberSprite) return emberSprite;
  try {
    const s = document.createElement('canvas');
    s.width = s.height = 32;
    const c = s.getContext('2d');
    if (!c) return null;
    const g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,234,182,1)');
    g.addColorStop(0.35, 'rgba(255,178,92,0.62)');
    g.addColorStop(1, 'rgba(255,140,40,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 32, 32);
    emberSprite = s;
  } catch (e) { emberSprite = null; }
  return emberSprite;
}

/* ── 전 컷 파티클 FX ───────────────────────────────────────────────────────── */
function renderFx(t) {
  const cv = els.fx;
  if (!cv) return;
  const { w, h, dpr } = fitCanvas(cv);
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (reduced) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const spr = getEmberSprite();

  if (t >= 6000 && t < 13000) {
    // 컷 2 — 황금 불씨 상승
    const dur = (t - 6000) / 1000;
    for (const p of FX_P.cut2) {
      const q = (dur * 0.11 * p.sp + p.off) % 1;
      const y = 0.98 - q * 0.92;
      const x = p.x + Math.sin(dur * p.sp * 1.3 + p.ph) * p.sw;
      const al = Math.sin(Math.PI * q) * p.a * 0.9;
      if (al < 0.02) continue;
      const r = Math.max(0.7, p.sz * (h / 620) * (0.7 + 0.55 * q));
      const R = r * 3.2;
      if (spr) {
        ctx.globalAlpha = al;
        ctx.drawImage(spr, x * w - R, y * h - R, R * 2, R * 2);
      } else {
        ctx.fillStyle = `rgba(255,226,164,${al.toFixed(3)})`;
        ctx.beginPath(); ctx.arc(x * w, y * h, r, 0, Math.PI * 2); ctx.fill();
      }
    }
  } else if (t >= 13000 && t < 20000) {
    // 컷 3 — 장면별 색온도의 재·안개 입자
    const dur = (t - 13000) / 1000;
    const shot = t < SIL_STARTS[1] ? 0 : t < SIL_STARTS[2] ? 1 : 2;
    const col = shot === 0 ? [214, 196, 170] : shot === 1 ? [176, 200, 226] : [242, 154, 112];
    for (const p of FX_P.cut3) {
      const q = (dur * 0.055 * p.sp + p.off) % 1;
      const y = 0.02 + q * 0.96;
      const x = p.x + Math.sin(dur * 0.7 + p.ph) * p.sw * 1.4;
      const al = Math.sin(Math.PI * q) * p.a * 0.55;
      if (al < 0.02) continue;
      const r = Math.max(0.6, p.sz * (h / 700));
      ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${al.toFixed(3)})`;
      ctx.beginPath(); ctx.arc(x * w, y * h, r, 0, Math.PI * 2); ctx.fill();
    }
  } else if (t >= 20000 && t < 25000) {
    // 컷 4 — 등불 불씨 주변 상승 스파크
    const dur = (t - 20000) / 1000;
    for (const p of FX_P.cut4) {
      const q = (dur * 0.33 * p.sp + p.off) % 1;
      const y = 0.82 - q * 0.52;
      const x = 0.4985 + (p.x - 0.5) * 0.18 + Math.sin(dur * 2.1 + p.ph) * 0.012;
      const al = (1 - q) * p.a * 0.85;
      if (al < 0.03) continue;
      const r = Math.max(0.6, p.sz * (h / 760));
      const R = r * 3;
      if (spr) {
        ctx.globalAlpha = al;
        ctx.drawImage(spr, x * w - R, y * h - R, R * 2, R * 2);
      } else {
        ctx.fillStyle = `rgba(255,232,176,${al.toFixed(3)})`;
        ctx.beginPath(); ctx.arc(x * w, y * h, r, 0, Math.PI * 2); ctx.fill();
      }
    }
  } else if (t >= 25000) {
    // 컷 5 — 타이틀 주변 옅은 금빛 먼지
    const dur = (t - 25000) / 1000;
    for (const p of FX_P.cut5) {
      const q = (dur * 0.05 * p.sp + p.off) % 1;
      const y = 1.02 - q * 0.96;
      const x = p.x + Math.sin(dur * 0.8 + p.ph) * p.sw;
      const al = Math.sin(Math.PI * q) * p.a * 0.5;
      if (al < 0.02) continue;
      const R = Math.max(0.6, p.sz * (h / 700)) * 2.4;
      if (spr) {
        ctx.globalAlpha = al;
        ctx.drawImage(spr, x * w - R, y * h - R, R * 2, R * 2);
      } else {
        ctx.fillStyle = `rgba(255,204,132,${al.toFixed(3)})`;
        ctx.beginPath(); ctx.arc(x * w, y * h, R, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

/* ── 렌더 ──────────────────────────────────────────────────────────────────── */
function setCutOpacity(el, op) {
  if (!el) return;
  if (op > 0.001) {
    el.classList.add('is-on');
    el.style.opacity = op >= 0.999 ? '1' : op.toFixed(3);
  } else {
    el.classList.remove('is-on');
    el.style.opacity = '0';
  }
}

function renderSubtitle(t, text, inMs, outMs, strongIn) {
  if (!els.sub) return;
  const inDur = strongIn ? 550 : 450;
  const op = smooth(inMs, inMs + inDur, t) * (1 - smooth(outMs - inDur, outMs, t));
  if (curSub !== text) { els.sub.textContent = text; curSub = text; }
  els.sub.style.opacity = op.toFixed(3);
  if (!reduced) els.sub.style.setProperty('--tr-rise', ((1 - smooth(inMs, inMs + 500, t)) * 6).toFixed(1) + 'px');
  else els.sub.style.setProperty('--tr-rise', '0px');
}

function renderReduced(t) {
  // 정적 2컷 — 컷 2 키아트 → 컷 5 타이틀 (모션·파티클·플리커 없음)
  const c2 = smooth(0, 350, t) * (1 - smooth(REDUCED_CUT2_END, REDUCED_CUT2_END + 420, t));
  const c5 = t >= REDUCED_CUT2_END ? 1 : 0;
  setCutOpacity(els.cutEl[1], 0); setCutOpacity(els.cutEl[2], c2);
  setCutOpacity(els.cutEl[3], 0); setCutOpacity(els.cutEl[4], 0);
  setCutOpacity(els.cutEl[5], c5);
  if (els.cut2Ken) els.cut2Ken.style.transform = 'none';
  if (els.mistA) els.mistA.style.opacity = '0';
  if (els.mistB) els.mistB.style.opacity = '0';
  if (els.canvas1) { const c = els.canvas1.getContext('2d'); if (c) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, els.canvas1.width, els.canvas1.height); } }
  if (els.fx) { const c = els.fx.getContext('2d'); if (c) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, els.fx.width, els.fx.height); } }

  const tp = smooth(REDUCED_CUT2_END + 100, REDUCED_CUT2_END + 800, t);
  if (els.title) { els.title.style.opacity = tp.toFixed(3); els.title.style.transform = 'none'; els.title.style.filter = 'none'; }
  if (els.rule) { els.rule.style.opacity = (tp * 0.95).toFixed(3); els.rule.style.transform = 'none'; }
  if (els.titleSub) { els.titleSub.style.opacity = tp.toFixed(3); els.titleSub.style.transform = 'none'; }
  if (els.c5Bg) els.c5Bg.style.opacity = '0.9';
  if (els.cut4Ken) els.cut4Ken.style.transform = 'none';
  if (els.glint) els.glint.style.opacity = '0';

  const subOn = t >= REDUCED_SUB.in && t <= REDUCED_SUB.out;
  if (subOn) renderSubtitle(t, REDUCED_SUB.text, REDUCED_SUB.in, REDUCED_SUB.out, true);
  else { if (els.sub) els.sub.style.opacity = '0'; }

  els.modal.style.opacity = t >= totalMs - 300 ? Math.max(0, (totalMs - t) / 300).toFixed(3) : '1';
}

function render(t) {
  lastT = t;
  if (reduced) renderReduced(t);
  else renderNormal(t);

  // 타이머·진행 바
  if (els.timer) {
    const cur = Math.floor(t / 1000), tot = Math.floor(totalMs / 1000);
    const txt = `0:${String(cur).padStart(2, '0')} / 0:${String(tot).padStart(2, '0')}`;
    if (els.timer.textContent !== txt) els.timer.textContent = txt;
  }
  if (els.bar) els.bar.style.width = (clamp01(t / totalMs) * 100).toFixed(2) + '%';
}

function renderNormal(t) {
  // 컷 크로스페이드(약 350ms)
  const F = 340;
  const c1 = 1 - smooth(6000 - F, 6000, t);
  const c2 = smooth(6000 - F, 6000, t) * (1 - smooth(13000 - F, 13000, t));
  const c3 = smooth(13000 - F, 13000, t) * (1 - smooth(20000 - F, 20000, t));
  const c4 = smooth(20000 - F, 20000, t) * (1 - smooth(25000 - F, 25000, t));
  const c5 = smooth(25000 - F, 25000, t);
  setCutOpacity(els.cutEl[1], c1);
  setCutOpacity(els.cutEl[2], c2);
  setCutOpacity(els.cutEl[3], c3);
  setCutOpacity(els.cutEl[4], c4);
  setCutOpacity(els.cutEl[5], c5);

  // 컷 1
  if (t < 6200) renderCut1(t);

  // 컷 2 — 서서히 줌인(1.055 → 1.155) + 안개 흐름
  if (t >= 5700 && t < 13100) {
    const p = clamp01((t - 6000) / 7000);
    if (els.cut2Ken) els.cut2Ken.style.transform = `translate3d(0, ${(-0.8 + 1.4 * p).toFixed(3)}%, 0) scale(${(1.055 + 0.10 * p).toFixed(4)})`;
    if (els.mistA) { els.mistA.style.transform = `translate3d(${(-5 + 10 * p).toFixed(2)}%, ${(1.5 - 2.5 * p).toFixed(2)}%, 0)`; els.mistA.style.opacity = (0.65 + 0.25 * Math.sin(p * Math.PI)).toFixed(3); }
    if (els.mistB) { els.mistB.style.transform = `translate3d(${(5 - 10 * p).toFixed(2)}%, ${(-1 + 2 * p).toFixed(2)}%, 0)`; els.mistB.style.opacity = (0.55 + 0.25 * Math.sin(p * Math.PI + 1)).toFixed(3); }
  }

  // 컷 3 — 세 실루엣 교차 + 챕터 타이포 + 색온도
  if (t >= 12700 && t < 20300) {
    for (let i = 0; i < 3; i++) {
      const a = SIL_STARTS[i], b = SIL_ENDS[i];
      const op = smooth(a, a + 440, t) * (1 - smooth(b - 420, b, t));
      setCutOpacity(els.silEl[i], op);
      if (op > 0.001) {
        const p = clamp01((t - a) / (b - a));
        if (els.silEl[i]) els.silEl[i].style.transform = `translate3d(0, ${(-0.6 + 1.0 * p).toFixed(3)}%, 0) scale(${(1.075 - 0.075 * p).toFixed(4)})`;
        const cap = els.chapEl[i];
        if (cap) {
          const cp = smooth(a + 160, a + 760, t) * (1 - smooth(b - 480, b - 80, t));
          cap.style.opacity = cp.toFixed(3);
          cap.style.transform = `translate3d(0, ${((1 - smooth(a + 160, a + 760, t)) * 8).toFixed(2)}px, 0)`;
        }
      }
    }
  }

  // 컷 4 — 등불 클로즈업, 불씨 플리커, 쇠칼 글린트
  if (t >= 19700 && t < 25300) {
    const p = clamp01((t - 20000) / 5000);
    if (els.cut4Ken) els.cut4Ken.style.transform = `scale(${(1.0 + 0.09 * p).toFixed(4)})`;
    const flick = 0.80 + 0.11 * Math.sin(t * 0.013) + 0.07 * Math.sin(t * 0.033 + 1.7) + 0.05 * Math.sin(t * 0.071 + 0.4);
    const fa = clamp01(flick);
    if (els.flameGlow) {
      els.flameGlow.style.opacity = (fa * 0.92).toFixed(3);
      els.flameGlow.style.transform = `translate(-50%,-50%) scale(${(0.94 + 0.10 * fa).toFixed(3)})`;
    }
    if (els.flameCore) {
      const core = clamp01(0.72 + 0.26 * Math.sin(t * 0.041 + 2.1) + 0.08 * Math.sin(t * 0.093));
      els.flameCore.style.opacity = core.toFixed(3);
      els.flameCore.style.transform = `translate(-50%,-50%) scale(${(0.9 + 0.14 * core).toFixed(3)}, ${(0.94 + 0.12 * core).toFixed(3)})`;
    }
    if (els.glint) {
      const d = Math.abs(t - 21550);
      const gop = d < 240 ? Math.pow(1 - d / 240, 2) * 0.95 : 0;
      els.glint.style.opacity = gop.toFixed(3);
    }
  }

  // 컷 5 — 타이틀 페이드인 + 마지막 0.8초 전체 페이드아웃(첫 화면 연결)
  if (t >= 24700) {
    const tp = smooth(25150, 26350, t);
    const ruleP = smooth(25450, 26750, t);
    const subP = smooth(25750, 26950, t);
    if (els.title) {
      const e = easeOut(tp);
      els.title.style.opacity = tp.toFixed(3);
      els.title.style.transform = `scale(${(1.045 - 0.045 * e).toFixed(4)})`;
      els.title.style.filter = tp < 0.999 ? `blur(${((1 - tp) * 7).toFixed(2)}px)` : 'none';
    }
    if (els.rule) { els.rule.style.opacity = (ruleP * 0.95).toFixed(3); els.rule.style.transform = `scaleX(${(0.15 + 0.85 * easeOut(ruleP)).toFixed(4)})`; }
    if (els.titleSub) { els.titleSub.style.opacity = subP.toFixed(3); els.titleSub.style.transform = `translate3d(0, ${((1 - easeOut(subP)) * 10).toFixed(2)}px, 0)`; }
    if (els.c5Bg) els.c5Bg.style.opacity = (0.7 + 0.3 * smooth(25000, 26500, t)).toFixed(3);
  } else {
    if (els.title) els.title.style.opacity = '0';
    if (els.rule) els.rule.style.opacity = '0';
    if (els.titleSub) els.titleSub.style.opacity = '0';
  }

  // 전체 페이드아웃 — 27.2s~28s 동안 아래 첫 화면(node)이 드러난다
  const fadeStart = totalMs - 800;
  els.modal.style.opacity = t >= fadeStart ? Math.max(0, (totalMs - t) / 800).toFixed(3) : '1';

  // 자막
  let sub = null;
  for (const s of SUBS) if (t >= s.in && t <= s.out) { sub = s; break; }
  if (sub) renderSubtitle(t, sub.text, sub.in, sub.out, false);
  else if (els.sub) { els.sub.style.opacity = '0'; }

  // 파티클
  renderFx(t);
}

/* ── 타임라인 루프 ─────────────────────────────────────────────────────────── */
function getTimelineMs() {
  if (pausedT != null) return pausedT;
  return Math.min(totalMs, Math.max(0, performance.now() - startedAt));
}

function stopLoop() { if (rafId) { cancelAnimationFrame(rafId); rafId = 0; } }

function startLoop() {
  stopLoop();
  const tick = (now) => {
    rafId = 0;
    if (!open || stillMode) return;
    const t = pausedT != null ? pausedT : Math.max(0, now - startedAt);
    if (t >= totalMs) { render(totalMs); finish('ended'); return; }
    render(t);
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
}

/* ── 오픈/클로즈 ───────────────────────────────────────────────────────────── */
function resetVisualState() {
  els.modal.style.opacity = '1';
  if (els.sub) { els.sub.style.opacity = '0'; els.sub.textContent = ''; els.sub.style.setProperty('--tr-rise', '0px'); curSub = ''; }
  if (els.timer) els.timer.textContent = `0:00 / 0:${reduced ? '06' : '28'}`;
  if (els.bar) els.bar.style.width = '0%';
  if (els.title) { els.title.style.opacity = '0'; els.title.style.transform = 'none'; els.title.style.filter = 'none'; }
  if (els.rule) { els.rule.style.opacity = '0'; els.rule.style.transform = 'scaleX(0.15)'; }
  if (els.titleSub) { els.titleSub.style.opacity = '0'; els.titleSub.style.transform = 'none'; }
  if (els.glint) els.glint.style.opacity = '0';
  for (let i = 1; i <= 5; i++) { if (els.cutEl[i]) { els.cutEl[i].classList.remove('is-on'); els.cutEl[i].style.opacity = '0'; } }
  for (let i = 0; i < 3; i++) {
    if (els.silEl[i]) { els.silEl[i].style.opacity = '0'; els.silEl[i].style.transform = 'none'; }
    if (els.chapEl[i]) { els.chapEl[i].style.opacity = '0'; els.chapEl[i].style.transform = 'none'; }
  }
  if (els.cut2Ken) els.cut2Ken.style.transform = 'none';
  if (els.mistA) { els.mistA.style.opacity = '0'; els.mistA.style.transform = 'none'; }
  if (els.mistB) { els.mistB.style.opacity = '0'; els.mistB.style.transform = 'none'; }
  if (els.cut4Ken) els.cut4Ken.style.transform = 'none';
  if (els.flameGlow) els.flameGlow.style.opacity = '0';
  if (els.flameCore) els.flameCore.style.opacity = '0';
  if (els.canvas1) { const c = els.canvas1.getContext('2d'); if (c) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, els.canvas1.width, els.canvas1.height); } }
  if (els.fx) { const c = els.fx.getContext('2d'); if (c) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, els.fx.width, els.fx.height); } }
}

function onOpen() {
  if (open) return;
  open = true;
  prevFocus = (typeof document !== 'undefined') ? document.activeElement : null;
  reduced = prefersReducedMotion();
  totalMs = reduced ? REDUCED_TOTAL_MS : TOTAL_MS;
  pausedT = null;
  stillMode = false;
  lastT = 0;
  startedAt = performance.now();
  resetVisualState();
  updateSoundLabel();
  lockBackground();
  moveFocusIntoModal();
  if (!reduced) {
    audio.setMuted(false);
    audio.ensure();
    if (audio.running()) audio.arm(0);
    else {
      const pr = audio.tryResume();
      if (pr && typeof pr.catch === 'function') pr.catch(() => {});
    }
  }
  render(0);
  startLoop();
  dispatch('ds:trailer-open', { reduced });
}

function emitEnd(reason) {
  lastReason = reason;
  const detail = { reason, version: 'v93' };
  evLog.push({ type: 'end', reason, at: Date.now() });
  try { document.dispatchEvent(new CustomEvent('ds:trailer-end', { detail })); } catch (e) { /* noop */ }
  try { if (typeof opts.onEnd === 'function') opts.onEnd(reason); } catch (e) { /* noop */ }
  try { if (reason !== 'ended' && typeof opts.onSkip === 'function') opts.onSkip(reason); } catch (e) { /* noop */ }
}

function teardown() {
  stopLoop();
  audio.stop();
  open = false;
  unlockBackground();
  restoreFocusAfterClose();
}

function finish(reason) {
  if (!open) return;
  markSeen();
  teardown();
  els.modal.style.opacity = '1';
  els.modal.hidden = true;
  emitEnd(reason || 'skip');
}

// charselect.js 의 hideTrailer()/Escape 등 외부 경로로 hidden=true 가 된 경우
function onExternalHide() {
  if (!open) return;
  markSeen();
  teardown();
  emitEnd('skip');
}

function onDomVisibility() {
  if (!els || !els.modal) return;
  if (!els.modal.hidden && !open) onOpen();
  else if (els.modal.hidden && open) onExternalHide();
}

function dispatch(name, detail) {
  try { document.dispatchEvent(new CustomEvent(name, { detail: detail || {} })); } catch (e) { /* noop */ }
}

/* ── 모달 계약 — 배경 inert + aria-hidden(이전 상태 보존/복원) · 포커스 이동/Tab 트랩/복원 ────── */
const BG_SKIP_TAGS = { SCRIPT: 1, STYLE: 1, LINK: 1, TEMPLATE: 1, NOSCRIPT: 1 };
function backgroundEls() {
  const modal = els.modal;
  const out = [];
  const body = document.body;
  if (!body) return out;
  for (const el of [...body.children]) {
    if (el === modal) continue;
    if (el.contains && el.contains(modal)) continue; // 모달을 품은 래퍼는 건드리지 않는다
    if (BG_SKIP_TAGS[el.tagName]) continue;
    out.push(el);
  }
  return out;
}
function lockBackground() {
  if (savedBackground) return;
  savedBackground = [];
  for (const el of backgroundEls()) {
    savedBackground.push({ el, hadInertAttr: el.hasAttribute('inert'), ariaHidden: el.getAttribute('aria-hidden') });
    try { el.inert = true; } catch (e) { /* noop */ }
    if (!el.hasAttribute('inert')) el.setAttribute('inert', '');
    el.setAttribute('aria-hidden', 'true');
  }
}
function unlockBackground() {
  if (!savedBackground) return;
  const list = savedBackground;
  savedBackground = null;
  for (const rec of list) {
    const el = rec.el;
    try { el.inert = rec.hadInertAttr; } catch (e) { /* noop */ }
    if (rec.hadInertAttr) el.setAttribute('inert', ''); else el.removeAttribute('inert');
    if (rec.ariaHidden === null) el.removeAttribute('aria-hidden'); else el.setAttribute('aria-hidden', rec.ariaHidden);
  }
}
function focusableInModal() {
  if (!els || !els.modal) return [];
  const sel = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
  return [...els.modal.querySelectorAll(sel)].filter((el) => {
    if (!els.modal.contains(el)) return false;
    if (el.hasAttribute('disabled')) return false;
    if (el.closest && el.closest('[hidden]')) return false;
    return true;
  });
}
function moveFocusIntoModal() {
  if (!els || !els.modal) return;
  const list = focusableInModal();
  let target = list[0] || null;
  if (list.includes(els.skip)) target = els.skip; // 첫 도달점은 건너뛰기(닫기)
  if (!target) {
    if (!els.modal.hasAttribute('tabindex')) els.modal.setAttribute('tabindex', '-1');
    target = els.modal;
  }
  try { target.focus({ preventScroll: true }); } catch (e) { try { target.focus(); } catch (e2) { /* noop */ } }
}
function restoreFocusAfterClose() {
  const prev = prevFocus;
  prevFocus = null;
  const modal = els && els.modal;
  const usable = (el) => !!(el && el !== document.body && el.isConnected !== false && typeof el.focus === 'function' &&
    !el.disabled && !(modal && modal.contains(el)) && !(el.closest && el.closest('[hidden]')));
  if (usable(prev)) {
    try { prev.focus({ preventScroll: true }); return; } catch (e) { /* noop */ }
  }
  // 열기 전 포커스가 body 였던 자동 재생 진입 — 첫 화면(#charSelect)의 첫 조작 요소로 돌려준다.
  const root = document.getElementById('charSelect');
  if (root && !root.hidden) {
    const first = [...root.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .find((el) => !el.hidden && !(el.closest && el.closest('[hidden]')));
    if (first) { try { first.focus({ preventScroll: true }); return; } catch (e) { /* noop */ } }
  }
  try { if (modal && document.activeElement && modal.contains(document.activeElement) && document.activeElement.blur) document.activeElement.blur(); } catch (e) { /* noop */ }
}
function trapTabKey(e) {
  const list = focusableInModal();
  const active = document.activeElement;
  if (!list.length) {
    e.preventDefault();
    try { els.modal.focus(); } catch (err) { /* noop */ }
    return;
  }
  const first = list[0], last = list[list.length - 1];
  if (!els.modal.contains(active)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); return; }
  if (e.shiftKey) {
    if (active === first || active === els.modal) { e.preventDefault(); last.focus(); }
  } else if (active === last) {
    e.preventDefault(); first.focus();
  }
}

/* ── 컨트롤 · 소리 ─────────────────────────────────────────────────────────── */
function updateSoundLabel() {
  if (!els || !els.sound) return;
  if (reduced) {
    // 저모션 모드 — 소리를 아예 쓰지 않으므로 버튼을 비활성화하고 이유를 안내한다.
    els.sound.disabled = true;
    els.sound.setAttribute('aria-disabled', 'true');
    els.sound.setAttribute('aria-pressed', 'false');
    els.sound.setAttribute('aria-label', '저모션 설정에서는 트레일러 소리가 재생되지 않습니다');
    els.sound.title = '모션 최소화 설정 — 소리 없이 정적으로 재생됩니다';
    if (els.sound.textContent !== '🔇 소리') els.sound.textContent = '🔇 소리';
    return;
  }
  els.sound.disabled = false;
  els.sound.removeAttribute('aria-disabled');
  if (els.sound.hasAttribute('title')) els.sound.removeAttribute('title');
  const on = audio.running() && !audio.muted;
  const txt = on ? '🔊 소리' : '🔇 소리';
  if (els.sound.textContent !== txt) els.sound.textContent = txt;
  els.sound.setAttribute('aria-label', on ? '트레일러 소리 끄기' : '트레일러 소리 켜기');
  els.sound.setAttribute('aria-pressed', on ? 'true' : 'false');
}

function toggleSound() {
  if (reduced) return;
  const ctx = audio.ensure();
  if (!ctx) { updateSoundLabel(); return; }
  if (ctx.state !== 'running') {
    audio.setMuted(false);
    const pr = audio.tryResume();
    if (pr && typeof pr.then === 'function') {
      pr.then(() => { if (open && audio.running() && !audio.armed) audio.arm(getTimelineMs()); updateSoundLabel(); }).catch(() => {});
    }
    setTimeout(updateSoundLabel, 120);
    return;
  }
  audio.setMuted(!audio.muted);
  if (!audio.muted && !audio.armed) audio.arm(getTimelineMs());
  updateSoundLabel();
}

function primeAudioFromGesture() {
  if (reduced) return;
  audio.ensure();
  try { const p = audio.tryResume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* noop */ }
  setTimeout(updateSoundLabel, 120);
}

function handleTap(target) {
  if (!open) return;
  if (target && target.closest && target.closest('#trailerSound')) { toggleSound(); return; }
  finish('skip');
}

/* ── 초기화 ────────────────────────────────────────────────────────────────── */
export function initTrailerV93(options = {}) {
  if (inited) return window.__DS_TRAILER_V93 || null;
  opts = options || {};
  const modal = $('trailerModal');
  const frame = modal && modal.querySelector('.tr-frame');
  if (!modal || !frame) return null;

  const cutEl = {};
  modal.querySelectorAll('.tr-cut').forEach((el) => { const n = Number(el.dataset.cut); if (n) cutEl[n] = el; });
  const silEl = [...modal.querySelectorAll('.tr-sil')];
  const chapEl = silEl.map((el) => el.querySelector('.tr-chap'));

  els = {
    modal, frame, cutEl, silEl, chapEl,
    canvas1: $('trCanvas1'),
    fx: $('trFx'),
    cut2Ken: modal.querySelector('.tr-cut2 .tr-ken'),
    mistA: modal.querySelector('.tr-mist-a'),
    mistB: modal.querySelector('.tr-mist-b'),
    cut4Ken: modal.querySelector('.tr-cut4 .tr-c4-ken'),
    flameGlow: modal.querySelector('.tr-flame-glow'),
    flameCore: modal.querySelector('.tr-flame-core'),
    glint: modal.querySelector('.tr-glint'),
    c5Bg: modal.querySelector('.tr-c5-bg'),
    title: modal.querySelector('.tr-title'),
    rule: modal.querySelector('.tr-title-rule'),
    titleSub: modal.querySelector('.tr-title-sub'),
    sub: $('trSubtitle'),
    timer: $('trailerTimer'),
    bar: $('trProgressBar'),
    sound: $('trailerSound'),
    skip: $('trailerSkip'),
    video: $('trailerVideo'),
    csTrailerBtn: $('csTrailerBtn'),
  };
  inited = true;

  // 컷 1 성벽 이미지 선로딩
  try {
    wallImg = new Image();
    wallImg.decoding = 'async';
    wallImg.onload = () => { wallReady = true; if (open && lastT < 6200) render(lastT); };
    wallImg.onerror = () => { wallReady = false; };
    wallImg.src = ASSET_WALL;
    if (wallImg.complete && wallImg.naturalWidth > 0) wallReady = true;
  } catch (e) { wallImg = null; wallReady = false; }

  // charselect.js 가 hidden 속성을 바꾸면 타임라인 시작/정지
  try {
    const mo = new MutationObserver(onDomVisibility);
    mo.observe(modal, { attributes: true, attributeFilter: ['hidden'] });
  } catch (e) { /* noop */ }
  // charselect.showTrailer()/hideTrailer() 의 동기 신호 — MutationObserver(마이크로태스크)를 기다리지 않고
  // 열림(배경 inert·포커스 이동)과 닫힘(teardown·복원)을 같은 틱에 적용한다.
  document.addEventListener('ds:trailer-show', () => { if (!open && els.modal && !els.modal.hidden) onOpen(); });
  document.addEventListener('ds:trailer-hide', () => { if (open) onExternalHide(); });

  // 포인터/터치 — 아무 곳 탭 = 즉시 첫 화면, 우상단 컨트롤은 예외
  modal.addEventListener('touchstart', (e) => {
    const t = e.changedTouches && e.changedTouches[0];
    if (t) touchStart = { x: t.clientX, y: t.clientY, moved: false };
  }, { capture: true, passive: true });
  modal.addEventListener('touchmove', (e) => {
    const t = e.changedTouches && e.changedTouches[0];
    if (t && (Math.abs(t.clientX - touchStart.x) > 14 || Math.abs(t.clientY - touchStart.y) > 14)) touchStart.moved = true;
  }, { capture: true, passive: true });
  modal.addEventListener('touchend', (e) => {
    if (!open) return;
    if (touchStart.moved || (e.touches && e.touches.length)) return;
    if (e.cancelable) e.preventDefault(); // iOS 고스트 클릭 억제
    e.stopPropagation();
    lastTouchAt = performance.now();
    handleTap(e.target);
  }, { capture: true, passive: false });
  modal.addEventListener('click', (e) => {
    if (!open) return; // 닫힌 상태의 programmatic skip.click() 은 charselect.hideTrailer 가 처리
    e.stopPropagation();
    if (performance.now() - lastTouchAt < 600) { e.preventDefault(); return; }
    handleTap(e.target);
  }, { capture: true });

  // 다시보기 버튼(#csTrailerBtn) — charselect 이벤트는 그대로 두고 오디오 언락만 선제
  if (els.csTrailerBtn) {
    const prime = () => primeAudioFromGesture();
    els.csTrailerBtn.addEventListener('pointerdown', prime, { capture: true, passive: true });
    els.csTrailerBtn.addEventListener('click', prime, { capture: true });
  }

  // 키보드 — Tab/Shift+Tab 트랩 · Escape / Space / Enter 로 건너뛰기 (포커스가 컨트롤에 있으면 컨트롤 동작)
  document.addEventListener('keydown', (e) => {
    if (!open) return;
    if (e.key === 'Tab') { trapTabKey(e); return; }
    const onCtrl = e.target && e.target.closest && e.target.closest('#trailerSound, #trailerSkip');
    if (e.key === 'Escape') { e.preventDefault(); finish('skip'); }
    else if ((e.key === ' ' || e.key === 'Enter') && !onCtrl) { e.preventDefault(); finish('skip'); }
  });
  // 포커스가 어떤 경로로든 모달 밖으로 나가면 안으로 되돌린다(배경 inert 와 함께 이중 방어).
  document.addEventListener('focusin', (e) => {
    if (!open) return;
    if (e.target && els.modal.contains(e.target)) return;
    try { moveFocusIntoModal(); } catch (err) { /* noop */ }
  });

  window.addEventListener('resize', () => { if (open && !reduced && lastT < 6200) renderCut1(lastT); if (open) renderFx(lastT); });
  window.addEventListener('orientationchange', () => setTimeout(() => { if (open) { render(getTimelineMs()); } }, 250));

  window.__DS_TRAILER_V93 = {
    version: 'v93',
    open() { if (els.modal.hidden) els.modal.hidden = false; if (!open) onOpen(); },
    close() { finish('skip'); },
    skip() { finish('skip'); },
    seek(ms, o = {}) {
      if (els.modal.hidden) els.modal.hidden = false;
      if (!open) onOpen();
      pausedT = clamp(Number(ms) || 0, 0, totalMs);
      if (o.still !== false) { stillMode = true; stopLoop(); } else { stillMode = false; startedAt = performance.now() - pausedT; pausedT = null; startLoop(); return; }
      render(pausedT);
    },
    resume() { if (!open) return; stillMode = false; startedAt = performance.now() - (pausedT != null ? pausedT : lastT); pausedT = null; startLoop(); },
    state() {
      const t = getTimelineMs();
      return {
        open, t: Math.round(t), total: totalMs, cut: activeCut(t), reduced,
        seen: getSeen(), modalHidden: !!els.modal.hidden,
        soundRunning: audio.running(), soundMuted: audio.muted,
        backgroundInert: !!savedBackground,
        loopActive: !!rafId,
        activeElement: document.activeElement ? (document.activeElement.id || document.activeElement.tagName || '') : '',
        lastReason, events: evLog.slice(),
      };
    },
    timeline: { TOTAL_MS, REDUCED_TOTAL_MS, CUT_STARTS, CUT_ENDS, LAMPS, SUBS },
  };
  // 초기화 시점에 이미 열려 있었다면(초기화 순서 차이) 바로 연다.
  if (!els.modal.hidden && !open) onOpen();
  return window.__DS_TRAILER_V93;
}
