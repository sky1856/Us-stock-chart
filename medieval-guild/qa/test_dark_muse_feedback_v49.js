// Dark Muse Engine v1.3.0 feedback layer QA — node test_dark_muse_feedback_v49.js
import assert from 'node:assert/strict';
import * as F from '../src/rpg/dark_muse_feedback_v49.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', n, name); };

t('meta', () => {
  assert.equal(F.ENGINE_VERSION, '1.3.0');
  assert.equal(F.MODULE_ID, 'dark_muse_feedback');
  assert.equal(F.BLOCK_META.kind, 'pure');
  assert.ok(Object.isFrozen(F.BLOCK_META));
  assert.deepEqual([...F.BLOCK_META.deps], []);
});
t('prefs defaults and shape', () => {
  const r = F.validateFeedbackPrefs({});
  assert.ok(r.ok); assert.equal(r.prefs.haptics, true); assert.equal(r.prefs.intensity, 1);
  assert.equal(F.validateFeedbackPrefs({ muted: 'yes' }).ok, false);
  assert.equal(F.validateFeedbackPrefs({ intensity: 2 }).ok, false);
  assert.equal(F.validateFeedbackPrefs(null).ok, false);
});
t('hitstop grades and cap', () => {
  assert.equal(F.planHitstop({ grade: 'graze' }).grantedMs, 0);
  assert.equal(F.planHitstop({ grade: 'light' }).grantedMs, 35);
  assert.equal(F.planHitstop({ grade: 'boss_kill' }).grantedMs, 180);
  assert.equal(F.planHitstop({ grade: 'nope' }).ok, false);
});
t('hitstop combo bonus capped', () => {
  const r = F.planHitstop({ grade: 'heavy', combo: 999 });
  assert.equal(r.requestedMs, Math.round(70 * 1.2));
  assert.equal(F.planHitstop({ grade: 'heavy', combo: -1 }).ok, false);
});
t('hitstop per-second budget trims', () => {
  const r = F.planHitstop({ grade: 'critical', recentHitstopMs: 330 });
  assert.equal(r.grantedMs, 30); assert.equal(r.trimmedByBudget, true);
  const full = F.planHitstop({ grade: 'critical', recentHitstopMs: 360 });
  assert.equal(full.grantedMs, 0); assert.deepEqual([...full.samples], []);
});
t('hitstop reduced motion and curve', () => {
  const r = F.planHitstop({ grade: 'critical', prefs: { reducedMotion: true } });
  assert.equal(r.grantedMs, 44);
  const c = F.planHitstop({ grade: 'heavy' });
  assert.equal(c.samples[0].timescale, 0.05);
  assert.equal(c.samples[c.samples.length - 1].timescale, 1);
});
t('shake decay ends at zero, deterministic', () => {
  const a = F.planScreenShake({ grade: 'critical', seed: 7 });
  const b = F.planScreenShake({ grade: 'critical', seed: 7 });
  assert.deepEqual(a.samples, b.samples);
  const last = a.samples[a.samples.length - 1];
  assert.equal(last.x, 0); assert.equal(last.y, 0);
  for (const s of a.samples) assert.ok(Math.abs(s.x) <= 10 && Math.abs(s.y) <= 10);
});
t('shake caps and reduced motion', () => {
  const r = F.planScreenShake({ magnitudePx: 999, durationMs: 9999 });
  assert.equal(r.magnitudePx, 24); assert.equal(r.durationMs, 600); assert.equal(r.capped, true);
  const rm = F.planScreenShake({ grade: 'boss_kill', prefs: { reducedMotion: true } });
  assert.equal(rm.magnitudePx, 0);
  assert.ok(rm.samples.every(s => s.x === 0 && s.y === 0));
});
t('bus mix gains and ducking', () => {
  const r = F.planSoundBusMix({ buses: { master: 0, music: -6, sfx: -3, voice: -2 }, voiceActive: true });
  assert.ok(r.ok); assert.equal(r.ducked, true);
  assert.equal(r.gains.music.db, -12);
  assert.ok(Math.abs(r.gains.sfx.linear - 0.7079) < 0.001);
  assert.ok(r.limiterScale <= 1);
});
t('bus mix mute and unknown bus', () => {
  const r = F.planSoundBusMix({ buses: { sfx: 0 }, prefs: { muted: true } });
  assert.equal(r.gains.sfx.linear, 0); assert.equal(r.estimatedPeak, 0);
  assert.equal(F.planSoundBusMix({ buses: { radio: 0 } }).ok, false);
  assert.equal(F.planSoundBusMix({ buses: { sfx: 99 } }).ok, false);
});
t('voice allocation priority and steal', () => {
  const reqs = Array.from({ length: 30 }, (_, i) => ({ id: 'v' + i, bus: 'sfx', priority: i, ageMs: i }));
  const r = F.planVoiceAllocation({ requests: reqs, mobile: true });
  assert.equal(r.accepted.length, 24); assert.equal(r.stolen.length, 6);
  assert.equal(r.accepted[0], 'v29'); assert.ok(r.stolen.includes('v0'));
  assert.equal(r.perBus.sfx, 24);
});
t('voice allocation rejects duplicates', () => {
  const dup = [{ id: 'a', bus: 'sfx', priority: 1 }, { id: 'a', bus: 'ui', priority: 2 }];
  assert.equal(F.planVoiceAllocation({ requests: dup }).ok, false);
  assert.equal(F.planVoiceAllocation({ requests: [{ id: 'a', bus: 'master', priority: 1 }] }).ok, false);
});
t('distance attenuation models', () => {
  assert.equal(F.planDistanceAttenuation({ distance: 0.5 }).gain, 1);
  assert.equal(F.planDistanceAttenuation({ distance: 40 }).gain, 0);
  assert.equal(F.planDistanceAttenuation({ distance: 2 }).gain, 0.5);
  assert.equal(F.planDistanceAttenuation({ distance: 2, model: 'exponential' }).gain, 0.25);
  const lin = F.planDistanceAttenuation({ distance: 20.5, model: 'linear' });
  assert.ok(Math.abs(lin.gain - 0.5) < 0.01);
});
t('distance pan, mono, mute', () => {
  assert.equal(F.planDistanceAttenuation({ distance: 2, angleDeg: 90 }).pan, 1);
  assert.equal(F.planDistanceAttenuation({ distance: 2, angleDeg: 90, prefs: { monoAudio: true } }).pan, 0);
  const m = F.planDistanceAttenuation({ distance: 2, prefs: { muted: true } });
  assert.equal(m.gain, 0); assert.equal(m.audible, false);
  assert.equal(F.planDistanceAttenuation({ distance: -1 }).ok, false);
});
t('haptics grade pattern and budget', () => {
  const r = F.planHaptics({ grade: 'critical' });
  assert.ok(r.granted); assert.deepEqual([...r.pattern], [55]);
  const over = F.planHaptics({ grade: 'boss_kill', recentHapticMs: 350 });
  assert.equal(over.granted, false); assert.equal(over.visualFallback, true);
  assert.deepEqual([...over.pattern], []);
});
t('haptics off and intensity scale', () => {
  const off = F.planHaptics({ grade: 'heavy', prefs: { haptics: false } });
  assert.equal(off.enabled, false); assert.equal(off.visualFallback, true);
  const half = F.planHaptics({ pattern: [100, 50, 100], prefs: { intensity: 0.5 } });
  assert.deepEqual([...half.pattern], [50, 50, 50]); assert.equal(half.grantedMs, 100);
  assert.equal(F.planHaptics({ pattern: [999] }).ok, false);
});
t('grade feedback combo', () => {
  const r = F.planGradeFeedback({ grade: 'critical', seed: 3 });
  assert.ok(r.ok);
  assert.equal(r.hitstop.grantedMs, 110);
  assert.equal(r.shake.magnitudePx, 10);
  assert.equal(r.haptics.grantedMs, 55);
  assert.equal(r.flash, 'large'); assert.equal(r.visualFallback, false);
});
t('grade feedback accessibility: flash capped, outline cue instead', () => {
  const r = F.planGradeFeedback({ grade: 'light', prefs: { muted: true, haptics: false, reducedMotion: true } });
  assert.equal(r.sound.linear, 0);
  assert.equal(r.shake.magnitudePx, 0);
  assert.equal(r.flash, 'small'); // never promoted past base (DOT)
  assert.equal(r.visualFallback, true);
  assert.equal(r.cue.type, 'outline-icon-text');
  assert.deepEqual([...r.cue.channels], ['sound', 'haptics', 'motion']);
  // DOT counterexample: heavy base medium must stay medium with all off.
  const h = F.planGradeFeedback({ grade: 'heavy', prefs: { muted: true, haptics: false, reducedMotion: true } });
  assert.equal(h.flash, 'medium');
  assert.equal(h.cue.type, 'outline-icon-text');
});
t('feedback budget aggregate', () => {
  const events = Array.from({ length: 10 }, () => ({ grade: 'critical' }));
  const r = F.planFeedbackBudget({ events });
  assert.equal(r.hitstopMs, 1100); assert.equal(r.hitstopOverBudget, true);
  assert.ok(r.suggestedIntensity < 1);
  assert.equal(F.planFeedbackBudget({ events: [{ grade: 'x' }] }).ok, false);
});
t('throwing getter never runs', () => {
  let ran = 0;
  const evil = { grade: 'heavy' };
  Object.defineProperty(evil, 'prefs', { enumerable: true, get() { ran++; throw new Error('boom'); } });
  const r = F.planGradeFeedback(evil);
  assert.equal(r.ok, false); assert.equal(ran, 0);
});
t('sparse array and prototype keys rejected', () => {
  const sparse = []; sparse[2] = { grade: 'light' };
  assert.equal(F.planFeedbackBudget({ events: sparse }).ok, false);
  const proto = JSON.parse('{"grade":"light","__proto__":{"x":1}}');
  assert.equal(F.planHitstop(proto).ok, false);
});
t('huge and non-finite numbers rejected', () => {
  assert.equal(F.planScreenShake({ magnitudePx: Number.MAX_VALUE, durationMs: 100 }).ok, false); // out of range, fail-closed
  assert.equal(F.planScreenShake({ magnitudePx: Infinity, durationMs: 100 }).ok, false);
  assert.equal(F.planDistanceAttenuation({ distance: NaN }).ok, false);
  assert.equal(F.planHaptics({ pattern: [1e9] }).ok, false);
});
t('input not mutated', () => {
  const input = { grade: 'heavy', prefs: { intensity: 0.5 } };
  const before = JSON.stringify(input);
  F.planGradeFeedback(input);
  assert.equal(JSON.stringify(input), before);
});

console.log(`\n${n}/${n} PASS`);
