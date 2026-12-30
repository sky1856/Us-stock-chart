/**
 * Dark Salt — Batch 12
 * shared_stash_ledger_v1.mjs  (v1.3.0 — 닷 8124306156 P1: 직업 매핑/책 UID 계약)
 *
 * 계정 공유 창고(부캐 연계) 순수 원장
 * - 상태 결속: create 입력의 accountId + characterIds 를 state 에 고정.
 *   deposit/withdraw 는 accountId 일치 + 등록 characterId 만 허용.
 * - 아이템 화이트리스트: 정본 itemId skill_book:<skillId> /
 *   aura_book:<skillId> (카탈로그 작업자 합의 형식) + 상점 id 3종만
 *   허용하고 kind·skillId·targetClass 는 정본에서 도출·보존한다
 *   (입력 불일치 거부, 접두사-종류 불일치·미등록 skillId 거부,
 *   접두사 없는 bare skillId 거부).
 * - 동시성: txId + expectedRevision 을 hostCasCandidate 에 결속해 반환한다.
 *   반환은 후보일 뿐 applied:false · verified:false · requiresHostCas:true —
 *   호스트가 expectedRevision CAS 로 단 하나만 적용해야 하며, 같은 원본
 *   상태로 만든 두 번째 출고 후보는 CAS 에서 탈락한다(적용 후 재실행 시
 *   REVISION_MISMATCH / DUPLICATE_TX_ID / ITEM_NOT_FOUND).
 * - 상태 무결성: state 에 전체 내용(accountId/characterIds/maxSlots/
 *   revision/items[uid·itemId·skillId·kind·qty·targetClass·depositedBy]/
 *   consumedTxIds)의 stateDigest 를 결속한다. deposit/withdraw/
 *   serialize/restore 는 digest 불일치 상태를 거부하므로 아이템 교체·
 *   maxSlots 변조는 그 자체로 탐지된다. 단 digest 는 무키 해시라
 *   재계산 위조까지 막지는 못한다 — 권위는 호스트가 별도 보관한
 *   기대값에서 나온다.
 * - 복원: restoreSharedStash(json, { expectedAccountId, expectedRevision,
 *   expectedCharacterIds?, expectedStateDigest | (expectedMaxSlots +
 *   expectedItems) }) — 권위 기대값(expectedStateDigest 또는 정본
 *   슬롯+아이템 UID/내용 기대값)이 없으면 복원을 거부한다
 *   (MISSING_AUTHORITY_EXPECTATION). account/revision/characterIds
 *   기대값만으로는 내용 변조를 검증할 수 없기 때문이다.
 * - own-descriptor 전용 읽기: getter 미실행, Proxy/트랩 fail-closed,
 *   미지 키·심볼 키·희소 배열·커스텀 이터레이터 거부, 수치 상한 강제.
 * - revision 정합 불변식: revision === consumedTxIds.length,
 *   items.length <= revision, (revision - items.length) 짝수.
 * - 호스트 경계 직업 매핑 (v1.3.0 P1-1): targetClass 입력/기대값은
 *   호스트형 'ranger' 와 모듈형 'archer' 를 모두 받아
 *   job_promotion_tree_v1 단일 매핑으로 정규화해 저장하고, 반환은
 *   targetClass(모듈형)와 hostTargetClass(호스트형)를 함께 싣는다.
 * - 책 UID 계약 (v1.3.0 P1-3): skill_book/aura_book/skill_book_choice
 *   전부 1 UID = 1권(maxQty 1, 스택 금지). 전직 변경권만 스택
 *   소모품으로 남는다. 선택권 전환은 redeemSkillBookChoice
 *   (skill_book_rules_v1) 후보로 1 UID·1권·1회 수행한다.
 * - v1.4.0 (닷 8126861781 P1): 스택 소모품 부분 출고/합치기 입고.
 *   withdraw qty < 보유 qty 면 잔량은 원래 UID 로 창고에 남고,
 *   출고분은 호스트가 발행한 withdrawnItemUid(신규·충돌 검사)로
 *   분리된다. 같은 스택 UID 재입고는 합계 maxQty 이내면 합쳐진다.
 *   부분 출고/합치기는 슬롯 수가 변하지 않으므로 revision-items
 *   짝수 불변식은 제거하고 revision === consumedTxIds.length 와
 *   items.length <= revision 만 유지한다. v1.3.0 상태는 digest 를
 *   그 버전으로 검증한 뒤 v1.4.0 으로 올려 수용한다.
 */

import { SKILL_CATALOG } from './skill_catalog_65_v1.mjs';
import {
  MODULE_CLASS_TO_HOST_CLASS,
  normalizeModuleClassId,
} from './job_promotion_tree_v1.mjs';

export const MODULE_ID = 'shared_stash_ledger_v1';
export const MODULE_VERSION = '1.6.0';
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
  'skill_book_choice:common',
  'skill_book_choice:uncommon',
  'promotion_change_scroll',
]);

function buildItemCatalog() {
  const map = {};
  try {
    for (const id of Object.keys(SKILL_CATALOG)) {
      const entry = SKILL_CATALOG[id];
      if (!entry || typeof entry !== 'object') continue;
      // 카탈로그 정본 itemId/kind/skillId 를 그대로 쓰되, 합의 형식
      // (skill_book:<skillId> / aura_book:<skillId>)과 어긋나면 제외한다.
      const expectedKind = entry.category === 'shared_aura' ? 'aura_book'
        : entry.category === 'branch' ? 'skill_book' : null;
      if (expectedKind === null) continue;
      if (entry.kind !== expectedKind || entry.skillId !== id) continue;
      if (entry.itemId !== `${expectedKind}:${id}`) continue;
      if (expectedKind === 'aura_book') {
        map[entry.itemId] = Object.freeze({ itemId: entry.itemId, skillId: id, kind: 'aura_book', targetClass: null, hostTargetClass: null, maxQty: 1, uidContract: 'one_uid_one_book', stackAllowed: false });
      } else if (BASE_CLASSES.includes(entry.baseClass)) {
        map[entry.itemId] = Object.freeze({ itemId: entry.itemId, skillId: id, kind: 'skill_book', targetClass: entry.baseClass, hostTargetClass: MODULE_CLASS_TO_HOST_CLASS[entry.baseClass], maxQty: 1, uidContract: 'one_uid_one_book', stackAllowed: false });
      }
      // 정본 형태가 아닌 카탈로그 항목은 화이트리스트에 넣지 않는다(fail-closed).
    }
  } catch {
    // 카탈로그 읽기 실패 시 스킬책은 전부 미등록으로 거부된다.
  }
  // 선택권도 책이다: 1 UID = 1권, 스택 금지 (전환은 1 UID·1권·1회).
  map['skill_book_choice:common'] = Object.freeze({ itemId: 'skill_book_choice:common', skillId: null, kind: 'skill_book_choice', targetClass: null, hostTargetClass: null, maxQty: 1, uidContract: 'one_uid_one_book', stackAllowed: false });
  map['skill_book_choice:uncommon'] = Object.freeze({ itemId: 'skill_book_choice:uncommon', skillId: null, kind: 'skill_book_choice', targetClass: null, hostTargetClass: null, maxQty: 1, uidContract: 'one_uid_one_book', stackAllowed: false });
  map.promotion_change_scroll = Object.freeze({ itemId: 'promotion_change_scroll', skillId: null, kind: 'consumable', targetClass: null, hostTargetClass: null, maxQty: MAX_ITEM_QTY, uidContract: 'stackable_consumable', stackAllowed: true });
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
 * exact=true (state 내부): 7필드 전부 필수, kind/skillId/targetClass/depositedBy 정본 일치 필수.
 * exact=false (deposit 입력): itemUid/itemId/qty 필수, kind/skillId/targetClass/depositedBy 는
 *   생략 시 정본/characterId 로 도출, 있으면 불일치 거부.
 */
function validateItem(raw, { characterIds, characterId = null, exact = false }) {
  const allowed = exact
    ? ['itemUid', 'itemId', 'skillId', 'kind', 'qty', 'targetClass', 'depositedBy']
    : ['itemUid', 'itemId', 'skillId', 'kind', 'qty', 'targetClass', 'hostTargetClass', 'depositedBy'];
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
  if (f.has('skillId') && f.get('skillId') !== canon.skillId) {
    return { ok: false, error: 'SKILL_ID_MISMATCH', detail: canon.skillId };
  }
  if (f.has('kind') && f.get('kind') !== canon.kind) {
    return { ok: false, error: 'ITEM_KIND_MISMATCH', detail: canon.kind };
  }
  // targetClass/hostTargetClass 주장은 호스트형(ranger) 표기도 허용한다.
  for (const claimKey of ['targetClass', 'hostTargetClass']) {
    if (!f.has(claimKey)) continue;
    const claim = f.get(claimKey);
    const normalizedClaim = claim === null ? null : normalizeModuleClassId(claim);
    if (normalizedClaim !== canon.targetClass) {
      return { ok: false, error: 'TARGET_CLASS_MISMATCH', detail: canon.targetClass };
    }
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
      skillId: canon.skillId,
      kind: canon.kind,
      qty,
      targetClass: canon.targetClass,
      depositedBy,
    }),
  };
}

const STATE_KEYS = Object.freeze([
  'moduleId', 'version', 'accountId', 'characterIds', 'maxSlots', 'revision', 'items', 'consumedTxIds', 'stateDigest',
]);

// 무키 내용 digest (FNV-1a 64bit x2, 정/역방향). 비밀키가 아니므로
// 재계산 위조 방지는 호스트 보관 expectedStateDigest/내용 기대값의 몫이다.
function fnv1a64(str, reverse) {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = (1n << 64n) - 1n;
  for (let n = 0; n < str.length; n++) {
    const i = reverse ? str.length - 1 - n : n;
    hash ^= BigInt(str.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

function computeStateDigest(s, version = MODULE_VERSION) {
  const canonical = JSON.stringify([
    MODULE_ID, version, s.accountId, s.characterIds, s.maxSlots, s.revision,
    s.items.map((it) => [it.itemUid, it.itemId, it.skillId, it.kind, it.qty, it.targetClass, it.depositedBy]),
    s.consumedTxIds,
  ]);
  return fnv1a64(canonical, false) + fnv1a64(canonical, true);
}

function isStateDigest(v) {
  return typeof v === 'string' && /^[0-9a-f]{32}$/.test(v);
}

function validateState(raw) {
  const r = readObject(raw, STATE_KEYS, STATE_KEYS);
  if (!r.ok) return r.error === 'INVALID_OBJECT' ? { ok: false, error: 'INVALID_STATE' } : r;
  const f = r.fields;
  if (f.get('moduleId') !== MODULE_ID) return { ok: false, error: 'INVALID_MODULE_ID' };
  const stateVersion = f.get('version');
  if (stateVersion !== MODULE_VERSION && stateVersion !== '1.5.0' && stateVersion !== '1.4.0' && stateVersion !== '1.3.0') {
    return { ok: false, error: 'INVALID_VERSION' };
  }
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
  // 부분 출고/합치기 입고는 슬롯 불변이라 짝수 불변식은 두지 않는다.
  if (items.value.length > revision) {
    return { ok: false, error: 'REVISION_ITEMS_MISMATCH' };
  }

  const state = {
    accountId,
    characterIds,
    maxSlots,
    revision,
    items: items.value,
    consumedTxIds: tx.value,
  };
  const claimedDigest = f.get('stateDigest');
  if (!isStateDigest(claimedDigest) || claimedDigest !== computeStateDigest(state, stateVersion)) {
    return { ok: false, error: 'STATE_DIGEST_MISMATCH' };
  }
  return { ok: true, state: { ...state, stateDigest: claimedDigest } };
}

function freezeState(s) {
  const items = s.items.map((it) => Object.freeze({ ...it }));
  const content = {
    accountId: s.accountId,
    characterIds: [...s.characterIds],
    maxSlots: s.maxSlots,
    revision: s.revision,
    items,
    consumedTxIds: [...s.consumedTxIds],
  };
  return Object.freeze({
    moduleId: MODULE_ID,
    version: MODULE_VERSION,
    accountId: s.accountId,
    characterIds: Object.freeze(content.characterIds),
    maxSlots: s.maxSlots,
    revision: s.revision,
    items: Object.freeze(items),
    consumedTxIds: Object.freeze(content.consumedTxIds),
    stateDigest: computeStateDigest(content),
  });
}

function hostCasCandidate({ operation, state, characterId, txId, expectedRevision, itemUid, itemId, skillId = null, previousStateDigest = null, qty = null, previousQty = null, remainingQty = null, withdrawnItemUid = null, remainingItemUid = null }) {
  const canon = itemId === null ? null : canonicalFor(itemId);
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
    skillId,
    targetClass: canon === null ? null : canon.targetClass,
    hostTargetClass: canon === null ? null : canon.hostTargetClass,
    uidContract: canon === null ? null : canon.uidContract,
    stackAllowed: canon === null ? null : canon.stackAllowed,
    qty,
    previousQty,
    remainingQty,
    withdrawnItemUid,
    remainingItemUid,
    // 호스트 CAS: 권위 상태 digest 가 expectedStateDigest 와 같을 때만
    // 적용하고, 적용 후 stateDigest 를 새 권위 기대값으로 보관할 것.
    expectedStateDigest: previousStateDigest,
    stateDigest: state.stateDigest,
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
    stateDigest: state.stateDigest,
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
  const existingIdx = s.items.findIndex((it) => it.itemUid === vItem.item.itemUid);
  const canon = canonicalFor(vItem.item.itemId);
  let nextItems;
  let mergedQty = vItem.item.qty;
  let previousQty = 0;
  if (existingIdx !== -1) {
    const existing = s.items[existingIdx];
    // 같은 스택 UID 재입고는 합치기만 허용한다 (책은 1 UID = 1권이라 불가).
    if (!canon.stackAllowed || existing.itemId !== vItem.item.itemId) {
      return FAIL('DUPLICATE_ITEM_UID', vItem.item.itemUid);
    }
    previousQty = existing.qty;
    mergedQty = existing.qty + vItem.item.qty;
    if (mergedQty > canon.maxQty) {
      return FAIL('STACK_QTY_EXCEEDED', { itemUid: vItem.item.itemUid, previousQty, depositQty: vItem.item.qty, maxQty: canon.maxQty });
    }
    nextItems = s.items.map((it, i) => (i === existingIdx
      ? Object.freeze({ ...it, qty: mergedQty }) : it));
  } else {
    if (s.items.length >= s.maxSlots) return FAIL('STASH_FULL', s.maxSlots);
    nextItems = [...s.items, vItem.item];
  }

  const state = freezeState({
    ...s,
    revision: s.revision + 1,
    items: nextItems,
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
    itemId: vItem.item.itemId,
    skillId: vItem.item.skillId,
    targetClass: vItem.item.targetClass,
    hostTargetClass: vItem.item.targetClass === null
      ? null : MODULE_CLASS_TO_HOST_CLASS[vItem.item.targetClass],
    item: Object.freeze({ ...vItem.item, qty: mergedQty }),
    qty: vItem.item.qty,
    previousQty,
    remainingQty: mergedQty,
    merged: existingIdx !== -1,
    state,
    previousStateDigest: s.stateDigest,
    stateDigest: state.stateDigest,
    hostCasCandidate: hostCasCandidate({
      operation: 'DEPOSIT', state, characterId, txId: bind.txId,
      expectedRevision: bind.expectedRevision, itemUid: vItem.item.itemUid, itemId: vItem.item.itemId,
      skillId: vItem.item.skillId, previousStateDigest: s.stateDigest,
      qty: vItem.item.qty, previousQty, remainingQty: mergedQty,
      remainingItemUid: vItem.item.itemUid,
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
    ['accountId', 'characterId', 'withdrawnBy', 'txId', 'expectedRevision', 'itemUid', 'qty', 'withdrawnItemUid'],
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
  const stored = s.items[idx];
  const canon = canonicalFor(stored.itemId);
  const withdrawQty = f.has('qty') ? f.get('qty') : stored.qty;
  if (!isStrictPosInt(withdrawQty, stored.qty)) {
    return FAIL('INVALID_WITHDRAW_QTY', { qty: withdrawQty ?? null, storedQty: stored.qty });
  }
  if (!canon.stackAllowed && withdrawQty !== 1) {
    return FAIL('BOOK_WITHDRAW_QTY_MUST_BE_ONE', { qty: withdrawQty });
  }
  const remainingQty = stored.qty - withdrawQty;
  const partial = remainingQty > 0;
  // 부분 출고분은 잔량과 UID 를 공유할 수 없다: 호스트 발행 신규 UID 필수.
  let withdrawnItemUid = itemUid;
  if (partial) {
    withdrawnItemUid = f.has('withdrawnItemUid') ? f.get('withdrawnItemUid') : null;
    if (!isStrictString(withdrawnItemUid)) return FAIL('MISSING_WITHDRAWN_ITEM_UID');
    if (withdrawnItemUid === itemUid || withdrawnItemUid === bind.txId
      || s.items.some((it) => it.itemUid === withdrawnItemUid)
      || s.consumedTxIds.includes(withdrawnItemUid)) {
      return FAIL('WITHDRAWN_ITEM_UID_COLLISION', withdrawnItemUid);
    }
  } else if (f.has('withdrawnItemUid') && f.get('withdrawnItemUid') !== itemUid) {
    return FAIL('WITHDRAWN_ITEM_UID_MISMATCH', itemUid);
  }
  const removed = Object.freeze({ ...stored, itemUid: withdrawnItemUid, qty: withdrawQty });

  const state = freezeState({
    ...s,
    revision: s.revision + 1,
    items: partial
      ? s.items.map((it, i) => (i === idx ? Object.freeze({ ...it, qty: remainingQty }) : it))
      : s.items.filter((_, i) => i !== idx),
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
    qty: withdrawQty,
    previousQty: stored.qty,
    remainingQty,
    partial,
    withdrawnItemUid,
    remainingItemUid: partial ? itemUid : null,
    itemId: removed.itemId,
    skillId: removed.skillId,
    targetClass: removed.targetClass,
    hostTargetClass: removed.targetClass === null
      ? null : MODULE_CLASS_TO_HOST_CLASS[removed.targetClass],
    state,
    previousStateDigest: s.stateDigest,
    stateDigest: state.stateDigest,
    hostCasCandidate: hostCasCandidate({
      operation: 'WITHDRAW', state, characterId, txId: bind.txId,
      expectedRevision: bind.expectedRevision, itemUid, itemId: removed.itemId,
      skillId: removed.skillId, previousStateDigest: s.stateDigest,
      qty: withdrawQty, previousQty: stored.qty, remainingQty,
      withdrawnItemUid, remainingItemUid: partial ? itemUid : null,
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
    stateDigest: state.stateDigest,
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
    ['expectedAccountId', 'expectedRevision', 'expectedCharacterIds',
      'expectedStateDigest', 'expectedMaxSlots', 'expectedItems'],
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

  // 권위 기대값: expectedStateDigest 단독, 또는 expectedMaxSlots+
  // expectedItems(정본 슬롯·아이템 UID/내용) 쌍 중 하나는 필수다.
  let expectedStateDigest = null;
  if (f.has('expectedStateDigest')) {
    expectedStateDigest = f.get('expectedStateDigest');
    if (!isStateDigest(expectedStateDigest)) return FAIL('INVALID_EXPECTED_STATE_DIGEST');
  }
  let expectedMaxSlots = null;
  if (f.has('expectedMaxSlots')) {
    expectedMaxSlots = f.get('expectedMaxSlots');
    if (!isStrictPosInt(expectedMaxSlots, HARD_MAX_SLOTS)) return FAIL('INVALID_EXPECTED_MAX_SLOTS');
  }
  let expectedItems = null;
  if (f.has('expectedItems')) {
    const seenUid = new Set();
    const snap = snapshotArray(f.get('expectedItems'), HARD_MAX_SLOTS, (value) => {
      const ir = readObject(
        value,
        ['itemUid', 'itemId', 'skillId', 'kind', 'qty', 'targetClass', 'hostTargetClass', 'depositedBy'],
        ['itemUid', 'itemId', 'qty'],
      );
      if (!ir.ok) return ir;
      const g = ir.fields;
      if (!isStrictString(g.get('itemUid'))) return { ok: false, error: 'INVALID_ITEM_UID' };
      if (seenUid.has(g.get('itemUid'))) return { ok: false, error: 'DUPLICATE_ITEM_UID', detail: g.get('itemUid') };
      seenUid.add(g.get('itemUid'));
      if (!isStrictString(g.get('itemId'))) return { ok: false, error: 'INVALID_ITEM_ID' };
      if (!isStrictPosInt(g.get('qty'), MAX_ITEM_QTY)) return { ok: false, error: 'INVALID_ITEM_QTY' };
      return { ok: true, value: g };
    });
    if (!snap.ok) return FAIL(snap.error, snap.detail ?? null);
    expectedItems = snap.value;
  }
  const hasDigestAuthority = expectedStateDigest !== null;
  const hasContentAuthority = expectedMaxSlots !== null && expectedItems !== null;
  if (!hasDigestAuthority && !hasContentAuthority) {
    return FAIL('MISSING_AUTHORITY_EXPECTATION',
      'expectedStateDigest or expectedMaxSlots+expectedItems required');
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
  // 권위 대조: digest 재계산 위조·내용 교체·슬롯 확장을 여기서 차단한다.
  if (hasDigestAuthority && s.stateDigest !== expectedStateDigest) {
    return FAIL('STATE_DIGEST_AUTHORITY_MISMATCH');
  }
  if (expectedMaxSlots !== null && s.maxSlots !== expectedMaxSlots) {
    return FAIL('MAX_SLOTS_MISMATCH', { expectedMaxSlots, actualMaxSlots: s.maxSlots });
  }
  if (expectedItems !== null) {
    if (expectedItems.length !== s.items.length) return FAIL('ITEMS_AUTHORITY_MISMATCH');
    const byUid = new Map(s.items.map((it) => [it.itemUid, it]));
    for (const g of expectedItems) {
      const actual = byUid.get(g.get('itemUid'));
      if (!actual) return FAIL('ITEMS_AUTHORITY_MISMATCH', g.get('itemUid'));
      for (const key of ['itemId', 'skillId', 'kind', 'qty', 'depositedBy']) {
        if (g.has(key) && g.get(key) !== actual[key]) {
          return FAIL('ITEMS_AUTHORITY_MISMATCH', { itemUid: actual.itemUid, field: key });
        }
      }
      for (const key of ['targetClass', 'hostTargetClass']) {
        if (!g.has(key)) continue;
        const claim = g.get(key);
        const normalizedClaim = claim === null ? null : normalizeModuleClassId(claim);
        if (normalizedClaim !== actual.targetClass) {
          return FAIL('ITEMS_AUTHORITY_MISMATCH', { itemUid: actual.itemUid, field: key });
        }
      }
    }
  }
  const state = freezeState(s);
  return Object.freeze({
    ok: true,
    moduleId: MODULE_ID,
    moduleVersion: MODULE_VERSION,
    accountId: s.accountId,
    revision: s.revision,
    state,
    stateDigest: state.stateDigest,
    authorityMode: hasDigestAuthority ? 'expected_state_digest' : 'expected_slots_and_items',
    authorityExpectationMatched: true,
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

// Capacity migration is not an inventory transaction. Validate the old
// snapshot and its authority before binding the new capacity to the exact
// same items, revision and consumed transaction IDs. The host must still
// compare the source and commit the candidate.
export function restoreSharedStash24To48(jsonString, rawOptions) {
  const restored = restoreSharedStash(jsonString, rawOptions);
  if (!restored.ok) return restored;
  if (restored.state.maxSlots !== DEFAULT_MAX_SLOTS) return FAIL('MAX_SLOTS_MISMATCH');
  const state = freezeState({ ...restored.state, maxSlots: 48 });
  return Object.freeze({
    ...restored,
    previousStateDigest: restored.stateDigest,
    state,
    stateDigest: state.stateDigest,
  });
}
