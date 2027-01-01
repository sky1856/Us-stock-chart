// test_arka_collision_v1.mjs — 아르카 충돌 모듈 v1.0.0 QA (node --test)
// 반례 포함: 변조, 적대적 입력, 경계값, 터널링, 다수 개체 성능 경계.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VERSION, VERIFIED, APPLIED, LIMITS,
  createCollisionWorld, disposeWorld, addEntity, removeEntity, setVelocity,
  step, serialize, restore, getState, circlesOverlap,
} from '../arka-collision-v1.js';

function makeWorld(config) {
  const r = createCollisionWorld(config);
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.world;
}
function add(world, e) {
  const r = addEntity(world, e);
  assert.equal(r.ok, true, JSON.stringify(r));
  return r;
}
function stateOf(world) {
  const r = getState(world);
  assert.equal(r.ok, true);
  return r;
}
function ent(world, id) {
  return stateOf(world).entities.find((e) => e.id === id);
}
function snapshotOf(world) {
  const r = serialize(world);
  assert.equal(r.ok, true);
  return r.snapshot;
}

// --- 기본 판정 -------------------------------------------------------------
test('version/flags: v1.0.0, verified=false, applied=false', () => {
  assert.equal(VERSION, '1.0.0');
  assert.equal(VERIFIED, false);
  assert.equal(APPLIED, false);
});

test('circle overlap: 겹침/접촉/분리 경계', () => {
  const a = { x: 0, y: 0, radius: 10 };
  assert.equal(circlesOverlap(a, { x: 15, y: 0, radius: 10 }).overlap, true);
  const touching = circlesOverlap(a, { x: 20, y: 0, radius: 10 });
  assert.equal(touching.overlap, false);
  assert.equal(touching.touching, true);
  assert.equal(circlesOverlap(a, { x: 21, y: 0, radius: 10 }).overlap, false);
  assert.equal(circlesOverlap(a, { x: 0, y: 0, radius: 10 }).penetration, 20);
});

test('sphere overlap: z축 거리 반영 (3D 구)', () => {
  const a = { x: 0, y: 0, z: 0, radius: 10 };
  assert.equal(circlesOverlap(a, { x: 0, y: 0, z: 15, radius: 10 }).overlap, true);
  assert.equal(circlesOverlap(a, { x: 0, y: 0, z: 25, radius: 10 }).overlap, false);
});

test('head-on collision: 이벤트 1건, 강도, 반발로 속도 반전(탄성)', () => {
  const w = makeWorld({ restitution: 1 });
  add(w, { id: 'a', x: -15, y: 0, vx: 10, radius: 10 });
  add(w, { id: 'b', x: 15, y: 0, vx: -10, radius: 10 });
  const r = step(w, { tick: 0, dt: 1 });
  assert.equal(r.ok, true);
  assert.equal(r.events.length, 1);
  const ev = r.events[0];
  assert.equal(ev.aId, 'a');
  assert.equal(ev.bId, 'b');
  assert.equal(ev.impactSpeed, 20);
  assert.equal(ev.intensity, 0.2);
  assert.ok(ent(w, 'a').vx < 0 && ent(w, 'b').vx > 0, '속도 반전');
  // 분리 후 침투 없음
  const d = Math.abs(ent(w, 'b').x - ent(w, 'a').x);
  assert.ok(d >= 20 - 1e-9, `separation ${d}`);
});

test('intensity: 상대속도에 단조 증가, 1로 상한', () => {
  const run = (speed) => {
    const w = makeWorld();
    add(w, { id: 'a', x: -5, y: 0, vx: speed, radius: 10 });
    add(w, { id: 'b', x: 5, y: 0, vx: -speed, radius: 10 });
    return step(w, { tick: 0, dt: 0.001 }).events[0].intensity;
  };
  assert.ok(run(5) < run(25));
  assert.equal(run(5000), 1);
});

test('separation: 질량비대로 위치 보정 (무거운 쪽이 덜 밀림)', () => {
  const w = makeWorld({ restitution: 0 });
  add(w, { id: 'light', x: 0, y: 0, radius: 10, mass: 1 });
  add(w, { id: 'heavy', x: 10, y: 0, radius: 10, mass: 9 });
  step(w, { tick: 0, dt: 0.01 });
  const lightMove = Math.abs(ent(w, 'light').x - 0);
  const heavyMove = Math.abs(ent(w, 'heavy').x - 10);
  assert.ok(lightMove > heavyMove * 5, `${lightMove} vs ${heavyMove}`);
  assert.ok(Math.abs(ent(w, 'heavy').x - ent(w, 'light').x - 20) < 1e-9);
});

test('static: 정적 개체는 밀리지 않고 동적 개체만 반발', () => {
  const w = makeWorld({ restitution: 1 });
  add(w, { id: 'wall', x: 0, y: 0, radius: 10, static: true });
  add(w, { id: 'ship', x: 25, y: 0, vx: -20, radius: 10 });
  const r = step(w, { tick: 0, dt: 0.5 });
  assert.equal(r.events.length, 1);
  assert.equal(ent(w, 'wall').x, 0);
  assert.ok(ent(w, 'ship').vx > 0);
  assert.ok(ent(w, 'ship').x >= 20 - 1e-9);
});

test('both static overlap: 이벤트만, 이동 없음, 예외 없음', () => {
  const w = makeWorld();
  add(w, { id: 'a', x: 0, y: 0, radius: 10, static: true });
  add(w, { id: 'b', x: 5, y: 0, radius: 10, static: true });
  const r = step(w, { tick: 0, dt: 0.1 });
  assert.equal(r.events.length, 1);
  assert.equal(ent(w, 'a').x, 0);
  assert.equal(ent(w, 'b').x, 5);
});

test('coincident centers: 결정적 법선, NaN 없음', () => {
  const w = makeWorld();
  add(w, { id: 'a', x: 0, y: 0, radius: 10 });
  add(w, { id: 'b', x: 0, y: 0, radius: 10 });
  const r = step(w, { tick: 0, dt: 0.1 });
  assert.equal(r.events.length, 1);
  assert.deepEqual({ ...r.events[0].normal }, { x: 1, y: 0, z: 0 });
  for (const e of stateOf(w).entities) assert.ok(Number.isFinite(e.x));
});

// --- 터널링 ----------------------------------------------------------------
test('tunneling: 고속 개체가 얇은 상대를 통과하지 못하고 swept 이벤트', () => {
  const w = makeWorld({ restitution: 0.5 });
  add(w, { id: 'bullet', x: -500, y: 0, vx: 10000, radius: 2 });
  add(w, { id: 'target', x: 0, y: 0, radius: 5, static: true });
  const r = step(w, { tick: 0, dt: 0.1 }); // 한 틱에 1000 이동, 끝 위치는 반대편
  assert.equal(r.events.length, 1);
  assert.equal(r.events[0].swept, true);
  assert.ok(r.events[0].toi > 0 && r.events[0].toi < 1);
  assert.ok(ent(w, 'bullet').x <= -7 + 1e-9, `bullet stopped at ${ent(w, 'bullet').x}`);
  assert.ok(ent(w, 'bullet').vx < 0, '반발');
});

test('tunneling miss: 경로가 빗나가면 이벤트 없음', () => {
  const w = makeWorld();
  add(w, { id: 'bullet', x: -500, y: 100, vx: 10000, radius: 2 });
  add(w, { id: 'target', x: 0, y: 0, radius: 5, static: true });
  const r = step(w, { tick: 0, dt: 0.1 });
  assert.equal(r.events.length, 0);
});

test('swept both moving: 서로 스쳐 지나가는 고속 쌍도 잡는다', () => {
  const w = makeWorld({ restitution: 0 });
  add(w, { id: 'a', x: -300, y: 0, vx: 6000, radius: 3 });
  add(w, { id: 'b', x: 300, y: 0, vx: -6000, radius: 3 });
  const r = step(w, { tick: 0, dt: 0.1 });
  assert.equal(r.events.length, 1);
  assert.equal(r.events[0].swept, true);
});

// --- 정확히-한-번 ----------------------------------------------------------
test('exactly-once: 접촉 지속 중 재발행 없음, 분리 후 재접촉 시 재발행', () => {
  const w = makeWorld({ restitution: 0 });
  add(w, { id: 'a', x: 0, y: 0, radius: 10 });
  add(w, { id: 'b', x: 15, y: 0, radius: 10 });
  assert.equal(step(w, { tick: 0, dt: 0.1 }).events.length, 1);
  // 계속 겹친 상태로 틱 진행 (분리 보정 후 접촉 유지, 속도 0)
  assert.equal(step(w, { tick: 1, dt: 0.1 }).events.length, 0);
  assert.equal(step(w, { tick: 2, dt: 0.1 }).events.length, 0);
  // 분리
  setVelocity(w, 'b', { vx: 100 });
  step(w, { tick: 3, dt: 0.1 });
  setVelocity(w, 'b', { vx: -100 });
  const r = step(w, { tick: 4, dt: 0.1 });
  assert.equal(r.events.length, 1, '재접촉 재발행');
});

test('pair dedupe: 여러 셀에 걸친 큰 개체도 쌍 이벤트는 1건', () => {
  const w = makeWorld({ cellSize: 8 });
  add(w, { id: 'big', x: 0, y: 0, radius: 100 });
  add(w, { id: 'small', x: 50, y: 0, radius: 10 });
  const r = step(w, { tick: 0, dt: 0.1 });
  assert.equal(r.events.length, 1);
  assert.equal(r.stats.candidates, 1);
});

test('removeEntity: 활성 쌍 정리, 이후 틱 정상', () => {
  const w = makeWorld();
  add(w, { id: 'a', x: 0, y: 0, radius: 10 });
  add(w, { id: 'b', x: 10, y: 0, radius: 10 });
  step(w, { tick: 0, dt: 0.1 });
  assert.equal(removeEntity(w, 'b').ok, true);
  assert.deepEqual(stateOf(w).activePairs, []);
  assert.equal(step(w, { tick: 1, dt: 0.1 }).events.length, 0);
  assert.equal(removeEntity(w, 'b').ok, false);
});

// --- 결정성 / 틱 ------------------------------------------------------------
test('determinism: 같은 입력 두 월드는 같은 지문', () => {
  const build = () => {
    const w = makeWorld({ restitution: 0.7 });
    for (let i = 0; i < 20; i++) {
      add(w, { id: `e${i}`, x: i * 13 - 100, y: (i % 5) * 17 - 30, vx: i - 10, vy: 5 - i, radius: 8 });
    }
    for (let t = 0; t < 10; t++) step(w, { tick: t, dt: 0.05 });
    return snapshotOf(w).fingerprint;
  };
  assert.equal(build(), build());
});

test('tick replay: 같은 틱+같은 dt는 no-op, 이벤트 재발행 없음, 상태 불변', () => {
  const w = makeWorld();
  add(w, { id: 'a', x: 0, y: 0, vx: 10, radius: 10 });
  add(w, { id: 'b', x: 15, y: 0, radius: 10 });
  step(w, { tick: 5, dt: 0.1 });
  const before = snapshotOf(w).fingerprint;
  const r = step(w, { tick: 5, dt: 0.1 });
  assert.equal(r.ok, true);
  assert.equal(r.replayed, true);
  assert.equal(r.events.length, 0);
  assert.equal(snapshotOf(w).fingerprint, before);
});

test('tick conflict/regression: 다른 dt 같은 틱 거부, 역행 거부, 상태 불변', () => {
  const w = makeWorld();
  add(w, { id: 'a', x: 0, y: 0, radius: 10 });
  step(w, { tick: 5, dt: 0.1 });
  const before = snapshotOf(w).fingerprint;
  assert.equal(step(w, { tick: 5, dt: 0.2 }).error.code, 'TICK_CONFLICT');
  assert.equal(step(w, { tick: 4, dt: 0.1 }).error.code, 'TICK_REGRESSION');
  assert.equal(snapshotOf(w).fingerprint, before);
});

test('tick/dt 경계: 음수 틱, 비정수 틱, 0/음수/초과 dt, NaN 거부', () => {
  const w = makeWorld();
  add(w, { id: 'a', x: 0, y: 0, radius: 10 });
  for (const bad of [
    { tick: -1, dt: 0.1 }, { tick: 1.5, dt: 0.1 }, { tick: 2 ** 53, dt: 0.1 },
    { tick: 0, dt: 0 }, { tick: 0, dt: -0.1 }, { tick: 0, dt: 1.1 },
    { tick: 0, dt: NaN }, { tick: 0, dt: Infinity }, { tick: 0 },
  ]) {
    assert.equal(step(w, bad).ok, false, JSON.stringify(bad));
  }
  assert.equal(step(w, { tick: 0, dt: 1 }).ok, true, 'dt 상한 경계 허용');
});

// --- 적대적 입력 ------------------------------------------------------------
test('hostile: NaN/Infinity/음수 반경/0 반경/문자열 숫자 거부, 상태 불변', () => {
  const w = makeWorld();
  add(w, { id: 'ok', x: 0, y: 0, radius: 10 });
  const before = snapshotOf(w).fingerprint;
  for (const bad of [
    { id: 'x1', x: NaN, y: 0, radius: 1 },
    { id: 'x2', x: 0, y: Infinity, radius: 1 },
    { id: 'x3', x: 0, y: 0, radius: -1 },
    { id: 'x4', x: 0, y: 0, radius: 0 },
    { id: 'x5', x: '0', y: 0, radius: 1 },
    { id: 'x6', x: 0, y: 0, radius: 1, mass: 0 },
    { id: 'x7', x: 0, y: 0, radius: 1, vx: 1e9 },
    { id: 'x8', x: 1e9, y: 0, radius: 1 },
    { id: 'x9', x: 0, y: 0 },
    { id: 'xa', y: 0, radius: 1 },
  ]) {
    assert.equal(addEntity(w, bad).ok, false, JSON.stringify(bad));
  }
  assert.equal(snapshotOf(w).fingerprint, before);
});

test('hostile: getter는 호출되지 않고 거부', () => {
  const w = makeWorld();
  let called = false;
  const evil = { id: 'evil', y: 0, radius: 1 };
  Object.defineProperty(evil, 'x', { enumerable: true, get() { called = true; return 0; } });
  const r = addEntity(w, evil);
  assert.equal(r.ok, false);
  assert.equal(r.error.code, 'ACCESSOR_REJECTED');
  assert.equal(called, false);
});

test('hostile: __proto__/constructor 키, 알 수 없는 필드, 심볼 키 거부', () => {
  const w = makeWorld();
  const proto = JSON.parse('{"id":"p","x":0,"y":0,"radius":1,"__proto__":{"polluted":true}}');
  assert.equal(addEntity(w, proto).ok, false);
  assert.equal({}.polluted, undefined);
  assert.equal(addEntity(w, { id: 'c', x: 0, y: 0, radius: 1, constructor: 1 }).ok, false);
  assert.equal(addEntity(w, { id: 'u', x: 0, y: 0, radius: 1, hp: 100 }).error.code, 'UNKNOWN_FIELD');
  const sym = { id: 's', x: 0, y: 0, radius: 1, [Symbol('k')]: 1 };
  assert.equal(addEntity(w, sym).ok, false);
  assert.equal(addEntity(w, [1, 2, 3]).ok, false);
  assert.equal(addEntity(w, null).ok, false);
  class Foo { constructor() { this.id = 'f'; this.x = 0; this.y = 0; this.radius = 1; } }
  assert.equal(addEntity(w, new Foo()).ok, false, '클래스 인스턴스 거부');
});

test('hostile: 던지는 Proxy / revoked Proxy는 typed rejection', () => {
  const w = makeWorld();
  const throwing = new Proxy({}, { getPrototypeOf() { throw new Error('trap'); } });
  assert.equal(addEntity(w, throwing).ok, false);
  const { proxy, revoke } = Proxy.revocable({ id: 'r', x: 0, y: 0, radius: 1 }, {});
  revoke();
  assert.equal(addEntity(w, proxy).ok, false);
});

test('hostile: Proxy 트랩 재진입 mutator 거부, 바깥 호출은 안전하게 종료', () => {
  const w = makeWorld();
  add(w, { id: 'seed', x: 100, y: 100, radius: 1 });
  let nestedResult = null;
  const target = { id: 're', x: 0, y: 0, radius: 1 };
  const proxy = new Proxy(target, {
    ownKeys(t) {
      nestedResult = addEntity(w, { id: 'nested', x: 0, y: 0, radius: 1 });
      return Reflect.ownKeys(t);
    },
  });
  const r = addEntity(w, proxy);
  assert.equal(nestedResult.ok, false);
  assert.equal(nestedResult.error.code, 'REENTRANT');
  assert.equal(stateOf(w).entities.some((e) => e.id === 'nested'), false);
  assert.equal(r.ok, true, '무해한 스냅샷은 평문으로 복사되어 허용');
});

test('hostile: 스냅샷 중 dispose 끼어들면 커밋 중단', () => {
  const w = makeWorld();
  const target = { id: 'd', x: 0, y: 0, radius: 1 };
  const proxy = new Proxy(target, {
    ownKeys(t) { disposeWorld(w); return Reflect.ownKeys(t); },
  });
  const r = addEntity(w, proxy);
  assert.equal(r.ok, false);
  assert.equal(addEntity(w, { id: 'after', x: 0, y: 0, radius: 1 }).error.code, 'DISPOSED');
});

test('id 계약: 중복/예약어/공백/과길이 거부', () => {
  const w = makeWorld();
  add(w, { id: 'a', x: 0, y: 0, radius: 1 });
  assert.equal(addEntity(w, { id: 'a', x: 5, y: 0, radius: 1 }).error.code, 'DUPLICATE_ID');
  for (const id of ['__proto__', 'constructor', 'has space', '', 'x'.repeat(65), '-lead']) {
    assert.equal(addEntity(w, { id, x: 0, y: 0, radius: 1 }).ok, false, id);
  }
});

test('static velocity 거부, setVelocity 정적 거부', () => {
  const w = makeWorld();
  assert.equal(
    addEntity(w, { id: 's', x: 0, y: 0, vx: 1, radius: 1, static: true }).error.code,
    'STATIC_VELOCITY',
  );
  add(w, { id: 's', x: 0, y: 0, radius: 1, static: true });
  assert.equal(setVelocity(w, 's', { vx: 1 }).ok, false);
  assert.equal(setVelocity(w, 'ghost', { vx: 1 }).error.code, 'UNKNOWN_ID');
});

test('forged world 거부', () => {
  assert.equal(addEntity({}, { id: 'a', x: 0, y: 0, radius: 1 }).error.code, 'FORGED_WORLD');
  assert.equal(step(null, { tick: 0, dt: 0.1 }).ok, false);
  assert.equal(serialize({}).ok, false);
});

test('config 경계: cellSize/maxEntities/restitution 검증', () => {
  for (const bad of [
    { cellSize: 0 }, { cellSize: NaN }, { maxEntities: 0 },
    { maxEntities: LIMITS.maxEntitiesCap + 1 }, { maxEntities: 1.5 },
    { restitution: -0.1 }, { restitution: 1.1 }, { unknown: 1 },
  ]) {
    assert.equal(createCollisionWorld(bad).ok, false, JSON.stringify(bad));
  }
  assert.equal(createCollisionWorld({ maxEntities: LIMITS.maxEntitiesCap }).ok, true);
  assert.equal(createCollisionWorld().ok, true);
});

test('entity cap: 상한-1, 상한, 상한 초과 거부 + 상태 불변', () => {
  const w = makeWorld({ maxEntities: 3 });
  add(w, { id: 'a', x: 0, y: 0, radius: 1 });
  add(w, { id: 'b', x: 10, y: 0, radius: 1 });
  add(w, { id: 'c', x: 20, y: 0, radius: 1 });
  const before = snapshotOf(w).fingerprint;
  assert.equal(addEntity(w, { id: 'd', x: 30, y: 0, radius: 1 }).error.code, 'ENTITY_CAP');
  assert.equal(snapshotOf(w).fingerprint, before);
  removeEntity(w, 'c');
  assert.equal(addEntity(w, { id: 'd', x: 30, y: 0, radius: 1 }).ok, true);
});

// --- 저장/복원 --------------------------------------------------------------
test('restore roundtrip: 새 월드에 복원하면 지문 동일, 틱 이어짐', () => {
  const w = makeWorld({ restitution: 0.3 });
  add(w, { id: 'a', x: 0, y: 0, vx: 5, radius: 10 });
  add(w, { id: 'b', x: 15, y: 0, radius: 10 });
  step(w, { tick: 0, dt: 0.1 });
  const snap = snapshotOf(w);
  const w2 = makeWorld();
  // 새 월드는 revision 0, 스냅샷 revision이 더 크므로 복원 가능
  const r = restore(w2, JSON.parse(JSON.stringify(snap)), { expectedRevision: snap.revision });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(snapshotOf(w2).fingerprint, snap.fingerprint);
  assert.equal(step(w2, { tick: 0, dt: 0.1 }).replayed, true, '복원 후에도 같은 틱 no-op');
  assert.equal(step(w2, { tick: 1, dt: 0.1 }).ok, true);
});

test('restore exactly-once: 활성 쌍이 복원되어 이벤트 재발행 없음', () => {
  const w = makeWorld({ restitution: 0 });
  add(w, { id: 'a', x: 0, y: 0, radius: 10 });
  add(w, { id: 'b', x: 15, y: 0, radius: 10 });
  assert.equal(step(w, { tick: 0, dt: 0.1 }).events.length, 1);
  const snap = snapshotOf(w);
  const w2 = makeWorld();
  restore(w2, snap, { expectedRevision: snap.revision });
  assert.equal(step(w2, { tick: 1, dt: 0.1 }).events.length, 0);
});

test('restore 변조: 엔티티 값 변조 시 지문 불일치 거부, 상태 byte-identical', () => {
  const w = makeWorld();
  add(w, { id: 'a', x: 0, y: 0, radius: 10 });
  step(w, { tick: 0, dt: 0.1 });
  const snap = snapshotOf(w);
  const tampered = JSON.parse(JSON.stringify(snap));
  tampered.entities[0].x = 999;
  const w2 = makeWorld();
  const before = snapshotOf(w2).fingerprint;
  const r = restore(w2, tampered, { expectedRevision: snap.revision });
  assert.equal(r.ok, false);
  assert.equal(r.error.code, 'FINGERPRINT_MISMATCH');
  assert.equal(snapshotOf(w2).fingerprint, before);
});

test('restore 롤백 금지: 옛 스냅샷으로 되돌리기 거부', () => {
  const w = makeWorld();
  add(w, { id: 'a', x: 0, y: 0, radius: 10 });
  const old = snapshotOf(w);
  step(w, { tick: 0, dt: 0.1 });
  const r = restore(w, old, { expectedRevision: old.revision });
  assert.equal(r.ok, false);
  assert.equal(r.error.code, 'ROLLBACK_REJECTED');
});

test('restore 라인리지: 같은 리비전 다른 지문 거부, 같은 지문은 no-op', () => {
  const w = makeWorld();
  add(w, { id: 'a', x: 0, y: 0, radius: 10 });
  const snap = snapshotOf(w);
  assert.equal(restore(w, snap, { expectedRevision: snap.revision }).noop, true);
  const other = makeWorld();
  add(other, { id: 'b', x: 50, y: 0, radius: 10 }); // 같은 revision, 다른 상태
  const otherSnap = snapshotOf(other);
  assert.equal(otherSnap.revision, snap.revision);
  const r = restore(w, otherSnap, { expectedRevision: otherSnap.revision });
  assert.equal(r.ok, false);
  assert.equal(r.error.code, 'LINEAGE_CONFLICT');
});

test('restore 계약: expectedRevision 필수/일치, 버전, 중복 id, 잘못된 쌍 거부', () => {
  const w = makeWorld();
  add(w, { id: 'a', x: 0, y: 0, radius: 10 });
  const snap = snapshotOf(w);
  const w2 = makeWorld();
  assert.equal(restore(w2, snap, {}).ok, false);
  assert.equal(restore(w2, snap, { expectedRevision: snap.revision + 1 }).error.code, 'REVISION_MISMATCH');
  const badVersion = { ...snap, version: '0.0.1' };
  assert.equal(restore(w2, badVersion, { expectedRevision: snap.revision }).error.code, 'VERSION_MISMATCH');
  const dup = JSON.parse(JSON.stringify(snap));
  dup.entities.push({ ...dup.entities[0] });
  assert.equal(restore(w2, dup, { expectedRevision: snap.revision }).ok, false);
  const badPair = JSON.parse(JSON.stringify(snap));
  badPair.activePairs = ['a|ghost'];
  assert.equal(restore(w2, badPair, { expectedRevision: snap.revision }).error.code, 'BAD_PAIR');
  const getterSnap = { ...snap };
  Object.defineProperty(getterSnap, 'entities', { enumerable: true, get() { return []; } });
  assert.equal(restore(w2, getterSnap, { expectedRevision: snap.revision }).ok, false);
});

test('serialize 스냅샷은 복사본: 변형해도 월드 불변', () => {
  const w = makeWorld();
  add(w, { id: 'a', x: 0, y: 0, radius: 10 });
  const snap = snapshotOf(w);
  snap.entities[0].x = 12345;
  snap.config.cellSize = 1;
  assert.equal(ent(w, 'a').x, 0);
});

// --- 광역 단계 정확성/성능 ---------------------------------------------------
test('broad phase: 그리드 후보가 brute-force 충돌 쌍을 모두 포함 (결정적 난수)', () => {
  let seed = 123456789;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const w = makeWorld({ cellSize: 32, restitution: 0 });
  const ents = [];
  for (let i = 0; i < 200; i++) {
    const e = {
      id: `e${i}`, x: rand() * 800 - 400, y: rand() * 800 - 400,
      vx: rand() * 40 - 20, vy: rand() * 40 - 20, radius: 4 + rand() * 12,
    };
    ents.push(e);
    add(w, e);
  }
  const dt = 0.1;
  // brute-force: 적분 후 겹치는 쌍 집합
  const moved = ents.map((e) => ({ ...e, x: e.x + e.vx * dt, y: e.y + e.vy * dt }));
  const expected = new Set();
  for (let i = 0; i < moved.length; i++) {
    for (let j = i + 1; j < moved.length; j++) {
      const d = Math.hypot(moved[j].x - moved[i].x, moved[j].y - moved[i].y);
      if (d < moved[i].radius + moved[j].radius - 1e-9) {
        expected.add([moved[i].id, moved[j].id].sort().join('|'));
      }
    }
  }
  const r = step(w, { tick: 0, dt });
  const got = new Set(r.events.map((e) => `${e.aId}|${e.bId}`));
  for (const key of expected) assert.ok(got.has(key), `missing pair ${key}`);
});

test('performance boundary: 1024개체 그리드 스텝, 후보 쌍이 n^2보다 훨씬 적음', () => {
  const w = makeWorld({ cellSize: 64 });
  let n = 0;
  for (let gx = 0; gx < 32; gx++) {
    for (let gy = 0; gy < 32; gy++) {
      add(w, { id: `e${n++}`, x: gx * 50, y: gy * 50, vx: 5, vy: -3, radius: 10 });
    }
  }
  const start = performance.now();
  const r = step(w, { tick: 0, dt: 0.016 });
  const elapsed = performance.now() - start;
  assert.equal(r.ok, true);
  assert.ok(r.stats.candidates < (1024 * 1023) / 20, `candidates ${r.stats.candidates}`);
  assert.ok(elapsed < 2000, `elapsed ${elapsed}ms`);
});

test('dense cluster: 한 셀에 몰린 200개체도 정확히-한-번 쌍 이벤트', () => {
  const w = makeWorld({ cellSize: 1000, restitution: 0 });
  for (let i = 0; i < 200; i++) {
    add(w, { id: `e${String(i).padStart(3, '0')}`, x: i % 10, y: Math.floor(i / 10) % 10, radius: 5 });
  }
  const r = step(w, { tick: 0, dt: 0.01 });
  const keys = r.events.map((e) => `${e.aId}|${e.bId}`);
  assert.equal(new Set(keys).size, keys.length, '쌍 중복 없음');
  assert.ok(keys.length > 0);
});

test('dispose: 이후 모든 mutator 거부', () => {
  const w = makeWorld();
  add(w, { id: 'a', x: 0, y: 0, radius: 1 });
  assert.equal(disposeWorld(w).ok, true);
  assert.equal(addEntity(w, { id: 'b', x: 0, y: 0, radius: 1 }).error.code, 'DISPOSED');
  assert.equal(step(w, { tick: 0, dt: 0.1 }).error.code, 'DISPOSED');
  assert.equal(serialize(w).ok, false);
});

test('huge entity: 셀 폭주 방지 버킷에서도 충돌 탐지', () => {
  const w = makeWorld({ cellSize: 4 });
  add(w, { id: 'planet', x: 0, y: 0, radius: 5000, static: true });
  add(w, { id: 'ship', x: 4990, y: 0, radius: 20 });
  add(w, { id: 'far', x: 20000, y: 0, radius: 20 });
  const r = step(w, { tick: 0, dt: 0.1 });
  assert.equal(r.events.length, 1);
  assert.equal(r.events[0].bId, 'ship');
});

test('touching and separating: 접촉 상태로 멀어지면 이벤트 없음', () => {
  const w = makeWorld();
  add(w, { id: 'a', x: 0, y: 0, vx: -10, radius: 10 });
  add(w, { id: 'b', x: 20, y: 0, vx: 10, radius: 10 });
  assert.equal(step(w, { tick: 0, dt: 0.1 }).events.length, 0);
});

test('circlesOverlap hostile: getter 입력 거부, 호출 없음', () => {
  let called = false;
  const evil = { y: 0, radius: 1 };
  Object.defineProperty(evil, 'x', { enumerable: true, get() { called = true; return 0; } });
  assert.equal(circlesOverlap(evil, { x: 0, y: 0, radius: 1 }).ok, false);
  assert.equal(called, false);
  assert.equal(circlesOverlap(null, { x: 0, y: 0, radius: 1 }).ok, false);
});
