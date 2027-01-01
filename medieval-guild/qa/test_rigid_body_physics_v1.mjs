// QA for rigid_body_physics_v1 v1.0.0 — pure logic only.
import assert from 'node:assert/strict';
import {
  VERSION, BLOCK_META, createBody, createWorld, stepWorld, applyImpulse,
  renderSnapshot, checkState,
} from '../modules/rigid_body_physics_v1.js';

let passed = 0;
function t(name, fn) { fn(); passed++; }
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const sphere = (id, extra = {}) => ({
  id, shape: { kind: 'sphere', radius: 0.5 }, position: [0, 0, 0], mass: 1, ...extra,
});
const floor = (id = 'floor', extra = {}) => ({
  id, shape: { kind: 'box', halfExtents: [10, 0.5, 10] },
  position: [0, -0.5, 0], mass: 0, friction: 1, ...extra,
});
function world(bodies) {
  const w = createWorld({ bodies });
  assert.equal(w.ok, true, JSON.stringify(w));
  return w.state;
}
const body = (state, id) => state.bodies.find((b) => b.id === id);

t('version/meta', () => {
  assert.equal(VERSION, '1.0.0');
  assert.equal(BLOCK_META.id, 'rigid_body_physics_v1');
  assert.equal(BLOCK_META.kind, 'pure');
});
t('sphere inertia 2/5 m r^2', () => {
  const r = createBody(sphere('a', { mass: 2 }));
  assert.equal(r.ok, true);
  assert.ok(near(r.body.inertia[0], 0.4 * 2 * 0.25));
  assert.ok(near(r.body.invMass, 0.5));
  assert.equal(r.verified, false);
});
t('box inertia', () => {
  const r = createBody({ id: 'b', shape: { kind: 'box', halfExtents: [1, 2, 3] }, position: [0, 0, 0], mass: 3 });
  assert.ok(near(r.body.inertia[0], (3 / 3) * (4 + 9)));
  assert.ok(near(r.body.inertia[2], (3 / 3) * (1 + 4)));
});
t('static body zero invMass, sleeping, velocity forced zero', () => {
  const r = createBody(floor('f', { velocity: [5, 0, 0] }));
  assert.equal(r.body.invMass, 0);
  assert.equal(r.body.isStatic, true);
  assert.deepEqual(r.body.velocity, [0, 0, 0]);
});
t('gravity accelerates and moves', () => {
  const s = world([sphere('a', { position: [0, 10, 0] })]);
  const r = stepWorld(s, { expectedTick: 0, dt: 0.016 });
  assert.equal(r.ok, true);
  assert.ok(body(r.state, 'a').velocity[1] < -0.15);
  assert.ok(body(r.state, 'a').position[1] < 10);
  assert.equal(r.state.tick, 1);
});
t('zero gravity keeps velocity (momentum)', () => {
  const s = world([sphere('a', { velocity: [1, 2, 3] })]);
  const r = stepWorld(s, { expectedTick: 0, dt: 0.01, gravity: [0, 0, 0] });
  assert.deepEqual(body(r.state, 'a').velocity, [1, 2, 3]);
  assert.deepEqual(r.diagnostics.momentum, [1, 2, 3]);
});
t('damping reduces velocity', () => {
  const s = world([sphere('a', { velocity: [10, 0, 0], linearDamping: 1 })]);
  const r = stepWorld(s, { expectedTick: 0, dt: 0.01, gravity: [0, 0, 0] });
  assert.ok(body(r.state, 'a').velocity[0] < 10);
});
t('elastic head-on equal mass swaps velocities, momentum conserved', () => {
  const s = world([
    sphere('a', { position: [-0.5, 0, 0], velocity: [1, 0, 0], restitution: 1, friction: 0 }),
    sphere('b', { position: [0.5, 0, 0], velocity: [-1, 0, 0], restitution: 1, friction: 0 }),
  ]);
  const r = stepWorld(s, {
    expectedTick: 0, dt: 0.001, gravity: [0, 0, 0],
    contacts: [{ a: 'a', b: 'b', normal: [1, 0, 0], penetration: 0, point: [0, 0, 0] }],
  });
  assert.ok(near(body(r.state, 'a').velocity[0], -1, 1e-9));
  assert.ok(near(body(r.state, 'b').velocity[0], 1, 1e-9));
  assert.ok(near(r.diagnostics.momentum[0], 0, 1e-9));
  assert.ok(near(r.diagnostics.kineticEnergy, 1, 1e-9));
});
t('restitution bounce off floor', () => {
  const s = world([floor(), sphere('a', { position: [0, 0.5, 0], velocity: [0, -4, 0], restitution: 0.5, friction: 0 })]);
  const r = stepWorld(s, {
    expectedTick: 0, dt: 0.001, gravity: [0, 0, 0],
    contacts: [{ a: 'floor', b: 'a', normal: [0, 1, 0], penetration: 0, point: [0, 0, 0] }],
  });
  assert.ok(near(body(r.state, 'a').velocity[1], 2, 1e-6));
  assert.deepEqual(body(r.state, 'floor').velocity, [0, 0, 0]);
});
t('slow contact does not bounce (restitution threshold)', () => {
  const s = world([floor(), sphere('a', { position: [0, 0.5, 0], velocity: [0, -0.2, 0], restitution: 1, friction: 0 })]);
  const r = stepWorld(s, {
    expectedTick: 0, dt: 0.001, gravity: [0, 0, 0],
    contacts: [{ a: 'floor', b: 'a', normal: [0, 1, 0], penetration: 0, point: [0, 0, 0] }],
  });
  assert.ok(Math.abs(body(r.state, 'a').velocity[1]) < 1e-6);
});
t('friction stops sliding, never reverses', () => {
  const s = world([floor(), sphere('a', { position: [0, 0.5, 0], velocity: [1, -4, 0], restitution: 0, friction: 1 })]);
  const r = stepWorld(s, {
    expectedTick: 0, dt: 0.001, gravity: [0, 0, 0],
    contacts: [{ a: 'floor', b: 'a', normal: [0, 1, 0], penetration: 0, point: [0, 0.5, 0] }],
  });
  const vx = body(r.state, 'a').velocity[0];
  assert.ok(vx >= -1e-9 && vx < 0.05, `vx=${vx}`);
});
t('zero friction keeps sliding', () => {
  const s = world([floor('floor', { friction: 0 }), sphere('a', { position: [0, 0.5, 0], velocity: [1, -4, 0], restitution: 0, friction: 0 })]);
  const r = stepWorld(s, {
    expectedTick: 0, dt: 0.001, gravity: [0, 0, 0],
    contacts: [{ a: 'floor', b: 'a', normal: [0, 1, 0], penetration: 0, point: [0, 0.5, 0] }],
  });
  assert.ok(near(body(r.state, 'a').velocity[0], 1, 1e-9));
});
t('positional correction separates penetration', () => {
  const s = world([
    sphere('a', { position: [-0.45, 0, 0] }), sphere('b', { position: [0.45, 0, 0] }),
  ]);
  const r = stepWorld(s, {
    expectedTick: 0, dt: 0.001, gravity: [0, 0, 0],
    contacts: [{ a: 'a', b: 'b', normal: [1, 0, 0], penetration: 0.1, point: [0, 0, 0] }],
  });
  const gap = body(r.state, 'b').position[0] - body(r.state, 'a').position[0];
  assert.ok(gap > 0.9 + 0.07, `gap=${gap}`);
});
t('offset impulse creates angular velocity (torque)', () => {
  const s = world([sphere('a')]);
  const r = applyImpulse(s, { expectedTick: 0, bodyId: 'a', impulse: [0, 1, 0], pointOffset: [0.5, 0, 0] });
  assert.equal(r.ok, true);
  assert.ok(near(body(r.state, 'a').velocity[1], 1));
  assert.ok(body(r.state, 'a').angularVelocity[2] > 0);
});
t('center impulse no spin', () => {
  const s = world([sphere('a')]);
  const r = applyImpulse(s, { expectedTick: 0, bodyId: 'a', impulse: [2, 0, 0] });
  assert.deepEqual(body(r.state, 'a').angularVelocity, [0, 0, 0]);
});
t('angular velocity rotates orientation, stays unit', () => {
  const s = world([sphere('a', { angularVelocity: [0, 0, Math.PI] })]);
  let state = s;
  for (let i = 0; i < 10; i++) {
    state = stepWorld(state, { expectedTick: i, dt: 0.01, gravity: [0, 0, 0] }).state;
  }
  const q = body(state, 'a').orientation;
  assert.ok(near(Math.hypot(...q), 1, 1e-9));
  assert.ok(Math.abs(q[2]) > 0.1); // rotated about z
});
t('sleep after sustained low speed, event emitted', () => {
  let state = world([sphere('a', { velocity: [0.01, 0, 0] })]);
  let slept = false;
  for (let i = 0; i < 40 && !slept; i++) {
    const r = stepWorld(state, { expectedTick: state.tick, dt: 0.016, gravity: [0, 0, 0] });
    state = r.state;
    slept = r.events.some((e) => e.type === 'slept' && e.bodyId === 'a');
  }
  assert.equal(slept, true);
  assert.equal(body(state, 'a').sleeping, true);
  assert.deepEqual(body(state, 'a').velocity, [0, 0, 0]);
});
t('sleeping body ignores gravity until woken by impulse', () => {
  const s = world([sphere('a', { sleeping: true, position: [0, 5, 0] })]);
  const r = stepWorld(s, { expectedTick: 0, dt: 0.016 });
  assert.equal(body(r.state, 'a').position[1], 5);
  const w = applyImpulse(r.state, { expectedTick: 1, bodyId: 'a', impulse: [1, 0, 0] });
  assert.equal(body(w.state, 'a').sleeping, false);
  assert.ok(body(w.state, 'a').velocity[0] > 0);
});
t('moving body wakes sleeping body via contact', () => {
  const s = world([
    sphere('a', { position: [-0.5, 0, 0], velocity: [2, 0, 0], restitution: 0, friction: 0 }),
    sphere('b', { position: [0.5, 0, 0], sleeping: true, friction: 0 }),
  ]);
  const r = stepWorld(s, {
    expectedTick: 0, dt: 0.001, gravity: [0, 0, 0],
    contacts: [{ a: 'a', b: 'b', normal: [1, 0, 0], penetration: 0, point: [0, 0, 0] }],
  });
  assert.equal(body(r.state, 'b').sleeping, false);
  assert.ok(body(r.state, 'b').velocity[0] > 0);
});
t('tick replay rejected for step and impulse', () => {
  const s = world([sphere('a')]);
  const r = stepWorld(s, { expectedTick: 0, dt: 0.01, gravity: [0, 0, 0] });
  assert.equal(stepWorld(r.state, { expectedTick: 0, dt: 0.01 }).ok, false);
  assert.equal(applyImpulse(r.state, { expectedTick: 0, bodyId: 'a', impulse: [1, 0, 0] }).ok, false);
});
t('deterministic: same input twice, contact order shuffled', () => {
  const mk = () => world([
    floor(),
    sphere('a', { position: [0, 0.5, 0], velocity: [1, -2, 0], friction: 0.5 }),
    sphere('b', { position: [1, 0.5, 0], velocity: [-1, -2, 0], friction: 0.5 }),
  ]);
  const contacts = [
    { a: 'floor', b: 'a', normal: [0, 1, 0], penetration: 0.01, point: [0, 0, 0] },
    { a: 'floor', b: 'b', normal: [0, 1, 0], penetration: 0.01, point: [1, 0, 0] },
    { a: 'a', b: 'b', normal: [1, 0, 0], penetration: 0, point: [0.5, 0.5, 0] },
  ];
  const r1 = stepWorld(mk(), { expectedTick: 0, dt: 0.016, contacts });
  const r2 = stepWorld(mk(), { expectedTick: 0, dt: 0.016, contacts: [...contacts].reverse() });
  assert.deepEqual(r1.state, r2.state);
});
t('render snapshot has transforms only', () => {
  const s = world([sphere('a', { position: [1, 2, 3] })]);
  const r = renderSnapshot(s);
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r.transforms[0]).sort(), ['id', 'orientation', 'position', 'shape', 'sleeping']);
  assert.deepEqual(r.transforms[0].position, [1, 2, 3]);
});
t('state JSON roundtrip validates', () => {
  const s = world([sphere('a', { velocity: [1, 0, 0] })]);
  const revived = JSON.parse(JSON.stringify(s));
  assert.equal(checkState(revived).ok, true);
  assert.equal(stepWorld(revived, { expectedTick: 0, dt: 0.01 }).ok, true);
});
t('results frozen', () => {
  const s = world([sphere('a')]);
  assert.equal(Object.isFrozen(s), true);
  assert.equal(Object.isFrozen(s.bodies[0]), true);
  assert.equal(Object.isFrozen(s.bodies[0].position), true);
});

// --- hostile / forged input family ---
t('reject NaN/Infinity/huge', () => {
  assert.equal(createBody(sphere('a', { mass: NaN })).ok, false);
  assert.equal(createBody(sphere('a', { position: [Infinity, 0, 0] })).ok, false);
  assert.equal(createBody(sphere('a', { velocity: [1e9, 0, 0] })).ok, false);
  assert.equal(createBody(sphere('a', { mass: -1 })).ok, false);
  assert.equal(createBody(sphere('a', { mass: 1e-9 })).ok, false);
  assert.equal(createBody(sphere('a', { restitution: 2 })).ok, false);
});
t('reject getter without invoking it', () => {
  let called = false;
  const spec = sphere('a');
  Object.defineProperty(spec, 'mass', { enumerable: true, get() { called = true; return 1; } });
  assert.equal(createBody(spec).ok, false);
  assert.equal(called, false);
});
t('reject sparse/extra-key vectors and custom iterator', () => {
  const sparse = [0, , 0];
  assert.equal(createBody(sphere('a', { position: sparse })).ok, false);
  const extra = [0, 0, 0]; extra.evil = 1;
  assert.equal(createBody(sphere('a', { position: extra })).ok, false);
  const iter = [0, 0, 0];
  Object.defineProperty(iter, Symbol.iterator, { value: function* () { yield 9; } });
  assert.equal(createBody(sphere('a', { position: iter })).ok, false);
});
t('reject extra fields, verified smuggling, __proto__ id, class instance', () => {
  assert.equal(createBody({ ...sphere('a'), verified: true }).ok, false);
  assert.equal(createWorld({ bodies: [sphere('a')], applied: true }).ok, false);
  assert.equal(createBody(sphere('__proto__')).ok, false);
  assert.equal(createBody(sphere('constructor')).ok, true); // plain id, no proto use
  class Foo {}
  assert.equal(createBody(Object.assign(new Foo(), sphere('a'))).ok, false);
});
t('reject revoked proxy', () => {
  const { proxy, revoke } = Proxy.revocable(sphere('a'), {});
  revoke();
  assert.equal(createBody(proxy).ok, false);
});
t('reject duplicate ids, empty, over cap', () => {
  assert.equal(createWorld({ bodies: [sphere('a'), sphere('a')] }).ok, false);
  assert.equal(createWorld({ bodies: [] }).ok, false);
  const many = Array.from({ length: 257 }, (_, i) => sphere(`b${i}`));
  assert.equal(createWorld({ bodies: many }).ok, false);
  const atCap = Array.from({ length: 256 }, (_, i) => sphere(`b${i}`));
  assert.equal(createWorld({ bodies: atCap }).ok, true);
});
t('reject bad dt / iterations / gravity', () => {
  const s = world([sphere('a')]);
  for (const dt of [0, -0.01, 0.051, NaN, Infinity, '0.01']) {
    assert.equal(stepWorld(s, { expectedTick: 0, dt }).ok, false, String(dt));
  }
  assert.equal(stepWorld(s, { expectedTick: 0, dt: 0.01, iterations: 0 }).ok, false);
  assert.equal(stepWorld(s, { expectedTick: 0, dt: 0.01, gravity: [0, NaN, 0] }).ok, false);
});
t('reject bad contacts: unknown, self, duplicate, non-unit normal, deep penetration', () => {
  const s = world([sphere('a'), sphere('b', { position: [1, 0, 0] })]);
  const base = { expectedTick: 0, dt: 0.01, gravity: [0, 0, 0] };
  const c = { a: 'a', b: 'b', normal: [1, 0, 0], penetration: 0 };
  assert.equal(stepWorld(s, { ...base, contacts: [{ ...c, b: 'nope' }] }).ok, false);
  assert.equal(stepWorld(s, { ...base, contacts: [{ ...c, b: 'a' }] }).ok, false);
  assert.equal(stepWorld(s, { ...base, contacts: [c, { ...c }] }).ok, false);
  assert.equal(stepWorld(s, { ...base, contacts: [{ ...c, normal: [10, 0, 0] }] }).ok, false);
  assert.equal(stepWorld(s, { ...base, contacts: [{ ...c, normal: [0, 0, 0] }] }).ok, false);
  assert.equal(stepWorld(s, { ...base, contacts: [{ ...c, penetration: 100 }] }).ok, false);
  assert.equal(stepWorld(s, { ...base, contacts: [{ ...c, penetration: -0.1 }] }).ok, false);
});
t('forged state rejected: digest, invMass, inertia, verified, scaled quaternion', () => {
  const s = world([sphere('a', { velocity: [1, 0, 0] })]);
  const clone = () => JSON.parse(JSON.stringify(s));
  const d = clone(); d.digest = 'deadbeef';
  assert.equal(checkState(d).ok, false);
  const m = clone(); m.bodies[0].invMass = 100;
  assert.equal(checkState(m).ok, false);
  const i = clone(); i.bodies[0].inertia = [9, 9, 9];
  assert.equal(checkState(i).ok, false);
  const v = clone(); v.verified = true;
  assert.equal(checkState(v).ok, false);
  const q = clone(); q.bodies[0].orientation = [0, 0, 0, 2];
  assert.equal(checkState(q).ok, false);
  const p = clone(); p.bodies[0].position = [99, 0, 0]; // digest now stale
  assert.equal(checkState(p).ok, false);
  const extra = clone(); extra.bodies[0].admin = true;
  assert.equal(checkState(extra).ok, false);
});
t('impulse rejects static/unknown/huge', () => {
  const s = world([floor(), sphere('a')]);
  assert.equal(applyImpulse(s, { expectedTick: 0, bodyId: 'floor', impulse: [1, 0, 0] }).ok, false);
  assert.equal(applyImpulse(s, { expectedTick: 0, bodyId: 'nope', impulse: [1, 0, 0] }).ok, false);
  assert.equal(applyImpulse(s, { expectedTick: 0, bodyId: 'a', impulse: [1e12, 0, 0] }).ok, false);
});
t('input mutation after create does not affect state', () => {
  const spec = sphere('a', { position: [1, 0, 0] });
  const s = world([spec]);
  spec.position[0] = 99;
  assert.equal(body(s, 'a').position[0], 1);
});
t('long run stays finite and bounded', () => {
  let state = world([floor(), sphere('a', { position: [0, 3, 0], restitution: 0.3, friction: 0.5 })]);
  for (let i = 0; i < 300; i++) {
    const a = body(state, 'a');
    const pen = Math.max(0, 0.5 - a.position[1]);
    const contacts = a.position[1] <= 0.51
      ? [{ a: 'floor', b: 'a', normal: [0, 1, 0], penetration: pen, point: [a.position[0], 0, 0] }]
      : [];
    const r = stepWorld(state, { expectedTick: state.tick, dt: 1 / 60, contacts });
    assert.equal(r.ok, true);
    state = r.state;
  }
  const a = body(state, 'a');
  assert.ok(Number.isFinite(a.position[1]) && a.position[1] > 0.3 && a.position[1] < 0.7, `y=${a.position[1]}`);
});

t('positional correction not multiplied by substeps (large dt)', () => {
  const s = world([sphere('a', { position: [-0.45, 0, 0] }), sphere('b', { position: [0.45, 0, 0] })]);
  const r = stepWorld(s, {
    expectedTick: 0, dt: 0.05, gravity: [0, 0, 0],
    contacts: [{ a: 'a', b: 'b', normal: [1, 0, 0], penetration: 0.1, point: [0, 0, 0] }],
  });
  const gap = body(r.state, 'b').position[0] - body(r.state, 'a').position[0];
  assert.ok(gap > 0.97 && gap < 1.01, `gap=${gap}`);
  assert.ok(r.diagnostics.substeps > 1);
});
t('reversed duplicate contact rejected', () => {
  const s = world([sphere('a'), sphere('b', { position: [1, 0, 0] })]);
  const r = stepWorld(s, {
    expectedTick: 0, dt: 0.01, gravity: [0, 0, 0],
    contacts: [
      { a: 'a', b: 'b', normal: [1, 0, 0], penetration: 0, point: [0.5, 0, 0] },
      { a: 'b', b: 'a', normal: [-1, 0, 0], penetration: 0, point: [0.5, 0, 0] },
    ],
  });
  assert.equal(r.ok, false);
});
t('unsorted forged state rejected even with recomputed digest shape', () => {
  const s = world([sphere('a'), sphere('b', { position: [1, 0, 0] })]);
  const forged = JSON.parse(JSON.stringify(s));
  forged.bodies.reverse();
  assert.equal(checkState(forged).ok, false);
});

console.log(`rigid_body_physics_v1 QA ${passed}/${passed} PASS`);
