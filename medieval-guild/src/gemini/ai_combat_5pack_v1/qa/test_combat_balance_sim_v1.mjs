import assert from 'node:assert/strict';
import {
  MODULE_ID,
  VERSION,
  getLevelBaseline,
  simulateLevelBracket,
  runFullCurveAudit,
} from '../modules/combat_balance_sim_v1.js';

let pass = 0;
function ok(name, fn) {
  fn();
  pass += 1;
}

ok('metadata and baseline validity', () => {
  assert.equal(MODULE_ID, 'combat_balance_sim_v1');
  assert.equal(VERSION, '1.0.0');
  assert.equal(getLevelBaseline(0).ok, false);
  assert.equal(getLevelBaseline(51).ok, false);
  assert.equal(getLevelBaseline(1).ok, true);
  assert.equal(getLevelBaseline(50).ok, true);
});

ok('deterministic simulation output', () => {
  const r1 = simulateLevelBracket({ level: 10, trials: 40, seed: 777 });
  const r2 = simulateLevelBracket({ level: 10, trials: 40, seed: 777 });
  assert.equal(r1.ok, true);
  assert.deepEqual(r1, r2);
  assert.equal(Object.isFrozen(r1), true);
});

ok('oneshot and sponge anomaly detection', () => {
  const oneshot = simulateLevelBracket({ level: 1, trials: 20, playerDps: 999, monsterHp: 10 });
  assert.equal(oneshot.flags.includes('ONESHOT_RISK'), true);
  const sponge = simulateLevelBracket({ level: 20, trials: 20, playerDps: 1, monsterHp: 99999, playerHp: 99999 });
  assert.equal(sponge.flags.includes('SPONGE_RISK'), true);
});

ok('full Lv 1..50 curve audit completes', () => {
  const audit = runFullCurveAudit({ trials: 25, seed: 2026 });
  assert.equal(audit.ok, true);
  assert.equal(audit.checkedLevels, 50);
  assert.equal(audit.results.length, 50);
});

console.log(`combat_balance_sim_v1 QA: ${pass}/4 PASS`);
