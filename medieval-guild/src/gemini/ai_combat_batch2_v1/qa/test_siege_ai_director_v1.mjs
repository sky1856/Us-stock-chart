import assert from 'node:assert/strict';
import {
  MAX_SIEGE_UNITS,
  TACTICAL_SLOW_FACTOR,
  getClassCounterMultiplier,
  planSiegeOrders,
} from '../modules/siege_ai_director_v1.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('Class counter triangle and siege engine bonus match spec', () => {
  assert.equal(getClassCounterMultiplier('infantry', 'archer').multiplier, 1.25);
  assert.equal(getClassCounterMultiplier('archer', 'cavalry').multiplier, 1.25);
  assert.equal(getClassCounterMultiplier('cavalry', 'infantry').multiplier, 1.25);
  assert.equal(getClassCounterMultiplier('siege_engine', 'wall_gate').multiplier, 2.0);
  assert.equal(getClassCounterMultiplier('constructor', 'infantry').ok, false);
});

test('Handles 40-unit outer siege deterministically with 0.2x tactical slow', () => {
  const units = [];
  for (let i = 0; i < 20; i += 1) {
    units.push({ id: `a${i}`, team: 'ally', unitClass: i === 0 ? 'siege_engine' : (i === 1 ? 'healer' : 'infantry'), hp: i === 2 ? 20 : 100, maxHp: 100, lane: 'center_gate' });
    units.push({ id: `e${i}`, team: 'enemy', unitClass: i % 2 === 0 ? 'archer' : 'cavalry', hp: 100, maxHp: 100, lane: 'center_gate' });
  }
  assert.equal(units.length, MAX_SIEGE_UNITS);
  const r = planSiegeOrders({ phase: 'outer_siege', tacticalSlow: true, seed: 2026, units });
  assert.equal(r.ok, true);
  assert.equal(r.timeScale, TACTICAL_SLOW_FACTOR);
  assert.equal(r.orders.find((o) => o.unitId === 'a0').action, 'SIEGE_WALL');
  assert.equal(r.orders.find((o) => o.unitId === 'a1').action, 'HEAL');
  assert.equal(r.orders.find((o) => o.unitId === 'a2').action, 'RETREAT');
});

test('Assigns FLANK to cavalry during courtyard skirmish', () => {
  const units = [
    { id: 'c1', team: 'ally', unitClass: 'cavalry', hp: 100, maxHp: 100, lane: 'left_gate' },
    { id: 'e1', team: 'enemy', unitClass: 'infantry', hp: 100, maxHp: 100, lane: 'left_gate' },
  ];
  const r = planSiegeOrders({ phase: 'courtyard_skirmish', tacticalSlow: false, seed: 7, units });
  assert.equal(r.ok, true);
  assert.equal(r.orders.find((o) => o.unitId === 'c1').action, 'FLANK');
});

test('Rejects >40 units, sparse arrays, and throwing getters', () => {
  const tooMany = Array.from({ length: 41 }, (_, i) => ({ id: `u${i}`, team: 'ally', unitClass: 'infantry', hp: 100, maxHp: 100 }));
  assert.equal(planSiegeOrders({ units: tooMany }).reason, 'UNIT_CAP_EXCEEDED');
  const sparse = [];
  sparse.length = 1;
  assert.equal(planSiegeOrders({ units: sparse }).ok, false);
  const bad = {};
  Object.defineProperty(bad, 'id', { get() { throw new Error('boom'); } });
  assert.equal(planSiegeOrders({ units: [bad] }).ok, false);
});

console.log(`SIEGE_AI_DIRECTOR_V1_QA_TOTAL: ${passed}/4 PASS`);
