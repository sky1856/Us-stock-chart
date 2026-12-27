/**
 * Dark Salt — Batch 12
 * skill_shop_drop_ledger_v1.mjs
 *
 * 마을 상점 vs 필드/던전/보스 드랍 분리 원장 (순수 ESM · 의존성 0 · import 0)
 * - 상점: 일반/고급 기본 스킬책 + 전직 변경권(promotion_change_scroll) 상시 판매
 * - 드랍: 희귀~신화 고급 스킬책 + 공통 보조 오라 스킬책 (타 직업 드랍 허용 → 공유 창고/판매 연계)
 * - 골드 오버플로 · 수량 0/음수 · 미등록 ID · revoked Proxy · getter/타입강제변환 fail-closed
 */

export const MODULE_VERSION = '1.0.0';
export const MAX_GOLD = 999_999_999;
export const MAX_QTY = 999;
export const MAX_REVISION = 1_000_000_000;
export const MAX_CONSUMED_TX = 2048;

export const SHOP_CATALOG = Object.freeze({
  book_common: Object.freeze({ id: 'book_common', kind: 'skill_book', rarity: 'common', nameKo: '기본 스킬책 (일반)', priceGold: 120, channel: 'shop' }),
  book_uncommon: Object.freeze({ id: 'book_uncommon', kind: 'skill_book', rarity: 'uncommon', nameKo: '기본 스킬책 (고급)', priceGold: 320, channel: 'shop' }),
  promotion_change_scroll: Object.freeze({ id: 'promotion_change_scroll', kind: 'consumable', rarity: 'rare', nameKo: '전직 변경권', priceGold: 1500, channel: 'shop' }),
});

export const DROP_TABLE_BY_SOURCE = Object.freeze({
  field: Object.freeze(['rare']),
  dungeon: Object.freeze(['rare', 'epic']),
  boss: Object.freeze(['rare', 'epic', 'legendary', 'mythic']),
});

export const DROP_RARITIES = Object.freeze(['rare', 'epic', 'legendary', 'mythic']);
export const ALLOWED_AURA_ELEMENTS = Object.freeze(['flame', 'frost', 'lightning', 'holy', 'venom']);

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

function isStrictString(v, maxLen = 96) {
  return typeof v === 'string' && v.length > 0 && v.length <= maxLen && v.trim() === v;
}

function isStrictNonNegInt(v, max = MAX_GOLD) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= max;
}

function isStrictPosInt(v, max = MAX_QTY) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 && v <= max;
}

function seededUnit(seed, salt) {
  let h = (seed ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 0x100000000;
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

export function purchaseFromShop(rawInput) {
  if (!safeIsPlainObject(rawInput)) return FAIL('INVALID_INPUT');
  const itemR = safeReadOwnData(rawInput, 'itemId');
  const qtyR = safeReadOwnData(rawInput, 'qty');
  const goldR = safeReadOwnData(rawInput, 'currentGold');
  const txR = safeReadOwnData(rawInput, 'txId');
  const revR = safeReadOwnData(rawInput, 'revision');
  const txListR = safeReadOwnData(rawInput, 'consumedTxIds');
  for (const r of [itemR, qtyR, goldR, txR, revR, txListR]) {
    if (!r.ok) return FAIL(r.error);
  }

  if (!itemR.exists || !isStrictString(itemR.value)) return FAIL('INVALID_ITEM_ID');
  if (!Object.prototype.hasOwnProperty.call(SHOP_CATALOG, itemR.value)) return FAIL('NOT_SOLD_IN_SHOP', itemR.value);
  if (!qtyR.exists || !isStrictPosInt(qtyR.value, MAX_QTY)) return FAIL('INVALID_QTY');
  if (!goldR.exists || !isStrictNonNegInt(goldR.value, MAX_GOLD)) return FAIL('INVALID_GOLD');
  if (!txR.exists || !isStrictString(txR.value)) return FAIL('INVALID_TX_ID');
  const revision = revR.exists ? revR.value : 0;
  if (!isStrictNonNegInt(revision, MAX_REVISION - 1)) return FAIL('REVISION_EXHAUSTED');

  let consumedTxIds = [];
  if (txListR.exists) {
    const snap = snapshotStringArray(txListR.value);
    if (!snap.ok) return FAIL(snap.error);
    consumedTxIds = snap.value;
  }
  if (consumedTxIds.includes(txR.value)) return FAIL('DUPLICATE_TX_ID');
  if (consumedTxIds.length >= MAX_CONSUMED_TX) return FAIL('TX_LEDGER_FULL');

  const item = SHOP_CATALOG[itemR.value];
  const totalCost = item.priceGold * qtyR.value;
  if (!Number.isSafeInteger(totalCost) || totalCost > MAX_GOLD) return FAIL('GOLD_OVERFLOW');
  if (goldR.value < totalCost) return FAIL('INSUFFICIENT_GOLD', { needed: totalCost, have: goldR.value });

  return Object.freeze({
    ok: true,
    channel: 'shop',
    itemId: item.id,
    nameKo: item.nameKo,
    qty: qtyR.value,
    unitPriceGold: item.priceGold,
    totalCostGold: totalCost,
    remainingGold: goldR.value - totalCost,
    nextRevision: revision + 1,
    consumedTxIds: Object.freeze([...consumedTxIds, txR.value]),
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

export function rollDropBook(rawInput) {
  if (!safeIsPlainObject(rawInput)) return FAIL('INVALID_INPUT');
  const srcR = safeReadOwnData(rawInput, 'source');
  const seedR = safeReadOwnData(rawInput, 'seed');
  const saltR = safeReadOwnData(rawInput, 'salt');
  const classR = safeReadOwnData(rawInput, 'bookBaseClass');
  const auraR = safeReadOwnData(rawInput, 'auraElement');
  const txR = safeReadOwnData(rawInput, 'txId');
  for (const r of [srcR, seedR, saltR, classR, auraR, txR]) {
    if (!r.ok) return FAIL(r.error);
  }

  if (!srcR.exists || !isStrictString(srcR.value) || !Object.prototype.hasOwnProperty.call(DROP_TABLE_BY_SOURCE, srcR.value)) {
    return FAIL('INVALID_DROP_SOURCE');
  }
  if (!seedR.exists || !isStrictNonNegInt(seedR.value, 0xffffffff)) return FAIL('INVALID_SEED');
  const salt = saltR.exists ? saltR.value : 0;
  if (!isStrictNonNegInt(salt, 1_000_000)) return FAIL('INVALID_SALT');
  if (!txR.exists || !isStrictString(txR.value)) return FAIL('INVALID_TX_ID');

  const isAura = auraR.exists && auraR.value !== null;
  if (isAura) {
    if (!isStrictString(auraR.value) || !ALLOWED_AURA_ELEMENTS.includes(auraR.value)) return FAIL('UNKNOWN_AURA_ELEMENT');
  } else {
    if (!classR.exists || !isStrictString(classR.value) || !['warrior', 'archer', 'mage', 'rogue'].includes(classR.value)) {
      return FAIL('INVALID_DROP_BOOK_CLASS');
    }
  }

  const pool = DROP_TABLE_BY_SOURCE[srcR.value];
  const u = seededUnit(seedR.value, salt);
  const idx = Math.min(pool.length - 1, Math.floor(u * pool.length));
  const rarity = pool[idx];

  return Object.freeze({
    ok: true,
    channel: 'drop',
    source: srcR.value,
    txId: txR.value,
    dropKind: isAura ? 'shared_aura_book' : 'class_skill_book',
    rarity,
    bookBaseClass: isAura ? null : classR.value,
    auraElement: isAura ? auraR.value : null,
    crossClassAllowed: true,
    transferableToSharedStash: true,
    sellableToNpc: true,
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

export function sellBookToNpc(rawInput) {
  if (!safeIsPlainObject(rawInput)) return FAIL('INVALID_INPUT');
  const rarityR = safeReadOwnData(rawInput, 'rarity');
  const qtyR = safeReadOwnData(rawInput, 'qty');
  const goldR = safeReadOwnData(rawInput, 'currentGold');
  for (const r of [rarityR, qtyR, goldR]) {
    if (!r.ok) return FAIL(r.error);
  }
  const SELL_PRICES = Object.freeze({ common: 40, uncommon: 110, rare: 260, epic: 620, legendary: 1500, mythic: 3200 });
  if (!rarityR.exists || !isStrictString(rarityR.value) || !Object.prototype.hasOwnProperty.call(SELL_PRICES, rarityR.value)) {
    return FAIL('INVALID_RARITY');
  }
  if (!qtyR.exists || !isStrictPosInt(qtyR.value, MAX_QTY)) return FAIL('INVALID_QTY');
  if (!goldR.exists || !isStrictNonNegInt(goldR.value, MAX_GOLD)) return FAIL('INVALID_GOLD');

  const gain = SELL_PRICES[rarityR.value] * qtyR.value;
  if (!Number.isSafeInteger(goldR.value + gain) || goldR.value + gain > MAX_GOLD) return FAIL('GOLD_OVERFLOW');
  return Object.freeze({
    ok: true,
    rarity: rarityR.value,
    qty: qtyR.value,
    goldGained: gain,
    newGold: goldR.value + gain,
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}
