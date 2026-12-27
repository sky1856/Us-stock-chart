/**
 * Dark Salt — Batch 12
 * shared_stash_ledger_v1.mjs
 *
 * 계정 공유 창고(부캐 연계) 순수 원장 (순수 ESM · 의존성 0 · import 0)
 * - 타 직업 스킬책·장비 입출고, 슬롯 상한(기본 24 · 최대 60)
 * - 중복 UID/동시 이동(txId) 방어, 스냅샷 직렬화/복원(JSON 안전 검증)
 * - revoked Proxy 포함 try/catch fail-closed, own data descriptor & 배열 인덱스 descriptor 검증
 */

export const MODULE_VERSION = '1.0.0';
export const DEFAULT_MAX_SLOTS = 24;
export const HARD_MAX_SLOTS = 60;
export const MAX_REVISION = 1_000_000_000;
export const MAX_CONSUMED_TX = 2048;

const ALLOWED_KINDS = Object.freeze(['skill_book', 'aura_book', 'equipment', 'consumable']);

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

function isStrictNonNegInt(v, max = MAX_REVISION) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= max;
}

function isStrictPosInt(v, max = 999) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 && v <= max;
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
      if (seen.has(desc.value)) return { ok: false, error: 'DUPLICATE_TX_ID' };
      seen.add(desc.value);
      out.push(desc.value);
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
  }
}

function validateItem(raw) {
  if (!safeIsPlainObject(raw)) return { ok: false, error: 'INVALID_ITEM' };
  const uidR = safeReadOwnData(raw, 'itemUid');
  const idR = safeReadOwnData(raw, 'itemId');
  const kindR = safeReadOwnData(raw, 'kind');
  const qtyR = safeReadOwnData(raw, 'qty');
  const clsR = safeReadOwnData(raw, 'targetClass');
  const ownerR = safeReadOwnData(raw, 'depositedBy');
  for (const r of [uidR, idR, kindR, qtyR, clsR, ownerR]) {
    if (!r.ok) return r;
  }
  if (!uidR.exists || !isStrictString(uidR.value)) return { ok: false, error: 'INVALID_ITEM_UID' };
  if (!idR.exists || !isStrictString(idR.value)) return { ok: false, error: 'INVALID_ITEM_ID' };
  if (!kindR.exists || !isStrictString(kindR.value) || !ALLOWED_KINDS.includes(kindR.value)) return { ok: false, error: 'INVALID_ITEM_KIND' };
  if (!qtyR.exists || !isStrictPosInt(qtyR.value, 999)) return { ok: false, error: 'INVALID_ITEM_QTY' };
  const targetClass = clsR.exists ? clsR.value : null;
  if (targetClass !== null && !isStrictString(targetClass)) return { ok: false, error: 'INVALID_TARGET_CLASS' };
  if (!ownerR.exists || !isStrictString(ownerR.value)) return { ok: false, error: 'INVALID_DEPOSITED_BY' };
  return {
    ok: true,
    item: Object.freeze({
      itemUid: uidR.value,
      itemId: idR.value,
      kind: kindR.value,
      qty: qtyR.value,
      targetClass,
      depositedBy: ownerR.value,
    }),
  };
}

function snapshotItemsArray(arr, maxSlots) {
  try {
    if (!Array.isArray(arr)) return { ok: false, error: 'INVALID_ITEMS_ARRAY' };
    if (Object.getOwnPropertyDescriptor(arr, Symbol.iterator)) return { ok: false, error: 'CUSTOM_ITERATOR_FORBIDDEN' };
    const lenDesc = Object.getOwnPropertyDescriptor(arr, 'length');
    if (!lenDesc || 'get' in lenDesc || 'set' in lenDesc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    const len = lenDesc.value;
    if (!isStrictNonNegInt(len, maxSlots)) return { ok: false, error: 'STASH_OVER_CAPACITY' };
    const out = [];
    const seen = new Set();
    for (let i = 0; i < len; i++) {
      const desc = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!desc) return { ok: false, error: 'SPARSE_ARRAY_FORBIDDEN' };
      if ('get' in desc || 'set' in desc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
      const v = validateItem(desc.value);
      if (!v.ok) return v;
      if (seen.has(v.item.itemUid)) return { ok: false, error: 'DUPLICATE_ITEM_UID' };
      seen.add(v.item.itemUid);
      out.push(v.item);
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
  }
}

function freezeState(s) {
  return Object.freeze({
    version: MODULE_VERSION,
    accountId: s.accountId,
    maxSlots: s.maxSlots,
    revision: s.revision,
    items: Object.freeze(s.items.map((it) => Object.freeze({ ...it }))),
    consumedTxIds: Object.freeze([...s.consumedTxIds]),
  });
}

function validateState(raw) {
  if (!safeIsPlainObject(raw)) return { ok: false, error: 'INVALID_STATE' };
  const keys = ['version', 'accountId', 'maxSlots', 'revision', 'items', 'consumedTxIds'];
  const s = {};
  for (const k of keys) {
    const r = safeReadOwnData(raw, k);
    if (!r.ok) return r;
    if (!r.exists) return { ok: false, error: `MISSING_FIELD_${k}` };
    s[k] = r.value;
  }
  if (s.version !== MODULE_VERSION) return { ok: false, error: 'INVALID_VERSION' };
  if (!isStrictString(s.accountId)) return { ok: false, error: 'INVALID_ACCOUNT_ID' };
  if (!isStrictPosInt(s.maxSlots, HARD_MAX_SLOTS)) return { ok: false, error: 'INVALID_MAX_SLOTS' };
  if (!isStrictNonNegInt(s.revision, MAX_REVISION)) return { ok: false, error: 'INVALID_REVISION' };
  const items = snapshotItemsArray(s.items, s.maxSlots);
  if (!items.ok) return items;
  const tx = snapshotStringArray(s.consumedTxIds);
  if (!tx.ok) return tx;
  s.items = items.value;
  s.consumedTxIds = tx.value;
  return { ok: true, state: s };
}

export function createSharedStashState(rawInput) {
  if (!safeIsPlainObject(rawInput)) return FAIL('INVALID_INPUT');
  const accR = safeReadOwnData(rawInput, 'accountId');
  const slotsR = safeReadOwnData(rawInput, 'maxSlots');
  if (!accR.ok) return FAIL(accR.error);
  if (!slotsR.ok) return FAIL(slotsR.error);
  if (!accR.exists || !isStrictString(accR.value)) return FAIL('INVALID_ACCOUNT_ID');
  const maxSlots = slotsR.exists ? slotsR.value : DEFAULT_MAX_SLOTS;
  if (!isStrictPosInt(maxSlots, HARD_MAX_SLOTS)) return FAIL('INVALID_MAX_SLOTS');

  return Object.freeze({
    ok: true,
    state: freezeState({ accountId: accR.value, maxSlots, revision: 0, items: [], consumedTxIds: [] }),
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

export function depositToSharedStash(rawState, rawInput) {
  const vs = validateState(rawState);
  if (!vs.ok) return FAIL(vs.error);
  if (!safeIsPlainObject(rawInput)) return FAIL('INVALID_INPUT');
  const txR = safeReadOwnData(rawInput, 'txId');
  const itemR = safeReadOwnData(rawInput, 'item');
  if (!txR.ok) return FAIL(txR.error);
  if (!itemR.ok) return FAIL(itemR.error);
  if (!txR.exists || !isStrictString(txR.value)) return FAIL('INVALID_TX_ID');
  if (!itemR.exists) return FAIL('MISSING_ITEM');

  const vItem = validateItem(itemR.value);
  if (!vItem.ok) return FAIL(vItem.error);

  const s = vs.state;
  if (s.consumedTxIds.includes(txR.value)) return FAIL('DUPLICATE_TX_ID');
  if (s.consumedTxIds.length >= MAX_CONSUMED_TX) return FAIL('TX_LEDGER_FULL');
  if (s.revision >= MAX_REVISION) return FAIL('REVISION_EXHAUSTED');
  if (s.items.some((it) => it.itemUid === vItem.item.itemUid)) return FAIL('DUPLICATE_ITEM_UID', vItem.item.itemUid);
  if (s.items.length >= s.maxSlots) return FAIL('STASH_FULL', s.maxSlots);

  return Object.freeze({
    ok: true,
    event: 'STASH_DEPOSITED',
    itemUid: vItem.item.itemUid,
    state: freezeState({
      ...s,
      revision: s.revision + 1,
      items: [...s.items, vItem.item],
      consumedTxIds: [...s.consumedTxIds, txR.value],
    }),
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

export function withdrawFromSharedStash(rawState, rawInput) {
  const vs = validateState(rawState);
  if (!vs.ok) return FAIL(vs.error);
  if (!safeIsPlainObject(rawInput)) return FAIL('INVALID_INPUT');
  const txR = safeReadOwnData(rawInput, 'txId');
  const uidR = safeReadOwnData(rawInput, 'itemUid');
  const charR = safeReadOwnData(rawInput, 'withdrawnBy');
  for (const r of [txR, uidR, charR]) {
    if (!r.ok) return FAIL(r.error);
  }
  if (!txR.exists || !isStrictString(txR.value)) return FAIL('INVALID_TX_ID');
  if (!uidR.exists || !isStrictString(uidR.value)) return FAIL('INVALID_ITEM_UID');
  if (!charR.exists || !isStrictString(charR.value)) return FAIL('INVALID_WITHDRAWN_BY');

  const s = vs.state;
  if (s.consumedTxIds.includes(txR.value)) return FAIL('DUPLICATE_TX_ID');
  if (s.consumedTxIds.length >= MAX_CONSUMED_TX) return FAIL('TX_LEDGER_FULL');
  if (s.revision >= MAX_REVISION) return FAIL('REVISION_EXHAUSTED');

  const idx = s.items.findIndex((it) => it.itemUid === uidR.value);
  if (idx === -1) return FAIL('ITEM_NOT_FOUND', uidR.value);
  const removed = s.items[idx];
  const nextItems = s.items.filter((_, i) => i !== idx);

  return Object.freeze({
    ok: true,
    event: 'STASH_WITHDRAWN',
    withdrawnBy: charR.value,
    item: Object.freeze({ ...removed }),
    state: freezeState({
      ...s,
      revision: s.revision + 1,
      items: nextItems,
      consumedTxIds: [...s.consumedTxIds, txR.value],
    }),
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

export function serializeSharedStash(rawState) {
  const vs = validateState(rawState);
  if (!vs.ok) return FAIL(vs.error);
  return Object.freeze({ ok: true, json: JSON.stringify(vs.state) });
}

export function restoreSharedStash(jsonString) {
  if (typeof jsonString !== 'string' || jsonString.length === 0 || jsonString.length > 512_000) {
    return FAIL('INVALID_SNAPSHOT_JSON');
  }
  let parsed;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    return FAIL('JSON_PARSE_ERROR');
  }
  const vs = validateState(parsed);
  if (!vs.ok) return FAIL(vs.error);
  return Object.freeze({
    ok: true,
    state: freezeState(vs.state),
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}
