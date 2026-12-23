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

// --- DOT #573 실반례 회귀 테스트 ---

test('regression: expectedRarityShares fails closed when total overflows to Infinity', () => {
  const allMax = {
    common: Number.MAX_VALUE,
    magic: Number.MAX_VALUE,
    rare: Number.MAX_VALUE,
    legendary: Number.MAX_VALUE,
  };
  const res = mod.expectedRarityShares(allMax);
  assert.equal(res.ok, false);
  assert.equal(res.shares, undefined);
  assert.equal(mod.expectedRarityShares({ common: Number.MAX_VALUE, magic: Number.MAX_VALUE, rare: 0, legendary: 0 }).ok, false);
});

test('regression: customTable rejects negative/non-finite xp, malformed rolls and unbounded seed', () => {
  const base = mod.ACT2_LOOT_TABLES.normal;
  assert.equal(mod.rollSingleKill(null, 1, { ...base, xp: -5 }).ok, false);
  assert.equal(mod.rollSingleKill(null, 1, { ...base, xp: Number.NaN }).ok, false);
  assert.equal(mod.rollSingleKill(null, 1, { ...base, xp: Number.POSITIVE_INFINITY }).ok, false);
  assert.equal(mod.rollSingleKill(null, 1, { ...base, xp: '78' }).ok, false);

  // 무한 roll loop로 이어질 수 있는 guaranteedRolls/maxRolls 값 차단
  assert.equal(mod.rollSingleKill(null, 1, { ...base, guaranteedRolls: 1e9, maxRolls: 1e9 }).ok, false);
  assert.equal(mod.rollSingleKill(null, 1, { ...base, guaranteedRolls: -1, maxRolls: 1 }).ok, false);
  assert.equal(mod.rollSingleKill(null, 1, { ...base, guaranteedRolls: 0.5, maxRolls: 1 }).ok, false);
  assert.equal(mod.rollSingleKill(null, 1, { ...base, guaranteedRolls: 2, maxRolls: 1 }).ok, false);
  assert.equal(mod.rollSingleKill(null, 1, { ...base, guaranteedRolls: 0, maxRolls: Number.MAX_SAFE_INTEGER }).ok, false);

  // seed는 0..0xffffffff 유한 정수만 허용
  assert.equal(mod.rollSingleKill(null, -1, base).ok, false);
  assert.equal(mod.rollSingleKill(null, 1.5, base).ok, false);
  assert.equal(mod.rollSingleKill(null, Number.NaN, base).ok, false);
  assert.equal(mod.rollSingleKill(null, Number.POSITIVE_INFINITY, base).ok, false);
  assert.equal(mod.rollSingleKill(null, 0x100000000, base).ok, false);
  assert.equal(mod.rollSingleKill(null, 0xffffffff, base).ok, true);
  assert.equal(mod.simulateAct2Loot({ tier: 'normal', runs: 10, seed: 0x100000000 }).ok, false);
  assert.equal(mod.simulateAct2Loot({ tier: 'normal', runs: 10, seed: -5 }).ok, false);
});

test('regression: nested customTable getters are rejected without executing and pool entries are validated', () => {
  const base = mod.ACT2_LOOT_TABLES.normal;
  let ran = 0;
  const pool = ['gray_salt_pouch'];
  Object.defineProperty(pool, '0', {
    enumerable: true,
    get() {
      ran += 1;
      throw new Error('pool getter must not run');
    },
  });
  const poolTable = { ...base, poolIds: pool };
  const res = mod.rollSingleKill(null, 1, poolTable);
  assert.equal(res.ok, false);
  assert.equal(ran, 0);

  const evilWeights = { magic: 10, rare: 0, legendary: 0 };
  Object.defineProperty(evilWeights, 'common', {
    enumerable: true,
    get() {
      ran += 1;
      throw new Error('weight getter must not run');
    },
  });
  const wTable = { ...base, rarityWeights: evilWeights };
  assert.equal(mod.rollSingleKill(null, 1, wTable).ok, false);
  assert.equal(ran, 0);

  // poolIds 항목은 비어있지 않은 문자열만 허용
  assert.equal(mod.rollSingleKill(null, 1, { ...base, poolIds: [''] }).ok, false);
  assert.equal(mod.rollSingleKill(null, 1, { ...base, poolIds: [123] }).ok, false);
  assert.equal(mod.rollSingleKill(null, 1, { ...base, poolIds: ['ok_item'] }).ok, true);
  // 중첩 프로토타입 오염 키 거부(JSON.parse로 own '__proto__' 키를 가진 객체 생성)
  const pollutedNested = { ...base, rarityWeights: JSON.parse('{"common":0,"magic":10,"rare":0,"legendary":0,"__proto__":{"x":1}}') };
  assert.equal(mod.rollSingleKill(null, 1, pollutedNested).ok, false);
});

test('Zero Math.random in source file', () => {
  const src = fs.readFileSync(path.resolve(__dirname, '../src/rpg/act2_loot_balance_gemini.js'), 'utf8');
  assert.equal(/Math\.random\s*\(/.test(src), false);
});

// --- DOT #573 2차 반례 회귀 테스트 (외부 RNG callback fail-closed·silver 상한·output invariant) ---

test('regression: external RNG callback returning NaN/1/out-of-range/throwing fails closed', () => {
  const badRngs = [
    () => Number.NaN,
    () => 1,
    () => 1.5,
    () => -0.1,
    () => Number.POSITIVE_INFINITY,
    () => '0.5',
    () => undefined,
    () => { throw new Error('rng boom'); },
  ];
  for (const rng of badRngs) {
    const res = mod.rollSingleKill('boss', rng);
    assert.equal(res.ok, false, `expected fail-closed for rng=${String(rng)}`);
    assert.equal(res.silver, undefined);
    assert.equal(res.items, undefined);
  }
  // 유효한 draw 뒤에 범위 밖 draw가 나와도 즉시 fail-closed(부분 결과 반환 금지)
  let calls = 0;
  const lateBad = () => {
    calls += 1;
    return calls <= 2 ? 0.5 : Number.NaN;
  };
  assert.equal(mod.rollSingleKill('boss', lateBad).ok, false);
});

test('regression: valid external RNG yields finite silver/xp and defined itemId output invariant', () => {
  const res = mod.rollSingleKill('boss', () => 0.5);
  assert.equal(res.ok, true);
  assert.equal(res.tier, 'boss');
  assert.ok(Number.isSafeInteger(res.silver) && res.silver >= 440 && res.silver <= 720);
  assert.ok(Number.isFinite(res.xp) && res.xp >= 0);
  assert.ok(res.items.length >= 2);
  for (const it of res.items) {
    assert.equal(typeof it.itemId, 'string');
    assert.ok(it.itemId.length > 0);
    assert.ok(mod.RARITY_ORDER.includes(it.rarity));
  }
  // 경계 draw(0)도 유효하며 첫 pool 항목을 선택한다
  const zero = mod.rollSingleKill('normal', () => 0);
  assert.equal(zero.ok, true);
  assert.equal(zero.items.length, 1);
  assert.equal(zero.items[0].itemId, mod.ACT2_LOOT_TABLES.normal.poolIds[0]);
});

test('regression: customTable silver ranges are bounded to safe finite cap (overflow rejected)', () => {
  const base = mod.ACT2_LOOT_TABLES.normal;
  assert.equal(mod.rollSingleKill(null, 1, { ...base, silverMin: 0, silverMax: Number.MAX_VALUE }).ok, false);
  assert.equal(mod.rollSingleKill(null, 1, { ...base, silverMin: 1e9 + 1, silverMax: 1e9 + 2 }).ok, false);
  assert.equal(mod.rollSingleKill(null, 1, { ...base, silverMin: 0, silverMax: 1e9 }).ok, true);
});

console.log(`\nALL PASSED: ${passed}/${passed}`);
