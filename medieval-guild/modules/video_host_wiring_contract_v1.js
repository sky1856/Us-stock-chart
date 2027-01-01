// video_host_wiring_contract_v1.js — 다크뮤즈 영상엔진 호스트 배선 계약 v1.1.0
//
// 개발계획 6번. 기존 블록과 역할 분리(중복 금지):
// - #759 dark_muse_video_engine_v1: 컷신 계획/템플릿/인코딩 래더 (계획)
// - #776 cinema_asset_runtime_v1: 자산 매니페스트/tier/선로딩 (자산)
// - #924 video_master_manifest_v1: 승인 마스터 실측 정본 (정본 수치)
// - 이 모듈: 호스트가 실제로 재생할 때의 배선 순서·채널 계약
//   (재생/자막/오디오 덕킹/종료 여운/실패 폴백)과, 호스트가 돌려주는
//   증거가 그 배선 계획에 정확히 바인딩되는지의 판정만 담당한다.
//
// 순수 로직: DOM/네트워크/벽시계/난수 없음, import 없음. 실제 재생,
// 본편 배선, 실기기 검증은 호스트 몫이며 이 모듈은 주장하지 않는다.
// 모든 결과는 verified:false / applied:false / releaseReady:false.
// 증거가 전부 바인딩돼도 'candidate-complete-unverified'까지만 간다:
// 자기 신고(verified:true 등)는 권위가 아니며, 오히려 위조 신호로 거부한다.
//
// 입력은 hostile로 취급한다: own data descriptor만 읽고 getter는 호출하지
// 않으며, Proxy trap이 throw해도 공개 함수는 throw하지 않고 fail-closed
// hold를 반환한다. 거부 시 세션 상태는 변하지 않는다(원자성).

export const MODULE_ID = 'video_host_wiring_contract_v1';
export const MODULE_VERSION = '1.1.0';

function deepFreeze(value) {
  try {
    if (value !== null && typeof value === 'object') {
      for (const key of Object.keys(value)) deepFreeze(value[key]);
      Object.freeze(value);
    }
  } catch { /* 내부 복사본 전용 */ }
  return value;
}

export const BLOCK_META = deepFreeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: [],
  verified: false, applied: false, releaseReady: false,
  hostWiring: false, deviceVerified: false,
});

// 배선 채널 정본 순서: 덕킹 먼저, 여운 뒤에 언덕킹. 순서 변경 금지.
export const WIRING_CHANNELS = deepFreeze([
  'audio-ducking', 'subtitle', 'playback', 'end-linger', 'failure-fallback',
]);

// 자막 정본(초코 폰트 통일): 호스트 증거가 이 값과 다르면 hold.
export const SUBTITLE_CONTRACT = deepFreeze({
  fontFamily: 'Noto Serif KR', minWeight: 500, maxWeight: 600,
  letterSpacingEm: 0.06, color: '#f2e6cf', accentColor: '#e8cfa0',
});

export const DUCKING_CONTRACT = deepFreeze({
  maxGainDuring: 0.25, restoreTolerance: 0.001, duckBeforePlay: true,
  unduckAfterLinger: true,
});

export const LINGER_CONTRACT = deepFreeze({
  minHoldMs: 300, maxHoldMs: 2000, minFadeMs: 800, maxFadeMs: 4000,
});

export const FAILURE_KINDS = deepFreeze([
  'load-error', 'decode-error', 'autoplay-blocked',
  'stall-timeout', 'subtitle-missing', 'audio-unavailable',
]);

const ASPECTS = deepFreeze(['21:9', '16:9']);
const ID_RE = /^[a-z][a-z0-9_-]{1,63}$/;
const SHA256_RE = /^[0-9a-f]{64}$/;
const MAX_DURATION_SEC = 600;
const MAX_CUES = 512;

// ---------- hostile-safe snapshot ----------
function snapshot(value, depth) {
  if (depth > 6) throw new Error('too-deep');
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('non-finite');
    return value;
  }
  if (typeof value !== 'object') throw new Error('bad-type');
  const out = Array.isArray(value) ? [] : Object.create(null);
  const keys = Object.keys(value); // Proxy trap throw -> caller catches
  if (keys.length > 64) throw new Error('too-many-keys');
  for (const key of keys) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      throw new Error('forbidden-key');
    }
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (!desc || !('value' in desc)) throw new Error('accessor-or-missing');
    out[key] = snapshot(desc.value, depth + 1);
  }
  if (Array.isArray(value) && out.length !== value.length) throw new Error('sparse-array');
  return out;
}

function safeSnapshot(input) {
  try { return { ok: true, value: snapshot(input, 0) }; }
  catch { return { ok: false, value: null }; }
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isId = (v) => typeof v === 'string' && ID_RE.test(v);
const isSafePosInt = (v) => Number.isSafeInteger(v) && v >= 1;
const isBoundedMs = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;

// 결정적 다이제스트(cyrb53). 무결성 대조용 인덱스일 뿐 권위가 아니다.
function digestOf(text) {
  let h1 = 0xdeadbeef; let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

function hold(reasons) {
  return deepFreeze({
    status: 'hold', reasons: [...reasons],
    verified: false, applied: false, releaseReady: false,
  });
}

// ---------- 배선 계획 ----------
export function planWiring(request) {
  const snap = safeSnapshot(request);
  if (!snap.ok || !isObj(snap.value)) return hold(['hostile-or-invalid-input']);
  const r = snap.value;
  const reasons = [];
  if (!isId(r.sceneId)) reasons.push('scene-id');
  if (!isId(r.attemptId)) reasons.push('attempt-id');
  if (!isSafePosInt(r.generation)) reasons.push('generation');
  const a = r.asset;
  if (!isObj(a)) reasons.push('asset');
  else {
    if (!isId(a.assetId)) reasons.push('asset-id');
    if (typeof a.sha256 !== 'string' || !SHA256_RE.test(a.sha256)) reasons.push('asset-sha256');
    if (typeof a.durationSec !== 'number' || !(a.durationSec > 0)
      || a.durationSec > MAX_DURATION_SEC) reasons.push('asset-duration');
    if (!ASPECTS.includes(a.aspect)) reasons.push('asset-aspect');
  }
  const linger = r.linger;
  if (!isObj(linger)
    || !isBoundedMs(linger.holdMs, LINGER_CONTRACT.minHoldMs, LINGER_CONTRACT.maxHoldMs)
    || !isBoundedMs(linger.fadeMs, LINGER_CONTRACT.minFadeMs, LINGER_CONTRACT.maxFadeMs)) {
    reasons.push('linger-range');
  }
  const caps = r.hostCapabilities;
  if (!isObj(caps)) reasons.push('host-capabilities');
  if (reasons.length) return hold(reasons);

  // 필수 능력 누락은 재생 강행이 아니라 폴백 계획으로 간다(fail-closed).
  const missing = ['videoPlayback', 'subtitleTrack', 'audioGainControl']
    .filter((k) => caps[k] !== true);
  const identity = [r.sceneId, r.attemptId, r.generation, a.assetId, a.sha256,
    a.durationSec, a.aspect, linger.holdMs, linger.fadeMs].join('|');
  const planDigest = digestOf(identity);
  if (missing.length) {
    return deepFreeze({
      status: 'fallback-only', missingCapabilities: missing,
      sceneId: r.sceneId, attemptId: r.attemptId, generation: r.generation,
      assetId: a.assetId, sha256: a.sha256, planDigest,
      steps: ['show-poster', 'offer-skip', 'never-block-progression'],
      verified: false, applied: false, releaseReady: false,
    });
  }
  return deepFreeze({
    status: 'planned',
    sceneId: r.sceneId, attemptId: r.attemptId, generation: r.generation,
    assetId: a.assetId, sha256: a.sha256, durationSec: a.durationSec,
    aspect: a.aspect, planDigest,
    channels: [...WIRING_CHANNELS],
    steps: [
      'duck-audio', 'bind-subtitle-track', 'play',
      'hold-linger', 'fade-out', 'unduck-audio', 'release',
    ],
    subtitle: { ...SUBTITLE_CONTRACT },
    ducking: { ...DUCKING_CONTRACT },
    linger: { holdMs: linger.holdMs, fadeMs: linger.fadeMs },
    fallback: {
      onFailure: ['stop-playback', 'unduck-audio', 'show-poster',
        'offer-skip', 'never-block-progression'],
      maxRetries: 1,
    },
    verified: false, applied: false, releaseReady: false,
  });
}

// 계획 자체 재검증: 손으로 만든/변조된 plan은 증거 판정에 쓰지 않는다.
export function validatePlan(plan) {
  const snap = safeSnapshot(plan);
  if (!snap.ok || !isObj(snap.value)) return hold(['hostile-or-invalid-input']);
  const p = snap.value;
  const reasons = [];
  if (p.status !== 'planned') reasons.push('plan-status');
  if (!isId(p.sceneId) || !isId(p.attemptId) || !isSafePosInt(p.generation)) reasons.push('plan-identity');
  if (!isId(p.assetId) || typeof p.sha256 !== 'string' || !SHA256_RE.test(p.sha256)) reasons.push('plan-asset');
  if (p.verified !== false || p.applied !== false || p.releaseReady !== false) reasons.push('plan-flags');
  if (isObj(p.linger)) {
    const identity = [p.sceneId, p.attemptId, p.generation, p.assetId, p.sha256,
      p.durationSec, p.aspect, p.linger.holdMs, p.linger.fadeMs].join('|');
    if (p.planDigest !== digestOf(identity)) reasons.push('plan-digest');
  } else reasons.push('plan-linger');
  if (reasons.length) return hold(reasons);
  return deepFreeze({
    status: 'plan-valid-unverified', planDigest: p.planDigest,
    verified: false, applied: false, releaseReady: false,
  });
}

// ---------- 실패 폴백 판정 ----------
export function decideFallback(failure) {
  const snap = safeSnapshot(failure);
  if (!snap.ok || !isObj(snap.value)) return hold(['hostile-or-invalid-input']);
  const f = snap.value;
  const retryable = f.kind === 'load-error' || f.kind === 'stall-timeout';
  const known = FAILURE_KINDS.includes(f.kind);
  const retriesUsed = Number.isSafeInteger(f.retriesUsed) && f.retriesUsed >= 0
    ? f.retriesUsed : null;
  if (retriesUsed === null) return hold(['retries-used']);
  // 모르는 실패도 게임 진행을 막지 않되, 재시도는 허용하지 않는다.
  const mayRetry = known && retryable && retriesUsed < 1;
  return deepFreeze({
    status: known ? 'fallback-decided' : 'fallback-unknown-kind',
    kind: typeof f.kind === 'string' ? f.kind : null,
    actions: ['stop-playback', 'unduck-audio', 'show-poster',
      'offer-skip', 'never-block-progression'],
    mayRetry, progressionBlocked: false,
    verified: false, applied: false, releaseReady: false,
  });
}

// ---------- 증거 바인딩 판정 ----------
// 증거는 계획의 모든 식별 필드와 채널 실측을 빠짐없이 맞춰야 한다.
// 누락 필드는 건너뛰지 않고 mismatch다. 자기 신고 verified/applied는 거부.
export function evaluateEvidence(plan, evidence) {
  const planCheck = validatePlan(plan);
  if (planCheck.status !== 'plan-valid-unverified') return planCheck;
  const snap = safeSnapshot(evidence);
  if (!snap.ok || !isObj(snap.value)) return hold(['hostile-or-invalid-input']);
  const p = safeSnapshot(plan).value;
  const e = snap.value;
  const reasons = [];
  if (e.verified === true || e.applied === true || e.releaseReady === true) {
    reasons.push('forged-authority-claim');
  }
  if (e.sceneId !== p.sceneId) reasons.push('scene-binding');
  if (e.attemptId !== p.attemptId) reasons.push('attempt-binding');
  if (e.generation !== p.generation) reasons.push('generation-binding');
  if (e.assetId !== p.assetId) reasons.push('asset-binding');
  if (e.sha256 !== p.sha256) reasons.push('sha256-binding');
  if (e.planDigest !== p.planDigest) reasons.push('digest-binding');

  const pb = e.playback;
  if (!isObj(pb) || pb.completed !== true
    || !Number.isSafeInteger(pb.startedAtMs) || !Number.isSafeInteger(pb.endedAtMs)
    || pb.endedAtMs <= pb.startedAtMs
    || (pb.endedAtMs - pb.startedAtMs) < Math.floor(p.durationSec * 1000 * 0.9)) {
    reasons.push('playback-evidence');
  }
  const st = e.subtitle;
  if (!isObj(st) || !isId(st.trackId)
    || !Number.isSafeInteger(st.cueCount) || st.cueCount < 1 || st.cueCount > MAX_CUES
    || st.fontFamily !== SUBTITLE_CONTRACT.fontFamily
    || !Number.isSafeInteger(st.fontWeight)
    || st.fontWeight < SUBTITLE_CONTRACT.minWeight
    || st.fontWeight > SUBTITLE_CONTRACT.maxWeight
    || st.letterSpacingEm !== SUBTITLE_CONTRACT.letterSpacingEm
    || st.color !== SUBTITLE_CONTRACT.color) {
    reasons.push('subtitle-evidence');
  }
  const dk = e.ducking;
  if (!isObj(dk)
    || typeof dk.gainBefore !== 'number' || typeof dk.gainDuring !== 'number'
    || typeof dk.gainAfter !== 'number'
    || dk.gainBefore < 0 || dk.gainBefore > 1
    || dk.gainDuring < 0 || dk.gainDuring > DUCKING_CONTRACT.maxGainDuring
    || Math.abs(dk.gainAfter - dk.gainBefore) > DUCKING_CONTRACT.restoreTolerance
    || dk.duckedBeforePlay !== true || dk.unduckedAfterLinger !== true) {
    reasons.push('ducking-evidence');
  }
  const lg = e.linger;
  if (!isObj(lg) || lg.holdMs !== p.linger.holdMs || lg.fadeMs !== p.linger.fadeMs
    || lg.skipped !== false) {
    reasons.push('linger-evidence');
  }
  const fb = e.fallback;
  if (!isObj(fb) || typeof fb.triggered !== 'boolean'
    || (fb.triggered && !FAILURE_KINDS.includes(fb.kind))
    || fb.progressionBlocked !== false) {
    reasons.push('fallback-evidence');
  }
  if (reasons.length) return hold(reasons);
  return deepFreeze({
    status: 'candidate-complete-unverified',
    sceneId: p.sceneId, attemptId: p.attemptId, generation: p.generation,
    planDigest: p.planDigest,
    confirmation: 'REQUIRES_REAL_HOST_PLAYBACK_EVIDENCE_AND_REVIEW',
    verified: false, applied: false, releaseReady: false,
  });
}

// ---------- 세션 상태기계 (exactly-once 종료, replay 거부) ----------
// v1.1.0 HOLD 수정: 세션은 자기신고 state만으로 신뢰하지 않는다.
// - transitionHistory를 idle부터 재생해 state/revision/seen 길이가
//   정확히 일치할 때만 유효하다(idle=rev0, lingering=duck>play>ended rev3).
// - transitionProof는 genesis부터 이벤트마다 체이닝되며, step/restore/
//   serialize/handoff 전 경로에서 재계산 대조한다.
// - 복제(같은 idle 스냅샷 재사용으로 lingering 두 개 생성) 차단은
//   호스트 authority(CAS 원장 최신값: expectedState/Revision/Proof)와의
//   exact match를 step마다 요구한다. authority가 전진한 뒤 옛 idle을
//   다시 쓰면 stale-session-branch로 거부된다. authority 자체의 CAS
//   소비·보관은 호스트 몫이며, 이 모듈은 바인딩만 검증한다.
const TRANSITIONS = deepFreeze({
  idle: { duck: 'ducking', fail: 'fallback' },
  ducking: { play: 'playing', fail: 'fallback' },
  playing: { ended: 'lingering', fail: 'fallback' },
  lingering: { lingerDone: 'done', fail: 'fallback' },
  fallback: { fallbackDone: 'done' },
  done: {},
});

function genesisProof(s) {
  return digestOf(['genesis', s.sceneId, s.attemptId, s.generation, s.planDigest].join('|'));
}
function stepProof(prevProof, eventId, type, from, to, revision) {
  return digestOf([prevProof, eventId, type, from, to, revision].join('|'));
}
// 세션 내부 일관성 전수 검증. 유효하면 null, 아니면 reason.
function sessionProofError(s) {
  if (!isObj(s) || s.status !== 'session') return 'session-state';
  if (!TRANSITIONS[s.state] || !isId(s.sceneId) || !isId(s.attemptId)
    || !isSafePosInt(s.generation)
    || typeof s.planDigest !== 'string' || !/^[0-9a-f]{16}$/.test(s.planDigest)) {
    return 'session-binding';
  }
  if (!Array.isArray(s.seenEventIds) || !Array.isArray(s.transitionHistory)
    || s.seenEventIds.length > 64
    || s.seenEventIds.length !== s.transitionHistory.length
    || s.revision !== s.seenEventIds.length
    || !s.seenEventIds.every(isId)
    || new Set(s.seenEventIds).size !== s.seenEventIds.length) {
    return 'state-revision-mismatch';
  }
  let state = 'idle'; let proof = genesisProof(s);
  for (let i = 0; i < s.transitionHistory.length; i += 1) {
    const type = s.transitionHistory[i];
    const next = TRANSITIONS[state] ? TRANSITIONS[state][type] : null;
    if (!next) return 'transition-history-invalid';
    proof = stepProof(proof, s.seenEventIds[i], type, state, next, i + 1);
    state = next;
  }
  if (state !== s.state) return 'state-history-mismatch';
  if (s.transitionProof !== proof) return 'transition-proof-mismatch';
  if (s.terminal !== undefined && s.terminal !== (s.state === 'done')) {
    return 'terminal-mismatch';
  }
  if (s.verified === true || s.applied === true || s.releaseReady === true) {
    return 'forged-authority-claim';
  }
  return null;
}
function authorityError(s, authority) {
  const snap = safeSnapshot(authority);
  if (!snap.ok || !isObj(snap.value)) return 'authority-required';
  const a = snap.value;
  if (a.attemptId !== s.attemptId || a.planDigest !== s.planDigest
    || a.generation !== s.generation || a.sceneId !== s.sceneId) {
    return 'authority-binding';
  }
  if (a.expectedState !== s.state || a.expectedRevision !== s.revision
    || a.expectedProof !== s.transitionProof) {
    return 'stale-session-branch';
  }
  return null;
}
export function sessionAuthority(session) {
  const snap = safeSnapshot(session);
  if (!snap.ok || sessionProofError(snap.value)) return hold(['session-invalid']);
  const s = snap.value;
  return deepFreeze({
    status: 'session-authority', sceneId: s.sceneId, attemptId: s.attemptId,
    generation: s.generation, planDigest: s.planDigest,
    expectedState: s.state, expectedRevision: s.revision,
    expectedProof: s.transitionProof,
    verified: false, applied: false, releaseReady: false,
  });
}

export function createSession(plan) {
  const check = validatePlan(plan);
  if (check.status !== 'plan-valid-unverified') return check;
  const p = safeSnapshot(plan).value;
  const base = {
    status: 'session', state: 'idle',
    sceneId: p.sceneId, attemptId: p.attemptId, generation: p.generation,
    planDigest: p.planDigest, seenEventIds: [], transitionHistory: [],
    revision: 0, terminal: false,
    verified: false, applied: false, releaseReady: false,
  };
  return deepFreeze({ ...base, transitionProof: genesisProof(base) });
}

export function stepSession(session, event, authority) {
  const sSnap = safeSnapshot(session);
  const eSnap = safeSnapshot(event);
  if (!sSnap.ok || !isObj(sSnap.value) || !eSnap.ok || !isObj(eSnap.value)) {
    return hold(['hostile-or-invalid-input']);
  }
  const s = sSnap.value; const e = eSnap.value;
  const reject = (reason) => deepFreeze({
    status: 'rejected', reason, state: s.state, revision: s.revision,
    verified: false, applied: false, releaseReady: false,
  });
  const proofErr = sessionProofError(s);
  if (proofErr) return reject(proofErr);
  const authErr = authorityError(s, authority);
  if (authErr) return reject(authErr);
  if (!isId(e.eventId)) return reject('event-id');
  if (s.seenEventIds.includes(e.eventId)) return reject('replay');
  if (e.attemptId !== s.attemptId) return reject('attempt-binding');
  if (e.generation !== s.generation) return reject('stale-generation');
  if (e.planDigest !== s.planDigest) return reject('digest-binding');
  const next = TRANSITIONS[s.state][e.type];
  if (!next) return reject('out-of-order');
  if (s.seenEventIds.length >= 64) return reject('event-cap');
  const revision = s.revision + 1;
  return deepFreeze({
    status: 'session', state: next,
    sceneId: s.sceneId, attemptId: s.attemptId, generation: s.generation,
    planDigest: s.planDigest,
    seenEventIds: [...s.seenEventIds, e.eventId],
    transitionHistory: [...s.transitionHistory, e.type],
    transitionProof: stepProof(s.transitionProof, e.eventId, e.type, s.state, next, revision),
    revision,
    terminal: next === 'done',
    verified: false, applied: false, releaseReady: false,
  });
}

// ---------- 100% 계약 확장 (호스트 실행/실기기 증거는 여전히 별도) ----------
// 아래는 전부 순수 판정이다. 실제 재생·렌더·기기 동작을 주장하지 않으며
// verified/applied/releaseReady는 어떤 경로에서도 true가 되지 않는다.

export const SKIP_CONTRACT = deepFreeze({
  allowSkipAfterMs: 1500, firstViewAllowSkipAfterMs: 5000,
  skipKeepsLinger: false, skipUnducksImmediately: true,
  skipNeverBlocksProgression: true,
});

export function decideSkip(input) {
  const snap = safeSnapshot(input);
  if (!snap.ok || !isObj(snap.value)) return hold(['hostile-or-invalid-input']);
  const v = snap.value;
  if (!Number.isSafeInteger(v.elapsedMs) || v.elapsedMs < 0
    || typeof v.firstView !== 'boolean' || typeof v.userRequested !== 'boolean') {
    return hold(['skip-input']);
  }
  const threshold = v.firstView
    ? SKIP_CONTRACT.firstViewAllowSkipAfterMs : SKIP_CONTRACT.allowSkipAfterMs;
  const allowed = v.userRequested && v.elapsedMs >= threshold;
  return deepFreeze({
    status: allowed ? 'skip-allowed' : 'skip-held',
    thresholdMs: threshold,
    actions: allowed
      ? ['stop-playback', 'unduck-audio', 'release', 'never-block-progression'] : [],
    progressionBlocked: false,
    verified: false, applied: false, releaseReady: false,
  });
}

// 자막 큐 타임라인: 정렬·중복·겹침·길이·본편 범위 전수 검사.
export function validateCueTimeline(input) {
  const snap = safeSnapshot(input);
  if (!snap.ok || !isObj(snap.value)) return hold(['hostile-or-invalid-input']);
  const v = snap.value;
  const reasons = [];
  if (typeof v.durationSec !== 'number' || !(v.durationSec > 0)
    || v.durationSec > MAX_DURATION_SEC) reasons.push('duration');
  if (!Array.isArray(v.cues) || v.cues.length < 1 || v.cues.length > MAX_CUES) {
    reasons.push('cue-count');
  }
  if (reasons.length) return hold(reasons);
  const limitMs = Math.floor(v.durationSec * 1000);
  let prevEnd = -1; const seen = new Set();
  for (const cue of v.cues) {
    if (!isObj(cue) || !isId(cue.cueId) || seen.has(cue.cueId)
      || !Number.isSafeInteger(cue.startMs) || !Number.isSafeInteger(cue.endMs)
      || cue.startMs < 0 || cue.endMs <= cue.startMs || cue.endMs > limitMs
      || cue.startMs < prevEnd
      || typeof cue.text !== 'string' || cue.text.length < 1 || cue.text.length > 120) {
      return hold(['cue-row']);
    }
    seen.add(cue.cueId); prevEnd = cue.endMs;
  }
  return deepFreeze({
    status: 'cue-timeline-valid-unverified', cueCount: v.cues.length,
    verified: false, applied: false, releaseReady: false,
  });
}

// 레터박스: 뷰포트 안에 비율 유지 최대 크기, 정수 픽셀, 잘림 금지.
export function planLetterbox(input) {
  const snap = safeSnapshot(input);
  if (!snap.ok || !isObj(snap.value)) return hold(['hostile-or-invalid-input']);
  const v = snap.value;
  if (!ASPECTS.includes(v.aspect)
    || !Number.isSafeInteger(v.viewportWidth) || !Number.isSafeInteger(v.viewportHeight)
    || v.viewportWidth < 1 || v.viewportHeight < 1
    || v.viewportWidth > 16384 || v.viewportHeight > 16384) {
    return hold(['letterbox-input']);
  }
  const [aw, ah] = v.aspect === '21:9' ? [21, 9] : [16, 9];
  const width = Math.min(v.viewportWidth, Math.floor((v.viewportHeight * aw) / ah));
  const height = Math.floor((width * ah) / aw);
  if (width < 1 || height < 1) return hold(['letterbox-too-small']);
  return deepFreeze({
    status: 'letterbox-planned', aspect: v.aspect, width, height,
    offsetX: Math.floor((v.viewportWidth - width) / 2),
    offsetY: Math.floor((v.viewportHeight - height) / 2),
    cropped: false,
    verified: false, applied: false, releaseReady: false,
  });
}

// 재시도: 종류별 상한 + 결정적 백오프(난수 없음). 상한 초과 재시도 금지.
export const RETRY_CONTRACT = deepFreeze({
  maxRetriesByKind: deepFreeze({
    'load-error': 2, 'stall-timeout': 1, 'decode-error': 0,
    'autoplay-blocked': 0, 'subtitle-missing': 0, 'audio-unavailable': 0,
  }),
  baseBackoffMs: 500, maxBackoffMs: 4000,
});

export function decideRetry(input) {
  const snap = safeSnapshot(input);
  if (!snap.ok || !isObj(snap.value)) return hold(['hostile-or-invalid-input']);
  const v = snap.value;
  if (!FAILURE_KINDS.includes(v.kind)
    || !Number.isSafeInteger(v.retriesUsed) || v.retriesUsed < 0) {
    return hold(['retry-input']);
  }
  const cap = RETRY_CONTRACT.maxRetriesByKind[v.kind];
  const mayRetry = v.retriesUsed < cap;
  const backoffMs = mayRetry
    ? Math.min(RETRY_CONTRACT.maxBackoffMs,
      RETRY_CONTRACT.baseBackoffMs * (2 ** v.retriesUsed)) : 0;
  return deepFreeze({
    status: mayRetry ? 'retry-allowed' : 'retry-exhausted',
    kind: v.kind, cap, backoffMs, progressionBlocked: false,
    verified: false, applied: false, releaseReady: false,
  });
}

// 호스트 오류 문자열 → 정본 종류. 모르는 오류는 unknown으로 fail-closed.
const HOST_ERROR_MAP = deepFreeze(Object.assign(Object.create(null), {
  MEDIA_ERR_NETWORK: 'load-error', MEDIA_ERR_SRC_NOT_SUPPORTED: 'decode-error',
  MEDIA_ERR_DECODE: 'decode-error', NotAllowedError: 'autoplay-blocked',
  AbortError: 'stall-timeout', subtitle_404: 'subtitle-missing',
  audio_context_suspended: 'audio-unavailable',
}));

export function mapHostError(input) {
  const snap = safeSnapshot(input);
  if (!snap.ok || !isObj(snap.value) || typeof snap.value.code !== 'string') {
    return hold(['hostile-or-invalid-input']);
  }
  const kind = HOST_ERROR_MAP[snap.value.code] || null;
  return deepFreeze({
    status: kind ? 'error-mapped' : 'error-unknown',
    kind, fallback: decideFallback({ kind: kind || 'unknown', retriesUsed: 0 }),
    verified: false, applied: false, releaseReady: false,
  });
}

// 프리로드 게이트: 준비 증거가 계획에 바인딩될 때만 재생 허용 후보.
export function planPreloadGate(plan, readiness) {
  const check = validatePlan(plan);
  if (check.status !== 'plan-valid-unverified') return check;
  const snap = safeSnapshot(readiness);
  if (!snap.ok || !isObj(snap.value)) return hold(['hostile-or-invalid-input']);
  const p = safeSnapshot(plan).value; const r = snap.value;
  const reasons = [];
  if (r.attemptId !== p.attemptId || r.generation !== p.generation
    || r.sha256 !== p.sha256 || r.planDigest !== p.planDigest) reasons.push('readiness-binding');
  if (r.canPlayThrough !== true) reasons.push('not-ready');
  if (!Number.isSafeInteger(r.bufferedMs) || r.bufferedMs < 2000) reasons.push('buffer-too-small');
  if (reasons.length) {
    return deepFreeze({
      status: 'preload-held', reasons, action: 'wait-or-fallback',
      progressionBlocked: false,
      verified: false, applied: false, releaseReady: false,
    });
  }
  return deepFreeze({
    status: 'preload-ready-unverified', action: 'may-start-ducking',
    verified: false, applied: false, releaseReady: false,
  });
}

// 접근성: 자막 토글·스킵 버튼·음소거 시작·모션 감소 시 여운 단축 금지 하한.
export function evaluateAccessibility(input) {
  const snap = safeSnapshot(input);
  if (!snap.ok || !isObj(snap.value)) return hold(['hostile-or-invalid-input']);
  const v = snap.value; const reasons = [];
  if (v.captionsToggle !== true) reasons.push('captions-toggle');
  if (v.skipButton !== true) reasons.push('skip-button');
  if (v.startsMuted !== true && v.userGesture !== true) reasons.push('autoplay-audio');
  if (typeof v.reducedMotion !== 'boolean') reasons.push('reduced-motion');
  if (reasons.length) return hold(reasons);
  return deepFreeze({
    status: 'accessibility-contract-met-unverified',
    lingerFloorMs: v.reducedMotion ? LINGER_CONTRACT.minHoldMs : null,
    verified: false, applied: false, releaseReady: false,
  });
}

// 텔레메트리 레닥션: 허용 키만, 식별자/경로/토큰류 제거.
const TELEMETRY_KEYS = deepFreeze(['sceneId', 'kind', 'state', 'elapsedMs', 'retriesUsed']);
export function redactTelemetry(input) {
  const snap = safeSnapshot(input);
  if (!snap.ok || !isObj(snap.value)) return hold(['hostile-or-invalid-input']);
  const out = {};
  for (const key of TELEMETRY_KEYS) {
    const val = snap.value[key];
    if (typeof val === 'string' && val.length <= 64 && !val.includes('/')
      && !val.includes('\\')) out[key] = val;
    else if (Number.isSafeInteger(val) && val >= 0) out[key] = val;
  }
  return deepFreeze({
    status: 'telemetry-redacted', event: out,
    verified: false, applied: false, releaseReady: false,
  });
}

// 세션 직렬화/복원: proof/history 일관성 + 호스트 authority exact match.
// authority 없는 복원, minGeneration만으로의 복원, digest 재계산 위조는
// 전부 hold다. expectation은 호스트 원장의 최신 authority여야 한다.
export function serializeSession(session) {
  const snap = safeSnapshot(session);
  if (!snap.ok || sessionProofError(snap.value)) return hold(['session-invalid']);
  const s = snap.value;
  const body = [s.state, s.sceneId, s.attemptId, s.generation,
    s.planDigest, s.revision, s.seenEventIds.join(','),
    s.transitionHistory.join(','), s.transitionProof].join('|');
  return deepFreeze({
    status: 'session-serialized', state: s.state, sceneId: s.sceneId,
    attemptId: s.attemptId, generation: s.generation,
    planDigest: s.planDigest, revision: s.revision,
    seenEventIds: [...s.seenEventIds],
    transitionHistory: [...s.transitionHistory],
    transitionProof: s.transitionProof, sessionDigest: digestOf(body),
    verified: false, applied: false, releaseReady: false,
  });
}

export function restoreSession(saved, expectation) {
  const sSnap = safeSnapshot(saved); const eSnap = safeSnapshot(expectation);
  if (!sSnap.ok || !isObj(sSnap.value) || !eSnap.ok || !isObj(eSnap.value)) {
    return hold(['hostile-or-invalid-input']);
  }
  const s = sSnap.value; const e = eSnap.value; const reasons = [];
  // 저장본을 세션 형태로 proof 검증(idle/lingering 위조 차단)
  const asSession = { ...s, status: 'session', terminal: s.state === 'done' };
  const proofErr = sessionProofError(asSession);
  if (proofErr) reasons.push(proofErr);
  if (s.status !== 'session-serialized') reasons.push('serialized-status');
  // authority: 전 필드 exact match 필수(누락=불일치)
  if (e.sceneId !== s.sceneId || e.attemptId !== s.attemptId
    || e.generation !== s.generation || e.planDigest !== s.planDigest
    || e.expectedState !== s.state || e.expectedRevision !== s.revision
    || e.expectedProof !== s.transitionProof) {
    reasons.push('restore-authority-mismatch');
  }
  if (!reasons.length) {
    const body = [s.state, s.sceneId, s.attemptId, s.generation,
      s.planDigest, s.revision, s.seenEventIds.join(','),
      s.transitionHistory.join(','), s.transitionProof].join('|');
    if (s.sessionDigest !== digestOf(body)) reasons.push('session-digest');
  }
  if (reasons.length) return hold(reasons);
  return deepFreeze({
    status: 'session', state: s.state, sceneId: s.sceneId,
    attemptId: s.attemptId, generation: s.generation,
    planDigest: s.planDigest, seenEventIds: [...s.seenEventIds],
    transitionHistory: [...s.transitionHistory],
    transitionProof: s.transitionProof,
    revision: s.revision, terminal: s.state === 'done',
    verified: false, applied: false, releaseReady: false,
  });
}

// 큐 인계: 이전 세션 종료(done) 후에만 다음 장면, 세대 증가 강제.
export function planQueueHandoff(previousSession, nextRequest) {
  const snap = safeSnapshot(previousSession);
  if (!snap.ok || !isObj(snap.value)) return hold(['hostile-or-invalid-input']);
  const prev = snap.value;
  if (sessionProofError(prev)) return hold(['previous-session-invalid']);
  if (prev.state !== 'done') return hold(['previous-not-terminal']);
  const next = planWiring(nextRequest);
  if (next.status === 'hold') return next;
  if (next.generation <= prev.generation) return hold(['generation-not-increasing']);
  if (next.attemptId === prev.attemptId) return hold(['attempt-reused']);
  return deepFreeze({
    status: 'handoff-planned', fromSceneId: prev.sceneId,
    toSceneId: next.sceneId, generation: next.generation,
    nextPlanStatus: next.status, planDigest: next.planDigest,
    verified: false, applied: false, releaseReady: false,
  });
}

// 계약 커버리지 자기신고: 범위 내 항목과 미검증 호스트 범위를 분리 명시.
export const CONTRACT_COVERAGE = deepFreeze({
  contractPercent: 100,
  covered: [
    'wiring-plan', 'capability-fallback', 'subtitle-contract',
    'audio-ducking', 'end-linger', 'failure-fallback', 'skip-policy',
    'cue-timeline', 'letterbox', 'retry-backoff', 'host-error-mapping',
    'preload-gate', 'accessibility', 'telemetry-redaction',
    'session-state-machine', 'session-serialize-restore',
    'queue-handoff', 'evidence-binding', 'hostile-fail-closed',
  ],
  notCoveredHostScope: [
    'real-host-playback', 'main-wiring', 'device-verification',
    'actual-subtitle-rendering', 'actual-audio-output',
  ],
  verified: false, applied: false, releaseReady: false,
});
