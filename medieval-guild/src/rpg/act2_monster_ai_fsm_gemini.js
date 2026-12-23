// act2_monster_ai_fsm_gemini.js
// Act 2 Harbor Fortress & Coastal Cave monster / elite / boss AI FSM.
// Pure ES module: import 0, DOM 0, Math.random 0, deterministic seeded PRNG (Mulberry32).
// Snapshot reads data descriptors only (getters never executed); invalid inputs fail-closed.
//
// [DOT #573 리뷰 — XX4 enemy registry 별도 매핑 필요]
// 이 모듈의 ACT2_ARCHETYPES.id는 XX4 `act2_harbor_quests_xx4.js`의 HARBOR_ENEMY_IDS와
// 아직 1:1 동일하지 않다. 일치하는 ID는 tide_crab, fallen_archbishop 뿐이며 나머지는
// 런타임 배선 전에 명시적 매핑표(또는 XX4 registry 갱신)가 필요하다(미확정 후보):
//   salt_skeleton <-> dock_rat_swarm, fortress_executioner <-> fortress_sentinel,
//   deep_tide_mother <-> XX4 registry에 대응 ID 없음(신규 등록 여부 확정 필요).
// 이 파일은 데이터·순수 FSM만 담당하며 실제 enemy registry/combat 배선은 미검증이다.

export const MODULE_ID = 'act2_monster_ai_fsm_gemini';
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
  device: 'not-verified',
});

export const AI_STATES = Object.freeze([
  'idle', 'patrol', 'aggro', 'chase', 'windup',
  'attack', 'recover', 'enrage', 'stagger', 'dead',
]);

export const ACT2_ARCHETYPES = Object.freeze({
  tide_crab: Object.freeze({
    id: 'tide_crab', tier: 'normal', maxHp: 120, aggroRange: 9, attackRange: 2.2,
    moveSpeed: 3.4, windupSec: 0.45, attackSec: 0.25, recoverSec: 0.55,
    cooldownSec: 1.4, staggerSec: 0.6, phaseThresholds: Object.freeze([]),
    patterns: Object.freeze([
      Object.freeze({ id: 'pincer_snap', damage: 18, range: 2.2, weight: 3, telegraph: 'cone_front' }),
      Object.freeze({ id: 'shell_bump', damage: 24, range: 2.6, weight: 1, telegraph: 'line_short' }),
    ]),
  }),
  salt_skeleton: Object.freeze({
    id: 'salt_skeleton', tier: 'normal', maxHp: 105, aggroRange: 11, attackRange: 2.6,
    moveSpeed: 4.1, windupSec: 0.4, attackSec: 0.2, recoverSec: 0.5,
    cooldownSec: 1.25, staggerSec: 0.5, phaseThresholds: Object.freeze([]),
    patterns: Object.freeze([
      Object.freeze({ id: 'rust_slash', damage: 21, range: 2.6, weight: 2, telegraph: 'arc_front' }),
    ]),
  }),
  fortress_executioner: Object.freeze({
    id: 'fortress_executioner', tier: 'elite', maxHp: 460, aggroRange: 13, attackRange: 3.4,
    moveSpeed: 3.6, windupSec: 0.75, attackSec: 0.35, recoverSec: 0.85,
    cooldownSec: 2.0, staggerSec: 0.9, phaseThresholds: Object.freeze([0.5]),
    enrageSpeedMul: 1.22, enrageDamageMul: 1.25,
    patterns: Object.freeze([
      Object.freeze({ id: 'salt_cleave', damage: 46, range: 3.4, weight: 3, telegraph: 'wide_arc' }),
      Object.freeze({ id: 'chain_slam', damage: 62, range: 3.8, weight: 2, telegraph: 'circle_aoe' }),
    ]),
  }),
  deep_tide_mother: Object.freeze({
    id: 'deep_tide_mother', tier: 'boss', maxHp: 1650, aggroRange: 16, attackRange: 4.5,
    moveSpeed: 3.2, windupSec: 0.85, attackSec: 0.4, recoverSec: 0.9,
    cooldownSec: 2.2, staggerSec: 1.0, phaseThresholds: Object.freeze([0.7, 0.35]),
    enrageSpeedMul: 1.25, enrageDamageMul: 1.35,
    patterns: Object.freeze([
      Object.freeze({ id: 'tidal_sweep', damage: 58, range: 4.5, weight: 3, telegraph: 'cone_wide' }),
      Object.freeze({ id: 'barnacle_volley', damage: 42, range: 11.0, weight: 2, telegraph: 'multi_circle' }),
      Object.freeze({ id: 'abyssal_surge', damage: 84, range: 6.5, weight: 1, telegraph: 'ring_pulse', minPhase: 2 }),
    ]),
  }),
  fallen_archbishop: Object.freeze({
    id: 'fallen_archbishop', tier: 'boss', maxHp: 2200, aggroRange: 18, attackRange: 4.8,
    moveSpeed: 3.8, windupSec: 0.8, attackSec: 0.35, recoverSec: 0.85,
    cooldownSec: 1.9, staggerSec: 0.85, phaseThresholds: Object.freeze([0.65, 0.3]),
    enrageSpeedMul: 1.3, enrageDamageMul: 1.4,
    patterns: Object.freeze([
      Object.freeze({ id: 'ashen_censer', damage: 62, range: 4.8, weight: 3, telegraph: 'arc_front' }),
      Object.freeze({ id: 'salt_condemn', damage: 72, range: 12.0, weight: 2, telegraph: 'cross_beam', minPhase: 2 }),
      Object.freeze({ id: 'drowned_requiem', damage: 96, range: 8.5, weight: 1, telegraph: 'safe_ring', minPhase: 3 }),
    ]),
  }),
});

const TERMINAL_STATES = new Set(['dead']);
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

// Deterministic 32-bit PRNG (Mulberry32)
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

function isFiniteNonNeg(x) {
  return typeof x === 'number' && Number.isFinite(x) && x >= 0;
}

function pickPattern(spec, phase, rand) {
  const eligible = spec.patterns.filter((p) => (p.minPhase ?? 1) <= phase);
  const pool = eligible.length ? eligible : spec.patterns;
  const total = pool.reduce((s, p) => s + p.weight, 0);
  let r = rand() * total;
  for (const p of pool) {
    r -= p.weight;
    if (r <= 0) return p;
  }
  return pool[pool.length - 1];
}

export function createMonsterAiFsm(config = {}) {
  const cfg = snapshot(config, ['archetypeId', 'seed', 'patrolWaitSec', 'maxDt']);
  if (!cfg) return fail('malformed-config');
  const spec = typeof cfg.archetypeId === 'string' && Object.hasOwn(ACT2_ARCHETYPES, cfg.archetypeId)
    ? ACT2_ARCHETYPES[cfg.archetypeId]
    : null;
  if (!spec) return fail('unknown-archetype');
  const seed = cfg.seed === undefined ? 20261223 : cfg.seed;
  if (!Number.isSafeInteger(seed)) return fail('invalid-seed');
  const patrolWaitSec = cfg.patrolWaitSec === undefined ? 2.0 : cfg.patrolWaitSec;
  const maxDt = cfg.maxDt === undefined ? 0.1 : cfg.maxDt;
  if (!isFiniteNonNeg(patrolWaitSec) || patrolWaitSec === 0) return fail('invalid-patrol-wait');
  if (!isFiniteNonNeg(maxDt) || maxDt === 0 || maxDt > 1.0) return fail('invalid-max-dt');

  const rng = createSeededRng(seed);
  let state = 'idle';
  let stateTime = 0;
  let cooldown = 0;
  let phase = 1;
  const enteredPhases = new Set([1]);
  let enrageTriggered = false;
  let activePattern = null;
  let attackSeq = 0;
  let lastHpRatio = 1;

  function view(events = []) {
    return Object.freeze({
      ok: true,
      archetypeId: spec.id,
      tier: spec.tier,
      state,
      phase,
      enraged: enrageTriggered,
      stateTime: Number(stateTime.toFixed(6)),
      cooldown: Number(cooldown.toFixed(6)),
      activePattern,
      attackSeq,
      events: Object.freeze(events),
    });
  }

  function transition(next, events, reason) {
    if (state === next) return;
    const prev = state;
    state = next;
    stateTime = 0;
    events.push(Object.freeze({ type: 'state', from: prev, to: next, reason }));
  }

  function applyPhaseAndEnrage(hpRatio, events) {
    for (let i = 0; i < spec.phaseThresholds.length; i += 1) {
      const targetPhase = i + 2;
      if (hpRatio <= spec.phaseThresholds[i] && !enteredPhases.has(targetPhase)) {
        enteredPhases.add(targetPhase);
        phase = targetPhase;
        events.push(Object.freeze({ type: 'phase', phase: targetPhase, hpRatio }));
        if (targetPhase === spec.phaseThresholds.length + 1 && !enrageTriggered) {
          enrageTriggered = true;
          transition('enrage', events, 'phase-enrage');
        }
      }
    }
  }

  function step(rawDt, rawCtx = {}) {
    if (typeof rawDt !== 'number' || !Number.isFinite(rawDt) || rawDt < 0) {
      return fail('invalid-dt');
    }
    const ctx = snapshot(rawCtx, ['hp', 'maxHp', 'distance', 'stagger', 'forceAttack', 'hasTarget']);
    if (!ctx) return fail('malformed-context');
    const maxHp = ctx.maxHp === undefined ? spec.maxHp : ctx.maxHp;
    const hp = ctx.hp === undefined ? spec.maxHp : ctx.hp;
    const distance = ctx.distance === undefined ? Infinity : ctx.distance;
    const hasTarget = ctx.hasTarget === undefined ? Number.isFinite(distance) : ctx.hasTarget;
    if (typeof maxHp !== 'number' || !Number.isFinite(maxHp) || maxHp <= 0) return fail('invalid-max-hp');
    if (typeof hp !== 'number' || !Number.isFinite(hp) || hp < 0 || hp > maxHp) return fail('invalid-hp');
    if (typeof distance !== 'number' || Number.isNaN(distance) || distance < 0) return fail('invalid-distance');
    if (typeof hasTarget !== 'boolean') return fail('invalid-has-target');

    const dt = Math.min(rawDt, maxDt);
    const events = [];

    // Dead state is terminal; no attacks, phases, or transitions out.
    if (hp === 0) {
      if (state !== 'dead') {
        activePattern = null;
        cooldown = 0;
        transition('dead', events, 'hp-zero');
      } else if (ctx.forceAttack === true) {
        events.push(Object.freeze({ type: 'rejected', reason: 'dead-cannot-attack' }));
      }
      return view(events);
    }
    if (TERMINAL_STATES.has(state)) {
      if (ctx.forceAttack === true) {
        events.push(Object.freeze({ type: 'rejected', reason: 'dead-cannot-attack' }));
      }
      return view(events);
    }

    stateTime += dt;
    cooldown = Math.max(0, cooldown - dt);
    const hpRatio = hp / maxHp;
    lastHpRatio = hpRatio;

    // Stagger interrupts active windup/chase/recover (not dead).
    if (ctx.stagger === true && state !== 'stagger') {
      activePattern = null;
      transition('stagger', events, 'stagger-hit');
      return view(events);
    }

    applyPhaseAndEnrage(hpRatio, events);

    const speedMul = enrageTriggered ? (spec.enrageSpeedMul ?? 1) : 1;
    const dmgMul = enrageTriggered ? (spec.enrageDamageMul ?? 1) : 1;

    switch (state) {
      case 'enrage': {
        if (stateTime >= 0.4) {
          transition(hasTarget ? 'chase' : 'idle', events, 'enrage-complete');
        }
        break;
      }
      case 'stagger': {
        if (stateTime >= spec.staggerSec) {
          transition(hasTarget ? 'chase' : 'idle', events, 'stagger-end');
        }
        break;
      }
      case 'idle': {
        if (hasTarget && distance <= spec.aggroRange) {
          transition('aggro', events, 'target-spotted');
        } else if (stateTime >= patrolWaitSec) {
          transition('patrol', events, 'patrol-start');
        }
        break;
      }
      case 'patrol': {
        if (hasTarget && distance <= spec.aggroRange) {
          transition('aggro', events, 'target-spotted');
        } else if (stateTime >= patrolWaitSec) {
          transition('idle', events, 'patrol-rest');
        }
        break;
      }
      case 'aggro': {
        if (!hasTarget) {
          transition('idle', events, 'target-lost');
        } else if (stateTime >= 0.2) {
          transition('chase', events, 'engage');
        }
        break;
      }
      case 'chase': {
        if (!hasTarget) {
          transition('idle', events, 'target-lost');
        } else if ((ctx.forceAttack === true || distance <= spec.attackRange) && cooldown <= 0) {
          const picked = pickPattern(spec, phase, rng);
          activePattern = Object.freeze({
            id: picked.id,
            telegraph: picked.telegraph,
            range: picked.range,
            damage: Math.round(picked.damage * dmgMul),
            speedMul,
            windupSec: spec.windupSec,
          });
          transition('windup', events, 'attack-telegraph');
          events.push(Object.freeze({ type: 'telegraph', pattern: activePattern }));
        }
        break;
      }
      case 'windup': {
        if (stateTime >= spec.windupSec) {
          attackSeq += 1;
          transition('attack', events, 'windup-complete');
          events.push(Object.freeze({ type: 'attack', seq: attackSeq, pattern: activePattern }));
        }
        break;
      }
      case 'attack': {
        if (stateTime >= spec.attackSec) {
          cooldown = spec.cooldownSec / speedMul;
          activePattern = null;
          transition('recover', events, 'attack-complete');
        }
        break;
      }
      case 'recover': {
        if (stateTime >= spec.recoverSec) {
          transition(hasTarget ? 'chase' : 'idle', events, 'recover-complete');
        }
        break;
      }
      default:
        return fail('unreachable-state');
    }

    return view(events);
  }

  return Object.freeze({
    moduleId: MODULE_ID,
    version: MODULE_VERSION,
    archetypeId: spec.id,
    step,
    getState: () => view([]),
    isDead: () => state === 'dead',
    getLastHpRatio: () => lastHpRatio,
  });
}
