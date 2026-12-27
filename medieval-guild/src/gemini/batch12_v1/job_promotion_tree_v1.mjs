/**
 * Dark Salt — Batch 12
 * job_promotion_tree_v1.mjs
 *
 * 4직업 → 10갈래 고정 전직 트리 & 전직 변경권 리셋 정책 (순수 ESM · 의존성 0 · import 0)
 * - 전사(warrior): shield_knight(한손검+방패) · berserker(양손 대검/도끼) · lancer(창)
 * - 궁수(archer): ranger(단궁+화살통) · marksman(장궁/석궁)
 * - 마법사(mage): sage(완드+마법서) · archmage(지팡이/마법 대보주)
 * - 도적(rogue): assassin(쌍단검) · blood_claw(전투 손톱/쌍클로) · blademaster(양날 검/트윈블레이드)
 * - revoked Proxy 포함 모든 예외를 try/catch로 차단 (fail-closed)
 */

export const MODULE_VERSION = '1.0.0';
export const MAX_REVISION = 1_000_000_000;
export const MAX_CONSUMED_TX = 2048;

export const BASE_CLASSES = Object.freeze(['warrior', 'archer', 'mage', 'rogue']);

export const PROMOTION_BRANCHES = Object.freeze({
  shield_knight: Object.freeze({ id: 'shield_knight', baseClass: 'warrior', nameKo: '방패기사', weaponLine: 'one_hand_sword_shield', tier: 1, finalTier: 2, finalNameKo: '성벽 수호기사' }),
  berserker: Object.freeze({ id: 'berserker', baseClass: 'warrior', nameKo: '광전사', weaponLine: 'greatsword_axe', tier: 1, finalTier: 2, finalNameKo: '혈풍의 파쇄자' }),
  lancer: Object.freeze({ id: 'lancer', baseClass: 'warrior', nameKo: '창기사', weaponLine: 'spear', tier: 1, finalTier: 2, finalNameKo: '철창의 선봉장' }),
  ranger: Object.freeze({ id: 'ranger', baseClass: 'archer', nameKo: '레인저', weaponLine: 'shortbow_quiver', tier: 1, finalTier: 2, finalNameKo: '바람추적 사냥꾼' }),
  marksman: Object.freeze({ id: 'marksman', baseClass: 'archer', nameKo: '명사수', weaponLine: 'longbow_crossbow', tier: 1, finalTier: 2, finalNameKo: '철시위 저격수' }),
  sage: Object.freeze({ id: 'sage', baseClass: 'mage', nameKo: '현자', weaponLine: 'wand_grimoire', tier: 1, finalTier: 2, finalNameKo: '비전 서고장' }),
  archmage: Object.freeze({ id: 'archmage', baseClass: 'mage', nameKo: '대마법사', weaponLine: 'staff_orb', tier: 1, finalTier: 2, finalNameKo: '별빛 대현자' }),
  assassin: Object.freeze({ id: 'assassin', baseClass: 'rogue', nameKo: '암살자', weaponLine: 'twin_dagger', tier: 1, finalTier: 2, finalNameKo: '그림자 송곳니' }),
  blood_claw: Object.freeze({ id: 'blood_claw', baseClass: 'rogue', nameKo: '혈조', weaponLine: 'battle_claw', tier: 1, finalTier: 2, finalNameKo: '붉은 발톱' }),
  blademaster: Object.freeze({ id: 'blademaster', baseClass: 'rogue', nameKo: '검무사', weaponLine: 'twinblade', tier: 1, finalTier: 2, finalNameKo: '쌍인 무희' }),
});

const FAIL = (error, detail = null) => Object.freeze({
  ok: false,
  error,
  detail,
  applied: false,
  verified: false,
  requiresHostCas: true,
});

function safeIsPlainObject(value) {
  try {
    if (value === null || typeof value !== 'object') return false;
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function safeReadOwnData(obj, key) {
  try {
    if (obj === null || typeof obj !== 'object') return { ok: false, error: 'INVALID_OBJECT' };
    const desc = Object.getOwnPropertyDescriptor(obj, key);
    if (!desc) return { ok: true, exists: false, value: undefined };
    if ('get' in desc || 'set' in desc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    return { ok: true, exists: true, value: desc.value };
  } catch {
    return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
  }
}

function isStrictString(v, maxLen = 128) {
  return typeof v === 'string' && v.length > 0 && v.length <= maxLen && v.trim() === v;
}

function isStrictNonNegInt(v, max = MAX_REVISION) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= max;
}

function snapshotStringArray(arr, maxLen = MAX_CONSUMED_TX) {
  try {
    if (!Array.isArray(arr)) return { ok: false, error: 'INVALID_ARRAY' };
    if (Object.getOwnPropertyDescriptor(arr, Symbol.iterator)) return { ok: false, error: 'CUSTOM_ITERATOR_FORBIDDEN' };
    const lenDesc = Object.getOwnPropertyDescriptor(arr, 'length');
    if (!lenDesc || 'get' in lenDesc || 'set' in lenDesc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    const len = lenDesc.value;
    if (!isStrictNonNegInt(len, maxLen)) return { ok: false, error: 'ARRAY_LENGTH_INVALID' };
    const out = [];
    const seen = new Set();
    for (let i = 0; i < len; i++) {
      const desc = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!desc) return { ok: false, error: 'SPARSE_ARRAY_FORBIDDEN' };
      if ('get' in desc || 'set' in desc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
      if (!isStrictString(desc.value)) return { ok: false, error: 'INVALID_ARRAY_ELEMENT' };
      if (seen.has(desc.value)) return { ok: false, error: 'DUPLICATE_ARRAY_ELEMENT' };
      seen.add(desc.value);
      out.push(desc.value);
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
  }
}

function freezeState(s) {
  return Object.freeze({
    version: MODULE_VERSION,
    characterId: s.characterId,
    baseClass: s.baseClass,
    branchId: s.branchId,
    promotionTier: s.promotionTier,
    locked: s.locked,
    revision: s.revision,
    consumedTxIds: Object.freeze([...s.consumedTxIds]),
  });
}

function validateState(raw) {
  if (!safeIsPlainObject(raw)) return { ok: false, error: 'INVALID_STATE' };
  const keys = ['version', 'characterId', 'baseClass', 'branchId', 'promotionTier', 'locked', 'revision', 'consumedTxIds'];
  const s = {};
  for (const k of keys) {
    const r = safeReadOwnData(raw, k);
    if (!r.ok) return r;
    if (!r.exists) return { ok: false, error: `MISSING_FIELD_${k}` };
    s[k] = r.value;
  }
  if (s.version !== MODULE_VERSION) return { ok: false, error: 'INVALID_VERSION' };
  if (!isStrictString(s.characterId)) return { ok: false, error: 'INVALID_CHARACTER_ID' };
  if (!isStrictString(s.baseClass) || !BASE_CLASSES.includes(s.baseClass)) return { ok: false, error: 'INVALID_BASE_CLASS' };
  if (s.branchId !== null) {
    if (!isStrictString(s.branchId) || !Object.prototype.hasOwnProperty.call(PROMOTION_BRANCHES, s.branchId)) {
      return { ok: false, error: 'INVALID_BRANCH_ID' };
    }
    if (PROMOTION_BRANCHES[s.branchId].baseClass !== s.baseClass) {
      return { ok: false, error: 'BRANCH_CLASS_MISMATCH' };
    }
  }
  if (!isStrictNonNegInt(s.promotionTier, 2)) return { ok: false, error: 'INVALID_PROMOTION_TIER' };
  if (typeof s.locked !== 'boolean') return { ok: false, error: 'INVALID_LOCKED_FLAG' };
  if (!isStrictNonNegInt(s.revision, MAX_REVISION)) return { ok: false, error: 'INVALID_REVISION' };
  if (s.promotionTier === 0 && (s.branchId !== null || s.locked)) return { ok: false, error: 'INCONSISTENT_TIER_0' };
  if (s.promotionTier >= 1 && (s.branchId === null || !s.locked)) return { ok: false, error: 'INCONSISTENT_PROMOTED_STATE' };
  const tx = snapshotStringArray(s.consumedTxIds);
  if (!tx.ok) return tx;
  s.consumedTxIds = tx.value;
  return { ok: true, state: s };
}

export function listBranchesForClass(baseClass) {
  if (!isStrictString(baseClass) || !BASE_CLASSES.includes(baseClass)) return FAIL('INVALID_BASE_CLASS');
  const branches = Object.values(PROMOTION_BRANCHES)
    .filter((b) => b.baseClass === baseClass)
    .map((b) => Object.freeze({ ...b }));
  return Object.freeze({ ok: true, baseClass, branches: Object.freeze(branches) });
}

export function createCharacterClassState(rawInput) {
  if (!safeIsPlainObject(rawInput)) return FAIL('INVALID_INPUT');
  const idR = safeReadOwnData(rawInput, 'characterId');
  const clsR = safeReadOwnData(rawInput, 'baseClass');
  if (!idR.ok) return FAIL(idR.error);
  if (!clsR.ok) return FAIL(clsR.error);
  if (!idR.exists || !isStrictString(idR.value)) return FAIL('INVALID_CHARACTER_ID');
  if (!clsR.exists || !isStrictString(clsR.value) || !BASE_CLASSES.includes(clsR.value)) return FAIL('INVALID_BASE_CLASS');
  return Object.freeze({
    ok: true,
    state: freezeState({
      characterId: idR.value,
      baseClass: clsR.value,
      branchId: null,
      promotionTier: 0,
      locked: false,
      revision: 0,
      consumedTxIds: [],
    }),
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

export function promoteCharacter(rawState, rawInput) {
  const vs = validateState(rawState);
  if (!vs.ok) return FAIL(vs.error);
  if (!safeIsPlainObject(rawInput)) return FAIL('INVALID_INPUT');
  const branchR = safeReadOwnData(rawInput, 'branchId');
  const txR = safeReadOwnData(rawInput, 'txId');
  if (!branchR.ok) return FAIL(branchR.error);
  if (!txR.ok) return FAIL(txR.error);
  if (!branchR.exists || !isStrictString(branchR.value)) return FAIL('INVALID_BRANCH_ID');
  if (!txR.exists || !isStrictString(txR.value)) return FAIL('INVALID_TX_ID');
  if (!Object.prototype.hasOwnProperty.call(PROMOTION_BRANCHES, branchR.value)) return FAIL('UNKNOWN_BRANCH_ID', branchR.value);

  const s = vs.state;
  const branch = PROMOTION_BRANCHES[branchR.value];
  if (s.consumedTxIds.includes(txR.value)) return FAIL('DUPLICATE_TX_ID');
  if (s.consumedTxIds.length >= MAX_CONSUMED_TX) return FAIL('TX_LEDGER_FULL');
  if (s.revision >= MAX_REVISION) return FAIL('REVISION_EXHAUSTED');
  if (branch.baseClass !== s.baseClass) return FAIL('BRANCH_CLASS_MISMATCH', `${s.baseClass}->${branch.id}`);
  if (s.promotionTier !== 0 || s.locked) return FAIL('ALREADY_PROMOTED_USE_CHANGE_SCROLL');

  return Object.freeze({
    ok: true,
    state: freezeState({
      characterId: s.characterId,
      baseClass: s.baseClass,
      branchId: branch.id,
      promotionTier: 1,
      locked: true,
      revision: s.revision + 1,
      consumedTxIds: [...s.consumedTxIds, txR.value],
    }),
    event: 'PROMOTED_TIER_1',
    weaponLine: branch.weaponLine,
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

export function advanceFinalPromotion(rawState, rawInput) {
  const vs = validateState(rawState);
  if (!vs.ok) return FAIL(vs.error);
  if (!safeIsPlainObject(rawInput)) return FAIL('INVALID_INPUT');
  const txR = safeReadOwnData(rawInput, 'txId');
  const reqR = safeReadOwnData(rawInput, 'meetsQuestRequirement');
  if (!txR.ok) return FAIL(txR.error);
  if (!reqR.ok) return FAIL(reqR.error);
  if (!txR.exists || !isStrictString(txR.value)) return FAIL('INVALID_TX_ID');
  if (!reqR.exists || typeof reqR.value !== 'boolean') return FAIL('MISSING_QUEST_EVIDENCE');
  if (!reqR.value) return FAIL('QUEST_REQUIREMENT_NOT_MET');

  const s = vs.state;
  if (s.consumedTxIds.includes(txR.value)) return FAIL('DUPLICATE_TX_ID');
  if (s.consumedTxIds.length >= MAX_CONSUMED_TX) return FAIL('TX_LEDGER_FULL');
  if (s.revision >= MAX_REVISION) return FAIL('REVISION_EXHAUSTED');
  if (s.promotionTier !== 1 || !s.branchId) return FAIL('INVALID_CURRENT_TIER', s.promotionTier);

  const branch = PROMOTION_BRANCHES[s.branchId];
  return Object.freeze({
    ok: true,
    state: freezeState({
      characterId: s.characterId,
      baseClass: s.baseClass,
      branchId: s.branchId,
      promotionTier: branch.finalTier,
      locked: true,
      revision: s.revision + 1,
      consumedTxIds: [...s.consumedTxIds, txR.value],
    }),
    event: 'PROMOTED_FINAL_TIER',
    finalNameKo: branch.finalNameKo,
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

export function changePromotionWithScroll(rawState, rawInput) {
  const vs = validateState(rawState);
  if (!vs.ok) return FAIL(vs.error);
  if (!safeIsPlainObject(rawInput)) return FAIL('INVALID_INPUT');
  const branchR = safeReadOwnData(rawInput, 'targetBranchId');
  const txR = safeReadOwnData(rawInput, 'txId');
  const scrollR = safeReadOwnData(rawInput, 'hasChangeScroll');
  const npcR = safeReadOwnData(rawInput, 'atVillageNpc');
  for (const r of [branchR, txR, scrollR, npcR]) {
    if (!r.ok) return FAIL(r.error);
  }
  if (!branchR.exists || !isStrictString(branchR.value)) return FAIL('INVALID_BRANCH_ID');
  if (!txR.exists || !isStrictString(txR.value)) return FAIL('INVALID_TX_ID');
  if (!scrollR.exists || typeof scrollR.value !== 'boolean' || !scrollR.value) return FAIL('CHANGE_SCROLL_REQUIRED');
  if (!npcR.exists || typeof npcR.value !== 'boolean' || !npcR.value) return FAIL('VILLAGE_NPC_REQUIRED');
  if (!Object.prototype.hasOwnProperty.call(PROMOTION_BRANCHES, branchR.value)) return FAIL('UNKNOWN_BRANCH_ID');

  const s = vs.state;
  const target = PROMOTION_BRANCHES[branchR.value];
  if (s.consumedTxIds.includes(txR.value)) return FAIL('DUPLICATE_TX_ID');
  if (s.consumedTxIds.length >= MAX_CONSUMED_TX) return FAIL('TX_LEDGER_FULL');
  if (s.revision >= MAX_REVISION) return FAIL('REVISION_EXHAUSTED');
  if (s.promotionTier < 1 || !s.branchId) return FAIL('NOT_YET_PROMOTED');
  if (target.baseClass !== s.baseClass) return FAIL('BRANCH_CLASS_MISMATCH');
  if (target.id === s.branchId) return FAIL('SAME_BRANCH_NO_CHANGE');

  return Object.freeze({
    ok: true,
    state: freezeState({
      characterId: s.characterId,
      baseClass: s.baseClass,
      branchId: target.id,
      promotionTier: 1,
      locked: true,
      revision: s.revision + 1,
      consumedTxIds: [...s.consumedTxIds, txR.value],
    }),
    event: 'PROMOTION_CHANGED',
    previousBranchId: s.branchId,
    resetPolicy: Object.freeze({
      resetBranchSkills: true,
      resetStatAllocation: true,
      preserveSharedAuras: true,
      refundSkillPoints: true,
      preserveTier: false,
    }),
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}
