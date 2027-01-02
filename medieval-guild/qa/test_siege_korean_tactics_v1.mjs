import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const S = createRequire(import.meta.url)('../modules/siege_korean_tactics_v1.js');
const results = [];
const test = (name, fn) => { try { fn(); results.push({ name, pass: true }); } catch (e) { results.push({ name, pass: false, error: String(e.message || e) }); } };
const M = (over = {}) => ({
  intelBp: 8000, wallIntegrityBp: 2000, breachBp: 8000,
  moraleBp: 8000, supplyBp: 8000, controlBp: 9500, ...over,
});
const dwell = (s) => { // 현재 단계 최소 체류를 1배속 틱으로 채움
  const need = S.summarize(s).info.dwellRemainingMs;
  return need === 0 ? s : S.tick(s, { dtMs: need }).state;
};
const go = (s, event, metrics = M()) => {
  const r = S.dispatch(dwell(s), { event, metrics });
  assert.equal(r.ok, true, `${event}: ${r.reason}`);
  return r.state;
};

test('표: 단계8종 한글 라벨, 종료단계 점령/궤주, 배율 0/0.2x/1x', () => {
  assert.deepEqual(S.listPhases().map((p) => p.labelKo),
    ['정찰', '포위', '투석', '돌파', '시가지전', '점령', '후퇴', '궤주']);
  assert.deepEqual(S.listPhases().filter((p) => p.terminal).map((p) => p.id), ['occupy', 'rout']);
  assert.deepEqual(S.listTimeScales().map((t) => t.bp), [0, 2000, 10000]);
  assert.equal(S.BLOCK_META.slowTimeScaleBp, 2000);
  assert.equal(S.BLOCK_META.ownsResourceLedger, false);
  assert.equal(S.getPhase('nope'), null);
});

test('생성: 기본 정찰·1배속, 슬로우 시작 가능, 잘못된 배율/원장키 거부', () => {
  const s = S.createState().state;
  assert.equal(s.phase, 'scout'); assert.equal(s.timeScaleBp, 10000);
  assert.equal(S.createState({ timeScaleBp: 2000 }).state.timeScaleBp, 2000);
  assert.equal(S.createState({ timeScaleBp: 5000 }).reason, 'invalid-time-scale');
  assert.equal(S.createState({ gold: 5 }).reason, 'resource-ledger-forbidden');
  assert.equal(S.createState(null).reason, 'invalid-input');
});

test('정상 경로: 정찰→포위→투석→돌파→시가지전→점령(종료)', () => {
  let s = S.createState().state;
  s = go(s, 'scout_complete'); assert.equal(s.phase, 'encircle');
  s = go(s, 'encirclement_complete'); assert.equal(s.phase, 'bombard');
  s = go(s, 'breach_opened'); assert.equal(s.phase, 'breach');
  s = go(s, 'enter_city'); assert.equal(s.phase, 'melee');
  const r = S.dispatch(dwell(s), { event: 'capture_complete', metrics: M() });
  assert.equal(r.ok, true); assert.equal(r.info.toLabelKo, '점령'); assert.equal(r.info.terminal, true);
  s = r.state;
  assert.equal(s.history.length, 5);
  assert.deepEqual(s.history.map((h) => h.seq), [1, 2, 3, 4, 5]);
  assert.equal(S.summarize(s).info.outcomeKo, '공성 성공');
  assert.equal(S.tick(s, { dtMs: 100 }).reason, 'terminal-phase');
  assert.equal(S.dispatch(s, { event: 'retreat_order', metrics: M() }).reason, 'terminal-phase');
  assert.equal(S.setTimeScale(s, { timeScaleBp: 2000 }).reason, 'terminal-phase');
});

test('체류시간: 최소 체류 전 전진 거부, 채우면 허용', () => {
  const s = S.createState().state; // 정찰 minDwell 2000
  const r = S.dispatch(s, { event: 'scout_complete', metrics: M() });
  assert.equal(r.reason, 'dwell-not-met'); assert.equal(r.info.dwellRemainingMs, 2000);
  const s2 = S.tick(s, { dtMs: 1999 }).state;
  assert.equal(S.dispatch(s2, { event: 'scout_complete', metrics: M() }).info.dwellRemainingMs, 1);
  assert.equal(S.dispatch(S.tick(s2, { dtMs: 1 }).state, { event: 'scout_complete', metrics: M() }).ok, true);
});

test('슬로우 0.2x: 실제 10000ms = scaled 2000ms, 정찰 체류 정확히 충족', () => {
  let s = S.createState({ timeScaleBp: 2000 }).state;
  const r = S.tick(s, { dtMs: 10000 });
  assert.equal(r.info.scaledMs, 2000); assert.equal(r.info.dwellRemainingMs, 0);
  s = r.state;
  assert.equal(s.totalRealMs, 10000); assert.equal(s.totalScaledMs, 2000);
  assert.equal(S.dispatch(s, { event: 'scout_complete', metrics: M() }).ok, true);
  // 1배속이면 2000ms면 충분 — 슬로우는 실제 5배
  const fast = S.tick(S.createState().state, { dtMs: 2000 });
  assert.equal(fast.info.scaledMs, 2000);
});

test('슬로우 0.2x 나머지 이월: 1ms 틱 5회=1ms, 100ms 틱 5회=100ms 손실 없음', () => {
  let s = S.createState({ timeScaleBp: 2000 }).state;
  for (let i = 0; i < 4; i++) s = S.tick(s, { dtMs: 1 }).state;
  assert.equal(s.totalScaledMs, 0); assert.equal(s.scaledRemainder, 8000);
  s = S.tick(s, { dtMs: 1 }).state;
  assert.equal(s.totalScaledMs, 1); assert.equal(s.scaledRemainder, 0);
  let s2 = S.createState({ timeScaleBp: 2000 }).state;
  for (let i = 0; i < 5; i++) s2 = S.tick(s2, { dtMs: 100 }).state;
  assert.equal(s2.totalScaledMs, 100); assert.equal(s2.totalRealMs, 500);
});

test('정지 0x: 틱해도 scaled 무증가, 실제시간만 누적', () => {
  const s = S.createState({ timeScaleBp: 0 }).state;
  const r = S.tick(s, { dtMs: 5000 });
  assert.equal(r.info.scaledMs, 0);
  assert.equal(r.state.totalRealMs, 5000); assert.equal(r.state.phaseElapsedMs, 0);
});

test('배율 변경: 이월 폐기, 잘못된 배율 거부', () => {
  let s = S.createState({ timeScaleBp: 2000 }).state;
  s = S.tick(s, { dtMs: 1 }).state; // remainder 2000
  const r = S.setTimeScale(s, { timeScaleBp: 10000 });
  assert.equal(r.ok, true); assert.equal(r.info.labelKo, '정상 1배속');
  assert.equal(r.state.scaledRemainder, 0);
  assert.equal(S.setTimeScale(s, { timeScaleBp: 3000 }).reason, 'invalid-time-scale');
  assert.equal(S.setTimeScale(s, { timeScaleBp: 2000, gold: 1 }).reason, 'resource-ledger-forbidden');
});

test('가드: 지표 부족 시 한글 사유와 함께 거부, 상태 무변경', () => {
  const s = dwell(S.createState().state);
  const r = S.dispatch(s, { event: 'scout_complete', metrics: M({ intelBp: 5999 }) });
  assert.equal(r.reason, 'guard-not-met');
  assert.equal(r.info.failedGuards[0].metricLabelKo, '정찰 정보');
  assert.equal(r.info.failedGuards[0].actualBp, 5999);
  assert.equal(r.state.phase, 'scout');
  // 경계값 6000은 통과
  assert.equal(S.dispatch(s, { event: 'scout_complete', metrics: M({ intelBp: 6000 }) }).ok, true);
});

test('가드 복합: 균열은 성벽내구<=3000 AND 균열>=5000 둘 다 필요', () => {
  let s = go(go(S.createState().state, 'scout_complete'), 'encirclement_complete');
  s = dwell(s);
  assert.equal(S.dispatch(s, { event: 'breach_opened', metrics: M({ wallIntegrityBp: 3001 }) }).reason, 'guard-not-met');
  assert.equal(S.dispatch(s, { event: 'breach_opened', metrics: M({ breachBp: 4999 }) }).reason, 'guard-not-met');
  const both = S.dispatch(s, { event: 'breach_opened', metrics: M({ wallIntegrityBp: 9000, breachBp: 0 }) });
  assert.equal(both.info.failedGuards.length, 2);
  assert.equal(S.dispatch(s, { event: 'breach_opened', metrics: M({ wallIntegrityBp: 3000, breachBp: 5000 }) }).ok, true);
});

test('전이 불가: 단계에 없는 이벤트/미지 이벤트 거부', () => {
  const s = dwell(S.createState().state);
  assert.equal(S.dispatch(s, { event: 'capture_complete', metrics: M() }).reason, 'transition-not-applicable');
  assert.equal(S.dispatch(s, { event: 'charge', metrics: M() }).reason, 'unknown-event');
  assert.equal(S.dispatch(s, { event: 'scout_complete' }).reason, 'invalid-input');
});

test('지표 검증: 누락/범위초과/소수/원장키 지표 거부', () => {
  const s = dwell(S.createState().state);
  const { intelBp, ...missing } = M();
  assert.equal(S.dispatch(s, { event: 'scout_complete', metrics: missing }).reason, 'invalid-metrics');
  assert.equal(S.dispatch(s, { event: 'scout_complete', metrics: M({ intelBp: 10001 }) }).reason, 'invalid-metrics');
  assert.equal(S.dispatch(s, { event: 'scout_complete', metrics: M({ intelBp: 6000.5 }) }).reason, 'invalid-metrics');
  assert.equal(S.dispatch(s, { event: 'scout_complete', metrics: { ...M(), gold: 1 } }).reason, 'invalid-metrics');
});

test('후퇴/재집결: 긴급 전이는 체류 면제, 재집결 가드 후 정찰 복귀', () => {
  let s = go(S.createState().state, 'scout_complete'); // 포위, 체류 0
  const r = S.dispatch(s, { event: 'retreat_order', metrics: M() });
  assert.equal(r.ok, true); assert.equal(r.state.phase, 'retreat');
  s = r.state;
  // 후퇴 중 후퇴 명령 재발령 불가
  assert.equal(S.dispatch(s, { event: 'retreat_order', metrics: M() }).reason, 'transition-not-applicable');
  // 재집결은 체류(1000) 필요 + 사기/보급 가드
  assert.equal(S.dispatch(s, { event: 'regroup', metrics: M() }).reason, 'dwell-not-met');
  s = dwell(s);
  assert.equal(S.dispatch(s, { event: 'regroup', metrics: M({ moraleBp: 4999 }) }).reason, 'guard-not-met');
  s = go(s, 'regroup'); assert.equal(s.phase, 'scout');
});

test('보급 고갈/사기 붕괴: 임계 이하에서만 긴급 전이', () => {
  const s = S.createState().state;
  assert.equal(S.dispatch(s, { event: 'supply_exhausted', metrics: M({ supplyBp: 501 }) }).reason, 'guard-not-met');
  assert.equal(S.dispatch(s, { event: 'supply_exhausted', metrics: M({ supplyBp: 500 }) }).state.phase, 'retreat');
  assert.equal(S.dispatch(s, { event: 'morale_collapse', metrics: M({ moraleBp: 1500 }) }).reason, 'guard-not-met');
  const rout = S.dispatch(s, { event: 'morale_collapse', metrics: M({ moraleBp: 1499 }) });
  assert.equal(rout.state.phase, 'rout');
  assert.equal(S.summarize(rout.state).info.outcomeKo, '공성 실패');
});

test('역행 전이: 포격중단/돌격격퇴/밀려남', () => {
  let s = go(go(S.createState().state, 'scout_complete'), 'encirclement_complete');
  s = go(s, 'bombard_halt'); assert.equal(s.phase, 'encircle');
  s = go(s, 'encirclement_complete');
  s = go(s, 'breach_opened');
  s = go(s, 'assault_repelled'); assert.equal(s.phase, 'bombard');
  s = go(s, 'breach_opened');
  s = go(s, 'enter_city');
  s = go(s, 'pushed_back'); assert.equal(s.phase, 'breach');
});

test('availableTransitions: 준비 여부·체류잔여·실패가드 한글 표시', () => {
  const s = S.createState({ timeScaleBp: 2000 }).state;
  const r = S.availableTransitions(s, M({ intelBp: 1000 }));
  assert.equal(r.ok, true);
  const scout = r.info.transitions.find((t) => t.event === 'scout_complete');
  assert.equal(scout.ready, false); assert.equal(scout.dwellRemainingMs, 2000);
  assert.equal(scout.failedGuards[0].metricLabelKo, '정찰 정보');
  const retreat = r.info.transitions.find((t) => t.event === 'retreat_order');
  assert.equal(retreat.ready, true); assert.equal(retreat.toLabelKo, '후퇴');
  assert.equal(S.availableTransitions(s, {}).reason, 'invalid-metrics');
});

test('틱 검증: 0/음수/초과/소수 dt 거부', () => {
  const s = S.createState().state;
  for (const dtMs of [0, -1, 60001, 1.5, NaN, '100']) {
    assert.equal(S.tick(s, { dtMs }).reason, 'invalid-dt', String(dtMs));
  }
  assert.equal(S.tick(s, { dtMs: 60000 }).ok, true);
});

test('스냅샷 복원 + 위조 거부(단계 불일치/이력 단절/체류 모순/배율 위조)', () => {
  let s = go(S.createState().state, 'scout_complete');
  s = S.setTimeScale(s, { timeScaleBp: 2000 }).state;
  s = S.tick(s, { dtMs: 5000 }).state; // 슬로우 scaled 1000
  const snap = S.snapshot(s).info.snapshot;
  const restored = S.restore(JSON.parse(JSON.stringify(snap)));
  assert.equal(restored.ok, true); assert.deepEqual(restored.state, s);
  const forge = (mut) => { const c = JSON.parse(JSON.stringify(snap)); mut(c); return S.restore(c).reason; };
  assert.equal(forge((c) => { c.phase = 'melee'; }), 'invalid-snapshot');
  assert.equal(forge((c) => { c.history[0].to = 'bombard'; }), 'invalid-snapshot');
  assert.equal(forge((c) => { c.phaseElapsedMs += 1; }), 'invalid-snapshot');
  assert.equal(forge((c) => { c.timeScaleBp = 5000; }), 'invalid-snapshot');
  assert.equal(forge((c) => { c.history[0].seq = 2; }), 'invalid-snapshot');
  assert.equal(forge((c) => { c.gold = 1; }), 'invalid-snapshot');
  assert.equal(S.restore(null).reason, 'invalid-snapshot');
});

test('fail-closed: 손상 state/getter/NaN throw 없음, 입력 무변형·동결', () => {
  assert.equal(S.tick(null, { dtMs: 1 }).reason, 'invalid-state');
  assert.equal(S.tick({}, { dtMs: 1 }).state, null);
  const evil = {}; Object.defineProperty(evil, 'dtMs', { get() { throw new Error('boom'); } });
  assert.equal(S.tick(S.createState().state, evil).ok, false);
  const s = S.createState().state;
  const before = JSON.stringify(s);
  const r = S.tick(s, { dtMs: 100 });
  assert.equal(JSON.stringify(s), before);
  assert.ok(Object.isFrozen(r.state)); assert.ok(Object.isFrozen(r.state.history));
  assert.throws(() => { r.state.phase = 'rout'; }, TypeError);
});

test('결정론: 동일 입력 동일 출력(슬로우 틱+전이 전 과정)', () => {
  const run = () => {
    let s = S.createState({ timeScaleBp: 2000 }).state;
    s = S.tick(s, { dtMs: 12345 }).state;
    s = S.dispatch(s, { event: 'scout_complete', metrics: M() }).state;
    s = S.tick(s, { dtMs: 777 }).state;
    return JSON.stringify(s);
  };
  assert.equal(run(), run());
});

const passed = results.filter((r) => r.pass).length;
console.log(JSON.stringify({ module: 'siege_korean_tactics_v1', total: results.length, passed, failed: results.length - passed, results }, null, 2));
process.exit(passed === results.length ? 0 : 1);
