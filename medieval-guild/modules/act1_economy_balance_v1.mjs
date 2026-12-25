// act1_economy_balance_v1.mjs — 순수 로직: Act1 경제 밸런스 (Lv50 곡선 + 4직업 유품 5단계)
// 계약:
// - Lv1..50 경험치 곡선: expToNext(L) = round(60*L^1.6 + 50*L), Lv50 은 0 (만렙).
//   레벨업 골드 보상: goldReward(L) = round(40*L + 5*L^1.5) (L 도달 시 지급 기준값).
// - 4직업(warrior/mage/rogue/ranger) 유품 각 1종, 단계 0(미각성)..5.
//   강화는 현재 단계+1 로만 가능(건너뛰기·중복 단계 거부), 단계별 재료/골드 비용 고정,
//   실패율 0% (successRate 1) — 확률 판정 자체가 없다.
// - 유품은 판매/분해 불가: sellRelic/dismantleRelic 은 항상 거부하고 상태를 바꾸지 않는다.
// - 음수/NaN/Infinity/소수/문자열 등 비정상 수치는 전부 거부(fail-closed).
// - 중복 upgradeId 재사용 거부. 입력 변형 0, 반환값 동결, 무작위/시간/DOM/IO 미사용.
// - 어떤 입력에도 throw 하지 않는다: { ok:true, ... } | { ok:false, reason, state? }

export const MODULE_ID = 'act1_economy_balance_v1';
export const VERSION = '1.0.0';
export const MAX_LEVEL = 50;
export const MAX_RELIC_STAGE = 5;

const DANGEROUS = new Set(['__proto__', 'constructor', 'prototype']);
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_SAFE_AMOUNT = 1_000_000_000;

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}
function fail(reason, state) {
  const out = { ok: false, reason };
  if (state !== undefined) out.state = state;
  return deepFreeze(out);
}
function isSafeInt(v, min, max) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
}
// 음수/NaN/Infinity/소수/비숫자를 한곳에서 거부한다.
function isValidAmount(v) {
  return isSafeInt(v, 0, MAX_SAFE_AMOUNT);
}

// ── 안전 스냅샷 읽기 (throwing getter/Proxy/위험 키/미지 키 fail-closed) ──
function snapshotPlainObject(input, allowedKeys) {
  try {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return { ok: false, reason: 'not_plain_object' };
    }
    const proto = Object.getPrototypeOf(input);
    if (proto !== Object.prototype && proto !== null) {
      return { ok: false, reason: 'not_plain_object' };
    }
    const out = {};
    for (const key of Object.keys(input)) {
      if (DANGEROUS.has(key)) return { ok: false, reason: 'dangerous_key' };
      if (allowedKeys && !allowedKeys.has(key)) return { ok: false, reason: 'unknown_key' };
      const desc = Object.getOwnPropertyDescriptor(input, key);
      if (!desc || !('value' in desc)) return { ok: false, reason: 'accessor_not_allowed' };
      out[key] = desc.value;
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false, reason: 'invalid_input' };
  }
}
function snapshotArray(input, maxLen) {
  try {
    if (!Array.isArray(input)) return { ok: false, reason: 'not_array' };
    if (Object.getPrototypeOf(input) !== Array.prototype) return { ok: false, reason: 'not_array' };
    const lenDesc = Object.getOwnPropertyDescriptor(input, 'length');
    if (!lenDesc || !('value' in lenDesc)) return { ok: false, reason: 'invalid_input' };
    const len = lenDesc.value;
    if (!Number.isSafeInteger(len) || len < 0 || len > maxLen) return { ok: false, reason: 'array_length' };
    for (const key of Object.keys(input)) {
      if (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= len) {
        return { ok: false, reason: 'array_extra_key' };
      }
    }
    const out = [];
    for (let i = 0; i < len; i += 1) {
      const desc = Object.getOwnPropertyDescriptor(input, String(i));
      if (!desc || !('value' in desc)) return { ok: false, reason: 'array_hole_or_accessor' };
      out.push(desc.value);
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false, reason: 'invalid_input' };
  }
}

// ── Lv50 곡선 ────────────────────────────────────────────────────────────────
function expToNextRaw(level) {
  if (level >= MAX_LEVEL) return 0;
  return Math.round(60 * Math.pow(level, 1.6) + 50 * level);
}
function goldRewardRaw(level) {
  return Math.round(40 * level + 5 * Math.pow(level, 1.5));
}

export const LEVEL_CURVE = deepFreeze((() => {
  const rows = [];
  let cumulative = 0;
  for (let level = 1; level <= MAX_LEVEL; level += 1) {
    const expToNext = expToNextRaw(level);
    rows.push({ level, expToNext, cumulativeExp: cumulative, goldReward: goldRewardRaw(level) });
    cumulative += expToNext;
  }
  return rows;
})());

export const TOTAL_EXP_TO_MAX = LEVEL_CURVE[MAX_LEVEL - 1].cumulativeExp;
export const TOTAL_GOLD_REWARD_TO_MAX = LEVEL_CURVE.reduce((sum, r) => sum + r.goldReward, 0);

function checkLevel(level) {
  return isSafeInt(level, 1, MAX_LEVEL);
}

export function expToNextLevel(level) {
  if (!checkLevel(level)) return fail('invalid_level');
  return deepFreeze({ ok: true, level, expToNext: expToNextRaw(level) });
}
export function cumulativeExpForLevel(level) {
  if (!checkLevel(level)) return fail('invalid_level');
  return deepFreeze({ ok: true, level, cumulativeExp: LEVEL_CURVE[level - 1].cumulativeExp });
}
export function goldRewardForLevel(level) {
  if (!checkLevel(level)) return fail('invalid_level');
  return deepFreeze({ ok: true, level, goldReward: goldRewardRaw(level) });
}
export function levelForTotalExp(totalExp) {
  if (!isValidAmount(totalExp)) return fail('invalid_amount');
  const capped = Math.min(totalExp, TOTAL_EXP_TO_MAX);
  let level = 1;
  for (const row of LEVEL_CURVE) {
    if (capped >= row.cumulativeExp) level = row.level;
    else break;
  }
  const expIntoLevel = capped - LEVEL_CURVE[level - 1].cumulativeExp;
  return deepFreeze({
    ok: true,
    level,
    totalExp: capped,
    expIntoLevel,
    expToNext: expToNextRaw(level),
    capped: totalExp > TOTAL_EXP_TO_MAX,
  });
}

// ── 4직업 유품 5단계 ─────────────────────────────────────────────────────────
export const CLASSES = deepFreeze(['warrior', 'mage', 'rogue', 'ranger']);
export const COMMON_MATERIAL = 'relic_shard';

const CLASS_MATERIAL = deepFreeze({
  warrior: 'oath_steel',
  mage: 'ember_core',
  rogue: 'shadow_thread',
  ranger: 'wind_feather',
});
export const MATERIAL_IDS = deepFreeze([COMMON_MATERIAL, ...CLASSES.map((c) => CLASS_MATERIAL[c])]);

// 단계 1..5 비용: 골드 / 공통 재료(relic_shard) / 직업 재료. 실패율 0% 고정.
const STAGE_COSTS = deepFreeze([
  { stage: 1, gold: 500, common: 2, classMaterial: 1 },
  { stage: 2, gold: 1200, common: 4, classMaterial: 2 },
  { stage: 3, gold: 2500, common: 7, classMaterial: 3 },
  { stage: 4, gold: 5000, common: 11, classMaterial: 5 },
  { stage: 5, gold: 10000, common: 16, classMaterial: 8 },
]);

const RELIC_NAMES = deepFreeze({
  warrior: '잿빛 맹세검',
  mage: '꺼져가는 등불 지팡이',
  rogue: '그림자 서약 단검',
  ranger: '바람길 순례궁',
});

export const RELICS = deepFreeze(CLASSES.map((classId) => ({
  classId,
  relicId: `relic_${classId}`,
  name: RELIC_NAMES[classId],
  classMaterial: CLASS_MATERIAL[classId],
  maxStage: MAX_RELIC_STAGE,
  failRate: 0,
  successRate: 1,
  sellable: false,
  dismantlable: false,
  stages: STAGE_COSTS.map((c) => ({
    stage: c.stage,
    gold: c.gold,
    materials: { [COMMON_MATERIAL]: c.common, [CLASS_MATERIAL[classId]]: c.classMaterial },
    failRate: 0,
    successRate: 1,
  })),
})));

export const BLOCK_META = deepFreeze({
  id: MODULE_ID,
  version: VERSION,
  name: 'Act1 경제 밸런스',
  deterministic: true,
  maxLevel: MAX_LEVEL,
  totalExpToMax: TOTAL_EXP_TO_MAX,
  totalGoldRewardToMax: TOTAL_GOLD_REWARD_TO_MAX,
  classes: [...CLASSES],
  relicMaxStage: MAX_RELIC_STAGE,
  relicFailRate: 0,
  relicSellable: false,
  relicDismantlable: false,
});

function findRelic(classId) {
  if (typeof classId !== 'string' || DANGEROUS.has(classId)) return null;
  return RELICS.find((r) => r.classId === classId) || null;
}

export function getRelic(classId) {
  const relic = findRelic(classId);
  if (!relic) return fail('unknown_class');
  return deepFreeze({ ok: true, relic: JSON.parse(JSON.stringify(relic)) });
}

export function getRelicStageCost(classId, targetStage) {
  const relic = findRelic(classId);
  if (!relic) return fail('unknown_class');
  if (!isSafeInt(targetStage, 1, MAX_RELIC_STAGE)) return fail('invalid_stage');
  const stage = relic.stages[targetStage - 1];
  return deepFreeze({
    ok: true,
    classId,
    relicId: relic.relicId,
    targetStage,
    gold: stage.gold,
    materials: { ...stage.materials },
    failRate: 0,
    successRate: 1,
    sellable: false,
    dismantlable: false,
  });
}

// ── 상태 ─────────────────────────────────────────────────────────────────────
// state = { gold, totalExp, level, materials:{id:qty}, relicStages:{classId:0..5},
//           appliedUpgradeIds:[string] }
const STATE_KEYS = new Set(['gold', 'totalExp', 'level', 'materials', 'relicStages', 'appliedUpgradeIds']);

function validateMaterials(input) {
  const snap = snapshotPlainObject(input, new Set(MATERIAL_IDS));
  if (!snap.ok) return snap;
  const materials = {};
  for (const id of MATERIAL_IDS) materials[id] = 0;
  for (const [id, qty] of Object.entries(snap.value)) {
    if (!isValidAmount(qty)) return { ok: false, reason: 'invalid_amount' };
    materials[id] = qty;
  }
  return { ok: true, value: materials };
}

function validateState(input) {
  const snap = snapshotPlainObject(input, STATE_KEYS);
  if (!snap.ok) return snap;
  const s = snap.value;
  if (!isValidAmount(s.gold)) return { ok: false, reason: 'invalid_amount' };
  if (!isValidAmount(s.totalExp) || s.totalExp > TOTAL_EXP_TO_MAX) {
    return { ok: false, reason: 'invalid_amount' };
  }
  const derived = levelForTotalExp(s.totalExp);
  if (s.level !== derived.level) return { ok: false, reason: 'level_mismatch' };

  const mats = validateMaterials(s.materials);
  if (!mats.ok) return mats;

  const stagesSnap = snapshotPlainObject(s.relicStages, new Set(CLASSES));
  if (!stagesSnap.ok) return stagesSnap;
  const relicStages = {};
  for (const classId of CLASSES) {
    const stage = stagesSnap.value[classId];
    if (!isSafeInt(stage, 0, MAX_RELIC_STAGE)) return { ok: false, reason: 'invalid_stage' };
    relicStages[classId] = stage;
  }

  const idsSnap = snapshotArray(s.appliedUpgradeIds, 10000);
  if (!idsSnap.ok) return idsSnap;
  const seen = new Set();
  for (const id of idsSnap.value) {
    if (typeof id !== 'string' || !ID_RE.test(id)) return { ok: false, reason: 'invalid_upgrade_id' };
    if (seen.has(id)) return { ok: false, reason: 'duplicate_upgrade_id' };
    seen.add(id);
  }

  return {
    ok: true,
    value: {
      gold: s.gold,
      totalExp: s.totalExp,
      level: s.level,
      materials: mats.value,
      relicStages,
      appliedUpgradeIds: [...idsSnap.value],
    },
  };
}

function cloneState(state) {
  return deepFreeze({
    gold: state.gold,
    totalExp: state.totalExp,
    level: state.level,
    materials: { ...state.materials },
    relicStages: { ...state.relicStages },
    appliedUpgradeIds: [...state.appliedUpgradeIds],
  });
}

export function createEconomyState(options) {
  const snap = snapshotPlainObject(options === undefined ? {} : options,
    new Set(['gold', 'totalExp', 'materials', 'relicStages']));
  if (!snap.ok) return fail(snap.reason, null);
  const o = snap.value;
  const gold = o.gold === undefined ? 0 : o.gold;
  const totalExp = o.totalExp === undefined ? 0 : o.totalExp;
  if (!isValidAmount(gold)) return fail('invalid_amount', null);
  if (!isValidAmount(totalExp)) return fail('invalid_amount', null);

  const mats = validateMaterials(o.materials === undefined ? {} : o.materials);
  if (!mats.ok) return fail(mats.reason, null);

  const relicStages = {};
  for (const classId of CLASSES) relicStages[classId] = 0;
  if (o.relicStages !== undefined) {
    const stagesSnap = snapshotPlainObject(o.relicStages, new Set(CLASSES));
    if (!stagesSnap.ok) return fail(stagesSnap.reason, null);
    for (const [classId, stage] of Object.entries(stagesSnap.value)) {
      if (!isSafeInt(stage, 0, MAX_RELIC_STAGE)) return fail('invalid_stage', null);
      relicStages[classId] = stage;
    }
  }

  const cappedExp = Math.min(totalExp, TOTAL_EXP_TO_MAX);
  const state = cloneState({
    gold,
    totalExp: cappedExp,
    level: levelForTotalExp(cappedExp).level,
    materials: mats.value,
    relicStages,
    appliedUpgradeIds: [],
  });
  return deepFreeze({ ok: true, state });
}

// ── 경제 연산 ────────────────────────────────────────────────────────────────
export function grantExp(state, amount) {
  const v = validateState(state);
  if (!v.ok) return fail(v.reason, null);
  const before = cloneState(v.value);
  if (!isValidAmount(amount)) return fail('invalid_amount', before);
  const rawTotal = v.value.totalExp + amount;
  if (!Number.isSafeInteger(rawTotal)) return fail('invalid_amount', before);
  const cappedTotal = Math.min(rawTotal, TOTAL_EXP_TO_MAX);
  const newLevel = levelForTotalExp(cappedTotal).level;
  let goldReward = 0;
  for (let lv = v.value.level + 1; lv <= newLevel; lv += 1) goldReward += goldRewardRaw(lv);
  const newGold = v.value.gold + goldReward;
  if (!isValidAmount(newGold)) return fail('invalid_amount', before);
  const next = cloneState({
    ...v.value, totalExp: cappedTotal, level: newLevel, gold: newGold,
  });
  return deepFreeze({
    ok: true,
    state: next,
    receipt: {
      type: 'grant_exp',
      amount,
      appliedExp: cappedTotal - v.value.totalExp,
      capped: rawTotal > TOTAL_EXP_TO_MAX,
      fromLevel: v.value.level,
      toLevel: newLevel,
      goldReward,
    },
  });
}

export function earnGold(state, amount) {
  const v = validateState(state);
  if (!v.ok) return fail(v.reason, null);
  const before = cloneState(v.value);
  if (!isValidAmount(amount)) return fail('invalid_amount', before);
  const newGold = v.value.gold + amount;
  if (!isValidAmount(newGold)) return fail('invalid_amount', before);
  return deepFreeze({
    ok: true,
    state: cloneState({ ...v.value, gold: newGold }),
    receipt: { type: 'earn_gold', amount, gold: newGold },
  });
}

export function spendGold(state, amount) {
  const v = validateState(state);
  if (!v.ok) return fail(v.reason, null);
  const before = cloneState(v.value);
  if (!isValidAmount(amount)) return fail('invalid_amount', before);
  if (amount > v.value.gold) return fail('insufficient_gold', before);
  const newGold = v.value.gold - amount;
  return deepFreeze({
    ok: true,
    state: cloneState({ ...v.value, gold: newGold }),
    receipt: { type: 'spend_gold', amount, gold: newGold },
  });
}

// 유품 강화: 현재+1 단계만, 실패율 0%, 비용 정확 차감, 중복 upgradeId 거부.
export function upgradeRelic(state, request) {
  const v = validateState(state);
  if (!v.ok) return fail(v.reason, null);
  const before = cloneState(v.value);

  const snap = snapshotPlainObject(request, new Set(['classId', 'targetStage', 'upgradeId']));
  if (!snap.ok) return fail(snap.reason, before);
  const { classId, targetStage, upgradeId } = snap.value;

  const relic = findRelic(classId);
  if (!relic) return fail('unknown_class', before);
  if (typeof upgradeId !== 'string' || !ID_RE.test(upgradeId)) {
    return fail('invalid_upgrade_id', before);
  }
  if (v.value.appliedUpgradeIds.includes(upgradeId)) {
    return fail('duplicate_upgrade_id', before);
  }
  if (!isSafeInt(targetStage, 1, MAX_RELIC_STAGE)) return fail('invalid_stage', before);

  const currentStage = v.value.relicStages[classId];
  if (targetStage <= currentStage) return fail('duplicate_stage', before);
  if (targetStage > currentStage + 1) return fail('stage_skip', before);

  const cost = relic.stages[targetStage - 1];
  if (v.value.gold < cost.gold) return fail('insufficient_gold', before);
  for (const [materialId, qty] of Object.entries(cost.materials)) {
    if (v.value.materials[materialId] < qty) return fail('insufficient_material', before);
  }

  const materials = { ...v.value.materials };
  for (const [materialId, qty] of Object.entries(cost.materials)) materials[materialId] -= qty;
  const next = cloneState({
    ...v.value,
    gold: v.value.gold - cost.gold,
    materials,
    relicStages: { ...v.value.relicStages, [classId]: targetStage },
    appliedUpgradeIds: [...v.value.appliedUpgradeIds, upgradeId],
  });
  return deepFreeze({
    ok: true,
    state: next,
    receipt: {
      type: 'relic_upgrade',
      upgradeId,
      classId,
      relicId: relic.relicId,
      fromStage: currentStage,
      toStage: targetStage,
      goldCost: cost.gold,
      materialsCost: { ...cost.materials },
      failRate: 0,
      successRate: 1,
    },
  });
}

// 판매/분해 불가: 유효한 유품이어도 항상 거부, 상태 무변경.
export function sellRelic(state, classId) {
  const v = validateState(state);
  if (!v.ok) return fail(v.reason, null);
  const before = cloneState(v.value);
  if (!findRelic(classId)) return fail('unknown_class', before);
  return fail('relic_not_sellable', before);
}
export function dismantleRelic(state, classId) {
  const v = validateState(state);
  if (!v.ok) return fail(v.reason, null);
  const before = cloneState(v.value);
  if (!findRelic(classId)) return fail('unknown_class', before);
  return fail('relic_not_dismantlable', before);
}
export function canSellRelic(classId) {
  if (!findRelic(classId)) return fail('unknown_class');
  return deepFreeze({ ok: true, classId, sellable: false, dismantlable: false });
}
