// QA for rigid_body_physics_v1 v1.2.0 — pure logic only.
import assert from 'node:assert/strict';
import {
  VERSION, BLOCK_META, createBody, createWorld, stepWorld, applyImpulse,
  renderSnapshot, checkState, bodyAABBs, broadphasePairs, generateContacts,
  sweptSphereTOI,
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
  assert.equal(VERSION, '1.2.0');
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

// --- v1.1.0 commercial hardening ---
const plane = (id = 'ground', extra = {}) => ({
  id, shape: { kind: 'plane', normal: [0, 1, 0], offset: 0 },
  position: [0, 0, 0], mass: 0, friction: 1, ...extra,
});
t('plane must be static; dynamic plane rejected', () => {
  assert.equal(createBody(plane('g', { mass: 1 })).ok, false);
  assert.equal(createBody(plane()).ok, true);
  assert.equal(createBody({ id: 'g', shape: { kind: 'plane', normal: [0, 0, 0], offset: 0 }, position: [0,0,0], mass: 0 }).ok, false);
});
t('AABB sphere/box/plane', () => {
  const s = world([plane(), sphere('a', { position: [1, 2, 3] }),
    { id: 'b', shape: { kind: 'box', halfExtents: [1, 2, 3] }, position: [0, 0, 0], mass: 1 }]);
  const r = bodyAABBs(s);
  assert.equal(r.ok, true);
  const a = r.aabbs.find((x) => x.id === 'a');
  assert.deepEqual(a.min, [0.5, 1.5, 2.5]);
  const b = r.aabbs.find((x) => x.id === 'b');
  assert.deepEqual(b.max, [1, 2, 3]);
});
t('broadphase near/far/static-static/margin', () => {
  const s = world([sphere('a'), sphere('b', { position: [0.9, 0, 0] }),
    sphere('c', { position: [4, 0, 0] }), floor('f1'), floor('f2', { position: [0, 0.4, 0] })]);
  const r = broadphasePairs(s);
  assert.equal(r.ok, true);
  assert.ok(r.pairs.some(([x, y]) => x === 'a' && y === 'b'));
  assert.ok(!r.pairs.some(([x, y]) => (x === 'a' && y === 'c') || (x === 'b' && y === 'c')));
  assert.ok(!r.pairs.some(([x, y]) => x === 'f1' && y === 'f2'));
  const m = broadphasePairs(s, { margin: 5 });
  assert.ok(m.pairCount > r.pairCount);
  assert.equal(broadphasePairs(s, { margin: -1 }).ok, false);
});
t('narrowphase sphere-sphere / sphere-plane / box-plane', () => {
  const s = world([plane(), sphere('a', { position: [0, 0.4, 0] }),
    sphere('b', { position: [0.8, 0.4, 0] }),
    { id: 'box', shape: { kind: 'box', halfExtents: [0.5, 0.5, 0.5] }, position: [5, 0.4, 0], mass: 1 }]);
  const r = generateContacts(s);
  assert.equal(r.ok, true, JSON.stringify(r));
  const kinds = r.contacts.map((c) => `${c.a}-${c.b}`).sort();
  assert.ok(kinds.includes('ground-a') && kinds.includes('a-b') && kinds.includes('ground-box'), kinds.join(','));
  const ga = r.contacts.find((c) => c.a === 'ground' && c.b === 'a');
  assert.ok(near(ga.penetration, 0.1, 1e-9));
  assert.deepEqual(ga.normal, [0, 1, 0]);
});
t('narrowphase sphere-box outside and inside', () => {
  const box = { id: 'box', shape: { kind: 'box', halfExtents: [1, 1, 1] }, position: [0, 0, 0], mass: 0 };
  const out = generateContacts(world([box, sphere('a', { position: [1.4, 0, 0] })]));
  assert.equal(out.contactCount, 1);
  assert.ok(near(out.contacts[0].penetration, 0.1, 1e-9));
  assert.deepEqual(out.contacts[0].normal, [1, 0, 0]);
  const inside = generateContacts(world([box, sphere('a', { position: [0.9, 0, 0] })]));
  assert.equal(inside.contactCount, 1);
  assert.ok(inside.contacts[0].penetration > 0.5);
});
t('narrowphase box-box SAT hit and miss', () => {
  const mk = (x) => ({ id: x === 0 ? 'a' : 'b', shape: { kind: 'box', halfExtents: [0.5, 0.5, 0.5] }, position: [x, 0, 0], mass: 1 });
  const hit = generateContacts(world([mk(0), mk(0.9)]));
  assert.equal(hit.contactCount, 1);
  assert.ok(near(hit.contacts[0].penetration, 0.1, 1e-9));
  assert.deepEqual(hit.contacts[0].normal, [1, 0, 0]);
  const miss = generateContacts(world([mk(0), mk(1.1)]));
  assert.equal(miss.contactCount, 0);
});
t('autoContacts: sphere rests and sleeps on plane', () => {
  let state = world([plane(), sphere('a', { position: [0, 0.6, 0], friction: 0.5 })]);
  for (let i = 0; i < 240; i++) {
    const r = stepWorld(state, { expectedTick: state.tick, dt: 1 / 60, autoContacts: true });
    assert.equal(r.ok, true, JSON.stringify(r));
    state = r.state;
  }
  const a = body(state, 'a');
  assert.ok(a.position[1] > 0.4 && a.position[1] < 0.6, `y=${a.position[1]}`);
  assert.equal(a.sleeping, true);
});
t('autoContacts: box stack of 3 stays standing', () => {
  const box = (id, y) => ({ id, shape: { kind: 'box', halfExtents: [0.5, 0.5, 0.5] }, position: [0, y, 0], mass: 1, friction: 0.8 });
  let state = world([plane(), box('b1', 0.5), box('b2', 1.5), box('b3', 2.5)]);
  for (let i = 0; i < 180; i++) {
    state = stepWorld(state, { expectedTick: state.tick, dt: 1 / 60, autoContacts: true }).state;
  }
  assert.ok(body(state, 'b1').position[1] > 0.3 && body(state, 'b1').position[1] < 0.7);
  assert.ok(body(state, 'b3').position[1] > 2.1 && body(state, 'b3').position[1] < 2.8,
    `b3 y=${body(state, 'b3').position[1]}`);
  assert.ok(Math.abs(body(state, 'b3').position[0]) < 0.3);
});
t('distance joint holds length under gravity', () => {
  let state = world([
    { id: 'anchor', shape: { kind: 'sphere', radius: 0.1 }, position: [0, 5, 0], mass: 0 },
    sphere('a', { position: [1, 5, 0] }),
  ]);
  for (let i = 0; i < 120; i++) {
    const r = stepWorld(state, {
      expectedTick: state.tick, dt: 1 / 60,
      joints: [{ a: 'anchor', b: 'a', restLength: 1 }],
    });
    assert.equal(r.ok, true, JSON.stringify(r));
    state = r.state;
  }
  const a = body(state, 'a');
  const dist = Math.hypot(a.position[0], a.position[1] - 5, a.position[2]);
  assert.ok(Math.abs(dist - 1) < 0.05, `dist=${dist}`);
  assert.ok(a.position[1] < 5); // swung down like a pendulum
});
t('joint validation: duplicate/unknown/bad restLength', () => {
  const s = world([sphere('a'), sphere('b', { position: [1, 0, 0] })]);
  const j = { a: 'a', b: 'b', restLength: 1 };
  assert.equal(stepWorld(s, { expectedTick: 0, dt: 0.01, joints: [j, { ...j }] }).ok, false);
  assert.equal(stepWorld(s, { expectedTick: 0, dt: 0.01, joints: [{ ...j, b: 'nope' }] }).ok, false);
  assert.equal(stepWorld(s, { expectedTick: 0, dt: 0.01, joints: [{ ...j, restLength: -1 }] }).ok, false);
});
t('swept TOI catches tunneling sphere', () => {
  const r = sweptSphereTOI({
    position: [0, 0, 0], velocity: [100, 0, 0], radius: 0.5,
    targetPosition: [5, 0, 0], targetRadius: 0.5, dt: 0.1,
  });
  assert.equal(r.ok, true);
  assert.equal(r.hit, true);
  assert.ok(near(r.toi, 0.04, 1e-9));
  assert.deepEqual(r.normal, [-1, 0, 0]);
  const miss = sweptSphereTOI({
    position: [0, 5, 0], velocity: [100, 0, 0], radius: 0.5,
    targetPosition: [5, 0, 0], targetRadius: 0.5, dt: 0.1,
  });
  assert.equal(miss.hit, false);
  assert.equal(sweptSphereTOI({ position: [0,0,0], velocity: [1,0,0], radius: NaN, targetPosition: [5,0,0], dt: 0.1 }).ok, false);
});
t('mass ratio 1000:1 momentum conserved, energy not gained (inelastic)', () => {
  const s = world([
    sphere('heavy', { position: [-0.5, 0, 0], velocity: [1, 0, 0], mass: 1000, restitution: 0, friction: 0 }),
    sphere('light', { position: [0.5, 0, 0], velocity: [0, 0, 0], mass: 1, restitution: 0, friction: 0 }),
  ]);
  const ke0 = 0.5 * 1000;
  const r = stepWorld(s, {
    expectedTick: 0, dt: 0.001, gravity: [0, 0, 0],
    contacts: [{ a: 'heavy', b: 'light', normal: [1, 0, 0], penetration: 0, point: [0, 0, 0] }],
  });
  assert.ok(near(r.diagnostics.momentum[0], 1000, 1e-6));
  assert.ok(r.diagnostics.kineticEnergy <= ke0 + 1e-9);
  assert.ok(body(r.state, 'light').velocity[0] > 0.9);
});
t('friction at contact point spins sliding sphere', () => {
  const s = world([plane(), sphere('a', { position: [0, 0.5, 0], velocity: [2, -2, 0], friction: 1, restitution: 0 })]);
  const r = stepWorld(s, {
    expectedTick: 0, dt: 0.001, gravity: [0, 0, 0],
    contacts: [{ a: 'ground', b: 'a', normal: [0, 1, 0], penetration: 0, point: [0, 0, 0] }],
  });
  assert.ok(body(r.state, 'a').angularVelocity[2] < 0, 'rolling spin');
  assert.ok(body(r.state, 'a').velocity[0] < 2);
});
t('performance budget: 128 bodies broadphase+auto step bounded', () => {
  const bodies = [plane()];
  for (let i = 0; i < 127; i++) {
    bodies.push(sphere(`s${i}`, { position: [(i % 12) * 1.2, 0.5 + Math.floor(i / 12) * 1.2, 0] }));
  }
  const s = world(bodies);
  const t0 = performance.now();
  let state = s;
  for (let i = 0; i < 10; i++) {
    state = stepWorld(state, { expectedTick: state.tick, dt: 1 / 60, autoContacts: true }).state;
  }
  const ms = performance.now() - t0;
  assert.ok(ms < 500, `10 steps took ${ms}ms`);
});

// --- v1.2.0 speculative contact: pair-relative closing/TOI + separation ---
// Reviewer counterexample: an unrelated fast body must not create a
// contact between two slow bodies separated by a real 0.5m gap.
t('speculative: far fast body creates no fake contact (reviewer case)', () => {
  const mk = (far) => world([
    sphere('a', { position: [0, 0, 0], velocity: [1, 0, 0], friction: 0 }),
    sphere('b', { position: [1.5, 0, 0], friction: 0 }),
    ...(far ? [sphere('c', { position: [50, 0, 0], velocity: [100, 0, 0], friction: 0 })] : []),
  ]);
  for (const far of [false, true]) {
    const r = stepWorld(mk(far), { expectedTick: 0, dt: 0.01, gravity: [0, 0, 0], autoContacts: true });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.diagnostics.contactCount, 0, `far=${far}`);
    assert.deepEqual(body(r.state, 'a').velocity, [1, 0, 0]);
    assert.deepEqual(body(r.state, 'b').velocity, [0, 0, 0]);
  }
});
t('speculative: common fast motion with tiny relative closing is no contact', () => {
  const s = world([
    sphere('a', { position: [0, 0, 0], velocity: [5, 0, 0], friction: 0 }),
    sphere('b', { position: [1.04, 0, 0], velocity: [4.9, 0, 0], friction: 0 }),
  ]);
  const r = stepWorld(s, { expectedTick: 0, dt: 0.01, gravity: [0, 0, 0], autoContacts: true });
  assert.equal(r.diagnostics.contactCount, 0);
  assert.deepEqual(body(r.state, 'a').velocity, [5, 0, 0]);
  assert.deepEqual(body(r.state, 'b').velocity, [4.9, 0, 0]);
});
t('speculative: separating pair is no contact even with far fast body', () => {
  const s = world([
    sphere('a', { position: [0, 0, 0], velocity: [-1, 0, 0], friction: 0 }),
    sphere('b', { position: [1.005, 0, 0], friction: 0 }),
    sphere('c', { position: [0, 50, 0], velocity: [0, 100, 0], friction: 0 }),
  ]);
  const r = stepWorld(s, { expectedTick: 0, dt: 0.01, gravity: [0, 0, 0], autoContacts: true });
  assert.equal(r.diagnostics.contactCount, 0);
  assert.deepEqual(body(r.state, 'a').velocity, [-1, 0, 0]);
});
t('speculative: tangential sphere pass-by (TOI miss) is no contact', () => {
  // Center distance shrinks and closing*dt exceeds the gap, but the
  // trajectory misses (impact parameter 1.01 > rSum 1): exact TOI rejects.
  const s = world([
    sphere('a', { position: [0, 0, 0], velocity: [20, 0, 0], friction: 0 }),
    sphere('b', { position: [0.5, 1.01, 0], friction: 0 }),
  ]);
  const r = stepWorld(s, { expectedTick: 0, dt: 0.01, gravity: [0, 0, 0], autoContacts: true });
  assert.equal(r.diagnostics.contactCount, 0);
  assert.deepEqual(body(r.state, 'a').velocity, [20, 0, 0]);
  assert.deepEqual(body(r.state, 'b').velocity, [0, 0, 0]);
});
t('speculative: reachable gap caps closing at separation/dt, no overlap', () => {
  const s = world([
    sphere('a', { position: [0, 0, 0], velocity: [1, 0, 0], friction: 0 }),
    sphere('b', { position: [1.005, 0, 0], friction: 0 }),
  ]);
  const r = stepWorld(s, { expectedTick: 0, dt: 0.01, gravity: [0, 0, 0], autoContacts: true });
  assert.equal(r.diagnostics.contactCount, 1);
  assert.equal(r.diagnostics.speculativeContactCount, 1);
  const a = body(r.state, 'a'); const b = body(r.state, 'b');
  assert.ok(near(a.velocity[0], 0.75, 1e-9), `a.v=${a.velocity[0]}`);
  assert.ok(near(b.velocity[0], 0.25, 1e-9), `b.v=${b.velocity[0]}`);
  assert.ok(b.position[0] - a.position[0] >= 1 - 1e-9, 'no penetration');
  assert.ok(near(r.diagnostics.momentum[0], 1, 1e-9));
});
t('speculative: head-on pair within TOI caps symmetric closing', () => {
  const s = world([
    sphere('a', { position: [0, 0, 0], velocity: [1, 0, 0], friction: 0 }),
    sphere('b', { position: [1.015, 0, 0], velocity: [-1, 0, 0], friction: 0 }),
  ]);
  const r = stepWorld(s, { expectedTick: 0, dt: 0.01, gravity: [0, 0, 0], autoContacts: true });
  assert.equal(r.diagnostics.speculativeContactCount, 1);
  assert.ok(near(body(r.state, 'a').velocity[0], 0.75, 1e-9));
  assert.ok(near(body(r.state, 'b').velocity[0], -0.75, 1e-9));
});
t('speculative: fast approach does not tunnel through reachable gap', () => {
  const s = world([
    sphere('a', { position: [0, 0, 0], velocity: [10, 0, 0], friction: 0 }),
    sphere('b', { position: [1.05, 0, 0], friction: 0 }),
  ]);
  const r = stepWorld(s, { expectedTick: 0, dt: 0.01, gravity: [0, 0, 0], autoContacts: true });
  assert.equal(r.diagnostics.speculativeContactCount, 1);
  const a = body(r.state, 'a'); const b = body(r.state, 'b');
  assert.ok(b.position[0] - a.position[0] >= 1 - 1e-9, 'no tunneling overlap');
  assert.ok(b.velocity[0] - a.velocity[0] >= -5 - 1e-9, 'closing capped at gap/dt');
});
t('speculative: plane gap has no friction/restitution before touch', () => {
  const s = world([plane(), sphere('a', {
    position: [0, 0.505, 0], velocity: [2, -1, 0], friction: 1, restitution: 1,
  })]);
  const r = stepWorld(s, { expectedTick: 0, dt: 0.01, gravity: [0, 0, 0], autoContacts: true });
  assert.equal(r.diagnostics.speculativeContactCount, 1);
  const a = body(r.state, 'a');
  assert.ok(near(a.velocity[0], 2, 1e-9), 'no speculative friction');
  assert.ok(near(a.velocity[1], -0.5, 1e-9), 'closing capped, no bounce');
  assert.deepEqual(a.angularVelocity, [0, 0, 0]);
  assert.ok(a.position[1] >= 0.5 - 1e-9);
});
t('speculative: box-box and sphere-box reachable gaps cap closing', () => {
  const box = (id, x, v = 0) => ({
    id, shape: { kind: 'box', halfExtents: [0.5, 0.5, 0.5] },
    position: [x, 0, 0], velocity: [v, 0, 0], mass: 1, friction: 0,
  });
  const r1 = stepWorld(world([box('a', 0, 1), box('b', 1.005)]),
    { expectedTick: 0, dt: 0.01, gravity: [0, 0, 0], autoContacts: true });
  assert.equal(r1.diagnostics.speculativeContactCount, 1);
  assert.ok(near(body(r1.state, 'a').velocity[0], 0.75, 1e-9));
  const r2 = stepWorld(world([box('b', 1.005),
    sphere('a', { position: [0, 0, 0], velocity: [1, 0, 0], friction: 0 })]),
  { expectedTick: 0, dt: 0.01, gravity: [0, 0, 0], autoContacts: true });
  assert.equal(r2.diagnostics.speculativeContactCount, 1);
  assert.ok(body(r2.state, 'b').velocity[0] > 0);
  assert.ok(body(r2.state, 'a').velocity[0] < 1);
});
t('speculative: sleeping body is not woken before touch', () => {
  const s = world([
    sphere('a', { position: [0, 0, 0], velocity: [1, 0, 0], friction: 0 }),
    sphere('b', { position: [1.005, 0, 0], friction: 0, sleeping: true }),
  ]);
  const r = stepWorld(s, { expectedTick: 0, dt: 0.01, gravity: [0, 0, 0], autoContacts: true });
  assert.equal(r.diagnostics.speculativeContactCount, 1);
  assert.equal(body(r.state, 'b').sleeping, true);
  assert.deepEqual(body(r.state, 'b').velocity, [0, 0, 0]);
  assert.ok(near(body(r.state, 'a').velocity[0], 0.5, 1e-9));
});
t('speculative: gravity closing toward plane still catches resting gap', () => {
  const s = world([plane(), sphere('a', { position: [0, 0.501, 0], friction: 0.5 })]);
  const r = stepWorld(s, { expectedTick: 0, dt: 1 / 60, autoContacts: true });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(body(r.state, 'a').position[1] >= 0.5 - 0.002);
  assert.ok(body(r.state, 'a').velocity[1] >= -0.07);
});
t('host separation contact: solver caps only, contradictory fields rejected', () => {
  const s = world([
    sphere('a', { position: [0, 0, 0], velocity: [1, 0, 0], friction: 0 }),
    sphere('b', { position: [1.5, 0, 0], friction: 0 }),
  ]);
  const far = stepWorld(s, {
    expectedTick: 0, dt: 0.01, gravity: [0, 0, 0],
    contacts: [{ a: 'a', b: 'b', normal: [1, 0, 0], penetration: 0, separation: 0.5, point: [0.5, 0, 0] }],
  });
  assert.deepEqual(body(far.state, 'a').velocity, [1, 0, 0]);
  assert.deepEqual(body(far.state, 'b').velocity, [0, 0, 0]);
  const bad = (c) => stepWorld(s, { expectedTick: 0, dt: 0.01, gravity: [0, 0, 0], contacts: [c] }).ok;
  assert.equal(bad({ a: 'a', b: 'b', normal: [1, 0, 0], penetration: 0.1, separation: 0.1 }), false);
  assert.equal(bad({ a: 'a', b: 'b', normal: [1, 0, 0], penetration: 0, separation: -0.1 }), false);
  assert.equal(bad({ a: 'a', b: 'b', normal: [1, 0, 0], penetration: 0, separation: 11 }), false);
  assert.equal(bad({ a: 'a', b: 'b', normal: [1, 0, 0], penetration: 0, separation: NaN }), false);
  const getter = { a: 'a', b: 'b', normal: [1, 0, 0], penetration: 0 };
  Object.defineProperty(getter, 'separation', { enumerable: true, get() { throw new Error('getter called'); } });
  assert.equal(bad(getter), false);
});
t('generateContacts margin contact carries separation and round-trips safely', () => {
  const s = world([
    sphere('a', { position: [0, 0, 0], velocity: [1, 0, 0], friction: 0 }),
    sphere('b', { position: [1.5, 0, 0], friction: 0 }),
  ]);
  const g = generateContacts(s, { margin: 1 });
  assert.equal(g.contactCount, 1);
  assert.ok(near(g.contacts[0].separation, 0.5, 1e-9));
  assert.equal(g.contacts[0].penetration, 0);
  const r = stepWorld(s, { expectedTick: 0, dt: 0.01, gravity: [0, 0, 0], contacts: g.contacts });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(body(r.state, 'a').velocity, [1, 0, 0]);
  assert.deepEqual(body(r.state, 'b').velocity, [0, 0, 0]);
});

console.log(`rigid_body_physics_v1 QA ${passed}/${passed} PASS`);
