// act1_economy_balance_v1.js — 순수 로직: Act1 경제 밸런스 (Lv50 곡선 + 단일 유품 5단계)
// 단일 기준 파일이다. 같은 이름의 .mjs 는 이 파일을 재export만 하며
// 별도 표/로직을 갖지 않는다(구 v1.0.0 직업별표 중복 기준 제거).
// #739 닷 HOLD 보완 (v1.2.0):
// - 원장 합 대조: create 는 opening_balance 영수증(시작 골드/재료)을 원장
//   첫 항목으로 남긴다. restore/모든 연산은 골드 = opening + 레벨업보상
//   + earn - spend - 강화비용, 재료 = opening - 강화비용 을 대조하고
//   earn/spend 의 goldAfter 연속성까지 검증한다. 골드/재료 단독 변조는
//   receipt_mismatch 로 거부된다.
// v1.3.0 (닷 8063350493 항목1): 영수증 ownerId/slotId/jobId 결합으로 타 소유자/
//   타 슬롯 재사용 차단, opening 은 정본 0/0 고정이라 opening+gold 동시 변조도
//   거부, 재료 획득은 earnMaterial 원장 영수증으로만.
// - stage1 무료 강화는 오두막 상자 수령영수증(chestReceipt, #741 형식:
//   receiptId/itemId/jobId/eventId/ownerId/slotId) 없이는 금지된다. 영수증은 stage1
//   강화 영수증에 기록되어 restore 시에도 대조된다.
// - 직업별 개별표 폐기 → 단일 5단계표(RELIC_STAGES) 하나로 통일.
//     1단계 Lv1  무료
//     2단계 Lv12 iron 8, leather 4, 150G
//     3단계 Lv24 steel 10, blue_gemstone 3, 600G
//     4단계 Lv36 holy_ore 8, officer_token 2, 2000G
//     5단계 Lv45 eternal_ember 1, relic_shard 3, 5000G
// - 레벨 게이트: 현재 레벨 < 단계 요구 레벨이면 level_gate 로 거부(비용 차감 없음).
// - 소유권: 상태는 ownerId 를 가지며, 모든 변경 요청의 ownerId 가 일치해야 한다
//   (불일치 시 owner_mismatch). 유품 소유자는 상태의 ownerId 와 동일하다.
// - 거래영수증 중복방지: 모든 변경 연산은 txId 를 요구하고 성공 시 영수증을
//   state.receipts 원장에 append 한다. 이미 적용된 txId 재사용은 duplicate_tx_id
//   로 거부(상태 무변경). 실패한 연산은 영수증을 남기지 않으므로 그 txId 는
//   재시도에 쓸 수 있다.
// - 87242 vs 87197: LEVEL_CURVE 의 goldReward(Lv1..50) 표 합계는 87242 이지만,
//   Lv1 보상 45G 는 시작 레벨이라 레벨업 보상으로 지급되지 않는다. 따라서
//   Lv1→50 grantExp 로 실제 지급되는 총액은 Lv2..50 합계 87197 (=87242-45)이다.
//   두 값을 TOTAL_GOLD_REWARD_TABLE_SUM / TOTAL_LEVEL_UP_GOLD_GRANTED 로 분리한다.
// - create/restore 구분: createEconomyState 는 신규 생성 전용(Lv1·exp0·단계0·
//   영수증 없음, 복원 전용 필드 입력 거부), restoreEconomyState 는 저장본 복원
//   전용(전체 필드 검증 + 레벨/단계/영수증 원장 정합성 검증). 서로 대체 불가.
// - 유품 판매/분해 불가, 단계 건너뛰기·중복 단계 거부, 실패율 0%.
// - 음수/NaN/Infinity/소수/문자열 등 비정상 수치 전부 거부(fail-closed).
// - 입력 변형 0, 반환값 동결, 무작위/시간/DOM/IO 미사용, throw 없음:
//   { ok:true, ... } | { ok:false, reason, state? }

export const MODULE_ID = 'act1_economy_balance_v1';
export const VERSION = '1.3.0';
export const MAX_LEVEL = 50;
export const MAX_RELIC_STAGE = 5;
// opening 정본: 시작 골드/재료는 0 고정. 임의 opening 을 허용하면
// gold 와 opening 영수증을 함께 바꾼 변조를 구분할 수 없다(닷 반례).
export const OPENING_GOLD = 0;

const DANGEROUS = new Set(['__proto__', 'constructor', 'prototype']);
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
// #740 killId / #741 eventId 와 공통 eventKey 규격: 영숫자 시작,
// 영숫자·_·:·- 허용, 최대 80자 (예: 'battle:1').
export const EVENT_KEY_MAX_LENGTH = 80;
const EVENT_KEY_RE = /^[A-Za-z0-9][A-Za-z0-9_:\-]{0,79}$/;
export function isValidEventKey(value) {
  return typeof value === 'string' && EVENT_KEY_RE.test(value) && !DANGEROUS.has(value);
}
const JOB_ID_RE = /^[a-z][a-z0-9_]{1,31}$/;
const OPENING_TX_ID = 'opening_balance';
const MAX_SAFE_AMOUNT = 1_000_000_000;
const MAX_RECEIPTS = 10000;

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
function isValidAmount(v) {
  return isSafeInt(v, 0, MAX_SAFE_AMOUNT);
}
function isValidId(v) {
  return typeof v === 'string' && ID_RE.test(v) && !DANGEROUS.has(v);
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
// 표 합계(Lv1..50) = 87242. Lv1 보상 45G 포함이라 실제 지급 총액이 아니다.
export const TOTAL_GOLD_REWARD_TABLE_SUM = LEVEL_CURVE.reduce((sum, r) => sum + r.goldReward, 0);
// 실제 레벨업 지급 총액(Lv2..50) = 87197. Lv1→50 grantExp 총 goldReward 와 같다.
export const TOTAL_LEVEL_UP_GOLD_GRANTED = TOTAL_GOLD_REWARD_TABLE_SUM - goldRewardRaw(1);
// 구 이름 호환 별칭 = 표 합계(87242). 지급 총액으로 오독 금지, 위 두 상수 사용 권장.
export const TOTAL_GOLD_REWARD_TO_MAX = TOTAL_GOLD_REWARD_TABLE_SUM;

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
  return deepFreeze({
    ok: true,
    level,
    totalExp: capped,
    expIntoLevel: capped - LEVEL_CURVE[level - 1].cumulativeExp,
    expToNext: expToNextRaw(level),
    capped: totalExp > TOTAL_EXP_TO_MAX,
  });
}

// ── 단일 유품 5단계표 ────────────────────────────────────────────────────────
export const MATERIAL_IDS = deepFreeze([
  'iron', 'leather', 'steel', 'blue_gemstone',
  'holy_ore', 'officer_token', 'eternal_ember', 'relic_shard',
]);

export const RELIC_STAGES = deepFreeze([
  { stage: 1, requiredLevel: 1, gold: 0, materials: {}, failRate: 0, successRate: 1 },
  { stage: 2, requiredLevel: 12, gold: 150, materials: { iron: 8, leather: 4 }, failRate: 0, successRate: 1 },
  { stage: 3, requiredLevel: 24, gold: 600, materials: { steel: 10, blue_gemstone: 3 }, failRate: 0, successRate: 1 },
  { stage: 4, requiredLevel: 36, gold: 2000, materials: { holy_ore: 8, officer_token: 2 }, failRate: 0, successRate: 1 },
  { stage: 5, requiredLevel: 45, gold: 5000, materials: { eternal_ember: 1, relic_shard: 3 }, failRate: 0, successRate: 1 },
]);
export const RELIC_TOTAL_GOLD = RELIC_STAGES.reduce((sum, s) => sum + s.gold, 0); // 7750

export const BLOCK_META = deepFreeze({
  id: MODULE_ID,
  version: VERSION,
  name: 'Act1 경제 밸런스',
  deterministic: true,
  maxLevel: MAX_LEVEL,
  totalExpToMax: TOTAL_EXP_TO_MAX,
  totalGoldRewardTableSum: TOTAL_GOLD_REWARD_TABLE_SUM, // 87242 (Lv1..50 표 합계)
  totalLevelUpGoldGranted: TOTAL_LEVEL_UP_GOLD_GRANTED, // 87197 (Lv2..50 실제 지급)
  relicTable: 'single_5_stage',
  relicMaxStage: MAX_RELIC_STAGE,
  relicTotalGold: RELIC_TOTAL_GOLD,
  relicFailRate: 0,
  relicSellable: false,
  relicDismantlable: false,
  ownership: 'ownerId_required_on_every_mutation',
  receipts: 'txId_unique_append_only_ledger',
  openingReceipt: 'opening_balance_first_gold_materials_reconciled',
  stage1ChestReceiptRequired: true,
  openingGold: OPENING_GOLD,
  binding: 'ownerId+slotId+jobId_on_state_receipts_and_chest_receipt',
  eventKey: 'alnum_start_[A-Za-z0-9_:-]_max80',
});

export function getRelicStageCost(targetStage) {
  if (!isSafeInt(targetStage, 1, MAX_RELIC_STAGE)) return fail('invalid_stage');
  const s = RELIC_STAGES[targetStage - 1];
  return deepFreeze({
    ok: true,
    targetStage,
    requiredLevel: s.requiredLevel,
    gold: s.gold,
    materials: { ...s.materials },
    failRate: 0,
    successRate: 1,
    sellable: false,
    dismantlable: false,
  });
}

// ── 상태 검증 (restore 와 모든 연산의 공통 게이트) ──────────────────────────
// state = { ownerId, gold, totalExp, level, materials:{id:qty},
//           relicStage:0..5, receipts:[receipt] }
const STATE_KEYS = new Set(['ownerId', 'slotId', 'jobId', 'gold', 'totalExp', 'level', 'materials', 'relicStage', 'receipts']);
const RECEIPT_TYPES = new Set(['opening_balance', 'grant_exp', 'earn_gold', 'spend_gold', 'earn_material', 'relic_upgrade']);
const RECEIPT_KEYS = {
  opening_balance: new Set(['txId', 'type', 'ownerId', 'slotId', 'jobId', 'gold', 'materials']),
  grant_exp: new Set(['txId', 'type', 'ownerId', 'slotId', 'amount', 'appliedExp', 'fromLevel', 'toLevel', 'goldReward']),
  earn_gold: new Set(['txId', 'type', 'ownerId', 'slotId', 'amount', 'goldAfter']),
  spend_gold: new Set(['txId', 'type', 'ownerId', 'slotId', 'amount', 'goldAfter']),
  earn_material: new Set(['txId', 'type', 'ownerId', 'slotId', 'materialId', 'amount', 'quantityAfter']),
  relic_upgrade: new Set(['txId', 'type', 'ownerId', 'slotId', 'fromStage', 'toStage', 'goldCost', 'materialsCost', 'chestReceipt']),
};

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

// #741 heirloomReceipt 와 같은 형식. descriptor snapshot이라 getter는
// 호출되지 않고 accessor는 거부된다. 유효하면 복사본, 아니면 null.
function validateChestReceipt(input, binding) {
  const snap = snapshotPlainObject(input, new Set(['receiptId', 'itemId', 'jobId', 'eventId', 'ownerId', 'slotId']));
  if (!snap.ok) return null;
  const r = snap.value;
  if (Object.keys(r).length !== 6) return null;
  // 타 소유자/타 슬롯/타 직업 영수증 재사용 차단 (닷 반례: mage 영수증을
  // owner a,b 양쪽 stage1 에 재사용 성공하던 문제).
  if (!binding || r.ownerId !== binding.ownerId || r.slotId !== binding.slotId
    || r.jobId !== binding.jobId) return null;
  if (!isValidEventKey(r.eventId)) return null;
  if (typeof r.jobId !== 'string' || !JOB_ID_RE.test(r.jobId)) return null;
  if (r.itemId !== `heirloom_${r.jobId}`) return null;
  if (r.receiptId !== `heirloom_receipt_${r.eventId}`) return null;
  return { receiptId: r.receiptId, itemId: r.itemId, jobId: r.jobId, eventId: r.eventId, ownerId: r.ownerId, slotId: r.slotId };
}

function validateReceipt(input, binding) {
  const head = snapshotPlainObject(input, null);
  if (!head.ok) return head;
  const type = head.value.type;
  if (!RECEIPT_TYPES.has(type)) return { ok: false, reason: 'invalid_receipt_type' };
  const snap = snapshotPlainObject(input, RECEIPT_KEYS[type]);
  if (!snap.ok) return snap;
  const r = snap.value;
  for (const key of RECEIPT_KEYS[type]) {
    if (!(key in r)) return { ok: false, reason: 'invalid_receipt' };
  }
  if (!isValidId(r.txId)) return { ok: false, reason: 'invalid_tx_id' };
  if (r.ownerId !== binding.ownerId) return { ok: false, reason: 'owner_mismatch' };
  if (r.slotId !== binding.slotId) return { ok: false, reason: 'slot_mismatch' };
  if (type === 'opening_balance') {
    if (r.txId !== OPENING_TX_ID || r.jobId !== binding.jobId) {
      return { ok: false, reason: 'invalid_receipt' };
    }
    // opening 정본 대조: gold/materials 를 함께 바꾼 변조도 거부.
    if (r.gold !== OPENING_GOLD) return { ok: false, reason: 'receipt_mismatch' };
    const mats = validateMaterials(r.materials);
    if (!mats.ok || MATERIAL_IDS.some((id) => mats.value[id] !== 0)) {
      return { ok: false, reason: 'receipt_mismatch' };
    }
    r.materials = mats.value;
  } else if (type === 'grant_exp') {
    if (!isValidAmount(r.amount) || !isValidAmount(r.appliedExp) || r.appliedExp > r.amount
      || !checkLevel(r.fromLevel) || !checkLevel(r.toLevel) || r.toLevel < r.fromLevel
      || !isValidAmount(r.goldReward)) return { ok: false, reason: 'invalid_receipt' };
    let expectedReward = 0;
    for (let lv = r.fromLevel + 1; lv <= r.toLevel; lv += 1) expectedReward += goldRewardRaw(lv);
    if (r.goldReward !== expectedReward) return { ok: false, reason: 'receipt_mismatch' };
  } else if (type === 'earn_gold' || type === 'spend_gold') {
    if (!isValidAmount(r.amount) || !isValidAmount(r.goldAfter)) {
      return { ok: false, reason: 'invalid_receipt' };
    }
  } else if (type === 'earn_material') {
    if (!MATERIAL_IDS.includes(r.materialId) || !isValidAmount(r.amount)
      || !isValidAmount(r.quantityAfter)) return { ok: false, reason: 'invalid_receipt' };
  } else { // relic_upgrade: 표와 정확히 일치해야 한다
    if (!isSafeInt(r.fromStage, 0, MAX_RELIC_STAGE - 1) || r.toStage !== r.fromStage + 1) {
      return { ok: false, reason: 'invalid_receipt' };
    }
    const cost = RELIC_STAGES[r.toStage - 1];
    if (r.goldCost !== cost.gold) return { ok: false, reason: 'receipt_mismatch' };
    const mats = snapshotPlainObject(r.materialsCost, new Set(Object.keys(cost.materials)));
    if (!mats.ok) return { ok: false, reason: 'receipt_mismatch' };
    for (const [id, qty] of Object.entries(cost.materials)) {
      if (mats.value[id] !== qty) return { ok: false, reason: 'receipt_mismatch' };
    }
    if (Object.keys(mats.value).length !== Object.keys(cost.materials).length) {
      return { ok: false, reason: 'receipt_mismatch' };
    }
    r.materialsCost = { ...cost.materials };
    // stage1 무료 강화는 상자 수령영수증이 기록돼 있어야 한다.
    // stage2+ 영수증에는 상자 영수증을 다시 싣지 않는다(null 고정).
    if (r.toStage === 1) {
      const chest = validateChestReceipt(r.chestReceipt, binding);
      if (!chest) return { ok: false, reason: 'chest_receipt_required' };
      r.chestReceipt = chest;
    } else if (r.chestReceipt !== null) {
      return { ok: false, reason: 'receipt_mismatch' };
    }
  }
  return { ok: true, value: r };
}

function validateState(input) {
  const snap = snapshotPlainObject(input, STATE_KEYS);
  if (!snap.ok) return snap;
  const s = snap.value;
  for (const key of STATE_KEYS) {
    if (!(key in s)) return { ok: false, reason: 'missing_field' };
  }
  if (!isValidId(s.ownerId)) return { ok: false, reason: 'invalid_owner_id' };
  if (!isValidId(s.slotId)) return { ok: false, reason: 'invalid_slot_id' };
  if (typeof s.jobId !== 'string' || !JOB_ID_RE.test(s.jobId)) {
    return { ok: false, reason: 'invalid_job_id' };
  }
  const binding = { ownerId: s.ownerId, slotId: s.slotId, jobId: s.jobId };
  if (!isValidAmount(s.gold)) return { ok: false, reason: 'invalid_amount' };
  if (!isValidAmount(s.totalExp) || s.totalExp > TOTAL_EXP_TO_MAX) {
    return { ok: false, reason: 'invalid_amount' };
  }
  if (s.level !== levelForTotalExp(s.totalExp).level) return { ok: false, reason: 'level_mismatch' };
  const mats = validateMaterials(s.materials);
  if (!mats.ok) return mats;
  if (!isSafeInt(s.relicStage, 0, MAX_RELIC_STAGE)) return { ok: false, reason: 'invalid_stage' };
  // 단계는 그 단계의 레벨 게이트를 통과한 뒤에만 존재할 수 있다.
  if (s.relicStage > 0 && s.level < RELIC_STAGES[s.relicStage - 1].requiredLevel) {
    return { ok: false, reason: 'level_gate' };
  }
  const receiptsSnap = snapshotArray(s.receipts, MAX_RECEIPTS);
  if (!receiptsSnap.ok) return receiptsSnap;
  const receipts = [];
  const seenTx = new Set();
  let appliedExpSum = 0;
  let upgradeCount = 0;
  let openingCount = 0;
  // 영수증 합 대조용 running balance. opening 이 첫 항목이어야 하며,
  // 이후 모든 골드/재료 변동은 영수증으로만 설명돼야 한다.
  let runningGold = null;
  const runningMaterials = {};
  for (const id of MATERIAL_IDS) runningMaterials[id] = 0;
  for (const raw of receiptsSnap.value) {
    const v = validateReceipt(raw, binding);
    if (!v.ok) return v;
    if (seenTx.has(v.value.txId)) return { ok: false, reason: 'duplicate_tx_id' };
    seenTx.add(v.value.txId);
    const r = v.value;
    if (r.type === 'opening_balance') {
      openingCount += 1;
      if (receipts.length !== 0 || openingCount !== 1) {
        return { ok: false, reason: 'receipt_mismatch' };
      }
      runningGold = r.gold;
      for (const id of MATERIAL_IDS) runningMaterials[id] = r.materials[id];
    } else {
      if (runningGold === null) return { ok: false, reason: 'receipt_mismatch' };
      if (r.type === 'grant_exp') {
        appliedExpSum += r.appliedExp;
        runningGold += r.goldReward;
      } else if (r.type === 'earn_gold') {
        runningGold += r.amount;
        if (r.goldAfter !== runningGold) return { ok: false, reason: 'receipt_mismatch' };
      } else if (r.type === 'spend_gold') {
        runningGold -= r.amount;
        if (runningGold < 0 || r.goldAfter !== runningGold) {
          return { ok: false, reason: 'receipt_mismatch' };
        }
      } else if (r.type === 'earn_material') {
        runningMaterials[r.materialId] += r.amount;
        if (!isValidAmount(runningMaterials[r.materialId])
          || r.quantityAfter !== runningMaterials[r.materialId]) {
          return { ok: false, reason: 'receipt_mismatch' };
        }
      } else if (r.type === 'relic_upgrade') {
        upgradeCount += 1;
        // 강화 영수증은 1단계부터 순서대로 쌓여야 한다.
        if (r.toStage !== upgradeCount) return { ok: false, reason: 'receipt_mismatch' };
        runningGold -= r.goldCost;
        if (runningGold < 0) return { ok: false, reason: 'receipt_mismatch' };
        for (const [id, qty] of Object.entries(r.materialsCost)) {
          runningMaterials[id] -= qty;
          if (runningMaterials[id] < 0) return { ok: false, reason: 'receipt_mismatch' };
        }
      }
      if (!isValidAmount(runningGold)) return { ok: false, reason: 'receipt_mismatch' };
    }
    receipts.push(r);
  }
  // 원장 정합성: opening 필수, 적용 경험치 합 = totalExp,
  // 강화 영수증 수 = 현재 단계, 골드/재료 = 영수증 합 대조 결과.
  if (openingCount !== 1 || runningGold !== s.gold) {
    return { ok: false, reason: 'receipt_mismatch' };
  }
  for (const id of MATERIAL_IDS) {
    if (runningMaterials[id] !== mats.value[id]) {
      return { ok: false, reason: 'receipt_mismatch' };
    }
  }
  if (appliedExpSum !== s.totalExp) return { ok: false, reason: 'receipt_mismatch' };
  if (upgradeCount !== s.relicStage) return { ok: false, reason: 'receipt_mismatch' };

  return {
    ok: true,
    value: {
      ownerId: s.ownerId, slotId: s.slotId, jobId: s.jobId,
      gold: s.gold,
      totalExp: s.totalExp,
      level: s.level,
      materials: mats.value,
      relicStage: s.relicStage,
      receipts,
    },
  };
}

function cloneState(state) {
  return deepFreeze(JSON.parse(JSON.stringify(state)));
}

// ── create / restore ─────────────────────────────────────────────────────────
// 신규 생성 전용. totalExp/level/relicStage/receipts 를 넘기면 unknown_key 거부
// (그건 복원이므로 restoreEconomyState 사용). 시작 gold/materials 는 호출자
// 지급분이며 opening_balance 영수증으로 원장에 기록돼 이후 합 대조 기준이 된다.
export function createEconomyState(options) {
  // gold/materials 주입 금지(unknown_key): opening 은 정본 0/0 이며 이후
  // 획득은 earnGold/earnMaterial 원장 영수증으로만 기록된다.
  const snap = snapshotPlainObject(options, new Set(['ownerId', 'slotId', 'jobId']));
  if (!snap.ok) return fail(snap.reason, null);
  const o = snap.value;
  if (!isValidId(o.ownerId)) return fail('invalid_owner_id', null);
  if (!isValidId(o.slotId)) return fail('invalid_slot_id', null);
  if (typeof o.jobId !== 'string' || !JOB_ID_RE.test(o.jobId)) return fail('invalid_job_id', null);
  const mats = validateMaterials({});
  const state = cloneState({
    ownerId: o.ownerId, slotId: o.slotId, jobId: o.jobId,
    gold: OPENING_GOLD, totalExp: 0, level: 1,
    materials: mats.value, relicStage: 0,
    receipts: [{
      txId: OPENING_TX_ID, type: 'opening_balance', ownerId: o.ownerId,
      slotId: o.slotId, jobId: o.jobId,
      gold: OPENING_GOLD, materials: { ...mats.value },
    }],
  });
  return deepFreeze({ ok: true, created: true, restored: false, state });
}

// 저장본 복원 전용. 전체 필드 + 원장 정합성을 검증하고 깊은 복사본을 돌려준다.
// 신규 캐릭터를 이 경로로 만들 수 없다(영수증 없는 고레벨/고단계는 정합성 거부).
export function restoreEconomyState(saved) {
  const v = validateState(saved);
  if (!v.ok) return fail(v.reason, null);
  return deepFreeze({ ok: true, created: false, restored: true, state: cloneState(v.value) });
}

// ── 변경 연산 공통: 소유권 + txId 중복 검사 ─────────────────────────────────
function beginMutation(state, request, requestKeys) {
  const v = validateState(state);
  if (!v.ok) return { ok: false, result: fail(v.reason, null) };
  const before = cloneState(v.value);
  const snap = snapshotPlainObject(request, requestKeys);
  if (!snap.ok) return { ok: false, result: fail(snap.reason, before) };
  const req = snap.value;
  if (!isValidId(req.ownerId)) return { ok: false, result: fail('invalid_owner_id', before) };
  if (req.ownerId !== v.value.ownerId) return { ok: false, result: fail('owner_mismatch', before) };
  if (!isValidId(req.slotId)) return { ok: false, result: fail('invalid_slot_id', before) };
  if (req.slotId !== v.value.slotId) return { ok: false, result: fail('slot_mismatch', before) };
  if (!isValidId(req.txId)) return { ok: false, result: fail('invalid_tx_id', before) };
  if (v.value.receipts.some((r) => r.txId === req.txId)) {
    return { ok: false, result: fail('duplicate_tx_id', before) };
  }
  return { ok: true, state: v.value, before, req };
}
function commit(state, receipt) {
  const next = cloneState({ ...state, receipts: [...state.receipts, receipt] });
  return deepFreeze({ ok: true, state: next, receipt: next.receipts[next.receipts.length - 1] });
}

export function grantExp(state, request) {
  const b = beginMutation(state, request, new Set(['ownerId', 'slotId', 'txId', 'amount']));
  if (!b.ok) return b.result;
  const { amount } = b.req;
  if (!isValidAmount(amount)) return fail('invalid_amount', b.before);
  const rawTotal = b.state.totalExp + amount;
  if (!Number.isSafeInteger(rawTotal)) return fail('invalid_amount', b.before);
  const cappedTotal = Math.min(rawTotal, TOTAL_EXP_TO_MAX);
  const newLevel = levelForTotalExp(cappedTotal).level;
  let goldReward = 0;
  for (let lv = b.state.level + 1; lv <= newLevel; lv += 1) goldReward += goldRewardRaw(lv);
  const newGold = b.state.gold + goldReward;
  if (!isValidAmount(newGold)) return fail('invalid_amount', b.before);
  const receipt = {
    txId: b.req.txId, type: 'grant_exp', ownerId: b.state.ownerId, slotId: b.state.slotId,
    amount, appliedExp: cappedTotal - b.state.totalExp,
    fromLevel: b.state.level, toLevel: newLevel, goldReward,
  };
  const out = commit({ ...b.state, totalExp: cappedTotal, level: newLevel, gold: newGold }, receipt);
  return deepFreeze({ ...out, capped: rawTotal > TOTAL_EXP_TO_MAX });
}

export function earnGold(state, request) {
  const b = beginMutation(state, request, new Set(['ownerId', 'slotId', 'txId', 'amount']));
  if (!b.ok) return b.result;
  if (!isValidAmount(b.req.amount)) return fail('invalid_amount', b.before);
  const newGold = b.state.gold + b.req.amount;
  if (!isValidAmount(newGold)) return fail('invalid_amount', b.before);
  return commit({ ...b.state, gold: newGold }, {
    txId: b.req.txId, type: 'earn_gold', ownerId: b.state.ownerId, slotId: b.state.slotId,
    amount: b.req.amount, goldAfter: newGold,
  });
}

export function spendGold(state, request) {
  const b = beginMutation(state, request, new Set(['ownerId', 'slotId', 'txId', 'amount']));
  if (!b.ok) return b.result;
  if (!isValidAmount(b.req.amount)) return fail('invalid_amount', b.before);
  if (b.req.amount > b.state.gold) return fail('insufficient_gold', b.before);
  const newGold = b.state.gold - b.req.amount;
  return commit({ ...b.state, gold: newGold }, {
    txId: b.req.txId, type: 'spend_gold', ownerId: b.state.ownerId, slotId: b.state.slotId,
    amount: b.req.amount, goldAfter: newGold,
  });
}

// 재료 획득: opening 재료 주입 대체 경로. 원장 영수증으로만 재료가 늘어난다.
export function earnMaterial(state, request) {
  const b = beginMutation(state, request, new Set(['ownerId', 'slotId', 'txId', 'materialId', 'amount']));
  if (!b.ok) return b.result;
  if (!MATERIAL_IDS.includes(b.req.materialId)) return fail('invalid_material', b.before);
  if (!isValidAmount(b.req.amount)) return fail('invalid_amount', b.before);
  const quantityAfter = b.state.materials[b.req.materialId] + b.req.amount;
  if (!isValidAmount(quantityAfter)) return fail('invalid_amount', b.before);
  return commit({ ...b.state, materials: { ...b.state.materials, [b.req.materialId]: quantityAfter } }, {
    txId: b.req.txId, type: 'earn_material', ownerId: b.state.ownerId, slotId: b.state.slotId,
    materialId: b.req.materialId, amount: b.req.amount, quantityAfter,
  });
}

// 유품 강화: 소유자만, 현재+1 단계만, 레벨 게이트, 비용 정확 차감, 실패율 0%.
export function upgradeRelic(state, request) {
  const b = beginMutation(state, request, new Set(['ownerId', 'slotId', 'txId', 'targetStage', 'chestReceipt']));
  if (!b.ok) return b.result;
  const { targetStage } = b.req;
  if (!isSafeInt(targetStage, 1, MAX_RELIC_STAGE)) return fail('invalid_stage', b.before);
  const currentStage = b.state.relicStage;
  if (targetStage <= currentStage) return fail('duplicate_stage', b.before);
  if (targetStage > currentStage + 1) return fail('stage_skip', b.before);
  // stage1 무료 강화: 상자 수령영수증 없이는 금지. stage2+ 에 영수증을
  // 다시 넘기면 stage1에 기록된 것과 정확히 같아야 한다.
  let chestReceipt = null;
  if (targetStage === 1) {
    if (b.req.chestReceipt === undefined || b.req.chestReceipt === null) {
      return fail('chest_receipt_required', b.before);
    }
    chestReceipt = validateChestReceipt(b.req.chestReceipt, b.state);
    if (!chestReceipt) return fail('invalid_chest_receipt', b.before);
  } else if (b.req.chestReceipt !== undefined && b.req.chestReceipt !== null) {
    const provided = validateChestReceipt(b.req.chestReceipt, b.state);
    const recorded = b.state.receipts.find(
      (r) => r.type === 'relic_upgrade' && r.toStage === 1)?.chestReceipt;
    if (!provided || JSON.stringify(provided) !== JSON.stringify(recorded)) {
      return fail('chest_receipt_mismatch', b.before);
    }
  }
  const cost = RELIC_STAGES[targetStage - 1];
  if (b.state.level < cost.requiredLevel) return fail('level_gate', b.before);
  if (b.state.gold < cost.gold) return fail('insufficient_gold', b.before);
  for (const [materialId, qty] of Object.entries(cost.materials)) {
    if (b.state.materials[materialId] < qty) return fail('insufficient_material', b.before);
  }
  const materials = { ...b.state.materials };
  for (const [materialId, qty] of Object.entries(cost.materials)) materials[materialId] -= qty;
  return commit({
    ...b.state, gold: b.state.gold - cost.gold, materials, relicStage: targetStage,
  }, {
    txId: b.req.txId, type: 'relic_upgrade', ownerId: b.state.ownerId, slotId: b.state.slotId,
    fromStage: currentStage, toStage: targetStage,
    goldCost: cost.gold, materialsCost: { ...cost.materials },
    chestReceipt,
  });
}

// 판매/분해 불가: 소유권 확인 후에도 항상 거부, 상태 무변경, 영수증 미발행.
function rejectRelicDisposal(state, request, reason) {
  const v = validateState(state);
  if (!v.ok) return fail(v.reason, null);
  const before = cloneState(v.value);
  const snap = snapshotPlainObject(request, new Set(['ownerId', 'slotId']));
  if (!snap.ok) return fail(snap.reason, before);
  if (!isValidId(snap.value.ownerId)) return fail('invalid_owner_id', before);
  if (snap.value.ownerId !== v.value.ownerId) return fail('owner_mismatch', before);
  if (!isValidId(snap.value.slotId)) return fail('invalid_slot_id', before);
  if (snap.value.slotId !== v.value.slotId) return fail('slot_mismatch', before);
  return fail(reason, before);
}
export function sellRelic(state, request) {
  return rejectRelicDisposal(state, request, 'relic_not_sellable');
}
export function dismantleRelic(state, request) {
  return rejectRelicDisposal(state, request, 'relic_not_dismantlable');
}
export function canSellRelic() {
  return deepFreeze({ ok: true, sellable: false, dismantlable: false });
}
