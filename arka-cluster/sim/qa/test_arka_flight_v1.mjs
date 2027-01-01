// 아르카 비행 v1.0.0 QA — node --test arka-cluster/sim/qa/test_arka_flight_v1.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createArkaFlight, interceptPoint, PLANETS, VERSION, VERIFIED, APPLIED }
  from '../arka-flight-v1.js';

const base = () => ({ tickRate: 30, craft: [
  { id: 'lead', planet: 'aurelion', position: { x: 0, y: 0, z: 0 },
    order: { mode: 'velocity', desiredVelocity: { x: 0, y: 0, z: 120 } } },
  { id: 'wing-s', planet: 'selene', position: { x: 60, y: 10, z: -80 },
    leaderId: 'lead', slot: { x: 20, y: 0, z: -20 } },
  { id: 'wing-k', planet: 'karkados', position: { x: -60, y: -5, z: -80 },
    leaderId: 'lead', slot: { x: -20, y: 0, z: -20 } },
  { id: 'wing-i', planet: 'idra', position: { x: 0, y: 30, z: -120 },
    leaderId: 'lead', slot: { x: 0, y: 15, z: -40 } },
]});
const solo = (planet, order, extra = {}) => createArkaFlight({ tickRate: 30, craft: [
  { id: 'a', planet, position: { x: 0, y: 0, z: 0 }, order, ...extra }] });
const speed = (c) => Math.hypot(c.velocity.x, c.velocity.y, c.velocity.z);

test('버전/미검증 플래그', () => {
  assert.equal(VERSION, '1.0.0'); assert.equal(VERIFIED, false); assert.equal(APPLIED, false);
});

test('가속 한계: 한 틱 속도 변화 <= accel*dt, 최고속도 초과 없음', () => {
  const f = solo('aurelion', { mode: 'velocity', desiredVelocity: { x: 0, y: 0, z: 999 } });
  f.advanceTicks(1);
  assert.ok(speed(f.getCraft('a')) <= PLANETS.aurelion.accel / 30 + 1e-9);
  f.advanceTicks(3000);
  assert.ok(speed(f.getCraft('a')) <= PLANETS.aurelion.maxSpeed + 1e-9);
  assert.ok(Math.abs(speed(f.getCraft('a')) - PLANETS.aurelion.maxSpeed) < 1e-6);
});

test('선회율 한계: 기수 각변화 <= turnRate*dt', () => {
  const f = solo('karkados', { mode: 'heading',
    desiredHeading: { yaw: Math.PI, pitch: 0 }, desiredSpeed: 50 });
  const h0 = f.getCraft('a').heading;
  f.advanceTicks(1);
  const h1 = f.getCraft('a').heading;
  const ang = Math.acos(Math.min(1, h0.x * h1.x + h0.y * h1.y + h0.z * h1.z));
  assert.ok(ang <= PLANETS.karkados.turnRate / 30 + 1e-9, String(ang));
  assert.ok(ang > 0);
});

test('정반대 선회도 결정적·유한', () => {
  const mk = () => solo('selene', { mode: 'heading',
    desiredHeading: { yaw: Math.PI, pitch: 0 }, desiredSpeed: 100 });
  const a = mk(), b = mk();
  a.advanceTicks(200); b.advanceTicks(200);
  assert.deepEqual(a.exportState(), b.exportState());
  assert.ok(a.getCraft('a').heading.z < -0.99);
});

test('편대 슬롯 수렴: 오차 감소 후 슬롯 근처 유지', () => {
  const f = createArkaFlight(base());
  const err = () => { const s = f.getState();
    const lead = s.craft.find((c) => c.id === 'lead');
    const w = s.craft.find((c) => c.id === 'wing-s');
    return Math.hypot(w.position.x - (lead.position.x + 20),
                      w.position.z - (lead.position.z - 20)); };
  const e0 = err();
  f.advanceTicks(900);
  assert.ok(err() < e0 * 0.2, `${e0} -> ${err()}`);
  assert.ok(err() < 5);
});

test('행성 특성: 셀레네 최고속도 > 아우렐리온 > 카르카도스 > 이드라', () => {
  assert.ok(PLANETS.selene.maxSpeed > PLANETS.aurelion.maxSpeed);
  assert.ok(PLANETS.aurelion.maxSpeed > PLANETS.karkados.maxSpeed);
  assert.ok(PLANETS.karkados.maxSpeed > PLANETS.idra.maxSpeed);
  assert.ok(PLANETS.selene.turnRate > PLANETS.karkados.turnRate);
  assert.ok(PLANETS.karkados.mass > PLANETS.aurelion.mass);
  assert.ok(PLANETS.aurelion.slotStiffness > PLANETS.selene.slotStiffness);
  assert.ok(PLANETS.idra.hoverAmp > 0 && PLANETS.aurelion.hoverAmp === 0);
  assert.ok(PLANETS.karkados.lateralBias > 0 && PLANETS.selene.lateralBias === 0);
});

test('카르카도스 비대칭 편향: 직진 명령에도 횡 드리프트, 아우렐리온은 없음', () => {
  const k = solo('karkados', { mode: 'velocity', desiredVelocity: { x: 0, y: 0, z: 90 } });
  const a = solo('aurelion', { mode: 'velocity', desiredVelocity: { x: 0, y: 0, z: 90 } });
  k.advanceTicks(300); a.advanceTicks(300);
  assert.ok(Math.abs(k.getCraft('a').position.x) > 0.01);
  assert.equal(a.getCraft('a').position.x, 0);
});

test('이드라 부유: 편대에서 수직 진동(결정적)', () => {
  const f = createArkaFlight({ tickRate: 30, craft: [
    { id: 'lead', planet: 'aurelion', position: { x: 0, y: 0, z: 0 } },
    { id: 'i', planet: 'idra', position: { x: 0, y: 15, z: -50 },
      leaderId: 'lead', slot: { x: 0, y: 15, z: -50 } }] });
  const ys = [];
  for (let n = 0; n < 40; n++) { f.advanceTicks(30); ys.push(f.getCraft('i').position.y); }
  assert.ok(Math.max(...ys) - Math.min(...ys) > 0.5, ys.join(','));
  assert.ok(ys.every((y) => Number.isFinite(y) && Math.abs(y - 15) < 10));
});

test('결정성: 같은 정의·명령 = 같은 지문', () => {
  const a = createArkaFlight(base()), b = createArkaFlight(base());
  a.advanceTicks(500); b.advanceTicks(500);
  assert.equal(a.exportState().fingerprint, b.exportState().fingerprint);
});

test('분할 전진 = 일괄 전진 (명령 스케줄 포함)', () => {
  const cmds = [
    { tick: 100, craftId: 'lead', order: { mode: 'heading',
      desiredHeading: { yaw: 0.7, pitch: 0.1 }, desiredSpeed: 100 } },
    { tick: 250, craftId: 'wing-s', order: { mode: 'velocity',
      desiredVelocity: { x: 50, y: 0, z: 100 } } }];
  const whole = createArkaFlight(base());
  whole.advanceTicks(400, { commands: cmds });
  const split = createArkaFlight(base());
  split.advanceTicks(100);
  split.advanceTicks(150, { commands: [cmds[0]] });
  split.advanceTicks(150, { commands: [cmds[1]] });
  // revision은 호출 수만큼 다르므로 상태 본문(틱/기체)으로 비교
  assert.equal(split.getTick(), whole.getTick());
  assert.deepEqual(split.getState().craft, whole.getState().craft);
});

test('작업 예산 부분 전진/재개 = 일괄 전진, 잔여 명령 보존', () => {
  const cmds = [{ tick: 90, craftId: 'lead', order: { mode: 'hold' } }];
  const whole = createArkaFlight(base());
  whole.advanceTicks(120, { commands: cmds });
  const part = createArkaFlight(base());
  const r1 = part.advanceTicks(120, { budget: 4 * 50, commands: cmds });
  assert.equal(r1.advancedTicks, 50); assert.equal(r1.remainingTicks, 70);
  assert.equal(r1.done, false); assert.equal(part.hasPending(), true);
  assert.throws(() => part.advanceTicks(1), /pending/);
  assert.throws(() => part.setOrder('lead', { mode: 'hold' }), /pending/);
  const r2 = part.resumeAdvance({ budget: 4 * 30 });
  assert.equal(r2.advancedTicks, 30); assert.equal(r2.done, false);
  const r3 = part.resumeAdvance();
  assert.equal(r3.done, true); assert.equal(part.hasPending(), false);
  assert.deepEqual(part.getState().craft, whole.getState().craft);
  assert.throws(() => part.resumeAdvance(), /no pending/);
});

test('예산 0: 전진 없이 pending만 남고 재개 가능', () => {
  const f = createArkaFlight(base());
  const r = f.advanceTicks(10, { budget: 0 });
  assert.equal(r.advancedTicks, 0); assert.equal(f.getTick(), 0);
  assert.equal(f.hasPending(), true);
  assert.equal(f.resumeAdvance().done, true);
  assert.equal(f.getTick(), 10);
});

test('advanceTo 같은 틱 재호출 no-op, 과거 롤백 거부', () => {
  const f = createArkaFlight(base());
  f.advanceTo(100);
  const rev = f.getRevision();
  const r = f.advanceTo(100);
  assert.equal(r.noop, true); assert.equal(f.getRevision(), rev);
  assert.throws(() => f.advanceTo(99), /rollback/);
  assert.equal(f.advanceTicks(0).noop, true);
});

test('setOrder 동일 명령 no-op, 변경 시 revision 증가', () => {
  const f = createArkaFlight(base());
  assert.equal(f.setOrder('lead', { mode: 'velocity',
    desiredVelocity: { x: 0, y: 0, z: 120 } }).noop, true);
  const r = f.setOrder('lead', { mode: 'hold' });
  assert.equal(r.changed, true);
  assert.throws(() => f.setOrder('nope', { mode: 'hold' }), /unknown craft/);
});

test('저장/복원: 전진 상태 복원 후 계속 전진 = 무중단', () => {
  const a = createArkaFlight(base());
  a.advanceTicks(200);
  const saved = a.exportState();
  const b = createArkaFlight(base());
  assert.equal(b.restoreState(JSON.parse(JSON.stringify(saved))).restored, true);
  a.advanceTicks(200); b.advanceTicks(200);
  assert.deepEqual(b.getState().craft, a.getState().craft);
  // 동일 상태 재복원 no-op
  assert.equal(b.restoreState(b.exportState()).noop, true);
});

test('복원 변조 거부 + 원자성(실패 시 상태 무변경)', () => {
  const a = createArkaFlight(base());
  a.advanceTicks(50);
  const saved = JSON.parse(JSON.stringify(a.exportState()));
  saved.craft[0].position.x += 1; // 지문 불일치
  const before = a.exportState().fingerprint;
  assert.throws(() => a.restoreState(saved), /tampered/);
  assert.equal(a.exportState().fingerprint, before);
});

test('복원 롤백/포크/정의 불일치 거부', () => {
  const a = createArkaFlight(base());
  const s0 = a.exportState();
  a.advanceTicks(10);
  assert.throws(() => a.restoreState(JSON.parse(JSON.stringify(s0))), /rollback/);
  const other = createArkaFlight({ tickRate: 30, craft: [
    { id: 'lead', planet: 'selene', position: { x: 0, y: 0, z: 0 } }] });
  assert.throws(() => a.restoreState(other.exportState()), /fingerprint/);
});

test('pending 포함 저장/복원 후 재개 동등성', () => {
  const whole = createArkaFlight(base());
  whole.advanceTicks(80);
  const part = createArkaFlight(base());
  part.advanceTicks(80, { budget: 4 * 30 });
  const saved = JSON.parse(JSON.stringify(part.exportState()));
  const restored = createArkaFlight(base());
  restored.restoreState(saved);
  assert.equal(restored.hasPending(), true);
  restored.resumeAdvance();
  assert.deepEqual(restored.getState().craft, whole.getState().craft);
});

test('적대적 입력: getter/Proxy/__proto__/NaN/Infinity/클래스 거부', () => {
  const getter = {}; Object.defineProperty(getter, 'tickRate',
    { enumerable: true, get() { throw new Error('boom'); } });
  assert.throws(() => createArkaFlight(getter), /ArkaFlight/);
  const proxy = new Proxy(base(), { getOwnPropertyDescriptor() { throw new Error('x'); } });
  assert.throws(() => createArkaFlight(proxy), /ArkaFlight/);
  const proto = JSON.parse('{"tickRate":30,"craft":[],"__proto__":{"polluted":1}}');
  assert.throws(() => createArkaFlight(proto), /forbidden key/);
  assert.equal({}.polluted, undefined);
  const nan = base(); nan.craft[0].position.x = NaN;
  assert.throws(() => createArkaFlight(nan), /non-finite/);
  const inf = base(); inf.craft[0].position.x = Infinity;
  assert.throws(() => createArkaFlight(inf), /non-finite/);
  class Evil {}
  assert.throws(() => createArkaFlight(new Evil()), /ArkaFlight/);
  const f = createArkaFlight(base());
  assert.throws(() => f.advanceTicks(NaN), /ArkaFlight/);
  assert.throws(() => f.setOrder('lead', { mode: 'velocity',
    desiredVelocity: { x: Infinity, y: 0, z: 0 } }), /ArkaFlight/);
});

test('원본 변조 격리: 정의 객체 사후 수정이 닿지 않음', () => {
  const def = base();
  const f = createArkaFlight(def);
  def.craft[0].position.x = 99999;
  def.craft[0].order.desiredVelocity.z = -999;
  f.advanceTicks(30);
  assert.equal(f.getCraft('lead').position.x, 0);
  assert.ok(f.getCraft('lead').position.z > 0);
});

test('정의 검증: 중복 id/순환 리더/미지 행성/초과 초기속도/미지 키', () => {
  const dup = base(); dup.craft.push({ ...dup.craft[0] });
  assert.throws(() => createArkaFlight(dup), /duplicate/);
  assert.throws(() => createArkaFlight({ craft: [
    { id: 'a', planet: 'selene', position: { x: 0, y: 0, z: 0 }, leaderId: 'b' },
    { id: 'b', planet: 'selene', position: { x: 0, y: 0, z: 0 }, leaderId: 'a' }] }),
    /cycle/);
  assert.throws(() => solo('mars', { mode: 'hold' }), /planet/);
  assert.throws(() => createArkaFlight({ craft: [
    { id: 'a', planet: 'idra', position: { x: 0, y: 0, z: 0 },
      velocity: { x: 0, y: 0, z: 200 } }] }), /maxSpeed/);
  const extra = base(); extra.hack = 1;
  assert.throws(() => createArkaFlight(extra), /unknown key/);
  assert.throws(() => createArkaFlight({ tickRate: 24, craft: base().craft }), /tickRate/);
});

test('명령 검증: 구간 밖 틱/중복/미지 기체 거부, 실패 시 무변경', () => {
  const f = createArkaFlight(base());
  const before = f.exportState().fingerprint;
  assert.throws(() => f.advanceTicks(10, { commands: [
    { tick: 10, craftId: 'lead', order: { mode: 'hold' } }] }), /outside/);
  assert.throws(() => f.advanceTicks(10, { commands: [
    { tick: 1, craftId: 'lead', order: { mode: 'hold' } },
    { tick: 1, craftId: 'lead', order: { mode: 'hold' } }] }), /duplicate/);
  assert.throws(() => f.advanceTicks(10, { commands: [
    { tick: 1, craftId: 'ghost', order: { mode: 'hold' } }] }), /unknown craft/);
  assert.equal(f.exportState().fingerprint, before);
  assert.equal(f.getTick(), 0);
});

test('경계값: 세계 경계에서 고정·유한, 장기 틱 안정', () => {
  const f = solo('selene', { mode: 'velocity', desiredVelocity: { x: 0, y: 0, z: 162 } },
    { position: { x: 0, y: 0, z: 999900 } });
  f.advanceTicks(10000);
  const c = f.getCraft('a');
  assert.ok(c.position.z <= 1000000 && Number.isFinite(c.position.z));
  assert.equal(c.velocity.z, 0);
  const g = createArkaFlight(base());
  g.advanceTicks(100000); // 장기 틱
  for (const craft of g.getState().craft) {
    assert.ok(Number.isFinite(craft.position.x + craft.position.y + craft.position.z));
    assert.ok(speed(craft) <= PLANETS[craft.planet].maxSpeed + 1e-9);
  }
});

test('요격 리드: 셀레네가 아우렐리온보다 앞 지점', () => {
  const arg = (planet) => ({ planet, from: { x: 0, y: 0, z: 0 },
    targetPosition: { x: 0, y: 0, z: 1000 }, targetVelocity: { x: 0, y: 0, z: 50 } });
  const s = interceptPoint(arg('selene')), a = interceptPoint(arg('aurelion'));
  assert.ok(s.timeOfFlight < a.timeOfFlight);
  assert.ok(s.point.z > 1000 && a.point.z > 1000);
  assert.throws(() => interceptPoint({ ...arg('selene'), planet: 'x' }), /planet/);
});

test('출력 동결: getState/exportState 변조 불가', () => {
  const f = createArkaFlight(base());
  const s = f.getState();
  assert.ok(Object.isFrozen(s) && Object.isFrozen(s.craft[0].position));
  assert.throws(() => { s.craft[0].position.x = 5; }, TypeError);
});

test('지문 재계산 위조도 의미 검증에서 거부', () => {
  // FNV 지문은 인증이 아니므로, 지문을 다시 계산한 위조본도
  // 속도/기수/슬롯/pending 의미 검증에서 막혀야 한다.
  const hash = (s) => { let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16).padStart(8, '0'); };
  const canon = (v) => (v === null || typeof v !== 'object')
    ? JSON.stringify(v === 0 ? 0 : v)
    : Array.isArray(v) ? '[' + v.map(canon).join(',') + ']'
    : '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  const f = createArkaFlight(base());
  f.advanceTicks(10);
  const saved = JSON.parse(JSON.stringify(f.exportState()));
  const forge = (fn) => { const s = structuredClone(saved); fn(s);
    const { fingerprint: _f, ...body } = s;
    return { ...body, fingerprint: hash(canon(body)) }; };
  const before = f.exportState().fingerprint;
  assert.throws(() => f.restoreState(forge((s) => {
    s.craft[0].velocity = { x: 0, y: 0, z: 999 }; s.revision = 99; })), /maxSpeed/);
  assert.throws(() => f.restoreState(forge((s) => {
    s.craft[0].position.x = 123; })), /forked/);
  assert.throws(() => f.restoreState(forge((s) => {
    s.pending = { remainingTicks: 10, commands: [
      { tick: 1, craftId: 'lead', order: { mode: 'hold' } }] };
    s.revision = 99; })), /outside/);
  assert.equal(f.exportState().fingerprint, before);
});
