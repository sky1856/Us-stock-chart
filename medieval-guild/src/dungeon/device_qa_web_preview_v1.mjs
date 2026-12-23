// device_qa_web_preview_v1.mjs — 비신뢰 JSON 미리보기 어댑터 (통합본 v1.1)
// 판정은 #611 정본(astra_device_qa_policy_v1) 단일 판정이며, 이 모듈은
// device_qa_report_v1 DTO를 거쳐 그 verdict만 강등·표시한다(로컬 정책 복제 없음).
// 붙여넣은 JSON은 출처를 주장할 수 없으므로 reported-pass는 절대 노출하지 않고
// 'unverified-preview'(미검증 기준 충족)로 강등한다. attested/finalPass/
// mergeAllowed/authorized 항상 false, preview true.
// #634 정본(astra_device_qa_web_policy_adapter_v1.mjs)이 main에 있으나 로컬 사본이
// 없어 export명을 확인하지 못했다 — 확인되면 이 파일의 강등 래퍼를 그 export로
// 교체하는 것이 연결 지점이다(manifest 참조). 추측 import는 하지 않는다.
import {
  buildDeviceQaReport, parseInputText, assertBounded, MAX_JSON_CHARS, SOURCES,
} from './device_qa_report_v1.mjs';

export const MODULE_ID = 'device_qa_web_preview_v1';
export const MODULE_VERSION = '1.1.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure',
  deps: Object.freeze(['device_qa_report_v1', 'astra_device_qa_policy_v1']),
});
export { MAX_JSON_CHARS };

const STATUSES = new Set(['reported-pass', 'fail', 'incomplete', 'invalid']);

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

const invalidPreview = (reason = 'invalid-preview-input') => Object.freeze({
  schema: 'device-qa-report/v1', module: MODULE_ID, version: MODULE_VERSION,
  status: 'invalid', statusLabel: STATUS_LABEL.invalid,
  source: 'unverified-import', claimedSource: 'unknown',
  attested: false, finalPass: false, mergeAllowed: false, authorized: false,
  preview: true, criteria: null, measurements: null, provenance: null,
  rows: Object.freeze([]), unknownMetrics: Object.freeze([]),
  summary: Object.freeze({ passed: 0, failed: 0, missing: 0, optionalMissing: 0, unknown: 0 }),
  reasons: Object.freeze([reason]),
});

// provenance는 mapper가 만든 bounded 사본만 받는다. 깊이/노드 검사 후 JSON 사본으로 고정.
function sanitizeProvenance(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  try {
    assertBounded(p);
    const clean=(v)=>{ if(Array.isArray(v)) return v.map(clean);
      if(v&&typeof v==='object'){ const o={};
        for(const [k,x] of Object.entries(v)){
          if(['attested','finalPass','mergeAllowed','authorized','preview'].includes(k)) o[k]=k==='preview'?true:false;
          else if(k==='status'&&x==='reported-pass') o[k]='claimed-reported-pass';
          else o[k]=clean(x); } return o; } return v; };
    return Object.freeze(clean(JSON.parse(JSON.stringify(p))));
  } catch { return null; }
}

function downgrade(result, provenance) {
  if (!result || typeof result !== 'object' || !STATUSES.has(result.status)) {
    return invalidPreview();
  }
  const claimed = result.measurements && typeof result.measurements === 'object'
    ? result.measurements.source : null;
  const reasons = Array.isArray(result.reasons)
    ? result.reasons.filter((r) => typeof r === 'string' && r.length <= 256).slice(0, 128)
    : [];
  const status = result.status === 'reported-pass' ? 'unverified-preview' : result.status;
  if (result.status === 'reported-pass') reasons.push('unverified-import-preview');
  return Object.freeze({
    ...result,
    status,
    statusLabel: STATUS_LABEL[status] || status,
    rows: Object.freeze((result.rows || []).map((row) => Object.freeze({
      ...row, statusLabel: ROW_LABEL[row.status] || row.status,
    }))),
    source: 'unverified-import',
    claimedSource: SOURCES.includes(claimed) ? claimed : 'unknown',
    attested: false, finalPass: false, mergeAllowed: false, authorized: false,
    preview: true,
    provenance: sanitizeProvenance(provenance),
    reasons: Object.freeze(reasons),
  });
}

/**
 * 붙여넣은 policy/evidence JSON 문자열 → 미리보기 보고서 DTO.
 * 각 입력은 bounded 파싱(길이·깊이·노드 상한) 후 정본 단일 판정을 탄다.
 * opts.provenance: #635 mapper provenance(표시·내보내기 보존용, 판정 무관).
 * throw하지 않는다.
 */
export function previewDeviceQaJson(policyJson, evidenceJson, opts = {}) {
  try {
    if (typeof policyJson !== 'string' || typeof evidenceJson !== 'string'
      || policyJson.length > MAX_JSON_CHARS || evidenceJson.length > MAX_JSON_CHARS) {
      return invalidPreview();
    }
    const p = parseInputText(policyJson);
    const e = parseInputText(evidenceJson);
    if (!p.ok || !e.ok || p.combined || e.combined) return invalidPreview();
    return downgrade(buildDeviceQaReport(p.value, e.value), opts && opts.provenance);
  } catch {
    return invalidPreview();
  }
}

/**
 * 단일 붙여넣기 텍스트 → 미리보기. #635 export 보고서와 {policy,evidence} 합본을
 * 그대로 받는다(parseInputText 경유). throw하지 않는다.
 */
export function previewDeviceQaText(text) {
  try {
    const parsed = parseInputText(text);
    if (!parsed.ok) return invalidPreview('invalid-preview-input:' + (parsed.errors[0] || 'parse'));
    if (!parsed.combined || !parsed.policy || !parsed.evidence) return invalidPreview();
    return downgrade(buildDeviceQaReport(parsed.policy, parsed.evidence), parsed.provenance);
  } catch {
    return invalidPreview();
  }
}

/** UI 표시용 DTO: 문구·요약을 한곳에서 만든다(대시보드는 이 값만 렌더). */
export function toUiDto(report) {
  const s = (report && report.summary) || { passed: 0, failed: 0, missing: 0, optionalMissing: 0 };
  const rawStatus = report && report.status;
  const status = rawStatus === 'reported-pass' ? 'unverified-preview'
    : (STATUS_LABEL[rawStatus] ? rawStatus : 'invalid');
  return Object.freeze({
    status,
    statusLabel: STATUS_LABEL[status],
    summaryText: `기준 충족(미검증) ${s.passed} · 기준 미달 ${s.failed}`
      + ` · unknown(필수) ${s.missing} · unknown(선택) ${s.optionalMissing}`
      + ' · attested: false · finalPass: false · mergeAllowed: false · preview: true',
    rows: Object.freeze(((report && report.rows) || []).map((row) => Object.freeze({
      ...row, status: ROW_LABEL[row.status] ? row.status : 'unknown',
      statusLabel: ROW_LABEL[row.status] || ROW_LABEL.unknown,
    }))),
  });
}
