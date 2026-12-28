// 다크뮤즈 영상엔진 — 승인 마스터 매니페스트·호스트 증거 계약 v1
// Pure ESM, zero imports. Canonical records below are ffprobe/sha256
// measurements of the approved master files (file names only, no paths).
// This module is pure logic/metadata: it cannot play video, and it can
// never confirm host application. applied/verified/releaseReady stay
// false here regardless of any evidence object handed in.

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

export const BLOCK_META = deepFreeze({
  block: 'video-master-manifest',
  version: '1.0.0',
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

function isPlainRecord(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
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
// on a host) against the canonical measured record. Any hash, duration,
// resolution, size, or codec mismatch is a HOLD. Self-asserted authority
// flags in the observation are rejected outright.
export function validateMasterObservation(masterId, observation) {
  const master = getMaster(masterId);
  if (!master) return hold(['UNKNOWN_MASTER']);
  if (!isPlainRecord(observation)) return hold(['OBSERVATION_NOT_OBJECT']);

  const reasons = [];
  if (
    observation.applied === true ||
    observation.verified === true ||
    observation.releaseReady === true
  ) {
    reasons.push('SELF_ASSERTED_AUTHORITY_FLAG');
  }
  if (observation.source === 'template-plan') {
    reasons.push('TEMPLATE_PLAN_NOT_MEASUREMENT');
  }

  const m = master.measured;
  if (typeof observation.sha256 !== 'string' || !SHA256_RE.test(observation.sha256)) {
    reasons.push('SHA256_MISSING_OR_MALFORMED');
  } else if (observation.sha256 !== m.sha256) {
    reasons.push('SHA256_MISMATCH');
  }

  if (!isFiniteNumber(observation.containerDurationSec)) {
    reasons.push('DURATION_MISSING_OR_NON_FINITE');
  } else if (
    Math.abs(observation.containerDurationSec - m.containerDurationSec) >
    DURATION_TOLERANCE_SEC
  ) {
    reasons.push('DURATION_MISMATCH');
  }

  if (observation.width !== m.width || observation.height !== m.height) {
    reasons.push('RESOLUTION_MISMATCH');
  } else if (!isAspect21x9(observation.width, observation.height)) {
    reasons.push('ASPECT_NOT_21_9');
  }

  if (observation.sizeBytes !== m.sizeBytes) reasons.push('SIZE_MISMATCH');
  if (observation.videoCodec !== m.videoCodec) reasons.push('VIDEO_CODEC_MISMATCH');
  if (observation.audioCodec !== m.audioCodec) reasons.push('AUDIO_CODEC_MISMATCH');

  if (reasons.length > 0) return hold(reasons);
  return deepFreeze({
    status: 'PASS',
    masterId: master.id,
    reasons: [],
    // A matching probe proves file identity only, never host playback.
    applied: false,
    verified: false,
    releaseReady: false,
  });
}

// A duration claim is only meaningful when its source is a measurement of
// the approved master. The 16s template plan is rejected as evidence even
// for the goddess master whose measured duration is also 16s, and it
// mismatches the father master (measured 20.021322s) on value as well.
export function validateDurationClaim(masterId, claim) {
  const master = getMaster(masterId);
  if (!master) return hold(['UNKNOWN_MASTER']);
  if (!isPlainRecord(claim)) return hold(['CLAIM_NOT_OBJECT']);
  if (claim.source === 'template-plan') return hold(['TEMPLATE_PLAN_NOT_MEASUREMENT']);
  if (claim.source !== 'ffprobe-measured') return hold(['DURATION_SOURCE_UNRECOGNIZED']);
  if (!isFiniteNumber(claim.containerDurationSec)) {
    return hold(['DURATION_MISSING_OR_NON_FINITE']);
  }
  if (
    Math.abs(claim.containerDurationSec - master.measured.containerDurationSec) >
    DURATION_TOLERANCE_SEC
  ) {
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
}

export function validateSubtitleSpec(spec) {
  if (!isPlainRecord(spec)) return hold(['SUBTITLE_SPEC_NOT_OBJECT']);
  const reasons = [];
  if (spec.fontFamily !== SUBTITLE_SPEC.fontFamily) reasons.push('FONT_MISMATCH');
  if (spec.primaryColor !== SUBTITLE_SPEC.primaryColor) reasons.push('PRIMARY_COLOR_MISMATCH');
  if (spec.accentColor !== SUBTITLE_SPEC.accentColor) reasons.push('ACCENT_COLOR_MISMATCH');
  if (spec.letterSpacingEm !== SUBTITLE_SPEC.letterSpacingEm) {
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
}

// Host playback evidence contract. Evidence must bind to a canonical
// master by exact sha256 and observed duration, name the host/player, and
// carry a parseable playback timestamp with completed playback. Anything
// claiming applied/verified/releaseReady without that binding is forged
// or unsubstantiated and is rejected. Even complete, matching evidence
// does NOT flip the fixed flags: this pure module records it as
// unconfirmed pending real host review.
export function evaluateHostEvidence(evidence) {
  if (!isPlainRecord(evidence)) return hold(['EVIDENCE_NOT_OBJECT']);
  const reasons = [];
  const claimsAuthority =
    evidence.applied === true ||
    evidence.verified === true ||
    evidence.releaseReady === true;

  const master = getMaster(evidence.masterId);
  if (!master) reasons.push('UNKNOWN_MASTER');

  if (typeof evidence.hostId !== 'string' || evidence.hostId.trim() === '') {
    reasons.push('HOST_ID_MISSING');
  }
  if (typeof evidence.player !== 'string' || evidence.player.trim() === '') {
    reasons.push('PLAYER_MISSING');
  }
  if (
    typeof evidence.playedAt !== 'string' ||
    Number.isNaN(Date.parse(evidence.playedAt))
  ) {
    reasons.push('PLAYED_AT_MISSING_OR_INVALID');
  }
  if (evidence.completedPlayback !== true) {
    reasons.push('PLAYBACK_NOT_COMPLETED');
  }
  if (master) {
    if (evidence.sha256 !== master.measured.sha256) {
      reasons.push('EVIDENCE_SHA256_MISMATCH');
    }
    if (
      !isFiniteNumber(evidence.observedDurationSec) ||
      Math.abs(evidence.observedDurationSec - master.measured.containerDurationSec) >
        DURATION_TOLERANCE_SEC
    ) {
      reasons.push('EVIDENCE_DURATION_MISMATCH');
    }
  }

  if (reasons.length > 0) {
    if (claimsAuthority) reasons.push('FORGED_OR_UNSUBSTANTIATED_AUTHORITY_CLAIM');
    return hold(reasons);
  }
  return deepFreeze({
    status: 'EVIDENCE_RECORDED_UNCONFIRMED',
    masterId: master.id,
    reasons: ['HOST_REVIEW_REQUIRED_BEFORE_CONFIRMATION'],
    applied: false,
    verified: false,
    releaseReady: false,
  });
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
