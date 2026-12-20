// WW2 QA — 정예·보스 패턴 타이밍 데이터 검증 (node 실행, 순수 로직)
import {
  BOSS_MOTION_PATTERNS, ENTITY_IDS, PATTERN_KINDS, PATTERN_LIMITS,
  validatePattern, validateEntity, validateCatalog,
  getEntity, listEntities, getPattern, getPatternByKind,
  planPattern, samplePatternPhase, planPhaseTransition, planRotation,
} from '../src/rpg/boss_motion_patterns_ww2.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass++; } else { fail++; console.log(`FAIL: ${name}`); }
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// 카탈로그 기본
const cat = validateCatalog();
check('catalog ok', cat.ok);
check('entity count 6', cat.entityCount === 6);
check('pattern count 24', cat.patternCount === 24);
check('elites 3', listEntities('elite').length === 3);
check('bosses 3', listEntities('boss').length === 3);
check('listEntities bad kind null', listEntities('constructor') === null);
check('getEntity proto null', getEntity('constructor') === null);
check('getEntity numeric null', getEntity(42) === null);
for (const id of ENTITY_IDS) {
  const e = getEntity(id);
  check(`${id} exists`, !!e);
  check(`${id} 4 patterns`, e.patterns.length === 4);
  for (const kind of PATTERN_KINDS) {
    check(`${id} has ${kind}`, !!getPatternByKind(id, kind));
  }
}
check('getPattern wrong entity null', getPattern('blood_lord', 'abyss_avatar_slam') === null);
check('getPatternByKind bad null', getPatternByKind('blood_lord', 'fly') === null);

// 타이밍 계획: 1/2페이즈
const p1 = planPattern('blood_lord', 'blood_lord_slam', 1);
const p2 = planPattern('blood_lord', 'blood_lord_slam', 2);
check('plan p1 ok', p1.ok);
check('p2 windup shorter', p2.windupSec < p1.windupSec);
check('p2 windup floor', p2.windupSec >= PATTERN_LIMITS.phase2WindupFloorSec);
check('p2 telegraph floor', p2.telegraphSec >= PATTERN_LIMITS.phase2TelegraphFloorSec);
check('active unchanged by phase', p1.activeSec === p2.activeSec);
check('recovery unchanged by phase', p1.recoverySec === p2.recoverySec);
check('p2 cooldown shorter', p2.cooldownSec < p1.cooldownSec);
check('hit window start=windup', p1.hitWindowSec[0] === p1.windupSec);
check('hit window end', Math.abs(p1.hitWindowSec[1] - (p1.windupSec + p1.activeSec)) < 1e-9);
check('telegraph within windup', p1.telegraphSec <= p1.windupSec);
check('plan bad phase', !planPattern('blood_lord', 'blood_lord_slam', 3).ok);
check('plan transition needs transition phase', !planPattern('blood_lord', 'blood_lord_phase_transition', 1).ok);
check('plan transition ok', planPattern('blood_lord', 'blood_lord_phase_transition', 'transition').ok);
check('plan combat pattern rejects transition phase', !planPattern('blood_lord', 'blood_lord_slam', 'transition').ok);
check('plan unknown entity', !planPattern('nope', 'blood_lord_slam', 1).ok);
check('plan unknown pattern', !planPattern('blood_lord', 'blood_lord_fly', 1).ok);

// 단계 판정 경계 [windup, windup+active)
check('sample windup', samplePatternPhase('blood_lord', 'blood_lord_slam', 0, 1).stage === 'windup');
check('sample active at windup', samplePatternPhase('blood_lord', 'blood_lord_slam', p1.windupSec, 1).stage === 'active');
check('sample hit active', samplePatternPhase('blood_lord', 'blood_lord_slam', p1.windupSec, 1).isHitActive === true);
check('sample recovery at hit end', samplePatternPhase('blood_lord', 'blood_lord_slam', p1.hitWindowSec[1], 1).stage === 'recovery');
check('sample done at total', samplePatternPhase('blood_lord', 'blood_lord_slam', p1.totalSec, 1).stage === 'done');
check('roar active but no hit', (() => {
  const r = planPattern('blood_lord', 'blood_lord_roar', 1);
  const s = samplePatternPhase('blood_lord', 'blood_lord_roar', r.windupSec, 1);
  return s.stage === 'active' && s.isHitActive === false;
})());
check('sample negative bad', !samplePatternPhase('blood_lord', 'blood_lord_slam', -1, 1).ok);
check('sample NaN bad', !samplePatternPhase('blood_lord', 'blood_lord_slam', NaN, 1).ok);
check('sample Infinity bad', !samplePatternPhase('blood_lord', 'blood_lord_slam', Infinity, 1).ok);

// 2페이즈 전환: 임계/1회성/멱등
const boss = getEntity('blood_lord');
check('transition above threshold not ready', planPhaseTransition('blood_lord', boss.phase2ThresholdHpRatio + 0.01).ready === false);
const tr = planPhaseTransition('blood_lord', boss.phase2ThresholdHpRatio);
check('transition at threshold ready', tr.ready === true);
check('transition onceOnly', tr.onceOnly === true);
check('transition idempotency key', tr.idempotencyKey === 'blood_lord:phase2-transition');
check('transition invuln capped', tr.invulnerableSec <= PATTERN_LIMITS.maxTransitionInvulnerableSec);
check('transition already done no retrigger', planPhaseTransition('blood_lord', 0.1, true).ready === false);
check('transition hp 0 ready', planPhaseTransition('blood_lord', 0).ready === true);
check('transition hp >1 bad', !planPhaseTransition('blood_lord', 1.01).ok);
check('transition hp NaN bad', !planPhaseTransition('blood_lord', NaN).ok);
check('transition hp string bad', !planPhaseTransition('blood_lord', '0.5').ok);
check('transition flag non-boolean bad', !planPhaseTransition('blood_lord', 0.1, 'yes').ok);
check('transition unknown entity bad', !planPhaseTransition('constructor', 0.1).ok);

// 로테이션: 순서/쿨다운/겹침 없음
for (const id of ENTITY_IDS) {
  for (const phase of [1, 2]) {
    const rot = planRotation(id, phase);
    check(`${id} rotation p${phase} ok`, rot.ok);
    check(`${id} rotation opener roar`, rot.steps[0].kind === 'roar');
    let noOverlap = true;
    for (let i = 1; i < rot.steps.length; i++) {
      if (rot.steps[i].startSec < rot.steps[i - 1].endSec) noOverlap = false;
    }
    check(`${id} rotation p${phase} no overlap`, noOverlap);
    // 같은 종류 재사용은 쿨다운(시작 기준) 이후
    const starts = {};
    let cdOk = true;
    for (const s of rot.steps) {
      if (starts[s.kind] !== undefined && s.startSec < starts[s.kind] + s.cooldownSec - 1e-9) cdOk = false;
      starts[s.kind] = s.startSec;
    }
    check(`${id} rotation p${phase} cooldown respected`, cdOk);
    check(`${id} rotation excludes transition`, rot.steps.every((s) => s.kind !== 'phase_transition'));
  }
}
check('rotation bad phase', !planRotation('blood_lord', 3).ok);
check('rotation unknown entity', !planRotation('nope', 1).ok);

// 오염/반례 입력 fail-closed
const goodEntity = clone(getEntity('blood_lord'));
check('clone entity valid', validateEntity(goodEntity).ok);
const goodPattern = clone(getPattern('blood_lord', 'blood_lord_slam'));
check('clone pattern valid', validatePattern(goodPattern).ok);

function mutatedEntity(fn) { const e = clone(goodEntity); fn(e); return validateEntity(e); }
function mutatedPattern(fn) { const p = clone(goodPattern); fn(p); return validatePattern(p); }

check('entity proto id rejected', !mutatedEntity((e) => { e.id = 'constructor'; }).ok);
check('entity kind mismatch rejected', !mutatedEntity((e) => { e.kind = 'elite'; }).ok);
check('entity numeric name rejected', !mutatedEntity((e) => { e.nameKo = 123; }).ok);
check('entity threshold huge rejected', !mutatedEntity((e) => { e.phase2ThresholdHpRatio = 1e250; }).ok);
check('entity threshold 0.9 rejected', !mutatedEntity((e) => { e.phase2ThresholdHpRatio = 0.9; }).ok);
check('entity cd multiplier 0.5 rejected', !mutatedEntity((e) => { e.phase2CooldownMultiplier = 0.5; }).ok);
check('entity windup multiplier 0.5 rejected', !mutatedEntity((e) => { e.phase2WindupMultiplier = 0.5; }).ok);
check('entity transition id mismatch rejected', !mutatedEntity((e) => { e.transitionPatternId = 'blood_lord_slam'; }).ok);
check('entity missing pattern rejected', !mutatedEntity((e) => { e.patterns = e.patterns.slice(0, 3); }).ok);
check('entity duplicate kind rejected', !mutatedEntity((e) => { e.patterns[3] = clone(e.patterns[1]); }).ok);
check('entity extra key rejected', !mutatedEntity((e) => { e.extra = 1; }).ok);
check('entity missing key rejected', !mutatedEntity((e) => { delete e.nameKo; }).ok);
// 2페이즈 하한 위반: 선딜을 최소로 줄이고 배율도 최소로
check('phase2 windup floor enforced', !mutatedEntity((e) => {
  e.phase2WindupMultiplier = 0.8;
  const slam = e.patterns.find((p) => p.kind === 'slam');
  slam.timing.windupSec = 0.35; slam.telegraphSec = 0.3;
}).ok);

check('pattern kind unregistered rejected', !mutatedPattern((p) => { p.kind = 'fly'; }).ok);
check('pattern phases mismatch rejected', !mutatedPattern((p) => { p.phases = [1]; }).ok);
check('pattern windup zero rejected', !mutatedPattern((p) => { p.timing.windupSec = 0; }).ok);
check('pattern windup huge rejected', !mutatedPattern((p) => { p.timing.windupSec = Number.MAX_VALUE; }).ok);
check('pattern active NaN rejected', !mutatedPattern((p) => { p.timing.activeSec = NaN; }).ok);
check('pattern telegraph after windup rejected', !mutatedPattern((p) => { p.telegraphSec = p.timing.windupSec + 0.1; }).ok);
check('pattern cooldown shorter than total rejected', !mutatedPattern((p) => { p.cooldownSec = 3; p.timing.recoverySec = 2.2; }).ok);
check('pattern range huge rejected', !mutatedPattern((p) => { p.rangeM = 100; }).ok);
check('slam arc 360 rejected by kind rule', !mutatedPattern((p) => { p.arcDeg = 360; }).ok);
check('slam damage zero rejected', !mutatedPattern((p) => { p.damageMultiplier = 0; }).ok);
check('slam damage huge rejected', !mutatedPattern((p) => { p.damageMultiplier = 99; }).ok);
check('slam superArmor false rejected', !mutatedPattern((p) => { p.superArmor = false; }).ok);
check('slam interruptible true rejected', !mutatedPattern((p) => { p.interruptible = true; }).ok);
check('pattern shake >1 rejected', !mutatedPattern((p) => { p.cameraShake = 2; }).ok);
check('pattern move mul >1 rejected', !mutatedPattern((p) => { p.moveSpeedMultiplierDuring = 1.5; }).ok);
check('pattern cue bad rejected', !mutatedPattern((p) => { p.cueId = 'Bad Cue'; }).ok);

// 포효/전환은 피해 0 강제
const roar = clone(getPattern('blood_lord', 'blood_lord_roar'));
roar.damageMultiplier = 1;
check('roar damaging rejected', !validatePattern(roar).ok);
const trans = clone(getPattern('blood_lord', 'blood_lord_phase_transition'));
trans.timing = { windupSec: 1.6, activeSec: 1.8, recoverySec: 1.0 };
trans.telegraphSec = 1.5;
check('transition invuln too long rejected', !validatePattern(trans).ok);
const spin = clone(getPattern('blood_lord', 'blood_lord_spin_slash'));
spin.arcDeg = 180;
check('spin arc 180 rejected', !validatePattern(spin).ok);

// 던지는 getter / sparse / 순환 / 클래스 인스턴스
let getterRan = false;
const evil = clone(goodEntity);
Object.defineProperty(evil, 'nameKo', { get() { getterRan = true; throw new Error('boom'); } });
check('throwing getter rejected', !validateEntity(evil).ok);
check('getter not executed', getterRan === false);
const sparse = clone(goodEntity);
sparse.patterns = new Array(4);
sparse.patterns[0] = clone(goodEntity.patterns[0]);
check('sparse patterns rejected', !validateEntity(sparse).ok);
const cyclic = clone(goodEntity);
cyclic.patterns[0].timing.self = cyclic;
check('cyclic rejected', !validateEntity(cyclic).ok);
class Fake {}
check('class instance rejected', !validateEntity(new Fake()).ok);
check('null entity rejected', !validateEntity(null).ok);
check('array entity rejected', !validateEntity([]).ok);
check('null pattern rejected', !validatePattern(null).ok);

// 카탈로그 오염
check('catalog empty rejected', !validateCatalog([]).ok);
check('catalog non-array rejected', !validateCatalog({}).ok);
const dupCat = clone(BOSS_MOTION_PATTERNS);
dupCat.push(clone(dupCat[0]));
check('catalog duplicate entity rejected', !validateCatalog(dupCat).ok);
const missingCat = clone(BOSS_MOTION_PATTERNS).slice(0, 5);
check('catalog missing entity rejected', !validateCatalog(missingCat).ok);

console.log(`WW2 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
