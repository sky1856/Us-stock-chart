import assert from 'node:assert/strict';
import {
  ENGINE_VERSION, createSuperposition, planInterference, measureSuperposition,
  planEntangledPair, planAmplitudeAmplification, planDecoherence,
  planUncertaintyBudget, planTunneling, planQuantumChoice,
} from '../src/rpg/dark_muse_quantum_v51.js';

let pass = 0;
const check = (name, fn) => { fn(); pass++; console.log(`ok ${pass} - ${name}`); };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

check('버전 명시', () => assert.equal(ENGINE_VERSION, '0.7.0'));

check('중첩 정규화·보른 확률 합 1', () => {
  const s = createSuperposition({ states: [
    { id: 'a', magnitude: 3 }, { id: 'b', magnitude: 4 },
  ] });
  assert.equal(s.ok, true);
  assert.ok(near(s.totalProbability, 1));
  assert.ok(near(s.states[0].probability, 9 / 25));
  assert.ok(near(s.states[1].probability, 16 / 25));
});

check('영 상태·중복·위조 id 거부', () => {
  assert.equal(createSuperposition({ states: [{ id: 'a', magnitude: 0 }] }).ok, false);
  assert.equal(createSuperposition({ states: [{ id: 'a' }, { id: 'a' }] }).ok, false);
  assert.equal(createSuperposition({ states: [{ id: 'constructor' }] }).ok, false);
});

check('보강 간섭: 같은 위상 경로가 고전 합산보다 확률 상승', () => {
  const r = planInterference({ paths: [
    { outcomeId: 'hit', magnitude: 1, phase: 0 },
    { outcomeId: 'hit', magnitude: 1, phase: 0 },
    { outcomeId: 'miss', magnitude: 1, phase: 0 },
  ] });
  assert.equal(r.ok, true);
  const hit = r.outcomes.find((o) => o.outcomeId === 'hit');
  assert.ok(hit.probability > hit.classicalProbability);
  assert.ok(near(hit.probability, 4 / 5));
});

check('상쇄 간섭: 반대 위상이 확률을 지움', () => {
  const r = planInterference({ paths: [
    { outcomeId: 'hit', magnitude: 1, phase: 0 },
    { outcomeId: 'hit', magnitude: 1, phase: Math.PI },
    { outcomeId: 'miss', magnitude: 1, phase: 0 },
  ] });
  const hit = r.outcomes.find((o) => o.outcomeId === 'hit');
  assert.ok(near(hit.probability, 0, 1e-12));
});

check('측정 붕괴 시드 결정론·기록 생성 안 함', () => {
  const s = createSuperposition({ states: [{ id: 'a' }, { id: 'b' }] });
  const m1 = measureSuperposition(s, 'run-1');
  const m2 = measureSuperposition(s, 'run-1');
  assert.equal(m1.outcomeId, m2.outcomeId);
  assert.equal(m1.grantsRecord, null);
  assert.equal(m1.collapsed[0].probability, 1);
});

check('얽힘 조건부 분포·주변 분포 불변(no-signaling)', () => {
  const r = planEntangledPair({
    joint: [
      { a: 'up', b: 'down', weight: 1 },
      { a: 'down', b: 'up', weight: 1 },
    ],
    measuredA: 'up',
  });
  assert.equal(r.ok, true);
  assert.equal(r.conditionalB.length, 1);
  assert.equal(r.conditionalB[0].b, 'down');
  assert.ok(near(r.conditionalB[0].probability, 1));
  assert.ok(near(r.marginalB.find((x) => x.id === 'down').probability, 0.5));
  assert.equal(planEntangledPair({ joint: [{ a: 'up', b: 'down', weight: 1 }], measuredA: 'side' }).ok, false);
});

check('Grover형 진폭 증폭: 표시 후보 확률 상승', () => {
  const candidates = Array.from({ length: 16 }, (_, i) => `c${i}`);
  const r = planAmplitudeAmplification({ candidates, markedIds: ['c7'] });
  assert.equal(r.ok, true);
  assert.ok(near(r.markedProbabilityBefore, 1 / 16));
  assert.ok(r.markedProbabilityAfter > 0.9, String(r.markedProbabilityAfter));
  assert.equal(planAmplitudeAmplification({ candidates, markedIds: ['nope'] }).ok, false);
});

check('결어긋남: 시간 경과 시 고전 수렴', () => {
  const fresh = planDecoherence({ coherence: 1, elapsedMs: 0, tauMs: 1000 });
  const old = planDecoherence({ coherence: 1, elapsedMs: 10000, tauMs: 1000 });
  assert.equal(fresh.classical, false);
  assert.equal(old.classical, true);
  assert.ok(old.coherence < fresh.coherence);
});

check('불확정성 예산: 곱 하한 미달 거부', () => {
  assert.equal(planUncertaintyBudget({ detail: 2, throughput: 2, bound: 1 }).ok, true);
  const bad = planUncertaintyBudget({ detail: 0.1, throughput: 0.1, bound: 1 });
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, 'uncertainty-bound');
});

check('터널링: 개선 이동 항상 수용, 큰 장벽은 낮은 확률', () => {
  assert.equal(planTunneling({ deltaCost: -1, temperature: 1, seed: 's' }).accepted, true);
  const hard = planTunneling({ deltaCost: 100, temperature: 1, seed: 's' });
  assert.ok(hard.probability < 1e-40);
  assert.equal(hard.accepted, false);
});

check('양자 선택: 확률 합 1, 지급 0, 결정론', () => {
  const input = { seed: 'quest-9', options: [
    { id: 'attack', weight: 4, alignment: 1 },
    { id: 'flee', weight: 1, alignment: -1 },
  ] };
  const r1 = planQuantumChoice(input);
  const r2 = planQuantumChoice(input);
  assert.equal(r1.ok, true);
  assert.equal(r1.chosenId, r2.chosenId);
  assert.equal(r1.payout, 0);
  assert.ok(near(r1.probabilities.reduce((a, p) => a + p.probability, 0), 1));
});

check('던지는 getter 미실행·sparse·거대 수치 거부', () => {
  let called = 0;
  const evil = { states: [{ id: 'a' }] };
  Object.defineProperty(evil, 'boom', { enumerable: true, get() { called++; throw new Error('x'); } });
  assert.equal(createSuperposition(evil).ok, false);
  assert.equal(called, 0);
  const sparse = { states: [{ id: 'a' }, , { id: 'b' }] };
  assert.equal(createSuperposition(sparse).ok, false);
  assert.equal(createSuperposition({ states: [{ id: 'a', magnitude: Number.MAX_VALUE }] }).ok, false);
  assert.equal(planQuantumChoice({ options: [{ id: 'a', weight: Infinity }] }).ok, false);
});


check('zero-probability condition rejected', () => {
  const r=planEntangledPair({joint:[{a:'aa',b:'xx',weight:0},{a:'bb',b:'yy',weight:1}],measuredA:'aa'});
  assert.equal(r.ok,false); assert.equal(r.reason,'measured-zero-probability');
});

console.log(`\n${pass} pass, 0 fail — 다크뮤즈엔진 v${ENGINE_VERSION} 양자 레이어`);
