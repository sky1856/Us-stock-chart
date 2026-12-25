export const MODULE_ID = 'ai_field_boss_4pack_v1';
export const VERSION = '1.0.0';

const FIELD_BOSS_SPECS = Object.create(null);
FIELD_BOSS_SPECS.ash_fang = Object.freeze({
  bossId: 'ash_fang',
  nameKo: '잿빛 송곳니',
  archetype: 'beast_lunge',
  maxHp: 2400,
  enrageRatio: 0.35,
  leashRange: 30,
  signaturePattern: 'pack_howl_lunge',
  telegraphSec: 0.85,
  recoverSec: 1.0,
});
FIELD_BOSS_SPECS.rusty_pickaxe_giant = Object.freeze({
  bossId: 'rusty_pickaxe_giant',
  nameKo: '녹슨 곡괭이 거인',
  archetype: 'heavy_cleave',
  maxHp: 3800,
  enrageRatio: 0.4,
  leashRange: 26,
  signaturePattern: 'pickaxe_earthquake',
  telegraphSec: 1.3,
  recoverSec: 1.45,
});
FIELD_BOSS_SPECS.swamp_black_knight = Object.freeze({
  bossId: 'swamp_black_knight',
  nameKo: '늪의 흑기사',
  archetype: 'shield_counter',
  maxHp: 4200,
  enrageRatio: 0.35,
  leashRange: 28,
  signaturePattern: 'mire_thrust',
  telegraphSec: 1.0,
  recoverSec: 1.15,
});
FIELD_BOSS_SPECS.ash_commander = Object.freeze({
  bossId: 'ash_commander',
  nameKo: '잿빛 사령관',
  archetype: 'tactical_summon',
  maxHp: 5000,
  enrageRatio: 0.45,
  leashRange: 34,
  signaturePattern: 'banner_volley',
  telegraphSec: 1.15,
  recoverSec: 1.25,
});

export const FIELD_BOSS_IDS = Object.freeze([
  'ash_fang',
  'rusty_pickaxe_giant',
  'swamp_black_knight',
  'ash_commander',
]);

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

// #755 drop-table canonical id is red_pickaxe_giant; this module's internal
// canonical id is rusty_pickaxe_giant. The alias adapter bridges the two:
// create/step accept the #755 id and normalize state.bossId to rusty_*.
export const FIELD_BOSS_ID_ALIASES = Object.freeze({
  red_pickaxe_giant: 'rusty_pickaxe_giant',
});

export function resolveFieldBossId(bossId) {
  if (typeof bossId !== 'string') return null;
  if (Object.prototype.hasOwnProperty.call(FIELD_BOSS_SPECS, bossId)) return bossId;
  if (Object.prototype.hasOwnProperty.call(FIELD_BOSS_ID_ALIASES, bossId)) {
    return FIELD_BOSS_ID_ALIASES[bossId];
  }
  return null;
}

export function getFieldBossSpec(bossId) {
  const canonicalId = resolveFieldBossId(bossId);
  if (!canonicalId) return null;
  return FIELD_BOSS_SPECS[canonicalId];
}

export function createFieldBossState(bossId, seed = 4101) {
  const spec = getFieldBossSpec(bossId);
  if (!spec) return deepFreeze({ ok: false, reason: 'UNKNOWN_FIELD_BOSS_ID' });
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return deepFreeze({ ok: false, reason: 'INVALID_SEED' });
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    requestedBossId: bossId,
    canonicalBossId: spec.bossId,
    aliasApplied: bossId !== spec.bossId,
    state: {
      bossId: spec.bossId,
      nameKo: spec.nameKo,
      archetype: spec.archetype,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      enraged: false,
      fsm: 'Idle',
      stateTimer: 0,
      signatureReady: true,
      telegraphPattern: null,
      seed,
      tickCount: 0,
    },
  });
}

function snapshotFieldState(state) {
  const keys = ['bossId','nameKo','archetype','hp','maxHp','enraged','fsm','stateTimer','signatureReady','telegraphPattern','seed','tickCount'];
  const out = {};
  for (const k of keys) { const r = readOwnValue(state, k); if (!r.ok || !r.exists) return null; out[k] = r.value; }
  const spec = getFieldBossSpec(out.bossId);
  if (!spec || out.nameKo !== spec.nameKo || out.archetype !== spec.archetype || out.maxHp !== spec.maxHp) return null;
  out.bossId = spec.bossId; // normalize #755 alias red_* -> canonical rusty_*
  if (typeof out.hp !== 'number' || !Number.isFinite(out.hp) || out.hp < 0 || out.hp > spec.maxHp) return null;
  if (typeof out.enraged !== 'boolean' || typeof out.signatureReady !== 'boolean') return null;
  if (!['Idle','Chase','Telegraph','Attack','Recover','Dead'].includes(out.fsm)) return null;
  if (typeof out.stateTimer !== 'number' || !Number.isFinite(out.stateTimer) || out.stateTimer < 0) return null;
  if (!Number.isInteger(out.seed) || out.seed < 0 || out.seed > 0xffffffff) return null;
  if (!Number.isInteger(out.tickCount) || out.tickCount < 0) return null;
  if (['Telegraph','Attack'].includes(out.fsm) && out.telegraphPattern !== 'basic' && out.telegraphPattern !== spec.signaturePattern) return null;
  if (!['Telegraph','Attack'].includes(out.fsm) && out.telegraphPattern !== null) return null;
  if (out.fsm === 'Dead' && out.hp !== 0) return null;
  return { spec, state: out };
}

export function stepFieldBoss(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const snap = snapshotFieldState(state);
  if (!snap) return deepFreeze({ ok: false, reason: 'INVALID_STATE' });
  state = snap.state;
  const spec = snap.spec;

  const rDt = readOwnValue(input, 'dt');
  const rDmg = readOwnValue(input, 'damageTaken');
  const rDist = readOwnValue(input, 'distanceToTarget');
  const rHomeDist = readOwnValue(input, 'distanceFromHome');
  if (!rDt.ok || !rDmg.ok || !rDist.ok || !rHomeDist.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  if (typeof rDt.value !== 'number' || !Number.isFinite(rDt.value) || rDt.value < 0 || rDt.value > 5) {
    return deepFreeze({ ok: false, reason: 'INVALID_DT' });
  }
  const dmg = rDmg.exists ? rDmg.value : 0;
  const dist = rDist.exists ? rDist.value : 99;
  const homeDist = rHomeDist.exists ? rHomeDist.value : 0;
  if (typeof dmg !== 'number' || !Number.isFinite(dmg) || dmg < 0) {
    return deepFreeze({ ok: false, reason: 'INVALID_DAMAGE' });
  }
  if (typeof dist !== 'number' || !Number.isFinite(dist) || dist < 0) {
    return deepFreeze({ ok: false, reason: 'INVALID_DISTANCE' });
  }
  if (typeof homeDist !== 'number' || !Number.isFinite(homeDist) || homeDist < 0) {
    return deepFreeze({ ok: false, reason: 'INVALID_HOME_DISTANCE' });
  }

  if (state.fsm === 'Dead') {
    return deepFreeze({ ok: true, events: [], state: { ...state, tickCount: state.tickCount + 1 } });
  }

  const events = [];
  let hp = Math.max(0, state.hp - dmg);
  let enraged = state.enraged;
  let fsm = state.fsm;
  let timer = state.stateTimer + rDt.value;
  let signatureReady = state.signatureReady;
  let telegraphPattern = state.telegraphPattern;

  if (hp <= 0) {
    fsm = 'Dead'; telegraphPattern = null;
    events.push(`FIELD_BOSS_DEFEATED:${spec.bossId}`);
  } else if (homeDist > spec.leashRange) {
    fsm = 'Idle';
    hp = spec.maxHp;
    enraged = false;
    timer = 0;
    signatureReady = true; telegraphPattern = null;
    events.push('LEASH_RESET');
  } else {
    if (!enraged && hp / spec.maxHp <= spec.enrageRatio) {
      enraged = true;
      signatureReady = true;
      events.push(`ENRAGE:${spec.bossId}`);
    }
    const telegraph = enraged ? spec.telegraphSec * 0.85 : spec.telegraphSec;
    if (fsm === 'Idle' && dist <= 16) {
      fsm = 'Chase';
      timer = 0;
      events.push('AGGRO');
    } else if (fsm === 'Chase' && dist <= 5.5) {
      fsm = 'Telegraph';
      timer = 0;
      telegraphPattern = signatureReady ? spec.signaturePattern : 'basic';
      events.push(signatureReady ? `TELEGRAPH_SIG:${spec.signaturePattern}` : 'TELEGRAPH_BASIC');
    } else if (fsm === 'Telegraph' && timer >= telegraph) {
      fsm = 'Attack';
      timer = 0;
      if (telegraphPattern === spec.signaturePattern) {
        events.push(`EXECUTE_SIG:${spec.signaturePattern}`);
        signatureReady = false;
      } else {
        events.push('EXECUTE_BASIC');
      }
    } else if (fsm === 'Attack' && timer >= 0.35) {
      fsm = 'Recover'; telegraphPattern = null;
      timer = 0;
      events.push('RECOVER');
    } else if (fsm === 'Recover' && timer >= spec.recoverSec) {
      fsm = dist <= 5.5 ? 'Telegraph' : 'Chase';
      timer = 0;
      if (fsm === 'Telegraph') { telegraphPattern = 'basic'; events.push('TELEGRAPH_BASIC'); }
    }
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    state: {
      ...state,
      hp: Number(hp.toFixed(2)),
      enraged,
      fsm,
      stateTimer: Number(timer.toFixed(4)),
      signatureReady,
      telegraphPattern,
      tickCount: state.tickCount + 1,
    },
  });
}

export const CANONICAL = deepFreeze({
  fieldBossIds: FIELD_BOSS_IDS,
  dropTableRef: '#755',
  dropTableBossId: 'red_pickaxe_giant',
  fieldBossIdAliases: FIELD_BOSS_ID_ALIASES,
});
