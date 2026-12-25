export const MODULE_ID = 'ai_boss_father_v1';
export const VERSION = '1.1.0';

export const BOSS_MAX_HP = 12000;
export const PHASE2_HP_RATIO = 0.5;
export const DAWN_RELIC_REQ_LEVEL = 45;
export const DAWN_GREATSWORD_REQ_LEVEL = DAWN_RELIC_REQ_LEVEL;
export const PURIFY_WINDOW_DURATION = 4.0;
export const PURIFY_MAX_CHARGES = 3;

const DAWN_RELIC_MAP = Object.create(null);
DAWN_RELIC_MAP.dawn_greatsword = Object.freeze({
  weaponId: 'dawn_greatsword',
  role: 'warrior',
  labelKo: '여명의 대성검',
  reqLevel: DAWN_RELIC_REQ_LEVEL,
});
DAWN_RELIC_MAP.dawn_greatstaff = Object.freeze({
  weaponId: 'dawn_greatstaff',
  role: 'mage',
  labelKo: '여명의 대성지팡이',
  reqLevel: DAWN_RELIC_REQ_LEVEL,
});
DAWN_RELIC_MAP.dawn_twinblades = Object.freeze({
  weaponId: 'dawn_twinblades',
  role: 'rogue',
  labelKo: '여명의 쌍성검',
  reqLevel: DAWN_RELIC_REQ_LEVEL,
});
DAWN_RELIC_MAP.dawn_greatbow = Object.freeze({
  weaponId: 'dawn_greatbow',
  role: 'archer',
  labelKo: '여명의 대성궁',
  reqLevel: DAWN_RELIC_REQ_LEVEL,
});

export const DAWN_RELIC_WEAPONS = Object.freeze({
  dawn_greatsword: DAWN_RELIC_MAP.dawn_greatsword,
  dawn_greatstaff: DAWN_RELIC_MAP.dawn_greatstaff,
  dawn_twinblades: DAWN_RELIC_MAP.dawn_twinblades,
  dawn_greatbow: DAWN_RELIC_MAP.dawn_greatbow,
});

export const PATTERNS = Object.freeze({
  cleave_fan: Object.freeze({
    id: 'cleave_fan',
    labelKo: '부채꼴 대검 베기',
    shape: 'cone',
    range: 7.5,
    angleDeg: 110,
    telegraphSec: 1.15,
    executeSec: 0.35,
    recoverSec: 1.25,
    damageMultiplier: 1.35,
    minPhase: 1,
  }),
  dash_strike: Object.freeze({
    id: 'dash_strike',
    labelKo: '잠식된 돌진',
    shape: 'line',
    range: 14.0,
    width: 3.0,
    telegraphSec: 1.0,
    executeSec: 0.45,
    recoverSec: 1.4,
    damageMultiplier: 1.55,
    minPhase: 1,
  }),
  dark_wave: Object.freeze({
    id: 'dark_wave',
    labelKo: '암흑 파동',
    shape: 'ring',
    range: 12.0,
    telegraphSec: 1.35,
    executeSec: 0.5,
    recoverSec: 1.8,
    damageMultiplier: 1.9,
    minPhase: 2,
    opensPurifyWindow: true,
  }),
});

const PHASE1_CYCLE = Object.freeze(['cleave_fan', 'dash_strike']);
const PHASE2_CYCLE = Object.freeze(['cleave_fan', 'dark_wave', 'dash_strike']);

function readOwnValue(obj, key) {
  if (obj === null || typeof obj !== 'object') return { ok: false, reason: 'INVALID_OBJECT' };
  let desc;
  try {
    desc = Object.getOwnPropertyDescriptor(obj, key);
  } catch {
    return { ok: false, reason: 'PROXY_TRAP_ERROR' };
  }
  if (!desc) return { ok: true, exists: false, value: undefined };
  if (typeof desc.get === 'function' || typeof desc.set === 'function') {
    return { ok: false, reason: 'ACCESSOR_FORBIDDEN' };
  }
  return { ok: true, exists: true, value: desc.value };
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
  return value;
}

function isFiniteNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

export function resolveDawnRelicWeapon(weaponId) {
  if (typeof weaponId !== 'string') return null;
  if (!Object.prototype.hasOwnProperty.call(DAWN_RELIC_MAP, weaponId)) return null;
  return DAWN_RELIC_MAP[weaponId];
}

export function createFatherBossState(seed = 5050) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return deepFreeze({ ok: false, reason: 'INVALID_SEED' });
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      bossId: 'corrupted_father_knight',
      hp: BOSS_MAX_HP,
      maxHp: BOSS_MAX_HP,
      phase: 1,
      fsm: 'Idle',
      activePattern: null,
      patternCursor: 0,
      stateTimer: 0,
      purifyWindowOpen: false,
      purifyTimer: 0,
      purifyProgress: 0,
      corruptionStacks: 3,
      lastPurifyWeaponId: null,
      outcome: 'in_progress',
      seed,
      tickCount: 0,
    },
  });
}

export function attemptDawnPurify(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rLvl = readOwnValue(input, 'weaponLevel');
  const rWeapon = readOwnValue(input, 'weaponId');
  const rFlame = readOwnValue(input, 'flameAuraActive');
  if (!rLvl.ok || !rWeapon.ok || !rFlame.ok) {
    return deepFreeze({ ok: false, reason: rLvl.reason || rWeapon.reason || rFlame.reason || 'ACCESSOR_FORBIDDEN' });
  }
  if (state.outcome !== 'in_progress' || state.fsm === 'Dead' || state.fsm === 'Purified') {
    return deepFreeze({ ok: false, reason: 'BOSS_ALREADY_RESOLVED' });
  }
  if (state.phase < 2) {
    return deepFreeze({ ok: false, reason: 'PURIFY_NOT_AVAILABLE_PHASE_1' });
  }
  if (!state.purifyWindowOpen) {
    return deepFreeze({ ok: false, reason: 'PURIFY_WINDOW_CLOSED' });
  }
  const relic = resolveDawnRelicWeapon(rWeapon.value);
  if (!relic) {
    return deepFreeze({ ok: false, reason: 'WRONG_WEAPON' });
  }
  if (!Number.isInteger(rLvl.value) || rLvl.value < relic.reqLevel) {
    return deepFreeze({ ok: false, reason: 'WEAPON_LEVEL_TOO_LOW' });
  }
  if (rFlame.value !== true) {
    return deepFreeze({ ok: false, reason: 'FLAME_AURA_INACTIVE' });
  }

  const nextProgress = Math.min(PURIFY_MAX_CHARGES, state.purifyProgress + 1);
  const nextCorruption = Math.max(0, state.corruptionStacks - 1);
  const isPurified = nextProgress >= PURIFY_MAX_CHARGES;

  return deepFreeze({
    ok: true,
    purifyHit: true,
    purified: isPurified,
    relicUsed: relic,
    state: {
      ...state,
      purifyProgress: nextProgress,
      corruptionStacks: nextCorruption,
      purifyWindowOpen: false,
      purifyTimer: 0,
      lastPurifyWeaponId: relic.weaponId,
      fsm: isPurified ? 'Purified' : 'Staggered',
      activePattern: null,
      stateTimer: 0,
      outcome: isPurified ? 'purified_victory' : 'in_progress',
      tickCount: state.tickCount + 1,
    },
  });
}

export function stepFatherBoss(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rDt = readOwnValue(input, 'dt');
  const rDmg = readOwnValue(input, 'damageTaken');
  const rStart = readOwnValue(input, 'engage');
  if (!rDt.ok || !rDmg.ok || !rStart.ok) {
    return deepFreeze({ ok: false, reason: rDt.reason || rDmg.reason || rStart.reason || 'ACCESSOR_FORBIDDEN' });
  }
  if (!isFiniteNum(rDt.value) || rDt.value < 0 || rDt.value > 5) {
    return deepFreeze({ ok: false, reason: 'INVALID_DT' });
  }
  const dmg = rDmg.exists ? rDmg.value : 0;
  if (!isFiniteNum(dmg) || dmg < 0) {
    return deepFreeze({ ok: false, reason: 'INVALID_DAMAGE' });
  }
  if (!Number.isSafeInteger(state.tickCount) || state.tickCount >= Number.MAX_SAFE_INTEGER) {
    return deepFreeze({ ok: false, reason: 'TICK_OVERFLOW' });
  }
  if (state.outcome !== 'in_progress') {
    return deepFreeze({ ok: true, events: [], state: { ...state, tickCount: state.tickCount + 1 } });
  }

  const dt = rDt.value;
  const events = [];
  let hp = Math.max(0, state.hp - dmg);
  let phase = state.phase;
  let fsm = state.fsm;
  let activePattern = state.activePattern;
  let cursor = state.patternCursor;
  let timer = state.stateTimer + dt;
  let purifyWindowOpen = state.purifyWindowOpen;
  let purifyTimer = state.purifyTimer;
  let outcome = state.outcome;

  if (hp <= 0) {
    fsm = 'Dead';
    activePattern = null;
    purifyWindowOpen = false;
    outcome = 'slain_victory';
    events.push('BOSS_SLAIN');
  } else {
    if (phase === 1 && hp / state.maxHp <= PHASE2_HP_RATIO) {
      phase = 2;
      cursor = 0;
      timer = 0;
      fsm = 'PhaseTransition';
      activePattern = null;
      events.push('ENTER_PHASE_2');
    }

    if (purifyWindowOpen) {
      purifyTimer += dt;
      if (purifyTimer >= PURIFY_WINDOW_DURATION) {
        purifyWindowOpen = false;
        purifyTimer = 0;
        events.push('PURIFY_WINDOW_EXPIRED');
      }
    }

    const cycle = phase === 2 ? PHASE2_CYCLE : PHASE1_CYCLE;

    if (fsm === 'Idle') {
      if (rStart.value === true) {
        const nextPat = cycle[cursor % cycle.length];
        activePattern = nextPat;
        fsm = 'Telegraph';
        timer = 0;
        cursor += 1;
        events.push(`TELEGRAPH:${nextPat}`);
      }
    } else if (fsm === 'PhaseTransition') {
      if (timer >= 1.5) {
        const nextPat = cycle[cursor % cycle.length];
        activePattern = nextPat;
        fsm = 'Telegraph';
        timer = 0;
        cursor += 1;
        events.push(`TELEGRAPH:${nextPat}`);
      }
    } else if (fsm === 'Staggered') {
      if (timer >= 2.2) {
        const nextPat = cycle[cursor % cycle.length];
        activePattern = nextPat;
        fsm = 'Telegraph';
        timer = 0;
        cursor += 1;
        events.push(`TELEGRAPH:${nextPat}`);
      }
    } else if (fsm === 'Telegraph') {
      const pat = PATTERNS[activePattern];
      if (!pat) return deepFreeze({ ok: false, reason: 'CORRUPT_PATTERN' });
      if (timer >= pat.telegraphSec) {
        fsm = 'Execute';
        timer = 0;
        events.push(`EXECUTE:${pat.id}`);
      }
    } else if (fsm === 'Execute') {
      const pat = PATTERNS[activePattern];
      if (!pat) return deepFreeze({ ok: false, reason: 'CORRUPT_PATTERN' });
      if (timer >= pat.executeSec) {
        fsm = 'Recover';
        timer = 0;
        events.push(`RECOVER:${pat.id}`);
        if (pat.opensPurifyWindow === true) {
          purifyWindowOpen = true;
          purifyTimer = 0;
          events.push('PURIFY_WINDOW_OPEN');
        }
      }
    } else if (fsm === 'Recover') {
      const pat = PATTERNS[activePattern];
      if (!pat) return deepFreeze({ ok: false, reason: 'CORRUPT_PATTERN' });
      if (timer >= pat.recoverSec) {
        const nextPat = cycle[cursor % cycle.length];
        activePattern = nextPat;
        fsm = 'Telegraph';
        timer = 0;
        cursor += 1;
        events.push(`TELEGRAPH:${nextPat}`);
      }
    }
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    state: {
      bossId: state.bossId,
      hp: Number(hp.toFixed(2)),
      maxHp: state.maxHp,
      phase,
      fsm,
      activePattern,
      patternCursor: cursor,
      stateTimer: Number(timer.toFixed(4)),
      purifyWindowOpen,
      purifyTimer: Number(purifyTimer.toFixed(4)),
      purifyProgress: state.purifyProgress,
      corruptionStacks: state.corruptionStacks,
      lastPurifyWeaponId: state.lastPurifyWeaponId,
      outcome,
      seed: state.seed,
      tickCount: state.tickCount + 1,
    },
  });
}
