import assert from 'node:assert/strict';
import {
  VERSION, CABIN_RECEIPT_LEDGER_CONTRACT,
  adaptCinemaHostResultToCabinReceipt, createCabinReceiptLedgerReference,
} from '../modules/cinema_cabin_receipt_adapter_v1.js';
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
// 호스트 권위 발급 레코드: 결과의 해시·바이트·치수·타이밍·저장 ID 전부 바인딩.
const issuedFor = (r, over = {}) => ({
  receiptId: r.hostReceipt.receiptId, attemptId: r.attemptId,
  templateId: r.templateId, assetId: r.assetId,
  accountId: 'acct-1', saveId: 'save-1',
  tier: r.assetBinding.tier, codec: r.assetBinding.codec,
  container: r.assetBinding.container, fileName: r.assetBinding.fileName,
  bytes: r.assetBinding.bytes, sha256: r.assetBinding.sha256,
  width: r.assetBinding.width, height: r.assetBinding.height,
  durationSec: r.assetBinding.durationSec, aspect: r.assetBinding.aspect,
  manifestVersion: r.assetBinding.manifestVersion,
  coveredSpanMs: r.timingEvidence.coveredSpanMs,
  requiredSpanMs: r.timingEvidence.requiredSpanMs,
  activeWallMs: r.timingEvidence.activeWallMs,
  seekDetected: r.timingEvidence.seekDetected,
  startPositionMs: r.startPositionMs, lastPositionMs: r.lastPositionMs,
  playedSpanMs: r.playedSpanMs, ...over,
});
const portsFor = (r, over) => ({
  accountId: 'acct-1', saveId: 'save-1',
  receiptLedger: createCabinReceiptLedgerReference([issuedFor(r, over)]),
});
const ports = () => portsFor(result());

t('v1.2.1 contract: memory-only reference, non-atomic cabin save, module-QA-only pass scope', () => {
  assert.equal(VERSION, '1.2.1');
  assert.deepEqual([...CABIN_RECEIPT_LEDGER_CONTRACT.uniqueKeyFields],
    ['accountId', 'saveId', 'attemptId']);
  for (const f of ['sha256', 'bytes', 'width', 'height', 'coveredSpanMs', 'saveId']) {
    assert.ok(CABIN_RECEIPT_LEDGER_CONTRACT.boundFields.includes(f), f);
  }
  assert.equal(CABIN_RECEIPT_LEDGER_CONTRACT.referenceLedger.storage, 'memory-only');
  assert.equal(CABIN_RECEIPT_LEDGER_CONTRACT.referenceLedger.durable, false);
  assert.match(CABIN_RECEIPT_LEDGER_CONTRACT.referenceLedger.scope, /contract-test reference only/);
  assert.equal(
    CABIN_RECEIPT_LEDGER_CONTRACT.transactionBoundary.cabinSaveAtomicWithConsume,
    false,
  );
  assert.match(
    CABIN_RECEIPT_LEDGER_CONTRACT.transactionBoundary.scope,
    /not one transaction/,
  );
  assert.equal(
    CABIN_RECEIPT_LEDGER_CONTRACT.passScope.beforeRealHostLedger,
    'module-qa-only',
  );
  assert.deepEqual([...CABIN_RECEIPT_LEDGER_CONTRACT.passScope.excludes], [
    'durable consumption',
    'cabin-save atomicity',
    'host integration',
    'real-device playback',
  ]);
  assert.equal(CABIN_RECEIPT_LEDGER_CONTRACT.verified, false);
  assert.equal(CABIN_RECEIPT_LEDGER_CONTRACT.applied, false);
  assert.equal(CABIN_RECEIPT_LEDGER_CONTRACT.releaseReady, false);
});
t('normal 20.02s adapts; same receipt reuse / other account / other save rejected', () => {
  const p = ports();
  const a = adaptCinemaHostResultToCabinReceipt(result(), p);
  assert.equal(a.ok, true); assert.equal(a.receipt.assetId, 'father-flashback.mp4');
  assert.equal(a.receipt.durationSec, 20.02); assert.equal(a.verified, false);
  assert.equal(adaptCinemaHostResultToCabinReceipt(result(), p).ok, false);
  assert.equal(adaptCinemaHostResultToCabinReceipt(result(), { ...ports(), accountId: 'acct-2' }).ok, false);
  assert.equal(adaptCinemaHostResultToCabinReceipt(result(), { ...ports(), saveId: 'save-2' }).ok, false);
  const noSave = ports(); delete noSave.saveId;
  assert.equal(adaptCinemaHostResultToCabinReceipt(result(), noSave).ok, false);
});
t('DOT 8080695972: timing {1,1,1} / shrunk required / short covered·activeWall rejected', () => {
  for (const timingEvidence of [
    { coveredSpanMs: 1, requiredSpanMs: 1, activeWallMs: 1, seekDetected: false },
    { coveredSpanMs: 20020, requiredSpanMs: 1000, activeWallMs: 20020, seekDetected: false },
    { coveredSpanMs: 19269, requiredSpanMs: 19270, activeWallMs: 20020, seekDetected: false },
    { coveredSpanMs: 20020, requiredSpanMs: 19270, activeWallMs: 16015, seekDetected: false },
    { coveredSpanMs: NaN, requiredSpanMs: NaN, activeWallMs: 0, seekDetected: false },
    { coveredSpanMs: 20020, requiredSpanMs: 19270, activeWallMs: 0, seekDetected: false },
  ]) {
    const r = { ...result(), timingEvidence };
    // 발급 레코드가 그 타이밍을 그대로 담아도 정본 required/최소치에서 탈락.
    assert.equal(adaptCinemaHostResultToCabinReceipt(r, portsFor(r)).ok, false, JSON.stringify(timingEvidence));
  }
  // start=250이면 정본 required=19020; 19270 주장은 불일치로 거부.
  const shifted = { ...result(), startPositionMs: 250, playedSpanMs: 19770 };
  assert.equal(adaptCinemaHostResultToCabinReceipt(shifted, portsFor(shifted)).ok, false);
  const shiftedOk = {
    ...shifted,
    timingEvidence: { coveredSpanMs: 19770, requiredSpanMs: 19020, activeWallMs: 19770, seekDetected: false },
  };
  assert.equal(adaptCinemaHostResultToCabinReceipt(shiftedOk, portsFor(shiftedOk)).ok, true);
});
t('DOT 8080695972: self-claimed sha256/bytes/dims/timing not in authority record rejected', () => {
  const base = result();
  const mutations = [
    (r) => { r.assetBinding = { ...r.assetBinding, sha256: 'b'.repeat(64) }; },
    (r) => { r.assetBinding = { ...r.assetBinding, width: 1, height: 1 }; },
    (r) => { r.assetBinding = { ...r.assetBinding, bytes: 1 }; },
    (r) => { r.assetBinding = { ...r.assetBinding, bytes: 99999999 }; },
    (r) => { r.timingEvidence = { ...r.timingEvidence, activeWallMs: 17000 }; },
    (r) => { r.assetBinding = { ...r.assetBinding, fileName: 'fake.mp4' }; },
  ];
  for (const mut of mutations) {
    const r = result(); mut(r);
    // 원장은 정식 발급값(a*64·1280x548·2500000·20020)만 안다.
    assert.equal(adaptCinemaHostResultToCabinReceipt(r, portsFor(base)).ok, false);
  }
  // 1x1은 발급 레코드가 담아도 canonical tier 치수와 달라 거부.
  const tiny = result(); tiny.assetBinding = { ...tiny.assetBinding, width: 1, height: 1 };
  assert.equal(adaptCinemaHostResultToCabinReceipt(tiny, portsFor(tiny)).ok, false);
  // 발급 레코드에 바인딩 필드가 빠지면(구형 5필드) 조회 실패.
  const legacy = {
    accountId: 'acct-1', saveId: 'save-1',
    receiptLedger: createCabinReceiptLedgerReference([
      { receiptId: 'receipt-attempt-cross-1', attemptId: 'attempt-cross-1', templateId: 'father_flashback', assetId: 'father_flashback_mobile_h264', accountId: 'acct-1' },
    ]),
  };
  assert.equal(adaptCinemaHostResultToCabinReceipt(result(), legacy).ok, false);
});
t('DOT 8080695972: two receiptIds, same account+save+attempt -> only first consumes', () => {
  const r1 = result();
  const r2 = result();
  r2.hostReceipt = { ...r2.hostReceipt, receiptId: 'receipt-second' };
  const ledger = createCabinReceiptLedgerReference([issuedFor(r1), issuedFor(r2)]);
  const p = { accountId: 'acct-1', saveId: 'save-1', receiptLedger: ledger };
  assert.equal(adaptCinemaHostResultToCabinReceipt(r1, p).ok, true);
  assert.equal(adaptCinemaHostResultToCabinReceipt(r2, p).ok, false);
  assert.equal(adaptCinemaHostResultToCabinReceipt(r1, p).ok, false);
});
t('DOT 8080695972: AV1 MP4 and WebM both adapt; crossed tuple rejected', () => {
  for (const container of ['mp4', 'webm']) {
    const r = result();
    r.assetId = 'father_flashback_mobile_av1';
    r.hostReceipt = { ...r.hostReceipt, assetId: r.assetId };
    r.assetBinding = {
      ...r.assetBinding, assetId: r.assetId, codec: 'av1', container,
      fileName: `muse-father-flashback-mobile-21x9.${container}`,
    };
    assert.equal(adaptCinemaHostResultToCabinReceipt(r, portsFor(r)).ok, true, container);
    const crossed = result();
    crossed.assetId = r.assetId;
    crossed.hostReceipt = { ...crossed.hostReceipt, assetId: r.assetId };
    crossed.assetBinding = {
      ...r.assetBinding,
      fileName: `muse-father-flashback-mobile-21x9.${container === 'mp4' ? 'webm' : 'mp4'}`,
    };
    assert.equal(adaptCinemaHostResultToCabinReceipt(crossed, portsFor(crossed)).ok, false);
  }
  const vp9mp4 = result();
  vp9mp4.assetId = 'father_flashback_mobile_vp9';
  vp9mp4.hostReceipt = { ...vp9mp4.hostReceipt, assetId: vp9mp4.assetId };
  vp9mp4.assetBinding = { ...vp9mp4.assetBinding, assetId: vp9mp4.assetId, codec: 'vp9', container: 'mp4' };
  assert.equal(adaptCinemaHostResultToCabinReceipt(vp9mp4, portsFor(vp9mp4)).ok, false);
});
t('no host ledger / unissued / gameCompletion:false / skip / preview rejected', () => {
  assert.equal(adaptCinemaHostResultToCabinReceipt(result()).ok, false);
  assert.equal(adaptCinemaHostResultToCabinReceipt(result(), {
    accountId: 'acct-1', saveId: 'save-1',
    receiptLedger: createCabinReceiptLedgerReference([]),
  }).ok, false);
  for (const mut of [{ gameCompletion: false }, { outcome: 'skipped' }, { mode: 'preview', previewOnly: true }]) {
    assert.equal(adaptCinemaHostResultToCabinReceipt({ ...result(), ...mut }, ports()).ok, false);
  }
  const fake = result();
  fake.assetId = 'unregistered_id';
  fake.assetBinding = { ...fake.assetBinding, assetId: 'unregistered_id', fileName: 'fake.mp4' };
  fake.hostReceipt = { ...fake.hostReceipt, assetId: 'unregistered_id' };
  assert.equal(adaptCinemaHostResultToCabinReceipt(fake, portsFor(fake)).ok, false);
});
t('getter/proxy/then-getter fail closed', () => {
  const r = result(); Object.defineProperty(r, 'ok', { enumerable: true, get() { throw new Error('x'); } });
  assert.equal(adaptCinemaHostResultToCabinReceipt(r, ports()).ok, false);
  const evil = { accountId: 'acct-1', saveId: 'save-1', receiptLedger: { lookupHostReceipt() { const o = {}; Object.defineProperty(o, 'then', { get() { throw new Error('x'); } }); return o; }, consumeCabinReceipt() { return { ok: true }; } } };
  assert.equal(adaptCinemaHostResultToCabinReceipt(result(), evil).ok, false);
});
console.log(`pass ${pass}/8`);
