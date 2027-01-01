// 아르카 폭발 v1.0.0 QA — node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createArkaExplosion, EXPLOSION_KINDS, VERSION, VERIFIED, APPLIED } from '../arka-explosion-v1.js';

const base = (extra = {}) => createArkaExplosion({
  seed: 42,
  bodies: [
    { id: 'a', faction: 'neutral', x: 0, y: 0, hull: 1000 },
    { id: 'b', faction: 'neutral', x: 50, y: 0, hull: 1000 },
    { id: 'c', faction: 'neutral', x: 100, y: 0, hull: 1000 },
    { id: 'd', faction: 'neutral', x: 200, y: 0, hull: 1000 },
  ],
  ...extra,
});
const hull = (sim, id) => sim.state().bodies.find(b => b.id === id).hull;
const boom = (sim, over = {}) => sim.detonate({ seq: 's1', tick: 0, faction: 'neutral', x: 0, y: 0, power: 100, radius: 100, ...over });

test('version/flags', () => {
  assert.equal(VERSION, '1.0.0'); assert.equal(VERIFIED, false); assert.equal(APPLIED, false);
  assert.equal(EXPLOSION_KINDS.idra.lethal, false);
});

test('falloff: center full, mid quadratic, edge/outside zero', () => {
  const sim = base(); const r = boom(sim);
  assert.equal(hull(sim, 'a'), 900);            // dist0: 100
  assert.equal(hull(sim, 'b'), 1000 - 25);      // dist50/100: (0.5)^2*100=25
  assert.equal(hull(sim, 'c'), 1000);           // dist=radius: 0
  assert.equal(hull(sim, 'd'), 1000);
  assert.equal(r.events[0].hits.length, 2);
});

test('exactly-once: same seq+payload replay is no-op, different payload conflicts', () => {
  const sim = base(); boom(sim);
  const again = boom(sim);
  assert.equal(again.duplicate, true); assert.equal(again.events.length, 0);
  assert.equal(hull(sim, 'a'), 900);
  assert.throws(() => boom(sim, { power: 101 }), /seq conflict/);
  assert.equal(hull(sim, 'a'), 900);
});

test('tick rules: detonate only at current tick, advance monotonic, same-tick no-op', () => {
  const sim = base();
  assert.throws(() => boom(sim, { tick: 1 }), /tick mismatch/);
  assert.equal(sim.advance({ toTick: 0 }).duplicate, true);
  sim.advance({ toTick: 5 });
  assert.throws(() => sim.advance({ toTick: 4 }), /regression/);
  assert.throws(() => sim.advance({ toTick: 5 + 10001 }), /span/);
  boom(sim, { tick: 5 });
  assert.equal(hull(sim, 'a'), 900);
});

test('occlusion: blocker halves/blocks, selene pierces', () => {
  const def = {
    seed: 1,
    bodies: [{ id: 't', faction: 'neutral', x: 100, y: 0, hull: 10000 }],
    blockers: [{ id: 'wall', x: 50, y: 0, radius: 10, opacityMilli: 500 }],
  };
  const sim = createArkaExplosion(def);
  sim.detonate({ seq: 'o1', tick: 0, faction: 'neutral', x: 0, y: 0, power: 400, radius: 200 });
  // dist100/200 falloff 250milli -> 100, occlusion 500milli -> 50
  assert.equal(hull(sim, 't'), 10000 - 50);
  const sim2 = createArkaExplosion(def);
  sim2.detonate({ seq: 'o2', tick: 0, faction: 'selene', x: 0, y: 0, power: 400, radius: 200, dirX: 1, dirY: 0, width: 5 });
  assert.equal(hull(sim2, 't'), 10000 - 100); // 차폐 무시
});

test('directional cone excludes bodies outside, center always hit', () => {
  const sim = createArkaExplosion({
    seed: 1,
    bodies: [
      { id: 'east', faction: 'neutral', x: 50, y: 0, hull: 1000 },
      { id: 'west', faction: 'neutral', x: -50, y: 0, hull: 1000 },
      { id: 'core', faction: 'neutral', x: 0, y: 0, hull: 1000 },
    ],
  });
  sim.detonate({ seq: 'cone', tick: 0, faction: 'neutral', x: 0, y: 0, power: 100, radius: 100, dirX: 1, dirY: 0, coneCosMilli: 0 });
  assert.ok(hull(sim, 'east') < 1000);
  assert.equal(hull(sim, 'west'), 1000);
  assert.equal(hull(sim, 'core'), 900);
});

test('selene ray: requires direction, behind/perpendicular missed', () => {
  const sim = createArkaExplosion({
    seed: 1,
    bodies: [
      { id: 'front', faction: 'selene', x: 50, y: 0, hull: 1000 },
      { id: 'back', faction: 'selene', x: -50, y: 0, hull: 1000 },
      { id: 'side', faction: 'selene', x: 50, y: 40, hull: 1000 },
    ],
  });
  assert.throws(() => sim.detonate({ seq: 'x', tick: 0, faction: 'selene', power: 100, radius: 100 }), /direction/);
  sim.detonate({ seq: 'ray', tick: 0, faction: 'selene', x: 0, y: 0, power: 100, radius: 100, dirX: 1, dirY: 0, width: 10 });
  assert.equal(hull(sim, 'front'), 975);
  assert.equal(hull(sim, 'back'), 1000);
  assert.equal(hull(sim, 'side'), 1000);
});

test('aurelion annulus peak + radiation ticks then expires', () => {
  const sim = createArkaExplosion({
    seed: 1,
    bodies: [
      { id: 'core', faction: 'aurelion', x: 0, y: 0, hull: 100000 },
      { id: 'ring', faction: 'aurelion', x: 50, y: 0, hull: 100000 },
    ],
  });
  sim.detonate({ seq: 'sun', tick: 0, faction: 'aurelion', x: 0, y: 0, power: 1000, radius: 100 });
  assert.equal(hull(sim, 'core'), 100000 - 400);   // 안쪽 400milli
  assert.equal(hull(sim, 'ring'), 100000 - 1000);  // 고리 정점 1000milli
  assert.equal(sim.state().zones.length, 1);
  const before = hull(sim, 'ring');
  sim.advance({ toTick: 30 });
  assert.ok(hull(sim, 'ring') < before);           // 잔류 방사 누적
  assert.equal(sim.state().zones.length, 0);       // 만료
  const after = hull(sim, 'ring');
  sim.advance({ toTick: 60 });
  assert.equal(hull(sim, 'ring'), after);          // 만료 후 추가 피해 없음
});

test('idra record wave: zero damage, concentric rings, no chain', () => {
  const sim = createArkaExplosion({
    seed: 1,
    bodies: [
      { id: 'near', faction: 'idra', x: 10, y: 0, hull: 10, volatile: { power: 999, radius: 500 } },
      { id: 'far', faction: 'idra', x: 90, y: 0, hull: 10 },
    ],
  });
  const r = sim.detonate({ seq: 'rec', tick: 0, faction: 'idra', x: 0, y: 0, power: 100000, radius: 100 });
  assert.equal(hull(sim, 'near'), 10); assert.equal(hull(sim, 'far'), 10);
  const hits = r.events[0].hits;
  assert.equal(hits.find(h => h.bodyId === 'near').ring, 0);
  assert.equal(hits.find(h => h.bodyId === 'far').ring, 3);
  assert.equal(r.events.length, 1); // 연쇄 없음
  assert.equal(sim.state().bodies.find(b => b.id === 'near').recorded, 1);
});

test('chain explosion with causeSeq trace, volatile once only', () => {
  const sim = createArkaExplosion({
    seed: 1,
    bodies: [
      { id: 'keg', faction: 'neutral', x: 0, y: 0, hull: 10, volatile: { power: 100, radius: 100 } },
      { id: 'next', faction: 'neutral', x: 50, y: 0, hull: 1000 },
    ],
  });
  const r = sim.detonate({ seq: 'root', tick: 0, faction: 'neutral', x: 0, y: 0, power: 100, radius: 10 });
  assert.equal(r.events.length, 2);
  assert.equal(r.events[1].causeSeq, 'root');
  assert.equal(r.events[1].rootSeq, 'root');
  assert.equal(r.events[1].depth, 1);
  assert.equal(hull(sim, 'next'), 975);
  // 두 번째 폭발에서도 keg는 재기폭하지 않는다
  const r2 = sim.detonate({ seq: 'again', tick: 0, faction: 'neutral', x: 0, y: 0, power: 100, radius: 10 });
  assert.equal(r2.events.length, 1);
});

test('karkados furnace: heavy damage triggers volatile, chain amplified', () => {
  const mk = faction => {
    const sim = createArkaExplosion({
      seed: 1,
      bodies: [
        { id: 'furnace', faction: 'karkados', x: 0, y: 0, hull: 100, volatile: { power: 80, radius: 100 } },
        { id: 'victim', faction: 'neutral', x: 0, y: 0, hull: 100000 },
      ],
    });
    return sim.detonate({ seq: 'k', tick: 0, faction, x: 0, y: 0, power: 60, radius: 10 });
  };
  const neutral = mk('neutral'); // 60 피해, 파괴 아님 -> 연쇄 없음
  assert.equal(neutral.events.length, 1);
  const kark = mk('karkados');   // 60% 손상 >= 500milli -> 기폭, 위력 80*1.25=100
  assert.equal(kark.events.length, 2);
  assert.equal(kark.events[1].power, 100);
});

test('chain depth cap truncates explicitly, never loops forever', () => {
  // 일렬로 늘어선 휘발성 개체 40개: 깊이 상한 8에서 절단 기록
  const bodies = Array.from({ length: 40 }, (_, i) => ({
    id: 'k' + i, faction: 'neutral', x: i * 10, y: 0, hull: 1,
    volatile: { power: 100, radius: 15 },
  }));
  const sim = createArkaExplosion({ seed: 1, bodies });
  const r = sim.detonate({ seq: 'line', tick: 0, faction: 'neutral', x: 0, y: 0, power: 100, radius: 5 });
  assert.ok(r.truncated >= 1);
  assert.ok(r.events.some(e => e.type === 'chain-truncated'));
  assert.ok(r.events.filter(e => e.type === 'explosion').length <= 10);
});

test('deterministic seed: same seed+seq identical debris, different seed differs', () => {
  const a = boom(base()); const b = boom(base());
  assert.deepEqual(a.sparkAnglesMilli, b.sparkAnglesMilli);
  const other = createArkaExplosion({ seed: 43, bodies: [{ id: 'a', faction: 'neutral', x: 0, y: 0, hull: 1000 }] });
  const c = other.detonate({ seq: 's1', tick: 0, faction: 'neutral', power: 100, radius: 100 });
  assert.notDeepEqual(c.sparkAnglesMilli, a.sparkAnglesMilli);
});

test('hostile input rejected: getter, __proto__, class, NaN, Infinity, negative, unknown key', () => {
  const sim = base();
  const evil = { seq: 'e', tick: 0, power: 10, radius: 10 };
  Object.defineProperty(evil, 'x', { enumerable: true, get() { throw new Error('pwned'); } });
  assert.throws(() => sim.detonate(evil), /hostile/);
  assert.throws(() => sim.detonate(JSON.parse('{"seq":"e","tick":0,"power":10,"radius":10,"__proto__":{}}')), /forbidden/);
  class Foo { constructor() { Object.assign(this, { seq: 'e', tick: 0, power: 10, radius: 10 }); } }
  assert.throws(() => sim.detonate(new Foo()), /non-plain/);
  assert.throws(() => boom(sim, { seq: 'n', power: NaN }), /non-finite/);
  assert.throws(() => boom(sim, { seq: 'n', power: Infinity }), /non-finite/);
  assert.throws(() => boom(sim, { seq: 'n', power: -1 }), /power/);
  assert.throws(() => boom(sim, { seq: 'n', radius: 0 }), /radius/);
  assert.throws(() => boom(sim, { seq: 'n', bogus: 1 }), /unknown key/);
  assert.throws(() => boom(sim, { seq: 'n', faction: 'bogus' }), /faction/);
  assert.throws(() => boom(sim, { seq: 'n', power: 1.5 }), /power/);
  const revoked = Proxy.revocable({}, {}); revoked.revoke();
  assert.throws(() => sim.detonate(revoked.proxy), /hostile|non-plain/);
  // 거부된 호출은 상태를 바꾸지 않는다
  assert.equal(sim.state().revision, 0);
  assert.equal(hull(sim, 'a'), 1000);
});

test('definition validation: duplicate body, bad faction, caps', () => {
  assert.throws(() => createArkaExplosion({ bodies: [
    { id: 'a', faction: 'neutral' }, { id: 'a', faction: 'neutral' }] }), /duplicate/);
  assert.throws(() => createArkaExplosion({ bodies: [{ id: 'a', faction: 'x' }] }), /faction/);
  assert.throws(() => createArkaExplosion({ bodies: [] }), /bodies/);
  assert.throws(() => createArkaExplosion({ seed: -1, bodies: [{ id: 'a', faction: 'neutral' }] }), /seed/);
});

test('serialize/restore roundtrip preserves exactly-once ledger', () => {
  const sim = base(); boom(sim); sim.advance({ toTick: 3 });
  const snap = sim.serialize();
  const fresh = base();
  assert.throws(() => fresh.restore(snap), /expectedRevision/);
  fresh.restore(snap, { expectedRevision: snap.revision });
  assert.equal(hull(fresh, 'a'), 900);
  assert.equal(fresh.state().tick, 3);
  // 원장 digest는 원래 tick 0 payload 기준이라 tick이 다르면 충돌로 거부된다 (이중 적용 방지)
  assert.throws(() => fresh.detonate({ seq: 's1', tick: 3, faction: 'neutral', x: 0, y: 0, power: 100, radius: 100 }), /seq conflict/);
  assert.equal(hull(fresh, 'a'), 900);
});

test('restore: tampered fingerprint, rollback, same-revision divergence rejected atomically', () => {
  const sim = base(); boom(sim);
  const snap = JSON.parse(JSON.stringify(sim.serialize()));
  const tampered = { ...snap, bodies: snap.bodies.map(b => ({ ...b, hull: 1 })) };
  const fresh = base();
  assert.throws(() => fresh.restore(tampered, { expectedRevision: snap.revision }), /fingerprint/);
  assert.equal(hull(fresh, 'a'), 1000); // 원자성: 부분 적용 없음
  fresh.restore(snap, { expectedRevision: snap.revision });
  sim.advance({ toTick: 2 });
  const older = snap;
  assert.throws(() => sim.restore(older, { expectedRevision: older.revision }), /rollback|same revision/);
  // 동일 스냅샷 재복원은 no-op
  assert.equal(fresh.restore(snap, { expectedRevision: snap.revision }).duplicate, true);
});

test('restore: definition mismatch rejected', () => {
  const sim = base(); boom(sim);
  const snap = sim.serialize();
  const other = createArkaExplosion({ seed: 99, bodies: [{ id: 'a', faction: 'neutral', hull: 5 }] });
  assert.throws(() => other.restore(snap, { expectedRevision: snap.revision }), /definition/);
});

test('long tick advance with radiation stays bounded and correct', () => {
  const sim = createArkaExplosion({
    seed: 1, bodies: [{ id: 'a', faction: 'aurelion', x: 0, y: 0, hull: 1000000 }],
  });
  sim.detonate({ seq: 'sun', tick: 0, faction: 'aurelion', power: 1000, radius: 100 });
  sim.advance({ toTick: 10000 });
  assert.equal(sim.state().tick, 10000);
  assert.equal(sim.state().zones.length, 0);
});

test('dispose blocks further mutation', () => {
  const sim = base(); sim.dispose();
  assert.throws(() => boom(sim), /disposed/);
  assert.throws(() => sim.state(), /disposed/);
});

test('boundary: max power/radius accepted, over-cap rejected', () => {
  const sim = base();
  boom(sim, { seq: 'max', power: 100000, radius: 20000 });
  assert.equal(sim.state().bodies.find(b => b.id === 'a').destroyed, true);
  assert.throws(() => boom(base(), { power: 100001 }), /power/);
  assert.throws(() => boom(base(), { radius: 20001 }), /radius/);
});

test('reentry via proxy trap during snapshot is rejected, state unchanged', () => {
  const sim = base();
  const evil = new Proxy({ seq: 'r', tick: 0, power: 10, radius: 10 }, {
    ownKeys(target) { sim.detonate({ seq: 'inner', tick: 0, power: 999, radius: 100 }); return Reflect.ownKeys(target); },
  });
  assert.throws(() => sim.detonate(evil), /hostile|reentrant/);
  assert.equal(hull(sim, 'a'), 1000);
  assert.equal(sim.state().revision, 0);
});

test('chain queue cap truncates explicitly at fan-out', () => {
  const bodies = Array.from({ length: 300 }, (_, i) => ({
    id: 'v' + i, faction: 'neutral', x: 0, y: 0, hull: 1,
    volatile: { power: 1, radius: 1 },
  }));
  const sim = createArkaExplosion({ seed: 1, bodies });
  const r = sim.detonate({ seq: 'fan', tick: 0, faction: 'neutral', x: 0, y: 0, power: 100, radius: 10 });
  assert.ok(r.truncated > 0);
  assert.ok(r.events.filter(e => e.type === 'explosion').length <= 257);
});
