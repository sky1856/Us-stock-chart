// cinema_cabin_receipt_adapter_v1 v1.2.1 — #776 실제 결과 → #780 오두막 receipt
// 닷 8080695972: timing {1,1,1}·자칭 sha256/1x1 치수·같은 attempt에 receiptId만
// 다른 이중 소비·AV1 MP4/WebM assetId 충돌을 차단한다.
// - requiredSpanMs는 호스트 정본(durationMs-750-startPositionMs)과 정확히
//   같아야 하고 covered/activeWall 최소치를 강제한다 (자기주장 required 금지).
// - 승인 master/tier tuple(assetId+container 키, 치수·bytes 예산 포함)과
//   정확 대조하고, 해시·바이트·치수·실제 타이밍·account/save/attempt는
//   host authority 조회 포트(lookup/consume)의 발급 레코드와 전부 일치해야
//   한다. 자칭 해시만으로는 통과하지 않는다.
// - 소비 unique 키는 receiptId가 아니라 accountId+saveId+attemptId다.
// 구조/모의 검증일 뿐 실제 재생 증명 아님: verified/applied=false.
// 참조 소비 ledger(createCabinReceiptLedgerReference)는 메모리 전용이다.
// 프로세스 재시작·객체 재생성 시 소비 상태가 사라지며 영속 원장이 아니다.
// 이 모듈의 consumeCabinReceipt와 cabin 저장은 한 트랜잭션이 아니다.
// 두 작업의 원자적 커밋/롤백 결합은 제공하지도, 증명하지도 않는다.
// 실제 호스트 영속 원장(unique 제약·원자 소비)과 실기기 재생은 미검증이다.
// 실원장 연결 전 PASS 범위는 모듈 QA로 제한된다. 영속 소비, cabin 저장
// 원자성, 호스트 통합, 실기기 재생의 통과를 뜻하지 않는다.
export const MODULE_ID = 'cinema_cabin_receipt_adapter_v1';
export const VERSION = '1.2.1';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: VERSION, kind: 'pure',
  deps: Object.freeze(['cinema_host_adapter_v1@1.1.0', 'ai_cabin_opening_sequence_v1@1.2.0']),
});
// 호스트 권위 원장 계약. lookup/consume은 아래 전 필드를 담은 발급 레코드와
// 정확히 일치할 때만 성공해야 하며, consume은 accountId+saveId+attemptId
// unique 키로 원자적으로 1회만 성공해야 한다 (receiptId를 바꿔도 재소비 불가).
export const CABIN_RECEIPT_LEDGER_CONTRACT = Object.freeze({
  contractId: 'cabin-receipt-host-authority-v2',
  uniqueKeyFields: Object.freeze(['accountId', 'saveId', 'attemptId']),
  boundFields: Object.freeze([
    'receiptId', 'attemptId', 'templateId', 'assetId', 'accountId', 'saveId',
    'tier', 'codec', 'container', 'fileName', 'bytes', 'sha256', 'width',
    'height', 'durationSec', 'aspect', 'manifestVersion', 'coveredSpanMs',
    'requiredSpanMs', 'activeWallMs', 'seekDetected', 'startPositionMs',
    'lastPositionMs', 'playedSpanMs',
  ]),
  requiredSpan: 'durationMs(20020) - 750 - startPositionMs (host canonical)',
  port: 'ports {accountId, saveId, receiptLedger:{lookupHostReceipt(q), '
    + 'consumeCabinReceipt(q)}} synchronous; q carries every boundField',
  persistence: 'host durable store with unique(accountId,saveId,attemptId) '
    + 'required; in-memory reference below is contract-test only',
  referenceLedger: Object.freeze({
    storage: 'memory-only',
    durable: false,
    scope: 'contract-test reference only; consumption state is lost on '
      + 'process restart or ledger recreation',
  }),
  transactionBoundary: Object.freeze({
    cabinSaveAtomicWithConsume: false,
    scope: 'consumeCabinReceipt and cabin save are not one transaction in '
      + 'this module; no atomic commit/rollback coupling is provided or proven',
  }),
  passScope: Object.freeze({
    beforeRealHostLedger: 'module-qa-only',
    excludes: Object.freeze([
      'durable consumption',
      'cabin-save atomicity',
      'host integration',
      'real-device playback',
    ]),
  }),
  verified: false,
  applied: false,
  releaseReady: false,
});
const TEMPLATE_ID = 'father_flashback';
const CABIN_ASSET_ID = 'father-flashback.mp4';
const HOST_HOOK = 'act1_cottage_chest_flashback';
const DURATION_MS = 20020;
const DURATION_SEC = 20.02;
// #759 lookupCanonicalMasterAsset 정본: tier×codec/container exact tuple만.
// assetId는 codec까지만 담으므로(AV1 MP4/WebM 동일) 키에 container를 포함한다.
const TIERS = Object.freeze({
  mobile: Object.freeze({ width: 1280, height: 548, maxBitrateMbps: 2.5 }),
  standard: Object.freeze({ width: 1680, height: 720, maxBitrateMbps: 4 }),
  master: Object.freeze({ width: 2560, height: 1098, maxBitrateMbps: 8 }),
});
const CANONICAL = new Map();
for (const [tier, spec] of Object.entries(TIERS)) {
  for (const [codec, container] of [['h264', 'mp4'], ['vp9', 'webm'], ['av1', 'mp4'], ['av1', 'webm']]) {
    const assetId = `${TEMPLATE_ID}_${tier}_${codec}`;
    CANONICAL.set(`${assetId}|${container}`, Object.freeze({
      assetId, tier, codec, container,
      fileName: `muse-father-flashback-${tier}-21x9.${container}`,
      width: spec.width, height: spec.height,
      // 호스트 자산 바인딩과 같은 tier 비트레이트 예산(길이×상한×1.25).
      maxBytes: Math.floor(DURATION_SEC * spec.maxBitrateMbps * 1e6 / 8 * 1.25),
    }));
  }
}
const AUTHORITY_FIELDS = CABIN_RECEIPT_LEDGER_CONTRACT.boundFields;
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
const attemptKeyOf = (r) => `${r.accountId}|${r.saveId}|${r.attemptId}`;
const sameAuthority = (a, b) => AUTHORITY_FIELDS.every((k) => a[k] === b[k]);

// 계약 테스트용 참조 소비 원장. 메모리 전용이라 영속성 없음 — 실제 호스트는
// 같은 lookup/consume 의미를 영속 저장소(unique 제약)로 구현해야 한다.
// 이 참조 원장의 소비와 cabin 저장은 한 트랜잭션이 아니며, 이 구현을
// 통과해도 실원장 연결 전에는 모듈 QA 범위만 통과한 것이다.
// 발급 레코드는 boundFields 전부를 담아야 하며, 하나라도 빠지거나 다르면
// 조회/소비 모두 실패한다. 소비 unique는 account+save+attempt 단위다.
export function createCabinReceiptLedgerReference(issuedReceipts = []) {
  const issued = new Map();
  const consumedReceipts = new Set();
  const consumedAttempts = new Set();
  if (Array.isArray(issuedReceipts)) {
    for (const r of issuedReceipts) {
      const s = snap(r, AUTHORITY_FIELDS);
      if (s && typeof s.receiptId === 'string' && !issued.has(s.receiptId)) {
        issued.set(s.receiptId, s);
      }
    }
  }
  const match = (q) => {
    const s = snap(q, AUTHORITY_FIELDS);
    if (!s) return null;
    const rec = issued.get(s.receiptId);
    return rec && sameAuthority(rec, s) ? rec : null;
  };
  return Object.freeze({
    lookupHostReceipt(q) {
      const rec = match(q);
      if (!rec) return deepFreeze({ ok: false, reason: 'RECEIPT_NOT_ISSUED' });
      return deepFreeze({
        ok: true, ...rec,
        consumed: consumedReceipts.has(rec.receiptId) || consumedAttempts.has(attemptKeyOf(rec)),
      });
    },
    consumeCabinReceipt(q) {
      const rec = match(q);
      if (!rec) return deepFreeze({ ok: false, reason: 'RECEIPT_NOT_ISSUED' });
      const key = attemptKeyOf(rec);
      if (consumedReceipts.has(rec.receiptId) || consumedAttempts.has(key)) {
        return deepFreeze({ ok: false, reason: 'RECEIPT_ALREADY_CONSUMED' });
      }
      consumedReceipts.add(rec.receiptId);
      consumedAttempts.add(key);
      return deepFreeze({
        ok: true, consumed: true, receiptId: rec.receiptId,
        attemptId: rec.attemptId, accountId: rec.accountId, saveId: rec.saveId,
      });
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
  // 승인 canonical tuple만: assetId+container 키로 AV1 MP4/WebM을 분리하고
  // tier 치수·bytes 예산까지 정확 대조한다 (1x1·자칭 해시 거부).
  const b = snap(r.assetBinding, ['templateId', 'assetId', 'tier', 'codec', 'container',
    'fileName', 'bytes', 'sha256', 'durationSec', 'aspect', 'width', 'height',
    'manifestVersion', 'attemptId', 'hashAuthority', 'hashVerifiedAgainstBytes']);
  if (!b) return fail('BINDING_MISMATCH');
  const canon = CANONICAL.get(`${r.assetId}|${b.container}`);
  if (!canon) return fail('ASSET_NOT_APPROVED');
  if (b.templateId !== TEMPLATE_ID || b.assetId !== r.assetId
    || b.tier !== canon.tier || b.codec !== canon.codec || b.container !== canon.container
    || b.fileName !== canon.fileName || b.attemptId !== r.attemptId
    || b.durationSec !== DURATION_SEC || b.aspect !== '21:9' || b.manifestVersion !== '1.0.0'
    || b.width !== canon.width || b.height !== canon.height
    || !Number.isSafeInteger(b.bytes) || b.bytes <= 0 || b.bytes > canon.maxBytes
    || typeof b.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(b.sha256)
    || b.hashAuthority !== 'host-file-bytes' || b.hashVerifiedAgainstBytes !== true) {
    return fail('BINDING_MISMATCH');
  }
  const h = snap(r.hostReceipt, ['attemptId', 'templateId', 'assetId', 'seenPersisted', 'receiptId']);
  if (!h || h.attemptId !== r.attemptId || h.templateId !== TEMPLATE_ID
    || h.assetId !== r.assetId || h.seenPersisted !== true
    || typeof h.receiptId !== 'string' || !ID_RE.test(h.receiptId)) return fail('HOST_RECEIPT_MISMATCH');
  // 위치 먼저: 호스트 정본 requiredSpan = durationMs-750-startPositionMs.
  for (const k of ['startPositionMs', 'lastPositionMs', 'playedSpanMs']) {
    if (!Number.isSafeInteger(r[k]) || r[k] < 0) return fail('POSITION_INVALID');
  }
  if (r.startPositionMs > 250 || r.lastPositionMs < DURATION_MS - 750
    || r.lastPositionMs > DURATION_MS + 1000
    || r.playedSpanMs !== r.lastPositionMs - r.startPositionMs) return fail('SPAN_INVALID');
  const canonicalRequiredSpanMs = DURATION_MS - 750 - r.startPositionMs;
  const segmentSpanMs = DURATION_MS - r.startPositionMs;
  // timing 유한·범위 + 정본 대조: {covered:1,required:1,activeWall:1} 같은
  // 자기주장 축소 required는 정본과 달라 거부되고, 최소 span/activeWall
  // (호스트 계약: activeWall >= segmentSpan*0.8)도 강제한다.
  const t = snap(r.timingEvidence, ['coveredSpanMs', 'requiredSpanMs', 'activeWallMs', 'seekDetected']);
  if (!t || t.seekDetected !== false) return fail('TIMING_INSUFFICIENT');
  for (const k of ['coveredSpanMs', 'requiredSpanMs', 'activeWallMs']) {
    if (!Number.isSafeInteger(t[k]) || t[k] <= 0 || t[k] > DURATION_MS * 2) return fail('TIMING_INVALID');
  }
  if (t.requiredSpanMs !== canonicalRequiredSpanMs
    || t.coveredSpanMs < canonicalRequiredSpanMs
    || t.coveredSpanMs > r.playedSpanMs + 750
    || t.activeWallMs < Math.ceil(segmentSpanMs * 0.8)) return fail('TIMING_INSUFFICIENT');
  // host authority 조회 + 소비: 해시·바이트·치수·타이밍·저장 ID까지 발급
  // 레코드와 전부 일치해야 하며, 소비는 account+save+attempt unique다.
  const p = snap(ports, ['accountId', 'saveId', 'receiptLedger']);
  if (!p || typeof p.accountId !== 'string' || !ID_RE.test(p.accountId)
    || typeof p.saveId !== 'string' || !ID_RE.test(p.saveId)) return fail('HOST_LEDGER_REQUIRED');
  const authority = {
    receiptId: h.receiptId, attemptId: r.attemptId, templateId: TEMPLATE_ID,
    assetId: r.assetId, accountId: p.accountId, saveId: p.saveId,
    tier: b.tier, codec: b.codec, container: b.container, fileName: b.fileName,
    bytes: b.bytes, sha256: b.sha256, width: b.width, height: b.height,
    durationSec: b.durationSec, aspect: b.aspect, manifestVersion: b.manifestVersion,
    coveredSpanMs: t.coveredSpanMs, requiredSpanMs: t.requiredSpanMs,
    activeWallMs: t.activeWallMs, seekDetected: t.seekDetected,
    startPositionMs: r.startPositionMs, lastPositionMs: r.lastPositionMs,
    playedSpanMs: r.playedSpanMs,
  };
  const looked = callPort(p.receiptLedger, 'lookupHostReceipt', authority);
  const ls = snap(looked, ['ok', 'consumed', ...AUTHORITY_FIELDS]);
  if (!ls || ls.ok !== true || ls.consumed !== false || !sameAuthority(ls, authority)) {
    return fail('HOST_RECEIPT_NOT_ISSUED');
  }
  const consumedRes = callPort(p.receiptLedger, 'consumeCabinReceipt', authority);
  const cs = snap(consumedRes, ['ok', 'consumed', 'receiptId', 'attemptId', 'accountId', 'saveId']);
  if (!cs || cs.ok !== true || cs.consumed !== true || cs.receiptId !== h.receiptId
    || cs.attemptId !== r.attemptId || cs.accountId !== p.accountId
    || cs.saveId !== p.saveId) return fail('RECEIPT_CONSUME_FAILED');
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
    ended: true, durationSec: DURATION_SEC, currentTimeSec: r.lastPositionMs / 1000,
    playbackConfirmed: true, startPositionMs: r.startPositionMs,
    lastPositionMs: r.lastPositionMs, playedSpanMs: r.playedSpanMs,
  });
  return deepFreeze({ ok: true, moduleId: MODULE_ID, version: VERSION, receipt, verified: false, applied: false });
}
