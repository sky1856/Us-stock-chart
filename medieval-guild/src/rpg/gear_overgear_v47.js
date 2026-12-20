// AAA8 — 장비 강화(+20)·제련·각성 순수 로직 팩 (실패 보호서·천장 게이지)
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 경제·밸런스 검증을 대체하지 않는다.
// 통합 조건: 본편 canonical 장비 UID·소유/현재 상태 대조, 상태+재료+은화+정산 키 원자 저장,
// 같은 장비·같은 시도 순번의 재전송/재접속 시 1회만 정산. 모듈 QA는 본편 통합을 증명하지 않는다.
export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});
export const CAPS = Object.freeze({
  silver: 100000000, inventoryPerMaterial: 9999, attemptSeq: 1000000,
  claimedKeys: 10000, qty: 999,
});
export const GRADES = Object.freeze(['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic']);
export const SLOTS = Object.freeze(['weapon', 'shield', 'armor', 'helmet', 'gloves', 'boots', 'ring', 'amulet']);
const GRADE_SET = new Set(GRADES), SLOT_SET = new Set(SLOTS);
const gradeRank = (g) => GRADES.indexOf(g);
// 등급별 비용 배율(정수) — 은화/재료 계산을 정수 연산으로 유지
export const GRADE_COST_MULT = Object.freeze({ common: 1, uncommon: 1, rare: 2, epic: 3, legendary: 5, mythic: 8 });

export const MATERIALS = Object.freeze([
  ['steel_ingot', '강철 주괴'], ['mithril', '미스릴'], ['dragon_scale', '용 비늘'],
  ['salt_crystal', '소금 결정'], ['arcane_dust', '비전 가루'], ['holy_relic_fragment', '성물 파편'],
  ['refine_stone', '제련석'], ['awakening_stone', '각성석'], ['protection_scroll', '실패 보호서'],
].map(([id, nameKo]) => Object.freeze({ id, nameKo, stackCap: 999 })));
export const MATERIAL_IDS = Object.freeze(MATERIALS.map((m) => m.id));
const MAT_SET = new Set(MATERIAL_IDS);

export const MAX_ENHANCE = 20, MAX_REFINE = 5, MAX_AWAKENING = 3;
// 체크포인트: 이 단계에서는 실패해도 아래로 떨어지지 않는다(보호서 없이도 유지)
export const CHECKPOINTS = Object.freeze([10, 15]);
export const OVERGEAR_MIN_GRADE = 'rare';   // +11 이상
export const REFINE_MIN_GRADE = 'rare', REFINE_MIN_ENHANCE = 10;
export const AWAKEN_MIN_GRADE = 'epic', AWAKEN_MIN_ENHANCE = 15, AWAKEN_MIN_REFINE = 3;

// 강화 단계표: toLevel 1..20. 성공률 단조 감소, 비용 단조 증가, 천장(실패 누적 보장) 단계별 고정.
const RATES = [100, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50, 45, 40, 35, 30, 25, 20, 15, 10, 5];
export const ENHANCE_TABLE = Object.freeze(RATES.map((rate, i) => {
  const toLevel = i + 1;
  return Object.freeze({
    toLevel,
    successRatePct: rate,
    silverCost: 100 * toLevel * toLevel,
    materialId: toLevel <= 5 ? 'steel_ingot' : toLevel <= 10 ? 'mithril' : toLevel <= 15 ? 'dragon_scale' : 'holy_relic_fragment',
    materialQty: toLevel,
    pityThreshold: toLevel <= 10 ? 5 : toLevel <= 15 ? 8 : 10, // 실패 이 횟수 누적 시 다음 시도 확정 성공
    pityGainOnFail: 1,
    downgradeOnFail: toLevel > 10 && !CHECKPOINTS.includes(toLevel - 1),
    statMultiplierPct: 100 + toLevel * 5 + Math.max(0, toLevel - 10) * 5, // +20 = 250%
  });
}));

// 제련 1..5: 실패 시 하락 없음(유지), 천장 4회
export const REFINE_TABLE = Object.freeze([90, 75, 60, 45, 30].map((rate, i) => Object.freeze({
  toLevel: i + 1, successRatePct: rate, silverCost: 500 * (i + 1) * (i + 1),
  materialId: 'refine_stone', materialQty: 2 * (i + 1), pityThreshold: 4, pityGainOnFail: 1,
  failEffect: 'keep', statBonusPct: (i + 1) * 3,
})));

// 각성 1..3: 실패 시 보호서 없으면 각성 단계 유지(하락 없음), 천장 3회. 슬롯군별 효과 등록 목록.
export const AWAKENING_EFFECTS = Object.freeze({
  weapon: Object.freeze(['crit_damage_up', 'boss_damage_up', 'execute_threshold']),
  shield: Object.freeze(['block_rate_up', 'damage_reduction_up', 'guard_counter']),
  armor: Object.freeze(['max_hp_up', 'damage_reduction_up', 'regen_up']),
  helmet: Object.freeze(['crit_rate_up', 'cooldown_down', 'max_mp_up']),
  gloves: Object.freeze(['attack_speed_up', 'crit_damage_up', 'cooldown_down']),
  boots: Object.freeze(['move_speed_up', 'dodge_rate_up', 'stamina_up']),
  ring: Object.freeze(['crit_rate_up', 'element_damage_up', 'lifesteal_up']),
  amulet: Object.freeze(['element_damage_up', 'max_mp_up', 'regen_up']),
});
export const AWAKEN_TABLE = Object.freeze([70, 50, 30].map((rate, i) => Object.freeze({
  toLevel: i + 1, successRatePct: rate, silverCost: 5000 * (i + 1) * (i + 1),
  materialId: 'awakening_stone', materialQty: 3 * (i + 1), pityThreshold: 3, pityGainOnFail: 1,
  failEffect: 'keep', statBonusPct: (i + 1) * 8,
})));

// ---- fail-closed snapshot: descriptor 전용, getter 미실행(비열거 접근자·심볼 키 포함) ----
function isPlain(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
  const p = Object.getPrototypeOf(o);
  return p === Object.prototype || p === null;
}
function snap(v, seen = new Set(), depth = 0) {
  if (depth > 8) return { ok: false };
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return { ok: true, value: v };
  if (typeof v === 'number') return Number.isFinite(v) ? { ok: true, value: v } : { ok: false };
  if (Array.isArray(v)) {
    if (seen.has(v) || v.length > CAPS.claimedKeys) return { ok: false };
    if (Object.getOwnPropertySymbols(v).length) return { ok: false };
    // sparse/추가 키 거부: own 이름이 인덱스+length뿐이어야 함
    if (Object.getOwnPropertyNames(v).length !== v.length + 1) return { ok: false };
    seen.add(v);
    const out = [];
    for (let i = 0; i < v.length; i++) {
      const d = Object.getOwnPropertyDescriptor(v, i);
      if (!d || !('value' in d)) { seen.delete(v); return { ok: false }; }
      const s = snap(d.value, seen, depth + 1);
      if (!s.ok) { seen.delete(v); return { ok: false }; }
      out.push(s.value);
    }
    seen.delete(v);
    return { ok: true, value: out };
  }
  if (isPlain(v)) {
    if (seen.has(v)) return { ok: false };
    if (Object.getOwnPropertySymbols(v).length) return { ok: false };
    const names = Object.getOwnPropertyNames(v);
    if (names.length > 64) return { ok: false };
    seen.add(v);
    const out = {};
    for (const k of names) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') { seen.delete(v); return { ok: false }; }
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !('value' in d)) { seen.delete(v); return { ok: false }; }
      const s = snap(d.value, seen, depth + 1);
      if (!s.ok) { seen.delete(v); return { ok: false }; }
      out[k] = s.value;
    }
    seen.delete(v);
    return { ok: true, value: out };
  }
  return { ok: false };
}
// rng는 함수/{next()}라 snapshot 대상이 아니다. descriptor로만 꺼내 getter를 실행하지 않는다.
function extract(input, keys) {
  if (!isPlain(input)) return null;
  if (Object.getOwnPropertySymbols(input).length) return null;
  const names = Object.getOwnPropertyNames(input);
  if (names.some((k) => !keys.includes(k))) return null; // 미등록 키 거부
  const out = {};
  for (const k of keys) {
    const d = Object.getOwnPropertyDescriptor(input, k);
    if (d === undefined) { out[k] = undefined; continue; }
    if (!('value' in d)) return null;
    out[k] = d.value;
  }
  return out;
}
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const UID_RE = /^[A-Za-z0-9][A-Za-z0-9:_-]{2,79}$/;
const KEY_RE = /^aaa8:[A-Za-z0-9:_-]{2,120}$/;

const GEAR_KEYS = ['equipmentUid', 'slot', 'grade', 'enhanceLevel', 'refineLevel', 'awakeningLevel',
  'enhancePity', 'refinePity', 'awakeningPity', 'attemptSeq'];
export function validateGear(input) {
  const s = snap(input);
  if (!s.ok || !isPlain(s.value)) return { ok: false, errors: ['polluted-input'] };
  const g = s.value, e = [];
  if (Object.keys(g).some((k) => !GEAR_KEYS.includes(k))) e.push('unknown-key');
  if (typeof g.equipmentUid !== 'string' || !UID_RE.test(g.equipmentUid)) e.push('equipmentUid');
  if (!SLOT_SET.has(g.slot)) e.push('slot');
  if (!GRADE_SET.has(g.grade)) e.push('grade');
  if (!isInt(g.enhanceLevel, 0, MAX_ENHANCE)) e.push('enhanceLevel');
  if (!isInt(g.refineLevel, 0, MAX_REFINE)) e.push('refineLevel');
  if (!isInt(g.awakeningLevel, 0, MAX_AWAKENING)) e.push('awakeningLevel');
  if (!isInt(g.enhancePity, 0, 10)) e.push('enhancePity');
  if (!isInt(g.refinePity, 0, 4)) e.push('refinePity');
  if (!isInt(g.awakeningPity, 0, 3)) e.push('awakeningPity');
  if (!isInt(g.attemptSeq, 0, CAPS.attemptSeq)) e.push('attemptSeq');
  if (e.length) return { ok: false, errors: e };
  // 상태 정합성: 도달 불가능한 조합(위조 상태) 거부
  if (g.enhanceLevel > 10 && gradeRank(g.grade) < gradeRank(OVERGEAR_MIN_GRADE)) e.push('overgear-grade');
  if (g.refineLevel > 0 && (gradeRank(g.grade) < gradeRank(REFINE_MIN_GRADE) || g.enhanceLevel < REFINE_MIN_ENHANCE)) e.push('refine-prereq');
  if (g.awakeningLevel > 0 && (gradeRank(g.grade) < gradeRank(AWAKEN_MIN_GRADE) || g.enhanceLevel < AWAKEN_MIN_ENHANCE || g.refineLevel < AWAKEN_MIN_REFINE)) e.push('awaken-prereq');
  if (g.enhanceLevel >= MAX_ENHANCE && g.enhancePity !== 0) e.push('pity-at-max');
  if (g.refineLevel >= MAX_REFINE && g.refinePity !== 0) e.push('refine-pity-at-max');
  if (g.awakeningLevel >= MAX_AWAKENING && g.awakeningPity !== 0) e.push('awaken-pity-at-max');
  return { ok: e.length === 0, errors: e, gear: e.length === 0 ? g : undefined };
}

export function validateCatalog() {
  const e = [];
  if (ENHANCE_TABLE.length !== MAX_ENHANCE) e.push('enhance-count');
  ENHANCE_TABLE.forEach((t, i) => {
    if (t.toLevel !== i + 1 || !MAT_SET.has(t.materialId) || !isInt(t.materialQty, 1, CAPS.qty)) e.push('enhance-entry');
    if (t.successRatePct < 1 || t.successRatePct > 100 || t.pityThreshold < 1) e.push('enhance-rate');
    if (i > 0 && (t.successRatePct >= ENHANCE_TABLE[i - 1].successRatePct
      || t.silverCost <= ENHANCE_TABLE[i - 1].silverCost
      || t.statMultiplierPct <= ENHANCE_TABLE[i - 1].statMultiplierPct)) e.push('enhance-monotonic');
  });
  for (const [table, max] of [[REFINE_TABLE, MAX_REFINE], [AWAKEN_TABLE, MAX_AWAKENING]]) {
    if (table.length !== max) e.push('table-count');
    table.forEach((t, i) => {
      if (t.toLevel !== i + 1 || t.failEffect !== 'keep' || !MAT_SET.has(t.materialId)) e.push('table-entry');
      if (i > 0 && (t.successRatePct >= table[i - 1].successRatePct || t.silverCost <= table[i - 1].silverCost)) e.push('table-monotonic');
    });
  }
  for (const slot of SLOTS) {
    const fx = AWAKENING_EFFECTS[slot];
    if (!Array.isArray(fx) || fx.length !== MAX_AWAKENING || new Set(fx).size !== fx.length) e.push('effects');
  }
  if (new Set(MATERIAL_IDS).size !== MATERIAL_IDS.length) e.push('material-duplicate');
  return { ok: e.length === 0, errors: e };
}

export function statMultiplierPct(gearInput) {
  const v = validateGear(gearInput);
  if (!v.ok) return null;
  const g = v.gear;
  const base = g.enhanceLevel === 0 ? 100 : ENHANCE_TABLE[g.enhanceLevel - 1].statMultiplierPct;
  const refine = g.refineLevel === 0 ? 0 : REFINE_TABLE[g.refineLevel - 1].statBonusPct;
  const awaken = g.awakeningLevel === 0 ? 0 : AWAKEN_TABLE[g.awakeningLevel - 1].statBonusPct;
  return base + refine + awaken;
}
export function awakeningEffects(gearInput) {
  const v = validateGear(gearInput);
  if (!v.ok) return null;
  return AWAKENING_EFFECTS[v.gear.slot].slice(0, v.gear.awakeningLevel);
}

// 다음 시도 미리보기(확정 성공 여부·남은 천장). rng 소비 없음.
export function previewAttempt(gearInput, op) {
  const v = validateGear(gearInput);
  if (!v.ok || !['enhance', 'refine', 'awaken'].includes(op)) return null;
  const g = v.gear;
  const spec = opSpec(g, op);
  if (!spec) return { ok: false, reason: 'not-available' };
  const pity = g[spec.pityKey];
  return {
    ok: true, op, fromLevel: g[spec.levelKey], toLevel: spec.step.toLevel,
    baseRatePct: spec.step.successRatePct,
    guaranteed: pity >= spec.step.pityThreshold,
    pity, pityThreshold: spec.step.pityThreshold,
    failsToGuarantee: Math.max(0, spec.step.pityThreshold - pity),
    silverCost: spec.step.silverCost * GRADE_COST_MULT[g.grade],
    materialId: spec.step.materialId,
    materialQty: spec.step.materialQty * GRADE_COST_MULT[g.grade],
  };
}
function opSpec(g, op) {
  if (op === 'enhance') {
    if (g.enhanceLevel >= MAX_ENHANCE) return null;
    if (g.enhanceLevel >= 10 && gradeRank(g.grade) < gradeRank(OVERGEAR_MIN_GRADE)) return null;
    return { step: ENHANCE_TABLE[g.enhanceLevel], levelKey: 'enhanceLevel', pityKey: 'enhancePity' };
  }
  if (op === 'refine') {
    if (g.refineLevel >= MAX_REFINE) return null;
    if (gradeRank(g.grade) < gradeRank(REFINE_MIN_GRADE) || g.enhanceLevel < REFINE_MIN_ENHANCE) return null;
    return { step: REFINE_TABLE[g.refineLevel], levelKey: 'refineLevel', pityKey: 'refinePity' };
  }
  if (op === 'awaken') {
    if (g.awakeningLevel >= MAX_AWAKENING) return null;
    if (gradeRank(g.grade) < gradeRank(AWAKEN_MIN_GRADE) || g.enhanceLevel < AWAKEN_MIN_ENHANCE || g.refineLevel < AWAKEN_MIN_REFINE) return null;
    return { step: AWAKEN_TABLE[g.awakeningLevel], levelKey: 'awakeningLevel', pityKey: 'awakeningPity' };
  }
  return null;
}

function validInventory(inv) {
  const s = snap(inv);
  if (!s.ok || !isPlain(s.value)) return null;
  for (const [k, val] of Object.entries(s.value)) {
    if (!MAT_SET.has(k) || !isInt(val, 0, CAPS.inventoryPerMaterial)) return null;
  }
  return s.value;
}
function validClaimed(claimed) {
  const s = snap(claimed ?? []);
  if (!s.ok || !Array.isArray(s.value)) return null;
  if (s.value.some((x) => typeof x !== 'string' || !KEY_RE.test(x))) return null;
  if (new Set(s.value).size !== s.value.length) return null;
  return s.value;
}
function roll(rng) {
  let v;
  try {
    if (typeof rng === 'function') v = rng();
    else if (rng && typeof rng === 'object' && !Array.isArray(rng)) {
      const d = Object.getOwnPropertyDescriptor(rng, 'next');
      if (!d || !('value' in d) || typeof d.value !== 'function') return null;
      v = d.value.call(rng);
    } else return null;
  } catch { return null; }
  return (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1) ? v : null;
}

const PLAN_KEYS = ['gear', 'inventory', 'silver', 'useProtection', 'claimedSettlementKeys', 'rng'];
function plan(op, input) {
  const f = extract(input, PLAN_KEYS);
  if (!f) return { ok: false, errors: ['polluted-input'], consumeNothing: true };
  const gv = validateGear(f.gear);
  if (!gv.ok) return { ok: false, errors: ['gear', ...gv.errors], consumeNothing: true };
  const g = gv.gear;
  const inv = validInventory(f.inventory);
  if (!inv) return { ok: false, errors: ['inventory'], consumeNothing: true };
  if (!isInt(f.silver, 0, CAPS.silver)) return { ok: false, errors: ['silver'], consumeNothing: true };
  const useProtection = f.useProtection ?? false;
  if (typeof useProtection !== 'boolean') return { ok: false, errors: ['useProtection'], consumeNothing: true };
  const claimed = validClaimed(f.claimedSettlementKeys);
  if (!claimed) return { ok: false, errors: ['claimedSettlementKeys'], consumeNothing: true };
  const spec = opSpec(g, op);
  if (!spec) return { ok: false, errors: ['not-available'], consumeNothing: true };
  if (g.attemptSeq >= CAPS.attemptSeq) return { ok: false, errors: ['attemptSeq-exhausted'], consumeNothing: true };

  // 정산 키는 외부 receiptId가 아니라 장비 UID+작업+시도 순번으로 내부 생성한다.
  // 같은 시도를 새 receiptId로 재전송해도 키가 같아 중복 정산을 막는다.
  const settlementKey = `aaa8:${g.equipmentUid}:${op}:${g.attemptSeq}`;
  if (claimed.includes(settlementKey)) return { ok: false, errors: ['already-settled'], consumeNothing: true, settlementKey };

  const mult = GRADE_COST_MULT[g.grade];
  const silverCost = spec.step.silverCost * mult;
  const materialQty = spec.step.materialQty * mult;
  if (f.silver < silverCost) return { ok: false, errors: ['silver-insufficient'], consumeNothing: true };
  const haveMat = inv[spec.step.materialId] ?? 0;
  if (haveMat < materialQty) {
    return { ok: false, errors: ['materials-insufficient'], consumeNothing: true,
      missing: [{ materialId: spec.step.materialId, need: materialQty, have: haveMat }] };
  }
  const haveScroll = inv.protection_scroll ?? 0;
  if (useProtection && haveScroll < 1) return { ok: false, errors: ['protection-insufficient'], consumeNothing: true };

  const guaranteed = g[spec.pityKey] >= spec.step.pityThreshold;
  let success;
  if (guaranteed) success = true; // 천장 확정: rng를 소비하지 않는다
  else {
    const v = roll(f.rng);
    if (v === null) return { ok: false, errors: ['invalid-rng'], consumeNothing: true };
    success = v * 100 < spec.step.successRatePct;
  }

  const nextGear = { ...g, attemptSeq: g.attemptSeq + 1 };
  const nextInventory = { ...inv, [spec.step.materialId]: haveMat - materialQty };
  let protectionConsumed = false, downgraded = false;
  if (success) {
    nextGear[spec.levelKey] = spec.step.toLevel;
    nextGear[spec.pityKey] = 0;
  } else {
    nextGear[spec.pityKey] = Math.min(spec.step.pityThreshold, g[spec.pityKey] + spec.step.pityGainOnFail);
    const wouldDowngrade = op === 'enhance' && spec.step.downgradeOnFail;
    if (wouldDowngrade && useProtection) {
      protectionConsumed = true;
      nextInventory.protection_scroll = haveScroll - 1;
    } else if (wouldDowngrade) {
      const floor = Math.max(...CHECKPOINTS.filter((c) => c <= g.enhanceLevel), 0);
      nextGear.enhanceLevel = Math.max(floor, g.enhanceLevel - 1);
      downgraded = nextGear.enhanceLevel < g.enhanceLevel;
      // 하락으로 전제조건이 깨지는 상태는 체크포인트(10/15)가 막는다.
    }
    // 하락이 없는 실패에서는 보호서를 소비하지 않는다.
  }
  const check = validateGear(nextGear);
  if (!check.ok) return { ok: false, errors: ['next-state-invalid', ...check.errors], consumeNothing: true };

  return {
    ok: true, op, success, guaranteed, downgraded, protectionConsumed,
    fromLevel: g[spec.levelKey], toLevel: nextGear[spec.levelKey],
    pityBefore: g[spec.pityKey], pityAfter: nextGear[spec.pityKey],
    pityThreshold: spec.step.pityThreshold,
    silverCost, nextSilver: f.silver - silverCost,
    consumed: [
      { materialId: spec.step.materialId, qty: materialQty },
      ...(protectionConsumed ? [{ materialId: 'protection_scroll', qty: 1 }] : []),
    ],
    nextGear, nextInventory,
    statMultiplierPct: statMultiplierPct(nextGear),
    settlementKey,
    atomicSaveWith: ['gear', 'inventory', 'silver', 'claimedSettlementKeys'],
  };
}
export const planEnhance = (input) => plan('enhance', input);
export const planRefine = (input) => plan('refine', input);
export const planAwaken = (input) => plan('awaken', input);
