// cinema_cabin_receipt_adapter_v1 v1.1.0 — #776 실제 결과 → #780 오두막 receipt
// 닷 8072253654: timing NaN/activeWallMs=0, 미등록 assetId/fileName=fake.mp4가
// 통과하던 경로 차단. 승인 canonical tuple + host 발급 receipt 조회 +
// 소비 원장(같은 attempt/account 재사용 금지) 없이는 변환하지 않는다.
// 구조/모의 검증일 뿐 실제 재생 증명 아님: verified/applied=false.
export const MODULE_ID = 'cinema_cabin_receipt_adapter_v1';
export const VERSION = '1.1.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: VERSION, kind: 'pure',
  deps: Object.freeze(['cinema_host_adapter_v1@1.1.0', 'ai_cabin_opening_sequence_v1@1.2.0']),
});
const TEMPLATE_ID = 'father_flashback';
const CABIN_ASSET_ID = 'father-flashback.mp4';
const HOST_HOOK = 'act1_cottage_chest_flashback';
const DURATION_MS = 20020;
// #759 lookupCanonicalMasterAsset 정본: tier×codec/container exact tuple만.
const CANONICAL = new Map();
for (const tier of ['mobile', 'standard', 'master']) {
  for (const [codec, container] of [['h264','mp4'],['vp9','webm'],['av1','mp4'],['av1','webm']]) {
    const assetId = `${TEMPLATE_ID}_${tier}_${codec}`;
    CANONICAL.set(assetId, Object.freeze({
      tier, codec, container,
      fileName: `muse-father-flashback-${tier}-21x9.${container}`,
    }));
  }
}
function deepFreeze(v) {
  if (v === null || typeof v !== 'object' || Object.isFrozen(v)) return v;
  Object.freeze(v);
  for (const k of Object.keys(v)) deepFreeze(v[k]);
  return v;
}
function fail(reason) {
  return deepFreeze({ ok: false, moduleId: MODULE_ID, version: VERSION, reason, verified: false, applied: false });
}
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
// 호스트 포트 호출: 메서드 1회 읽기, then getter 예외 포함 전부 fail-closed.
function callPort(port, method, arg) {
  try {
    if (!port || (typeof port !== 'object' && typeof port !== 'function')) return null;
    const fn = port[method];
    if (typeof fn !== 'function') return null;
    const out = fn.call(port, deepFreeze({ ...arg }));
    if (out !== null && (typeof out === 'object' || typeof out === 'function')) {
      const thenDesc = Object.getOwnPropertyDescriptor(out, 'then');
      if (thenDesc && !('value' in thenDesc)) return null;
      if (typeof out.then === 'function') return null; // 비동기 = 원자성 불명
    }
    return out;
  } catch { return null; }
}
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:\-]{0,127}$/;

// 계약 테스트용 참조 소비 원장. 메모리에만 있어 영속성 없음 — 실제 호스트는
// 같은 lookup/consume 의미를 영속 저장소(unique 제약)로 구현해야 한다.
export function createCabinReceiptLedgerReference(issuedReceipts = []) {
  const issued = new Map();
  const consumed = new Set();
  for (const r of issuedReceipts) {
    const s = snap(r, ['receiptId', 'attemptId', 'templateId', 'assetId', 'accountId']);
    if (s) issued.set(s.receiptId, s);
  }
  return Object.freeze({
    lookupHostReceipt(q) {
      const s = snap(q, ['receiptId', 'attemptId', 'templateId', 'assetId', 'accountId']);
      if (!s) return deepFreeze({ ok: false, reason: 'INVALID_QUERY' });
      const rec = issued.get(s.receiptId);
      if (!rec || rec.attemptId !== s.attemptId || rec.templateId !== s.templateId
        || rec.assetId !== s.assetId || rec.accountId !== s.accountId) {
        return deepFreeze({ ok: false, reason: 'RECEIPT_NOT_ISSUED' });
      }
      return deepFreeze({ ok: true, ...rec, consumed: consumed.has(s.receiptId) });
    },
    consumeCabinReceipt(q) {
      const s = snap(q, ['receiptId', 'attemptId', 'accountId']);
      if (!s) return deepFreeze({ ok: false, reason: 'INVALID_QUERY' });
      const rec = issued.get(s.receiptId);
      if (!rec || rec.attemptId !== s.attemptId || rec.accountId !== s.accountId) {
        return deepFreeze({ ok: false, reason: 'RECEIPT_NOT_ISSUED' });
      }
      const key = `${s.accountId}|${s.attemptId}|${s.receiptId}`;
      if (consumed.has(s.receiptId) || consumed.has(key)) {
        return deepFreeze({ ok: false, reason: 'RECEIPT_ALREADY_CONSUMED' });
      }
      consumed.add(s.receiptId); consumed.add(key);
      return deepFreeze({ ok: true, consumed: true, receiptId: s.receiptId, attemptId: s.attemptId, accountId: s.accountId });
    },
  });
}

export function adaptCinemaHostResultToCabinReceipt(result, ports = undefined) {
  const r = snap(result, ['ok', 'outcome', 'attemptId', 'templateId', 'assetId',
    'mode', 'previewOnly', 'gameCompletion', 'seenPersisted', 'hostReceipt',
    'timingEvidence', 'assetBinding', 'playbackConfirmed', 'cleanupOk',
    'cleanupErrors', 'startPositionMs', 'lastPositionMs', 'playedSpanMs',
    'completionEvidence']);
  if (!r) return fail('INVALID_RESULT');
  if (r.ok !== true || r.outcome !== 'finished' || r.gameCompletion !== true) return fail('NOT_GAME_COMPLETION');
  if (r.mode !== 'game' || r.previewOnly !== false) return fail('PREVIEW_ONLY');
  if (r.templateId !== TEMPLATE_ID) return fail('TEMPLATE_MISMATCH');
  if (typeof r.attemptId !== 'string' || !ID_RE.test(r.attemptId)) return fail('ATTEMPT_INVALID');
  if (r.cleanupOk !== true || !Array.isArray(r.cleanupErrors) || r.cleanupErrors.length !== 0) return fail('CLEANUP_FAILED');
  if (r.seenPersisted !== true || r.playbackConfirmed !== true) return fail('NOT_CONFIRMED');
  if (r.completionEvidence !== 'played-segment') return fail('RESTORE_SEGMENT_NOT_CABIN');
  // 승인 canonical asset만: 미등록 ID·fake fileName 거부.
  const canon = CANONICAL.get(r.assetId);
  if (!canon) return fail('ASSET_NOT_APPROVED');
  const b = snap(r.assetBinding, ['templateId', 'assetId', 'tier', 'codec', 'container',
    'fileName', 'bytes', 'sha256', 'durationSec', 'aspect', 'width', 'height',
    'manifestVersion', 'attemptId', 'hashAuthority', 'hashVerifiedAgainstBytes']);
  if (!b || b.templateId !== TEMPLATE_ID || b.assetId !== r.assetId
    || b.tier !== canon.tier || b.codec !== canon.codec || b.container !== canon.container
    || b.fileName !== canon.fileName || b.attemptId !== r.attemptId
    || b.durationSec !== 20.02 || b.aspect !== '21:9' || b.manifestVersion !== '1.0.0'
    || !Number.isSafeInteger(b.bytes) || b.bytes <= 0 || b.bytes > 64 * 1024 * 1024
    || typeof b.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(b.sha256)
    || b.hashAuthority !== 'host-file-bytes' || b.hashVerifiedAgainstBytes !== true) {
    return fail('BINDING_MISMATCH');
  }
  const h = snap(r.hostReceipt, ['attemptId', 'templateId', 'assetId', 'seenPersisted', 'receiptId']);
  if (!h || h.attemptId !== r.attemptId || h.templateId !== TEMPLATE_ID
    || h.assetId !== r.assetId || h.seenPersisted !== true
    || typeof h.receiptId !== 'string' || !ID_RE.test(h.receiptId)) return fail('HOST_RECEIPT_MISMATCH');
  // timing 유한·범위: NaN/Infinity/문자열/activeWallMs=0 전부 거부.
  const t = snap(r.timingEvidence, ['coveredSpanMs', 'requiredSpanMs', 'activeWallMs', 'seekDetected']);
  if (!t || t.seekDetected !== false) return fail('TIMING_INSUFFICIENT');
  for (const k of ['coveredSpanMs', 'requiredSpanMs', 'activeWallMs']) {
    if (!Number.isSafeInteger(t[k]) || t[k] <= 0 || t[k] > DURATION_MS * 2) return fail('TIMING_INVALID');
  }
  if (t.requiredSpanMs > DURATION_MS || t.coveredSpanMs < t.requiredSpanMs
    || t.activeWallMs < Math.floor(t.requiredSpanMs * 0.8)) return fail('TIMING_INSUFFICIENT');
  for (const k of ['startPositionMs', 'lastPositionMs', 'playedSpanMs']) {
    if (!Number.isSafeInteger(r[k]) || r[k] < 0) return fail('POSITION_INVALID');
  }
  if (r.startPositionMs > 250 || r.lastPositionMs < DURATION_MS - 750
    || r.playedSpanMs !== r.lastPositionMs - r.startPositionMs
    || t.coveredSpanMs > r.playedSpanMs + 750) return fail('SPAN_INVALID');
  // host 발급 receipt 조회 + 소비 원장: 자기주장 receipt 재사용 금지.
  const p = snap(ports, ['accountId', 'receiptLedger']);
  if (!p || typeof p.accountId !== 'string' || !ID_RE.test(p.accountId)) return fail('HOST_LEDGER_REQUIRED');
  const looked = callPort(p.receiptLedger, 'lookupHostReceipt', {
    receiptId: h.receiptId, attemptId: r.attemptId, templateId: TEMPLATE_ID,
    assetId: r.assetId, accountId: p.accountId,
  });
  const ls = snap(looked, ['ok', 'receiptId', 'attemptId', 'templateId', 'assetId', 'accountId', 'consumed']);
  if (!ls || ls.ok !== true || ls.receiptId !== h.receiptId || ls.attemptId !== r.attemptId
    || ls.templateId !== TEMPLATE_ID || ls.assetId !== r.assetId
    || ls.accountId !== p.accountId || ls.consumed !== false) return fail('HOST_RECEIPT_NOT_ISSUED');
  const consumedRes = callPort(p.receiptLedger, 'consumeCabinReceipt', {
    receiptId: h.receiptId, attemptId: r.attemptId, accountId: p.accountId,
  });
  const cs = snap(consumedRes, ['ok', 'consumed', 'receiptId', 'attemptId', 'accountId']);
  if (!cs || cs.ok !== true || cs.consumed !== true || cs.receiptId !== h.receiptId
    || cs.attemptId !== r.attemptId || cs.accountId !== p.accountId) return fail('RECEIPT_CONSUME_FAILED');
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
