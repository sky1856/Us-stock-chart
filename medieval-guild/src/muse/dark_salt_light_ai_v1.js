// dark_salt_light_ai_v1.js
//
// Dark Salt lightweight character AI — transplantable pure-logic module.
// NOT an LLM, no network, no DOM, zero imports (host injects ctx/deps).
//
// Design: utility AI + behaviour-tree/state-machine hybrid, deterministic
// (seeded hash jitter, Math.random is never used), tick-budget capped for
// web / iPhone. The module only DECIDES and returns intents; the host
// executes movement/combat. Character state stays host-owned; per-
// character AI state (profile, think stagger) is isolated inside.
//
// Transplant lifecycle (DarkChoco block spec):
//   const ai = createLightAiModule({ seed, difficulty, tickBudget, maxActors });
//   ai.init(ctx);            // ctx = { hostId, emitIntent? } injected
//   ai.attach(id, profile);  // per character, personality/tactic weights
//   ai.update(dt, state);    // -> { ok, intents:[...] } host executes
//   ai.swapProfile(id, p);   // hot-swap, validated before replacing
//   ai.detach(id);
//   ai.dispose();            // idempotent
//
// All inputs are hostile: snapshotted through own-property descriptors
// (getters never invoked), exact fields only, bounded finite numbers,
// duplicate IDs rejected, Proxy/revoked-proxy fail closed, and every
// rejection leaves module state unchanged. verified/applied stay false:
// nothing here proves main-game wiring or real-device FPS.

export const BLOCK_META = Object.freeze({
  blockId: 'dark-salt-light-ai-v1',
  version: '1.0.0',
  kind: 'lifecycle',
  deps: Object.freeze([]),
  isLlm: false,
  verified: false,
  applied: false,
  mergeAllowed: false,
  baseMain: '8bdcc7b7',
  note: 'Pure decision module returning intents. Host wiring, balance and real-device FPS are unverified.',
});

export const DIFFICULTY = Object.freeze(['easy', 'normal', 'hard', 'nightmare']);
export const PROFILE_KIND = Object.freeze(['monster', 'companion']);
export const ROLE = Object.freeze(['melee', 'ranger', 'mage', 'support', 'brute', 'skirmisher']);
export const TACTIC = Object.freeze(['balanced', 'focus', 'heal', 'protect', 'retreat']);
export const SKILL_KIND = Object.freeze(['damage', 'heal', 'shield']);
export const ACTION = Object.freeze(['idle', 'chase', 'attack', 'skill', 'heal', 'protect', 'retreat', 'hold', 'dead']);
export const TRAIT = Object.freeze(['none', 'shadow_guard', 'kill_stealer', 'heal_obsessed', 'berserk', 'radius_guard', 'assassin', 'coward', 'greedy', 'duelist']);

// Extreme personality presets: each trait visibly changes intent choice
// (proven in QA), not just weight nudges.
const preset = (kind, role, tactic, trait, aggression, retreatHpRatio, weights) =>
  Object.freeze({ kind, role, tactic, trait, aggression, retreatHpRatio, weights: Object.freeze(weights) });
export const PROFILE_PRESETS = Object.freeze({
  shield_shadow: preset('companion', 'melee', 'protect', 'shadow_guard', 0.5, 0.1, { threat: 3, lowHp: 0, proximity: 1, heal: 0, protect: 10, focus: 10 }),
  archer_kill_stealer: preset('companion', 'ranger', 'focus', 'kill_stealer', 0.9, 0.35, { threat: 0, lowHp: 10, proximity: 0, heal: 0, protect: 0, focus: 0 }),
  mage_heal_obsessed: preset('companion', 'mage', 'heal', 'heal_obsessed', 0.2, 0.4, { threat: 0, lowHp: 1, proximity: 0, heal: 10, protect: 1, focus: 0 }),
  berserker: preset('companion', 'brute', 'balanced', 'berserk', 1, 0, { threat: 1, lowHp: 3, proximity: 3, heal: 0, protect: 0, focus: 0 }),
  radius_guardian: preset('companion', 'melee', 'protect', 'radius_guard', 0.4, 0.15, { threat: 2, lowHp: 0, proximity: 5, heal: 0, protect: 5, focus: 5 }),
  assassin: preset('companion', 'skirmisher', 'focus', 'assassin', 0.8, 0.3, { threat: 0, lowHp: 10, proximity: 0, heal: 0, protect: 0, focus: 0 }),
  coward_recruit: preset('companion', 'melee', 'balanced', 'coward', 0.1, 0.55, { threat: 0, lowHp: 1, proximity: 5, heal: 1, protect: 0, focus: 0 }),
  greedy_mercenary: preset('companion', 'skirmisher', 'balanced', 'greedy', 0.6, 0.3, { threat: 1, lowHp: 2, proximity: 1, heal: 0, protect: 0, focus: 0 }),
  honor_duelist: preset('companion', 'melee', 'focus', 'duelist', 0.85, 0.05, { threat: 5, lowHp: 0, proximity: 0, heal: 0, protect: 0, focus: 10 }),
});

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const MAX_ID = 64;
const MAX_ENTITIES = 32;
const MAX_SKILLS = 16;
const MAX_COORD = 100000;
const MAX_HP = 1000000000;
const OPS_PER_ENTITY = 4;
const OPS_PER_SKILL = 2;
const OPS_BASE = 8;

const DIFFICULTY_PROFILE = Object.freeze({
  easy: Object.freeze({ aggressionBonus: -0.15, skillThreshold: 0.75, reactionTicks: 18, retreatBonus: 0.1, damageScale: 0.8 }),
  normal: Object.freeze({ aggressionBonus: 0, skillThreshold: 0.55, reactionTicks: 12, retreatBonus: 0, damageScale: 1 }),
  hard: Object.freeze({ aggressionBonus: 0.12, skillThreshold: 0.4, reactionTicks: 8, retreatBonus: -0.05, damageScale: 1.15 }),
  nightmare: Object.freeze({ aggressionBonus: 0.25, skillThreshold: 0.28, reactionTicks: 5, retreatBonus: -0.1, damageScale: 1.35 }),
});

export function difficultyProfile(level) {
  if (typeof level !== 'string' || !DIFFICULTY.includes(level)) return fail('INVALID_DIFFICULTY');
  return freeze({ ok: true, level, ...DIFFICULTY_PROFILE[level], verified: false, applied: false });
}

// ---------- hostile-input snapshot helpers ----------

function fail(reason) {
  return freeze({ ok: false, reason, verified: false, applied: false });
}
function freeze(o) {
  if (o && typeof o === 'object') {
    for (const v of Object.values(o)) if (v && typeof v === 'object') freeze(v);
    Object.freeze(o);
  }
  return o;
}
function isPlainObject(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  try {
    const p = Object.getPrototypeOf(v);
    return p === Object.prototype || p === null;
  } catch { return false; }
}
// Snapshot exact fields through descriptors; null on any anomaly.
function snap(obj, fields) {
  try {
    if (!isPlainObject(obj)) return null;
    const keys = Reflect.ownKeys(obj);
    if (keys.length !== fields.length) return null;
    const out = {};
    for (const f of fields) {
      const d = Object.getOwnPropertyDescriptor(obj, f);
      if (!d || !('value' in d) || !d.enumerable) return null;
      out[f] = d.value;
    }
    return out;
  } catch { return null; }
}
function snapArray(arr, max) {
  try {
    if (!Array.isArray(arr) || arr.length > max) return null;
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      const d = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!d || !('value' in d)) return null; // holes / accessors rejected
      out.push(d.value);
    }
    return out;
  } catch { return null; }
}
const isId = (v) => typeof v === 'string' && v.length <= MAX_ID && ID_RE.test(v);
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const isInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const clamp01 = (v) => Math.min(1, Math.max(0, v));

// Deterministic hash jitter in [0,1): seed+tick+ids, no Math.random.
function jitter(seed, tick, a, b) {
  let h = (seed ^ Math.imul(tick + 1, 2654435761)) >>> 0;
  const s = a + '|' + b;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
export function createSeededRng(seed) {
  if (!isInt(seed, 0, 4294967295)) return fail('INVALID_SEED');
  let s = seed >>> 0;
  return freeze({
    ok: true,
    next() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  });
}

// ---------- schema validators ----------

const PROFILE_FIELDS = ['kind', 'role', 'tactic', 'trait', 'aggression', 'retreatHpRatio', 'weights'];
const WEIGHT_FIELDS = ['threat', 'lowHp', 'proximity', 'heal', 'protect', 'focus'];
function validProfile(p) {
  const s = snap(p, PROFILE_FIELDS);
  if (!s) return null;
  if (!PROFILE_KIND.includes(s.kind) || !ROLE.includes(s.role) || !TACTIC.includes(s.tactic) || !TRAIT.includes(s.trait)) return null;
  if (!isNum(s.aggression, 0, 1) || !isNum(s.retreatHpRatio, 0, 0.95)) return null;
  const w = snap(s.weights, WEIGHT_FIELDS);
  if (!w) return null;
  for (const f of WEIGHT_FIELDS) if (!isNum(w[f], 0, 10)) return null;
  return { ...s, weights: w };
}
const ENTITY_FIELDS = ['id', 'hp', 'maxHp', 'x', 'y', 'threat'];
function validEntity(e) {
  const s = snap(e, ENTITY_FIELDS);
  if (!s || !isId(s.id)) return null;
  if (!isNum(s.maxHp, 1, MAX_HP) || !isNum(s.hp, 0, s.maxHp)) return null;
  if (!isNum(s.x, -MAX_COORD, MAX_COORD) || !isNum(s.y, -MAX_COORD, MAX_COORD)) return null;
  if (!isNum(s.threat, 0, 1000000)) return null;
  return s;
}
const SKILL_FIELDS = ['id', 'kind', 'range', 'power', 'ready'];
function validSkill(k) {
  const s = snap(k, SKILL_FIELDS);
  if (!s || !isId(s.id) || !SKILL_KIND.includes(s.kind)) return null;
  if (!isNum(s.range, 0, 1000) || !isNum(s.power, 0, 1000000) || typeof s.ready !== 'boolean') return null;
  return s;
}
function validEntityList(list) {
  const arr = snapArray(list, MAX_ENTITIES);
  if (!arr) return null;
  const seen = new Set(); const out = [];
  for (const e of arr) {
    const v = validEntity(e);
    if (!v || seen.has(v.id)) return null;
    seen.add(v.id); out.push(v);
  }
  return out;
}
function validSkillList(list) {
  const arr = snapArray(list, MAX_SKILLS);
  if (!arr) return null;
  const seen = new Set(); const out = [];
  for (const k of arr) {
    const v = validSkill(k);
    if (!v || seen.has(v.id)) return null;
    seen.add(v.id); out.push(v);
  }
  return out;
}
const CHAR_FIELDS = ['id', 'hp', 'maxHp', 'x', 'y', 'hostiles', 'allies', 'skills', 'focusTargetId', 'loot'];
function validCharacter(c) {
  const s = snap(c, CHAR_FIELDS);
  if (!s || !isId(s.id)) return null;
  if (!isNum(s.maxHp, 1, MAX_HP) || !isNum(s.hp, 0, s.maxHp)) return null;
  if (!isNum(s.x, -MAX_COORD, MAX_COORD) || !isNum(s.y, -MAX_COORD, MAX_COORD)) return null;
  if (!(s.focusTargetId === null || isId(s.focusTargetId))) return null;
  const hostiles = validEntityList(s.hostiles);
  const allies = validEntityList(s.allies);
  const skills = validSkillList(s.skills);
  if (!hostiles || !allies || !skills) return null;
  if (hostiles.some((h) => h.id === s.id) || allies.some((a) => a.id === s.id)) return null;
  const loot = s.loot === null ? null : validEntity(s.loot);
  if (s.loot !== null && !loot) return null;
  return { ...s, hostiles, allies, skills, loot };
}

// ---------- core decision (pure) ----------

function decideOne(cfg, profile, ch, tick) {
  const diff = DIFFICULTY_PROFILE[cfg.difficulty];
  const hpRatio = ch.hp / ch.maxHp;
  const base = { characterId: ch.id, targetId: null, skillId: null, move: null };
  if (ch.hp <= 0) return { ...base, action: 'dead', state: 'dead', score: 0 };
  const living = ch.hostiles.filter((h) => h.hp > 0);
  const aggression = clamp01(profile.aggression + diff.aggressionBonus);
  const retreatAt = Math.min(0.95, Math.max(0, profile.retreatHpRatio + diff.retreatBonus - aggression * 0.05));
  const wantsRetreat = profile.trait === 'berserk' ? false
    : profile.tactic === 'retreat' || hpRatio <= retreatAt;

  // --- extreme personality traits: hard branches, not weight nudges ---
  const trait = profile.trait;
  const ward = ch.allies.find((a) => a.id === ch.focusTargetId && a.hp > 0)
    || [...ch.allies].filter((a) => a.hp > 0).sort((a, b) => b.threat - a.threat || (a.id < b.id ? -1 : 1))[0] || null;
  const weakest = [...living].sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp) || a.hp - b.hp || (a.id < b.id ? -1 : 1))[0] || null;
  const nearest = [...living].sort((a, b) => dist(ch, a) - dist(ch, b) || (a.id < b.id ? -1 : 1))[0] || null;
  const strike = (t, state) => {
    const dmg = bestSkill(ch.skills, 'damage');
    const d = dist(ch, t);
    const reach = dmg && dmg.range > 2.2 ? dmg.range : 1.6;
    if (d > reach) return { ...base, action: 'chase', state, targetId: t.id, move: dir(ch, t), score: 1 };
    if (dmg && d <= dmg.range && (trait === 'kill_stealer' || trait === 'heal_obsessed'
      ? dmg.power >= t.hp // kill-shot only: MP miser / steal the last hit
      : trait === 'berserk' ? hpRatio < 0.6 : dmg.power >= 80)) {
      return { ...base, action: 'skill', state, targetId: t.id, skillId: dmg.id, score: 1 };
    }
    return { ...base, action: 'attack', state, targetId: t.id, score: 1 };
  };
  if (trait === 'greedy' && ch.loot && hpRatio > 0.3) {
    // Loot first, combat later — even with a killable enemy beside it.
    if (dist(ch, ch.loot) > 0.8) return { ...base, action: 'chase', state: 'loot', targetId: ch.loot.id, move: dir(ch, ch.loot), score: 1 };
    return { ...base, action: 'hold', state: 'loot_pickup', targetId: ch.loot.id, score: 1 };
  }
  if (trait === 'shadow_guard' && ward) {
    const threatToWard = [...living].sort((a, b) => dist(ward, a) - dist(ward, b) || (a.id < b.id ? -1 : 1))[0];
    if (dist(ch, ward) > 2) return { ...base, action: 'chase', state: 'shadow', targetId: ward.id, move: dir(ch, ward), score: 1 };
    const shield = bestSkill(ch.skills, 'shield');
    if (shield && threatToWard && dist(ward, threatToWard) <= 4) {
      return { ...base, action: 'protect', state: 'body_block', targetId: ward.id, skillId: shield.id, score: 1 };
    }
    if (threatToWard) return strike(threatToWard, 'shadow');
    return { ...base, action: 'hold', state: 'shadow', targetId: ward.id, score: 0 };
  }
  if (trait === 'radius_guard' && ward) {
    if (dist(ch, ward) > 6) return { ...base, action: 'chase', state: 'return_to_radius', targetId: ward.id, move: dir(ch, ward), score: 1 };
    const inside = living.filter((h) => dist(ward, h) <= 6);
    if (!inside.length) return { ...base, action: 'hold', state: 'guard_radius', targetId: ward.id, score: 0 };
    return strike(inside.sort((a, b) => dist(ward, a) - dist(ward, b))[0], 'guard_radius');
  }
  if (trait === 'coward') {
    if (nearest && dist(ch, nearest) <= 6 && hpRatio < 0.85) {
      return { ...base, action: 'retreat', state: 'flee', targetId: nearest.id, move: dir(nearest, ch), score: 1 };
    }
    if (ward && dist(ch, ward) > 2) return { ...base, action: 'chase', state: 'return', targetId: ward.id, move: dir(ch, ward), score: 0 };
    if (nearest && hpRatio >= 0.85) return strike(nearest, 'brave_moment');
    return { ...base, action: 'idle', state: 'return', score: 0 };
  }
  if (living.length && trait === 'kill_stealer') {
    if (nearest && dist(ch, nearest) < 3) {
      return { ...base, action: 'retreat', state: 'keep_distance', targetId: nearest.id, move: dir(nearest, ch), score: 1 };
    }
    return strike(weakest, 'kill_steal');
  }
  if (living.length && trait === 'assassin') {
    const isolated = living.every((h) => h.id === weakest.id || dist(weakest, h) > 4);
    if (weakest.hp / weakest.maxHp > 0.4 && !isolated) {
      return { ...base, action: 'hold', state: 'stalk', targetId: weakest.id, move: dir(ch, weakest), score: 0 };
    }
    return strike(weakest, 'assassinate');
  }
  if (living.length && trait === 'duelist') {
    const opponent = [...living].sort((a, b) => b.hp - a.hp || b.threat - a.threat || (a.id < b.id ? -1 : 1))[0];
    return strike(opponent, 'duel'); // strongest only, ignores the weak
  }
  if (living.length && trait === 'berserk') {
    return strike(nearest, hpRatio < 0.35 ? 'rampage' : 'berserk');
  }

  // Companion support branches outrank offence unless retreating.
  if (profile.kind === 'companion' && !wantsRetreat) {
    const healSkill = bestSkill(ch.skills, 'heal');
    const hurt = ch.allies.filter((a) => a.hp > 0 && a.hp / a.maxHp < (trait === 'heal_obsessed' ? 0.85 : 0.55))
      .sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp) || (a.id < b.id ? -1 : 1))[0];
    const selfHurt = hpRatio < 0.4;
    if (healSkill && (hurt || selfHurt) &&
        (profile.tactic === 'heal' || profile.weights.heal >= 1 || (hurt && hurt.hp / hurt.maxHp < 0.3))) {
      const target = hurt || { id: ch.id, x: ch.x, y: ch.y };
      const d = dist(ch, target);
      if (d <= healSkill.range) return { ...base, action: 'heal', state: 'support', targetId: target.id, skillId: healSkill.id, score: round(profile.weights.heal * (1 - (hurt ? hurt.hp / hurt.maxHp : hpRatio))) };
      return { ...base, action: 'chase', state: 'support', targetId: target.id, move: dir(ch, target), score: 0 };
    }
    const shieldSkill = bestSkill(ch.skills, 'shield');
    const threatened = ch.allies.filter((a) => a.hp > 0 && a.threat > 0)
      .sort((a, b) => b.threat - a.threat || (a.id < b.id ? -1 : 1))[0];
    if (shieldSkill && threatened && (profile.tactic === 'protect' || profile.weights.protect >= 2)) {
      const d = dist(ch, threatened);
      if (d <= shieldSkill.range) return { ...base, action: 'protect', state: 'support', targetId: threatened.id, skillId: shieldSkill.id, score: round(profile.weights.protect) };
      return { ...base, action: 'chase', state: 'support', targetId: threatened.id, move: dir(ch, threatened), score: 0 };
    }
  }

  if (!living.length) return { ...base, action: 'idle', state: 'idle', score: 0 };

  // Utility target scoring (aggro): threat + low-hp finish + proximity
  // + focus order, tiny deterministic jitter only breaks near-ties.
  const w = profile.weights;
  let best = null;
  for (const h of living) {
    const d = dist(ch, h);
    let score = w.threat * Math.min(1, h.threat / 100)
      + w.lowHp * (1 - h.hp / h.maxHp)
      + w.proximity * (1 / (1 + d / 10))
      + (profile.tactic === 'focus' && ch.focusTargetId === h.id ? w.focus + 2 : 0)
      + jitter(cfg.seed, tick, ch.id, h.id) * 0.001;
    if (!best || score > best.score || (score === best.score && h.id < best.h.id)) best = { h, d, score };
  }
  const target = best.h;

  if (wantsRetreat && aggression < 0.95) {
    return { ...base, action: 'retreat', state: 'retreat', targetId: target.id, move: dir(target, ch), score: round(best.score) };
  }

  const dmg = bestSkill(ch.skills, 'damage');
  const attackRange = dmg ? Math.max(1.6, Math.min(dmg.range, 2.2)) : 1.6;
  if (best.d > attackRange && !(dmg && best.d <= dmg.range && dmg.range > 2.2)) {
    return { ...base, action: 'chase', state: 'chase', targetId: target.id, move: dir(ch, target), score: round(best.score) };
  }
  if (dmg && best.d <= dmg.range) {
    const utility = clamp01(dmg.power / 200 + (1 - target.hp / target.maxHp) * 0.3 + aggression * 0.2);
    if (utility >= diff.skillThreshold && (trait !== 'heal_obsessed' || dmg.power >= target.hp)) {
      return { ...base, action: 'skill', state: 'attack', targetId: target.id, skillId: dmg.id, score: round(utility) };
    }
  }
  return { ...base, action: 'attack', state: 'attack', targetId: target.id, score: round(best.score) };
}
function bestSkill(skills, kind) {
  let best = null;
  for (const k of skills) {
    if (k.kind !== kind || !k.ready) continue;
    if (!best || k.power > best.power || (k.power === best.power && k.id < best.id)) best = k;
  }
  return best;
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function dir(from, to) {
  const dx = to.x - from.x; const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return { x: 0, y: 0 };
  return { x: round(dx / len), y: round(dy / len) };
}
const round = (v) => Math.round(v * 1000000) / 1000000;
const opsFor = (ch) => OPS_BASE + (ch.hostiles.length + ch.allies.length) * OPS_PER_ENTITY + ch.skills.length * OPS_PER_SKILL;

// Dynamic difficulty: bounded step, hysteresis band so it cannot flap.
export function adjustDifficulty(input) {
  const s = snap(input, ['current', 'playerDeaths', 'clearTimeRatio', 'hpRemainingRatio', 'ticksSinceChange']);
  if (!s || !DIFFICULTY.includes(s.current)) return fail('INVALID_INPUT');
  if (!isInt(s.playerDeaths, 0, 1000) || !isNum(s.clearTimeRatio, 0, 100) ||
      !isNum(s.hpRemainingRatio, 0, 1) || !isInt(s.ticksSinceChange, 0, 1000000000)) return fail('INVALID_INPUT');
  const idx = DIFFICULTY.indexOf(s.current);
  const pressure = (1 - s.hpRemainingRatio) + Math.min(1, s.playerDeaths / 3) + Math.min(1, Math.max(0, s.clearTimeRatio - 1));
  let next = idx; let reason = 'hold';
  if (s.ticksSinceChange < 600) reason = 'cooldown';
  else if (pressure < 0.35 && idx < 3) { next = idx + 1; reason = 'too_easy'; }
  else if (pressure > 1.6 && idx > 0) { next = idx - 1; reason = 'too_hard'; }
  return freeze({ ok: true, current: s.current, next: DIFFICULTY[next], changed: next !== idx, reason, pressure: round(pressure), verified: false, applied: false });
}

// ---------- transplantable module ----------

const CONFIG_FIELDS = ['seed', 'difficulty', 'tickBudget', 'maxActors'];
export function createLightAiModule(config) {
  const cfg = snap(config, CONFIG_FIELDS);
  if (!cfg) return fail('INVALID_CONFIG');
  if (!isInt(cfg.seed, 0, 4294967295) || !DIFFICULTY.includes(cfg.difficulty) ||
      !isInt(cfg.tickBudget, 16, 100000) || !isInt(cfg.maxActors, 1, 128)) return fail('INVALID_CONFIG');

  let phase = 'created'; // created -> ready -> disposed
  let ctx = null;
  let cursor = 0;
  let busy = false; // reentry guard for host emitIntent callback
  const attached = new Map(); // id -> { profile, thinkEvery, offset }

  const guard = () => (phase === 'disposed' ? 'DISPOSED' : phase !== 'ready' ? 'NOT_INITIALIZED' : busy ? 'REENTRANT' : null);

  const api = {
    meta: BLOCK_META,
    init(hostCtx) {
      if (phase === 'disposed') return fail('DISPOSED');
      if (phase === 'ready') return freeze({ ok: true, alreadyInitialized: true, verified: false, applied: false });
      // ctx is host-injected (import 0): { hostId, emitIntent? }
      let hostId = null; let emitIntent = null;
      try {
        if (!isPlainObject(hostCtx)) return fail('INVALID_CTX');
        const keys = Reflect.ownKeys(hostCtx);
        if (keys.some((k) => k !== 'hostId' && k !== 'emitIntent')) return fail('INVALID_CTX');
        const dId = Object.getOwnPropertyDescriptor(hostCtx, 'hostId');
        if (!dId || !('value' in dId) || !isId(dId.value)) return fail('INVALID_CTX');
        hostId = dId.value;
        const dEmit = Object.getOwnPropertyDescriptor(hostCtx, 'emitIntent');
        if (dEmit) {
          if (!('value' in dEmit) || typeof dEmit.value !== 'function') return fail('INVALID_CTX');
          emitIntent = dEmit.value;
        }
      } catch { return fail('INVALID_CTX'); }
      ctx = { hostId, emitIntent };
      phase = 'ready';
      return freeze({ ok: true, hostId, verified: false, applied: false });
    },
    attach(characterId, profile) {
      const g = guard(); if (g) return fail(g);
      if (!isId(characterId)) return fail('INVALID_CHARACTER_ID');
      if (attached.has(characterId)) return fail('ALREADY_ATTACHED');
      if (attached.size >= cfg.maxActors) return fail('MAX_ACTORS');
      const p = validProfile(profile);
      if (!p) return fail('INVALID_PROFILE');
      const thinkEvery = DIFFICULTY_PROFILE[cfg.difficulty].reactionTicks;
      attached.set(characterId, { profile: p, thinkEvery, offset: attached.size % thinkEvery });
      return freeze({ ok: true, characterId, attachedCount: attached.size, verified: false, applied: false });
    },
    detach(characterId) {
      const g = guard(); if (g) return fail(g);
      if (!isId(characterId) || !attached.has(characterId)) return fail('NOT_ATTACHED');
      attached.delete(characterId);
      return freeze({ ok: true, characterId, attachedCount: attached.size, verified: false, applied: false });
    },
    swapProfile(characterId, profile) {
      const g = guard(); if (g) return fail(g);
      if (!isId(characterId) || !attached.has(characterId)) return fail('NOT_ATTACHED');
      const p = validProfile(profile); // validate fully before replacing: atomic
      if (!p) return fail('INVALID_PROFILE');
      attached.get(characterId).profile = p;
      return freeze({ ok: true, characterId, verified: false, applied: false });
    },
    attachedIds() {
      if (phase === 'disposed') return fail('DISPOSED');
      return freeze({ ok: true, ids: [...attached.keys()].sort(), verified: false, applied: false });
    },
    // state: { tick, characters:[character...] } — only attached ids decide;
    // unattached rows are ignored, attached-but-missing rows hold.
    update(dt, state) {
      const g = guard(); if (g) return fail(g);
      if (!isNum(dt, 0.0001, 0.25)) return fail('INVALID_DT');
      const s = snap(state, ['tick', 'characters']);
      if (!s || !isInt(s.tick, 0, 1000000000)) return fail('INVALID_STATE');
      const rows = snapArray(s.characters, cfg.maxActors);
      if (!rows) return fail('INVALID_STATE');
      const seen = new Set(); const byId = new Map();
      for (const r of rows) {
        const c = validCharacter(r);
        if (!c || seen.has(c.id)) return fail('INVALID_STATE');
        seen.add(c.id); byId.set(c.id, c);
      }
      // Decide within tick budget, round-robin stagger across ticks.
      const ids = [...attached.keys()].sort();
      const intents = [];
      let opsUsed = 0; let deferred = 0;
      const start = ids.length ? cursor % ids.length : 0;
      const ordered = ids.slice(start).concat(ids.slice(0, start));
      let decided = 0;
      for (const id of ordered) {
        const slot = attached.get(id);
        const ch = byId.get(id);
        if (!ch) { intents.push({ characterId: id, action: 'hold', state: 'hold', targetId: null, skillId: null, move: null, score: 0, reason: 'MISSING_STATE' }); continue; }
        const due = (s.tick + slot.offset) % slot.thinkEvery === 0 || ch.hp <= 0;
        if (!due) { intents.push({ characterId: id, action: 'hold', state: 'think_wait', targetId: null, skillId: null, move: null, score: 0 }); continue; }
        const ops = opsFor(ch);
        if (opsUsed + ops > cfg.tickBudget) {
          deferred += 1;
          intents.push({ characterId: id, action: 'hold', state: 'budget_deferred', targetId: null, skillId: null, move: null, score: 0 });
          continue;
        }
        opsUsed += ops; decided += 1;
        intents.push(decideOne(cfg, slot.profile, ch, s.tick));
      }
      cursor = ids.length ? (start + Math.max(1, decided)) % ids.length : 0;
      intents.sort((a, b) => (a.characterId < b.characterId ? -1 : 1));
      const result = freeze({ ok: true, tick: s.tick, intents, opsUsed, tickBudget: cfg.tickBudget, deferred, verified: false, applied: false });
      if (ctx.emitIntent) {
        busy = true;
        try { for (const intent of intents) ctx.emitIntent(intent); }
        catch { return fail('HOST_EMIT_FAILED'); }
        finally { busy = false; }
      }
      return result;
    },
    dispose() {
      if (phase === 'disposed') return freeze({ ok: true, alreadyDisposed: true, verified: false, applied: false });
      phase = 'disposed';
      attached.clear();
      ctx = null;
      return freeze({ ok: true, verified: false, applied: false });
    },
  };
  return freeze({ ok: true, ai: Object.freeze(api), verified: false, applied: false });
}
