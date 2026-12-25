// QA for cutscene_playback_fsm_v1 v1.1.0 (module-qa-only)
// run: node medieval-guild/qa/test_cutscene_playback_fsm_v1.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  BLOCK_META, SUBTITLE_FONT_CONTRACT, STATUSES,
  createCutsceneState, applyCutsceneEvent, getPlaybackProjection,
  validateSubtitleStyle, isValidCutsceneState, serializeState, deserializeState,
} from '../modules/cutscene_playback_fsm_v1.js';

let checks = 0; let failures = 0;
function check(label, cond) {
  checks += 1;
  if (!cond) { failures += 1; console.error(`FAIL: ${label}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clone = (v) => JSON.parse(JSON.stringify(v));
const HERE = dirname(fileURLToPath(import.meta.url));

check('meta', BLOCK_META.id === 'cutscene_playback_fsm_v1' && BLOCK_META.version === '1.1.0'
  && BLOCK_META.verification.module === 'module-qa-only'
  && BLOCK_META.verification.integration === 'not-verified');
check('subtitle font contract Noto Serif KR',
  SUBTITLE_FONT_CONTRACT.fontFamily === 'Noto Serif KR'
  && SUBTITLE_FONT_CONTRACT.fontStack === "'Noto Serif KR', serif"
  && SUBTITLE_FONT_CONTRACT.allowFallbackFontFamily === false
  && Object.isFrozen(SUBTITLE_FONT_CONTRACT));
check('statuses', eq(STATUSES, ['idle', 'fading_in', 'playing', 'fallback', 'fading_out', 'completed']));
check('style ok', validateSubtitleStyle({ fontFamily: 'Noto Serif KR' }).ok);
check('style stack ok', validateSubtitleStyle(
  { fontFamily: 'Noto Serif KR', fontStack: "'Noto Serif KR', serif" }).ok);
check('style mismatch rejected',
  validateSubtitleStyle({ fontFamily: 'Pretendard' }).code === 'subtitle-font-mismatch');
check('style stack mismatch rejected', validateSubtitleStyle(
  { fontFamily: 'Noto Serif KR', fontStack: 'sans-serif' }).code === 'subtitle-font-mismatch');

const CONFIG = {
  cutsceneId: 'act1_father_farewell', durationMs: 20000, skippable: true,
  fadeInMs: 400, fadeOutMs: 400,
  subtitles: [
    { cueId: 'cue_1', startMs: 0, endMs: 3000, textKo: '검을 상자에 넣는다.', textEn: 'He lays the sword in the chest.' },
    { cueId: 'cue_2', startMs: 3000, endMs: 6000, textKo: '등불이 흔들린다.' },
  ],
};
const created = createCutsceneState(CONFIG);
check('create ok idle', created.ok && created.state.status === 'idle' && Object.isFrozen(created.state));
check('input not mutated', eq(CONFIG.subtitles[0].cueId, 'cue_1') && !Object.isFrozen(CONFIG));

// invalid configs
for (const [label, bad] of [
  ['overlap cues', { ...CONFIG, subtitles: [
    { cueId: 'a_1', startMs: 0, endMs: 5000, textKo: 'x' },
    { cueId: 'a_2', startMs: 4000, endMs: 6000, textKo: 'y' }] }],
  ['cue beyond duration', { ...CONFIG, subtitles: [
    { cueId: 'a_1', startMs: 19000, endMs: 20001, textKo: 'x' }] }],
  ['empty cue', { ...CONFIG, subtitles: [{ cueId: 'a_1', startMs: 100, endMs: 100, textKo: 'x' }] }],
  ['dup cueId', { ...CONFIG, subtitles: [
    { cueId: 'a_1', startMs: 0, endMs: 100, textKo: 'x' },
    { cueId: 'a_1', startMs: 100, endMs: 200, textKo: 'y' }] }],
  ['fade too long', { ...CONFIG, fadeInMs: 3001 }],
  ['duration 0', { ...CONFIG, durationMs: 0 }],
  ['extra key', { ...CONFIG, autoplay: true }],
  ['skippable non-bool', { ...CONFIG, skippable: 'yes' }],
]) {
  check(`invalid config ${label}`, !createCutsceneState(bad).ok);
}

// getter fail-closed: getter must not be called
let getterCalls = 0;
const evil = { cutsceneId: 'x_1', durationMs: 1000, skippable: true };
Object.defineProperty(evil, 'fadeInMs', { enumerable: true, get() { getterCalls += 1; return 0; } });
check('getter config rejected, not called', !createCutsceneState(evil).ok && getterCalls === 0);

// --- happy path: play -> fade_in -> playing -> subtitle -> finish -> fade_out -> completed
let r = applyCutsceneEvent(created.state, { eventId: 'e1', type: 'play', atMs: 1000 });
check('play fading_in', r.ok && r.state.status === 'fading_in' && r.state.phaseEndsAtMs === 1400
  && eq(r.effects.map((e) => e.type), ['fade_in_started', 'play_started']));
let state = r.state;
r = applyCutsceneEvent(state, { eventId: 'e1', type: 'play', atMs: 1000 });
check('duplicate eventId', r.ok && r.duplicate && r.state.status === 'fading_in');
r = applyCutsceneEvent(state, { eventId: 'e2', type: 'tick', atMs: 1399 });
check('tick before fade end stays', r.ok && r.state.status === 'fading_in' && r.effects.length === 0);
state = r.state;
r = applyCutsceneEvent(state, { eventId: 'e3', type: 'tick', atMs: 1400 });
check('fade_in_complete at boundary', r.ok && r.state.status === 'playing'
  && eq(r.effects.map((e) => e.type), ['fade_in_complete']));
state = r.state;
let proj = getPlaybackProjection(state, 1400);
check('subtitle cue_1 at pos0 + font', proj.ok && proj.positionMs === 0
  && proj.activeSubtitle.cueId === 'cue_1' && proj.subtitleFont.fontFamily === 'Noto Serif KR');
proj = getPlaybackProjection(state, 1400 + 3000);
check('subtitle cue_2 at boundary 3000', proj.activeSubtitle.cueId === 'cue_2');
proj = getPlaybackProjection(state, 1400 + 6000);
check('no subtitle after cues', proj.activeSubtitle === null && proj.positionMs === 6000);
check('projection time regression', getPlaybackProjection(state, 100).code === 'time-regression');

// media end = 1000+400+20000 = 21400, fade_out ends 21800
r = applyCutsceneEvent(state, { eventId: 'e4', type: 'tick', atMs: 21400 });
check('media_complete -> fading_out', r.ok && r.state.status === 'fading_out'
  && r.state.outcome === 'finished' && r.state.phaseEndsAtMs === 21800
  && eq(r.effects.map((e) => e.type), ['media_complete', 'fade_out_started']));
state = r.state;
r = applyCutsceneEvent(state, { eventId: 'e5', type: 'skip', atMs: 21500 });
check('skip in fading_out rejected', !r.ok && r.code === 'invalid-transition');
r = applyCutsceneEvent(state, { eventId: 'e5', type: 'tick', atMs: 21800 });
check('rejected eventId not consumed; completed', r.ok && r.state.status === 'completed'
  && eq(r.effects.map((e) => e.type), ['fade_out_complete', 'completed']));
state = r.state;
check('completed projection full position',
  getPlaybackProjection(state, 21800).positionMs === 20000);
r = applyCutsceneEvent(state, { eventId: 'e6', type: 'play', atMs: 22000 });
check('play after completed rejected', !r.ok && r.code === 'invalid-transition');
r = applyCutsceneEvent(state, { eventId: 'e7', type: 'tick', atMs: 100 });
check('time regression rejected', !r.ok && r.code === 'time-regression');

// --- skip path
let s2 = createCutsceneState(CONFIG).state;
s2 = applyCutsceneEvent(s2, { eventId: 'p1', type: 'play', atMs: 0 }).state;
s2 = applyCutsceneEvent(s2, { eventId: 'p2', type: 'tick', atMs: 400 }).state;
r = applyCutsceneEvent(s2, { eventId: 'p3', type: 'skip', atMs: 5400 });
check('skip -> fading_out skipped pos5000', r.ok && r.state.status === 'fading_out'
  && r.state.outcome === 'skipped' && r.state.phaseEndsAtMs === 5800
  && r.effects[0].type === 'skipped' && r.effects[0].positionMs === 5000);
r = applyCutsceneEvent(r.state, { eventId: 'p4', type: 'tick', atMs: 99999 });
check('skip fade_out completes', r.ok && r.state.status === 'completed' && r.state.outcome === 'skipped');

// skip not allowed
let s3 = createCutsceneState({ ...CONFIG, skippable: false }).state;
s3 = applyCutsceneEvent(s3, { eventId: 'q1', type: 'play', atMs: 0 }).state;
r = applyCutsceneEvent(s3, { eventId: 'q2', type: 'skip', atMs: 100 });
check('unskippable skip rejected', !r.ok && r.code === 'skip-not-allowed' && r.state.status === 'fading_in');

// zero fades: play straight to playing, finish straight to completed
let s4 = createCutsceneState({ cutsceneId: 'x_1', durationMs: 5000, skippable: true, fadeInMs: 0, fadeOutMs: 0 }).state;
r = applyCutsceneEvent(s4, { eventId: 'z1', type: 'play', atMs: 100 });
check('zero fadeIn playing', r.ok && r.state.status === 'playing' && r.state.phaseEndsAtMs === 5100);
r = applyCutsceneEvent(r.state, { eventId: 'z2', type: 'tick', atMs: 5100 });
check('zero fadeOut completed', r.ok && r.state.status === 'completed'
  && eq(r.effects.map((e) => e.type), ['media_complete', 'completed']));

// cascade: one late tick from fading_in to completed
let s5 = createCutsceneState(CONFIG).state;
s5 = applyCutsceneEvent(s5, { eventId: 'c1', type: 'play', atMs: 0 }).state;
r = applyCutsceneEvent(s5, { eventId: 'c2', type: 'tick', atMs: 999999 });
check('cascade to completed', r.ok && r.state.status === 'completed' && r.state.outcome === 'finished'
  && eq(r.effects.map((e) => e.type),
    ['fade_in_complete', 'media_complete', 'fade_out_started', 'fade_out_complete', 'completed']));

// --- fallback path
let s6 = createCutsceneState(CONFIG).state;
s6 = applyCutsceneEvent(s6, { eventId: 'f1', type: 'play', atMs: 0 }).state;
s6 = applyCutsceneEvent(s6, { eventId: 'f2', type: 'tick', atMs: 400 }).state;
r = applyCutsceneEvent(s6, { eventId: 'f3', type: 'media_error', atMs: 2400, reason: 'decode_error' });
check('fallback entered pos2000', r.ok && r.state.status === 'fallback'
  && r.state.fallbackReason === 'decode_error' && r.effects[0].positionMs === 2000
  && r.state.phaseEndsAtMs === 20400);
s6 = r.state;
proj = getPlaybackProjection(s6, 3400);
check('fallback keeps subtitle timeline', proj.status === 'fallback'
  && proj.activeSubtitle.cueId === 'cue_2' && proj.positionMs === 3000);
r = applyCutsceneEvent(s6, { eventId: 'f4', type: 'media_error', atMs: 3500, reason: 'media_error' });
check('double media_error rejected', !r.ok && r.code === 'invalid-transition');
r = applyCutsceneEvent(s6, { eventId: 'f5', type: 'media_recovered', atMs: 4400 });
check('fallback recovered pos4000', r.ok && r.state.status === 'playing'
  && r.state.fallbackReason === null && r.effects[0].positionMs === 4000);
s6 = r.state;
r = applyCutsceneEvent(s6, { eventId: 'f6', type: 'media_error', atMs: 4500, reason: 'bogus' });
check('bad fallback reason rejected', !r.ok && r.code === 'invalid_input');
r = applyCutsceneEvent(s6, { eventId: 'f7', type: 'tick', atMs: 4500, reason: 'media_error' });
check('reason on tick rejected', !r.ok && r.code === 'invalid_input');

// fallback natural finish + fallback skip
let s7 = createCutsceneState(CONFIG).state;
s7 = applyCutsceneEvent(s7, { eventId: 'g1', type: 'play', atMs: 0 }).state;
r = applyCutsceneEvent(s7, { eventId: 'g2', type: 'media_error', atMs: 100, reason: 'load_timeout' });
check('fallback during fade_in', r.ok && r.state.status === 'fallback' && r.effects[0].positionMs === 0);
r = applyCutsceneEvent(r.state, { eventId: 'g3', type: 'tick', atMs: 999999 });
check('fallback finishes on timeline', r.ok && r.state.status === 'completed'
  && r.effects.some((e) => e.type === 'media_complete' && e.fromFallback === true));
let s8 = createCutsceneState(CONFIG).state;
s8 = applyCutsceneEvent(s8, { eventId: 'h1', type: 'play', atMs: 0 }).state;
s8 = applyCutsceneEvent(s8, { eventId: 'h2', type: 'media_error', atMs: 100, reason: 'media_error' }).state;
r = applyCutsceneEvent(s8, { eventId: 'h3', type: 'skip', atMs: 200 });
check('fallback skip allowed', r.ok && r.state.outcome === 'skipped');

// serialize roundtrip + forged state
const ser = serializeState(s6);
check('serialize ok', ser.ok);
const de = deserializeState(ser.json);
check('deserialize roundtrip', de.ok && eq(de.state, clone(s6)) && isValidCutsceneState(de.state));
const forged = clone(s6); forged.status = 'completed'; forged.outcome = null;
check('forged completed w/o outcome rejected', !deserializeState(JSON.stringify(forged)).ok
  && !isValidCutsceneState(forged));
const forged2 = clone(s6); forged2.phaseEndsAtMs += 1;
check('forged phaseEnds rejected', !isValidCutsceneState(forged2));
check('deserialize garbage', !deserializeState('{nope').ok && !deserializeState(42).ok);
check('invalid state arg', applyCutsceneEvent(null, { eventId: 'x', type: 'play', atMs: 0 }).code === 'invalid_state');

// getter in event not called
let evGetter = 0;
const evilEvent = { eventId: 'ev1', type: 'tick' };
Object.defineProperty(evilEvent, 'atMs', { enumerable: true, get() { evGetter += 1; return 0; } });
r = applyCutsceneEvent(s6, evilEvent);
check('getter event rejected, not called', !r.ok && evGetter === 0);

// purity: no clock/random/DOM/io in module source
const src = readFileSync(join(HERE, '../modules/cutscene_playback_fsm_v1.js'), 'utf8');
for (const banned of ['Date.now', 'Math.random', 'document.', 'window.', 'fetch(', 'require(', 'process.']) {
  check(`purity no ${banned}`, !src.includes(banned));
}

check('fade 3000 accepted (#759 goddess linger)', createCutsceneState({ ...CONFIG, fadeOutMs: 3000 }).ok);

// --- #764: 60fps tick은 영수증을 채우지 않는다 (13.5초 + fadeOut 3000 = 16.5초)
{
  const cfg60 = {
    cutsceneId: 'goddess_descent', durationMs: 13500, skippable: true,
    fadeInMs: 0, fadeOutMs: 3000,
    subtitles: [{ cueId: 'cue_1', startMs: 0, endMs: 13500, textKo: '용사여, 등불을 밝혀라' }],
  };
  let st = createCutsceneState(cfg60).state;
  st = applyCutsceneEvent(st, { eventId: 'play60', type: 'play', atMs: 0 }).state;
  const effectTypes = [];
  let ticks = 0; let allOk = true; let projMid = null;
  for (let atMs = 16; st.status !== 'completed' && atMs <= 20000; atMs += 16) {
    const rr = applyCutsceneEvent(st, { eventId: `tick_${ticks}`, type: 'tick', atMs });
    if (!rr.ok) { allOk = false; break; }
    ticks += 1;
    effectTypes.push(...rr.effects.map((e) => e.type));
    st = rr.state;
    if (atMs === 8000) projMid = getPlaybackProjection(st, atMs);
  }
  check('60fps 16.5s full playback completes (no event-log-full)',
    allOk && ticks > 1000 && st.status === 'completed' && st.outcome === 'finished');
  check('60fps transition effects exactly once',
    eq(effectTypes, ['media_complete', 'fade_out_started', 'fade_out_complete', 'completed']));
  check('60fps ticks not recorded in processedEventIds',
    eq(st.processedEventIds, ['play60']));
  check('60fps mid projection progress/subtitle separated from receipts',
    projMid.ok && projMid.positionMs === 8000 && projMid.activeSubtitle.cueId === 'cue_1');
  check('60fps completed state serializes/deserializes',
    deserializeState(serializeState(st).json).ok);
}

// tick 재전송 멱등: 전환 tick 재전송은 효과 없음, 지난 tick은 time-regression
{
  let st = createCutsceneState(CONFIG).state;
  st = applyCutsceneEvent(st, { eventId: 't0', type: 'play', atMs: 0 }).state;
  const first = applyCutsceneEvent(st, { eventId: 't1', type: 'tick', atMs: 400 });
  const resent = applyCutsceneEvent(first.state, { eventId: 't1', type: 'tick', atMs: 400 });
  check('transition tick resent: ok, no effects, no advance',
    resent.ok && resent.effects.length === 0 && resent.state.status === 'playing'
    && eq(resent.state.processedEventIds, ['t0']));
  check('stale tick resent: time-regression',
    applyCutsceneEvent(first.state, { eventId: 't_old', type: 'tick', atMs: 399 }).code === 'time-regression');
}

// 128 tick 이후 skip / error·retry도 막히지 않는다
{
  const cfg = { cutsceneId: 'skip60', durationMs: 13500, skippable: true, fadeInMs: 0, fadeOutMs: 3000 };
  let st = createCutsceneState(cfg).state;
  st = applyCutsceneEvent(st, { eventId: 'sp', type: 'play', atMs: 0 }).state;
  for (let i = 1; i <= 300; i += 1) {
    st = applyCutsceneEvent(st, { eventId: `st_${i}`, type: 'tick', atMs: i * 16 }).state;
  }
  let rr = applyCutsceneEvent(st, { eventId: 'skip1', type: 'skip', atMs: 4816 });
  check('skip after 300 ticks', rr.ok && rr.state.status === 'fading_out' && rr.state.outcome === 'skipped');
  st = rr.state;
  for (let atMs = 4832; st.status !== 'completed' && atMs <= 12000; atMs += 16) {
    rr = applyCutsceneEvent(st, { eventId: `sf_${atMs}`, type: 'tick', atMs });
    if (!rr.ok) break;
    st = rr.state;
  }
  check('skip fade-out completes via ticks', rr.ok && st.status === 'completed'
    && eq(st.processedEventIds, ['sp', 'skip1']));
}
{
  const cfg = { cutsceneId: 'retry60', durationMs: 20000, skippable: true, fadeInMs: 0, fadeOutMs: 0 };
  let st = createCutsceneState(cfg).state;
  st = applyCutsceneEvent(st, { eventId: 'rp', type: 'play', atMs: 0 }).state;
  for (let i = 1; i <= 200; i += 1) {
    st = applyCutsceneEvent(st, { eventId: `rt_${i}`, type: 'tick', atMs: i * 16 }).state;
  }
  let rr = applyCutsceneEvent(st, { eventId: 'rerr', type: 'media_error', atMs: 3216, reason: 'decode_error' });
  check('media_error after 200 ticks', rr.ok && rr.state.status === 'fallback');
  st = rr.state;
  for (let i = 1; i <= 200; i += 1) {
    st = applyCutsceneEvent(st, { eventId: `rft_${i}`, type: 'tick', atMs: 3216 + i * 16 }).state;
  }
  rr = applyCutsceneEvent(st, { eventId: 'rrec', type: 'media_recovered', atMs: 6432 });
  check('media_recovered after fallback ticks', rr.ok && rr.state.status === 'playing');
  rr = applyCutsceneEvent(rr.state, { eventId: 'rend', type: 'tick', atMs: 20000 });
  check('error/retry playback completes', rr.ok && rr.state.status === 'completed'
    && eq(rr.state.processedEventIds, ['rp', 'rerr', 'rrec']));
}

// error/recovered 반복 200회: ring 128 상한, 완료 tick 가능
{
  const cfg = { cutsceneId: 'ring1', durationMs: 60000, skippable: true, fadeInMs: 0, fadeOutMs: 0 };
  let st = applyCutsceneEvent(createCutsceneState(cfg).state,
    { eventId: 'ring_play', type: 'play', atMs: 0 }).state;
  let atMs = 0; let allOk = true;
  for (let i = 0; i < 200; i += 1) {
    atMs += 16;
    let rr = applyCutsceneEvent(st, { eventId: `err_${i}`, type: 'media_error', atMs, reason: 'media_error' });
    if (!rr.ok) { allOk = false; break; }
    st = rr.state;
    atMs += 16;
    rr = applyCutsceneEvent(st, { eventId: `rec_${i}`, type: 'media_recovered', atMs });
    if (!rr.ok) { allOk = false; break; }
    st = rr.state;
  }
  check('200x error/recovered never log-full', allOk && st.status === 'playing');
  check('processedEventIds ring capped at 128, oldest evicted',
    st.processedEventIds.length === 128 && !st.processedEventIds.includes('ring_play')
    && st.processedEventIds.includes('rec_199'));
  check('recent duplicate still duplicate',
    applyCutsceneEvent(st, { eventId: 'rec_199', type: 'media_recovered', atMs }).duplicate === true);
  const rr = applyCutsceneEvent(st, { eventId: 'ring_end', type: 'tick', atMs: 60000 });
  check('completion tick after ring full', rr.ok && rr.state.status === 'completed');
  check('evicted play resent after completed: invalid-transition',
    applyCutsceneEvent(rr.state, { eventId: 'ring_play', type: 'play', atMs: 60016 }).code === 'invalid-transition');
}

// 구버전 stuck 상태(영수증 128개 가득)도 deserialize 후 tick/skip 가능
{
  let st = createCutsceneState({ cutsceneId: 'legacy1', durationMs: 13500, skippable: true, fadeInMs: 0, fadeOutMs: 3000 }).state;
  st = applyCutsceneEvent(st, { eventId: 'lp', type: 'play', atMs: 0 }).state;
  const legacy = clone(st);
  legacy.processedEventIds = Array.from({ length: 128 }, (_, i) => `legacy_tick_${i}`);
  legacy.lastAtMs = 2048;
  const de = deserializeState(JSON.stringify(legacy));
  check('legacy full-log state deserializes', de.ok);
  const rr = applyCutsceneEvent(de.state, { eventId: 'legacy_end', type: 'tick', atMs: 16500 });
  check('legacy full-log completion tick not stuck', rr.ok && rr.state.status === 'completed');
  const rs = applyCutsceneEvent(de.state, { eventId: 'legacy_skip', type: 'skip', atMs: 2064 });
  check('legacy full-log skip ring-evicts', rs.ok && rs.state.outcome === 'skipped'
    && rs.state.processedEventIds.length === 128
    && rs.state.processedEventIds[127] === 'legacy_skip');
}

// --- #764: Proxy trap fail-closed (공개 함수 throw 금지)
function noThrow(label, fn, pred) {
  let out; let threw = false;
  try { out = fn(); } catch { threw = true; }
  check(label, !threw && pred(out));
}
{
  const throwProto = new Proxy({}, { getPrototypeOf() { throw new Error('trap'); } });
  noThrow('proxy getPrototypeOf create fail-closed',
    () => createCutsceneState(throwProto), (o) => o.ok === false && o.code === 'invalid_input');
  noThrow('proxy getPrototypeOf isValid false', () => isValidCutsceneState(throwProto), (o) => o === false);
  noThrow('proxy getPrototypeOf style fail-closed',
    () => validateSubtitleStyle(throwProto), (o) => o.ok === false);
  const validState = createCutsceneState(CONFIG).state;
  noThrow('proxy getPrototypeOf event fail-closed, state kept',
    () => applyCutsceneEvent(validState, throwProto),
    (o) => o.ok === false && o.code === 'invalid_input' && o.state.status === 'idle');

  const throwOwnKeys = new Proxy({ ...CONFIG }, { ownKeys() { throw new Error('trap'); } });
  noThrow('proxy ownKeys create fail-closed', () => createCutsceneState(throwOwnKeys), (o) => o.ok === false);
  noThrow('proxy ownKeys state apply fail-closed',
    () => applyCutsceneEvent(throwOwnKeys, { eventId: 'x1', type: 'play', atMs: 0 }),
    (o) => o.ok === false && o.code === 'invalid_state' && o.state === null);
  noThrow('proxy ownKeys serialize fail-closed', () => serializeState(throwOwnKeys), (o) => o.ok === false);
  noThrow('proxy ownKeys projection fail-closed',
    () => getPlaybackProjection(throwOwnKeys, 0), (o) => o.ok === false);

  const throwDesc = new Proxy({ ...CONFIG }, {
    getOwnPropertyDescriptor() { throw new Error('trap'); },
  });
  noThrow('proxy descriptor create fail-closed', () => createCutsceneState(throwDesc), (o) => o.ok === false);

  const { proxy: revoked, revoke } = Proxy.revocable({ ...CONFIG }, {});
  revoke();
  noThrow('revoked proxy create fail-closed', () => createCutsceneState(revoked), (o) => o.ok === false);
  noThrow('revoked proxy isValid false', () => isValidCutsceneState(revoked), (o) => o === false);
  noThrow('revoked proxy deserialize fail-closed', () => deserializeState(revoked), (o) => o.ok === false);
  noThrow('proxy atMs projection fail-closed',
    () => getPlaybackProjection(validState, revoked), (o) => o.ok === false);

  // 중첩 배열 Proxy: ownKeys/descriptor trap
  const cuesOwnKeys = new Proxy([...CONFIG.subtitles], { ownKeys() { throw new Error('trap'); } });
  noThrow('nested array proxy ownKeys fail-closed',
    () => createCutsceneState({ ...CONFIG, subtitles: cuesOwnKeys }), (o) => o.ok === false);
  const cuesDesc = new Proxy([...CONFIG.subtitles], {
    getOwnPropertyDescriptor() { throw new Error('trap'); },
  });
  noThrow('nested array proxy descriptor fail-closed',
    () => createCutsceneState({ ...CONFIG, subtitles: cuesDesc }), (o) => o.ok === false);
  // length get trap: descriptor로만 읽으므로 getter/trap 호출 없이 처리된다
  let lengthGets = 0;
  const cuesGet = new Proxy([...CONFIG.subtitles], {
    get(target, prop, receiver) {
      if (prop === 'length') { lengthGets += 1; throw new Error('trap'); }
      return Reflect.get(target, prop, receiver);
    },
  });
  noThrow('array length get trap never invoked',
    () => createCutsceneState({ ...CONFIG, subtitles: cuesGet }),
    (o) => o.ok === true && lengthGets === 0);
  // descriptor가 accessor를 주장해도 getter는 호출하지 않고 거부
  let trapGetterCalls = 0;
  const accessorDesc = new Proxy({ ...CONFIG }, {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === 'durationMs') {
        return { configurable: true, enumerable: true, get() { trapGetterCalls += 1; throw new Error('trap'); } };
      }
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  noThrow('proxy accessor descriptor rejected, getter not called',
    () => createCutsceneState(accessorDesc), (o) => o.ok === false && trapGetterCalls === 0);
  // 순환 입력도 throw 없이 거부
  const cyclic = { cutsceneId: 'x_1', durationMs: 1000, skippable: true };
  cyclic.self = cyclic;
  noThrow('cyclic config fail-closed', () => createCutsceneState(cyclic), (o) => o.ok === false);
}


// --- #764 보완: 동일 atMs 65쌍 error/recovered 후 최초 error 재전송 차단
{
  const cfg = { cutsceneId: 'same_at1', durationMs: 60000, skippable: true, fadeInMs: 0, fadeOutMs: 0 };
  let st = applyCutsceneEvent(createCutsceneState(cfg).state,
    { eventId: 'play0', type: 'play', atMs: 1000 }).state;
  let allOk = true;
  for (let i = 0; i < 65; i += 1) {
    let rr = applyCutsceneEvent(st,
      { eventId: `error_${i}`, type: 'media_error', atMs: 1000, reason: 'media_error' });
    if (!rr.ok || rr.duplicate) { allOk = false; break; }
    st = rr.state;
    rr = applyCutsceneEvent(st, { eventId: `recovered_${i}`, type: 'media_recovered', atMs: 1000 });
    if (!rr.ok || rr.duplicate) { allOk = false; break; }
    st = rr.state;
  }
  check('65x same-atMs error/recovered all accepted', allOk && st.status === 'playing');
  check('same-atMs ring evicted error_0 but sameAtMsEventIds keeps it',
    st.processedEventIds.length === 128 && !st.processedEventIds.includes('error_0')
    && st.sameAtMsEventIds.includes('error_0') && st.sameAtMsEventIds.length === 131);
  const resent = applyCutsceneEvent(st,
    { eventId: 'error_0', type: 'media_error', atMs: 1000, reason: 'media_error' });
  check('resent error_0 after ring eviction: duplicate, no fallback re-entry',
    resent.ok && resent.duplicate === true && resent.effects.length === 0
    && resent.state.status === 'playing');
  check('resent recovered_0/play0 also duplicate',
    applyCutsceneEvent(st, { eventId: 'recovered_0', type: 'media_recovered', atMs: 1000 }).duplicate === true
    && applyCutsceneEvent(st, { eventId: 'play0', type: 'play', atMs: 1000 }).duplicate === true);
  // 시각이 전진하면 sameAt 집합은 비워지고, 오래된 재전송은 time-regression.
  st = applyCutsceneEvent(st, { eventId: 'tick_next', type: 'tick', atMs: 1016 }).state;
  check('sameAtMsEventIds cleared when time advances', st.sameAtMsEventIds.length === 0);
  check('stale error_0 resent after advance: time-regression, no fallback',
    applyCutsceneEvent(st, { eventId: 'error_0', type: 'media_error', atMs: 1000, reason: 'media_error' }).code
      === 'time-regression' && st.status === 'playing');
  check('same-atMs state serialize/deserialize roundtrip',
    deserializeState(serializeState(st).json).ok);
}

// --- #764 보완: attempt seq 워터마크 (오래된 콜백 duplicate 차단)
{
  const cfg = { cutsceneId: 'seq1', durationMs: 60000, skippable: true, fadeInMs: 0, fadeOutMs: 0 };
  let st = applyCutsceneEvent(createCutsceneState(cfg).state,
    { eventId: 'splay', type: 'play', atMs: 0, seq: 0 }).state;
  check('seq watermark starts at play seq', st.lastEventSeq === 0);
  let seq = 0; let allOk = true;
  for (let i = 0; i < 65; i += 1) {
    seq += 1;
    let rr = applyCutsceneEvent(st,
      { eventId: `serr_${i}`, type: 'media_error', atMs: 1000, reason: 'decode_error', seq });
    if (!rr.ok || rr.duplicate) { allOk = false; break; }
    st = rr.state;
    seq += 1;
    rr = applyCutsceneEvent(st, { eventId: `srec_${i}`, type: 'media_recovered', atMs: 1000, seq });
    if (!rr.ok || rr.duplicate) { allOk = false; break; }
    st = rr.state;
  }
  check('65x seq error/recovered accepted, watermark at 130',
    allOk && st.status === 'playing' && st.lastEventSeq === 130);
  const resent = applyCutsceneEvent(st,
    { eventId: 'serr_0', type: 'media_error', atMs: 1000, reason: 'decode_error', seq: 1 });
  check('resent serr_0 (seq 1) duplicate via watermark, no fallback',
    resent.ok && resent.duplicate === true && resent.state.status === 'playing'
    && resent.effects.length === 0);
  // 시각이 지나도 seq 재전송은 duplicate로 확정된다(time-regression 아님).
  st = applyCutsceneEvent(st, { eventId: 'stick', type: 'tick', atMs: 5000 }).state;
  check('seq resent after time advance still duplicate',
    applyCutsceneEvent(st,
      { eventId: 'serr_0', type: 'media_error', atMs: 1000, reason: 'decode_error', seq: 1 }).duplicate === true);
  check('unseen stale seq callback blocked as duplicate, no transition',
    (() => {
      const rr = applyCutsceneEvent(st,
        { eventId: 'stale_new', type: 'media_error', atMs: 5000, reason: 'media_error', seq: 42 });
      return rr.ok && rr.duplicate === true && rr.state.status === 'playing';
    })());
  // 거부된 이벤트는 seq를 소비하지 않는다: 같은 seq로 재시도 가능.
  const rejected = applyCutsceneEvent(st,
    { eventId: 'srec_bad', type: 'media_recovered', atMs: 5000, seq: 131 });
  check('invalid recovered rejected, seq not consumed',
    !rejected.ok && rejected.code === 'invalid-transition');
  const retry = applyCutsceneEvent(st,
    { eventId: 'serr_next', type: 'media_error', atMs: 5000, reason: 'media_error', attemptSeq: 131 });
  check('attemptSeq alias accepted after rejection', retry.ok && retry.state.status === 'fallback'
    && retry.state.lastEventSeq === 131);
  // tick seq는 워터마크를 움직이지 않는다.
  const tickSeq = applyCutsceneEvent(retry.state,
    { eventId: 'stick2', type: 'tick', atMs: 5016, seq: 9999 });
  check('tick seq does not advance watermark',
    tickSeq.ok && tickSeq.state.lastEventSeq === 131);
  check('invalid seq values rejected',
    !applyCutsceneEvent(st, { eventId: 'x1', type: 'skip', atMs: 5000, seq: -1 }).ok
    && !applyCutsceneEvent(st, { eventId: 'x2', type: 'skip', atMs: 5000, seq: 1.5 }).ok
    && !applyCutsceneEvent(st, { eventId: 'x3', type: 'skip', atMs: 5000, seq: 200, attemptSeq: 201 }).ok);
}

// 구버전(v1.0.x) 상태 deserialize/apply 호환: 새 필드 기본값 채움
{
  let st = createCutsceneState(CONFIG).state;
  st = applyCutsceneEvent(st, { eventId: 'lp1', type: 'play', atMs: 0 }).state;
  const legacy = clone(st);
  delete legacy.lastEventSeq;
  delete legacy.sameAtMsEventIds;
  const de = deserializeState(JSON.stringify(legacy));
  check('legacy v1.0.x state deserializes', de.ok && isValidCutsceneState(de.state));
  const rr = applyCutsceneEvent(de.state, { eventId: 'lp2', type: 'tick', atMs: 400 });
  check('legacy state apply migrates new fields',
    rr.ok && rr.state.lastEventSeq === null && Array.isArray(rr.state.sameAtMsEventIds));
}

console.log(`cutscene_playback_fsm_v1: ${checks - failures}/${checks} PASS`);
if (failures > 0) process.exit(1);
