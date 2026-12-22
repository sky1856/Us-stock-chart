// Dark Muse Engine v2.5.1 telemetry QA — independent Node test, no deps.
import assert from 'node:assert/strict';
import {
  BLOCK_META, ENGINE_VERSION, planEventSchema, validateAggregate,
  planFunnelAnalysis, planChurnAnalysis, assignExperiment,
  planExperimentReadout, detectMetricAnomaly, planPrivacy, planTelemetry,
} from '../src/rpg/dark_muse_telemetry_v49.js';

let passed = 0;
const t = (name, fn) => { fn(); passed += 1; console.log(`ok - ${name}`); };

t('meta frozen, version 2.5.1, pure, no deps', () => {
  assert.equal(ENGINE_VERSION, '2.5.1');
  assert.equal(Object.isFrozen(BLOCK_META), true);
  assert.equal(BLOCK_META.kind, 'pure');
  assert.deepEqual([...BLOCK_META.deps], []);
});

const schema = planEventSchema({
  event: 'dungeon_clear',
  fields: [
    { name: 'act', type: 'enum', values: ['act1', 'act2', 'act3'] },
    { name: 'class_bucket', type: 'enum', values: ['warrior', 'mage', 'rogue', 'ranger'] },
    { name: 'clear_time', type: 'duration-bucket', values: ['0-5m', '5-10m', '10m-plus'] },
  ],
});

t('schema accepts anonymous aggregate fields', () => {
  assert.equal(schema.ok, true);
  assert.equal(schema.kAnonymity, 20);
  assert.equal(schema.personalData, 'forbidden');
});

t('schema rejects PII field names', () => {
  for (const name of ['email', 'user_id', 'deviceId', 'player_name', 'ip_address']) {
    const r = planEventSchema({ event: 'x', fields: [{ name, type: 'enum' }] });
    assert.equal(r.ok, false, name);
    assert.equal(r.reason, 'pii-field-forbidden');
  }
});

t('schema rejects free-text type, duplicates, low k', () => {
  assert.equal(planEventSchema({ event: 'x', fields: [{ name: 'note', type: 'text' }] }).ok, false);
  assert.equal(planEventSchema({
    event: 'x',
    fields: [{ name: 'act', type: 'enum', values: ['act1'] }, { name: 'act', type: 'enum', values: ['act1'] }],
  }).reason, 'duplicate-field');
  assert.equal(planEventSchema({
    event: 'x', fields: [{ name: 'act', type: 'enum', values: ['act1'] }], kAnonymity: 5,
  }).reason, 'k-anonymity-too-low');
});

t('aggregate below k is suppressed, at k publishable', () => {
  const small = validateAggregate(schema, { act: 'act1', class_bucket: 'warrior', clear_time: '5-10m', count: 19 });
  assert.equal(small.ok, true);
  assert.equal(small.publishable, false);
  assert.equal(small.action, 'suppress-below-k');
  const big = validateAggregate(schema, { act: 'act1', class_bucket: 'warrior', clear_time: '5-10m', count: 20 });
  assert.equal(big.publishable, true);
});

t('aggregate rejects extra/PII keys and missing fields', () => {
  assert.equal(validateAggregate(schema, {
    act: 'act1', class_bucket: 'warrior', clear_time: '5-10m', count: 50, email: 'a@b.c',
  }).ok, false);
  assert.equal(validateAggregate(schema, { act: 'act1', count: 50 }).reason, 'missing-field');
});

t('funnel conversion and biggest drop-off', () => {
  const r = planFunnelAnalysis({
    steps: [
      { id: 'enter', count: 1000 }, { id: 'fight', count: 800 },
      { id: 'boss', count: 300 }, { id: 'clear', count: 270 },
    ],
  });
  assert.equal(r.ok, true);
  assert.equal(r.overallConversion, 0.27);
  assert.equal(r.biggestDropOffStep, 'boss');
  assert.equal(r.steps[1].conversionFromPrev, 0.8);
});

t('funnel count increase fails closed', () => {
  const r = planFunnelAnalysis({ steps: [{ id: 'a', count: 10 }, { id: 'b', count: 11 }] });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'funnel-count-increase');
});

t('churn retention rates and at-risk cohorts', () => {
  const r = planChurnAnalysis({
    retentionFloor: 0.2,
    cohorts: [
      { id: 'w1', size: 100, retained: [80, 50, 30] },
      { id: 'w2', size: 100, retained: [60, 25, 10] },
    ],
  });
  assert.equal(r.ok, true);
  assert.deepEqual([...r.cohorts[0].retentionRates], [0.8, 0.5, 0.3]);
  assert.deepEqual([...r.atRiskCohorts], ['w2']);
});

t('retention increase fails closed', () => {
  const r = planChurnAnalysis({ cohorts: [{ id: 'w1', size: 100, retained: [50, 60] }] });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'retention-increase');
});

t('A/B assignment is deterministic', () => {
  const input = {
    experiment: 'boss_hp', subjectKey: 'anon-123',
    variants: [{ id: 'control', weight: 50 }, { id: 'treatment', weight: 50 }],
  };
  const a = assignExperiment(input);
  const b = assignExperiment(input);
  assert.equal(a.ok, true);
  assert.equal(a.assigned, true);
  assert.equal(a.variant, b.variant);
  assert.equal(a.bucket, b.bucket);
});

t('A/B split roughly follows weights over many subjects', () => {
  let treatment = 0;
  for (let i = 0; i < 2000; i += 1) {
    const r = assignExperiment({
      experiment: 'exp', subjectKey: `anon-${i}`,
      variants: [{ id: 'control', weight: 70 }, { id: 'treatment', weight: 30 }],
    });
    if (r.variant === 'treatment') treatment += 1;
  }
  assert.ok(treatment > 480 && treatment < 720, `treatment=${treatment}`);
});

t('opted-out subject is never assigned', () => {
  const r = assignExperiment({
    experiment: 'exp', subjectKey: 'anon-1', optedOut: true,
    variants: [{ id: 'a', weight: 50 }, { id: 'b', weight: 50 }],
  });
  assert.equal(r.assigned, false);
  assert.equal(r.variant, null);
});

t('weights must sum to 100', () => {
  const r = assignExperiment({
    experiment: 'exp', subjectKey: 'anon-1',
    variants: [{ id: 'a', weight: 60 }, { id: 'b', weight: 30 }],
  });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'weights-must-sum-100');
});

t('readout sample guard blocks decision-grade', () => {
  const r = planExperimentReadout({
    variants: [
      { id: 'a', weight: 50, sample: 500, conversions: 50 },
      { id: 'b', weight: 50, sample: 40, conversions: 8 },
    ],
  });
  assert.equal(r.ok, true);
  assert.equal(r.decisionGrade, false);
  assert.deepEqual([...r.underSampled], ['b']);
});

t('readout detects sample-ratio mismatch', () => {
  const r = planExperimentReadout({
    variants: [
      { id: 'a', weight: 50, sample: 900, conversions: 90 },
      { id: 'b', weight: 50, sample: 100, conversions: 20 },
    ],
  });
  assert.equal(r.sampleRatioMismatch, true);
  assert.equal(r.decisionGrade, false);
});

t('readout decision-grade when samples sufficient and balanced', () => {
  const r = planExperimentReadout({
    variants: [
      { id: 'a', weight: 50, sample: 1000, conversions: 100 },
      { id: 'b', weight: 50, sample: 1010, conversions: 130 },
    ],
  });
  assert.equal(r.decisionGrade, true);
  assert.equal(r.variants[1].conversionRate, 0.1287);
});

t('anomaly spike and drop detection', () => {
  const spike = detectMetricAnomaly({ metric: 'crashes', series: [10, 11, 9, 10, 11, 10, 60] });
  assert.equal(spike.anomaly, true);
  assert.equal(spike.direction, 'spike');
  const drop = detectMetricAnomaly({ metric: 'dau', series: [1000, 1010, 990, 1005, 995, 1000, 400] });
  assert.equal(drop.anomaly, true);
  assert.equal(drop.direction, 'drop');
  const calm = detectMetricAnomaly({ metric: 'dau', series: [1000, 1010, 990, 1005, 995, 1002] });
  assert.equal(calm.anomaly, false);
});

t('flat baseline change flags without infinite z', () => {
  const r = detectMetricAnomaly({ metric: 'errors', series: [0, 0, 0, 0, 5] });
  assert.equal(r.anomaly, true);
  assert.equal(r.zScore, null);
});

t('privacy plan caps retention and honors opt-out', () => {
  const r = planPrivacy({ requestedFields: ['act', 'class_bucket'], retentionDays: 9999 });
  assert.equal(r.ok, true);
  assert.equal(r.retentionDays, 365);
  assert.equal(r.retentionCapped, true);
  const out = planPrivacy({ requestedFields: ['act'], optedOut: true });
  assert.equal(out.collect, false);
  assert.deepEqual([...out.fields], []);
  assert.equal(out.deleteExisting, true);
});

t('privacy plan refuses PII fields', () => {
  assert.equal(planPrivacy({ requestedFields: ['act', 'email'] }).reason, 'pii-field-forbidden');
});

t('integrated plan bundles schema, privacy, funnel, anomaly', () => {
  const r = planTelemetry({
    schema: { event: 'dungeon_clear', fields: [{ name: 'act', type: 'enum', values: ['act1'] }] },
    retentionDays: 90,
    funnel: { steps: [{ id: 'enter', count: 100 }, { id: 'clear', count: 40 }] },
    anomaly: { metric: 'crashes', series: [1, 2, 1, 2, 1, 20] },
  });
  assert.equal(r.ok, true);
  assert.equal(r.engineVersion, '2.5.1');
  assert.equal(r.collect, true);
  assert.equal(r.anomaly.anomaly, true);
});

t('integrated plan fails closed on any bad part', () => {
  const r = planTelemetry({
    schema: { event: 'x', fields: [{ name: 'email', type: 'enum' }] },
  });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'pii-field-forbidden');
});

t('hostile inputs rejected: getter, sparse, prototype, huge', () => {
  let getterRan = false;
  const evil = { event: 'x' };
  Object.defineProperty(evil, 'fields', { get() { getterRan = true; return []; } });
  assert.equal(planEventSchema(evil).ok, false);
  assert.equal(getterRan, false);
  const sparse = { steps: [{ id: 'a', count: 10 }, , { id: 'b', count: 5 }] }; // eslint-disable-line no-sparse-arrays
  assert.equal(planFunnelAnalysis(sparse).ok, false);
  assert.equal(planPrivacy(JSON.parse('{"requestedFields":["act"],"__proto__":{"x":1}}')).ok, false);
  assert.equal(detectMetricAnomaly({ metric: 'm', series: [1, 2, 3, Number.MAX_VALUE] }).ok, false);
  assert.equal(planFunnelAnalysis({ steps: [{ id: 'a', count: 1e20 }, { id: 'b', count: 1 }] }).ok, false);
});

t('DOT regression: duplicate variant IDs rejected in assignment and readout', () => {
  const dup = [{ id: 'a', weight: 50 }, { id: 'a', weight: 50 }];
  assert.equal(assignExperiment({ experiment: 'exp', subjectKey: 'anon-1', variants: dup }).reason, 'duplicate-variant');
  assert.equal(assignExperiment({ experiment: 'exp', subjectKey: 'anon-1', optedOut: true, variants: dup }).reason, 'duplicate-variant');
  const readout = planExperimentReadout({ variants: [
    { id: 'a', weight: 50, sample: 1000, conversions: 100 },
    { id: 'a', weight: 50, sample: 1000, conversions: 100 },
  ] });
  assert.equal(readout.ok, false);
  assert.equal(readout.reason, 'duplicate-variant');
  assert.equal(planChurnAnalysis({ cohorts: [
    { id: 'w1', size: 100, retained: [50] }, { id: 'w1', size: 100, retained: [40] },
  ] }).reason, 'duplicate-cohort');
});

t('DOT regression: unregistered enum string never publishable at k floor', () => {
  assert.equal(planEventSchema({ event: 'x', fields: [{ name: 'act', type: 'enum' }] }).reason, 'enum-values-required');
  const r = validateAggregate(schema, { act: 'free-text-leak', class_bucket: 'warrior', clear_time: '5-10m', count: 1000 });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'unregistered-enum-value');
  const forged = { ok: true, kAnonymity: 20, fields: [{ name: 'act', type: 'enum' }] };
  assert.equal(validateAggregate(forged, { act: 'anything', count: 1000 }).reason, 'enum-values-required');
});

console.log(`\n${passed} passed`);
