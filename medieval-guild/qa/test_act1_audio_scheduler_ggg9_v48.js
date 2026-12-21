// test_act1_audio_scheduler_ggg9_v48.js — GGG9 QA (node 실행, 순수 로직만 검증)
import {
  ACT1_AUDIO_CUES_V48, AUDIO_CUE_CATEGORIES_V48, validateCue, validateCatalog,
  getCue, listCues, distanceGain, planCuePlayback, planCueQueue, planDucking,
} from '../src/rpg/act1_audio_scheduler_ggg9_v48.js';

let pass = 0; let fail = 0;
const check = (name, cond) => { if (cond) { pass += 1; } else { fail += 1; console.log('FAIL', name); } };

// 카탈로그
check('catalog ok', validateCatalog().ok && validateCatalog().count === ACT1_AUDIO_CUES_V48.length);
check('catalog count>=24', ACT1_AUDIO_CUES_V48.length >= 24);
check('categories 8', AUDIO_CUE_CATEGORIES_V48.length === 8
  && AUDIO_CUE_CATEGORIES_V48.every((c) => listCues(c).length >= 1));
check('boss cues priority5', listCues('boss').every((c) => c.priority === 5));
check('labels hangul', ACT1_AUDIO_CUES_V48.every((c) => /[가-힣]/.test(c.labelKo)));
check('gain range', ACT1_AUDIO_CUES_V48.every((c) => c.gain > 0 && c.gain <= 1));
check('getCue copy', getCue('boss_defeat').labelKo === '보스 격파' && getCue('nope') === null && getCue(42) === null);
check('list unknown category', listCues('constructor').length === 0);

// 변조/오염
const good = getCue('combat_hit');
check('validate good', validateCue(good).ok);
check('tampered gain', !validateCue({ ...good, gain: 0.01 }).ok);
check('tampered priority', !validateCue({ ...good, priority: 5 }).ok);
check('english label', !validateCue({ ...good, labelKo: 'hit' }).ok);
check('huge gain', !validateCue({ ...good, gain: 1e250 }).ok);
check('unknown cue', !validateCue({ ...good, id: 'combat_hitt' }).ok);
check('catalog duplicate', !validateCatalog([...ACT1_AUDIO_CUES_V48.slice(1), ACT1_AUDIO_CUES_V48[1]]).ok);
check('catalog sparse', !validateCatalog(new Array(ACT1_AUDIO_CUES_V48.length)).ok);
let getterCalls = 0;
const evil = { ...good };
Object.defineProperty(evil, 'gain', { enumerable: true, get() { getterCalls += 1; throw new Error('boom'); } });
check('getter not executed', !validateCue(evil).ok && getterCalls === 0);
const evilHidden = { ...good };
Object.defineProperty(evilHidden, 'secret', { enumerable: false, get() { getterCalls += 1; throw new Error('boom'); } });
check('hidden getter not executed', !validateCue(evilHidden).ok && getterCalls === 0);

// 거리 감쇠
check('distance 0m', distanceGain('combat_hit', 0) === 1);
check('distance 30m half', distanceGain('combat_hit', 30) === 0.5);
check('distance out of range', distanceGain('combat_hit', 60) === 0 && distanceGain('combat_hit', 1e250) === 0);
check('non-spatial ignores distance', distanceGain('ui_click', 999) === 1);
check('distance invalid', distanceGain('combat_hit', -1) === 0 && distanceGain('combat_hit', NaN) === 0);

// 재생 계획 기본
const base = planCuePlayback({ cueId: 'combat_hit', nowMs: 10000, eventId: 'ev1' });
check('playback ok', base.ok && base.gain === 0.65 && base.recordEventId === 'ev1');
check('master scale', planCuePlayback({ cueId: 'combat_hit', nowMs: 10000, masterVolume: 0.5 }).gain === 0.325);
check('distance scale', planCuePlayback({ cueId: 'combat_hit', nowMs: 10000, distanceM: 30 }).gain === 0.325);
check('muted', planCuePlayback({ cueId: 'combat_hit', nowMs: 10000, muted: true }).reason === 'muted');
check('unknown cue playback', planCuePlayback({ cueId: '__proto__', nowMs: 0 }).reason === 'cue-unknown');
check('huge now', !planCuePlayback({ cueId: 'combat_hit', nowMs: Number.MAX_VALUE }).ok);
check('negative distance spatial', planCuePlayback({ cueId: 'combat_hit', nowMs: 0, distanceM: -5 }).reason === 'distance-invalid');
check('out of range playback', planCuePlayback({ cueId: 'town_bell', nowMs: 0, distanceM: 100 }).reason === 'out-of-range');

// 쿨다운/중복
const cd = planCuePlayback({ cueId: 'boss_enrage_warn', nowMs: 1000, lastPlayedAtMs: 0 });
check('cooldown blocks', !cd.ok && cd.reason === 'cooldown' && cd.retryAfterMs === 2000);
check('cooldown elapsed', planCuePlayback({ cueId: 'boss_enrage_warn', nowMs: 3000, lastPlayedAtMs: 0 }).ok);
check('duplicate event', planCuePlayback({
  cueId: 'loot_legendary', nowMs: 99999, eventId: 'drop:1', recentEventIds: ['drop:1'],
}).reason === 'duplicate-event');
check('new event ok', planCuePlayback({
  cueId: 'loot_legendary', nowMs: 99999, eventId: 'drop:2', recentEventIds: ['drop:1'],
}).ok);
check('event ledger shape', !planCuePlayback({
  cueId: 'loot_gold', nowMs: 0, eventId: 'x', recentEventIds: [42],
}).ok);

// 보이스 제한/선점
const sameFull = Array.from({ length: 1 }, () => ({ cueId: 'boss_defeat', startedAtMs: 9000, eventId: 'b1' }));
check('cue voice limit', planCuePlayback({ cueId: 'boss_defeat', nowMs: 10000, active: sameFull }).reason === 'cue-voice-limit');
check('expired voice freed', planCuePlayback({ cueId: 'boss_defeat', nowMs: 20000, active: sameFull }).ok);
const globalFull = Array.from({ length: 16 }, (_, i) => ({ cueId: 'town_bell', startedAtMs: 9000, eventId: `amb${i}` }));
const steal = planCuePlayback({ cueId: 'boss_phase_warn', nowMs: 10000, active: globalFull });
check('priority steal', steal.ok && steal.stealEventId === 'amb0');
const noSteal = planCuePlayback({ cueId: 'town_blacksmith', nowMs: 10000, active: globalFull });
check('low priority blocked', !noSteal.ok && noSteal.reason === 'voice-limit');
check('active shape forged', !planCuePlayback({
  cueId: 'ui_click', nowMs: 10000, active: [{ cueId: 'nope', startedAtMs: 0 }],
}).ok);
check('active future forged', !planCuePlayback({
  cueId: 'ui_click', nowMs: 10000, active: [{ cueId: 'ui_click', startedAtMs: 99999 }],
}).ok);
const evilInput = { cueId: 'ui_click' };
Object.defineProperty(evilInput, 'nowMs', { enumerable: true, get() { getterCalls += 1; throw new Error('boom'); } });
check('input getter not executed', !planCuePlayback(evilInput).ok && getterCalls === 0);

// 큐
const q = planCueQueue({
  requests: [
    { cueId: 'ui_click', atMs: 0, eventId: 'a' },
    { cueId: 'boss_defeat', atMs: 50, eventId: 'b' },
    { cueId: 'combat_hit', atMs: 10, eventId: 'c' },
    { cueId: 'combat_hit', atMs: 10, eventId: 'c' },
  ],
});
check('queue priority order', q.ok && q.queue[0].cueId === 'boss_defeat' && q.queue.length === 3);
const qCap = planCueQueue({
  limit: 2,
  requests: Array.from({ length: 6 }, (_, i) => ({ cueId: 'combat_hit', atMs: i, eventId: `h${i}` })),
});
check('queue limit', qCap.ok && qCap.queue.length === 2 && qCap.dropped === 4);
const qVoice = planCueQueue({
  requests: Array.from({ length: 4 }, (_, i) => ({ cueId: 'boss_defeat', atMs: i, eventId: `d${i}` })),
});
check('queue per-cue voice cap', qVoice.ok && qVoice.queue.length === 1);
check('queue sparse', !planCueQueue({ requests: new Array(3) }).ok);
check('queue unknown', !planCueQueue({ requests: [{ cueId: 'constructor', atMs: 0 }] }).ok);

// 덕킹
check('duck idle', planDucking({ nowMs: 10000, active: [] }).bgmGain === 1);
const duckVoice = planDucking({ nowMs: 10000, active: [{ cueId: 'boss_intro_roar', startedAtMs: 9000 }] });
check('duck voice -12db', duckVoice.ok && duckVoice.duckDb === -12 && duckVoice.bgmGain < 0.3);
const duckBoss = planDucking({ nowMs: 10000, active: [{ cueId: 'boss_phase_warn', startedAtMs: 9500 }] });
check('duck priority5 -9db', duckBoss.duckDb === -9);
const duckAmb = planDucking({ nowMs: 10000, active: [{ cueId: 'town_bell', startedAtMs: 9000 }] });
check('duck ambience none', duckAmb.duckDb === 0 && duckAmb.bgmGain === 1);
check('duck expired idle', planDucking({ nowMs: 99999, active: [{ cueId: 'boss_intro_roar', startedAtMs: 0 }] }).duckDb === 0);

console.log(`QA ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
