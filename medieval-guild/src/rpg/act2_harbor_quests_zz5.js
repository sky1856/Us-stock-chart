// ZZ5 — 2막 항구 요새 장편 퀘스트 체인 (8단계) 데이터 + 정본 보스 처치/영수증 계약
// 순수 ES module: DOM 없음, Math.random 없음, 입력→반환만. 숫자는 테스트 가설.
// 계약 핵심:
//  - 진입은 본편 정본 기록 boss_defeat:blood_lord 를 읽기만 한다(생성하지 않음).
//  - 최종 보스 fallen_archbishop 의 정본 처치 기록 boss_defeat:fallen_archbishop 은
//    본편 전투 시스템만 만든다. 이 모듈은 그 기록이 입력에 있을 때만 최종 보상을
//    계획하고, 기록 자체를 절대 생성(mint)하지 않는다.
//  - 보상 영수증 act2_harbor:<stageId> 는 1회만 지급한다. 공통 장부에 섞인 다른
//    유형 영수증(act3_snow:* 등)은 위조로 오판하지 않고 무시한다.
//  - 오염 입력(getter/sparse/프로토타입 키/거대 수치)은 descriptor 스냅샷으로
//    fail-closed 처리하며 getter 를 실행하지 않는다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-tested',
  integration: 'not-verified',
  device: 'not-verified',
});

export const ENTRY_RECORD = 'boss_defeat:blood_lord';
export const BOSS_ID = 'fallen_archbishop';
export const BOSS_DEFEAT_RECORD = 'boss_defeat:fallen_archbishop';
export const ENTRY_LEVEL = 18;
export const RECEIPT_PREFIX = 'act2_harbor:';

export const ZONE_ORDER = Object.freeze([
  'harbor_gate',
  'salt_market',
  'tide_docks',
  'smuggler_canal',
  'lighthouse_reef',
  'fortress_wall',
  'fortress_chapel',
  'archbishop_chapel',
]);

export const OBJECTIVE_TARGETS = Object.freeze({
  talk: Object.freeze(['harbor_captain_mira', 'salt_merchant_odo', 'lighthouse_keeper_sena', 'fortress_priest_elian', 'dock_foreman_rurik']),
  collect: Object.freeze(['salt_cargo_manifest', 'smuggler_ledger', 'lighthouse_oil', 'fortress_key_shard', 'tide_seal_fragment']),
  deliver: Object.freeze(['harbor_captain_mira', 'salt_merchant_odo', 'lighthouse_keeper_sena', 'fortress_priest_elian']),
  defeat: Object.freeze(['dock_rat_swarm', 'canal_smuggler', 'reef_drowned', 'fortress_cultist', 'fallen_archbishop']),
  reach: ZONE_ORDER,
});
export const OBJECTIVE_TYPES = Object.freeze(Object.keys(OBJECTIVE_TARGETS));

const stage = (id, order, titleKo, zoneId, recommendedLevel, type, targetId, quantity, silver, xp) =>
  Object.freeze({
    id,
    order,
    titleKo,
    zoneId,
    recommendedLevel,
    objective: Object.freeze({ type, targetId, quantity }),
    reward: Object.freeze({ silver, xp }),
    receiptId: RECEIPT_PREFIX + id,
  });

export const ACT2_HARBOR_QUESTS_ZZ5 = Object.freeze([
  stage('s1_harbor_gate_mist', 1, '항구 문턱의 소금 안개', 'harbor_gate', 18, 'talk', 'harbor_captain_mira', 1, 120, 300),
  stage('s2_salt_market_ledger', 2, '소금 시장의 사라진 장부', 'salt_market', 19, 'collect', 'salt_cargo_manifest', 3, 150, 380),
  stage('s3_tide_docks_smugglers', 3, '조수 부두의 밀수선', 'tide_docks', 20, 'defeat', 'canal_smuggler', 6, 190, 470),
  stage('s4_smuggler_canal_ledger', 4, '운하 아래 검은 물', 'smuggler_canal', 21, 'collect', 'smuggler_ledger', 1, 230, 560),
  stage('s5_lighthouse_reef_light', 5, '등대 암초의 꺼진 불빛', 'lighthouse_reef', 22, 'deliver', 'lighthouse_keeper_sena', 1, 280, 660),
  stage('s6_fortress_wall_seal', 6, '요새 성벽의 봉인 조각', 'fortress_wall', 23, 'collect', 'fortress_key_shard', 3, 340, 780),
  stage('s7_flooded_chapel_bell', 7, '침수 예배당의 종소리', 'fortress_chapel', 24, 'defeat', 'fortress_cultist', 8, 430, 950),
  stage('s8_fallen_archbishop_finale', 8, '타락한 대주교', 'archbishop_chapel', 25, 'defeat', 'fallen_archbishop', 1, 600, 1500),
]);

// ---------- descriptor 스냅샷 (getter 미실행, fail-closed) ----------
class BadInput extends Error {}

function snapshot(value, depth = 0) {
  if (depth > 8) throw new BadInput('too_deep');
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new BadInput('non_finite');
    return value;
  }
  if (Array.isArray(value)) {
    const keys = Reflect.ownKeys(value);
    const lenDesc = Object.getOwnPropertyDescriptor(value, 'length');
    if (!lenDesc || !('value' in lenDesc)) throw new BadInput('accessor');
    const len = lenDesc.value;
    if (!Number.isSafeInteger(len) || len < 0 || len > 1000) throw new BadInput('bad_length');
    if (keys.length !== len + 1) throw new BadInput('sparse_or_extra');
    const out = [];
    for (let i = 0; i < len; i++) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d || !('value' in d) || !d.enumerable) throw new BadInput('accessor_or_hole');
      out.push(snapshot(d.value, depth + 1));
    }
    return out;
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) throw new BadInput('bad_prototype');
    const out = {};
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== 'string') throw new BadInput('symbol_key');
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d) || !d.enumerable) throw new BadInput('accessor');
      out[key] = snapshot(d.value, depth + 1);
    }
    return out;
  }
  throw new BadInput('bad_type');
}

function snapInput(input, allowedKeys) {
  const s = snapshot(input);
  if (s === null || typeof s !== 'object' || Array.isArray(s)) throw new BadInput('not_object');
  for (const k of Object.keys(s)) if (!allowedKeys.includes(k)) throw new BadInput('unknown_key:' + k);
  return s;
}

const isIntIn = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const isKoTitle = (v) => typeof v === 'string' && v.length >= 2 && v.length <= 30 && /^[가-힣 ]+$/.test(v);

function checkStringArray(v, maxLen, maxItemLen) {
  if (!Array.isArray(v) || v.length > maxLen) return false;
  const seen = new Set();
  for (const item of v) {
    if (typeof item !== 'string' || item.length === 0 || item.length > maxItemLen) return false;
    if (seen.has(item)) return false;
    seen.add(item);
  }
  return true;
}

// ---------- 카탈로그 검증 ----------
const STAGE_KEYS = ['id', 'order', 'titleKo', 'zoneId', 'recommendedLevel', 'objective', 'reward', 'receiptId'];

export function validateStage(raw) {
  let s;
  try { s = snapInput(raw, STAGE_KEYS); } catch (e) { return { ok: false, reason: e.message }; }
  if (Object.keys(s).length !== STAGE_KEYS.length) return { ok: false, reason: 'missing_key' };
  if (typeof s.id !== 'string' || !/^s[1-8]_[a-z0-9_]+$/.test(s.id)) return { ok: false, reason: 'bad_id' };
  if (!isIntIn(s.order, 1, 8)) return { ok: false, reason: 'bad_order' };
  if (!isKoTitle(s.titleKo)) return { ok: false, reason: 'bad_title' };
  if (!ZONE_ORDER.includes(s.zoneId)) return { ok: false, reason: 'unregistered_zone' };
  if (!isIntIn(s.recommendedLevel, ENTRY_LEVEL, 40)) return { ok: false, reason: 'bad_level' };
  const o = s.objective;
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false, reason: 'bad_objective' };
  if (Object.keys(o).sort().join(',') !== 'quantity,targetId,type') return { ok: false, reason: 'objective_keys' };
  if (!OBJECTIVE_TYPES.includes(o.type)) return { ok: false, reason: 'unregistered_objective_type' };
  if (!OBJECTIVE_TARGETS[o.type].includes(o.targetId)) return { ok: false, reason: 'objective_target_mismatch' };
  if (!isIntIn(o.quantity, 1, 50)) return { ok: false, reason: 'bad_quantity' };
  if (o.targetId === BOSS_ID && !(o.type === 'defeat' && o.quantity === 1 && s.order === 8)) {
    return { ok: false, reason: 'boss_only_finale' };
  }
  const r = s.reward;
  if (!r || typeof r !== 'object' || Array.isArray(r)) return { ok: false, reason: 'bad_reward' };
  if (Object.keys(r).sort().join(',') !== 'silver,xp') return { ok: false, reason: 'reward_keys' };
  if (!isIntIn(r.silver, 1, 5000) || !isIntIn(r.xp, 1, 10000)) return { ok: false, reason: 'reward_out_of_cap' };
  if (s.receiptId !== RECEIPT_PREFIX + s.id) return { ok: false, reason: 'receipt_mismatch' };
  return { ok: true };
}

export function validateCatalog(raw = ACT2_HARBOR_QUESTS_ZZ5) {
  let cat;
  try { cat = snapshot(raw); } catch (e) { return { ok: false, reason: e.message }; }
  if (!Array.isArray(cat) || cat.length !== 8) return { ok: false, reason: 'must_be_8_stages' };
  const ids = new Set(); const receipts = new Set(); const titles = new Set();
  let prevZone = -1; let prevLevel = 0; let prevSilver = 0; let prevXp = 0;
  for (let i = 0; i < 8; i++) {
    const v = validateStage(cat[i]);
    if (!v.ok) return { ok: false, reason: `stage${i + 1}:${v.reason}` };
    const s = cat[i];
    if (s.order !== i + 1) return { ok: false, reason: 'order_not_sequential' };
    if (ids.has(s.id) || receipts.has(s.receiptId) || titles.has(s.titleKo)) return { ok: false, reason: 'duplicate' };
    ids.add(s.id); receipts.add(s.receiptId); titles.add(s.titleKo);
    const zoneIdx = ZONE_ORDER.indexOf(s.zoneId);
    if (zoneIdx < prevZone) return { ok: false, reason: 'zone_regresses' };
    if (s.recommendedLevel < prevLevel) return { ok: false, reason: 'level_regresses' };
    if (s.reward.silver < prevSilver || s.reward.xp < prevXp) return { ok: false, reason: 'reward_regresses' };
    prevZone = zoneIdx; prevLevel = s.recommendedLevel; prevSilver = s.reward.silver; prevXp = s.reward.xp;
  }
  const finale = cat[7];
  if (finale.objective.type !== 'defeat' || finale.objective.targetId !== BOSS_ID || finale.objective.quantity !== 1) {
    return { ok: false, reason: 'finale_must_be_boss' };
  }
  return { ok: true, stageCount: 8, bossId: BOSS_ID, bossDefeatRecord: BOSS_DEFEAT_RECORD, entryRecord: ENTRY_RECORD };
}

export function listStages() {
  return ACT2_HARBOR_QUESTS_ZZ5.map((s) => ({ ...s, objective: { ...s.objective }, reward: { ...s.reward } }));
}

export function getStage(stageId) {
  if (typeof stageId !== 'string') return null;
  const found = ACT2_HARBOR_QUESTS_ZZ5.find((s) => s.id === stageId);
  return found ? { ...found, objective: { ...found.objective }, reward: { ...found.reward } } : null;
}

// ---------- 진행/완료 계획 ----------
function parseState(input, extraKeys) {
  const s = snapInput(input, ['level', 'records', 'completedStageIds', ...extraKeys]);
  if (!isIntIn(s.level, 1, 100)) throw new BadInput('bad_level');
  if (!checkStringArray(s.records, 500, 120)) throw new BadInput('bad_records');
  if (!checkStringArray(s.completedStageIds, 8, 80)) throw new BadInput('bad_completed');
  // 완료는 선형 접두사만 허용 (위조/건너뛰기 거부)
  for (let i = 0; i < s.completedStageIds.length; i++) {
    if (s.completedStageIds[i] !== ACT2_HARBOR_QUESTS_ZZ5[i].id) throw new BadInput('completed_not_prefix');
  }
  return s;
}

const entryMet = (s) => s.level >= ENTRY_LEVEL && s.records.includes(ENTRY_RECORD);

export function planProgress(raw) {
  let s;
  try { s = parseState(raw, []); } catch (e) { return { ok: false, reason: e.message }; }
  if (!entryMet(s)) {
    return {
      ok: true, entryMet: false, completedCount: s.completedStageIds.length,
      nextStageId: null, state: 'entry_locked',
      requires: { record: ENTRY_RECORD, level: ENTRY_LEVEL },
      bossDefeatRecordMinted: false,
    };
  }
  const done = s.completedStageIds.length;
  const canonicalPresent = s.records.includes(BOSS_DEFEAT_RECORD);
  if (done === 8) {
    return {
      ok: true, entryMet: true, completedCount: 8, nextStageId: null,
      state: canonicalPresent ? 'chain_complete' : 'awaiting_canonical_boss_defeat',
      canonicalBossDefeatRecord: BOSS_DEFEAT_RECORD, canonicalPresent,
      bossDefeatRecordMinted: false,
    };
  }
  const next = ACT2_HARBOR_QUESTS_ZZ5[done];
  return {
    ok: true, entryMet: true, completedCount: done, nextStageId: next.id,
    state: done === 7 ? 'finale_pending' : 'in_progress',
    recommendedLevel: next.recommendedLevel,
    levelReady: s.level >= next.recommendedLevel,
    ...(done === 7 ? { canonicalBossDefeatRecord: BOSS_DEFEAT_RECORD, canonicalPresent } : {}),
    bossDefeatRecordMinted: false,
  };
}

export function planComplete(raw) {
  let s;
  try {
    s = parseState(raw, ['stageId', 'claimedReceiptIds', 'objectiveEvidence']);
  } catch (e) { return { ok: false, reason: e.message, reward: { silver: 0, xp: 0 } }; }
  const zero = { silver: 0, xp: 0 };
  if (typeof s.stageId !== 'string') return { ok: false, reason: 'bad_stage_id', reward: zero };
  const target = ACT2_HARBOR_QUESTS_ZZ5.find((q) => q.id === s.stageId);
  if (!target) return { ok: false, reason: 'unregistered_stage', reward: zero };
  if (!checkStringArray(s.claimedReceiptIds, 1000, 160)) return { ok: false, reason: 'bad_claimed_receipts', reward: zero };
  // 공통 장부: 이 체인 영수증만 검사, 다른 유형은 무시(위조 오판 금지).
  // 단, 이 체인 접두사인데 미등록 단계면 위조로 fail-closed.
  const knownReceipts = new Set(ACT2_HARBOR_QUESTS_ZZ5.map((q) => q.receiptId));
  for (const r of s.claimedReceiptIds) {
    if (r.startsWith(RECEIPT_PREFIX) && !knownReceipts.has(r)) {
      return { ok: false, reason: 'forged_receipt', reward: zero };
    }
  }
  if (!entryMet(s)) return { ok: false, reason: 'entry_locked', reward: zero };
  const alreadyCompleted = s.completedStageIds.includes(target.id);
  const isNext = s.completedStageIds.length === target.order - 1;
  if (!alreadyCompleted && !isNext) return { ok: false, reason: 'stage_locked_skip', reward: zero };
  if (s.level < target.recommendedLevel) return { ok: false, reason: 'level_too_low', reward: zero };
  // 목표 증거 정확 대조
  const ev = s.objectiveEvidence;
  if (!ev || typeof ev !== 'object' || Array.isArray(ev)) return { ok: false, reason: 'bad_evidence', reward: zero };
  if (Object.keys(ev).sort().join(',') !== 'count,targetId,type') return { ok: false, reason: 'evidence_keys', reward: zero };
  if (ev.type !== target.objective.type || ev.targetId !== target.objective.targetId) {
    return { ok: false, reason: 'evidence_mismatch', reward: zero };
  }
  if (!isIntIn(ev.count, 0, 10000) || ev.count < target.objective.quantity) {
    return { ok: false, reason: 'objective_incomplete', reward: zero };
  }
  // 최종 보스: 정본 처치 기록이 입력에 있어야만 보상 계획. 기록 생성 금지.
  const isFinale = target.order === 8;
  const canonicalPresent = s.records.includes(BOSS_DEFEAT_RECORD);
  if (isFinale && !canonicalPresent) {
    return {
      ok: false, reason: 'canonical_boss_defeat_required', reward: zero,
      canonicalBossDefeatRecord: BOSS_DEFEAT_RECORD, canonicalPresent: false,
      bossDefeatRecordMinted: false,
    };
  }
  if (s.claimedReceiptIds.includes(target.receiptId)) {
    return {
      ok: true, duplicate: true, stageId: target.id, reward: zero,
      receiptId: target.receiptId, bossDefeatRecordMinted: false,
    };
  }
  const completedAfter = alreadyCompleted
    ? [...s.completedStageIds]
    : [...s.completedStageIds, target.id];
  return {
    ok: true,
    duplicate: false,
    recoveryClaim: alreadyCompleted,
    stageId: target.id,
    reward: { silver: target.reward.silver, xp: target.reward.xp },
    receiptId: target.receiptId,
    idempotencyKey: target.receiptId,
    completedStageIdsAfter: completedAfter,
    nextStageId: target.order < 8 ? ACT2_HARBOR_QUESTS_ZZ5[target.order].id : null,
    // 보상+영수증+완료 단계는 한 번의 원자 저장으로 함께 써야 한다.
    atomicSave: Object.freeze({
      writeTogether: Object.freeze(['reward', 'receiptId', 'completedStageIdsAfter']),
      receiptId: target.receiptId,
    }),
    ...(isFinale ? { canonicalBossDefeatRecord: BOSS_DEFEAT_RECORD, canonicalPresent: true } : {}),
    bossDefeatRecordMinted: false,
  };
}
