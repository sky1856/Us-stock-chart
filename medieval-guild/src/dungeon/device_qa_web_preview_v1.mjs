// device_qa_web_preview_v1.mjs — 비신뢰 JSON 미리보기 어댑터 (통합본 v1.2)
// 판정은 #611 정본(astra_device_qa_policy_v1) 단일 판정이며, 이 모듈은
// device_qa_report_v1 DTO를 거쳐 그 verdict만 강등·표시한다(로컬 정책 복제 없음).
// 붙여넣은 JSON은 출처를 주장할 수 없으므로 reported-pass는 절대 노출하지 않고
// 'unverified-preview'(미검증 기준 충족)로 강등한다. attested/finalPass/
// mergeAllowed/authorized 항상 false, preview true.
// DOT 7998490291: raw 분류 실패/identity 불일치/회복 실패가 있으면 지표가 기준을
//満た해도 unverified-preview로 보여주지 않는다(fail/invalid/incomplete로 보수 강등,
// 사유와 negativeEvidence를 표시·export에 보존).
// DOT 7998786044: #644 exporter 2형태(standalone #635+autoplayReport, combined
// wrapper)를 strict 검증해 자동 분리·병합 표시하고, 자체 preview export 재import는
// 원본 아님을 명시한 채 provenance를 보존한다(불일치 시 unlinked/invalid 유지).
// #634 정본(astra_device_qa_web_policy_adapter_v1.mjs)/#641 canonical은 로컬 사본이
// 없어 export명을 확인하지 못했다 — 확인되면 이 파일의 강등 래퍼를 그 export로
// 교체하는 것이 연결 지점이다. 추측 import는 하지 않는다.
// DOT 8001030080: 실제 #644 combined의 stage는 수치(1), scope는 구조화 객체
// ({stage,id,label,includedSteps,notIncluded})이며 stageId/stageLabel,
// restorePending/restoreMessage, isolation.priorStateRestoreError가 붙는다.
// 코어 validator/normalize가 이를 보존하는 중이므로, preview는 원본 필드명
// 기준으로 bounded 검증·보존만 하고 거부/누락하지 않는다(기존 string stage/
// scope 호환, 과대·미지 구조는 strict 경로에서 거부, sanitize 경로에서 절단·제외).
// 코어 shape 검증이 아직 수치 stage/객체 scope를 terminal 타입 오류로만 거부하면,
// 자체 bounded 검증을 통과한 경우에 한해 그 필드를 비운 사본으로 shape를 재검증해
// 나머지 strict 검사(summary 대조 등)를 그대로 통과시킨다.
import {
  buildDeviceQaReport, parseInputText, assertBounded, boundedCopy,
  negativeEvidenceFromProvenance, validateAutoplayReportShape, MAX_JSON_CHARS, SOURCES,
} from './device_qa_report_v1.mjs';
import {
  normalizeAutoplay, mergeAutoplayWithCapture, captureIdentityFromProvenance,
  LINK_LABEL, MAX_STEPS,
} from './device_qa_autoplay_v1.mjs';

export const MODULE_ID = 'device_qa_web_preview_v1';
export const MODULE_VERSION = '1.2.1';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure',
  deps: Object.freeze(['device_qa_report_v1', 'device_qa_autoplay_v1', 'astra_device_qa_policy_v1']),
});
export { MAX_JSON_CHARS };

const STATUSES = new Set(['reported-pass', 'fail', 'incomplete', 'invalid']);
const LINK_STATES = new Set(['linked-unverified', 'unlinked', 'identity-mismatch',
  'no-capture', 'invalid', 'absent']);

// 정직한 UI 문구: 미리보기에서 '통과/green'으로 보이지 않게 한다.
export const STATUS_LABEL = Object.freeze({
  'unverified-preview': '미검증 기준 충족 (통과·승인 아님)',
  fail: '기준 미달',
  incomplete: '미완료 · unknown 항목 있음',
  invalid: '입력 오류',
});
export const ROW_LABEL = Object.freeze({
  met: '미검증 기준 충족',
  fail: '기준 미달',
  unknown: 'unknown',
});

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const freeze = (o) => Object.freeze(o);

// --- #644 stage/scope/restore 필드 (DOT 8001030080) ---
// 원본 필드명 기준 방어적 읽기: top-level 우선, 없으면 topLevel/terminal 사본,
// priorStateRestoreError는 isolation 객체 안쪽도 본다. 값은 전부 비신뢰 주장이다.
const STAGE_MAX = 999; // 코어 MAX_AUTOPLAY_STAGE와 동일
const SCOPE_LIST_MAX = 64;
const ownVal = (o, k) => {
  if (!isObj(o)) return undefined;
  const d = Object.getOwnPropertyDescriptor(o, k);
  return d && Object.hasOwn(d, 'value') ? d.value : undefined;
};
const validStage = (v) => v === undefined || v === null
  || (Number.isSafeInteger(v) && v >= 0 && v <= STAGE_MAX)
  || (typeof v === 'string' && v.length > 0 && v.length <= 128);
const validShortStr = (v, max) => v === undefined || v === null
  || (typeof v === 'string' && v.length <= max);
const validStepList = (v) => v === undefined || v === null
  || (Array.isArray(v) && v.length <= SCOPE_LIST_MAX
    && v.every((s) => typeof s === 'string' && s.length > 0 && s.length <= 128));
const validRestoreError = (v) => v === undefined || v === null
  || typeof v === 'boolean'
  || (typeof v === 'string' && v.length <= 256)
  || isObj(v);
const SCOPE_KEYS = new Set(['stage', 'id', 'label', 'includedSteps', 'notIncluded']);
function validScope(v) {
  if (v === undefined || v === null) return true;
  if (typeof v === 'string') return v.length > 0 && v.length <= 128; // 기존 string 호환
  if (!isObj(v)) return false;
  const keys = Object.keys(v);
  if (keys.length === 0 || !keys.every((k) => SCOPE_KEYS.has(k))) return false; // 미지 구조 거부
  return validStage(ownVal(v, 'stage'))
    && (ownVal(v, 'id') === undefined || ownVal(v, 'id') === null
      || (typeof ownVal(v, 'id') === 'string' && ownVal(v, 'id').length > 0
        && ownVal(v, 'id').length <= 128))
    && validShortStr(ownVal(v, 'label'), 256)
    && validStepList(ownVal(v, 'includedSteps'))
    && validStepList(ownVal(v, 'notIncluded'));
}
// 표시용 정규화 사본. strict=false(sanitize)면 잘못된 조각만 버리고 나머지를 살린다.
function normalizeScope(v) {
  if (v === undefined || v === null) return null;
  if (typeof v === 'string') return v.length ? v.slice(0, 128) : null;
  if (!isObj(v)) return null;
  const list = (x) => freeze(x.filter((s) => typeof s === 'string' && s.length)
    .slice(0, SCOPE_LIST_MAX).map((s) => s.slice(0, 128)));
  // 코어와 동일하게 있던 키만 보존한다(round-trip 원형 유지).
  const scope = {};
  const stage = ownVal(v, 'stage');
  if (stage !== undefined) scope.stage = validStage(stage) ? (stage ?? null) : null;
  const id = ownVal(v, 'id');
  if (id !== undefined) {
    scope.id = typeof id === 'string' && id.length ? id.slice(0, 128) : null;
  }
  const label = ownVal(v, 'label');
  if (label !== undefined) {
    scope.label = typeof label === 'string' && label.length ? label.slice(0, 256) : null;
  }
  for (const k of ['includedSteps', 'notIncluded']) {
    const x = ownVal(v, k);
    if (x !== undefined) scope[k] = Array.isArray(x) ? list(x) : freeze([]);
  }
  return Object.keys(scope).length ? freeze(scope) : null;
}
const firstDefined = (sources, k) => {
  for (const s of sources) {
    const v = ownVal(s, k);
    // null은 '없음'이다: 코어 DTO 기본값 null이 topLevel 실값을 가리지 않게 건너뛴다.
    if (v !== undefined && v !== null) return v;
  }
  return undefined;
};
/**
 * stage/scope/restore 필드 추출. strict면 과대·미지 구조를 errors로 거부하고,
 * 아니면(sanitize) bounded 사본으로 절단·제외해 보존한다.
 * 반환 fields는 DTO top-level과 topLevel/terminal 양쪽에 같은 값으로 붙는다.
 */
function extractStageScopeFields(raw, { strict = false } = {}) {
  const errors = [];
  const sources = [raw, ownVal(raw, 'topLevel'), ownVal(raw, 'terminal')]
    .filter(isObj);
  const stage = firstDefined(sources, 'stage');
  const stageId = firstDefined(sources, 'stageId');
  const stageLabel = firstDefined(sources, 'stageLabel');
  const scope = firstDefined(sources, 'scope');
  const isolation = firstDefined(sources, 'isolation');
  const iso = isObj(isolation) ? isolation : null;
  // restorePending/Message는 top-level 우선, isolation 쪽 fallback(코어 규약).
  // 어느 쪽이든 true면 true로 음성 증거를 잃지 않는다.
  const topPending = firstDefined(sources, 'restorePending');
  const isoPending = iso ? ownVal(iso, 'restorePending') : undefined;
  const restorePending = topPending === true || isoPending === true ? true
    : (topPending ?? isoPending ?? null);
  const topMessage = firstDefined(sources, 'restoreMessage');
  const isoMessage = iso ? ownVal(iso, 'restoreMessage') : undefined;
  const restoreMessage = (typeof topMessage === 'string' && topMessage.length)
    ? topMessage : (isoMessage ?? topMessage);
  const topPrior = firstDefined(sources, 'priorStateRestoreError');
  const isoPrior = iso ? ownVal(iso, 'priorStateRestoreError') : undefined;
  const priorTruthy = (v) => v === true
    || (typeof v === 'string' && v.length > 0
      && !['false', 'none', 'ok', 'null', 'no-error'].includes(v.trim().toLowerCase()))
    || (isObj(v) && Object.keys(v).length > 0);
  // top/isolation 중 음성 증거를 우선해 한 필드로 합친다(코어 규약).
  const priorError = priorTruthy(topPrior) ? topPrior
    : priorTruthy(isoPrior) ? isoPrior : (topPrior ?? isoPrior ?? null);
  if (strict) {
    if (!validStage(stage)) errors.push('autoplay-stage');
    if (!validShortStr(stageId, 128) || stageId === '') errors.push('autoplay-stageId');
    if (!validShortStr(stageLabel, 256)) errors.push('autoplay-stageLabel');
    if (!validScope(scope)) errors.push('autoplay-scope');
    for (const v of [topPending, isoPending]) {
      if (!(v === undefined || v === null || typeof v === 'boolean')) {
        errors.push('autoplay-restorePending');
      }
    }
    if (!validShortStr(topMessage, 256) || !validShortStr(isoMessage, 256)) {
      errors.push('autoplay-restoreMessage');
    }
    if (!(isolation === undefined || isolation === null || isObj(isolation))) {
      errors.push('autoplay-isolation');
    }
    if (!validRestoreError(topPrior) || !validRestoreError(isoPrior)) {
      errors.push('autoplay-priorStateRestoreError');
    }
  }
  let isolationCopy = null;
  if (isObj(isolation)) {
    try { isolationCopy = boundedCopy(isolation); } catch { isolationCopy = null; }
  }
  const fields = freeze({
    stage: validStage(stage) ? (stage ?? null) : null,
    stageId: typeof stageId === 'string' && stageId.length ? stageId.slice(0, 128) : null,
    stageLabel: typeof stageLabel === 'string' && stageLabel.length
      ? stageLabel.slice(0, 256) : null,
    scope: normalizeScope(scope),
    restorePending: typeof restorePending === 'boolean' ? restorePending : null,
    restoreMessage: typeof restoreMessage === 'string' && restoreMessage.length
      ? restoreMessage.slice(0, 256) : null,
    priorStateRestoreError: validRestoreError(priorError)
      ? (isObj(priorError) ? (() => {
        try { return boundedCopy(priorError); } catch { return null; }
      })() : (priorError ?? null))
      : null,
    isolationPriorStateRestoreError: validRestoreError(isoPrior)
      ? (isObj(isoPrior) ? (() => {
        try { return boundedCopy(isoPrior); } catch { return null; }
      })() : (isoPrior ?? null))
      : null,
    // 저장 보호/재시도 안내 필요 여부(코어 restoreGuidanceRequired와 동일 의미).
    restoreGuidanceRequired: restorePending === true || priorTruthy(priorError)
      || firstDefined(sources, 'restoreGuidanceRequired') === true,
    isolation: isolationCopy,
  });
  return { ok: errors.length === 0, errors, fields };
}
// fields를 DTO top-level과 topLevel/terminal(같은 사본)에 함께 붙인다.
function withStageScopeFields(dto, fields) {
  const top = freeze({ ...(isObj(dto.topLevel) ? dto.topLevel : {}), ...fields });
  return freeze({ ...dto, ...fields, topLevel: top, terminal: top });
}

function sanitizeProvenance(p) {
  if (!isObj(p)) return null;
  try {
    assertBounded(p);
    return boundedCopy(p, 512);
  } catch { return null; }
}

// autoplay DTO도 비신뢰 입력이다: claim 강제 false, link 화이트리스트,
// reported-pass 문자열 강등. 행/요약은 bounded 사본으로만 보존한다.
// 내부 DTO는 topLevel/terminal처럼 참조를 공유할 수 있어 assertBounded가
// cycle로 거부한다: 그 경우 필드별 bounded 사본으로 나눠 복사하고(실패한
// 필드만 제외) embedded·summary 같은 음성 증거를 통째로 버리지 않는다.
function boundedDtoCopy(a) {
  try { return boundedCopy(a, MAX_STEPS); } catch { /* 공유 참조 등: 필드별로 */ }
  const copy = {};
  for (const k of Object.keys(a).slice(0, 128)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    const d = Object.getOwnPropertyDescriptor(a, k);
    if (!d || !Object.hasOwn(d, 'value')) continue;
    try { copy[k] = boundedCopy({ [k]: d.value }, MAX_STEPS)[k]; } catch { /* 필드 제외 */ }
  }
  return copy;
}
function sanitizeAutoplayDto(a) {
  if (!isObj(a)) return null;
  try {
    const copy = boundedDtoCopy(a);
    const link = LINK_STATES.has(copy.link) ? copy.link : 'unlinked';
    // 수치 stage/구조화 scope/restore 필드는 bounded 사본에서 다시 정규화해
    // top-level·topLevel 양쪽에 보존한다(코어 DTO가 어느 쪽에 실어도 누락 없음).
    const { fields } = extractStageScopeFields(copy);
    const top = freeze({ ...(isObj(copy.topLevel) ? copy.topLevel : {}), ...fields });
    return freeze({
      ...copy, ...fields, topLevel: top, terminal: top,
      link, linkLabel: LINK_LABEL[link] || link,
      // embedded는 원본 패키지 음성 증거 표시다: boolean true일 때만 보존한다.
      embedded: copy.embedded === true,
      attested: false, finalPass: false, mergeAllowed: false, authorized: false,
      preview: true,
      rows: freeze(Array.isArray(copy.rows) ? copy.rows.slice(0, MAX_STEPS) : []),
      reasons: freeze(Array.isArray(copy.reasons)
        ? copy.reasons.filter((r) => typeof r === 'string').slice(0, 64) : []),
    });
  } catch { return null; }
}

const invalidPreview = (reason = 'invalid-preview-input', provenance = null, autoplay = null) => {
  const prov = sanitizeProvenance(provenance);
  return freeze({
    schema: 'device-qa-report/v1', module: MODULE_ID, version: MODULE_VERSION,
    status: 'invalid', statusLabel: STATUS_LABEL.invalid,
    source: 'unverified-import', claimedSource: 'unknown',
    attested: false, finalPass: false, mergeAllowed: false, authorized: false,
    preview: true, criteria: null, measurements: null, provenance: prov,
    negativeEvidence: negativeEvidenceFromProvenance(prov),
    autoplay: sanitizeAutoplayDto(autoplay),
    rows: freeze([]), unknownMetrics: freeze([]),
    summary: freeze({ passed: 0, failed: 0, missing: 0, optionalMissing: 0, unknown: 0 }),
    reasons: freeze([reason]),
  });
};

/**
 * #644 embedded autoplayReport strict 검증. normalizeAutoplay(표시 DTO)보다 엄격하다:
 * claim 4종이 정확히 false로 있어야 하고 step 필드 타입이 맞아야 한다.
 * 실패 시 { ok:false, errors } — 조용히 무시하지 않는다.
 */
export function validateEmbeddedAutoplayReport(raw) {
  // stage/scope/restore는 먼저 자체 bounded strict 검증(과대·미지 구조 거부).
  const ext = extractStageScopeFields(raw, { strict: true });
  if (!ext.ok) return freeze({ ok: false, errors: ext.errors, dto: null });
  let shape = validateAutoplayReportShape(raw, { requireFalseClaims: true });
  if (!shape.ok) {
    // 코어 shape가 아직 수치 stage/객체 scope를 terminal 타입으로만 거부하는
    // 경우에 한해, 그 두 필드만 비운 descriptor 사본으로 재검증한다. 나머지
    // strict 검사(claim·step·summary 대조)는 그대로 적용되며, 다른 오류면 거부.
    const onlyStageScope = shape.errors.length > 0 && shape.errors.every(
      (e) => e === 'autoplay-terminal:stage' || e === 'autoplay-terminal:scope');
    if (!onlyStageScope || !isObj(raw)) {
      return freeze({ ok: false, errors: shape.errors, dto: null });
    }
    const copy = {};
    for (const k of Object.keys(raw)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      const d = Object.getOwnPropertyDescriptor(raw, k);
      if (!d || !Object.hasOwn(d, 'value')) {
        return freeze({ ok: false, errors: shape.errors, dto: null });
      }
      copy[k] = (k === 'stage' || k === 'scope') ? null : d.value;
    }
    shape = validateAutoplayReportShape(copy, { requireFalseClaims: true });
    if (!shape.ok) return freeze({ ok: false, errors: shape.errors, dto: null });
  }
  const dto = normalizeAutoplay(raw);
  if (dto.link === 'invalid') {
    return freeze({ ok: false, errors: [dto.reasons[0] || 'autoplay-invalid'], dto: null });
  }
  // normalize가 아직 싣지 않는 필드(stageId/stageLabel/restore*/isolation)를
  // 원본에서 보존해 붙인다. 코어가 싣기 시작하면 같은 값이라 충돌하지 않는다.
  return freeze({ ok: true, errors: [], dto: withStageScopeFields(dto, ext.fields) });
}

/**
 * 단일 붙여넣기 텍스트 strict import 파싱(구성 계층).
 * parseInputText의 종류 인식을 받아 embedded autoplayReport까지 검증·병합한다.
 * 반환: { ok, kind, combined, policy, evidence, provenance, autoplayReport,
 *         autoplay(DTO|null), autoplayPreview, errors }
 * embedded autoplay가 invalid면 전체 ok:false다(부분 성공으로 숨기지 않음).
 */
export function parseDeviceQaImportText(text) {
  try {
    const parsed = parseInputText(text);
    if (!parsed.ok) return freeze({ ...parsed, autoplay: null });
    let autoplay = null;
    if (parsed.autoplayReport) {
      const v = validateEmbeddedAutoplayReport(parsed.autoplayReport);
      if (!v.ok) {
        return freeze({
          ok: false, kind: parsed.kind, combined: true,
          errors: v.errors.map((e) => 'autoplayReport:' + e), autoplay: null,
        });
      }
      const capture = captureIdentityFromProvenance(parsed.provenance);
      // 병합 DTO가 stage/scope/restore를 아직 싣지 않아도 원본 검증값(v.dto)을
      // 붙이고 sanitize를 거쳐 claim 강등·bounded 보존을 일관되게 적용한다.
      autoplay = sanitizeAutoplayDto({
        ...mergeAutoplayWithCapture(parsed.autoplayReport, capture),
        stage: v.dto.stage, stageId: v.dto.stageId, stageLabel: v.dto.stageLabel,
        scope: v.dto.scope, restorePending: v.dto.restorePending,
        restoreMessage: v.dto.restoreMessage,
        priorStateRestoreError: v.dto.priorStateRestoreError,
        isolationPriorStateRestoreError: v.dto.isolationPriorStateRestoreError,
        restoreGuidanceRequired: v.dto.restoreGuidanceRequired,
        isolation: v.dto.isolation,
        embedded: !!parsed.autoplayAttached,
      });
    } else if (parsed.autoplayPreview) {
      autoplay = sanitizeAutoplayDto(parsed.autoplayPreview);
    }
    return freeze({ ...parsed, autoplay });
  } catch (e) {
    return freeze({ ok: false, errors: [String((e && e.message) || e)], autoplay: null });
  }
}

// raw 음성 증거·autoplay 실패·export 상태 불일치를 보수적으로 반영한다.
// 강등만 하고 승격은 절대 하지 않는다. 사유는 status와 무관하게 항상 남긴다.
function applyNegativeEvidence(status, reasons, negative, provenance, autoplay) {
  let next = status;
  let label = null;
  const downgradeTo = (target, why) => {
    if (next === 'unverified-preview') next = target;
    if (!label) label = why; // 이미 보수 상태여도 사유 라벨은 설명한다
  };
  if (negative.identityMismatches.length) {
    for (const m of negative.identityMismatches) reasons.push('identity-mismatch:' + m);
    downgradeTo('invalid', 'identity 불일치 · 입력 오류로 보수 표시');
  }
  if (negative.rawFailure) {
    reasons.push('raw-classification-' + negative.rawClassificationStatus);
    downgradeTo('fail', 'raw 실패 · 기준 미달로 보수 표시');
  } else if (negative.rawClassificationStatus
    && !['reported-pass', 'claimed-reported-pass'].includes(negative.rawClassificationStatus)) {
    reasons.push('raw-classification-' + negative.rawClassificationStatus);
    downgradeTo('incomplete', 'raw 분류 미완료 · 미완료로 보수 표시');
  }
  for (const r of negative.classificationReasons) {
    reasons.push('raw-classification-reason:' + r);
  }
  if (negative.classificationReasons.length
    && ['reported-pass', 'claimed-reported-pass'].includes(negative.rawClassificationStatus)) {
    downgradeTo('incomplete', 'raw 분류 사유 있음 · 미완료로 보수 표시');
  }
  if (negative.recoveryFailure) {
    reasons.push('recovery-failure', ...negative.recoveryFailureReasons);
    downgradeTo('fail', '회복 실패 · 기준 미달로 보수 표시');
  } else if (negative.recoveryUnresolved) {
    reasons.push('recovery-unresolved', ...negative.recoveryUnresolvedReasons);
    downgradeTo('incomplete', '회복 미해결 · 미완료로 보수 표시');
  }
  if (autoplay) {
    const s = autoplay.summary || {};
    const terminal = (s.fail || 0) + (s.timeout || 0) + (s.cancelled || 0);
    if (autoplay.link === 'identity-mismatch' && autoplay.embedded) {
      reasons.push('autoplay-identity-mismatch');
      downgradeTo('invalid', 'autoplay identity 불일치 · 입력 오류로 보수 표시');
    } else if (terminal > 0 && (autoplay.link === 'linked-unverified' || autoplay.embedded)) {
      // embedded는 같은 export 패키지의 음성 증거다: 연결이 unlinked여도 숨기지 않는다.
      reasons.push('autoplay-step-failure');
      if (autoplay.link !== 'linked-unverified') reasons.push('autoplay-unlinked-negative-evidence');
      downgradeTo('fail', 'autoplay step 실패 · 기준 미달로 보수 표시');
    }
    // 저장 복원 대기/이전 상태 복구 오류는 음성 증거다: step이 전부 완료여도
    // unverified-preview로 보여주지 않는다(표시 안내는 대시보드 몫).
    const priorErr = autoplay.priorStateRestoreError
      ?? (isObj(autoplay.isolation) ? autoplay.isolation.priorStateRestoreError : null);
    const priorErrTruthy = priorErr === true
      || (typeof priorErr === 'string' && priorErr.length > 0
        && !['false', 'none', 'ok', 'null', 'no-error'].includes(priorErr.trim().toLowerCase()))
      || (isObj(priorErr) && Object.keys(priorErr).length > 0);
    if ((autoplay.restorePending === true || priorErrTruthy)
      && (autoplay.link === 'linked-unverified' || autoplay.embedded)) {
      if (autoplay.restorePending === true) reasons.push('autoplay-restore-pending');
      if (priorErrTruthy) reasons.push('autoplay-prior-state-restore-error');
      if (autoplay.link !== 'linked-unverified') reasons.push('autoplay-unlinked-negative-evidence');
      downgradeTo('fail', '저장 복원 대기/오류 · 기준 미달로 보수 표시');
    }
  }
  const exported = provenance && isObj(provenance.previewExport)
    ? provenance.previewExport.exportedStatus : null;
  if (exported && exported !== 'unverified-preview' && next === 'unverified-preview') {
    reasons.push('preview-export-status-mismatch:' + exported);
    next = ['fail', 'incomplete', 'invalid'].includes(exported) ? exported : 'incomplete';
    label = 'preview export 상태와 불일치 · 보수 표시 (원본 아님)';
  }
  return { status: next, label };
}

function downgrade(result, provenance, autoplayRaw) {
  if (!result || typeof result !== 'object' || !STATUSES.has(result.status)) {
    return invalidPreview('invalid-preview-input', provenance, autoplayRaw);
  }
  const claimed = result.measurements && typeof result.measurements === 'object'
    ? result.measurements.source : null;
  const reasons = Array.isArray(result.reasons)
    ? result.reasons.filter((r) => typeof r === 'string' && r.length <= 256).slice(0, 128)
    : [];
  let status = result.status === 'reported-pass' ? 'unverified-preview' : result.status;
  if (result.status === 'reported-pass') reasons.push('unverified-import-preview');
  const prov = sanitizeProvenance(provenance);
  const negative = negativeEvidenceFromProvenance(prov);
  const autoplay = sanitizeAutoplayDto(autoplayRaw);
  const applied = applyNegativeEvidence(status, reasons, negative, prov, autoplay);
  status = applied.status;
  return freeze({
    ...result,
    status,
    statusLabel: applied.label || STATUS_LABEL[status] || status,
    rows: freeze((result.rows || []).map((row) => freeze({
      ...row, statusLabel: ROW_LABEL[row.status] || row.status,
    }))),
    source: 'unverified-import',
    claimedSource: SOURCES.includes(claimed) ? claimed : 'unknown',
    attested: false, finalPass: false, mergeAllowed: false, authorized: false,
    preview: true,
    provenance: prov,
    negativeEvidence: negative,
    autoplay,
    reasons: freeze([...new Set(reasons)].slice(0, 128)),
  });
}

/**
 * 붙여넣은 policy/evidence JSON 문자열 → 미리보기 보고서 DTO.
 * opts.provenance: #635/#644 mapper provenance(표시·내보내기 보존, 음성 증거 강등).
 * opts.autoplay: autoplay 표시 DTO(연결된 step 실패는 보수 강등에 반영).
 * throw하지 않는다.
 */
export function previewDeviceQaJson(policyJson, evidenceJson, opts = {}) {
  try {
    if (typeof policyJson !== 'string' || typeof evidenceJson !== 'string'
      || policyJson.length > MAX_JSON_CHARS || evidenceJson.length > MAX_JSON_CHARS) {
      return invalidPreview('invalid-preview-input', opts && opts.provenance, opts && opts.autoplay);
    }
    const p = parseInputText(policyJson);
    const e = parseInputText(evidenceJson);
    if (!p.ok || !e.ok || p.combined || e.combined) {
      return invalidPreview('invalid-preview-input', opts && opts.provenance, opts && opts.autoplay);
    }
    return downgrade(buildDeviceQaReport(p.value, e.value),
      opts && opts.provenance, opts && opts.autoplay);
  } catch {
    return invalidPreview('invalid-preview-input', opts && opts.provenance, opts && opts.autoplay);
  }
}

/**
 * 단일 붙여넣기 텍스트 → 미리보기. #635 export, #644 standalone+autoplayReport,
 * #644 combined wrapper, 자체 preview export, {policy,evidence} 합본을 받는다.
 * throw하지 않는다.
 */
export function previewDeviceQaText(text) {
  try {
    const parsed = parseDeviceQaImportText(text);
    if (!parsed.ok) return invalidPreview('invalid-preview-input:' + (parsed.errors[0] || 'parse'));
    if (!parsed.combined || !parsed.policy || !parsed.evidence) {
      return invalidPreview('invalid-preview-input', parsed.provenance, parsed.autoplay);
    }
    return downgrade(buildDeviceQaReport(parsed.policy, parsed.evidence),
      parsed.provenance, parsed.autoplay);
  } catch {
    return invalidPreview();
  }
}

/**
 * provenance binding: 합본을 분리한 직후의 입력 문자열 지문에 provenance를 묶는다.
 * 단순 재판정(입력 동일)에서는 원본 추적을 보존하고, policy/evidence를 수정하면
 * 폐기한다. autoplay만 수정하면 devqa provenance는 남기되 combined/autoplay
 * 연결 표시는 떼어낸다(별도 입력으로 다시 판정).
 * autoplayPreview에는 분리 시점의 parsed.autoplay(embedded DTO) 또는
 * parsed.autoplayPreview를 넘긴다: 지문이 같으면 embedded·음성 증거를 유지하고,
 * autoplay 입력이 편집되면 resolve에서 폐기돼 별도 데이터로 판정된다.
 * provenance가 없는 합본({policy,evidence,autoplayReport})도 embedded DTO만으로
 * binding을 유지한다.
 */
export function createProvenanceBinding(provenance, inputs, autoplayPreview = null) {
  if (!isObj(inputs)) return null;
  const prov = sanitizeProvenance(provenance);
  const autoplay = sanitizeAutoplayDto(autoplayPreview);
  if (!prov && !autoplay) return null;
  return freeze({
    provenance: prov,
    autoplayPreview: autoplay,
    inputs: freeze({
      policy: typeof inputs.policy === 'string' ? inputs.policy : '',
      evidence: typeof inputs.evidence === 'string' ? inputs.evidence : '',
      autoplay: typeof inputs.autoplay === 'string' ? inputs.autoplay : null,
    }),
  });
}

export function resolveProvenanceBinding(binding, inputs) {
  const none = freeze({ binding: null, provenance: null, autoplayPreview: null,
    preserved: false, discarded: [] });
  try {
    if (!binding || !isObj(binding.inputs) || !isObj(inputs)) return none;
    const cur = {
      policy: typeof inputs.policy === 'string' ? inputs.policy : '',
      evidence: typeof inputs.evidence === 'string' ? inputs.evidence : '',
      autoplay: typeof inputs.autoplay === 'string' ? inputs.autoplay : '',
    };
    if (cur.policy !== binding.inputs.policy || cur.evidence !== binding.inputs.evidence) {
      return freeze({ ...none, discarded: ['provenance-input-changed'] });
    }
    if (binding.inputs.autoplay !== null && cur.autoplay !== binding.inputs.autoplay) {
      const prov = binding.provenance ? { ...binding.provenance } : null;
      const discarded = [];
      if (prov && prov.combined) { delete prov.combined; discarded.push('combined-linkage'); }
      if (prov && prov.autoplayAttached) { delete prov.autoplayAttached; discarded.push('autoplay-attachment'); }
      if (prov) prov.negativeEvidence = negativeEvidenceFromProvenance(prov);
      if (binding.autoplayPreview) discarded.push('autoplay-preview');
      const next = createProvenanceBinding(prov,
        { policy: cur.policy, evidence: cur.evidence, autoplay: cur.autoplay }, null);
      return freeze({ binding: next, provenance: next && next.provenance,
        autoplayPreview: null, preserved: true, discarded });
    }
    return freeze({ binding, provenance: binding.provenance,
      autoplayPreview: binding.autoplayPreview, preserved: true, discarded: [] });
  } catch { return none; }
}

/** UI 표시용 DTO: 문구·요약을 한곳에서 만든다(대시보드는 이 값만 렌더). */
export function toUiDto(report) {
  const s = (report && report.summary) || { passed: 0, failed: 0, missing: 0, optionalMissing: 0 };
  const rawStatus = report && report.status;
  const status = rawStatus === 'reported-pass' ? 'unverified-preview'
    : (STATUS_LABEL[rawStatus] ? rawStatus : 'invalid');
  // 음성 증거 강등 라벨은 이미 강등된 보고서에서만 그대로 쓴다(주장 라벨 승격 방지).
  const label = report && report.status === status && report.negativeEvidence
    && typeof report.statusLabel === 'string' && report.statusLabel.length <= 128
    ? report.statusLabel : STATUS_LABEL[status];
  return freeze({
    status,
    statusLabel: label,
    summaryText: `기준 충족(미검증) ${s.passed} · 기준 미달 ${s.failed}`
      + ` · unknown(필수) ${s.missing} · unknown(선택) ${s.optionalMissing}`
      + ' · attested: false · finalPass: false · mergeAllowed: false · preview: true',
    rows: freeze(((report && report.rows) || []).map((row) => freeze({
      ...row, status: ROW_LABEL[row.status] ? row.status : 'unknown',
      statusLabel: ROW_LABEL[row.status] || ROW_LABEL.unknown,
    }))),
  });
}
