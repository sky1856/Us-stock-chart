/**
 * Dark Salt — Batch 12
 * skill_book_rules_v1.mjs
 *
 * 스킬책 습득 · 직업 제한 · 중복 강화 규칙 (순수 ESM · 의존성 0 · import 0)
 * - 타 직업 스킬책은 습득·사용 불가 (reason: 'wrong_class')
 * - 공통 보조 오라 5종만 전 직업 공용 습득 허용
 * - 중복 획득 = 스킬 강화(레벨업) — 필요 권수/레벨 상한/배율 계산 순수 함수
 * - revoked Proxy 포함 try/catch fail-closed, own data descriptor 검증
 */

export const MODULE_VERSION = '1.0.0';
export const MAX_REVISION = 1_000_000_000;
export const MAX_SKILL_LEVEL_DEFAULT = 10;
export const MAX_SKILL_LEVEL_RARE = 5;

const FAIL = (reason, detail = null) => Object.freeze({
  ok: false,
  reason,
  error: reason,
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

function isStrictString(v, maxLen = 96) {
  return typeof v === 'string' && v.length > 0 && v.length <= maxLen && v.trim() === v;
}

function isStrictPosInt(v, max = 100) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 && v <= max;
}

function isStrictNonNegInt(v, max = MAX_REVISION) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= max;
}

export function booksRequiredForNextLevel(currentLevel) {
  if (!isStrictNonNegInt(currentLevel, 100)) return FAIL('invalid_level');
  if (currentLevel === 0) return Object.freeze({ ok: true, currentLevel: 0, requiredBooks: 1 });
  return Object.freeze({ ok: true, currentLevel, requiredBooks: currentLevel });
}

export function computeSkillPowerMultiplier(level) {
  if (!isStrictPosInt(level, 10)) return FAIL('invalid_level');
  // Lv1 = 1.00, Lv2 = 1.12, ..., Lv10 = 2.08
  const multiplier = Number((1 + (level - 1) * 0.12).toFixed(2));
  return Object.freeze({ ok: true, level, multiplier });
}

export function canUseSkillBook(rawInput) {
  if (!safeIsPlainObject(rawInput)) return FAIL('invalid_input');
  const charClassR = safeReadOwnData(rawInput, 'characterClass');
  const charBranchR = safeReadOwnData(rawInput, 'characterBranch');
  const bookClassR = safeReadOwnData(rawInput, 'bookBaseClass');
  const bookBranchR = safeReadOwnData(rawInput, 'bookBranchId');
  const sharedR = safeReadOwnData(rawInput, 'isSharedAura');
  for (const r of [charClassR, charBranchR, bookClassR, bookBranchR, sharedR]) {
    if (!r.ok) return FAIL(r.error);
  }
  if (!charClassR.exists || !isStrictString(charClassR.value)) return FAIL('invalid_character_class');
  if (!sharedR.exists || typeof sharedR.value !== 'boolean') return FAIL('invalid_shared_flag');

  if (sharedR.value) {
    return Object.freeze({ ok: true, allowed: true, reason: 'shared_aura_allowed' });
  }

  if (!bookClassR.exists || !isStrictString(bookClassR.value)) return FAIL('invalid_book_class');
  if (charClassR.value !== bookClassR.value) return FAIL('wrong_class', `${charClassR.value}!=${bookClassR.value}`);

  if (bookBranchR.exists && bookBranchR.value !== null) {
    if (!isStrictString(bookBranchR.value)) return FAIL('invalid_book_branch');
    if (!charBranchR.exists || charBranchR.value === null) return FAIL('promotion_required');
    if (!isStrictString(charBranchR.value)) return FAIL('invalid_character_branch');
    if (charBranchR.value !== bookBranchR.value) return FAIL('wrong_branch', `${charBranchR.value}!=${bookBranchR.value}`);
  }
  return Object.freeze({ ok: true, allowed: true, reason: 'class_match' });
}

export function applySkillBook(rawInput) {
  if (!safeIsPlainObject(rawInput)) return FAIL('invalid_input');
  const access = canUseSkillBook(rawInput);
  if (!access.ok) return access;

  const curLvlR = safeReadOwnData(rawInput, 'currentLevel');
  const curDupR = safeReadOwnData(rawInput, 'storedDuplicates');
  const maxLvlR = safeReadOwnData(rawInput, 'maxLevel');
  const qtyR = safeReadOwnData(rawInput, 'booksQty');
  const revR = safeReadOwnData(rawInput, 'revision');
  for (const r of [curLvlR, curDupR, maxLvlR, qtyR, revR]) {
    if (!r.ok) return FAIL(r.error);
  }

  const currentLevel = curLvlR.exists ? curLvlR.value : 0;
  const storedDuplicates = curDupR.exists ? curDupR.value : 0;
  const maxLevel = maxLvlR.exists ? maxLvlR.value : MAX_SKILL_LEVEL_DEFAULT;
  const booksQty = qtyR.exists ? qtyR.value : 1;
  const revision = revR.exists ? revR.value : 0;

  if (!isStrictNonNegInt(currentLevel, 10)) return FAIL('invalid_current_level');
  if (!isStrictNonNegInt(storedDuplicates, 1000)) return FAIL('invalid_stored_duplicates');
  if (!isStrictPosInt(maxLevel, 10)) return FAIL('invalid_max_level');
  if (!isStrictPosInt(booksQty, 100)) return FAIL('invalid_books_qty');
  if (!isStrictNonNegInt(revision, MAX_REVISION - 1)) return FAIL('revision_exhausted');
  if (currentLevel > maxLevel) return FAIL('invalid_level_state');
  if (currentLevel === maxLevel) return FAIL('already_max_level', maxLevel);

  let level = currentLevel;
  let dup = storedDuplicates;
  let remaining = booksQty;
  let leveledUp = 0;

  if (level === 0 && remaining >= 1) {
    level = 1;
    remaining -= 1;
  }
  dup += remaining;

  while (level < maxLevel && dup >= level) {
    dup -= level;
    level += 1;
    leveledUp += 1;
  }

  const power = computeSkillPowerMultiplier(level);
  const nextReq = level < maxLevel ? level : 0;

  return Object.freeze({
    ok: true,
    action: currentLevel === 0 ? 'learned' : (leveledUp > 0 ? 'upgraded' : 'stored_duplicate'),
    previousLevel: currentLevel,
    newLevel: level,
    leveledUp,
    maxLevel,
    storedDuplicates: dup,
    nextLevelRequiredBooks: nextReq,
    powerMultiplier: power.ok ? power.multiplier : null,
    nextRevision: revision + 1,
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}
