import assert from 'node:assert/strict';
import { adaptCinemaHostResultToCabinReceipt } from '../modules/cinema_cabin_receipt_adapter_v1.js';
let pass = 0;
function t(name, fn) { fn(); pass += 1; console.log(`ok - ${name}`); }
const result = () => ({
  ok: true, outcome: 'finished', attemptId: 'attempt-cross-1',
  templateId: 'father_flashback', assetId: 'father_flashback_mobile_h264',
  mode: 'game', previewOnly: false, gameCompletion: true, seenPersisted: true,
  hostReceipt: { attemptId: 'attempt-cross-1', templateId: 'father_flashback', assetId: 'father_flashback_mobile_h264', seenPersisted: true, receiptId: 'receipt-attempt-cross-1' },
  timingEvidence: { coveredSpanMs: 20020, requiredSpanMs: 19270, activeWallMs: 20020, seekDetected: false },
  assetBinding: { templateId: 'father_flashback', assetId: 'father_flashback_mobile_h264', attemptId: 'attempt-cross-1', durationSec: 20.02, fileName: 'muse-father-flashback-mobile-21x9.mp4' },
  playbackConfirmed: true, cleanupOk: true, cleanupErrors: [],
  startPositionMs: 0, lastPositionMs: 20020, playedSpanMs: 20020,
  completionEvidence: 'played-segment',
});
t('actual-shaped game completion adapts to cabin receipt exact keys', () => {
  const a = adaptCinemaHostResultToCabinReceipt(result());
  assert.equal(a.ok, true);
  assert.equal(a.receipt.assetId, 'father-flashback.mp4');
  assert.deepEqual(Object.keys(a.receipt).sort(), ['assetId','attemptId','attemptLedger','cleanupDone','currentTimeSec','durationSec','ended','event','from','hostHook','inputRestored','kind','lastPositionMs','playedSpanMs','playbackConfirmed','seenPersisted','settleCount','startPositionMs','templateId','to','triggerCount'].sort());
  assert.equal(a.verified, false);
});
t('gameCompletion false / skip / preview / cleanup / fake binding rejected', () => {
  for (const mut of [{ gameCompletion: false }, { outcome: 'skipped' }, { mode: 'preview', previewOnly: true },
    { cleanupOk: false, cleanupErrors: ['x'] }, { completionEvidence: 'restore-receipt+played-segment' }]) {
    assert.equal(adaptCinemaHostResultToCabinReceipt({ ...result(), ...mut }).ok, false);
  }
  const fake = result(); fake.assetBinding = { ...fake.assetBinding, assetId: 'father_flashback_fake' };
  assert.equal(adaptCinemaHostResultToCabinReceipt(fake).ok, false);
});
t('getter/proxy fail closed', () => {
  const r = result(); Object.defineProperty(r, 'ok', { enumerable: true, get() { throw new Error('x'); } });
  assert.equal(adaptCinemaHostResultToCabinReceipt(r).ok, false);
  assert.equal(adaptCinemaHostResultToCabinReceipt(new Proxy({}, { getPrototypeOf() { throw new Error('x'); } })).ok, false);
});
console.log(`pass ${pass}/3`);
