// father_heirloom_v1 — 순수 로직 모듈 (부작용 없음, 결정론)
// 아버지의 유품: 영구 잠금, 0~5단계 각성, 최종보스 조우 기믹.

export const MODULE_ID = 'father_heirloom_v1';
export const VERSION = '1.0.0';
export const HEIRLOOM_ID = 'father_heirloom';

export const BLOCK_META = Object.freeze({
  block: MODULE_ID,
  version: VERSION,
  kind: 'pure_logic',
  deterministic: true,
  sideEffects: false,
  integration: 'not_wired',
  maxStage: 5,
});

const MATERIAL_IDS = Object.freeze([
  'iron_shard', 'memory_thread', 'oath_steel', 'ember_core', 'ancestral_rune',
]);
const QUEST_FLAGS = Object.freeze([
  'father_letter_read', 'village_restored', 'guild_oath_sworn',
  'abyss_merchant_defeated', 'final_boss_gate_open',
]);

// 단계표: stats=해당 단계 스탯, cost/unlock=그 단계로 각성할 때 요구 (0단계는 없음)
export const AWAKENING_TABLE = deepFreeze([
  { stage: 0, name: '낡은 유품', stats: { attack: 12, defense: 4, vitality: 10, critBps: 200 },
    materials: {}, goldCost: 0, unlock: { questFlag: null, minQuestPoints: 0 } },
  { stage: 1, name: '기억의 각성', stats: { attack: 18, defense: 6, vitality: 14, critBps: 300 },
    materials: { iron_shard: 3 }, goldCost: 100,
    unlock: { questFlag: 'father_letter_read', minQuestPoints: 10 } },
  { stage: 2, name: '마을의 맹세', stats: { attack: 26, defense: 9, vitality: 20, critBps: 400 },
    materials: { iron_shard: 6, memory_thread: 2 }, goldCost: 250,
    unlock: { questFlag: 'village_restored', minQuestPoints: 30 } },
  { stage: 3, name: '길드의 서약', stats: { attack: 36, defense: 13, vitality: 28, critBps: 550 },
    materials: { memory_thread: 4, oath_steel: 3 }, goldCost: 500,
    unlock: { questFlag: 'guild_oath_sworn', minQuestPoints: 60 } },
  { stage: 4, name: '심연을 벤 불꽃', stats: { attack: 48, defense: 18, vitality: 38, critBps: 700 },
    materials: { oath_steel: 6, ember_core: 2 }, goldCost: 900,
    unlock: { questFlag: 'abyss_merchant_defeated', minQuestPoints: 100 } },
  { stage: 5, name: '아버지의 완성', stats: { attack: 65, defense: 25, vitality: 52, critBps: 900 },
    materials: { ember_core: 4, ancestral_rune: 3 }, goldCost: 1500,
    unlock: { questFlag: 'final_boss_gate_open', minQuestPoints: 150 } },
]);

export const REASON_CODES = Object.freeze({
  sell: 'HEIRLOOM_PERMANENT_LOCK_SELL',
  dismantle: 'HEIRLOOM_PERMANENT_LOCK_DISMANTLE',
  discard: 'HEIRLOOM_PERMANENT_LOCK_DISCARD',
  force_remove: 'HEIRLOOM_PERMANENT_LOCK_FORCE_REMOVE',
});

const LOCKED_ACTIONS = Object.freeze(Object.keys(REASON_CODES));
const ALLOWED_ACTIONS = Object.freeze(['store', 'unequip', 'equip']);
const BOSS_PHASES = Object.freeze([
  'dormant', 'encountered', 'resonating', 'gimmick_active', 'gimmick_broken', 'resolved',
]);
const BOSS_EVENTS = Object.freeze([
  'encounter_final_boss', 'present_heirloom', 'activate_gimmick',
  'strike_seal', 'boss_defeated', 'retreat',
]);

// ---------- 내부 유틸: 스냅샷/동결/손상 검사 (fail-closed) ----------

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

function fail(reason, extra) {
  return deepFreeze(Object.assign({ ok: false, reason }, extra || {}));
}

// getter를 호출하지 않고 검사: 접근자/심볼키/비열거/위험키/비plain 프로토타입 거부
function inspectPlainObject(value, allowedKeys) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return 'INVALID_STATE';
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return 'INVALID_STATE_PROTOTYPE';
  if (Object.getOwnPropertySymbols(value).length > 0) return 'INVALID_STATE_SYMBOL_KEY';
  const descriptors = Object.getOwnPropertyDescriptors(value);
  for (const key of Object.keys(descriptors)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return 'INVALID_STATE_DANGEROUS_KEY';
    }
    if (!allowedKeys.includes(key)) return 'INVALID_STATE_UNKNOWN_KEY';
    const d = descriptors[key];
    if (d.get !== undefined || d.set !== undefined) return 'INVALID_STATE_ACCESSOR';
    if (!d.enumerable) return 'INVALID_STATE_NON_ENUMERABLE';
  }
  for (const key of allowedKeys) {
    if (!Object.prototype.hasOwnProperty.call(descriptors, key)) return 'INVALID_STATE_MISSING_KEY';
  }
  return null;
}

function isNonNegInt(v) { return Number.isSafeInteger(v) && v >= 0; }

const STATE_KEYS = Object.freeze([
  'heirloomId', 'stage', 'equipped', 'stored', 'gold', 'questPoints', 'questFlags', 'materials',
]);

// 검증 통과 시에만 값을 읽어 독립 스냅샷을 만든다. 실패 시 {error}
function snapshotState(state) {
  const err = inspectPlainObject(state, STATE_KEYS);
  if (err) return { error: err };
  if (state.heirloomId !== HEIRLOOM_ID) return { error: 'INVALID_HEIRLOOM_ID' };
  if (!isNonNegInt(state.stage) || state.stage > 5) return { error: 'INVALID_STAGE' };
  if (typeof state.equipped !== 'boolean' || typeof state.stored !== 'boolean') {
    return { error: 'INVALID_PLACEMENT' };
  }
  if (state.equipped && state.stored) return { error: 'INVALID_PLACEMENT_CONFLICT' };
  if (!isNonNegInt(state.gold)) return { error: 'INVALID_GOLD' };
  if (!isNonNegInt(state.questPoints)) return { error: 'INVALID_QUEST_POINTS' };

  const flagErr = inspectPlainObject(state.questFlags, QUEST_FLAGS);
  // questFlags는 알려진 플래그의 부분집합 허용: missing은 아래서 재검사
  if (flagErr && flagErr !== 'INVALID_STATE_MISSING_KEY') return { error: flagErr };
  const questFlags = {};
  for (const flag of QUEST_FLAGS) {
    const d = Object.getOwnPropertyDescriptor(state.questFlags, flag);
    if (d === undefined) { questFlags[flag] = false; continue; }
    if (typeof d.value !== 'boolean') return { error: 'INVALID_QUEST_FLAG_VALUE' };
    questFlags[flag] = d.value;
  }

  const matErr = inspectPlainObject(state.materials, MATERIAL_IDS);
  if (matErr && matErr !== 'INVALID_STATE_MISSING_KEY') return { error: matErr };
  const materials = {};
  for (const id of MATERIAL_IDS) {
    const d = Object.getOwnPropertyDescriptor(state.materials, id);
    if (d === undefined) { materials[id] = 0; continue; }
    if (!isNonNegInt(d.value)) return { error: 'INVALID_MATERIAL_COUNT' };
    materials[id] = d.value;
  }

  return {
    snapshot: {
      heirloomId: HEIRLOOM_ID,
      stage: state.stage,
      equipped: state.equipped,
      stored: state.stored,
      gold: state.gold,
      questPoints: state.questPoints,
      questFlags,
      materials,
    },
  };
}

const ENCOUNTER_KEYS = Object.freeze(['phase', 'sealHp', 'resonance', 'encounterCount']);

function snapshotEncounter(encounter) {
  const err = inspectPlainObject(encounter, ENCOUNTER_KEYS);
  if (err) return { error: err };
  if (!BOSS_PHASES.includes(encounter.phase)) return { error: 'INVALID_BOSS_PHASE' };
  if (!isNonNegInt(encounter.sealHp) || encounter.sealHp > 3) return { error: 'INVALID_SEAL_HP' };
  if (!isNonNegInt(encounter.resonance) || encounter.resonance > 100) return { error: 'INVALID_RESONANCE' };
  if (!isNonNegInt(encounter.encounterCount)) return { error: 'INVALID_ENCOUNTER_COUNT' };
  // 단계-봉인 정합성: 봉인은 기믹 활성 중에만 양수
  if (encounter.phase === 'gimmick_active' && encounter.sealHp === 0) return { error: 'INVALID_SEAL_HP' };
  if (encounter.phase !== 'gimmick_active' && encounter.sealHp !== 0) return { error: 'INVALID_SEAL_HP' };
  return {
    snapshot: {
      phase: encounter.phase,
      sealHp: encounter.sealHp,
      resonance: encounter.resonance,
      encounterCount: encounter.encounterCount,
    },
  };
}

// ---------- 공개 API ----------

export function createInitialState() {
  return deepFreeze({
    ok: true,
    state: {
      heirloomId: HEIRLOOM_ID, stage: 0, equipped: true, stored: false,
      gold: 0, questPoints: 0,
      questFlags: Object.fromEntries(QUEST_FLAGS.map((f) => [f, false])),
      materials: Object.fromEntries(MATERIAL_IDS.map((m) => [m, 0])),
    },
  });
}

export function getStageStats(stage) {
  if (!isNonNegInt(stage) || stage > 5) return fail('INVALID_STAGE');
  const row = AWAKENING_TABLE[stage];
  return deepFreeze({ ok: true, stage, name: row.name, stats: { ...row.stats } });
}

// 판매/분해/버리기/강제제거 = 영구잠금 차단(행동별 이유코드), 보관/해제/장비 = 허용 구분
export function evaluateAction(state, action) {
  const { snapshot, error } = snapshotState(state);
  if (error) return fail(error, { allowed: false });
  if (typeof action !== 'string') return fail('INVALID_ACTION', { allowed: false });
  if (LOCKED_ACTIONS.includes(action)) {
    return deepFreeze({
      ok: true, allowed: false, action, permanentLock: true, reason: REASON_CODES[action],
    });
  }
  if (!ALLOWED_ACTIONS.includes(action)) return fail('UNKNOWN_ACTION', { allowed: false, action });
  if (action === 'store' && snapshot.stored) {
    return deepFreeze({ ok: true, allowed: false, action, permanentLock: false, reason: 'ALREADY_STORED' });
  }
  if (action === 'unequip' && !snapshot.equipped) {
    return deepFreeze({ ok: true, allowed: false, action, permanentLock: false, reason: 'NOT_EQUIPPED' });
  }
  if (action === 'equip' && snapshot.equipped) {
    return deepFreeze({ ok: true, allowed: false, action, permanentLock: false, reason: 'ALREADY_EQUIPPED' });
  }
  return deepFreeze({ ok: true, allowed: true, action, permanentLock: false, reason: 'ALLOWED' });
}

export function applyAction(state, action) {
  const verdict = evaluateAction(state, action);
  if (!verdict.ok) return verdict;
  const { snapshot } = snapshotState(state);
  if (!verdict.allowed) {
    return fail(verdict.reason, { allowed: false, action, state: snapshot });
  }
  if (action === 'store') { snapshot.stored = true; snapshot.equipped = false; }
  if (action === 'unequip') { snapshot.equipped = false; }
  if (action === 'equip') { snapshot.equipped = true; snapshot.stored = false; }
  return deepFreeze({ ok: true, allowed: true, action, reason: 'ALLOWED', state: snapshot });
}

function awakeningCheck(snapshot, targetStage) {
  if (!isNonNegInt(targetStage) || targetStage > 5) return { reason: 'INVALID_TARGET_STAGE' };
  if (targetStage === snapshot.stage) return { reason: 'DUPLICATE_AWAKENING' };
  if (targetStage < snapshot.stage) return { reason: 'STAGE_REGRESSION_FORBIDDEN' };
  if (targetStage > snapshot.stage + 1) return { reason: 'STAGE_SKIP_FORBIDDEN' };
  const row = AWAKENING_TABLE[targetStage];
  if (row.unlock.questFlag !== null && snapshot.questFlags[row.unlock.questFlag] !== true) {
    return { reason: 'QUEST_FLAG_REQUIRED', requiredQuestFlag: row.unlock.questFlag };
  }
  if (snapshot.questPoints < row.unlock.minQuestPoints) {
    return {
      reason: 'QUEST_POINTS_REQUIRED',
      requiredQuestPoints: row.unlock.minQuestPoints,
      questPoints: snapshot.questPoints,
    };
  }
  const missing = [];
  for (const id of Object.keys(row.materials)) {
    const have = snapshot.materials[id];
    const need = row.materials[id];
    if (have < need) missing.push({ materialId: id, need, have, shortBy: need - have });
  }
  if (missing.length > 0) return { reason: 'INSUFFICIENT_MATERIALS', missing };
  if (snapshot.gold < row.goldCost) {
    return { reason: 'INSUFFICIENT_GOLD', requiredGold: row.goldCost, gold: snapshot.gold };
  }
  return { row };
}

export function previewAwakening(state, targetStage) {
  const { snapshot, error } = snapshotState(state);
  if (error) return fail(error);
  const check = awakeningCheck(snapshot, targetStage);
  if (check.reason) return fail(check.reason, { ...check, reason: check.reason });
  return deepFreeze({
    ok: true, fromStage: snapshot.stage, targetStage,
    materials: { ...check.row.materials }, goldCost: check.row.goldCost,
    unlock: { ...check.row.unlock }, stats: { ...check.row.stats },
  });
}

export function attemptAwakening(state, targetStage) {
  const { snapshot, error } = snapshotState(state);
  if (error) return fail(error);
  const check = awakeningCheck(snapshot, targetStage);
  if (check.reason) {
    const { reason, ...detail } = check;
    return fail(reason, { ...detail, state: snapshot });
  }
  const row = check.row;
  for (const id of Object.keys(row.materials)) snapshot.materials[id] -= row.materials[id];
  snapshot.gold -= row.goldCost;
  const fromStage = snapshot.stage;
  snapshot.stage = targetStage;
  return deepFreeze({
    ok: true, fromStage, stage: targetStage, name: row.name,
    consumed: { materials: { ...row.materials }, gold: row.goldCost },
    stats: { ...row.stats },
    state: snapshot,
  });
}

// ---------- 최종보스 조우 반응/특수기믹 상태머신 ----------

export function createFinalBossEncounter() {
  return deepFreeze({
    ok: true,
    encounter: { phase: 'dormant', sealHp: 0, resonance: 0, encounterCount: 0 },
  });
}

function reactionFor(stage, phase) {
  if (phase === 'resolved') return { reaction: 'heirloom_at_rest', gimmickUnlocked: false, sealDamage: 0, bossDefenseDownBps: 0 };
  if (stage >= 5) return { reaction: 'full_awakening_echo', gimmickUnlocked: true, sealDamage: 2, bossDefenseDownBps: 3000 };
  if (stage >= 3) return { reaction: 'resonance_echo', gimmickUnlocked: true, sealDamage: 1, bossDefenseDownBps: 1500 };
  return { reaction: 'faint_echo', gimmickUnlocked: false, sealDamage: 0, bossDefenseDownBps: 0 };
}

export function getFinalBossReaction(state, encounter) {
  const s = snapshotState(state);
  if (s.error) return fail(s.error);
  const e = snapshotEncounter(encounter);
  if (e.error) return fail(e.error);
  return deepFreeze({
    ok: true, stage: s.snapshot.stage, phase: e.snapshot.phase,
    ...reactionFor(s.snapshot.stage, e.snapshot.phase),
  });
}

// 결정론 전이: 같은 (상태, 조우, 이벤트) → 항상 같은 결과. 무효 전이는 fail-closed.
export function transitionFinalBoss(state, encounter, event) {
  const s = snapshotState(state);
  if (s.error) return fail(s.error);
  const e = snapshotEncounter(encounter);
  if (e.error) return fail(e.error);
  if (typeof event !== 'string' || !BOSS_EVENTS.includes(event)) {
    return fail('UNKNOWN_BOSS_EVENT', { encounter: e.snapshot });
  }
  const stage = s.snapshot.stage;
  const next = e.snapshot;
  const invalid = (reason) => fail(reason || 'INVALID_BOSS_TRANSITION', {
    phase: next.phase, event, encounter: { ...next },
  });
  const done = (extra) => deepFreeze({
    ok: true, event, phase: next.phase,
    ...reactionFor(stage, next.phase),
    ...(extra || {}),
    encounter: next,
  });

  switch (next.phase) {
    case 'dormant':
      if (event !== 'encounter_final_boss') return invalid();
      next.phase = 'encountered';
      next.encounterCount += 1;
      next.resonance = stage * 20;
      return done();
    case 'encountered':
      if (event === 'present_heirloom') {
        if (stage >= 3) { next.phase = 'resonating'; next.resonance = 100; }
        return done(); // stage<3: faint_echo, 단계 유지 (기믹 잠김)
      }
      if (event === 'retreat') { next.phase = 'dormant'; next.resonance = 0; return done(); }
      return invalid();
    case 'resonating':
      if (event === 'activate_gimmick') {
        next.phase = 'gimmick_active'; next.sealHp = 3; return done();
      }
      if (event === 'retreat') { next.phase = 'dormant'; next.resonance = 0; return done(); }
      return invalid();
    case 'gimmick_active':
      if (event === 'strike_seal') {
        const dmg = reactionFor(stage, next.phase).sealDamage;
        if (dmg <= 0) return invalid('GIMMICK_STAGE_TOO_LOW');
        next.sealHp = Math.max(0, next.sealHp - dmg);
        if (next.sealHp === 0) next.phase = 'gimmick_broken';
        return done({ sealDamageDealt: dmg });
      }
      if (event === 'retreat') return invalid('GIMMICK_ACTIVE_CANNOT_RETREAT');
      return invalid();
    case 'gimmick_broken':
      if (event === 'boss_defeated') { next.phase = 'resolved'; next.resonance = 0; return done(); }
      return invalid();
    case 'resolved':
      return invalid('ENCOUNTER_ALREADY_RESOLVED');
    default:
      return invalid();
  }
}
