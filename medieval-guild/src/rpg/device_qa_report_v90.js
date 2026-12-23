// device_qa_report_v90.js — 《다크 솔트》 v9.0 Device QA 보고서 순수 모듈
// ASTRA #608~#613 계약 존중: 승인 기준(policy)과 측정 증거(evidence)는 분리 입력,
// 호스트 주장은 하드웨어 인증(attestation)이 아니며, 미측정은 unknown으로 보존한다.
// 이 모듈은 실기기 측정값을 만들지 않는다. reported-pass여도 finalPass는 항상 false다.
'use strict';

export const MODULE_ID = 'device_qa_report_v90';
export const MODULE_VERSION = '90.0.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const REPORT_SCHEMA = 'device-qa-report/v90';
export const SOURCES = Object.freeze(['physical-device', 'emulated', 'synthetic', 'unknown']);
export const MAX_METRICS = 64;

const str = (x) => typeof x === 'string' && x.length > 0 && x.length <= 128;
const num = (x) => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const count = (x) => Number.isSafeInteger(x) && x >= 0;
const DANGEROUS = new Set(['__proto__', 'constructor', 'prototype']);

// ASTRA 방식: own data property만 읽는다(getter/상속 필드 거부).
function own(o, k) {
  if (!o || typeof o !== 'object') throw Error('object');
  const d = Object.getOwnPropertyDescriptor(o, k);
  if (!d || !Object.hasOwn(d, 'value')) throw Error('field:' + k);
  return d.value;
}
function opt(o, k) { // 없으면 undefined, getter면 throw
  if (!o || typeof o !== 'object') return undefined;
  const d = Object.getOwnPropertyDescriptor(o, k);
  if (!d) return undefined;
  if (!Object.hasOwn(d, 'value')) throw Error('field:' + k);
  return d.value;
}
function rows(a) {
  if (!Array.isArray(a)) throw Error('array');
  const n = own(a, 'length');
  if (!count(n) || n > MAX_METRICS) throw Error('length');
  return Array.from({ length: n }, (_, i) => own(a, String(i)));
}
const freezeDeep = (v) => {
  if (v && typeof v === 'object') { for (const k of Object.keys(v)) freezeDeep(v[k]); Object.freeze(v); }
  return v;
};

/** 승인 기준 정규화. 실패 시 { ok:false, policy:null, errors:[...] } */
export function normalizePolicy(raw) {
  try {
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
      const r = {
        id: own(m, 'id'), unit: own(m, 'unit'), direction: own(m, 'direction'),
        limit: own(m, 'limit'), required: own(m, 'required'),
      };
      if (!str(r.id) || DANGEROUS.has(r.id) || seen.has(r.id) || !str(r.unit)
        || !['min', 'max'].includes(r.direction) || !num(r.limit)
        || typeof r.required !== 'boolean') throw Error('manifest:' + r.id);
      seen.add(r.id);
      return r;
    });
    if (!p.metrics.some((m) => m.required)) throw Error('required');
    return freezeDeep({ ok: true, policy: p, errors: [] });
  } catch (e) {
    return freezeDeep({ ok: false, policy: null, errors: [String(e && e.message || e)] });
  }
}

/**
 * 측정 증거 정규화. 없는 값은 만들지 않고 null/'unknown'으로 보존한다.
 * metrics는 배열 [{id,unit,value}] 또는 맵 {id:{unit,value}|value|null} 허용.
 * 기준에 없는 지표는 unknownMetrics로 보존(판정에 쓰지 않음).
 */
export function normalizeEvidence(raw) {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('evidence');
    const text = (k) => { const v = opt(raw, k); return v === undefined || v === null ? null : (str(v) ? v : (() => { throw Error(k); })()); };
    const numb = (k) => { const v = opt(raw, k); return v === undefined || v === null ? null : (num(v) ? v : (() => { throw Error(k); })()); };
    const sourceRaw = opt(raw, 'source');
    const source = sourceRaw === undefined || sourceRaw === null ? 'unknown'
      : (SOURCES.includes(sourceRaw) ? sourceRaw : (() => { throw Error('source'); })());
    const coverage = numb('coverage');
    if (coverage !== null && coverage > 1) throw Error('coverage');
    const samplesRaw = opt(raw, 'samples');
    const samples = samplesRaw === undefined || samplesRaw === null ? null
      : (count(samplesRaw) ? samplesRaw : (() => { throw Error('samples'); })());

    const rawMetrics = opt(raw, 'metrics');
    let list = [];
    if (rawMetrics !== undefined && rawMetrics !== null) {
      if (Array.isArray(rawMetrics)) {
        list = rows(rawMetrics).map((m) => ({
          id: own(m, 'id'), unit: opt(m, 'unit') ?? null,
          value: opt(m, 'value') === undefined ? null : opt(m, 'value'),
        }));
      } else if (typeof rawMetrics === 'object') {
        const keys = Object.keys(rawMetrics);
        if (keys.length > MAX_METRICS) throw Error('length');
        list = keys.map((id) => {
          const v = own(rawMetrics, id);
          if (v === null || typeof v === 'number') return { id, unit: null, value: v };
          return { id, unit: opt(v, 'unit') ?? null, value: opt(v, 'value') === undefined ? null : opt(v, 'value') };
        });
      } else throw Error('metrics');
    }
    const seen = new Set();
    for (const m of list) {
      if (!str(m.id) || DANGEROUS.has(m.id) || seen.has(m.id)) throw Error('metric:' + m.id);
      if (!(m.unit === null || str(m.unit))) throw Error('unit:' + m.id);
      if (!(m.value === null || num(m.value))) throw Error('value:' + m.id);
      seen.add(m.id);
    }
    return freezeDeep({
      ok: true, errors: [],
      evidence: {
        policyId: text('policyId'), scenario: text('scenario'),
        device: text('device'), renderer: text('renderer'),
        source, durationMs: numb('durationMs'), samples, coverage,
        metrics: list,
      },
    });
  } catch (e) {
    return freezeDeep({ ok: false, evidence: null, errors: [String(e && e.message || e)] });
  }
}

/**
 * 기준+증거 → 보고서. 상태: invalid | fail | incomplete | reported-pass.
 * fail이 incomplete보다 우선(ASTRA). reported-pass 조건: 필수 지표 전부 측정·통과,
 * source='physical-device', 기간/샘플/커버리지 기준 충족, 신원(policyId·scenario·
 * device·renderer) 정확히 일치. 그래도 attested=false, finalPass=false 고정.
 */
export function buildReport(policyRaw, evidenceRaw, opts = {}) {
  const generatedAt = typeof opts?.generatedAt === 'string' ? opts.generatedAt : null;
  const base = {
    schema: REPORT_SCHEMA, module: MODULE_ID, version: MODULE_VERSION,
    generatedAt, attested: false, finalPass: false, mergeAllowed: false,
  };
  const pn = normalizePolicy(policyRaw);
  const en = normalizeEvidence(evidenceRaw);
  if (!pn.ok || !en.ok) {
    return freezeDeep({
      ...base, status: 'invalid',
      criteria: pn.policy, measurements: en.evidence,
      rows: [], unknownMetrics: [],
      summary: { passed: 0, failed: 0, missing: 0, optionalMissing: 0 },
      reasons: [...pn.errors.map((e) => 'policy:' + e), ...en.errors.map((e) => 'evidence:' + e)],
    });
  }
  const p = pn.policy, e = en.evidence, reasons = [];
  // 신원: 값이 있는데 다르면 invalid, 없으면 unknown으로 incomplete.
  let identityMismatch = false;
  for (const [ek, pk] of [['policyId', 'id'], ['scenario', 'scenario'], ['device', 'device'], ['renderer', 'renderer']]) {
    if (e[ek] === null) reasons.push('identity-unknown:' + ek);
    else if (e[ek] !== p[pk]) { identityMismatch = true; reasons.push('identity-mismatch:' + ek); }
  }
  const byId = new Map(e.metrics.map((m) => [m.id, m]));
  const manifestIds = new Set(p.metrics.map((m) => m.id));
  const unknownMetrics = e.metrics.filter((m) => !manifestIds.has(m.id));
  if (unknownMetrics.length) reasons.push('unknown-metrics:' + unknownMetrics.map((m) => m.id).join(','));

  let passed = 0, failed = 0, missing = 0, optionalMissing = 0, unitMismatch = false;
  const reportRows = p.metrics.map((rule) => {
    const m = byId.get(rule.id);
    const value = m ? m.value : null; // 미측정 = null(미확인), 0으로 위조하지 않음
    let state;
    if (m && m.unit !== null && m.unit !== rule.unit) {
      state = 'unknown'; unitMismatch = true; reasons.push('unit-mismatch:' + rule.id);
      if (rule.required) missing++; else optionalMissing++;
    } else if (value === null) {
      state = 'unknown';
      if (rule.required) { missing++; reasons.push('missing:' + rule.id); } else optionalMissing++;
    } else if (rule.direction === 'min' ? value < rule.limit : value > rule.limit) {
      state = 'fail'; failed++; reasons.push('fail:' + rule.id);
    } else { state = 'pass'; passed++; }
    return {
      id: rule.id, unit: rule.unit, direction: rule.direction, limit: rule.limit,
      required: rule.required, value, state,
    };
  });

  if (e.source !== 'physical-device') reasons.push('source:' + e.source);
  if (e.durationMs === null) reasons.push('duration-unknown');
  else if (e.durationMs < p.minDurationMs) reasons.push('duration-short');
  if (e.samples === null) reasons.push('samples-unknown');
  else if (e.samples < p.minSamples) reasons.push('samples-short');
  if (e.coverage === null) reasons.push('coverage-unknown');
  else if (e.coverage < p.minCoverage) reasons.push('coverage-short');

  const incomplete = missing > 0 || unitMismatch || e.source !== 'physical-device'
    || e.durationMs === null || e.durationMs < p.minDurationMs
    || e.samples === null || e.samples < p.minSamples
    || e.coverage === null || e.coverage < p.minCoverage
    || reasons.some((r) => r.startsWith('identity-unknown:'));
  const status = identityMismatch ? 'invalid'
    : failed > 0 ? 'fail' : incomplete ? 'incomplete' : 'reported-pass';

  return freezeDeep({
    ...base, status,
    criteria: p,           // 승인 기준(신뢰 입력)
    measurements: e,       // 측정 결과(미신뢰 입력, unknown 보존)
    rows: reportRows, unknownMetrics,
    summary: { passed, failed, missing, optionalMissing },
    reasons,
  });
}

/** 보고서 JSON 문자열(내보내기용). finalPass는 어떤 경우에도 true가 되지 않는다. */
export function serializeReport(report) {
  const safe = { ...report, attested: false, finalPass: false, mergeAllowed: false };
  return JSON.stringify(safe, null, 2);
}

/** 붙여넣기/파일 텍스트 파싱. {policy,evidence} 합본이면 분리해 돌려준다. */
export function parseInputText(text) {
  if (typeof text !== 'string' || !text.trim()) return freezeDeep({ ok: false, errors: ['empty'] });
  let data;
  try { data = JSON.parse(text); } catch { return freezeDeep({ ok: false, errors: ['json-parse'] }); }
  if (data && typeof data === 'object' && !Array.isArray(data)
    && (Object.hasOwn(data, 'policy') || Object.hasOwn(data, 'evidence')
      || Object.hasOwn(data, 'criteria') || Object.hasOwn(data, 'measurements'))) {
    return freezeDeep({
      ok: true, combined: true,
      policy: data.policy ?? data.criteria ?? null,
      evidence: data.evidence ?? data.measurements ?? null, errors: [],
    });
  }
  return freezeDeep({ ok: true, combined: false, value: data, errors: [] });
}
