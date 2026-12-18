// act_boss_mechanics.js — R block: Act I~IV final-boss mechanics.
//
// Boundary (what this module is / is not):
// - This module owns ONLY act final-boss encounter mechanics: boss data,
//   phase transitions at 70% / 35% HP, telegraph (예고 장판) specs and
//   deterministic selection + hit judgement, adds summons, and enrage.
// - It deliberately does NOT copy or re-implement boss_raids / endgame
//   rules (raid scheduling, endgame progression, loot tables). Those stay
//   with their own blocks; nothing here reads or settles them.
// - On defeat it returns ONE canonical defeat record / receipt that the
//   M waypoint block, quest block, and reward block can all reference by
//   the same receiptId. R itself never pays rewards, never completes a
//   quest, and never marks a waypoint: settlement is the consumers' job,
//   keyed by receiptId so they cannot double-settle each other.
// - Pure functions over JSON-serializable state. No DOM access, no ambient
//   randomness: pattern selection is driven by a caller-supplied rng or a
//   deterministic seed. Every public function returns a result object and
//   never throws on polluted input; rejected calls leave state untouched
//   (atomicity) and do not consume event ids.
//
// Contract for simultaneous threshold crossing (DOT boundary 1):
// - Crossed thresholds are written to the phase ledger exactly once each,
//   in 70% -> 35% order, even when one hit crosses both.
// - Non-lethal simultaneous crossing: phase 2 activates, its summon fires,
//   then phase 3 activates and its summon fires. Each phase activates and
//   summons at most once per encounter.
// - Lethal crossing (HP reaches 0): death takes priority. The crossings
//   are still recorded in the ledger (activated:false,
//   suppressedReason:"death_priority"), but NO phase activation, summon,
//   enrage, or further pattern happens after death.
//
// Idempotency (DOT boundary 2): damageEventId / patternEventId / adds
// eventId are remembered in the state itself, so resending the same event
// — including after a JSON save/reload round trip — replays the original
// outcome instead of re-applying damage, re-summoning, or re-transitioning.
// Reusing an id with a different payload is a conflict error.
//
// All numeric values below are TEST HYPOTHESES for mechanics verification,
// not balanced game values. Tune them in a later balance pass.

export const ACT_BOSS_MECHANICS_VERSION = 1;
export const ENCOUNTER_SCHEMA = 'act_boss_encounter_v1';
export const DEFEAT_RECORD_SCHEMA = 'act_boss_defeat_record_v1';
export const PHASE_THRESHOLDS = Object.freeze([0.7, 0.35]);

const EPS = 1e-9;
const MAX_ID_LENGTH = 64;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const POLLUTED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const STATE_KEYS = new Set([
  'schema', 'version', 'encounterId', 'bossId', 'act', 'status', 'phase',
  'maxHp', 'hp', 'startedAtMs', 'lastEventAtMs', 'seq', 'phaseLedger',
  'summonLedger', 'patternLedger', 'processedDamageEvents',
  'processedAddEvents', 'aliveAdds', 'totalSummoned', 'enrage',
  'defeatRecord',
]);

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

// ---------------------------------------------------------------------------
// Boss data (numbers are test hypotheses — see header).
// telegraph.shape: 'circle' (radius) | 'ring' (innerRadius/outerRadius) |
//   'cone' (length + angleDeg) | 'line' (length + width).
// damage spec: flatHypothesis + pctTargetMaxHpHypothesis (fraction of the
//   target's max HP). R only specifies damage; applying it to players is
//   the combat caller's job.
// enrage.trigger.type: 'time' | 'hp' | 'time_or_hp'.
// enrage.durationMs: null means permanent once triggered.
// ---------------------------------------------------------------------------
export const ACT_BOSSES = deepFreeze([
  {
    id: 'act1_corruption_queen',
    act: 1,
    nameKo: '부패 여왕',
    nameEn: 'Corruption Queen',
    maxHpHypothesis: 120000,
    summonCapAliveHypothesis: 6,
    telegraphs: [
      { id: 'corruption_bloom', nameKo: '부패 개화', shape: 'circle', radius: 4.5, warnMs: 1400, cooldownMs: 9000, minPhase: 1, damage: { flatHypothesis: 850, pctTargetMaxHpHypothesis: 0.18 } },
      { id: 'spore_cone', nameKo: '포자 분출', shape: 'cone', length: 9, angleDeg: 70, warnMs: 1100, cooldownMs: 11000, minPhase: 2, damage: { flatHypothesis: 1100, pctTargetMaxHpHypothesis: 0.22 } },
      { id: 'rot_ring', nameKo: '부패 고리', shape: 'ring', innerRadius: 3, outerRadius: 8, warnMs: 1600, cooldownMs: 14000, minPhase: 3, damage: { flatHypothesis: 1400, pctTargetMaxHpHypothesis: 0.28 } },
    ],
    phaseSummons: [
      { phase: 2, summonId: 'act1_phase2_thralls', addKind: 'rot_thrall', countHypothesis: 3 },
      { phase: 3, summonId: 'act1_phase3_thralls', addKind: 'rot_thrall', countHypothesis: 4 },
    ],
    enrage: {
      trigger: { type: 'time', afterMs: 180000 },
      durationMs: null,
      permanent: true,
      effects: { damageMulHypothesis: 1.5, speedMulHypothesis: 1.25, telegraphWarnMulHypothesis: 0.85 },
    },
  },
  {
    id: 'act2_sand_lord',
    act: 2,
    nameKo: '모래 군주',
    nameEn: 'Sand Lord',
    maxHpHypothesis: 260000,
    summonCapAliveHypothesis: 8,
    telegraphs: [
      { id: 'sand_spear', nameKo: '모래 창', shape: 'line', length: 12, width: 2.4, warnMs: 1000, cooldownMs: 8000, minPhase: 1, damage: { flatHypothesis: 1500, pctTargetMaxHpHypothesis: 0.20 } },
      { id: 'dune_circle', nameKo: '사구 붕괴', shape: 'circle', radius: 6, warnMs: 1500, cooldownMs: 12000, minPhase: 2, damage: { flatHypothesis: 1800, pctTargetMaxHpHypothesis: 0.24 } },
      { id: 'mirage_cone', nameKo: '신기루 폭풍', shape: 'cone', length: 10, angleDeg: 90, warnMs: 1200, cooldownMs: 13000, minPhase: 3, damage: { flatHypothesis: 2200, pctTargetMaxHpHypothesis: 0.30 } },
    ],
    phaseSummons: [
      { phase: 2, summonId: 'act2_phase2_wraiths', addKind: 'sand_wraith', countHypothesis: 4 },
      { phase: 3, summonId: 'act2_phase3_wraiths', addKind: 'sand_wraith', countHypothesis: 5 },
    ],
    enrage: {
      trigger: { type: 'hp', hpAtOrBelow: 0.20 },
      durationMs: 30000,
      permanent: false,
      effects: { damageMulHypothesis: 1.4, speedMulHypothesis: 1.3, telegraphWarnMulHypothesis: 0.8 },
    },
  },
  {
    id: 'act3_lightning_archbishop',
    act: 3,
    nameKo: '번개 대주교',
    nameEn: 'Lightning Archbishop',
    maxHpHypothesis: 420000,
    summonCapAliveHypothesis: 6,
    telegraphs: [
      { id: 'judgment_circle', nameKo: '심판 낙뢰', shape: 'circle', radius: 5, warnMs: 1200, cooldownMs: 9000, minPhase: 1, damage: { flatHypothesis: 2400, pctTargetMaxHpHypothesis: 0.22 } },
      { id: 'chain_line', nameKo: '연쇄 번개', shape: 'line', length: 14, width: 2, warnMs: 900, cooldownMs: 10000, minPhase: 2, damage: { flatHypothesis: 2800, pctTargetMaxHpHypothesis: 0.26 } },
      { id: 'storm_ring', nameKo: '폭풍 고리', shape: 'ring', innerRadius: 4, outerRadius: 9, warnMs: 1500, cooldownMs: 15000, minPhase: 3, damage: { flatHypothesis: 3400, pctTargetMaxHpHypothesis: 0.32 } },
    ],
    phaseSummons: [
      { phase: 2, summonId: 'act3_phase2_acolytes', addKind: 'storm_acolyte', countHypothesis: 3 },
      { phase: 3, summonId: 'act3_phase3_acolytes', addKind: 'storm_acolyte', countHypothesis: 3 },
    ],
    enrage: {
      trigger: { type: 'time_or_hp', afterMs: 240000, hpAtOrBelow: 0.25 },
      durationMs: null,
      permanent: true,
      effects: { damageMulHypothesis: 1.6, speedMulHypothesis: 1.2, telegraphWarnMulHypothesis: 0.85 },
    },
  },
  {
    id: 'act4_azgoras',
    act: 4,
    nameKo: '심연 군주 아즈고라스',
    nameEn: 'Azgoras, Lord of the Abyss',
    maxHpHypothesis: 700000,
    summonCapAliveHypothesis: 10,
    telegraphs: [
      { id: 'abyss_cone', nameKo: '심연의 숨결', shape: 'cone', length: 11, angleDeg: 80, warnMs: 1100, cooldownMs: 9000, minPhase: 1, damage: { flatHypothesis: 3600, pctTargetMaxHpHypothesis: 0.25 } },
      { id: 'void_circle', nameKo: '공허 붕괴', shape: 'circle', radius: 7, warnMs: 1400, cooldownMs: 12000, minPhase: 2, damage: { flatHypothesis: 4200, pctTargetMaxHpHypothesis: 0.30 } },
      { id: 'event_horizon_ring', nameKo: '사건의 지평선', shape: 'ring', innerRadius: 5, outerRadius: 11, warnMs: 1700, cooldownMs: 16000, minPhase: 3, damage: { flatHypothesis: 5200, pctTargetMaxHpHypothesis: 0.38 } },
    ],
    phaseSummons: [
      { phase: 2, summonId: 'act4_phase2_spawns', addKind: 'abyss_spawn', countHypothesis: 5 },
      { phase: 3, summonId: 'act4_phase3_spawns', addKind: 'abyss_spawn', countHypothesis: 6 },
    ],
    enrage: {
      trigger: { type: 'time_or_hp', afterMs: 200000, hpAtOrBelow: 0.30 },
      durationMs: null,
      permanent: true,
      effects: { damageMulHypothesis: 1.75, speedMulHypothesis: 1.35, telegraphWarnMulHypothesis: 0.75 },
    },
  },
]);

const BOSS_BY_ID = new Map(ACT_BOSSES.map((b) => [b.id, b]));

// ---------------------------------------------------------------------------
// Small validation helpers. Everything rejects, nothing throws.
// ---------------------------------------------------------------------------
function fail(code, message, state) {
  const result = { ok: false, error: { code, message } };
  if (state !== undefined) result.state = state;
  return result;
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasPollutedKey(value, depth, seen) {
  if (!value || typeof value !== 'object') return false;
  if (depth > 16) return true;
  if (seen.has(value)) return true; // cycle: not JSON-safe state/input
  seen.add(value);
  for (const key of Object.keys(value)) {
    if (POLLUTED_KEYS.has(key)) return true;
    if (hasPollutedKey(value[key], depth + 1, seen)) return true;
  }
  seen.delete(value);
  return false;
}

function inputIsClean(value) {
  return isPlainObject(value) && !hasPollutedKey(value, 0, new Set());
}

function isFiniteNumber(v) { return typeof v === 'number' && Number.isFinite(v); }
function isNonNegativeInt(v) { return Number.isInteger(v) && v >= 0; }
function isPositiveInt(v) { return Number.isInteger(v) && v > 0; }
function isValidId(v) { return typeof v === 'string' && v.length <= MAX_ID_LENGTH && ID_PATTERN.test(v); }
function isValidTimeMs(v) { return isFiniteNumber(v) && v >= 0 && v <= 1e15; }

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

export function getBoss(bossId) {
  if (typeof bossId !== 'string') return null;
  return BOSS_BY_ID.get(bossId) || null;
}

export function listBosses() {
  return ACT_BOSSES.slice();
}

export function canonicalDefeatReceiptId(encounterId, bossId) {
  if (!isValidId(encounterId) || !getBoss(bossId)) return null;
  return `act-boss-defeat:${encounterId}:${bossId}`;
}

// ---------------------------------------------------------------------------
// Boss data self-check (also usable by QA against tampered data).
// ---------------------------------------------------------------------------
export function validateBossData(bosses) {
  const errors = [];
  const data = bosses === undefined ? ACT_BOSSES : bosses;
  if (!Array.isArray(data) || hasPollutedKey(data, 0, new Set())) {
    return { ok: false, errors: ['boss data must be a clean array'] };
  }
  if (data.length !== 4) errors.push(`expected 4 act bosses, got ${data.length}`);
  const ids = new Set();
  const acts = new Set();
  for (const boss of data) {
    if (!isPlainObject(boss)) { errors.push('boss entry is not a plain object'); continue; }
    if (!isValidId(boss.id)) errors.push(`invalid boss id: ${String(boss.id)}`);
    if (ids.has(boss.id)) errors.push(`duplicate boss id: ${boss.id}`);
    ids.add(boss.id);
    if (![1, 2, 3, 4].includes(boss.act)) errors.push(`invalid act for ${boss.id}`);
    if (acts.has(boss.act)) errors.push(`duplicate act: ${boss.act}`);
    acts.add(boss.act);
    if (typeof boss.nameKo !== 'string' || boss.nameKo.length === 0) errors.push(`missing nameKo for ${boss.id}`);
    if (!isPositiveInt(boss.maxHpHypothesis)) errors.push(`invalid maxHpHypothesis for ${boss.id}`);
    if (!isPositiveInt(boss.summonCapAliveHypothesis)) errors.push(`invalid summon cap for ${boss.id}`);
    if (!Array.isArray(boss.telegraphs) || boss.telegraphs.length === 0) {
      errors.push(`missing telegraphs for ${boss.id}`);
    } else {
      const tids = new Set();
      for (const t of boss.telegraphs) {
        if (!isPlainObject(t) || !isValidId(t.id)) { errors.push(`invalid telegraph in ${boss.id}`); continue; }
        if (tids.has(t.id)) errors.push(`duplicate telegraph ${t.id} in ${boss.id}`);
        tids.add(t.id);
        if (!isPositiveInt(t.warnMs) || !isPositiveInt(t.cooldownMs)) errors.push(`invalid warn/cooldown ${t.id}`);
        if (![1, 2, 3].includes(t.minPhase)) errors.push(`invalid minPhase ${t.id}`);
        if (t.shape === 'circle' && !(isFiniteNumber(t.radius) && t.radius > 0)) errors.push(`circle needs radius ${t.id}`);
        if (t.shape === 'ring' && !(isFiniteNumber(t.innerRadius) && isFiniteNumber(t.outerRadius) && t.innerRadius >= 0 && t.outerRadius > t.innerRadius)) errors.push(`ring needs inner<outer ${t.id}`);
        if (t.shape === 'cone' && !(isFiniteNumber(t.length) && t.length > 0 && isFiniteNumber(t.angleDeg) && t.angleDeg > 0 && t.angleDeg <= 360)) errors.push(`cone needs length/angle ${t.id}`);
        if (t.shape === 'line' && !(isFiniteNumber(t.length) && t.length > 0 && isFiniteNumber(t.width) && t.width > 0)) errors.push(`line needs length/width ${t.id}`);
        if (!['circle', 'ring', 'cone', 'line'].includes(t.shape)) errors.push(`unknown shape ${t.id}`);
        if (!isPlainObject(t.damage) || !(isFiniteNumber(t.damage.flatHypothesis) && t.damage.flatHypothesis >= 0)
          || !(isFiniteNumber(t.damage.pctTargetMaxHpHypothesis) && t.damage.pctTargetMaxHpHypothesis >= 0 && t.damage.pctTargetMaxHpHypothesis <= 1)) {
          errors.push(`invalid damage spec ${t.id}`);
        }
      }
      for (const phase of [1, 2, 3]) {
        if (!boss.telegraphs.some((t) => isPlainObject(t) && t.minPhase <= phase)) {
          errors.push(`no telegraph available in phase ${phase} for ${boss.id}`);
        }
      }
    }
    if (!Array.isArray(boss.phaseSummons)) {
      errors.push(`missing phaseSummons for ${boss.id}`);
    } else {
      for (const phase of [2, 3]) {
        const s = boss.phaseSummons.find((x) => isPlainObject(x) && x.phase === phase);
        if (!s || !isValidId(s.summonId) || !isPositiveInt(s.countHypothesis)) {
          errors.push(`missing/invalid phase ${phase} summon for ${boss.id}`);
        }
      }
    }
    const e = boss.enrage;
    if (!isPlainObject(e) || !isPlainObject(e.trigger) || !isPlainObject(e.effects)) {
      errors.push(`missing enrage for ${boss.id}`);
    } else {
      const tr = e.trigger;
      if (!['time', 'hp', 'time_or_hp'].includes(tr.type)) errors.push(`invalid enrage trigger type for ${boss.id}`);
      if ((tr.type === 'time' || tr.type === 'time_or_hp') && !isPositiveInt(tr.afterMs)) errors.push(`enrage time trigger needs afterMs for ${boss.id}`);
      if ((tr.type === 'hp' || tr.type === 'time_or_hp') && !(isFiniteNumber(tr.hpAtOrBelow) && tr.hpAtOrBelow > 0 && tr.hpAtOrBelow < 1)) errors.push(`enrage hp trigger needs hpAtOrBelow for ${boss.id}`);
      if (e.permanent !== (e.durationMs === null)) errors.push(`enrage permanent/duration mismatch for ${boss.id}`);
      if (!e.permanent && !isPositiveInt(e.durationMs)) errors.push(`enrage duration invalid for ${boss.id}`);
      for (const key of ['damageMulHypothesis', 'speedMulHypothesis', 'telegraphWarnMulHypothesis']) {
        if (!(isFiniteNumber(e.effects[key]) && e.effects[key] > 0)) errors.push(`enrage effect ${key} invalid for ${boss.id}`);
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

// ---------------------------------------------------------------------------
// Encounter state validation. Used before every mutation and on reload, so
// a tampered/duplicated ledger is rejected instead of double-firing.
// ---------------------------------------------------------------------------
export function validateEncounterState(state) {
  const errors = [];
  if (!isPlainObject(state) || hasPollutedKey(state, 0, new Set())) {
    return { ok: false, errors: ['state is not a clean plain object'] };
  }
  for (const key of Object.keys(state)) {
    if (!STATE_KEYS.has(key)) errors.push(`unknown state key: ${key}`);
  }
  if (state.schema !== ENCOUNTER_SCHEMA) errors.push('schema mismatch');
  if (state.version !== ACT_BOSS_MECHANICS_VERSION) errors.push('version mismatch');
  if (!isValidId(state.encounterId)) errors.push('invalid encounterId');
  const boss = getBoss(state.bossId);
  if (!boss) errors.push('unknown bossId');
  if (boss && state.act !== boss.act) errors.push('act does not match boss');
  if (!['active', 'defeated'].includes(state.status)) errors.push('invalid status');
  if (![1, 2, 3].includes(state.phase)) errors.push('invalid phase');
  if (!(isFiniteNumber(state.maxHp) && state.maxHp > 0 && state.maxHp <= 1e15)) errors.push('invalid maxHp');
  if (!(isFiniteNumber(state.hp) && state.hp >= 0 && isFiniteNumber(state.maxHp) && state.hp <= state.maxHp)) errors.push('invalid hp');
  if (!isValidTimeMs(state.startedAtMs) || !isValidTimeMs(state.lastEventAtMs)) errors.push('invalid timestamps');
  if (isValidTimeMs(state.startedAtMs) && isValidTimeMs(state.lastEventAtMs) && state.lastEventAtMs < state.startedAtMs) errors.push('lastEventAtMs before startedAtMs');
  if (!isNonNegativeInt(state.seq)) errors.push('invalid seq');
  if (!isNonNegativeInt(state.aliveAdds) || !isNonNegativeInt(state.totalSummoned)) errors.push('invalid adds counters');
  if (boss && isNonNegativeInt(state.aliveAdds) && state.aliveAdds > boss.summonCapAliveHypothesis) errors.push('aliveAdds exceeds summon cap');
  if (isNonNegativeInt(state.aliveAdds) && isNonNegativeInt(state.totalSummoned) && state.aliveAdds > state.totalSummoned) errors.push('aliveAdds exceeds totalSummoned');

  const ratio = isFiniteNumber(state.hp) && isFiniteNumber(state.maxHp) && state.maxHp > 0 ? state.hp / state.maxHp : null;

  // Phase ledger: thresholds unique, 70 before 35, activation consistent.
  const ledger = state.phaseLedger;
  if (!Array.isArray(ledger)) {
    errors.push('phaseLedger is not an array');
  } else {
    const seenThresholds = [];
    for (const entry of ledger) {
      if (!isPlainObject(entry) || !PHASE_THRESHOLDS.includes(entry.threshold)
        || entry.toPhase !== (entry.threshold === 0.7 ? 2 : 3)
        || entry.fromPhase !== entry.toPhase - 1
        || typeof entry.activated !== 'boolean'
        || !isValidId(entry.damageEventId) || !isValidTimeMs(entry.atMs)
        || !isPositiveInt(entry.seq)) {
        errors.push('invalid phaseLedger entry');
        continue;
      }
      if (entry.activated && entry.suppressedReason !== null) errors.push('activated entry has suppressedReason');
      if (!entry.activated && entry.suppressedReason !== 'death_priority') errors.push('suppressed entry needs death_priority reason');
      seenThresholds.push(entry.threshold);
    }
    if (new Set(seenThresholds).size !== seenThresholds.length) errors.push('duplicate phase threshold in ledger');
    if (seenThresholds.length === 2 && !(seenThresholds[0] === 0.7 && seenThresholds[1] === 0.35)) errors.push('phase ledger order must be 70 then 35');
    if (seenThresholds.length === 1 && seenThresholds[0] !== 0.7) errors.push('35% crossing recorded without 70%');
    const activated = ledger.filter((e) => isPlainObject(e) && e.activated).map((e) => e.threshold);
    if (state.phase === 1 && activated.length !== 0) errors.push('phase 1 with activated transitions');
    if (state.phase === 2 && !(activated.length === 1 && activated[0] === 0.7)) errors.push('phase 2 without exactly the 70% activation');
    if (state.phase === 3 && activated.length !== 2) errors.push('phase 3 without both activations');
    if (ratio !== null && state.status === 'active') {
      if (ratio <= 0.7 + EPS && !seenThresholds.includes(0.7)) errors.push('hp at/below 70% without ledger entry');
      if (ratio <= 0.35 + EPS && !seenThresholds.includes(0.35)) errors.push('hp at/below 35% without ledger entry');
    }
    const suppressed = ledger.filter((e) => isPlainObject(e) && !e.activated);
    if (suppressed.length > 0 && state.status !== 'defeated') errors.push('suppressed transition while still active');
  }

  // Summon ledger: once per phase, only for activated phases, totals match.
  if (!Array.isArray(state.summonLedger)) {
    errors.push('summonLedger is not an array');
  } else if (boss) {
    const phases = [];
    let grantedSum = 0;
    for (const entry of state.summonLedger) {
      if (!isPlainObject(entry) || ![2, 3].includes(entry.phase)
        || !isValidId(entry.summonId) || !isPositiveInt(entry.requested)
        || !isNonNegativeInt(entry.granted) || entry.granted > entry.requested
        || typeof entry.capped !== 'boolean' || entry.capped !== (entry.granted < entry.requested)
        || !isValidId(entry.damageEventId) || !isValidTimeMs(entry.atMs) || !isPositiveInt(entry.seq)) {
        errors.push('invalid summonLedger entry');
        continue;
      }
      const spec = boss.phaseSummons.find((s) => s.phase === entry.phase);
      if (!spec || spec.summonId !== entry.summonId || spec.addKind !== entry.addKind
        || spec.countHypothesis !== entry.requested) {
        errors.push('summonLedger entry does not match boss data');
      }
      phases.push(entry.phase);
      grantedSum += entry.granted;
    }
    if (new Set(phases).size !== phases.length) errors.push('duplicate summon phase');
    if (isNonNegativeInt(state.totalSummoned) && grantedSum !== state.totalSummoned) errors.push('totalSummoned does not match summon ledger');
    const activatedPhases = Array.isArray(ledger)
      ? ledger.filter((e) => isPlainObject(e) && e.activated).map((e) => e.toPhase) : [];
    for (const phase of phases) {
      if (!activatedPhases.includes(phase)) errors.push('summon without activated phase');
    }
    for (const phase of activatedPhases) {
      if (!phases.includes(phase)) errors.push('activated phase without summon record');
    }
  }

  // Processed event ids: unique within each channel.
  const checkProcessed = (list, label, fields) => {
    if (!Array.isArray(list)) { errors.push(`${label} is not an array`); return; }
    const ids = new Set();
    for (const entry of list) {
      if (!isPlainObject(entry) || !isValidId(entry.eventId) || !isValidTimeMs(entry.atMs)
        || fields.some((f) => !isFiniteNumber(entry[f]))) {
        errors.push(`invalid ${label} entry`);
        continue;
      }
      if (ids.has(entry.eventId)) errors.push(`duplicate ${label} eventId`);
      ids.add(entry.eventId);
    }
  };
  checkProcessed(state.processedDamageEvents, 'processedDamageEvents', ['amount']);
  checkProcessed(state.processedAddEvents, 'processedAddEvents', ['count']);
  if (Array.isArray(state.processedDamageEvents)
    && state.processedDamageEvents.some((e) => isPlainObject(e) && !(e.amount > 0))) {
    errors.push('processed damage amount must be positive');
  }
  if (Array.isArray(state.processedAddEvents)
    && state.processedAddEvents.some((e) => isPlainObject(e) && !isPositiveInt(e.count))) {
    errors.push('processed adds count must be a positive integer');
  }

  if (!Array.isArray(state.patternLedger)) {
    errors.push('patternLedger is not an array');
  } else if (boss) {
    const ids = new Set();
    for (const entry of state.patternLedger) {
      if (!isPlainObject(entry) || !isValidId(entry.patternEventId)
        || !boss.telegraphs.some((t) => t.id === entry.telegraphId)
        || ![1, 2, 3].includes(entry.phase) || !isValidTimeMs(entry.atMs)
        || !(isFiniteNumber(entry.rngValue) && entry.rngValue >= 0 && entry.rngValue < 1)
        || !isPositiveInt(entry.effectiveWarnMs)
        || !(isFiniteNumber(entry.effectiveDamageFlatHypothesis) && entry.effectiveDamageFlatHypothesis >= 0)
        || typeof entry.enrageApplied !== 'boolean' || !isPositiveInt(entry.seq)) {
        errors.push('invalid patternLedger entry');
        continue;
      }
      if (ids.has(entry.patternEventId)) errors.push('duplicate patternEventId');
      ids.add(entry.patternEventId);
    }
  }

  // Enrage: at most one trigger ever; expiry never re-arms it.
  const en = state.enrage;
  if (!isPlainObject(en) || typeof en.active !== 'boolean'
    || ![0, 1].includes(en.triggerCount)
    || !(en.triggeredAtMs === null || isValidTimeMs(en.triggeredAtMs))
    || !(en.expiresAtMs === null || isValidTimeMs(en.expiresAtMs))
    || !(en.triggerKind === null || ['time', 'hp', 'time_and_hp'].includes(en.triggerKind))
    || typeof en.permanent !== 'boolean') {
    errors.push('invalid enrage state');
  } else if (boss) {
    if (en.permanent !== boss.enrage.permanent) errors.push('enrage permanent flag does not match boss data');
    if (en.triggerCount === 0 && (en.active || en.triggeredAtMs !== null || en.triggerKind !== null)) errors.push('enrage fields set before trigger');
    if (en.triggerCount === 1 && (en.triggeredAtMs === null || en.triggerKind === null)) errors.push('enrage triggered without timestamp/kind');
    if (en.active && en.triggerCount !== 1) errors.push('enrage active without trigger');
    if (en.permanent && en.expiresAtMs !== null) errors.push('permanent enrage with expiry');
    if (!en.permanent && en.triggerCount === 1
      && en.expiresAtMs !== en.triggeredAtMs + boss.enrage.durationMs) errors.push('enrage expiry does not match duration');
  }

  // Defeat record consistency (canonical receipt, DOT boundary 3).
  if (state.status === 'defeated') {
    if (state.hp !== 0) errors.push('defeated with hp above 0');
    const rec = state.defeatRecord;
    if (!isPlainObject(rec) || rec.schema !== DEFEAT_RECORD_SCHEMA
      || rec.encounterId !== state.encounterId || rec.bossId !== state.bossId
      || rec.act !== state.act
      || rec.receiptId !== canonicalDefeatReceiptId(state.encounterId, state.bossId)
      || !isValidTimeMs(rec.defeatedAtMs) || !isValidId(rec.killingDamageEventId)
      || !(isFiniteNumber(rec.overkillAmount) && rec.overkillAmount >= 0)
      || rec.settledByR !== false) {
      errors.push('invalid defeatRecord');
    } else {
      if (rec.phaseAtDeath !== state.phase) errors.push('defeatRecord phaseAtDeath mismatch');
      if (rec.totalSummoned !== state.totalSummoned) errors.push('defeatRecord totalSummoned mismatch');
      if (Array.isArray(ledger)) {
        const crossed = ledger.filter(isPlainObject).map((e) => e.threshold);
        const activated = ledger.filter((e) => isPlainObject(e) && e.activated).map((e) => e.threshold);
        if (JSON.stringify(rec.thresholdsCrossed) !== JSON.stringify(crossed)) errors.push('defeatRecord thresholdsCrossed mismatch');
        if (JSON.stringify(rec.thresholdsActivated) !== JSON.stringify(activated)) errors.push('defeatRecord thresholdsActivated mismatch');
      }
      if (isPlainObject(en) && rec.enrageTriggered !== (en.triggerCount === 1)) {
        errors.push('defeatRecord enrageTriggered mismatch');
      }
    }
  } else if (state.status === 'active') {
    if (!(state.hp > 0)) errors.push('active with hp at 0');
    if (state.defeatRecord !== null) errors.push('active encounter with defeatRecord');
  }

  return { ok: errors.length === 0, errors };
}

function requireValidState(state) {
  const check = validateEncounterState(state);
  return check.ok ? null : fail('invalid_state', `invalid encounter state: ${check.errors.join('; ')}`, state);
}

// ---------------------------------------------------------------------------
// Encounter creation.
// ---------------------------------------------------------------------------
export function createEncounter(input) {
  if (!inputIsClean(input)) return fail('invalid_input', 'input must be a clean plain object', null);
  const boss = getBoss(input.bossId);
  if (!boss) return fail('unknown_boss', `unknown bossId: ${String(input.bossId)}`, null);
  if (!isValidId(input.encounterId)) return fail('invalid_input', 'encounterId must match [A-Za-z0-9][A-Za-z0-9._-]{0,63}', null);
  const startedAtMs = input.startedAtMs === undefined ? 0 : input.startedAtMs;
  if (!isValidTimeMs(startedAtMs)) return fail('invalid_input', 'startedAtMs must be a finite non-negative number', null);
  const maxHp = input.maxHp === undefined ? boss.maxHpHypothesis : input.maxHp;
  if (!(isFiniteNumber(maxHp) && maxHp > 0 && maxHp <= 1e15)) return fail('invalid_input', 'maxHp must be a finite positive number', null);

  const state = {
    schema: ENCOUNTER_SCHEMA,
    version: ACT_BOSS_MECHANICS_VERSION,
    encounterId: input.encounterId,
    bossId: boss.id,
    act: boss.act,
    status: 'active',
    phase: 1,
    maxHp,
    hp: maxHp,
    startedAtMs,
    lastEventAtMs: startedAtMs,
    seq: 0,
    phaseLedger: [],
    summonLedger: [],
    patternLedger: [],
    processedDamageEvents: [],
    processedAddEvents: [],
    aliveAdds: 0,
    totalSummoned: 0,
    enrage: {
      active: false,
      triggerCount: 0,
      triggeredAtMs: null,
      expiresAtMs: null,
      triggerKind: null,
      permanent: boss.enrage.permanent,
    },
    defeatRecord: null,
  };
  return { ok: true, state, events: [{ type: 'encounter_started', bossId: boss.id, act: boss.act, atMs: startedAtMs }] };
}

// ---------------------------------------------------------------------------
// Enrage evaluation shared by damage / tick / pattern selection.
// Mutates the already-cloned working state; appends events.
// ---------------------------------------------------------------------------
function evaluateEnrageExpiry(state, atMs, events) {
  const en = state.enrage;
  if (en.active && !en.permanent && en.expiresAtMs !== null && atMs >= en.expiresAtMs) {
    en.active = false;
    events.push({ type: 'enrage_expired', atMs, expiresAtMs: en.expiresAtMs });
  }
}

function evaluateEnrageTrigger(state, boss, atMs, events) {
  const en = state.enrage;
  if (state.status !== 'active' || en.triggerCount !== 0) return;
  const trigger = boss.enrage.trigger;
  const timeHit = (trigger.type === 'time' || trigger.type === 'time_or_hp')
    && atMs - state.startedAtMs >= trigger.afterMs;
  const hpHit = (trigger.type === 'hp' || trigger.type === 'time_or_hp')
    && state.hp / state.maxHp <= trigger.hpAtOrBelow + EPS;
  if (!timeHit && !hpHit) return;
  en.active = true;
  en.triggerCount = 1;
  en.triggeredAtMs = atMs;
  en.triggerKind = timeHit && hpHit ? 'time_and_hp' : timeHit ? 'time' : 'hp';
  en.expiresAtMs = boss.enrage.permanent ? null : atMs + boss.enrage.durationMs;
  events.push({
    type: 'enrage_triggered',
    atMs,
    triggerKind: en.triggerKind,
    permanent: boss.enrage.permanent,
    expiresAtMs: en.expiresAtMs,
    effects: cloneJson(boss.enrage.effects),
  });
}

function buildDefeatRecord(state, boss, atMs, killingDamageEventId, overkillAmount) {
  return {
    schema: DEFEAT_RECORD_SCHEMA,
    // Canonical receipt: deterministic from encounter + boss only, so any
    // resend/replay yields the identical record for M waypoint, quest and
    // reward consumers to share. R never settles anything itself.
    receiptId: canonicalDefeatReceiptId(state.encounterId, state.bossId),
    encounterId: state.encounterId,
    bossId: state.bossId,
    act: state.act,
    bossNameKo: boss.nameKo,
    defeatedAtMs: atMs,
    killingDamageEventId,
    overkillAmount,
    phaseAtDeath: state.phase,
    thresholdsCrossed: state.phaseLedger.map((e) => e.threshold),
    thresholdsActivated: state.phaseLedger.filter((e) => e.activated).map((e) => e.threshold),
    totalSummoned: state.totalSummoned,
    enrageTriggered: state.enrage.triggerCount === 1,
    consumers: ['waypoint', 'quest', 'reward'],
    settledByR: false,
    settlementNote: 'R records the defeat only; waypoint/quest/reward settlement is keyed by receiptId in their own blocks.',
  };
}

// ---------------------------------------------------------------------------
// Damage. See header for the simultaneous-crossing / death-priority contract.
// ---------------------------------------------------------------------------
export function applyDamage(state, input) {
  const stateError = requireValidState(state);
  if (stateError) return stateError;
  if (!inputIsClean(input)) return fail('invalid_input', 'input must be a clean plain object', state);
  if (!isValidId(input.damageEventId)) return fail('invalid_input', 'damageEventId is required and must be a valid id', state);
  if (!(isFiniteNumber(input.amount) && input.amount > 0 && input.amount <= 1e15)) {
    return fail('invalid_input', 'amount must be a finite positive number', state);
  }
  if (!isValidTimeMs(input.atMs)) return fail('invalid_input', 'atMs must be a finite non-negative number', state);

  const prior = state.processedDamageEvents.find((e) => e.eventId === input.damageEventId);
  if (prior) {
    if (prior.amount !== input.amount || prior.atMs !== input.atMs) {
      return fail('event_id_conflict', 'damageEventId already used with a different payload', state);
    }
    return {
      ok: true, replayed: true, state, events: [],
      defeatRecord: state.defeatRecord ? cloneJson(state.defeatRecord) : null,
    };
  }
  if (state.status === 'defeated') return fail('encounter_defeated', 'boss already defeated; further damage rejected', state);
  if (input.atMs < state.lastEventAtMs) return fail('non_monotonic_time', 'atMs is earlier than the last processed event', state);

  const boss = getBoss(state.bossId);
  const next = cloneJson(state);
  const events = [];
  evaluateEnrageExpiry(next, input.atMs, events);

  const hpBefore = next.hp;
  const applied = Math.min(input.amount, hpBefore);
  const overkillAmount = input.amount - applied;
  const hpAfter = hpBefore - applied;
  const ratioBefore = hpBefore / next.maxHp;
  const ratioAfter = hpAfter / next.maxHp;
  const lethal = hpAfter <= 0;
  next.hp = lethal ? 0 : hpAfter;
  events.push({
    type: 'damage_applied', damageEventId: input.damageEventId, atMs: input.atMs,
    amount: input.amount, applied, overkillAmount, hpBefore, hpAfter: next.hp,
  });

  // Crossings in fixed 70 -> 35 order, each recorded exactly once.
  for (const threshold of PHASE_THRESHOLDS) {
    if (next.phaseLedger.some((e) => e.threshold === threshold)) continue;
    if (!(ratioBefore > threshold + EPS && ratioAfter <= threshold + EPS)) continue;
    const toPhase = threshold === 0.7 ? 2 : 3;
    const entry = {
      seq: ++next.seq,
      threshold,
      fromPhase: toPhase - 1,
      toPhase,
      damageEventId: input.damageEventId,
      atMs: input.atMs,
      activated: !lethal,
      suppressedReason: lethal ? 'death_priority' : null,
    };
    next.phaseLedger.push(entry);
    events.push({
      type: 'phase_crossed', threshold, fromPhase: entry.fromPhase, toPhase,
      activated: entry.activated, suppressedReason: entry.suppressedReason, atMs: input.atMs,
    });
    if (lethal) continue; // death priority: no activation/summon after death
    next.phase = toPhase;
    events.push({ type: 'phase_activated', phase: toPhase, threshold, atMs: input.atMs });
    const spec = boss.phaseSummons.find((s) => s.phase === toPhase);
    const granted = Math.min(spec.countHypothesis, boss.summonCapAliveHypothesis - next.aliveAdds);
    next.aliveAdds += granted;
    next.totalSummoned += granted;
    next.summonLedger.push({
      seq: ++next.seq, phase: toPhase, summonId: spec.summonId, addKind: spec.addKind,
      requested: spec.countHypothesis, granted, capped: granted < spec.countHypothesis,
      damageEventId: input.damageEventId, atMs: input.atMs,
    });
    events.push({
      type: 'adds_summoned', phase: toPhase, summonId: spec.summonId, addKind: spec.addKind,
      requested: spec.countHypothesis, granted, capped: granted < spec.countHypothesis,
      aliveAdds: next.aliveAdds, atMs: input.atMs,
    });
  }

  let defeatRecord = null;
  if (lethal) {
    next.status = 'defeated';
    defeatRecord = buildDefeatRecord(next, boss, input.atMs, input.damageEventId, overkillAmount);
    next.defeatRecord = defeatRecord;
    events.push({ type: 'boss_defeated', atMs: input.atMs, receiptId: defeatRecord.receiptId });
    // No enrage evaluation after death, even if time/hp conditions hold.
  } else {
    evaluateEnrageTrigger(next, boss, input.atMs, events);
  }

  next.processedDamageEvents.push({ eventId: input.damageEventId, amount: input.amount, atMs: input.atMs });
  next.lastEventAtMs = input.atMs;
  return { ok: true, replayed: false, state: next, events, defeatRecord: defeatRecord ? cloneJson(defeatRecord) : null };
}

// ---------------------------------------------------------------------------
// Clock tick: enrage time trigger / expiry. Naturally once-only.
// ---------------------------------------------------------------------------
export function tickEncounter(state, input) {
  const stateError = requireValidState(state);
  if (stateError) return stateError;
  if (!inputIsClean(input) || !isValidTimeMs(input.atMs)) {
    return fail('invalid_input', 'atMs must be a finite non-negative number', state);
  }
  if (state.status === 'defeated') return fail('encounter_defeated', 'boss already defeated; tick rejected', state);
  if (input.atMs < state.lastEventAtMs) return fail('non_monotonic_time', 'atMs is earlier than the last processed event', state);
  const boss = getBoss(state.bossId);
  const next = cloneJson(state);
  const events = [];
  evaluateEnrageExpiry(next, input.atMs, events);
  evaluateEnrageTrigger(next, boss, input.atMs, events);
  next.lastEventAtMs = input.atMs;
  return { ok: true, replayed: false, state: next, events };
}

// ---------------------------------------------------------------------------
// Deterministic RNG helpers.
// ---------------------------------------------------------------------------
function hashSeedString(text) {
  // FNV-1a 32-bit + finalizer; stable across runs/platforms.
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  return h >>> 0;
}

function isValidSeed(seed) {
  return (Number.isInteger(seed) && Math.abs(seed) <= 1e15)
    || (typeof seed === 'string' && seed.length > 0 && seed.length <= 128);
}

// Returns a deterministic rng() in [0,1), or null for an invalid seed.
export function createSeededRng(seed) {
  if (!isValidSeed(seed)) return null;
  let a = hashSeedString(String(seed));
  return function seededRng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawRngValue(input, state) {
  if (input.rng !== undefined) {
    let value;
    try {
      if (typeof input.rng === 'function') value = input.rng();
      else if (input.rng && typeof input.rng === 'object' && typeof input.rng.next === 'function') value = input.rng.next();
      else return { error: fail('invalid_rng', 'rng must be a function or an object with next()', state) };
    } catch {
      return { error: fail('invalid_rng', 'rng threw; no fallback pattern selected', state) };
    }
    if (!(isFiniteNumber(value) && value >= 0 && value < 1)) {
      return { error: fail('invalid_rng', 'rng must return a finite number in [0,1); no fallback pattern selected', state) };
    }
    return { value };
  }
  if (input.seed !== undefined) {
    if (!isValidSeed(input.seed)) return { error: fail('invalid_seed', 'seed must be an integer or a non-empty string', state) };
    // Stateless derivation: same seed + encounter + event + phase always
    // picks the same telegraph, including after save/reload.
    const key = `${String(input.seed)}|${state.encounterId}|${input.patternEventId}|${state.bossId}|${state.phase}`;
    return { value: hashSeedString(key) / 4294967296 };
  }
  return { error: fail('rng_required', 'supply rng or seed; ambient randomness is never used', state) };
}

// ---------------------------------------------------------------------------
// Telegraph selection for the current phase.
// ---------------------------------------------------------------------------
export function selectTelegraph(state, input) {
  const stateError = requireValidState(state);
  if (stateError) return stateError;
  if (!inputIsClean(input)) return fail('invalid_input', 'input must be a clean plain object', state);
  if (!isValidId(input.patternEventId)) return fail('invalid_input', 'patternEventId is required and must be a valid id', state);
  if (!isValidTimeMs(input.atMs)) return fail('invalid_input', 'atMs must be a finite non-negative number', state);

  const boss = getBoss(state.bossId);
  const prior = state.patternLedger.find((e) => e.patternEventId === input.patternEventId);
  if (prior) {
    // Replay first: never re-roll, never consult rng again.
    const telegraph = boss.telegraphs.find((t) => t.id === prior.telegraphId);
    return {
      ok: true, replayed: true, state, events: [],
      selection: {
        patternEventId: prior.patternEventId,
        telegraph: cloneJson(telegraph),
        phase: prior.phase,
        startsAtMs: prior.atMs,
        resolvesAtMs: prior.atMs + prior.effectiveWarnMs,
        effectiveWarnMs: prior.effectiveWarnMs,
        effectiveDamage: {
          flatHypothesis: prior.effectiveDamageFlatHypothesis,
          pctTargetMaxHpHypothesis: telegraph.damage.pctTargetMaxHpHypothesis,
        },
        enrageApplied: prior.enrageApplied,
        rngValue: prior.rngValue,
      },
    };
  }
  if (state.status === 'defeated') return fail('encounter_defeated', 'boss already defeated; pattern selection rejected', state);
  if (input.atMs < state.lastEventAtMs) return fail('non_monotonic_time', 'atMs is earlier than the last processed event', state);

  const drawn = drawRngValue(input, state);
  if (drawn.error) return drawn.error; // atomic: id not consumed, state untouched

  const next = cloneJson(state);
  const events = [];
  evaluateEnrageExpiry(next, input.atMs, events);
  evaluateEnrageTrigger(next, boss, input.atMs, events);

  const pool = boss.telegraphs.filter((t) => t.minPhase <= next.phase);
  const index = Math.min(pool.length - 1, Math.floor(drawn.value * pool.length));
  const telegraph = pool[index];
  const enrageApplied = next.enrage.active;
  const effectiveWarnMs = Math.max(1, Math.round(
    telegraph.warnMs * (enrageApplied ? boss.enrage.effects.telegraphWarnMulHypothesis : 1),
  ));
  const effectiveDamageFlat = telegraph.damage.flatHypothesis
    * (enrageApplied ? boss.enrage.effects.damageMulHypothesis : 1);

  next.patternLedger.push({
    seq: ++next.seq,
    patternEventId: input.patternEventId,
    telegraphId: telegraph.id,
    phase: next.phase,
    atMs: input.atMs,
    rngValue: drawn.value,
    effectiveWarnMs,
    effectiveDamageFlatHypothesis: effectiveDamageFlat,
    enrageApplied,
  });
  next.lastEventAtMs = input.atMs;
  events.push({
    type: 'telegraph_selected', patternEventId: input.patternEventId,
    telegraphId: telegraph.id, phase: next.phase, atMs: input.atMs,
    effectiveWarnMs, enrageApplied,
  });
  return {
    ok: true, replayed: false, state: next, events,
    selection: {
      patternEventId: input.patternEventId,
      telegraph: cloneJson(telegraph),
      phase: next.phase,
      startsAtMs: input.atMs,
      resolvesAtMs: input.atMs + effectiveWarnMs,
      effectiveWarnMs,
      effectiveDamage: {
        flatHypothesis: effectiveDamageFlat,
        pctTargetMaxHpHypothesis: telegraph.damage.pctTargetMaxHpHypothesis,
      },
      enrageApplied,
      rngValue: drawn.value,
    },
  };
}

// ---------------------------------------------------------------------------
// Signed shortest angle difference, in degrees, normalized to [-180, 180).
// Equivalent representations of the same direction collapse to one value:
// 359 === -1, 720 === 0, -361 === -1, 180 === -180. Callers may pass any
// finite angleOffsetDeg; resolveTelegraphHit normalizes before judging, so
// hit results never depend on which representation was supplied. Returns
// null for non-finite / non-number input (never throws).
// ---------------------------------------------------------------------------
export function normalizeAngleOffsetDeg(angleOffsetDeg) {
  if (!isFiniteNumber(angleOffsetDeg)) return null;
  const normalized = ((angleOffsetDeg + 180) % 360 + 360) % 360 - 180;
  return normalized === 0 ? 0 : normalized; // collapse -0 to +0
}

// ---------------------------------------------------------------------------
// Deterministic telegraph hit judgement. Geometry is relative to the
// telegraph origin/direction; boundaries are inclusive.
// circle/ring/cone: { distance, angleOffsetDeg (cone only; any finite
//   representation, normalized via normalizeAngleOffsetDeg before judging) }
// line: { along, lateral }
// ---------------------------------------------------------------------------
export function resolveTelegraphHit(telegraph, geometry) {
  if (!isPlainObject(telegraph) || hasPollutedKey(telegraph, 0, new Set())) {
    return fail('invalid_input', 'telegraph must be a clean plain object');
  }
  if (!isPlainObject(geometry) || hasPollutedKey(geometry, 0, new Set())) {
    return fail('invalid_input', 'geometry must be a clean plain object');
  }
  const shape = telegraph.shape;
  if (shape === 'circle') {
    if (!(isFiniteNumber(telegraph.radius) && telegraph.radius > 0)) return fail('invalid_input', 'circle telegraph needs a positive radius');
    if (!(isFiniteNumber(geometry.distance) && geometry.distance >= 0)) return fail('invalid_input', 'distance must be a finite non-negative number');
    return { ok: true, shape, hit: geometry.distance <= telegraph.radius + EPS };
  }
  if (shape === 'ring') {
    if (!(isFiniteNumber(telegraph.innerRadius) && isFiniteNumber(telegraph.outerRadius)
      && telegraph.innerRadius >= 0 && telegraph.outerRadius > telegraph.innerRadius)) {
      return fail('invalid_input', 'ring telegraph needs 0 <= innerRadius < outerRadius');
    }
    if (!(isFiniteNumber(geometry.distance) && geometry.distance >= 0)) return fail('invalid_input', 'distance must be a finite non-negative number');
    return {
      ok: true, shape,
      hit: geometry.distance >= telegraph.innerRadius - EPS && geometry.distance <= telegraph.outerRadius + EPS,
    };
  }
  if (shape === 'cone') {
    if (!(isFiniteNumber(telegraph.length) && telegraph.length > 0
      && isFiniteNumber(telegraph.angleDeg) && telegraph.angleDeg > 0 && telegraph.angleDeg <= 360)) {
      return fail('invalid_input', 'cone telegraph needs positive length and angleDeg in (0,360]');
    }
    if (!(isFiniteNumber(geometry.distance) && geometry.distance >= 0) || !isFiniteNumber(geometry.angleOffsetDeg)) {
      return fail('invalid_input', 'cone geometry needs distance and angleOffsetDeg');
    }
    const normalizedAngleOffsetDeg = normalizeAngleOffsetDeg(geometry.angleOffsetDeg);
    return {
      ok: true, shape,
      normalizedAngleOffsetDeg,
      hit: geometry.distance <= telegraph.length + EPS
        && Math.abs(normalizedAngleOffsetDeg) <= telegraph.angleDeg / 2 + EPS,
    };
  }
  if (shape === 'line') {
    if (!(isFiniteNumber(telegraph.length) && telegraph.length > 0
      && isFiniteNumber(telegraph.width) && telegraph.width > 0)) {
      return fail('invalid_input', 'line telegraph needs positive length and width');
    }
    if (!isFiniteNumber(geometry.along) || !isFiniteNumber(geometry.lateral)) {
      return fail('invalid_input', 'line geometry needs along and lateral');
    }
    return {
      ok: true, shape,
      hit: geometry.along >= -EPS && geometry.along <= telegraph.length + EPS
        && Math.abs(geometry.lateral) <= telegraph.width / 2 + EPS,
    };
  }
  return fail('invalid_input', `unknown telegraph shape: ${String(shape)}`);
}

// ---------------------------------------------------------------------------
// Adds bookkeeping: report adds defeated so the summon cap frees up.
// Clamped at zero; idempotent by eventId; rejected after boss death so the
// defeat record stays frozen.
// ---------------------------------------------------------------------------
export function applyAddsDefeated(state, input) {
  const stateError = requireValidState(state);
  if (stateError) return stateError;
  if (!inputIsClean(input)) return fail('invalid_input', 'input must be a clean plain object', state);
  if (!isValidId(input.eventId)) return fail('invalid_input', 'eventId is required and must be a valid id', state);
  if (!isPositiveInt(input.count)) return fail('invalid_input', 'count must be a positive integer', state);
  if (!isValidTimeMs(input.atMs)) return fail('invalid_input', 'atMs must be a finite non-negative number', state);

  const prior = state.processedAddEvents.find((e) => e.eventId === input.eventId);
  if (prior) {
    if (prior.count !== input.count || prior.atMs !== input.atMs) {
      return fail('event_id_conflict', 'eventId already used with a different payload', state);
    }
    return { ok: true, replayed: true, state, events: [] };
  }
  if (state.status === 'defeated') return fail('encounter_defeated', 'boss already defeated; adds bookkeeping rejected', state);
  if (input.atMs < state.lastEventAtMs) return fail('non_monotonic_time', 'atMs is earlier than the last processed event', state);

  const next = cloneJson(state);
  const removed = Math.min(input.count, next.aliveAdds);
  next.aliveAdds -= removed;
  next.processedAddEvents.push({ eventId: input.eventId, count: input.count, atMs: input.atMs });
  next.lastEventAtMs = input.atMs;
  return {
    ok: true, replayed: false, state: next,
    events: [{ type: 'adds_defeated', eventId: input.eventId, atMs: input.atMs, requested: input.count, removed, aliveAdds: next.aliveAdds }],
  };
}

// ---------------------------------------------------------------------------
// Read models + persistence.
// ---------------------------------------------------------------------------
export function getDefeatRecord(state) {
  if (!validateEncounterState(state).ok) return null;
  return state.defeatRecord ? cloneJson(state.defeatRecord) : null;
}

export function getEncounterView(state, atMs) {
  const stateError = requireValidState(state);
  if (stateError) return stateError;
  if (atMs !== undefined && !isValidTimeMs(atMs)) return fail('invalid_input', 'atMs must be a finite non-negative number', state);
  const boss = getBoss(state.bossId);
  const enrageActiveAt = state.enrage.active
    && (atMs === undefined || state.enrage.permanent || state.enrage.expiresAtMs === null || atMs < state.enrage.expiresAtMs);
  const nextThreshold = PHASE_THRESHOLDS.find(
    (t) => !state.phaseLedger.some((e) => e.threshold === t),
  );
  return {
    ok: true,
    view: {
      encounterId: state.encounterId,
      bossId: state.bossId,
      act: state.act,
      bossNameKo: boss.nameKo,
      status: state.status,
      phase: state.phase,
      hp: state.hp,
      maxHp: state.maxHp,
      hpRatio: state.hp / state.maxHp,
      nextPhaseThreshold: nextThreshold === undefined ? null : nextThreshold,
      aliveAdds: state.aliveAdds,
      summonCapAlive: boss.summonCapAliveHypothesis,
      totalSummoned: state.totalSummoned,
      enrageActive: enrageActiveAt,
      enrageTriggered: state.enrage.triggerCount === 1,
      enragePermanent: boss.enrage.permanent,
      defeatReceiptId: state.defeatRecord ? state.defeatRecord.receiptId : null,
    },
  };
}

export function serializeEncounter(state) {
  const stateError = requireValidState(state);
  if (stateError) return stateError;
  return { ok: true, json: JSON.stringify(state) };
}

export function deserializeEncounter(json) {
  if (typeof json !== 'string' || json.length === 0 || json.length > 1000000) {
    return fail('invalid_input', 'json must be a non-empty string up to 1e6 chars', null);
  }
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    return fail('invalid_json', 'json could not be parsed', null);
  }
  const check = validateEncounterState(parsed);
  if (!check.ok) return fail('invalid_state', `invalid encounter state: ${check.errors.join('; ')}`, null);
  return { ok: true, state: parsed };
}
