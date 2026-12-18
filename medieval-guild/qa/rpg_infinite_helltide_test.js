// AA3 무한 지옥물결 QA — node medieval-guild/qa/rpg_infinite_helltide_test.js
import assert from 'node:assert/strict';
import {
  HELLTIDE_DESCRIPTOR,
  HELLTIDE_FIELDS,
  createHelltideState,
  getHelltideStatus,
  isHelltideActive,
  applyKill,
  applyDeath,
  openMysteryChest,
} from '../src/rpg/infinite_helltide.js';

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`ok ${count} - ${name}`);
}
const queueRng = (values) => {
  const q = [...values];
  return () => (q.length ? q.shift() : undefined);
};
// 주기 0: [0, 900000) act_i_field 활성. 주기 1: act_ii, 주기 2: act_iii, 주기 3: act_i.
const T0 = 0;
const T_END = 900000;
const CYCLE = 3600000;

check('descriptor: 독립 모듈·연결·경계 명시', () => {
  assert.equal(HELLTIDE_DESCRIPTOR.id, 'infinite_helltide');
  assert.match(HELLTIDE_DESCRIPTOR.boundary, /\[startsAtMs, endsAtMs\)/);
  assert.ok(HELLTIDE_DESCRIPTOR.connectsTo.length >= 3);
  assert.deepEqual([...HELLTIDE_FIELDS], ['act_i_field', 'act_ii_field', 'act_iii_field']);
});

check('경계: 시작 정각 포함, 만료 직전 활성, 만료 정각 비활성', () => {
  assert.equal(getHelltideStatus(T0).active, true);
  assert.equal(getHelltideStatus(T_END - 1).active, true);
  assert.equal(getHelltideStatus(T_END).active, false);
  assert.equal(isHelltideActive('act_i_field', T_END - 1), true);
  assert.equal(isHelltideActive('act_i_field', T_END), false);
});

check('순환: Act I→II→III→I, 비활성 시 다음 구간 안내', () => {
  assert.equal(getHelltideStatus(0).fieldId, 'act_i_field');
  assert.equal(getHelltideStatus(CYCLE).fieldId, 'act_ii_field');
  assert.equal(getHelltideStatus(2 * CYCLE).fieldId, 'act_iii_field');
  assert.equal(getHelltideStatus(3 * CYCLE).fieldId, 'act_i_field');
  const idle = getHelltideStatus(T_END);
  assert.equal(idle.nextFieldId, 'act_ii_field');
  assert.equal(idle.nextStartsAtMs, CYCLE);
});

check('시간 누락/오염은 0 으로 대체하지 않고 거부', () => {
  assert.equal(getHelltideStatus(undefined), null);
  assert.equal(getHelltideStatus(null), null);
  assert.equal(getHelltideStatus('0'), null);
  assert.equal(getHelltideStatus(-1), null);
  assert.equal(getHelltideStatus(1.5), null);
  assert.equal(getHelltideStatus(NaN), null);
});

check('상태 생성: 소수 잔액 완전 보존, 음수/오염 거부', () => {
  const s = createHelltideState({ ember: '10.25', silver: 0.1 });
  assert.equal(s.ember, '10.25');
  assert.equal(s.silver, '0.1');
  assert.equal(createHelltideState({ ember: '-1' }), null);
  assert.equal(createHelltideState({ ember: 'x' }), null);
  assert.equal(createHelltideState(null), null);
  assert.equal(createHelltideState({ bogus: 1 }), null);
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
});

check('처치 드롭: 활성 구간 + RNG 주입, 입력 무변경', () => {
  const s = createHelltideState();
  const frozen = JSON.stringify(s);
  const r = applyKill(s, { killId: 'k1', fieldId: 'act_i_field', atMs: 1000 }, queueRng([0.1, 0.99]));
  assert.equal(r.ok, true);
  assert.equal(r.status, 'applied');
  assert.equal(r.emberGranted, '3');
  assert.equal(r.state.ember, '3');
  assert.equal(JSON.stringify(s), frozen);
});

check('처치 드롭 실패 롤: 지급 0, 기록은 남음', () => {
  const s = createHelltideState();
  const r = applyKill(s, { killId: 'k1', fieldId: 'act_i_field', atMs: 1000 }, queueRng([0.9]));
  assert.equal(r.emberGranted, '0');
  assert.equal(r.state.ember, '0');
});

check('다른 필드/비활성 구간 처치: 드롭 없음, RNG 미소비', () => {
  const s = createHelltideState();
  let calls = 0;
  const rng = () => { calls += 1; return 0; };
  const wrongField = applyKill(s, { killId: 'k1', fieldId: 'act_ii_field', atMs: 1000 }, rng);
  assert.equal(wrongField.active, false);
  assert.equal(wrongField.emberGranted, '0');
  const expired = applyKill(s, { killId: 'k2', fieldId: 'act_i_field', atMs: T_END }, rng);
  assert.equal(expired.active, false);
  assert.equal(calls, 0);
});

check('만료 직전 처치는 활성 판정 (경계 일관)', () => {
  const s = createHelltideState();
  const r = applyKill(s, { killId: 'k1', fieldId: 'act_i_field', atMs: T_END - 1 }, queueRng([0, 0]));
  assert.equal(r.active, true);
  assert.equal(r.emberGranted, '1');
});

check('처치 재전송 멱등: 저장/JSON 재로드 후 만료 뒤 재전송도 재지급 없음', () => {
  const s0 = createHelltideState();
  const ev = { killId: 'k1', fieldId: 'act_i_field', atMs: T_END - 1 };
  const r1 = applyKill(s0, ev, queueRng([0.1, 0.5]));
  const reloaded = JSON.parse(JSON.stringify(r1.state));
  // 재전송 시점에는 이미 만료됐어도 원래 판정 유지, RNG 가 터져도 무관
  const r2 = applyKill(reloaded, ev, () => { throw new Error('must not draw'); });
  assert.equal(r2.status, 'duplicate');
  assert.equal(r2.emberGranted, r1.emberGranted);
  assert.deepEqual(r2.state, reloaded);
});

check('같은 killId 다른 payload: conflict, 상태 무변경 (비활성 기록 재사용 포함)', () => {
  const s0 = createHelltideState();
  const r1 = applyKill(s0, { killId: 'k1', fieldId: 'act_i_field', atMs: T_END }, queueRng([]));
  assert.equal(r1.active, false);
  const r2 = applyKill(r1.state, { killId: 'k1', fieldId: 'act_i_field', atMs: 1000 }, queueRng([0, 0]));
  assert.equal(r2.status, 'conflict');
  assert.deepEqual(r2.state, r1.state);
  assert.equal(r2.state.ember, '0');
});

check('무효 RNG 원자 거부: 기록·지급 없이 재시도 가능', () => {
  const s = createHelltideState();
  const ev = { killId: 'k1', fieldId: 'act_i_field', atMs: 1000 };
  for (const bad of [undefined, null, () => 1, () => -0.1, () => NaN, () => '0', () => { throw new Error('x'); }, { next: () => 2 }, {}]) {
    const r = applyKill(s, ev, bad);
    assert.equal(r.ok, false);
    assert.equal(r.code, 'INVALID_RNG');
    assert.deepEqual(r.state, s);
  }
  // 두 번째 롤만 무효여도 원자 거부
  const r = applyKill(s, ev, queueRng([0.1, 5]));
  assert.equal(r.code, 'INVALID_RNG');
  assert.deepEqual(r.state, s);
  const retry = applyKill(s, ev, { next: queueRng([0.1, 0]) });
  assert.equal(retry.status, 'applied');
  assert.equal(retry.emberGranted, '1');
});

check('사망: 활성 중 잉걸불 정확히 50% 손실 (소수 완전 보존)', () => {
  const s = createHelltideState({ ember: '10.25' });
  const r = applyDeath(s, { deathId: 'd1', fieldId: 'act_i_field', atMs: 1000 });
  assert.equal(r.emberLost, '5.125');
  assert.equal(r.state.ember, '5.125');
  const s2 = createHelltideState({ ember: '0.1' });
  const r2 = applyDeath(s2, { deathId: 'd1', fieldId: 'act_i_field', atMs: T_END - 1 });
  assert.equal(r2.emberLost, '0.05');
  assert.equal(r2.state.ember, '0.05');
});

check('사망: 만료 정각/다른 필드는 손실 없음 (경계 일관)', () => {
  const s = createHelltideState({ ember: '10' });
  const r = applyDeath(s, { deathId: 'd1', fieldId: 'act_i_field', atMs: T_END });
  assert.equal(r.active, false);
  assert.equal(r.emberLost, '0');
  assert.equal(r.state.ember, '10');
});

check('사망 재전송 멱등: JSON 재로드 후 재차감 없음, 충돌 거부', () => {
  const s = createHelltideState({ ember: '10' });
  const ev = { deathId: 'd1', fieldId: 'act_i_field', atMs: 1000 };
  const r1 = applyDeath(s, ev);
  const reloaded = JSON.parse(JSON.stringify(r1.state));
  const r2 = applyDeath(reloaded, ev);
  assert.equal(r2.status, 'duplicate');
  assert.equal(r2.emberLost, '5');
  assert.equal(r2.state.ember, '5');
  const conflict = applyDeath(reloaded, { ...ev, atMs: 2000 });
  assert.equal(conflict.status, 'conflict');
  assert.equal(conflict.state.ember, '5');
});

check('궤짝 개봉: 비용 차감 + 소수 은화 지급, 입력 무변경', () => {
  const s = createHelltideState({ ember: '25.5', silver: '0.1' });
  const frozen = JSON.stringify(s);
  const r = openMysteryChest(s, { chestId: 'c1', fieldId: 'act_i_field', atMs: T_END - 1 }, queueRng([0.7]));
  assert.equal(r.status, 'applied');
  assert.equal(r.emberSpent, '10');
  assert.equal(r.silverGranted, '37.25');
  assert.equal(r.state.ember, '15.5');
  assert.equal(r.state.silver, '37.35');
  assert.equal(JSON.stringify(s), frozen);
});

check('궤짝 보상 등급 경계', () => {
  const s = createHelltideState({ ember: '100' });
  const ev = (id) => ({ chestId: id, fieldId: 'act_i_field', atMs: 1000 });
  assert.equal(openMysteryChest(s, ev('a'), queueRng([0.5999])).silverGranted, '12.5');
  assert.equal(openMysteryChest(s, ev('b'), queueRng([0.6])).silverGranted, '37.25');
  assert.equal(openMysteryChest(s, ev('c'), queueRng([0.9])).silverGranted, '101.75');
});

check('궤짝 재전송 멱등: 만료 후 재전송도 재차감·재지급 없음, 충돌 거부', () => {
  const s = createHelltideState({ ember: '30' });
  const ev = { chestId: 'c1', fieldId: 'act_i_field', atMs: 1000 };
  const r1 = openMysteryChest(s, ev, queueRng([0]));
  const reloaded = JSON.parse(JSON.stringify(r1.state));
  const r2 = openMysteryChest(reloaded, ev, () => { throw new Error('must not draw'); });
  assert.equal(r2.status, 'duplicate');
  assert.equal(r2.silverGranted, '12.5');
  assert.deepEqual(r2.state, reloaded);
  const conflict = openMysteryChest(reloaded, { ...ev, fieldId: 'act_ii_field' }, queueRng([0]));
  assert.equal(conflict.status, 'conflict');
  assert.deepEqual(conflict.state, reloaded);
});

check('궤짝 실패(비활성/잔액 부족)는 기록 없이 재시도 가능', () => {
  const s = createHelltideState({ ember: '5' });
  const ev = { chestId: 'c1', fieldId: 'act_i_field', atMs: 1000 };
  const poor = openMysteryChest(s, ev, queueRng([0]));
  assert.equal(poor.status, 'insufficient');
  assert.deepEqual(poor.state, s);
  const idle = openMysteryChest(createHelltideState({ ember: '50' }),
    { chestId: 'c1', fieldId: 'act_i_field', atMs: T_END }, queueRng([0]));
  assert.equal(idle.status, 'inactive');
  // 잔액을 채운 뒤 같은 궤짝 개봉 가능
  const rich = createHelltideState({ ember: '10' });
  assert.equal(openMysteryChest(rich, ev, queueRng([0])).status, 'applied');
});

check('궤짝 무효 RNG: 차감 전 원자 거부, 대체 지급 없음', () => {
  const s = createHelltideState({ ember: '20' });
  const ev = { chestId: 'c1', fieldId: 'act_i_field', atMs: 1000 };
  for (const bad of [undefined, () => 1, () => NaN, () => { throw new Error('x'); }]) {
    const r = openMysteryChest(s, ev, bad);
    assert.equal(r.code, 'INVALID_RNG');
    assert.deepEqual(r.state, s);
  }
});

check('프로토타입 키 ID 안전: __proto__/constructor 를 ID 값으로 사용 가능', () => {
  let s = createHelltideState({ ember: '20' });
  const k = applyKill(s, { killId: '__proto__', fieldId: 'act_i_field', atMs: 1000 }, queueRng([0.9]));
  assert.equal(k.status, 'applied');
  s = JSON.parse(JSON.stringify(k.state));
  const dup = applyKill(s, { killId: '__proto__', fieldId: 'act_i_field', atMs: 1000 }, queueRng([0, 0]));
  assert.equal(dup.status, 'duplicate');
  const c = openMysteryChest(s, { chestId: 'constructor', fieldId: 'act_i_field', atMs: 1000 }, queueRng([0]));
  assert.equal(c.status, 'applied');
  assert.equal({}.polluted, undefined);
  assert.equal(Object.prototype.emberGranted, undefined);
});

check('오염 입력 무예외 거부: 이벤트/상태 변조', () => {
  const s = createHelltideState({ ember: '20' });
  const badEvents = [
    null, undefined, 'x', [], {},
    { killId: 'k', fieldId: 'act_i_field' }, // atMs 누락 → 0 대체 금지
    { killId: 'k', fieldId: 'act_i_field', atMs: null },
    { killId: '', fieldId: 'act_i_field', atMs: 0 },
    { killId: 'k', fieldId: 'nowhere', atMs: 0 },
    { killId: 'k', fieldId: 'act_i_field', atMs: 0, extra: 1 },
    JSON.parse('{"killId":"k","fieldId":"act_i_field","atMs":0,"__proto__":{"x":1}}'),
  ];
  for (const ev of badEvents) {
    const r = applyKill(s, ev, queueRng([0, 0]));
    assert.equal(r.ok, false);
    assert.deepEqual(r.state, s);
  }
  for (const badState of [null, 'x', {}, { ...s, ember: '-5' }, { ...s, version: 2 }, { ...s, kills: [] }]) {
    assert.equal(applyDeath(badState, { deathId: 'd', fieldId: 'act_i_field', atMs: 0 }).ok, false);
  }
  assert.equal({}.x, undefined);
});

check('연속 시나리오: 드롭→궤짝→사망 잔액 정합 + JSON 왕복', () => {
  let s = createHelltideState({ ember: '7.5' });
  s = applyKill(s, { killId: 'k1', fieldId: 'act_i_field', atMs: 10 }, queueRng([0.1, 0.99])).state; // +3 → 10.5
  s = openMysteryChest(s, { chestId: 'c1', fieldId: 'act_i_field', atMs: 20 }, queueRng([0.95])).state; // -10, +101.75
  assert.equal(s.ember, '0.5');
  assert.equal(s.silver, '101.75');
  s = applyDeath(s, { deathId: 'd1', fieldId: 'act_i_field', atMs: 30 }).state; // -0.25
  assert.equal(s.ember, '0.25');
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
});

console.log(`\nPASS ${count} checks`);
