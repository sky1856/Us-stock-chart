import assert from 'node:assert';
import { resolveAct1BossId, planAct1BossDefeat, planAct1BossConsumer,
  serializeSave, deserializeSave, ACT1_BOSS_DEFEAT_RECORD, ACT1_BOSS_CONSUMERS, ACT1_SAVE_MAX_CHARS }
  from '../src/rpg/act1_boss_integration_v48.js';
let pass = 0; const t = (name, fn) => { fn(); pass++; };
// 단일 매핑
t('alias', () => { assert.equal(resolveAct1BossId('azgorath'), 'blood_lord');
  assert.equal(resolveAct1BossId('blood_lord'), 'blood_lord'); });
t('unknown', () => { for (const x of ['constructor', 'fallen_archbishop', '', 1, null])
  assert.equal(resolveAct1BossId(x), null); });
t('consumers share one record', () => {
  assert.deepEqual(Object.values(ACT1_BOSS_CONSUMERS),
    [ACT1_BOSS_DEFEAT_RECORD, ACT1_BOSS_DEFEAT_RECORD, ACT1_BOSS_DEFEAT_RECORD]); });
// 격파 1회 + 재접속 중복 없음 (핵심 통합 시나리오)
t('defeat once across reconnect', () => {
  const first = planAct1BossDefeat({ bossId: 'azgorath', runId: 'run-1', state: {} });
  assert.equal(first.ok, true); assert.equal(first.duplicate, false);
  assert.equal(first.canonicalId, 'blood_lord'); assert.ok(first.silver > 0);
  const saved = serializeSave(first.nextState); assert.ok(saved);
  const restored = deserializeSave(saved); // 재접속
  assert.deepEqual(restored, first.nextState);
  for (const [bossId, runId] of [['blood_lord', 'run-2'], ['azgorath', 'run-3'], ['blood_lord', 'run-1']]) {
    const again = planAct1BossDefeat({ bossId, runId, state: restored });
    assert.equal(again.duplicate, true); assert.equal(again.silver, 0); assert.equal(again.xp, 0);
    assert.equal(again.nextState.silver, first.nextState.silver);
    assert.equal(again.nextState.records.filter(r => r === ACT1_BOSS_DEFEAT_RECORD).length, 1);
  }
  // 소비자 3종 모두 같은 기록으로 열림, 격파 전에는 닫힘
  for (const c of Object.keys(ACT1_BOSS_CONSUMERS)) {
    assert.equal(planAct1BossConsumer({ consumer: c, state: {} }).unlocked, false);
    assert.equal(planAct1BossConsumer({ consumer: c, state: restored }).unlocked, true);
  }
});
t('partial state no repay', () => { // 기록만 있고 영수증 없음
  const r = planAct1BossDefeat({ bossId: 'blood_lord', runId: 'r', state: { records: [ACT1_BOSS_DEFEAT_RECORD], silver: 10 } });
  assert.equal(r.duplicate, true); assert.equal(r.silver, 0); assert.equal(r.nextState.silver, 10); });
t('forged inputs fail closed', () => {
  assert.equal(planAct1BossDefeat({ bossId: 'azgorath2', runId: 'r', state: {} }).ok, false);
  assert.equal(planAct1BossDefeat({ bossId: 'azgorath', runId: '', state: {} }).ok, false);
  assert.equal(planAct1BossDefeat({ bossId: 'azgorath', runId: 'r', state: { silver: 1e250 } }).ok, false);
  assert.equal(planAct1BossDefeat({ bossId: 'azgorath', runId: 'r', state: { records: ['a', 'a'] } }).ok, false);
  const sparse = []; sparse[1] = 'x';
  assert.equal(planAct1BossDefeat({ bossId: 'azgorath', runId: 'r', state: { records: sparse } }).ok, false);
  assert.equal(planAct1BossConsumer({ consumer: 'constructor', state: {} }).ok, false);
});
t('getter not executed', () => {
  let calls = 0; const evil = {};
  Object.defineProperty(evil, 'bossId', { get() { calls++; throw new Error('x'); } });
  assert.equal(planAct1BossDefeat(evil).ok, false); assert.equal(calls, 0);
});
t('save roundtrip rejects garbage', () => {
  assert.equal(deserializeSave('not json'), null);
  assert.equal(deserializeSave('{"silver":-1}'), null);
  assert.equal(serializeSave({ silver: Number.MAX_VALUE }), null);
});
t('save capacity checked before success', () => { // 닷 7897941194
  const full = Array.from({ length: 1000 }, (_, i) => 'r' + i);
  for (const state of [
    { records: full }, { claimedReceiptIds: full },
    { silver: Number.MAX_SAFE_INTEGER }, { xp: Number.MAX_SAFE_INTEGER },
    { silver: Number.MAX_SAFE_INTEGER - 1499 }, { xp: Number.MAX_SAFE_INTEGER - 2999 },
    // 부분 상태 정합화도 상한 초과면 성공 반환 금지
    { records: [ACT1_BOSS_DEFEAT_RECORD], claimedReceiptIds: full },
  ]) {
    const r = planAct1BossDefeat({ bossId: 'azgorath', runId: 'r', state });
    assert.equal(r.ok, false); assert.equal(r.reason, 'save-capacity');
    assert.equal(r.silver, 0); assert.equal(r.xp, 0);
  }
  // 정확히 들어가는 경계는 성공 + 직렬화 가능
  const fit = planAct1BossDefeat({ bossId: 'azgorath', runId: 'r', state: {
    records: full.slice(0, 999), claimedReceiptIds: full.slice(0, 999),
    silver: Number.MAX_SAFE_INTEGER - 1500, xp: Number.MAX_SAFE_INTEGER - 3000 } });
  assert.equal(fit.ok, true); assert.ok(serializeSave(fit.nextState));
  assert.deepEqual(deserializeSave(serializeSave(fit.nextState)), fit.nextState);
});
t('save restore size limit match', () => { // 닷: 105,004자 저장본이 복원에서 거부되던 문제
  // 장부 건수는 상한 이내지만 긴 문자열로 직렬화 크기가 한도를 넘는 상태
  const long = Array.from({ length: 999 }, (_, i) => 'r' + i + 'x'.repeat(100));
  const big = { records: long, claimedReceiptIds: [], silver: 0, xp: 0 };
  assert.ok(JSON.stringify({ ...big }).length > ACT1_SAVE_MAX_CHARS);
  assert.equal(serializeSave(big), null); // 만들 수 없는 저장본은 성공으로 반환 금지
  const r = planAct1BossDefeat({ bossId: 'azgorath', runId: 'r', state: big });
  assert.equal(r.ok, false); assert.equal(r.reason, 'save-capacity');
  assert.equal(r.silver, 0); assert.equal(r.xp, 0);
  // 부분 상태 정합화 경로도 크기 초과면 거부
  const partial = { records: [ACT1_BOSS_DEFEAT_RECORD, ...long.slice(0, 998)], silver: 0, xp: 0 };
  const rp = planAct1BossDefeat({ bossId: 'blood_lord', runId: 'r', state: partial });
  assert.equal(rp.ok, false); assert.equal(rp.reason, 'save-capacity'); assert.equal(rp.silver, 0);
  // 정확히 한도인 저장본은 직렬화·복원 모두 성공, 한도+1은 양쪽 모두 거부
  const mk = (pad) => ({ records: ['x'.repeat(pad)], claimedReceiptIds: [], silver: 0, xp: 0 });
  const baseLen = JSON.stringify(mk(0)).length;
  const exact = mk(ACT1_SAVE_MAX_CHARS - baseLen);
  const saved = serializeSave(exact);
  assert.equal(saved.length, ACT1_SAVE_MAX_CHARS);
  assert.deepEqual(deserializeSave(saved), exact);
  assert.equal(serializeSave(mk(ACT1_SAVE_MAX_CHARS - baseLen + 1)), null);
  assert.equal(deserializeSave(saved + ' '), null);
});
console.log(`QA ${pass} pass, 0 fail`);
