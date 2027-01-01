// test_arka_shield_v1.mjs — 아르카 실드 v1.0.0 QA (node --test)
// 반례 포함: 변조/적대적 입력/경계값/장기 틱/정확히-한-번/부분 전진 재개/롤백 금지.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const S = require('../arka-shield-v1.js');

const PLANETS = ['aurelion', 'selene', 'karkados', 'idra'];
function mk(planet = 'aurelion', extra = {}) {
  return S.createShield({ planet, seed: 7, ...extra });
}
function expectCode(fn, code) {
  assert.throws(fn, (e) => e && e.code === code, `expected ${code}`);
}
function bytes(sh) { return JSON.stringify(sh.serialize()); }

test('버전과 미검증 플래그', () => {
  assert.equal(S.VERSION, '1.0.0');
  assert.equal(S.VERIFIED, false);
  assert.equal(S.APPLIED, false);
  const sum = mk().summary();
  assert.equal(sum.verified, false);
  assert.equal(sum.applied, false);
});

test('행성별 용량/세그먼트 수와 합계 정확성', () => {
  const expect = { aurelion: [1400, 8], selene: [850, 4], karkados: [1100, 6], idra: [1250, 3] };
  for (const planet of PLANETS) {
    const sh = mk(planet);
    const st = sh.getState();
    assert.equal(st.totalCapacity, expect[planet][0], planet);
    assert.equal(st.segments.length, expect[planet][1], planet);
    const capSum = st.segments.reduce((s, seg) => s + seg.capacity, 0);
    assert.ok(Math.abs(capSum - st.totalCapacity) < 1e-9, `${planet} cap sum`);
    assert.equal(sh.summary().totalCharge, st.totalCapacity, `${planet} starts full`);
  }
});

test('아우렐리온 대칭: 섹터 지정과 무관하게 균등 차감', () => {
  const a = mk('aurelion'); const b = mk('aurelion');
  a.applyHit({ hitId: 'h', tick: 0, energy: 800, sector: 0 });
  b.applyHit({ hitId: 'h', tick: 0, energy: 800, sector: 5 });
  // 물리 상태는 동일 (원장 digest는 입력 섹터를 기록하므로 다를 수 있다)
  assert.deepEqual(a.getState().segments, b.getState().segments);
  const charges = a.getState().segments.map((s) => s.charge);
  assert.ok(charges.every((c) => c === charges[0]), 'all sectors equal');
});

test('셀레네 사선: 편향+버스트, 정면보다 덜 닳고 충전이 빠르다', () => {
  const tangent = mk('selene'); const headOn = mk('selene');
  const rt = tangent.applyHit({ hitId: 'h', tick: 0, energy: 400, incidence: 1 });
  const rh = headOn.applyHit({ hitId: 'h', tick: 0, energy: 400, incidence: 0 });
  assert.ok(rt.deflected > 0);
  assert.equal(rh.deflected, 0);
  assert.ok(tangent.summary().totalCharge > headOn.summary().totalCharge);
  // 고속충전: 같은 방전 후 셀레네가 아우렐리온보다 빨리 회복 (용량 대비 비율)
  const sel = mk('selene'); const aur = mk('aurelion');
  sel.discharge({ dischargeId: 'd', tick: 0, amount: 425 });
  aur.discharge({ dischargeId: 'd', tick: 0, amount: 700 });
  sel.advance({ steps: 10 }); aur.advance({ steps: 10 });
  assert.ok(sel.summary().chargeFraction > aur.summary().chargeFraction);
});

test('카르카도스 비대칭 모듈: 시드 결정성, 모듈 독립 붕괴', () => {
  const a = mk('karkados'); const b = mk('karkados');
  assert.equal(bytes(a), bytes(b), 'same seed same layout');
  const caps = a.getState().segments.map((s) => s.capacity);
  assert.ok(new Set(caps).size > 1, 'asymmetric capacities');
  const other = S.createShield({ planet: 'karkados', seed: 99 });
  assert.notEqual(JSON.stringify(other.getState().segments.map((s) => s.capacity)), JSON.stringify(caps));
  // 모듈 0만 과살상 → 모듈 0만 쿨다운, 나머지는 온라인 유지
  const r = a.applyHit({ hitId: 'big', tick: 0, energy: 5000, sector: 0 });
  assert.deepEqual(r.collapsed, ['module-0']);
  const segs = a.getState().segments;
  assert.equal(segs[0].state, 'cooldown');
  assert.ok(segs.slice(1).every((s) => s.state === 'online' && s.charge === s.capacity));
  assert.ok(r.penetrated > 0);
});

test('이드라 동심링 캐스케이드: 외→중→내 순차 흡수', () => {
  const sh = mk('idra');
  // 외링 625, 중링 375, 내링 250. 700 정면 피격 → 외링 소진+중링 75 차감, 내링 무손상
  const r = sh.applyHit({ hitId: 'h', tick: 0, energy: 700 });
  assert.equal(r.absorbed, 700);
  assert.equal(r.penetrated, 0);
  const [outer, mid, inner] = sh.getState().segments;
  assert.equal(outer.charge, 0);
  assert.equal(mid.charge, 300);
  assert.equal(inner.charge, 250);
  // 전 링 관통
  const sh2 = mk('idra');
  const r2 = sh2.applyHit({ hitId: 'h', tick: 0, energy: 2000 });
  assert.equal(r2.absorbed, 1250);
  assert.equal(r2.penetrated, 750);
});

test('피격 에너지 보존: absorbed+penetrated+deflected = energy', () => {
  for (const planet of PLANETS) {
    for (const [energy, incidence] of [[100, 0], [999, 0.5], [5000, 1], [1, 0.65]]) {
      const sh = mk(planet);
      const r = sh.applyHit({ hitId: 'h', tick: 0, energy, incidence, sector: 0 });
      const sum = r.absorbed + r.penetrated + r.deflected;
      assert.ok(Math.abs(sum - energy) < 1e-6, `${planet} ${energy} ${incidence}: ${sum}`);
    }
  }
});

test('충전/누설/방전 기본 전이', () => {
  const sh = mk('aurelion');
  sh.discharge({ dischargeId: 'd1', tick: 0, amount: 700 });
  assert.equal(sh.summary().totalCharge, 700);
  sh.advance({ steps: 10, powerInput: 1 });
  const charged = sh.summary().totalCharge;
  assert.ok(charged > 700 && charged < 1400, `recharged to ${charged}`);
  const sh2 = mk('aurelion');
  sh2.discharge({ dischargeId: 'd1', tick: 0, amount: 700 });
  sh2.advance({ steps: 10, powerInput: 0 }); // 전력 없음 → 누설만
  assert.ok(sh2.summary().totalCharge < 700, 'leak drains without power');
});

test('방전 부족 시 원자 거부 (부분 방전 없음)', () => {
  const sh = mk('selene');
  const before = bytes(sh);
  expectCode(() => sh.discharge({ dischargeId: 'd', tick: 0, amount: 851 }), 'INSUFFICIENT_CHARGE');
  assert.equal(bytes(sh), before);
  expectCode(() => sh.discharge({ dischargeId: 'd2', tick: 0, amount: 300, sector: 0 }), 'INSUFFICIENT_CHARGE');
  assert.equal(bytes(sh), before);
});

test('과부하 붕괴와 재가동 쿨다운 정확한 틱', () => {
  const sh = mk('karkados'); // cooldown 20
  sh.applyHit({ hitId: 'big', tick: 0, energy: 5000, sector: 1 });
  assert.equal(sh.getState().segments[1].state, 'cooldown');
  assert.equal(sh.getState().segments[1].cooldownUntil, 20);
  sh.advance({ steps: 19 });
  assert.equal(sh.getState().segments[1].state, 'cooldown', 'still down at tick 19');
  sh.advance({ steps: 1 });
  const seg = sh.getState().segments[1];
  assert.equal(seg.state, 'online', 'restarted at tick 20');
  assert.ok(Math.abs(seg.charge - seg.capacity * 0.3) < 1e-6, 'restart fraction');
});

test('과충전 열 누적 → 과부하 붕괴 가능', () => {
  // 충전율을 극단으로 올리고 가득 찬 상태에서 계속 전력 투입
  const sh = S.createShield({ planet: 'selene', seed: 1, chargeRate: 5000, leakRate: 0 });
  let collapsed = false;
  for (let i = 0; i < 50 && !collapsed; i++) {
    sh.advance({ steps: 1, powerInput: 1 });
    collapsed = sh.summary().onlineSegments < 4;
  }
  assert.ok(collapsed, 'overcharge eventually collapses');
});

test('정확히-한-번: 같은 피격 재호출 duplicate, 다른 내용 conflict', () => {
  const sh = mk();
  const r1 = sh.applyHit({ hitId: 'h1', tick: 0, energy: 100 });
  const after = bytes(sh);
  const r2 = sh.applyHit({ hitId: 'h1', tick: 0, energy: 100 });
  assert.equal(r2.duplicate, true);
  assert.equal(r2.absorbed, r1.absorbed);
  assert.equal(bytes(sh), after, 'duplicate has no side effect');
  expectCode(() => sh.applyHit({ hitId: 'h1', tick: 0, energy: 101 }), 'ID_CONFLICT');
  assert.equal(bytes(sh), after);
  // 방전도 동일
  sh.discharge({ dischargeId: 'd1', tick: 0, amount: 10 });
  assert.equal(sh.discharge({ dischargeId: 'd1', tick: 0, amount: 10 }).duplicate, true);
  expectCode(() => sh.discharge({ dischargeId: 'd1', tick: 0, amount: 11 }), 'ID_CONFLICT');
  // 피격 id를 방전에 재사용해도 conflict
  expectCode(() => sh.discharge({ dischargeId: 'h1', tick: 0, amount: 10 }), 'ID_CONFLICT');
});

test('틱 규칙: 회귀/미래 거부, 같은 틱 재전진 no-op 또는 명시 거부', () => {
  const sh = mk();
  expectCode(() => sh.applyHit({ hitId: 'f', tick: 1, energy: 10 }), 'FUTURE_TICK');
  sh.advance({ steps: 5, powerInput: 0.5 });
  expectCode(() => sh.applyHit({ hitId: 'p', tick: 4, energy: 10 }), 'TICK_REGRESSION');
  expectCode(() => sh.advance({ toTick: 3 }), 'TICK_REGRESSION');
  const before = bytes(sh);
  const noop = sh.advance({ toTick: 5, powerInput: 0.5 });
  assert.equal(noop.duplicate, true);
  assert.equal(noop.advancedTicks, 0);
  assert.equal(bytes(sh), before);
  expectCode(() => sh.advance({ toTick: 5, powerInput: 1 }), 'SAME_TICK_CONFLICT');
  assert.equal(bytes(sh), before);
});

test('작업 예산 부분 전진/재개 = 무중단 전진과 동일', () => {
  const whole = mk('idra');
  whole.discharge({ dischargeId: 'd', tick: 0, amount: 600 });
  whole.advance({ steps: 30, powerInput: 0.7 });

  const part = mk('idra');
  part.discharge({ dischargeId: 'd', tick: 0, amount: 600 });
  let r = part.advance({ steps: 30, powerInput: 0.7, budget: 7 }); // 세그먼트-스텝 예산
  assert.equal(r.done, false);
  assert.ok(part.summary().pendingAdvance);
  // 부분 전진 중 피격은 명시 거부, 상태 불변
  const mid = bytes(part);
  expectCode(() => part.applyHit({ hitId: 'x', tick: part.summary().tick, energy: 10 }), 'ADVANCE_PENDING');
  assert.equal(bytes(part), mid);
  // 다른 목표로 재개 시도 거부
  expectCode(() => part.advance({ toTick: 99 }), 'PENDING_CONFLICT');
  expectCode(() => part.advance({ steps: 1 }), 'PENDING_CONFLICT');
  let guard = 0;
  while (!r.done && guard++ < 1000) r = part.advance({ budget: 7 });
  assert.equal(r.done, true);
  assert.equal(part.summary().tick, 30);
  // 리비전은 호출 수만큼 다르지만 물리 상태(틱/세그먼트)는 동일해야 한다
  assert.deepEqual(part.getState().segments, whole.getState().segments);
  assert.equal(part.summary().totalCharge, whole.summary().totalCharge);
});

test('부분 전진 상태도 직렬화/복원 후 재개 가능', () => {
  const sh = mk('karkados');
  sh.advance({ steps: 10, powerInput: 1, budget: 4 });
  const restored = S.restoreShield(sh.serialize());
  let r = restored.advance({ budget: 1000 });
  assert.equal(r.done, true);
  assert.equal(restored.summary().tick, 10);
});

test('결정성: 같은 시드+같은 입력열 = 같은 지문', () => {
  function run() {
    const sh = mk('karkados');
    for (let t = 0; t < 20; t++) {
      sh.applyHit({ hitId: `h${t}`, tick: t, energy: 50 + t * 13, sector: t % 6, incidence: (t % 5) / 5 });
      sh.advance({ steps: 1, powerInput: 0.8 });
    }
    return sh.serialize().fingerprint;
  }
  assert.equal(run(), run());
});

test('직렬화 왕복과 복원 후 정확히-한-번 유지', () => {
  const sh = mk('idra');
  sh.applyHit({ hitId: 'h1', tick: 0, energy: 300 });
  sh.advance({ steps: 3 });
  const snap = sh.serialize();
  const restored = S.restoreShield(snap);
  assert.equal(bytes(restored), bytes(sh));
  assert.equal(restored.applyHit({ hitId: 'h1', tick: 0, energy: 300 }).duplicate, true);
});

test('복원 변조 탐지: 지문 불일치/파생값 불일치/범위 밖', () => {
  const sh = mk();
  sh.applyHit({ hitId: 'h1', tick: 0, energy: 100 });
  const snap = sh.serialize();
  const tamperedCharge = JSON.parse(JSON.stringify(snap));
  tamperedCharge.segments[0].charge += 1;
  expectCode(() => S.restoreShield(tamperedCharge), 'FINGERPRINT_MISMATCH');
  // 지문을 다시 계산해도 파생 레이아웃(용량)과 어긋나면 거부
  const forged = JSON.parse(JSON.stringify(snap));
  forged.segments[0].capacity += 100;
  delete forged.fingerprint;
  forged.fingerprint = S.fingerprintOf(forged);
  expectCode(() => S.restoreShield(forged), 'LAYOUT_MISMATCH');
  // 충전량이 용량을 넘는 위조도 거부
  const over = JSON.parse(JSON.stringify(snap));
  over.segments[0].charge = over.segments[0].capacity + 1;
  delete over.fingerprint;
  over.fingerprint = S.fingerprintOf(over);
  expectCode(() => S.restoreShield(over), 'OUT_OF_RANGE');
  // 원장 중복 id 위조 거부
  const dupLedger = JSON.parse(JSON.stringify(snap));
  dupLedger.ledger.push({ ...dupLedger.ledger[0] });
  delete dupLedger.fingerprint;
  dupLedger.fingerprint = S.fingerprintOf(dupLedger);
  expectCode(() => S.restoreShield(dupLedger), 'BAD_LEDGER');
});

test('롤백 금지/리비전 충돌/기대 리비전 검증/정체성 불일치', () => {
  const sh = mk();
  const snap0 = sh.serialize();
  sh.applyHit({ hitId: 'h1', tick: 0, energy: 100 });
  const snap1 = sh.serialize();
  expectCode(() => sh.restore(snap0), 'ROLLBACK_REJECTED');
  assert.equal(sh.restore(snap1).duplicate, true, 'same state restore is no-op');
  // 같은 리비전 다른 상태
  const other = mk();
  other.applyHit({ hitId: 'hX', tick: 0, energy: 50 });
  expectCode(() => sh.restore(other.serialize()), 'REVISION_CONFLICT');
  // 더 높은 리비전은 채택
  const ahead = mk();
  ahead.applyHit({ hitId: 'h1', tick: 0, energy: 100 });
  ahead.advance({ steps: 2 });
  const adopted = sh.restore(ahead.serialize(), { expectedRevision: ahead.summary().revision });
  assert.equal(adopted.duplicate, false);
  assert.equal(sh.summary().tick, 2);
  expectCode(() => sh.restore(ahead.serialize(), { expectedRevision: 999 }), 'EXPECTED_REVISION_MISMATCH');
  // 다른 행성 스냅샷 거부
  const selene = mk('selene');
  selene.advance({ steps: 5 });
  expectCode(() => sh.restore(selene.serialize()), 'IDENTITY_MISMATCH');
});

test('적대적 입력: getter/Proxy/__proto__/클래스 인스턴스 거부, 상태 불변', () => {
  const sh = mk();
  const before = bytes(sh);
  const withGetter = { hitId: 'g', tick: 0 };
  Object.defineProperty(withGetter, 'energy', { enumerable: true, get() { return 100; } });
  expectCode(() => sh.applyHit(withGetter), 'GETTER_REJECTED');
  expectCode(() => sh.applyHit(new Proxy({ hitId: 'p', tick: 0, energy: 100 }, {})), 'PROXY_REJECTED');
  const revoked = Proxy.revocable({ hitId: 'r', tick: 0, energy: 100 }, {});
  revoked.revoke();
  assert.throws(() => sh.applyHit(revoked.proxy), (e) => e.isArkaShieldError);
  const protoKey = JSON.parse('{"hitId":"k","tick":0,"energy":100,"__proto__":{"polluted":true}}');
  expectCode(() => sh.applyHit(protoKey), 'FORBIDDEN_KEY');
  assert.equal({}.polluted, undefined);
  class Evil { constructor() { this.hitId = 'e'; this.tick = 0; this.energy = 100; } }
  expectCode(() => sh.applyHit(new Evil()), 'NON_PLAIN');
  expectCode(() => sh.applyHit({ hitId: 'u', tick: 0, energy: 100, verified: true }), 'UNKNOWN_KEY');
  assert.equal(bytes(sh), before);
});

test('적대적 입력: 재진입(reentry) 거부', () => {
  const sh = mk();
  const before = bytes(sh);
  const trap = new Proxy({ hitId: 't', tick: 0, energy: 100 }, {
    ownKeys(target) {
      // 스냅샷 도중 모듈을 재호출하려는 시도
      assert.throws(() => sh.applyHit({ hitId: 'inner', tick: 0, energy: 1 }),
        (e) => e.code === 'REENTRANT');
      return Reflect.ownKeys(target);
    },
  });
  assert.throws(() => sh.applyHit(trap), (e) => e.isArkaShieldError);
  assert.equal(bytes(sh), before);
});

test('숫자 하드닝: NaN/Infinity/음수/0 에너지/범위 밖 거부', () => {
  const sh = mk();
  const before = bytes(sh);
  for (const energy of [NaN, Infinity, -Infinity, -1, 0, 1000001, '100', null]) {
    assert.throws(() => sh.applyHit({ hitId: 'n', tick: 0, energy }), (e) => e.isArkaShieldError, String(energy));
  }
  expectCode(() => sh.applyHit({ hitId: 'n', tick: 0.5, energy: 10 }), 'BAD_NUMBER');
  expectCode(() => sh.applyHit({ hitId: 'n', tick: 0, energy: 10, incidence: 1.01 }), 'OUT_OF_RANGE');
  expectCode(() => sh.applyHit({ hitId: 'n', tick: 0, energy: 10, sector: 8 }), 'OUT_OF_RANGE');
  expectCode(() => sh.applyHit({ hitId: 'bad id!', tick: 0, energy: 10 }), 'BAD_ID');
  expectCode(() => sh.advance({ steps: -1 }), 'OUT_OF_RANGE');
  expectCode(() => sh.advance({ steps: 1, powerInput: 2 }), 'OUT_OF_RANGE');
  expectCode(() => sh.advance({ steps: 1, budget: 0 }), 'OUT_OF_RANGE');
  expectCode(() => S.createShield({ planet: 'pluto' }), 'BAD_PLANET');
  expectCode(() => S.createShield({ planet: 'selene', seed: -1 }), 'OUT_OF_RANGE');
  expectCode(() => S.createShield({ planet: 'selene', baseCapacity: NaN }), 'NON_FINITE');
  assert.equal(bytes(sh), before);
});

test('경계값: 정확히 소진/정확히 용량/쿨다운 0', () => {
  const sh = mk('idra');
  const r = sh.applyHit({ hitId: 'exact', tick: 0, energy: 1250 });
  assert.equal(r.absorbed, 1250);
  assert.equal(r.penetrated, 0);
  assert.equal(sh.summary().totalCharge, 0);
  // 쿨다운 0이면 붕괴 즉시 재가동 비율로 복귀
  const instant = S.createShield({ planet: 'karkados', seed: 7, cooldownTicks: 0 });
  instant.applyHit({ hitId: 'big', tick: 0, energy: 5000, sector: 0 });
  const seg = instant.getState().segments[0];
  assert.equal(seg.state, 'online');
  assert.ok(Math.abs(seg.charge - seg.capacity * 0.3) < 1e-6);
});

test('장기 틱: 10000틱 전진 후에도 상태 유효/직렬화 가능', () => {
  const sh = mk('selene');
  sh.discharge({ dischargeId: 'd', tick: 0, amount: 800 });
  sh.advance({ steps: 10000, powerInput: 1 });
  assert.equal(sh.summary().tick, 10000);
  assert.equal(sh.summary().chargeFraction, 1);
  const restored = S.restoreShield(sh.serialize());
  assert.equal(bytes(restored), bytes(sh));
  // 장기 피격/충전 사이클
  const sh2 = mk('karkados');
  for (let t = 0; t < 500; t++) {
    sh2.applyHit({ hitId: `h${t}`, tick: t, energy: 120, sector: t % 6 });
    sh2.advance({ steps: 1 });
  }
  assert.equal(sh2.summary().tick, 500);
  assert.ok(sh2.summary().totalCharge >= 0);
  S.restoreShield(sh2.serialize());
});

test('원장 상한: 가득 차면 새 피격 명시 거부, 중복은 여전히 duplicate', () => {
  const sh = mk('aurelion');
  for (let i = 0; i < S.MAX_LEDGER; i++) {
    sh.applyHit({ hitId: `h${i}`, tick: 0, energy: 0.001 });
  }
  expectCode(() => sh.applyHit({ hitId: 'overflow', tick: 0, energy: 1 }), 'LEDGER_FULL');
  assert.equal(sh.applyHit({ hitId: 'h0', tick: 0, energy: 0.001 }).duplicate, true);
  S.restoreShield(sh.serialize()); // 상한 상태도 복원 가능
});

test('getState는 동결 사본: 외부 변조가 내부에 닿지 않음', () => {
  const sh = mk();
  const st = sh.getState();
  assert.ok(Object.isFrozen(st));
  assert.ok(Object.isFrozen(st.segments));
  assert.ok(Object.isFrozen(st.segments[0]));
  assert.throws(() => { st.segments[0].charge = 0; }, TypeError);
  assert.equal(sh.summary().totalCharge, 1400);
});

test('실패한 호출은 리비전을 올리지 않는다', () => {
  const sh = mk();
  const rev = sh.summary().revision;
  assert.throws(() => sh.applyHit({ hitId: 'x', tick: 0, energy: -5 }));
  assert.throws(() => sh.discharge({ dischargeId: 'x', tick: 0, amount: 99999 }));
  assert.throws(() => sh.advance({ toTick: -1 }));
  assert.equal(sh.summary().revision, rev);
});
