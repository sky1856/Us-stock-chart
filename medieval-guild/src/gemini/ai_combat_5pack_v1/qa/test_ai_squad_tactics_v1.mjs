import assert from 'node:assert/strict';
import {
  MODULE_ID,
  VERSION,
  scaleTacticalDelta,
  computeSteeringVector,
  selectHealTarget,
} from '../modules/ai_squad_tactics_v1.js';

let pass = 0;
function ok(name, fn) {
  fn();
  pass += 1;
}

ok('0.2x tactical slow scaling', () => {
  assert.equal(MODULE_ID, 'ai_squad_tactics_v1');
  assert.equal(VERSION, '1.0.0');
  const slow = scaleTacticalDelta(1.0, true);
  assert.equal(slow.ok, true);
  assert.equal(slow.effectiveDt, 0.2);
  const norm = scaleTacticalDelta(1.0, false);
  assert.equal(norm.effectiveDt, 1.0);
  assert.equal(scaleTacticalDelta(-1, true).ok, false);
});

ok('auto retreat below 25% HP and flank steering', () => {
  const lowHp = computeSteeringVector({ pos: { x: 2, z: 0 }, hp: 20, maxHp: 100 }, { x: 0, z: 0 }, 'ENGAGE');
  assert.equal(lowHp.ok, true);
  assert.equal(lowHp.order, 'RETREAT');
  assert.equal(lowHp.autoRetreatTriggered, true);
  assert.equal(lowHp.steering.x > 0, true);

  const flank = computeSteeringVector(
    { pos: { x: 0, z: 5 }, hp: 100, maxHp: 100, targetForward: { x: 0, z: 1 }, flankSide: 1 },
    { x: 0, z: 0 },
    'FLANK',
  );
  assert.equal(flank.ok, true);
  assert.equal(flank.order, 'FLANK');
  assert.notEqual(flank.steering.x, 0);
});

ok('evade steering avoids hazard', () => {
  const ev = computeSteeringVector(
    { pos: { x: 1, z: 0 }, hp: 100, maxHp: 100 },
    { x: 0, z: 0 },
    'EVADE',
    [{ pos: { x: 0, z: 0 }, radius: 3 }],
  );
  assert.equal(ev.ok, true);
  assert.equal(ev.steering.x > 0.9, true);
});

ok('healer priority favors urgent tank', () => {
  const r = selectHealTarget([
    { id: 'dps1', hp: 50, maxHp: 100, role: 'dps', alive: true },
    { id: 'tank1', hp: 35, maxHp: 100, role: 'tank', alive: true },
    { id: 'dead1', hp: 0, maxHp: 100, role: 'healer', alive: false },
    { id: 'full1', hp: 100, maxHp: 100, role: 'tank', alive: true },
  ]);
  assert.equal(r.ok, true);
  assert.equal(r.target.id, 'tank1');
  assert.equal(r.target.urgent, true);
  assert.equal(r.ranked.length, 2);
});

ok('fail-closed on sparse arrays and getters', () => {
  const sparse = [{ id: 'a', hp: 10, maxHp: 100, role: 'dps', alive: true }, ,];
  assert.equal(selectHealTarget(sparse).ok, false);
  const evil = { hp: 50, maxHp: 100 };
  Object.defineProperty(evil, 'pos', { get() { return { x: 0, z: 0 }; } });
  assert.equal(computeSteeringVector(evil, { x: 0, z: 0 }, 'ENGAGE').ok, false);
});

console.log(`ai_squad_tactics_v1 QA: ${pass}/5 PASS`);
