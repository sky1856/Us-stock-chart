// Dark Muse Engine v2.5.1 — data intelligence / telemetry layer (v49
// naming per DarkChoco integration spec). Anonymous aggregate events only:
// personal data is rejected at the schema gate, never collected. Funnel and
// churn analysis plans, deterministic A/B assignment with sample guards,
// metric anomaly detection, and privacy planning (minimum collection,
// retention caps, opt-out, k-anonymity). Pure logic, no DOM, no
// Math.random, import 0: merging these files changes no game behavior
// until staged wiring. Every result is a plan/proposal; actual collection
// or transmission stays with the caller under consent rules.
export const ENGINE_VERSION = '2.5.1';
export const MODULE_ID = 'dark_muse_telemetry';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'not-verified', device: 'not-verified' });
export const LIMITS = Object.freeze({
  events: 4096, fields: 64, steps: 64, cohorts: 512, series: 4096,
  variants: 16, values: 64, retentionDaysMax: 365, kAnonymityMin: 20,
  minSamplePerVariant: 100, stringMax: 256,
});
// Field names that must never enter telemetry, matched case-insensitively
// as whole tokens or substrings of the normalized key.
export const PII_KEYS = Object.freeze([
  'email', 'phone', 'name', 'address', 'birth', 'gender', 'ip', 'deviceid',
  'userid', 'accountid', 'playerid', 'nickname', 'realname', 'ssn',
  'passport', 'card', 'token', 'password', 'location', 'gps', 'contact',
]);
export const ALLOWED_FIELD_TYPES = Object.freeze(['enum', 'bucket', 'count', 'bool', 'duration-bucket']);

const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_./-]{0,255}$/;
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, payout: 0, ...extra });
const ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra });
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round4 = (v) => Math.round(v * 10000) / 10000;

// Descriptor-only snapshot: throwing getters are never executed, sparse
// arrays / prototype keys / non-finite or huge numbers are rejected.
function snapshot(value, depth = 0, seen = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return typeof value === 'string' && value.length > 4096 ? undefined : value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER ? value : undefined;
  }
  if (typeof value !== 'object' || depth > 32 || seen.has(value)) return undefined;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > LIMITS.events) return undefined;
      const out = [];
      for (let i = 0; i < value.length; i += 1) {
        const d = Object.getOwnPropertyDescriptor(value, String(i));
        if (!d || !('value' in d)) return undefined; // sparse hole or accessor
        const s = snapshot(d.value, depth + 1, seen);
        if (s === undefined && d.value !== undefined) return undefined;
        out.push(s);
      }
      return out;
    }
    const out = {};
    for (const key of Object.keys(value)) {
      if (BAD_KEYS.has(key)) return undefined;
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) return undefined; // accessor: never execute
      const s = snapshot(d.value, depth + 1, seen);
      if (s === undefined && d.value !== undefined) return undefined;
      out[key] = s;
    }
    return out;
  } catch {
    return undefined;
  }
}
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isId = (v) => typeof v === 'string' && ID_RE.test(v);
const isCount = (v) => Number.isSafeInteger(v) && v >= 0;
function hasPiiKey(key) {
  const norm = key.toLowerCase().replace(/[^a-z0-9]/g, '');
  return PII_KEYS.some((p) => norm === p || norm.includes(p));
}
// FNV-1a 32-bit, deterministic across runs and devices.
function hash32(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// --- Anonymous aggregate event schema -------------------------------------
// fields: [{ name, type }] with type in ALLOWED_FIELD_TYPES. Any PII-named
// field, free-text type, or duplicate name fails closed. The schema carries
// the k-anonymity floor: aggregates below it must be suppressed, not shown.
export function planEventSchema(input) {
  const s = snapshot(input);
  if (!isObj(s) || !isId(s.event) || !Array.isArray(s.fields)
    || s.fields.length === 0 || s.fields.length > LIMITS.fields) {
    return fail('invalid-schema-input');
  }
  const seen = new Set();
  const fields = [];
  for (const f of s.fields) {
    if (!isObj(f) || !isId(f.name) || !ALLOWED_FIELD_TYPES.includes(f.type)) {
      return fail('invalid-field', { field: isObj(f) ? String(f.name) : null });
    }
    if (hasPiiKey(f.name)) return fail('pii-field-forbidden', { field: f.name });
    if (seen.has(f.name)) return fail('duplicate-field', { field: f.name });
    seen.add(f.name);
    // Enum/bucket fields must declare their allowed values up front; a free
    // string must never become publishable just by reaching the k floor.
    let values = null;
    if (f.type === 'enum' || f.type === 'bucket' || f.type === 'duration-bucket') {
      if (!Array.isArray(f.values) || f.values.length === 0 || f.values.length > LIMITS.values) {
        return fail('enum-values-required', { field: f.name });
      }
      const vSeen = new Set();
      for (const v of f.values) {
        if (!isId(v)) return fail('invalid-enum-value', { field: f.name });
        if (vSeen.has(v)) return fail('duplicate-enum-value', { field: f.name, value: v });
        vSeen.add(v);
      }
      values = Object.freeze([...f.values]);
    } else if (f.values !== undefined) {
      return fail('values-not-allowed', { field: f.name });
    }
    fields.push(Object.freeze({ name: f.name, type: f.type, values }));
  }
  const k = s.kAnonymity === undefined ? LIMITS.kAnonymityMin : s.kAnonymity;
  if (!isCount(k) || k < LIMITS.kAnonymityMin) return fail('k-anonymity-too-low');
  return ok({
    event: s.event,
    fields: Object.freeze(fields),
    kAnonymity: k,
    personalData: 'forbidden',
    aggregation: 'anonymous-only',
  });
}

// Validate one aggregate bucket against a schema plan: every field present
// with a bucketed/enum value, bucket size at or above k, no extra keys
// (extra keys are where personal data sneaks in).
export function validateAggregate(schemaPlan, bucket) {
  const p = snapshot(schemaPlan);
  const b = snapshot(bucket);
  if (!isObj(p) || p.ok !== true || !Array.isArray(p.fields) || !isObj(b)) {
    return fail('invalid-aggregate-input');
  }
  const allowed = new Set(p.fields.map((f) => f.name));
  for (const key of Object.keys(b)) {
    if (key !== 'count' && !allowed.has(key)) return fail('unexpected-field', { field: key });
    if (hasPiiKey(key)) return fail('pii-field-forbidden', { field: key });
  }
  if (!isCount(b.count)) return fail('invalid-count');
  if (b.count < p.kAnonymity) {
    return ok({ publishable: false, action: 'suppress-below-k', count: b.count, kAnonymity: p.kAnonymity });
  }
  for (const f of p.fields) {
    const v = b[f.name];
    if (v === undefined) return fail('missing-field', { field: f.name });
    if (f.type === 'count' && !isCount(v)) return fail('invalid-field-value', { field: f.name });
    if (f.type === 'bool' && typeof v !== 'boolean') return fail('invalid-field-value', { field: f.name });
    if (f.type === 'enum' || f.type === 'bucket' || f.type === 'duration-bucket') {
      if (!Array.isArray(f.values) || f.values.length === 0) {
        return fail('enum-values-required', { field: f.name });
      }
      if (typeof v !== 'string' || !f.values.includes(v)) {
        return fail('unregistered-enum-value', { field: f.name, value: typeof v === 'string' ? v : null });
      }
    }
  }
  return ok({ publishable: true, action: 'publish-aggregate', count: b.count });
}

// --- Funnel / churn analysis ----------------------------------------------
// steps: [{ id, count }] in order. Counts must be non-increasing; a later
// step above an earlier one means broken instrumentation, fail closed
// instead of publishing a conversion rate above 100%.
export function planFunnelAnalysis(input) {
  const s = snapshot(input);
  if (!isObj(s) || !Array.isArray(s.steps) || s.steps.length < 2 || s.steps.length > LIMITS.steps) {
    return fail('invalid-funnel-input');
  }
  const seen = new Set();
  const steps = [];
  for (let i = 0; i < s.steps.length; i += 1) {
    const st = s.steps[i];
    if (!isObj(st) || !isId(st.id) || !isCount(st.count)) return fail('invalid-step');
    if (seen.has(st.id)) return fail('duplicate-step', { step: st.id });
    seen.add(st.id);
    if (i > 0 && st.count > steps[i - 1].count) {
      return fail('funnel-count-increase', { step: st.id });
    }
    const prev = i === 0 ? null : steps[i - 1].count;
    steps.push(Object.freeze({
      id: st.id,
      count: st.count,
      conversionFromPrev: prev === null ? 1 : (prev === 0 ? 0 : round4(st.count / prev)),
      dropOff: prev === null ? 0 : prev - st.count,
    }));
  }
  let worst = null;
  for (let i = 1; i < steps.length; i += 1) {
    if (worst === null || steps[i].dropOff > worst.dropOff) worst = steps[i];
  }
  const first = steps[0].count;
  const last = steps[steps.length - 1].count;
  return ok({
    steps: Object.freeze(steps),
    overallConversion: first === 0 ? 0 : round4(last / first),
    biggestDropOffStep: worst ? worst.id : null,
    biggestDropOff: worst ? worst.dropOff : 0,
  });
}

// cohorts: [{ id, size, retained: [counts per period] }] — retained must be
// non-increasing and never above cohort size. Flags cohorts whose latest
// retention falls below the floor so churn work targets them first.
export function planChurnAnalysis(input) {
  const s = snapshot(input);
  if (!isObj(s) || !Array.isArray(s.cohorts) || s.cohorts.length === 0 || s.cohorts.length > LIMITS.cohorts) {
    return fail('invalid-churn-input');
  }
  const floor = s.retentionFloor === undefined ? 0.1 : s.retentionFloor;
  if (typeof floor !== 'number' || !(floor >= 0 && floor <= 1)) return fail('invalid-retention-floor');
  const cohorts = [];
  const atRisk = [];
  const cohortSeen = new Set();
  for (const c of s.cohorts) {
    if (isObj(c) && isId(c.id)) {
      if (cohortSeen.has(c.id)) return fail('duplicate-cohort', { cohort: c.id });
      cohortSeen.add(c.id);
    }
    if (!isObj(c) || !isId(c.id) || !isCount(c.size) || c.size === 0
      || !Array.isArray(c.retained) || c.retained.length === 0 || c.retained.length > LIMITS.steps) {
      return fail('invalid-cohort');
    }
    let prev = c.size;
    const rates = [];
    for (const r of c.retained) {
      if (!isCount(r) || r > prev) return fail('retention-increase', { cohort: c.id });
      rates.push(round4(r / c.size));
      prev = r;
    }
    const latest = rates[rates.length - 1];
    cohorts.push(Object.freeze({ id: c.id, size: c.size, retentionRates: Object.freeze(rates), latestRetention: latest }));
    if (latest < floor) atRisk.push(c.id);
  }
  return ok({ cohorts: Object.freeze(cohorts), atRiskCohorts: Object.freeze(atRisk), retentionFloor: floor });
}

// --- A/B experiment assignment ---------------------------------------------
// Deterministic hash of experiment + anonymous subject key: same subject,
// same variant, on every device and run. Opted-out subjects are never
// assigned. Weights are integer percents summing to exactly 100.
export function assignExperiment(input) {
  const s = snapshot(input);
  if (!isObj(s) || !isId(s.experiment) || typeof s.subjectKey !== 'string'
    || s.subjectKey.length === 0 || s.subjectKey.length > LIMITS.stringMax
    || !Array.isArray(s.variants) || s.variants.length < 2 || s.variants.length > LIMITS.variants) {
    return fail('invalid-experiment-input');
  }
  let total = 0;
  const seen = new Set();
  for (const v of s.variants) {
    if (!isObj(v) || !isId(v.id) || !Number.isSafeInteger(v.weight) || v.weight <= 0 || v.weight > 100) {
      return fail('invalid-variant');
    }
    if (seen.has(v.id)) return fail('duplicate-variant', { variant: v.id });
    seen.add(v.id);
    total += v.weight;
  }
  if (total !== 100) return fail('weights-must-sum-100', { total });
  if (s.optedOut === true) return ok({ assigned: false, reason: 'opted-out', variant: null });
  const bucket = hash32(`${s.experiment}:${s.subjectKey}`) % 100;
  let acc = 0;
  for (const v of s.variants) {
    acc += v.weight;
    if (bucket < acc) return ok({ assigned: true, variant: v.id, bucket });
  }
  return fail('assignment-unreachable');
}

// Sample guard: results are not decision-grade until every variant reaches
// the minimum sample, and a sample-ratio mismatch (observed split far from
// assigned weights) invalidates the read instead of quietly biasing it.
export function planExperimentReadout(input) {
  const s = snapshot(input);
  if (!isObj(s) || !Array.isArray(s.variants) || s.variants.length < 2 || s.variants.length > LIMITS.variants) {
    return fail('invalid-readout-input');
  }
  const minSample = s.minSamplePerVariant === undefined ? LIMITS.minSamplePerVariant : s.minSamplePerVariant;
  if (!isCount(minSample) || minSample === 0) return fail('invalid-min-sample');
  let totalWeight = 0;
  let totalSample = 0;
  const rows = [];
  const readoutSeen = new Set();
  for (const v of s.variants) {
    if (!isObj(v) || !isId(v.id) || !Number.isSafeInteger(v.weight) || v.weight <= 0
      || !isCount(v.sample) || !isCount(v.conversions) || v.conversions > v.sample) {
      return fail('invalid-readout-variant');
    }
    if (readoutSeen.has(v.id)) return fail('duplicate-variant', { variant: v.id });
    readoutSeen.add(v.id);
    totalWeight += v.weight;
    totalSample += v.sample;
    rows.push(v);
  }
  if (totalWeight !== 100) return fail('weights-must-sum-100', { total: totalWeight });
  const underSampled = rows.filter((v) => v.sample < minSample).map((v) => v.id);
  let srm = false;
  if (totalSample > 0) {
    for (const v of rows) {
      const expected = (totalSample * v.weight) / 100;
      if (expected >= 50 && Math.abs(v.sample - expected) / expected > 0.1) srm = true;
    }
  }
  const variants = rows.map((v) => Object.freeze({
    id: v.id,
    sample: v.sample,
    conversionRate: v.sample === 0 ? 0 : round4(v.conversions / v.sample),
  }));
  return ok({
    variants: Object.freeze(variants),
    decisionGrade: underSampled.length === 0 && !srm,
    underSampled: Object.freeze(underSampled),
    sampleRatioMismatch: srm,
    minSamplePerVariant: minSample,
  });
}

// --- Metric anomaly detection ----------------------------------------------
// Compares the latest point with the trailing baseline (mean/stddev).
// A flat baseline (stddev 0) with any change is flagged by ratio instead
// of dividing by zero into a fake infinite z-score.
export function detectMetricAnomaly(input) {
  const s = snapshot(input);
  if (!isObj(s) || !isId(s.metric) || !Array.isArray(s.series)
    || s.series.length < 4 || s.series.length > LIMITS.series) {
    return fail('invalid-anomaly-input');
  }
  for (const v of s.series) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return fail('invalid-series-value');
  }
  const zThreshold = s.zThreshold === undefined ? 3 : s.zThreshold;
  if (typeof zThreshold !== 'number' || !(zThreshold > 0 && zThreshold <= 20)) return fail('invalid-z-threshold');
  const baseline = s.series.slice(0, -1);
  const latest = s.series[s.series.length - 1];
  const mean = baseline.reduce((a, b) => a + b, 0) / baseline.length;
  const variance = baseline.reduce((a, b) => a + (b - mean) ** 2, 0) / baseline.length;
  const stddev = Math.sqrt(variance);
  let anomaly;
  let zScore = null;
  if (stddev === 0) {
    anomaly = latest !== mean;
  } else {
    zScore = round4((latest - mean) / stddev);
    anomaly = Math.abs(zScore) >= zThreshold;
  }
  const direction = latest > mean ? 'spike' : (latest < mean ? 'drop' : 'flat');
  return ok({
    metric: s.metric,
    anomaly,
    direction: anomaly ? direction : 'normal',
    latest,
    baselineMean: round4(mean),
    baselineStddev: round4(stddev),
    zScore,
    action: anomaly ? 'alert-and-investigate' : 'none',
  });
}

// --- Privacy plan ------------------------------------------------------------
// Minimum collection: requested fields are intersected with the schema and
// PII is refused outright. Retention is capped, opt-out stops collection
// and schedules deletion, and exports stay aggregate-only above k.
export function planPrivacy(input) {
  const s = snapshot(input);
  if (!isObj(s) || !Array.isArray(s.requestedFields) || s.requestedFields.length > LIMITS.fields) {
    return fail('invalid-privacy-input');
  }
  for (const f of s.requestedFields) {
    if (!isId(f)) return fail('invalid-requested-field');
    if (hasPiiKey(f)) return fail('pii-field-forbidden', { field: f });
  }
  const retentionDays = s.retentionDays === undefined ? 90 : s.retentionDays;
  if (!isCount(retentionDays) || retentionDays === 0) return fail('invalid-retention');
  const cappedRetention = Math.min(retentionDays, LIMITS.retentionDaysMax);
  const optedOut = s.optedOut === true;
  return ok({
    collect: !optedOut,
    fields: Object.freeze(optedOut ? [] : [...new Set(s.requestedFields)]),
    retentionDays: cappedRetention,
    retentionCapped: cappedRetention !== retentionDays,
    optOut: optedOut,
    deleteExisting: optedOut,
    exportMode: 'aggregate-only',
    kAnonymityMin: LIMITS.kAnonymityMin,
    personalData: 'forbidden',
  });
}

// Integrated plan: schema + privacy + optional funnel/anomaly in one
// fail-closed bundle, so a bad part blocks the whole telemetry plan.
export function planTelemetry(input) {
  const s = snapshot(input);
  if (!isObj(s)) return fail('invalid-telemetry-input');
  const schema = planEventSchema(s.schema);
  if (!schema.ok) return schema;
  const privacy = planPrivacy({
    requestedFields: schema.fields.map((f) => f.name),
    retentionDays: s.retentionDays,
    optedOut: s.optedOut,
  });
  if (!privacy.ok) return privacy;
  let funnel = null;
  if (s.funnel !== undefined) {
    funnel = planFunnelAnalysis(s.funnel);
    if (!funnel.ok) return funnel;
  }
  let anomaly = null;
  if (s.anomaly !== undefined) {
    anomaly = detectMetricAnomaly(s.anomaly);
    if (!anomaly.ok) return anomaly;
  }
  return ok({
    engineVersion: ENGINE_VERSION,
    schema,
    privacy,
    funnel,
    anomaly,
    collect: privacy.collect,
  });
}
