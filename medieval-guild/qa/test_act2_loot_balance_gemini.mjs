// test_act2_loot_balance_gemini.mjs
// Unit, Monte Carlo (20,000 runs), and counterexample tests for Act 2 loot balance simulator.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
async function loadEsmJs(relPath) {
  const code = fs.readFileSync(path.resolve(__dirname, relPath), 'utf8');
  return import(`data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`);
}

const mod = await loadEsmJs('../src/rpg/act2_loot_balance_gemini.js');
let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`PASS [${passed}] ${name}`); };

test('Exports MODULE_ID, MODULE_VERSION, BLOCK_META cleanly', () => {
  assert.equal(mod.MODULE_ID, 'act2_loot_balance_gemini');
  assert.equal(mod.BLOCK_META.id, mod.MODULE_ID);
  assert.equal(mod.BLOCK_META.kind, 'pure');
  assert.deepEqual(mod.BLOCK_META.deps, []);
});

test('Act 1 -> Act 2 XP & silver ratios stay inside 1.4x..2.2x inflation guardrail', () => {
  const cmp = mod.compareActProgression();
  assert.equal(cmp.ok, true);
  assert.equal(cmp.allInGuardrail, true);
  console.log(`   ratios: normal(xp=${cmp.tiers.normal.xpRatio},ag=${cmp.tiers.normal.silverRatio}) elite(xp=${cmp.tiers.elite.xpRatio},ag=${cmp.tiers.elite.silverRatio}) boss(xp=${cmp.tiers.boss.xpRatio},ag=${cmp.tiers.boss.silverRatio})`);
});

test('20,000-run Monte Carlo normal simulation converges to expected rarity shares', () => {
  const s = mod.simulateAct2Loot({ tier: 'normal', runs: 20000, seed: 4242 });
  assert.equal(s.ok, true);
  assert.equal(s.runs, 20000);
  assert.ok(Math.abs(s.dropRatePerKill - 0.36) < 0.02, `dropRate drift: ${s.dropRatePerKill}`);
  assert.ok(Math.abs(s.rarityObserved.legendary - s.rarityExpected.legendary) < 0.01);
  assert.ok(Math.abs(s.rarityObserved.common - s.rarityExpected.common) < 0.025);
});

test('10,000-run Monte Carlo boss simulation guarantees >=2 drops and 0 common items', () => {
  const s = mod.simulateAct2Loot({ tier: 'boss', runs: 10000, seed: 7777 });
  assert.equal(s.ok, true);
  assert.equal(s.dropRatePerKill, 1.0);
  assert.ok(s.avgItemsPerKill >= 2.0 && s.avgItemsPerKill <= 3.0);
  assert.equal(s.rarityCounts.common, 0);
  assert.ok(Math.abs(s.rarityObserved.legendary - s.rarityExpected.legendary) < 0.015);
});

test('10,000-run Monte Carlo elite simulation matches expected silver range', () => {
  const s = mod.simulateAct2Loot({ tier: 'elite', runs: 10000, seed: 1337 });
  assert.equal(s.ok, true);
  assert.ok(s.avgSilver >= 125 && s.avgSilver <= 135, `avgSilver=${s.avgSilver}`);
  assert.equal(s.dropRatePerKill, 1.0);
});

test('Deterministic seed reproducibility across identical 5,000-run calls', () => {
  const a = mod.simulateAct2Loot({ tier: 'boss', runs: 5000, seed: 99999 });
  const b = mod.simulateAct2Loot({ tier: 'boss', runs: 5000, seed: 99999 });
  assert.deepEqual(a, b);
});

test('Invalid tier, runs (0/-1/huge), and non-integer seed fail-closed', () => {
  assert.equal(mod.simulateAct2Loot({ tier: 'mythic', runs: 100 }).ok, false);
  assert.equal(mod.simulateAct2Loot({ tier: 'normal', runs: 0 }).ok, false);
  assert.equal(mod.simulateAct2Loot({ tier: 'normal', runs: -10 }).ok, false);
  assert.equal(mod.simulateAct2Loot({ tier: 'normal', runs: 999999999 }).ok, false);
  assert.equal(mod.simulateAct2Loot({ tier: 'normal', runs: 100, seed: 1.5 }).ok, false);
});

test('Zero/negative/NaN weights and throwing getter options fail-closed', () => {
  assert.equal(mod.expectedRarityShares({ common: 0, magic: 0, rare: 0, legendary: 0 }).ok, false);
  assert.equal(mod.expectedRarityShares({ common: -1, magic: 10, rare: 0, legendary: 0 }).ok, false);
  assert.equal(mod.expectedRarityShares({ common: Number.NaN, magic: 10, rare: 0, legendary: 0 }).ok, false);
  const evil = {};
  Object.defineProperty(evil, 'tier', { enumerable: true, get() { throw new Error('boom'); } });
  assert.equal(mod.simulateAct2Loot(evil).ok, false);
});

test('Custom table validation rejects empty pool and reversed silver range', () => {
  const badPool = { ...mod.ACT2_LOOT_TABLES.normal, poolIds: [] };
  assert.equal(mod.rollSingleKill(null, 1, badPool).ok, false);
  const badSilver = { ...mod.ACT2_LOOT_TABLES.normal, silverMin: 50, silverMax: 10 };
  assert.equal(mod.rollSingleKill(null, 1, badSilver).ok, false);
});

test('Zero Math.random in source file', () => {
  const src = fs.readFileSync(path.resolve(__dirname, '../src/rpg/act2_loot_balance_gemini.js'), 'utf8');
  assert.equal(/Math\.random\s*\(/.test(src), false);
});

console.log(`\nALL PASSED: ${passed}/${passed}`);
