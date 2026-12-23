/**
 * dungeon_layout_balance_gemini.js
 *
 * 멀티룸 던전 v9.0 (dungeon_layout_v90.js) 3층 밸런스·밀도 시뮬레이터 (독립 순수 모듈)
 * - import 0 / 외부 의존성 0 / Math.random 0 (Mulberry32 시드 기반 난수)
 * - Floor 1/2/3 getFloorLayout(1|2|3) 결과를 입력받아:
 *   1) 층별 기대 XP / 실버(골드) / 드롭 아이템 기대값
 *   2) 공간 거리 기반 동시 어그로 밀도(웨이브 클러스터)
 *   3) 이동 + 전투 예상 클리어 시간
 *   4) 3층 보스전(azgorath) 직전 잔여 물약 추정치
 *   5) 3층 11→22마리 확장에 따른 과보상/과난도 방지 계수 제안
 *
 * ■ DOT 반례 보강 계약
 *   - spawn type 은 ENEMY_REWARD_TABLE 의 **own property** 만 허용한다(Object.hasOwn).
 *     'constructor' · '__proto__' 등 프로토타입 상속 키는 거부한다(범용 fallback 없음).
 *   - config 는 키별 양의 finite 하한/상한과 정수 카운트(startingPotions 등)를 검증한다.
 *   - 3층 축소 계수는 **non-boss 일반 몹에만** 적용하고 보스(azgorath, 680 XP)와 확정 보상은 보존한다.
 *     비교 기준은 v89 실제 3층 구성(LEGACY_FLOOR3_SPAWN_COUNTS, 11스폰)에서 산출한다.
 *   - mobHpMul 은 예상 피해·물약 소모 추정치에도 반영한다.
 *   - spawns 배열은 `Object.getOwnPropertyDescriptor(rawSpawns, 'length')` own data descriptor 를 **1회만** 스냅샷하고,
 *     각 요소도 `Object.getOwnPropertyDescriptor(rawSpawns, String(i))` 의 value 만 읽는다(accessor/getter 거부·호출 0회, 500 cap).
 *   - `legacyComparison.bossRewardsPreserved` / `guaranteedDropsPreserved` 는 하드코딩이 아니라 실제 스폰·보상 값에서 계산한다
 *     (보스가 정확히 1마리이고 legacy 보스 보상과 일치할 때만 true, 빈/비보스/과다 보스 스폰이면 false).
 *   - 반환되는 계수는 모두 **제안값(가설)** 이며 본편/실기기 미적용·미검증이다.
 */

export const MODULE_ID = 'dungeon_layout_balance_gemini';
export const MODULE_VERSION = '1.2.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  kind: 'pure',
  deps: Object.freeze([]),
  deterministic: true,
});

export const FLOOR3_LEGACY_MOB_COUNT = 11;
export const MAX_SPAWNS = 500;

/** v89 실제 3층 구성(rules.js FLOORS[2], 11스폰) — 보스 1 + 일반 10. */
export const LEGACY_FLOOR3_SPAWN_COUNTS = Object.freeze({
  skeleton_warrior: 4,
  skeleton_archer: 3,
  corrupted_demon: 2,
  skeleton_champion: 1,
  azgorath: 1,
});

export const ENEMY_REWARD_TABLE = Object.freeze({
  skeleton_warrior: Object.freeze({ xp: 45, silverMin: 12, silverMax: 24, dropChance: 0.32, hp: 90, dps: 8, tier: 'normal' }),
  skeleton_archer: Object.freeze({ xp: 52, silverMin: 14, silverMax: 26, dropChance: 0.34, hp: 70, dps: 10, tier: 'normal' }),
  corrupted_demon: Object.freeze({ xp: 85, silverMin: 24, silverMax: 42, dropChance: 0.42, hp: 145, dps: 14, tier: 'normal' }),
  skeleton_champion: Object.freeze({ xp: 165, silverMin: 55, silverMax: 95, dropChance: 0.78, hp: 280, dps: 22, tier: 'elite' }),
  azgorath: Object.freeze({ xp: 680, silverMin: 260, silverMax: 420, dropChance: 1.0, hp: 1400, dps: 36, tier: 'boss' }),
});

export const DEFAULT_SIM_CONFIG = Object.freeze({
  aggroRadius: 7.0,
  walkSpeedMps: 5.0,
  playerDps: 42.0,
  playerMaxHp: 420,
  potionHealAmount: 160,
  startingPotions: 5,
  targetFloor3XpRatio: 1.15,
  targetFloor3SilverRatio: 1.15,
  targetFloor3DropRatio: 1.12,
  targetFloor3MinPotionsBeforeBoss: 2,
  maxSafeSimultaneousAggro: 5,
});

/** 키별 유효 범위·정수 여부 — config 하한/상한 검증용 */
export const SIM_CONFIG_LIMITS = Object.freeze({
  aggroRadius: Object.freeze({ min: 0.0001, max: 200, integer: false }),
  walkSpeedMps: Object.freeze({ min: 0.0001, max: 100, integer: false }),
  playerDps: Object.freeze({ min: 0.0001, max: 1000000, integer: false }),
  playerMaxHp: Object.freeze({ min: 1, max: 1000000, integer: false }),
  potionHealAmount: Object.freeze({ min: 1, max: 1000000, integer: false }),
  startingPotions: Object.freeze({ min: 0, max: 50, integer: true }),
  targetFloor3XpRatio: Object.freeze({ min: 0.0001, max: 100, integer: false }),
  targetFloor3SilverRatio: Object.freeze({ min: 0.0001, max: 100, integer: false }),
  targetFloor3DropRatio: Object.freeze({ min: 0.0001, max: 100, integer: false }),
  targetFloor3MinPotionsBeforeBoss: Object.freeze({ min: 0, max: 50, integer: true }),
  maxSafeSimultaneousAggro: Object.freeze({ min: 1, max: 100, integer: true }),
});

function assertFiniteNumber(value, name, min = -Infinity, max = Infinity) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${name} must be a finite number in [${min}, ${max}]`);
  }
  return value;
}

function readOwnDataObject(input, name) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new RangeError(`${name} must be a plain object`);
  }
  const out = Object.create(null);
  for (const key of Object.keys(input)) {
    const desc = Object.getOwnPropertyDescriptor(input, key);
    if (!desc || !Object.prototype.hasOwnProperty.call(desc, 'value')) {
      throw new RangeError(`${name}.${key} must be an own data property`);
    }
    out[key] = desc.value;
  }
  return out;
}

export function createSeededRng(seed = 1337) {
  let s = (Number(seed) >>> 0) || 1;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mergeConfig(rawConfig) {
  const cfg = { ...DEFAULT_SIM_CONFIG };
  if (rawConfig === undefined) return cfg;
  const safe = readOwnDataObject(rawConfig, 'config');
  for (const key of Object.keys(DEFAULT_SIM_CONFIG)) {
    if (safe[key] !== undefined) {
      const limit = SIM_CONFIG_LIMITS[key];
      const value = assertFiniteNumber(safe[key], `config.${key}`, limit.min, limit.max);
      if (limit.integer && !Number.isSafeInteger(value)) {
        throw new RangeError(`config.${key} must be an integer in [${limit.min}, ${limit.max}]`);
      }
      cfg[key] = value;
    }
  }
  if (cfg.aggroRadius <= 0) throw new RangeError('config.aggroRadius must be > 0');
  if (cfg.walkSpeedMps <= 0) throw new RangeError('config.walkSpeedMps must be > 0');
  if (cfg.playerDps <= 0) throw new RangeError('config.playerDps must be > 0');
  if (cfg.potionHealAmount <= 0) throw new RangeError('config.potionHealAmount must be > 0');
  return cfg;
}

function validateLayoutShape(layout) {
  const obj = readOwnDataObject(layout, 'layout');
  const floor = assertFiniteNumber(obj.floor, 'layout.floor', 1, 99);
  const rawSpawns = obj.spawnPoints !== undefined ? obj.spawnPoints : obj.spawns;
  if (!Array.isArray(rawSpawns)) {
    throw new RangeError('layout.spawnPoints/spawns must be an array');
  }
  // own 'length' data descriptor 를 딱 1회만 스냅샷한다(accessor/getter 거부, 반복 읽기·getter 호출 0회).
  const lengthDesc = Object.getOwnPropertyDescriptor(rawSpawns, 'length');
  if (!lengthDesc || !Object.prototype.hasOwnProperty.call(lengthDesc, 'value')) {
    throw new RangeError('layout.spawns.length must be an own data property');
  }
  const spawnCount = lengthDesc.value;
  if (typeof spawnCount !== 'number' || !Number.isSafeInteger(spawnCount) || spawnCount < 0 || spawnCount > MAX_SPAWNS) {
    throw new RangeError(`layout.spawns count must be an integer in [0, ${MAX_SPAWNS}]`);
  }
  const spawns = [];
  for (let i = 0; i < spawnCount; i++) {
    // 요소도 own data descriptor 의 value 만 읽는다(accessor/getter 거부·호출 0회, sparse 거부).
    const elemDesc = Object.getOwnPropertyDescriptor(rawSpawns, String(i));
    if (!elemDesc) {
      throw new RangeError(`layout.spawns[${i}] must not be sparse`);
    }
    if (!Object.prototype.hasOwnProperty.call(elemDesc, 'value')) {
      throw new RangeError(`layout.spawns[${i}] must be an own data property`);
    }
    const s = readOwnDataObject(elemDesc.value, `layout.spawns[${i}]`);
    const type = s.type === undefined ? 'skeleton_warrior' : s.type;
    // 프로토타입 상속 키('constructor'/'__proto__' 등)와 미지의 type 을 원천 차단한다.
    if (typeof type !== 'string' || type.length === 0 || !Object.hasOwn(ENEMY_REWARD_TABLE, type)) {
      throw new RangeError(`layout.spawns[${i}].type is not an own enemy type: ${String(type)}`);
    }
    const x = assertFiniteNumber(s.x, `layout.spawns[${i}].x`, -1000, 1000);
    const z = assertFiniteNumber(s.z, `layout.spawns[${i}].z`, -1000, 1000);
    const tier = typeof s.tier === 'string' ? s.tier : 'mid';
    spawns.push({ type, x, z, tier, id: typeof s.id === 'string' ? s.id : `spawn_${i}` });
  }
  const walkableArea = obj.walkableArea === undefined
    ? null
    : assertFiniteNumber(obj.walkableArea, 'layout.walkableArea', 0, 1000000);
  return {
    floor,
    id: typeof obj.id === 'string' ? obj.id : `floor_${floor}`,
    name: typeof obj.name === 'string' ? obj.name : `Floor ${floor}`,
    spawns,
    walkableArea,
    hasBossArena: obj.bossArena !== null && obj.bossArena !== undefined,
  };
}

function buildAggroClusters(spawns, aggroRadius) {
  const n = spawns.length;
  const visited = new Array(n).fill(false);
  const clusters = [];
  const r2 = aggroRadius * aggroRadius;

  for (let i = 0; i < n; i++) {
    if (visited[i]) continue;
    const queue = [i];
    visited[i] = true;
    const members = [];
    while (queue.length > 0) {
      const idx = queue.shift();
      members.push(spawns[idx]);
      for (let j = 0; j < n; j++) {
        if (visited[j]) continue;
        const dx = spawns[idx].x - spawns[j].x;
        const dz = spawns[idx].z - spawns[j].z;
        if (dx * dx + dz * dz <= r2) {
          visited[j] = true;
          queue.push(j);
        }
      }
    }
    clusters.push(members);
  }
  return clusters;
}

export function simulateFloorBalance(layout, rawConfig) {
  const clean = validateLayoutShape(layout);
  const cfg = mergeConfig(rawConfig);

  let totalXp = 0;
  let totalSilverMin = 0;
  let totalSilverMax = 0;
  let expectedDrops = 0;
  let nonBossXp = 0;
  let nonBossSilverAvg = 0;
  let nonBossDrops = 0;
  let nonBossScalableDrops = 0;
  let nonBossGuaranteedDrops = 0;
  let nonBossMobCount = 0;
  let bossMobCount = 0;
  let bossXp = 0;
  let bossSilverAvg = 0;
  let bossDrops = 0;
  let totalCombatSec = 0;
  let preBossDamageTaken = 0;

  const byType = Object.create(null);

  for (const s of clean.spawns) {
    if (!Object.hasOwn(ENEMY_REWARD_TABLE, s.type)) {
      throw new RangeError(`Unknown enemy type: ${String(s.type)}`);
    }
    const row = ENEMY_REWARD_TABLE[s.type];
    byType[s.type] = (byType[s.type] || 0) + 1;

    const avgSilver = (row.silverMin + row.silverMax) * 0.5;
    totalXp += row.xp;
    totalSilverMin += row.silverMin;
    totalSilverMax += row.silverMax;
    expectedDrops += row.dropChance;

    const ttk = row.hp / cfg.playerDps;
    totalCombatSec += ttk;

    const isBoss = row.tier === 'boss';
    if (isBoss) {
      bossMobCount++;
      bossXp += row.xp;
      bossSilverAvg += avgSilver;
      bossDrops += row.dropChance;
    } else {
      nonBossMobCount++;
      nonBossXp += row.xp;
      nonBossSilverAvg += avgSilver;
      nonBossDrops += row.dropChance;
      if (row.dropChance >= 1) nonBossGuaranteedDrops += row.dropChance;
      else nonBossScalableDrops += row.dropChance;
      preBossDamageTaken += row.dps * ttk * 0.55;
    }
  }

  const nonBossSpawns = clean.spawns.filter((s) => ENEMY_REWARD_TABLE[s.type].tier !== 'boss');
  const clusters = buildAggroClusters(nonBossSpawns, cfg.aggroRadius);
  let maxClusterSize = 0;
  for (const c of clusters) {
    if (c.length > maxClusterSize) maxClusterSize = c.length;
  }
  const avgClusterSize = clusters.length > 0
    ? nonBossSpawns.length / clusters.length
    : 0;

  let travelDist = 0;
  const sorted = [...clean.spawns].sort((a, b) => b.z - a.z || a.x - b.x);
  for (let i = 1; i < sorted.length; i++) {
    const dx = sorted[i].x - sorted[i - 1].x;
    const dz = sorted[i].z - sorted[i - 1].z;
    travelDist += Math.hypot(dx, dz);
  }
  const travelSec = travelDist / cfg.walkSpeedMps;
  const estimatedClearSec = Math.round((totalCombatSec + travelSec) * 100) / 100;

  const potionsUsedPreBoss = Math.ceil(Math.max(0, preBossDamageTaken - cfg.playerMaxHp * 0.35) / cfg.potionHealAmount);
  const remainingPotionsBeforeBoss = Math.max(0, cfg.startingPotions - potionsUsedPreBoss);

  const avgSilverTotal = (totalSilverMin + totalSilverMax) * 0.5;
  const densityPer100m2 = clean.walkableArea && clean.walkableArea > 0
    ? Math.round((clean.spawns.length / clean.walkableArea) * 100 * 100) / 100
    : null;

  return Object.freeze({
    floor: clean.floor,
    id: clean.id,
    name: clean.name,
    totalSpawns: clean.spawns.length,
    nonBossMobCount,
    hasBossArena: clean.hasBossArena,
    spawnByType: Object.freeze(byType),
    expectedXp: Math.round(totalXp * 100) / 100,
    expectedSilverMin: Math.round(totalSilverMin * 100) / 100,
    expectedSilverMax: Math.round(totalSilverMax * 100) / 100,
    expectedSilverAvg: Math.round(avgSilverTotal * 100) / 100,
    expectedDrops: Math.round(expectedDrops * 1000) / 1000,
    nonBossXp: Math.round(nonBossXp * 100) / 100,
    nonBossSilverAvg: Math.round(nonBossSilverAvg * 100) / 100,
    nonBossDrops: Math.round(nonBossDrops * 1000) / 1000,
    nonBossScalableDrops: Math.round(nonBossScalableDrops * 1000) / 1000,
    nonBossGuaranteedDrops: Math.round(nonBossGuaranteedDrops * 1000) / 1000,
    bossMobCount,
    bossXp: Math.round(bossXp * 100) / 100,
    bossSilverAvg: Math.round(bossSilverAvg * 100) / 100,
    bossDrops: Math.round(bossDrops * 1000) / 1000,
    aggroClusters: clusters.length,
    maxSimultaneousAggro: maxClusterSize,
    aggroMetric: 'connected_component_upper_bound',
    aggroMetricNote: '근접 연결 요소 최대 크기(상한 추정) — 실제 런타임 동시 어글 수와 같지 않음(실기기 미검증).',
    avgClusterSize: Math.round(avgClusterSize * 100) / 100,
    densityPer100m2,
    travelDistanceM: Math.round(travelDist * 100) / 100,
    estimatedClearSec,
    estimatedPreBossDamage: Math.round(preBossDamageTaken * 100) / 100,
    potionsUsedPreBoss,
    remainingPotionsBeforeBoss,
  });
}

const round2 = (v) => Math.round(v * 100) / 100;
const round3 = (v) => Math.round(v * 1000) / 1000;

function clampMul(val, min = 0.35, max = 1.0) {
  if (!Number.isFinite(val)) return min;
  return round3(Math.min(max, Math.max(min, val)));
}

/** legacy 3층 구성을 같은 ENEMY_REWARD_TABLE 로 산출한 비교 기준값(보스 보존 확인 포함). */
export function computeLegacyFloor3Baseline() {
  let nonBossXp = 0;
  let nonBossSilverAvg = 0;
  let nonBossScalableDrops = 0;
  let nonBossGuaranteedDrops = 0;
  let bossXp = 0;
  let bossSilverAvg = 0;
  let bossDrops = 0;
  for (const type of Object.keys(LEGACY_FLOOR3_SPAWN_COUNTS)) {
    if (!Object.hasOwn(ENEMY_REWARD_TABLE, type)) {
      throw new RangeError(`LEGACY_FLOOR3_SPAWN_COUNTS has unknown enemy type: ${String(type)}`);
    }
    const count = LEGACY_FLOOR3_SPAWN_COUNTS[type];
    const row = ENEMY_REWARD_TABLE[type];
    const avgSilver = (row.silverMin + row.silverMax) * 0.5;
    if (row.tier === 'boss') {
      bossXp += row.xp * count;
      bossSilverAvg += avgSilver * count;
      bossDrops += row.dropChance * count;
    } else {
      nonBossXp += row.xp * count;
      nonBossSilverAvg += avgSilver * count;
      if (row.dropChance >= 1) nonBossGuaranteedDrops += row.dropChance * count;
      else nonBossScalableDrops += row.dropChance * count;
    }
  }
  const nonBossDrops = nonBossScalableDrops + nonBossGuaranteedDrops;
  return Object.freeze({
    totalSpawns: FLOOR3_LEGACY_MOB_COUNT,
    nonBossMobCount: FLOOR3_LEGACY_MOB_COUNT - 1,
    nonBossXp: round2(nonBossXp),
    nonBossSilverAvg: round2(nonBossSilverAvg),
    nonBossScalableDrops: round3(nonBossScalableDrops),
    nonBossGuaranteedDrops: round3(nonBossGuaranteedDrops),
    nonBossDrops: round3(nonBossDrops),
    bossXp: round2(bossXp),
    bossSilverAvg: round2(bossSilverAvg),
    bossDrops: round3(bossDrops),
    totalXp: round2(nonBossXp + bossXp),
    totalSilverAvg: round2(nonBossSilverAvg + bossSilverAvg),
    totalDrops: round3(nonBossDrops + bossDrops),
  });
}

/**
 * 3층 11 → 22마리 확장에 따른 과보상/과난도 방지 계수 계산 (3층 전용)
 * - xp/silver/dropChance 배율은 **non-boss 일반 몹에만** 적용한다.
 * - 보스(azgorath, 680 XP)와 확정 보상(dropChance >= 1)은 그대로 보존한다.
 * - 모든 반환값은 제안값(가설)이며 본편·실기기 미적용/미검증이다.
 */
export function computeFloor3RebalanceFactors(floor3Layout, rawConfig) {
  const sim = simulateFloorBalance(floor3Layout, rawConfig);
  if (sim.floor !== 3) {
    throw new RangeError(`computeFloor3RebalanceFactors supports floor 3 only (got floor ${sim.floor})`);
  }
  const cfg = mergeConfig(rawConfig);
  const legacy = computeLegacyFloor3Baseline();

  const expanded = sim.totalSpawns > FLOOR3_LEGACY_MOB_COUNT;
  const countRatio = sim.totalSpawns / FLOOR3_LEGACY_MOB_COUNT;

  // non-boss 만 축소: after non-boss = legacy non-boss × targetRatio 가 되도록 배율을 푼다.
  const xpMul = expanded && sim.nonBossXp > 0
    ? clampMul((legacy.nonBossXp * cfg.targetFloor3XpRatio) / sim.nonBossXp)
    : 1.0;
  const silverMul = expanded && sim.nonBossSilverAvg > 0
    ? clampMul((legacy.nonBossSilverAvg * cfg.targetFloor3SilverRatio) / sim.nonBossSilverAvg)
    : 1.0;
  const dropChanceMul = expanded && sim.nonBossScalableDrops > 0
    ? clampMul((legacy.nonBossScalableDrops * cfg.targetFloor3DropRatio) / sim.nonBossScalableDrops)
    : 1.0;

  const maxAllowedPreBossDmg = Math.max(
    cfg.playerMaxHp * 0.35,
    (cfg.startingPotions - cfg.targetFloor3MinPotionsBeforeBoss) * cfg.potionHealAmount + cfg.playerMaxHp * 0.35
  );
  const mobDamageMul = sim.estimatedPreBossDamage > maxAllowedPreBossDmg
    ? clampMul(maxAllowedPreBossDmg / sim.estimatedPreBossDamage, 0.45, 1.0)
    : 1.0;
  const mobHpMul = expanded
    ? clampMul(1.35 / countRatio, 0.6, 1.0)
    : 1.0;

  // mobHpMul 은 TTK 연장으로 피해·물약 소모 추정치에도 함께 반영한다.
  const projectedPreBossDamage = round2(sim.estimatedPreBossDamage * mobHpMul * mobDamageMul);
  const projectedPotionsUsed = Math.ceil(
    Math.max(0, projectedPreBossDamage - cfg.playerMaxHp * 0.35) / cfg.potionHealAmount
  );
  const projectedRemainingPotions = Math.max(0, cfg.startingPotions - projectedPotionsUsed);

  // 보스·확정 보상은 배율 미적용 보존.
  const afterNonBossXp = round2(sim.nonBossXp * xpMul);
  const afterNonBossSilverAvg = round2(sim.nonBossSilverAvg * silverMul);
  const afterNonBossDrops = round3(sim.nonBossScalableDrops * dropChanceMul + sim.nonBossGuaranteedDrops);
  const afterXp = round2(sim.bossXp + afterNonBossXp);
  const afterSilverAvg = round2(sim.bossSilverAvg + afterNonBossSilverAvg);
  const afterDrops = round3(sim.bossDrops + afterNonBossDrops);
  const aggroCapPerWave = Math.min(cfg.maxSafeSimultaneousAggro, Math.max(3, sim.maxSimultaneousAggro));

  // 보존 진단은 하드코딩하지 않고 실제 스폰·보상 값에서 계산한다.
  // 보스 보존: 실제 3층 스폰에 보스가 정확히 1마리 있고, 축소 배율 미적용 보스 보상이 legacy 보스 보상과 같아야 true.
  const afterBossXpFromTotals = round2(afterXp - afterNonBossXp);
  const afterBossSilverFromTotals = round2(afterSilverAvg - afterNonBossSilverAvg);
  const afterBossDropsFromTotals = round3(afterDrops - afterNonBossDrops);
  const bossRewardsPreserved = sim.bossMobCount === 1
    && legacy.bossXp > 0
    && afterBossXpFromTotals === legacy.bossXp
    && afterBossSilverFromTotals === legacy.bossSilverAvg
    && afterBossDropsFromTotals === legacy.bossDrops;
  // 확정 보상(dropChance >= 1, 보스 확정 드롭 포함) 보존: 실제 스폰에 확정 보상이 존재하고,
  // 축소 배율이 적용되지 않는 몫(afterDrops - 스케일 적용 드롭)이 legacy 확정 보상 합과 같아야 true.
  const afterScaledNonBossDrops = round3(sim.nonBossScalableDrops * dropChanceMul);
  const afterGuaranteedDropsFromTotals = round3(afterDrops - afterScaledNonBossDrops);
  const legacyGuaranteedDrops = round3(legacy.bossDrops + legacy.nonBossGuaranteedDrops);
  const guaranteedDropsPreserved = legacyGuaranteedDrops > 0
    && afterGuaranteedDropsFromTotals === legacyGuaranteedDrops
    && round3(sim.bossDrops + sim.nonBossGuaranteedDrops) === legacyGuaranteedDrops;

  return Object.freeze({
    floor: sim.floor,
    legacyMobCount: FLOOR3_LEGACY_MOB_COUNT,
    actualMobCount: sim.totalSpawns,
    nonBossMobCount: sim.nonBossMobCount,
    expansionRatio: round3(countRatio),
    recommended: Object.freeze({
      xpMul,
      silverMul,
      dropChanceMul,
      mobHpMul,
      mobDamageMul,
      aggroCapPerWave,
      appliesTo: 'non_boss_only',
    }),
    before: Object.freeze({
      expectedXp: sim.expectedXp,
      expectedSilverAvg: sim.expectedSilverAvg,
      expectedDrops: sim.expectedDrops,
      nonBossXp: sim.nonBossXp,
      nonBossSilverAvg: sim.nonBossSilverAvg,
      nonBossDrops: sim.nonBossDrops,
      bossXp: sim.bossXp,
      bossSilverAvg: sim.bossSilverAvg,
      bossDrops: sim.bossDrops,
      estimatedPreBossDamage: sim.estimatedPreBossDamage,
      remainingPotionsBeforeBoss: sim.remainingPotionsBeforeBoss,
      maxSimultaneousAggro: sim.maxSimultaneousAggro,
    }),
    after: Object.freeze({
      expectedXp: afterXp,
      expectedSilverAvg: afterSilverAvg,
      expectedDrops: afterDrops,
      nonBossXp: afterNonBossXp,
      nonBossSilverAvg: afterNonBossSilverAvg,
      nonBossDrops: afterNonBossDrops,
      bossXp: sim.bossXp,
      bossSilverAvg: sim.bossSilverAvg,
      bossDrops: sim.bossDrops,
      estimatedPreBossDamage: projectedPreBossDamage,
      potionsUsedPreBoss: projectedPotionsUsed,
      remainingPotionsBeforeBoss: projectedRemainingPotions,
      aggroCapPerWave,
    }),
    legacyComparison: Object.freeze({
      composition: LEGACY_FLOOR3_SPAWN_COUNTS,
      legacyNonBossXp: legacy.nonBossXp,
      legacyNonBossSilverAvg: legacy.nonBossSilverAvg,
      legacyNonBossDrops: legacy.nonBossDrops,
      legacyBossXp: legacy.bossXp,
      legacyBossSilverAvg: legacy.bossSilverAvg,
      legacyBossDrops: legacy.bossDrops,
      legacyTotalXp: legacy.totalXp,
      legacyTotalSilverAvg: legacy.totalSilverAvg,
      legacyTotalDrops: legacy.totalDrops,
      afterNonBossXp,
      afterNonBossSilverAvg,
      afterNonBossDrops,
      afterTotalXp: afterXp,
      afterTotalSilverAvg: afterSilverAvg,
      afterTotalDrops: afterDrops,
      nonBossXpRatioVsLegacy: round3(afterNonBossXp / legacy.nonBossXp),
      nonBossSilverRatioVsLegacy: round3(afterNonBossSilverAvg / legacy.nonBossSilverAvg),
      nonBossDropRatioVsLegacy: round3(afterNonBossDrops / legacy.nonBossDrops),
      totalXpRatioVsLegacy: round3(afterXp / legacy.totalXp),
      totalSilverRatioVsLegacy: round3(afterSilverAvg / legacy.totalSilverAvg),
      totalDropRatioVsLegacy: round3(afterDrops / legacy.totalDrops),
      bossMobCount: sim.bossMobCount,
      legacyBossMobCount: LEGACY_FLOOR3_SPAWN_COUNTS.azgorath,
      bossRewardsPreserved,
      guaranteedDropsPreserved,
    }),
    proposalStatus: Object.freeze({
      isProposal: true,
      hypothesis: true,
      appliedToRuntime: false,
      validatedInRuntime: false,
      note: '제안값(가설) — 계산만 한 제안 계수이며 본편/실기기 미적용·미검증. 기존 dungeon_layout_v90/v89 cfg와 3층 스폰·벽·DPS·물약·직업별 저스펙 실측 후 적용 여부를 결정해야 한다.',
      aggroMetric: 'connected_component_upper_bound',
    }),
    meetsPotionGate: projectedRemainingPotions >= cfg.targetFloor3MinPotionsBeforeBoss,
  });
}

export function simulateAllFloors(getFloorLayoutFn, rawConfig) {
  if (typeof getFloorLayoutFn !== 'function') {
    throw new TypeError('getFloorLayoutFn must be a function');
  }
  const floors = [1, 2, 3].map((f) => simulateFloorBalance(getFloorLayoutFn(f), rawConfig));
  const floor3Rebalance = computeFloor3RebalanceFactors(getFloorLayoutFn(3), rawConfig);
  return Object.freeze({
    floors: Object.freeze(floors),
    floor3Rebalance,
    totalXpAllFloors: Math.round(floors.reduce((s, x) => s + x.expectedXp, 0) * 100) / 100,
    totalSilverAvgAllFloors: Math.round(floors.reduce((s, x) => s + x.expectedSilverAvg, 0) * 100) / 100,
  });
}
