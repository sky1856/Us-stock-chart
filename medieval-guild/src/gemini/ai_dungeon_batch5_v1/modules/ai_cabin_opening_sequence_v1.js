// ai_cabin_opening_sequence_v1 v1.2.0 — 오두막 오프닝 5단계 순수 상태기 (본편 미배선)
// v1.2.0 (닷 HOLD 8070749446): 시네마 receipt를 #759/#776 canonical 규칙으로
//   자체 검증한다 — attempt 원장 단위 trigger/settle 1:1(합계=원장 합, 임의
//   카운트 금지), 승인 마스터 duration(20.02s ±50ms)만 인정(1ms 종료 금지),
//   ended는 실제 진행 구간(start<=250ms, playedSpan=last-start, 끝 근처 도달,
//   playbackConfirmed)이 있어야 하며, receipt attemptId가 원장에 바인딩돼야
//   한다. 구조 검증일 뿐 서명이 아니므로 verified/applied=false 유지.
// v1.1.0 (닷 검수 반영):
//  1) stepIndex/heirloomGranted 등 플래그만 조작한 state로는 완료 불가 —
//     단계·플래그·receipt가 정확히 1:1로 맞는 state만 인정한다.
//  2) 시네마는 `next`로 넘길 수 없다. 실제 영상 종료/skip receipt가 필요하다.
//     receipt 형태는 다크뮤즈 영상엔진(#759 재생 FSM: playing->ended,
//     loading|playing|paused->skipped, holdToSkipMs>=600, marksSeenOnSkip /
//     #776 호스트 배선 증빙: triggerCount>=1, settleCount===1,
//     seenPersisted·inputRestored·cleanupDone===true)을 따른다.
//  3) 상자 수령 -> 설명(tooltip) -> 마을 이탈이 각각 별도 receipt로,
//     seq 1(시네마) -> 2(수령) -> 3(설명) -> 4(이탈) 순서로만 진행된다.
//  4) state/input/receipt는 own data descriptor를 한 번만 스냅샷해 그 값만
//     쓴다. get trap·getter는 호출하지 않으며, 재읽기로 값이 바뀌는 Proxy
//     TOCTOU가 성립하지 않는다. 스냅샷이 서로 모순이면 fail-closed.
// 주의: receipt는 구조·순서 검증일 뿐 위조 불가능한 서명이 아니다.
//       실제 영상 재생·저장·정리는 호스트 책임이며 이 모듈은 검증하지 못한다.
export const MODULE_ID = 'ai_cabin_opening_sequence_v1';
export const VERSION = '1.2.0';

export const OPENING_STEPS = Object.freeze([
  'bed_wakeup_closeup',
  'look_at_chest',
  'chest_closeup_cinema',
  'open_chest_heirloom',
  'exit_to_village',
]);

export const CINEMA_ASSET_ID = 'father-flashback.mp4';
export const CINEMA_TEMPLATE_ID = 'father_flashback';
export const CINEMA_HOST_HOOK = 'act1_cottage_chest_flashback';
export const HEIRLOOM_LEVEL = 1;
export const MIN_HOLD_TO_SKIP_MS = 600;
// #759 APPROVED_MASTERS father_flashback 승인 마스터 실측 길이와 #776 자산
// 바인딩 허용폭(±50ms). 계획 템플릿 길이(20s)나 임의 길이는 정본이 아니다.
export const CINEMA_APPROVED_DURATION_SEC = 20.02;
export const CINEMA_DURATION_TOLERANCE_MS = 50;
export const CINEMA_RECEIPT_CONTRACT = Object.freeze({
  contractId: 'cabin-cinema-receipt-canonical-v1',
  canonicalSources: Object.freeze(['#759 validateHostWiringEvidence', '#776 cinema host adapter']),
  attemptBinding: 'receipt.attemptId must appear exactly once in attemptLedger',
  triggerSettle: 'each attempt triggerCount===1 && settleCount===1; totals equal ledger sums',
  approvedDurationSec: CINEMA_APPROVED_DURATION_SEC,
  durationToleranceMs: CINEMA_DURATION_TOLERANCE_MS,
  endedProgress: 'playbackConfirmed, startPositionMs<=250 (no restore receipt path), '
    + 'playedSpanMs===lastPositionMs-startPositionMs reaching duration-750ms',
  verified: false,
  applied: false,
});

const STATE_KEYS = new Set([
  'stepIndex', 'step', 'cinemaAssetId', 'cinemaSkipped',
  'heirloomGranted', 'heirloomTooltipShown', 'completed', 'receipts',
]);
const RECEIPTS_KEYS = new Set(['cinema', 'heirloomClaim', 'heirloomTooltip', 'cabinExit']);
const INPUT_KEYS = new Set(['action', 'receipt']);
const CINEMA_BASE_KEYS = [
  'kind', 'templateId', 'assetId', 'hostHook', 'event', 'from', 'to',
  'attemptId', 'attemptLedger',
  'triggerCount', 'settleCount', 'seenPersisted', 'inputRestored', 'cleanupDone',
];
const ATTEMPT_LEDGER_ENTRY_KEYS = [
  'attemptId', 'triggerCount', 'settleCount', 'finalState',
  'seenPersisted', 'inputRestored', 'cleanupDone',
];
const ATTEMPT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{7,127}$/;
const ACTIONS = new Set([
  'next', 'cinema_ended', 'skip_cinema',
  'claim_heirloom', 'show_heirloom_tooltip', 'exit_to_village',
]);

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) deepFreeze(value[key]);
  return value;
}

function fail(reason) {
  return deepFreeze({
    ok: false, moduleId: MODULE_ID, version: VERSION, reason,
    verified: false, applied: false,
  });
}

// own data descriptor만 한 번 읽어 null-proto 복사본을 만든다.
// getter/setter·상속 속성·symbol/extra 키·배열·비plain 객체·던지는 Proxy는 null.
function snapshotExact(obj, allowedKeys, requiredKeys) {
  try {
    if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return null;
    const proto = Object.getPrototypeOf(obj);
    if (proto !== Object.prototype && proto !== null) return null;
    const descriptors = Object.getOwnPropertyDescriptors(obj);
    const keys = Reflect.ownKeys(descriptors);
    if (keys.length > allowedKeys.size) return null;
    const out = Object.create(null);
    for (const key of keys) {
      if (typeof key !== 'string' || !allowedKeys.has(key)) return null;
      const desc = descriptors[key];
      if (!desc || typeof desc !== 'object' || !('value' in desc)) return null;
      if (desc.enumerable !== true) return null;
      out[key] = desc.value;
    }
    for (const key of requiredKeys) {
      if (!Object.hasOwn(out, key)) return null;
    }
    return out;
  } catch {
    return null;
  }
}

function isFiniteIn(value, min, max) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

// --- receipt 검증: 입력 receipt(seq 없음)와 저장된 receipt(seq 포함) 공용 ---
// 통과하면 정규화된 plain 복사본을, 아니면 null을 반환한다. 원본은 보관하지 않는다.

// #759 snapshotAttemptLedger와 동일 규칙: descriptor만 읽고, 각 attempt는
// trigger/settle 1:1 + disposed + 정리 완료, attemptId 중복 금지.
function snapshotAttemptLedger(ledger) {
  try {
    if (!Array.isArray(ledger)) return null;
    const descriptors = Object.getOwnPropertyDescriptors(ledger);
    const lengthDesc = descriptors.length;
    if (!lengthDesc || !('value' in lengthDesc)
      || !Number.isSafeInteger(lengthDesc.value)
      || lengthDesc.value < 1 || lengthDesc.value > 16) return null;
    const length = lengthDesc.value;
    const keys = Reflect.ownKeys(descriptors);
    if (keys.length !== length + 1) return null;
    for (const key of keys) {
      if (key !== 'length'
        && !(typeof key === 'string' && /^(0|[1-9]\d*)$/.test(key) && Number(key) < length)) {
        return null;
      }
    }
    const allowed = new Set(ATTEMPT_LEDGER_ENTRY_KEYS);
    const out = [];
    const ids = new Set();
    for (let i = 0; i < length; i += 1) {
      const desc = descriptors[String(i)];
      if (!desc || !('value' in desc) || desc.enumerable !== true) return null;
      const entry = snapshotExact(desc.value, allowed, ATTEMPT_LEDGER_ENTRY_KEYS);
      if (!entry) return null;
      if (typeof entry.attemptId !== 'string' || !ATTEMPT_ID_RE.test(entry.attemptId)) return null;
      if (ids.has(entry.attemptId)) return null;
      ids.add(entry.attemptId);
      if (entry.triggerCount !== 1 || entry.settleCount !== 1) return null;
      if (entry.finalState !== 'disposed') return null;
      if (entry.seenPersisted !== true || entry.inputRestored !== true
        || entry.cleanupDone !== true) return null;
      const copy = {};
      for (const key of ATTEMPT_LEDGER_ENTRY_KEYS) copy[key] = entry[key];
      out.push(copy);
    }
    return out;
  } catch {
    return null;
  }
}

function validateCinemaReceipt(raw, seq) {
  const ended = raw !== null && typeof raw === 'object' && !Array.isArray(raw)
    ? (() => { try { const d = Object.getOwnPropertyDescriptor(raw, 'event'); return d && 'value' in d ? d.value : undefined; } catch { return undefined; } })()
    : undefined;
  if (ended !== 'ended' && ended !== 'skip') return null;
  const extra = ended === 'ended'
    ? ['ended', 'durationSec', 'currentTimeSec', 'playbackConfirmed',
      'startPositionMs', 'lastPositionMs', 'playedSpanMs']
    : ['holdToSkipMs', 'marksSeenOnSkip'];
  const keys = [...CINEMA_BASE_KEYS, ...extra, ...(seq === null ? [] : ['seq'])];
  const r = snapshotExact(raw, new Set(keys), keys);
  if (!r) return null;
  // 사전 조회한 event와 스냅샷 event가 다르면(Proxy 변조) 거부 — 스냅샷이 정본.
  if (r.event !== ended) return null;
  if (seq !== null && r.seq !== seq) return null;
  if (r.kind !== 'cinema-playback') return null;
  if (r.templateId !== CINEMA_TEMPLATE_ID) return null;
  if (r.assetId !== CINEMA_ASSET_ID) return null;
  if (r.hostHook !== CINEMA_HOST_HOOK) return null;
  if (r.seenPersisted !== true || r.inputRestored !== true || r.cleanupDone !== true) return null;
  // attempt 바인딩 + trigger/settle 1:1 (#759): 합계만으로는 통과할 수 없고
  // triggerCount=999/settleCount=1 같은 임의 카운트는 원장과 어긋나 탈락한다.
  if (typeof r.attemptId !== 'string' || !ATTEMPT_ID_RE.test(r.attemptId)) return null;
  const attemptLedger = snapshotAttemptLedger(r.attemptLedger);
  if (!attemptLedger) return null;
  if (!attemptLedger.some((entry) => entry.attemptId === r.attemptId)) return null;
  if (r.triggerCount !== attemptLedger.length || r.settleCount !== attemptLedger.length) return null;
  if (ended === 'ended') {
    // #759 FSM: playing 에서만 ended 로 전이. 실제 종료 위치까지 재생됐어야 한다.
    if (r.from !== 'playing' || r.to !== 'ended' || r.ended !== true) return null;
    // 승인 duration만 인정 (#759 승인 마스터 20.02s, #776 바인딩 ±50ms):
    // durationSec=0.001 같은 1ms짜리 가짜 종료는 여기서 탈락한다.
    if (!isFiniteIn(r.durationSec, 0, 3600)) return null;
    const durationMs = Math.round(r.durationSec * 1000);
    if (Math.abs(durationMs - Math.round(CINEMA_APPROVED_DURATION_SEC * 1000))
      > CINEMA_DURATION_TOLERANCE_MS) return null;
    if (!isFiniteIn(r.currentTimeSec, 0, 3601)) return null;
    const currentMs = Math.round(r.currentTimeSec * 1000);
    if (currentMs < durationMs - 250 || currentMs > durationMs + 1000) return null;
    // 실제 진행 (#776): 이 세션에서 처음(<=250ms, restore receipt 경로 없음)
    // 부터 끝 근처까지 실제로 전진한 구간이 있어야 한다. currentTimeSec=0
    // 이거나 끝 근처에서 시작해 잠깐만 재생한 receipt는 탈락한다.
    if (r.playbackConfirmed !== true) return null;
    for (const key of ['startPositionMs', 'lastPositionMs', 'playedSpanMs']) {
      if (!Number.isSafeInteger(r[key]) || r[key] < 0 || r[key] > durationMs + 1000) return null;
    }
    if (r.startPositionMs > 250) return null;
    if (Math.abs(r.lastPositionMs - currentMs) > 250) return null;
    if (r.playedSpanMs !== r.lastPositionMs - r.startPositionMs) return null;
    if (r.lastPositionMs < durationMs - 750) return null;
    if (r.playedSpanMs < durationMs - 750 - r.startPositionMs) return null;
  } else {
    // #759 FSM/호스트 계약: loading|playing|paused 에서만 skip, 600ms 홀드, seen 표시.
    if (!['loading', 'playing', 'paused'].includes(r.from) || r.to !== 'skipped') return null;
    if (!isFiniteIn(r.holdToSkipMs, MIN_HOLD_TO_SKIP_MS, 60000)) return null;
    if (r.marksSeenOnSkip !== true) return null;
  }
  const out = {};
  for (const key of keys) out[key] = key === 'attemptLedger' ? attemptLedger : r[key];
  if (seq === null) out.seq = 1;
  // seq를 맨 뒤가 아닌 고정 위치로: 키 순서는 계약이 아니므로 그대로 둔다.
  return out;
}

// 호스트/타 모듈이 재사용하는 canonical receipt 검증 계약. 입력 receipt
// (seq 없음)만 받으며, 통과해도 구조 검증일 뿐 실제 재생 증명이 아니므로
// verified/applied=false를 유지한다.
export function validateCabinCinemaReceipt(receipt) {
  const normalized = validateCinemaReceipt(receipt, null);
  if (!normalized) return fail('INVALID_RECEIPT');
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    contractId: CINEMA_RECEIPT_CONTRACT.contractId,
    receipt: normalized,
    verified: false,
    applied: false,
  });
}

function validateSimpleReceipt(raw, seq, spec) {
  const keys = [...spec.keys, ...(seq === null ? [] : ['seq'])];
  const r = snapshotExact(raw, new Set(keys), keys);
  if (!r) return null;
  if (seq !== null && r.seq !== seq) return null;
  for (const [key, expected] of Object.entries(spec.values)) {
    if (r[key] !== expected) return null;
  }
  const out = {};
  for (const key of keys) out[key] = r[key];
  if (seq === null) out.seq = spec.seq;
  return out;
}

const CLAIM_SPEC = {
  seq: 2,
  keys: ['kind', 'heirloomLevel', 'chestOpened', 'granted', 'settleCount'],
  values: { kind: 'heirloom-claim', heirloomLevel: HEIRLOOM_LEVEL, chestOpened: true, granted: true, settleCount: 1 },
};
const TOOLTIP_SPEC = {
  seq: 3,
  keys: ['kind', 'heirloomLevel', 'tooltipShown', 'settleCount'],
  values: { kind: 'heirloom-tooltip', heirloomLevel: HEIRLOOM_LEVEL, tooltipShown: true, settleCount: 1 },
};
const EXIT_SPEC = {
  seq: 4,
  keys: ['kind', 'destination', 'exited', 'settleCount'],
  values: { kind: 'cabin-exit', destination: 'village', exited: true, settleCount: 1 },
};

// state 스냅샷 + 단계/플래그/receipt 1:1 정합성. 어긋나면 null (조작 state 차단).
function snapshotState(state) {
  const s = snapshotExact(state, STATE_KEYS, [...STATE_KEYS]);
  if (!s) return null;
  if (!Number.isSafeInteger(s.stepIndex) || s.stepIndex < 0 || s.stepIndex > 4) return null;
  if (s.step !== OPENING_STEPS[s.stepIndex]) return null;
  for (const key of ['cinemaSkipped', 'heirloomGranted', 'heirloomTooltipShown', 'completed']) {
    if (typeof s[key] !== 'boolean') return null;
  }
  const receiptsRaw = snapshotExact(s.receipts, RECEIPTS_KEYS, [...RECEIPTS_KEYS]);
  if (!receiptsRaw) return null;
  const receipts = { cinema: null, heirloomClaim: null, heirloomTooltip: null, cabinExit: null };
  if (receiptsRaw.cinema !== null) {
    receipts.cinema = validateCinemaReceipt(receiptsRaw.cinema, 1);
    if (!receipts.cinema) return null;
  }
  if (receiptsRaw.heirloomClaim !== null) {
    receipts.heirloomClaim = validateSimpleReceipt(receiptsRaw.heirloomClaim, 2, CLAIM_SPEC);
    if (!receipts.heirloomClaim) return null;
  }
  if (receiptsRaw.heirloomTooltip !== null) {
    receipts.heirloomTooltip = validateSimpleReceipt(receiptsRaw.heirloomTooltip, 3, TOOLTIP_SPEC);
    if (!receipts.heirloomTooltip) return null;
  }
  if (receiptsRaw.cabinExit !== null) {
    receipts.cabinExit = validateSimpleReceipt(receiptsRaw.cabinExit, 4, EXIT_SPEC);
    if (!receipts.cabinExit) return null;
  }

  const { stepIndex } = s;
  // 자산: 시네마 진입(step2) 전에는 null, 이후에는 고정 자산.
  if (stepIndex < 2 ? s.cinemaAssetId !== null : s.cinemaAssetId !== CINEMA_ASSET_ID) return null;
  // 순차성: 뒤 receipt가 있으면 앞 receipt가 반드시 있어야 한다.
  if (receipts.heirloomClaim && !receipts.cinema) return null;
  if (receipts.heirloomTooltip && !receipts.heirloomClaim) return null;
  if (receipts.cabinExit && !receipts.heirloomTooltip) return null;
  // 플래그 <-> receipt 1:1 (플래그만 켠 조작 state는 여기서 탈락).
  if (s.cinemaSkipped !== (receipts.cinema !== null && receipts.cinema.event === 'skip')) return null;
  if (s.heirloomGranted !== (receipts.heirloomClaim !== null)) return null;
  if (s.heirloomTooltipShown !== (receipts.heirloomTooltip !== null)) return null;
  if (s.completed !== (receipts.cabinExit !== null)) return null;
  // 단계 <-> receipt 진행도 1:1.
  if (stepIndex < 3 && receipts.cinema !== null) return null;
  if (stepIndex >= 3 && receipts.cinema === null) return null;
  if (stepIndex < 4 && receipts.cabinExit !== null) return null;
  if (stepIndex === 4 && receipts.cabinExit === null) return null;

  return {
    stepIndex,
    cinemaAssetId: s.cinemaAssetId,
    cinemaSkipped: s.cinemaSkipped,
    heirloomGranted: s.heirloomGranted,
    heirloomTooltipShown: s.heirloomTooltipShown,
    completed: s.completed,
    receipts,
  };
}

function buildState(fields) {
  return {
    stepIndex: fields.stepIndex,
    step: OPENING_STEPS[fields.stepIndex],
    cinemaAssetId: fields.cinemaAssetId,
    cinemaSkipped: fields.cinemaSkipped,
    heirloomGranted: fields.heirloomGranted,
    heirloomTooltipShown: fields.heirloomTooltipShown,
    completed: fields.completed,
    receipts: fields.receipts,
  };
}

export function createCabinOpeningState() {
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    verified: false,
    applied: false,
    state: buildState({
      stepIndex: 0,
      cinemaAssetId: null,
      cinemaSkipped: false,
      heirloomGranted: false,
      heirloomTooltipShown: false,
      completed: false,
      receipts: { cinema: null, heirloomClaim: null, heirloomTooltip: null, cabinExit: null },
    }),
  });
}

export function advanceCabinOpening(state, input) {
  const inp = snapshotExact(input, INPUT_KEYS, ['action']);
  if (!inp || typeof inp.action !== 'string' || !ACTIONS.has(inp.action)) {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
  const hasReceipt = Object.hasOwn(inp, 'receipt');
  const s = snapshotState(state);
  if (!s) return fail('INVALID_STATE');
  if (s.completed) return fail('SEQUENCE_ALREADY_COMPLETED');

  const events = [];
  const next = { ...s, receipts: { ...s.receipts } };

  if (inp.action === 'next') {
    if (hasReceipt) return fail('INVALID_RECEIPT');
    if (s.stepIndex === 0) {
      next.stepIndex = 1;
      events.push('STEP:look_at_chest');
    } else if (s.stepIndex === 1) {
      next.stepIndex = 2;
      next.cinemaAssetId = CINEMA_ASSET_ID;
      events.push('STEP:chest_closeup_cinema');
      events.push(`PLAY_CINEMA:${CINEMA_ASSET_ID}`);
    } else if (s.stepIndex === 2) {
      // 영상 종료/skip receipt 없이 시네마를 통과할 수 없다.
      return fail('CINEMA_RECEIPT_REQUIRED');
    } else {
      // step3: 이탈 receipt 없이 완료할 수 없다.
      return fail('EXIT_RECEIPT_REQUIRED');
    }
  } else if (inp.action === 'cinema_ended' || inp.action === 'skip_cinema') {
    if (s.stepIndex !== 2) return fail('NOT_IN_CINEMA');
    if (!hasReceipt) return fail('CINEMA_RECEIPT_REQUIRED');
    const receipt = validateCinemaReceipt(inp.receipt, null);
    const wantEvent = inp.action === 'cinema_ended' ? 'ended' : 'skip';
    if (!receipt || receipt.event !== wantEvent) return fail('INVALID_RECEIPT');
    next.receipts.cinema = receipt;
    next.cinemaSkipped = wantEvent === 'skip';
    next.stepIndex = 3;
    events.push(wantEvent === 'skip' ? 'CINEMA_SKIPPED' : 'CINEMA_COMPLETED');
    events.push('STEP:open_chest_heirloom');
  } else if (inp.action === 'claim_heirloom') {
    if (s.stepIndex !== 3) return fail('NOT_AT_CHEST_OPEN_STEP');
    if (s.heirloomGranted) return fail('HEIRLOOM_ALREADY_CLAIMED');
    if (!hasReceipt) return fail('INVALID_RECEIPT');
    const receipt = validateSimpleReceipt(inp.receipt, null, CLAIM_SPEC);
    if (!receipt) return fail('INVALID_RECEIPT');
    next.receipts.heirloomClaim = receipt;
    next.heirloomGranted = true;
    events.push('HEIRLOOM_LV1_GRANTED');
  } else if (inp.action === 'show_heirloom_tooltip') {
    if (s.stepIndex !== 3) return fail('NOT_AT_CHEST_OPEN_STEP');
    if (!s.heirloomGranted) return fail('HEIRLOOM_NOT_CLAIMED');
    if (s.heirloomTooltipShown) return fail('TOOLTIP_ALREADY_SHOWN');
    if (!hasReceipt) return fail('INVALID_RECEIPT');
    const receipt = validateSimpleReceipt(inp.receipt, null, TOOLTIP_SPEC);
    if (!receipt) return fail('INVALID_RECEIPT');
    next.receipts.heirloomTooltip = receipt;
    next.heirloomTooltipShown = true;
    events.push('HEIRLOOM_TOOLTIP_SHOWN');
  } else if (inp.action === 'exit_to_village') {
    if (s.stepIndex !== 3) return fail('NOT_AT_CHEST_OPEN_STEP');
    if (!s.heirloomGranted) return fail('HEIRLOOM_NOT_CLAIMED');
    if (!s.heirloomTooltipShown) return fail('HEIRLOOM_TOOLTIP_NOT_SHOWN');
    if (!hasReceipt) return fail('EXIT_RECEIPT_REQUIRED');
    const receipt = validateSimpleReceipt(inp.receipt, null, EXIT_SPEC);
    if (!receipt) return fail('INVALID_RECEIPT');
    next.receipts.cabinExit = receipt;
    next.stepIndex = 4;
    next.completed = true;
    events.push('STEP:exit_to_village');
    events.push('CABIN_OPENING_COMPLETE');
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    verified: false,
    applied: false,
    events,
    state: buildState(next),
  });
}
