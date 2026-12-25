import assert from 'node:assert/strict';
import {
  BOSS_MAX_HP,
  PHASE2_HP_RATIO,
  DAWN_RELIC_WEAPONS,
  createFatherBossState,
  stepFatherBoss,
  attemptDawnPurify,
  resolveDawnRelicWeapon,
} from '../modules/ai_boss_father_v1.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('Phase 2 transition threshold is aligned to 0.50', () => {
  assert.equal(PHASE2_HP_RATIO, 0.5);
  const init = createFatherBossState(1234);
  assert.equal(init.ok, true);
  // Drop to 52% HP -> still phase 1
  const s1 = stepFatherBoss(init.state, { dt: 0.1, damageTaken: BOSS_MAX_HP * 0.48, engage: true });
  assert.equal(s1.state.phase, 1);
  // Drop to 50% HP -> phase 2
  const s2 = stepFatherBoss(s1.state, { dt: 0.1, damageTaken: BOSS_MAX_HP * 0.02 });
  assert.equal(s2.state.phase, 2);
  assert.ok(s2.events.includes('ENTER_PHASE_2'));
});

test('All 4 Lv45 Dawn Relic weapons purify the boss', () => {
  const weapons = Object.keys(DAWN_RELIC_WEAPONS);
  assert.deepEqual(weapons.sort(), ['dawn_greatbow', 'dawn_greatstaff', 'dawn_greatsword', 'dawn_twinblades']);
  for (const weaponId of weapons) {
    let s = createFatherBossState(99).state;
    s = stepFatherBoss(s, { dt: 0.1, damageTaken: BOSS_MAX_HP * 0.5, engage: true }).state;
    // advance until purify window opens
    let safety = 0;
    while (!s.purifyWindowOpen && safety < 200) {
      s = stepFatherBoss(s, { dt: 0.25 }).state;
      safety += 1;
    }
    assert.equal(s.purifyWindowOpen, true);
    const res = attemptDawnPurify(s, { weaponId, weaponLevel: 45, flameAuraActive: true });
    assert.equal(res.ok, true);
    assert.equal(res.purifyHit, true);
    assert.equal(res.state.lastPurifyWeaponId, weaponId);
  }
});

test('Non-dawn weapons, prototype keys, and low level are rejected', () => {
  assert.equal(resolveDawnRelicWeapon('constructor'), null);
  assert.equal(resolveDawnRelicWeapon('__proto__'), null);
  let s = createFatherBossState(1).state;
  s = stepFatherBoss(s, { dt: 0.1, damageTaken: BOSS_MAX_HP * 0.5, engage: true }).state;
  let safety = 0;
  while (!s.purifyWindowOpen && safety < 200) {
    s = stepFatherBoss(s, { dt: 0.25 }).state;
    safety += 1;
  }
  assert.equal(attemptDawnPurify(s, { weaponId: 'iron_sword', weaponLevel: 45, flameAuraActive: true }).reason, 'WRONG_WEAPON');
  assert.equal(attemptDawnPurify(s, { weaponId: 'dawn_greatbow', weaponLevel: 44, flameAuraActive: true }).reason, 'WEAPON_LEVEL_TOO_LOW');
});

test('Getter and throwing Proxy inputs fail closed', () => {
  const s = createFatherBossState(7).state;
  const bad = {};
  Object.defineProperty(bad, 'weaponId', { get() { throw new Error('boom'); } });
  const r1 = attemptDawnPurify(s, bad);
  assert.equal(r1.ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  const r2 = stepFatherBoss(s, proxy);
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'PROXY_TRAP_ERROR');
});

console.log(`AI_BOSS_FATHER_V11_QA_TOTAL: ${passed}/4 PASS`);
