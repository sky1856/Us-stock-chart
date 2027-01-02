import assert from 'node:assert/strict';
import {
  computeCavalryFormationSlots,
  evaluateMountedAction,
} from '../modules/ai_mounted_cavalry_v1.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('Computes wedge, line, and column formation slots deterministically', () => {
  for (const f of ['wedge', 'line', 'column']) {
    const r = computeCavalryFormationSlots({ formation: f, count: 6, spacing: 2.5 });
    assert.equal(r.ok, true);
    assert.equal(r.slots.length, 6);
  }
});

test('Selects GALLOP_CHARGE when speed/range/cooldown allow, MOUNTED_SLASH up close', () => {
  const charge = evaluateMountedAction({ speed: 10, chargeCooldownRemaining: 0, distanceToTarget: 8 });
  assert.equal(charge.ok, true);
  assert.equal(charge.action, 'GALLOP_CHARGE');
  assert.ok(charge.damageMultiplier >= 1.4);

  const slash = evaluateMountedAction({ speed: 5, chargeCooldownRemaining: 2, distanceToTarget: 2 });
  assert.equal(slash.ok, true);
  assert.equal(slash.action, 'MOUNTED_SLASH');
});

test('Rejects invalid inputs and throwing getters fail-closed', () => {
  assert.equal(computeCavalryFormationSlots({ formation: 'circle', count: 4 }).ok, false);
  const bad = {};
  Object.defineProperty(bad, 'speed', { get() { throw new Error('boom'); } });
  assert.equal(evaluateMountedAction(bad).ok, false);
});

console.log(`AI_MOUNTED_CAVALRY_V1_QA_TOTAL: ${passed}/3 PASS`);
