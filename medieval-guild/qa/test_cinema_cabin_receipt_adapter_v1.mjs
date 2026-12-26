import assert from 'node:assert/strict';
import { adaptCinemaHostResultToCabinReceipt, createCabinReceiptLedgerReference } from '../modules/cinema_cabin_receipt_adapter_v1.js';
let pass = 0;
function t(name, fn) { fn(); pass += 1; console.log(`ok - ${name}`); }
const result = () => ({
  ok: true, outcome: 'finished', attemptId: 'attempt-cross-1',
  templateId: 'father_flashback', assetId: 'father_flashback_mobile_h264',
  mode: 'game', previewOnly: false, gameCompletion: true, seenPersisted: true,
  hostReceipt: { attemptId: 'attempt-cross-1', templateId: 'father_flashback', assetId: 'father_flashback_mobile_h264', seenPersisted: true, receiptId: 'receipt-attempt-cross-1' },
  timingEvidence: { coveredSpanMs: 20020, requiredSpanMs: 19270, activeWallMs: 20020, seekDetected: false },
  assetBinding: { templateId: 'father_flashback', assetId: 'father_flashback_mobile_h264', tier: 'mobile', codec: 'h264', container: 'mp4', fileName: 'muse-father-flashback-mobile-21x9.mp4', bytes: 2500000, sha256: 'a'.repeat(64), durationSec: 20.02, aspect: '21:9', width: 1280, height: 548, manifestVersion: '1.0.0', attemptId: 'attempt-cross-1', hashAuthority: 'host-file-bytes', hashVerifiedAgainstBytes: true },
  playbackConfirmed: true, cleanupOk: true, cleanupErrors: [],
  startPositionMs: 0, lastPositionMs: 20020, playedSpanMs: 20020,
  completionEvidence: 'played-segment',
});
const ports = () => ({ accountId: 'acct-1', receiptLedger: createCabinReceiptLedgerReference([
  { receiptId: 'receipt-attempt-cross-1', attemptId: 'attempt-cross-1', templateId: 'father_flashback', assetId: 'father_flashback_mobile_h264', accountId: 'acct-1' },
]) });
t('approved binding + host-issued receipt adapts, second consume rejected', () => {
  const p = ports();
  const a = adaptCinemaHostResultToCabinReceipt(result(), p);
  assert.equal(a.ok, true); assert.equal(a.receipt.assetId, 'father-flashback.mp4');
  assert.equal(adaptCinemaHostResultToCabinReceipt(result(), p).ok, false);
  assert.equal(adaptCinemaHostResultToCabinReceipt(result(), { ...ports(), accountId: 'acct-2' }).ok, false);
});
t('NaN timing / activeWallMs=0 / fake asset+fileName rejected (DOT 8072253654)', () => {
  for (const mut of [
    { timingEvidence: { coveredSpanMs: NaN, requiredSpanMs: NaN, activeWallMs: 0, seekDetected: false } },
    { timingEvidence: { coveredSpanMs: 20020, requiredSpanMs: 19270, activeWallMs: 0, seekDetected: false } },
    { assetId: 'father_flashback_fake' },
  ]) assert.equal(adaptCinemaHostResultToCabinReceipt({ ...result(), ...mut }, ports()).ok, false);
  const fake = result();
  fake.assetId = 'unregistered_id';
  fake.assetBinding = { ...fake.assetBinding, assetId: 'unregistered_id', fileName: 'fake.mp4' };
  fake.hostReceipt = { ...fake.hostReceipt, assetId: 'unregistered_id' };
  assert.equal(adaptCinemaHostResultToCabinReceipt(fake, ports()).ok, false);
  const fakeFile = result(); fakeFile.assetBinding = { ...fakeFile.assetBinding, fileName: 'fake.mp4' };
  assert.equal(adaptCinemaHostResultToCabinReceipt(fakeFile, ports()).ok, false);
});
t('no host ledger / unissued receipt / skip / preview rejected', () => {
  assert.equal(adaptCinemaHostResultToCabinReceipt(result()).ok, false);
  assert.equal(adaptCinemaHostResultToCabinReceipt(result(), { accountId: 'acct-1', receiptLedger: createCabinReceiptLedgerReference([]) }).ok, false);
  for (const mut of [{ gameCompletion: false }, { outcome: 'skipped' }, { mode: 'preview', previewOnly: true }]) {
    assert.equal(adaptCinemaHostResultToCabinReceipt({ ...result(), ...mut }, ports()).ok, false);
  }
});
t('getter/proxy/then-getter fail closed', () => {
  const r = result(); Object.defineProperty(r, 'ok', { enumerable: true, get() { throw new Error('x'); } });
  assert.equal(adaptCinemaHostResultToCabinReceipt(r, ports()).ok, false);
  const evil = { accountId: 'acct-1', receiptLedger: { lookupHostReceipt() { const o = {}; Object.defineProperty(o, 'then', { get() { throw new Error('x'); } }); return o; }, consumeCabinReceipt() { return { ok: true }; } } };
  assert.equal(adaptCinemaHostResultToCabinReceipt(result(), evil).ok, false);
});
console.log(`pass ${pass}/4`);
