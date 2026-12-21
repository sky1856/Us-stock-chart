// qa_darkchoco_audio_v48.mjs — 《다크 솔트》 다크초코 3D 엔진 v4.8 「3D 공간 오디오 · 동적 BGM · iOS 언락」 Node 단위/계약 QA
// 실행: node --experimental-default-type=module medieval-guild/qa/qa_darkchoco_audio_v48.mjs
//
//  · 정적 규율(결정론·격리·외부 오디오 파일 0) · 순수 공간 수식(거리 감쇠·스테레오 패닝·equal-power)
//  · 크로스페이드 곡선(linear·exponential·equalPower)·시간 클램프(1.2~2.0s)·곡선 배열
//  · SFX 프리셋 12종(필수 9종) 레시피 · 5개 존 BGM 트랙 정의·컴파일
//  · 가상 AudioContext 목: iOS 언락(무음 펄스·상태 전이·실패 fail-closed) · 가시성 일시정지/복귀
//  · 보이스 풀 16채널(스틸링: 최저 우선순위 → 동일 우선순위 최고령) · 40ms 쿨다운 스로틀 · 공간음 silent
//  · 5개 존 동적 BGM 크로스페이드(곡선 일치·완료 시 이전 트랙 게인 0·노드 정지/disconnect·누수 0·인터럽트)
//  · 하이브리드 샘플 로드 실패 → 절차 합성 즉시 폴백 · BGM/SFX 독립 볼륨·음소거 · dispose 멱등
import { readFileSync } from 'node:fs';
import M, {
  MODULE_ID, MODULE_VERSION,
  SPATIAL_V48_DEFAULTS, AUDIO_V48_DEFAULTS, CROSSFADE_RANGE, CROSSFADE_CURVES, CROSSFADE_CURVE_POINTS,
  calcRolloffGain, calcStereoPan, panToStereoGains, spatialAudioParams,
  evaluateCrossfade, clampCrossfadeSeconds, buildCrossfadeCurve,
  SFX_COOLDOWN_MIN_MS, SFX_PRESETS, SFX_NAMES, SFX_REQUIRED_NAMES,
  BGM_ZONES, BGM_TRACKS, BGM_COMPILED,
  createAudioEngineV48, bindIosUnlock, bindVisibilityPause, createSpatialAudioSystem,
} from '../src/dungeon/darkchoco_audio_v48.js';

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name); }
}
const near = (a, b, eps = 1e-9) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const SOURCE = readFileSync(new URL('../src/dungeon/darkchoco_audio_v48.js', import.meta.url), 'utf8');

/* ════════════════════════════════════════════════════════════════════════════
   Mock Web Audio (의존성 주입) — AudioParam 곡선·suspend/close·decode 까지 모사
   ════════════════════════════════════════════════════════════════════════════ */
function createMockAudioContext(opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const log = {
    gains: [], oscillators: [], sources: [], filters: [], panners: [], buffers: [], compressors: [],
    resumes: 0, suspends: 0, closes: 0, decodes: 0, curveCalls: [], resumeControl: null,
  };
  class Param {
    constructor(v = 0) { this.value = v; this.calls = []; }
    setValueAtTime(v, t) { this.value = v; this.calls.push(['set', v, t]); return this; }
    linearRampToValueAtTime(v, t) { this.value = v; this.calls.push(['lin', v, t]); return this; }
    exponentialRampToValueAtTime(v, t) { this.calls.push(['exp', v, t]); return this; }
    cancelScheduledValues(t) { this.calls.push(['cancel', t]); return this; }
    setValueCurveAtTime(curve, t, dur) {
      const arr = Array.from(curve);
      this.calls.push(['curve', arr.length, t, dur]);
      log.curveCalls.push({ param: this, curve: arr, t, dur });
      return this;
    }
  }
  class Node {
    constructor() { this.connections = []; this.disconnected = false; }
    connect(dest) { this.connections.push(dest); return dest; }
    disconnect() { this.connections = []; this.disconnected = true; }
  }
  class Gain extends Node { constructor() { super(); this.gain = new Param(1); log.gains.push(this); } }
  class Osc extends Node {
    constructor() { super(); this.type = 'sine'; this.frequency = new Param(440); this.detune = new Param(0); this.started = null; this.stopped = null; log.oscillators.push(this); }
    start(t) { this.started = t; }
    stop(t) { this.stopped = t; }
  }
  class Source extends Node {
    constructor() { super(); this.buffer = null; this.playbackRate = new Param(1); this.started = null; this.stopped = null; log.sources.push(this); }
    start(t) {
      if (this.buffer && this.buffer.__throwStart) throw new Error('start failed');
      if (o.throwOnSourceStart) throw new Error('start failed');
      this.started = t === undefined ? 0 : t;
    }
    stop(t) { this.stopped = t; }
  }
  class Filter extends Node { constructor() { super(); this.type = 'lowpass'; this.frequency = new Param(350); this.Q = new Param(1); log.filters.push(this); } }
  class Panner extends Node { constructor() { super(); this.pan = new Param(0); log.panners.push(this); } }
  class Compressor extends Node {
    constructor() { super(); this.threshold = new Param(-16); this.ratio = new Param(2); this.attack = new Param(0.004); this.release = new Param(0.14); log.compressors.push(this); }
  }
  const ctx = {
    state: o.state || 'suspended',
    sampleRate: o.sampleRate || 48000,
    currentTime: 0,
    destination: new Node(),
    log,
    createGain() { return new Gain(); },
    createOscillator() { return new Osc(); },
    createBufferSource() { return new Source(); },
    createBiquadFilter() { return new Filter(); },
    createStereoPanner() { return new Panner(); },
    createDynamicsCompressor() { return new Compressor(); },
    createBuffer(channels, len, rate) {
      const data = new Float32Array(len);
      const buf = { numberOfChannels: channels, length: len, sampleRate: rate, getChannelData() { return data; } };
      log.buffers.push(buf);
      return buf;
    },
    resume() {
      log.resumes += 1;
      const mode = o.resumeMode || 'sync';
      if (mode === 'throw') throw new Error('resume failed');
      if (mode === 'reject') return Promise.reject(new Error('resume denied'));
      if (mode === 'async') {
        return new Promise((resolve, reject) => {
          log.resumeControl = {
            resolve: () => { ctx.state = 'running'; resolve(); },
            reject: () => reject(new Error('resume denied later')),
          };
        });
      }
      if (mode === 'noop') return undefined;
      ctx.state = 'running';
      return Promise.resolve();
    },
    suspend() {
      log.suspends += 1;
      if (o.suspendMode === 'throw') throw new Error('suspend failed');
      if (ctx.state === 'running') ctx.state = 'suspended';
      return Promise.resolve();
    },
    close() { log.closes += 1; ctx.state = 'closed'; return Promise.resolve(); },
    decodeAudioData(arr, okCb, errCb) {
      log.decodes += 1;
      const mode = ctx.decodeMode || o.decodeMode || 'ok';
      if (mode === 'reject') return Promise.reject(new Error('decode rejected'));
      if (mode === 'throw') throw new Error('decode threw');
      if (mode === 'callbackFail') { if (typeof errCb === 'function') { errCb(new Error('cb fail')); return undefined; } return Promise.reject(new Error('cb fail')); }
      if (mode === 'callbackOk') { const b = { duration: 0.3, decoded: 'callback' }; if (typeof okCb === 'function') okCb(b); return undefined; }
      const buf = { duration: 0.3, decoded: true, bytes: arr ? arr.byteLength : 0 };
      return Promise.resolve(buf);
    },
  };
  return ctx;
}

function boot(opts = {}, ctxOpts = {}) {
  const ctx = createMockAudioContext(ctxOpts);
  const engine = createAudioEngineV48(Object.assign({ audioContext: ctx }, opts));
  return { ctx, engine };
}
function busOf(ctx) {
  return { master: ctx.log.gains[0], bgm: ctx.log.gains[1], sfx: ctx.log.gains[2] };
}
function liveTrackGains(ctx) {
  const bgm = ctx.log.gains[1];
  return ctx.log.gains.filter((g) => g !== bgm && !g.disconnected && g.connections.includes(bgm));
}

/* ════════════════════════════════════════════════════════════════════════════
   1. 정적 규율 · 상수 · default export
   ════════════════════════════════════════════════════════════════════════════ */
check('소스: Math.random 없음', !SOURCE.includes('Math.random('));
check('소스: Date.now/performance.now 없음', !SOURCE.includes('Date.now') && !SOURCE.includes('performance.now'));
check('소스: window./document. 직접 접근 없음', !SOURCE.includes('window.') && !SOURCE.includes('document.'));
check('소스: eval/new Function 없음', !/\beval\s*\(/.test(SOURCE) && !/new Function\s*\(/.test(SOURCE));
check('소스: import 문 없음', !/^\s*import\s/m.test(SOURCE));
check('소스: require 문 없음', !/\brequire\s*\(/.test(SOURCE));
check('소스: setTimeout/setInterval 없음', !/\bset(Timeout|Interval)\s*\(/.test(SOURCE));
check('소스: 외부 오디오 파일 확장자 리터럴 없음', !/\.(mp3|wav|ogg|m4a|flac|aac)\b/i.test(SOURCE));
check('소스: localStorage/sessionStorage 없음', !/localStorage|sessionStorage/.test(SOURCE));
check('MODULE_ID', MODULE_ID === 'darkchoco_audio_v48');
check('MODULE_VERSION', MODULE_VERSION === '48.0.0');
check('default export 주요 API', !!M && M.createAudioEngineV48 === createAudioEngineV48 && M.calcRolloffGain === calcRolloffGain
  && M.calcStereoPan === calcStereoPan && M.evaluateCrossfade === evaluateCrossfade && M.bindIosUnlock === bindIosUnlock
  && M.bindVisibilityPause === bindVisibilityPause && M.SFX_PRESETS === SFX_PRESETS && M.BGM_TRACKS === BGM_TRACKS);
check('상수 동결', Object.isFrozen(SPATIAL_V48_DEFAULTS) && Object.isFrozen(AUDIO_V48_DEFAULTS) && Object.isFrozen(CROSSFADE_RANGE)
  && Object.isFrozen(CROSSFADE_CURVES) && Object.isFrozen(SFX_PRESETS) && Object.isFrozen(SFX_NAMES)
  && Object.isFrozen(SFX_REQUIRED_NAMES) && Object.isFrozen(BGM_ZONES) && Object.isFrozen(BGM_TRACKS) && Object.isFrozen(BGM_COMPILED));
check('기본값: maxVoices 16 · cooldown 40ms · crossfade 1.5s', AUDIO_V48_DEFAULTS.maxVoices === 16 && AUDIO_V48_DEFAULTS.cooldownMs === 40 && AUDIO_V48_DEFAULTS.crossfadeSeconds === 1.5);
check('SFX 최소 쿨다운 40ms 상수', SFX_COOLDOWN_MIN_MS === 40);
check('크로스페이드 범위 1.2~2.0s', CROSSFADE_RANGE.minSeconds === 1.2 && CROSSFADE_RANGE.maxSeconds === 2.0 && CROSSFADE_RANGE.defaultSeconds === 1.5);
check('크로스페이드 곡선 3종', CROSSFADE_CURVES.join(',') === 'linear,exponential,equalPower');

/* ════════════════════════════════════════════════════════════════════════════
   2. 순수 수학 — 거리 감쇠 · 패닝 · 크로스페이드 곡선
   ════════════════════════════════════════════════════════════════════════════ */
{
  // 거리 감쇠 (power)
  check('gain: near 이내 = 1', calcRolloffGain(0, 0, 1, 0) === 1 && calcRolloffGain(0, 0, 1.5, 0) === 1);
  check('gain: maxDist 경계 = 0', calcRolloffGain(0, 0, 22, 0) === 0 && calcRolloffGain(0, 0, 40, 0) === 0);
  {
    const t = (9.75 - 1.5) / (22 - 1.5);
    check('gain: power 공식 (1-t)^rolloff', near(calcRolloffGain(0, 0, 9.75, 0), Math.pow(1 - t, 1.6), 1e-12));
    check('gain: √(x²+z²) 유클리드', near(calcRolloffGain(3, 4, 6, 8), calcRolloffGain(0, 0, 5, 0), 1e-12));
    check('gain: rolloff 클수록 급감쇠', calcRolloffGain(0, 0, 10, 0, { rolloff: 3 }) < calcRolloffGain(0, 0, 10, 0, { rolloff: 0.8 }));
    check('gain: nearDist/maxDist 옵션', calcRolloffGain(0, 0, 5, 0, { nearDist: 5 }) === 1 && calcRolloffGain(0, 0, 10, 0, { maxDist: 10 }) === 0);
    check('gain: 단조 감소', calcRolloffGain(0, 0, 3, 0) > calcRolloffGain(0, 0, 7, 0) && calcRolloffGain(0, 0, 7, 0) > calcRolloffGain(0, 0, 15, 0));
    const inv = calcRolloffGain(0, 0, 11.75, 0, { model: 'inverse' });
    check('gain: inverse 모델 공식', near(inv, 1.5 / (1.5 + 1.6 * (11.75 - 1.5)), 1e-12) && inv > 0 && inv < 1);
    check('gain: inverse near=1/max=0', calcRolloffGain(0, 0, 1, 0, { model: 'inverse' }) === 1 && calcRolloffGain(0, 0, 30, 0, { model: 'inverse' }) === 0);
    check('gain: 비유한 좌표 → 0', calcRolloffGain(NaN, 0, 1, 0) === 0 && calcRolloffGain(0, 0, Infinity, 0) === 0 && calcRolloffGain(0, 0, '3', 0) === 0);
    check('gain: maxDist ≤ 0 → 0', calcRolloffGain(0, 0, 1, 0, { maxDist: 0 }) === 0 && calcRolloffGain(0, 0, 1, 0, { maxDist: -5 }) === 0);
  }
  // 스테레오 패닝
  check('pan: 오른쪽(+) / 왼쪽(-) / 정면 0', calcStereoPan(0, 0, 9, 0) > 0 && calcStereoPan(0, 0, -9, 0) < 0 && calcStereoPan(0, 0, 0, 9) === 0);
  check('pan: [-1,1] 클램프', calcStereoPan(0, 0, 100, 0) === 1 && calcStereoPan(0, 0, -100, 0) === -1);
  check('pan: yaw 회전(π/2) — +X가 정면/등쪽, -Z가 오른쪽', near(calcStereoPan(0, 0, 9, 0, { facingYaw: Math.PI / 2 }), 0, 1e-9) && calcStereoPan(0, 0, 0, -9, { facingYaw: Math.PI / 2 }) > 0.4);
  check('pan: listenerYaw·yaw 별칭 동일', calcStereoPan(0, 0, 0, -9, { listenerYaw: Math.PI / 2 }) === calcStereoPan(0, 0, 0, -9, { facingYaw: Math.PI / 2 }) && calcStereoPan(0, 0, 0, -9, { yaw: Math.PI / 2 }) > 0.4);
  check('pan: 비유한 좌표 → 0', calcStereoPan(NaN, 0, 1, 0) === 0 && calcStereoPan(0, 0, 5, NaN) === 0);
  {
    const c = panToStereoGains(0), l = panToStereoGains(-1), r = panToStereoGains(1);
    check('panToStereoGains: 중앙 0.7071', near(c.gainL, Math.SQRT1_2, 1e-12) && near(c.gainR, Math.SQRT1_2, 1e-12));
    check('panToStereoGains: 좌/우 끝', near(l.gainL, 1, 1e-12) && near(l.gainR, 0, 1e-12) && near(r.gainL, 0, 1e-12) && near(r.gainR, 1, 1e-12));
    let eqOk = true;
    for (let p = -1; p <= 1.0001; p += 0.125) { const g = panToStereoGains(p); if (!near(g.gainL ** 2 + g.gainR ** 2, 1, 1e-12)) eqOk = false; }
    check('panToStereoGains: 전 구간 L²+R²=1 (equal-power)', eqOk);
    check('panToStereoGains: 범위 밖 클램프', panToStereoGains(-5).gainL === 1 && panToStereoGains(9).gainR === 1 && panToStereoGains(NaN).gainL === Math.SQRT1_2);
  }
  {
    const sp = spatialAudioParams({ x: 0, z: 0, yaw: 0 }, { x: 5, z: 3 });
    check('spatialAudioParams: distance/gain/pan/gainL/gainR', near(sp.distance, Math.hypot(5, 3), 1e-12) && near(sp.gain, calcRolloffGain(0, 0, 5, 3), 1e-12) && near(sp.pan, calcStereoPan(0, 0, 5, 3), 1e-12) && near(sp.gainL, panToStereoGains(sp.pan).gainL, 1e-12) && sp.audible === true);
    check('spatialAudioParams: 리스너 yaw 반영', spatialAudioParams({ x: 0, z: 0, yaw: Math.PI / 2 }, { x: 0, z: -9 }).pan > 0.4);
    const far = spatialAudioParams({ x: 0, z: 0 }, { x: 30, z: 0 });
    check('spatialAudioParams: 반경 밖 audible false · gain 0', far.audible === false && far.gain === 0);
    const bad = spatialAudioParams(null, { x: 1, z: 1 });
    check('spatialAudioParams: 잘못된 입력 fail-closed', bad.gain === 0 && bad.audible === false && near(bad.gainL, Math.SQRT1_2, 1e-12));
  }
  // 크로스페이드 곡선
  {
    const l0 = evaluateCrossfade(0, 'linear'), l5 = evaluateCrossfade(0.5, 'linear'), l1 = evaluateCrossfade(1, 'linear');
    check('crossfade linear: 양 끝/중앙', l0.out === 1 && l0.in === 0 && l1.out === 0 && l1.in === 1 && near(l5.out, 0.5, 1e-12) && near(l5.in, 0.5, 1e-12));
    let linSum = true;
    for (let p = 0; p <= 1.0001; p += 0.05) { const g = evaluateCrossfade(p, 'linear'); if (!near(g.out + g.in, 1, 1e-9)) linSum = false; }
    check('crossfade linear: out+in = 1 전 구간', linSum);
    let eqOk = true;
    for (let p = 0; p <= 1.0001; p += 0.05) { const g = evaluateCrossfade(p, 'equalPower'); if (!near(g.out * g.out + g.in * g.in, 1, 1e-9)) eqOk = false; }
    check('crossfade equalPower: out²+in² = 1 전 구간', eqOk);
    const e0 = evaluateCrossfade(0, 'exponential'), e5 = evaluateCrossfade(0.5, 'exponential'), e1 = evaluateCrossfade(1, 'exponential');
    check('crossfade exponential: 양 끝 정확', e0.out === 1 && e0.in === 0 && e1.out === 0 && e1.in === 1);
    check('crossfade exponential: 중앙 < 0.5 · 단조', e5.out < 0.5 && e5.in < 0.5 && evaluateCrossfade(0.25, 'exponential').in < e5.in && e5.in < evaluateCrossfade(0.75, 'exponential').in);
    check('crossfade: p 범위 밖 클램프', evaluateCrossfade(-3, 'equalPower').out === 1 && evaluateCrossfade(9, 'linear').out === 0 && evaluateCrossfade(NaN, 'linear').out === 1);
    check('crossfade: 미지 곡선 → equalPower 기본', evaluateCrossfade(0.5, 'bogus').in === evaluateCrossfade(0.5, 'equalPower').in);
    check('clampCrossfadeSeconds: 기본 1.5 · 하한 1.2 · 상한 2.0', clampCrossfadeSeconds(undefined) === 1.5 && clampCrossfadeSeconds(0.2) === 1.2 && clampCrossfadeSeconds(9) === 2.0 && clampCrossfadeSeconds(NaN) === 1.5 && clampCrossfadeSeconds(1.7) === 1.7);
    for (const curve of CROSSFADE_CURVES) {
      const out = buildCrossfadeCurve(curve, 'out'), inn = buildCrossfadeCurve(curve, 'in');
      check('curve 배열 ' + curve + ': 길이·양 끝·Float32Array', out instanceof Float32Array && out.length === CROSSFADE_CURVE_POINTS && out[0] === 1 && out[out.length - 1] === 0 && inn[0] === 0 && inn[inn.length - 1] === 1);
      check('curve 배열 ' + curve + ': 최대-최소 차(1) · 유한', out.every((v) => Number.isFinite(v) && v >= 0 && v <= 1) && inn.every((v) => Number.isFinite(v) && v >= 0 && v <= 1));
    }
    check('curve 배열: n 클램프(2..256)', buildCrossfadeCurve('linear', 'in', 1).length === 2 && buildCrossfadeCurve('linear', 'in', 999).length === 256);
  }
  // 입력 불변
  {
    const frozenInput = Object.freeze({ maxDist: 18, rolloff: 2 });
    let threw = false;
    try { calcRolloffGain(0, 0, 5, 0, frozenInput); spatialAudioParams(Object.freeze({ x: 0, z: 0 }), Object.freeze({ x: 3, z: 3 }), frozenInput); } catch { threw = true; }
    check('입력 객체 불변(동결 객체 예외 0)', !threw);
  }
}

/* ════════════════════════════════════════════════════════════════════════════
   3. SFX 프리셋 · BGM 트랙 정의
   ════════════════════════════════════════════════════════════════════════════ */
{
  check('SFX 필수 9종 포함', SFX_REQUIRED_NAMES.every((n) => SFX_PRESETS[n] && SFX_NAMES.includes(n)) && SFX_REQUIRED_NAMES.length === 9);
  check('SFX 전체 12종', SFX_NAMES.length === 12 && SFX_NAMES.join(',') === 'slash,metalHit,crit,bowShot,cast,potion,levelUp,blessing,footstep,hit,bossRoar,death');
  let presetOk = true;
  for (const n of SFX_NAMES) {
    const p = SFX_PRESETS[n];
    if (!Object.isFrozen(p) || !Object.isFrozen(p.layers) || p.id !== n || !(p.dur > 0) || !(p.cooldownMs >= SFX_COOLDOWN_MIN_MS) || !(p.priority >= 1 && p.priority <= 10) || !Array.isArray(p.layers) || p.layers.length < 1) presetOk = false;
    for (const l of p.layers) {
      if (!Object.isFrozen(l) || (l.kind !== 'osc' && l.kind !== 'noise') || !(l.dur > 0) || !(l.gain > 0) || !(l.freq > 0)) presetOk = false;
    }
  }
  check('SFX 프리셋 12종 구조 유효(동결·dur·cooldown≥40·priority·layers)', presetOk);
  check('SFX 라벨 한글 존재', SFX_REQUIRED_NAMES.every((n) => typeof SFX_PRESETS[n].label === 'string' && SFX_PRESETS[n].label.length > 0));
  check('BGM 5개 존 ID', BGM_ZONES.join(',') === 'arden_town,field_combat,catacomb,boss_azgorath,cutscene');
  let bgmOk = true;
  for (const z of BGM_ZONES) {
    const t = BGM_TRACKS[z];
    if (!Object.isFrozen(t) || !Object.isFrozen(t.notes) || !Object.isFrozen(t.pad) || t.id !== z || !(t.bpm > 0) || !(t.loopBeats > 0) || !(t.notes.length >= 6) || !(t.pad.freqs.length >= 2) || !(t.crossfadeMs >= 1200 && t.crossfadeMs <= 2000)) bgmOk = false;
    const c = BGM_COMPILED[z];
    if (!Object.isFrozen(c) || !Object.isFrozen(c.events) || !(c.loopSeconds > 0) || !(c.events.length >= 6) || !(c.crossfadeSeconds >= 1.2 && c.crossfadeSeconds <= 2.0)) bgmOk = false;
    for (let i = 1; i < c.events.length; i += 1) if (c.events[i].t < c.events[i - 1].t) bgmOk = false;
  }
  check('BGM 트랙 5종 구조 유효(동결·bpm·notes·pad·crossfade 1.2~2.0s·이벤트 시간 정렬)', bgmOk);
  check('BGM 트랙별 기본 크로스페이드(아르덴 1.6·필드 1.2·카타콤 1.8·보스 1.2·컷신 2.0)',
    BGM_COMPILED.arden_town.crossfadeSeconds === 1.6 && BGM_COMPILED.field_combat.crossfadeSeconds === 1.2 && BGM_COMPILED.catacomb.crossfadeSeconds === 1.8
    && BGM_COMPILED.boss_azgorath.crossfadeSeconds === 1.2 && BGM_COMPILED.cutscene.crossfadeSeconds === 2.0);
}

/* ════════════════════════════════════════════════════════════════════════════
   4. iOS 언락 · 상태 전이 · fail-closed · 무음 펄스
   ════════════════════════════════════════════════════════════════════════════ */
{
  // 잠금 상태: play → locked
  const { ctx, engine } = boot();
  const lockedPlay = engine.play('slash');
  check('잠금 상태 play → locked', lockedPlay.ok === false && lockedPlay.reason === 'locked' && engine.stats.locked === 1);
  check('초기 상태 locked', engine.unlockState === 'locked' && engine.isUnlocked() === false);
  // 언락
  const okUnlock = engine.unlock();
  check('unlock() 동기 resume 성공 → true · unlocked', okUnlock === true && engine.unlockState === 'unlocked' && engine.isUnlocked() === true && ctx.state === 'running');
  check('언락 상태 전이 기록(unlocking → unlocked)', engine.getState().unlockHistory.map((h) => h.state).join(',').includes('unlocking,unlocked'));
  check('무음 언락 펄스 1회 — 1프레임 버퍼 소스 start(0)', engine.stats.silentUnlockPulses === 1 && ctx.log.buffers.some((b) => b.length === 1) && ctx.log.sources.some((s) => s.started === 0 && s.buffer && s.buffer.length === 1));
  check('resume 1회 호출 · unlockOk 1', ctx.log.resumes === 1 && engine.stats.unlockOk === 1);
  // 버스 구성
  const buses = busOf(ctx);
  check('버스 3개(master·bgm·sfx) + 컴프레서', ctx.log.gains.length === 3 && ctx.log.compressors.length === 1);
  check('bgmBus→master · sfxBus→master · master→compressor→destination', buses.bgm.connections.includes(buses.master) && buses.sfx.connections.includes(buses.master) && buses.master.connections.includes(ctx.log.compressors[0]) && ctx.log.compressors[0].connections.includes(ctx.destination));
  check('초기 볼륨: master 0.8 · bgm 0.55 · sfx 0.85', near(buses.master.gain.value, 0.8, 1e-9) && near(buses.bgm.gain.value, 0.55, 1e-9) && near(buses.sfx.gain.value, 0.85, 1e-9));
  // 재언락 멱등
  const again = engine.unlock();
  check('이미 unlocked 재호출 → true · resume 추가 호출 0', again === true && ctx.log.resumes === 1);
  engine.dispose();
}
{
  // 비동기 resume: unlocking → pending → unlocked
  const { ctx, engine } = boot({}, { resumeMode: 'async' });
  engine.setZone('arden_town'); // 언락 전 deferred
  const pendingState = engine.getBgmState();
  check('언락 전 setZone → deferred · currentZone 논리 반영', pendingState.desiredZone === 'arden_town' && pendingState.currentZone === 'arden_town' && pendingState.activeTrackCount === 0);
  const r = engine.unlock();
  check('비동기 resume: 반환 true · 상태 unlocking · unlocked=false', r === true && engine.unlockState === 'unlocking' && engine.isUnlocked() === false);
  check('비동기 pending 중 play → locked', engine.play('hit').reason === 'locked');
  check('pendingUnlock() thenable', engine.pendingUnlock() && typeof engine.pendingUnlock().then === 'function');
  ctx.log.resumeControl.resolve();
  await Promise.resolve();
  await flush();
  check('비동기 resolve → unlocked · unlockOk 1', engine.unlockState === 'unlocked' && engine.stats.unlockOk === 1);
  const deferred = engine.getBgmState();
  check('언락 후 deferred BGM 자동 시작(아르덴 트랙 게인 1 · 패드 오실레이터)', deferred.activeTracks.join(',') === 'arden_town' && deferred.gains.arden_town === 1 && engine.stats.bgmTracksCreated === 1 && ctx.log.oscillators.length >= BGM_TRACKS.arden_town.pad.freqs.length);
  engine.dispose();
}
{
  // 비동기 resume 거절 → locked 복귀 · resumeErrors
  const { ctx, engine } = boot({}, { resumeMode: 'async' });
  engine.unlock();
  ctx.log.resumeControl.reject();
  await Promise.resolve();
  await flush();
  check('비동기 resume 거절 → locked · resumeErrors 1 · unlockFail 1', engine.unlockState === 'locked' && engine.isUnlocked() === false && engine.stats.resumeErrors === 1 && engine.stats.unlockFail === 1);
  engine.dispose();
}
{
  // Promise.reject 경로
  const { engine } = boot({}, { resumeMode: 'reject' });
  const r = engine.unlock();
  await flush();
  check('resume Promise.reject → unlockFail · locked', r === true && engine.unlockState === 'locked' && engine.stats.resumeErrors === 1 && engine.stats.unlockFail === 1);
  engine.dispose();
}
{
  // resume throw
  const { engine } = boot({}, { resumeMode: 'throw' });
  const r = engine.unlock();
  check('resume throw → false · locked · unlockFail 1 (예외 없음)', r === false && engine.unlockState === 'locked' && engine.stats.unlockFail === 1);
  engine.dispose();
}
{
  // resume noop (state 안 바뀜) → unlocking 유지
  const { engine } = boot({}, { resumeMode: 'noop' });
  const r = engine.unlock();
  check('resume 가 상태를 못 바꾸면 unlocking 유지(unlocked=false)', r === true && engine.unlockState === 'unlocking' && engine.isUnlocked() === false);
  engine.dispose();
}
{
  // 컨텍스트 생성 실패들
  const noCtx = createAudioEngineV48({});
  check('전역 AudioContext 없음 → unlock false fail-closed', noCtx.unlock() === false && noCtx.stats.unlockFail === 1 && noCtx.unlockState === 'locked');
  noCtx.dispose();
  const throwCtx = createAudioEngineV48({ contextFactory: () => { throw new Error('no audio'); } });
  check('contextFactory throw → false · failed 1', throwCtx.unlock() === false && throwCtx.stats.failed === 1);
  throwCtx.dispose();
  const nullCtx = createAudioEngineV48({ contextFactory: () => null });
  check('contextFactory null → false', nullCtx.unlock() === false && nullCtx.stats.unlockFail === 1);
  nullCtx.dispose();
  const badCtx = createAudioEngineV48({ audioContext: { state: 'suspended', sampleRate: 48000 } });
  check('불완전 컨텍스트(createGain 없음) → false', badCtx.unlock() === false && badCtx.stats.unlockFail === 1);
  badCtx.dispose();
  const closedCtx = createMockAudioContext({ state: 'closed' });
  const closedEngine = createAudioEngineV48({ audioContext: closedCtx });
  check('닫힌 컨텍스트 → false · closed', closedEngine.unlock() === false && closedEngine.unlockState === 'closed' && closedEngine.stats.unlockFail === 1);
  closedEngine.dispose();
}
{
  // 이미 running 컨텍스트 주입 → 즉시 unlocked + 무음 펄스
  const { ctx, engine } = boot({}, { state: 'running' });
  const r = engine.unlock();
  check('이미 running 컨텍스트 → 무음 펄스 후 즉시 unlocked', r === true && engine.unlockState === 'unlocked' && engine.stats.silentUnlockPulses === 1 && ctx.log.resumes === 0 && engine.stats.unlockOk === 1);
  engine.dispose();
}

/* ════════════════════════════════════════════════════════════════════════════
   5. 공간 SFX · 쿨다운 · 보이스 풀 · 스틸링
   ════════════════════════════════════════════════════════════════════════════ */
{
  const { ctx, engine } = boot();
  engine.unlock();
  check('미지 SFX → unknown-sfx', engine.play('nope').reason === 'unknown-sfx' && engine.stats.rejected >= 1);
  // 9종 필수 SFX 순차 재생 (절차 합성)
  engine.advance(2);
  const oscBefore = ctx.log.oscillators.length;
  let allOk = true;
  const results = {};
  for (const name of SFX_REQUIRED_NAMES) {
    const r = engine.play(name);
    results[name] = r.ok ? r.source : r.reason;
    if (!r.ok || r.source !== 'procedural') allOk = false;
    engine.advance(1.2);
  }
  check('필수 9종 SFX 절차 합성 전부 ok', allOk, JSON.stringify(results));
  check('절차 합성 오실레이터 생성 > 0', ctx.log.oscillators.length - oscBefore > 20);
  check('SFX 후 advance 로 보이스 전부 회수', engine.activeVoices() === 0 && engine.stats.voicesReleased >= 9);
  // 12종 모두 한 바퀴
  let all12 = true;
  for (const name of SFX_NAMES) { const r = engine.play(name); if (!r.ok) all12 = false; engine.advance(1.2); }
  check('SFX 12종 전부 재생 ok', all12 && engine.stats.played >= 21);
  check('advance dt 상한 클램프(≤2s)', (() => { const before = engine.clockMs; engine.advance(99); return engine.clockMs - before <= 2000 + 1e-9; })());
  // 공간 재생
  engine.advance(2);
  const spR = engine.play('slash', { x: 9.75, z: 0 });
  const expGain = calcRolloffGain(0, 0, 9.75, 0);
  const expPan = calcStereoPan(0, 0, 9.75, 0);
  check('공간 SFX: 거리 감쇠·패닝 파라미터 일치', spR.ok === true && near(spR.spatial.distance, 9.75, 1e-9) && near(spR.spatial.gain, expGain, 1e-12) && near(spR.pan, expPan, 1e-12) && near(spR.spatialGain, expGain, 1e-12));
  check('공간 SFX: 게인 = volume·spatialGain·master·sfx', near(spR.gain, 1 * expGain * 0.8 * 0.85, 1e-12));
  {
    const pans = ctx.log.panners;
    const lastPan = pans[pans.length - 1];
    check('공간 SFX: StereoPanner pan.value = 계산 패닝', lastPan && near(lastPan.pan.value, expPan, 1e-12));
  }
  // 왼쪽 음원
  engine.advance(2);
  const leftR = engine.play('slash', { x: -6, z: 0 });
  check('왼쪽 음원 pan < 0', leftR.ok && leftR.pan < 0 && near(leftR.pan, calcStereoPan(0, 0, -6, 0), 1e-12));
  // 리스너 yaw 회전
  engine.advance(2);
  engine.setListener({ x: 0, z: 0, yaw: Math.PI / 2 });
  const rotR = engine.play('slash', { x: 0, z: -9 });
  check('리스너 yaw=π/2 → -Z 음원이 오른쪽(+)', rotR.ok && rotR.pan > 0.4);
  engine.setListener({ x: 0, z: 0, yaw: 0 });
  // 반경 밖 silent
  engine.advance(2);
  const voicesBefore = engine.activeVoices();
  const farR = engine.play('crit', { x: 40, z: 0 });
  check('반경 밖 음원 → silent · 보이스 미소모', farR.ok === false && farR.reason === 'silent' && farR.spatialGain === 0 && engine.activeVoices() === voicesBefore && engine.stats.silent >= 1);
  // 쿨다운 40ms
  engine.advance(2);
  const c1 = engine.play('slash');
  engine.advance(0.02);
  const c2 = engine.play('slash');
  engine.advance(0.019);
  const c3 = engine.play('slash');
  engine.advance(0.001);
  const c4 = engine.play('slash');
  check('동일 SFX 40ms 내 중복 → cooldown(remainingMs)', c1.ok === true && c2.ok === false && c2.reason === 'cooldown' && c2.cooldownMs === 40 && near(c2.remainingMs, 20, 1e-9));
  check('39ms 재시도 차단 · 40ms 도달 시 통과', c3.ok === false && near(c3.remainingMs, 1, 1e-9) && c4.ok === true);
  check('쿨다운 스로틀 카운터 2', engine.stats.throttled >= 2);
  engine.advance(0.001);
  const forceR = engine.play('slash', { force: true });
  check('force:true 쿨다운 우회', forceR.ok === true);
  const otherR = engine.play('hit');
  check('다른 SFX는 쿨다운 영향 없음', otherR.ok === true);
  // 프리셋별 더 긴 쿨다운 (crit 90ms)
  engine.advance(2);
  engine.play('crit');
  engine.advance(0.05);
  const crit2 = engine.play('crit');
  check('crit 프리셋 쿨다운 90ms 우선', crit2.ok === false && crit2.reason === 'cooldown' && crit2.cooldownMs === 90 && near(crit2.remainingMs, 40, 1e-9));
  // volume 0 → silent
  engine.advance(2);
  const zeroVol = engine.play('hit', { volume: 0 });
  check('volume 0 → silent', zeroVol.ok === false && zeroVol.reason === 'silent');
  engine.dispose();
}
{
  // 보이스 풀 4채널 — 최저 우선순위 스틸
  const { ctx, engine } = boot({ maxVoices: 4 });
  engine.unlock();
  engine.advance(1);
  const r1 = engine.play('footstep');       // prio 2
  engine.advance(0.005);
  const r2 = engine.play('hit');            // prio 5
  engine.advance(0.005);
  const r3 = engine.play('slash');          // prio 6
  engine.advance(0.005);
  const r4 = engine.play('cast');           // prio 7
  check('보이스 4채널 채움', r1.ok && r2.ok && r3.ok && r4.ok && engine.activeVoices() === 4);
  engine.advance(0.005);
  const r5 = engine.play('metalHit');       // prio 7 → 최저 footstep(2) 스틸
  check('풀 가득 → 최저 우선순위(footstep) 자동 스틸', r5.ok === true && r5.stolen === true && r5.stolenVoice && r5.stolenVoice.sfx === 'footstep' && r5.stolenVoice.priority === 2 && engine.activeVoices() === 4);
  check('스틸 카운터 incremented', engine.stats.stolen === 1 && engine.stats.voicesStolen === 1);
  // 이제 모두 prio ≥5 → prio 4(potion) 는 거절
  engine.advance(0.005);
  const low = engine.play('potion');        // prio 4 < 최저 5
  check('새 우선순위 < 최저 우선순위 → voice-limit 거절 · 보이스 유지', low.ok === false && low.reason === 'voice-limit' && low.maxVoices === 4 && low.lowestPriority === 5 && low.incomingPriority === 4 && engine.activeVoices() === 4);
  // 동일 우선순위 → 최고령 스틸 (tie)
  engine.advance(2); // 전부 만료
  engine.advance(2);
  engine.advance(2);
  check('advance 후 보이스 0', engine.activeVoices() === 0);
  engine.advance(1);
  const t1 = engine.play('slash');  // prio 6, clock A
  engine.advance(0.01);
  const t2 = engine.play('bowShot'); // prio 6, clock B
  engine.advance(0.01);
  const t3 = engine.play('slash', { force: true }); // prio 6, 풀 아님 (3<4)
  engine.advance(0.01);
  const t4 = engine.play('bowShot', { force: true });
  engine.advance(0.01);
  check('동일 우선순위 4채널', t1.ok && t2.ok && t3.ok && t4.ok && engine.activeVoices() === 4);
  const oldest = engine.getState().voices.reduce((a, b) => (a.startMs <= b.startMs ? a : b));
  const tieSteal = engine.play('slash', { force: true }); // prio 6 == 최저 6 → 최고령 스틸
  check('동일 우선순위 포화 → 가장 오래된 보이스 스틸', tieSteal.ok === true && tieSteal.stolen === true && tieSteal.stolenVoice && tieSteal.stolenVoice.startMs === oldest.startMs && engine.activeVoices() === 4);
  // setMaxVoices 축소
  const nv = engine.setMaxVoices(2);
  check('setMaxVoices(2) → 초과 보이스 즉시 회수', nv === 2 && engine.activeVoices() === 2 && engine.maxVoices === 2);
  check('볼륨 상한 클램프 setMaxVoices(99) → 32', engine.setMaxVoices(99) === 32);
  engine.dispose();
}
{
  // 기본 16채널 — 16개 채운 뒤 17번째 스틸 실증
  const { engine } = boot();
  engine.unlock();
  let filled = 0;
  const cycle = ['slash', 'metalHit', 'bowShot', 'hit', 'cast', 'crit'];
  for (let i = 0; i < 16; i += 1) {
    engine.advance(0.001);
    const r = engine.play(cycle[i % cycle.length], { force: true, volume: 0.5 });
    if (r.ok) filled += 1;
  }
  check('기본 maxVoices 16 · 16채널 채움', engine.maxVoices === 16 && filled === 16 && engine.activeVoices() === 16);
  engine.advance(0.001);
  const over = engine.play('bossRoar', { force: true }); // prio 10 > 최저 5(hit) 등
  check('17번째 고우선순위 → 스틸 후 16 유지', over.ok === true && over.stolen === true && engine.activeVoices() === 16);
  engine.dispose();
}

/* ════════════════════════════════════════════════════════════════════════════
   6. 5개 존 동적 BGM 크로스페이드 (곡선 일치 · 누수 0 · 인터럽트)
   ════════════════════════════════════════════════════════════════════════════ */
{
  const { ctx, engine } = boot();
  engine.unlock();
  // 첫 존 즉시 시작
  const first = engine.setZone('arden_town');
  check('첫 setZone → 즉시 시작(아르덴) · 게인 1', first.ok && first.immediate === true && first.duration === 0 && engine.getBgmState().activeTracks.join(',') === 'arden_town' && engine.getBgmState().gains.arden_town === 1);
  check('BGM 패드 오실레이터 3 · 노트 스케줄 > 0', ctx.log.oscillators.length >= 3 && engine.stats.bgmNotesScheduled > 0 && engine.stats.bgmTracksCreated === 1);
  check('활성 트랙 게인 노드 1개(bgmBus 직결)', liveTrackGains(ctx).length === 1 && liveTrackGains(ctx)[0].gain.value === 1);
  // 알 수 없는 존
  const badZone = engine.setZone('atlantis');
  check('미지 존 → unknown-zone · 상태 불변', badZone.ok === false && badZone.reason === 'unknown-zone' && engine.getBgmState().currentZone === 'arden_town');
  // 같은 존 재호출 no-op
  const same = engine.setZone('arden_town');
  check('같은 존 재호출 → changed false · 새 페이드 없음', same.ok === true && same.changed === false && engine.getBgmState().fade === null && engine.stats.bgmCrossfadesStarted === 0);
  // 크로스페이드 (equalPower 1.5s)
  const sw = engine.setZone('boss_azgorath', { fadeSeconds: 1.5, curve: 'equalPower' });
  check('존 전환 1.5s equalPower 페이드 시작', sw.ok === true && sw.from === 'arden_town' && sw.zone === 'boss_azgorath' && sw.duration === 1.5 && sw.curve === 'equalPower' && engine.stats.bgmCrossfadesStarted === 1);
  check('페이드 곡선 AudioParam.setValueCurveAtTime 예약 2건', ctx.log.curveCalls.length === 2 && ctx.log.curveCalls.every((c) => c.curve.length === CROSSFADE_CURVE_POINTS && near(c.dur, 1.5, 1e-9)));
  check('from 곡선 1→0 · to 곡선 0→1', ctx.log.curveCalls[0].curve[0] === 1 && ctx.log.curveCalls[0].curve[31] === 0 && ctx.log.curveCalls[1].curve[0] === 0 && ctx.log.curveCalls[1].curve[31] === 1);
  // 페이드 중 곡선 일치 검증 (0.05s 스텝)
  let curveMatch = true;
  let eqPowerOk = true;
  let monotone = true;
  let prevOut = 2; let prevIn = -1;
  for (let i = 0; i < 14; i += 1) { // 14×0.05 = 0.70s
    engine.advance(0.05);
    const g = engine.getBgmState().gains;
    const p = (i + 1) * 0.05 / 1.5;
    const exp = evaluateCrossfade(p, 'equalPower');
    if (!near(g.arden_town, exp.out, 1e-9) || !near(g.boss_azgorath, exp.in, 1e-9)) curveMatch = false;
    if (!near(g.arden_town ** 2 + g.boss_azgorath ** 2, 1, 1e-9)) eqPowerOk = false;
    if (!(g.arden_town <= prevOut && g.boss_azgorath >= prevIn)) monotone = false;
    prevOut = g.arden_town; prevIn = g.boss_azgorath;
  }
  check('페이드 중 gains = evaluateCrossfade(equalPower) 일치', curveMatch);
  check('페이드 중 out²+in²=1 유지', eqPowerOk);
  check('페이드 중 단조 감소/증가', monotone);
  const mid = engine.getBgmState();
  check('중간 활성 트랙 2개 · fade 메타(progress 0.4667)', mid.activeTracks.length === 2 && mid.fade && near(mid.fade.progress, 0.7 / 1.5, 1e-6));
  // 완료
  engine.advance(0.85); // 누적 1.55s > 1.5s
  const done = engine.getBgmState();
  check('완료 후 이전 트랙 게인 정확히 0', done.fade === null && done.gains.arden_town === 0 && done.gains.boss_azgorath === 1);
  check('완료 후 활성 트랙 1개(보스) · 이전 트랙 맵 제거', done.activeTracks.join(',') === 'boss_azgorath' && done.activeTrackCount === 1);
  check('완료 후 이전 트랙 패드 stop · 게인 disconnect', ctx.log.oscillators.some((o) => o.stopped !== null && o.stopped !== undefined) && engine.stats.bgmTracksDisposed === 1 && engine.stats.bgmCrossfadesCompleted === 1);
  const live = liveTrackGains(ctx);
  check('누수 0: bgmBus 직결 활성 트랙 게인 1개 · 값 1', live.length === 1 && live[0].gain.value === 1);
  // linear — out+in=1
  const lin = engine.setZone('catacomb', { fadeSeconds: 1.2, curve: 'linear' });
  check('linear 1.2s 페이드', lin.ok === true && lin.duration === 1.2 && lin.curve === 'linear');
  let linOk = true;
  for (let i = 0; i < 24; i += 1) {
    engine.advance(0.05);
    const g = engine.getBgmState().gains;
    if (!near(g.boss_azgorath + g.catacomb, 1, 1e-9)) linOk = false;
  }
  check('linear: out+in = 1 전 구간', linOk);
  const linDone = engine.getBgmState();
  check('linear 완료 → 보스 0 · 카타콤 1 · 누수 0', linDone.fade === null && linDone.gains.boss_azgorath === 0 && linDone.gains.catacomb === 1 && liveTrackGains(ctx).length === 1);
  // exponential
  const ex = engine.setZone('cutscene', { fadeSeconds: 2.0, curve: 'exponential' });
  check('exponential 2.0s(상한 클램프 통과)', ex.ok && ex.duration === 2.0 && ex.curve === 'exponential');
  engine.advance(1.0);
  const exMid = engine.getBgmState().gains;
  check('exponential 중앙: out=in<0.5 · 일치', near(exMid.catacomb, evaluateCrossfade(0.5, 'exponential').out, 1e-9) && near(exMid.cutscene, evaluateCrossfade(0.5, 'exponential').in, 1e-9) && exMid.catacomb < 0.5);
  engine.advance(1.05);
  const exDone = engine.getBgmState();
  check('exponential 완료 → 이전 0 · 컷신 1', exDone.fade === null && exDone.gains.catacomb === 0 && exDone.gains.cutscene === 1 && liveTrackGains(ctx).length === 1);
  // 클램프: 0.2 → 1.2 · 9 → 2.0 ; 기본값(트랙별)
  const cl1 = engine.setZone('arden_town', { fadeSeconds: 0.2 });
  check('fadeSeconds 0.2 → 하한 1.2s 클램프 · 아르덴', cl1.ok && cl1.duration === 1.2);
  engine.advance(1.25);
  const cl2 = engine.setZone('field_combat', { fadeSeconds: 9 });
  check('fadeSeconds 9 → 상한 2.0s 클램프 · 필드', cl2.ok && cl2.duration === 2.0);
  engine.advance(2.05);
  const cl3 = engine.setZone('arden_town');
  check('기본값은 도착 트랙의 crossfadeMs(아르덴 1.6s)', cl3.ok && cl3.duration === 1.6);
  // 페이드 중 같은 목표 재요청 → pending
  const pendingSame = engine.setZone('arden_town');
  check('페이드 목표와 같은 존 재요청 → pending · changed false', pendingSame.ok === true && pendingSame.pending === true && pendingSame.changed === false);
  engine.advance(1.7);
  // 인터럽트
  engine.setZone('catacomb', { fadeSeconds: 1.8 }); // 아르덴 → 카타콤 시작
  engine.advance(0.8);
  const disposedBefore = engine.stats.bgmTracksDisposed;
  const intr = engine.setZone('boss_azgorath', { fadeSeconds: 1.4 });
  check('인터럽트: 진행 중이던 트랙에서 새 페이드(from=카타콤)', intr.ok && intr.from === 'catacomb' && intr.zone === 'boss_azgorath' && intr.duration === 1.4 && engine.stats.bgmInterrupts === 1);
  const intrState = engine.getBgmState();
  check('인터럽트 직후 이전-이전(아르덴) 즉시 회수 · 게인 0', intrState.gains.arden_town === 0 && engine.stats.bgmTracksDisposed === disposedBefore + 1 && intrState.activeTracks.length === 2 && intrState.activeTracks.includes('catacomb') && intrState.activeTracks.includes('boss_azgorath'));
  engine.advance(1.45);
  const intrDone = engine.getBgmState();
  check('인터럽트 페이드 완료 → 보스만 활성 · 게인 1 · 누수 0', intrDone.fade === null && intrDone.activeTracks.join(',') === 'boss_azgorath' && intrDone.gains.boss_azgorath === 1 && intrDone.gains.catacomb === 0 && liveTrackGains(ctx).length === 1 && liveTrackGains(ctx)[0].gain.value === 1);
  // 반복 크로스페이드 20회 무누수
  const zones = BGM_ZONES.slice();
  for (let i = 0; i < 20; i += 1) {
    const z = zones[(i + 1) % zones.length];
    const res = engine.setZone(z, { fadeSeconds: 1.2 });
    if (!res.ok) check('반복 전환 실패 ' + z, false);
    engine.advance(1.25);
  }
  check('20회 반복 크로스페이드 후에도 활성 트랙 1개 · 누수 0', liveTrackGains(ctx).length === 1 && engine.getBgmState().activeTracks.length === 1 && engine.stats.bgmTracksCreated === engine.stats.bgmTracksDisposed + 1);
  check('BGM 노트 스케줄 계속 증가', engine.stats.bgmNotesScheduled > 200);
  engine.dispose();
}
{
  // 언락 전 deferred → 언락 시 자동 시작 / 폰트: setZone 은 unlocked 아니면 deferred
  const { engine } = boot();
  const d = engine.setZone('cutscene');
  check('언락 전 setZone → deferred', d.ok === true && d.deferred === true && engine.getBgmState().activeTrackCount === 0 && engine.getBgmState().desiredZone === 'cutscene');
  engine.unlock();
  const st = engine.getBgmState();
  check('언락 후 컷신 자동 시작 · 게인 1', st.activeTracks.join(',') === 'cutscene' && st.gains.cutscene === 1);
  engine.dispose();
}

/* ════════════════════════════════════════════════════════════════════════════
   7. 가시성 일시정지/복귀 · 바인더 · 복합 파사드
   ════════════════════════════════════════════════════════════════════════════ */
{
  const { ctx, engine } = boot();
  engine.unlock();
  engine.setZone('arden_town');
  engine.advance(0.2);
  const notesBefore = engine.stats.bgmNotesScheduled;
  const hid = engine.handleVisibility('hidden');
  check('hidden → suspended · ctx.suspend 1 · bgPauses 1', hid === true && engine.unlockState === 'suspended' && ctx.log.suspends === 1 && ctx.state === 'suspended' && engine.stats.bgPauses === 1 && engine.isUnlocked() === false);
  engine.advance(1.0);
  check('일시정지 중 BGM 시간 동결(노트 스케줄 0증가) · play locked', engine.stats.bgmNotesScheduled === notesBefore && engine.play('hit').reason === 'locked');
  const vis = engine.handleVisibility('visible');
  check('visible → 복귀 재개 · unlocked · ctx.resume · bgResumes 1', vis === true && engine.unlockState === 'unlocked' && ctx.state === 'running' && ctx.log.resumes === 2 && engine.stats.bgResumes === 1);
  engine.advance(0.5);
  check('복귀 후 노트 스케줄 재개', engine.stats.bgmNotesScheduled > notesBefore);
  check('visible 재호출(이미 복귀) → false', engine.handleVisibility('visible') === false);
  // hidden 중복·미언락
  engine.dispose();
  const { engine: e2 } = boot();
  check('미언락 상태 hidden → false (부작용 없음)', e2.handleVisibility('hidden') === false && e2.unlockState === 'locked');
  e2.dispose();
  // suspend throw 안전
  const { engine: e3 } = boot({}, { suspendMode: 'throw' });
  e3.unlock();
  const h3 = e3.handleVisibility('hidden');
  check('ctx.suspend throw → 예외 없이 상태 suspended', h3 === true && e3.unlockState === 'suspended');
  e3.dispose();
}
{
  // bindIosUnlock — 가짜 타깃
  function fakeTarget() {
    const listeners = new Map();
    return {
      listeners,
      addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); },
      removeEventListener(type, fn) { if (listeners.has(type)) listeners.get(type).delete(fn); },
      count() { let n = 0; listeners.forEach((s) => { n += s.size; }); return n; },
      dispatch(type, ev) { const s = listeners.get(type); if (!s) return; let r; for (const fn of Array.from(s)) r = fn(ev || { type }); return r; },
    };
  }
  check('bindIosUnlock: null 엔진/타깃 → null', bindIosUnlock(null, fakeTarget()) === null && bindIosUnlock(createAudioEngineV48({}), null) === null);
  const { ctx, engine } = boot();
  engine.setZone('field_combat');
  const t = fakeTarget();
  let unlockedEv = null;
  const binder = bindIosUnlock(engine, t, { events: ['pointerdown', 'touchstart', 'touchend', 'keydown', 'click'], onUnlock: (ev) => { unlockedEv = ev; } });
  check('bindIosUnlock: 5개 이벤트 바인딩 · active', t.count() === 5 && binder.active === true);
  const ev = { type: 'pointerdown' };
  const ret = t.dispatch('pointerdown', ev);
  check('첫 pointerdown → unlock · 무음 펄스 · unlocked', ret === true && engine.isUnlocked() === true && engine.stats.silentUnlockPulses === 1 && engine.getBgmState().activeTracks.join(',') === 'field_combat');
  check('onUnlock 1회 · 리스너 자동 해제(teardown)', unlockedEv === ev && t.count() === 0 && binder.active === false && binder.unlocked === true);
  check('해제 후 재 dispatch → 무시', t.dispatch('pointerdown') === undefined);
  engine.dispose();

  // 비동기 언락: 성공 전까지 리스너 유지 → resolve 후 해제
  const asyncBoot = boot({}, { resumeMode: 'async' });
  const t2 = fakeTarget();
  let cnt2 = 0;
  const b2 = bindIosUnlock(asyncBoot.engine, t2, { onUnlock: () => { cnt2 += 1; } });
  t2.dispatch('touchstart', { type: 'touchstart' });
  check('비동기: pending 동안 리스너 유지 · onUnlock 미호출', t2.count() === 5 && b2.active === true && cnt2 === 0);
  asyncBoot.ctx.log.resumeControl.resolve();
  await Promise.resolve(); await flush();
  check('resolve 후 onUnlock 1회 · 리스너 해제', cnt2 === 1 && t2.count() === 0 && b2.active === false);
  b2.disconnect();
  asyncBoot.engine.dispose();

  // 실패 → 리스너 유지 → 재시도 성공
  const retryCtx = createMockAudioContext({ resumeMode: 'reject' });
  const retryEngine = createAudioEngineV48({ audioContext: retryCtx });
  const t3 = fakeTarget();
  let cnt3 = 0;
  const b3 = bindIosUnlock(retryEngine, t3, { onUnlock: () => { cnt3 += 1; } });
  t3.dispatch('pointerdown');
  await flush();
  check('resume 거절 → 리스너 유지(재시도 가능) · onUnlock 0', t3.count() === 5 && b3.active === true && cnt3 === 0 && retryEngine.isUnlocked() === false);
  // 재시도 성공하도록 mock 교체
  retryCtx.resume = function () { retryCtx.state = 'running'; return Promise.resolve(); };
  t3.dispatch('pointerdown');
  check('재시도 성공 → onUnlock 1회 · 리스너 해제', cnt3 === 1 && t3.count() === 0 && b3.active === false && retryEngine.isUnlocked() === true);
  retryEngine.dispose();

  // keepAfterUnlock · disconnect
  const kb = boot();
  const t4 = fakeTarget();
  const b4 = bindIosUnlock(kb.engine, t4, { keepAfterUnlock: true });
  t4.dispatch('pointerdown');
  check('keepAfterUnlock: 언락 후에도 리스너 유지 · onUnlock 1회', b4.active === true && kb.engine.isUnlocked() === true);
  t4.dispatch('pointerdown');
  check('두 번째 제스처 — unlock 재호출해도 resume 추가 호출 0', kb.ctx.log.resumes === 1);
  check('disconnect → 리스너 제거', b4.disconnect() === true && t4.count() === 0 && b4.disconnect() === false);
  kb.engine.dispose();
}
{
  // bindVisibilityPause — 가짜 문서
  function fakeDoc() {
    const listeners = new Map();
    return {
      hidden: false, visibilityState: 'visible',
      addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); },
      removeEventListener(type, fn) { if (listeners.has(type)) listeners.get(type).delete(fn); },
      count() { let n = 0; listeners.forEach((s) => { n += s.size; }); return n; },
      dispatch(type) { const s = listeners.get(type); if (s) for (const fn of Array.from(s)) fn({ type }); },
    };
  }
  check('bindVisibilityPause: null 입력 → null', bindVisibilityPause(null, fakeDoc()) === null && bindVisibilityPause(createAudioEngineV48({}), null) === null);
  const { ctx, engine } = boot();
  engine.unlock();
  engine.setZone('catacomb');
  const doc = fakeDoc();
  let pauses = 0; let resumes = 0;
  const vb = bindVisibilityPause(engine, doc, { onPause: () => { pauses += 1; }, onResume: () => { resumes += 1; } });
  check('visibilitychange 리스너 1개 등록', doc.count() === 1 && vb.active === true);
  doc.hidden = true; doc.visibilityState = 'hidden';
  doc.dispatch('visibilitychange');
  check('hidden 이벤트 → 엔진 suspended · onPause 1 · ctx.suspend 1', engine.unlockState === 'suspended' && ctx.state === 'suspended' && pauses === 1 && ctx.log.suspends === 1 && engine.stats.bgPauses === 1);
  doc.hidden = false; doc.visibilityState = 'visible';
  doc.dispatch('visibilitychange');
  check('visible 이벤트 → 엔진 재개 · onResume 1 · ctx.resume', engine.unlockState === 'unlocked' && ctx.state === 'running' && resumes === 1 && engine.stats.bgResumes === 1);
  // 문자열 직접 trigger
  const st = vb.trigger('hidden');
  check('trigger("hidden") 직접 호출 → suspended', st === true && engine.unlockState === 'suspended');
  vb.trigger('visible');
  check('trigger("visible") → unlocked', engine.unlockState === 'unlocked');
  check('disconnect → 리스너 제거 · 이후 trigger 무시', vb.disconnect() === true && doc.count() === 0 && vb.trigger('hidden') === false && vb.disconnect() === false);
  engine.dispose();
}
{
  // createSpatialAudioSystem — 복합 파사드
  const ctx = createMockAudioContext();
  const target = { addEventListener() {}, removeEventListener() {}, addEventListenerCalls: 0 };
  const doc = { hidden: false, visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  const sys = createSpatialAudioSystem({ audioContext: ctx, target, doc, maxVoices: 8 });
  check('파사드: 엔진·바인더 2개 생성', !!sys.engine && !!sys.unlockBinder && !!sys.visibilityBinder && sys.engine.maxVoices === 8);
  check('파사드: unlock → 재생·존 전환 위임', sys.unlock() === true && sys.play('slash').ok === true && sys.setZone('arden_town').ok === true && sys.advance(0.1) === 1);
  check('파사드: 볼륨 위임', sys.setBgmVolume(0.4) === 0.4 && sys.setSfxVolume(0.6) === 0.6 && sys.setBgmMuted(true) === true && sys.setSfxMuted(true) === true && sys.setMuted(true) === true);
  check('파사드: getState/getBgmState', sys.getState().moduleId === MODULE_ID && sys.getBgmState().currentZone === 'arden_town');
  check('파사드: dispose → 엔진 종료 · 멱등', sys.dispose() === true && sys.engine.isDisposed() === true && sys.dispose() === true && sys.engine.stats.disposeCalls === 2 && ctx.log.closes === 1);
}

/* ════════════════════════════════════════════════════════════════════════════
   8. 하이브리드 샘플 로드 — 실패 시 절차 합성 즉시 폴백
   ════════════════════════════════════════════════════════════════════════════ */
{
  const { ctx, engine } = boot();
  engine.unlock();
  const calls = [];
  const fetchMock = async (url) => {
    calls.push(url);
    if (url === '/ok-sound') return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(16) };
    if (url === '/net-error') throw new Error('network down');
    if (url === '/decode-fail') return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(16) };
    if (url === '/no-ab') return { ok: true, status: 200 };
    return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
  };
  const decodeMock = (arr) => {
    if (arr && arr.byteLength === 16 && calls.includes('/decode-fail') && calls.lastIndexOf('/decode-fail') > calls.lastIndexOf('/ok-sound')) throw new Error('bad audio bytes');
    return { duration: 0.4, sample: true };
  };
  const report = await engine.loadSamplePack([
    { name: 'slash', url: '/missing-404' },
    { name: 'crit', url: '/ok-sound' },
    { name: 'bogus', url: '/whatever' },
    { name: 'potion', url: '' },
    { name: 'cast', url: '/net-error' },
  ], { fetch: fetchMock, decode: decodeMock });
  check('loadSamplePack: 절대 reject 안 함 · ok true', report.ok === true && report.results.length === 5);
  check('404 → procedural 즉시 폴백(reason http-404)', report.results[0].name === 'slash' && report.results[0].status === 'procedural' && report.results[0].reason === 'http-404');
  check('성공 샘플 → sample 등록', report.results[1].name === 'crit' && report.results[1].status === 'sample');
  check('미지 SFX → unknown-sfx', report.results[2].status === 'unknown-sfx');
  check('URL 없음 → procedural(no-url)', report.results[3].status === 'procedural' && report.results[3].reason === 'no-url');
  check('네트워크 오류 → procedural(network down)', report.results[4].status === 'procedural' && report.results[4].reason === 'network down');
  check('집계: sample 1 · procedural 3 · stats 1/3', report.sampleCount === 1 && report.proceduralCount === 3 && engine.stats.sampleLoadSuccesses === 1 && engine.stats.sampleLoadFailures === 3);
  engine.advance(2);
  const samplePlay = engine.play('crit');
  check('샘플 등록 SFX → BufferSource 샘플 재생(source sample)', samplePlay.ok === true && samplePlay.source === 'sample' && ctx.log.sources.some((s) => s.buffer && s.buffer.sample === true && s.started !== null));
  engine.advance(2);
  const fbPlay = engine.play('slash');
  check('로드 실패 SFX → 절차 합성으로 즉시 소리(ok · procedural)', fbPlay.ok === true && fbPlay.source === 'procedural' && fbPlay.voices >= 1);
  engine.advance(2);
  // decode 실패
  const rep2 = await engine.loadSamplePack({ hit: '/decode-fail' }, { fetch: fetchMock, decode: () => Promise.reject(new Error('decode boom')) });
  check('decode 거절 → procedural(decode-failed) · 계속 진행', rep2.results[0].status === 'procedural' && rep2.results[0].reason === 'decode-failed');
  // arrayBuffer 없음
  const rep3 = await engine.loadSamplePack([{ name: 'hit', url: '/no-ab' }], { fetch: fetchMock, decode: decodeMock });
  check('arrayBuffer 없음 → procedural(no-arrayBuffer)', rep3.results[0].status === 'procedural' && rep3.results[0].reason === 'no-arrayBuffer');
  // ctx.decodeAudioData 경로 (커스텀 decode 없이)
  const rep4 = await engine.loadSamplePack({ hit: '/ok-sound' }, { fetch: fetchMock });
  check('ctx.decodeAudioData 성공 경로 → sample · decodes 1', rep4.results[0].status === 'sample' && ctx.log.decodes === 1);
  // ctx.decodeAudioData reject 경로
  ctx.decodeMode = 'reject';
  const rep5 = await engine.loadSamplePack({ hit: '/ok-sound' }, { fetch: fetchMock });
  check('ctx.decodeAudioData reject → procedural(decode-failed)', rep5.results[0].status === 'procedural' && rep5.results[0].reason === 'decode-failed');
  ctx.decodeMode = 'ok';
  // fetch 미지원
  const rep6 = await engine.loadSamplePack({ hit: '/x' }, { fetch: null, decode: decodeMock });
  check('fetch 함수 없음 → throw 없이 procedural', rep6.ok === true && rep6.results[0].status === 'procedural');
  // registerSample 검증
  check('registerSample: 유효 true · 미지/널 false', engine.registerSample('hit', { duration: 0.2, custom: true }) === true && engine.registerSample('nope', { duration: 0.2 }) === false && engine.registerSample('hit', null) === false);
  // 샘플 시작 예외 시 절차 합성 폴백
  engine.registerSample('bossRoar', { duration: 0.5, __throwStart: true });
  engine.advance(2);
  const fallbackPlay = engine.play('bossRoar', { force: true });
  check('샘플 BufferSource 시작 예외 → 절차 합성 폴백(ok · procedural · 보이스 생존)', fallbackPlay.ok === true && fallbackPlay.source === 'procedural');
  // 입력 배열/객체 형태 모두
  const rep7 = await engine.loadSamplePack({ crit: '/ok-sound' }, { fetch: fetchMock, decode: decodeMock });
  check('소스 맵 객체 형태 지원', rep7.ok === true && rep7.results[0].name === 'crit' && rep7.results[0].status === 'sample');
  engine.dispose();
}

/* ════════════════════════════════════════════════════════════════════════════
   9. 볼륨·음소거 · dispose 멱등 · 상태 스냅샷
   ════════════════════════════════════════════════════════════════════════════ */
{
  const { ctx, engine } = boot();
  engine.unlock();
  const b = busOf(ctx);
  engine.setBgmVolume(0.3);
  engine.setSfxVolume(0.6);
  check('BGM/SFX 독립 볼륨 → 버스 게인 반영', engine.bgmVolume === 0.3 && engine.sfxVolume === 0.6 && near(b.bgm.gain.value, 0.3, 1e-9) && near(b.sfx.gain.value, 0.6, 1e-9) && near(b.master.gain.value, 0.8, 1e-9));
  engine.setBgmMuted(true);
  check('BGM 음소거 → bgmBus 0 · SFX 유지 · 저장 볼륨 보존', b.bgm.gain.value === 0 && near(b.sfx.gain.value, 0.6, 1e-9) && engine.bgmVolume === 0.3 && engine.bgmMuted === true);
  engine.setSfxMuted(true);
  check('SFX 음소거 → sfxBus 0 · 저장 볼륨 보존', b.sfx.gain.value === 0 && engine.sfxVolume === 0.6);
  engine.setBgmMuted(false);
  check('BGM 음소거 해제 → 0.3 복원 · SFX 는 여전히 0', near(b.bgm.gain.value, 0.3, 1e-9) && b.sfx.gain.value === 0);
  engine.setSfxMuted(false);
  check('SFX 해제 → 0.6 복원', near(b.sfx.gain.value, 0.6, 1e-9));
  engine.setMuted(true);
  check('마스터 음소거 → masterGain 0 · 버스 볼륨 유지', b.master.gain.value === 0 && near(b.bgm.gain.value, 0.3, 1e-9) && near(b.sfx.gain.value, 0.6, 1e-9));
  engine.setMuted(false);
  check('마스터 해제 → 0.8 복원', near(b.master.gain.value, 0.8, 1e-9));
  check('볼륨 클램프 0..1 · NaN 무시', engine.setBgmVolume(5) === 1 && engine.setBgmVolume(-2) === 0 && engine.setBgmVolume(NaN) === 0 && engine.setSfxVolume(9) === 1 && engine.setMasterVolume(NaN) === 0.8);
  // getState 스냅샷
  engine.setZone('arden_town');
  engine.setZone('field_combat', { fadeSeconds: 1.5 });
  engine.advance(0.5);
  engine.play('slash', { x: 4, z: 2, force: true });
  const st = engine.getState();
  let json = '';
  let jsonOk = true;
  try { json = JSON.stringify(st); } catch { jsonOk = false; }
  check('getState JSON 직렬화 가능 · 순환 없음', jsonOk && json.length > 100);
  const finiteNums = (obj, depth = 0) => {
    if (depth > 6) return true;
    if (typeof obj === 'number') return Number.isFinite(obj);
    if (!obj || typeof obj !== 'object') return true;
    for (const k of Object.keys(obj)) if (!finiteNums(obj[k], depth + 1)) return false;
    return true;
  };
  check('getState 모든 수 유한', finiteNums(st));
  check('getState 스냅샷 필드(보이스·fade·stats·unlockHistory)', st.unlockState === 'unlocked' && Array.isArray(st.voices) && st.voices.length === 1 && st.bgm.fade && st.bgm.fade.from === 'arden_town' && st.bgm.fade.to === 'field_combat' && st.stats && Array.isArray(st.unlockHistory) && st.listener && typeof st.listener.x === 'number');
  check('getStats 별칭 · stats 직접 동등', engine.getStats().played === engine.stats.played);
  // dispose 멱등 (보이스·페이드 중)
  const createdBefore = engine.stats.bgmTracksCreated;
  const d1 = engine.dispose();
  check('dispose 1회 → true · disposed · ctx.close 1 · 상태 closed', d1 === true && engine.isDisposed() === true && ctx.log.closes === 1 && engine.unlockState === 'closed' && engine.activeVoices() === 0);
  check('dispose: 모든 BGM 트랙 회수(활성 0 · 생성=회수)', engine.getBgmState().activeTrackCount === 0 && engine.stats.bgmTracksDisposed === createdBefore && engine.getStats().bgmTracksDisposed === createdBefore);
  check('dispose: bgmBus 직결 활성 트랙 게인 0 (누수 0)', liveTrackGains(ctx).length === 0);
  check('dispose 후 play → disposed · setZone → disposed · unlock false', engine.play('hit').reason === 'disposed' && engine.setZone('cutscene').reason === 'disposed' && engine.unlock() === false && engine.advance(1) === 0);
  const snapshotAfter1 = JSON.stringify(Object.assign({}, engine.stats, { disposeCalls: 0 }));
  const d2 = engine.dispose();
  const d3 = engine.dispose();
  const snapshotAfter3 = JSON.stringify(Object.assign({}, engine.stats, { disposeCalls: 0 }));
  check('dispose 2·3회 멱등 → true · 부작용 0(close 1회 유지 · disposeCalls 외 카운터 불변)', d2 === true && d3 === true && ctx.log.closes === 1 && engine.stats.disposeCalls === 3 && snapshotAfter1 === snapshotAfter3 && engine.isDisposed() === true);
  check('dispose 후 getState 호출 안전', engine.getState().disposed === true && engine.getBgmState().activeTrackCount === 0);
  // dispose 예외 0 with pending fade
  const { engine: e4 } = boot();
  e4.unlock();
  e4.setZone('arden_town');
  e4.setZone('boss_azgorath', { fadeSeconds: 1.5 });
  e4.advance(0.3);
  let threw = false;
  try { e4.dispose(); e4.dispose(); } catch { threw = true; }
  check('페이드 도중 dispose — 예외 0 · 활성 트랙 0', !threw && e4.isDisposed() && e4.getBgmState().activeTrackCount === 0);
}
{
  // 옵션 객체 불변
  const opts = { maxVoices: 8, masterVolume: 0.5, bgmVolume: 0.4, sfxVolume: 0.7, cooldownMs: 40 };
  const snapshot = JSON.stringify(opts);
  const e = createAudioEngineV48(opts);
  e.unlock(); e.play('hit'); e.advance(1); e.dispose();
  check('엔진 옵션 객체 불변', JSON.stringify(opts) === snapshot);
}

/* ════════════════════════════════════════════════════════════════════════════ */
console.log(`\nDARKCHOCO AUDIO v4.8 QA — ${pass} PASS · ${fail} FAIL (총 ${pass + fail})`);
process.exit(fail === 0 ? 0 : 1);
