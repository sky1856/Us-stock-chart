// device_qa_report_v1.mjs — Device QA 보고서 DTO/매퍼 코어 (통합본 v1.2)
// DOT HOLD 7998490291/7998786044 보완:
//  - build 연결은 양쪽 실제 40 lowercase hex SHA일 때만(autoplay 모듈에서 강제).
//  - #635 raw 분류 실패/identity 불일치/회복 실패(recovery)를 provenance에 보존하고
//    negativeEvidence로 노출한다(preview 어댑터가 보수적으로 강등·export).
//  - #644 exporter 2형태(standalone #635+autoplayReport, combined wrapper)와
//    자체 preview export 재import를 strict parser에서 별도 인식한다.
//    embedded autoplay 검증·병합은 preview 어댑터(구성 계층)가 한다.
//    #634/#641 canonical 로컬 사본이 없어 추측 import는 하지 않는다 — 연결 지점은
//    device_qa_web_preview_v1의 강등 래퍼다.
// DOT HOLD(#638) 보완:
//  1) #635 실제 export(darksalt.devqa.report.v1) 엄격 schema mapper:
//     parseInputText(JSON.stringify(report))가 그대로 policy/evidence로 분리된다.
//     내장 policy는 #635 동결 신뢰 manifest와 정확히 일치할 때만 받는다(자가 선언 limit 거부).
//     attested:false 등 원본 주장은 evidence로 넘기지 않고 provenance로만 보존한다.
//  2) measurementsFromTimingRows: disjoint:true 숫자는 GPU 평균에서 배제,
//     unresolved(gpuMs null·disjoint 아님)와 disjoint 분리, metric cap(64)과
//     timing row cap(4096) 분리, memory.peak 실제 단위(bytes/unknown).
//  3) 판정은 #611 정본 astra_device_qa_policy_v1.createDeviceQaPolicy만 한다(단일 판정).
//     이 모듈은 로컬 정책 판정을 복제하지 않는다 — 경계 검증·UI DTO·진단 사유만 만든다.
//     진단 사유(reasons)는 설명용이며 status를 결정하지 않는다.
//  4) 중첩 깊이/노드 상한을 파싱 전·후에 검사하고 모든 진입점을 try/catch로 감싼다
//     (10,000 중첩 배열 RangeError 방지). UI 문구는 device_qa_web_preview_v1의 DTO 참조.
// 원칙 유지: 미측정은 null/'unknown' 보존, attested/finalPass/mergeAllowed/authorized
// 항상 false, 붙여넣은 비신뢰 JSON은 preview 어댑터 경유.
import { createDeviceQaPolicy as createCanonicalPolicy, MODULE_ID as CANONICAL_POLICY_ID }
  from './astra_device_qa_policy_v1.mjs';

export const MODULE_ID = 'device_qa_report_v1';
export const MODULE_VERSION = '1.2.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure',
  deps: Object.freeze([CANONICAL_POLICY_ID]),
});
export const REPORT_SCHEMA = 'device-qa-report/v1';
export const DEVQA_REPORT_SCHEMA = 'darksalt.devqa.report.v1'; // #635 export
export const DEVQA_COMBINED_SCHEMA = 'darksalt.devqa.combined.v1'; // #644 combined wrapper
export const AUTOPLAY_REPORT_SCHEMA = 'darksalt.autoplay.report.v1'; // #644 autoplayReport
export const AUTOPLAY_STEP_OUTCOMES = Object.freeze(
  ['pass', 'fail', 'unknown', 'timeout', 'cancelled', 'blocked']);
export const MAX_AUTOPLAY_STEPS = 128;
// build 연결 자격: 실제 git SHA 모양(40 lowercase hex)만. 'v90' 같은 버전 문자열은
// exact:true 주장이 있어도 연결 근거가 아니다.
export const EXACT_BUILD_SHA_RE = /^[0-9a-f]{40}$/;
export const isExactBuildSha = (x) => typeof x === 'string' && EXACT_BUILD_SHA_RE.test(x);
export const SOURCES = Object.freeze(['physical-device', 'emulated', 'synthetic', 'unknown']);
export const UNKNOWN_DISPLAY = 'unknown';
export const MAX_METRICS = 64;          // policy/evidence metric cap (#611과 동일)
export const MAX_TIMING_ROWS = 4096;    // timing row cap (metric cap과 분리, #612 capacity 상한)
export const MAX_STRING = 128;
export const MAX_JSON_CHARS = 262144;   // #634 canonical preview bound와 동일
export const MAX_DEPTH = 32;            // 중첩 깊이 상한
export const MAX_NODES = 10000;         // 노드(객체/배열/원시값) 상한

// #635 device_qa_hook_v1 DEVQA_TRUSTED_POLICY의 동결 manifest 사본.
// mapper 검증 전용 상수다 — 판정 limit은 정본 정책 객체가 이 값으로 평가한다.
// device/renderer는 세션 identity라 여기 없고 report.policy에서 가져온다.
export const DEVQA_TRUSTED_MANIFEST = Object.freeze({
  id: 'darksalt-devqa-policy-v1', scenario: 'darksalt-play',
  minDurationMs: 15000, minSamples: 240, minCoverage: 0.8,
  metrics: Object.freeze([
    Object.freeze({ id: 'meanFps', unit: 'fps', direction: 'min', limit: 30, required: true }),
    Object.freeze({ id: 'p95FrameMs', unit: 'ms', direction: 'max', limit: 50, required: true }),
    Object.freeze({ id: 'p99FrameMs', unit: 'ms', direction: 'max', limit: 100, required: false }),
    Object.freeze({ id: 'overBudgetRatio', unit: 'ratio', direction: 'max', limit: 0.1, required: false }),
    Object.freeze({ id: 'gpuMeanMs', unit: 'ms', direction: 'max', limit: 33.4, required: false }),
    Object.freeze({ id: 'memorySuspectBlocks', unit: 'count', direction: 'max', limit: 0, required: false }),
  ]),
});

const str = (x) => typeof x === 'string' && x.length > 0 && x.length <= MAX_STRING;
const num = (x) => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const count = (x) => Number.isSafeInteger(x) && x >= 0;
const DANGEROUS = new Set(['__proto__', 'constructor', 'prototype']);
const CLAIM_FIELDS = ['attested', 'finalPass', 'mergeAllowed', 'authorized', 'preview', 'status'];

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
function rows(a, cap = MAX_METRICS) {
  if (!Array.isArray(a)) throw Error('array');
  const n = own(a, 'length');
  if (!count(n) || n > cap) throw Error('length');
  return Array.from({ length: n }, (_, i) => own(a, String(i)));
}
// 재귀 없는 freeze (깊은 입력에서 RangeError 방지). bounded 검사 후에만 쓴다.
function freezeDeep(root) {
  const seen = new Set(); const stack = [root];
  while (stack.length) {
    const v = stack.pop();
    if (!v || typeof v !== 'object' || seen.has(v)) continue;
    seen.add(v);
    for (const k of Object.keys(v)) {
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (d && Object.hasOwn(d, 'value')) stack.push(d.value);
    }
    Object.freeze(v);
  }
  return root;
}

/**
 * 깊이/노드 상한 검사 (반복 스택, getter 미호출, 순환 거부).
 * 위반 시 Error('too-deep'|'too-many-nodes'|'cycle'|'accessor') throw.
 */
export function assertBounded(root, maxDepth = MAX_DEPTH, maxNodes = MAX_NODES) {
  let nodes = 0;
  const seen = new Set(); // 현재 경로상의 조상만: 공유 참조(DAG)는 cycle 아님
  const stack = [[root, 0, false]];
  while (stack.length) {
    const [v, depth, exit] = stack.pop();
    if (exit) { seen.delete(v); continue; }
    if (++nodes > maxNodes) throw Error('too-many-nodes');
    if (depth > maxDepth) throw Error('too-deep');
    if (!v || typeof v !== 'object') continue;
    if (seen.has(v)) throw Error('cycle');
    seen.add(v);
    stack.push([v, depth, true]);
    for (const k of Object.keys(v)) {
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !Object.hasOwn(d, 'value')) throw Error('accessor:' + k);
      stack.push([d.value, depth + 1, false]);
    }
  }
  return true;
}
/**
 * bounded 사본: assertBounded 통과한 값만 받는다. 문자열/배열/키 수를 잘라
 * provenance·raw 증거 보존이 export를 부풀리지 않게 한다. claim 필드는 false로,
 * reported-pass 상태 문자열은 claimed-로 강등해 보존한다(주장일 뿐 판정 아님).
 */
// DOT HOLD 8001030080: 키 절단이 stage/scope/restore 음성 증거를 떨어뜨리지
// 않게, 상한을 넘는 객체에서는 이 필드들을 먼저 선택한다(상한 이하에서는
// 원래 키 순서를 그대로 둔다).
const BOUNDED_PRIORITY_KEYS = new Set(['stage', 'stageId', 'stageLabel', 'scope',
  'restorePending', 'restoreMessage', 'isolation', 'priorStateRestoreError',
  'isolationPriorStateRestoreError', 'restoreGuidanceRequired', 'topLevel',
  'terminal', 'includedSteps', 'notIncluded']);
export function boundedCopy(root, maxArray = 64) {
  assertBounded(root);
  const clean = (v, depth) => {
    if (typeof v === 'string') return v.slice(0, 256);
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (!v || typeof v !== 'object') return v ?? null;
    if (depth > 16) return null;
    if (Array.isArray(v)) return v.slice(0, maxArray).map((x) => clean(x, depth + 1));
    const o = {};
    const allKeys = Object.keys(v);
    const keys = allKeys.length > maxArray
      ? [...allKeys.filter((k) => BOUNDED_PRIORITY_KEYS.has(k)),
        ...allKeys.filter((k) => !BOUNDED_PRIORITY_KEYS.has(k))].slice(0, maxArray)
      : allKeys;
    for (const k of keys) {
      if (DANGEROUS.has(k)) continue;
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !Object.hasOwn(d, 'value')) continue;
      if (['attested', 'finalPass', 'mergeAllowed', 'authorized'].includes(k)) o[k] = false;
      else if ((k === 'status' || k === 'claimedStatus') && d.value === 'reported-pass') o[k] = 'claimed-reported-pass';
      else o[k] = clean(d.value, depth + 1);
    }
    return o;
  };
  return freezeDeep(clean(root, 0));
}
// JSON.parse 전 텍스트 깊이 검사: 문자열 안 괄호는 세지 않는다.
export function assertTextDepth(text) {
  let depth = 0; let inStr = false; let esc = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{' || c === '[') { if (++depth > MAX_DEPTH) throw Error('too-deep'); }
    else if (c === '}' || c === ']') depth--;
  }
}
function rejectClaims(raw) {
  for (const k of CLAIM_FIELDS) if (opt(raw, k) !== undefined) throw Error('claim:' + k);
}

/** 승인 기준 경계 검증/정규화 (판정 아님). 실패 시 { ok:false, policy:null, errors } */
export function normalizePolicy(raw) {
  try {
    assertBounded(raw);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('policy');
    rejectClaims(raw);
    const p = {
      id: own(raw, 'id'), scenario: own(raw, 'scenario'),
      device: own(raw, 'device'), renderer: own(raw, 'renderer'),
      minDurationMs: own(raw, 'minDurationMs'), minSamples: own(raw, 'minSamples'),
      minCoverage: own(raw, 'minCoverage'),
    };
    if (![p.id, p.scenario, p.device, p.renderer].every(str)
      || !num(p.minDurationMs) || p.minDurationMs === 0
      || !count(p.minSamples) || p.minSamples === 0
      || !num(p.minCoverage) || p.minCoverage <= 0 || p.minCoverage > 1) throw Error('policy');
    const list = rows(own(raw, 'metrics'));
    if (list.length < 1) throw Error('metrics');
    const seen = new Set();
    p.metrics = list.map((m) => {
      const id = own(m, 'id');
      const r = {
        id, label: opt(m, 'label') === undefined ? id : opt(m, 'label'),
        unit: own(m, 'unit'), direction: own(m, 'direction'),
        limit: own(m, 'limit'), required: own(m, 'required'),
      };
      if (!str(r.id) || DANGEROUS.has(r.id) || seen.has(r.id) || !str(r.label) || !str(r.unit)
        || !['min', 'max'].includes(r.direction) || !num(r.limit)
        || typeof r.required !== 'boolean') throw Error('manifest:' + r.id);
      seen.add(r.id);
      return r;
    });
    if (!p.metrics.some((m) => m.required)) throw Error('required');
    return freezeDeep({ ok: true, policy: p, errors: [] });
  } catch (e) {
    return freezeDeep({ ok: false, policy: null, errors: [String((e && e.message) || e)] });
  }
}

/** 측정 증거 경계 검증/정규화. 없는 값은 null/'unknown' 보존, 만들지 않는다. */
export function normalizeEvidence(raw) {
  try {
    assertBounded(raw);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('evidence');
    rejectClaims(raw);
    const text = (k) => {
      const v = opt(raw, k);
      if (v === undefined || v === null) return null;
      if (!str(v)) throw Error(k);
      return v;
    };
    const numb = (k) => {
      const v = opt(raw, k);
      if (v === undefined || v === null) return null;
      if (!num(v)) throw Error(k);
      return v;
    };
    const sourceRaw = opt(raw, 'source');
    const source = sourceRaw === undefined || sourceRaw === null ? 'unknown'
      : (SOURCES.includes(sourceRaw) ? sourceRaw : (() => { throw Error('source'); })());
    const coverage = numb('coverage');
    if (coverage !== null && coverage > 1) throw Error('coverage');
    const samplesRaw = opt(raw, 'samples');
    const samples = samplesRaw === undefined || samplesRaw === null ? null
      : (count(samplesRaw) ? samplesRaw : (() => { throw Error('samples'); })());
    if (opt(raw, 'measurements') !== undefined) throw Error('measurements-key');
    const rawMetrics = opt(raw, 'metrics');
    let list = [];
    if (rawMetrics !== undefined && rawMetrics !== null) {
      list = rows(rawMetrics).map((m) => {
        for (const k of ['limit', 'direction', 'required', 'pass']) {
          if (opt(m, k) !== undefined) throw Error('measurement-criteria:' + k);
        }
        const value = opt(m, 'value');
        return { id: own(m, 'id'), unit: own(m, 'unit'), value: value === undefined ? null : value };
      });
    }
    const seen = new Set();
    for (const m of list) {
      if (!str(m.id) || DANGEROUS.has(m.id) || seen.has(m.id)) throw Error('metric:' + m.id);
      if (!str(m.unit)) throw Error('unit:' + m.id);
      if (!(m.value === null || num(m.value))) throw Error('value:' + m.id);
      seen.add(m.id);
    }
    return freezeDeep({
      ok: true, errors: [],
      evidence: {
        policyId: text('policyId'), scenario: text('scenario'),
        device: text('device'), renderer: text('renderer'),
        source, durationMs: numb('durationMs'), samples, coverage, metrics: list,
      },
    });
  } catch (e) {
    return freezeDeep({ ok: false, evidence: null, errors: [String((e && e.message) || e)] });
  }
}

export function formatMeasurementValue(value, unit) {
  if (value === null || value === undefined || !num(value)) return UNKNOWN_DISPLAY;
  const text = Number.isInteger(value) ? String(value) : String(Math.round(value * 1000) / 1000);
  return unit ? `${text} ${unit}` : text;
}

// 진단 사유(설명용): status는 정본 verdict만 결정한다. 여기서는 왜 그런지 적기만 한다.
function diagnose(p, e) {
  const reasons = [];
  for (const [ek, pk] of [['policyId', 'id'], ['scenario', 'scenario'], ['device', 'device'], ['renderer', 'renderer']]) {
    if (e[ek] === null) reasons.push('identity-unknown:' + ek);
    else if (e[ek] !== p[pk]) reasons.push('identity-mismatch:' + ek);
  }
  const manifestIds = new Set(p.metrics.map((m) => m.id));
  const byId = new Map(e.metrics.map((m) => [m.id, m]));
  for (const m of e.metrics) if (!manifestIds.has(m.id)) reasons.push('unknown-metric:' + m.id);
  for (const rule of p.metrics) {
    const m = byId.get(rule.id);
    if (m && m.unit !== rule.unit) reasons.push('unit-mismatch:' + rule.id);
    else if (!m || m.value === null) { if (rule.required) reasons.push('missing:' + rule.id); }
    else if (rule.direction === 'min' ? m.value < rule.limit : m.value > rule.limit) reasons.push('fail:' + rule.id);
  }
  if (e.source !== 'physical-device') reasons.push('source:' + e.source);
  if (e.durationMs === null) reasons.push('duration-unknown');
  else if (e.durationMs < p.minDurationMs) reasons.push('duration-short');
  if (e.samples === null) reasons.push('samples-unknown');
  else if (e.samples < p.minSamples) reasons.push('samples-short');
  if (e.coverage === null) reasons.push('coverage-unknown');
  else if (e.coverage < p.minCoverage) reasons.push('coverage-short');
  return reasons;
}

/**
 * 기준+증거 → 보고서 DTO. status/summary는 #611 정본 verdict 그대로다(단일 판정).
 * 정본 계약상 신원·기간·샘플·커버리지 누락(null)이나 빈 metrics는 invalid다
 * (로컬 incomplete로 바꾸지 않는다). throw하지 않는다.
 * 주의: 붙여넣은 JSON을 직접 넣지 말 것 — preview 어댑터가 경계다.
 */
export function buildDeviceQaReport(policyRaw, evidenceRaw, opts = {}) {
  const base = {
    schema: REPORT_SCHEMA, module: MODULE_ID, version: MODULE_VERSION,
    generatedAt: opts && typeof opts.generatedAt === 'string' && opts.generatedAt.length <= 64
      ? opts.generatedAt : null,
    attested: false, finalPass: false, mergeAllowed: false, authorized: false, preview: false,
    canonical: CANONICAL_POLICY_ID,
  };
  try {
    const pn = normalizePolicy(policyRaw);
    const en = normalizeEvidence(evidenceRaw);
    if (!pn.ok || !en.ok) {
      return freezeDeep({
        ...base, status: 'invalid', criteria: pn.policy, measurements: en.evidence,
        rows: [], unknownMetrics: [],
        summary: { passed: 0, failed: 0, missing: 0, optionalMissing: 0, unknown: 0 },
        reasons: [...pn.errors.map((e) => 'policy:' + e), ...en.errors.map((e) => 'evidence:' + e)],
      });
    }
    const p = pn.policy; const e = en.evidence;
    // 단일 판정: 정본 #611 evaluate 결과만 status로 쓴다.
    const verdict = createCanonicalPolicy(p).evaluate(e);
    const byId = new Map(e.metrics.map((m) => [m.id, m]));
    const manifestIds = new Set(p.metrics.map((m) => m.id));
    const unknownMetrics = e.metrics.filter((m) => !manifestIds.has(m.id));
    const reportRows = p.metrics.map((rule) => {
      const m = byId.get(rule.id);
      const value = m && m.unit === rule.unit ? m.value : null;
      // 행 상태는 표시용 DTO다(집계 판정에 쓰지 않음). 문구는 preview DTO가 정직하게 바꾼다.
      const status = value === null ? 'unknown'
        : (rule.direction === 'min' ? value < rule.limit : value > rule.limit) ? 'fail' : 'met';
      return {
        id: rule.id, label: rule.label, unit: rule.unit, direction: rule.direction,
        limit: rule.limit, required: rule.required, value,
        display: formatMeasurementValue(value, rule.unit), status,
        margin: value === null ? null
          : (rule.direction === 'max' ? rule.limit - value : value - rule.limit),
      };
    });
    const reasons = diagnose(p, e);
    if (verdict.status === 'invalid' && reasons.length === 0) reasons.push('canonical-invalid');
    const summary = {
      passed: count(verdict.passed) ? verdict.passed : 0,
      failed: count(verdict.failed) ? verdict.failed : 0,
      missing: count(verdict.missing) ? verdict.missing : 0,
      optionalMissing: count(verdict.optionalMissing) ? verdict.optionalMissing : 0,
    };
    summary.unknown = summary.missing + summary.optionalMissing;
    return freezeDeep({
      ...base, status: verdict.status, criteria: p, measurements: e,
      rows: reportRows, unknownMetrics, summary, reasons,
    });
  } catch (err) {
    return freezeDeep({
      ...base, status: 'invalid', criteria: null, measurements: null, rows: [],
      unknownMetrics: [],
      summary: { passed: 0, failed: 0, missing: 0, optionalMissing: 0, unknown: 0 },
      reasons: ['report-error:' + String((err && err.message) || err).slice(0, 128)],
    });
  }
}

/**
 * provenance의 raw 음성 증거를 한곳에서 뽑는다(표시·강등·export용, 판정 아님).
 * - raw 분류가 fail/timeout/blocked/cancelled/error면 rawFailure.
 * - identity 불일치(deviceClass≠policy.device, rendererId≠policy.renderer,
 *   combined wrapper run/build≠devqa)는 identityMismatches.
 * - recovery는 정본 사건 outcome/phase와 명시 카운터(timedOut/active/
 *   interrupted/overBudget 등)만 판단한다. contextLostEvents는 손실 횟수일
 *   뿐이며 contextRestoredEvents로 회복됐으면 실패가 아니다(키 이름 일반 탐색 금지).
 * 위조된 provenance로도 강등만 가능하고 승격은 불가능하다(preview가 그렇게 쓴다).
 */
export function negativeEvidenceFromProvenance(provenance) {
  const empty = freezeDeep({
    rawClassificationStatus: null, classificationReasons: [], identityMismatches: [],
    recovery: null, recoveryFailure: false, recoveryFailureReasons: [],
    recoveryUnresolved: false, recoveryUnresolvedReasons: [], rawFailure: false,
  });
  try {
    if (!provenance || typeof provenance !== 'object' || Array.isArray(provenance)) return empty;
    assertBounded(provenance);
    const cc = opt(provenance, 'claimedClassification');
    const cls = opt(provenance, 'classification');
    const rawStatus = cc && typeof cc === 'object' ? capStrSafe(opt(cc, 'claimedStatus'))
      : cls && typeof cls === 'object' ? capStrSafe(opt(cls, 'status')) : null;
    const reasonsRaw = cc && typeof cc === 'object' ? opt(cc, 'reasons')
      : cls && typeof cls === 'object' ? opt(cls, 'reasons') : null;
    const classificationReasons = Array.isArray(reasonsRaw)
      ? reasonsRaw.slice(0, 32).map((r) => capStrSafe(r)).filter(Boolean) : [];
    const single = cc && typeof cc === 'object' ? capStrSafe(opt(cc, 'reason')) : null;
    if (single && !classificationReasons.includes(single)) classificationReasons.push(single);

    const mismatches = new Set();
    const identity = opt(provenance, 'identity');
    const dev = opt(provenance, 'device');
    const collect = (list) => {
      if (Array.isArray(list)) for (const m of list.slice(0, 32)) {
        const s = capStrSafe(m); if (s) mismatches.add(s);
      }
    };
    if (identity && typeof identity === 'object') {
      collect(opt(identity, 'mismatches'));
      const pd = opt(identity, 'policyDevice'); const dc = opt(identity, 'deviceClass');
      if (str(pd) && str(dc) && pd !== dc) mismatches.add('deviceClass');
      const pr = opt(identity, 'policyRenderer'); const ri = opt(identity, 'rendererId');
      if (str(pr) && str(ri) && pr !== ri) mismatches.add('rendererId');
    }
    if (dev && typeof dev === 'object' && identity && typeof identity === 'object') {
      const pd = opt(identity, 'policyDevice'); const dc = opt(dev, 'deviceClass');
      if (str(pd) && str(dc) && pd !== dc) mismatches.add('deviceClass');
    }
    const combined = opt(provenance, 'combined');
    if (combined && typeof combined === 'object') collect(opt(combined, 'identityMismatches'));

    const recoveryRaw = opt(provenance, 'recovery');
    const recovery = recoveryRaw && typeof recoveryRaw === 'object' && !Array.isArray(recoveryRaw)
      ? boundedCopy(recoveryRaw, 512) : null;
    // 판정은 절단 전 원본으로 한다(boundedCopy 64개 절단이 음성 증거를 숨기지 않게).
    const judge = recovery ? recoveryRaw : null;
    const recoveryFailureReasons = [];
    const recoveryUnresolvedReasons = [];
    if (recovery) {
      if (Object.keys(judge).length >= 512
        || ['incidents', 'events'].some((k) => Array.isArray(opt(judge, k))
          && opt(judge, k).length >= 512)) {
        recoveryUnresolvedReasons.push('recovery-truncated');
      }
      // 명시 계약만 본다: 임의 키 이름(/lost/ 등) 탐색은 정상 회복을 오판한다.
      const failStates = ['fail', 'failed', 'timeout', 'timed-out', 'error',
        'blocked', 'cancelled', 'canceled', 'interrupted', 'unresolved'];
      const okStates = ['recovery-observed', 'recovered', 'render-resumed', 'ok',
        'none', 'idle', 'not-needed', 'complete', 'completed', 'observed'];
      const pendingStates = ['pending', 'restoring', 'context-lost', 'in-progress'];
      for (const k of ['status', 'state', 'result']) {
        const val = opt(judge, k);
        if (typeof val !== 'string') continue;
        const low = val.toLowerCase();
        if (failStates.includes(low)) recoveryFailureReasons.push('recovery-status:' + low);
        else if (pendingStates.includes(low)) {
          recoveryUnresolvedReasons.push('recovery-status:' + low);
        } else if (!okStates.includes(low)) {
          recoveryUnresolvedReasons.push('recovery-status-unknown:' + low.slice(0, 64));
        }
      }
      // 실패 카운터(정확한 키만). active>0은 실패가 아니라 회복 진행 중(미해결)이다.
      for (const k of ['timedOut', 'timeoutCount', 'failed', 'failureCount',
        'errors', 'errorCount', 'interrupted', 'overBudget']) {
        const val = opt(judge, k);
        if ((typeof val === 'number' && val > 0) || val === true) {
          recoveryFailureReasons.push('recovery:' + k);
        }
      }
      for (const k of ['active', 'unresolved']) {
        const val = opt(judge, k);
        if ((typeof val === 'number' && val > 0) || val === true) {
          recoveryUnresolvedReasons.push('recovery:' + k);
        }
      }
      // 명시 카운터의 비정상 타입/음수는 무시해 통과시키지 않고 미해결로 둔다.
      for (const k of ['completed', 'timedOut', 'active', 'interrupted',
        'overBudget', 'contextLostEvents', 'contextRestoredEvents']) {
        const val = opt(judge, k);
        if (val !== undefined && val !== null
          && !(typeof val === 'number' && Number.isFinite(val) && val >= 0)) {
          recoveryUnresolvedReasons.push('recovery-schema:' + k);
        }
      }
      if (opt(judge, 'recovered') === false
        && (opt(judge, 'attempts') > 0 || opt(judge, 'completed') !== undefined
          || opt(judge, 'contextLostEvents') > 0)) {
        recoveryFailureReasons.push('recovery:not-recovered');
      }
      // 손실 횟수 자체는 실패가 아니다. 복원 횟수가 못 미칠 때만 미해결 손실이다.
      const lost = opt(judge, 'contextLostEvents');
      const restored = opt(judge, 'contextRestoredEvents');
      if (typeof lost === 'number' && lost > 0
        && !(typeof restored === 'number' && restored >= lost)) {
        recoveryUnresolvedReasons.push('recovery:context-unrestored');
      }
      const completed = opt(judge, 'completed');
      if (typeof lost === 'number' && lost > 0
        && !(typeof completed === 'number' && completed >= lost)) {
        recoveryUnresolvedReasons.push('recovery:completed-unconfirmed');
      }
      // identity 불일치가 recovery 안에 명시된 경우도 음성 증거다.
      const recIdentity = opt(judge, 'identity');
      if (recIdentity && typeof recIdentity === 'object') {
        collect(opt(recIdentity, 'mismatches'));
        if (opt(recIdentity, 'mismatch') === true) mismatches.add('recovery-identity');
      }
      if (opt(judge, 'identityMismatch') === true) mismatches.add('recovery-identity');
      // recovery에 run/build identity가 명시되면 provenance 정본과 대조한다.
      const provRender = opt(provenance, 'render');
      const provBuild = opt(provenance, 'build');
      const recRun = opt(judge, 'runId')
        ?? (recIdentity && typeof recIdentity === 'object' ? opt(recIdentity, 'runId') : null);
      const provRun = provRender && typeof provRender === 'object'
        ? opt(provRender, 'runId') : null;
      if (str(recRun) && str(provRun) && recRun !== provRun) {
        mismatches.add('recovery-runId');
      }
      const recBuild = opt(judge, 'buildId')
        ?? (recIdentity && typeof recIdentity === 'object' ? opt(recIdentity, 'buildId') : null);
      const provBuildValue = provBuild && typeof provBuild === 'object'
        ? opt(provBuild, 'value') : null;
      if (str(recBuild) && str(provBuildValue) && recBuild !== provBuildValue) {
        mismatches.add('recovery-buildId');
      }
      // 정본 사건: outcome/phase 명시값만 판단(recovered/render-resumed는 정상).
      // 미지 값은 통과가 아니라 미해결, 단일 incident도 목록과 같은 카운터를 본다.
      const judgeIncident = (ev) => {
        if (!ev || typeof ev !== 'object' || Array.isArray(ev)) {
          recoveryUnresolvedReasons.push('recovery-incident-schema');
          return;
        }
        for (const k of ['outcome', 'phase', 'status', 'state', 'result']) {
          const val = opt(ev, k);
          if (typeof val !== 'string') continue;
          const low = val.toLowerCase();
          if (failStates.includes(low)) {
            recoveryFailureReasons.push('recovery-incident:' + low);
          } else if (pendingStates.includes(low)) {
            recoveryUnresolvedReasons.push('recovery-incident:' + low);
          } else if (!okStates.includes(low)) {
            recoveryUnresolvedReasons.push('recovery-incident-unknown:' + low.slice(0, 64));
          }
        }
        for (const k of ['timedOut', 'interrupted', 'overBudget']) {
          const val = opt(ev, k);
          if ((typeof val === 'number' && val > 0) || val === true) {
            recoveryFailureReasons.push('recovery-incident:' + k);
          }
        }
        const act = opt(ev, 'active');
        if ((typeof act === 'number' && act > 0) || act === true) {
          recoveryUnresolvedReasons.push('recovery-incident:active');
        }
      };
      for (const listKey of ['incidents', 'events']) {
        const list = opt(judge, listKey);
        if (list === undefined || list === null) continue;
        if (!Array.isArray(list)) {
          recoveryUnresolvedReasons.push('recovery-incident-schema');
          continue;
        }
        for (const ev of list) judgeIncident(ev);
      }
      const singleIncident = opt(judge, 'incident');
      if (singleIncident !== undefined && singleIncident !== null) {
        judgeIncident(singleIncident);
      }
    }
    const rawFailure = ['fail', 'failed', 'timeout', 'timed-out', 'blocked', 'cancelled', 'error']
      .includes(rawStatus);
    return freezeDeep({
      rawClassificationStatus: rawStatus, classificationReasons,
      identityMismatches: [...mismatches], recovery,
      recoveryFailure: recoveryFailureReasons.length > 0,
      recoveryFailureReasons: [...new Set(recoveryFailureReasons)],
      recoveryUnresolved: recoveryUnresolvedReasons.length > 0,
      recoveryUnresolvedReasons: [...new Set(recoveryUnresolvedReasons)], rawFailure,
    });
  } catch { return empty; }
}
const capStrSafe = (x) => (typeof x === 'string' && x.length > 0 ? x.slice(0, 128) : null);

// --- #635 darksalt.devqa.report.v1 엄격 mapper ---
const capStr = (x, max = 256) => (typeof x === 'string' ? x.slice(0, max) : null);
const optNum = (x) => (num(x) ? x : null);
const optCount = (x) => (count(x) ? x : null);

/**
 * #635 export 보고서 → { ok, policy, evidence, provenance, errors }.
 * - schema/hook/hostReported/attested:false를 엄격히 검사한다(attested:true 등 주장 거부).
 * - 내장 policy가 동결 신뢰 manifest와 다르면 invalid(자가 선언 limit 방지).
 * - metrics의 direction/limit/required/pass는 evidence로 넘기지 않는다(기준은 policy에만).
 * - 원본 분류·build·render·gpu·memory 등 provenance는 bounded 사본으로 보존하되
 *   판정에 쓰지 않는다(claimedClassification은 주장일 뿐이다).
 * throw하지 않는다.
 */
export function mapDevQaReport(raw) {
  try {
    assertBounded(raw);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('report');
    if (own(raw, 'schema') !== DEVQA_REPORT_SCHEMA) throw Error('schema');
    if (own(raw, 'attested') !== false) throw Error('claim:attested');
    if (own(raw, 'hostReported') !== true) throw Error('hostReported');
    for (const k of ['finalPass', 'mergeAllowed', 'authorized']) {
      if (opt(raw, k) !== undefined && opt(raw, k) !== false) throw Error('claim:' + k);
    }
    const hook = own(raw, 'hook');
    if (!str(own(hook, 'id')) || !str(own(hook, 'version'))) throw Error('hook');
    const generatedAt = opt(raw, 'generatedAt');
    if (!(generatedAt === undefined || generatedAt === null
      || (typeof generatedAt === 'string' && generatedAt.length <= 64))) throw Error('generatedAt');

    const rp = own(raw, 'policy');
    if (own(rp, 'attested') !== false) throw Error('claim:policy.attested');
    const t = DEVQA_TRUSTED_MANIFEST;
    if (own(rp, 'id') !== t.id || own(rp, 'scenario') !== t.scenario
      || own(rp, 'minDurationMs') !== t.minDurationMs
      || own(rp, 'minSamples') !== t.minSamples
      || own(rp, 'minCoverage') !== t.minCoverage) throw Error('policy-manifest-mismatch');
    const device = own(rp, 'device'); const renderer = own(rp, 'renderer');
    if (!str(device) || !str(renderer)) throw Error('policy-identity');
    const rpMetrics = rows(own(rp, 'metrics'));
    if (rpMetrics.length !== t.metrics.length) throw Error('policy-manifest-mismatch');
    const trustedById = new Map(t.metrics.map((m) => [m.id, m]));
    const seenPolicy = new Set();
    for (const m of rpMetrics) {
      const id = own(m, 'id'); const rule = trustedById.get(id);
      if (!rule || seenPolicy.has(id) || own(m, 'unit') !== rule.unit
        || own(m, 'direction') !== rule.direction || own(m, 'limit') !== rule.limit
        || own(m, 'required') !== rule.required) throw Error('policy-manifest-mismatch:' + id);
      seenPolicy.add(id);
    }

    const session = own(raw, 'session');
    const durationMs = own(session, 'durationMs');
    const samples = own(session, 'samples');
    const coverage = own(session, 'coverage');
    if (!num(durationMs) || !count(samples) || !num(coverage) || coverage > 1) throw Error('session');
    const dev = own(raw, 'device');
    if (own(dev, 'attested') !== false) throw Error('claim:device.attested');
    const source = own(dev, 'source');
    if (!SOURCES.includes(source)) throw Error('source');
    // 증거 identity는 policy 선언이 아니라 raw device 쪽 값이다. deviceClass가
    // policy.device와 다르면 canonical identity 불일치(invalid)로 드러나야 하며,
    // 없으면 null(unknown)로 둔다 — policy 값으로 채워 넣지 않는다.
    const deviceClass = opt(dev, 'deviceClass');
    const rendererId = opt(dev, 'rendererId');
    if (!(deviceClass === undefined || deviceClass === null || str(deviceClass))) throw Error('deviceClass');
    if (!(rendererId === undefined || rendererId === null || str(rendererId))) throw Error('rendererId');
    const identityMismatches = [];
    if (str(deviceClass) && deviceClass !== device) identityMismatches.push('deviceClass');
    if (str(rendererId) && rendererId !== renderer) identityMismatches.push('rendererId');

    const rawMetrics = rows(own(raw, 'metrics'));
    if (rawMetrics.length !== t.metrics.length) throw Error('metrics-set');
    const seenMetric = new Set();
    const metrics = rawMetrics.map((m) => {
      const id = own(m, 'id'); const rule = trustedById.get(id);
      if (!rule || seenMetric.has(id)) throw Error('metric:' + id);
      if (own(m, 'unit') !== rule.unit) throw Error('unit:' + id);
      // 내장 기준이 신뢰 manifest와 다르면 자가 선언으로 보고 거부한다.
      if (opt(m, 'direction') !== undefined && opt(m, 'direction') !== rule.direction) throw Error('metric-criteria:' + id);
      if (opt(m, 'limit') !== undefined && opt(m, 'limit') !== rule.limit) throw Error('metric-criteria:' + id);
      if (opt(m, 'required') !== undefined && opt(m, 'required') !== rule.required) throw Error('metric-criteria:' + id);
      const value = own(m, 'value');
      if (!(value === null || num(value))) throw Error('value:' + id);
      seenMetric.add(id);
      return { id, unit: rule.unit, value };
    });

    const classification = opt(raw, 'classification');
    const render = opt(raw, 'render');
    const gpu = opt(raw, 'gpuTiming');
    const memory = opt(raw, 'memory');
    const buildMeta = opt(raw, 'buildMeta');
    const recoveryRaw = opt(raw, 'recovery');
    const gapsRaw = opt(raw, 'gaps');
    if (!(recoveryRaw === undefined || recoveryRaw === null
      || (typeof recoveryRaw === 'object' && !Array.isArray(recoveryRaw)))) throw Error('recovery');
    if (!(gapsRaw === undefined || gapsRaw === null
      || (typeof gapsRaw === 'object' && !Array.isArray(gapsRaw)))) throw Error('gaps');
    if (classification && typeof classification === 'object'
      && opt(classification, 'attested') !== undefined
      && opt(classification, 'attested') !== false) throw Error('claim:classification.attested');
    const provenance = {
      schema: DEVQA_REPORT_SCHEMA,
      generatedAt: generatedAt ?? null,
      hook: { id: own(hook, 'id'), version: own(hook, 'version') },
      hostReported: true, attested: false,
      claimedClassification: classification && typeof classification === 'object' ? {
        claimedStatus: opt(classification, 'status') === 'reported-pass'
          ? 'claimed-reported-pass' : capStr(opt(classification, 'status'), 64),
        reason: capStr(opt(classification, 'reason'), 128),
        reasons: Array.isArray(opt(classification, 'reasons'))
          ? opt(classification, 'reasons').slice(0, 32).map((r) => capStr(r, 128)) : [],
      } : null,
      build: buildMeta && typeof buildMeta === 'object'
        ? { value: capStr(opt(buildMeta, 'value'), 128), exact: opt(buildMeta, 'exact') === true } : null,
      device: {
        source, basis: capStr(opt(dev, 'basis'), 64),
        deviceClass: capStr(deviceClass, 64),
        renderer: capStr(opt(dev, 'renderer'), 128),
        rendererId: capStr(rendererId, 128),
      },
      identity: {
        policyDevice: device, deviceClass: capStr(deviceClass, 64),
        policyRenderer: renderer, rendererId: capStr(rendererId, 128),
        mismatches: identityMismatches,
      },
      // raw 회복/간극 증거는 버리지 않는다(음성 증거 보존). bounded 사본만.
      recovery: recoveryRaw ? boundedCopy(recoveryRaw, 512) : null,
      gaps: gapsRaw ? boundedCopy(gapsRaw) : null,
      render: render && typeof render === 'object' ? {
        scenario: capStr(opt(render, 'scenario'), 64),
        activeRender: opt(render, 'activeRender') === true,
        activeRenderFrames: optCount(opt(render, 'activeRenderFrames')),
        runId: capStr(opt(render, 'runId'), 128),
      } : null,
      gpuTiming: gpu && typeof gpu === 'object' ? {
        supported: opt(gpu, 'supported') === true,
        resolved: optCount(opt(gpu, 'resolved')),
        disjointResults: optCount(opt(gpu, 'disjointResults')),
        meanMs: optNum(opt(gpu, 'meanMs')),
      } : null,
      memory: memory && typeof memory === 'object' ? {
        supported: opt(memory, 'supported') === true,
        unit: opt(memory, 'unit') === 'bytes' ? 'bytes' : 'unknown',
        leakFreeCertified: false,
      } : null,
      session: {
        sessionSamples: optCount(opt(session, 'sessionSamples')),
        droppedFromRing: optCount(opt(session, 'droppedFromRing')),
      },
    };
    provenance.negativeEvidence = negativeEvidenceFromProvenance(provenance);
    return freezeDeep({
      ok: true, errors: [],
      policy: {
        id: t.id, scenario: t.scenario, device, renderer,
        minDurationMs: t.minDurationMs, minSamples: t.minSamples, minCoverage: t.minCoverage,
        metrics: t.metrics.map((m) => ({ ...m })),
      },
      evidence: {
        policyId: t.id, scenario: t.scenario,
        device: str(deviceClass) ? deviceClass : null,
        renderer: str(rendererId) ? rendererId : null,
        source, durationMs, samples, coverage, metrics,
      },
      provenance,
    });
  } catch (e) {
    return freezeDeep({ ok: false, policy: null, evidence: null, provenance: null,
      errors: [String((e && e.message) || e)] });
  }
}

// --- DOT HOLD 8001030080: 실제 #644 stage/scope/restore 형태 ---
// 실제 combined JSON: stage:1(수치), stageId:'stage-1',
// stageLabel:'1단계 — …', scope:{stage:1,id:'stage-1',label:…,
// includedSteps:[…],notIncluded:[…]}, restorePending:true, restoreMessage,
// isolation:{priorStateRestoreError:…}. 기존 string stage/scope도 호환한다.
// 제한을 넘는 값은 기존 규약대로 'autoplay-terminal:<필드>' 오류로 거부한다
// (validator에서는 ok:false, normalize에서는 link:'invalid').
export const MAX_AUTOPLAY_STAGE = 999;
export const MAX_AUTOPLAY_SCOPE_STEPS = 64;
const AUTOPLAY_SCOPE_KEYS = new Set(
  ['stage', 'id', 'label', 'includedSteps', 'notIncluded']);
function autoplayStageValue(v, key) {
  if (v === undefined || v === null) return null;
  if (str(v)) return v;
  if (Number.isSafeInteger(v) && v >= 0 && v <= MAX_AUTOPLAY_STAGE) return v;
  throw Error('autoplay-terminal:' + key);
}
function autoplayIdValue(v, key) {
  if (v === undefined || v === null) return null;
  if (str(v)) return v;
  throw Error('autoplay-terminal:' + key);
}
function autoplayLabelValue(v, key) {
  if (v === undefined || v === null) return null;
  if (typeof v === 'string' && v.length <= 256) return v;
  throw Error('autoplay-terminal:' + key);
}
function autoplayErrorValue(v, key) {
  if (v === undefined || v === null) return null;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string' && v.length <= 256) return v;
  if (typeof v === 'object' && !Array.isArray(v)) return boundedCopy(v);
  throw Error('autoplay-terminal:' + key);
}
const RESTORE_ABSENT = new Set(['', 'false', 'none', 'ok', 'null', 'no-error']);
export function isAutoplayRestoreError(v) {
  if (v === true) return true;
  if (typeof v === 'string') return !RESTORE_ABSENT.has(v.trim().toLowerCase());
  return !!v && typeof v === 'object' && Object.keys(v).length > 0;
}
function normalizeAutoplayScope(v) {
  if (v === undefined || v === null) return null;
  if (typeof v === 'string') {
    if (str(v)) return v;
    throw Error('autoplay-terminal:scope');
  }
  if (typeof v !== 'object' || Array.isArray(v)) throw Error('autoplay-terminal:scope');
  const keys = Object.keys(v);
  if (keys.length === 0 || keys.some((k) => !AUTOPLAY_SCOPE_KEYS.has(k))) {
    throw Error('autoplay-terminal:scope');
  }
  // 원형 보존: 있던 키만, 정해진 순서로 복사한다(round-trip 동일).
  const scope = {};
  if (Object.hasOwn(v, 'stage')) scope.stage = autoplayStageValue(opt(v, 'stage'), 'scope.stage');
  if (Object.hasOwn(v, 'id')) scope.id = autoplayIdValue(opt(v, 'id'), 'scope.id');
  if (Object.hasOwn(v, 'label')) scope.label = autoplayLabelValue(opt(v, 'label'), 'scope.label');
  for (const k of ['includedSteps', 'notIncluded']) {
    if (!Object.hasOwn(v, k)) continue;
    const list = opt(v, k);
    if (!Array.isArray(list) || list.length > MAX_AUTOPLAY_SCOPE_STEPS
      || list.some((x) => !str(x))) throw Error('autoplay-terminal:scope.' + k);
    scope[k] = [...list];
  }
  return scope;
}
/**
 * stage/stageId/stageLabel/scope/restorePending/restoreMessage/isolation을
 * 제한 검증해 보존용 사본으로 돌려준다. 위반 시 Error throw(호출자가 강등).
 * - priorStateRestoreError는 top-level과 isolation 쪽 중 음성 증거를 우선해
 *   한 필드로 합치고, isolation 원본 쪽 값은 isolationPriorStateRestoreError와
 *   isolation.priorStateRestoreError에도 남긴다.
 * - restorePending/restoreMessage는 top-level 우선, isolation 쪽은 fallback이며
 *   어느 쪽이든 true면 true다(음성 증거를 잃지 않는다).
 * - restoreGuidanceRequired: 저장 보호/재시도 안내가 필요한 상태인지
 *   (restorePending 또는 복원 오류) — 표시 문구는 대시보드 몫이다.
 */
export function normalizeAutoplayTerminalMeta(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('autoplayReport');
  const isolationRaw = opt(raw, 'isolation');
  if (!(isolationRaw === undefined || isolationRaw === null
    || (typeof isolationRaw === 'object' && !Array.isArray(isolationRaw)))) {
    throw Error('autoplay-terminal:isolation');
  }
  const iso = isolationRaw || null;
  const isoPending = iso ? opt(iso, 'restorePending') : undefined;
  const topPending = opt(raw, 'restorePending');
  for (const v of [topPending, isoPending]) {
    if (!(v === undefined || v === null || typeof v === 'boolean')) {
      throw Error('autoplay-terminal:restorePending');
    }
  }
  const restorePending = topPending === true || isoPending === true ? true
    : (topPending ?? isoPending ?? null);
  const topMessage = autoplayLabelValue(opt(raw, 'restoreMessage'), 'restoreMessage');
  const isoMessage = iso
    ? autoplayLabelValue(opt(iso, 'restoreMessage'), 'restoreMessage') : null;
  const restoreMessage = topMessage ? topMessage : (isoMessage ?? topMessage);
  const isoPrior = iso
    ? autoplayErrorValue(opt(iso, 'priorStateRestoreError'), 'priorStateRestoreError')
    : null;
  const topPrior = autoplayErrorValue(
    opt(raw, 'priorStateRestoreError'), 'priorStateRestoreError');
  const priorStateRestoreError = isAutoplayRestoreError(topPrior) ? topPrior
    : isAutoplayRestoreError(isoPrior) ? isoPrior : (topPrior ?? isoPrior ?? null);
  let isolation = null;
  if (iso) {
    // 복원 필드를 맨 앞에 둬 boundedCopy 키 절단에서도 떨어지지 않게 한다.
    const rest = { ...boundedCopy(iso) };
    delete rest.priorStateRestoreError;
    delete rest.restorePending;
    delete rest.restoreMessage;
    isolation = {
      priorStateRestoreError: isoPrior,
      restorePending: isoPending ?? null,
      restoreMessage: isoMessage,
      ...rest,
    };
  }
  return freezeDeep({
    stage: autoplayStageValue(opt(raw, 'stage'), 'stage'),
    stageId: autoplayIdValue(opt(raw, 'stageId'), 'stageId'),
    stageLabel: autoplayLabelValue(opt(raw, 'stageLabel'), 'stageLabel'),
    scope: normalizeAutoplayScope(opt(raw, 'scope')),
    restorePending, restoreMessage, isolation,
    priorStateRestoreError,
    isolationPriorStateRestoreError: isoPrior,
    restoreGuidanceRequired: restorePending === true
      || isAutoplayRestoreError(priorStateRestoreError),
  });
}

/**
 * #644 autoplayReport 형태 strict 검증(표시 DTO 변환은 autoplay 모듈).
 * requireFalseClaims: embedded 형태에서는 claim 4종이 정확히 false로 있어야 한다.
 * throw하지 않는다.
 */
export function validateAutoplayReportShape(raw, { requireFalseClaims = true } = {}) {
  try {
    assertBounded(raw);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('autoplayReport');
    if (opt(raw, 'schema') !== AUTOPLAY_REPORT_SCHEMA) throw Error('autoplay-schema');
    for (const k of ['attested', 'finalPass', 'mergeAllowed', 'authorized']) {
      const v = opt(raw, k);
      if (requireFalseClaims ? v !== false : (v !== undefined && v !== false)) {
        throw Error('claim:autoplay.' + k);
      }
    }
    for (const k of ['runId', 'attemptId', 'buildId', 'deviceId', 'scenarioId']) {
      const v = opt(raw, k);
      if (!(v === undefined || v === null || str(v))) throw Error('autoplay-identity:' + k);
    }
    const steps = rows(own(raw, 'steps'), MAX_AUTOPLAY_STEPS);
    steps.forEach((st, i) => {
      if (!st || typeof st !== 'object' || Array.isArray(st)) throw Error('autoplay-step:' + i);
      if (!str(own(st, 'id')) || !count(own(st, 'index')) || own(st, 'index') >= MAX_AUTOPLAY_STEPS
        || !AUTOPLAY_STEP_OUTCOMES.includes(own(st, 'outcome'))) {
        throw Error('autoplay-step-fields:' + i);
      }
      const receipt = opt(st, 'receiptId');
      if (!(receipt === undefined || receipt === null
        || (typeof receipt === 'string' && receipt.length <= 128))) {
        throw Error('autoplay-receipt:' + i);
      }
      if (!(opt(st, 'required') === undefined || typeof opt(st, 'required') === 'boolean')) {
        throw Error('autoplay-required:' + i);
      }
      for (const k of ['startedAtMs', 'endedAtMs']) {
        const v = opt(st, k);
        if (!(v === undefined || v === null || num(v))) throw Error('autoplay-time:' + i);
      }
      const reason = opt(st, 'reason');
      if (!(reason === undefined || reason === null
        || (typeof reason === 'string' && reason.length <= 256))) {
        throw Error('autoplay-reason:' + i);
      }
    });
    const summary = opt(raw, 'summary');
    if (!(summary === undefined || summary === null
      || (typeof summary === 'object' && !Array.isArray(summary)))) throw Error('autoplay-summary');
    // DOT 7999904669 ②③: top-level terminal 주장 타입을 strict 검증한다.
    // 값 자체(실패 등)는 거부 사유가 아니라 보존·분류 대상이다.
    for (const k of ['status', 'endReason']) {
      const v = opt(raw, k);
      if (!(v === undefined || v === null || str(v))) throw Error('autoplay-terminal:' + k);
    }
    // DOT 8001030080: 수치 stage/구조화 scope/stageId/stageLabel/
    // restorePending/restoreMessage/isolation.priorStateRestoreError 제한 검증.
    normalizeAutoplayTerminalMeta(raw);
    for (const k of ['cancelled', 'isolationRestoreOk']) {
      const v = opt(raw, k);
      if (!(v === undefined || v === null || typeof v === 'boolean')) {
        throw Error('autoplay-terminal:' + k);
      }
    }
    for (const k of ['startFailure', 'isolationError', 'isolationEndError']) {
      const v = opt(raw, k);
      if (!(v === undefined || v === null || typeof v === 'boolean'
        || (typeof v === 'string' && v.length <= 256)
        || (typeof v === 'object' && !Array.isArray(v)))) {
        throw Error('autoplay-terminal:' + k);
      }
    }
    // 원본 claim summary 전수 검증: 실제 #644 키 steps/pass/fail/unknown/
    // timeout/cancelled와 alias(failed/total 등) 모두 steps 주장과 대조한다.
    // fail:1인데 실제 fail step이 0인 모순을 허용하지 않는다.
    if (summary) {
      const actual = { steps: steps.length, pass: 0, fail: 0, unknown: 0,
        timeout: 0, cancelled: 0, blocked: 0 };
      for (const st of steps) actual[own(st, 'outcome')]++;
      const aliases = { steps: ['steps', 'total'], pass: ['pass', 'passed'],
        fail: ['fail', 'failed'], unknown: ['unknown'],
        timeout: ['timeout', 'timeouts', 'timedOut'],
        cancelled: ['cancelled', 'canceled'], blocked: ['blocked'] };
      let outcomeSum = 0; let outcomeKeys = 0;
      for (const [key, names] of Object.entries(aliases)) {
        let canonical = null;
        for (const name of names) {
          const v = opt(summary, name);
          if (v === undefined || v === null) continue;
          if (canonical === null) canonical = v;
          if (!count(v) || v !== actual[key]) throw Error('autoplay-summary:' + name);
        }
        if (key !== 'steps' && canonical !== null) { outcomeKeys++; outcomeSum += canonical; }
      }
      if (outcomeKeys > 0 && outcomeSum !== steps.length) {
        throw Error('autoplay-summary:sum');
      }
    }
    const ref = opt(raw, 'rawCaptureRef');
    if (!(ref === undefined || ref === null || typeof ref === 'string'
      || (typeof ref === 'object' && !Array.isArray(ref)))) throw Error('autoplay-rawCaptureRef');
    return freezeDeep({ ok: true, errors: [] });
  } catch (e) {
    return freezeDeep({ ok: false, errors: [String((e && e.message) || e)] });
  }
}

// --- 측정 어댑터 (#623): astra_device_* 스냅샷 모양을 duck-type으로 읽는다 ---
const meas = (id, unit, value) => Object.freeze({ id, unit, value: num(value) ? value : null });
const getOrNull = (o, k) => (opt(o, k) === undefined ? null : opt(o, k));

export function measurementsFromFrameStats(snapshot) {
  const empty = !count(getOrNull(snapshot, 'count')) || getOrNull(snapshot, 'count') === 0;
  const v = (k) => (empty ? null : getOrNull(snapshot, k));
  return Object.freeze([
    meas('frame.meanFps', 'fps', v('meanFps')),
    meas('frame.low1Fps', 'fps', v('low1Fps')),
    meas('frame.p95Ms', 'ms', v('p95Ms')),
    meas('frame.p99Ms', 'ms', v('p99Ms')),
    meas('frame.maxMs', 'ms', v('maxMs')),
    meas('frame.overBudget', 'count', v('overBudget')),
    meas('frame.count', 'count', empty ? null : getOrNull(snapshot, 'count')),
  ]);
}

export function measurementsFromMemoryEvidence(snapshot) {
  // 추세 증거. 누수 증명이 아니다. peak 단위는 실제 단위만 표기한다:
  // snapshot.unit/peakUnit이 'bytes'이거나 peakBytes 필드일 때만 bytes, 아니면 unknown.
  const known = getOrNull(snapshot, 'known');
  const has = count(known) && known > 0;
  const peakBytes = getOrNull(snapshot, 'peakBytes');
  const declaredUnit = getOrNull(snapshot, 'peakUnit') ?? getOrNull(snapshot, 'unit');
  const peak = peakBytes !== null ? peakBytes : getOrNull(snapshot, 'peak');
  const peakUnit = peakBytes !== null || declaredUnit === 'bytes' ? 'bytes' : 'unknown';
  return Object.freeze([
    meas('memory.coverage', 'ratio', has ? getOrNull(snapshot, 'coverage') : null),
    meas('memory.suspect', 'count', has ? getOrNull(snapshot, 'suspect') : null),
    meas('memory.peak', peakUnit, peak),
    meas('memory.unknown', 'count', getOrNull(snapshot, 'unknown')),
    meas('memory.gaps', 'count', getOrNull(snapshot, 'gaps')),
  ]);
}

/**
 * #612 timing 행 {cpuMs, gpuMs, disjoint?} → 지표.
 * - disjoint:true 행은 gpuMs가 숫자여도 GPU 평균/최대에서 배제하고 disjoint로 센다.
 * - gpuMs null이고 disjoint가 아니면 unresolved로 따로 센다(disjoint와 분리).
 * - 행 상한은 MAX_TIMING_ROWS(4096)로 metric cap(64)과 분리한다.
 */
export function measurementsFromTimingRows(timingRows) {
  const list = rows(timingRows, MAX_TIMING_ROWS);
  const cpu = []; const gpu = [];
  let disjoint = 0; let unresolved = 0;
  for (const r of list) {
    const cpuMs = own(r, 'cpuMs'); const gpuMs = own(r, 'gpuMs');
    const dis = opt(r, 'disjoint');
    if (!num(cpuMs) || !(gpuMs === null || num(gpuMs))
      || !(dis === undefined || typeof dis === 'boolean')) throw TypeError('timing-row');
    cpu.push(cpuMs);
    if (dis === true) disjoint++;            // 숫자여도 무효 구간: 평균 배제
    else if (gpuMs === null) unresolved++;   // 아직 해결 안 됨: disjoint 아님
    else gpu.push(gpuMs);
  }
  const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
  const max = (a) => (a.length ? Math.max(...a) : null);
  const n = list.length ? list.length : null;
  return Object.freeze([
    meas('timing.cpuMeanMs', 'ms', mean(cpu)),
    meas('timing.cpuMaxMs', 'ms', max(cpu)),
    meas('timing.gpuMeanMs', 'ms', mean(gpu)),
    meas('timing.gpuMaxMs', 'ms', max(gpu)),
    meas('timing.disjoint', 'count', n === null ? null : disjoint),
    meas('timing.unresolved', 'count', n === null ? null : unresolved),
    meas('timing.resolved', 'count', n === null ? null : gpu.length),
    meas('timing.samples', 'count', n),
  ]);
}

// --- JSON 보고서/내보내기 (순수; 다운로드/저장은 호스트 몫) ---
export function serializeDeviceQaReport(report) {
  if (!report || own(report, 'schema') !== REPORT_SCHEMA) throw TypeError('report');
  assertBounded(report);
  const safe = {
    ...report,
    attested: false, finalPass: false, mergeAllowed: false, authorized: false,
    preview: true,
    // 자체 export는 원본이 아니다. 재import 시 이 표시로 preview provenance를
    // 보존하되 원본으로 승격하지 않는다.
    previewExport: { isOriginal: false, kind: 'device-qa-preview-export/v1' },
    status: report.status === 'reported-pass' ? 'unverified-preview' : report.status,
  };
  return `${JSON.stringify(safe, (k, v) =>
    (['attested','finalPass','mergeAllowed','authorized'].includes(k) ? false
      : (k === 'status' || k === 'claimedStatus') && v === 'reported-pass' ? 'claimed-reported-pass' : v), 2)}\n`;
}

export function createJsonExport(report) {
  const content = serializeDeviceQaReport(report);
  const criteria = opt(report, 'criteria');
  const rawId = criteria && typeof criteria === 'object' ? opt(criteria, 'id') : null;
  const safe = String(rawId ?? 'report').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'report';
  return Object.freeze({
    filename: `device-qa-${report.preview === true ? 'preview-' : ''}${safe}.json`,
    mimeType: 'application/json', content,
  });
}

/**
 * 붙여넣기 텍스트 파싱(bounded, throw 없음). strict 인식 종류:
 * - #635 darksalt.devqa.report.v1: 엄격 mapper로 policy/evidence/provenance 분리.
 *   autoplayReport 키가 붙은 standalone(#644)도 같은 kind로 인식하고
 *   autoplayReport 원본을 함께 돌려준다(검증·병합은 preview 구성 계층).
 * - #644 darksalt.devqa.combined.v1 wrapper: claim 4종 false·module/version을
 *   엄격 검사하고 devqaReport를 mapper로 검증, wrapper provenance의 run/build가
 *   devqa provenance와 다르면 identityMismatches로 보존한다.
 * - 자체 preview export(device-qa-report/v1, preview:true): 원본 아님을 명시하고
 *   provenance/음성 증거를 보존한다. status reported-pass 주장은 거부한다.
 *   내장 autoplay 표시 DTO는 raw가 아니므로 link를 unlinked로 강등해 보존한다.
 * - darksalt.autoplay.report.v1 단독: kind 'autoplay'로 별도 인식.
 * - {policy,evidence} / {criteria,measurements} 합본: 분리해 돌려준다.
 * - 그 외 단일 값: value로 돌려준다.
 * 깊이 상한은 파싱 전에, 노드 상한은 파싱 후에 검사한다.
 */
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

// DOT 7999904669 ③: wrapper inner/outer terminal 비교. identity/steps 불일치는
// 차단하고, status/terminal 음성 증거가 다르면 실패 우선으로 병합해 inner
// 실패가 outer completed에 숨지 않게 한다(summary는 shape 검증에서 전수 대조).
// isolation 객체 전체는 첨부본/실행본 사이 양성 필드가 다를 수 있어 충돌
// 차단 대상이 아니다 — 아래 mergeIsolation이 복원 음성 증거만 union한다.
const AUTOPLAY_TERMINAL_FIELDS = ['status', 'endReason', 'cancelled',
  'startFailure', 'isolationError', 'isolationEndError', 'isolationRestoreOk',
  'priorStateRestoreError', 'stage', 'stageId', 'stageLabel', 'scope',
  'restorePending', 'restoreMessage'];
const stableValue = (v) => (Array.isArray(v) ? `[${v.map(stableValue).join(',')}]`
  : v && typeof v === 'object'
    ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableValue(v[k])}`).join(',')}}`
    : JSON.stringify(v ?? null));
function autoplaySeverity(r) {
  const status = typeof opt(r, 'status') === 'string'
    ? opt(r, 'status').trim().toLowerCase() : null;
  const end = typeof opt(r, 'endReason') === 'string'
    ? opt(r, 'endReason').trim().toLowerCase() : '';
  const truthy = (v) => v === true
    || (typeof v === 'string' && v.length > 0
      && !['false', 'none', 'ok', 'null'].includes(v.trim().toLowerCase()))
    || (isObj(v) && Object.keys(v).length > 0);
  const steps = Array.isArray(opt(r, 'steps')) ? opt(r, 'steps') : [];
  const has = (outcome) => steps.some((st) => isObj(st) && opt(st, 'outcome') === outcome);
  const iso = isObj(opt(r, 'isolation')) ? opt(r, 'isolation') : null;
  if (['fail', 'failed', 'failure', 'error'].includes(status)
    || /(fail|error)/.test(end) || truthy(opt(r, 'startFailure'))
    || truthy(opt(r, 'isolationError')) || truthy(opt(r, 'isolationEndError'))
    || opt(r, 'isolationRestoreOk') === false
    || opt(r, 'restorePending') === true
    || (iso && opt(iso, 'restorePending') === true)
    || (iso && truthy(opt(iso, 'priorStateRestoreError')))
    || truthy(opt(r, 'priorStateRestoreError')) || has('fail')) return 50;
  if (['timeout', 'timed-out'].includes(status) || /time-?out/.test(end)
    || has('timeout')) return 40;
  if (['cancelled', 'canceled', 'cancel'].includes(status)
    || opt(r, 'cancelled') === true || /cancel/.test(end)
    || has('cancelled')) return 35;
  if (status === 'blocked' || /blocked/.test(end) || has('blocked')) return 30;
  // status 생략은 주장 없음이다(명시 unknown/running과 구분). 생략 비대칭은
  // merge에서 union으로 해소하고, 명시 음성 주장만 우선한다.
  if ((status !== null && !['completed', 'complete', 'pass', 'passed', 'success',
    'succeeded', 'ok', 'done', 'reported-pass'].includes(status))
    || steps.length === 0
    || steps.some((st) => isObj(st) && opt(st, 'required') !== false
      && opt(st, 'outcome') === 'unknown')) return 20;
  return 10;
}
const SEVERITY_STATUS = { 50: 'failed', 40: 'timeout', 35: 'cancelled',
  30: 'blocked', 20: 'unknown' };
// isolation union: 양성 필드는 outer 우선, 복원 음성 증거
// (priorStateRestoreError/restorePending)는 어느 쪽에 있어도 보존한다.
function mergeIsolation(inner, outer) {
  const a = isObj(opt(inner, 'isolation')) ? opt(inner, 'isolation') : null;
  const b = isObj(opt(outer, 'isolation')) ? opt(outer, 'isolation') : null;
  if (!a && !b) return null;
  const rest = { ...(a || {}), ...(b || {}) };
  const aPrior = a ? opt(a, 'priorStateRestoreError') : undefined;
  const bPrior = b ? opt(b, 'priorStateRestoreError') : undefined;
  const prior = isAutoplayRestoreError(aPrior) ? aPrior
    : isAutoplayRestoreError(bPrior) ? bPrior : (bPrior ?? aPrior ?? null);
  const pending = (a && opt(a, 'restorePending') === true)
    || (b && opt(b, 'restorePending') === true) ? true
    : ((b && opt(b, 'restorePending')) ?? (a && opt(a, 'restorePending')) ?? null);
  const message = (b && opt(b, 'restoreMessage')) || (a && opt(a, 'restoreMessage')) || null;
  delete rest.priorStateRestoreError;
  delete rest.restorePending;
  delete rest.restoreMessage;
  return { priorStateRestoreError: prior, restorePending: pending,
    restoreMessage: message, ...rest };
}
// 병합 결과에 isolation/restore 음성 증거를 top-level에도 끌어올린다.
function applyRestoreUnion(merged, inner, outer) {
  const isolation = mergeIsolation(inner, outer);
  if (isolation) merged.isolation = isolation;
  if (opt(inner, 'restorePending') === true || opt(outer, 'restorePending') === true
    || (isolation && isolation.restorePending === true)) merged.restorePending = true;
  if (!merged.restoreMessage) {
    merged.restoreMessage = opt(outer, 'restoreMessage')
      || opt(inner, 'restoreMessage')
      || (isolation && isolation.restoreMessage) || merged.restoreMessage || null;
  }
  if (!isAutoplayRestoreError(merged.priorStateRestoreError)
    && isolation && isAutoplayRestoreError(isolation.priorStateRestoreError)) {
    merged.priorStateRestoreError = isolation.priorStateRestoreError;
  }
  return merged;
}
// 반환: { report, mismatch, blocked } — blocked면 호출자가 거부한다.
function mergeAutoplaySources(inner, outer) {
  const bundle = (r) => Object.fromEntries(AUTOPLAY_TERMINAL_FIELDS
    .map((k) => [k, opt(r, k) ?? null]));
  const innerBundle = bundle(inner); const outerBundle = bundle(outer);
  const mismatch = stableValue(innerBundle) !== stableValue(outerBundle);
  const innerSummary = isObj(opt(inner, 'summary')) ? opt(inner, 'summary') : null;
  const outerSummary = isObj(opt(outer, 'summary')) ? opt(outer, 'summary') : null;
  // summary 동일 키 모순은 shape 검증과 별개로도 차단한다.
  if (innerSummary && outerSummary) {
    for (const k of Object.keys(innerSummary)) {
      if (opt(outerSummary, k) !== undefined
        && stableValue(opt(innerSummary, k)) !== stableValue(opt(outerSummary, k))) {
        return { report: null, mismatch: true, blocked: true };
      }
    }
  }
  const summary = innerSummary || outerSummary
    ? { ...(innerSummary || {}), ...(outerSummary || {}) } : (opt(outer, 'summary') ?? null);
  // 생략(null) 비대칭은 충돌이 아니다: union으로 음성 증거를 보존하되
  // 생략만으로 완료 주장을 unknown으로 내리지 않는다.
  const conflict = AUTOPLAY_TERMINAL_FIELDS.some((k) =>
    innerBundle[k] !== null && outerBundle[k] !== null
    && stableValue(innerBundle[k]) !== stableValue(outerBundle[k]));
  if (!conflict) {
    const merged = { ...outer, summary };
    for (const k of AUTOPLAY_TERMINAL_FIELDS) {
      merged[k] = outerBundle[k] !== null ? outerBundle[k] : innerBundle[k];
    }
    applyRestoreUnion(merged, inner, outer);
    const severity = autoplaySeverity({ ...merged, steps: opt(outer, 'steps') });
    if (SEVERITY_STATUS[severity] && severity > 10
      && autoplaySeverity({ status: merged.status, steps: opt(outer, 'steps') }) < severity) {
      merged.status = SEVERITY_STATUS[severity];
    }
    return { report: merged, blocked: false,
      mismatch: severity !== autoplaySeverity(outer) };
  }
  const innerSev = autoplaySeverity(inner); const outerSev = autoplaySeverity(outer);
  // 같은 심각도인데 terminal 맥락만 다르고 음성 우선으로 해소할 수 없으면 차단.
  if (innerSev === outerSev && innerSev < 30) {
    return { report: null, mismatch: true, blocked: true };
  }
  const winner = innerSev >= outerSev ? innerBundle : outerBundle;
  const loser = innerSev >= outerSev ? outerBundle : innerBundle;
  const severity = Math.max(innerSev, outerSev);
  const merged = { ...outer, summary };
  for (const k of AUTOPLAY_TERMINAL_FIELDS) {
    merged[k] = winner[k] !== null && winner[k] !== undefined ? winner[k] : loser[k];
  }
  // 음성 증거 union: 어느 쪽에 있어도 소실시키지 않는다.
  const truthy = (v) => v === true
    || (typeof v === 'string' && v.length > 0
      && !['false', 'none', 'ok', 'null'].includes(v.trim().toLowerCase()))
    || (isObj(v) && Object.keys(v).length > 0);
  for (const k of ['startFailure', 'isolationError', 'isolationEndError',
    'priorStateRestoreError']) {
    if (!truthy(merged[k])) {
      merged[k] = truthy(innerBundle[k]) ? innerBundle[k]
        : truthy(outerBundle[k]) ? outerBundle[k] : merged[k];
    }
  }
  if (innerBundle.cancelled === true || outerBundle.cancelled === true) {
    merged.cancelled = true;
  }
  if (innerBundle.isolationRestoreOk === false
    || outerBundle.isolationRestoreOk === false) merged.isolationRestoreOk = false;
  applyRestoreUnion(merged, inner, outer);
  // 승자 status가 없거나 완료 주장인데 음성 심각도가 더 높으면 실패 우선 표기.
  if (severity >= 20 && SEVERITY_STATUS[severity]
    && autoplaySeverity({ ...merged, steps: opt(outer, 'steps') }) < severity) {
    merged.status = SEVERITY_STATUS[severity];
  } else if (!str(merged.status) && SEVERITY_STATUS[severity]) {
    merged.status = SEVERITY_STATUS[severity];
  }
  return { report: merged, mismatch: true, blocked: false };
}

function parseCombinedWrapper(data) {
  for (const k of ['attested', 'finalPass', 'mergeAllowed', 'authorized']) {
    if (own(data, k) !== false) throw Error('claim:' + k);
  }
  const moduleId = own(data, 'module'); const version = own(data, 'version');
  if (!str(moduleId) || !str(version)) throw Error('wrapper-module');
  const generatedAt = opt(data, 'generatedAt');
  if (!(generatedAt === undefined || generatedAt === null
    || (typeof generatedAt === 'string' && generatedAt.length <= 64))) throw Error('generatedAt');
  const devqaReport = own(data, 'devqaReport');
  const autoplayReport = own(data, 'autoplayReport');
  if (!isObj(devqaReport) || !isObj(autoplayReport)) throw Error('wrapper-reports');
  const wrapperProvRaw = opt(data, 'provenance');
  if (!(wrapperProvRaw === undefined || wrapperProvRaw === null || isObj(wrapperProvRaw))) {
    throw Error('wrapper-provenance');
  }
  const render = wrapperProvRaw ? opt(wrapperProvRaw, 'render') : null;
  const build = wrapperProvRaw ? opt(wrapperProvRaw, 'build') : null;
  const wrapperProvenance = {
    render: isObj(render) ? { runId: capStr(opt(render, 'runId'), 128) } : null,
    build: isObj(build)
      ? { value: capStr(opt(build, 'value'), 128), exact: opt(build, 'exact') === true } : null,
  };
  const mapped = mapDevQaReport(devqaReport);
  if (!mapped.ok) {
    return freezeDeep({ ok: false, kind: DEVQA_COMBINED_SCHEMA,
      errors: mapped.errors.map((e) => 'devqaReport:' + e) });
  }
  const shape = validateAutoplayReportShape(autoplayReport);
  if (!shape.ok) {
    return freezeDeep({ ok: false, kind: DEVQA_COMBINED_SCHEMA,
      errors: shape.errors.map((e) => 'autoplayReport:' + e) });
  }
  // devqaReport 안에 autoplayReport가 또 있으면 동일 실행 계약이어야 한다.
  // 전체 객체 동등은 요구하지 않는다: 실행 중 getReport()는 rawCaptureRef를
  // 채우고 hook 첨부본(getAttachableReport())은 null이라 정상 combined도
  // rawCaptureRef/summary 유무가 다를 수 있다. identity/steps 불일치는 차단하고,
  // status/terminal 음성 증거가 다르면 실패 우선 병합한다(③). summary는 양쪽
  // 모두 shape 검증에서 전 카운터·steps와 대조된다.
  let mergedAutoplayReport = autoplayReport;
  let autoplayTerminalMismatch = false;
  const innerAutoplay = opt(devqaReport, 'autoplayReport');
  if (innerAutoplay !== undefined) {
    const innerShape = validateAutoplayReportShape(innerAutoplay);
    const stable = stableValue;
    const contract = (r) => ({
      schema: opt(r, 'schema') ?? null,
      runId: opt(r, 'runId') ?? null,
      attemptId: opt(r, 'attemptId') ?? null,
      buildId: opt(r, 'buildId') ?? null,
      deviceId: opt(r, 'deviceId') ?? null,
      scenarioId: opt(r, 'scenarioId') ?? null,
      steps: own(r, 'steps'),
    });
    const innerRef = opt(innerAutoplay, 'rawCaptureRef') ?? null;
    const wrapperRef = opt(autoplayReport, 'rawCaptureRef') ?? null;
    // rawCaptureRef 비대칭은 첨부본(inner) null 방향만 허용한다(실행 중 형태).
    // 역방향(inner 있음/wrapper null)은 별도 증거 소실이라 거부한다.
    const refMismatch = (innerRef !== null && wrapperRef === null)
      || (innerRef !== null && wrapperRef !== null
        && stable(innerRef) !== stable(wrapperRef));
    // 양쪽 run/build identity가 없으면 null==null로 연결하지 않는다.
    const identityMissing = !str(opt(innerAutoplay, 'runId'))
      || !str(opt(autoplayReport, 'runId'))
      || !str(opt(innerAutoplay, 'buildId'))
      || !str(opt(autoplayReport, 'buildId'));
    // ref 내부 identity가 양쪽 top-level과 다르면 거부(ref fallback 연결 방지).
    const refIdentityMismatch = [[innerRef, innerAutoplay], [wrapperRef, autoplayReport],
      [innerRef, autoplayReport], [wrapperRef, innerAutoplay]].some(([ref, owner]) =>
      ref && typeof ref === 'object' && !Array.isArray(ref)
      && ['runId', 'attemptId', 'buildId', 'deviceId', 'scenarioId'].some((k) =>
        str(opt(ref, k)) && opt(ref, k) !== opt(owner, k)));
    if (!innerShape.ok || refMismatch || identityMissing || refIdentityMismatch
      || stable(contract(innerAutoplay)) !== stable(contract(autoplayReport))) {
      return freezeDeep({ ok: false, kind: DEVQA_COMBINED_SCHEMA,
        errors: ['autoplay-source-mismatch'] });
    }
    const merged = mergeAutoplaySources(innerAutoplay, autoplayReport);
    if (merged.blocked) {
      return freezeDeep({ ok: false, kind: DEVQA_COMBINED_SCHEMA,
        errors: ['autoplay-source-mismatch'] });
    }
    mergedAutoplayReport = merged.report;
    autoplayTerminalMismatch = merged.mismatch;
  }
  const identityMismatches = [];
  const devRun = mapped.provenance.render && mapped.provenance.render.runId;
  const wrapRun = wrapperProvenance.render && wrapperProvenance.render.runId;
  if (devRun && wrapRun && devRun !== wrapRun) identityMismatches.push('wrapper-runId');
  const devBuild = mapped.provenance.build && mapped.provenance.build.value;
  const wrapBuild = wrapperProvenance.build && wrapperProvenance.build.value;
  if (devBuild && wrapBuild && devBuild !== wrapBuild) identityMismatches.push('wrapper-build');
  const provenance = {
    ...mapped.provenance,
    combined: {
      schema: DEVQA_COMBINED_SCHEMA, module: moduleId, version,
      generatedAt: generatedAt ?? null, wrapperProvenance, identityMismatches,
      // autoplay terminal은 capture 성능 판정과 별도 보존한다(실패 우선 병합 결과).
      autoplayTerminalMismatch,
      autoplayClaimedStatus: capStr(opt(mergedAutoplayReport, 'status'), 128),
      autoplayEndReason: capStr(opt(mergedAutoplayReport, 'endReason'), 128),
      attested: false, finalPass: false, mergeAllowed: false, authorized: false,
    },
  };
  provenance.negativeEvidence = negativeEvidenceFromProvenance(provenance);
  return freezeDeep({
    ok: true, combined: true, kind: DEVQA_COMBINED_SCHEMA,
    policy: mapped.policy, evidence: mapped.evidence, provenance,
    autoplayReport: mergedAutoplayReport, autoplayAttached: true,
    autoplayTerminalMismatch, errors: [],
  });
}

function parsePreviewExport(data) {
  for (const k of ['attested', 'finalPass', 'mergeAllowed', 'authorized']) {
    if (opt(data, k) !== undefined && opt(data, k) !== false) throw Error('claim:' + k);
  }
  if (own(data, 'preview') !== true) throw Error('preview-export-flag');
  const status = own(data, 'status');
  if (status === 'reported-pass') throw Error('claim:status');
  if (!['unverified-preview', 'fail', 'incomplete', 'invalid'].includes(status)) {
    throw Error('preview-export-status');
  }
  const criteria = opt(data, 'criteria'); const measurements = opt(data, 'measurements');
  if (!(criteria === undefined || criteria === null || isObj(criteria))
    || !(measurements === undefined || measurements === null || isObj(measurements))) {
    throw Error('preview-export-body');
  }
  const rawProv = opt(data, 'provenance');
  const provenance = {
    ...(isObj(rawProv) ? boundedCopy(rawProv) : { schema: 'device-qa-preview-export/v1' }),
    previewExport: {
      isOriginal: false, reimportedPreview: true, exportedStatus: status,
      exportedModule: capStr(opt(data, 'module'), 128),
      note: 'preview export 재import · 원본 아님',
    },
  };
  provenance.negativeEvidence = negativeEvidenceFromProvenance(provenance);
  // 내장 autoplay는 표시 DTO 사본일 뿐 raw capture가 아니다: 연결을 주장할 수
  // 없으므로 unlinked로 강등하고 사유를 남긴 채 행/요약만 보존한다.
  let autoplayPreview = null;
  const rawAutoplay = opt(data, 'autoplay');
  if (isObj(rawAutoplay)) {
    // DOT 8001030080: stage/scope/restore는 boundedCopy 절단 전에 원본에서
    // 제한 검증해 뽑고, 절단 뒤 사본 위에 다시 얹어 누락을 막는다.
    const rawTop = isObj(opt(rawAutoplay, 'topLevel'))
      ? opt(rawAutoplay, 'topLevel') : {};
    const pick = (k) => opt(rawAutoplay, k) ?? opt(rawTop, k);
    let meta = null;
    try {
      meta = normalizeAutoplayTerminalMeta({
        stage: pick('stage'), stageId: pick('stageId'),
        stageLabel: pick('stageLabel'), scope: pick('scope'),
        restorePending: pick('restorePending'),
        restoreMessage: pick('restoreMessage'),
        isolation: pick('isolation'),
        priorStateRestoreError: pick('priorStateRestoreError'),
      });
    } catch { meta = null; }
    const copy = boundedCopy(rawAutoplay, MAX_AUTOPLAY_STEPS);
    // autoplay 전체 상태(실패 등)는 재import에서도 소실시키지 않는다.
    // restorePending/복원 오류가 있으면 export가 성공처럼 주장해도 failed다.
    let autoplayStatus = typeof copy.autoplayStatus === 'string' ? copy.autoplayStatus
      : typeof copy.status === 'string' && copy.status !== 'claimed-reported-pass'
        ? copy.status : 'unknown';
    const extraReasons = [];
    if (!meta) {
      autoplayStatus = 'invalid';
      extraReasons.push('reimported-autoplay-terminal-invalid');
    } else if (meta.restoreGuidanceRequired) {
      autoplayStatus = 'failed';
      if (meta.restorePending === true) extraReasons.push('restore-pending');
      if (isAutoplayRestoreError(meta.priorStateRestoreError)) {
        extraReasons.push('prior-state-restore-error');
      }
    }
    const metaFields = meta ? {
      stage: meta.stage, stageId: meta.stageId, stageLabel: meta.stageLabel,
      scope: meta.scope, restorePending: meta.restorePending,
      restoreMessage: meta.restoreMessage, isolation: meta.isolation,
      priorStateRestoreError: meta.priorStateRestoreError,
      isolationPriorStateRestoreError: meta.isolationPriorStateRestoreError,
      restoreGuidanceRequired: meta.restoreGuidanceRequired,
    } : {
      stage: null, stageId: null, stageLabel: null, scope: null,
      restorePending: null, restoreMessage: null, isolation: null,
      priorStateRestoreError: null, isolationPriorStateRestoreError: null,
      restoreGuidanceRequired: false,
    };
    const { isolationPriorStateRestoreError: _alias,
      restoreGuidanceRequired: _guidance, ...topMeta } = metaFields;
    autoplayPreview = freezeDeep({
      ...copy, ...metaFields, link: 'unlinked',
      topLevel: { ...(isObj(copy.topLevel) ? copy.topLevel : {}), ...topMeta },
      terminal: { ...(isObj(copy.terminal) ? copy.terminal : {}), ...topMeta },
      status: autoplayStatus, autoplayStatus, overallStatus: autoplayStatus,
      linkLabel: '연결 ID 부족 · unknown (추정 병합 안 함)',
      attested: false, finalPass: false, mergeAllowed: false, authorized: false,
      preview: true, embedded: false, reimportedPreview: true,
      reasons: [...new Set([...(Array.isArray(copy.reasons)
        ? copy.reasons.slice(0, 32) : []), ...extraReasons,
        'reimported-preview-not-original'])],
    });
  }
  return freezeDeep({
    ok: true, combined: true, kind: 'preview-export',
    policy: criteria ?? null, evidence: measurements ?? null,
    provenance, autoplayReport: null, autoplayPreview, errors: [],
  });
}

export function parseInputText(text) {
  try {
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_JSON_CHARS) {
      return freezeDeep({ ok: false, errors: ['empty-or-too-large'] });
    }
    assertTextDepth(text);
    let data;
    try { data = JSON.parse(text); } catch { return freezeDeep({ ok: false, errors: ['json-parse'] }); }
    assertBounded(data);
    if (isObj(data) && opt(data, 'schema') === DEVQA_COMBINED_SCHEMA) {
      try { return parseCombinedWrapper(data); } catch (e) {
        return freezeDeep({ ok: false, kind: DEVQA_COMBINED_SCHEMA,
          errors: [String((e && e.message) || e)] });
      }
    }
    if (isObj(data) && opt(data, 'schema') === DEVQA_REPORT_SCHEMA) {
      const mapped = mapDevQaReport(data);
      if (!mapped.ok) return freezeDeep({ ok: false, kind: DEVQA_REPORT_SCHEMA, errors: mapped.errors });
      const autoplayReport = opt(data, 'autoplayReport');
      if (!(autoplayReport === undefined || autoplayReport === null || isObj(autoplayReport))) {
        return freezeDeep({ ok: false, kind: DEVQA_REPORT_SCHEMA, errors: ['autoplayReport'] });
      }
      if (autoplayReport) {
        const shape = validateAutoplayReportShape(autoplayReport);
        if (!shape.ok) return freezeDeep({ ok: false, kind: DEVQA_REPORT_SCHEMA,
          errors: shape.errors.map((e) => 'autoplayReport:' + e) });
      }
      const provenance = autoplayReport
        ? { ...mapped.provenance, autoplayAttached: true } : mapped.provenance;
      return freezeDeep({
        ok: true, combined: true, kind: DEVQA_REPORT_SCHEMA,
        policy: mapped.policy, evidence: mapped.evidence,
        provenance,
        autoplayReport: autoplayReport ?? null,
        autoplayAttached: !!autoplayReport, errors: [],
      });
    }
    if (isObj(data) && opt(data, 'schema') === REPORT_SCHEMA) {
      try { return parsePreviewExport(data); } catch (e) {
        return freezeDeep({ ok: false, kind: 'preview-export',
          errors: [String((e && e.message) || e)] });
      }
    }
    if (isObj(data) && opt(data, 'schema') === AUTOPLAY_REPORT_SCHEMA) {
      return freezeDeep({
        ok: true, combined: false, kind: 'autoplay',
        autoplayReport: data, autoplayAttached: false, errors: [],
      });
    }
    if (isObj(data)
      && (Object.hasOwn(data, 'policy') || Object.hasOwn(data, 'evidence')
        || Object.hasOwn(data, 'criteria') || Object.hasOwn(data, 'measurements'))) {
      const autoplayReport = opt(data, 'autoplayReport');
      if (!(autoplayReport === undefined || autoplayReport === null || isObj(autoplayReport))) {
        return freezeDeep({ ok: false, kind: 'combined', errors: ['autoplayReport'] });
      }
      if (autoplayReport) {
        const shape = validateAutoplayReportShape(autoplayReport);
        if (!shape.ok) return freezeDeep({ ok: false, kind: 'combined',
          errors: shape.errors.map((e) => 'autoplayReport:' + e) });
      }
      return freezeDeep({
        ok: true, combined: true, kind: 'combined',
        policy: data.policy ?? data.criteria ?? null,
        evidence: data.evidence ?? data.measurements ?? null,
        provenance: isObj(opt(data, 'provenance')) ? boundedCopy(opt(data, 'provenance'), 512) : null,
        autoplayReport: autoplayReport ?? null,
        autoplayAttached: !!autoplayReport, errors: [],
      });
    }
    return freezeDeep({ ok: true, combined: false, kind: 'value', value: data, errors: [] });
  } catch (e) {
    return freezeDeep({ ok: false, errors: [String((e && e.message) || e)] });
  }
}
