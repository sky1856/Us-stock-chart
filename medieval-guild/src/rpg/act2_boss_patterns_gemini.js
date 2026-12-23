/**
 * act2_boss_patterns_gemini.js
 *
 * 2막 항구 보스/정예 패턴 테이블 & 텔레그래프 타이밍 계약 (독립 순수 모듈)
 * - import 0 / 외부 의존성 0 / Math.random 0 (Mulberry32 시드 기반 난수)
 * - 기존 2번(act2_monster_ai_fsm_gemini.js) 아키타입 및 패턴 ID 100% 호환
 * - 기존 7번(act2_combat_damage_gemini.js) calculateDamage 입력 규격 호환
 */

export const MODULE_ID = 'act2_boss_patterns_gemini';
export const MODULE_VERSION = '1.0.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  kind: 'pure',
  deps: Object.freeze([]),
  deterministic: true,
});

export const TIMING_CONSTRAINTS = Object.freeze({
  minWindupSec: 0.35,
  maxWindupSec: 3.0,
  minPlayerIFrameSec: 0.18,
  maxCooldownSec: 30.0,
  minRecoverySec: 0.25,
});

export const BOSS_PATTERN_CATALOG = Object.freeze({
  fortress_executioner: Object.freeze({
    archetypeId: 'fortress_executioner',
    tier: 'elite',
    phaseThresholds: Object.freeze([0.5]),
    enrageSpeedMul: 1.22,
    enrageDamageMul: 1.25,
    patterns: Object.freeze([
      Object.freeze({
        id: 'salt_cleave',
        damageType: 'physical',
        baseDamage: 46,
        armorPenPct: 0.1,
        range: 3.4,
        weight: 3,
        minPhase: 1,
        telegraphShape: 'wide_arc',
        windupSec: 0.75,
        activeSec: 0.25,
        recoverSec: 0.85,
        cooldownSec: 2.0,
        dodgeWindowStartSec: 0.35,
        dodgeWindowEndSec: 0.75,
        playerIFrameMinSec: 0.2,
        canInterrupt: true,
        maxConcurrentHazards: 1,
      }),
      Object.freeze({
        id: 'chain_slam',
        damageType: 'physical',
        baseDamage: 62,
        armorPenPct: 0.18,
        range: 3.8,
        weight: 2,
        minPhase: 1,
        telegraphShape: 'circle_aoe',
        windupSec: 0.95,
        activeSec: 0.3,
        recoverSec: 1.0,
        cooldownSec: 4.5,
        dodgeWindowStartSec: 0.45,
        dodgeWindowEndSec: 0.95,
        playerIFrameMinSec: 0.22,
        canInterrupt: false,
        maxConcurrentHazards: 1,
      }),
    ]),
  }),

  deep_tide_mother: Object.freeze({
    archetypeId: 'deep_tide_mother',
    tier: 'boss',
    phaseThresholds: Object.freeze([0.7, 0.35]),
    enrageSpeedMul: 1.25,
    enrageDamageMul: 1.35,
    patterns: Object.freeze([
      Object.freeze({
        id: 'tidal_sweep',
        damageType: 'physical',
        baseDamage: 58,
        armorPenPct: 0.12,
        range: 4.5,
        weight: 3,
        minPhase: 1,
        telegraphShape: 'cone_wide',
        windupSec: 0.85,
        activeSec: 0.35,
        recoverSec: 0.9,
        cooldownSec: 2.2,
        dodgeWindowStartSec: 0.4,
        dodgeWindowEndSec: 0.85,
        playerIFrameMinSec: 0.22,
        canInterrupt: false,
        maxConcurrentHazards: 1,
      }),
      Object.freeze({
        id: 'barnacle_volley',
        damageType: 'cold',
        baseDamage: 42,
        armorPenPct: 0.05,
        range: 11.0,
        weight: 2,
        minPhase: 1,
        telegraphShape: 'multi_circle',
        windupSec: 0.95,
        activeSec: 0.4,
        recoverSec: 0.8,
        cooldownSec: 3.8,
        dodgeWindowStartSec: 0.45,
        dodgeWindowEndSec: 0.95,
        playerIFrameMinSec: 0.22,
        canInterrupt: true,
        maxConcurrentHazards: 4,
      }),
      Object.freeze({
        id: 'abyssal_surge',
        damageType: 'cold',
        baseDamage: 84,
        armorPenPct: 0.2,
        range: 6.5,
        weight: 1,
        minPhase: 2,
        telegraphShape: 'ring_pulse',
        windupSec: 1.25,
        activeSec: 0.45,
        recoverSec: 1.15,
        cooldownSec: 6.5,
        dodgeWindowStartSec: 0.65,
        dodgeWindowEndSec: 1.25,
        playerIFrameMinSec: 0.25,
        canInterrupt: false,
        maxConcurrentHazards: 1,
      }),
    ]),
  }),

  fallen_archbishop: Object.freeze({
    archetypeId: 'fallen_archbishop',
    tier: 'boss',
    phaseThresholds: Object.freeze([0.65, 0.3]),
    enrageSpeedMul: 1.3,
    enrageDamageMul: 1.4,
    patterns: Object.freeze([
      Object.freeze({
        id: 'ashen_censer',
        damageType: 'fire',
        baseDamage: 62,
        armorPenPct: 0.15,
        range: 4.8,
        weight: 3,
        minPhase: 1,
        telegraphShape: 'arc_front',
        windupSec: 0.8,
        activeSec: 0.3,
        recoverSec: 0.85,
        cooldownSec: 1.9,
        dodgeWindowStartSec: 0.35,
        dodgeWindowEndSec: 0.8,
        playerIFrameMinSec: 0.22,
        canInterrupt: false,
        maxConcurrentHazards: 1,
      }),
      Object.freeze({
        id: 'salt_condemn',
        damageType: 'holy',
        baseDamage: 72,
        armorPenPct: 0.22,
        range: 12.0,
        weight: 2,
        minPhase: 2,
        telegraphShape: 'cross_beam',
        windupSec: 1.1,
        activeSec: 0.4,
        recoverSec: 0.95,
        cooldownSec: 5.0,
        dodgeWindowStartSec: 0.55,
        dodgeWindowEndSec: 1.1,
        playerIFrameMinSec: 0.24,
        canInterrupt: true,
        maxConcurrentHazards: 2,
      }),
      Object.freeze({
        id: 'drowned_requiem',
        damageType: 'shadow',
        baseDamage: 96,
        armorPenPct: 0.25,
        range: 8.5,
        weight: 1,
        minPhase: 3,
        telegraphShape: 'safe_ring',
        windupSec: 1.5,
        activeSec: 0.5,
        recoverSec: 1.3,
        cooldownSec: 9.0,
        dodgeWindowStartSec: 0.8,
        dodgeWindowEndSec: 1.5,
        playerIFrameMinSec: 0.28,
        canInterrupt: false,
        maxConcurrentHazards: 1,
      }),
    ]),
  }),
});

function assertFinite(value, name, min = -Infinity, max = Infinity) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${name} must be a finite number in [${min}, ${max}]`);
  }
  return value;
}

function readOwnObj(input, name) {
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

export function createSeededRng(seed = 2026) {
  let s = (Number(seed) >>> 0) || 1;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getBossPatternCatalog(archetypeId) {
  if (typeof archetypeId !== 'string' || !Object.prototype.hasOwnProperty.call(BOSS_PATTERN_CATALOG, archetypeId)) {
    throw new RangeError(`Unknown boss/elite archetypeId: ${String(archetypeId)}`);
  }
  return BOSS_PATTERN_CATALOG[archetypeId];
}

export function resolveBossPhase(archetypeId, hpRatio) {
  const catalog = getBossPatternCatalog(archetypeId);
  const ratio = assertFinite(hpRatio, 'hpRatio', 0, 1);
  let phase = 1;
  for (const th of catalog.phaseThresholds) {
    if (ratio <= th) phase++;
  }
  return phase;
}

export function validatePatternTimingContract(rawPattern) {
  const p = readOwnObj(rawPattern, 'pattern');
  const errors = [];

  const windup = assertFinite(p.windupSec, 'pattern.windupSec', 0, 60);
  const active = assertFinite(p.activeSec, 'pattern.activeSec', 0, 60);
  const recover = assertFinite(p.recoverSec, 'pattern.recoverSec', 0, 60);
  const cooldown = assertFinite(p.cooldownSec, 'pattern.cooldownSec', 0, 120);
  const dodgeStart = assertFinite(p.dodgeWindowStartSec, 'pattern.dodgeWindowStartSec', 0, 60);
  const dodgeEnd = assertFinite(p.dodgeWindowEndSec, 'pattern.dodgeWindowEndSec', 0, 60);
  const iFrameMin = assertFinite(p.playerIFrameMinSec, 'pattern.playerIFrameMinSec', 0, 10);

  if (windup < TIMING_CONSTRAINTS.minWindupSec || windup > TIMING_CONSTRAINTS.maxWindupSec) {
    errors.push(`windupSec out of [${TIMING_CONSTRAINTS.minWindupSec}, ${TIMING_CONSTRAINTS.maxWindupSec}]`);
  }
  if (active <= 0) errors.push('activeSec must be > 0');
  if (recover < TIMING_CONSTRAINTS.minRecoverySec) {
    errors.push(`recoverSec must be >= ${TIMING_CONSTRAINTS.minRecoverySec}`);
  }
  if (cooldown <= 0 || cooldown > TIMING_CONSTRAINTS.maxCooldownSec) {
    errors.push(`cooldownSec out of (0, ${TIMING_CONSTRAINTS.maxCooldownSec}]`);
  }
  if (iFrameMin < TIMING_CONSTRAINTS.minPlayerIFrameSec) {
    errors.push(`playerIFrameMinSec must be >= ${TIMING_CONSTRAINTS.minPlayerIFrameSec}`);
  }
  if (dodgeStart < 0 || dodgeEnd > windup || dodgeEnd <= dodgeStart) {
    errors.push('dodgeWindow must satisfy 0 <= start < end <= windupSec');
  }
  if (dodgeEnd - dodgeStart < iFrameMin) {
    errors.push('dodgeWindow duration must be >= playerIFrameMinSec');
  }
  return Object.freeze({ ok: errors.length === 0, errors: Object.freeze(errors) });
}

export function pickNextBossPattern(rawInput) {
  const inp = readOwnObj(rawInput, 'input');
  const catalog = getBossPatternCatalog(inp.archetypeId);
  const hpRatio = assertFinite(inp.hpRatio, 'hpRatio', 0, 1);
  const distance = assertFinite(inp.distance, 'distance', 0, 1000);
  const seed = inp.seed === undefined ? 1337 : assertFinite(inp.seed, 'seed', 0, 4294967295);
  const cooldowns = inp.cooldowns === undefined ? {} : readOwnObj(inp.cooldowns, 'cooldowns');

  const phase = resolveBossPhase(catalog.archetypeId, hpRatio);
  const candidates = catalog.patterns.filter((pt) => {
    if (phase < pt.minPhase) return false;
    if (distance > pt.range) return false;
    const cdLeft = cooldowns[pt.id] === undefined ? 0 : assertFinite(cooldowns[pt.id], `cooldowns.${pt.id}`, 0, 1000);
    return cdLeft <= 0;
  });

  if (candidates.length === 0) {
    return Object.freeze({ ok: false, reason: 'no_ready_pattern', phase, pattern: null });
  }

  const totalWeight = candidates.reduce((s, c) => s + c.weight, 0);
  const rng = createSeededRng(seed);
  let roll = rng() * totalWeight;
  let picked = candidates[candidates.length - 1];
  for (const c of candidates) {
    roll -= c.weight;
    if (roll <= 0) {
      picked = c;
      break;
    }
  }
  return Object.freeze({ ok: true, reason: null, phase, pattern: picked });
}

export function evaluateDodgeOutcome(rawInput) {
  const inp = readOwnObj(rawInput, 'input');
  const pt = readOwnObj(inp.pattern, 'pattern');
  const windup = assertFinite(pt.windupSec, 'pattern.windupSec', 0.01, 60);
  const dodgeStartWin = assertFinite(pt.dodgeWindowStartSec, 'pattern.dodgeWindowStartSec', 0, windup);
  const dodgeEndWin = assertFinite(pt.dodgeWindowEndSec, 'pattern.dodgeWindowEndSec', dodgeStartWin, windup);
  const offset = assertFinite(inp.dodgeStartOffsetSec, 'dodgeStartOffsetSec', 0, 60);
  const iFrame = assertFinite(inp.iFrameDurationSec, 'iFrameDurationSec', 0, 5);

  const playerDodgeEnd = offset + iFrame;
  if (offset >= dodgeStartWin && offset <= dodgeEndWin) {
    const perfectCenter = dodgeEndWin - 0.15;
    if (offset >= perfectCenter - 0.12 && offset <= dodgeEndWin) {
      return Object.freeze({ outcome: 'PERFECT_DODGE', evaded: true, phaseOffset: Math.round((offset - dodgeEndWin) * 1000) / 1000 });
    }
    return Object.freeze({ outcome: 'EVADED', evaded: true, phaseOffset: Math.round((offset - dodgeEndWin) * 1000) / 1000 });
  }
  if (offset < dodgeStartWin && playerDodgeEnd >= windup) {
    return Object.freeze({ outcome: 'EVADED', evaded: true, phaseOffset: Math.round((offset - dodgeEndWin) * 1000) / 1000 });
  }
  if (offset < dodgeStartWin) {
    return Object.freeze({ outcome: 'EARLY', evaded: false, phaseOffset: Math.round((offset - dodgeStartWin) * 1000) / 1000 });
  }
  return Object.freeze({ outcome: 'LATE', evaded: false, phaseOffset: Math.round((offset - dodgeEndWin) * 1000) / 1000 });
}

/**
 * act2_combat_damage_gemini.js calculateDamage() 와 직접 호환되는 입력 페이로드 생성
 */
export function computePatternDamageInput(rawInput) {
  const inp = readOwnObj(rawInput, 'input');
  const catalog = getBossPatternCatalog(inp.archetypeId);
  const hpRatio = assertFinite(inp.hpRatio, 'hpRatio', 0, 1);
  const patternId = inp.patternId;
  const pt = catalog.patterns.find((p) => p.id === patternId);
  if (!pt) {
    throw new RangeError(`Pattern '${String(patternId)}' not found for '${catalog.archetypeId}'`);
  }
  const phase = resolveBossPhase(catalog.archetypeId, hpRatio);
  const isEnraged = phase >= 2;
  const damageMul = isEnraged ? catalog.enrageDamageMul : 1.0;

  return Object.freeze({
    archetypeId: catalog.archetypeId,
    patternId: pt.id,
    phase,
    isEnraged,
    damageType: pt.damageType,
    baseDamage: Math.round(pt.baseDamage * damageMul * 100) / 100,
    armorPenPct: pt.armorPenPct,
  });
}
