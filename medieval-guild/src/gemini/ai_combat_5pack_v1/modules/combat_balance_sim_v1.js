export const MODULE_ID = 'combat_balance_sim_v1';
export const VERSION = '1.0.0';

export const ONESHOT_TTK_SEC = 1.5;
export const SPONGE_TTK_SEC = 30.0;
export const POTION_HEAL_RATIO = 0.45;
export const POTION_TRIGGER_RATIO = 0.42;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
  return value;
}

export function getLevelBaseline(level) {
  if (!Number.isInteger(level) || level < 1 || level > 50) {
    return deepFreeze({ ok: false, reason: 'INVALID_LEVEL' });
  }
  const t = level - 1;
  return deepFreeze({
    ok: true,
    level,
    player: {
      maxHp: Math.round(140 + t * 28 + t * t * 0.45),
      dps: Number((18 + t * 5.2 + t * t * 0.14).toFixed(2)),
      mitigation: Number(Math.min(0.42, 0.08 + t * 0.006).toFixed(4)),
    },
    monster: {
      maxHp: Math.round(95 + t * 34 + t * t * 1.15),
      dps: Number((9 + t * 2.8 + t * t * 0.08).toFixed(2)),
      mitigation: Number(Math.min(0.32, 0.05 + t * 0.005).toFixed(4)),
    },
  });
}

export function simulateLevelBracket(options) {
  if (!options || typeof options !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const level = options.level;
  const trials = options.trials === undefined ? 60 : options.trials;
  const seed = options.seed === undefined ? 2026 : options.seed;
  if (!Number.isInteger(level) || level < 1 || level > 50) {
    return deepFreeze({ ok: false, reason: 'INVALID_LEVEL' });
  }
  if (!Number.isInteger(trials) || trials < 5 || trials > 1000) {
    return deepFreeze({ ok: false, reason: 'INVALID_TRIALS' });
  }
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return deepFreeze({ ok: false, reason: 'INVALID_SEED' });
  }

  const base = getLevelBaseline(level);
  const playerMaxHp = options.playerHp !== undefined ? options.playerHp : base.player.maxHp;
  const playerDps = options.playerDps !== undefined ? options.playerDps : base.player.dps;
  const monsterMaxHp = options.monsterHp !== undefined ? options.monsterHp : base.monster.maxHp;
  const monsterDps = options.monsterDps !== undefined ? options.monsterDps : base.monster.dps;
  if (
    !Number.isFinite(playerMaxHp) || playerMaxHp <= 0 ||
    !Number.isFinite(playerDps) || playerDps <= 0 ||
    !Number.isFinite(monsterMaxHp) || monsterMaxHp <= 0 ||
    !Number.isFinite(monsterDps) || monsterDps <= 0
  ) {
    return deepFreeze({ ok: false, reason: 'INVALID_COMBAT_STATS' });
  }

  const rng = mulberry32((seed ^ (level * 7919)) >>> 0);
  const dt = 0.25;
  const maxTime = 120;
  let sumTtk = 0;
  let sumSurvival = 0;
  let sumPotions = 0;
  let wins = 0;

  for (let i = 0; i < trials; i += 1) {
    let pHp = playerMaxHp;
    let mHp = monsterMaxHp;
    let elapsed = 0;
    let potions = 0;
    const maxPotions = 10;

    while (elapsed < maxTime && pHp > 0 && mHp > 0) {
      elapsed += dt;
      const pVar = 0.85 + rng() * 0.3;
      const mVar = 0.85 + rng() * 0.3;
      const crit = rng() < 0.14 ? 1.5 : 1.0;

      mHp -= playerDps * (1 - base.monster.mitigation) * pVar * crit * dt;
      if (mHp <= 0) break;

      pHp -= monsterDps * (1 - base.player.mitigation) * mVar * dt;
      if (pHp > 0 && pHp / playerMaxHp <= POTION_TRIGGER_RATIO && potions < maxPotions) {
        pHp = Math.min(playerMaxHp, pHp + playerMaxHp * POTION_HEAL_RATIO);
        potions += 1;
      }
    }

    if (mHp <= 0) {
      wins += 1;
      sumTtk += elapsed;
    } else {
      sumTtk += maxTime;
    }
    sumSurvival += elapsed;
    sumPotions += potions;
  }

  const avgTtkSec = Number((sumTtk / trials).toFixed(2));
  const avgSurvivalSec = Number((sumSurvival / trials).toFixed(2));
  const avgPotionsUsed = Number((sumPotions / trials).toFixed(2));
  const winRate = Number((wins / trials).toFixed(4));

  const flags = [];
  if (avgTtkSec < ONESHOT_TTK_SEC) flags.push('ONESHOT_RISK');
  if (avgTtkSec > SPONGE_TTK_SEC) flags.push('SPONGE_RISK');

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    level,
    trials,
    avgTtkSec,
    avgSurvivalSec,
    avgPotionsUsed,
    winRate,
    flags,
  });
}

export function runFullCurveAudit(options = {}) {
  const trials = options.trials === undefined ? 40 : options.trials;
  const seed = options.seed === undefined ? 2026 : options.seed;
  const startLv = options.startLevel === undefined ? 1 : options.startLevel;
  const endLv = options.endLevel === undefined ? 50 : options.endLevel;
  if (!Number.isInteger(startLv) || !Number.isInteger(endLv) || startLv < 1 || endLv > 50 || startLv > endLv) {
    return deepFreeze({ ok: false, reason: 'INVALID_LEVEL_RANGE' });
  }

  const results = [];
  const anomalies = [];
  for (let lv = startLv; lv <= endLv; lv += 1) {
    const r = simulateLevelBracket({ level: lv, trials, seed });
    if (!r.ok) return r;
    results.push(r);
    if (r.flags.length > 0) {
      anomalies.push({ level: lv, avgTtkSec: r.avgTtkSec, flags: r.flags });
    }
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    checkedLevels: results.length,
    anomalies,
    results,
  });
}
