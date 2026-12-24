// test_act1_cinematic_cues_v49.js — III9 시네마틱 큐 독립 Node QA.
// 실행: node medieval-guild/qa/test_act1_cinematic_cues_v49.js
// 검증 수준: module_qa까지만. 본편 통합/실제 재생/실기기는 미검증이다.

import {
  ACT1_CINEMATIC_CUES_SCHEMA,
  BOSS_DEFEAT_ALIAS_RECORD,
  BOSS_DEFEAT_RECORD,
  CINEMATIC_CUES,
  CINEMATIC_LIMITS,
  REDUCED_MOTION_FACTORS,
  VERIFICATION_LEVELS,
  getCinematicCue,
  listCinematicCues,
  planCinematicCue,
  sampleCinematicCue,
  validateCinematicCues,
} from '../src/rpg/act1_cinematic_cues_v49.js';

let passed = 0;
let failed = 0;
const failures = [];

function check(name, condition) {
  if (condition) passed += 1;
  else { failed += 1; failures.push(name); }
}
function eq(name, actual, expected) {
  check(`${name} (got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)})`,
    actual === expected);
}
function near(name, actual, expected, eps = 1e-9) {
  check(`${name} (got ${actual}, want ~${expected})`,
    typeof actual === 'number' && Math.abs(actual - expected) <= eps);
}
function hasError(name, result, code) {
  check(`${name} (errors=${JSON.stringify(result.errors)})`,
    result.ok === false && result.errors.some((e) => e === code || e.startsWith(`${code}:`)));
}
function cloneCues() {
  return JSON.parse(JSON.stringify(CINEMATIC_CUES));
}

/* ── 기본 데이터/목록/조회 ─────────────────────────────────────────────── */

eq('schema', ACT1_CINEMATIC_CUES_SCHEMA, 'act1_cinematic_cues_v49');
eq('canonical record', BOSS_DEFEAT_RECORD, 'boss_defeat:blood_lord');
eq('alias record', BOSS_DEFEAT_ALIAS_RECORD, 'boss_defeat:azgorath');

const validation = validateCinematicCues();
eq('builtin validate ok', validation.ok, true);
eq('builtin cueCount', validation.cueCount, 4);
eq('builtin errors empty', validation.errors.length, 0);
eq('verification level is module_qa', validation.verificationLevel, 'module_qa');
check('unverified lists integration/playback/device',
  validation.unverified.includes(VERIFICATION_LEVELS.main_integration)
  && validation.unverified.includes(VERIFICATION_LEVELS.real_playback)
  && validation.unverified.includes(VERIFICATION_LEVELS.real_device));
check('verification levels distinct',
  new Set(Object.values(VERIFICATION_LEVELS)).size === 4);

const list = listCinematicCues();
eq('list length', list.length, 4);
eq('list ids', list.map((c) => c.id).join(','),
  'boss_entrance,phase_transition,enrage,boss_defeat');
check('all names Korean', list.every((c) => /^[가-힣 ]+$/.test(c.nameKo)));
eq('entrance skippable', list[0].skippable, true);
eq('phase not skippable', list[1].skippable, false);
eq('enrage not skippable', list[2].skippable, false);
eq('defeat skippable', list[3].skippable, true);
eq('defeat requires canonical record', list[3].requiresRecord, BOSS_DEFEAT_RECORD);
check('others require no record',
  list.slice(0, 3).every((c) => c.requiresRecord === null));
check('durations within limits', list.every((c) => c.durationMs >= CINEMATIC_LIMITS.minDurationMs
  && c.durationMs <= CINEMATIC_LIMITS.maxDurationMs));
check('list frozen', Object.isFrozen(list) && list.every((c) => Object.isFrozen(c)));

const entrance = getCinematicCue('boss_entrance');
eq('get entrance name', entrance.nameKo, '보스 등장');
eq('get entrance segments', entrance.segments.length, 3);
check('get returns frozen clone',
  Object.isFrozen(entrance) && Object.isFrozen(entrance.segments)
  && Object.isFrozen(entrance.segments[0]) && entrance !== CINEMATIC_CUES[0]);
eq('get unknown null', getCinematicCue('nope'), null);
eq('get __proto__ null', getCinematicCue('__proto__'), null);
eq('get constructor null', getCinematicCue('constructor'), null);
eq('get numeric null', getCinematicCue(42), null);
eq('get null null', getCinematicCue(null), null);
eq('get object null (getter untouched)',
  getCinematicCue({ get id() { throw new Error('must not run'); } }), null);

/* ── 타임라인 가설 수치 ────────────────────────────────────────────────── */

for (const c of CINEMATIC_CUES) {
  eq(`${c.id} first segment starts 0`, c.segments[0].startMs, 0);
  eq(`${c.id} last segment ends at duration`,
    c.segments[c.segments.length - 1].endMs, c.durationMs);
  check(`${c.id} letterbox within cap`, c.segments.every((s) => s.letterboxFrom >= 0
    && s.letterboxFrom <= CINEMATIC_LIMITS.maxLetterboxRatio
    && s.letterboxTo >= 0 && s.letterboxTo <= CINEMATIC_LIMITS.maxLetterboxRatio));
  check(`${c.id} slow within range`, c.segments.every((s) => s.slowFrom >= 0.1
    && s.slowFrom <= 1 && s.slowTo >= 0.1 && s.slowTo <= 1));
  check(`${c.id} shake within range`, c.segments.every((s) => s.shakeFrom >= 0
    && s.shakeFrom <= 1 && s.shakeTo >= 0 && s.shakeTo <= 1
    && s.shakeDecayPerSec >= 0 && s.shakeDecayPerSec <= 5));
  check(`${c.id} ends neutral`, c.segments[c.segments.length - 1].letterboxTo === 0
    && c.segments[c.segments.length - 1].slowTo === 1
    && c.segments[c.segments.length - 1].shakeTo === 0);
}
const peak = (c, key) => Math.max(...c.segments.flatMap((s) => [s[`${key}From`], s[`${key}To`]]));
const troughSlow = (c) => Math.min(...c.segments.flatMap((s) => [s.slowFrom, s.slowTo]));
near('entrance letterbox peak hypothesis', peak(CINEMATIC_CUES[0], 'letterbox'), 0.14);
near('defeat letterbox peak hypothesis', peak(CINEMATIC_CUES[3], 'letterbox'), 0.16);
near('enrage shake peak hypothesis', peak(CINEMATIC_CUES[2], 'shake'), 0.9);
near('defeat slow trough hypothesis', troughSlow(CINEMATIC_CUES[3]), 0.25);
near('entrance slow trough hypothesis', troughSlow(CINEMATIC_CUES[0]), 0.35);

/* ── 샘플링 보간 ───────────────────────────────────────────────────────── */

const s0 = sampleCinematicCue('boss_entrance', 0);
eq('sample t0 ok', s0.ok, true);
near('sample t0 letterbox', s0.sample.letterboxRatio, 0);
near('sample t0 slow', s0.sample.slowMotion, 1);
near('sample t0 shake', s0.sample.shakeIntensity, 0);

const sMid = sampleCinematicCue('boss_entrance', 450); // 1구간 중간
eq('sample mid segment', sMid.sample.segmentIndex, 0);
near('sample mid progress', sMid.sample.segmentProgress, 0.5);
near('sample mid letterbox lerp', sMid.sample.letterboxRatio, 0.07);
near('sample mid slow lerp', sMid.sample.slowMotion, 0.675);
near('sample mid shake decayed', sMid.sample.shakeIntensity,
  0.275 * Math.exp(-0.6 * 0.45), 1e-12);

const sBoundary = sampleCinematicCue('boss_entrance', 900);
eq('sample boundary next segment', sBoundary.sample.segmentIndex, 1);
near('sample boundary letterbox', sBoundary.sample.letterboxRatio, 0.14);
near('sample boundary slow', sBoundary.sample.slowMotion, 0.35);
near('sample boundary shake (no decay yet)', sBoundary.sample.shakeIntensity, 0.55);

const sEnd = sampleCinematicCue('boss_entrance', 3600);
eq('sample end ok', sEnd.ok, true);
near('sample end letterbox', sEnd.sample.letterboxRatio, 0);
near('sample end slow', sEnd.sample.slowMotion, 1);
near('sample end shake', sEnd.sample.shakeIntensity, 0);

const sFrac = sampleCinematicCue('enrage', 350.5);
eq('sample fractional t ok', sFrac.ok, true);
check('sample frozen', Object.isFrozen(sFrac) && Object.isFrozen(sFrac.sample));

const sReduced = sampleCinematicCue('boss_defeat', 1000, { reducedMotion: true });
const sNormal = sampleCinematicCue('boss_defeat', 1000);
near('reduced shake quarter', sReduced.sample.shakeIntensity,
  sNormal.sample.shakeIntensity * REDUCED_MOTION_FACTORS.shakeScale, 1e-12);
near('reduced slow depth quarter', sReduced.sample.slowMotion,
  1 - (1 - sNormal.sample.slowMotion) * REDUCED_MOTION_FACTORS.slowMotionDepthScale, 1e-12);
near('reduced letterbox unchanged', sReduced.sample.letterboxRatio,
  sNormal.sample.letterboxRatio);
check('reduced slow closer to 1', sReduced.sample.slowMotion > sNormal.sample.slowMotion);

hasError('sample unknown cue', sampleCinematicCue('nope', 0), 'unknown_cue_id');
hasError('sample proto cue', sampleCinematicCue('__proto__', 0), 'unknown_cue_id');
hasError('sample numeric cue', sampleCinematicCue(7, 0), 'unknown_cue_id');
hasError('sample NaN t', sampleCinematicCue('enrage', NaN), 'invalid_time');
hasError('sample Infinity t', sampleCinematicCue('enrage', Infinity), 'invalid_time');
hasError('sample huge t', sampleCinematicCue('enrage', 1e308), 'time_out_of_range');
hasError('sample negative t', sampleCinematicCue('enrage', -1), 'time_out_of_range');
hasError('sample past end', sampleCinematicCue('enrage', 2801), 'time_out_of_range');
hasError('sample string t', sampleCinematicCue('enrage', '100'), 'invalid_time');
hasError('sample bad reducedMotion type',
  sampleCinematicCue('enrage', 0, { reducedMotion: 'yes' }), 'invalid_reduced_motion');
hasError('sample extra option', sampleCinematicCue('enrage', 0, { volume: 1 }),
  'options_extra_key');
let sampleGetterRan = false;
hasError('sample throwing getter option rejected',
  sampleCinematicCue('enrage', 0, {
    get reducedMotion() { sampleGetterRan = true; throw new Error('boom'); },
  }), 'accessor_or_hidden_property');
eq('sample getter not executed', sampleGetterRan, false);

/* ── 재생 계획: 기록 게이트/격노/스킵/reducedMotion ────────────────────── */

const planEntrance = planCinematicCue({ cueId: 'boss_entrance' });
eq('plan entrance ok without records', planEntrance.ok, true);
eq('plan grantsRecord null', planEntrance.grantsRecord, null);
eq('plan createsRecord false', planEntrance.createsRecord, false);
eq('plan playback full', planEntrance.plan.playback, 'full');
eq('plan effective duration', planEntrance.plan.effectiveDurationMs, 3600);
eq('plan enrage not required', planEntrance.plan.enrageRequired, false);

const planDefeatNoRecord = planCinematicCue({ cueId: 'boss_defeat', records: [] });
eq('defeat without record rejected', planDefeatNoRecord.ok, false);
eq('defeat without record reason', planDefeatNoRecord.reason, 'missing_required_record');
eq('defeat without record grants null', planDefeatNoRecord.grantsRecord, null);
eq('defeat without record plan null', planDefeatNoRecord.plan, null);

const planDefeatOmitted = planCinematicCue({ cueId: 'boss_defeat' });
eq('defeat records omitted rejected', planDefeatOmitted.ok, false);

const planDefeatAlias = planCinematicCue({
  cueId: 'boss_defeat', records: [BOSS_DEFEAT_ALIAS_RECORD],
});
eq('defeat alias-only rejected', planDefeatAlias.ok, false);
eq('defeat alias flagged rejected', planDefeatAlias.aliasRecordRejected, true);
eq('defeat alias grants null', planDefeatAlias.grantsRecord, null);

const planDefeat = planCinematicCue({
  cueId: 'boss_defeat', records: [BOSS_DEFEAT_RECORD],
});
eq('defeat with canonical record ok', planDefeat.ok, true);
eq('defeat requiredRecordPresent', planDefeat.plan.requiredRecordPresent, true);
eq('defeat without enrage still ok (enrageSeen false)', planDefeat.plan.enrageSeen, false);
eq('defeat grantsRecord still null', planDefeat.grantsRecord, null);
eq('defeat createsRecord false', planDefeat.createsRecord, false);

const planDefeatAfterEnrage = planCinematicCue({
  cueId: 'boss_defeat', records: [BOSS_DEFEAT_RECORD], enrageSeen: true,
});
eq('defeat after enrage ok', planDefeatAfterEnrage.ok, true);

const planDefeatBoth = planCinematicCue({
  cueId: 'boss_defeat', records: [BOSS_DEFEAT_ALIAS_RECORD, BOSS_DEFEAT_RECORD],
});
eq('defeat canonical+alias ok via canonical', planDefeatBoth.ok, true);
eq('defeat alias presence noted', planDefeatBoth.plan.aliasRecordPresent, true);

const planSkip = planCinematicCue({ cueId: 'boss_entrance', skipRequested: true });
eq('skip allowed cue skipped', planSkip.plan.playback, 'skipped');
eq('skip effective duration 0', planSkip.plan.effectiveDurationMs, 0);

const planSkipDenied = planCinematicCue({ cueId: 'enrage', skipRequested: true });
eq('skip denied still plans full', planSkipDenied.ok, true);
eq('skip denied flag', planSkipDenied.plan.skipDenied, true);
eq('skip denied playback full', planSkipDenied.plan.playback, 'full');
eq('skip denied duration kept', planSkipDenied.plan.effectiveDurationMs, 2800);

const planSkipDefeatNoRecord = planCinematicCue({
  cueId: 'boss_defeat', records: [], skipRequested: true,
});
eq('skip does not bypass record gate', planSkipDefeatNoRecord.ok, false);

const planReduced = planCinematicCue({ cueId: 'enrage', reducedMotion: true });
const planNormal = planCinematicCue({ cueId: 'enrage' });
near('plan reduced shake quarter', planReduced.plan.segments[0].shakeTo,
  planNormal.plan.segments[0].shakeTo * 0.25, 1e-12);
near('plan reduced slow depth quarter', planReduced.plan.segments[0].slowTo,
  1 - (1 - planNormal.plan.segments[0].slowTo) * 0.25, 1e-12);
near('plan reduced letterbox unchanged', planReduced.plan.segments[0].letterboxTo,
  planNormal.plan.segments[0].letterboxTo);
check('plan frozen', Object.isFrozen(planNormal) && Object.isFrozen(planNormal.plan)
  && Object.isFrozen(planNormal.plan.segments)
  && Object.isFrozen(planNormal.plan.segments[0]));
eq('plan verification module_qa', planNormal.verificationLevel, 'module_qa');

/* ── 재생 계획 입력 반례 ───────────────────────────────────────────────── */

hasError('plan null input', planCinematicCue(null), 'input_not_object');
hasError('plan array input', planCinematicCue([]), 'input_not_object');
hasError('plan missing cueId', planCinematicCue({}), 'input_missing_key');
hasError('plan unknown cue', planCinematicCue({ cueId: 'nope' }), 'unknown_cue_id');
hasError('plan proto cue', planCinematicCue({ cueId: '__proto__' }), 'unknown_cue_id');
hasError('plan numeric cue', planCinematicCue({ cueId: 42 }), 'unknown_cue_id');
hasError('plan extra key', planCinematicCue({ cueId: 'enrage', volume: 1 }),
  'input_extra_key');
hasError('plan records not array',
  planCinematicCue({ cueId: 'boss_defeat', records: BOSS_DEFEAT_RECORD }),
  'records_not_array');
hasError('plan duplicate record', planCinematicCue({
  cueId: 'boss_defeat', records: [BOSS_DEFEAT_RECORD, BOSS_DEFEAT_RECORD],
}), 'duplicate_record');
hasError('plan invalid record format',
  planCinematicCue({ cueId: 'boss_defeat', records: ['BOSS DEFEAT'] }),
  'invalid_record_id');
hasError('plan numeric record',
  planCinematicCue({ cueId: 'boss_defeat', records: [42] }), 'invalid_record_id');
hasError('plan proto record',
  planCinematicCue({ cueId: 'boss_defeat', records: ['__proto__:x'] }),
  'invalid_record_id');
hasError('plan constructor record',
  planCinematicCue({ cueId: 'boss_defeat', records: ['constructor:prototype'] }),
  'prototype_record_id');
const sparseRecords = [];
sparseRecords[1] = BOSS_DEFEAT_RECORD;
hasError('plan sparse records',
  planCinematicCue({ cueId: 'boss_defeat', records: sparseRecords }), 'sparse_array');
hasError('plan too many records', planCinematicCue({
  cueId: 'enrage',
  records: Array.from({ length: 257 }, (_, i) => `kind_${i}:target_${i}`),
}), 'too_many_records');
hasError('plan bad flag type',
  planCinematicCue({ cueId: 'enrage', reducedMotion: 1 }), 'invalid_reducedMotion');
let planGetterRan = false;
hasError('plan throwing getter rejected', planCinematicCue({
  get cueId() { planGetterRan = true; throw new Error('boom'); },
}), 'accessor_or_hidden_property');
eq('plan getter not executed', planGetterRan, false);
const cyclic = { cueId: 'enrage' };
cyclic.self = cyclic;
hasError('plan cyclic input', planCinematicCue(cyclic), 'cyclic_input');

/* ── validate 반례 ─────────────────────────────────────────────────────── */

eq('validate cloned builtin ok', validateCinematicCues(cloneCues()).ok, true);
hasError('validate null', validateCinematicCues(null), 'cues_not_array');
hasError('validate object', validateCinematicCues({}), 'cues_not_array');
hasError('validate empty', validateCinematicCues([]), 'missing_cue_id');

{
  const cues = cloneCues();
  cues.push(cloneCues()[0]);
  hasError('validate duplicate cue', validateCinematicCues(cues), 'duplicate_cue_id');
}
{
  const cues = cloneCues().slice(0, 3);
  hasError('validate missing cue', validateCinematicCues(cues), 'missing_cue_id');
}
{
  const cues = cloneCues();
  cues[0].id = 'unknown_cue';
  hasError('validate unknown cue id', validateCinematicCues(cues), 'unknown_cue_id');
}
{
  const cues = cloneCues();
  cues[0].id = '__proto__';
  hasError('validate proto cue id', validateCinematicCues(cues), 'unknown_cue_id');
}
{
  const cues = cloneCues();
  cues[0].nameKo = 'Boss Entrance';
  hasError('validate english name rejected', validateCinematicCues(cues),
    'invalid_korean_name');
}
{
  const cues = cloneCues();
  cues[0].nameKo = '보스2';
  hasError('validate numeric name rejected', validateCinematicCues(cues),
    'invalid_korean_name');
}
{
  const cues = cloneCues();
  cues[0].nameKo = 42;
  hasError('validate numeric-typed name rejected', validateCinematicCues(cues),
    'invalid_korean_name');
}
{
  const cues = cloneCues();
  delete cues[0].nameKo;
  hasError('validate missing name key', validateCinematicCues(cues), 'cue_missing_key');
}
{
  const cues = cloneCues();
  cues[0].extra = true;
  hasError('validate extra cue key', validateCinematicCues(cues), 'cue_extra_key');
}
{
  const cues = cloneCues();
  Object.defineProperty(cues[0], '__proto__', {
    value: { polluted: true }, enumerable: true, configurable: true,
  });
  hasError('validate proto key', validateCinematicCues(cues), 'prototype_key');
  eq('no prototype pollution', {}.polluted, undefined);
}
{
  const cues = cloneCues();
  cues[3].requiresRecord = BOSS_DEFEAT_ALIAS_RECORD;
  hasError('validate alias requiresRecord rejected', validateCinematicCues(cues),
    'requires_record_mismatch');
}
{
  const cues = cloneCues();
  cues[2].skippable = true;
  hasError('validate enrage skippable mismatch', validateCinematicCues(cues),
    'skippable_mismatch');
}
{
  const cues = cloneCues();
  cues[0].durationMs = 1e308;
  hasError('validate huge duration', validateCinematicCues(cues), 'duration_out_of_range');
}
{
  const cues = cloneCues();
  cues[0].durationMs = NaN;
  hasError('validate NaN duration', validateCinematicCues(cues), 'duration_out_of_range');
}
{
  const cues = cloneCues();
  cues[0].segments[0].letterboxTo = 0.99;
  cues[0].segments[1].letterboxFrom = 0.99;
  hasError('validate letterbox over cap', validateCinematicCues(cues),
    'letterbox_out_of_range');
}
{
  const cues = cloneCues();
  cues[0].segments[0].slowTo = 0;
  cues[0].segments[1].slowFrom = 0;
  hasError('validate slow below floor', validateCinematicCues(cues),
    'slow_motion_out_of_range');
}
{
  const cues = cloneCues();
  cues[0].segments[0].shakeTo = Infinity;
  hasError('validate infinite shake', validateCinematicCues(cues), 'shake_out_of_range');
}
{
  const cues = cloneCues();
  cues[0].segments[0].shakeDecayPerSec = -1;
  hasError('validate negative decay', validateCinematicCues(cues),
    'shake_decay_out_of_range');
}
{
  const cues = cloneCues();
  cues[0].segments[1].startMs = 800; // 앞 구간(0..900)과 겹침
  hasError('validate segment overlap', validateCinematicCues(cues), 'segment_overlap');
}
{
  const cues = cloneCues();
  cues[0].segments[1].startMs = 1000; // 900..1000 빈틈
  hasError('validate segment gap', validateCinematicCues(cues), 'segment_gap');
}
{
  const cues = cloneCues();
  cues[0].segments[0].endMs = 0; // 역전/0 길이
  const result = validateCinematicCues(cues);
  check('validate segment reversed', result.ok === false
    && result.errors.some((e) => e.startsWith('segment_reversed')));
}
{
  const cues = cloneCues();
  cues[0].segments[2].endMs = 3000; // duration 3600 미달
  hasError('validate segments not covering duration', validateCinematicCues(cues),
    'segments_do_not_cover_duration');
}
{
  const cues = cloneCues();
  cues[0].segments[1].letterboxFrom = 0.05; // 앞 구간 letterboxTo 0.14와 불연속
  hasError('validate value discontinuity', validateCinematicCues(cues),
    'segment_value_discontinuity');
}
{
  const cues = cloneCues();
  const sparse = [];
  sparse[0] = cues[0];
  sparse[2] = cues[2];
  sparse[3] = cues[3];
  hasError('validate sparse cue array', validateCinematicCues(sparse), 'sparse_array');
}
{
  const cues = cloneCues();
  let getterRan = false;
  Object.defineProperty(cues[0], 'nameKo', {
    enumerable: true,
    get() { getterRan = true; throw new Error('boom'); },
  });
  hasError('validate throwing getter rejected', validateCinematicCues(cues),
    'accessor_or_hidden_property');
  eq('validate getter not executed', getterRan, false);
}
{
  const cues = cloneCues();
  cues[0].segments = 'not-an-array';
  hasError('validate segments not array', validateCinematicCues(cues),
    'segments_not_array');
}

/* ── 결과 ──────────────────────────────────────────────────────────────── */

console.log(`act1_cinematic_cues_v49 QA: ${passed}/${passed + failed} PASS`);
if (failed > 0) {
  for (const name of failures) console.error(`FAIL: ${name}`);
  process.exit(1);
}
