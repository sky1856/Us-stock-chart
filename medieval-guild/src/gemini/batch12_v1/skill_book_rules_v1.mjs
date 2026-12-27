/**
 * Dark Salt — Batch 12
 * skill_book_rules_v1.mjs
 *
 * 스킬책 습득 · 직업 제한 · 중복 강화 규칙 (순수 ESM)
 * - 정본은 skill_catalog_65_v1.mjs의 SKILL_CATALOG와
 *   job_promotion_tree_v1.mjs의 BASE_CLASSES/PROMOTION_BRANCHES다.
 * - 입력 skillId는 필수이며, 책의 직업/갈래/공용 오라 여부/maxLevel은
 *   카탈로그에서만 도출한다. 호출자가 주장한 값(bookBaseClass,
 *   bookBranchId, isSharedAura, sharedAllClasses, maxLevel)이 정본과
 *   다르면 거부한다 (isSharedAura 위조로 타 직업 책을 배울 수 없다).
 * - characterClass/characterBranch는 화이트리스트로만 허용하고,
 *   갈래가 있으면 그 갈래의 baseClass가 characterClass와 같아야 한다
 *   ('not-class'/'not-branch' 같은 동일 문자열 쌍은 통과하지 못한다).
 * - applySkillBook은 itemUids·txId·expectedRevision·accountId·
 *   characterId에 결속된 hostCasCandidate만 반환한다
 *   (applied:false · verified:false · requiresHostCas:true).
 *   실제 소비/적용/정확히-한번 보장은 호스트 CAS의 몫이다.
 * - 도달 불가능 상태 차단: 정상 전이 후에는 (level=max, dup=0) 이거나
 *   storedDuplicates < max(1,currentLevel) 이다 (Lv0이면 dup=0).
 *   이를 어긴 입력(예: Lv0+dup1000)은 위조/불가능 상태로 거부한다.
 * - 후보는 previousLevel/previousStoredDuplicates/booksQty 를
 *   expected* CAS 기대값으로 결속한다. 호스트는 권위 상태의 이전
 *   level/dup 과 실제 재고(책 수량)가 후보 기대값과 정확히 일치할
 *   때만 적용해야 한다. 호출자가 expectedCurrentLevel/
 *   expectedStoredDuplicates/expectedBooksQty/inventoryQty 를 주면
 *   여기서도 대조한다. itemId 를 주면 정본
 *   skill_book:<skillId>/aura_book:<skillId> 와 일치해야 한다.
 * - 만렙 초과분/상한 초과분은 dup 로 잠그지 않고
 *   overflowBooks/booksReturned/returnedItemUids 로 미소비 반환한다
 *   (v1.3.0 P1-3). 반환 state 는 그대로 재투입할 수 있다.
 * - 모든 수치는 안전 상한 안에서만 허용한다.
 * - 입력은 own data descriptor 스냅샷으로만 읽는다. getter는 호출하지
 *   않고 거부하며, Proxy 트랩 예외·revoked Proxy는 fail-closed다.
 *
 * v1.3.0 (닷 8124306156 P1 3건):
 * - P1-1 직업 매핑: 호스트 정본 직업 id ranger 를 characterClass/
 *   bookBaseClass 로 받아 단일 매핑(job_promotion_tree_v1)으로 모듈형
 *   archer 로 정규화한다. 반환은 모듈형과 호스트형을 함께 싣는다.
 *   sk_ranger_snap_shot + characterClass:'ranger' + branch 'ranger' 는
 *   더 이상 invalid_character_class 가 아니다.
 * - P1-2 선택권 전환: redeemSkillBookChoice 가 book_common/
 *   skill_book_choice:common 선택권 1 UID·1권·1회를 정본 등급의
 *   선택 스킬 canonical 책으로 바꾸는 CAS 후보+영수증을 만든다.
 * - P1-3 UID/스택 통일: 모든 책은 1 UID = 1권이다(스택 금지).
 *   applySkillBook 은 booksQty 와 정확히 같은 수의 서로 다른
 *   itemUids 와, 호스트 원장이 소유·미소비 UID 목록을 증명하는
 *   inventoryEvidence 를 필수로 요구한다. 미보유/수량 부족/이미 소비된
 *   UID 는 후보를 만들지 않는다. 만렙 도달 후 남는 책은 dup 로 잠그지
 *   않고 booksReturned/returnedItemUids 로 반환(미소비)하며, 이미
 *   만렙인 상태 재투입은 already_max_level 로 계속 거부한다.
 */

import {
  SKILL_CATALOG,
  SKILL_ITEM_CATALOG,
  SKILL_BOOK_CHOICE_CATALOG,
  SKILL_BOOK_CHOICE_BY_LEGACY_ITEM_ID,
} from './skill_catalog_65_v1.mjs';
import {
  BASE_CLASSES,
  PROMOTION_BRANCHES,
  MODULE_CLASS_TO_HOST_CLASS,
  normalizeModuleClassId,
} from './job_promotion_tree_v1.mjs';

export const MODULE_ID = 'skill_book_rules_v1';
export const MODULE_VERSION = '1.5.0';
export const MAX_REVISION = 1_000_000_000;
export const MAX_SKILL_LEVEL_DEFAULT = 10;
export const MAX_SKILL_LEVEL_RARE = 5;
export const MAX_STORED_DUPLICATES = 1000;
export const MAX_BOOKS_QTY = 100;
/** 호스트 원장 증거에 실을 수 있는 소유 UID 상한. */
export const MAX_OWNED_EVIDENCE_UIDS = 1000;
/** 소비 원장(소진 UID/tx/영수증) 대조 배열 상한. */
export const MAX_CONSUMED_LEDGER = 2048;

/**
 * 책 UID 단일 계약 (v1.3.0): skill_book/aura_book/skill_book_choice
 * 전부 1 UID = 1권이며 스택(qty>1 인 단일 UID)은 허용하지 않는다.
 * 구매 qty>1 은 호스트가 서로 다른 UID 를 qty 개 발행해야 하고,
 * 매도/학습/전환은 UID 개수와 권수가 정확히 같아야 한다.
 */
export const BOOK_UID_CONTRACT = Object.freeze({
  contract: 'one_uid_one_book',
  booksPerUid: 1,
  stackAllowed: false,
  appliesToKinds: Object.freeze(['skill_book', 'aura_book', 'skill_book_choice']),
});

const MAX_ID_LENGTH = 128;
const MAX_SKILL_ID_LENGTH = 96;

const FAIL = (reason, detail = null) => Object.freeze({
  ok: false,
  allowed: false,
  reason,
  error: reason,
  detail,
  moduleId: MODULE_ID,
  moduleVersion: MODULE_VERSION,
  applied: false,
  verified: false,
  requiresHostCas: true,
});

function isStrictString(v, maxLen = MAX_ID_LENGTH) {
  return typeof v === 'string' && v.length > 0 && v.length <= maxLen && v.trim() === v;
}

// 결속 ID: 공백/제어문자를 허용하지 않는다.
function isBindingId(v) {
  if (!isStrictString(v, MAX_ID_LENGTH)) return false;
  for (let i = 0; i < v.length; i++) {
    const code = v.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) return false;
  }
  return true;
}

function isStrictIntInRange(v, min, max) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
}

/**
 * own-descriptor 스냅샷.
 * - plain object(Object.prototype 또는 null proto)만 허용
 * - 모든 own key는 문자열이어야 하고, descriptor는 enumerable한
 *   data descriptor여야 한다 (accessor가 하나라도 있으면 거부,
 *   getter는 절대 호출하지 않는다)
 * - Proxy 트랩이 던지면 fail-closed
 * 반환: { ok:true, fields:Map } | { ok:false, error }
 */
function snapshotInput(raw) {
  try {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid_input' };
    }
    const proto = Object.getPrototypeOf(raw);
    if (proto !== Object.prototype && proto !== null) {
      return { ok: false, error: 'invalid_input' };
    }
    const keys = Reflect.ownKeys(raw);
    const fields = new Map();
    for (const key of keys) {
      if (typeof key !== 'string') return { ok: false, error: 'symbol_key_forbidden' };
      const desc = Object.getOwnPropertyDescriptor(raw, key);
      if (!desc) return { ok: false, error: 'proxy_or_trap_error' };
      if ('get' in desc || 'set' in desc) return { ok: false, error: 'accessor_property_forbidden' };
      if (desc.enumerable !== true) return { ok: false, error: 'non_enumerable_property_forbidden' };
      fields.set(key, desc.value);
    }
    return { ok: true, fields };
  } catch {
    return { ok: false, error: 'proxy_or_trap_error' };
  }
}

// 정본 객체에서 own data descriptor로만 필드를 읽는다.
function readCanonField(obj, key) {
  try {
    const desc = Object.getOwnPropertyDescriptor(obj, key);
    if (!desc || 'get' in desc || 'set' in desc) return { exists: false, value: undefined };
    return { exists: true, value: desc.value };
  } catch {
    return { exists: false, value: undefined };
  }
}

// --- 정본 스냅샷 (모듈 로드 시 1회, 이후 불변) ---

function buildClassCanon() {
  const classes = new Set();
  const branchBaseClass = new Map();
  try {
    if (Array.isArray(BASE_CLASSES)) {
      for (const entry of BASE_CLASSES) {
        if (isStrictString(entry, 32)) classes.add(entry);
      }
    }
    if (PROMOTION_BRANCHES !== null && typeof PROMOTION_BRANCHES === 'object') {
      for (const branchId of Reflect.ownKeys(PROMOTION_BRANCHES)) {
        if (typeof branchId !== 'string') continue;
        const entryR = readCanonField(PROMOTION_BRANCHES, branchId);
        if (!entryR.exists || entryR.value === null || typeof entryR.value !== 'object') continue;
        const idR = readCanonField(entryR.value, 'id');
        const baseR = readCanonField(entryR.value, 'baseClass');
        if (!idR.exists || idR.value !== branchId) continue;
        if (!baseR.exists || !classes.has(baseR.value)) continue;
        branchBaseClass.set(branchId, baseR.value);
      }
    }
  } catch {
    // 정본이 깨져 있으면 빈 화이트리스트로 fail-closed
    return { classes: new Set(), branchBaseClass: new Map() };
  }
  return { classes, branchBaseClass };
}

const CLASS_CANON = buildClassCanon();

function buildSkillCanon() {
  const skills = new Map();
  try {
    if (SKILL_CATALOG === null || typeof SKILL_CATALOG !== 'object') return skills;
    for (const skillId of Reflect.ownKeys(SKILL_CATALOG)) {
      if (typeof skillId !== 'string' || !isStrictString(skillId, MAX_SKILL_ID_LENGTH)) continue;
      const entryR = readCanonField(SKILL_CATALOG, skillId);
      if (!entryR.exists || entryR.value === null || typeof entryR.value !== 'object') continue;
      const entry = entryR.value;
      const idR = readCanonField(entry, 'id');
      const categoryR = readCanonField(entry, 'category');
      const baseR = readCanonField(entry, 'baseClass');
      const branchR = readCanonField(entry, 'branchId');
      const sharedR = readCanonField(entry, 'sharedAllClasses');
      const rarityR = readCanonField(entry, 'rarity');
      const sourceR = readCanonField(entry, 'source');
      const kindR = readCanonField(entry, 'kind');
      const itemIdR = readCanonField(entry, 'itemId');
      const maxLevelR = readCanonField(entry, 'maxLevel');

      if (!idR.exists || idR.value !== skillId) continue;

      const category = categoryR.exists ? categoryR.value : null;
      const sharedFlag = sharedR.exists ? sharedR.value : null;
      if (category !== null && category !== 'branch' && category !== 'shared_aura') continue;
      if (sharedFlag !== null && typeof sharedFlag !== 'boolean') continue;
      if (category === null && sharedFlag === null) continue;
      const isSharedAura = category !== null ? category === 'shared_aura' : sharedFlag;
      // category와 sharedAllClasses가 서로 모순이면 정본 불량으로 제외
      if (sharedFlag !== null && sharedFlag !== isSharedAura) continue;

      let baseClass = null;
      let branchId = null;
      if (isSharedAura) {
        if (baseR.exists && baseR.value !== null) continue;
        if (branchR.exists && branchR.value !== null) continue;
      } else {
        if (!baseR.exists || !CLASS_CANON.classes.has(baseR.value)) continue;
        if (!branchR.exists || typeof branchR.value !== 'string') continue;
        // 갈래 정본(job_promotion_tree)과 직업이 일치해야 한다
        if (CLASS_CANON.branchBaseClass.get(branchR.value) !== baseR.value) continue;
        baseClass = baseR.value;
        branchId = branchR.value;
      }

      let maxLevel;
      if (maxLevelR.exists) {
        if (!isStrictIntInRange(maxLevelR.value, 1, MAX_SKILL_LEVEL_DEFAULT)) continue;
        maxLevel = maxLevelR.value;
      } else if (isSharedAura || (rarityR.exists && rarityR.value === 'legendary')) {
        maxLevel = MAX_SKILL_LEVEL_RARE;
      } else {
        maxLevel = MAX_SKILL_LEVEL_DEFAULT;
      }

      const rarity = rarityR.exists && typeof rarityR.value === 'string' ? rarityR.value : null;
      const source = sourceR.exists && typeof sourceR.value === 'string' ? sourceR.value : null;
      const kind = kindR.exists && typeof kindR.value === 'string'
        ? kindR.value
        : (isSharedAura ? 'aura_book' : 'skill_book');
      const itemId = itemIdR.exists && typeof itemIdR.value === 'string'
        ? itemIdR.value
        : `${kind}:${skillId}`;
      if (itemId !== `${kind}:${skillId}`) continue;
      skills.set(skillId, Object.freeze({
        skillId,
        category: isSharedAura ? 'shared_aura' : 'branch',
        baseClass,
        hostBaseClass: baseClass === null ? null : MODULE_CLASS_TO_HOST_CLASS[baseClass],
        branchId,
        isSharedAura,
        maxLevel,
        rarity,
        source,
        kind,
        itemId,
      }));
    }
  } catch {
    return new Map();
  }
  return skills;
}

const SKILL_CANON = buildSkillCanon();

// --- 입력 검증 공통 ---

/**
 * skillId(필수) + characterClass/characterBranch 화이트리스트 +
 * 호출자 주장(bookBaseClass/bookBranchId/isSharedAura/sharedAllClasses/
 * maxLevel)과 정본 대조까지 수행한다.
 * 성공: { ok:true, skill, characterClass, characterBranch }
 * 실패: { ok:false, failure } (FAIL 객체)
 */
function resolveAccess(fields) {
  if (!fields.has('skillId')) return { ok: false, failure: FAIL('missing_skill_id') };
  const skillId = fields.get('skillId');
  if (!isStrictString(skillId, MAX_SKILL_ID_LENGTH)) {
    return { ok: false, failure: FAIL('invalid_skill_id') };
  }
  const skill = SKILL_CANON.get(skillId);
  if (!skill) return { ok: false, failure: FAIL('unknown_skill_id', skillId) };

  if (!fields.has('characterClass')) {
    return { ok: false, failure: FAIL('missing_character_class') };
  }
  // 호스트형 'ranger' 와 모듈형 'archer' 를 단일 매핑으로 정규화한다.
  const rawCharacterClass = fields.get('characterClass');
  const characterClass = isStrictString(rawCharacterClass, 32)
    ? normalizeModuleClassId(rawCharacterClass)
    : null;
  if (characterClass === null || !CLASS_CANON.classes.has(characterClass)) {
    return { ok: false, failure: FAIL('invalid_character_class') };
  }

  let characterBranch = null;
  if (fields.has('characterBranch') && fields.get('characterBranch') !== null) {
    const branch = fields.get('characterBranch');
    if (!isStrictString(branch, 32) || !CLASS_CANON.branchBaseClass.has(branch)) {
      return { ok: false, failure: FAIL('invalid_character_branch') };
    }
    if (CLASS_CANON.branchBaseClass.get(branch) !== characterClass) {
      return { ok: false, failure: FAIL('character_branch_class_mismatch', `${characterClass}!=${branch}`) };
    }
    characterBranch = branch;
  }

  // 호출자 주장은 정본과 정확히 일치할 때만 허용 (위조 거부).
  // bookBaseClass/hostBookBaseClass 는 호스트형(ranger) 표기도 허용한다.
  for (const claimKey of ['bookBaseClass', 'hostBookBaseClass', 'hostClassId']) {
    if (!fields.has(claimKey)) continue;
    const claim = fields.get(claimKey);
    const normalizedClaim = claim === null ? null : normalizeModuleClassId(claim);
    if (normalizedClaim !== skill.baseClass) {
      return { ok: false, failure: FAIL('book_class_claim_mismatch') };
    }
  }
  if (fields.has('hostCharacterClass')
    && normalizeModuleClassId(fields.get('hostCharacterClass')) !== characterClass) {
    return { ok: false, failure: FAIL('character_class_claim_mismatch') };
  }
  if (fields.has('bookBranchId') && fields.get('bookBranchId') !== skill.branchId) {
    return { ok: false, failure: FAIL('book_branch_claim_mismatch') };
  }
  if (fields.has('isSharedAura') && fields.get('isSharedAura') !== skill.isSharedAura) {
    return { ok: false, failure: FAIL('shared_aura_claim_mismatch') };
  }
  if (fields.has('sharedAllClasses') && fields.get('sharedAllClasses') !== skill.isSharedAura) {
    return { ok: false, failure: FAIL('shared_aura_claim_mismatch') };
  }
  if (fields.has('maxLevel') && fields.get('maxLevel') !== skill.maxLevel) {
    return { ok: false, failure: FAIL('max_level_claim_mismatch') };
  }

  if (!skill.isSharedAura) {
    if (characterClass !== skill.baseClass) {
      return { ok: false, failure: FAIL('wrong_class', `${characterClass}!=${skill.baseClass}`) };
    }
    if (characterBranch === null) {
      return { ok: false, failure: FAIL('promotion_required', skill.branchId) };
    }
    if (characterBranch !== skill.branchId) {
      return { ok: false, failure: FAIL('wrong_branch', `${characterBranch}!=${skill.branchId}`) };
    }
  }

  return { ok: true, skill, characterClass, characterBranch };
}

// --- 공개 함수 (기존 함수명 유지) ---

export function booksRequiredForNextLevel(currentLevel) {
  if (!isStrictIntInRange(currentLevel, 0, MAX_SKILL_LEVEL_DEFAULT)) {
    return FAIL('invalid_level');
  }
  const requiredBooks = currentLevel === 0 ? 1 : currentLevel;
  return Object.freeze({ ok: true, currentLevel, requiredBooks });
}

export function computeSkillPowerMultiplier(level) {
  if (!isStrictIntInRange(level, 1, MAX_SKILL_LEVEL_DEFAULT)) {
    return FAIL('invalid_level');
  }
  // Lv1 = 1.00, Lv2 = 1.12, ..., Lv10 = 2.08
  const multiplier = Number((1 + (level - 1) * 0.12).toFixed(2));
  return Object.freeze({ ok: true, level, multiplier });
}

export function canUseSkillBook(rawInput) {
  const snap = snapshotInput(rawInput);
  if (!snap.ok) return FAIL(snap.error);
  const access = resolveAccess(snap.fields);
  if (!access.ok) return access.failure;
  const { skill, characterClass, characterBranch } = access;
  return Object.freeze({
    ok: true,
    allowed: true,
    reason: skill.isSharedAura ? 'shared_aura_allowed' : 'class_match',
    skillId: skill.skillId,
    characterClass,
    moduleCharacterClass: characterClass,
    hostCharacterClass: MODULE_CLASS_TO_HOST_CLASS[characterClass],
    characterBranch,
    bookBaseClass: skill.baseClass,
    moduleBookBaseClass: skill.baseClass,
    hostBookBaseClass: skill.hostBaseClass,
    bookBranchId: skill.branchId,
    isSharedAura: skill.isSharedAura,
    maxLevel: skill.maxLevel,
    moduleId: MODULE_ID,
    moduleVersion: MODULE_VERSION,
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

// --- UID/원장 증거 공통 (v1.3.0: 1 UID = 1권, 스택 금지) ---

/**
 * 문자열 배열 스냅샷: own descriptor 로만 읽고 sparse/accessor/Symbol 키/
 * 커스텀 이터레이터/중복/Proxy 불일치를 거부한다 (getter 미호출).
 */
function snapshotUidArray(raw, maxLen) {
  try {
    if (!Array.isArray(raw)) return { ok: false, error: 'invalid_item_uids' };
    if (Object.getPrototypeOf(raw) !== Array.prototype) {
      return { ok: false, error: 'invalid_item_uids' };
    }
    const keys = Reflect.ownKeys(raw);
    const lenDesc = Object.getOwnPropertyDescriptor(raw, 'length');
    if (!lenDesc || 'get' in lenDesc || 'set' in lenDesc) {
      return { ok: false, error: 'accessor_property_forbidden' };
    }
    const len = lenDesc.value;
    if (!isStrictIntInRange(len, 0, maxLen)) return { ok: false, error: 'invalid_item_uids' };
    for (const key of keys) {
      if (typeof key !== 'string') return { ok: false, error: 'symbol_key_forbidden' };
      if (key !== 'length' && !/^(0|[1-9]\d*)$/.test(key)) {
        return { ok: false, error: 'invalid_item_uids' };
      }
    }
    if (keys.length !== len + 1) return { ok: false, error: 'sparse_array_forbidden' };
    const out = [];
    const seen = new Set();
    for (let i = 0; i < len; i++) {
      const desc = Object.getOwnPropertyDescriptor(raw, String(i));
      if (!desc) return { ok: false, error: 'sparse_array_forbidden' };
      if ('get' in desc || 'set' in desc) {
        return { ok: false, error: 'accessor_property_forbidden' };
      }
      if (desc.enumerable !== true) return { ok: false, error: 'invalid_item_uids' };
      if (!isBindingId(desc.value)) return { ok: false, error: 'invalid_item_uid' };
      if (seen.has(desc.value)) return { ok: false, error: 'duplicate_item_uid', detail: desc.value };
      seen.add(desc.value);
      out.push(desc.value);
    }
    const lenAgain = Object.getOwnPropertyDescriptor(raw, 'length');
    if (!lenAgain || lenAgain.value !== len) return { ok: false, error: 'proxy_or_trap_error' };
    for (let i = 0; i < len; i++) {
      const desc = Object.getOwnPropertyDescriptor(raw, String(i));
      if (!desc || desc.value !== out[i] || raw[i] !== out[i]) {
        return { ok: false, error: 'proxy_or_trap_error' };
      }
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false, error: 'proxy_or_trap_error' };
  }
}

/** 증거 객체를 정확히 allowedKeys 집합으로만 스냅샷한다. */
function snapshotExactEvidence(raw, allowedKeys) {
  const snap = snapshotInput(raw);
  if (!snap.ok) return snap;
  for (const key of snap.fields.keys()) {
    if (!allowedKeys.includes(key)) return { ok: false, error: 'unexpected_evidence_field', detail: key };
  }
  for (const key of allowedKeys) {
    if (!snap.fields.has(key)) return { ok: false, error: 'missing_evidence_field', detail: key };
  }
  return snap;
}

/** 선택적 소비 원장 배열을 읽어 중복/형식을 검사한다. 없으면 null. */
function readConsumedLedger(fields, key) {
  if (!fields.has(key) || fields.get(key) === null || fields.get(key) === undefined) {
    return { ok: true, value: null };
  }
  const snap = snapshotUidArray(fields.get(key), MAX_CONSUMED_LEDGER);
  if (!snap.ok) return { ok: false, error: snap.error === 'duplicate_item_uid' ? 'duplicate_consumed_ledger_entry' : snap.error, detail: snap.detail ?? key };
  return { ok: true, value: snap.value };
}

const APPLY_EVIDENCE_KEYS = Object.freeze([
  'accountId', 'characterId', 'skillId', 'itemId',
  'itemUids', 'ownedQty', 'observedRevision',
]);

/**
 * 호스트 원장 소유 증거 검증 (applySkillBook 필수).
 * 증거는 호스트가 자기 원장에서 구성해야 하며, 이 모듈은 내부 결속만
 * 검사한다(verified:false 유지). 증거 itemUids 는 해당 canonical item 의
 * 소유·미소비 UID 전체 목록이고 ownedQty 와 개수가 같아야 한다.
 * 제출된 UID 가 하나라도 증거에 없으면 미보유로 후보를 만들지 않는다.
 */
function validateApplyInventoryEvidence(fields, binding) {
  if (!fields.has('inventoryEvidence')) {
    return { ok: false, failure: FAIL('missing_inventory_evidence') };
  }
  const snap = snapshotExactEvidence(fields.get('inventoryEvidence'), APPLY_EVIDENCE_KEYS);
  if (!snap.ok) return { ok: false, failure: FAIL(snap.error, snap.detail ?? null) };
  const ev = snap.fields;
  if (ev.get('accountId') !== binding.accountId) {
    return { ok: false, failure: FAIL('inventory_evidence_account_mismatch') };
  }
  if (ev.get('characterId') !== binding.characterId) {
    return { ok: false, failure: FAIL('inventory_evidence_character_mismatch') };
  }
  if (ev.get('skillId') !== binding.skillId) {
    return { ok: false, failure: FAIL('inventory_evidence_skill_mismatch') };
  }
  if (ev.get('itemId') !== binding.itemId) {
    return { ok: false, failure: FAIL('inventory_evidence_item_mismatch', binding.itemId) };
  }
  if (ev.get('observedRevision') !== binding.expectedRevision) {
    return { ok: false, failure: FAIL('inventory_evidence_revision_mismatch') };
  }
  const ownedSnap = snapshotUidArray(ev.get('itemUids'), MAX_OWNED_EVIDENCE_UIDS);
  if (!ownedSnap.ok) return { ok: false, failure: FAIL(ownedSnap.error, ownedSnap.detail ?? null) };
  const ownedItemUids = ownedSnap.value;
  const ownedQty = ev.get('ownedQty');
  if (!isStrictIntInRange(ownedQty, 0, MAX_OWNED_EVIDENCE_UIDS)
    || ownedQty !== ownedItemUids.length) {
    return { ok: false, failure: FAIL('inventory_evidence_qty_mismatch', { ownedQty, ownedUidCount: ownedItemUids.length }) };
  }
  if (ownedQty < binding.booksQty) {
    return { ok: false, failure: FAIL('insufficient_inventory', { ownedQty, booksQty: binding.booksQty }) };
  }
  const ownedSet = new Set(ownedItemUids);
  for (const uid of binding.itemUids) {
    if (!ownedSet.has(uid)) {
      return { ok: false, failure: FAIL('item_not_owned', uid) };
    }
  }
  return { ok: true, ownedItemUids, ownedQty };
}

export function applySkillBook(rawInput) {
  const snap = snapshotInput(rawInput);
  if (!snap.ok) return FAIL(snap.error);
  const fields = snap.fields;

  const access = resolveAccess(fields);
  if (!access.ok) return access.failure;
  const { skill, characterClass, characterBranch } = access;
  const maxLevel = skill.maxLevel;
  const hostCharacterClass = MODULE_CLASS_TO_HOST_CLASS[characterClass];

  // 호스트 CAS 결속 필드 (itemUid 단수는 1권일 때만 허용되는 별칭)
  for (const key of ['txId', 'accountId', 'characterId']) {
    if (!fields.has(key) || !isBindingId(fields.get(key))) {
      return FAIL(`invalid_${key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}`);
    }
  }
  const txId = fields.get('txId');
  const accountId = fields.get('accountId');
  const characterId = fields.get('characterId');

  if (!fields.has('expectedRevision')) return FAIL('missing_expected_revision');
  const expectedRevision = fields.get('expectedRevision');
  if (!isStrictIntInRange(expectedRevision, 0, MAX_REVISION - 1)) {
    return FAIL('invalid_expected_revision');
  }
  if (fields.has('revision') && fields.get('revision') !== expectedRevision) {
    return FAIL('revision_claim_mismatch');
  }

  const currentLevel = fields.has('currentLevel') ? fields.get('currentLevel') : 0;
  const storedDuplicates = fields.has('storedDuplicates') ? fields.get('storedDuplicates') : 0;

  if (!isStrictIntInRange(currentLevel, 0, MAX_SKILL_LEVEL_DEFAULT)) {
    return FAIL('invalid_current_level');
  }
  if (currentLevel > maxLevel) return FAIL('invalid_level_state');
  if (!isStrictIntInRange(storedDuplicates, 0, MAX_STORED_DUPLICATES)) {
    return FAIL('invalid_stored_duplicates');
  }
  // 이미 만렙이면 어떤 UID/증거를 내도 재투입을 거부한다 (소비 0).
  if (currentLevel === maxLevel) return FAIL('already_max_level', maxLevel);
  // 정상 전이 불가능 상태 차단: level<max 인 한 dup < max(1,level).
  if (storedDuplicates >= Math.max(1, currentLevel)) {
    return FAIL('unreachable_level_state', { currentLevel, storedDuplicates, maxLevel });
  }

  // --- 1 UID = 1권 계약: 제출 UID 개수와 booksQty 가 정확히 같아야 한다 ---
  let presentedUids = null;
  if (fields.has('itemUids') && fields.get('itemUids') !== null
    && fields.get('itemUids') !== undefined) {
    const uidSnap = snapshotUidArray(fields.get('itemUids'), MAX_BOOKS_QTY);
    if (!uidSnap.ok) return FAIL(uidSnap.error, uidSnap.detail ?? null);
    presentedUids = uidSnap.value;
  }
  let singleUid = null;
  if (fields.has('itemUid') && fields.get('itemUid') !== null
    && fields.get('itemUid') !== undefined) {
    if (!isBindingId(fields.get('itemUid'))) return FAIL('invalid_item_uid');
    singleUid = fields.get('itemUid');
  }
  // 스택 주장 차단: 단일 UID 에 qty>1 을 실은 책은 존재하지 않는다.
  for (const stackKey of ['stackQty', 'itemQty']) {
    if (fields.has(stackKey) && fields.get(stackKey) !== 1) {
      return FAIL('book_stack_not_allowed', { [stackKey]: fields.get(stackKey), contract: BOOK_UID_CONTRACT.contract });
    }
  }
  let booksQty;
  if (fields.has('booksQty') && fields.get('booksQty') !== undefined) {
    booksQty = fields.get('booksQty');
    if (!isStrictIntInRange(booksQty, 1, MAX_BOOKS_QTY)) {
      return FAIL('invalid_books_qty');
    }
  } else if (presentedUids !== null) {
    booksQty = presentedUids.length;
    if (!isStrictIntInRange(booksQty, 1, MAX_BOOKS_QTY)) {
      return FAIL('invalid_books_qty');
    }
  } else {
    booksQty = 1;
  }
  if (presentedUids === null) {
    if (singleUid !== null && booksQty === 1) {
      presentedUids = [singleUid];
    } else if (singleUid !== null) {
      // 반례 차단: itemUid 하나에 booksQty=100 을 실을 수 없다.
      return FAIL('item_uid_count_mismatch', {
        booksQty,
        itemUidCount: 1,
        contract: BOOK_UID_CONTRACT.contract,
      });
    } else {
      return FAIL('missing_item_uids', { booksQty, contract: BOOK_UID_CONTRACT.contract });
    }
  }
  if (presentedUids.length !== booksQty) {
    return FAIL('item_uid_count_mismatch', {
      booksQty,
      itemUidCount: presentedUids.length,
      contract: BOOK_UID_CONTRACT.contract,
    });
  }
  if (singleUid !== null && !presentedUids.includes(singleUid)) {
    return FAIL('item_uid_mismatch', singleUid);
  }
  if (presentedUids.includes(txId)) return FAIL('tx_id_item_uid_collision', txId);

  const canonicalItemId = skill.itemId;
  if (fields.has('itemId') && fields.get('itemId') !== canonicalItemId) {
    return FAIL('item_id_claim_mismatch', canonicalItemId);
  }

  // 이전 상태/권수 CAS 대조 (호출자가 권위 기대값을 준 경우)
  if (fields.has('expectedCurrentLevel') && fields.get('expectedCurrentLevel') !== currentLevel) {
    return FAIL('previous_level_cas_mismatch');
  }
  if (fields.has('expectedStoredDuplicates') && fields.get('expectedStoredDuplicates') !== storedDuplicates) {
    return FAIL('previous_duplicates_cas_mismatch');
  }
  if (fields.has('expectedBooksQty') && fields.get('expectedBooksQty') !== booksQty) {
    return FAIL('books_qty_cas_mismatch');
  }

  // --- 호스트 원장 소유 증거 (필수): 미보유/수량 부족이면 후보 없음 ---
  const evidence = validateApplyInventoryEvidence(fields, {
    accountId,
    characterId,
    skillId: skill.skillId,
    itemId: canonicalItemId,
    expectedRevision,
    booksQty,
    itemUids: presentedUids,
  });
  if (!evidence.ok) return evidence.failure;
  // 구 inventoryQty 주장은 증거 ownedQty 와 같을 때만 허용한다.
  for (const key of ['inventoryQty', 'actualInventoryQty']) {
    if (!fields.has(key)) continue;
    const inv = fields.get(key);
    if (!isStrictIntInRange(inv, 0, MAX_OWNED_EVIDENCE_UIDS)) {
      return FAIL('invalid_inventory_qty');
    }
    if (inv < booksQty) return FAIL('insufficient_inventory', { inventoryQty: inv, booksQty });
    if (inv !== evidence.ownedQty) return FAIL('inventory_qty_claim_mismatch', { inventoryQty: inv, ownedQty: evidence.ownedQty });
  }
  // 이미 소비된 UID/tx 재사용 차단 (호스트 소비 원장 대조)
  const consumedUids = readConsumedLedger(fields, 'consumedItemUids');
  if (!consumedUids.ok) return FAIL(consumedUids.error, consumedUids.detail ?? null);
  if (consumedUids.value !== null) {
    for (const uid of presentedUids) {
      if (consumedUids.value.includes(uid)) return FAIL('item_already_consumed', uid);
    }
  }
  const consumedTxs = readConsumedLedger(fields, 'consumedTxIds');
  if (!consumedTxs.ok) return FAIL(consumedTxs.error, consumedTxs.detail ?? null);
  if (consumedTxs.value !== null && consumedTxs.value.includes(txId)) {
    return FAIL('duplicate_tx_id', txId);
  }

  // --- 강화 시뮬레이션: 만렙 초과분은 소비하지 않고 반환한다 ---
  let level = currentLevel;
  let dup = storedDuplicates;
  let remaining = booksQty;
  let leveledUp = 0;

  if (level === 0) {
    level = 1;
    remaining -= 1;
  }
  while (level < maxLevel) {
    const needed = level - dup;
    if (remaining < needed) break;
    remaining -= needed;
    dup = 0;
    level += 1;
    leveledUp += 1;
  }
  let booksReturned = 0;
  let returnReason = null;
  if (level === maxLevel) {
    // 만렙 도달 후 남은 책은 dup 로 잠그지 않는다: 전량 미소비 반환,
    // storedDuplicates 는 0 으로 닫는다 (재투입은 already_max_level).
    booksReturned = remaining;
    remaining = 0;
    dup = 0;
    if (booksReturned > 0) returnReason = 'max_level_excess';
  } else {
    dup += remaining;
    remaining = 0;
    if (dup > MAX_STORED_DUPLICATES) {
      booksReturned = dup - MAX_STORED_DUPLICATES;
      dup = MAX_STORED_DUPLICATES;
      returnReason = 'stored_duplicate_cap';
    }
  }
  const booksConsumed = booksQty - booksReturned;
  // 제출 순서 앞쪽 booksConsumed 개만 소비하고 나머지는 그대로 반환한다.
  const consumedItemUids = Object.freeze(presentedUids.slice(0, booksConsumed));
  const returnedItemUids = Object.freeze(presentedUids.slice(booksConsumed));
  const frozenItemUids = Object.freeze([...presentedUids]);
  const nextRevision = expectedRevision + 1;
  const power = computeSkillPowerMultiplier(level);
  const action = currentLevel === 0
    ? 'learned'
    : (leveledUp > 0 ? 'upgraded' : 'stored_duplicate');

  const state = Object.freeze({
    skillId: skill.skillId,
    itemId: canonicalItemId,
    characterClass,
    moduleCharacterClass: characterClass,
    hostCharacterClass,
    characterBranch,
    bookBaseClass: skill.baseClass,
    hostBookBaseClass: skill.hostBaseClass,
    bookBranchId: skill.branchId,
    isSharedAura: skill.isSharedAura,
    maxLevel,
    currentLevel: level,
    storedDuplicates: dup,
    accountId,
    characterId,
    revision: nextRevision,
    expectedRevision: nextRevision,
  });

  const hostCasCandidate = Object.freeze({
    type: 'APPLY_SKILL_BOOK',
    moduleId: MODULE_ID,
    moduleVersion: MODULE_VERSION,
    accountId,
    characterId,
    itemUid: frozenItemUids[0],
    itemUids: frozenItemUids,
    consumedItemUids,
    returnedItemUids,
    uidContract: BOOK_UID_CONTRACT.contract,
    stackAllowed: false,
    txId,
    expectedRevision,
    nextRevision,
    skillId: skill.skillId,
    characterClass,
    moduleCharacterClass: characterClass,
    hostCharacterClass,
    characterBranch,
    bookBaseClass: skill.baseClass,
    hostBookBaseClass: skill.hostBaseClass,
    bookBranchId: skill.branchId,
    isSharedAura: skill.isSharedAura,
    maxLevel,
    action,
    itemId: canonicalItemId,
    previousLevel: currentLevel,
    expectedPreviousLevel: currentLevel,
    previousStoredDuplicates: storedDuplicates,
    expectedPreviousStoredDuplicates: storedDuplicates,
    expectedBooksQty: booksQty,
    requiresInventoryCas: true,
    inventoryEvidence: Object.freeze({
      accountId,
      characterId,
      skillId: skill.skillId,
      itemId: canonicalItemId,
      ownedQty: evidence.ownedQty,
      observedRevision: expectedRevision,
    }),
    newLevel: level,
    leveledUp,
    storedDuplicates: dup,
    overflowBooks: booksReturned,
    booksQty,
    booksConsumed,
    booksReturned,
    returnReason,
    state,
    applied: false,
    verified: false,
    requiresHostCas: true,
  });

  return Object.freeze({
    ok: true,
    action,
    skillId: skill.skillId,
    characterClass,
    moduleCharacterClass: characterClass,
    hostCharacterClass,
    characterBranch,
    bookBaseClass: skill.baseClass,
    hostBookBaseClass: skill.hostBaseClass,
    bookBranchId: skill.branchId,
    isSharedAura: skill.isSharedAura,
    itemId: canonicalItemId,
    previousLevel: currentLevel,
    previousStoredDuplicates: storedDuplicates,
    newLevel: level,
    leveledUp,
    maxLevel,
    storedDuplicates: dup,
    overflowBooks: booksReturned,
    booksQty,
    booksConsumed,
    booksReturned,
    returnReason,
    nextLevelRequiredBooks: level < maxLevel ? level : 0,
    powerMultiplier: power.ok ? power.multiplier : null,
    accountId,
    characterId,
    itemUid: frozenItemUids[0],
    itemUids: frozenItemUids,
    consumedItemUids,
    returnedItemUids,
    uidContract: BOOK_UID_CONTRACT.contract,
    stackAllowed: false,
    ownedQty: evidence.ownedQty,
    txId,
    expectedRevision,
    nextRevision,
    state,
    hostCasCandidate,
    moduleId: MODULE_ID,
    moduleVersion: MODULE_VERSION,
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

// --- 선택권 전환 (v1.3.0 P1-2: 1 UID · 1권 · 1회) ---

const REDEEM_INPUT_KEYS = Object.freeze([
  'itemUid', 'txId', 'receiptId', 'accountId', 'characterId',
  'expectedRevision', 'revision',
  'choiceItemId', 'itemId', 'skillId', 'selectedSkillId', 'selectedItemId',
  'qty', 'stackQty', 'rarity',
  'characterClass', 'characterBranch',
  'inventoryEvidence',
  'consumedTxIds', 'consumedReceiptIds', 'consumedChoiceItemUids',
]);

const REDEEM_EVIDENCE_KEYS = Object.freeze([
  'accountId', 'characterId', 'itemId', 'itemUid',
  'qty', 'ownedQty', 'observedRevision', 'consumed',
]);

function resolveChoiceItem(itemId) {
  if (!isStrictString(itemId, MAX_SKILL_ID_LENGTH)) return null;
  if (Object.prototype.hasOwnProperty.call(SKILL_BOOK_CHOICE_CATALOG, itemId)) {
    return SKILL_BOOK_CHOICE_CATALOG[itemId];
  }
  if (Object.prototype.hasOwnProperty.call(SKILL_BOOK_CHOICE_BY_LEGACY_ITEM_ID, itemId)) {
    return SKILL_BOOK_CHOICE_BY_LEGACY_ITEM_ID[itemId];
  }
  return null;
}

/**
 * 등급 선택권(book_common/book_uncommon 또는
 * skill_book_choice:common|uncommon) 1권을 정본 등급의 선택 스킬
 * canonical 책(skill_book:<skillId>)으로 바꾸는 CAS 후보를 만든다.
 *
 * 계약 (1 UID · 1권 · 1회):
 * - 입력 itemUid 는 선택권 책 정확히 1권의 UID 다 (스택/qty>1 거부).
 * - 호스트 원장 증거 inventoryEvidence 가 그 UID 의 소유·미소비·
 *   qty=1·ownedQty>=1 을 expectedRevision 시점으로 증명해야 한다.
 * - 선택 스킬은 선택권 등급과 정확히 같은 등급의 상점 갈래 스킬만
 *   허용한다 (오라/드랍 등급/타 등급 거부). 직업 제한은 학습
 *   (applySkillBook) 단계에서 걸리며, 전환 자체는 계정 단위라
 *   타 직업 스킬 선택 후 공유 창고로 넘기는 흐름을 막지 않는다.
 * - 후보는 선택권 UID 소비 + 같은 UID 의 canonical 책 생산 +
 *   receiptId 영수증을 원자적으로 결속한다. 호스트는 CAS 로
 *   UID 가 아직 선택권·미소비인지, txId/receiptId/UID 가 소비
 *   원장에 없는지 확인한 뒤 정확히 한 번만 적용해야 한다.
 * - 반환은 후보일 뿐 applied:false · verified:false 다.
 */
export function redeemSkillBookChoice(rawInput) {
  const snap = snapshotInput(rawInput);
  if (!snap.ok) return FAIL(snap.error);
  const fields = snap.fields;
  for (const key of fields.keys()) {
    if (!REDEEM_INPUT_KEYS.includes(key)) return FAIL('unexpected_field', key);
  }

  for (const key of ['itemUid', 'txId', 'receiptId', 'accountId', 'characterId']) {
    if (!fields.has(key) || !isBindingId(fields.get(key))) {
      return FAIL(`invalid_${key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}`);
    }
  }
  const itemUid = fields.get('itemUid');
  const txId = fields.get('txId');
  const receiptId = fields.get('receiptId');
  const accountId = fields.get('accountId');
  const characterId = fields.get('characterId');
  if (txId === receiptId || txId === itemUid || receiptId === itemUid) {
    return FAIL('receipt_id_collision');
  }

  if (!fields.has('expectedRevision')) return FAIL('missing_expected_revision');
  const expectedRevision = fields.get('expectedRevision');
  if (!isStrictIntInRange(expectedRevision, 0, MAX_REVISION - 1)) {
    return FAIL('invalid_expected_revision');
  }
  if (fields.has('revision') && fields.get('revision') !== expectedRevision) {
    return FAIL('revision_claim_mismatch');
  }

  // 1권 계약: qty/stackQty 는 1만 허용한다.
  if (fields.has('qty') && fields.get('qty') !== 1) {
    return FAIL('choice_qty_must_be_one', { qty: fields.get('qty'), contract: BOOK_UID_CONTRACT.contract });
  }
  if (fields.has('stackQty') && fields.get('stackQty') !== 1) {
    return FAIL('book_stack_not_allowed', { stackQty: fields.get('stackQty'), contract: BOOK_UID_CONTRACT.contract });
  }

  // 선택권 해석: choiceItemId / itemId 별칭이 서로 어긋나면 거부.
  const choiceFromChoiceKey = fields.has('choiceItemId')
    ? resolveChoiceItem(fields.get('choiceItemId'))
    : null;
  const choiceFromItemKey = fields.has('itemId')
    ? resolveChoiceItem(fields.get('itemId'))
    : null;
  if (fields.has('choiceItemId') && choiceFromChoiceKey === null) {
    return FAIL('unknown_choice_item_id', fields.get('choiceItemId'));
  }
  if (fields.has('itemId') && choiceFromItemKey === null) {
    return FAIL('unknown_choice_item_id', fields.get('itemId'));
  }
  if (choiceFromChoiceKey !== null && choiceFromItemKey !== null
    && choiceFromChoiceKey.itemId !== choiceFromItemKey.itemId) {
    return FAIL('choice_item_id_mismatch');
  }
  const choice = choiceFromChoiceKey ?? choiceFromItemKey;
  if (choice === null) return FAIL('missing_choice_item_id');
  if (fields.has('rarity') && fields.get('rarity') !== choice.rarity) {
    return FAIL('rarity_claim_mismatch', choice.rarity);
  }

  // 선택 스킬 해석: skillId / selectedSkillId / selectedItemId 일치 필수.
  const skillIdClaim = fields.has('selectedSkillId')
    ? fields.get('selectedSkillId')
    : fields.has('skillId') ? fields.get('skillId') : null;
  if (fields.has('selectedSkillId') && fields.has('skillId')
    && fields.get('selectedSkillId') !== fields.get('skillId')) {
    return FAIL('selected_skill_id_mismatch');
  }
  // selectedItemId 단독 지정도 허용한다: skill_book:<skillId> 에서 도출.
  let derivedSkillId = skillIdClaim;
  if (derivedSkillId === null && fields.has('selectedItemId')) {
    const selectedItemId = fields.get('selectedItemId');
    if (isStrictString(selectedItemId, MAX_SKILL_ID_LENGTH + 16)
      && selectedItemId.startsWith('skill_book:')) {
      derivedSkillId = selectedItemId.slice('skill_book:'.length);
    }
  }
  if (derivedSkillId === null) return FAIL('missing_selected_skill_id');
  if (!isStrictString(derivedSkillId, MAX_SKILL_ID_LENGTH)) {
    return FAIL('invalid_skill_id');
  }
  const skill = SKILL_CANON.get(derivedSkillId);
  if (!skill) return FAIL('unknown_skill_id', derivedSkillId);
  if (fields.has('selectedItemId') && fields.get('selectedItemId') !== skill.itemId) {
    return FAIL('selected_item_id_mismatch', skill.itemId);
  }
  // 정본 등급/스킬 선택: 같은 등급의 상점 갈래 스킬만 허용한다.
  if (skill.isSharedAura || skill.category !== 'branch' || skill.source !== 'shop') {
    return FAIL('choice_skill_not_selectable', skill.skillId);
  }
  if (skill.rarity !== choice.rarity) {
    return FAIL('choice_rarity_mismatch', { choiceRarity: choice.rarity, skillRarity: skill.rarity });
  }
  const canonicalItem = Object.prototype.hasOwnProperty.call(SKILL_ITEM_CATALOG, skill.skillId)
    ? SKILL_ITEM_CATALOG[skill.skillId]
    : null;
  if (canonicalItem === null || canonicalItem.itemId !== skill.itemId) {
    return FAIL('unknown_skill_id', skill.skillId);
  }

  // 선택자 직업 표기는 기록용으로만 정규화 검증한다 (전환 자체는 계정 단위).
  let characterClass = null;
  if (fields.has('characterClass') && fields.get('characterClass') !== null) {
    characterClass = normalizeModuleClassId(fields.get('characterClass'));
    if (characterClass === null) return FAIL('invalid_character_class');
  }
  let characterBranch = null;
  if (fields.has('characterBranch') && fields.get('characterBranch') !== null) {
    const branch = fields.get('characterBranch');
    if (!isStrictString(branch, 32) || !CLASS_CANON.branchBaseClass.has(branch)) {
      return FAIL('invalid_character_branch');
    }
    if (characterClass !== null
      && CLASS_CANON.branchBaseClass.get(branch) !== characterClass) {
      return FAIL('character_branch_class_mismatch');
    }
    characterBranch = branch;
  }

  // 호스트 원장 증거: 이 UID 1권 소유·미소비 증명 (필수).
  if (!fields.has('inventoryEvidence')) return FAIL('missing_inventory_evidence');
  const evSnap = snapshotExactEvidence(fields.get('inventoryEvidence'), REDEEM_EVIDENCE_KEYS);
  if (!evSnap.ok) return FAIL(evSnap.error, evSnap.detail ?? null);
  const ev = evSnap.fields;
  if (ev.get('accountId') !== accountId) return FAIL('inventory_evidence_account_mismatch');
  if (ev.get('characterId') !== characterId) return FAIL('inventory_evidence_character_mismatch');
  const evidenceChoice = resolveChoiceItem(ev.get('itemId'));
  if (evidenceChoice === null || evidenceChoice.itemId !== choice.itemId) {
    return FAIL('inventory_evidence_item_mismatch', choice.itemId);
  }
  if (ev.get('itemUid') !== itemUid) return FAIL('inventory_evidence_item_uid_mismatch');
  // qty=1 은 이 UID 1권, ownedQty 는 소유 선택권 총수라 >=1 이면 된다
  // (2개 소유 시 전환이 막히던 v1.3.0 경계 수정).
  if (ev.get('qty') !== 1
    || !isStrictIntInRange(ev.get('ownedQty'), 1, MAX_OWNED_EVIDENCE_UIDS)) {
    return FAIL('inventory_evidence_qty_mismatch', { qty: ev.get('qty'), ownedQty: ev.get('ownedQty') });
  }
  if (ev.get('observedRevision') !== expectedRevision) {
    return FAIL('inventory_evidence_revision_mismatch');
  }
  if (ev.get('consumed') !== false) return FAIL('choice_already_consumed', itemUid);

  // 1회성: 소비 원장에 tx/영수증/선택권 UID 가 이미 있으면 거부.
  const consumedTxs = readConsumedLedger(fields, 'consumedTxIds');
  if (!consumedTxs.ok) return FAIL(consumedTxs.error, consumedTxs.detail ?? null);
  if (consumedTxs.value !== null && consumedTxs.value.includes(txId)) {
    return FAIL('duplicate_tx_id', txId);
  }
  const consumedReceipts = readConsumedLedger(fields, 'consumedReceiptIds');
  if (!consumedReceipts.ok) return FAIL(consumedReceipts.error, consumedReceipts.detail ?? null);
  if (consumedReceipts.value !== null && consumedReceipts.value.includes(receiptId)) {
    return FAIL('receipt_already_consumed', receiptId);
  }
  const consumedChoices = readConsumedLedger(fields, 'consumedChoiceItemUids');
  if (!consumedChoices.ok) return FAIL(consumedChoices.error, consumedChoices.detail ?? null);
  if (consumedChoices.value !== null && consumedChoices.value.includes(itemUid)) {
    return FAIL('choice_already_consumed', itemUid);
  }

  const nextRevision = expectedRevision + 1;
  const receipt = Object.freeze({
    receiptId,
    txId,
    accountId,
    characterId,
    choiceItemUid: itemUid,
    choiceItemId: choice.itemId,
    legacyChoiceItemId: choice.legacyItemId,
    consumedQty: 1,
    selectedSkillId: skill.skillId,
    selectedItemId: skill.itemId,
    producedItemUid: itemUid,
    producedQty: 1,
    rarity: choice.rarity,
    expectedRevision,
    nextRevision,
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
  const producedItem = Object.freeze({
    itemUid,
    itemId: skill.itemId,
    kind: skill.kind,
    skillId: skill.skillId,
    qty: 1,
    baseClass: skill.baseClass,
    hostBaseClass: skill.hostBaseClass,
    branchId: skill.branchId,
    rarity: skill.rarity,
  });
  const hostCasCandidate = Object.freeze({
    type: 'REDEEM_SKILL_BOOK_CHOICE',
    moduleId: MODULE_ID,
    moduleVersion: MODULE_VERSION,
    accountId,
    characterId,
    characterClass,
    hostCharacterClass: characterClass === null ? null : MODULE_CLASS_TO_HOST_CLASS[characterClass],
    characterBranch,
    itemUid,
    txId,
    receiptId,
    expectedRevision,
    nextRevision,
    uidContract: BOOK_UID_CONTRACT.contract,
    stackAllowed: false,
    consumes: Object.freeze({
      itemUid,
      itemId: choice.itemId,
      legacyItemId: choice.legacyItemId,
      kind: choice.kind,
      skillId: null,
      qty: 1,
    }),
    produces: producedItem,
    canonicalItem,
    receipt,
    requiresInventoryCas: true,
    exactlyOnce: true,
    applied: false,
    verified: false,
    requiresHostCas: true,
  });

  return Object.freeze({
    ok: true,
    action: 'choice_redeemed',
    accountId,
    characterId,
    characterClass,
    hostCharacterClass: characterClass === null ? null : MODULE_CLASS_TO_HOST_CLASS[characterClass],
    characterBranch,
    itemUid,
    txId,
    receiptId,
    expectedRevision,
    nextRevision,
    choiceItemId: choice.itemId,
    legacyChoiceItemId: choice.legacyItemId,
    choiceKind: choice.kind,
    rarity: choice.rarity,
    skillId: skill.skillId,
    selectedSkillId: skill.skillId,
    itemId: skill.itemId,
    selectedItemId: skill.itemId,
    kind: skill.kind,
    baseClass: skill.baseClass,
    hostBaseClass: skill.hostBaseClass,
    branchId: skill.branchId,
    qty: 1,
    consumedQty: 1,
    producedQty: 1,
    producedItem,
    canonicalItem,
    receipt,
    uidContract: BOOK_UID_CONTRACT.contract,
    stackAllowed: false,
    hostCasCandidate,
    moduleId: MODULE_ID,
    moduleVersion: MODULE_VERSION,
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

/** redeemSkillBookChoice 별칭 (전환이라는 이름으로 찾는 호출자용). */
export const convertSkillBookChoice = redeemSkillBookChoice;
