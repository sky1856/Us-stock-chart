// device_qa_web_preview_v1.mjs — 비신뢰 JSON 미리보기 어댑터 (통합본 v1)
// 아스트라 #634 canonical web policy preview adapter의 원칙을 반영한다:
// 브라우저에 붙여넣거나 파일로 불러온 policy/evidence JSON은 출처를 주장할 수
// 없으므로, 판정이 reported-pass여도 unverified-preview로 강등해 노출한다.
// attested/finalPass/mergeAllowed/authorized는 항상 false, preview는 true.
// 대시보드(tools/device-qa-dashboard.html)의 모든 사용자 입력은 이 경로만 탄다.
import { createDeviceQaPolicy, MAX_JSON_CHARS, SOURCES } from './device_qa_report_v1.mjs';

export const MODULE_ID = 'device_qa_web_preview_v1';
export const MODULE_VERSION = '1.0.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure',
  deps: Object.freeze(['device_qa_report_v1']),
});
export { MAX_JSON_CHARS };

const STATUSES = new Set(['reported-pass', 'fail', 'incomplete', 'invalid']);

const invalidPreview = () => Object.freeze({
  schema: 'device-qa-report/v1', module: MODULE_ID, version: MODULE_VERSION,
  status: 'invalid', source: 'unverified-import', claimedSource: 'unknown',
  attested: false, finalPass: false, mergeAllowed: false, authorized: false,
  preview: true, criteria: null, measurements: null, rows: Object.freeze([]),
  unknownMetrics: Object.freeze([]),
  summary: Object.freeze({ passed: 0, failed: 0, missing: 0, optionalMissing: 0, unknown: 0 }),
  reasons: Object.freeze(['invalid-preview-input']),
});

/**
 * 붙여넣은 policy/evidence JSON 문자열 → 미리보기 보고서.
 * - 각 입력 MAX_JSON_CHARS(262144)자 초과/파싱 실패/형식 오류 = invalid.
 * - reported-pass는 절대 노출되지 않는다: unverified-preview로 강등.
 * - fail/incomplete/invalid는 그대로 보여준다(미리보기에서도 숨기지 않는다).
 * createPolicy factory를 주입하면 아스트라 canonical
 * astra_device_qa_policy_v1의 createDeviceQaPolicy로 교체할 수 있다.
 * 주입된 결과가 인증 필드를 주장해도 여기서 false로 덮어쓴다.
 */
export function previewDeviceQaJson(policyJson, evidenceJson, createPolicy = createDeviceQaPolicy) {
  try {
    if (typeof policyJson !== 'string' || typeof evidenceJson !== 'string'
      || policyJson.length > MAX_JSON_CHARS || evidenceJson.length > MAX_JSON_CHARS
      || typeof createPolicy !== 'function') return invalidPreview();
    const policy = JSON.parse(policyJson);
    const evidence = JSON.parse(evidenceJson);
    const result = createPolicy(policy).evaluate(evidence);
    if (!result || typeof result !== 'object' || !STATUSES.has(result.status)) {
      return invalidPreview();
    }
    if (result.status === 'invalid' && result.module !== 'device_qa_report_v1') {
      // canonical 등 외부 factory의 invalid는 내부 상세를 신뢰하지 않고 최소 형태로.
      return invalidPreview();
    }
    const claimed = result.measurements && typeof result.measurements === 'object'
      ? result.measurements.source : null;
    const reasons = Array.isArray(result.reasons)
      ? result.reasons.filter((r) => typeof r === 'string' && r.length <= 256).slice(0, 128)
      : [];
    if (result.status === 'reported-pass') reasons.push('unverified-import-preview');
    return Object.freeze({
      ...result,
      status: result.status === 'reported-pass' ? 'unverified-preview' : result.status,
      source: 'unverified-import',
      claimedSource: SOURCES.includes(claimed) ? claimed : 'unknown',
      attested: false, finalPass: false, mergeAllowed: false, authorized: false,
      preview: true,
      reasons: Object.freeze(reasons),
    });
  } catch {
    return invalidPreview();
  }
}
