// device_qa_autoplay_v1.mjs — 자동플레이 step 결과 + raw capture 병합 표시 DTO (v1.1)
// DOT 7998490291: buildId='v90'+buildExact:true 같은 버전 문자열 주장은 연결 근거가
// 아니다 — 양쪽 build가 실제 40 lowercase hex SHA이고 일치할 때만 linked-unverified.
// #644 autoplayReport의 summary/rawCaptureRef는 bounded 사본으로 보존한다.
// DOT 7997490773: MUSE 몫은 #638 단일 대시보드에 step 결과와 raw capture 합치기.
// CHOCO harness(실제 action/save 격리)와 ASTRA #643(실패/취소 증거 rehearsal)는
// 이 모듈이 구현하지 않는다 — 여기는 표시·병합 계약만이다.
// 원칙: 붙여넣은 JSON은 미검증이다. step pass 주장은 receipt 없으면 unknown 강등,
// 동일 run 연결은 ID 일관성일 뿐 진위 증명이 아니므로 최대 linked-unverified,
// attested/finalPass/mergeAllowed/authorized 항상 false, 전체 pass 표기 없음.
// DOT 7999904669 ②: top-level status/endReason/격리 복원 실패 등 terminal 음성
// 증거를 DTO에 보존하고, step이 전부 pass여도 실패를 unverified-preview로
// 숨기지 않는다. capture 성능 판정과 autoplay 전체 상태는 별도 라벨이다.
// DOT 8001030080: 실제 #644 수치 stage/stageId/stageLabel/구조화 scope와
// restorePending/restoreMessage/isolation.priorStateRestoreError를 제한
// 검증해 DTO(top-level+topLevel/terminal)에 보존한다. restorePending이면
// step 결과와 무관하게 failed 보수 분류다(저장 보호/재시도 안내 표시는
// 대시보드 몫, restoreGuidanceRequired로 신호만 준다).
import {
  assertBounded, assertTextDepth, boundedCopy, isExactBuildSha, MAX_JSON_CHARS,
  AUTOPLAY_STEP_OUTCOMES, MAX_AUTOPLAY_STEPS, normalizeAutoplayTerminalMeta,
} from './device_qa_report_v1.mjs';

export const MODULE_ID = 'device_qa_autoplay_v1';
export const MODULE_VERSION = '1.1.0';
export { isExactBuildSha };
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure',
  deps: Object.freeze(['device_qa_report_v1']),
});
export const AUTOPLAY_SCHEMA = 'darksalt.autoplay.report.v1';
export const MAX_STEPS = MAX_AUTOPLAY_STEPS;
export const STEP_OUTCOMES = AUTOPLAY_STEP_OUTCOMES;
export const STEP_LABEL = Object.freeze({
  pass: '미검증 step 완료 (통과·승인 아님)',
  fail: 'step 실패',
  unknown: 'unknown',
  timeout: 'timeout (blocked)',
  cancelled: 'cancelled',
  blocked: 'blocked',
});
export const AUTOPLAY_TERMINAL_FIELDS = Object.freeze([
  'status', 'endReason', 'cancelled', 'startFailure', 'isolationError',
  'isolationEndError', 'isolationRestoreOk', 'priorStateRestoreError',
  'stage', 'stageId', 'stageLabel', 'scope',
  'restorePending', 'restoreMessage', 'isolation',
]);
// autoplay 전체 상태(주장 기반 보수 분류). capture 성능 판정과 합산하지 않는다.
export const AUTOPLAY_STATUS_LABEL = Object.freeze({
  failed: 'autoplay 전체 상태: 실패 (미검증 주장 포함 · 통과 아님)',
  timeout: 'autoplay 전체 상태: timeout (blocked)',
  cancelled: 'autoplay 전체 상태: cancelled',
  blocked: 'autoplay 전체 상태: blocked (unknown/gap/모순 포함)',
  unknown: 'autoplay 전체 상태: unknown',
  'unverified-preview': 'autoplay 전체 상태: 미검증 완료 주장 (통과·승인 아님)',
  invalid: 'autoplay 전체 상태: 입력 오류',
});
export const CAPTURE_PERFORMANCE_LABEL =
  'capture 성능 판정: 별도 표시 (autoplay 전체 상태와 분리 · 합산 안 함)';
export const LINK_LABEL = Object.freeze({
  'linked-unverified': 'run/build ID만 일치 · 미검증 병합 (동일 run 증명 아님)',
  unlinked: '연결 ID 부족 · unknown (추정 병합 안 함)',
  'identity-mismatch': 'ID 불일치 · 병합 차단 (분리 표시)',
  'no-capture': 'raw capture 없음 · unknown',
  invalid: '입력 오류',
  absent: '자동플레이 입력 없음 · unknown',
});

const str = (x) => typeof x === 'string' && x.length > 0 && x.length <= 128;
const optStr = (x) => (str(x) ? x : null);
const ms = (x) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : null);
function own(o, k) {
  if (!o || typeof o !== 'object') throw Error('object');
  const d = Object.getOwnPropertyDescriptor(o, k);
  if (!d || !Object.hasOwn(d, 'value')) throw Error('field:' + k);
  return d.value;
}
function opt(o, k) {
  if (!o || typeof o !== 'object') return undefined;
  const d = Object.getOwnPropertyDescriptor(o, k);
  if (!d) return undefined;
  if (!Object.hasOwn(d, 'value')) throw Error('field:' + k);
  return d.value;
}
const freeze = (o) => Object.freeze(o);

// terminal 값 보존: 문자열은 자르고 객체는 bounded 사본, 그 외 원시값은 그대로.
function preserved(v) {
  if (v === undefined) return null;
  if (typeof v === 'string') return v.slice(0, 256);
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'object') return boundedCopy(v);
  return null;
}
const NEGATIVE_ABSENT = new Set(['', 'false', 'none', 'ok', 'null', 'no-error']);
function negativeValue(v) {
  if (v === true) return true;
  if (typeof v === 'string') return !NEGATIVE_ABSENT.has(v.trim().toLowerCase());
  if (typeof v === 'number') return v !== 0;
  return !!v && typeof v === 'object' && Object.keys(v).length > 0;
}
function statusKind(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  if (['fail', 'failed', 'failure', 'error'].includes(s)) return 'failed';
  if (['timeout', 'timed-out', 'timed_out'].includes(s)) return 'timeout';
  if (['cancelled', 'canceled', 'cancel'].includes(s)) return 'cancelled';
  if (s === 'blocked') return 'blocked';
  if (['unknown', 'running', 'pending', 'incomplete', 'in-progress',
    'not-started', 'started'].includes(s)) return 'unknown';
  if (['completed', 'complete', 'pass', 'passed', 'success', 'succeeded',
    'ok', 'done', 'reported-pass'].includes(s)) return 'completed';
  return null;
}
function endReasonKind(v) {
  if (typeof v !== 'string' || !v) return null;
  const s = v.trim().toLowerCase();
  if (/(fail|error)/.test(s)) return 'failed';
  if (/time-?out/.test(s)) return 'timeout';
  if (/cancel/.test(s)) return 'cancelled';
  if (/blocked/.test(s)) return 'blocked';
  if (s === 'ok' || /(complete|pass|success|done)/.test(s)) return 'completed';
  return 'unknown';
}
const SUMMARY_ALIASES = Object.freeze({
  steps: ['steps', 'total'], pass: ['pass', 'passed'], fail: ['fail', 'failed'],
  unknown: ['unknown'], timeout: ['timeout', 'timeouts', 'timedOut'],
  cancelled: ['cancelled', 'canceled'], blocked: ['blocked'],
});
// 원본 claim summary 전수 검증: 실제 #644 키(steps,pass,fail,unknown,timeout,
// cancelled)와 alias 모두 steps 주장 outcome과 대조한다. 모순이면 음성 카운터
// 주장(fail:1 등)을 실패 우선 근거로 함께 돌려준다.
function validateClaimedSummary(summaryRaw, rows) {
  const reasons = [];
  let negativeKind = null;
  if (!summaryRaw) return { mismatch: false, reasons, negativeKind };
  const actual = { steps: rows.length, pass: 0, fail: 0, unknown: 0,
    timeout: 0, cancelled: 0, blocked: 0 };
  for (const r of rows) actual[r.claimedOutcome]++;
  const rank = { failed: 5, timeout: 4, cancelled: 3, blocked: 2 };
  const kindOf = { fail: 'failed', timeout: 'timeout',
    cancelled: 'cancelled', blocked: 'blocked' };
  let outcomeSum = 0; let outcomeKeys = 0;
  for (const [key, aliases] of Object.entries(SUMMARY_ALIASES)) {
    let canonical = null;
    for (const alias of aliases) {
      const v = opt(summaryRaw, alias);
      if (v === undefined || v === null) continue;
      if (canonical === null) canonical = v;
      if (!Number.isSafeInteger(v) || v < 0 || v !== actual[key]) {
        reasons.push('summary-mismatch:' + alias);
      }
      const kind = kindOf[key];
      if (kind && typeof v === 'number' && v > 0
        && (!negativeKind || rank[kind] > rank[negativeKind])) negativeKind = kind;
    }
    if (key !== 'steps' && canonical !== null) { outcomeKeys++; outcomeSum += canonical; }
  }
  // outcome 카운터가 있으면 합이 steps와 맞아야 한다(blocked 카운터 누락 등 차단).
  if (outcomeKeys > 0 && outcomeSum !== rows.length) reasons.push('summary-mismatch:sum');
  return { mismatch: reasons.length > 0, reasons, negativeKind };
}
// 보수 분류: failed > timeout > cancelled > blocked > unknown > unverified.
// required unknown/blocked, gap/conflict, summary 모순, identity 불일치는
// 완료 주장보다 우선한다. unverified-preview는 terminal 완료 주장 + 전 required
// pass(receipt 강등 반영) + 음성 증거 없음일 때만이다.
function classifyAutoplay(top, rows, summary, summaryInfo, identityMismatch) {
  const reasons = [];
  const candidates = [];
  const add = (kind, reason) => { candidates.push(kind); reasons.push(reason); };
  const claimedKind = statusKind(top.status);
  if (top.status !== null && top.status !== undefined && claimedKind === null) {
    add('unknown', 'top-level-status-unrecognized');
  } else if (claimedKind && claimedKind !== 'completed') {
    add(claimedKind, 'top-level-status:' + claimedKind);
  } else if (!claimedKind) add('unknown', 'top-level-status-missing');
  const endKind = endReasonKind(top.endReason);
  if (endKind && endKind !== 'completed') add(endKind, 'end-reason:' + endKind);
  if (negativeValue(top.startFailure)) add('failed', 'start-failure');
  if (negativeValue(top.isolationError)) add('failed', 'isolation-error');
  if (negativeValue(top.isolationEndError)) add('failed', 'isolation-end-error');
  if (top.isolationRestoreOk === false) add('failed', 'isolation-restore-failed');
  if (negativeValue(top.priorStateRestoreError)) add('failed', 'prior-state-restore-error');
  // DOT 8001030080: 복원 대기/격리 쪽 복원 오류는 성공처럼 보이면 안 된다.
  if (top.restorePending === true) add('failed', 'restore-pending');
  const iso = top.isolation && typeof top.isolation === 'object' ? top.isolation : null;
  if (iso && iso.restorePending === true) add('failed', 'restore-pending');
  if (iso && negativeValue(iso.priorStateRestoreError)) {
    add('failed', 'prior-state-restore-error');
  }
  // stage/scope 맥락 모순은 완료 주장보다 우선해 blocked로 보류한다.
  const scopeObj = top.scope && typeof top.scope === 'object' ? top.scope : null;
  if (scopeObj && top.stage !== null && top.stage !== undefined
    && scopeObj.stage !== null && scopeObj.stage !== undefined
    && typeof top.stage === typeof scopeObj.stage
    && top.stage !== scopeObj.stage) add('blocked', 'stage-scope-mismatch');
  if (scopeObj && top.stageId && scopeObj.id && top.stageId !== scopeObj.id) {
    add('blocked', 'stage-scope-mismatch');
  }
  if (top.cancelled === true
    || (typeof top.cancelled === 'string' && negativeValue(top.cancelled))) {
    add('cancelled', 'top-level-cancelled');
  }
  if (summary.fail > 0) add('failed', 'step-failed');
  if (summary.timeout > 0) add('timeout', 'step-timeout');
  if (summary.cancelled > 0) add('cancelled', 'step-cancelled');
  if (summary.blocked > 0) add('blocked', 'step-blocked');
  if (rows.some((r) => r.required && r.outcome === 'unknown')) {
    add('unknown', 'required-step-unknown');
  }
  if (summary.gaps > 0) add('blocked', 'step-index-gap');
  if (summary.conflicts > 0) add('blocked', 'step-conflict');
  if (rows.length === 0) add('unknown', 'no-steps');
  if (summaryInfo.mismatch) {
    add('blocked', 'claimed-summary-mismatch');
    if (summaryInfo.negativeKind) add(summaryInfo.negativeKind, 'claimed-summary-negative');
  }
  if (identityMismatch) add('blocked', 'identity-mismatch');
  const order = ['failed', 'timeout', 'cancelled', 'blocked', 'unknown'];
  const status = order.find((k) => candidates.includes(k)) || 'unverified-preview';
  return { status, reasons };
}
const emptyTopLevel = () => freeze(Object.fromEntries(
  AUTOPLAY_TERMINAL_FIELDS.map((k) => [k, null])));

const base = (link, reasons) => {
  const status = link === 'invalid' ? 'invalid' : 'unknown';
  const topLevel = emptyTopLevel();
  return {
    schema: 'device-qa-autoplay-display/v1', module: MODULE_ID, version: MODULE_VERSION,
    link, linkLabel: LINK_LABEL[link] || link,
    // status/autoplayStatus/overallStatus: autoplay 전체 보수 분류.
    // claimedStatus/topLevel: 원본 top-level 주장 보존(표시용, 판정 승격 아님).
    status, autoplayStatus: status, overallStatus: status,
    autoplayStatusLabel: AUTOPLAY_STATUS_LABEL[status],
    capturePerformanceStatus: 'not-evaluated-in-autoplay-dto',
    capturePerformanceLabel: CAPTURE_PERFORMANCE_LABEL,
    claimedStatus: null, endReason: null, cancelled: null, startFailure: null,
    isolationError: null, isolationEndError: null, isolationRestoreOk: null,
    priorStateRestoreError: null, stage: null, stageId: null, stageLabel: null,
    scope: null, restorePending: null, restoreMessage: null, isolation: null,
    isolationPriorStateRestoreError: null, restoreGuidanceRequired: false,
    topLevel, terminal: topLevel,
    summaryMismatch: false, identityMismatch: false,
    attested: false, finalPass: false, mergeAllowed: false, authorized: false,
    preview: true, identity: null, captureIdentity: null,
    claimedSummary: null, rawCaptureRef: null, embedded: false,
    rows: freeze([]),
    summary: freeze({ steps: 0, pass: 0, fail: 0, unknown: 0, timeout: 0,
      cancelled: 0, blocked: 0, conflicts: 0, gaps: 0, late: 0 }),
    reasons: freeze(reasons),
  };
};

/** 자동플레이 보고서 정규화. 실패 시 link:'invalid' DTO (throw 없음). */
export function normalizeAutoplay(raw) {
  try {
    assertBounded(raw);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('report');
    if (own(raw, 'schema') !== AUTOPLAY_SCHEMA) throw Error('schema');
    for (const k of ['attested', 'finalPass', 'mergeAllowed', 'authorized']) {
      if (opt(raw, k) !== undefined && opt(raw, k) !== false) throw Error('claim:' + k);
    }
    const rawCaptureRefRaw = opt(raw, 'rawCaptureRef');
    if (!(rawCaptureRefRaw === undefined || rawCaptureRefRaw === null
      || typeof rawCaptureRefRaw === 'string'
      || (typeof rawCaptureRefRaw === 'object' && !Array.isArray(rawCaptureRefRaw)))) {
      throw Error('rawCaptureRef');
    }
    const summaryRaw = opt(raw, 'summary');
    if (!(summaryRaw === undefined || summaryRaw === null
      || (typeof summaryRaw === 'object' && !Array.isArray(summaryRaw)))) throw Error('summary');
    // identity는 top-level 우선, 없으면 rawCaptureRef 객체의 주장값을 쓴다(둘 다 미검증).
    const ref = rawCaptureRefRaw && typeof rawCaptureRefRaw === 'object' ? rawCaptureRefRaw : null;
    const idField = (k) => optStr(opt(raw, k)) ?? (ref ? optStr(opt(ref, k)) : null);
    const identity = freeze({
      runId: idField('runId'), attemptId: idField('attemptId'),
      buildId: idField('buildId'), deviceId: idField('deviceId'),
      scenarioId: idField('scenarioId'),
    });
    // top-level terminal 주장 보존(②). status 등 기존 필드는 타입이 이상해도
    // 버리지 않고 분류에서 unknown/blocked로 보수 처리하되, stage/scope/
    // restore 필드는 DOT 8001030080 제한 검증을 통과한 사본만 보존한다
    // (위반 시 validator와 같은 규약으로 invalid 강등).
    const meta = normalizeAutoplayTerminalMeta(raw);
    const topLevel = freeze(Object.fromEntries(AUTOPLAY_TERMINAL_FIELDS
      .map((k) => [k, Object.hasOwn(meta, k) ? meta[k] : preserved(opt(raw, k))])));
    // rawCaptureRef 내부 identity가 top-level과 다르면 fallback 연결을 막는다.
    let identityMismatch = false;
    if (ref) {
      for (const k of ['runId', 'attemptId', 'buildId', 'deviceId', 'scenarioId']) {
        const top = optStr(opt(raw, k)); const inner = optStr(opt(ref, k));
        // buildId는 양쪽 exact SHA일 때만 불일치로 본다('v90' 등은 unlinked).
        if (top && inner && top !== inner
          && (k !== 'buildId' || (isExactBuildSha(top) && isExactBuildSha(inner))))
          identityMismatch = true;
      }
    }
    const rawSteps = own(raw, 'steps');
    if (!Array.isArray(rawSteps)) throw Error('steps');
    const n = own(rawSteps, 'length');
    if (!Number.isSafeInteger(n) || n > MAX_STEPS) throw Error('steps-length');
    const reasons = [];
    const seen = new Map();
    let conflicts = 0;
    const rows = [];
    for (let i = 0; i < n; i++) {
      const s = own(rawSteps, String(i));
      if (!s || typeof s !== 'object' || Array.isArray(s)) throw Error('step:' + i);
      const id = own(s, 'id');
      const index = own(s, 'index');
      const claimed = own(s, 'outcome');
      if (!str(id) || !Number.isSafeInteger(index) || index < 0 || index >= MAX_STEPS
        || !STEP_OUTCOMES.includes(claimed)) throw Error('step-fields:' + i);
      const receiptId = optStr(opt(s, 'receiptId'));
      let outcome = claimed;
      const rowReasons = [];
      if (claimed === 'pass' && !receiptId) {
        outcome = 'unknown'; rowReasons.push('pass-without-receipt');
      }
      const prev = seen.get(id);
      if (prev) {
        conflicts++;
        prev.outcome = 'blocked'; prev.reasons.push('duplicate-step');
        outcome = 'blocked'; rowReasons.push('duplicate-step');
      }
      const diagnosticsRaw = opt(s, 'diagnostics');
      const row = {
        id, index, outcome, claimedOutcome: claimed, receiptId,
        required: opt(s, 'required') !== false,
        startedAtMs: ms(opt(s, 'startedAtMs')), endedAtMs: ms(opt(s, 'endedAtMs')),
        reason: optStr(opt(s, 'reason')), late: false, reasons: rowReasons,
        // diagnostics는 차단 원인 기록(bounded 사본)일 뿐 — outcome/reason 판정을 바꾸지 않는다.
        diagnostics: diagnosticsRaw && typeof diagnosticsRaw === 'object' && !Array.isArray(diagnosticsRaw)
          ? boundedCopy(diagnosticsRaw) : null,
      };
      if (row.startedAtMs !== null && row.endedAtMs !== null
        && row.endedAtMs < row.startedAtMs) {
        row.outcome = 'blocked'; row.reasons.push('time-reversed');
      }
      if (!prev) seen.set(id, row);
      rows.push(row);
    }
    rows.sort((a, b) => a.index - b.index || (a.id < b.id ? -1 : 1));
    { const byIndex=new Map(), byReceipt=new Map();
      for(const r of rows){
        for(const [map,key] of [[byIndex,r.index],[byReceipt,r.receiptId]]){
          if(key===null||key===undefined) continue;
          const prev=map.get(key);
          if(prev){ conflicts++; prev.outcome='blocked'; prev.reasons.push('duplicate-index-or-receipt');
            r.outcome='blocked'; r.reasons.push('duplicate-index-or-receipt'); }
          else map.set(key,r); } } }
    // index gap: 선행 누락이면 후행 완료 주장은 blocked로 보류한다.
    let gaps = 0;
    const present = new Set(rows.map((r) => r.index));
    const maxIndex = rows.length ? rows[rows.length - 1].index : -1;
    for (let i = 0; i <= maxIndex; i++) if (!present.has(i)) gaps++;
    if (gaps > 0) {
      reasons.push('step-index-gap');
      for (const r of rows) if (r.outcome === 'pass') {
        r.outcome = 'blocked'; r.reasons.push('preceding-step-missing');
      }
    }
    // 종단 실패 뒤 도착한 완료 주장은 late로 격리, 판정을 뒤집지 않는다.
    let terminal = false; let late = 0;
    for (const r of rows) {
      if (terminal && r.outcome === 'pass') {
        r.late = true; r.outcome = 'blocked'; r.reasons.push('late-after-terminal'); late++;
      }
      if (['fail', 'timeout', 'cancelled', 'blocked'].includes(r.outcome) || (r.required && r.outcome==='unknown')) terminal = true;
    }
    const summary = { steps: rows.length, pass: 0, fail: 0, unknown: 0, timeout: 0,
      cancelled: 0, blocked: 0, conflicts, gaps, late };
    for (const r of rows) summary[r.outcome]++;
    const summaryInfo = validateClaimedSummary(summaryRaw, rows);
    const classified = classifyAutoplay(topLevel, rows, summary,
      summaryInfo, identityMismatch);
    for (const r of [...summaryInfo.reasons, ...classified.reasons]) {
      if (!reasons.includes(r)) reasons.push(r);
    }
    if (identityMismatch && !reasons.includes('raw-capture-ref-identity-mismatch')) {
      reasons.push('raw-capture-ref-identity-mismatch');
    }
    return freeze({
      ...base('unlinked', reasons), identity,
      status: classified.status, autoplayStatus: classified.status,
      overallStatus: classified.status,
      autoplayStatusLabel: AUTOPLAY_STATUS_LABEL[classified.status],
      claimedStatus: topLevel.status, endReason: topLevel.endReason,
      cancelled: topLevel.cancelled, startFailure: topLevel.startFailure,
      isolationError: topLevel.isolationError,
      isolationEndError: topLevel.isolationEndError,
      isolationRestoreOk: topLevel.isolationRestoreOk,
      priorStateRestoreError: topLevel.priorStateRestoreError,
      stage: topLevel.stage, stageId: topLevel.stageId,
      stageLabel: topLevel.stageLabel, scope: topLevel.scope,
      restorePending: topLevel.restorePending,
      restoreMessage: topLevel.restoreMessage,
      isolation: topLevel.isolation,
      isolationPriorStateRestoreError: meta.isolationPriorStateRestoreError,
      restoreGuidanceRequired: meta.restoreGuidanceRequired,
      topLevel, terminal: topLevel,
      summaryMismatch: summaryInfo.mismatch, identityMismatch,
      claimedSummary: summaryRaw ? boundedCopy(summaryRaw) : null,
      rawCaptureRef: rawCaptureRefRaw === undefined || rawCaptureRefRaw === null
        ? null : boundedCopy(rawCaptureRefRaw),
      rows: freeze(rows.map((r) => freeze({
        ...r, outcomeLabel: STEP_LABEL[r.outcome], reasons: freeze(r.reasons),
      }))),
      summary: freeze(summary),
    });
  } catch (e) {
    return freeze(base('invalid', ['invalid-autoplay:' + String((e && e.message) || e)]));
  }
}

/**
 * step DTO + raw capture identity 병합 판정(표시 전용).
 * capture: { runId, buildId, buildExact, deviceId, scenarioId } | null
 * (#635 provenance에서는 render.runId / build.value·exact만 얻을 수 있다.)
 * runId 일치 + 양쪽 build가 실제 40 lowercase hex SHA로 일치하고 capture가
 * exact일 때만 linked-unverified('v90' 같은 버전 문자열은 exact 주장이 있어도
 * 연결 불가). 하나라도 어긋나면 identity-mismatch로 분리 표시하고,
 * 부족하면 unlinked(추정 병합 금지).
 */
export function mergeAutoplayWithCapture(autoplayRaw, capture) {
  try { return mergeInner(autoplayRaw, capture); }
  catch { return freeze(base('invalid', ['invalid-capture-identity'])); }
}
function mergeInner(autoplayRaw, capture) {
  const dto = normalizeAutoplay(autoplayRaw);
  if (dto.link === 'invalid') return dto;
  if (!capture || typeof capture !== 'object') {
    const link = dto.identityMismatch ? 'identity-mismatch' : 'no-capture';
    return freeze({ ...dto, link, linkLabel: LINK_LABEL[link] });
  }
  const cap = freeze({
    runId: optStr(opt(capture, 'runId')), buildId: optStr(opt(capture, 'buildId')),
    buildExact: opt(capture, 'buildExact') === true,
    deviceId: optStr(opt(capture, 'deviceId')),
    scenarioId: optStr(opt(capture, 'scenarioId')),
    attemptId: optStr(opt(capture, 'attemptId')),
    // capture 쪽 상태 주장은 성능 판정 라벨로만 보존한다(autoplay 상태와 분리).
    claimedStatus: optStr(opt(capture, 'status')) ?? optStr(opt(capture, 'claimedStatus')),
    endReason: optStr(opt(capture, 'endReason')),
  });
  const id = dto.identity;
  const pairs = [['runId', id.runId, cap.runId], ['buildId', id.buildId, cap.buildId],
    ['deviceId', id.deviceId, cap.deviceId], ['scenarioId', id.scenarioId, cap.scenarioId],
    ['attemptId', id.attemptId, cap.attemptId]];
  const reasons = [...dto.reasons];
  const captureMismatch = opt(capture, 'mismatchReasons');
  if (Array.isArray(captureMismatch)) {
    for (const m of captureMismatch.slice(0, 16)) {
      if (typeof m === 'string' && m.length <= 128) reasons.push('capture-identity-mismatch:' + m);
    }
  }
  let link;
  if (dto.identityMismatch
    || reasons.some((r) => r.startsWith('capture-identity-mismatch:'))
    || pairs.some(([, a, b]) => a && b && a !== b)) {
    link = 'identity-mismatch'; reasons.push('capture-identity-mismatch');
  } else if (dto.summary.steps > 0
    && !(id.deviceId && !cap.deviceId) && !(id.scenarioId && !cap.scenarioId) && !(id.attemptId && !cap.attemptId)
    && id.runId && cap.runId && id.runId === cap.runId
    && isExactBuildSha(id.buildId) && isExactBuildSha(cap.buildId)
    && id.buildId === cap.buildId && cap.buildExact) {
    link = 'linked-unverified';
  } else {
    link = 'unlinked';
    if (cap.buildId && !cap.buildExact) reasons.push('capture-build-not-exact');
    if ((id.buildId && !isExactBuildSha(id.buildId))
      || (cap.buildId && !isExactBuildSha(cap.buildId))) reasons.push('build-id-not-exact-sha');
    if (!id.buildId || !cap.buildId) reasons.push('build-id-missing');
    if (!id.runId || !cap.runId) reasons.push('run-id-missing');
    if (dto.summary.steps === 0) reasons.push('no-steps');
    if ((id.deviceId && !cap.deviceId) || (id.scenarioId && !cap.scenarioId) || (id.attemptId && !cap.attemptId))
      reasons.push('unverifiable-identity-claim');
  }
  // identity 불일치는 병합을 차단한다. autoplay 실패 등 더 강한 음성 상태는
  // 유지하고(실패 우선), 완료/unknown 주장만 blocked로 내린다.
  const status = link === 'identity-mismatch'
    && ['unverified-preview', 'unknown'].includes(dto.status) ? 'blocked' : dto.status;
  return freeze({ ...dto, link, linkLabel: LINK_LABEL[link],
    status, autoplayStatus: status, overallStatus: status,
    autoplayStatusLabel: AUTOPLAY_STATUS_LABEL[status],
    identityMismatch: dto.identityMismatch || link === 'identity-mismatch',
    capturePerformanceStatus: cap.claimedStatus ?? 'not-evaluated-in-autoplay-dto',
    capturePerformanceLabel: cap.claimedStatus
      ? `capture 성능 판정(별도): ${cap.claimedStatus} · autoplay 전체 상태와 분리`
      : CAPTURE_PERFORMANCE_LABEL,
    captureIdentity: cap, reasons: freeze(reasons) });
}

/** 붙여넣은 자동플레이 JSON 텍스트 → 병합 DTO. captureIdentity는 선택. */
export function previewAutoplayText(text, captureIdentity = null) {
  try {
    if (typeof text !== 'string' || !text.trim()) {
      return freeze(base('absent', []));
    }
    if (text.length > MAX_JSON_CHARS) return freeze(base('invalid', ['too-large']));
    assertTextDepth(text);
    let data;
    try { data = JSON.parse(text); } catch { return freeze(base('invalid', ['json-parse'])); }
    return mergeAutoplayWithCapture(data, captureIdentity);
  } catch {
    return freeze(base('invalid', ['invalid-autoplay']));
  }
}

/** #635 provenance → capture identity (주장값, 판정 근거 아님). */
export function captureIdentityFromProvenance(provenance) {
  try { return captureIdentityInner(provenance); } catch { return null; }
}
function captureIdentityInner(provenance) {
  if (!provenance || typeof provenance !== 'object') return null;
  const render = opt(provenance, 'render');
  const build = opt(provenance, 'build');
  const devRun = render && typeof render === 'object' ? optStr(opt(render, 'runId')) : null;
  const devBuild = build && typeof build === 'object' ? optStr(opt(build, 'value')) : null;
  const devExact = build && typeof build === 'object' ? opt(build, 'exact') === true : null;
  // #644 combined wrapper provenance가 devqa provenance와 다르면 연결을 차단한다.
  const mismatchReasons = [];
  const combined = opt(provenance, 'combined');
  const wrapper = combined && typeof combined === 'object'
    ? opt(combined, 'wrapperProvenance') : null;
  let wrapRun = null; let wrapBuild = null; let wrapExact = null;
  if (wrapper && typeof wrapper === 'object') {
    const wRender = opt(wrapper, 'render'); const wBuild = opt(wrapper, 'build');
    wrapRun = wRender && typeof wRender === 'object' ? optStr(opt(wRender, 'runId')) : null;
    wrapBuild = wBuild && typeof wBuild === 'object' ? optStr(opt(wBuild, 'value')) : null;
    wrapExact = wBuild && typeof wBuild === 'object' ? opt(wBuild, 'exact') === true : null;
    if (devRun && wrapRun && devRun !== wrapRun) mismatchReasons.push('wrapper-runId');
    if (devBuild && wrapBuild && devBuild !== wrapBuild) mismatchReasons.push('wrapper-build');
  }
  if (combined && typeof combined === 'object' && Array.isArray(opt(combined, 'identityMismatches'))) {
    for (const m of opt(combined, 'identityMismatches').slice(0, 16)) {
      if (typeof m === 'string' && !mismatchReasons.includes(m)) mismatchReasons.push(m);
    }
  }
  // exact는 있는 쪽 주장이 모두 exact일 때만 인정한다(한쪽이라도 아니면 보수적).
  const exactClaims = [devExact, wrapExact].filter((x) => x !== null);
  return freeze({
    runId: devRun ?? wrapRun,
    buildId: devBuild ?? wrapBuild,
    buildExact: exactClaims.length > 0 && exactClaims.every(Boolean),
    deviceId: null, scenarioId: null,
    mismatchReasons: freeze(mismatchReasons),
  });
}
