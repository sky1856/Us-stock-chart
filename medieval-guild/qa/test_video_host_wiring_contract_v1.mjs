// QA: video_host_wiring_contract_v1 — 배선 계약 100% 범위, hostile fail-closed.
// 호스트 재생/실기기/본편 배선은 이 QA로 검증되지 않는다(verified/applied=false).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BLOCK_META, CONTRACT_COVERAGE, SUBTITLE_CONTRACT,
  createSession, decideFallback, decideRetry, decideSkip,
  evaluateAccessibility, evaluateEvidence, mapHostError,
  planLetterbox, planPreloadGate, planQueueHandoff, planWiring,
  redactTelemetry, restoreSession, serializeSession, sessionAuthority, stepSession,
  validateCueTimeline, validatePlan,
} from '../modules/video_host_wiring_contract_v1.js';

let passed = 0;
function check(name, fn) { fn(); passed += 1; console.log(`ok ${passed} - ${name}`); }
const SHA = 'a'.repeat(64);
const req = (over = {}) => ({
  sceneId: 'father_flashback', attemptId: 'attempt-1', generation: 3,
  asset: { assetId: 'father-master', sha256: SHA, durationSec: 20, aspect: '21:9' },
  linger: { holdMs: 500, fadeMs: 1500 },
  hostCapabilities: { videoPlayback: true, subtitleTrack: true, audioGainControl: true },
  ...over,
});
const plan = planWiring(req());
const step = (sess, ev) => stepSession(sess, ev, sessionAuthority(sess));
const evidence = (over = {}) => ({
  sceneId: plan.sceneId, attemptId: plan.attemptId, generation: plan.generation,
  assetId: plan.assetId, sha256: plan.sha256, planDigest: plan.planDigest,
  playback: { completed: true, startedAtMs: 1000, endedAtMs: 21000 },
  subtitle: {
    trackId: 'ko-main', cueCount: 4, fontFamily: SUBTITLE_CONTRACT.fontFamily,
    fontWeight: 550, letterSpacingEm: 0.06, color: '#f2e6cf',
  },
  ducking: {
    gainBefore: 0.8, gainDuring: 0.2, gainAfter: 0.8,
    duckedBeforePlay: true, unduckedAfterLinger: true,
  },
  linger: { holdMs: 500, fadeMs: 1500, skipped: false },
  fallback: { triggered: false, progressionBlocked: false },
  ...over,
});
const flagsFalse = (r) => {
  assert.equal(r.verified, false); assert.equal(r.applied, false);
  assert.equal(r.releaseReady, false);
};

check('meta pure, flags false, coverage separates host scope', () => {
  assert.equal(BLOCK_META.kind, 'pure'); flagsFalse(BLOCK_META);
  assert.equal(CONTRACT_COVERAGE.contractPercent, 100);
  assert.ok(CONTRACT_COVERAGE.notCoveredHostScope.includes('device-verification'));
  flagsFalse(CONTRACT_COVERAGE);
});
check('module zero imports, no local paths', () => {
  const src = readFileSync(new URL('../modules/video_host_wiring_contract_v1.js', import.meta.url), 'utf8');
  assert.ok(!/^\s*import\s/m.test(src));
  assert.ok(!src.includes('/home/') && !src.includes('workspace/'));
});
check('plan planned with ordered steps duck->play->linger->unduck', () => {
  assert.equal(plan.status, 'planned'); flagsFalse(plan);
  assert.deepEqual(plan.steps, ['duck-audio', 'bind-subtitle-track', 'play',
    'hold-linger', 'fade-out', 'unduck-audio', 'release']);
  assert.ok(Object.isFrozen(plan) && Object.isFrozen(plan.steps));
});
check('missing capability -> fallback-only, never blocks', () => {
  const r = planWiring(req({ hostCapabilities: { videoPlayback: true, subtitleTrack: false, audioGainControl: true } }));
  assert.equal(r.status, 'fallback-only');
  assert.deepEqual(r.missingCapabilities, ['subtitleTrack']); flagsFalse(r);
});
check('bad sha/duration/aspect/linger/generation hold', () => {
  for (const bad of [
    req({ asset: { assetId: 'x-1', sha256: 'zz', durationSec: 20, aspect: '21:9' } }),
    req({ asset: { assetId: 'x-1', sha256: SHA, durationSec: Number.NaN, aspect: '21:9' } }),
    req({ asset: { assetId: 'x-1', sha256: SHA, durationSec: 0, aspect: '21:9' } }),
    req({ asset: { assetId: 'x-1', sha256: SHA, durationSec: 601, aspect: '21:9' } }),
    req({ asset: { assetId: 'x-1', sha256: SHA, durationSec: 20, aspect: '4:3' } }),
    req({ linger: { holdMs: 100, fadeMs: 1500 } }),
    req({ linger: { holdMs: 500, fadeMs: 5000 } }),
    req({ generation: 0 }), req({ sceneId: '../etc' }),
  ]) assert.equal(planWiring(bad).status, 'hold');
});
check('hostile getter/proxy/proto/non-finite fail closed, no throw', () => {
  const getter = {}; Object.defineProperty(getter, 'sceneId', { enumerable: true, get() { throw new Error('boom'); } });
  assert.equal(planWiring(getter).status, 'hold');
  const proxy = new Proxy({}, { ownKeys() { throw new Error('trap'); } });
  assert.equal(planWiring(proxy).status, 'hold');
  assert.equal(planWiring(JSON.parse('{"__proto__":{"x":1}}')).status, 'hold');
  assert.equal(planWiring(null).status, 'hold');
  assert.equal(evaluateEvidence(plan, proxy).status, 'hold');
});
check('validatePlan rejects tampered digest and forged flags', () => {
  assert.equal(validatePlan(plan).status, 'plan-valid-unverified');
  assert.equal(validatePlan({ ...plan, sha256: 'b'.repeat(64) }).status, 'hold');
  assert.equal(validatePlan({ ...plan, verified: true }).status, 'hold');
});
check('full evidence -> candidate only, still unverified', () => {
  const r = evaluateEvidence(plan, evidence());
  assert.equal(r.status, 'candidate-complete-unverified'); flagsFalse(r);
});
check('forged authority claim in evidence rejected', () => {
  assert.ok(evaluateEvidence(plan, evidence({ verified: true })).reasons.includes('forged-authority-claim'));
});
check('evidence binding mismatches each hold (scene/attempt/gen/sha/digest)', () => {
  for (const over of [{ sceneId: 'goddess' }, { attemptId: 'attempt-2' },
    { generation: 2 }, { sha256: 'b'.repeat(64) }, { planDigest: 'deadbeefdeadbeef' }]) {
    assert.equal(evaluateEvidence(plan, evidence(over)).status, 'hold');
  }
  const missing = evidence(); delete missing.subtitle;
  assert.equal(evaluateEvidence(plan, missing).status, 'hold');
});
check('playback too short / not completed holds', () => {
  assert.equal(evaluateEvidence(plan, evidence({
    playback: { completed: true, startedAtMs: 0, endedAtMs: 5000 },
  })).status, 'hold');
  assert.equal(evaluateEvidence(plan, evidence({
    playback: { completed: false, startedAtMs: 0, endedAtMs: 20000 },
  })).status, 'hold');
});
check('subtitle font/weight/spacing/color mismatch holds', () => {
  for (const patch of [{ fontFamily: 'Arial' }, { fontWeight: 700 },
    { letterSpacingEm: 0 }, { color: '#ffffff' }, { cueCount: 0 }]) {
    const e = evidence(); Object.assign(e.subtitle, patch);
    assert.equal(evaluateEvidence(plan, e).status, 'hold');
  }
});
check('ducking too loud / not restored / wrong order holds', () => {
  for (const patch of [{ gainDuring: 0.5 }, { gainAfter: 0.5 },
    { duckedBeforePlay: false }, { unduckedAfterLinger: false }]) {
    const e = evidence(); Object.assign(e.ducking, patch);
    assert.equal(evaluateEvidence(plan, e).status, 'hold');
  }
});
check('linger shortened/skipped holds; fallback blocking holds', () => {
  const e1 = evidence(); e1.linger = { holdMs: 100, fadeMs: 1500, skipped: false };
  assert.equal(evaluateEvidence(plan, e1).status, 'hold');
  const e2 = evidence(); e2.linger.skipped = true;
  assert.equal(evaluateEvidence(plan, e2).status, 'hold');
  const e3 = evidence(); e3.fallback = { triggered: true, kind: 'load-error', progressionBlocked: true };
  assert.equal(evaluateEvidence(plan, e3).status, 'hold');
});
check('fallback kinds: retryable once, unknown safe no-retry', () => {
  assert.equal(decideFallback({ kind: 'load-error', retriesUsed: 0 }).mayRetry, true);
  assert.equal(decideFallback({ kind: 'load-error', retriesUsed: 1 }).mayRetry, false);
  const u = decideFallback({ kind: 'alien', retriesUsed: 0 });
  assert.equal(u.mayRetry, false); assert.equal(u.progressionBlocked, false);
  assert.ok(u.actions.includes('unduck-audio'));
  assert.equal(decideFallback({ kind: 'load-error', retriesUsed: -1 }).status, 'hold');
});
check('session happy path exactly-once terminal', () => {
  let s = createSession(plan);
  const ev = (eventId, type) => ({
    eventId, type, attemptId: plan.attemptId,
    generation: plan.generation, planDigest: plan.planDigest,
  });
  s = step(s, ev('e1', 'duck')); assert.equal(s.state, 'ducking');
  s = step(s, ev('e2', 'play')); assert.equal(s.state, 'playing');
  s = step(s, ev('e3', 'ended')); assert.equal(s.state, 'lingering');
  s = step(s, ev('e4', 'lingerDone'));
  assert.equal(s.state, 'done'); assert.equal(s.terminal, true);
  assert.equal(step(s, ev('e5', 'duck')).status, 'rejected');
});
check('session replay/out-of-order/stale-gen rejected, state unchanged', () => {
  let s = createSession(plan);
  const ev = (eventId, type, over = {}) => ({
    eventId, type, attemptId: plan.attemptId,
    generation: plan.generation, planDigest: plan.planDigest, ...over,
  });
  assert.equal(step(s, ev('e1', 'play')).reason, 'out-of-order');
  s = step(s, ev('e1', 'duck'));
  const replay = step(s, ev('e1', 'play'));
  assert.equal(replay.reason, 'replay'); assert.equal(replay.state, 'ducking');
  assert.equal(step(s, ev('e2', 'play', { generation: 2 })).reason, 'stale-generation');
  assert.equal(step(s, ev('e2', 'play', { attemptId: 'attempt-9' })).reason, 'attempt-binding');
});
check('session failure path reaches done via fallback', () => {
  let s = createSession(plan);
  const ev = (eventId, type) => ({
    eventId, type, attemptId: plan.attemptId,
    generation: plan.generation, planDigest: plan.planDigest,
  });
  s = step(s, ev('e1', 'fail')); assert.equal(s.state, 'fallback');
  s = step(s, ev('e2', 'fallbackDone')); assert.equal(s.state, 'done');
});
check('skip policy thresholds first-view vs repeat', () => {
  assert.equal(decideSkip({ elapsedMs: 2000, firstView: true, userRequested: true }).status, 'skip-held');
  assert.equal(decideSkip({ elapsedMs: 5000, firstView: true, userRequested: true }).status, 'skip-allowed');
  assert.equal(decideSkip({ elapsedMs: 1500, firstView: false, userRequested: true }).status, 'skip-allowed');
  assert.equal(decideSkip({ elapsedMs: 9000, firstView: false, userRequested: false }).status, 'skip-held');
});
check('cue timeline valid; overlap/dup/out-of-range/empty text hold', () => {
  const cues = [
    { cueId: 'c1', startMs: 0, endMs: 2000, text: '용사여' },
    { cueId: 'c2', startMs: 2000, endMs: 4000, text: '등불을 밝혀라' },
  ];
  assert.equal(validateCueTimeline({ durationSec: 20, cues }).status, 'cue-timeline-valid-unverified');
  assert.equal(validateCueTimeline({ durationSec: 20, cues: [cues[0], { ...cues[1], startMs: 1000 }] }).status, 'hold');
  assert.equal(validateCueTimeline({ durationSec: 20, cues: [cues[0], { ...cues[1], cueId: 'c1' }] }).status, 'hold');
  assert.equal(validateCueTimeline({ durationSec: 3, cues }).status, 'hold');
  assert.equal(validateCueTimeline({ durationSec: 20, cues: [{ ...cues[0], text: '' }] }).status, 'hold');
  assert.equal(validateCueTimeline({ durationSec: 20, cues: [] }).status, 'hold');
});
check('letterbox fits without crop both aspects', () => {
  const a = planLetterbox({ aspect: '21:9', viewportWidth: 1920, viewportHeight: 1080 });
  assert.equal(a.width, 1920); assert.ok(a.height <= 1080); assert.equal(a.cropped, false);
  const b = planLetterbox({ aspect: '16:9', viewportWidth: 800, viewportHeight: 1200 });
  assert.equal(b.width, 800); assert.equal(b.height, 450);
  assert.equal(planLetterbox({ aspect: '21:9', viewportWidth: 0, viewportHeight: 100 }).status, 'hold');
});
check('retry caps and deterministic backoff', () => {
  assert.deepEqual(
    [0, 1, 2].map((n) => decideRetry({ kind: 'load-error', retriesUsed: n }).backoffMs),
    [500, 1000, 0]);
  assert.equal(decideRetry({ kind: 'decode-error', retriesUsed: 0 }).status, 'retry-exhausted');
  assert.equal(decideRetry({ kind: 'alien', retriesUsed: 0 }).status, 'hold');
});
check('host error mapping known and unknown fail-closed', () => {
  assert.equal(mapHostError({ code: 'NotAllowedError' }).kind, 'autoplay-blocked');
  const u = mapHostError({ code: 'WHAT' });
  assert.equal(u.status, 'error-unknown'); assert.equal(u.fallback.mayRetry, false);
});
check('preload gate binding and buffer', () => {
  const ready = {
    attemptId: plan.attemptId, generation: plan.generation, sha256: plan.sha256,
    planDigest: plan.planDigest, canPlayThrough: true, bufferedMs: 3000,
  };
  assert.equal(planPreloadGate(plan, ready).status, 'preload-ready-unverified');
  assert.equal(planPreloadGate(plan, { ...ready, bufferedMs: 500 }).status, 'preload-held');
  assert.equal(planPreloadGate(plan, { ...ready, generation: 2 }).status, 'preload-held');
});
check('accessibility contract', () => {
  assert.equal(evaluateAccessibility({
    captionsToggle: true, skipButton: true, startsMuted: true, reducedMotion: false,
  }).status, 'accessibility-contract-met-unverified');
  assert.equal(evaluateAccessibility({
    captionsToggle: false, skipButton: true, startsMuted: true, reducedMotion: false,
  }).status, 'hold');
  assert.equal(evaluateAccessibility({
    captionsToggle: true, skipButton: true, startsMuted: false, userGesture: false, reducedMotion: true,
  }).status, 'hold');
});
check('telemetry redaction strips paths and unknown keys', () => {
  const r = redactTelemetry({
    sceneId: 'father_flashback', kind: 'load-error', elapsedMs: 1200,
    token: 'secret', path: '/etc/passwd', state: 'a/b',
  });
  assert.deepEqual(r.event, { sceneId: 'father_flashback', kind: 'load-error', elapsedMs: 1200 });
});
check('session serialize/restore roundtrip; tamper and rollback rejected', () => {
  let s = createSession(plan);
  s = step(s, {
    eventId: 'e1', type: 'duck', attemptId: plan.attemptId,
    generation: plan.generation, planDigest: plan.planDigest,
  });
  const saved = serializeSession(s);
  const exp = sessionAuthority(s);
  const restored = restoreSession(saved, exp);
  assert.equal(restored.state, 'ducking'); assert.equal(restored.revision, 1);
  assert.equal(restoreSession({ ...saved, state: 'done' }, exp).status, 'hold');
  assert.equal(restoreSession(saved, { ...exp, expectedRevision: 2 }).status, 'hold');
  assert.equal(restoreSession(saved, { attemptId: plan.attemptId, planDigest: plan.planDigest, minGeneration: 3 }).status, 'hold');
  assert.equal(restoreSession({ ...saved, verified: true }, exp).status, 'hold');
});
check('queue handoff requires terminal, increasing generation, fresh attempt', () => {
  let s = createSession(plan);
  const ev = (eventId, type) => ({
    eventId, type, attemptId: plan.attemptId,
    generation: plan.generation, planDigest: plan.planDigest,
  });
  const nextReq = req({ sceneId: 'goddess_descent', attemptId: 'attempt-2', generation: 4 });
  assert.equal(planQueueHandoff(s, nextReq).status, 'hold');
  s = step(s, ev('e1', 'fail')); s = step(s, ev('e2', 'fallbackDone'));
  assert.equal(planQueueHandoff(s, nextReq).status, 'handoff-planned');
  assert.equal(planQueueHandoff(s, req({ attemptId: 'attempt-2', generation: 3 })).status, 'hold');
  assert.equal(planQueueHandoff(s, req({ attemptId: 'attempt-1', generation: 4 })).status, 'hold');
});
check('every public result keeps verified/applied false', () => {
  for (const r of [plan, evaluateEvidence(plan, evidence()),
    decideFallback({ kind: 'load-error', retriesUsed: 0 }),
    decideSkip({ elapsedMs: 9999, firstView: false, userRequested: true }),
    planLetterbox({ aspect: '16:9', viewportWidth: 1280, viewportHeight: 720 })]) flagsFalse(r);
});

check('HOLD: idle/lingering duplication and forged proof blocked', () => {
  const ev = (eventId, type) => ({ eventId, type, attemptId: plan.attemptId, generation: plan.generation, planDigest: plan.planDigest });
  const idle = createSession(plan);
  const auth0 = sessionAuthority(idle);
  const ducking = stepSession(idle, ev('e1', 'duck'), auth0);
  assert.equal(ducking.state, 'ducking');
  // authority 전진 후 같은 idle 복제 재사용 차단
  const auth1 = sessionAuthority(ducking);
  assert.equal(stepSession(idle, ev('e9', 'duck'), auth1).reason, 'stale-session-branch');
  assert.equal(stepSession(idle, ev('e9', 'duck')).reason, 'authority-required');
  // lingering 위조: history/proof 없이 state만 주장
  const forged = { ...idle, state: 'lingering', revision: 3, seenEventIds: ['a1','a2','a3'] };
  assert.equal(step(forged, ev('e4', 'lingerDone')).status, 'rejected');
  assert.equal(serializeSession(forged).status, 'hold');
  // idle인데 revision/history 불일치
  assert.equal(step({ ...idle, revision: 1 }, ev('e1', 'duck')).reason, 'state-revision-mismatch');
  // 정상 lingering은 history 재생으로만 도달
  let s = idle; s = step(s, ev('e1','duck')); s = step(s, ev('e2','play')); s = step(s, ev('e3','ended'));
  assert.equal(s.state, 'lingering'); assert.equal(s.revision, 3);
  assert.deepEqual([...s.transitionHistory], ['duck','play','ended']);
  // proof 변조
  assert.equal(step({ ...s, transitionProof: '0'.repeat(16) }, ev('e4','lingerDone')).reason, 'transition-proof-mismatch');
});
check('HOLD: restore authority exact-match, forged digest blocked', () => {
  const ev = (eventId, type) => ({ eventId, type, attemptId: plan.attemptId, generation: plan.generation, planDigest: plan.planDigest });
  let s = createSession(plan); s = step(s, ev('e1','duck'));
  const saved = serializeSession(s); const exp = sessionAuthority(s);
  assert.equal(restoreSession(saved, exp).state, 'ducking');
  assert.equal(restoreSession(saved).status, 'hold');
  assert.equal(restoreSession({ ...saved, state: 'lingering' }, exp).status, 'hold');
  assert.equal(restoreSession(saved, { ...exp, expectedState: 'lingering' }).status, 'hold');
  assert.equal(restoreSession(saved, { ...exp, expectedProof: '0'.repeat(16) }).status, 'hold');
  assert.equal(restoreSession({ ...saved, transitionHistory: ['fail'] }, exp).status, 'hold');
});

console.log(`\n${passed}/${passed} passed`);
