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
 *
 * ■ DOT 반례 보강 (fail-closed 감사)
 *   - 모든 비용·가격·환급값은 유한(finite) 수치 && >= 0 이어야 한다. NaN/음수/비수치는 violation.
 *   - 필수 rarity set(common·magic·rare·epic·legendary) 과 +0~+10(11단계) 강화 비용 완비를 강제한다.
 *   - 첫 비용(+0), 0→중간 0→큰 비용 스파이크, 스텝 배율 limit 유효성도 검사한다.
 *   - 빈 rules/prices/costs 입력도 ok:false 와 구체적 violations 를 반환한다.
 *   - 이 감사는 모듈 내 하드코딩 수치만 점검한다. 실제 상점 할인/제작/분해/재판매/강화/수수료·
 *     보상 반복과 마이그레이션 replay 는 미검증이므로 '무한 증식 0건'을 보장하지 않는다(가설).
 */

import * as LOOT from '../src/rpg/act2_loot_balance_gemini.js';
import * as AFFIX from '../src/rpg/act2_equipment_affix_gemini.js';
import * as MIG from '../src/rpg/act2_save_migration_gemini.js';

export const MODULE_ID = 'audit_act1_to_act2_economy_gemini';
export const MODULE_VERSION = '1.1.0';

export const REQUIRED_RARITIES = Object.freeze(['common', 'magic', 'rare', 'epic', 'legendary']);
export const ENHANCE_LEVEL_COUNT = 11; // +0 .. +10
export const ENHANCE_MAX_MULTIPLIER = 100;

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

export const VERIFICATION_SCOPE = Object.freeze({
  data: 'hardcoded-tables-only',
  integration: 'not-verified',
  device: 'not-verified',
  runtimeShopLoopsAudited: false,
  migrationReplayAudited: false,
});

const isNonNegFinite = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isPosFinite = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;

function isPlainRecord(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

/** own data property 만 읽는다(accessor/상속 키는 호출하지 않고 거부). */
function readOwnValue(obj, key) {
  if (!isPlainRecord(obj)) return { present: false, ok: false, value: undefined, reason: 'invalid_container' };
  const desc = Object.getOwnPropertyDescriptor(obj, key);
  if (!desc) return { present: false, ok: true, value: undefined, reason: null };
  if (!Object.prototype.hasOwnProperty.call(desc, 'value')) {
    return { present: true, ok: false, value: undefined, reason: 'accessor_not_allowed' };
  }
  return { present: true, ok: true, value: desc.value, reason: null };
}

export function auditSalvageArbitrage(rarityRules = AFFIX.RARITY_RULES, buyPrices = MIN_BUY_PRICES_BY_RARITY) {
  const loops = [];
  const violations = [];
  const checked = [];

  if (!isPlainRecord(rarityRules)) violations.push({ rarity: null, reason: 'invalid_rarity_rules_input' });
  if (!isPlainRecord(buyPrices)) violations.push({ rarity: null, reason: 'invalid_buy_prices_input' });
  if (!isPlainRecord(rarityRules) || !isPlainRecord(buyPrices)) {
    return Object.freeze({
      ok: false,
      loopCount: 0,
      loops: Object.freeze([]),
      violations: Object.freeze(violations),
      checked: Object.freeze([]),
      requiredRarities: REQUIRED_RARITIES,
    });
  }

  for (const rarity of REQUIRED_RARITIES) {
    if (!Object.hasOwn(rarityRules, rarity)) violations.push({ rarity, reason: 'missing_rarity_rule' });
    if (!Object.hasOwn(buyPrices, rarity)) violations.push({ rarity, reason: 'missing_buy_price' });
  }

  const keys = new Set([...Object.keys(rarityRules), ...Object.keys(buyPrices)]);
  for (const rarity of keys) {
    const ruleEntry = readOwnValue(rarityRules, rarity);
    const priceEntry = readOwnValue(buyPrices, rarity);
    if (!ruleEntry.present || !priceEntry.present) continue; // missing 은 위에서 기록

    if (!ruleEntry.ok) {
      violations.push({ rarity, reason: `rarity_rule_${ruleEntry.reason}` });
      continue;
    }
    if (!priceEntry.ok) {
      violations.push({ rarity, reason: `buy_price_${priceEntry.reason}` });
      continue;
    }
    const rule = ruleEntry.value;
    if (!isPlainRecord(rule)) {
      violations.push({ rarity, reason: 'invalid_rarity_rule' });
      continue;
    }
    const salvageEntry = readOwnValue(rule, 'salvageSilver');
    if (!salvageEntry.present) {
      violations.push({ rarity, reason: 'missing_salvage_silver' });
      continue;
    }
    if (!salvageEntry.ok) {
      violations.push({ rarity, reason: `salvage_${salvageEntry.reason}` });
      continue;
    }
    const salvageSilver = salvageEntry.value;
    const buyPrice = priceEntry.value;

    let invalid = false;
    if (!isNonNegFinite(salvageSilver)) {
      violations.push({ rarity, reason: 'invalid_salvage_silver', salvageSilver });
      invalid = true;
    }
    if (!isPosFinite(buyPrice)) {
      violations.push({ rarity, reason: 'invalid_buy_price', buyPrice });
      invalid = true;
    }
    if (invalid) continue;

    const ratio = salvageSilver / buyPrice;
    checked.push({ rarity, buyPrice, salvageSilver, recoveryRatio: Math.round(ratio * 1000) / 1000 });
    if (salvageSilver >= buyPrice) {
      loops.push({
        rarity,
        reason: 'salvage_gte_buy_price',
        buyPrice,
        salvageSilver,
        netGain: salvageSilver - buyPrice,
      });
    }
  }

  const ok = loops.length === 0 && violations.length === 0;
  return Object.freeze({
    ok,
    loopCount: loops.length,
    loops: Object.freeze(loops),
    violations: Object.freeze(violations),
    checked: Object.freeze(checked),
    requiredRarities: REQUIRED_RARITIES,
  });
}

export function auditEnhancementSpikes(costs = ENHANCE_COSTS, maxStepMultiplier = 2.6) {
  const spikes = [];
  const ratios = [];

  const validLimit = typeof maxStepMultiplier === 'number'
    && Number.isFinite(maxStepMultiplier)
    && maxStepMultiplier > 0
    && maxStepMultiplier <= ENHANCE_MAX_MULTIPLIER;
  if (!validLimit) {
    spikes.push({ level: null, reason: 'invalid_step_limit', maxStepMultiplier });
  }
  if (!Array.isArray(costs)) {
    spikes.push({ level: null, reason: 'invalid_costs_input' });
    return Object.freeze({
      ok: false,
      spikeCount: spikes.length,
      maxStepMultiplier,
      complete: false,
      expectedLevels: ENHANCE_LEVEL_COUNT,
      spikes: Object.freeze(spikes),
      violations: Object.freeze([...spikes]),
      ratios: Object.freeze([]),
    });
  }

  const validEntries = new Array(costs.length).fill(false);
  for (let i = 0; i < costs.length; i++) {
    if (!(i in costs)) {
      spikes.push({ level: i, reason: 'invalid_cost', prev: null, curr: undefined, detail: 'sparse' });
      continue;
    }
    const desc = Object.getOwnPropertyDescriptor(costs, i);
    if (!desc || !Object.prototype.hasOwnProperty.call(desc, 'value')) {
      spikes.push({ level: i, reason: 'invalid_cost', prev: null, curr: undefined, detail: 'accessor' });
      continue;
    }
    const v = desc.value;
    if (!isNonNegFinite(v)) {
      spikes.push({ level: i, reason: 'invalid_cost', prev: null, curr: v });
      continue;
    }
    validEntries[i] = true;
  }

  const complete = costs.length === ENHANCE_LEVEL_COUNT && validEntries.every(Boolean);
  if (costs.length !== ENHANCE_LEVEL_COUNT) {
    spikes.push({
      level: null,
      reason: 'incomplete_enhancement_table',
      expectedLevels: ENHANCE_LEVEL_COUNT,
      actualLevels: costs.length,
    });
  }

  for (let i = 1; i < costs.length; i++) {
    if (!validEntries[i - 1] || !validEntries[i]) continue; // 값 오류는 위에서 이미 기록
    const prev = costs[i - 1];
    const curr = costs[i];

    if (curr <= prev) {
      spikes.push({ level: i, reason: 'non_monotonic_drop', prev, curr });
    }

    if (prev === 0) {
      if (i === 1) {
        // +0 → +1 첫 강화 비용은 0보다 커야 한다(curr === 0 이면 위 non_monotonic_drop 에서 검출).
        // 0 나눗셈 배율은 정의하지 않는다.
      } else if (curr > 0) {
        // 중간 단계가 0 인데 다음 비용이 큰 '0→중간 0→큰 비용' 스파이크도 놓치지 않는다.
        spikes.push({
          level: i,
          reason: 'spike_from_zero',
          prev,
          curr,
          note: '이전 단계 비용이 0인데 큰 비용으로 점프',
        });
      }
    } else if (curr > prev) {
      const ratio = curr / prev;
      const rounded = Math.round(ratio * 1000) / 1000;
      ratios.push({ from: i - 1, to: i, prev, curr, ratio: rounded });
      if (validLimit && ratio > maxStepMultiplier) {
        spikes.push({
          level: i,
          reason: 'spike_exceeds_limit',
          prev,
          curr,
          ratio: rounded,
        });
      }
    }
  }

  const ok = spikes.length === 0 && complete;
  return Object.freeze({
    ok,
    spikeCount: spikes.length,
    maxStepMultiplier,
    complete,
    expectedLevels: ENHANCE_LEVEL_COUNT,
    spikes: Object.freeze(spikes),
    violations: Object.freeze([...spikes]),
    ratios: Object.freeze(ratios),
  });
}

/** simulateStageEconomy 가 실제로 읽는 모듈 수치 검증(유한 && >= 0, 필수 키 존재). */
function validateStageEconomyInputs() {
  const violations = [];
  const needNumber = (value, name, { positive = false } = {}) => {
    const valid = positive ? isPosFinite(value) : isNonNegFinite(value);
    if (!valid) violations.push({ field: name, reason: positive ? 'must_be_finite_positive' : 'must_be_finite_nonnegative', value });
  };

  const act1 = LOOT.ACT1_BASELINE?.normal;
  const act2Normal = LOOT.ACT2_LOOT_TABLES?.normal;
  const act2Elite = LOOT.ACT2_LOOT_TABLES?.elite;
  needNumber(act1?.silverMin, 'ACT1_BASELINE.normal.silverMin');
  needNumber(act1?.silverMax, 'ACT1_BASELINE.normal.silverMax');
  needNumber(act1?.dropChance, 'ACT1_BASELINE.normal.dropChance');
  needNumber(act2Normal?.silverMin, 'ACT2_LOOT_TABLES.normal.silverMin');
  needNumber(act2Normal?.silverMax, 'ACT2_LOOT_TABLES.normal.silverMax');
  needNumber(act2Normal?.dropChance, 'ACT2_LOOT_TABLES.normal.dropChance');
  needNumber(act2Elite?.silverMin, 'ACT2_LOOT_TABLES.elite.silverMin');
  needNumber(act2Elite?.silverMax, 'ACT2_LOOT_TABLES.elite.silverMax');

  for (const rarity of ['common', 'magic', 'rare', 'epic']) {
    const rule = readOwnValue(AFFIX.RARITY_RULES, rarity);
    if (!rule.present || !rule.ok || !isPlainRecord(rule.value)) {
      violations.push({ field: `RARITY_RULES.${rarity}`, reason: 'missing_or_invalid', value: undefined });
      continue;
    }
    const salvage = readOwnValue(rule.value, 'salvageSilver');
    if (!salvage.present || !salvage.ok || !isNonNegFinite(salvage.value)) {
      violations.push({ field: `RARITY_RULES.${rarity}.salvageSilver`, reason: 'must_be_finite_nonnegative', value: salvage.value });
    }
  }
  for (const idx of [1, 2, 3, 4, 5, 6]) {
    const v = ENHANCE_COSTS[idx];
    if (!isNonNegFinite(v)) {
      violations.push({ field: `ENHANCE_COSTS[${idx}]`, reason: 'must_be_finite_nonnegative', value: v });
    }
  }
  return violations;
}

export function simulateStageEconomy() {
  const violations = validateStageEconomyInputs();
  if (violations.length > 0) {
    return Object.freeze({ ok: false, stages: Object.freeze([]), violations: Object.freeze(violations) });
  }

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
    violations: Object.freeze([]),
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
    replayVerified: false,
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
    hypothesis: true,
    verification: VERIFICATION_SCOPE,
    notes: Object.freeze([
      '이 감사는 모듈 내 하드코딩 수치(ENHANCE_COSTS, MIN_BUY_PRICES_BY_RARITY, RARITY_RULES)만 점검한다.',
      '실제 상점 할인/제작/분해/재판매/강화/수수료·보상 반복과 마이그레이션 replay 는 미검증이므로 무한 증식 0건을 보장하지 않는다(가설).',
      '본편 미연결 · Node CLI 만 검증 · 실기기 미검증.',
    ]),
  });
}

const isCli = import.meta.url === `file://${process.argv[1]}`;
if (isCli) {
  const report = runFullEconomyAudit();
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exit(1);
}
