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
 * - applySkillBook은 itemUid·txId·expectedRevision·accountId·
 *   characterId에 결속된 hostCasCandidate만 반환한다
 *   (applied:false · verified:false · requiresHostCas:true).
 *   실제 소비/적용/정확히-한번 보장은 호스트 CAS의 몫이다.
 * - 도달 불가능 상태 차단: 정상 전이 후에는 (level=max) 이거나
 *   storedDuplicates < max(1,currentLevel) 이다 (Lv0이면 dup=0).
 *   이를 어긴 입력(예: Lv0+dup1000)은 위조/불가능 상태로 거부한다.
 * - 후보는 previousLevel/previousStoredDuplicates/booksQty 를
 *   expected* CAS 기대값으로 결속한다. 호스트는 권위 상태의 이전
 *   level/dup 과 실제 재고(책 수량)가 후보 기대값과 정확히 일치할
 *   때만 적용해야 한다. 호출자가 expectedCurrentLevel/
 *   expectedStoredDuplicates/expectedBooksQty/inventoryQty 를 주면
 *   여기서도 대조한다. itemId 를 주면 정본
 *   skill_book:<skillId>/aura_book:<skillId> 와 일치해야 한다.
 * - storedDuplicates 상한은 1000이다. 초과분은 클램프하고
 *   overflowBooks/booksReturned로 보고하며, 그만큼은 소비하지 않은
 *   것으로 booksConsumed에 반영한다. 반환 state는 상한을 넘지 않아
 *   그대로 재투입할 수 있다.
 * - 모든 수치는 안전 상한 안에서만 허용한다.
 * - 입력은 own data descriptor 스냅샷으로만 읽는다. getter는 호출하지
 *   않고 거부하며, Proxy 트랩 예외·revoked Proxy는 fail-closed다.
 */

import { SKILL_CATALOG } from './skill_catalog_65_v1.mjs';
import { BASE_CLASSES, PROMOTION_BRANCHES } from './job_promotion_tree_v1.mjs';

export const MODULE_ID = 'skill_book_rules_v1';
export const MODULE_VERSION = '1.2.0';
export const MAX_REVISION = 1_000_000_000;
export const MAX_SKILL_LEVEL_DEFAULT = 10;
export const MAX_SKILL_LEVEL_RARE = 5;
export const MAX_STORED_DUPLICATES = 1000;
export const MAX_BOOKS_QTY = 100;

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

      skills.set(skillId, Object.freeze({
        skillId,
        category: isSharedAura ? 'shared_aura' : 'branch',
        baseClass,
        branchId,
        isSharedAura,
        maxLevel,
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
  const characterClass = fields.get('characterClass');
  if (!isStrictString(characterClass, 32) || !CLASS_CANON.classes.has(characterClass)) {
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

  // 호출자 주장은 정본과 정확히 일치할 때만 허용 (위조 거부)
  if (fields.has('bookBaseClass') && fields.get('bookBaseClass') !== skill.baseClass) {
    return { ok: false, failure: FAIL('book_class_claim_mismatch') };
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
    characterBranch,
    bookBaseClass: skill.baseClass,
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

export function applySkillBook(rawInput) {
  const snap = snapshotInput(rawInput);
  if (!snap.ok) return FAIL(snap.error);
  const fields = snap.fields;

  const access = resolveAccess(fields);
  if (!access.ok) return access.failure;
  const { skill, characterClass, characterBranch } = access;
  const maxLevel = skill.maxLevel;

  // 호스트 CAS 결속 필드 (전부 필수)
  for (const key of ['itemUid', 'txId', 'accountId', 'characterId']) {
    if (!fields.has(key) || !isBindingId(fields.get(key))) {
      return FAIL(`invalid_${key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}`);
    }
  }
  const itemUid = fields.get('itemUid');
  const txId = fields.get('txId');
  const accountId = fields.get('accountId');
  const characterId = fields.get('characterId');

  if (!fields.has('expectedRevision')) return FAIL('missing_expected_revision');
  const expectedRevision = fields.get('expectedRevision');
  if (!isStrictIntInRange(expectedRevision, 0, MAX_REVISION - 1)) {
    return FAIL('invalid_expected_revision');
  }
  // revision을 함께 주장하면 expectedRevision과 같아야 한다
  if (fields.has('revision') && fields.get('revision') !== expectedRevision) {
    return FAIL('revision_claim_mismatch');
  }

  const currentLevel = fields.has('currentLevel') ? fields.get('currentLevel') : 0;
  const storedDuplicates = fields.has('storedDuplicates') ? fields.get('storedDuplicates') : 0;
  const booksQty = fields.has('booksQty') ? fields.get('booksQty') : 1;

  if (!isStrictIntInRange(currentLevel, 0, MAX_SKILL_LEVEL_DEFAULT)) {
    return FAIL('invalid_current_level');
  }
  if (currentLevel > maxLevel) return FAIL('invalid_level_state');
  if (!isStrictIntInRange(storedDuplicates, 0, MAX_STORED_DUPLICATES)) {
    return FAIL('invalid_stored_duplicates');
  }
  if (!isStrictIntInRange(booksQty, 1, MAX_BOOKS_QTY)) {
    return FAIL('invalid_books_qty');
  }
  if (currentLevel === maxLevel) return FAIL('already_max_level', maxLevel);
  // 정상 전이 불가능 상태 차단: 자동 강화 루프를 거친 상태는
  // level<max 인 한 dup < max(1,level) 을 만족한다(Lv0 => dup=0).
  // Lv0+dup1000 같은 입력은 어떤 정상 전이로도 도달할 수 없다.
  if (storedDuplicates >= Math.max(1, currentLevel)) {
    return FAIL('unreachable_level_state', { currentLevel, storedDuplicates, maxLevel });
  }
  // 이전 상태/실제 재고 CAS 대조 (호출자가 권위 기대값을 준 경우)
  if (fields.has('expectedCurrentLevel') && fields.get('expectedCurrentLevel') !== currentLevel) {
    return FAIL('previous_level_cas_mismatch');
  }
  if (fields.has('expectedStoredDuplicates') && fields.get('expectedStoredDuplicates') !== storedDuplicates) {
    return FAIL('previous_duplicates_cas_mismatch');
  }
  if (fields.has('expectedBooksQty') && fields.get('expectedBooksQty') !== booksQty) {
    return FAIL('books_qty_cas_mismatch');
  }
  for (const key of ['inventoryQty', 'actualInventoryQty']) {
    if (fields.has(key)) {
      const inv = fields.get(key);
      if (!isStrictIntInRange(inv, 0, MAX_STORED_DUPLICATES + MAX_BOOKS_QTY)) {
        return FAIL('invalid_inventory_qty');
      }
      if (inv < booksQty) return FAIL('insufficient_inventory', { inventoryQty: inv, booksQty });
    }
  }
  const canonicalItemId = `${skill.isSharedAura ? 'aura_book' : 'skill_book'}:${skill.skillId}`;
  if (fields.has('itemId') && fields.get('itemId') !== canonicalItemId) {
    return FAIL('item_id_claim_mismatch', canonicalItemId);
  }

  let level = currentLevel;
  let dup = storedDuplicates;
  let remaining = booksQty;
  let leveledUp = 0;

  if (level === 0) {
    // 최초 습득: 책 1권 소비 (booksQty >= 1 보장)
    level = 1;
    remaining -= 1;
  }
  dup += remaining;

  while (level < maxLevel && dup >= level) {
    dup -= level;
    level += 1;
    leveledUp += 1;
  }

  // storedDuplicates 상한 1000: 초과분은 클램프하고 overflow로 보고한다.
  // overflow만큼은 소비하지 않은 것으로 처리해 호스트가 아이템을
  // 그만큼 남기거나 돌려줄 수 있게 한다.
  let overflowBooks = 0;
  if (dup > MAX_STORED_DUPLICATES) {
    overflowBooks = dup - MAX_STORED_DUPLICATES;
    dup = MAX_STORED_DUPLICATES;
  }
  const booksConsumed = booksQty - overflowBooks;
  const nextRevision = expectedRevision + 1;
  const power = computeSkillPowerMultiplier(level);
  const action = currentLevel === 0
    ? 'learned'
    : (leveledUp > 0 ? 'upgraded' : 'stored_duplicate');

  // 재투입 가능한 상태 (txId/itemUid는 재사용 방지를 위해 포함하지 않음)
  const state = Object.freeze({
    skillId: skill.skillId,
    itemId: canonicalItemId,
    characterClass,
    characterBranch,
    bookBaseClass: skill.baseClass,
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
    itemUid,
    txId,
    expectedRevision,
    nextRevision,
    skillId: skill.skillId,
    characterClass,
    characterBranch,
    bookBaseClass: skill.baseClass,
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
    newLevel: level,
    leveledUp,
    storedDuplicates: dup,
    overflowBooks,
    booksQty,
    booksConsumed,
    booksReturned: overflowBooks,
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
    characterBranch,
    bookBaseClass: skill.baseClass,
    bookBranchId: skill.branchId,
    isSharedAura: skill.isSharedAura,
    itemId: canonicalItemId,
    previousLevel: currentLevel,
    previousStoredDuplicates: storedDuplicates,
    newLevel: level,
    leveledUp,
    maxLevel,
    storedDuplicates: dup,
    overflowBooks,
    booksQty,
    booksConsumed,
    booksReturned: overflowBooks,
    nextLevelRequiredBooks: level < maxLevel ? level : 0,
    powerMultiplier: power.ok ? power.multiplier : null,
    accountId,
    characterId,
    itemUid,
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
