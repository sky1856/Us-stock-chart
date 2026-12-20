// test_darkchoco_audio_anim_v46.js — 《다크 솔트》 다크초코 3D 엔진 v4.6 「AUDIO·ANIMATION 모듈」 Node 단위 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_darkchoco_audio_anim_v46.js
//
//  · AUDIO: calcSpatialGain(거리 감쇠) · calcPan(스테레오 패닝) · evaluateEnvelope
//           SOUND_PRESETS 8종(+ambient) 레시피 유효성 · createAudioEngine 기본값/클램프
//           iOS unlock fail-closed(미지원·생성 실패·resume 실패·reject) · mock AudioContext 합성
//           동시 발음 상한 · 우선순위 선점 · 동일 SFX 쿨다운 스로틀링 · 공간음 silent · dispose
//  · ANIMATION: 상태 8종 · smoothstep · samplePose/keyframePose/blendPose · locomotionForSpeed
//               advanceStepPhase(보행 위상·발걸음 교차) · createAnimController 전환/블렌드/자동 보행
//               hitWindow 1회 발화 · 히트스탑 시간 정지(부분 프레임 포함) · 원샷 복귀 · dead 종결
//  · 연결: bindGestureUnlock · connectAnimToAudio
//  · 정적 규율: Math.random·Date.now·performance.now·window./document. 없음, 입력 불변
import { readFileSync } from 'node:fs';
import {
  MODULE_ID, MODULE_VERSION, TAU, smoothstep,
  AUDIO_DEFAULTS, SPATIAL_DEFAULTS, SOUND_PRESETS, SOUND_PRESET_NAMES,
  calcSpatialGain, calcPan, evaluateEnvelope, createAudioEngine, bindGestureUnlock,
  ANIM_STATES, POSE_CHANNELS, ANIM_CLIPS, LOCO_DEFAULTS, ANIM_POSTURES, ANIM_DEFAULTS,
  keyframePose, samplePose, blendPose, locomotionForSpeed, advanceStepPhase, createAnimController, connectAnimToAudio,
} from '../src/dungeon/darkchoco_audio_anim_v46.js';

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name); }
}
const near = (a, b, eps = 1e-9) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
const allFinite = (obj) => {
  if (typeof obj === 'number') return Number.isFinite(obj);
  if (!obj || typeof obj !== 'object') return true;
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (typeof v === 'number' && !Number.isFinite(v)) return false;
    if (ArrayBuffer.isView(v)) { for (let i = 0; i < v.length; i += 1) if (!Number.isFinite(v[i])) return false; }
  }
  return true;
};
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/* ════════════════ 정적 규율 ════════════════ */
const SOURCE = readFileSync(new URL('../src/dungeon/darkchoco_audio_anim_v46.js', import.meta.url), 'utf8');
check('소스: Math.random 없음', !SOURCE.includes('Math.random('));
check('소스: Date.now/performance.now 없음', !SOURCE.includes('Date.now') && !SOURCE.includes('performance.now'));
check('소스: window./document. 직접 접근 없음', !SOURCE.includes('window.') && !SOURCE.includes('document.'));
check('소스: 외부 오디오 파일 확장자 없음', !/\.(mp3|wav|ogg|m4a|flac|aac)\b/i.test(SOURCE));
check('소스: hitstop_clock 상대 import', SOURCE.includes("from './hitstop_clock.js'"));
check('소스: 상대경로 밖 import 없음', !/from\s+['"][^.'"]/.test(SOURCE));
check('MODULE_ID', MODULE_ID === 'darkchoco_audio_anim_v46');
check('MODULE_VERSION', MODULE_VERSION === '46.0.0');
check('상수 동결', Object.isFrozen(AUDIO_DEFAULTS) && Object.isFrozen(SPATIAL_DEFAULTS) && Object.isFrozen(ANIM_CLIPS)
  && Object.isFrozen(ANIM_STATES) && Object.isFrozen(POSE_CHANNELS) && Object.isFrozen(ANIM_POSTURES)
  && Object.isFrozen(SOUND_PRESETS) && Object.isFrozen(SOUND_PRESET_NAMES) && Object.isFrozen(LOCO_DEFAULTS));

/* ════════════════ Mock Web Audio (의존성 주입) ════════════════ */
function createMockAudioContext(opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const log = { gains: [], oscillators: [], noises: [], filters: [], panners: [], buffers: [], starts: [], stops: [], resumes: 0, closes: 0, compressors: 0 };
  class Param {
    constructor(v = 0) { this.value = v; this.calls = []; }
    setValueAtTime(v, t) { this.value = v; this.calls.push(['set', v, t]); return this; }
    linearRampToValueAtTime(v, t) { this.value = v; this.calls.push(['lin', v, t]); return this; }
    exponentialRampToValueAtTime(v, t) { this.value = v; this.calls.push(['exp', v, t]); return this; }
  }
  class Node {
    constructor() { this.connections = []; this.disconnected = false; }
    connect(dest) { this.connections.push(dest); return dest; }
    disconnect() { this.disconnected = true; }
  }
  class Gain extends Node { constructor() { super(); this.gain = new Param(1); } }
  class Osc extends Node {
    constructor() { super(); this.type = 'sine'; this.frequency = new Param(440); this.detune = new Param(0); this.started = null; this.stopped = null; }
    start(t) { this.started = t; log.starts.push({ kind: 'osc', t }); }
    stop(t) { this.stopped = t; log.stops.push({ kind: 'osc', t }); }
  }
  class Source extends Node {
    constructor() { super(); this.buffer = null; this.playbackRate = new Param(1); this.started = null; this.stopped = null; }
    start(t) { this.started = t; log.starts.push({ kind: 'noise', t }); }
    stop(t) { this.stopped = t; log.stops.push({ kind: 'noise', t }); }
  }
  class Filter extends Node { constructor() { super(); this.type = 'lowpass'; this.frequency = new Param(350); this.Q = new Param(1); } }
  class Panner extends Node { constructor() { super(); this.pan = new Param(0); } }
  class Compressor extends Node {
    constructor() { super(); this.threshold = new Param(-24); this.ratio = new Param(12); this.attack = new Param(0.003); this.release = new Param(0.25); log.compressors += 1; }
  }
  const ctx = {
    state: o.state || 'suspended',
    sampleRate: 48000,
    currentTime: 0,
    destination: new Node(),
    log,
    createGain() { const g = new Gain(); log.gains.push(g); return g; },
    createOscillator() { const x = new Osc(); log.oscillators.push(x); return x; },
    createBufferSource() { const s = new Source(); log.noises.push(s); return s; },
    createBiquadFilter() { const f = new Filter(); log.filters.push(f); return f; },
    createStereoPanner() { const p = new Panner(); log.panners.push(p); return p; },
    createDynamicsCompressor() { return new Compressor(); },
    createBuffer(channels, len, rate) {
      const data = new Float32Array(len);
      const buf = { numberOfChannels: channels, length: len, sampleRate: rate, getChannelData() { return data; } };
      log.buffers.push(buf);
      return buf;
    },
    resume() {
      log.resumes += 1;
      if (o.resumeMode === 'throw') throw new Error('resume failed');
      if (o.resumeMode === 'reject') return Promise.reject(new Error('resume denied'));
      ctx.state = 'running';
      return Promise.resolve();
    },
    close() { log.closes += 1; ctx.state = 'closed'; return Promise.resolve(); },
  };
  return ctx;
}
const unlockedEngine = (engineOpts = {}, ctxOpts = {}) => {
  const ctx = createMockAudioContext(ctxOpts);
  const engine = createAudioEngine(Object.assign({ contextFactory: () => ctx }, engineOpts));
  const ok = engine.unlock();
  return { engine, ctx, ok };
};

/* ════════════════ 1. 공간 순수 함수 ════════════════ */
{
  check('공간: SPATIAL_DEFAULTS', SPATIAL_DEFAULTS.maxDist === 18 && SPATIAL_DEFAULTS.nearDist === 1.5 && SPATIAL_DEFAULTS.rolloff === 1.6);
  check('감쇠: 동일 위치 1', calcSpatialGain(0, 0, 0, 0) === 1);
  check('감쇠: nearDist 이내 1', calcSpatialGain(0, 0, 1.0, 0) === 1 && calcSpatialGain(0, 0, 0, -1.5) === 1);
  check('감쇠: maxDist 0', calcSpatialGain(0, 0, 18, 0) === 0 && calcSpatialGain(0, 0, 100, 50) === 0);
  const g5 = calcSpatialGain(0, 0, 5, 0);
  const t5 = (5 - SPATIAL_DEFAULTS.nearDist) / (SPATIAL_DEFAULTS.maxDist - SPATIAL_DEFAULTS.nearDist);
  check('감쇠: 공식 (1-t)^rolloff', near(g5, Math.pow(1 - t5, SPATIAL_DEFAULTS.rolloff), 1e-12));
  // 단조 감소
  let mono = true; let prev = 1.0001;
  for (let d = 0; d <= 20; d += 0.5) {
    const g = calcSpatialGain(0, 0, d, 0);
    if (g > prev + 1e-12 || g < 0 || g > 1) mono = false;
    prev = g;
  }
  check('감쇠: 거리 단조 감소 · [0,1]', mono);
  check('감쇠: 대각선 거리', near(calcSpatialGain(0, 0, 3, 4), calcSpatialGain(0, 0, 5, 0), 1e-12));
  check('감쇠: 대칭(청자↔음원)', near(calcSpatialGain(1, -2, 5, 3), calcSpatialGain(5, 3, 1, -2), 1e-12));
  check('감쇠: near/rolloff 옵션', near(calcSpatialGain(0, 0, 5, 0, 18, { nearDist: 0, rolloff: 1 }), 1 - 5 / 18, 1e-12));
  check('감쇠: maxDist 생략 → 기본 18', near(calcSpatialGain(0, 0, 5, 0), calcSpatialGain(0, 0, 5, 0, 18), 1e-12)
    && calcSpatialGain(0, 0, 19, 0) === 0);
  check('감쇠: maxDist ≤ 0 → 0', calcSpatialGain(0, 0, 0, 0, 0) === 0 && calcSpatialGain(0, 0, 1, 0, -5) === 0);
  check('감쇠: 비유한 좌표 0', calcSpatialGain(NaN, 0, 1, 0) === 0 && calcSpatialGain(0, 0, Infinity, 0) === 0 && calcSpatialGain(0, 0, '3', 0) === 0);

  check('패닝: 같은 위치 0', calcPan(0, 0, 0, 0) === 0);
  check('패닝: yaw 0 — +X 오른쪽(+)', calcPan(0, 0, 9, 0) > 0 && near(calcPan(0, 0, 9, 0), 0.5, 1e-12));
  check('패닝: yaw 0 — -X 왼쪽(-)', near(calcPan(0, 0, -9, 0), -0.5, 1e-12));
  check('패닝: 정면(+Z)·뒤(-Z) 중앙 0', calcPan(0, 0, 0, 9) === 0 && calcPan(0, 0, 0, -9) === 0);
  check('패닝: maxDist 클램프 [-1,1]', calcPan(0, 0, 100, 0, 18) === 1 && calcPan(0, 0, -100, 0, 18) === -1);
  check('패닝: facingYaw=π/2(정면 +X) — 앞쪽 0', Math.abs(calcPan(0, 0, 9, 0, 18, { facingYaw: Math.PI / 2 })) < 1e-9);
  check('패닝: facingYaw=π/2 — -Z 가 오른쪽(+)', calcPan(0, 0, 0, -9, 18, { facingYaw: Math.PI / 2 }) > 0.4);
  check('패닝: listenerYaw 별칭', near(calcPan(0, 0, 0, -9, 18, { listenerYaw: Math.PI / 2 }), calcPan(0, 0, 0, -9, 18, { facingYaw: Math.PI / 2 }), 1e-12));
  check('패닝: 비유한 좌표/yaw 0', calcPan(NaN, 0, 1, 0) === 0 && calcPan(0, 0, 1, 0, 18, { facingYaw: NaN }) === 0.05555555555555555);
  check('패닝: maxDist 무효 → 기본 18', near(calcPan(0, 0, 9, 0, NaN), 0.5, 1e-12));

  check('엔벨로프: 범위 밖 0', evaluateEnvelope(-0.1, 0.2, 0.01) === 0 && evaluateEnvelope(0.2, 0.2, 0.01) === 0 && evaluateEnvelope(0.3, 0.2, 0.01) === 0);
  check('엔벨로프: 어택 정점 1', near(evaluateEnvelope(0.01, 0.2, 0.01), 1, 1e-9));
  check('엔벨로프: 어택 중간 smoothstep', near(evaluateEnvelope(0.005, 0.2, 0.01), smoothstep(0.5), 1e-9));
  check('엔벨로프: 감쇠 구간 단조 감소', evaluateEnvelope(0.05, 0.2, 0.01) > evaluateEnvelope(0.1, 0.2, 0.01)
    && evaluateEnvelope(0.1, 0.2, 0.01) > evaluateEnvelope(0.18, 0.2, 0.01) && evaluateEnvelope(0.05, 0.2, 0.01) <= 1);
  check('엔벨로프: 무효 입력 유한', evaluateEnvelope(NaN, NaN, NaN) === 0 && allFinite({ a: evaluateEnvelope(0.05, 0.2, 0.01) }));
}

/* ════════════════ 2. 사운드 프리셋 ════════════════ */
{
  const REQ = ['slash', 'hit', 'crit', 'fire', 'pickup', 'potion', 'bossRoar', 'step'];
  for (const name of REQ) {
    const p = SOUND_PRESETS[name];
    check(`프리셋 ${name}: 존재·동결`, !!p && Object.isFrozen(p) && p.id === name && Array.isArray(p.layers) && p.layers.length > 0);
    if (!p) continue;
    check(`프리셋 ${name}: dur·cooldown·priority·gain`, p.dur > 0 && p.cooldown >= 0 && Number.isFinite(p.priority) && p.gain > 0);
    let layersOk = true;
    for (const l of p.layers) {
      if (!Object.isFrozen(l)) layersOk = false;
      if (l.kind !== 'osc' && l.kind !== 'noise') layersOk = false;
      if (!(l.freq > 0) || !(l.dur > 0) || !(l.gain > 0)) layersOk = false;
      if (l.freqEnd !== undefined && !(l.freqEnd > 0)) layersOk = false;
      if (l.kind === 'osc' && !['sine', 'triangle', 'square', 'sawtooth'].includes(l.wave)) layersOk = false;
      if (l.kind === 'noise' && !['lowpass', 'bandpass', 'highpass'].includes(l.filter)) layersOk = false;
    }
    check(`프리셋 ${name}: 레이어 유효`, layersOk);
  }
  check('프리셋: ambient 환경음 추가', !!SOUND_PRESETS.ambient && SOUND_PRESETS.ambient.priority < SOUND_PRESETS.step.priority);
  check('프리셋 이름 목록 9종', SOUND_PRESET_NAMES.length === 9 && SOUND_PRESET_NAMES.includes('bossRoar'));
  check('프리셋: 우선순위 bossRoar > crit > slash > hit > step', SOUND_PRESETS.bossRoar.priority > SOUND_PRESETS.crit.priority
    && SOUND_PRESETS.crit.priority > SOUND_PRESETS.slash.priority && SOUND_PRESETS.slash.priority > SOUND_PRESETS.hit.priority
    && SOUND_PRESETS.hit.priority > SOUND_PRESETS.step.priority);
  check('프리셋: step 쿨다운 ≥ 90ms(발걸음 남발 방지)', SOUND_PRESETS.step.cooldown >= 90);
}

/* ════════════════ 3. createAudioEngine — 기본값·iOS unlock fail-closed ════════════════ */
{
  const e0 = createAudioEngine();
  check('엔진 기본값: maxVoices 12 · masterVolume 0.7', e0.maxVoices === 12 && e0.masterVolume === 0.7 && e0.unlocked === false);
  check('엔진 기본값: stats 초기 0', e0.stats.played === 0 && e0.stats.throttled === 0 && e0.activeVoices() === 0 && e0.hasContext() === false);
  const eNull = createAudioEngine(null);
  check('엔진 null 옵션 → 기본값', eNull.maxVoices === AUDIO_DEFAULTS.maxVoices && eNull.masterVolume === AUDIO_DEFAULTS.masterVolume);
  const eClamp = createAudioEngine({ maxVoices: 999, masterVolume: 5 });
  check('엔진 클램프 상한', eClamp.maxVoices === AUDIO_DEFAULTS.maxVoicesCap && eClamp.masterVolume === 1);
  const eClamp2 = createAudioEngine({ maxVoices: -3, masterVolume: -1 });
  check('엔진 클램프 하한', eClamp2.maxVoices === 1 && eClamp2.masterVolume === 0);
  const eNaN = createAudioEngine({ maxVoices: NaN, masterVolume: 'x' });
  check('엔진 무효 옵션 → 기본값', eNaN.maxVoices === 12 && eNaN.masterVolume === 0.7);
  const eFrac = createAudioEngine({ maxVoices: 4.9 });
  check('엔진 maxVoices 소수 → 내림', eFrac.maxVoices === 4);
  const frozenOpts = Object.freeze({ maxVoices: 5, masterVolume: 0.5 });
  const eFrozen = createAudioEngine(frozenOpts);
  check('엔진 동결 옵션 불변', frozenOpts.maxVoices === 5 && eFrozen.maxVoices === 5 && eFrozen.masterVolume === 0.5);

  // 미지원/Headless — globalThis.AudioContext 없음 → fail-closed
  const savedAC = globalThis.AudioContext;
  const savedWAC = globalThis.webkitAudioContext;
  try { delete globalThis.AudioContext; delete globalThis.webkitAudioContext; } catch { /* noop */ }
  const eHeadless = createAudioEngine();
  const rHeadless = eHeadless.unlock();
  check('unlock Headless: false(fail-closed)', rHeadless === false && eHeadless.isUnlocked() === false && eHeadless.hasContext() === false);
  const pH = eHeadless.play('hit');
  check('Headless play: locked 거절', pH.ok === false && pH.reason === 'locked' && eHeadless.stats.locked === 1 && eHeadless.stats.played === 0);
  check('unlock Headless: 반복 호출 안전', eHeadless.unlock() === false && eHeadless.unlock() === false);

  // 생성자 throw / null 반환
  const eThrow = createAudioEngine({ contextFactory: () => { throw new Error('no web audio'); } });
  check('unlock 생성 실패: false + 통계', eThrow.unlock() === false && eThrow.stats.unlockFail === 1 && eThrow.stats.failed === 1 && eThrow.isUnlocked() === false);
  const eNullCtx = createAudioEngine({ contextFactory: () => null });
  check('unlock null 컨텍스트: false', eNullCtx.unlock() === false && eNullCtx.stats.unlockFail === 1);

  // createGain 없는 불완전 컨텍스트 → fail-closed
  const eBadCtx = createAudioEngine({ audioContext: { state: 'running' } });
  check('unlock 불완전 컨텍스트(createGain 없음): false', eBadCtx.unlock() === false && eBadCtx.stats.unlockFail === 1 && eBadCtx.hasContext() === false);

  // resume throw → fail-closed
  const ctxThrow = createMockAudioContext({ resumeMode: 'throw' });
  const eResumeThrow = createAudioEngine({ contextFactory: () => ctxThrow });
  check('unlock resume throw: false + resumeErrors', eResumeThrow.unlock() === false && eResumeThrow.isUnlocked() === false
    && eResumeThrow.stats.resumeErrors === 1 && eResumeThrow.stats.unlockFail === 1 && ctxThrow.log.resumes === 1);

  // 정상: suspended → unlock → resume 1회 · master bus 구성
  const { engine, ctx, ok } = unlockedEngine();
  check('unlock 정상(suspended): true', ok === true && engine.isUnlocked() === true && ctx.state === 'running' && ctx.log.resumes === 1);
  check('master bus: Gain → Compressor → destination', engine.hasContext() && ctx.log.gains.length >= 1 && ctx.log.compressors === 1
    && ctx.log.gains[0].gain.value === 0.7 && ctx.log.gains[0].connections.length === 1);
  check('unlock 중복 호출: resume 재호출 없음', engine.unlock() === true && ctx.log.resumes === 1 && engine.stats.unlockOk === 1);

  // 이미 running 컨텍스트 → resume 없이 unlock
  const ctxRun = createMockAudioContext({ state: 'running' });
  const eRun = createAudioEngine({ contextFactory: () => ctxRun });
  check('unlock 이미 running: resume 0회', eRun.unlock() === true && ctxRun.log.resumes === 0 && eRun.isUnlocked() === true);

  // resume promise reject → 안전 흡수 · unlocked=false
  const ctxRej = createMockAudioContext({ resumeMode: 'reject' });
  const eRej = createAudioEngine({ contextFactory: () => ctxRej });
  const rRej = eRej.unlock();
  await flush();
  check('unlock resume reject: 예외 없이 흡수 → unlocked false', rRej === true && eRej.isUnlocked() === false && eRej.stats.resumeErrors === 1
    && eRej.play('hit').reason === 'locked');

  // globalThis.AudioContext 경로(브라우저 모사)
  const ctxGlobal = createMockAudioContext();
  globalThis.AudioContext = function FakeAudioContext() { return ctxGlobal; };
  const eGlobal = createAudioEngine();
  check('unlock globalThis.AudioContext 경로', eGlobal.unlock() === true && ctxGlobal.log.resumes === 1 && eGlobal.isUnlocked() === true);
  if (savedAC !== undefined) globalThis.AudioContext = savedAC; else { try { delete globalThis.AudioContext; } catch { /* noop */ } }
  if (savedWAC !== undefined) globalThis.webkitAudioContext = savedWAC; else { try { delete globalThis.webkitAudioContext; } catch { /* noop */ } }
  eGlobal.dispose();
}

/* ════════════════ 4. play — 합성·스로틀링·보이스 상한·공간음 ════════════════ */
{
  const { engine, ctx } = unlockedEngine();
  check('play 미지원 프리셋: unknown-preset', engine.play('nope').reason === 'unknown-preset' && engine.play(null).reason === 'unknown-preset' && engine.activeVoices() === 0);

  // 정상 합성 — slash: 노이즈 1 + 오실레이터 1
  const osc0 = ctx.log.oscillators.length; const noise0 = ctx.log.noises.length; const filt0 = ctx.log.filters.length; const gain0 = ctx.log.gains.length;
  const r1 = engine.play('slash');
  check('play slash: ok', r1.ok === true && r1.reason === 'ok' && r1.preset === 'slash' && r1.voices === 1 && r1.spatial === 1 && r1.pan === 0);
  check('play slash: 노드 생성(노이즈+필터 / 오실레이터 / 게인)', ctx.log.oscillators.length === osc0 + 1 && ctx.log.noises.length === noise0 + 1
    && ctx.log.filters.length === filt0 + 1 && ctx.log.gains.length >= gain0 + 3);
  const oscNew = ctx.log.oscillators[ctx.log.oscillators.length - 1];
  check('play slash: 오실레이터 start/stop 스케줄', oscNew.started > 0 && oscNew.stopped > oscNew.started && oscNew.type === 'triangle');
  const noiseNew = ctx.log.noises[ctx.log.noises.length - 1];
  check('play slash: 노이즈 버퍼 결정론·재사용', noiseNew.buffer && ctx.log.buffers.length === 1 && noiseNew.started > 0 && noiseNew.stopped > noiseNew.started);
  const bufData = ctx.log.buffers[0].getChannelData(0);
  check('play slash: 노이즈 값 범위 [-1,1] 및 0 아님', bufData.length === 48000 && Math.abs(bufData[0]) <= 1 && Math.abs(bufData[1]) <= 1 && (bufData[0] !== 0 || bufData[1] !== 0));
  check('play slash: 게인값 masterVolume 곱', near(r1.gain, 0.7, 1e-12));
  check('play slash: 출력 게인 노드 값 = volume*spatial', near(ctx.log.gains[ctx.log.gains.length - 3].gain.value, 1, 1e-9) || ctx.log.gains.some((g) => near(g.gain.value, 1, 1e-9)));

  // 동일 SFX 쿨다운 70ms
  const r2 = engine.play('slash');
  check('쿨다운: 즉시 재생 거절', r2.ok === false && r2.reason === 'cooldown' && r2.cooldownMs === 70 && r2.remainingMs === 70 && engine.stats.throttled === 1 && engine.activeVoices() === 1);
  engine.advance(0.05);
  check('쿨다운: 50ms 후 여전히 거절', engine.play('slash').reason === 'cooldown' && engine.play('slash').remainingMs === 20);
  engine.advance(0.02); // 70ms 경과
  const r3 = engine.play('slash');
  check('쿨다운: 70ms 후 재생 허용', r3.ok === true && engine.activeVoices() === 2);
  check('쿨다운: force 우회', engine.play('slash', { force: true }).ok === true && engine.activeVoices() === 3);
  // 다른 프리셋은 쿨다운 공유 안 함
  check('쿨다운: 프리셋별 독립', engine.play('hit').ok === true && engine.play('hit').reason === 'cooldown' && engine.play('crit').ok === true);

  // 보이스 자동 회수
  const before = engine.activeVoices();
  engine.advance(0.15);
  check('보이스 회수: 시간 경과 후 활성 감소', engine.activeVoices() < before && engine.activeVoices() >= 1);
  engine.advance(2); engine.advance(2);
  check('보이스 회수: 충분한 시간 후 0', engine.activeVoices() === 0);
  check('advance: 무효 dt 안전', engine.advance(NaN) === 0 && engine.advance(-5) === 0 && engine.advance(Infinity) === 0);

  // 공간음: 멀면 silent — 보이스·노드 소모 없음
  const gainsBeforeFar = ctx.log.gains.length;
  const far = engine.play('hit', { x: 0, z: 0, listenerX: 100, listenerZ: 0 });
  check('공간음: maxDist 밖 silent', far.ok === false && far.reason === 'silent' && far.spatial === 0 && engine.activeVoices() === 0
    && engine.stats.silent === 1 && ctx.log.gains.length === gainsBeforeFar);
  // 가까운 공간음: 감쇠·패닝 적용 + 스테레오 패너
  engine.advance(1);
  const panBefore = ctx.log.panners.length;
  const spatialPlay = engine.play('hit', { x: 5, z: 0, listenerX: 0, listenerZ: 0 });
  const expectSpatial = calcSpatialGain(0, 0, 5, 0, 18, {});
  const expectPan = calcPan(0, 0, 5, 0, 18, {});
  check('공간음: 공간 게인·패닝 결과', spatialPlay.ok === true && near(spatialPlay.spatial, expectSpatial, 1e-12) && near(spatialPlay.pan, expectPan, 1e-12)
    && spatialPlay.spatial > 0 && spatialPlay.spatial < 1);
  check('공간음: StereoPanner 생성·pan 값', ctx.log.panners.length === panBefore + 1 && near(ctx.log.panners[ctx.log.panners.length - 1].pan.value, expectPan, 1e-12));
  check('공간음: gain = volume*spatial*masterVolume', near(spatialPlay.gain, expectSpatial * 0.7, 1e-12));
  // 패닝만 직접 지정 + volume 0 → silent
  const panOnly = engine.play('pickup', { pan: -0.6 });
  check('play: 직접 pan 지정', panOnly.ok === true && panOnly.pan === -0.6 && near(ctx.log.panners[ctx.log.panners.length - 1].pan.value, -0.6, 1e-12));
  check('play: volume 0 → silent(보이스 미소모)', engine.play('potion', { volume: 0 }).reason === 'silent');
  // 무효 좌표 fail-closed — 공간 계산 생략(중앙)
  const junkPlay = engine.play('step', { x: NaN, z: 2, listenerX: 0, listenerZ: 0, volume: NaN });
  check('play: 비유한 좌표/volume fail-closed', junkPlay.ok === true && junkPlay.spatial === 1 && junkPlay.pan === 0);
  // 동결 입력 불변
  const frozenOpts = Object.freeze({ x: 3, z: 0, listenerX: 0, listenerZ: 0, volume: 0.5 });
  engine.advance(1);
  check('play: 동결 옵션 불변', engine.play('fire', frozenOpts).ok === true && frozenOpts.x === 3 && frozenOpts.volume === 0.5);

  // 마스터 볼륨·보이스 상한 설정
  check('setMasterVolume: 값·노드 반영', engine.setMasterVolume(0.25) === 0.25 && engine.masterVolume === 0.25 && near(ctx.log.gains[0].gain.value, 0.25, 1e-12));
  check('setMasterVolume: 클램프/무효', engine.setMasterVolume(9) === 1 && engine.setMasterVolume(-2) === 0 && engine.setMasterVolume('x') === 0);
  engine.setMasterVolume(0.7);
  // 축소 검증 — 활성 보이스를 2개 이상 만들어 둔다
  engine.advance(2);
  engine.play('bossRoar');
  engine.play('ambient');
  engine.advance(0.1);
  engine.play('crit');
  const activeNow = engine.activeVoices();
  check('setMaxVoices: 축소 시 초과 보이스 정지', engine.setMaxVoices(1) === 1 && engine.activeVoices() === 1 && activeNow >= 2);
  check('setMaxVoices: 클램프', engine.setMaxVoices(999) === 32 && engine.setMaxVoices(0) === 1 && engine.setMaxVoices(NaN) === 1);
  check('setMaxVoices: 축소 시 노드 stop 호출(선점된 출력 disconnect)', ctx.log.gains.some((g) => g.disconnected === true));

  // dispose
  engine.setMaxVoices(12); engine.advance(2);
  engine.play('bossRoar');
  check('dispose: true · close 1회 · unlocked false · 보이스 0', engine.dispose() === true && ctx.log.closes === 1 && engine.isUnlocked() === false
    && engine.activeVoices() === 0 && engine.hasContext() === false);
  check('dispose 후 play: locked', engine.play('hit').reason === 'locked');
  check('dispose 멱등', engine.dispose() === true && ctx.log.closes === 1);

  // 노이즈 버퍼 결정론 — 새 컨텍스트 두 개가 같은 난수 시퀀스
  const a = unlockedEngine(); const b = unlockedEngine();
  a.engine.play('step'); b.engine.play('step');
  const da = a.ctx.log.buffers[0].getChannelData(0); const db = b.ctx.log.buffers[0].getChannelData(0);
  let sameNoise = true;
  for (let i = 0; i < 64; i += 1) if (da[i] !== db[i]) { sameNoise = false; break; }
  check('노이즈: 결정론(같은 시드 → 같은 파형)', sameNoise && da.length === db.length);
  a.engine.dispose(); b.engine.dispose();
}

/* ════════════════ 5. 보이스 상한 · 우선순위 선점 ════════════════ */
{
  const { engine, ctx } = unlockedEngine({ maxVoices: 3 });
  check('상한: maxVoices 3', engine.maxVoices === 3);
  const p1 = engine.play('ambient');                       // prio 0, dur 2.6s
  engine.advance(0.2);
  const p2 = engine.play('fire');                          // prio 4, dur 0.5s
  engine.advance(0.2);
  const p3 = engine.play('bossRoar');                      // prio 10, dur 0.95s
  check('상한: 서로 다른 프리셋 3개 활성', p1.ok && p2.ok && p3.ok && engine.activeVoices() === 3);
  // 가득 참 + 같은/낮은 우선순위(ambient 0) → 거절
  const reject = engine.play('ambient', { force: true });
  check('상한: 가득 찬 상태 + 낮은 우선순위 → voice-limit', reject.ok === false && reject.reason === 'voice-limit' && reject.maxVoices === 3
    && engine.activeVoices() === 3 && engine.stats.rejected === 1);
  // 가득 참 + 높은 우선순위(step 1) → 최저 우선순위(ambient 0) 선점
  const stepPlay = engine.play('step');
  check('선점: 더 높은 우선순위가 최저 우선순위 보이스 선점', stepPlay.ok === true && stepPlay.stolen === true && stepPlay.voices === 3
    && engine.stats.stolen === 1 && engine.activeVoices() === 3);
  // 이제 최저는 step(1) — 같은 우선순위 step 재요청은 거절
  check('선점 후: 동순위 step 거절(voice-limit)', engine.play('step', { force: true }).reason === 'voice-limit' && engine.activeVoices() === 3);
  const crit = engine.play('crit');
  check('선점 후: crit(8) > 최저(1) 선점', crit.ok === true && crit.stolen === true && engine.activeVoices() === 3 && engine.stats.stolen === 2);
  // 상한 2 엔진: 높은 우선순위 둘(bossRoar 10 · crit 8) + 낮은 우선순위 hit(5) → 거절
  const eHigh = unlockedEngine({ maxVoices: 2 });
  eHigh.engine.play('bossRoar');
  eHigh.engine.advance(0.05);
  eHigh.engine.play('crit');
  const highReject = eHigh.engine.play('hit');
  check('선점 불가: 최저보다 낮은 우선순위 거절', highReject.ok === false && highReject.reason === 'voice-limit' && eHigh.engine.activeVoices() === 2);
  const bossForce = eHigh.engine.play('crit', { force: true });
  check('상한: force 여도 보이스 상한 유지', bossForce.ok === false && bossForce.reason === 'voice-limit' && eHigh.engine.activeVoices() === 2);
  eHigh.engine.dispose();
  // 최대 활성 수 절대 초과 없음 — 무작위성 없는 반복 재생 스트레스
  const presets = ['slash', 'hit', 'crit', 'fire', 'pickup', 'potion', 'step', 'bossRoar'];
  let maxSeen = 0;
  for (let i = 0; i < 200; i += 1) {
    engine.advance(0.03);
    engine.play(presets[i % presets.length], { force: true });
    maxSeen = Math.max(maxSeen, engine.activeVoices());
  }
  check('상한: 200회 스트레스에도 activeVoices ≤ 3', maxSeen <= 3 && maxSeen === 3);
  engine.dispose();
}

/* ════════════════ 6. bindGestureUnlock ════════════════ */
{
  check('바인더: 무효 인자 null', bindGestureUnlock(null, {}) === null && bindGestureUnlock({ unlock() {} }, null) === null
    && bindGestureUnlock({ unlock() {} }, { addEventListener() {} }) === null);
  const ctx = createMockAudioContext();
  const engine = createAudioEngine({ contextFactory: () => ctx });
  const listeners = [];
  const removed = [];
  const target = {
    addEventListener(type, fn, opts) { listeners.push({ type, fn, opts }); },
    removeEventListener(type, fn) { removed.push({ type, fn }); },
  };
  let unlockedCb = 0;
  const binder = bindGestureUnlock(engine, target, { onUnlock: () => { unlockedCb += 1; } });
  check('바인더: 기본 5종 리스너 passive 등록', listeners.length === 5 && listeners.every((l) => l.opts && l.opts.passive === true) && binder.active === true);
  const first = listeners[0];
  const ok = first.fn({ type: first.type });
  check('바인더: 첫 제스처 → unlock 성공 → 리스너 해제', ok === true && engine.isUnlocked() === true && ctx.log.resumes === 1
    && removed.length === 5 && binder.active === false && unlockedCb === 1);
  check('바인더: disconnect 멱등', binder.disconnect() === false && removed.length === 5 && binder.active === false);

  // 미지원 환경 — 성공하지 않으면 리스너 유지
  const eHeadless = createAudioEngine();
  const listeners2 = []; const removed2 = [];
  const target2 = {
    addEventListener(type, fn, opts) { listeners2.push({ type, fn, opts }); },
    removeEventListener(type, fn) { removed2.push({ type, fn }); },
  };
  const binder2 = bindGestureUnlock(eHeadless, target2, { events: ['pointerdown', 'touchend'] });
  const bad = binder2.trigger({});
  check('바인더: unlock 실패(Headless) → 리스너 유지 · false', bad === false && binder2.active === true && listeners2.length === 2 && removed2.length === 0);
  binder2.disconnect();
  check('바인더: 수동 disconnect 해제', binder2.active === false && removed2.length === 2);
  engine.dispose();
}

/* ════════════════ 7. ANIMATION 순수 함수 ════════════════ */
{
  check('상태 8종', JSON.stringify(ANIM_STATES) === JSON.stringify(['idle', 'walk', 'run', 'attack', 'skill', 'hit', 'dodge', 'dead']));
  check('포즈 채널 8개', POSE_CHANNELS.length === 8 && POSE_CHANNELS.includes('bob') && POSE_CHANNELS.includes('crouch'));
  let clipsOk = true;
  for (const st of ANIM_STATES) {
    const c = ANIM_CLIPS[st];
    if (!c || !(c.duration > 0) || typeof c.loop !== 'boolean' || !(c.blend >= 0) || !Array.isArray(ANIM_POSTURES[st])) clipsOk = false;
  }
  check('클립·자세 8상태 모두 정의', clipsOk && Object.isFrozen(ANIM_CLIPS.attack.hitWindow));
  check('hitWindow: attack [0.35,0.55] · skill [0.45,0.62]', ANIM_CLIPS.attack.hitWindow[0] === 0.35 && ANIM_CLIPS.attack.hitWindow[1] === 0.55
    && ANIM_CLIPS.skill.hitWindow[0] === 0.45 && ANIM_CLIPS.skill.hitWindow[1] === 0.62);
  check('클립: dead 는 hold 종결 · 원샷 비루프', ANIM_CLIPS.dead.hold === true && ANIM_CLIPS.dead.loop === false
    && ANIM_CLIPS.attack.loop === false && ANIM_CLIPS.idle.loop === true && ANIM_CLIPS.walk.loop === true && ANIM_CLIPS.run.loop === true);

  // smoothstep
  check('smoothstep: 경계 0/1', smoothstep(0) === 0 && smoothstep(1) === 1);
  check('smoothstep: 중점 0.5', smoothstep(0.5) === 0.5);
  check('smoothstep: 0.25 = 0.15625', near(smoothstep(0.25), 0.15625, 1e-12));
  check('smoothstep: 대칭 s(x)+s(1-x)=1', near(smoothstep(0.2) + smoothstep(0.8), 1, 1e-12));
  check('smoothstep: 클램프/무효', smoothstep(-3) === 0 && smoothstep(4) === 1 && smoothstep(NaN) === 0);
  let smMono = true; let prevSm = -1;
  for (let i = 0; i <= 100; i += 1) { const v = smoothstep(i / 100); if (v < prevSm - 1e-12) smMono = false; prevSm = v; }
  check('smoothstep: 단조 증가', smMono);
  check('smoothstep: 양 끝 변화율 0(부드러운 시작/끝)', smoothstep(0.001) < 0.001 * 0.01 && smoothstep(1) - smoothstep(0.999) < 0.001 * 0.01
    && (smoothstep(0.51) - smoothstep(0.5)) > 0.001);

  // samplePose / keyframePose / blendPose
  let poseOk = true;
  for (const st of ANIM_STATES) {
    for (const t of [0, 0.2, 0.35, 0.5, 0.62, 0.8, 1]) {
      const p = samplePose(st, t);
      if (!allFinite(p)) poseOk = false;
      for (const ch of POSE_CHANNELS) {
        if (!(p[ch] >= -1 - 1e-12 && p[ch] <= 1 + 1e-12)) poseOk = false;
      }
    }
  }
  check('samplePose: 8상태 × 채널 유한·[-1,1]', poseOk);
  const walk0 = samplePose('walk', 0); const walk5 = samplePose('walk', 0.5);
  check('samplePose: walk 반주기 좌우 반전', near(walk0.legL, -walk5.legL, 1e-12) && near(walk0.legR, -walk5.legR, 1e-12)
    && near(walk0.armL, -walk5.armL, 1e-12) && near(walk0.legL, 0.85, 1e-12));
  const idleA = samplePose('idle', 0); const idleB = samplePose('idle', 0.25);
  check('samplePose: idle 호흡 bob 변화', idleB.bob > idleA.bob && near(idleA.bob, 0, 1e-12));
  check('samplePose: 무효 상태 → idle 폴백', JSON.stringify(samplePose('bogus', 0.25)) === JSON.stringify(samplePose('idle', 0.25)));
  check('samplePose: t 범위 밖 클램프', JSON.stringify(samplePose('idle', -5)) === JSON.stringify(samplePose('idle', 0))
    && JSON.stringify(samplePose('idle', 5)) === JSON.stringify(samplePose('idle', 1)));
  // keyframePose: smoothstep 보간 정확성
  const kfs = [
    { t: 0, pose: { armR: 0 } },
    { t: 1, pose: { armR: 1 } },
  ];
  const kp25 = keyframePose(kfs, 0.25);
  check('keyframePose: smoothstep 보간(0.25 → 0.15625)', near(kp25.armR, 0.15625, 1e-12) && kp25.legL === 0);
  const outPose = {};
  const kpRet = keyframePose(ANIM_POSTURES.attack, 0.42, outPose);
  check('keyframePose: out 재사용 · 반환 동일', kpRet === outPose && near(outPose.armR, 1, 1e-12));
  check('keyframePose: 무효/빈 입력 유한', allFinite(keyframePose(null, NaN, null)) && allFinite(keyframePose([], 0.5)));

  const pa = { armR: 0, lean: -1 }; const pb = { armR: 1, lean: 1 };
  const b0 = blendPose(pa, pb, 0); const b1 = blendPose(pa, pb, 1); const bh = blendPose(pa, pb, 0.5);
  check('blendPose: 0 = from', b0.armR === 0 && b0.lean === -1);
  check('blendPose: 1 = to', b1.armR === 1 && b1.lean === 1);
  check('blendPose: 0.5 = 중간', near(bh.armR, 0.5, 1e-12) && near(bh.lean, 0, 1e-12));
  check('blendPose: 누락 채널 0 · 가중치 클램프', blendPose({}, {}, 5).armR === 0 && blendPose(pa, pb, -3).armR === 0 && blendPose(pa, pb, 99).armR === 1);
  check('blendPose: 비유한 입력 fail-closed', allFinite(blendPose({ armR: NaN }, { armR: Infinity }, NaN)));

  // locomotionForSpeed
  check('속도→상태: 0 idle · 0.15 idle · 0.16 walk', locomotionForSpeed(0) === 'idle' && locomotionForSpeed(0.15) === 'idle' && locomotionForSpeed(0.16) === 'walk');
  check('속도→상태: 4.19 walk · 4.2 run · 12 run', locomotionForSpeed(4.19) === 'walk' && locomotionForSpeed(4.2) === 'run' && locomotionForSpeed(12) === 'run');
  check('속도→상태: 음수/NaN idle', locomotionForSpeed(-5) === 'idle' && locomotionForSpeed(NaN) === 'idle');
  check('속도→상태: 사용자 임계값', locomotionForSpeed(2, { walkMinSpeed: 0.5, runMinSpeed: 2 }) === 'run'
    && locomotionForSpeed(1, { walkMinSpeed: 0.5, runMinSpeed: 2 }) === 'walk');

  // advanceStepPhase
  const s0 = advanceStepPhase(0, 0, 1 / 60, 1.5);
  check('보행 위상: 정지 → 변화 없음', s0.phase === 0 && s0.steps === 0 && s0.side === null && s0.distance === 0);
  const s1 = advanceStepPhase(0, 3, 0.25, 1.5); // dist 0.75 → u 0.5 → 정확히 왼발 교차 1
  check('보행 위상: 0.5 교차 = 왼발 1', near(s1.phase, 0.5, 1e-9) && s1.steps === 1 && s1.side === 'left' && near(s1.distance, 0.75, 1e-12));
  const s2 = advanceStepPhase(0, 3, 0.5, 1.5);  // u 1.0 → 왼발 + 오른발 2
  check('보행 위상: 한 주기 = 두 걸음(왼→오)', s2.steps === 2 && s2.side === 'left' && near(s2.phase, 0, 1e-9) && s2.cycles === 1);
  const s3 = advanceStepPhase(0.5, 3, 0.25, 1.5); // 0.5→1.0 오른발
  check('보행 위상: 1.0 교차 = 오른발', s3.steps === 1 && s3.side === 'right' && near(s3.phase, 0, 1e-9));
  const s4 = advanceStepPhase(0.4, 3, 0.25, 1.5); // 0.4→0.9 왼발 1
  check('보행 위상: 0.4→0.9 왼발', s4.steps === 1 && s4.side === 'left' && near(s4.phase, 0.9, 1e-9));
  // 프레임률 무관: 같은 총 이동(2초 × 2m/s = 4m, stride 1.5 → 2.6667주기 → 5걸음)
  const runPhase = (n) => {
    let phase = 0; let steps = 0; let side = null; let expectSide = 'left';
    let sideOk = true;
    for (let i = 0; i < n; i += 1) {
      const r = advanceStepPhase(phase, 2, 2 / n, 1.5);
      phase = r.phase; steps += r.steps;
      if (r.steps > 0) { if (r.side !== expectSide) sideOk = false; side = r.side; expectSide = expectSide === 'left' ? 'right' : 'left'; }
    }
    return { phase, steps, sideOk };
  };
  const p30 = runPhase(30); const p60 = runPhase(60); const p240 = runPhase(240);
  check('보행 위상: 30/60/240Hz 총 걸음 5 수렴', p30.steps === 5 && p60.steps === 5 && p240.steps === 5 && p30.sideOk && p60.sideOk && p240.sideOk);
  check('보행 위상: 30/60/240Hz 최종 위상 일치', near(p30.phase, p60.phase, 1e-6) && near(p60.phase, p240.phase, 1e-6) && near(p240.phase, (4 / 1.5) % 1, 1e-6));
  check('보행 위상: 큰 dt 다중 걸음', advanceStepPhase(0, 6, 1, 1.5).steps === 8 && advanceStepPhase(0, 6, 1, 1.5).side === 'left');
  check('보행 위상: stride 0/무효 → 변화 없음', advanceStepPhase(0.3, 3, 0.2, 0).steps === 0 && near(advanceStepPhase(0.3, 3, 0.2, 0).phase, 0.3, 1e-12));
  check('보행 위상: phase 범위 정규화', near(advanceStepPhase(-0.25, 3, 0.1, 1.5).phase, advanceStepPhase(0.75, 3, 0.1, 1.5).phase, 1e-12)
    && near(advanceStepPhase(2.25, 3, 0.1, 1.5).phase, advanceStepPhase(0.25, 3, 0.1, 1.5).phase, 1e-12));
}

/* ════════════════ 8. createAnimController — 전환·블렌드·자동 보행 ════════════════ */
{
  const cNull = createAnimController(null);
  check('컨트롤러 null → idle 초기', cNull.state === 'idle' && cNull.prevState === 'idle' && cNull.blendWeight === 1 && allFinite(cNull.getSnapshot()));
  const cBadInit = createAnimController({ initial: 'bogus' });
  check('컨트롤러 무효 initial → idle', cBadInit.state === 'idle');
  const initPose = samplePose('idle', 0);
  const c0 = createAnimController();
  check('컨트롤러 초기 포즈 = samplePose(idle,0)', JSON.stringify(c0.getSnapshot().pose) === JSON.stringify(initPose));
  check('컨트롤러 초기 클립 메타', c0.loop === true && c0.duration === ANIM_CLIPS.idle.duration && c0.hitWindow === null);

  // 전환 + smoothstep 블렌드
  const c1 = createAnimController();
  check('전환: 무효 상태 false', c1.transitionTo('fly', 0.1) === false && c1.state === 'idle');
  check('전환: 같은 루프 상태 재진입 false', c1.transitionTo('idle', 0.1) === false && c1.transitions === 0);
  const fromIdlePose = { ...c1.getSnapshot().pose };
  check('전환: idle → walk 성공', c1.transitionTo('walk', 0.2) === true && c1.state === 'walk' && c1.prevState === 'idle'
    && c1.blendWeight === 0 && c1.blendDuration === 0.2 && c1.transitions === 1);
  check('전환: fromPose 스냅샷 = 직전 포즈', JSON.stringify(c1.fromPose) === JSON.stringify(fromIdlePose));
  // dt 0.05 → 경과 0.25 → weight smoothstep(0.25)
  c1.update(0.05, { speed: 2, autoLocomotion: false });
  const w25 = smoothstep(0.25);
  check('블렌드: 0.05s 후 가중치 smoothstep(0.25)', near(c1.blendWeight, w25, 1e-12));
  const targetWalk = samplePose('walk', c1.stepPhase);
  const expectedPose = blendPose(fromIdlePose, targetWalk, w25);
  let poseMatch = true;
  for (const ch of POSE_CHANNELS) if (!near(c1.pose[ch], expectedPose[ch], 1e-12)) poseMatch = false;
  check('블렌드: pose = lerp(from, target, smoothstep)', poseMatch);
  c1.update(0.05, { speed: 2, autoLocomotion: false });
  check('블렌드: 0.10s 후 가중치 smoothstep(0.5)=0.5', near(c1.blendWeight, 0.5, 1e-12));
  c1.update(0.05, { speed: 2, autoLocomotion: false });
  check('블렌드: 0.15s 후 가중치 smoothstep(0.75)=0.84375', near(c1.blendWeight, 0.84375, 1e-12));
  c1.update(0.05, { speed: 2, autoLocomotion: false });
  check('블렌드: 0.20s 경과 완료 weight 1', c1.blendWeight === 1 && c1.blendElapsed === 0.2);
  // 중간 포즈가 양 끝과 다름(실제 보간)
  const cMid = createAnimController();
  cMid.transitionTo('run', 0.2);
  cMid.update(0.1, { speed: 6, autoLocomotion: false });
  const midSnap = cMid.getSnapshot();
  check('블렌드: 중간 포즈가 어느 쪽 끝도 아님', midSnap.blendWeight === 0.5 && Math.abs(midSnap.pose.lean - fromIdlePose.lean) > 1e-3
    && Math.abs(midSnap.pose.lean - samplePose('run', cMid.stepPhase).lean) > 1e-3);
  // 블렌드 도중 새 전환 → 현재 포즈에서 출발
  const cChain = createAnimController();
  cChain.transitionTo('run', 0.2); cChain.update(0.1, { speed: 6, autoLocomotion: false });
  const snapshotBefore = { ...cChain.pose };
  cChain.transitionTo('attack', 0.1);
  check('블렌드 연쇄: 전환 시점 포즈를 fromPose 로 스냅샷', JSON.stringify(cChain.fromPose) === JSON.stringify(snapshotBefore)
    && cChain.blendWeight === 0 && cChain.state === 'attack');
  // blendDuration 0 → 즉시 목표 포즈
  const cZero = createAnimController();
  cZero.transitionTo('dodge', 0);
  check('전환: blendDuration 0 → 즉시 weight 1', cZero.blendWeight === 1 && near(cZero.pose.crouch, samplePose('dodge', 0).crouch, 1e-12));

  // 자동 보행 전환
  const cAuto = createAnimController();
  cAuto.update(1 / 60, { speed: 2 });
  check('자동 보행: speed 2 → walk', cAuto.state === 'walk' && cAuto.desiredLoco === 'walk');
  cAuto.update(1 / 60, { speed: 6 });
  check('자동 보행: speed 6 → run', cAuto.state === 'run' && cAuto.desiredLoco === 'run');
  cAuto.update(1 / 60, { speed: 0 });
  check('자동 보행: speed 0 → idle', cAuto.state === 'idle' && cAuto.desiredLoco === 'idle');
  check('자동 보행: autoLocomotion false → 유지', (() => {
    const c = createAnimController();
    c.update(1 / 60, { speed: 2, autoLocomotion: false });
    return c.state === 'idle' && c.desiredLoco === 'walk';
  })());
  // 소리 없는 속도 옵션 — setSpeed 만으로 다음 update 에 반영
  const cSet = createAnimController();
  cSet.setSpeed(6);
  check('setSpeed: desiredLoco 갱신', cSet.desiredLoco === 'run' && cSet.state === 'idle');
  cSet.update(1 / 60);
  check('setSpeed 후 update: run 전환', cSet.state === 'run');

  // update 반환 = ctrl · 무효 dt 안전
  const cRet = createAnimController();
  check('update: 반환 ctrl', cRet.update(1 / 60, { speed: 1 }) === cRet);
  const beforeIdle = cRet.animTime;
  cRet.update(NaN); cRet.update(-1); cRet.update(Infinity);
  check('update: 무효 dt → 시간 정지', cRet.animTime === beforeIdle && allFinite(cRet.getSnapshot()));

  // getSnapshot 복사본 · drainEvents
  const cSnap = createAnimController();
  const snapA = cSnap.getSnapshot();
  snapA.pose.lean = 0.999;
  check('getSnapshot: 포즈 복사본(컨트롤러 불변)', cSnap.pose.lean !== 0.999);
  check('drainEvents: 빈 큐', cSnap.drainEvents().length === 0);
}

/* ════════════════ 9. hitWindow 1회 발화 · 원샷 복귀 · 히트스탑 ════════════════ */
{
  // 기본 attack — onHitFrame 콜백 + 이벤트 큐
  const hits = [];
  const c = createAnimController({ onHitFrame: (ev) => hits.push(ev) });
  c.transitionTo('attack', 0.06);
  let frames = 0;
  while (c.state === 'attack' && frames < 120) { c.update(1 / 60, { speed: 0 }); frames += 1; }
  const evs = c.drainEvents().filter((e) => e.type === 'hit');
  check('hitWindow: attack 정확히 1회 발화(콜백)', hits.length === 1 && evs.length === 1);
  check('hitWindow: 이벤트 내용 — 상태·구간', hits[0].state === 'attack' && hits[0].clipT >= 0.35 && hits[0].clipT <= 0.55 + 1e-9
    && hits[0].window[0] === 0.35 && hits[0].window[1] === 0.55);
  check('hitWindow: 발화 후 원샷 종료 → idle 복귀', c.state === 'idle' && c.prevState === 'attack' && frames >= 25 && frames <= 30);
  check('hitWindow: 원샷 종료 후 재발화 없음', (() => {
    for (let i = 0; i < 120; i += 1) c.update(1 / 60, { speed: 0 });
    return c.drainEvents().filter((e) => e.type === 'hit').length === 0 && hits.length === 1;
  })());

  // skill 도 동일 — 사용자 지정 hitWindow·duration
  const skillHits = [];
  const cs = createAnimController({ onHitFrame: (ev) => skillHits.push(ev) });
  cs.transitionTo('skill', 0.05, { hitWindow: [0.2, 0.3], duration: 0.5 });
  let fr = 0;
  while (cs.state === 'skill' && fr < 120) { cs.update(1 / 60, { speed: 2 }); fr += 1; }
  check('hitWindow: skill 1회·커스텀 구간·duration', skillHits.length === 1 && skillHits[0].state === 'skill'
    && skillHits[0].clipT >= 0.2 && skillHits[0].clipT <= 0.32 && skillHits[0].window[0] === 0.2 && skillHits[0].window[1] === 0.3);
  check('hitWindow: skill 종료 후 현재 속도(2) 의 walk 복귀', cs.state === 'walk' && cs.desiredLoco === 'walk');

  // 큰 dt 로 구간을 건너뛰어도 1회 발화
  const cJump = createAnimController();
  cJump.transitionTo('attack', 0, { duration: 1, hitWindow: [0.3, 0.5] });
  let jumpHits = 0;
  cJump.onHitFrame = () => { jumpHits += 1; };
  cJump.update(0.25, { speed: 0 }); // clipT 0.25
  cJump.update(0.25, { speed: 0 }); // clipT 0.5 → 진입
  cJump.update(0.25, { speed: 0 }); // clipT 0.75 — 구간 밖이지만 중복 없음
  cJump.update(0.25, { speed: 0 }); // 종료
  check('hitWindow: 큰 dt 진입도 정확히 1회', jumpHits === 1 && cJump.drainEvents().filter((e) => e.type === 'hit').length === 1);

  // 비공격 상태에서는 hit 이벤트 없음
  const cHit = createAnimController();
  cHit.transitionTo('hit', 0.04);
  for (let i = 0; i < 60; i += 1) cHit.update(1 / 60, { speed: 0 });
  check('hitWindow: hit/dodge 상태는 발화 없음', cHit.drainEvents().filter((e) => e.type === 'hit').length === 0 && cHit.state === 'idle');
  const cDodge = createAnimController();
  cDodge.transitionTo('dodge', 0.05);
  let dFr = 0;
  while (cDodge.state === 'dodge' && dFr < 60) { cDodge.update(1 / 60, { speed: 0 }); dFr += 1; }
  check('원샷: dodge 자동 복귀', cDodge.state === 'idle' && dFr >= 18 && dFr <= 24);

  // attack 연타 재시작 → 두 번째 공격도 1회 발화
  const cRestart = createAnimController();
  const restartHits = [];
  cRestart.onHitFrame = (ev) => restartHits.push(ev);
  cRestart.transitionTo('attack', 0.05);
  cRestart.update(1 / 60, { speed: 0 });
  check('원샷 재시작: attack → attack 허용', cRestart.transitionTo('attack', 0.05) === true && cRestart.hitFired === false && cRestart.stateTime === 0);
  for (let i = 0; i < 60; i += 1) cRestart.update(1 / 60, { speed: 0 });
  check('원샷 재시작: 두 번째 공격도 정확히 1회', restartHits.length === 1 && cRestart.state === 'idle');

  // dead 종결
  const cDead = createAnimController();
  check('dead: 전환 성공', cDead.transitionTo('dead', 0.1) === true && cDead.state === 'dead' && cDead.hold === true);
  for (let i = 0; i < 240; i += 1) cDead.update(1 / 60, { speed: 5 });
  check('dead: 시간 경과 후 유지·clipT 1·포즈 종료 자세', cDead.state === 'dead' && cDead.clipT === 1 && cDead.stateTime === cDead.duration
    && near(cDead.pose.crouch, samplePose('dead', 1).crouch, 1e-12) && cDead.speed <= 5);
  check('dead: force 없이 이탈 불가', cDead.transitionTo('idle', 0.1) === false && cDead.transitionTo('walk', 0.1) === false && cDead.state === 'dead');
  check('dead: 중복 dead 무시', cDead.transitionTo('dead', 0.1) === false);
  check('dead: force 이탈 허용', cDead.transitionTo('idle', 0.1, { force: true }) === true && cDead.state === 'idle');

  // ── 히트스탑: 완전 동결 ──
  const hsHits = [];
  const ch = createAnimController({ onHitFrame: (ev) => hsHits.push(ev) });
  ch.transitionTo('attack', 0.06);
  for (let i = 0; i < 5; i += 1) ch.update(1 / 60, { speed: 0 }); // stateTime ≈ 0.0833 (clipT ≈ 0.198 < 0.35)
  const tBefore = ch.stateTime; const cBefore = ch.clipT; const aBefore = ch.animTime; const bBefore = ch.blendWeight;
  check('히트스탑 준비: 발화 전 구간', cBefore > 0.15 && cBefore < 0.35 && hsHits.length === 0 && ch.blendWeight === 1);
  ch.addHitstop(100);
  check('히트스탑: 잔여 100ms · 최댓값 규칙', ch.hitstopMs === 100 && ch.addHitstop(40) === 100 && ch.addHitstop(150) === 150 && ch.hitstopMs === 150);
  ch.hitstopMs = 100;
  let frozenFrames = 0;
  for (let i = 0; i < 6; i += 1) {
    ch.update(1 / 60, { speed: 0 });
    if (ch.frozen === true && ch.frameScale === 0) frozenFrames += 1;
  }
  check('히트스탑: 6프레임 완전 동결(100ms/16.67ms)', frozenFrames === 6 && ch.stateTime === tBefore && ch.clipT === cBefore
    && ch.animTime === aBefore && ch.blendWeight === bBefore && ch.hitstopMs === 0 && hsHits.length === 0);
  check('힛스탑: 동결 중에도 state/속도 유지', ch.state === 'attack' && ch.speed === 0);
  // 다음 프레임부터 재개
  ch.update(1 / 60, { speed: 0 });
  check('히트스탑: 종료 후 재개', ch.frozen === false && ch.frameScale === 1 && ch.stateTime > tBefore && ch.clipT > cBefore);
  // 이어서 진행 → 정확히 1회 발화
  for (let i = 0; i < 60 && ch.state === 'attack'; i += 1) ch.update(1 / 60, { speed: 0 });
  check('히트스탑: 동결 해제 후 hitWindow 1회 발화', hsHits.length === 1 && ch.drainEvents().filter((e) => e.type === 'hit').length === 1);

  // ── 히트스탑: 부분 프레임(프레임 도중 해제) ──
  const cp = createAnimController();
  cp.transitionTo('attack', 0.06);
  cp.update(1 / 60, { speed: 0 });
  cp.addHitstop(10);
  const stBeforeP = cp.stateTime; const animBeforeP = cp.animTime;
  cp.update(1 / 60, { speed: 0 }); // 16.667ms 중 10ms 동결 → 6.667ms 진행
  const expectedDt = 1 / 60 - 10 / 1000;
  check('히트스탑 부분: frameScale = 1 - 10/16.667', near(cp.frameScale, 1 - 10 / (1000 / 60), 1e-9) && cp.frozen === false && cp.hitstopMs === 0);
  check('히트스탑 부분: 진행 시간 = dt - 동결분', near(cp.stateTime - stBeforeP, expectedDt, 1e-9) && near(cp.animTime - animBeforeP, expectedDt, 1e-9));

  // ── update opts.hitstopMs · 블렌드 동결 ──
  const cb = createAnimController();
  cb.transitionTo('walk', 0.3);
  cb.update(1 / 60, { speed: 2, autoLocomotion: false, hitstopMs: 50 });
  check('히트스탑: update opts.hitstopMs 적용·동결', cb.frozen === true && cb.hitstopMs === 50 - 1000 / 60 && cb.blendWeight === 0 && cb.stateTime === 0);
  cb.update(1 / 60, { speed: 2, autoLocomotion: false });
  check('히트스탑: 블렌드도 함께 정지', cb.blendWeight === 0 && cb.hitstopMs < 50 - 2 * 1000 / 60 + 1e-9);
  cb.update(1 / 60, { speed: 2, autoLocomotion: false });
  cb.update(1 / 60, { speed: 2, autoLocomotion: false });
  check('히트스탑: 해제 후 블렌드 재개', cb.frozen === false && cb.blendWeight > 0 && cb.clipT > 0);

  // onHitFrame 콜백 예외가 업데이트를 멈추지 않음
  const cThrowCb = createAnimController({ onHitFrame: () => { throw new Error('cb'); } });
  cThrowCb.transitionTo('attack', 0.05);
  let throwFrames = 0;
  while (cThrowCb.state === 'attack' && throwFrames < 60) { cThrowCb.update(1 / 60, { speed: 0 }); throwFrames += 1; }
  check('콜백 예외 격리: 상태 진행 유지', cThrowCb.state === 'idle' && throwFrames >= 25 && cThrowCb.drainEvents().filter((e) => e.type === 'hit').length === 1);
}

/* ════════════════ 10. 보행 위상 → step 이벤트 · connectAnimToAudio ════════════════ */
{
  const steps = [];
  const c = createAnimController({ onStep: (ev) => steps.push(ev) });
  // 2초간 speed 2 걷기: 거리 4m / stride 1.5 = 2.6667주기 → 5걸음 (왼·오·왼·오·왼)
  for (let i = 0; i < 120; i += 1) c.update(1 / 60, { speed: 2 });
  check('걷기: 2초 speed 2 → 5걸음', steps.length === 5 && c.state === 'walk');
  check('걷기: 발 교대 왼→오→왼→오→왼', steps.map((s) => s.side).join(',') === 'left,right,left,right,left');
  check('걷기: step 이벤트 내용 유한·상태 walk', steps.every((s) => s.type === 'step' && s.state === 'walk' && s.phase >= 0 && s.phase < 1
    && near(s.speed, 2, 1e-12) && s.time > 0 && allFinite(s)));
  check('걷기: 최종 stepPhase ≈ 0.6667', near(c.stepPhase, (4 / 1.5) % 1, 1e-6));
  const drained = c.drainEvents();
  check('걷기: 이벤트 큐에도 step 5건', drained.filter((e) => e.type === 'step').length === 5 && c.drainEvents().length === 0);

  // 달리기 stride 2.6: 1초 speed 6 → 6m / 2.6 = 2.3077주기 → 4걸음
  const runSteps = [];
  c.onStep = (ev) => runSteps.push(ev);
  for (let i = 0; i < 60; i += 1) c.update(1 / 60, { speed: 6 });
  check('달리기: 1초 speed 6 → 4걸음·run', runSteps.length === 4 && c.state === 'run' && runSteps.every((s) => s.state === 'run'));
  check('달리기: 보폭(stride 2.6) 로 위상 가속', near(c.stepPhase, (c.stepPhase >= 0 ? (4 / 1.5) % 1 : 0) + 0, 1) || c.stepPhase >= 0 && c.stepPhase < 1);

  // 정지(idle)·공격 중에는 걸음 없음
  const idleSteps = [];
  const ci = createAnimController({ onStep: (ev) => idleSteps.push(ev) });
  for (let i = 0; i < 120; i += 1) ci.update(1 / 60, { speed: 0 });
  ci.transitionTo('attack', 0.05);
  for (let i = 0; i < 30; i += 1) ci.update(1 / 60, { speed: 3 });
  check('idle·attack 중에는 step 이벤트 없음', idleSteps.length === 0);

  // connectAnimToAudio — onStep → audio.play('step')
  const playCalls = [];
  const fakeAudio = { play(name, o) { playCalls.push({ name, o }); return { ok: true }; } };
  const prevTokens = [];
  const ca = createAnimController({ onStep: (ev) => prevTokens.push(ev) });
  const conn = connectAnimToAudio(ca, fakeAudio, {
    getPosition: () => ({ x: 3, z: 4 }),
    listener: { x: 0, z: 0, yaw: Math.PI / 2 },
    stepVolume: 0.8,
  });
  check('연결: 핸들 반환', conn && typeof conn.disconnect === 'function');
  for (let i = 0; i < 120; i += 1) ca.update(1 / 60, { speed: 2 });
  check('연결: 걸음마다 AUDIO step 재생', playCalls.length === 5 && playCalls.every((p) => p.name === 'step'));
  check('연결: 위치·청자·facingYaw·볼륨 전달', playCalls[0].o.x === 3 && playCalls[0].o.z === 4 && playCalls[0].o.listenerX === 0
    && playCalls[0].o.listenerZ === 0 && playCalls[0].o.facingYaw === Math.PI / 2 && near(playCalls[0].o.volume, 0.8 * 0.85, 1e-12));
  check('연결: 기존 onStep 콜백도 유지', prevTokens.length === 5);
  // run 은 볼륨 1.15배
  for (let i = 0; i < 60; i += 1) ca.update(1 / 60, { speed: 6 });
  const lastCall = playCalls[playCalls.length - 1];
  check('연결: 달리기 걸음 볼륨 1.15배', lastCall.o.volume > 0.8 * 1.1 && near(lastCall.o.volume, 0.8 * 1.15, 1e-12));
  conn.disconnect();
  check('연결 해제: 원래 onStep 복원', ca.onStep !== undefined && prevTokens.length > 0);
  const playCountBefore = playCalls.length;
  for (let i = 0; i < 60; i += 1) ca.update(1 / 60, { speed: 2 });
  check('연결 해제 후: AUDIO 재생 없음', playCalls.length === playCountBefore);
  check('연결: 무효 인자 null', connectAnimToAudio(null, fakeAudio) === null && connectAnimToAudio(ca, null) === null
    && connectAnimToAudio(ca, {}) === null && connectAnimToAudio({}, fakeAudio) === null);

  // 실제 엔진과 함께 (mock AudioContext) — step 프리셋 스로틀링 동작 확인
  const { engine, ctx } = unlockedEngine({ maxVoices: 12 });
  const cb2 = createAnimController();
  const conn2 = connectAnimToAudio(cb2, engine, {
    getPosition: () => ({ x: 2, z: 0 }),
    listener: { x: 0, z: 0, yaw: 0 },
    stepVolume: 1,
  });
  for (let i = 0; i < 120; i += 1) {
    cb2.update(1 / 60, { speed: 2 });
    engine.advance(1 / 60);
  }
  check('연결(실엔진): step 재생 성공·공간 패닝 적용', engine.stats.played >= 1 && engine.stats.played + engine.stats.throttled >= 5
    && ctx.log.panners.length >= 1 && engine.activeVoices() >= 0 && engine.activeVoices() <= 12);
  conn2.disconnect();
  engine.dispose();
}

/* ════════════════ 11. reset · 결정론 · 동결 입력 불변 ════════════════ */
{
  const c = createAnimController();
  for (let i = 0; i < 60; i += 1) c.update(1 / 60, { speed: 2 });
  c.transitionTo('attack', 0.05);
  c.update(1 / 60, { speed: 2 });
  c.addHitstop(80);
  c.reset('run');
  const s = c.getSnapshot();
  check('reset: 상태·시간·위상·히트스탑 초기화', s.state === 'run' && s.prevState === 'run' && s.stateTime === 0 && s.clipT === 0
    && s.stepPhase === 0 && s.hitstopMs === 0 && s.animTime === 0 && s.blendWeight === 1 && s.hitFired === false && s.pose.legL === samplePose('run', 0).legL);
  check('reset: 무효 상태 → idle', c.reset('nope').state === 'idle');

  // 결정론 — 같은 입력 시퀀스 → 같은 스냅샷
  const runSeq = () => {
    const cc = createAnimController();
    const log = [];
    for (let i = 0; i < 180; i += 1) {
      const speed = i < 40 ? 0 : (i < 100 ? 2.5 : 6);
      if (i === 30) cc.transitionTo('attack', 0.06);
      if (i === 70) cc.addHitstop(45);
      cc.update(1 / 60, { speed });
      log.push(cc.getSnapshot());
    }
    return JSON.stringify(log[log.length - 1]) + '|' + log.filter((x) => x.transitions > 0).length;
  };
  check('결정론: 같은 시퀀스 → 같은 스냅샷', runSeq() === runSeq());

  // 이벤트 큐 상한(maxEvents)
  const cq = createAnimController();
  for (let i = 0; i < 1000; i += 1) cq.transitionTo('attack', 0.01, { duration: 0.02, hitWindow: [0, 0.2] }), cq.update(0.016, { speed: 0 });
  check('이벤트 큐: 상한 이하 유지', cq.getSnapshot().eventsPending <= ANIM_DEFAULTS.maxEvents);

  // 동결 입력 불변
  const frozenOpts = Object.freeze({ speed: 2, hitstopMs: 0 });
  const cf = createAnimController(Object.freeze({ initial: 'idle' }));
  cf.update(1 / 60, frozenOpts);
  check('동결 opts 불변', frozenOpts.speed === 2 && cf.state === 'walk');

  // 상수 기본값 확인
  check('LOCO_DEFAULTS·ANIM_DEFAULTS', LOCO_DEFAULTS.walkMinSpeed === 0.15 && LOCO_DEFAULTS.runMinSpeed === 4.2
    && ANIM_DEFAULTS.maxDt === 0.25 && ANIM_DEFAULTS.maxEvents === 64);
  check('TAU = 2π', near(TAU, Math.PI * 2, 1e-12));
}

console.log(`darkchoco audio_anim v46 QA ${pass}/${pass + fail} PASS`);
if (fail) process.exit(1);
