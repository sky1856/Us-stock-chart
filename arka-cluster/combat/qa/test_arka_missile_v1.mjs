import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMissileSystem, PRESETS, VERSION, VERIFIED, APPLIED } from '../arka-missile-v1.js';

const def = (extra = {}) => ({
  seed: 42,
  launchers: [{ id: 'fighter-1', preset: 'selene', pos: { x: 0, y: 0, z: 0 }, ammo: 10 }],
  ...extra,
});
const target = (x = 100000, extra = {}) =>
  ({ targets: [{ id: 'enemy-1', pos: { x, y: 0, z: 0 }, ...extra }] });
function run(sys, ticks, input) {
  const evs = [];
  for (let i = 0; i < ticks; i++) evs.push(...sys.step(input).events);
  return evs;
}

test('version/flags', () => {
  assert.equal(VERSION, '1.0.0'); assert.equal(VERIFIED, false); assert.equal(APPLIED, false);
});
test('presets differ structurally, not only color', () => {
  const speeds = new Set(Object.values(PRESETS).map(p => p.speed));
  const salvos = new Set(Object.values(PRESETS).map(p => p.salvo));
  assert.ok(speeds.size >= 3 && salvos.size >= 3);
});
test('launch consumes ammo once, replay is no-op, variant conflicts', () => {
  const s = createMissileSystem(def());
  const req = { requestId: 'r1', launcherId: 'fighter-1', targetId: 'enemy-1', targetPos: { x: 100000, y: 0 } };
  const a = s.launch(req);
  assert.equal(a.missileIds.length, 1);
  assert.equal(s.state().launchers[0].ammo, 9);
  const b = s.launch(req);
  assert.equal(b.replay, true); assert.deepEqual(b.missileIds, a.missileIds);
  assert.equal(s.state().launchers[0].ammo, 9);
  assert.throws(() => s.launch({ ...req, count: 2 }), /conflict/);
});
test('salvo cap, reload, ammo enforced atomically', () => {
  const s = createMissileSystem(def());
  assert.throws(() => s.launch({ requestId: 'x', launcherId: 'fighter-1', targetId: 'e', targetPos: { x: 1, y: 0 }, count: 3 }), /salvo/);
  s.launch({ requestId: 'r1', launcherId: 'fighter-1', targetId: 'enemy-1', targetPos: { x: 100000, y: 0 }, count: 2 });
  assert.throws(() => s.launch({ requestId: 'r2', launcherId: 'fighter-1', targetId: 'enemy-1', targetPos: { x: 1, y: 0 } }), /reloading/);
  assert.equal(s.state().launchers[0].ammo, 8);
});
test('guidance reaches stationary target and detonates hit exactly once', () => {
  const s = createMissileSystem(def());
  s.launch({ requestId: 'r1', launcherId: 'fighter-1', targetId: 'enemy-1', targetPos: { x: 100000, y: 0 } });
  const evs = run(s, 300, target());
  assert.equal(evs.filter(e => e.type === 'detonated-hit').length, 1);
  assert.equal(evs.find(e => e.type === 'detonated-hit').applied, false);
  assert.equal(s.state().active, 0);
  const more = run(s, 50, target());
  assert.equal(more.filter(e => e.type.startsWith('detonated')).length, 0);
});
test('arming delay: no detonation before armed even at point blank', () => {
  const s = createMissileSystem({ seed: 1, launchers: [{ id: 'l', pos: { x: 0, y: 0 }, ammo: 1, speed: 100, armingTicks: 50, fuseRadius: 100000, lifetimeTicks: 500 }] });
  s.launch({ requestId: 'r', launcherId: 'l', targetId: 'enemy-1', targetPos: { x: 1000, y: 0 } });
  const evs = run(s, 49, target(1000));
  assert.equal(evs.filter(e => e.type.startsWith('detonated')).length, 0);
  const evs2 = run(s, 10, target(1000));
  assert.ok(evs2.some(e => e.type === 'armed'));
});
test('moving target is intercepted by prediction', () => {
  const s = createMissileSystem(def());
  s.launch({ requestId: 'r1', launcherId: 'fighter-1', targetId: 'enemy-1', targetPos: { x: 150000, y: 0 } });
  let hit = false;
  for (let i = 0; i < 400 && !hit; i++) {
    const x = 150000 - i * 200;
    hit = s.step({ targets: [{ id: 'enemy-1', pos: { x, y: i * 100, z: 0 }, vel: { x: -200, y: 100, z: 0 } }] })
      .events.some(e => e.type === 'detonated-hit');
  }
  assert.ok(hit);
});
test('lifetime expiry when target unreachable', () => {
  const s = createMissileSystem({ seed: 1, launchers: [{ id: 'l', pos: { x: 0, y: 0 }, ammo: 1, speed: 10, lifetimeTicks: 30, armingTicks: 0 }] });
  s.launch({ requestId: 'r', launcherId: 'l', targetId: 'enemy-1', targetPos: { x: 1000000, y: 0 } });
  const evs = run(s, 40, target(1000000));
  assert.equal(evs.filter(e => e.type === 'expired').length, 1);
});
test('ECM decoy: strong ECM vs weak resist decoys, resist blocks', () => {
  const mk = (resist) => createMissileSystem({ seed: 7, launchers: [{ id: 'l', pos: { x: 0, y: 0 }, ammo: 1, speed: 2000, armingTicks: 0, fuseRadius: 5000, lifetimeTicks: 500, seekerRange: 200000, ecmResistPermille: resist }] });
  const s1 = mk(0);
  s1.launch({ requestId: 'r', launcherId: 'l', targetId: 'enemy-1', targetPos: { x: 100000, y: 0 } });
  const e1 = run(s1, 200, target(100000, { ecmPermille: 1000 }));
  assert.ok(e1.some(e => e.type === 'decoyed'));
  assert.equal(e1.filter(e => e.type === 'detonated-hit').length, 0);
  const s2 = mk(1000);
  s2.launch({ requestId: 'r', launcherId: 'l', targetId: 'enemy-1', targetPos: { x: 100000, y: 0 } });
  const e2 = run(s2, 200, target(100000, { ecmPermille: 1000 }));
  assert.equal(e2.filter(e => e.type === 'decoyed').length, 0);
  assert.equal(e2.filter(e => e.type === 'detonated-hit').length, 1);
});
test('point defense intercepts deterministically with cooldown', () => {
  const s = createMissileSystem(def({ defenses: [{ id: 'pd-1', pos: { x: 50000, y: 0 }, range: 60000, cooldownTicks: 1000, killPermille: 1000 }] }));
  s.launch({ requestId: 'r1', launcherId: 'fighter-1', targetId: 'enemy-1', targetPos: { x: 100000, y: 0 } });
  const evs = run(s, 100, target());
  assert.equal(evs.filter(e => e.type === 'intercepted').length, 1);
  assert.equal(s.state().active, 0);
});
test('determinism: same seed and inputs, same chain', () => {
  const runAll = () => {
    const s = createMissileSystem(def());
    s.launch({ requestId: 'r1', launcherId: 'fighter-1', targetId: 'enemy-1', targetPos: { x: 100000, y: 0 }, count: 2 });
    run(s, 200, target(100000, { ecmPermille: 600 }));
    return s.state().chain;
  };
  assert.equal(runAll(), runAll());
});
test('dead target: no hit claimed', () => {
  const s = createMissileSystem(def());
  s.launch({ requestId: 'r1', launcherId: 'fighter-1', targetId: 'enemy-1', targetPos: { x: 50000, y: 0 } });
  const evs = run(s, 500, { targets: [{ id: 'enemy-1', pos: { x: 50000, y: 0 }, alive: false }] });
  assert.equal(evs.filter(e => e.type === 'detonated-hit').length, 0);
});
test('hostile input rejected: getter, proto key, NaN, proxy', () => {
  const s = createMissileSystem(def());
  const evil = {}; Object.defineProperty(evil, 'requestId', { get() { throw new Error('boom'); } });
  assert.throws(() => s.launch(evil), /hostile|requestId/);
  assert.throws(() => s.launch(JSON.parse('{"requestId":"r","launcherId":"fighter-1","targetId":"e","targetPos":{"x":1,"y":0},"__proto__":{}}')), /forbidden/);
  assert.throws(() => s.step({ targets: [{ id: 'e', pos: { x: NaN, y: 0 } }] }), /non-finite/);
  assert.throws(() => s.launch(new Proxy({}, { getPrototypeOf() { throw new Error('x'); } })), /hostile/);
});
test('serialize/restore roundtrip, tamper and rollback rejected atomically', () => {
  const s = createMissileSystem(def());
  s.launch({ requestId: 'r1', launcherId: 'fighter-1', targetId: 'enemy-1', targetPos: { x: 100000, y: 0 } });
  run(s, 20, target());
  const snap = JSON.parse(JSON.stringify(s.serialize()));
  const s2 = createMissileSystem(def());
  s2.restore(snap);
  assert.equal(s2.state().chain, s.state().chain);
  assert.equal(s2.state().active, 1);
  // replay after restore still exactly once
  assert.equal(s2.launch({ requestId: 'r1', launcherId: 'fighter-1', targetId: 'enemy-1', targetPos: { x: 100000, y: 0 } }).replay, true);
  const tampered = JSON.parse(JSON.stringify(snap));
  tampered.events[0].targetId = 'forged';
  const before = s2.state().chain;
  assert.throws(() => s2.restore(tampered), /chain/);
  assert.equal(s2.state().chain, before);
  run(s, 5, target());
  assert.throws(() => s.restore(snap), /rollback/);
});
test('restore rejects wrong definition fingerprint', () => {
  const s = createMissileSystem(def());
  const snap = JSON.parse(JSON.stringify(s.serialize()));
  const other = createMissileSystem(def({ seed: 99 }));
  assert.throws(() => other.restore(snap), /fingerprint/);
});
test('unknown preset/launcher and duplicate ids rejected', () => {
  assert.throws(() => createMissileSystem({ launchers: [{ id: 'l', preset: 'nope', pos: { x: 0, y: 0 } }] }), /preset/);
  const s = createMissileSystem(def());
  assert.throws(() => s.launch({ requestId: 'r', launcherId: 'ghost', targetId: 'e', targetPos: { x: 1, y: 0 } }), /unknown launcher/);
  assert.throws(() => s.step({ targets: [{ id: 'e', pos: { x: 0, y: 0 } }, { id: 'e', pos: { x: 1, y: 0 } }] }), /duplicate/);
});
test('dispose blocks further mutation', () => {
  const s = createMissileSystem(def());
  s.dispose();
  assert.throws(() => s.step({}), /disposed/);
});
test('long run: salvo waves over 20000 ticks stay bounded', () => {
  const s = createMissileSystem({ seed: 3, launchers: [{ id: 'l', preset: 'karkados', pos: { x: 0, y: 0 }, ammo: 1000 }] });
  let launched = 0;
  for (let wave = 0; wave < 40; wave++) {
    const r = s.launch({ requestId: 'w' + wave, launcherId: 'l', targetId: 'enemy-1', targetPos: { x: 200000, y: 0 }, count: 6 });
    launched += r.missileIds.length;
    run(s, 500, target(200000));
  }
  assert.equal(launched, 240);
  assert.equal(s.state().active, 0);
});
