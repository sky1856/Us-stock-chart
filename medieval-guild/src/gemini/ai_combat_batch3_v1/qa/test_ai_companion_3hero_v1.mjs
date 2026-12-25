import assert from 'node:assert/strict';
import { planCompanionActions } from '../modules/ai_companion_3hero_v1.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('Assigns distinct role actions and triggers mage heal when hero is low HP', () => {
  const r = planCompanionActions({
    heroRole: 'warrior',
    heroHpRatio: 0.4,
    focusTargetId: 'boss_1', focusTargetAlive: true,
    companions: [
      { id: 'c_mage', role: 'mage', hp: 100, maxHp: 100 },
      { id: 'c_rogue', role: 'rogue', hp: 100, maxHp: 100 },
      { id: 'c_ranger', role: 'ranger', hp: 20, maxHp: 100 },
    ],
  });
  assert.equal(r.ok, true);
  assert.equal(r.uniqueRoleCount, 4);
  assert.equal(r.actions.find((a) => a.companionId === 'c_mage').action, 'HEAL_HERO');
  assert.equal(r.actions.find((a) => a.companionId === 'c_rogue').action, 'FLANK_STRIKE');
  assert.equal(r.actions.find((a) => a.companionId === 'c_ranger').action, 'RETREAT');
});

test('Rejects duplicate hero/companion roles', () => {
  const r = planCompanionActions({
    heroRole: 'ranger',
    companions: [{ id: 'c1', role: 'ranger', hp: 100, maxHp: 100 }],
  });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'DUPLICATE_HERO_ROLE');
});

test('Rejects sparse arrays and throwing getters fail-closed', () => {
  const sparse = [];
  sparse.length = 1;
  assert.equal(planCompanionActions({ heroRole: 'warrior', companions: sparse }).ok, false);
  const bad = {};
  Object.defineProperty(bad, 'role', { get() { throw new Error('boom'); } });
  assert.equal(planCompanionActions({ heroRole: 'warrior', companions: [bad] }).ok, false);
});

console.log(`AI_COMPANION_3HERO_V1_QA_TOTAL: ${passed}/3 PASS`);
