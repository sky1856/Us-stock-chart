// test_engine_frame_budget.js — II5 프레임 예산 정책 QA
// 실행: node medieval-guild/qa/test_engine_frame_budget.js
// 자체 assert, 실패 시 exit 1. 수치는 전부 테스트 가설(실기기 미검증).

import {
  QUALITY_LEVELS,
  QUALITY_LOD_MAP,
  DEFAULT_POLICY,
  resolvePolicy,
  computeEma,
  computeP95,
  summarizeFrameSamples,
  createFrameBudgetState,
  getLodMapping,
  evaluateFrameBatch,
  verifyGameplayIsolation,
} from '../src/engine_frame_budget.js';

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) {
    pass += 1;
  } else {
    fail += 1;
    console.error(`FAIL: ${name}`);
  }
}
function eq(name, actual, expected) {
  check(`${name} (got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)})`,
    Object.is(actual, expected));
}
function near(name, actual, expected) {
  check(`${name} (got ${actual}, want ~${expected})`,
    typeof actual === 'number' && Math.abs(actual - expected) < 1e-9);
}

// 테스트 정책 가설: 예산 20ms, 여유 <=15ms, 표본 4+, 하향 연속 3, 상향 연속 3, 쿨다운 2
const P = {
  budgetMs: 20,
  headroomRatio: 0.75,
  emaAlpha: 0.5,
  minSamples: 4,
  downgradeStreakThreshold: 3,
  upgradeStreakThreshold: 3,
  cooldownBatches: 2,
};
const over = (id) => ({ batchId: id, frameTimesMs: [30, 30, 30, 30] }); // p95=30 > 20
const head = (id) => ({ batchId: id, frameTimesMs: [10, 10, 10, 10] }); // p95=10 <= 15
const within = (id) => ({ batchId: id, frameTimesMs: [18, 18, 18, 18] }); // 15 < 18 <= 20

// --- 상수/정책 ---
eq('품질 단계 3종', QUALITY_LEVELS.join(','), 'low,medium,high');
check('DEFAULT_POLICY 동결', Object.isFrozen(DEFAULT_POLICY));
check('QUALITY_LOD_MAP 동결', Object.isFrozen(QUALITY_LOD_MAP) && Object.isFrozen(QUALITY_LOD_MAP.low));
eq('기본 정책 resolve', resolvePolicy().budgetMs, DEFAULT_POLICY.budgetMs);
eq('오염 정책 거부', resolvePolicy(JSON.parse('{"__proto__":{"x":1}}')), null);
eq('알 수 없는 정책 키 거부', resolvePolicy({ nope: 1 }), null);
eq('범위 밖 정책 거부(headroomRatio=1)', resolvePolicy({ headroomRatio: 1 }), null);
eq('범위 밖 정책 거부(alpha=0)', resolvePolicy({ emaAlpha: 0 }), null);

// --- EMA / p95 ---
near('EMA 계산', computeEma([10, 20], 0.5), 15);
near('EMA 이전값 이어받기', computeEma([20], 0.5, 10), 15);
eq('EMA NaN 거부', computeEma([10, Number.NaN]), null);
eq('EMA 음수 거부', computeEma([-1]), null);
eq('p95 nearest-rank', computeP95([1, 2, 3, 4, 100]), 100);
eq('p95 순서 무관', computeP95([100, 4, 3, 2, 1]), 100);
eq('p95 0 샘플 거부', computeP95([0, 10]), null);
eq('p95 빈 배열 거부', computeP95([]), null);
{
  const samples = [40, 10, 30, 20];
  computeP95(samples);
  eq('p95 입력 순서 무변경', samples.join(','), '40,10,30,20');
}

// --- 요약/표본 부족 ---
{
  const s = summarizeFrameSamples([30, 30], P);
  eq('표본 부족 명시 거부', s.verdict, 'insufficient');
  eq('표본 부족 sufficient=false', s.sufficient, false);
  eq('요약 affectsGameplay=false', s.affectsGameplay, false);
  eq('요약 오염 거부', summarizeFrameSamples([10, -5, 10, 10], P).ok, false);
  eq('예산 정확히 같으면 within', summarizeFrameSamples([20, 20, 20, 20], P).verdict, 'within-budget');
  eq('여유 경계 정확히 같으면 headroom', summarizeFrameSamples([15, 15, 15, 15], P).verdict, 'headroom');
}

// --- 초기 상태 ---
{
  const s0 = createFrameBudgetState();
  eq('초기 품질 high', s0.quality, 'high');
  check('초기 상태 동결', Object.isFrozen(s0) && Object.isFrozen(s0.seenBatchIds));
  eq('초기 품질 지정', createFrameBudgetState({ initialQuality: 'low' }).quality, 'low');
  let threw = false;
  try { createFrameBudgetState({ initialQuality: 'ultra' }); } catch { threw = true; }
  check('잘못된 초기 품질 throw(fail-closed)', threw);
  let threw2 = false;
  try { createFrameBudgetState(JSON.parse('{"__proto__":{}}')); } catch { threw2 = true; }
  check('오염 옵션 throw', threw2);
}

// --- LOD 매핑 ---
{
  check('LOD 배율 단조 감소',
    QUALITY_LOD_MAP.high.lodDistanceScale > QUALITY_LOD_MAP.medium.lodDistanceScale &&
    QUALITY_LOD_MAP.medium.lodDistanceScale > QUALITY_LOD_MAP.low.lodDistanceScale &&
    QUALITY_LOD_MAP.high.particleScale > QUALITY_LOD_MAP.low.particleScale);
  eq('LOD 매핑 affectsGameplay=false', getLodMapping('low').affectsGameplay, false);
  eq('잘못된 품질 LOD null', getLodMapping('ultra'), null);
  check('LOD 반환 동결', Object.isFrozen(getLodMapping('medium')));
}

// --- 하향: 연속 N회 전에는 고정, N회째 하향 ---
{
  let st = createFrameBudgetState();
  let r = evaluateFrameBatch(st, over('d1'), P); st = r.state;
  eq('초과 1회 품질 유지', r.quality, 'high');
  eq('초과 판정', r.verdict, 'over-budget');
  r = evaluateFrameBatch(st, over('d2'), P); st = r.state;
  eq('초과 2회 품질 유지', r.quality, 'high');
  r = evaluateFrameBatch(st, over('d3'), P); st = r.state;
  eq('초과 연속 3회 하향', r.quality, 'medium');
  eq('하향 changed', r.changed, true);
  eq('하향 direction', r.direction, 'down');
  eq('하향 후 쿨다운 설정', r.cooldownRemaining, 2);
  eq('판정 affectsGameplay=false', r.affectsGameplay, false);
  eq('판정 LOD 연동', r.lod.quality, 'medium');
  check('반환 깊은 동결', Object.isFrozen(r) && Object.isFrozen(r.state) &&
    Object.isFrozen(r.state.seenBatchIds) && Object.isFrozen(r.lod));
}

// --- 쿨다운: 변경 직후 추가 하향 차단, 종료 후 반영 ---
{
  let st = createFrameBudgetState();
  for (const id of ['c1', 'c2', 'c3']) st = evaluateFrameBatch(st, over(id), P).state;
  eq('쿨다운 시작 품질 medium', st.quality, 'medium');
  let r = evaluateFrameBatch(st, over('c4'), P); st = r.state;
  eq('쿨다운 중 하향 차단 1', r.quality, 'medium');
  r = evaluateFrameBatch(st, over('c5'), P); st = r.state;
  eq('쿨다운 중 하향 차단 2', r.quality, 'medium');
  r = evaluateFrameBatch(st, over('c6'), P); st = r.state;
  eq('쿨다운 종료+연속 충족 시 하향', r.quality, 'low');
}

// --- 상향: 여유 연속 M회 ---
{
  let st = createFrameBudgetState({ initialQuality: 'low' });
  let r = evaluateFrameBatch(st, head('u1'), P); st = r.state;
  eq('여유 1회 유지', r.quality, 'low');
  r = evaluateFrameBatch(st, head('u2'), P); st = r.state;
  eq('여유 2회 유지', r.quality, 'low');
  r = evaluateFrameBatch(st, head('u3'), P); st = r.state;
  eq('여유 연속 3회 상향', r.quality, 'medium');
  eq('상향 direction', r.direction, 'up');
}

// --- 반례: 경계값 진동 시 품질 고정(히스테리시스) ---
{
  let st = createFrameBudgetState({ initialQuality: 'medium' });
  let changedCount = 0;
  for (let i = 0; i < 10; i += 1) {
    const batch = i % 2 === 0 ? over(`osc${i}`) : head(`osc${i}`);
    const r = evaluateFrameBatch(st, batch, P);
    st = r.state;
    if (r.changed) changedCount += 1;
  }
  eq('초과/여유 진동 시 품질 고정', st.quality, 'medium');
  eq('진동 중 변경 0회', changedCount, 0);
}
{
  // 초과 2회 + within 1회 반복: 연속이 리셋되어 하향 없음
  let st = createFrameBudgetState();
  for (let i = 0; i < 4; i += 1) {
    st = evaluateFrameBatch(st, over(`w${i}a`), P).state;
    st = evaluateFrameBatch(st, over(`w${i}b`), P).state;
    st = evaluateFrameBatch(st, within(`w${i}c`), P).state;
  }
  eq('within 구간이 연속 리셋', st.quality, 'high');
  eq('within 후 연속 카운터 0', st.downgradeStreak, 0);
}

// --- 바닥/천장 포화 ---
{
  let st = createFrameBudgetState({ initialQuality: 'low' });
  for (const id of ['f1', 'f2', 'f3', 'f4']) st = evaluateFrameBatch(st, over(id), P).state;
  eq('low 바닥 유지', st.quality, 'low');
  let st2 = createFrameBudgetState();
  for (const id of ['t1', 't2', 't3', 't4']) st2 = evaluateFrameBatch(st2, head(id), P).state;
  eq('high 천장 유지', st2.quality, 'high');
}

// --- batchId 재전송 멱등 ---
{
  let st = createFrameBudgetState();
  const r1 = evaluateFrameBatch(st, over('dup1'), P); st = r1.state;
  eq('첫 제출 연속 1', st.downgradeStreak, 1);
  const r2 = evaluateFrameBatch(st, over('dup1'), P);
  eq('재전송 duplicate 표시', r2.duplicate, true);
  eq('재전송 이중 카운트 없음(연속)', r2.state.downgradeStreak, 1);
  eq('재전송 이중 카운트 없음(batchCount)', r2.state.batchCount, 1);
  eq('재전송 품질 무변경', r2.quality, 'high');
  // 같은 내용이라도 batchId가 다르면 새 묶음
  const r3 = evaluateFrameBatch(r2.state, over('dup2'), P);
  eq('다른 batchId는 새 카운트', r3.state.downgradeStreak, 2);
}

// --- 표본 부족: 품질/연속/쿨다운 무변경, batchId 소비 ---
{
  let st = createFrameBudgetState();
  st = evaluateFrameBatch(st, over('s1'), P).state;
  const r = evaluateFrameBatch(st, { batchId: 's2', frameTimesMs: [99, 99] }, P);
  eq('표본 부족 verdict', r.verdict, 'insufficient');
  eq('표본 부족 품질 무변경', r.quality, 'high');
  eq('표본 부족 연속 무변경', r.state.downgradeStreak, 1);
  const rDup = evaluateFrameBatch(r.state, { batchId: 's2', frameTimesMs: [99, 99] }, P);
  eq('표본 부족 묶음 재전송도 중복 처리', rDup.duplicate, true);
}

// --- 오염 입력 fail-closed ---
{
  const st = createFrameBudgetState();
  const badBatches = [
    ['NaN 샘플', { batchId: 'b1', frameTimesMs: [10, Number.NaN, 10, 10] }],
    ['음수 샘플', { batchId: 'b2', frameTimesMs: [10, -1, 10, 10] }],
    ['0 샘플', { batchId: 'b3', frameTimesMs: [10, 0, 10, 10] }],
    ['Infinity 샘플', { batchId: 'b4', frameTimesMs: [10, Infinity, 10, 10] }],
    ['문자열 샘플', { batchId: 'b5', frameTimesMs: [10, '10', 10, 10] }],
    ['빈 샘플', { batchId: 'b6', frameTimesMs: [] }],
    ['빈 batchId', { batchId: '', frameTimesMs: [10, 10, 10, 10] }],
    ['알 수 없는 키', { batchId: 'b8', frameTimesMs: [10, 10, 10, 10], damage: 999 }],
    ['오염 키', JSON.parse('{"batchId":"b9","frameTimesMs":[10,10,10,10],"__proto__":{"x":1}}')],
    ['null 묶음', null],
  ];
  for (const [name, batch] of badBatches) {
    const r = evaluateFrameBatch(st, batch, P);
    check(`오염 거부: ${name}`, r.ok === false && r.quality === 'high' && r.state.batchCount === 0);
  }
  // 오염 묶음은 batchId를 소비하지 않아 교정 재전송 가능
  const fixed = evaluateFrameBatch(st, { batchId: 'b1', frameTimesMs: [10, 10, 10, 10] }, P);
  eq('교정 재전송 수용', fixed.accepted, true);
  // 오염 상태
  const rBadState = evaluateFrameBatch({ quality: 'ultra' }, over('x1'), P);
  eq('오염 상태 거부', rBadState.ok, false);
  eq('오염 상태 보수 판정 low', rBadState.quality, 'low');
  // 오염 정책
  const rBadPolicy = evaluateFrameBatch(st, over('x2'), { budgetMs: -1 });
  eq('오염 정책 거부+무변경', rBadPolicy.ok === false && rBadPolicy.quality === 'high', true);
}

// --- 입력 무변경 ---
{
  const st = createFrameBudgetState();
  const stSnapshot = JSON.stringify(st);
  const batch = { batchId: 'im1', frameTimesMs: [40, 10, 30, 20] };
  const batchSnapshot = JSON.stringify(batch);
  const r = evaluateFrameBatch(st, batch, P);
  eq('입력 상태 무변경', JSON.stringify(st), stSnapshot);
  eq('입력 묶음 무변경(순서 포함)', JSON.stringify(batch), batchSnapshot);
  check('반환 상태는 새 객체', r.state !== st);
  // 동결 반환 변조 시도(모듈 strict mode에서 throw) 후에도 값 유지
  try { r.quality = 'low'; } catch { /* expected */ }
  try { r.state.seenBatchIds.push('hack'); } catch { /* expected */ }
  eq('동결 반환 변조 불가', r.quality, 'high');
  eq('동결 배열 변조 불가', r.state.seenBatchIds.length, 1);
}

// --- EMA 묶음 간 연속성 ---
{
  let st = createFrameBudgetState();
  let r = evaluateFrameBatch(st, { batchId: 'e1', frameTimesMs: [10, 10, 10, 10] }, P);
  near('첫 묶음 EMA', r.emaMs, 10);
  r = evaluateFrameBatch(r.state, { batchId: 'e2', frameTimesMs: [20, 20, 20, 20] }, P);
  // alpha=0.5, 이전 10에서 20 네 번: 15 -> 17.5 -> 18.75 -> 19.375
  near('EMA 이전 묶음 이어받기', r.emaMs, 19.375);
}

// --- 게임 로직 격리(핵심 불변식) ---
{
  let st = createFrameBudgetState();
  st = evaluateFrameBatch(st, over('g1'), P).state;
  const decision = evaluateFrameBatch(st, over('g2'), P);
  const gameplayInput = { attackerId: 'a1', targetId: 't1', weapon: { damage: 12, crit: 0.1 }, tick: 42 };
  const snapshot = JSON.stringify(gameplayInput);
  const v = verifyGameplayIsolation(decision, gameplayInput);
  eq('격리 검증 통과', v.ok, true);
  eq('격리 affectsGameplay=false', v.affectsGameplay, false);
  eq('게임 입력 값 무변경 통과', JSON.stringify(v.gameplayInput), snapshot);
  eq('원본 게임 입력 무변경', JSON.stringify(gameplayInput), snapshot);
  check('통과 입력 깊은 동결', Object.isFrozen(v.gameplayInput) && Object.isFrozen(v.gameplayInput.weapon));
  check('통과 입력은 복사본', v.gameplayInput !== gameplayInput);
  // 품질이 달라도 같은 게임 입력은 같은 값으로 통과(결정론)
  const lowDecision = evaluateFrameBatch(createFrameBudgetState({ initialQuality: 'low' }), head('g3'), P);
  const vLow = verifyGameplayIsolation(lowDecision, gameplayInput);
  eq('품질 무관 게임 입력 동일', JSON.stringify(vLow.gameplayInput), snapshot);
  // affectsGameplay:true 판정은 거부
  const vBad = verifyGameplayIsolation({ quality: 'low', affectsGameplay: true }, gameplayInput);
  eq('affectsGameplay:true 거부', vBad.ok, false);
  // 오염 게임 입력 거부
  const vPolluted = verifyGameplayIsolation(decision, JSON.parse('{"__proto__":{"x":1}}'));
  eq('오염 게임 입력 거부', vPolluted.ok, false);
}

// --- seenBatchIds 상한 ---
{
  const small = { ...P, maxSeenBatchIds: 2 };
  let st = createFrameBudgetState();
  for (const id of ['m1', 'm2', 'm3']) st = evaluateFrameBatch(st, within(id), small).state;
  eq('seenBatchIds 상한 유지', st.seenBatchIds.length, 2);
  eq('최근 batchId만 기억', st.seenBatchIds.join(','), 'm2,m3');
}

console.log(`${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
