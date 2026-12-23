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
 */

export const MODULE_ID = 'dungeon_layout_balance_gemini';
export const MODULE_VERSION = '1.0.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  kind: 'pure',
  deps: Object.freeze([]),
  deterministic: true,
});

export const FLOOR3_LEGACY_MOB_COUNT = 11;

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
      cfg[key] = assertFiniteNumber(safe[key], `config.${key}`, 0, 1000000);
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
  const spawns = [];
  for (let i = 0; i < rawSpawns.length; i++) {
    if (!(i in rawSpawns)) {
      throw new RangeError(`layout.spawns[${i}] must not be sparse`);
    }
    const s = readOwnDataObject(rawSpawns[i], `layout.spawns[${i}]`);
    const type = typeof s.type === 'string' && s.type.length > 0 ? s.type : 'skeleton_warrior';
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
  let nonBossMobCount = 0;
  let totalCombatSec = 0;
  let preBossDamageTaken = 0;

  const byType = Object.create(null);

  for (const s of clean.spawns) {
    const row = ENEMY_REWARD_TABLE[s.type] || ENEMY_REWARD_TABLE.skeleton_warrior;
    byType[s.type] = (byType[s.type] || 0) + 1;

    const avgSilver = (row.silverMin + row.silverMax) * 0.5;
    totalXp += row.xp;
    totalSilverMin += row.silverMin;
    totalSilverMax += row.silverMax;
    expectedDrops += row.dropChance;

    const ttk = row.hp / cfg.playerDps;
    totalCombatSec += ttk;

    if (s.type !== 'azgorath') {
      nonBossMobCount++;
      nonBossXp += row.xp;
      nonBossSilverAvg += avgSilver;
      nonBossDrops += row.dropChance;
      preBossDamageTaken += row.dps * ttk * 0.55;
    }
  }

  const nonBossSpawns = clean.spawns.filter((s) => s.type !== 'azgorath');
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
    aggroClusters: clusters.length,
    maxSimultaneousAggro: maxClusterSize,
    avgClusterSize: Math.round(avgClusterSize * 100) / 100,
    densityPer100m2,
    travelDistanceM: Math.round(travelDist * 100) / 100,
    estimatedClearSec,
    estimatedPreBossDamage: Math.round(preBossDamageTaken * 100) / 100,
    potionsUsedPreBoss,
    remainingPotionsBeforeBoss,
  });
}

function clampMul(val, min = 0.35, max = 1.0) {
  return Math.round(Math.min(max, Math.max(min, val)) * 1000) / 1000;
}

/**
 * 3층 11 → 22마리 확장에 따른 과보상/과난도 방지 계수 계산
 */
export function computeFloor3RebalanceFactors(floor3Layout, rawConfig) {
  const sim = simulateFloorBalance(floor3Layout, rawConfig);
  const cfg = mergeConfig(rawConfig);

  const countRatio = sim.totalSpawns / FLOOR3_LEGACY_MOB_COUNT;
  const xpMul = sim.totalSpawns > FLOOR3_LEGACY_MOB_COUNT
    ? clampMul(cfg.targetFloor3XpRatio / countRatio)
    : 1.0;
  const silverMul = sim.totalSpawns > FLOOR3_LEGACY_MOB_COUNT
    ? clampMul(cfg.targetFloor3SilverRatio / countRatio)
    : 1.0;
  const dropChanceMul = sim.totalSpawns > FLOOR3_LEGACY_MOB_COUNT
    ? clampMul(cfg.targetFloor3DropRatio / countRatio)
    : 1.0;

  const maxAllowedPreBossDmg = Math.max(
    cfg.playerMaxHp * 0.35,
    (cfg.startingPotions - cfg.targetFloor3MinPotionsBeforeBoss) * cfg.potionHealAmount + cfg.playerMaxHp * 0.35
  );
  const mobDamageMul = sim.estimatedPreBossDamage > maxAllowedPreBossDmg
    ? clampMul(maxAllowedPreBossDmg / sim.estimatedPreBossDamage, 0.45, 1.0)
    : 1.0;
  const mobHpMul = sim.totalSpawns > FLOOR3_LEGACY_MOB_COUNT
    ? clampMul(1.35 / countRatio, 0.6, 1.0)
    : 1.0;

  const projectedRemainingPotions = Math.max(
    0,
    cfg.startingPotions - Math.ceil(Math.max(0, sim.estimatedPreBossDamage * mobDamageMul - cfg.playerMaxHp * 0.35) / cfg.potionHealAmount)
  );

  return Object.freeze({
    floor: sim.floor,
    legacyMobCount: FLOOR3_LEGACY_MOB_COUNT,
    actualMobCount: sim.totalSpawns,
    expansionRatio: Math.round(countRatio * 1000) / 1000,
    recommended: Object.freeze({
      xpMul,
      silverMul,
      dropChanceMul,
      mobHpMul,
      mobDamageMul,
      aggroCapPerWave: Math.min(cfg.maxSafeSimultaneousAggro, Math.max(3, sim.maxSimultaneousAggro)),
    }),
    before: Object.freeze({
      expectedXp: sim.expectedXp,
      expectedSilverAvg: sim.expectedSilverAvg,
      expectedDrops: sim.expectedDrops,
      remainingPotionsBeforeBoss: sim.remainingPotionsBeforeBoss,
      maxSimultaneousAggro: sim.maxSimultaneousAggro,
    }),
    after: Object.freeze({
      expectedXp: Math.round(sim.expectedXp * xpMul * 100) / 100,
      expectedSilverAvg: Math.round(sim.expectedSilverAvg * silverMul * 100) / 100,
      expectedDrops: Math.round(sim.expectedDrops * dropChanceMul * 1000) / 1000,
      remainingPotionsBeforeBoss: projectedRemainingPotions,
      aggroCapPerWave: Math.min(cfg.maxSafeSimultaneousAggro, Math.max(3, sim.maxSimultaneousAggro)),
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
