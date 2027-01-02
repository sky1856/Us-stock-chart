// 다크뮤즈 영상엔진 — 승인 마스터 매니페스트·호스트 증거 계약 v1
// Pure ESM, zero imports. Canonical records below are ffprobe/sha256
// measurements of the approved master files (file names only, no paths).
// This module is pure logic/metadata: it cannot play video, and it can
// never confirm host application. applied/verified/releaseReady stay
// false here regardless of any evidence object handed in.
//
// v1.1.0 hardening (DOT counterexamples): observations must carry the
// measured source and match the FULL measured tuple (hash, sizes,
// both durations, resolution, fps, codecs, audio rate/channels) —
// copying the hash and container duration while fabricating the rest
// holds. All inputs are snapshotted through own-property descriptors:
// getters are never invoked and Proxy traps fail closed as HOLD,
// never as a propagated exception. Self-asserted authority flags
// (applied/verified/releaseReady) in any input are rejected, and host
// evidence must bind master + build + host receipt + a non-future
// playback time. Even then, real-file measurement and real playback
// remain separate host verifications; this module only records
// evidence as unconfirmed.

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

export const BLOCK_META = deepFreeze({
  block: 'video-master-manifest',
  version: '1.1.0',
  engine: 'dark-muse-video',
  kind: 'pure-logic-metadata',
  imports: 0,
  applied: false,
  verified: false,
  releaseReady: false,
});

// Fixed host-evidence status. A pure module holds no playback proof, so
// these flags are constants, not state that evidence can flip.
export const HOST_EVIDENCE_STATUS = deepFreeze({
  applied: false,
  verified: false,
  releaseReady: false,
  confirmation: 'REQUIRES_REAL_HOST_PLAYBACK_EVIDENCE_AND_REVIEW',
});

export const ASPECT_RATIO = deepFreeze({ width: 21, height: 9, label: '21:9' });

// Subtitle canon (초코 font unified): Noto Serif KR, warm ivory/gold,
// +0.06em letter spacing.
export const SUBTITLE_SPEC = deepFreeze({
  fontFamily: 'Noto Serif KR',
  fontWeightRange: [500, 600],
  primaryColor: '#f2e6cf',
  accentColor: '#e8cfa0',
  letterSpacingEm: 0.06,
});

// Template planning values are NOT master measurements. They are kept in
// a separate record so a plan can never be passed off as proof of the
// approved file, even when a measured duration happens to equal the plan.
export const TEMPLATE_PLAN = deepFreeze({
  source: 'template-plan',
  plannedDurationSec: 16,
  aspectRatio: '21:9',
  note: 'Planning target only; never evidence for an approved master.',
});

// Canonical approved masters. Every numeric/hash field is a measured
// value (ffprobe container/stream probe + sha256 of the file bytes).
export const VIDEO_MASTERS = deepFreeze([
  {
    id: 'father-demon-trailer',
    fileName: 'dark-salt-father-demon-trailer.mp4',
    scene: 'father-knight-sword-chest-demon',
    approval: 'user-approved',
    aspectRatio: '21:9',
    measured: {
      source: 'ffprobe-measured',
      sha256: '2d4a5615334c2515643ad8ca02c7b9715bba4776f497b56976256c6543dfcb56',
      sizeBytes: 29902104,
      containerDurationSec: 20.021322,
      videoDurationSec: 20.0,
      width: 1680,
      height: 720,
      fps: 24,
      videoCodec: 'h264',
      audioCodec: 'aac',
      audioSampleRateHz: 48000,
      audioChannels: 2,
    },
    subtitle: null,
  },
  {
    id: 'goddess-descent-final-v2',
    fileName: 'goddess-descent-final-v2.mp4',
    scene: 'goddess-descent',
    approval: 'user-approved',
    aspectRatio: '21:9',
    measured: {
      source: 'ffprobe-measured',
      sha256: '9766b18d85841588e5bbefca1747ed34b741bd14e64e41d408011c861f4b3d4c',
      sizeBytes: 9356939,
      containerDurationSec: 16.0,
      videoDurationSec: 16.0,
      width: 1680,
      height: 720,
      fps: 24,
      videoCodec: 'h264',
      audioCodec: 'aac',
      audioSampleRateHz: 48000,
      audioChannels: 2,
    },
    // English spoken line with Korean subtitle. The exact English wording
    // is not part of this canon record; only the approved Korean subtitle
    // text is pinned, so nothing here invents dialogue.
    subtitle: {
      dialogueLanguage: 'en',
      subtitleLanguage: 'ko',
      subtitleTextKo: '용사여, 등불을 밝혀라',
      spec: SUBTITLE_SPEC,
      lingeringFadeOut: true,
    },
  },
]);

const DURATION_TOLERANCE_SEC = 0.05; // container rounding only
const SHA256_RE = /^[0-9a-f]{64}$/;

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

// Hostile-input snapshot: copy a plain object through own-property
// descriptors only. Getters are never invoked; accessor descriptors,
// symbol keys, foreign prototypes, extra fields and omitted required
// fields all fail closed (null). Proxy traps that throw are caught.
function snapshotPlain(input, allowed, required) {
  try {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) return null;
    const proto = Object.getPrototypeOf(input);
    if (proto !== Object.prototype && proto !== null) return null;
    if (Object.getOwnPropertySymbols(input).length !== 0) return null;
    const descriptors = Object.getOwnPropertyDescriptors(input);
    const keys = Object.keys(descriptors);
    for (const key of keys) {
      if (!allowed.includes(key)) return null;
      const d = descriptors[key];
      if (!('value' in d)) return null; // getter/setter: never invoke
      if (d.enumerable !== true) return null;
    }
    for (const key of required) {
      if (!Object.prototype.hasOwnProperty.call(descriptors, key)) return null;
    }
    const out = {};
    for (const key of keys) out[key] = descriptors[key].value;
    return out;
  } catch {
    return null;
  }
}

function snapshotArray(input, maxLen) {
  try {
    if (!Array.isArray(input)) return null;
    const descriptors = Object.getOwnPropertyDescriptors(input);
    const lenDesc = descriptors.length;
    if (!lenDesc || !('value' in lenDesc)) return null;
    const len = lenDesc.value;
    if (!Number.isSafeInteger(len) || len < 0 || len > maxLen) return null;
    if (Object.getOwnPropertySymbols(input).length !== 0) return null;
    const out = [];
    for (const key of Object.keys(descriptors)) {
      if (key === 'length') continue;
      if (!/^(0|[1-9][0-9]*)$/.test(key)) return null;
      const idx = Number(key);
      if (idx >= len) return null;
      const d = descriptors[key];
      if (!('value' in d) || d.enumerable !== true) return null;
      out[idx] = d.value;
    }
    if (out.length !== len) return null;
    for (let i = 0; i < len; i += 1) {
      if (!Object.prototype.hasOwnProperty.call(out, i)) return null;
    }
    return out;
  } catch {
    return null;
  }
}

// Authority flags are never valid input to this pure module, in any
// position, whatever their value: confirmation is a host act, not a
// field a caller can assert. They are allowed through the snapshot
// only so they can be named in the HOLD reasons.
const AUTHORITY_FIELDS = ['applied', 'verified', 'releaseReady'];
function hasAuthorityField(s) {
  return AUTHORITY_FIELDS.some((f) => Object.prototype.hasOwnProperty.call(s, f));
}
function isBoundedIdString(v) {
  return typeof v === 'string' && v.length >= 1 && v.length <= 128
    && /^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(v);
}

function hold(reasons) {
  return deepFreeze({
    status: 'HOLD',
    reasons: [...reasons],
    applied: false,
    verified: false,
    releaseReady: false,
  });
}

export function getMaster(masterId) {
  if (typeof masterId !== 'string') return null;
  return VIDEO_MASTERS.find((m) => m.id === masterId) ?? null;
}

export function isAspect21x9(width, height) {
  if (!isFiniteNumber(width) || !isFiniteNumber(height)) return false;
  if (width <= 0 || height <= 0) return false;
  return width * ASPECT_RATIO.height === height * ASPECT_RATIO.width;
}

// Validate an observation of a master file (e.g. a fresh probe of a copy
// on a host) against the canonical measured record. The source must be
// an actual measurement and EVERY measured tuple field must match:
// copying the hash/container duration while fabricating fps, video
// duration, audio rate or channels holds, as do unknown/extra fields
// and self-asserted authority flags.
const OBSERVATION_FIELDS = [
  'source', 'sha256', 'sizeBytes', 'containerDurationSec', 'videoDurationSec',
  'width', 'height', 'fps', 'videoCodec', 'audioCodec',
  'audioSampleRateHz', 'audioChannels', ...AUTHORITY_FIELDS,
];
export function validateMasterObservation(masterId, observation) {
  try {
    const master = getMaster(masterId);
    if (!master) return hold(['UNKNOWN_MASTER']);
    const obs = snapshotPlain(observation, OBSERVATION_FIELDS, OBSERVATION_FIELDS.slice(0, 12));
    if (obs === null) return hold(['OBSERVATION_NOT_PLAIN_OR_INCOMPLETE']);

    const reasons = [];
    if (hasAuthorityField(obs)) reasons.push('SELF_ASSERTED_AUTHORITY_FLAG');
    if (obs.source === 'template-plan') reasons.push('TEMPLATE_PLAN_NOT_MEASUREMENT');
    if (obs.source !== 'ffprobe-measured') reasons.push('SOURCE_NOT_MEASURED');

    const m = master.measured;
    if (typeof obs.sha256 !== 'string' || !SHA256_RE.test(obs.sha256)) {
      reasons.push('SHA256_MISSING_OR_MALFORMED');
    } else if (obs.sha256 !== m.sha256) {
      reasons.push('SHA256_MISMATCH');
    }
    if (!isFiniteNumber(obs.containerDurationSec)) {
      reasons.push('DURATION_MISSING_OR_NON_FINITE');
    } else if (Math.abs(obs.containerDurationSec - m.containerDurationSec) > DURATION_TOLERANCE_SEC) {
      reasons.push('DURATION_MISMATCH');
    }
    if (!isFiniteNumber(obs.videoDurationSec)) {
      reasons.push('VIDEO_DURATION_MISSING_OR_NON_FINITE');
    } else if (Math.abs(obs.videoDurationSec - m.videoDurationSec) > DURATION_TOLERANCE_SEC) {
      reasons.push('VIDEO_DURATION_MISMATCH');
    }
    if (obs.width !== m.width || obs.height !== m.height) {
      reasons.push('RESOLUTION_MISMATCH');
    } else if (!isAspect21x9(obs.width, obs.height)) {
      reasons.push('ASPECT_NOT_21_9');
    }
    if (obs.sizeBytes !== m.sizeBytes) reasons.push('SIZE_MISMATCH');
    if (obs.fps !== m.fps) reasons.push('FPS_MISMATCH');
    if (obs.videoCodec !== m.videoCodec) reasons.push('VIDEO_CODEC_MISMATCH');
    if (obs.audioCodec !== m.audioCodec) reasons.push('AUDIO_CODEC_MISMATCH');
    if (obs.audioSampleRateHz !== m.audioSampleRateHz) reasons.push('AUDIO_SAMPLE_RATE_MISMATCH');
    if (obs.audioChannels !== m.audioChannels) reasons.push('AUDIO_CHANNELS_MISMATCH');

    if (reasons.length > 0) return hold(reasons);
    return deepFreeze({
      status: 'PASS',
      masterId: master.id,
      reasons: [],
      // A matching probe proves file identity only, never host playback.
      // Real-file measurement on the host is a separate verification.
      applied: false,
      verified: false,
      releaseReady: false,
    });
  } catch {
    return hold(['HOSTILE_INPUT_HOLD']);
  }
}

// A duration claim is only meaningful when its source is a measurement of
// the approved master. The 16s template plan is rejected as evidence even
// for the goddess master whose measured duration is also 16s, and it
// mismatches the father master (measured 20.021322s) on value as well.
export function validateDurationClaim(masterId, claim) {
  try {
    const master = getMaster(masterId);
    if (!master) return hold(['UNKNOWN_MASTER']);
    const c = snapshotPlain(
      claim,
      ['source', 'containerDurationSec', ...AUTHORITY_FIELDS],
      ['source', 'containerDurationSec'],
    );
    if (c === null) return hold(['CLAIM_NOT_PLAIN_OR_INCOMPLETE']);
    if (hasAuthorityField(c)) return hold(['SELF_ASSERTED_AUTHORITY_FLAG']);
    if (c.source === 'template-plan') return hold(['TEMPLATE_PLAN_NOT_MEASUREMENT']);
    if (c.source !== 'ffprobe-measured') return hold(['DURATION_SOURCE_UNRECOGNIZED']);
    if (!isFiniteNumber(c.containerDurationSec)) {
      return hold(['DURATION_MISSING_OR_NON_FINITE']);
    }
    if (Math.abs(c.containerDurationSec - master.measured.containerDurationSec) > DURATION_TOLERANCE_SEC) {
      return hold(['DURATION_MISMATCH']);
    }
    return deepFreeze({
      status: 'PASS',
      masterId: master.id,
      reasons: [],
      applied: false,
      verified: false,
      releaseReady: false,
    });
  } catch {
    return hold(['HOSTILE_INPUT_HOLD']);
  }
}

// The full subtitle tuple must match canon, including the weight
// range; extra fields and self-asserted authority flags hold.
export function validateSubtitleSpec(spec) {
  try {
    const s = snapshotPlain(
      spec,
      ['fontFamily', 'fontWeightRange', 'primaryColor', 'accentColor', 'letterSpacingEm', ...AUTHORITY_FIELDS],
      ['fontFamily', 'fontWeightRange', 'primaryColor', 'accentColor', 'letterSpacingEm'],
    );
    if (s === null) return hold(['SUBTITLE_SPEC_NOT_PLAIN_OR_INCOMPLETE']);
    const reasons = [];
    if (hasAuthorityField(s)) reasons.push('SELF_ASSERTED_AUTHORITY_FLAG');
    if (s.fontFamily !== SUBTITLE_SPEC.fontFamily) reasons.push('FONT_MISMATCH');
    const range = snapshotArray(s.fontWeightRange, 2);
    if (range === null || range.length !== 2
      || range[0] !== SUBTITLE_SPEC.fontWeightRange[0]
      || range[1] !== SUBTITLE_SPEC.fontWeightRange[1]) {
      reasons.push('FONT_WEIGHT_RANGE_MISMATCH');
    }
    if (s.primaryColor !== SUBTITLE_SPEC.primaryColor) reasons.push('PRIMARY_COLOR_MISMATCH');
    if (s.accentColor !== SUBTITLE_SPEC.accentColor) reasons.push('ACCENT_COLOR_MISMATCH');
    if (s.letterSpacingEm !== SUBTITLE_SPEC.letterSpacingEm) {
      reasons.push('LETTER_SPACING_MISMATCH');
    }
    if (reasons.length > 0) return hold(reasons);
    return deepFreeze({
      status: 'PASS',
      reasons: [],
      applied: false,
      verified: false,
      releaseReady: false,
    });
  } catch {
    return hold(['HOSTILE_INPUT_HOLD']);
  }
}

// Host playback evidence contract. Evidence must bind to a canonical
// master by exact sha256 and observed duration, name the host/player,
// the build that played it and the host receipt for the playback, and
// carry a parseable, non-future playback timestamp with completed
// playback. Any self-asserted authority flag is rejected outright,
// however complete the rest looks. Even complete, matching evidence
// does NOT flip the fixed flags: real-file measurement and real
// playback are separate host verifications, and this pure module
// records the evidence as unconfirmed pending that review.
const EVIDENCE_FIELDS = [
  'masterId', 'hostId', 'player', 'buildId', 'hostReceiptId', 'playedAt',
  'completedPlayback', 'sha256', 'observedDurationSec', ...AUTHORITY_FIELDS,
];
const PLAYED_AT_FUTURE_SKEW_MS = 5 * 60 * 1000;
export function evaluateHostEvidence(evidence) {
  try {
    const ev = snapshotPlain(evidence, EVIDENCE_FIELDS, EVIDENCE_FIELDS.slice(0, 9));
    if (ev === null) {
      // A partial/forged shape may still be trying to assert authority;
      // name it when the flag is plainly present, without invoking
      // any getter to find out.
      const partial = snapshotPlain(evidence, EVIDENCE_FIELDS, []);
      if (partial !== null && hasAuthorityField(partial)) {
        return hold(['EVIDENCE_INCOMPLETE', 'FORGED_OR_UNSUBSTANTIATED_AUTHORITY_CLAIM']);
      }
      return hold(['EVIDENCE_NOT_PLAIN_OR_INCOMPLETE']);
    }
    const reasons = [];
    if (hasAuthorityField(ev)) reasons.push('FORGED_OR_UNSUBSTANTIATED_AUTHORITY_CLAIM');

    const master = getMaster(ev.masterId);
    if (!master) reasons.push('UNKNOWN_MASTER');
    if (!isBoundedIdString(ev.hostId)) reasons.push('HOST_ID_MISSING_OR_MALFORMED');
    if (typeof ev.player !== 'string' || ev.player.trim() === '' || ev.player.length > 128) {
      reasons.push('PLAYER_MISSING');
    }
    if (!isBoundedIdString(ev.buildId)) reasons.push('BUILD_ID_MISSING_OR_MALFORMED');
    if (!isBoundedIdString(ev.hostReceiptId)) reasons.push('HOST_RECEIPT_ID_MISSING_OR_MALFORMED');
    const playedAtMs = typeof ev.playedAt === 'string' ? Date.parse(ev.playedAt) : NaN;
    if (Number.isNaN(playedAtMs)) {
      reasons.push('PLAYED_AT_MISSING_OR_INVALID');
    } else if (playedAtMs > Date.now() + PLAYED_AT_FUTURE_SKEW_MS) {
      reasons.push('PLAYED_AT_IN_FUTURE');
    }
    if (ev.completedPlayback !== true) reasons.push('PLAYBACK_NOT_COMPLETED');
    if (master) {
      if (ev.sha256 !== master.measured.sha256) reasons.push('EVIDENCE_SHA256_MISMATCH');
      if (!isFiniteNumber(ev.observedDurationSec)
        || Math.abs(ev.observedDurationSec - master.measured.containerDurationSec) > DURATION_TOLERANCE_SEC) {
        reasons.push('EVIDENCE_DURATION_MISMATCH');
      }
    }

    if (reasons.length > 0) return hold(reasons);
    return deepFreeze({
      status: 'EVIDENCE_RECORDED_UNCONFIRMED',
      masterId: master.id,
      reasons: [
        'HOST_REVIEW_REQUIRED_BEFORE_CONFIRMATION',
        'REAL_FILE_MEASUREMENT_AND_REAL_PLAYBACK_VERIFIED_SEPARATELY',
      ],
      applied: false,
      verified: false,
      releaseReady: false,
    });
  } catch {
    return hold(['HOSTILE_INPUT_HOLD']);
  }
}

export function getManifest() {
  return deepFreeze({
    blockMeta: BLOCK_META,
    aspectRatio: ASPECT_RATIO,
    subtitleSpec: SUBTITLE_SPEC,
    templatePlan: TEMPLATE_PLAN,
    masters: VIDEO_MASTERS,
    hostEvidenceStatus: HOST_EVIDENCE_STATUS,
  });
}
