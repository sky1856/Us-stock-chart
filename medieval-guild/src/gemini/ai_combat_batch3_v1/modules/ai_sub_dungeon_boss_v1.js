export const MODULE_ID = 'ai_sub_dungeon_boss_v1';
export const VERSION = '1.0.0';

export const DUNGEON_BOSSES = Object.freeze({
  forgotten_crypt: Object.freeze({
    dungeonId: 'forgotten_crypt',
    dungeonNameKo: '잊혀진 지하 묘지',
    bossId: 'crypt_warden',
    bossNameKo: '묘지의 파수꾼',
    maxHp: 3200,
    phase2HpRatio: 0.5,
    patterns: Object.freeze({
      phase1: Object.freeze(['bone_sweep', 'grave_slam']),
      phase2: Object.freeze(['bone_sweep', 'soul_nova', 'grave_slam']),
    }),
  }),
  hidden_vein: Object.freeze({
    dungeonId: 'hidden_vein',
    dungeonNameKo: '숨겨진 광맥 굴',
    bossId: 'vein_colossus',
    bossNameKo: '광맥의 거신',
    maxHp: 4100,
    phase2HpRatio: 0.5,
    patterns: Object.freeze({
      phase1: Object.freeze(['ore_crush', 'tunnel_charge']),
      phase2: Object.freeze(['ore_crush', 'quake_ring', 'tunnel_charge']),
    }),
  }),
});

const BOSS_REGISTRY = Object.create(null);
BOSS_REGISTRY.forgotten_crypt = DUNGEON_BOSSES.forgotten_crypt;
BOSS_REGISTRY.hidden_vein = DUNGEON_BOSSES.hidden_vein;

const PATTERN_TIMING = Object.create(null);
PATTERN_TIMING.bone_sweep = Object.freeze({ telegraphSec: 0.9, executeSec: 0.3, recoverSec: 1.0, shape: 'cone', dmgMult: 1.25 });
PATTERN_TIMING.grave_slam = Object.freeze({ telegraphSec: 1.1, executeSec: 0.35, recoverSec: 1.2, shape: 'circle', dmgMult: 1.45 });
PATTERN_TIMING.soul_nova = Object.freeze({ telegraphSec: 1.35, executeSec: 0.45, recoverSec: 1.5, shape: 'ring', dmgMult: 1.75 });
PATTERN_TIMING.ore_crush = Object.freeze({ telegraphSec: 1.0, executeSec: 0.35, recoverSec: 1.1, shape: 'cone', dmgMult: 1.35 });
PATTERN_TIMING.tunnel_charge = Object.freeze({ telegraphSec: 0.95, executeSec: 0.4, recoverSec: 1.3, shape: 'line', dmgMult: 1.5 });
PATTERN_TIMING.quake_ring = Object.freeze({ telegraphSec: 1.4, executeSec: 0.5, recoverSec: 1.6, shape: 'ring', dmgMult: 1.85 });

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

export function createSubDungeonBossState(dungeonId, seed = 3101) {
  if (typeof dungeonId !== 'string' || !Object.prototype.hasOwnProperty.call(BOSS_REGISTRY, dungeonId)) {
    return deepFreeze({ ok: false, reason: 'UNKNOWN_DUNGEON_ID' });
  }
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return deepFreeze({ ok: false, reason: 'INVALID_SEED' });
  }
  const spec = BOSS_REGISTRY[dungeonId];
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      dungeonId: spec.dungeonId,
      bossId: spec.bossId,
      bossNameKo: spec.bossNameKo,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      phase: 1,
      fsm: 'Idle',
      activePattern: null,
      patternCursor: 0,
      stateTimer: 0,
      seed,
      tickCount: 0,
    },
  });
}

function snapshotBossState(state) {
  const keys = ['dungeonId','bossId','bossNameKo','hp','maxHp','phase','fsm','activePattern','patternCursor','stateTimer','seed','tickCount'];
  const out = {};
  for (const k of keys) { const r = readOwnValue(state, k); if (!r.ok || !r.exists) return null; out[k] = r.value; }
  const spec = BOSS_REGISTRY[out.dungeonId];
  if (!spec || out.bossId !== spec.bossId || out.bossNameKo !== spec.bossNameKo) return null;
  if (out.maxHp !== spec.maxHp || typeof out.hp !== 'number' || !Number.isFinite(out.hp) || out.hp < 0 || out.hp > spec.maxHp) return null;
  if (out.phase !== 1 && out.phase !== 2) return null;
  if (!['Idle','PhaseTransition','Telegraph','Execute','Recover','Dead'].includes(out.fsm)) return null;
  if (!Number.isInteger(out.patternCursor) || out.patternCursor < 0) return null;
  if (typeof out.stateTimer !== 'number' || !Number.isFinite(out.stateTimer) || out.stateTimer < 0) return null;
  if (!Number.isInteger(out.seed) || out.seed < 0 || out.seed > 0xffffffff) return null;
  if (!Number.isInteger(out.tickCount) || out.tickCount < 0) return null;
  const cycle = out.phase === 2 ? spec.patterns.phase2 : spec.patterns.phase1;
  if (['Telegraph','Execute','Recover'].includes(out.fsm) && !cycle.includes(out.activePattern)) return null;
  if (['Idle','PhaseTransition','Dead'].includes(out.fsm) && out.activePattern !== null) return null;
  if (out.fsm === 'Dead' && out.hp !== 0) return null;
  return { spec, state: out };
}

export function stepSubDungeonBoss(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rDt = readOwnValue(input, 'dt');
  const rDmg = readOwnValue(input, 'damageTaken');
  const rEngage = readOwnValue(input, 'engage');
  if (!rDt.ok || !rDmg.ok || !rEngage.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  if (typeof rDt.value !== 'number' || !Number.isFinite(rDt.value) || rDt.value < 0 || rDt.value > 5) {
    return deepFreeze({ ok: false, reason: 'INVALID_DT' });
  }
  const dmg = rDmg.exists ? rDmg.value : 0;
  if (typeof dmg !== 'number' || !Number.isFinite(dmg) || dmg < 0) {
    return deepFreeze({ ok: false, reason: 'INVALID_DAMAGE' });
  }
  const snap = snapshotBossState(state);
  if (!snap) return deepFreeze({ ok: false, reason: 'INVALID_STATE' });
  state = snap.state;
  const spec = snap.spec;

  if (state.fsm === 'Dead') {
    return deepFreeze({ ok: true, events: [], state: { ...state, tickCount: state.tickCount + 1 } });
  }

  const events = [];
  const hp = Math.max(0, state.hp - dmg);
  let phase = state.phase;
  let fsm = state.fsm;
  let activePattern = state.activePattern;
  let cursor = state.patternCursor;
  let timer = state.stateTimer + rDt.value;

  if (hp <= 0) {
    fsm = 'Dead';
    activePattern = null;
    events.push(`BOSS_DEAD:${spec.bossId}`);
  } else {
    if (phase === 1 && hp / state.maxHp <= spec.phase2HpRatio) {
      phase = 2;
      cursor = 0;
      timer = 0;
      fsm = 'PhaseTransition';
      activePattern = null;
      events.push('ENTER_PHASE_2');
    }
    const cycle = phase === 2 ? spec.patterns.phase2 : spec.patterns.phase1;
    if (fsm === 'Idle' && rEngage.value === true) {
      activePattern = cycle[cursor % cycle.length];
      cursor += 1;
      timer = 0;
      fsm = 'Telegraph';
      events.push(`TELEGRAPH:${activePattern}`);
    } else if (fsm === 'PhaseTransition' && timer >= 1.2) {
      activePattern = cycle[cursor % cycle.length];
      cursor += 1;
      timer = 0;
      fsm = 'Telegraph';
      events.push(`TELEGRAPH:${activePattern}`);
    } else if (fsm === 'Telegraph') {
      const pt = PATTERN_TIMING[activePattern];
      if (pt && timer >= pt.telegraphSec) {
        fsm = 'Execute';
        timer = 0;
        events.push(`EXECUTE:${activePattern}`);
      }
    } else if (fsm === 'Execute') {
      const pt = PATTERN_TIMING[activePattern];
      if (pt && timer >= pt.executeSec) {
        fsm = 'Recover';
        timer = 0;
        events.push(`RECOVER:${activePattern}`);
      }
    } else if (fsm === 'Recover') {
      const pt = PATTERN_TIMING[activePattern];
      if (pt && timer >= pt.recoverSec) {
        activePattern = cycle[cursor % cycle.length];
        cursor += 1;
        timer = 0;
        fsm = 'Telegraph';
        events.push(`TELEGRAPH:${activePattern}`);
      }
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
      phase,
      fsm,
      activePattern,
      patternCursor: cursor,
      stateTimer: Number(timer.toFixed(4)),
      tickCount: state.tickCount + 1,
    },
  });
}

export const CANONICAL = deepFreeze({ dungeonIds: ['forgotten_crypt','hidden_vein'], dungeonNamesKo: ['잊혀진 지하 묘지','숨겨진 광맥 굴'], dropTableRef: '#755', companionRef: '#724' });
