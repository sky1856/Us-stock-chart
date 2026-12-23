/**
 * audit_act1_to_act2_economy_gemini.mjs
 *
 * 일감 11: 1막→2막 경제 인플레이션 점검기 (장비·골드·강화비)
 * - 기존 3번(act2_loot_balance_gemini.js), 6번(act2_equipment_affix_gemini.js),
 *   8번(act2_save_migration_gemini.js) 실제 모듈 연동 점검
 * - 1) 1막 졸업 → 2막 초입 → 2막 중반 실버(골드) 수급/소모 균형 점검
 * - 2) 분해 무한 증식 루프 탐지 (0건 보장)
 * - 3) 비정상 강화 비용 스파이크 검출 (+0 → +10 단계별 비율 검사)
 * - 4) V1 → V2 세이브 마이그레이션 재화 보존성 검증
 */

import * as LOOT from '../src/rpg/act2_loot_balance_gemini.js';
import * as AFFIX from '../src/rpg/act2_equipment_affix_gemini.js';
import * as MIG from '../src/rpg/act2_save_migration_gemini.js';

export const MODULE_ID = 'audit_act1_to_act2_economy_gemini';
export const MODULE_VERSION = '1.0.0';

export const ENHANCE_COSTS = Object.freeze([
  0,    // +0
  45,   // +1
  90,   // +2
  170,  // +3
  310,  // +4
  540,  // +5
  920,  // +6
  1520, // +7
  2450, // +8
  3850, // +9
  5900, // +10
]);

export const MIN_BUY_PRICES_BY_RARITY = Object.freeze({
  common: 60,
  magic: 150,
  rare: 360,
  epic: 850,
  legendary: 1800,
});

export function auditSalvageArbitrage(rarityRules = AFFIX.RARITY_RULES, buyPrices = MIN_BUY_PRICES_BY_RARITY) {
  const loops = [];
  const checked = [];
  for (const rarity of Object.keys(rarityRules)) {
    const rule = rarityRules[rarity];
    const buyPrice = buyPrices[rarity];
    if (typeof buyPrice !== 'number' || !Number.isFinite(buyPrice) || buyPrice <= 0) {
      loops.push({ rarity, reason: 'invalid_buy_price', buyPrice, salvageSilver: rule.salvageSilver });
      continue;
    }
    const ratio = rule.salvageSilver / buyPrice;
    checked.push({ rarity, buyPrice, salvageSilver: rule.salvageSilver, recoveryRatio: Math.round(ratio * 1000) / 1000 });
    if (rule.salvageSilver >= buyPrice) {
      loops.push({ rarity, reason: 'salvage_gte_buy_price', buyPrice, salvageSilver: rule.salvageSilver, netGain: rule.salvageSilver - buyPrice });
    }
  }
  return Object.freeze({
    ok: loops.length === 0,
    loopCount: loops.length,
    loops: Object.freeze(loops),
    checked: Object.freeze(checked),
  });
}

export function auditEnhancementSpikes(costs = ENHANCE_COSTS, maxStepMultiplier = 2.6) {
  if (!Array.isArray(costs) || costs.length < 2) {
    throw new RangeError('costs must be an array with at least 2 entries');
  }
  const spikes = [];
  const ratios = [];
  for (let i = 1; i < costs.length; i++) {
    const prev = costs[i - 1];
    const curr = costs[i];
    if (typeof curr !== 'number' || !Number.isFinite(curr) || curr < 0) {
      spikes.push({ level: i, reason: 'invalid_cost', prev, curr });
      continue;
    }
    if (curr < prev) {
      spikes.push({ level: i, reason: 'non_monotonic_drop', prev, curr });
    }
    if (prev > 0) {
      const ratio = curr / prev;
      ratios.push({ from: i - 1, to: i, prev, curr, ratio: Math.round(ratio * 1000) / 1000 });
      if (ratio > maxStepMultiplier) {
        spikes.push({ level: i, reason: 'spike_exceeds_limit', prev, curr, ratio: Math.round(ratio * 1000) / 1000 });
      }
    }
  }
  return Object.freeze({
    ok: spikes.length === 0,
    spikeCount: spikes.length,
    maxStepMultiplier,
    spikes: Object.freeze(spikes),
    ratios: Object.freeze(ratios),
  });
}

export function simulateStageEconomy() {
  const act1NormalAvg = (LOOT.ACT1_BASELINE.normal.silverMin + LOOT.ACT1_BASELINE.normal.silverMax) * 0.5;
  const act2NormalAvg = (LOOT.ACT2_LOOT_TABLES.normal.silverMin + LOOT.ACT2_LOOT_TABLES.normal.silverMax) * 0.5;
  const act2EliteAvg = (LOOT.ACT2_LOOT_TABLES.elite.silverMin + LOOT.ACT2_LOOT_TABLES.elite.silverMax) * 0.5;

  const stages = [
    {
      stage: 'act1_grad',
      kills: 40,
      avgKillSilver: act1NormalAvg,
      dropChance: LOOT.ACT1_BASELINE.normal.dropChance,
      avgSalvage: AFFIX.RARITY_RULES.common.salvageSilver * 0.7 + AFFIX.RARITY_RULES.magic.salvageSilver * 0.3,
      potionSpend: 180,
      repairSpend: 90,
      enhanceSpend: ENHANCE_COSTS[1] + ENHANCE_COSTS[2],
    },
    {
      stage: 'act2_entry',
      kills: 50,
      avgKillSilver: act2NormalAvg,
      dropChance: LOOT.ACT2_LOOT_TABLES.normal.dropChance,
      avgSalvage: AFFIX.RARITY_RULES.common.salvageSilver * 0.55 + AFFIX.RARITY_RULES.magic.salvageSilver * 0.35 + AFFIX.RARITY_RULES.rare.salvageSilver * 0.1,
      potionSpend: 340,
      repairSpend: 160,
      enhanceSpend: ENHANCE_COSTS[3] + ENHANCE_COSTS[4],
    },
    {
      stage: 'act2_mid',
      kills: 60,
      avgKillSilver: act2NormalAvg * 0.8 + act2EliteAvg * 0.2,
      dropChance: 0.44,
      avgSalvage: AFFIX.RARITY_RULES.magic.salvageSilver * 0.45 + AFFIX.RARITY_RULES.rare.salvageSilver * 0.4 + AFFIX.RARITY_RULES.epic.salvageSilver * 0.15,
      potionSpend: 520,
      repairSpend: 240,
      enhanceSpend: ENHANCE_COSTS[5] + ENHANCE_COSTS[6],
    },
  ].map((s) => {
    const grossKillSilver = s.kills * s.avgKillSilver;
    const grossSalvageSilver = s.kills * s.dropChance * s.avgSalvage;
    const totalIncome = grossKillSilver + grossSalvageSilver;
    const totalOutflow = s.potionSpend + s.repairSpend + s.enhanceSpend;
    const netSilver = totalIncome - totalOutflow;
    return Object.freeze({
      stage: s.stage,
      totalIncome: Math.round(totalIncome * 100) / 100,
      totalOutflow: Math.round(totalOutflow * 100) / 100,
      netSilver: Math.round(netSilver * 100) / 100,
      sustainabilityRatio: Math.round((totalIncome / totalOutflow) * 1000) / 1000,
    });
  });

  const allSustainable = stages.every((s) => s.sustainabilityRatio >= 1.0 && s.sustainabilityRatio <= 3.5);
  return Object.freeze({
    ok: allSustainable,
    stages: Object.freeze(stages),
  });
}

export function auditSaveMigrationCurrency() {
  const sampleV1 = {
    schemaVersion: 1,
    playerId: 'hero_audit_01',
    level: 10,
    silver: 1234,
    xp: 4500,
    inventory: [{ id: 'barnacle_blade', qty: 1 }],
    records: ['boss_azgorath_defeated'],
  };
  const migrated = MIG.migrateSaveV1ToV2(sampleV1);
  const silverBefore = sampleV1.silver;
  const silverAfter = migrated?.save?.silver ?? null;
  const targetVersion = migrated?.save?.schemaVersion ?? null;
  const ok = Boolean(migrated?.ok === true) && silverAfter === silverBefore && targetVersion === 2;
  return Object.freeze({
    ok,
    silverBefore,
    silverAfter,
    migratedOk: migrated?.ok ?? false,
    targetVersion,
    error: migrated?.error ?? null,
  });
}

export function runFullEconomyAudit() {
  const salvage = auditSalvageArbitrage();
  const enhance = auditEnhancementSpikes();
  const stages = simulateStageEconomy();
  const migration = auditSaveMigrationCurrency();

  const ok = salvage.ok && enhance.ok && stages.ok && migration.ok;
  return Object.freeze({
    module: MODULE_ID,
    version: MODULE_VERSION,
    ok,
    salvage,
    enhance,
    stages,
    migration,
  });
}

const isCli = import.meta.url === `file://${process.argv[1]}`;
if (isCli) {
  const report = runFullEconomyAudit();
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exit(1);
}
