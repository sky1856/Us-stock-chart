import assert from 'node:assert/strict';
import {
  MODULE_ID,
  VERSION,
  BOSS_MAX_HP,
  createFatherBossState,
  stepFatherBoss,
  attemptDawnPurify,
} from '../modules/ai_boss_father_v1.js';

let pass = 0;
function ok(name, fn) {
  fn();
  pass += 1;
}

ok('initial state and metadata', () => {
  assert.equal(MODULE_ID, 'ai_boss_father_v1');
  assert.equal(VERSION, '1.0.0');
  const r = createFatherBossState(123);
  assert.equal(r.ok, true);
  assert.equal(r.state.phase, 1);
  assert.equal(r.state.hp, BOSS_MAX_HP);
});

ok('phase 1 blocks purify', () => {
  const s = createFatherBossState(1).state;
  const r = attemptDawnPurify(s, { weaponId: 'dawn_greatsword', weaponLevel: 45, flameAuraActive: true });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'PURIFY_NOT_AVAILABLE_PHASE_1');
});

ok('phase 2 dark_wave opens purify window and 3 hits purify boss', () => {
  let s = createFatherBossState(99).state;
  s = stepFatherBoss(s, { dt: 0.1, engage: true }).state;
  assert.equal(s.activePattern, 'cleave_fan');
  // Transition into phase 2
  const tr = stepFatherBoss(s, { dt: 0.1, damageTaken: 6000 });
  assert.equal(tr.state.phase, 2);
  assert.equal(tr.state.fsm, 'PhaseTransition');
  s = tr.state;
  // Advance past transition -> cleave_fan -> dark_wave
  s = stepFatherBoss(s, { dt: 1.6 }).state; // Telegraph cleave_fan
  s = stepFatherBoss(s, { dt: 1.2 }).state; // Execute cleave_fan
  s = stepFatherBoss(s, { dt: 0.4 }).state; // Recover cleave_fan
  s = stepFatherBoss(s, { dt: 1.3 }).state; // Telegraph dark_wave
  assert.equal(s.activePattern, 'dark_wave');
  s = stepFatherBoss(s, { dt: 1.4 }).state; // Execute dark_wave
  const openRes = stepFatherBoss(s, { dt: 0.6 }); // Recover dark_wave -> purify window open
  assert.equal(openRes.state.purifyWindowOpen, true);
  assert.equal(openRes.events.includes('PURIFY_WINDOW_OPEN'), true);

  // Wrong level rejected
  const low = attemptDawnPurify(openRes.state, { weaponId: 'dawn_greatsword', weaponLevel: 44, flameAuraActive: true });
  assert.equal(low.ok, false);
  assert.equal(low.reason, 'WEAPON_LEVEL_TOO_LOW');

  // 1st valid purify
  const p1 = attemptDawnPurify(openRes.state, { weaponId: 'dawn_greatsword', weaponLevel: 45, flameAuraActive: true });
  assert.equal(p1.ok, true);
  assert.equal(p1.state.purifyProgress, 1);
  assert.equal(p1.state.fsm, 'Staggered');

  // Simulate 2 more purify hits
  const s2 = { ...p1.state, fsm: 'Recover', purifyWindowOpen: true };
  const p2 = attemptDawnPurify(s2, { weaponId: 'dawn_greatsword', weaponLevel: 45, flameAuraActive: true });
  const s3 = { ...p2.state, fsm: 'Recover', purifyWindowOpen: true };
  const p3 = attemptDawnPurify(s3, { weaponId: 'dawn_greatsword', weaponLevel: 45, flameAuraActive: true });
  assert.equal(p3.purified, true);
  assert.equal(p3.state.outcome, 'purified_victory');
});

ok('fail-closed on getter', () => {
  const s = createFatherBossState(1).state;
  let called = 0;
  const evil = { weaponId: 'dawn_greatsword', flameAuraActive: true };
  Object.defineProperty(evil, 'weaponLevel', { get() { called += 1; return 45; } });
  const r = attemptDawnPurify(s, evil);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'ACCESSOR_FORBIDDEN');
  assert.equal(called, 0);
});

console.log(`ai_boss_father_v1 QA: ${pass}/4 PASS`);
