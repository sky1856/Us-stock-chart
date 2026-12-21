// GGG5 QA — 아즈고라스 3페이즈 모듈 단위 테스트 (로컬 node 실행).
import assert from 'node:assert/strict';
import {
  AZGORATH_PHASES, BOSS_ID, DEFEAT_RECORD, PHASE_ENTRY_HP_PCT, TRIGGER_SEQUENCE,
  arenaStateForPhase, getPhase, listPhases, phaseForHpPct, planNextPattern,
  planPhaseTransition, resolveBossId, validateCatalog, validatePhase,
} from '../src/act1_boss_azgorath_phases_v48.js';

let pass = 0;
function check(name, fn) {
  fn();
  pass += 1;
  console.log(`ok ${pass} - ${name}`);
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// --- 카탈로그 규격 ---
check('정본 카탈로그 검증 통과', () => assert.equal(validateCatalog(), true));
check('복제 카탈로그도 검증 통과', () => assert.equal(validateCatalog(clone(AZGORATH_PHASES)), true));
check('페이즈 경계 100/60/25', () => assert.deepEqual([...PHASE_ENTRY_HP_PCT], [100, 60, 25]));
check('보스 정본/별칭 매핑', () => {
  assert.equal(resolveBossId('blood_lord'), BOSS_ID);
  assert.equal(resolveBossId('azgorath'), BOSS_ID);
  assert.equal(resolveBossId('constructor'), null);
  assert.equal(resolveBossId('fallen_archbishop'), null);
});
check('페이즈마다 패턴 4종·한글 대사·균열 단계 증가', () => {
  const phases = listPhases();
  assert.equal(phases.length, 3);
  phases.forEach((phase, i) => {
    assert.equal(phase.patterns.length, 4);
    assert.ok(phase.entryDialogue.length >= 2);
    assert.equal(phase.arena.crackStage, i);
  });
  assert.ok(phases[2].arena.fissureCount > phases[1].arena.fissureCount);
});
check('getPhase 복사본은 원본과 분리', () => {
  const phase = getPhase('phase_2');
  phase.patterns[0].damageScale = 99;
  assert.notEqual(getPhase('phase_2').patterns[0].damageScale, 99);
  assert.equal(getPhase('phase_9'), null);
  assert.equal(getPhase('__proto__'), null);
  assert.equal(arenaStateForPhase('phase_3').triggerId, 'arena_floor_shatters');
});

// --- HP 경계 ---
check('HP% 경계: 100/61→1, 60/26→2, 25/1→3, 0→격파', () => {
  assert.equal(phaseForHpPct(100).phaseId, 'phase_1');
  assert.equal(phaseForHpPct(61).phaseId, 'phase_1');
  assert.equal(phaseForHpPct(60).phaseId, 'phase_2');
  assert.equal(phaseForHpPct(26).phaseId, 'phase_2');
  assert.equal(phaseForHpPct(25).phaseId, 'phase_3');
  assert.equal(phaseForHpPct(1).phaseId, 'phase_3');
  assert.equal(phaseForHpPct(0).defeated, true);
});
check('HP% 무효값 거부', () => {
  for (const bad of [-1, 101, NaN, Infinity, '60', null, 1e250]) {
    assert.equal(phaseForHpPct(bad).ok, false, String(bad));
  }
});

// --- 전이 계획 ---
check('입장 시 1페이즈 트리거 1회', () => {
  const plan = planPhaseTransition({ prevPhaseId: 'phase_1', hp: 1000, maxHp: 1000 });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.transitions.map((t) => t.triggerId), ['arena_seal_closes']);
  assert.deepEqual(plan.nextSeenTriggerIds, ['arena_seal_closes']);
  assert.equal(plan.grantsRecord, null);
});
check('60% 도달 시 2페이즈 전이+균열 트리거', () => {
  const plan = planPhaseTransition({
    prevPhaseId: 'phase_1', hp: 600, maxHp: 1000, seenTriggerIds: ['arena_seal_closes'],
  });
  assert.equal(plan.nextPhaseId, 'phase_2');
  assert.deepEqual(plan.transitions.map((t) => t.phaseId), ['phase_2']);
  assert.equal(plan.transitions[0].arena.crackStage, 1);
  assert.ok(plan.transitions[0].dialogue.length >= 2);
});
check('한 프레임 100%→20%: 전이 둘을 순서대로 한 번씩', () => {
  const plan = planPhaseTransition({
    prevPhaseId: 'phase_1', hp: 200, maxHp: 1000, seenTriggerIds: ['arena_seal_closes'],
  });
  assert.deepEqual(plan.transitions.map((t) => t.triggerId),
    ['arena_cracks_spread', 'arena_floor_shatters']);
  assert.equal(plan.nextPhaseId, 'phase_3');
});
check('재접속 중복: seen에 있으면 다시 발동하지 않음', () => {
  const seen = ['arena_seal_closes', 'arena_cracks_spread', 'arena_floor_shatters'];
  const plan = planPhaseTransition({ prevPhaseId: 'phase_3', hp: 200, maxHp: 1000, seenTriggerIds: seen });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.transitions, []);
  assert.deepEqual(plan.nextSeenTriggerIds, seen);
});
check('트리거만 발동되고 prev 저장이 늦은 재접속 정합화', () => {
  const plan = planPhaseTransition({
    prevPhaseId: 'phase_1', hp: 200, maxHp: 1000,
    seenTriggerIds: ['arena_seal_closes', 'arena_cracks_spread'],
  });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.transitions.map((t) => t.triggerId), ['arena_floor_shatters']);
});
check('회복해도 페이즈 후퇴 없음', () => {
  const seen = ['arena_seal_closes', 'arena_cracks_spread', 'arena_floor_shatters'];
  const plan = planPhaseTransition({ prevPhaseId: 'phase_3', hp: 900, maxHp: 1000, seenTriggerIds: seen });
  assert.equal(plan.nextPhaseId, 'phase_3');
  assert.deepEqual(plan.transitions, []);
});
check('격파: 정본 기록 있을 때만 붕괴 연출, 기록 생성 안 함', () => {
  const seen = ['arena_seal_closes', 'arena_cracks_spread', 'arena_floor_shatters'];
  const plan = planPhaseTransition({
    prevPhaseId: 'phase_3', hp: 0, maxHp: 1000, seenTriggerIds: seen,
    records: ['quest:act1', DEFEAT_RECORD],
  });
  assert.equal(plan.defeated, true);
  assert.deepEqual(plan.transitions.map((t) => t.triggerId), ['arena_seal_collapses']);
  assert.equal(plan.grantsRecord, null);
  const again = planPhaseTransition({
    prevPhaseId: 'phase_3', hp: 0, maxHp: 1000,
    seenTriggerIds: [...TRIGGER_SEQUENCE], records: [DEFEAT_RECORD],
  });
  assert.deepEqual(again.transitions, []); // 재접속 중복 0
});
check('격파: 기록 없으면 연출 보류, 별칭 기록은 인정 안 함', () => {
  const seen = ['arena_seal_closes', 'arena_cracks_spread', 'arena_floor_shatters'];
  for (const records of [[], ['boss_defeat:azgorath'], ['act1_drop:run1:boss']]) {
    const plan = planPhaseTransition({
      prevPhaseId: 'phase_3', hp: 0, maxHp: 1000, seenTriggerIds: seen, records,
    });
    assert.equal(plan.ok, true);
    assert.equal(plan.defeated, false);
    assert.equal(plan.defeatPending, true);
    assert.equal(plan.requiresRecord, DEFEAT_RECORD);
    assert.deepEqual(plan.transitions, []);
  }
});
check('한 프레임 전멸+기록: 전이 전부 순서대로', () => {
  const plan = planPhaseTransition({
    prevPhaseId: 'phase_1', hp: 0, maxHp: 1000, records: [DEFEAT_RECORD],
  });
  assert.deepEqual(plan.transitions.map((t) => t.triggerId), [...TRIGGER_SEQUENCE]);
  assert.equal(plan.defeated, true);
});
check('위조 상태 거부: seen 접두사 아님/앞섬/기록 모순', () => {
  const cases = [
    { prevPhaseId: 'phase_2', hp: 500, maxHp: 1000, seenTriggerIds: ['arena_cracks_spread'] },
    { prevPhaseId: 'phase_1', hp: 900, maxHp: 1000, seenTriggerIds: ['arena_seal_closes', 'arena_cracks_spread'] },
    { prevPhaseId: 'phase_1', hp: 900, maxHp: 1000, records: [DEFEAT_RECORD] },
    { prevPhaseId: 'phase_3', hp: 0, maxHp: 1000, seenTriggerIds: [...TRIGGER_SEQUENCE], records: [] },
    { prevPhaseId: 'constructor', hp: 900, maxHp: 1000 },
    { prevPhaseId: 'phase_1', hp: 1001, maxHp: 1000 },
    { prevPhaseId: 'phase_1', hp: 1e250, maxHp: 1e250 },
    { prevPhaseId: 'phase_1', hp: -1, maxHp: 1000 },
    { prevPhaseId: 'phase_1', hp: 900, maxHp: 0 },
    { prevPhaseId: 'phase_1', hp: 900, maxHp: 1000, receiptId: 'x' },
  ];
  for (const input of cases) assert.equal(planPhaseTransition(input).ok, false, JSON.stringify(input));
});
check('sparse/비문자열 장부 거부', () => {
  const sparseSeen = ['arena_seal_closes', , 'arena_floor_shatters'];
  assert.equal(planPhaseTransition({
    prevPhaseId: 'phase_3', hp: 200, maxHp: 1000, seenTriggerIds: sparseSeen,
  }).ok, false);
  assert.equal(planPhaseTransition({
    prevPhaseId: 'phase_1', hp: 900, maxHp: 1000, records: [42],
  }).ok, false);
});
check('던지는 getter 미실행(열거/비열거)', () => {
  let calls = 0;
  const evil = { prevPhaseId: 'phase_1', maxHp: 1000 };
  Object.defineProperty(evil, 'hp', { enumerable: true, get() { calls += 1; throw new Error('boom'); } });
  assert.equal(planPhaseTransition(evil).ok, false);
  const evil2 = { prevPhaseId: 'phase_1', hp: 900, maxHp: 1000 };
  Object.defineProperty(evil2, 'records', { enumerable: false, get() { calls += 1; throw new Error('boom'); } });
  assert.equal(planPhaseTransition(evil2).ok, false);
  assert.equal(calls, 0);
});

// --- 패턴 회전 ---
check('패턴 회전: 거리·준비 목록 반영', () => {
  const first = planNextPattern({ phaseId: 'phase_1', distanceM: 3 });
  assert.equal(first.pattern.id, 'blood_cleave');
  const next = planNextPattern({ phaseId: 'phase_1', lastPatternId: 'blood_cleave', distanceM: 3 });
  assert.equal(next.pattern.id, 'crimson_spikes');
  const far = planNextPattern({ phaseId: 'phase_1', lastPatternId: 'crimson_spikes', distanceM: 10 });
  assert.equal(far.pattern.id, 'blood_dash');
  const readyOnly = planNextPattern({
    phaseId: 'phase_3', distanceM: 3, readyPatternIds: ['heart_rupture'],
  });
  assert.equal(readyOnly.pattern.id, 'heart_rupture');
});
check('패턴 없음/위조 입력 거부', () => {
  assert.equal(planNextPattern({ phaseId: 'phase_1', distanceM: 3, readyPatternIds: [] }).ok, false);
  assert.equal(planNextPattern({ phaseId: 'phase_1', distanceM: 3, readyPatternIds: ['blood_meteor'] }).ok, false);
  assert.equal(planNextPattern({ phaseId: 'phase_1', lastPatternId: 'heart_rupture', distanceM: 3 }).ok, false);
  assert.equal(planNextPattern({ phaseId: 'phase_1', distanceM: 1e250 }).ok, false);
  assert.equal(planNextPattern({ phaseId: '__proto__', distanceM: 3 }).ok, false);
  const sparseReady = ['blood_cleave', , 'blood_dash'];
  assert.equal(planNextPattern({ phaseId: 'phase_1', distanceM: 3, readyPatternIds: sparseReady }).ok, false);
});

// --- 카탈로그 위조 반례 ---
check('카탈로그 변조 거부', () => {
  const mutations = [
    (c) => { c[1].entryHpPct = 70; }, // 배정 경계 60 위반
    (c) => { c[2].entryHpPct = 15; },
    (c) => { c[0].patterns[1].id = c[0].patterns[0].id; }, // 중복 패턴
    (c) => { c[1].patterns[0].id = c[0].patterns[0].id; }, // 페이즈 간 중복
    (c) => { c[0].nameKo = 'Phase One'; }, // 영어 이름
    (c) => { c[0].patterns[0].nameKo = '123'; }, // 숫자 이름
    (c) => { c[1].arena.crackStage = 0; }, // 균열 단계 역행
    (c) => { c[2].arena.fissureCount = 0; },
    (c) => { c[0].patterns[0].damageScale = 1e250; },
    (c) => { c[0].patterns[3].damageScale = 1; }, // 소환 패턴 피해
    (c) => { c[0].patterns[0].telegraphMs = 100; }, // 예고 너무 짧음
    (c) => { c[0].entryDialogue = []; },
    (c) => { c[1].damageScale = 0.6; }, // 페이즈 피해 역행
    (c) => { c.pop(); },
  ];
  for (const mutate of mutations) {
    const catalog = clone(AZGORATH_PHASES);
    mutate(catalog);
    assert.equal(validateCatalog(catalog), false);
  }
  const sparseCatalog = clone(AZGORATH_PHASES);
  delete sparseCatalog[1];
  assert.equal(validateCatalog(sparseCatalog), false);
  assert.equal(validatePhase(clone(AZGORATH_PHASES[0]), 1), true);
  assert.equal(validatePhase(clone(AZGORATH_PHASES[0]), 2), false);
});
check('카탈로그 getter 미실행', () => {
  let calls = 0;
  const catalog = clone(AZGORATH_PHASES);
  Object.defineProperty(catalog[0], 'damageScale', {
    enumerable: true, get() { calls += 1; throw new Error('boom'); },
  });
  assert.equal(validateCatalog(catalog), false);
  assert.equal(calls, 0);
});

console.log(`\nGGG5 QA: ${pass} pass, 0 fail`);
