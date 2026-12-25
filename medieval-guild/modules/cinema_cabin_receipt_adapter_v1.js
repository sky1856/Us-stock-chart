// cinema_cabin_receipt_adapter_v1 — #776 실제 결과 → #780 오두막 receipt 단일 변환
// 닷 교차 QA 8071393818: #776 gameCompletion:true 결과와 hostReceipt를
// #780 validateCabinCinemaReceipt에 그대로 넣으면 필드/자산 ID 불일치로
// 탈락했다. 변환은 이 어댑터 하나로만 하며, 실제 #776 결과에서만 생성한다.
// gameCompletion:false·skip·실패·preview·미확인은 통과시키지 않는다.
// 구조 변환일 뿐 실제 재생 증명이 아니므로 verified/applied=false.
export const MODULE_ID = 'cinema_cabin_receipt_adapter_v1';
export const VERSION = '1.0.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: VERSION, kind: 'pure',
  deps: Object.freeze(['cinema_host_adapter_v1@1.1.0', 'ai_cabin_opening_sequence_v1@1.2.0']),
});
const TEMPLATE_ID = 'father_flashback';
const CABIN_ASSET_ID = 'father-flashback.mp4'; // #780 정본 파일명
const HOST_HOOK = 'act1_cottage_chest_flashback';
const DURATION_MS = 20020;

function deepFreeze(v) {
  if (v === null || typeof v !== 'object' || Object.isFrozen(v)) return v;
  Object.freeze(v);
  for (const k of Object.keys(v)) deepFreeze(v[k]);
  return v;
}
function fail(reason) {
  return deepFreeze({ ok: false, moduleId: MODULE_ID, version: VERSION, reason, verified: false, applied: false });
}
// own data descriptor만 한 번 스냅샷 (getter/Proxy fail-closed)
function snap(obj, keys) {
  try {
    if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return null;
    const proto = Object.getPrototypeOf(obj);
    if (proto !== Object.prototype && proto !== null) return null;
    const descs = Object.getOwnPropertyDescriptors(obj);
    const out = {};
    for (const k of keys) {
      const d = descs[k];
      if (!d || !('value' in d) || d.enumerable !== true) return null;
      out[k] = d.value;
    }
    return out;
  } catch { return null; }
}

export function adaptCinemaHostResultToCabinReceipt(result) {
  const r = snap(result, ['ok', 'outcome', 'attemptId', 'templateId', 'assetId',
    'mode', 'previewOnly', 'gameCompletion', 'seenPersisted', 'hostReceipt',
    'timingEvidence', 'assetBinding', 'playbackConfirmed', 'cleanupOk',
    'cleanupErrors', 'startPositionMs', 'lastPositionMs', 'playedSpanMs',
    'completionEvidence']);
  if (!r) return fail('INVALID_RESULT');
  if (r.ok !== true || r.outcome !== 'finished' || r.gameCompletion !== true) return fail('NOT_GAME_COMPLETION');
  if (r.mode !== 'game' || r.previewOnly !== false) return fail('PREVIEW_ONLY');
  if (r.templateId !== TEMPLATE_ID) return fail('TEMPLATE_MISMATCH');
  if (r.cleanupOk !== true || !Array.isArray(r.cleanupErrors) || r.cleanupErrors.length !== 0) return fail('CLEANUP_FAILED');
  if (r.seenPersisted !== true || r.playbackConfirmed !== true) return fail('NOT_CONFIRMED');
  if (r.completionEvidence !== 'played-segment') return fail('RESTORE_SEGMENT_NOT_CABIN');
  const b = snap(r.assetBinding, ['templateId', 'assetId', 'attemptId', 'durationSec', 'fileName']);
  if (!b || b.templateId !== TEMPLATE_ID || b.assetId !== r.assetId
    || b.attemptId !== r.attemptId || b.durationSec !== 20.02) return fail('BINDING_MISMATCH');
  const h = snap(r.hostReceipt, ['attemptId', 'templateId', 'assetId', 'seenPersisted', 'receiptId']);
  if (!h || h.attemptId !== r.attemptId || h.templateId !== TEMPLATE_ID
    || h.assetId !== r.assetId || h.seenPersisted !== true
    || typeof h.receiptId !== 'string' || !h.receiptId) return fail('HOST_RECEIPT_MISMATCH');
  const t = snap(r.timingEvidence, ['coveredSpanMs', 'requiredSpanMs', 'activeWallMs', 'seekDetected']);
  if (!t || t.seekDetected !== false || t.coveredSpanMs < t.requiredSpanMs) return fail('TIMING_INSUFFICIENT');
  for (const k of ['startPositionMs', 'lastPositionMs', 'playedSpanMs']) {
    if (!Number.isSafeInteger(r[k]) || r[k] < 0) return fail('POSITION_INVALID');
  }
  if (r.startPositionMs > 250 || r.lastPositionMs < DURATION_MS - 750
    || r.playedSpanMs !== r.lastPositionMs - r.startPositionMs) return fail('SPAN_INVALID');
  const receipt = deepFreeze({
    kind: 'cinema-playback', templateId: TEMPLATE_ID, assetId: CABIN_ASSET_ID,
    hostHook: HOST_HOOK, event: 'ended', from: 'playing', to: 'ended',
    attemptId: r.attemptId,
    attemptLedger: [deepFreeze({
      attemptId: r.attemptId, triggerCount: 1, settleCount: 1, finalState: 'disposed',
      seenPersisted: true, inputRestored: true, cleanupDone: true,
    })],
    triggerCount: 1, settleCount: 1, seenPersisted: true,
    inputRestored: true, cleanupDone: true,
    ended: true, durationSec: 20.02, currentTimeSec: r.lastPositionMs / 1000,
    playbackConfirmed: true, startPositionMs: r.startPositionMs,
    lastPositionMs: r.lastPositionMs, playedSpanMs: r.playedSpanMs,
  });
  return deepFreeze({ ok: true, moduleId: MODULE_ID, version: VERSION, receipt, verified: false, applied: false });
}
