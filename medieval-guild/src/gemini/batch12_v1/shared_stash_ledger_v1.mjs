/**
 * Dark Salt — Batch 12
 * shared_stash_ledger_v1.mjs  (v1.1.0 — 닷 P0 ST-01/03/04 보완)
 *
 * 계정 공유 창고(부캐 연계) 순수 원장
 * - 상태 결속: create 입력의 accountId + characterIds 를 state 에 고정.
 *   deposit/withdraw 는 accountId 일치 + 등록 characterId 만 허용.
 * - 아이템 화이트리스트: SKILL_CATALOG 스킬 id + 상점 id 3종만 허용하고
 *   kind·targetClass 는 정본에서 도출한다(입력 불일치 거부, 미등록 id 거부).
 * - 동시성: txId + expectedRevision 을 hostCasCandidate 에 결속해 반환한다.
 *   반환은 후보일 뿐 applied:false · verified:false · requiresHostCas:true —
 *   호스트가 expectedRevision CAS 로 단 하나만 적용해야 하며, 같은 원본
 *   상태로 만든 두 번째 출고 후보는 CAS 에서 탈락한다(적용 후 재실행 시
 *   REVISION_MISMATCH / DUPLICATE_TX_ID / ITEM_NOT_FOUND).
 * - 복원: restoreSharedStash(json, { expectedAccountId, expectedRevision })
 *   기대값 불일치·미지 키·revision/tx 정합 위반 거부.
 *   (선택 expectedCharacterIds 를 주면 characterIds 변조도 거부한다.
 *    비밀키 없는 순수 모듈이라 characterIds/maxSlots 변조는 기대값을
 *    주지 않으면 원리상 탐지 불가 — 호스트는 기대값을 넘길 것.)
 * - own-descriptor 전용 읽기: getter 미실행, Proxy/트랩 fail-closed,
 *   미지 키·심볼 키·희소 배열·커스텀 이터레이터 거부, 수치 상한 강제.
 * - revision 정합 불변식: revision === consumedTxIds.length,
 *   items.length <= revision, (revision - items.length) 짝수.
 */

import { SKILL_CATALOG } from './skill_catalog_65_v1.mjs';

export const MODULE_ID = 'shared_stash_ledger_v1';
export const MODULE_VERSION = '1.1.0';
export const DEFAULT_MAX_SLOTS = 24;
export const HARD_MAX_SLOTS = 60;
export const MAX_CONSUMED_TX = 2048;
export const MAX_REVISION = MAX_CONSUMED_TX;
export const MAX_CHARACTERS = 32;
export const MAX_ITEM_QTY = 99;
export const MAX_SNAPSHOT_JSON_LENGTH = 512_000;

const MAX_ID_LENGTH = 96;
const BASE_CLASSES = Object.freeze(['warrior', 'archer', 'mage', 'rogue']);

/** 상점 아이템 정본 (가정 id 3종). kind·targetClass·maxQty 는 여기서만 도출. */
export const SHOP_ITEM_IDS = Object.freeze([
  'book_common',
  'book_uncommon',
  'promotion_change_scroll',
]);

function buildItemCatalog() {
  const map = {};
  try {
    for (const id of Object.keys(SKILL_CATALOG)) {
      const entry = SKILL_CATALOG[id];
      if (!entry || typeof entry !== 'object') continue;
      if (entry.category === 'shared_aura') {
        map[id] = Object.freeze({ itemId: id, kind: 'aura_book', targetClass: null, maxQty: 1 });
      } else if (entry.category === 'branch' && BASE_CLASSES.includes(entry.baseClass)) {
        map[id] = Object.freeze({ itemId: id, kind: 'skill_book', targetClass: entry.baseClass, maxQty: 1 });
      }
      // 정본 형태가 아닌 카탈로그 항목은 화이트리스트에 넣지 않는다(fail-closed).
    }
  } catch {
    // 카탈로그 읽기 실패 시 스킬책은 전부 미등록으로 거부된다.
  }
  map.book_common = Object.freeze({ itemId: 'book_common', kind: 'skill_book', targetClass: null, maxQty: MAX_ITEM_QTY });
  map.book_uncommon = Object.freeze({ itemId: 'book_uncommon', kind: 'skill_book', targetClass: null, maxQty: MAX_ITEM_QTY });
  map.promotion_change_scroll = Object.freeze({ itemId: 'promotion_change_scroll', kind: 'consumable', targetClass: null, maxQty: MAX_ITEM_QTY });
  return Object.freeze(map);
}

/** 입고 허용 아이템 정본표 (스킬 65종 + 상점 3종). */
export const STASH_ITEM_CATALOG = buildItemCatalog();

const FAIL = (error, detail = null) => Object.freeze({
  ok: false,
  moduleId: MODULE_ID,
  moduleVersion: MODULE_VERSION,
  error,
  detail: detail !== null && typeof detail === 'object' ? Object.freeze({ ...detail }) : detail,
  applied: false,
  verified: false,
  requiresHostCas: true,
});

function isStrictString(v, maxLen = MAX_ID_LENGTH) {
  return typeof v === 'string'
    && v.length > 0
    && v.length <= maxLen
    && v.trim() === v
    && !/[\u0000-\u001f\u007f]/.test(v);
}

function isStrictNonNegInt(v, max) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= max;
}

function isStrictPosInt(v, max) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 && v <= max;
}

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

/**
 * plain 객체를 own data descriptor 로만 읽는다.
 * 미지 키/심볼 키/접근자(getter·setter) 거부, getter 미실행, Proxy 트랩 fail-closed.
 * 반환: { ok:true, fields:Map } | { ok:false, error }
 */
function readObject(raw, allowedKeys, requiredKeys) {
  if (!safeIsPlainObject(raw)) return { ok: false, error: 'INVALID_OBJECT' };
  try {
    const ownKeys = Reflect.ownKeys(raw);
    const fields = new Map();
    for (const key of ownKeys) {
      if (typeof key !== 'string') return { ok: false, error: 'SYMBOL_KEY_FORBIDDEN' };
      if (!allowedKeys.includes(key)) return { ok: false, error: 'UNKNOWN_KEY', detail: key };
      const desc = Object.getOwnPropertyDescriptor(raw, key);
      if (!desc) return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
      if ('get' in desc || 'set' in desc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN', detail: key };
      fields.set(key, desc.value);
    }
    for (const key of requiredKeys) {
      if (!fields.has(key)) return { ok: false, error: `MISSING_FIELD_${key}` };
    }
    return { ok: true, fields };
  } catch {
    return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
  }
}

/**
 * 배열을 인덱스 descriptor 로만 스냅샷한다.
 * 희소 배열·접근자·여분 키·심볼 키·커스텀 이터레이터 거부.
 * validate(value, index) → { ok:true, value } | { ok:false, error, detail? }
 */
function snapshotArray(arr, maxLen, validate) {
  try {
    if (!Array.isArray(arr)) return { ok: false, error: 'INVALID_ARRAY' };
    const lenDesc = Object.getOwnPropertyDescriptor(arr, 'length');
    if (!lenDesc || 'get' in lenDesc || 'set' in lenDesc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    const len = lenDesc.value;
    if (!isStrictNonNegInt(len, maxLen)) return { ok: false, error: 'ARRAY_LENGTH_INVALID' };
    const ownKeys = Reflect.ownKeys(arr);
    if (ownKeys.length !== len + 1) return { ok: false, error: 'UNKNOWN_KEY' };
    for (const key of ownKeys) {
      if (typeof key !== 'string') return { ok: false, error: 'SYMBOL_KEY_FORBIDDEN' };
      if (key !== 'length' && !/^(0|[1-9]\d*)$/.test(key)) return { ok: false, error: 'UNKNOWN_KEY', detail: key };
    }
    const out = [];
    for (let i = 0; i < len; i++) {
      const desc = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!desc) return { ok: false, error: 'SPARSE_ARRAY_FORBIDDEN' };
      if ('get' in desc || 'set' in desc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
      const v = validate(desc.value, i);
      if (!v.ok) return v;
      out.push(v.value);
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
  }
}

function snapshotIdArray(arr, maxLen, dupError) {
  const seen = new Set();
  return snapshotArray(arr, maxLen, (value) => {
    if (!isStrictString(value)) return { ok: false, error: 'INVALID_ID' };
    if (seen.has(value)) return { ok: false, error: dupError, detail: value };
    seen.add(value);
    return { ok: true, value };
  });
}

function canonicalFor(itemId) {
  if (!isStrictString(itemId)) return null;
  return Object.prototype.hasOwnProperty.call(STASH_ITEM_CATALOG, itemId)
    ? STASH_ITEM_CATALOG[itemId]
    : null;
}

/**
 * 아이템 검증 + 정본화.
 * exact=true (state 내부): 6필드 전부 필수, kind/targetClass/depositedBy 정본 일치 필수.
 * exact=false (deposit 입력): itemUid/itemId/qty 필수, kind/targetClass/depositedBy 는
 *   생략 시 정본/characterId 로 도출, 있으면 불일치 거부.
 */
function validateItem(raw, { characterIds, characterId = null, exact = false }) {
  const allowed = ['itemUid', 'itemId', 'kind', 'qty', 'targetClass', 'depositedBy'];
  const required = exact ? allowed : ['itemUid', 'itemId', 'qty'];
  const r = readObject(raw, allowed, required);
  if (!r.ok) return r;
  const f = r.fields;

  const itemUid = f.get('itemUid');
  const itemId = f.get('itemId');
  const qty = f.get('qty');
  if (!isStrictString(itemUid)) return { ok: false, error: 'INVALID_ITEM_UID' };
  if (!isStrictString(itemId)) return { ok: false, error: 'INVALID_ITEM_ID' };
  const canon = canonicalFor(itemId);
  if (!canon) return { ok: false, error: 'UNREGISTERED_ITEM_ID', detail: itemId };
  if (!isStrictPosInt(qty, canon.maxQty)) return { ok: false, error: 'INVALID_ITEM_QTY', detail: canon.maxQty };
  if (f.has('kind') && f.get('kind') !== canon.kind) {
    return { ok: false, error: 'ITEM_KIND_MISMATCH', detail: canon.kind };
  }
  if (f.has('targetClass') && f.get('targetClass') !== canon.targetClass) {
    return { ok: false, error: 'TARGET_CLASS_MISMATCH', detail: canon.targetClass };
  }
  let depositedBy;
  if (f.has('depositedBy')) {
    depositedBy = f.get('depositedBy');
    if (!isStrictString(depositedBy)) return { ok: false, error: 'INVALID_DEPOSITED_BY' };
    if (characterId !== null && depositedBy !== characterId) {
      return { ok: false, error: 'DEPOSITOR_MISMATCH', detail: depositedBy };
    }
  } else {
    depositedBy = characterId;
  }
  if (!characterIds.includes(depositedBy)) {
    return { ok: false, error: 'UNREGISTERED_CHARACTER', detail: depositedBy };
  }
  return {
    ok: true,
    item: Object.freeze({
      itemUid,
      itemId,
      kind: canon.kind,
      qty,
      targetClass: canon.targetClass,
      depositedBy,
    }),
  };
}

const STATE_KEYS = Object.freeze([
  'moduleId', 'version', 'accountId', 'characterIds', 'maxSlots', 'revision', 'items', 'consumedTxIds',
]);

function validateState(raw) {
  const r = readObject(raw, STATE_KEYS, STATE_KEYS);
  if (!r.ok) return r.error === 'INVALID_OBJECT' ? { ok: false, error: 'INVALID_STATE' } : r;
  const f = r.fields;
  if (f.get('moduleId') !== MODULE_ID) return { ok: false, error: 'INVALID_MODULE_ID' };
  if (f.get('version') !== MODULE_VERSION) return { ok: false, error: 'INVALID_VERSION' };
  const accountId = f.get('accountId');
  if (!isStrictString(accountId)) return { ok: false, error: 'INVALID_ACCOUNT_ID' };
  const maxSlots = f.get('maxSlots');
  if (!isStrictPosInt(maxSlots, HARD_MAX_SLOTS)) return { ok: false, error: 'INVALID_MAX_SLOTS' };
  const revision = f.get('revision');
  if (!isStrictNonNegInt(revision, MAX_REVISION)) return { ok: false, error: 'INVALID_REVISION' };

  const chars = snapshotIdArray(f.get('characterIds'), MAX_CHARACTERS, 'DUPLICATE_CHARACTER_ID');
  if (!chars.ok) return chars;
  if (chars.value.length < 1) return { ok: false, error: 'NO_CHARACTERS' };
  const characterIds = chars.value;

  const tx = snapshotIdArray(f.get('consumedTxIds'), MAX_CONSUMED_TX, 'DUPLICATE_TX_ID');
  if (!tx.ok) return tx;

  const seenUid = new Set();
  const items = snapshotArray(f.get('items'), maxSlots, (value) => {
    const v = validateItem(value, { characterIds, exact: true });
    if (!v.ok) return v;
    if (seenUid.has(v.item.itemUid)) return { ok: false, error: 'DUPLICATE_ITEM_UID', detail: v.item.itemUid };
    seenUid.add(v.item.itemUid);
    return { ok: true, value: v.item };
  });
  if (!items.ok) return items;

  // revision/tx/items 정합: 입·출고 1회 = revision+1, tx+1.
  if (revision !== tx.value.length) return { ok: false, error: 'REVISION_TX_MISMATCH' };
  if (items.value.length > revision || (revision - items.value.length) % 2 !== 0) {
    return { ok: false, error: 'REVISION_ITEMS_MISMATCH' };
  }

  return {
    ok: true,
    state: {
      accountId,
      characterIds,
      maxSlots,
      revision,
      items: items.value,
      consumedTxIds: tx.value,
    },
  };
}

function freezeState(s) {
  return Object.freeze({
    moduleId: MODULE_ID,
    version: MODULE_VERSION,
    accountId: s.accountId,
    characterIds: Object.freeze([...s.characterIds]),
    maxSlots: s.maxSlots,
    revision: s.revision,
    items: Object.freeze(s.items.map((it) => Object.freeze({ ...it }))),
    consumedTxIds: Object.freeze([...s.consumedTxIds]),
  });
}

function hostCasCandidate({ operation, state, characterId, txId, expectedRevision, itemUid, itemId }) {
  return Object.freeze({
    moduleId: MODULE_ID,
    moduleVersion: MODULE_VERSION,
    operation,
    accountId: state.accountId,
    characterId,
    txId,
    expectedRevision,
    nextRevision: state.revision,
    itemUid,
    itemId,
    state,
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

/** deposit/withdraw 공통 결속 검증: accountId·등록 characterId·expectedRevision·txId. */
function validateBinding(state, f, characterId) {
  const accountId = f.get('accountId');
  if (!isStrictString(accountId)) return { ok: false, error: 'INVALID_ACCOUNT_ID' };
  if (accountId !== state.accountId) return { ok: false, error: 'ACCOUNT_MISMATCH', detail: accountId };
  if (!isStrictString(characterId)) return { ok: false, error: 'INVALID_CHARACTER_ID' };
  if (!state.characterIds.includes(characterId)) {
    return { ok: false, error: 'UNREGISTERED_CHARACTER', detail: characterId };
  }
  const expectedRevision = f.get('expectedRevision');
  if (!isStrictNonNegInt(expectedRevision, MAX_REVISION)) return { ok: false, error: 'INVALID_EXPECTED_REVISION' };
  if (expectedRevision !== state.revision) {
    return { ok: false, error: 'REVISION_MISMATCH', detail: { expectedRevision, actualRevision: state.revision } };
  }
  const txId = f.get('txId');
  if (!isStrictString(txId)) return { ok: false, error: 'INVALID_TX_ID' };
  if (state.consumedTxIds.includes(txId)) return { ok: false, error: 'DUPLICATE_TX_ID', detail: txId };
  if (state.consumedTxIds.length >= MAX_CONSUMED_TX) return { ok: false, error: 'TX_LEDGER_FULL' };
  if (state.revision >= MAX_REVISION) return { ok: false, error: 'REVISION_EXHAUSTED' };
  return { ok: true, txId, expectedRevision };
}

export function createSharedStashState(rawInput) {
  const r = readObject(rawInput, ['accountId', 'characterIds', 'maxSlots'], ['accountId', 'characterIds']);
  if (!r.ok) return FAIL(r.error === 'INVALID_OBJECT' ? 'INVALID_INPUT' : r.error, r.detail ?? null);
  const f = r.fields;
  const accountId = f.get('accountId');
  if (!isStrictString(accountId)) return FAIL('INVALID_ACCOUNT_ID');
  const chars = snapshotIdArray(f.get('characterIds'), MAX_CHARACTERS, 'DUPLICATE_CHARACTER_ID');
  if (!chars.ok) return FAIL(chars.error, chars.detail ?? null);
  if (chars.value.length < 1) return FAIL('NO_CHARACTERS');
  const maxSlots = f.has('maxSlots') ? f.get('maxSlots') : DEFAULT_MAX_SLOTS;
  if (!isStrictPosInt(maxSlots, HARD_MAX_SLOTS)) return FAIL('INVALID_MAX_SLOTS');

  const state = freezeState({
    accountId, characterIds: chars.value, maxSlots, revision: 0, items: [], consumedTxIds: [],
  });
  return Object.freeze({
    ok: true,
    moduleId: MODULE_ID,
    moduleVersion: MODULE_VERSION,
    state,
    // 호스트는 "없을 때만 생성"(create-if-absent) CAS 로 적용할 것.
    hostCasCandidate: hostCasCandidate({
      operation: 'CREATE', state, characterId: null, txId: null, expectedRevision: null, itemUid: null, itemId: null,
    }),
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

export function depositToSharedStash(rawState, rawInput) {
  const vs = validateState(rawState);
  if (!vs.ok) return FAIL(vs.error, vs.detail ?? null);
  const s = vs.state;
  const r = readObject(
    rawInput,
    ['accountId', 'characterId', 'depositedBy', 'txId', 'expectedRevision', 'item'],
    ['accountId', 'txId', 'expectedRevision', 'item'],
  );
  if (!r.ok) return FAIL(r.error === 'INVALID_OBJECT' ? 'INVALID_INPUT' : r.error, r.detail ?? null);
  const f = r.fields;
  const characterId = f.has('characterId') ? f.get('characterId') : f.get('depositedBy');
  if (f.has('characterId') && f.has('depositedBy') && f.get('characterId') !== f.get('depositedBy')) {
    return FAIL('DEPOSITOR_MISMATCH');
  }
  const bind = validateBinding(s, f, characterId);
  if (!bind.ok) return FAIL(bind.error, bind.detail ?? null);

  const vItem = validateItem(f.get('item'), { characterIds: s.characterIds, characterId });
  if (!vItem.ok) return FAIL(vItem.error, vItem.detail ?? null);
  if (s.items.some((it) => it.itemUid === vItem.item.itemUid)) {
    return FAIL('DUPLICATE_ITEM_UID', vItem.item.itemUid);
  }
  if (s.items.length >= s.maxSlots) return FAIL('STASH_FULL', s.maxSlots);

  const state = freezeState({
    ...s,
    revision: s.revision + 1,
    items: [...s.items, vItem.item],
    consumedTxIds: [...s.consumedTxIds, bind.txId],
  });
  return Object.freeze({
    ok: true,
    moduleId: MODULE_ID,
    moduleVersion: MODULE_VERSION,
    event: 'STASH_DEPOSITED',
    accountId: s.accountId,
    characterId,
    txId: bind.txId,
    expectedRevision: bind.expectedRevision,
    itemUid: vItem.item.itemUid,
    item: vItem.item,
    state,
    hostCasCandidate: hostCasCandidate({
      operation: 'DEPOSIT', state, characterId, txId: bind.txId,
      expectedRevision: bind.expectedRevision, itemUid: vItem.item.itemUid, itemId: vItem.item.itemId,
    }),
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

export function withdrawFromSharedStash(rawState, rawInput) {
  const vs = validateState(rawState);
  if (!vs.ok) return FAIL(vs.error, vs.detail ?? null);
  const s = vs.state;
  const r = readObject(
    rawInput,
    ['accountId', 'characterId', 'withdrawnBy', 'txId', 'expectedRevision', 'itemUid'],
    ['accountId', 'txId', 'expectedRevision', 'itemUid'],
  );
  if (!r.ok) return FAIL(r.error === 'INVALID_OBJECT' ? 'INVALID_INPUT' : r.error, r.detail ?? null);
  const f = r.fields;
  const characterId = f.has('characterId') ? f.get('characterId') : f.get('withdrawnBy');
  if (f.has('characterId') && f.has('withdrawnBy') && f.get('characterId') !== f.get('withdrawnBy')) {
    return FAIL('WITHDRAWER_MISMATCH');
  }
  const bind = validateBinding(s, f, characterId);
  if (!bind.ok) return FAIL(bind.error, bind.detail ?? null);

  const itemUid = f.get('itemUid');
  if (!isStrictString(itemUid)) return FAIL('INVALID_ITEM_UID');
  const idx = s.items.findIndex((it) => it.itemUid === itemUid);
  if (idx === -1) return FAIL('ITEM_NOT_FOUND', itemUid);
  const removed = s.items[idx];

  const state = freezeState({
    ...s,
    revision: s.revision + 1,
    items: s.items.filter((_, i) => i !== idx),
    consumedTxIds: [...s.consumedTxIds, bind.txId],
  });
  return Object.freeze({
    ok: true,
    moduleId: MODULE_ID,
    moduleVersion: MODULE_VERSION,
    event: 'STASH_WITHDRAWN',
    accountId: s.accountId,
    characterId,
    withdrawnBy: characterId,
    txId: bind.txId,
    expectedRevision: bind.expectedRevision,
    item: removed,
    state,
    hostCasCandidate: hostCasCandidate({
      operation: 'WITHDRAW', state, characterId, txId: bind.txId,
      expectedRevision: bind.expectedRevision, itemUid: removed.itemUid, itemId: removed.itemId,
    }),
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

export function serializeSharedStash(rawState) {
  const vs = validateState(rawState);
  if (!vs.ok) return FAIL(vs.error, vs.detail ?? null);
  const state = freezeState(vs.state);
  return Object.freeze({
    ok: true,
    moduleId: MODULE_ID,
    moduleVersion: MODULE_VERSION,
    accountId: state.accountId,
    revision: state.revision,
    json: JSON.stringify(state),
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

export function restoreSharedStash(jsonString, rawOptions) {
  if (typeof jsonString !== 'string' || jsonString.length === 0 || jsonString.length > MAX_SNAPSHOT_JSON_LENGTH) {
    return FAIL('INVALID_SNAPSHOT_JSON');
  }
  const r = readObject(
    rawOptions,
    ['expectedAccountId', 'expectedRevision', 'expectedCharacterIds'],
    ['expectedAccountId', 'expectedRevision'],
  );
  if (!r.ok) return FAIL(r.error === 'INVALID_OBJECT' ? 'MISSING_RESTORE_EXPECTATION' : r.error, r.detail ?? null);
  const f = r.fields;
  const expectedAccountId = f.get('expectedAccountId');
  const expectedRevision = f.get('expectedRevision');
  if (!isStrictString(expectedAccountId)) return FAIL('INVALID_EXPECTED_ACCOUNT_ID');
  if (!isStrictNonNegInt(expectedRevision, MAX_REVISION)) return FAIL('INVALID_EXPECTED_REVISION');
  let expectedCharacterIds = null;
  if (f.has('expectedCharacterIds')) {
    const chars = snapshotIdArray(f.get('expectedCharacterIds'), MAX_CHARACTERS, 'DUPLICATE_CHARACTER_ID');
    if (!chars.ok) return FAIL(chars.error, chars.detail ?? null);
    if (chars.value.length < 1) return FAIL('NO_CHARACTERS');
    expectedCharacterIds = chars.value;
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    return FAIL('JSON_PARSE_ERROR');
  }
  const vs = validateState(parsed);
  if (!vs.ok) return FAIL(vs.error, vs.detail ?? null);
  const s = vs.state;
  if (s.accountId !== expectedAccountId) return FAIL('ACCOUNT_MISMATCH', s.accountId);
  if (s.revision !== expectedRevision) {
    return FAIL('REVISION_MISMATCH', { expectedRevision, actualRevision: s.revision });
  }
  if (expectedCharacterIds !== null
    && (s.characterIds.length !== expectedCharacterIds.length
      || s.characterIds.some((c, i) => c !== expectedCharacterIds[i]))) {
    return FAIL('CHARACTER_IDS_MISMATCH');
  }
  return Object.freeze({
    ok: true,
    moduleId: MODULE_ID,
    moduleVersion: MODULE_VERSION,
    accountId: s.accountId,
    revision: s.revision,
    state: freezeState(s),
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}
