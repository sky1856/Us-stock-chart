// GEMINI 7번 일감 QA: 2막 대미지 공식 & 저항/치명타 전투 시뮬레이터 테스트 (Node v18 단독 실행).
// 실행: node medieval-guild/qa/test_act2_combat_damage_gemini.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MODULE_PATH = path.resolve(__dirname, '../src/rpg/act2_combat_damage_gemini.js');
const SOURCE = fs.readFileSync(MODULE_PATH, 'utf8');
const mod = await import(
  `data:text/javascript;base64,${Buffer.from(SOURCE, 'utf8').toString('base64')}`
);

const {
  MODULE_ID,
  MODULE_VERSION,
  BLOCK_META,
  COMBAT_LIMITS,
  DAMAGE_TYPES,
  calculateDamage,
  simulateCombatHits,
} = mod;

let passed = 0;
let total = 0;
function test(name, fn) {
  total += 1;
  fn();
  passed += 1;
  console.log(`PASS [${total}] ${name}`);
}

test('metadata alignment and purity (no import, no DOM, no Math.random)', () => {
  assert.equal(MODULE_ID, 'act2_combat_damage_gemini');
  assert.equal(BLOCK_META.id, MODULE_ID);
  assert.equal(BLOCK_META.version, MODULE_VERSION);
  assert.equal(BLOCK_META.kind, 'pure');
  assert.deepEqual(BLOCK_META.deps, []);
  assert.equal(/^\s*import\s+/m.test(SOURCE), false);
  assert.equal(/\bMath\.random\s*\(/.test(SOURCE), false);
  assert.equal(/\b(window|document|localStorage)\b/.test(SOURCE), false);
});

test('physical armor mitigation and armor penetration (flat + pct)', () => {
  const base = calculateDamage({ damageType: 'physical', baseDamage: 200, armor: 100 });
  assert.equal(base.ok, true);
  assert.equal(base.finalDamage, 100); // 200 * (100 / (100+100))

  const pen = calculateDamage({
    damageType: 'physical',
    baseDamage: 200,
    armor: 100,
    armorPenFlat: 50,
    armorPenPct: 0.5,
  });
  assert.equal(pen.ok, true);
  assert.equal(pen.effectiveArmor, 25); // (100-50)*0.5
  assert.equal(pen.finalDamage, 160); // 200 * (100 / 125)
});

test('elemental/holy/dark resistance cap (+75%) and resPen', () => {
  for (const type of DAMAGE_TYPES) {
    if (type === 'physical') continue;
    const capped = calculateDamage({ damageType: type, baseDamage: 100, resistance: 120 });
    assert.equal(capped.ok, true);
    assert.equal(capped.effectiveRes, COMBAT_LIMITS.maxRes);
    assert.equal(capped.finalDamage, 25);

    const pierced = calculateDamage({ damageType: type, baseDamage: 100, resistance: 120, resPen: 25 });
    assert.equal(pierced.ok, true);
    assert.equal(pierced.effectiveRes, 50); // capped 75 - 25 = 50
    assert.equal(pierced.finalDamage, 50);

    const vuln = calculateDamage({ damageType: type, baseDamage: 100, resistance: -80 });
    assert.equal(vuln.ok, true);
    assert.equal(vuln.effectiveRes, COMBAT_LIMITS.minRes);
    assert.equal(vuln.finalDamage, 150);
  }
});

test('zero baseDamage produces 0; positive tiny damage floors to 1', () => {
  const zero = calculateDamage({ damageType: 'fire', baseDamage: 0, resistance: 50 });
  assert.equal(zero.ok, true);
  assert.equal(zero.finalDamage, 0);

  const tiny = calculateDamage({ damageType: 'fire', baseDamage: 1, resistance: 75 });
  assert.equal(tiny.ok, true);
  assert.equal(tiny.finalDamage, 1);
});

test('crit multiplier and Monte Carlo convergence (10,000 hits) + determinism', () => {
  const params = {
    damageType: 'lightning',
    baseDamage: 150,
    resistance: 25,
    critRate: 0.3,
    critMultiplier: 2.0,
  };
  const sim1 = simulateCombatHits(params, { hits: 10000, seed: 20261223 });
  const sim2 = simulateCombatHits(params, { hits: 10000, seed: 20261223 });
  assert.equal(sim1.ok, true);
  assert.deepEqual(sim1, sim2);
  assert.equal(Math.abs(sim1.critRatio - 0.3) < 0.02, true);
  assert.equal(Math.abs(sim1.avgDamage - sim1.expectedDamage) / sim1.expectedDamage < 0.03, true);
});

test('fail-closed on division-by-zero armorK, negative, NaN, extreme values, throwing getter', () => {
  assert.equal(calculateDamage({ damageType: 'physical', baseDamage: 100, armorK: 0 }).ok, false);
  assert.equal(calculateDamage({ damageType: 'physical', baseDamage: 100, armorK: -10 }).ok, false);
  assert.equal(calculateDamage({ damageType: 'physical', baseDamage: -1 }).ok, false);
  assert.equal(calculateDamage({ damageType: 'physical', baseDamage: NaN }).ok, false);
  assert.equal(calculateDamage({ damageType: 'physical', baseDamage: Infinity }).ok, false);
  assert.equal(calculateDamage({ damageType: 'chaos', baseDamage: 100 }).ok, false);
  assert.equal(calculateDamage({ damageType: 'physical', baseDamage: 1e9 }).ok, false);
  assert.equal(calculateDamage({ damageType: 'physical', baseDamage: 100, critRate: 1.5 }).ok, false);
  assert.equal(calculateDamage({ damageType: 'physical', baseDamage: 100, critMultiplier: 0.5 }).ok, false);
  assert.equal(simulateCombatHits({ damageType: 'physical', baseDamage: 100 }, { hits: 0, seed: 1 }).ok, false);

  let ran = false;
  const evil = { damageType: 'physical' };
  Object.defineProperty(evil, 'baseDamage', {
    enumerable: true,
    get() {
      ran = true;
      throw new Error('boom');
    },
  });
  assert.equal(calculateDamage(evil).ok, false);
  assert.equal(ran, false);
});

console.log(`\nALL PASSED: ${passed}/${total}`);
