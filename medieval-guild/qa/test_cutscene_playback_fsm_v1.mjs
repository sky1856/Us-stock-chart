// QA for cutscene_playback_fsm_v1 v1.0.0 (module-qa-only)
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

check('meta', BLOCK_META.id === 'cutscene_playback_fsm_v1' && BLOCK_META.version === '1.0.1'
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
console.log(`cutscene_playback_fsm_v1: ${checks - failures}/${checks} PASS`);
if (failures > 0) process.exit(1);
