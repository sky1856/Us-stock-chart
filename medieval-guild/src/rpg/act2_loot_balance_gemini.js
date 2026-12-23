// act2_loot_balance_gemini.js
// Act 2 drop table, XP, gold/silver economy & Monte Carlo balance simulator.
// Pure ES module: import 0, DOM 0, Math.random 0, deterministic seeded PRNG (Mulberry32).
// Numbers are test hypotheses (not yet runtime/balance-verified in live game).

export const MODULE_ID = 'act2_loot_balance_gemini';
export const MODULE_VERSION = '1.0.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  kind: 'pure',
  deps: Object.freeze([]),
});

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa',
  integration: 'not-verified',
  balance: 'hypothesis-only',
});

export const RARITY_ORDER = Object.freeze(['common', 'magic', 'rare', 'legendary']);

export const ACT1_BASELINE = Object.freeze({
  normal: Object.freeze({ xp: 45, silverMin: 12, silverMax: 24, dropChance: 0.32 }),
  elite: Object.freeze({ xp: 165, silverMin: 55, silverMax: 95, dropChance: 0.78 }),
  boss: Object.freeze({ xp: 680, silverMin: 260, silverMax: 420, dropChance: 1.0 }),
});

export const ACT2_LOOT_TABLES = Object.freeze({
  normal: Object.freeze({
    tier: 'normal',
    xp: 78,
    silverMin: 22,
    silverMax: 44,
    dropChance: 0.36,
    guaranteedRolls: 0,
    maxRolls: 1,
    rarityWeights: Object.freeze({ common: 62, magic: 26, rare: 10.5, legendary: 1.5 }),
    poolIds: Object.freeze(['gray_salt_pouch', 'salted_ration', 'barnacle_blade', 'tide_buckler', 'brine_tonic']),
  }),
  elite: Object.freeze({
    tier: 'elite',
    xp: 270,
    silverMin: 95,
    silverMax: 165,
    dropChance: 0.85,
    guaranteedRolls: 1,
    maxRolls: 2,
    rarityWeights: Object.freeze({ common: 25, magic: 40, rare: 28, legendary: 7 }),
    poolIds: Object.freeze(['salt_executioner_axe', 'coral_ward', 'harbor_signet', 'salted_ration', 'abyss_shard']),
  }),
  boss: Object.freeze({
    tier: 'boss',
    xp: 1120,
    silverMin: 440,
    silverMax: 720,
    dropChance: 1.0,
    guaranteedRolls: 2,
    maxRolls: 3,
    rarityWeights: Object.freeze({ common: 0, magic: 22, rare: 48, legendary: 30 }),
    poolIds: Object.freeze(['archbishop_censer', 'drowned_mitre', 'tide_mother_core', 'warden_halberd', 'salt_relic']),
  }),
});

const MAX_SIM_RUNS = 200000;
const fail = (reason) => Object.freeze({ ok: false, reason });

function snapshot(obj, keys) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const proto = Object.getPrototypeOf(obj);
  if (proto !== Object.prototype && proto !== null) return null;
  const out = {};
  for (const k of keys) {
    const d = Object.getOwnPropertyDescriptor(obj, k);
    if (!d) { out[k] = undefined; continue; }
    if (!('value' in d)) return null;
    out[k] = d.value;
  }
  return out;
}

export function createSeededRng(seed = 1) {
  if (!Number.isSafeInteger(seed)) throw new TypeError('seed must be a safe integer');
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function expectedRarityShares(weights) {
  const w = snapshot(weights, RARITY_ORDER);
  if (!w) return fail('malformed-weights');
  let total = 0;
  for (const r of RARITY_ORDER) {
    const v = w[r];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return fail('invalid-weight');
    total += v;
  }
  if (total <= 0) return fail('zero-total-weight');
  const shares = {};
  for (const r of RARITY_ORDER) shares[r] = Number((w[r] / total).toFixed(6));
  return Object.freeze({ ok: true, total, shares: Object.freeze(shares) });
}

function rollRarity(weights, total, rand) {
  let cursor = rand() * total;
  for (const r of RARITY_ORDER) {
    cursor -= weights[r];
    if (cursor <= 0 && weights[r] > 0) return r;
  }
  for (let i = RARITY_ORDER.length - 1; i >= 0; i -= 1) {
    if (weights[RARITY_ORDER[i]] > 0) return RARITY_ORDER[i];
  }
  return 'common';
}

export function rollSingleKill(tier, seed = 1, customTable = null) {
  const rng = typeof seed === 'function' ? seed : createSeededRng(seed);
  const table = customTable === null
    ? (typeof tier === 'string' && Object.hasOwn(ACT2_LOOT_TABLES, tier) ? ACT2_LOOT_TABLES[tier] : null)
    : snapshot(customTable, ['tier', 'xp', 'silverMin', 'silverMax', 'dropChance', 'guaranteedRolls', 'maxRolls', 'rarityWeights', 'poolIds']);
  if (!table) return fail('unknown-tier-or-table');
  const wRes = expectedRarityShares(table.rarityWeights);
  if (!wRes.ok) return wRes;
  if (!Array.isArray(table.poolIds) || table.poolIds.length === 0) return fail('empty-item-pool');

  const silverSpan = table.silverMax - table.silverMin;
  if (!Number.isFinite(silverSpan) || silverSpan < 0 || !Number.isFinite(table.silverMin) || table.silverMin < 0) {
    return fail('invalid-silver-range');
  }
  if (!Number.isFinite(table.dropChance) || table.dropChance < 0 || table.dropChance > 1) {
    return fail('invalid-drop-chance');
  }

  const silver = Math.round(table.silverMin + rng() * silverSpan);
  const items = [];
  const rolls = table.guaranteedRolls + (rng() < table.dropChance && table.maxRolls > table.guaranteedRolls ? 1 : 0);
  for (let i = 0; i < rolls; i += 1) {
    const rarity = rollRarity(table.rarityWeights, wRes.total, rng);
    const itemId = table.poolIds[Math.floor(rng() * table.poolIds.length)];
    items.push(Object.freeze({ itemId, rarity }));
  }
  return Object.freeze({ ok: true, tier: table.tier, xp: table.xp, silver, items: Object.freeze(items) });
}

export function simulateAct2Loot(rawOptions = {}) {
  const opt = snapshot(rawOptions, ['tier', 'runs', 'seed']);
  if (!opt) return fail('malformed-options');
  const tier = opt.tier;
  const runs = opt.runs === undefined ? 10000 : opt.runs;
  const seed = opt.seed === undefined ? 20261223 : opt.seed;
  if (typeof tier !== 'string' || !Object.hasOwn(ACT2_LOOT_TABLES, tier)) return fail('unknown-tier');
  if (!Number.isSafeInteger(runs) || runs < 1 || runs > MAX_SIM_RUNS) return fail('invalid-runs');
  if (!Number.isSafeInteger(seed)) return fail('invalid-seed');

  const table = ACT2_LOOT_TABLES[tier];
  const wRes = expectedRarityShares(table.rarityWeights);
  if (!wRes.ok) return wRes;
  const rng = createSeededRng(seed);

  let totalXp = 0;
  let totalSilver = 0;
  let totalItems = 0;
  let killsWithDrop = 0;
  const rarityCounts = { common: 0, magic: 0, rare: 0, legendary: 0 };

  for (let i = 0; i < runs; i += 1) {
    const k = rollSingleKill(tier, rng, null);
    totalXp += k.xp;
    totalSilver += k.silver;
    if (k.items.length > 0) killsWithDrop += 1;
    totalItems += k.items.length;
    for (const it of k.items) rarityCounts[it.rarity] += 1;
  }

  const rarityObserved = {};
  for (const r of RARITY_ORDER) {
    rarityObserved[r] = totalItems > 0 ? Number((rarityCounts[r] / totalItems).toFixed(6)) : 0;
  }

  return Object.freeze({
    ok: true,
    tier,
    runs,
    seed,
    avgXp: Number((totalXp / runs).toFixed(3)),
    avgSilver: Number((totalSilver / runs).toFixed(3)),
    dropRatePerKill: Number((killsWithDrop / runs).toFixed(6)),
    avgItemsPerKill: Number((totalItems / runs).toFixed(6)),
    totalItems,
    rarityCounts: Object.freeze(rarityCounts),
    rarityObserved: Object.freeze(rarityObserved),
    rarityExpected: wRes.shares,
  });
}

export function compareActProgression() {
  const tiers = Object.keys(ACT1_BASELINE);
  const rows = {};
  let maxSilverRatio = 0;
  let maxXpRatio = 0;
  for (const t of tiers) {
    const a1 = ACT1_BASELINE[t];
    const a2 = ACT2_LOOT_TABLES[t];
    const a1SilverAvg = (a1.silverMin + a1.silverMax) / 2;
    const a2SilverAvg = (a2.silverMin + a2.silverMax) / 2;
    const xpRatio = Number((a2.xp / a1.xp).toFixed(3));
    const silverRatio = Number((a2SilverAvg / a1SilverAvg).toFixed(3));
    if (xpRatio > maxXpRatio) maxXpRatio = xpRatio;
    if (silverRatio > maxSilverRatio) maxSilverRatio = silverRatio;
    rows[t] = Object.freeze({
      xpRatio,
      silverRatio,
      a1Xp: a1.xp,
      a2Xp: a2.xp,
      a1SilverAvg,
      a2SilverAvg,
      inGuardrail: xpRatio >= 1.4 && xpRatio <= 2.2 && silverRatio >= 1.4 && silverRatio <= 2.2,
    });
  }
  const allInGuardrail = tiers.every((t) => rows[t].inGuardrail);
  return Object.freeze({
    ok: true,
    allInGuardrail,
    maxXpRatio,
    maxSilverRatio,
    tiers: Object.freeze(rows),
  });
}
