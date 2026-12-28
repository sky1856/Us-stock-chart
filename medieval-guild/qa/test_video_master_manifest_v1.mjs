// QA: video_master_manifest_v1 — canonical measured records, mismatch
// HOLDs, template-plan separation, forged host-evidence rejection.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BLOCK_META,
  HOST_EVIDENCE_STATUS,
  SUBTITLE_SPEC,
  TEMPLATE_PLAN,
  VIDEO_MASTERS,
  evaluateHostEvidence,
  getManifest,
  getMaster,
  isAspect21x9,
  validateDurationClaim,
  validateMasterObservation,
  validateSubtitleSpec,
} from '../src/muse/video_master_manifest_v1.js';

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

const father = getMaster('father-demon-trailer');
const goddess = getMaster('goddess-descent-final-v2');

function observationOf(master, overrides = {}) {
  const m = master.measured;
  return {
    source: 'ffprobe-measured',
    sha256: m.sha256,
    sizeBytes: m.sizeBytes,
    containerDurationSec: m.containerDurationSec,
    videoDurationSec: m.videoDurationSec,
    width: m.width,
    height: m.height,
    fps: m.fps,
    videoCodec: m.videoCodec,
    audioCodec: m.audioCodec,
    audioSampleRateHz: m.audioSampleRateHz,
    audioChannels: m.audioChannels,
    ...overrides,
  };
}

check('BLOCK_META pure, flags fixed false', () => {
  assert.equal(BLOCK_META.imports, 0);
  assert.equal(BLOCK_META.applied, false);
  assert.equal(BLOCK_META.verified, false);
  assert.equal(BLOCK_META.releaseReady, false);
  assert.deepEqual({ ...HOST_EVIDENCE_STATUS }, {
    applied: false,
    verified: false,
    releaseReady: false,
    confirmation: 'REQUIRES_REAL_HOST_PLAYBACK_EVIDENCE_AND_REVIEW',
  });
});

check('module source has zero imports and no local paths', () => {
  const src = readFileSync(
    new URL('../src/muse/video_master_manifest_v1.js', import.meta.url),
    'utf8',
  );
  assert.ok(!/^\s*import\s/m.test(src), 'module must not import');
  assert.ok(!src.includes('/home/'), 'no local home path');
  assert.ok(!src.includes('workspace/'), 'no workspace path');
});

check('two approved masters with measured canon values', () => {
  assert.equal(VIDEO_MASTERS.length, 2);
  assert.equal(father.measured.sha256,
    '2d4a5615334c2515643ad8ca02c7b9715bba4776f497b56976256c6543dfcb56');
  assert.equal(father.measured.sizeBytes, 29902104);
  assert.equal(father.measured.containerDurationSec, 20.021322);
  assert.equal(father.measured.videoDurationSec, 20.0);
  assert.equal(goddess.measured.sha256,
    '9766b18d85841588e5bbefca1747ed34b741bd14e64e41d408011c861f4b3d4c');
  assert.equal(goddess.measured.sizeBytes, 9356939);
  assert.equal(goddess.measured.containerDurationSec, 16.0);
  for (const master of VIDEO_MASTERS) {
    assert.equal(master.approval, 'user-approved');
    assert.equal(master.aspectRatio, '21:9');
    assert.equal(master.measured.width, 1680);
    assert.equal(master.measured.height, 720);
    assert.equal(master.measured.fps, 24);
    assert.equal(master.measured.videoCodec, 'h264');
    assert.equal(master.measured.audioCodec, 'aac');
    assert.equal(master.measured.audioSampleRateHz, 48000);
    assert.equal(master.measured.audioChannels, 2);
    assert.equal(master.measured.source, 'ffprobe-measured');
  }
});

check('21:9 aspect exact, 16:9 rejected', () => {
  assert.equal(isAspect21x9(1680, 720), true);
  assert.equal(isAspect21x9(1920, 1080), false);
  assert.equal(isAspect21x9(0, 720), false);
  assert.equal(isAspect21x9(Number.NaN, 720), false);
});

check('subtitle canon: font, colors, spacing, goddess line', () => {
  assert.equal(SUBTITLE_SPEC.fontFamily, 'Noto Serif KR');
  assert.equal(SUBTITLE_SPEC.primaryColor, '#f2e6cf');
  assert.equal(SUBTITLE_SPEC.accentColor, '#e8cfa0');
  assert.equal(SUBTITLE_SPEC.letterSpacingEm, 0.06);
  assert.equal(goddess.subtitle.subtitleTextKo, '용사여, 등불을 밝혀라');
  assert.equal(goddess.subtitle.dialogueLanguage, 'en');
  assert.equal(goddess.subtitle.subtitleLanguage, 'ko');
  assert.equal(validateSubtitleSpec({ ...SUBTITLE_SPEC }).status, 'PASS');
  assert.equal(
    validateSubtitleSpec({ ...SUBTITLE_SPEC, fontFamily: 'Arial' }).status,
    'HOLD',
  );
  assert.equal(
    validateSubtitleSpec({ ...SUBTITLE_SPEC, letterSpacingEm: 0 }).status,
    'HOLD',
  );
});

check('exact observation PASSes but never flips host flags', () => {
  for (const master of [father, goddess]) {
    const r = validateMasterObservation(master.id, observationOf(master));
    assert.equal(r.status, 'PASS');
    assert.equal(r.applied, false);
    assert.equal(r.verified, false);
    assert.equal(r.releaseReady, false);
  }
});

check('hash / duration / resolution / size / codec mismatch HOLD', () => {
  const cases = [
    [{ sha256: '0'.repeat(64) }, 'SHA256_MISMATCH'],
    [{ sha256: 'XYZ' }, 'SHA256_MISSING_OR_MALFORMED'],
    [{ containerDurationSec: 16 }, 'DURATION_MISMATCH'],
    [{ containerDurationSec: Number.NaN }, 'DURATION_MISSING_OR_NON_FINITE'],
    [{ width: 1920, height: 1080 }, 'RESOLUTION_MISMATCH'],
    [{ sizeBytes: 1 }, 'SIZE_MISMATCH'],
    [{ videoCodec: 'vp9' }, 'VIDEO_CODEC_MISMATCH'],
    [{ audioCodec: 'opus' }, 'AUDIO_CODEC_MISMATCH'],
  ];
  for (const [overrides, code] of cases) {
    const r = validateMasterObservation(father.id, observationOf(father, overrides));
    assert.equal(r.status, 'HOLD', code);
    assert.ok(r.reasons.includes(code), `${code} in ${r.reasons}`);
  }
  // Cross-master swap: goddess file presented as father master.
  const swapped = validateMasterObservation(father.id, observationOf(goddess));
  assert.equal(swapped.status, 'HOLD');
  assert.ok(swapped.reasons.includes('SHA256_MISMATCH'));
});

check('unknown master / non-object / self-asserted flags HOLD', () => {
  assert.equal(validateMasterObservation('nope', observationOf(father)).status, 'HOLD');
  assert.equal(validateMasterObservation(father.id, null).status, 'HOLD');
  assert.equal(validateMasterObservation(father.id, 'x').status, 'HOLD');
  const forged = validateMasterObservation(
    father.id,
    observationOf(father, { verified: true }),
  );
  assert.equal(forged.status, 'HOLD');
  assert.ok(forged.reasons.includes('SELF_ASSERTED_AUTHORITY_FLAG'));
});

check('template plan (16s) separated from measured masters', () => {
  assert.equal(TEMPLATE_PLAN.source, 'template-plan');
  assert.equal(TEMPLATE_PLAN.plannedDurationSec, 16);
  // Even where measured == plan (goddess 16.0s), plan is not evidence.
  const goddessPlan = validateDurationClaim(goddess.id, {
    source: 'template-plan',
    containerDurationSec: TEMPLATE_PLAN.plannedDurationSec,
  });
  assert.equal(goddessPlan.status, 'HOLD');
  assert.ok(goddessPlan.reasons.includes('TEMPLATE_PLAN_NOT_MEASUREMENT'));
  // Father measured 20.021322s: plan value also mismatches on value.
  assert.equal(
    validateDurationClaim(father.id, {
      source: 'template-plan',
      containerDurationSec: 16,
    }).status,
    'HOLD',
  );
  assert.equal(
    validateDurationClaim(father.id, {
      source: 'ffprobe-measured',
      containerDurationSec: 16,
    }).status,
    'HOLD',
  );
  assert.equal(
    validateDurationClaim(father.id, {
      source: 'ffprobe-measured',
      containerDurationSec: 20.021322,
    }).status,
    'PASS',
  );
  assert.equal(
    validateDurationClaim(goddess.id, {
      source: 'ffprobe-measured',
      containerDurationSec: 16.0,
    }).status,
    'PASS',
  );
  // Plan-sourced observation is rejected too.
  const planObs = validateMasterObservation(
    goddess.id,
    observationOf(goddess, { source: 'template-plan' }),
  );
  assert.equal(planObs.status, 'HOLD');
});

check('forged host evidence rejected', () => {
  const forgedClaims = [
    { masterId: father.id, verified: true },
    {
      masterId: father.id,
      applied: true,
      releaseReady: true,
      hostId: 'host-1',
      player: 'browser',
      playedAt: '2026-12-28T00:00:00Z',
      completedPlayback: true,
      sha256: '0'.repeat(64), // wrong hash binding
      observedDurationSec: father.measured.containerDurationSec,
    },
    {
      masterId: father.id,
      verified: true,
      hostId: 'host-1',
      player: 'browser',
      playedAt: 'not-a-date',
      completedPlayback: false,
      sha256: father.measured.sha256,
      observedDurationSec: 16, // template value, not measured
    },
  ];
  for (const evidence of forgedClaims) {
    const r = evaluateHostEvidence(evidence);
    assert.equal(r.status, 'HOLD');
    assert.ok(r.reasons.includes('FORGED_OR_UNSUBSTANTIATED_AUTHORITY_CLAIM'));
    assert.equal(r.verified, false);
    assert.equal(r.releaseReady, false);
  }
  assert.equal(evaluateHostEvidence(null).status, 'HOLD');
  assert.equal(evaluateHostEvidence({ masterId: 'nope' }).status, 'HOLD');
});

check('complete matching evidence recorded but still unconfirmed', () => {
  const r = evaluateHostEvidence({
    masterId: goddess.id,
    hostId: 'host-1',
    player: 'browser',
    buildId: 'build-2026.12.28',
    hostReceiptId: 'host-receipt-1',
    playedAt: '2026-12-28T00:00:00Z',
    completedPlayback: true,
    sha256: goddess.measured.sha256,
    observedDurationSec: goddess.measured.containerDurationSec,
  });
  assert.equal(r.status, 'EVIDENCE_RECORDED_UNCONFIRMED');
  assert.equal(r.applied, false);
  assert.equal(r.verified, false);
  assert.equal(r.releaseReady, false);
});

check('manifest frozen against tampering', () => {
  const manifest = getManifest();
  assert.ok(Object.isFrozen(manifest));
  assert.ok(Object.isFrozen(VIDEO_MASTERS));
  assert.ok(Object.isFrozen(father.measured));
  assert.throws(() => {
    father.measured.sha256 = '0'.repeat(64);
  }, TypeError);
  assert.equal(getMaster(42), null);
  assert.equal(getMaster('missing'), null);
});

// ---- DOT 8151561668 counterexample regressions (#924) ----

check('924: fabricated source / copied hash with wrong tuple fields HOLD', () => {
  const cases = [
    [{ source: 'fabricated' }, 'SOURCE_NOT_MEASURED'],
    [{ source: 'template-plan' }, 'SOURCE_NOT_MEASURED'],
    [{ fps: 1 }, 'FPS_MISMATCH'],
    [{ videoDurationSec: 1 }, 'VIDEO_DURATION_MISMATCH'],
    [{ audioSampleRateHz: 1 }, 'AUDIO_SAMPLE_RATE_MISMATCH'],
    [{ audioChannels: 9 }, 'AUDIO_CHANNELS_MISMATCH'],
  ];
  for (const [overrides, code] of cases) {
    const r = validateMasterObservation(father.id, observationOf(father, overrides));
    assert.equal(r.status, 'HOLD', code);
    assert.ok(r.reasons.includes(code), `${code} in ${r.reasons}`);
  }
  // The exact counterexample shape: exact hash/container, rest fabricated.
  const exact = validateMasterObservation(father.id, observationOf(father, {
    source: 'fabricated', fps: 1, videoDurationSec: 1, audioSampleRateHz: 1, audioChannels: 9,
  }));
  assert.equal(exact.status, 'HOLD');
  // Omitted tuple field or unknown extra field holds too.
  const { fps, ...noFps } = observationOf(father);
  assert.equal(validateMasterObservation(father.id, noFps).status, 'HOLD');
  assert.equal(
    validateMasterObservation(father.id, observationOf(father, { note: 'trust me' })).status,
    'HOLD',
  );
});

check('924: hostile getters and Proxy traps fail closed as HOLD, never throw', () => {
  let invoked = false;
  const evilObs = observationOf(father);
  Object.defineProperty(evilObs, 'applied', {
    enumerable: true, get() { invoked = true; throw new Error('boom'); },
  });
  assert.equal(validateMasterObservation(father.id, evilObs).status, 'HOLD');
  assert.equal(invoked, false);

  const evilEvidence = {
    masterId: father.id, hostId: 'host-1', player: 'browser',
    buildId: 'build-1', hostReceiptId: 'receipt-1',
    playedAt: '2026-12-01T00:00:00Z',
    sha256: father.measured.sha256,
    observedDurationSec: father.measured.containerDurationSec,
  };
  Object.defineProperty(evilEvidence, 'completedPlayback', {
    enumerable: true, get() { invoked = true; throw new Error('boom'); },
  });
  assert.equal(evaluateHostEvidence(evilEvidence).status, 'HOLD');
  assert.equal(invoked, false);

  const evilSpec = { ...SUBTITLE_SPEC };
  Object.defineProperty(evilSpec, 'verified', {
    enumerable: true, get() { invoked = true; throw new Error('boom'); },
  });
  assert.equal(validateSubtitleSpec(evilSpec).status, 'HOLD');
  assert.equal(invoked, false);

  const proxy = new Proxy(observationOf(father), {
    getPrototypeOf() { throw new Error('trap'); },
  });
  assert.equal(validateMasterObservation(father.id, proxy).status, 'HOLD');
  const proxyEvidence = new Proxy({}, {
    ownKeys() { throw new Error('trap'); },
  });
  assert.equal(evaluateHostEvidence(proxyEvidence).status, 'HOLD');
});

check('924: subtitle spec self-authority flags and tuple drift HOLD', () => {
  for (const extra of [{ verified: true }, { verified: false }, { applied: true }, { releaseReady: true }]) {
    const r = validateSubtitleSpec({ ...SUBTITLE_SPEC, ...extra });
    assert.equal(r.status, 'HOLD', JSON.stringify(extra));
    assert.ok(r.reasons.includes('SELF_ASSERTED_AUTHORITY_FLAG'));
  }
  assert.equal(
    validateSubtitleSpec({ ...SUBTITLE_SPEC, fontWeightRange: [400, 700] }).status,
    'HOLD',
  );
  assert.equal(
    validateSubtitleSpec({ ...SUBTITLE_SPEC, fontWeightRange: '500-600' }).status,
    'HOLD',
  );
  const { fontWeightRange, ...noRange } = SUBTITLE_SPEC;
  assert.equal(validateSubtitleSpec(noRange).status, 'HOLD');
  assert.equal(validateSubtitleSpec({ ...SUBTITLE_SPEC, extra: 1 }).status, 'HOLD');
  assert.equal(validateSubtitleSpec({ ...SUBTITLE_SPEC }).status, 'PASS');
  // Sibling paths reject self-authority too.
  assert.equal(validateDurationClaim(father.id, {
    source: 'ffprobe-measured',
    containerDurationSec: father.measured.containerDurationSec,
    verified: true,
  }).status, 'HOLD');
  assert.equal(
    validateMasterObservation(father.id, observationOf(father, { verified: false })).status,
    'HOLD',
  );
});

check('924: future / self-verified / unbound host evidence HOLD; bound evidence stays unconfirmed', () => {
  const complete = {
    masterId: father.id,
    hostId: 'host-1',
    player: 'browser',
    buildId: 'build-2026.12.28',
    hostReceiptId: 'host-receipt-9',
    playedAt: '2026-12-01T00:00:00Z',
    completedPlayback: true,
    sha256: father.measured.sha256,
    observedDurationSec: father.measured.containerDurationSec,
  };
  const future = evaluateHostEvidence({ ...complete, playedAt: '2099-01-01T00:00:00Z', verified: true });
  assert.equal(future.status, 'HOLD');
  assert.ok(future.reasons.includes('PLAYED_AT_IN_FUTURE'));
  assert.ok(future.reasons.includes('FORGED_OR_UNSUBSTANTIATED_AUTHORITY_CLAIM'));
  assert.equal(future.verified, false);
  // Self-verified alone, otherwise complete and past: still rejected.
  assert.equal(evaluateHostEvidence({ ...complete, verified: true }).status, 'HOLD');
  assert.equal(evaluateHostEvidence({ ...complete, applied: false }).status, 'HOLD');
  // Missing build / host-receipt binding holds.
  const { buildId, ...noBuild } = complete;
  const noBuildResult = evaluateHostEvidence(noBuild);
  assert.equal(noBuildResult.status, 'HOLD');
  const { hostReceiptId, ...noReceipt } = complete;
  assert.equal(evaluateHostEvidence(noReceipt).status, 'HOLD');
  assert.equal(evaluateHostEvidence({ ...complete, extra: 1 }).status, 'HOLD');
  // Fully bound evidence: recorded, but flags stay false and real-file /
  // real-playback verification is explicitly separate.
  const recorded = evaluateHostEvidence(complete);
  assert.equal(recorded.status, 'EVIDENCE_RECORDED_UNCONFIRMED');
  assert.equal(recorded.applied, false);
  assert.equal(recorded.verified, false);
  assert.equal(recorded.releaseReady, false);
  assert.ok(recorded.reasons.includes('REAL_FILE_MEASUREMENT_AND_REAL_PLAYBACK_VERIFIED_SEPARATELY'));
});

console.log(`\nPASS ${passed}/${passed} video_master_manifest_v1`);
