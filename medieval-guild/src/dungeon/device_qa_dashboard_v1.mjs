// Device QA dashboard core: trusted criteria stay separate from measured evidence.
// Pure and dependency-free. Host assertions are not hardware attestation (attested:false).
// Adapters duck-type snapshots from astra_device_*_v1 modules (#608/#609/#611/#612/#613);
// this module never imports or mutates them, and never invents a value: missing data
// stays null and displays as "unknown", never as 0 or a pass.
export const MODULE_ID = 'device_qa_dashboard_v1';
export const MODULE_VERSION = '1.0.0';
export const BLOCK_META = Object.freeze({ id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]) });
export const UNKNOWN_DISPLAY = 'unknown';
export const SOURCES = Object.freeze(['physical-device', 'emulated', 'synthetic', 'unknown']);

const str = x => typeof x === 'string' && x.length > 0 && x.length <= 128;
const num = x => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const count = x => Number.isSafeInteger(x) && x >= 0;
function own(o, k) {
  if (!o || typeof o !== 'object') throw Error('field');
  const d = Object.getOwnPropertyDescriptor(o, k);
  if (!d || !Object.hasOwn(d, 'value')) throw Error('field');
  return d.value;
}
function hasOwn(o, k) {
  if (!o || typeof o !== 'object') return false;
  const d = Object.getOwnPropertyDescriptor(o, k);
  return !!d && Object.hasOwn(d, 'value');
}
function rows(a) {
  if (!Array.isArray(a)) throw Error('array');
  const n = own(a, 'length');
  if (!count(n) || n > 64) throw Error('length');
  return Array.from({ length: n }, (_, i) => own(a, String(i)));
}
const freezeDeep = o => {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    for (const v of Object.values(o)) freezeDeep(v);
    Object.freeze(o);
  }
  return o;
};

// --- Criteria (기준): supplied by the reviewer/host policy, never by evidence. ---
export function normalizeCriteria(criteria) {
  const id = own(criteria, 'id'), scenario = own(criteria, 'scenario');
  const device = own(criteria, 'device'), renderer = own(criteria, 'renderer');
  const minDurationMs = own(criteria, 'minDurationMs');
  const minSamples = own(criteria, 'minSamples');
  const minCoverage = own(criteria, 'minCoverage');
  if (![id, scenario, device, renderer].every(str) || !num(minDurationMs) || minDurationMs === 0
    || !count(minSamples) || minSamples === 0 || !num(minCoverage) || minCoverage <= 0 || minCoverage > 1) {
    throw TypeError('criteria');
  }
  const seen = new Set();
  const metrics = rows(own(criteria, 'metrics')).map(raw => {
    const m = {
      id: own(raw, 'id'),
      label: hasOwn(raw, 'label') ? own(raw, 'label') : own(raw, 'id'),
      unit: own(raw, 'unit'),
      direction: own(raw, 'direction'),
      limit: own(raw, 'limit'),
      required: own(raw, 'required'),
    };
    if (!str(m.id) || !str(m.label) || !str(m.unit) || seen.has(m.id)
      || !['min', 'max'].includes(m.direction) || !num(m.limit) || typeof m.required !== 'boolean') {
      throw TypeError('criteria-metric');
    }
    seen.add(m.id);
    return m;
  });
  if (!metrics.length || !metrics.some(m => m.required)) throw TypeError('criteria-required');
  return freezeDeep({ id, scenario, device, renderer, minDurationMs, minSamples, minCoverage, metrics });
}

// --- Measurement interface (측정 인터페이스) ---
// One measurement: { id, value:number|null, unit? }. null means "not measured".
// limit/direction in a measurement are rejected: evidence cannot move the goalposts.
export function normalizeMeasurement(raw) {
  if (hasOwn(raw, 'limit') || hasOwn(raw, 'direction') || hasOwn(raw, 'required')) throw TypeError('measurement-criteria');
  const id = own(raw, 'id'), value = own(raw, 'value');
  const unit = hasOwn(raw, 'unit') ? own(raw, 'unit') : null;
  if (!str(id) || !(value === null || num(value)) || !(unit === null || str(unit))) throw TypeError('measurement');
  return Object.freeze({ id, value, unit });
}

export function formatMeasurementValue(value, unit) {
  if (value === null || value === undefined || !num(value)) return UNKNOWN_DISPLAY;
  const text = Number.isInteger(value) ? String(value) : String(Math.round(value * 1000) / 1000);
  return unit ? `${text} ${unit}` : text;
}

// Adapters from astra_device_* snapshots. Ids are namespaced so criteria can pick them.
const meas = (id, value, unit) => Object.freeze({ id, value: num(value) ? value : null, unit });

export function measurementsFromFrameStats(snapshot) {
  // astra_device_frame_stats_v1 snapshot(): presentation intervals, not CPU/GPU duration.
  const get = k => (hasOwn(snapshot, k) ? own(snapshot, k) : null);
  const empty = !count(get('count')) || get('count') === 0;
  const v = k => (empty ? null : get(k));
  return Object.freeze([
    meas('frame.meanFps', v('meanFps'), 'fps'),
    meas('frame.low1Fps', v('low1Fps'), 'fps'),
    meas('frame.p95Ms', v('p95Ms'), 'ms'),
    meas('frame.p99Ms', v('p99Ms'), 'ms'),
    meas('frame.maxMs', v('maxMs'), 'ms'),
    meas('frame.overBudget', v('overBudget'), 'count'),
    meas('frame.count', empty ? null : get('count'), 'count'),
  ]);
}

export function measurementsFromMemoryEvidence(snapshot) {
  // astra_device_memory_evidence_v1 snapshot(): trend evidence, not leak proof.
  const get = k => (hasOwn(snapshot, k) ? own(snapshot, k) : null);
  const known = get('known');
  const has = count(known) && known > 0;
  return Object.freeze([
    meas('memory.coverage', has ? get('coverage') : null, 'ratio'),
    meas('memory.suspect', has ? get('suspect') : null, 'count'),
    meas('memory.peak', get('peak'), 'value'),
    meas('memory.unknown', get('unknown'), 'count'),
    meas('memory.gaps', get('gaps'), 'count'),
  ]);
}

export function measurementsFromTimingRows(timingRows) {
  // astra_device_timing_align_v1 drainThrough() rows: gpuMs null = unresolved/disjoint.
  const list = rows(timingRows);
  const cpu = [], gpu = [];
  let disjoint = 0;
  for (const r of list) {
    const cpuMs = own(r, 'cpuMs'), gpuMs = own(r, 'gpuMs');
    if (!num(cpuMs) || !(gpuMs === null || num(gpuMs))) throw TypeError('timing-row');
    cpu.push(cpuMs);
    if (gpuMs === null) disjoint++; else gpu.push(gpuMs);
  }
  const mean = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
  const max = a => (a.length ? Math.max(...a) : null);
  return Object.freeze([
    meas('timing.cpuMeanMs', mean(cpu), 'ms'),
    meas('timing.cpuMaxMs', max(cpu), 'ms'),
    meas('timing.gpuMeanMs', mean(gpu), 'ms'),
    meas('timing.gpuMaxMs', max(gpu), 'ms'),
    meas('timing.disjoint', list.length ? disjoint : null, 'count'),
    meas('timing.samples', list.length ? list.length : null, 'count'),
  ]);
}

// --- Evaluation: criteria (trusted) x evidence (untrusted) -> report ---
function evaluateRows(criteria, byId) {
  return criteria.metrics.map(m => {
    const hit = byId.get(m.id);
    const value = hit ? hit.value : null;
    const status = value === null ? 'unknown'
      : (m.direction === 'max' ? value > m.limit : value < m.limit) ? 'fail' : 'pass';
    return {
      id: m.id, label: m.label, unit: m.unit, direction: m.direction, limit: m.limit,
      required: m.required, value, display: formatMeasurementValue(value, m.unit), status,
      margin: value === null ? null : (m.direction === 'max' ? m.limit - value : value - m.limit),
    };
  });
}

export function buildDeviceQaReport(criteriaInput, evidenceInput = null) {
  const criteria = normalizeCriteria(criteriaInput); // invalid criteria: throw (programmer error)
  const base = { schema: MODULE_ID, version: MODULE_VERSION, criteria };
  const unknownEvidence = { source: 'unknown', durationMs: null, samples: null, coverage: null };
  try {
    if (evidenceInput === null || evidenceInput === undefined) {
      const reportRows = evaluateRows(criteria, new Map());
      return freezeDeep({
        ...base, evidence: unknownEvidence, rows: reportRows,
        result: { status: 'incomplete', passed: 0, failed: 0, unknown: reportRows.filter(r => r.required).length, optionalUnknown: reportRows.filter(r => !r.required).length, reasons: ['no-evidence'], attested: false },
      });
    }
    const source = own(evidenceInput, 'source');
    const durationMs = own(evidenceInput, 'durationMs');
    const samples = own(evidenceInput, 'samples');
    const coverage = own(evidenceInput, 'coverage');
    if (!SOURCES.includes(source) || !num(durationMs) || !count(samples) || !num(coverage) || coverage > 1) {
      throw TypeError('evidence');
    }
    const known = new Map(criteria.metrics.map(m => [m.id, m]));
    const byId = new Map();
    for (const raw of rows(own(evidenceInput, 'measurements'))) {
      const m = normalizeMeasurement(raw);
      const rule = known.get(m.id);
      if (!rule || byId.has(m.id) || (m.unit !== null && m.unit !== rule.unit)) throw TypeError('evidence-metric');
      byId.set(m.id, m);
    }
    const reportRows = evaluateRows(criteria, byId);
    const passed = reportRows.filter(r => r.status === 'pass').length;
    const failed = reportRows.filter(r => r.status === 'fail').length;
    const unknown = reportRows.filter(r => r.status === 'unknown' && r.required).length;
    const optionalUnknown = reportRows.filter(r => r.status === 'unknown' && !r.required).length;
    const reasons = [];
    if (failed) reasons.push('metric-fail');
    if (unknown) reasons.push('required-unknown');
    if (source !== 'physical-device') reasons.push('source-not-physical-device');
    if (durationMs < criteria.minDurationMs) reasons.push('duration-below-minimum');
    if (samples < criteria.minSamples) reasons.push('samples-below-minimum');
    if (coverage < criteria.minCoverage) reasons.push('coverage-below-minimum');
    const status = failed ? 'fail' : reasons.length ? 'incomplete' : 'reported-pass';
    return freezeDeep({
      ...base,
      evidence: { source, durationMs, samples, coverage },
      rows: reportRows,
      result: { status, passed, failed, unknown, optionalUnknown, reasons, attested: false },
    });
  } catch {
    const reportRows = evaluateRows(criteria, new Map());
    return freezeDeep({
      ...base, evidence: unknownEvidence, rows: reportRows,
      result: { status: 'invalid', passed: 0, failed: 0, unknown: reportRows.filter(r => r.required).length, optionalUnknown: reportRows.filter(r => !r.required).length, reasons: ['invalid-evidence'], attested: false },
    });
  }
}

// --- JSON report / export (pure; host owns download/storage) ---
export function serializeDeviceQaReport(report) {
  if (!report || own(report, 'schema') !== MODULE_ID) throw TypeError('report');
  return `${JSON.stringify(report, null, 2)}\n`;
}

export function createJsonExport(report) {
  const content = serializeDeviceQaReport(report);
  const rawId = own(own(report, 'criteria'), 'id');
  const safe = String(rawId).replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'report';
  return Object.freeze({
    filename: `device-qa-${safe}.json`,
    mimeType: 'application/json',
    content,
  });
}

// --- Stateful dashboard wrapper over the pure functions above ---
export function createDeviceQaDashboard({ criteria } = {}) {
  const fixedCriteria = normalizeCriteria(criteria);
  let report = buildDeviceQaReport(fixedCriteria, null);
  let runs = 0;
  return Object.freeze({
    criteria: () => fixedCriteria,
    // Returns false (keeping the previous report) when evidence is invalid.
    record(evidence) {
      const next = buildDeviceQaReport(fixedCriteria, evidence);
      if (next.result.status === 'invalid') return false;
      report = next;
      runs++;
      return true;
    },
    reset() { report = buildDeviceQaReport(fixedCriteria, null); runs = 0; },
    snapshot() {
      return freezeDeep({
        status: report.result.status, source: report.evidence.source, runs,
        passed: report.result.passed, failed: report.result.failed,
        unknown: report.result.unknown, optionalUnknown: report.result.optionalUnknown,
        reasons: [...report.result.reasons], attested: false,
        rows: report.rows.map(r => ({ ...r })),
      });
    },
    report: () => report,
    exportJson: () => createJsonExport(report),
  });
}
