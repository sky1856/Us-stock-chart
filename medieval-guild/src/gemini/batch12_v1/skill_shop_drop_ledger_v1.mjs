/**
 * Dark Salt — Batch 12
 * skill_shop_drop_ledger_v1.mjs
 *
 * 마을 상점 vs 필드/던전/보스 드랍 분리 원장 (순수 ESM · 의존성 0)
 * - 등급 정본은 skill_catalog_65_v1의 SKILL_CATALOG가 유일하다.
 *   common/uncommon/rare/epic/legendary만 존재하며 mythic 정본은 없다.
 *   따라서 mythic은 드랍 풀·매도표 어디에도 없고, mythic 요청은
 *   빈 풀 no-drop/HOLD 또는 미지 등급으로 fail-closed 된다.
 * - rollDropBook: source 허용 등급 × branch/baseClass/aura/category/rarity
 *   필터로 실제 SKILL_CATALOG 풀을 만들고 그 안에서 skillId까지 뽑는다.
 *   반환 rarity는 뽑힌 스킬의 rarity와 항상 일치한다. 빈 풀이면
 *   no-drop/HOLD (ok:false, dropped:false, hold:true).
 * - purchaseFromShop/sellBookToNpc: skillId 또는 shop itemId에서
 *   등급·가격을 정본 도출한다 (호출자가 준 rarity는 대조용일 뿐이며
 *   불일치 시 거부). itemUid(매도)·txId·expectedRevision·accountId·
 *   characterId를 결속한 hostCasCandidate만 반환하고
 *   applied:false/verified:false를 유지한다. 실제 재고·소유·골드
 *   반영은 호스트 CAS가 검증·적용해야 한다.
 * - qty/골드 안전상한(MAX_QTY·MAX_TX_GOLD·MAX_GOLD)을 곱셈 전에
 *   검사해 오버플로를 사전 차단한다.
 * - consumedTxIds가 제공되면 중복 tx를 거부한다.
 * - own-descriptor만 읽는다: getter/setter·Symbol 키·알 수 없는 키·
 *   비-plain 객체·Proxy 불일치(revoked 포함)는 전부 fail-closed.
 *   문자열/숫자 강제 변환(toString/valueOf 등)은 절대 호출하지 않는다.
 * - 단일 canonical item 계약 (v1.2.0): 구매·드랍·매도 결과와
 *   hostCasCandidate는 카탈로그 정본 itemId/kind만 사용한다.
 *   갈래책 kind='skill_book' itemId='skill_book:<skillId>',
 *   오라책 kind='aura_book' itemId='aura_book:<skillId>'이며
 *   skillId/baseClass/classId/branchId/rarity/category/canonicalItem을
 *   함께 보존한다 (창고로 넘겨도 소실 없음). 등급만 있는 일반책은
 *   kind='skill_book_choice', itemId='skill_book_choice:<rarity>'인
 *   스킬 미지정 선택권으로 구분하고, skillId와 함께 구매하면 그
 *   스킬의 canonical item으로 확정해 skillId를 보존한다.
 *   book_common/book_uncommon은 입력 호환용 legacy 별칭이다.
 * - 호스트 경계 직업 매핑 (v1.3.0, 닷 8124306156 P1-1): 드랍 필터
 *   baseClass/bookBaseClass 는 호스트형 'ranger' 와 모듈형 'archer' 를
 *   모두 받아 job_promotion_tree_v1 단일 매핑으로 정규화하고, 결과는
 *   baseClass(모듈형)와 hostBaseClass(호스트형)를 함께 싣는다.
 * - 책 UID 계약 (v1.3.0 P1-3): 모든 책은 1 UID = 1권, 스택 금지.
 *   구매 qty>1 후보는 requiredItemUidCount=qty 만큼 서로 다른 UID 를
 *   호스트가 발행해야 하며, 드랍은 1 UID, 매도는 itemUids 개수가
 *   qty 와 정확히 같아야 한다.
 * - 선택권 전환 (v1.3.0 P1-2): 구매한 skill_book_choice 는
 *   redeemSkillBookChoice(skill_book_rules_v1, 여기서 재노출)로
 *   1 UID·1권·1회 정본 등급 스킬책으로 전환한다.
 * - v1.4.0 (닷 8126861781 P1 2건):
 *   (1) promotion_change_scroll 은 책이 아닌 스택 소모품이다.
 *       구매 qty 는 단일 스택 UID 1개에 실리고(requiredItemUidCount=1),
 *       창고 입고/부분 출고(shared_stash qty)·NPC 매도 부분 소비가
 *       같은 UID·ownedQty·remainingQty 로 이어진다. 책/선택권은
 *       계속 1 UID = 1권이며 스택 매도를 허용하지 않는다.
 *   (2) sellBookToNpc 는 권위 재고 스냅샷 inventoryEvidence 를
 *       필수로 요구한다. 증거는 호스트가 자기 원장에서 구성해야 하며
 *       accountId/characterId/itemId(canonical)/skillId/kind/itemUid/
 *       itemUids/ownedQty/observedRevision/consumed=false/
 *       previousItemId/transitionReceiptId 를 exact 로 결속한다.
 *       제출 UID 가 증거에 없거나(미보유), 수량 부족, 이미 소비,
 *       revision/account/character/item 불일치면 후보를 만들지 않는다.
 *       evidenceComplete 는 이 검증을 통과한 뒤에만 true 다.
 *       선택권→책 전환으로 같은 UID 가 책이 된 경우 previousItemId=
 *       skill_book_choice:<rarity> + transitionReceiptId 로 타입별
 *       전환 영수증을 구분하므로, 선택권 소비 기록이 정상 책
 *       매도/학습을 막지 않는다. 반대로 전환 영수증 없이 이전
 *       타입을 주장하거나 현재 itemId 와 증거가 어긋나면 거부한다.
 *       호스트 CAS 는 UID 소진(책) 또는 스택 차감(변경권)과 금화
 *       증가를 같은 tx 로 원자 적용해야 한다.
 */

import {
  SKILL_CATALOG,
  SKILL_ITEM_CATALOG,
  SKILL_ITEM_BY_ITEM_ID,
  SKILL_BOOK_CHOICE_CATALOG,
  SKILL_BOOK_CHOICE_BY_LEGACY_ITEM_ID,
  getSkillItem,
  getSkillItemByItemId,
  getSkillBookChoiceItem,
} from './skill_catalog_65_v1.mjs';
import {
  HOST_BASE_CLASSES,
  HOST_CLASS_TO_MODULE_CLASS,
  MODULE_CLASS_TO_HOST_CLASS,
  normalizeModuleClassId,
  toModuleClassId,
  toHostClassId,
} from './job_promotion_tree_v1.mjs';
import {
  BOOK_UID_CONTRACT,
  redeemSkillBookChoice,
  convertSkillBookChoice,
} from './skill_book_rules_v1.mjs';

/** 호스트 경계 직업 매핑·선택권 전환 재노출 (정의는 각 정본 모듈). */
export {
  HOST_BASE_CLASSES,
  HOST_CLASS_TO_MODULE_CLASS,
  MODULE_CLASS_TO_HOST_CLASS,
  normalizeModuleClassId,
  toModuleClassId,
  toHostClassId,
  BOOK_UID_CONTRACT,
  redeemSkillBookChoice,
  convertSkillBookChoice,
};

/** 카탈로그 canonical item 정본 재노출 (창고 등 소비 모듈용). */
export {
  SKILL_ITEM_CATALOG,
  SKILL_ITEM_BY_ITEM_ID,
  SKILL_BOOK_CHOICE_CATALOG,
  SKILL_BOOK_CHOICE_BY_LEGACY_ITEM_ID,
  getSkillItem,
  getSkillItemByItemId,
  getSkillBookChoiceItem,
};

export const MODULE_ID = 'skill_shop_drop_ledger_v1';
export const MODULE_VERSION = '1.5.0';
export const MAX_GOLD = 999_999_999;
export const MAX_QTY = 999;
export const MAX_TX_GOLD = 250_000;
export const MAX_REVISION = 1_000_000_000;
export const MAX_CONSUMED_TX = 2048;
/** 스택 소모품 단일 스택 상한 (창고 MAX_ITEM_QTY 와 동일). */
export const MAX_STACK_QTY = 99;

/**
 * 상점 진열 정본. book_common/book_uncommon 키는 입력 호환용 legacy
 * 별칭이며, 실제 item은 스킬 미지정 선택권(kind='skill_book_choice',
 * itemId='skill_book_choice:<rarity>')이다. 특정 스킬책 구매는
 * skillId 또는 canonical itemId('skill_book:<skillId>')로 하며
 * 결과 itemId/kind는 카탈로그 canonical item을 따른다.
 */
export const SHOP_CATALOG = Object.freeze({
  book_common: Object.freeze({
    id: 'book_common',
    itemId: SKILL_BOOK_CHOICE_BY_LEGACY_ITEM_ID.book_common.itemId,
    legacyItemId: 'book_common',
    kind: SKILL_BOOK_CHOICE_BY_LEGACY_ITEM_ID.book_common.kind,
    skillId: null,
    rarity: 'common',
    nameKo: '기본 스킬책 (일반)',
    priceGold: 120,
    channel: 'shop',
    requiresSkillSelection: true,
  }),
  book_uncommon: Object.freeze({
    id: 'book_uncommon',
    itemId: SKILL_BOOK_CHOICE_BY_LEGACY_ITEM_ID.book_uncommon.itemId,
    legacyItemId: 'book_uncommon',
    kind: SKILL_BOOK_CHOICE_BY_LEGACY_ITEM_ID.book_uncommon.kind,
    skillId: null,
    rarity: 'uncommon',
    nameKo: '기본 스킬책 (고급)',
    priceGold: 320,
    channel: 'shop',
    requiresSkillSelection: true,
  }),
  promotion_change_scroll: Object.freeze({ id: 'promotion_change_scroll', itemId: 'promotion_change_scroll', legacyItemId: null, kind: 'consumable', skillId: null, rarity: 'rare', nameKo: '전직 변경권', priceGold: 1500, channel: 'shop', requiresSkillSelection: false }),
});

/** 상점 스킬책 등급별 정본 가격 (skillId 도출 시 사용). mythic 없음. */
export const SKILL_BOOK_SHOP_PRICES = Object.freeze({ common: 120, uncommon: 320 });

/** NPC 매도 등급별 정본 가격. mythic 정본이 없으므로 mythic 항목 없음. */
export const NPC_SELL_PRICES = Object.freeze({
  common: 40,
  uncommon: 110,
  rare: 260,
  epic: 620,
  legendary: 1500,
});

/** source별 드랍 허용 등급. mythic은 정본이 없어 어떤 source에도 없다. */
export const DROP_TABLE_BY_SOURCE = Object.freeze({
  field: Object.freeze(['rare']),
  dungeon: Object.freeze(['rare', 'epic']),
  boss: Object.freeze(['rare', 'epic', 'legendary']),
});

export const DROP_RARITIES = Object.freeze(['rare', 'epic', 'legendary']);
export const ALLOWED_AURA_ELEMENTS = Object.freeze(['flame', 'frost', 'lightning', 'holy', 'venom']);

const CANONICAL_RARITIES = Object.freeze(['common', 'uncommon', 'rare', 'epic', 'legendary']);
const BASE_CLASSES = Object.freeze(['warrior', 'archer', 'mage', 'rogue']);
const ALL_SKILLS = Object.freeze(Object.values(SKILL_CATALOG));
const BRANCH_IDS = Object.freeze([...new Set(ALL_SKILLS.map((s) => s.branchId).filter((b) => b !== null))]);

const FAIL = (error, detail = null, extra = null) => Object.freeze({
  ok: false,
  error,
  detail,
  ...(extra ?? {}),
  applied: false,
  verified: false,
  requiresHostCas: true,
});

function isStrictString(v, maxLen = 96) {
  return typeof v === 'string' && v.length > 0 && v.length <= maxLen && v.trim() === v;
}

function isStrictNonNegInt(v, max = MAX_GOLD) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= max;
}

function isStrictPosInt(v, max = MAX_QTY) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 && v <= max;
}

/**
 * 입력 객체를 own data descriptor만으로 스냅샷한다.
 * - plain 객체(null-prototype 포함)만 허용, 배열·클래스 인스턴스 거부
 * - Symbol 키·알 수 없는 키·getter/setter·non-enumerable 거부
 * - Proxy 일관성: 키 목록과 descriptor 값을 두 번 읽어 대조하고
 *   get 결과와도 대조한다. revoked/던지는 trap은 catch로 fail-closed.
 *   (완전 투명 Proxy는 plain 객체와 구별 불가능하므로 동일 취급)
 * - undefined 값은 미제공으로 취급한다.
 */
function readInput(rawInput, allowedKeys) {
  try {
    if (rawInput === null || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
      return { ok: false, error: 'INVALID_INPUT' };
    }
    const proto = Object.getPrototypeOf(rawInput);
    if (proto !== Object.prototype && proto !== null) return { ok: false, error: 'INVALID_INPUT' };

    const keys = Reflect.ownKeys(rawInput);
    const fields = Object.create(null);
    for (const key of keys) {
      if (typeof key !== 'string' || !allowedKeys.includes(key)) {
        return { ok: false, error: 'UNKNOWN_INPUT_KEY' };
      }
      const desc = Object.getOwnPropertyDescriptor(rawInput, key);
      if (!desc) return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
      if ('get' in desc || 'set' in desc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
      if (desc.enumerable !== true) return { ok: false, error: 'NON_ENUMERABLE_PROPERTY_FORBIDDEN' };
      if (desc.value !== undefined) fields[key] = desc.value;
    }
    const keysAgain = Reflect.ownKeys(rawInput);
    if (keysAgain.length !== keys.length || keysAgain.some((k, i) => k !== keys[i])) {
      return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
    }
    for (const key of keys) {
      const desc = Object.getOwnPropertyDescriptor(rawInput, key);
      if (!desc || 'get' in desc || 'set' in desc) return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
      if (desc.value !== undefined && desc.value !== fields[key]) {
        return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
      }
      if (rawInput[key] !== desc.value) return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
    }
    return { ok: true, fields };
  } catch {
    return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
  }
}

const has = (fields, key) => Object.prototype.hasOwnProperty.call(fields, key);
const present = (fields, key) => has(fields, key) && fields[key] !== null;

/** 문자열 배열 스냅샷: sparse/accessor/custom iterator/중복/Proxy 불일치 거부. */
function snapshotStringArray(arr, maxLen = MAX_CONSUMED_TX) {
  try {
    if (!Array.isArray(arr)) return { ok: false, error: 'INVALID_ARRAY' };
    if (Object.getPrototypeOf(arr) !== Array.prototype) return { ok: false, error: 'INVALID_ARRAY' };
    const keys = Reflect.ownKeys(arr);
    const lenDesc = Object.getOwnPropertyDescriptor(arr, 'length');
    if (!lenDesc || 'get' in lenDesc || 'set' in lenDesc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    const len = lenDesc.value;
    if (!isStrictNonNegInt(len, maxLen)) return { ok: false, error: 'ARRAY_LENGTH_INVALID' };
    for (const key of keys) {
      if (typeof key !== 'string') return { ok: false, error: 'CUSTOM_ITERATOR_FORBIDDEN' };
      if (key !== 'length' && !/^(0|[1-9]\d*)$/.test(key)) return { ok: false, error: 'UNKNOWN_ARRAY_KEY' };
    }
    if (keys.length !== len + 1) return { ok: false, error: 'SPARSE_ARRAY_FORBIDDEN' };
    const out = [];
    const seen = new Set();
    for (let i = 0; i < len; i++) {
      const desc = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!desc) return { ok: false, error: 'SPARSE_ARRAY_FORBIDDEN' };
      if ('get' in desc || 'set' in desc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
      if (desc.enumerable !== true) return { ok: false, error: 'NON_ENUMERABLE_PROPERTY_FORBIDDEN' };
      if (!isStrictString(desc.value)) return { ok: false, error: 'INVALID_ARRAY_ELEMENT' };
      if (seen.has(desc.value)) return { ok: false, error: 'DUPLICATE_ARRAY_ELEMENT' };
      seen.add(desc.value);
      out.push(desc.value);
    }
    // Proxy 일관성 재확인
    const lenAgain = Object.getOwnPropertyDescriptor(arr, 'length');
    if (!lenAgain || lenAgain.value !== len) return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
    for (let i = 0; i < len; i++) {
      const desc = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!desc || desc.value !== out[i] || arr[i] !== out[i]) {
        return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
      }
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
  }
}

function seededUnit(seed, salt) {
  let h = (seed ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 0x100000000;
}

/**
 * 공통 결속 증거 검증: txId·expectedRevision(revision alias)·
 * accountId·characterId·consumedTxIds.
 * required=true면 전부 필수, false면 제공된 것만 검증하되
 * account/character/revision은 부분 제공을 거부한다.
 */
function readBinding(fields, { required }) {
  if (!present(fields, 'txId') || !isStrictString(fields.txId)) {
    return { ok: false, error: 'INVALID_TX_ID' };
  }
  const hasExpected = present(fields, 'expectedRevision');
  const hasRevision = present(fields, 'revision');
  if (hasExpected && hasRevision && fields.expectedRevision !== fields.revision) {
    return { ok: false, error: 'REVISION_CONFLICT' };
  }
  const hasAccount = present(fields, 'accountId');
  const hasCharacter = present(fields, 'characterId');
  const hasRev = hasExpected || hasRevision;
  if (required && !(hasAccount && hasCharacter && hasRev)) {
    return { ok: false, error: 'MISSING_BINDING_EVIDENCE' };
  }
  if (!required && (hasAccount || hasCharacter || hasRev) && !(hasAccount && hasCharacter && hasRev)) {
    return { ok: false, error: 'PARTIAL_BINDING_EVIDENCE' };
  }
  if (hasAccount && !isStrictString(fields.accountId)) return { ok: false, error: 'INVALID_ACCOUNT_ID' };
  if (hasCharacter && !isStrictString(fields.characterId)) return { ok: false, error: 'INVALID_CHARACTER_ID' };
  const expectedRevision = hasRev ? (hasExpected ? fields.expectedRevision : fields.revision) : null;
  if (hasRev && !isStrictNonNegInt(expectedRevision, MAX_REVISION - 1)) {
    return { ok: false, error: 'REVISION_EXHAUSTED' };
  }

  let consumedTxIds = null;
  if (present(fields, 'consumedTxIds')) {
    const snap = snapshotStringArray(fields.consumedTxIds);
    if (!snap.ok) return { ok: false, error: snap.error };
    consumedTxIds = snap.value;
    if (consumedTxIds.includes(fields.txId)) return { ok: false, error: 'DUPLICATE_TX_ID' };
    if (consumedTxIds.length >= MAX_CONSUMED_TX) return { ok: false, error: 'TX_LEDGER_FULL' };
  } else if (has(fields, 'consumedTxIds') && fields.consumedTxIds !== null) {
    return { ok: false, error: 'INVALID_ARRAY' };
  }

  return {
    ok: true,
    txId: fields.txId,
    accountId: hasAccount ? fields.accountId : null,
    characterId: hasCharacter ? fields.characterId : null,
    expectedRevision,
    nextRevision: hasRev ? expectedRevision + 1 : null,
    consumedTxIds,
    evidenceComplete: hasAccount && hasCharacter && hasRev,
  };
}

function makeHostCasCandidate(kind, binding, payload) {
  return Object.freeze({
    kind,
    accountId: binding.accountId,
    characterId: binding.characterId,
    txId: binding.txId,
    expectedRevision: binding.expectedRevision,
    nextRevision: binding.nextRevision,
    ...payload,
    evidenceComplete: binding.evidenceComplete,
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

/**
 * 곱셈 전 상한 검사: qty·단가·tx 골드 상한을 먼저 확인한 뒤에만 곱한다.
 * 반환 { ok, total } 또는 { ok:false, error }
 */
function checkedTotal(unitPriceGold, qty) {
  if (!isStrictPosInt(qty, MAX_QTY)) return { ok: false, error: 'INVALID_QTY' };
  if (!isStrictPosInt(unitPriceGold, MAX_TX_GOLD)) return { ok: false, error: 'INVALID_UNIT_PRICE' };
  if (qty > Math.floor(MAX_TX_GOLD / unitPriceGold)) return { ok: false, error: 'TX_GOLD_CAP_EXCEEDED' };
  const total = unitPriceGold * qty;
  if (!Number.isSafeInteger(total) || total > MAX_TX_GOLD || total > MAX_GOLD) {
    return { ok: false, error: 'GOLD_OVERFLOW' };
  }
  return { ok: true, total };
}

/** skillId 정본 조회. 없으면 null, 형식이 틀리면 'invalid'. */
function lookupSkill(fields) {
  if (!present(fields, 'skillId')) return { skill: null };
  if (!isStrictString(fields.skillId)) return { error: 'INVALID_SKILL_ID' };
  if (!Object.prototype.hasOwnProperty.call(SKILL_CATALOG, fields.skillId)) {
    return { error: 'UNKNOWN_SKILL_ID', detail: fields.skillId };
  }
  return { skill: SKILL_CATALOG[fields.skillId] };
}

/**
 * itemId 입력 해석 (canonical 계약).
 * - canonical itemId(skill_book:<id>/aura_book:<id>) → 카탈로그 item+skill
 * - 선택권 canonical(skill_book_choice:<rarity>) 또는 legacy
 *   book_common/book_uncommon → 선택권 item
 * - promotion_change_scroll → 상점 소모품
 * - 그 외/형식 오류 → fail-closed (NOT_SOLD_IN_SHOP/INVALID_ITEM_ID)
 */
function lookupItemId(fields) {
  if (!present(fields, 'itemId')) return { resolved: null };
  if (!isStrictString(fields.itemId)) return { error: 'INVALID_ITEM_ID' };
  const itemId = fields.itemId;
  if (Object.prototype.hasOwnProperty.call(SKILL_ITEM_BY_ITEM_ID, itemId)) {
    const canonicalItem = SKILL_ITEM_BY_ITEM_ID[itemId];
    return { resolved: { type: 'skill', canonicalItem, skill: SKILL_CATALOG[canonicalItem.skillId] } };
  }
  if (Object.prototype.hasOwnProperty.call(SKILL_BOOK_CHOICE_CATALOG, itemId)) {
    return { resolved: { type: 'choice', canonicalItem: SKILL_BOOK_CHOICE_CATALOG[itemId] } };
  }
  if (Object.prototype.hasOwnProperty.call(SKILL_BOOK_CHOICE_BY_LEGACY_ITEM_ID, itemId)) {
    return { resolved: { type: 'choice', canonicalItem: SKILL_BOOK_CHOICE_BY_LEGACY_ITEM_ID[itemId] } };
  }
  if (itemId === 'promotion_change_scroll') {
    return { resolved: { type: 'promotion', shopItem: SHOP_CATALOG.promotion_change_scroll } };
  }
  return { error: 'NOT_SOLD_IN_SHOP', detail: itemId };
}

/**
 * skillId 입력과 itemId 입력을 하나의 canonical target으로 합친다.
 * - skill이 확정되면 itemId/kind는 항상 카탈로그 canonical item이며
 *   skillId·직업·갈래·등급이 보존된다.
 * - 선택권만 있으면 skillId=null인 skill_book_choice target이다.
 * - 서로 다른 스킬/등급/종류를 함께 주면 ITEM_SKILL_MISMATCH.
 */
function resolveTarget(skillFromId, resolved) {
  if (skillFromId && resolved?.type === 'skill' && resolved.skill.id !== skillFromId.id) {
    return { error: 'ITEM_SKILL_MISMATCH', detail: { itemId: resolved.canonicalItem.itemId, skillId: skillFromId.id } };
  }
  if (skillFromId && resolved?.type === 'promotion') {
    return { error: 'ITEM_SKILL_MISMATCH', detail: { itemId: resolved.shopItem.id, skillId: skillFromId.id } };
  }
  if (skillFromId && resolved?.type === 'choice'
    && (resolved.canonicalItem.rarity !== skillFromId.rarity || skillFromId.source !== 'shop')) {
    return { error: 'ITEM_SKILL_MISMATCH', detail: { itemId: resolved.canonicalItem.itemId, skillId: skillFromId.id } };
  }
  const skill = skillFromId ?? (resolved?.type === 'skill' ? resolved.skill : null);
  if (skill) {
    const canonicalItem = SKILL_ITEM_CATALOG[skill.id];
    return {
      target: {
        type: 'skill',
        skill,
        canonicalItem,
        itemId: canonicalItem.itemId,
        kind: canonicalItem.kind,
        rarity: skill.rarity,
        nameKo: skill.nameKo,
        baseClass: skill.baseClass,
        branchId: skill.branchId,
        category: skill.category,
        legacyItemId: skill.source === 'shop' ? `book_${skill.rarity}` : null,
        requiresSkillSelection: false,
      },
    };
  }
  if (resolved?.type === 'choice') {
    const canonicalItem = resolved.canonicalItem;
    return {
      target: {
        type: 'choice',
        skill: null,
        canonicalItem,
        itemId: canonicalItem.itemId,
        kind: canonicalItem.kind,
        rarity: canonicalItem.rarity,
        nameKo: SHOP_CATALOG[canonicalItem.legacyItemId].nameKo,
        baseClass: null,
        branchId: null,
        category: canonicalItem.category,
        legacyItemId: canonicalItem.legacyItemId,
        requiresSkillSelection: true,
      },
    };
  }
  if (resolved?.type === 'promotion') {
    const shopItem = resolved.shopItem;
    return {
      target: {
        type: 'promotion',
        skill: null,
        canonicalItem: Object.freeze({
          itemId: shopItem.itemId,
          kind: shopItem.kind,
          skillId: null,
          baseClass: null,
          classId: null,
          branchId: null,
          rarity: shopItem.rarity,
          category: 'consumable',
          source: 'shop',
          nameKo: shopItem.nameKo,
          sharedAllClasses: false,
        }),
        itemId: shopItem.itemId,
        kind: shopItem.kind,
        rarity: shopItem.rarity,
        nameKo: shopItem.nameKo,
        baseClass: null,
        branchId: null,
        category: 'consumable',
        legacyItemId: null,
        requiresSkillSelection: false,
      },
    };
  }
  return { error: 'MISSING_SKILL_OR_ITEM_ID' };
}

/** 호출자가 준 rarity는 대조용: 정본 등급이 아니거나 도출 등급과 다르면 거부. */
function checkCallerRarity(fields, derivedRarity) {
  if (!present(fields, 'rarity')) return { ok: true };
  if (!isStrictString(fields.rarity) || !CANONICAL_RARITIES.includes(fields.rarity)) {
    return { ok: false, error: 'INVALID_RARITY', detail: isStrictString(fields.rarity) ? fields.rarity : null };
  }
  if (fields.rarity !== derivedRarity) {
    return { ok: false, error: 'RARITY_MISMATCH', detail: { claimed: fields.rarity, canonical: derivedRarity } };
  }
  return { ok: true };
}

/** 모듈형 baseClass 에 호스트형 표기를 붙인 경계 필드 묶음. */
function classBoundaryFields(baseClass) {
  return {
    baseClass,
    classId: baseClass,
    moduleBaseClass: baseClass,
    hostBaseClass: baseClass === null ? null : MODULE_CLASS_TO_HOST_CLASS[baseClass],
    hostClassId: baseClass === null ? null : MODULE_CLASS_TO_HOST_CLASS[baseClass],
  };
}

/** 책 UID 계약 필드: 책/선택권은 1 UID=1권, 전직 변경권만 스택 소모품. */
export const STACKABLE_CONSUMABLE_CONTRACT = Object.freeze({
  contract: 'stackable_consumable',
  stackAllowed: true,
  uidCount: 1,
  appliesToKinds: Object.freeze(['consumable']),
  partialConsumptionAllowed: true,
  maxStackQty: MAX_STACK_QTY,
});

function uidContractFields(kind, qty) {
  const isBook = kind === 'skill_book' || kind === 'aura_book' || kind === 'skill_book_choice';
  return {
    uidContract: isBook ? BOOK_UID_CONTRACT.contract : STACKABLE_CONSUMABLE_CONTRACT.contract,
    stackAllowed: !isBook,
    // 책: qty 권 = 서로 다른 UID qty 개. 스택 소모품: 99개 단위
    // 스택 UID ceil(qty/99) 개로 분할 발행한다 (예: 166 -> 99+67).
    requiredItemUidCount: isBook ? qty : Math.ceil(qty / MAX_STACK_QTY),
    ...(isBook ? {} : {
      maxStackQty: MAX_STACK_QTY,
      stackQtys: Object.freeze(Array.from(
        { length: Math.ceil(qty / MAX_STACK_QTY) },
        (_, i) => Math.min(MAX_STACK_QTY, qty - i * MAX_STACK_QTY),
      )),
    }),
  };
}

const SELL_EVIDENCE_KEYS = Object.freeze([
  'accountId', 'characterId', 'itemId', 'skillId', 'kind',
  'itemUid', 'itemUids', 'ownedQty', 'observedRevision', 'consumed',
  'previousItemId', 'transitionReceiptId', 'location',
]);

/**
 * 권위 재고 스냅샷 검증 (sellBookToNpc 필수, v1.4.0).
 * 증거는 호스트 원장이 구성한 현재 타입 기준 스냅샷이다:
 * - 책/선택권: itemUids = 소유·미소비 UID 전체 목록, ownedQty = 개수,
 *   제출 UID 전부 포함되어야 한다.
 * - 스택 소모품: itemUids = [스택 UID], ownedQty = 스택 수량,
 *   매도 qty <= ownedQty, remainingQty = ownedQty - qty.
 * - previousItemId/transitionReceiptId: 선택권→책 전환 UID 구분.
 * 반환 { ok, evidence, ownedQty, remainingQty } | { ok:false, error, detail }
 */
function validateSellInventoryEvidence(fields, binding, target, itemUids, qty) {
  if (!has(fields, 'inventoryEvidence') || fields.inventoryEvidence === null) {
    return { ok: false, error: 'MISSING_INVENTORY_EVIDENCE' };
  }
  const read = readInput(fields.inventoryEvidence, SELL_EVIDENCE_KEYS);
  if (!read.ok) return { ok: false, error: read.error === 'UNKNOWN_INPUT_KEY' ? 'UNEXPECTED_EVIDENCE_FIELD' : read.error };
  const ev = read.fields;
  for (const key of SELL_EVIDENCE_KEYS) {
    if (!has(ev, key)) return { ok: false, error: 'MISSING_EVIDENCE_FIELD', detail: key };
  }
  if (ev.accountId !== binding.accountId) return { ok: false, error: 'INVENTORY_EVIDENCE_ACCOUNT_MISMATCH' };
  if (ev.characterId !== binding.characterId) return { ok: false, error: 'INVENTORY_EVIDENCE_CHARACTER_MISMATCH' };
  if (ev.itemId !== target.itemId) return { ok: false, error: 'INVENTORY_EVIDENCE_ITEM_MISMATCH', detail: target.itemId };
  const targetSkillId = target.skill ? target.skill.id : null;
  if (ev.skillId !== targetSkillId) return { ok: false, error: 'INVENTORY_EVIDENCE_SKILL_MISMATCH', detail: targetSkillId };
  if (ev.kind !== target.kind) return { ok: false, error: 'INVENTORY_EVIDENCE_KIND_MISMATCH', detail: target.kind };
  if (ev.observedRevision !== binding.expectedRevision) {
    return { ok: false, error: 'INVENTORY_EVIDENCE_REVISION_MISMATCH' };
  }
  if (ev.consumed !== false) return { ok: false, error: 'ITEM_ALREADY_CONSUMED', detail: itemUids[0] };
  if (ev.location !== 'inventory') return { ok: false, error: 'INVENTORY_EVIDENCE_LOCATION_MISMATCH', detail: ev.location ?? null };
  if (!isStrictString(ev.itemUid)) return { ok: false, error: 'INVALID_EVIDENCE_ITEM_UID' };
  const ownedSnap = snapshotStringArray(ev.itemUids, MAX_QTY);
  if (!ownedSnap.ok) return { ok: false, error: ownedSnap.error };
  const ownedItemUids = ownedSnap.value;
  if (!isStrictNonNegInt(ev.ownedQty, MAX_QTY)) {
    return { ok: false, error: 'INVENTORY_EVIDENCE_QTY_MISMATCH', detail: ev.ownedQty ?? null };
  }
  const isBook = target.kind !== 'consumable';
  let remainingQty;
  if (isBook) {
    if (ev.ownedQty !== ownedItemUids.length || ev.ownedQty < qty) {
      return { ok: false, error: 'INVENTORY_EVIDENCE_QTY_MISMATCH', detail: { ownedQty: ev.ownedQty, ownedUidCount: ownedItemUids.length, qty } };
    }
    if (ev.itemUid !== itemUids[0] || !ownedItemUids.includes(ev.itemUid)) {
      return { ok: false, error: 'INVENTORY_EVIDENCE_ITEM_UID_MISMATCH' };
    }
    const ownedSet = new Set(ownedItemUids);
    for (const uid of itemUids) {
      if (!ownedSet.has(uid)) return { ok: false, error: 'ITEM_NOT_OWNED', detail: uid };
    }
    remainingQty = ev.ownedQty - qty;
  } else {
    if (ownedItemUids.length !== 1 || ownedItemUids[0] !== itemUids[0] || ev.itemUid !== itemUids[0]) {
      return { ok: false, error: 'INVENTORY_EVIDENCE_ITEM_UID_MISMATCH' };
    }
    if (ev.ownedQty > MAX_STACK_QTY) {
      return { ok: false, error: 'STACK_QTY_EXCEEDED', detail: { ownedQty: ev.ownedQty, maxStackQty: MAX_STACK_QTY } };
    }
    if (ev.ownedQty < qty) {
      return { ok: false, error: 'INSUFFICIENT_INVENTORY', detail: { ownedQty: ev.ownedQty, qty } };
    }
    remainingQty = ev.ownedQty - qty;
  }
  // 선택권→책 전환 구분: 이전 타입 주장은 전환 영수증과 함께만 허용.
  const previousItemId = ev.previousItemId;
  const transitionReceiptId = ev.transitionReceiptId;
  if (previousItemId === null) {
    if (transitionReceiptId !== null) return { ok: false, error: 'TRANSITION_RECEIPT_WITHOUT_PREVIOUS_ITEM' };
  } else {
    const prevChoice = isStrictString(previousItemId)
      && Object.prototype.hasOwnProperty.call(SKILL_BOOK_CHOICE_CATALOG, previousItemId)
      ? SKILL_BOOK_CHOICE_CATALOG[previousItemId] : null;
    if (prevChoice === null || target.type !== 'skill' || prevChoice.rarity !== target.rarity) {
      return { ok: false, error: 'INVALID_PREVIOUS_ITEM_ID', detail: previousItemId ?? null };
    }
    if (!isStrictString(transitionReceiptId)
      || transitionReceiptId === binding.txId || itemUids.includes(transitionReceiptId)) {
      return { ok: false, error: 'MISSING_TRANSITION_RECEIPT' };
    }
  }
  const evidence = Object.freeze({
    accountId: ev.accountId,
    characterId: ev.characterId,
    itemId: ev.itemId,
    skillId: ev.skillId,
    kind: ev.kind,
    itemUid: ev.itemUid,
    itemUids: Object.freeze([...ownedItemUids]),
    ownedQty: ev.ownedQty,
    observedRevision: ev.observedRevision,
    consumed: false,
    previousItemId,
    transitionReceiptId,
    location: 'inventory',
  });
  return { ok: true, evidence, ownedQty: ev.ownedQty, remainingQty };
}

const PURCHASE_KEYS = Object.freeze([
  'itemId', 'skillId', 'rarity', 'qty', 'currentGold',
  'txId', 'expectedRevision', 'revision', 'accountId', 'characterId', 'consumedTxIds',
]);

export function purchaseFromShop(rawInput) {
  const read = readInput(rawInput, PURCHASE_KEYS);
  if (!read.ok) return FAIL(read.error);
  const fields = read.fields;

  const binding = readBinding(fields, { required: true });
  if (!binding.ok) return FAIL(binding.error);

  const skillR = lookupSkill(fields);
  if (skillR.error) return FAIL(skillR.error, skillR.detail ?? null);
  const itemR = lookupItemId(fields);
  if (itemR.error) return FAIL(itemR.error, itemR.detail ?? null);
  const targetR = resolveTarget(skillR.skill, itemR.resolved);
  if (targetR.error) return FAIL(targetR.error, targetR.detail ?? null);
  const target = targetR.target;
  const skill = target.skill;

  // 정본 도출: 확정 스킬은 shop source만 구매 가능하고 결과 itemId/kind는
  // canonical item(skill_book:<skillId>)이다. 선택권만 사면
  // skill_book_choice로 남고, 전직 변경권은 기존 소모품 계약을 유지한다.
  let unitPriceGold;
  if (target.type === 'skill') {
    if (skill.source !== 'shop' || !Object.prototype.hasOwnProperty.call(SKILL_BOOK_SHOP_PRICES, skill.rarity)) {
      return FAIL('NOT_SOLD_IN_SHOP', skill.id);
    }
    unitPriceGold = SKILL_BOOK_SHOP_PRICES[skill.rarity];
  } else if (target.type === 'choice') {
    unitPriceGold = SKILL_BOOK_SHOP_PRICES[target.rarity];
  } else {
    unitPriceGold = SHOP_CATALOG.promotion_change_scroll.priceGold;
  }
  const { itemId, kind, rarity, nameKo } = target;

  const rarityCheck = checkCallerRarity(fields, rarity);
  if (!rarityCheck.ok) return FAIL(rarityCheck.error, rarityCheck.detail ?? null);

  if (!present(fields, 'qty') || !isStrictPosInt(fields.qty, MAX_QTY)) return FAIL('INVALID_QTY');
  if (!present(fields, 'currentGold') || !isStrictNonNegInt(fields.currentGold, MAX_GOLD)) {
    return FAIL('INVALID_GOLD');
  }
  const totalR = checkedTotal(unitPriceGold, fields.qty);
  if (!totalR.ok) return FAIL(totalR.error);
  const totalCostGold = totalR.total;
  if (fields.currentGold < totalCostGold) {
    return FAIL('INSUFFICIENT_GOLD', { needed: totalCostGold, have: fields.currentGold });
  }
  const remainingGold = fields.currentGold - totalCostGold;

  const hostCasCandidate = makeHostCasCandidate('purchase', binding, {
    channel: 'shop',
    itemId,
    skillId: skill ? skill.id : null,
    kind,
    rarity,
    ...classBoundaryFields(target.baseClass),
    branchId: target.branchId,
    category: target.category,
    legacyItemId: target.legacyItemId,
    requiresSkillSelection: target.requiresSkillSelection,
    canonicalItem: target.canonicalItem,
    qty: fields.qty,
    ...uidContractFields(kind, fields.qty),
    unitPriceGold,
    totalCostGold,
    goldDelta: -totalCostGold,
    currentGold: fields.currentGold,
    resultingGold: remainingGold,
  });

  return Object.freeze({
    ok: true,
    channel: 'shop',
    itemId,
    skillId: skill ? skill.id : null,
    kind,
    rarity,
    ...classBoundaryFields(target.baseClass),
    branchId: target.branchId,
    category: target.category,
    legacyItemId: target.legacyItemId,
    requiresSkillSelection: target.requiresSkillSelection,
    canonicalItem: target.canonicalItem,
    nameKo,
    qty: fields.qty,
    ...uidContractFields(kind, fields.qty),
    unitPriceGold,
    totalCostGold,
    currentGold: fields.currentGold,
    remainingGold,
    resultingGold: remainingGold,
    accountId: binding.accountId,
    characterId: binding.characterId,
    txId: binding.txId,
    expectedRevision: binding.expectedRevision,
    revision: binding.expectedRevision,
    nextRevision: binding.nextRevision,
    consumedTxIds: binding.consumedTxIds
      ? Object.freeze([...binding.consumedTxIds, binding.txId])
      : null,
    hostCasCandidate,
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

const DROP_KEYS = Object.freeze([
  'source', 'seed', 'salt', 'branchId', 'bookBaseClass', 'baseClass',
  'auraElement', 'category', 'rarity', 'requestedRarity',
  'txId', 'expectedRevision', 'revision', 'accountId', 'characterId', 'consumedTxIds',
]);

export function rollDropBook(rawInput) {
  const read = readInput(rawInput, DROP_KEYS);
  if (!read.ok) return FAIL(read.error, null, { dropped: false, hold: true, noDrop: true });
  const fields = read.fields;
  const hold = (error, detail = null) => FAIL(error, detail, { dropped: false, hold: true, noDrop: true });

  const binding = readBinding(fields, { required: false });
  if (!binding.ok) return hold(binding.error);

  if (!present(fields, 'source') || !isStrictString(fields.source)
    || !Object.prototype.hasOwnProperty.call(DROP_TABLE_BY_SOURCE, fields.source)) {
    return hold('INVALID_DROP_SOURCE');
  }
  if (!present(fields, 'seed') || !isStrictNonNegInt(fields.seed, 0xffffffff)) {
    return hold('INVALID_SEED');
  }
  const salt = present(fields, 'salt') ? fields.salt : 0;
  if (!isStrictNonNegInt(salt, 1_000_000)) return hold('INVALID_SALT');

  // 필터 정규화 (alias 충돌 거부)
  const hasBase = present(fields, 'bookBaseClass');
  const hasBaseAlias = present(fields, 'baseClass');
  // 호스트형 'ranger' 와 모듈형 'archer' 는 같은 직업으로 정규화한다.
  const normalizedBase = hasBase && isStrictString(fields.bookBaseClass)
    ? normalizeModuleClassId(fields.bookBaseClass) : null;
  const normalizedBaseAlias = hasBaseAlias && isStrictString(fields.baseClass)
    ? normalizeModuleClassId(fields.baseClass) : null;
  if ((hasBase && normalizedBase === null) || (hasBaseAlias && normalizedBaseAlias === null)) {
    return hold('INVALID_DROP_BOOK_CLASS');
  }
  if (hasBase && hasBaseAlias && normalizedBase !== normalizedBaseAlias) {
    return hold('BASE_CLASS_CONFLICT');
  }
  const baseClass = hasBase ? normalizedBase : hasBaseAlias ? normalizedBaseAlias : null;

  const branchId = present(fields, 'branchId') ? fields.branchId : null;
  if (branchId !== null && (!isStrictString(branchId) || !BRANCH_IDS.includes(branchId))) {
    return hold('INVALID_BRANCH_ID');
  }

  const auraElement = present(fields, 'auraElement') ? fields.auraElement : null;
  if (auraElement !== null
    && (!isStrictString(auraElement) || !ALLOWED_AURA_ELEMENTS.includes(auraElement))) {
    return hold('UNKNOWN_AURA_ELEMENT');
  }

  const category = present(fields, 'category') ? fields.category : null;
  if (category !== null && category !== 'branch' && category !== 'shared_aura') {
    return hold('INVALID_CATEGORY');
  }
  if (auraElement !== null && category === 'branch') return hold('CATEGORY_FILTER_CONFLICT');
  if (auraElement !== null && (branchId !== null || baseClass !== null)) {
    return hold('AURA_FILTER_CONFLICT');
  }

  const hasRarity = present(fields, 'rarity');
  const hasRequested = present(fields, 'requestedRarity');
  if (hasRarity && hasRequested && fields.rarity !== fields.requestedRarity) {
    return hold('RARITY_CONFLICT');
  }
  const requestedRarity = hasRarity ? fields.rarity : hasRequested ? fields.requestedRarity : null;
  if (requestedRarity !== null && !isStrictString(requestedRarity)) {
    return hold('INVALID_RARITY');
  }
  // mythic 등 정본에 없는 등급은 아래 풀 필터에서 빈 풀이 되어
  // EMPTY_DROP_POOL no-drop/HOLD로 떨어진다.

  const allowedRarities = DROP_TABLE_BY_SOURCE[fields.source];
  const pool = ALL_SKILLS.filter((skill) => {
    if (skill.source !== 'drop') return false;
    if (!allowedRarities.includes(skill.rarity)) return false;
    if (requestedRarity !== null && skill.rarity !== requestedRarity) return false;
    if (auraElement !== null) {
      return skill.category === 'shared_aura' && skill.element === auraElement;
    }
    if (category !== null && skill.category !== category) return false;
    if (branchId !== null && skill.branchId !== branchId) return false;
    if (baseClass !== null && skill.baseClass !== baseClass) return false;
    return true;
  });

  if (pool.length === 0) {
    return hold('EMPTY_DROP_POOL', {
      source: fields.source,
      requestedRarity,
      branchId,
      baseClass,
      auraElement,
      category,
      allowedRarities: Object.freeze([...allowedRarities]),
    });
  }

  const u = seededUnit(fields.seed, salt);
  const idx = Math.min(pool.length - 1, Math.floor(u * pool.length));
  const skill = pool[idx];
  const isAura = skill.category === 'shared_aura';
  const canonicalItem = SKILL_ITEM_CATALOG[skill.id];
  const poolSkillIds = Object.freeze(pool.map((s) => s.id));

  const hostCasCandidate = makeHostCasCandidate('drop', binding, {
    channel: 'drop',
    source: fields.source,
    itemId: canonicalItem.itemId,
    kind: canonicalItem.kind,
    skillId: skill.id,
    rarity: skill.rarity,
    branchId: skill.branchId,
    ...classBoundaryFields(skill.baseClass),
    category: skill.category,
    legacyItemId: null,
    requiresSkillSelection: false,
    canonicalItem,
    auraElement: isAura ? skill.element : null,
    qty: 1,
    ...uidContractFields(canonicalItem.kind, 1),
  });

  return Object.freeze({
    ok: true,
    dropped: true,
    hold: false,
    noDrop: false,
    channel: 'drop',
    source: fields.source,
    dropSource: fields.source,
    skillSource: skill.source,
    itemId: canonicalItem.itemId,
    kind: canonicalItem.kind,
    skillId: skill.id,
    nameKo: skill.nameKo,
    dropKind: isAura ? 'shared_aura_book' : 'class_skill_book',
    category: skill.category,
    rarity: skill.rarity,
    branchId: skill.branchId,
    ...classBoundaryFields(skill.baseClass),
    bookBaseClass: skill.baseClass,
    hostBookBaseClass: skill.baseClass === null ? null : MODULE_CLASS_TO_HOST_CLASS[skill.baseClass],
    legacyItemId: null,
    requiresSkillSelection: false,
    canonicalItem,
    auraElement: isAura ? skill.element : null,
    qty: 1,
    ...uidContractFields(canonicalItem.kind, 1),
    poolSize: pool.length,
    poolSkillIds,
    crossClassAllowed: true,
    transferableToSharedStash: true,
    sellableToNpc: true,
    accountId: binding.accountId,
    characterId: binding.characterId,
    txId: binding.txId,
    expectedRevision: binding.expectedRevision,
    nextRevision: binding.nextRevision,
    consumedTxIds: binding.consumedTxIds
      ? Object.freeze([...binding.consumedTxIds, binding.txId])
      : null,
    hostCasCandidate,
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

const SELL_KEYS = Object.freeze([
  'itemId', 'skillId', 'rarity', 'qty', 'currentGold',
  'itemUid', 'itemUids', 'inventoryEvidence', 'consumedItemUids',
  'txId', 'expectedRevision', 'revision', 'accountId', 'characterId', 'consumedTxIds',
]);

export function sellBookToNpc(rawInput) {
  const read = readInput(rawInput, SELL_KEYS);
  if (!read.ok) return FAIL(read.error);
  const fields = read.fields;

  const binding = readBinding(fields, { required: true });
  if (!binding.ok) return FAIL(binding.error);

  const skillR = lookupSkill(fields);
  if (skillR.error) return FAIL(skillR.error, skillR.detail ?? null);
  const itemR = lookupItemId(fields);
  if (itemR.error) return FAIL(itemR.error, itemR.detail ?? null);
  const targetR = resolveTarget(skillR.skill, itemR.resolved);
  if (targetR.error) return FAIL(targetR.error, targetR.detail ?? null);
  const target = targetR.target;
  const skill = target.skill;

  // 등급·가격은 정본에서만 도출한다. mythic은 정본·매도표에 없어
  // 어떤 경로로도 매도 후보가 되지 않는다. 확정 스킬 매도는 상점/드랍/
  // 오라 모두 canonical itemId/kind(오라=aura_book)를 사용한다.
  const { itemId, kind, rarity } = target;
  if (!Object.prototype.hasOwnProperty.call(NPC_SELL_PRICES, rarity)) {
    return FAIL('INVALID_RARITY', rarity);
  }
  const unitPriceGold = NPC_SELL_PRICES[rarity];

  const rarityCheck = checkCallerRarity(fields, rarity);
  if (!rarityCheck.ok) return FAIL(rarityCheck.error, rarityCheck.detail ?? null);

  if (!present(fields, 'qty') || !isStrictPosInt(fields.qty, MAX_QTY)) return FAIL('INVALID_QTY');
  if (!present(fields, 'currentGold') || !isStrictNonNegInt(fields.currentGold, MAX_GOLD)) {
    return FAIL('INVALID_GOLD');
  }

  // UID 계약 분기 (v1.4.0): 책/선택권은 1 UID = 1권이라 제출 UID
  // 개수가 qty 와 정확히 같아야 하고, promotion_change_scroll 같은
  // 스택 소모품은 단일 스택 UID 하나로 qty 만큼 부분 소비한다.
  const isBook = kind !== 'consumable';
  let itemUids = null;
  if (present(fields, 'itemUids')) {
    const snap = snapshotStringArray(fields.itemUids, MAX_QTY);
    if (!snap.ok) return FAIL(snap.error);
    itemUids = snap.value;
    if (isBook && itemUids.length !== fields.qty) {
      return FAIL('ITEM_UID_COUNT_MISMATCH', { qty: fields.qty, itemUidCount: itemUids.length });
    }
    if (!isBook && itemUids.length !== 1) {
      return FAIL('STACK_SELL_SINGLE_UID_REQUIRED', { qty: fields.qty, itemUidCount: itemUids.length });
    }
  }
  let itemUid = null;
  if (present(fields, 'itemUid')) {
    if (!isStrictString(fields.itemUid)) return FAIL('INVALID_ITEM_UID');
    itemUid = fields.itemUid;
    if (itemUids) {
      if (!itemUids.includes(itemUid)) return FAIL('ITEM_UID_MISMATCH');
    } else {
      if (isBook && fields.qty !== 1) {
        return FAIL('ITEM_UID_COUNT_MISMATCH', { qty: fields.qty, itemUidCount: 1 });
      }
      itemUids = [itemUid];
    }
  }
  if (!itemUids || itemUids.length === 0) return FAIL('MISSING_ITEM_UID');
  if (itemUid === null) itemUid = itemUids[0];
  const frozenItemUids = Object.freeze([...itemUids]);

  // 이미 소비된 UID 재사용 차단 (현재 타입 기준 소비 원장).
  if (present(fields, 'consumedItemUids')) {
    const consumedSnap = snapshotStringArray(fields.consumedItemUids, MAX_CONSUMED_TX);
    if (!consumedSnap.ok) return FAIL(consumedSnap.error);
    for (const uid of itemUids) {
      if (consumedSnap.value.includes(uid)) return FAIL('ITEM_ALREADY_CONSUMED', uid);
    }
  }

  // 권위 재고 스냅샷 필수 (v1.4.0): 호출 UID 복사만으로는 후보 불가.
  if (itemUids.includes(binding.txId)) return FAIL('TX_ID_COLLISION', binding.txId);
  if (!isBook && fields.qty > MAX_STACK_QTY) {
    return FAIL('STACK_QTY_EXCEEDED', { qty: fields.qty, maxStackQty: MAX_STACK_QTY });
  }
  const evidenceR = validateSellInventoryEvidence(fields, binding, target, itemUids, fields.qty);
  if (!evidenceR.ok) return FAIL(evidenceR.error, evidenceR.detail ?? null);
  const inventoryEvidence = evidenceR.evidence;
  const ownedQty = evidenceR.ownedQty;
  const remainingQty = evidenceR.remainingQty;

  const totalR = checkedTotal(unitPriceGold, fields.qty);
  if (!totalR.ok) return FAIL(totalR.error);
  const goldGained = totalR.total;
  // 덧셈 전에 오버플로를 차단한다.
  if (goldGained > MAX_GOLD - fields.currentGold) return FAIL('GOLD_OVERFLOW');
  const newGold = fields.currentGold + goldGained;

  const hostCasCandidate = makeHostCasCandidate('sell', binding, {
    channel: 'npc_sell',
    itemId,
    skillId: skill ? skill.id : null,
    kind,
    rarity,
    ...classBoundaryFields(target.baseClass),
    branchId: target.branchId,
    category: target.category,
    legacyItemId: target.legacyItemId,
    requiresSkillSelection: target.requiresSkillSelection,
    canonicalItem: target.canonicalItem,
    itemUid,
    itemUids: frozenItemUids,
    qty: fields.qty,
    consumedQty: fields.qty,
    ownedQty,
    remainingQty,
    partialConsumption: remainingQty > 0,
    ...uidContractFields(kind, fields.qty),
    unitPriceGold,
    goldGained,
    goldDelta: goldGained,
    currentGold: fields.currentGold,
    resultingGold: newGold,
    inventoryEvidence,
    previousItemId: inventoryEvidence.previousItemId,
    transitionReceiptId: inventoryEvidence.transitionReceiptId,
    // 호스트 CAS: UID 소진/스택 차감 + 금화 증가를 같은 tx 로 원자 적용.
    consumes: Object.freeze({
      itemUid,
      itemUids: frozenItemUids,
      itemId,
      kind,
      skillId: skill ? skill.id : null,
      qty: fields.qty,
      ownedQty,
      remainingQty,
      previousItemId: inventoryEvidence.previousItemId,
      transitionReceiptId: inventoryEvidence.transitionReceiptId,
    }),
    evidenceComplete: true,
    expectedCurrentGold: fields.currentGold,
  });

  return Object.freeze({
    ok: true,
    channel: 'npc_sell',
    itemId,
    skillId: skill ? skill.id : null,
    kind,
    rarity,
    ...classBoundaryFields(target.baseClass),
    branchId: target.branchId,
    category: target.category,
    legacyItemId: target.legacyItemId,
    requiresSkillSelection: target.requiresSkillSelection,
    canonicalItem: target.canonicalItem,
    nameKo: target.nameKo,
    itemUid,
    itemUids: frozenItemUids,
    qty: fields.qty,
    consumedQty: fields.qty,
    ownedQty,
    remainingQty,
    partialConsumption: remainingQty > 0,
    inventoryEvidence,
    evidenceComplete: true,
    ...uidContractFields(kind, fields.qty),
    unitPriceGold,
    goldGained,
    currentGold: fields.currentGold,
    newGold,
    resultingGold: newGold,
    accountId: binding.accountId,
    characterId: binding.characterId,
    txId: binding.txId,
    expectedRevision: binding.expectedRevision,
    revision: binding.expectedRevision,
    nextRevision: binding.nextRevision,
    consumedTxIds: binding.consumedTxIds
      ? Object.freeze([...binding.consumedTxIds, binding.txId])
      : null,
    hostCasCandidate,
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}
