// device_qa_report_v1.mjs — Device QA 보고서 순수 코어 (통합본 v1)
// #623 device_qa_dashboard_v1 + #625 device_qa_report_v90 통합. 원칙:
// - 승인 기준(criteria/policy)과 측정 증거(evidence)는 분리 입력. 증거는 기준을 바꿀 수 없다.
// - 미측정은 null/'unknown'으로 보존한다. 0이나 통과로 위조하지 않는다.
// - attested/finalPass/mergeAllowed/authorized는 어떤 경로에서도 false 고정.
//   이 모듈의 reported-pass는 "호스트가 코드로 직접 넣은 증거" 전용이며,
//   붙여넣은 비신뢰 JSON은 device_qa_web_preview_v1을 거쳐야 한다(#634).
// - 엄격 검증: 신원(policyId·scenario·device·renderer) 불일치=invalid, 누락=incomplete,
//   단위 누락/불일치·미지 지표·증거 내 limit/인증 주장 필드=invalid. 입력은 bounded.
export const MODULE_ID = 'device_qa_report_v1';
export const MODULE_VERSION = '1.0.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const REPORT_SCHEMA = 'device-qa-report/v1';
export const SOURCES = Object.freeze(['physical-device', 'emulated', 'synthetic', 'unknown']);
export const UNKNOWN_DISPLAY = 'unknown';
export const MAX_METRICS = 64;
export const MAX_STRING = 128;
export const MAX_JSON_CHARS = 262144; // #634 canonical preview bound와 동일

const str = (x) => typeof x === 'string' && x.length > 0 && x.length <= MAX_STRING;
const num = (x) => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const count = (x) => Number.isSafeInteger(x) && x >= 0;
const DANGEROUS = new Set(['__proto__', 'constructor', 'prototype']);
// 입력이 스스로 주장할 수 없는 필드. 있으면 invalid (조용히 무시하지 않는다).
const CLAIM_FIELDS = ['attested', 'finalPass', 'mergeAllowed', 'authorized', 'preview', 'status'];

// own data property만 읽는다(getter/상속 필드 거부).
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
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    for (const k of Object.keys(v)) freezeDeep(v[k]);
    Object.freeze(v);
  }
  return v;
};
function rejectClaims(raw) {
  for (const k of CLAIM_FIELDS) if (opt(raw, k) !== undefined) throw Error('claim:' + k);
}

/** 승인 기준 정규화. 실패 시 { ok:false, policy:null, errors:[...] } (throw 없음) */
export function normalizePolicy(raw) {
  try {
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
        id,
        label: opt(m, 'label') === undefined ? id : opt(m, 'label'),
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

/**
 * 측정 증거 정규화. 없는 값은 만들지 않고 null/'unknown'으로 보존한다.
 * metrics는 배열 [{id,unit,value}]만 허용한다(#625 맵 형태는 단위 생략을 허용해 폐기).
 * unit은 필수 문자열이어야 하며(#634), 기준 단위와의 일치 여부는 build에서 검사한다.
 * value 누락/null은 미측정(unknown)이다.
 */
export function normalizeEvidence(raw) {
  try {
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

    const rawMetrics = opt(raw, 'metrics');
    // #623 measurements 키도 증거 지표로 받지 않는다: 키 이름은 metrics 하나로 고정.
    if (opt(raw, 'measurements') !== undefined) throw Error('measurements-key');
    let list = [];
    if (rawMetrics !== undefined && rawMetrics !== null) {
      list = rows(rawMetrics).map((m) => {
        // 증거가 자기 한계를 들고 오면 invalid: 기준은 policy에만 있다.
        for (const k of ['limit', 'direction', 'required']) {
          if (opt(m, k) !== undefined) throw Error('measurement-criteria:' + k);
        }
        const value = opt(m, 'value');
        return {
          id: own(m, 'id'),
          unit: own(m, 'unit'), // 누락 시 throw (#634)
          value: value === undefined ? null : value,
        };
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
        source, durationMs: numb('durationMs'), samples, coverage,
        metrics: list,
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

/**
 * 기준+증거 → 보고서. 상태: invalid | fail | incomplete | reported-pass.
 * 우선순위: invalid(형식/신원 불일치/단위·미지 지표) > fail > incomplete > reported-pass.
 * reported-pass 조건: 필수 지표 전부 측정·통과, source='physical-device',
 * 기간/샘플/커버리지 기준 충족, 신원 정확히 일치. 그래도 attested/finalPass/
 * mergeAllowed/authorized는 false 고정. throw하지 않는다.
 * 주의: 붙여넣은 JSON을 이 함수에 직접 넣지 말 것 — preview 어댑터가 경계다.
 */
export function buildDeviceQaReport(policyRaw, evidenceRaw, opts = {}) {
  const generatedAt = opts && typeof opts.generatedAt === 'string' && opts.generatedAt.length <= 64
    ? opts.generatedAt : null;
  const base = {
    schema: REPORT_SCHEMA, module: MODULE_ID, version: MODULE_VERSION,
    generatedAt, attested: false, finalPass: false, mergeAllowed: false,
    authorized: false, preview: false,
  };
  const pn = normalizePolicy(policyRaw);
  const en = normalizeEvidence(evidenceRaw);
  if (!pn.ok || !en.ok) {
    return freezeDeep({
      ...base, status: 'invalid',
      criteria: pn.policy, measurements: en.evidence,
      rows: [], unknownMetrics: [],
      summary: { passed: 0, failed: 0, missing: 0, optionalMissing: 0, unknown: 0 },
      reasons: [...pn.errors.map((e) => 'policy:' + e), ...en.errors.map((e) => 'evidence:' + e)],
    });
  }
  const p = pn.policy, e = en.evidence, reasons = [];
  let identityMismatch = false;
  for (const [ek, pk] of [['policyId', 'id'], ['scenario', 'scenario'], ['device', 'device'], ['renderer', 'renderer']]) {
    if (e[ek] === null) reasons.push('identity-unknown:' + ek);
    else if (e[ek] !== p[pk]) { identityMismatch = true; reasons.push('identity-mismatch:' + ek); }
  }
  const byId = new Map(e.metrics.map((m) => [m.id, m]));
  const manifestIds = new Set(p.metrics.map((m) => m.id));
  const unknownMetrics = e.metrics.filter((m) => !manifestIds.has(m.id));
  // 미지 지표는 보존하되 invalid다(#623). #625처럼 사유만 남기고 통과시키지 않는다.
  for (const m of unknownMetrics) reasons.push('unknown-metric:' + m.id);

  let passed = 0, failed = 0, missing = 0, optionalMissing = 0, unitMismatch = false;
  const reportRows = p.metrics.map((rule) => {
    const m = byId.get(rule.id);
    const value = m ? m.value : null; // 미측정 = null(unknown), 0으로 위조하지 않음
    let status;
    if (m && m.unit !== rule.unit) {
      status = 'unknown'; unitMismatch = true; reasons.push('unit-mismatch:' + rule.id);
      if (rule.required) missing++; else optionalMissing++;
    } else if (value === null) {
      status = 'unknown';
      if (rule.required) { missing++; reasons.push('missing:' + rule.id); } else optionalMissing++;
    } else if (rule.direction === 'min' ? value < rule.limit : value > rule.limit) {
      status = 'fail'; failed++; reasons.push('fail:' + rule.id);
    } else { status = 'pass'; passed++; }
    return {
      id: rule.id, label: rule.label, unit: rule.unit, direction: rule.direction,
      limit: rule.limit, required: rule.required, value,
      display: formatMeasurementValue(value, rule.unit), status,
      margin: value === null || status === 'unknown' ? null
        : (rule.direction === 'max' ? rule.limit - value : value - rule.limit),
    };
  });

  if (e.source !== 'physical-device') reasons.push('source:' + e.source);
  if (e.durationMs === null) reasons.push('duration-unknown');
  else if (e.durationMs < p.minDurationMs) reasons.push('duration-short');
  if (e.samples === null) reasons.push('samples-unknown');
  else if (e.samples < p.minSamples) reasons.push('samples-short');
  if (e.coverage === null) reasons.push('coverage-unknown');
  else if (e.coverage < p.minCoverage) reasons.push('coverage-short');

  const invalid = identityMismatch || unitMismatch || unknownMetrics.length > 0;
  const incomplete = missing > 0 || e.source !== 'physical-device'
    || e.durationMs === null || e.durationMs < p.minDurationMs
    || e.samples === null || e.samples < p.minSamples
    || e.coverage === null || e.coverage < p.minCoverage
    || reasons.some((r) => r.startsWith('identity-unknown:'));
  const status = invalid ? 'invalid' : failed > 0 ? 'fail' : incomplete ? 'incomplete' : 'reported-pass';

  return freezeDeep({
    ...base, status,
    criteria: p,        // 승인 기준(신뢰 입력)
    measurements: e,    // 측정 결과(unknown 보존)
    rows: reportRows, unknownMetrics,
    summary: { passed, failed, missing, optionalMissing, unknown: missing + optionalMissing },
    reasons,
  });
}

/**
 * canonical(#634) 형태의 정책 객체: createDeviceQaPolicy(policy).evaluate(evidence).
 * policy가 유효하지 않으면 throw한다(preview 어댑터가 invalid로 변환).
 * 아스트라 canonical astra_device_qa_policy_v1이 들어오면 preview 어댑터의
 * factory 인자로 그쪽을 주입할 수 있다 — 이 코어는 그 계약의 로컬 구현이다.
 */
export function createDeviceQaPolicy(policyRaw) {
  const pn = normalizePolicy(policyRaw);
  if (!pn.ok) throw TypeError('policy:' + pn.errors.join(','));
  const policy = pn.policy;
  return Object.freeze({
    policy,
    evaluate(evidenceRaw) { return buildDeviceQaReport(policy, evidenceRaw); },
  });
}

// --- 측정 어댑터 (#623): astra_device_* 스냅샷 모양을 duck-type으로 읽는다.
// import/변경 없이 값만 옮기며, 없는 값은 null(unknown)로 남긴다.
const meas = (id, unit, value) => Object.freeze({ id, unit, value: num(value) ? value : null });
const getOrNull = (o, k) => (opt(o, k) === undefined ? null : opt(o, k));

export function measurementsFromFrameStats(snapshot) {
  // presentation interval 통계. CPU/GPU duration이 아니다.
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
  // 추세 증거. 누수 증명이 아니다.
  const known = getOrNull(snapshot, 'known');
  const has = count(known) && known > 0;
  return Object.freeze([
    meas('memory.coverage', 'ratio', has ? getOrNull(snapshot, 'coverage') : null),
    meas('memory.suspect', 'count', has ? getOrNull(snapshot, 'suspect') : null),
    meas('memory.peak', 'value', getOrNull(snapshot, 'peak')),
    meas('memory.unknown', 'count', getOrNull(snapshot, 'unknown')),
    meas('memory.gaps', 'count', getOrNull(snapshot, 'gaps')),
  ]);
}

export function measurementsFromTimingRows(timingRows) {
  // gpuMs null = unresolved/disjoint. 해결된 행만으로 GPU 평균을 낸다.
  const list = rows(timingRows);
  const cpu = [], gpu = [];
  let disjoint = 0;
  for (const r of list) {
    const cpuMs = own(r, 'cpuMs'), gpuMs = own(r, 'gpuMs');
    if (!num(cpuMs) || !(gpuMs === null || num(gpuMs))) throw TypeError('timing-row');
    cpu.push(cpuMs);
    if (gpuMs === null) disjoint++; else gpu.push(gpuMs);
  }
  const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
  const max = (a) => (a.length ? Math.max(...a) : null);
  return Object.freeze([
    meas('timing.cpuMeanMs', 'ms', mean(cpu)),
    meas('timing.cpuMaxMs', 'ms', max(cpu)),
    meas('timing.gpuMeanMs', 'ms', mean(gpu)),
    meas('timing.gpuMaxMs', 'ms', max(gpu)),
    meas('timing.disjoint', 'count', list.length ? disjoint : null),
    meas('timing.samples', 'count', list.length ? list.length : null),
  ]);
}

// --- JSON 보고서/내보내기 (순수; 다운로드/저장은 호스트 몫) ---
export function serializeDeviceQaReport(report) {
  if (!report || own(report, 'schema') !== REPORT_SCHEMA) throw TypeError('report');
  const safe = {
    ...report,
    attested: false, finalPass: false, mergeAllowed: false, authorized: false,
    // preview 보고서가 어떤 경로로든 reported-pass로 직렬화되지 않게 강등한다.
    status: report.preview === true && report.status === 'reported-pass'
      ? 'unverified-preview' : report.status,
  };
  return `${JSON.stringify(safe, null, 2)}\n`;
}

export function createJsonExport(report) {
  const content = serializeDeviceQaReport(report);
  const criteria = opt(report, 'criteria');
  const rawId = criteria && typeof criteria === 'object' ? opt(criteria, 'id') : null;
  const safe = String(rawId ?? 'report').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'report';
  return Object.freeze({
    filename: `device-qa-${report.preview === true ? 'preview-' : ''}${safe}.json`,
    mimeType: 'application/json',
    content,
  });
}

/** 붙여넣기 텍스트 파싱(bounded). {policy,evidence} 합본이면 분리해 돌려준다. */
export function parseInputText(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > MAX_JSON_CHARS) {
    return freezeDeep({ ok: false, errors: ['empty-or-too-large'] });
  }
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
