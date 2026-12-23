// device_qa_report_v1.mjs — Device QA 보고서 DTO/매퍼 코어 (통합본 v1.1)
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
export const MODULE_VERSION = '1.1.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure',
  deps: Object.freeze([CANONICAL_POLICY_ID]),
});
export const REPORT_SCHEMA = 'device-qa-report/v1';
export const DEVQA_REPORT_SCHEMA = 'darksalt.devqa.report.v1'; // #635 export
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
  const seen = new Set();
  const stack = [[root, 0]];
  while (stack.length) {
    const [v, depth] = stack.pop();
    if (++nodes > maxNodes) throw Error('too-many-nodes');
    if (depth > maxDepth) throw Error('too-deep');
    if (!v || typeof v !== 'object') continue;
    if (seen.has(v)) throw Error('cycle');
    seen.add(v);
    for (const k of Object.keys(v)) {
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !Object.hasOwn(d, 'value')) throw Error('accessor:' + k);
      stack.push([d.value, depth + 1]);
    }
  }
  return true;
}
// JSON.parse 전 텍스트 깊이 검사: 문자열 안 괄호는 세지 않는다.
function assertTextDepth(text) {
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
    const provenance = {
      schema: DEVQA_REPORT_SCHEMA,
      generatedAt: generatedAt ?? null,
      hook: { id: own(hook, 'id'), version: own(hook, 'version') },
      hostReported: true, attested: false,
      claimedClassification: classification && typeof classification === 'object' ? {
        claimedStatus: capStr(opt(classification, 'status'), 64),
        reason: capStr(opt(classification, 'reason'), 128),
        reasons: Array.isArray(opt(classification, 'reasons'))
          ? opt(classification, 'reasons').slice(0, 32).map((r) => capStr(r, 128)) : [],
      } : null,
      build: buildMeta && typeof buildMeta === 'object'
        ? { value: capStr(opt(buildMeta, 'value'), 128), exact: opt(buildMeta, 'exact') === true } : null,
      device: {
        source, basis: capStr(opt(dev, 'basis'), 64),
        deviceClass: capStr(opt(dev, 'deviceClass'), 64),
        renderer: capStr(opt(dev, 'renderer'), 128),
      },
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
    return freezeDeep({
      ok: true, errors: [],
      policy: {
        id: t.id, scenario: t.scenario, device, renderer,
        minDurationMs: t.minDurationMs, minSamples: t.minSamples, minCoverage: t.minCoverage,
        metrics: t.metrics.map((m) => ({ ...m })),
      },
      evidence: {
        policyId: t.id, scenario: t.scenario, device, renderer,
        source, durationMs, samples, coverage, metrics,
      },
      provenance,
    });
  } catch (e) {
    return freezeDeep({ ok: false, policy: null, evidence: null, provenance: null,
      errors: [String((e && e.message) || e)] });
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
    status: report.status === 'reported-pass' ? 'unverified-preview' : report.status,
  };
  return `${JSON.stringify(safe, (k, v) =>
    (['attested','finalPass','mergeAllowed','authorized'].includes(k) ? false
      : k === 'status' && v === 'reported-pass' ? 'claimed-reported-pass' : v), 2)}\n`;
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
 * 붙여넣기 텍스트 파싱(bounded, throw 없음).
 * - #635 darksalt.devqa.report.v1: 엄격 mapper로 policy/evidence/provenance 분리.
 *   mapper 실패는 ok:false + errors (evidence=null로 조용히 넘기지 않는다).
 * - {policy,evidence} / {criteria,measurements} 합본: 분리해 돌려준다.
 * - 그 외 단일 값: value로 돌려준다.
 * 깊이 상한은 파싱 전에, 노드 상한은 파싱 후에 검사한다.
 */
export function parseInputText(text) {
  try {
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_JSON_CHARS) {
      return freezeDeep({ ok: false, errors: ['empty-or-too-large'] });
    }
    assertTextDepth(text);
    let data;
    try { data = JSON.parse(text); } catch { return freezeDeep({ ok: false, errors: ['json-parse'] }); }
    assertBounded(data);
    if (data && typeof data === 'object' && !Array.isArray(data)
      && opt(data, 'schema') === DEVQA_REPORT_SCHEMA) {
      const mapped = mapDevQaReport(data);
      if (!mapped.ok) return freezeDeep({ ok: false, kind: DEVQA_REPORT_SCHEMA, errors: mapped.errors });
      return freezeDeep({
        ok: true, combined: true, kind: DEVQA_REPORT_SCHEMA,
        policy: mapped.policy, evidence: mapped.evidence,
        provenance: mapped.provenance, errors: [],
      });
    }
    if (data && typeof data === 'object' && !Array.isArray(data)
      && (Object.hasOwn(data, 'policy') || Object.hasOwn(data, 'evidence')
        || Object.hasOwn(data, 'criteria') || Object.hasOwn(data, 'measurements'))) {
      return freezeDeep({
        ok: true, combined: true, kind: 'combined',
        policy: data.policy ?? data.criteria ?? null,
        evidence: data.evidence ?? data.measurements ?? null,
        provenance: null, errors: [],
      });
    }
    return freezeDeep({ ok: true, combined: false, kind: 'value', value: data, errors: [] });
  } catch (e) {
    return freezeDeep({ ok: false, errors: [String((e && e.message) || e)] });
  }
}
