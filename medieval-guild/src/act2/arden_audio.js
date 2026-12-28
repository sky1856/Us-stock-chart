/* ═════════════════════════════════════════════════════════════════════════════
   《다크 솔트》 2막 — 아덴 프로시저럴 Web Audio BGM (외부 음원 0)
   arden_audio.js (2026-12-28 · 신규 격리 모듈)

   · 아덴 외성 대도시 (outer) : 웅장한 현악 · 금관 · 류트 대도시 테마 (미세한 긴장감)
   · 아덴 내성 성채 (inner)   : 장엄한 대성당 합창 · 파이프오르간 · 호른 · 팀파니 심포니
   두 구역 단면을 게인 크로스페이드로 전환. 사용자 제스처(start) 후 AudioContext resume.
   ═════════════════════════════════════════════════════════════════════════════ */

const NOTE = { C1: 32.70, D1: 36.71, F1: 43.65, G1: 49.0, A1: 55.0, Bb1: 58.27,
  C2: 65.41, 'C#2': 69.30, D2: 73.42, Eb2: 77.78, F2: 87.31, G2: 98.0, A2: 110.0, Bb2: 116.54,
  C3: 130.81, 'C#3': 138.59, D3: 146.83, Eb3: 155.56, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, Bb3: 233.08,
  C4: 261.63, 'C#4': 277.18, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, Bb4: 466.16,
  C5: 523.25, 'C#5': 554.37, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0, Bb5: 932.33 };
const n = (k) => (NOTE[k] !== undefined ? NOTE[k] : 440); // 미등록 음이름도 무음(비유한 AudioParam) 오류 없이

/* 외성 대도시 — D 단조 (Dm · Bb · F · C · Dm · Gm · Bb · A) */
const OUTER_CHORDS = [
  ['D3', 'F3', 'A3', 'D4'], ['Bb2', 'D3', 'F3', 'Bb3'], ['F2', 'A2', 'C3', 'F3'], ['C3', 'E3', 'G3', 'C4'],
  ['D3', 'F3', 'A3', 'D4'], ['G2', 'Bb2', 'D3', 'G3'], ['Bb2', 'D3', 'F3', 'Bb3'], ['A2', 'C#3', 'E3', 'A3']
];
const OUTER_ROOT = ['D2', 'Bb1', 'F2', 'C2', 'D2', 'G2', 'Bb1', 'A1'];
const OUTER_LUTE = [
  ['D4', 'F4', 'A4', 'D5', 'A4', 'F4', 'A4', 'C5'], ['Bb3', 'D4', 'F4', 'Bb4', 'F4', 'D4', 'F4', 'A4'],
  ['F3', 'A3', 'C4', 'F4', 'C4', 'A3', 'C4', 'E4'], ['C4', 'E4', 'G4', 'C5', 'G4', 'E4', 'G4', 'Bb4'],
  ['D4', 'F4', 'A4', 'D5', 'F5', 'D5', 'A4', 'F4'], ['G3', 'Bb3', 'D4', 'G4', 'Bb4', 'G4', 'D4', 'Bb3'],
  ['Bb3', 'D4', 'F4', 'Bb4', 'D5', 'Bb4', 'F4', 'D4'], ['A3', 'C#4', 'E4', 'A4', 'E4', 'C#4', 'E4', 'A4']
];
/* 금관 팡파르 — 4·8마디에만 */
const OUTER_BRASS = [
  ['D4', 'A4', 'F4', 'D5'], ['Bb3', 'F4', 'D4', 'Bb4'], ['F4', 'C5', 'A4', 'F5'], ['C4', 'G4', 'E4', 'C5'],
  ['D4', 'A4', 'F4', 'D5'], ['G4', 'D5', 'Bb4', 'G5'], ['Bb4', 'F5', 'D5', 'Bb5'], ['A4', 'E5', 'C#5', 'A4']
];
/* 내성 성채 — D 단조 장엄 (Dm · Gm · Bb · A) */
const INNER_CHORDS = [
  ['D2', 'D3', 'F3', 'A3', 'D4'], ['G2', 'G3', 'Bb3', 'D4', 'G4'], ['Bb1', 'Bb2', 'D3', 'F3', 'Bb3', 'D4'], ['A1', 'A2', 'C#3', 'E3', 'A3', 'E4']
];
const INNER_HORN = [
  ['D3', 'A3', 'D4'], ['G3', 'Bb3', 'D4'], ['Bb3', 'F4', 'D4'], ['A3', 'C#4', 'E4']
];
const INNER_CHOIR = [
  ['A4', 'D5', 'F5'], ['Bb4', 'D5', 'G5'], ['D5', 'F5', 'Bb5'], ['C#5', 'E5', 'A5']
];

export function createArdenAudio() {
  let ctx = null, master = null, wet = null, dry = null, reverb = null;
  let outerGain = null, innerGain = null, sfxGain = null;
  let timer = null;
  let enabled = true, started = false;
  let zone = 'outer';
  const st = { bars: 0, notes: 0, startedAt: 0, zone: 'outer', enabled: true, ctxState: 'none', errors: [] };
  const sched = {
    outer: { t: 0, bar: 0, bpm: 92 },
    inner: { t: 0, bar: 0, bpm: 66 }
  };

  function makeReverbImpulse(seconds = 2.8, decay = 2.4) {
    const rate = ctx.sampleRate, len = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  function init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { st.errors.push('no AudioContext'); return false; }
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.01; comp.release.value = 0.25;
    master.connect(comp); comp.connect(ctx.destination);
    reverb = ctx.createConvolver(); reverb.buffer = makeReverbImpulse();
    wet = ctx.createGain(); wet.gain.value = 0.42; wet.connect(reverb); reverb.connect(master);
    dry = ctx.createGain(); dry.gain.value = 0.85; dry.connect(master);
    outerGain = ctx.createGain(); outerGain.gain.value = 1.0; outerGain.connect(dry); outerGain.connect(wet);
    innerGain = ctx.createGain(); innerGain.gain.value = 0.0; innerGain.connect(dry); innerGain.connect(wet);
    sfxGain = ctx.createGain(); sfxGain.gain.value = 0.7; sfxGain.connect(dry); sfxGain.connect(wet);
    st.ctxState = ctx.state;
    return true;
  }

  /* ── 발음기 ── */
  function envGain(t, a, d, peak, sus, rel, hold) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.linearRampToValueAtTime(peak * sus, t + a + d);
    if (hold > 0) g.gain.setValueAtTime(peak * sus, t + a + d + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d + hold + rel);
    return g;
  }
  function osc(type, freq, t, dur, dest, gainNode) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    o.connect(gainNode); o.start(t); o.stop(t + dur + 0.05); st.notes += 1; return o;
  }
  function pad(zoneGain, t, freq, dur, type, filtF, peak, attack, rel, detune = 0) {
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filtF; f.Q.value = 0.6;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setValueAtTime(peak, t + Math.max(attack, dur - 0.05));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + rel);
    f.connect(g); g.connect(zoneGain);
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = detune;
    o.connect(f); o.start(t); o.stop(t + dur + rel + 0.05); st.notes += 1;
  }
  function pluck(zoneGain, t, freq, dur, bright, peak) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = bright; f.Q.value = 2.5;
    g.connect(f); f.connect(zoneGain);
    const o1 = ctx.createOscillator(); o1.type = 'triangle'; o1.frequency.value = freq; o1.connect(g); o1.start(t); o1.stop(t + dur + 0.02);
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = freq * 2.005;
    const g2 = ctx.createGain(); g2.gain.value = 0.16; o2.connect(g2); g2.connect(g); o2.start(t); o2.stop(t + dur + 0.02);
    st.notes += 2;
  }
  function thump(zoneGain, t, freq, peak) {
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    g.connect(zoneGain);
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(freq * 1.9, t); o.frequency.exponentialRampToValueAtTime(freq, t + 0.1);
    o.connect(g); o.start(t); o.stop(t + 0.6); st.notes += 1;
  }
  function organ(zoneGain, t, freq, dur, peak) {
    const parts = [[1, 1], [2, 0.55], [3, 0.25], [4, 0.4], [6, 0.12]];
    for (const [h, a] of parts) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak * a, t + 0.18);
      g.gain.setValueAtTime(peak * a, t + dur - 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.5);
      g.connect(zoneGain);
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq * h; o.connect(g);
      o.start(t); o.stop(t + dur + 0.55); st.notes += 1;
    }
  }
  function choir(zoneGain, t, freq, dur, peak) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.55);
    g.gain.setValueAtTime(peak, t + dur - 0.1); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.7);
    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 820; f1.Q.value = 3.2;
    const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1180; f2.Q.value = 4.5;
    const f3 = ctx.createBiquadFilter(); f3.type = 'lowpass'; f3.frequency.value = 2400;
    g.connect(f1); f1.connect(f2); f2.connect(f3); f3.connect(zoneGain);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 5.1; const lg = ctx.createGain(); lg.gain.value = 7;
    lfo.connect(lg); lfo.start(t); lfo.stop(t + dur + 0.8);
    for (const [dt, ty] of [[-6, 'sawtooth'], [5, 'sawtooth'], [0, 'triangle']]) {
      const o = ctx.createOscillator(); o.type = ty; o.frequency.value = freq; o.detune.value = dt;
      lg.connect(o.detune); o.connect(g); o.start(t); o.stop(t + dur + 0.8); st.notes += 1;
    }
  }

  /* ── 마디 스케줄 ── */
  function scheduleOuter(bar, t, beat) {
    const ch = OUTER_CHORDS[bar % 8];
    // 현악 패드 (2옥타브 voiced) + 저현
    for (let i = 0; i < ch.length; i++) {
      const f = n(ch[i]);
      pad(outerGain, t, f, beat * 4 * 0.94, 'sawtooth', 1050 + i * 90, 0.032, 0.45, 0.45, -5 + i * 3);
      pad(outerGain, t, f, beat * 4 * 0.94, 'triangle', 1500, 0.03, 0.5, 0.4, 6);
    }
    pad(outerGain, t, n(OUTER_ROOT[bar % 8]), beat * 4, 'triangle', 420, 0.11, 0.12, 0.35);
    pad(outerGain, t, n(OUTER_ROOT[bar % 8]) * 2, beat * 4, 'sawtooth', 360, 0.035, 0.2, 0.35, -4);
    // 류트 아르페지오 (8분음표)
    const arp = OUTER_LUTE[bar % 8];
    for (let i = 0; i < 8; i++) pluck(outerGain, t + i * beat * 0.5, n(arp[i]), 1.4, 1900 + (i % 2) * 500, 0.05 + (i % 4 === 0 ? 0.025 : 0));
    // 금관 팡파르 — 4·8마디
    if (bar % 4 === 3) {
      const br = OUTER_BRASS[bar % 8];
      br.forEach((k, i) => pad(outerGain, t + i * beat * 1.0, n(k), beat * 0.92, 'sawtooth', 1500, 0.075, 0.07, 0.22, -3));
      pad(outerGain, t, n(br[0]) / 2, beat * 3.6, 'square', 700, 0.04, 0.1, 0.3);
    }
    // 미세한 긴장감 — 낮은 현군 트레몰로(2·6마디) + 저역 드론
    if (bar % 4 === 1) {
      pad(outerGain, t, n('D2') * 1.06, beat * 4, 'sawtooth', 480, 0.045, 0.9, 0.5, -8);
      pad(outerGain, t, n('Eb2'), beat * 4, 'sawtooth', 520, 0.03, 1.1, 0.5, 7);
    }
    if (bar % 2 === 0) thump(outerGain, t, 52, 0.22);
    if (bar % 8 === 7) thump(outerGain, t + beat * 3.5, 58, 0.16);
    st.bars += 1;
  }
  function scheduleInner(bar, t, beat) {
    const ch = INNER_CHORDS[bar % 4];
    // 파이프오르간 코드
    for (const k of ch) organ(innerGain, t, n(k), beat * 4 * 0.96, 0.036);
    // 대성당 합창
    const cq = INNER_CHOIR[bar % 4];
    for (const k of cq) choir(innerGain, t, n(k), beat * 4 * 0.94, 0.05);
    // 호른 저음 선율
    const hn = INNER_HORN[bar % 4];
    hn.forEach((k, i) => pad(innerGain, t + i * beat * 1.25, n(k) / 2, beat * 1.2, 'sawtooth', 620, 0.07, 0.12, 0.3, -6));
    // 팀파니
    thump(innerGain, t, 46, 0.3); thump(innerGain, t + beat * 2, 40, 0.22);
    if (bar % 4 === 3) { for (let i = 0; i < 6; i++) thump(innerGain, t + beat * 3 + i * beat * 0.16, 44, 0.08 + i * 0.03); }
    st.bars += 1;
  }

  function tick() {
    if (!ctx || ctx.state !== 'running') { st.ctxState = ctx ? ctx.state : 'none'; return; }
    const now = ctx.currentTime, horizon = now + 0.5;
    for (const zid of ['outer', 'inner']) {
      const s = sched[zid], beat = 60 / s.bpm, barDur = beat * 4;
      if (s.t < now - 1) s.t = now + 0.12;
      while (s.t < horizon) {
        if (zid === 'outer') scheduleOuter(s.bar, s.t, beat); else scheduleInner(s.bar, s.t, beat);
        s.t += barDur; s.bar += 1;
      }
    }
    st.ctxState = ctx.state;
  }

  function start() {
    if (!ctx) { if (!init()) return false; }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (!started) {
      started = true; st.startedAt = performance.now();
      const now = ctx.currentTime;
      sched.outer.t = now + 0.15; sched.outer.bar = 0;
      sched.inner.t = now + 0.15; sched.inner.bar = 0;
      master.gain.setValueAtTime(0.0001, now);
      master.gain.linearRampToValueAtTime(enabled ? 0.9 : 0.0001, now + 1.4);
      timer = setInterval(tick, 110);
      tick();
    }
    return true;
  }
  function setZone(z) {
    if (z !== 'outer' && z !== 'inner') return zone;
    if (zone === z) return zone;
    zone = z; st.zone = z;
    if (ctx) {
      const t = ctx.currentTime;
      outerGain.gain.cancelScheduledValues(t); innerGain.gain.cancelScheduledValues(t);
      outerGain.gain.setTargetAtTime(z === 'outer' ? 1 : 0, t, 0.55);
      innerGain.gain.setTargetAtTime(z === 'inner' ? 1 : 0, t, 0.55);
    }
    return zone;
  }
  function setEnabled(on) {
    enabled = !!on; st.enabled = enabled;
    if (ctx) master.gain.setTargetAtTime(enabled ? 0.9 : 0.0001, ctx.currentTime, 0.25);
    if (enabled && !started) start();
    return enabled;
  }
  function toggle() { return setEnabled(!enabled); }
  function sfx(name) {
    if (!ctx || ctx.state !== 'running' || !enabled) return;
    const t = ctx.currentTime + 0.01;
    if (name === 'interact') { pluck(sfxGain, t, 660, 0.5, 2600, 0.12); pluck(sfxGain, t + 0.09, 880, 0.7, 3000, 0.1); }
    else if (name === 'denied') { pad(sfxGain, t, 180, 0.28, 'sawtooth', 500, 0.1, 0.02, 0.1); }
    else if (name === 'zone') { pluck(sfxGain, t, 523.25, 0.9, 2200, 0.1); pluck(sfxGain, t + 0.12, 783.99, 1.1, 2600, 0.08); }
  }
  function getState() {
    return { ...st, zone, enabled, started, ctxState: ctx ? ctx.state : 'none', bars: st.bars, notes: st.notes,
      gains: ctx ? { outer: +outerGain.gain.value.toFixed(3), inner: +innerGain.gain.value.toFixed(3), master: +master.gain.value.toFixed(3) } : null };
  }
  function dispose() { if (timer) clearInterval(timer); if (ctx) { try { ctx.close(); } catch (e) { /* noop */ } } }

  return { start, setZone, setEnabled, toggle, sfx, getState, dispose, get zone() { return zone; }, get enabled() { return enabled; } };
}

export default Object.freeze({ createArdenAudio });
