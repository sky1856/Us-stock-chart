// dark_salt_economy_tx_guard_v1 — 본편 경제 거래 순수 계약 (import 0)
// 닷 8161849295 P0/P1 중 Muse 몫만 분리: 창고 정확 UID 이동, 중복 요청 차단,
// 계정 공용 창고 보존, 상점 offer 재확인, 부분 저장 실패 시 성공 금지/복구 분류,
// 가방 표시 서명. 초코 본편 파일은 수정하지 않으며 호스트가 candidate를 단일
// 권위 거래로 저장하고 readback으로 확정해야 한다. verified/applied=false.
export const MODULE_ID = 'dark_salt_economy_tx_guard_v1';
export const MODULE_VERSION = '1.0.0';
export const BLOCK_META = Object.freeze({ id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]) });
export const LIMITS = Object.freeze({
  maxItemsPerStore: 512, maxBatchUids: 64, maxCharacters: 64,
  maxProcessed: 1000, maxGold: 999999999, maxQty: 9999, maxStat: 999999,
});

const ID_RE = /^[A-Za-z0-9_-]{1,48}$/;
const UID_RE = /^[A-Za-z0-9_:-]{1,64}$/;
const fail = (reason) => Object.freeze({ ok: false, reason, verified: false, applied: false });
const isId = (v) => typeof v === 'string' && ID_RE.test(v) && v !== '__proto__' && v !== 'constructor' && v !== 'prototype';
const isUid = (v) => typeof v === 'string' && UID_RE.test(v) && v !== '__proto__' && v !== 'constructor' && v !== 'prototype';
const isInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;

function isPlain(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  try { const p = Object.getPrototypeOf(v); return p === Object.prototype || p === null; } catch { return false; }
}
// descriptor로만 읽는 plain 복사본. getter/Proxy trap/throw/미허용 키는 전부 거부.
function readPlain(v, allowed) {
  try {
    if (!isPlain(v)) return null;
    const out = {};
    for (const k of Reflect.ownKeys(v)) {
      if (typeof k !== 'string' || !allowed.has(k)) return null;
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !('value' in d)) return null;
      out[k] = d.value;
    }
    return out;
  } catch { return null; }
}
function readArray(v, cap) {
  try {
    if (!Array.isArray(v)) return null;
    const lenD = Object.getOwnPropertyDescriptor(v, 'length');
    if (!lenD || !('value' in lenD) || !isInt(lenD.value, 0, cap)) return null;
    const len = lenD.value;
    for (const k of Reflect.ownKeys(v)) {
      if (k === 'length') continue;
      if (typeof k !== 'string' || !/^(0|[1-9][0-9]*)$/.test(k) || Number(k) >= len) return null;
    }
    const out = new Array(len);
    for (let i = 0; i < len; i++) {
      const d = Object.getOwnPropertyDescriptor(v, String(i));
      if (!d || !('value' in d)) return null;
      out[i] = d.value;
    }
    return out;
  } catch { return null; }
}
function readUidList(v, cap) {
  const arr = readArray(v, cap);
  if (!arr) return null;
  const seen = new Set();
  for (const uid of arr) {
    if (!isUid(uid) || seen.has(uid)) return null;
    seen.add(uid);
  }
  return arr;
}
function digestOf(canonical) {
  let h1 = 2166136261; let h2 = 42424242;
  for (let i = 0; i < canonical.length; i++) {
    const c = canonical.charCodeAt(i);
    h1 ^= c; h1 = Math.imul(h1, 16777619);
    h2 ^= c + i; h2 = Math.imul(h2, 2654435761);
  }
  return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0'));
}
function candidate(kind, requestId, payload) {
  const canonical = JSON.stringify(payload);
  const digest = digestOf(canonical);
  return Object.freeze({
    ok: true, kind: 'host_tx_candidate', txKind: kind, requestId,
    txId: `tx:${requestId}:${digest}`, digest,
    payload: Object.freeze(payload), verified: false, applied: false,
    successAllowed: false, // 저장+readback 확정 전에는 성공 표시 금지
  });
}

// 창고 이동 계획: 인덱스가 아닌 정확 UID만, 같은 UID 중복 선택은 거부한다.
// 캐릭터/창고 양쪽에 같은 UID가 이미 있으면 복제 상태라 계획 자체를 거부한다.
export function planStashTransfer(input) {
  const inp = readPlain(input, new Set(['accountId', 'characterId', 'requestId', 'direction',
    'uids', 'characterUids', 'stashUids', 'expected', 'current']));
  if (!inp || !isId(inp.accountId) || !isId(inp.characterId) || !isId(inp.requestId)) return fail('INVALID_INPUT');
  if (inp.direction !== 'deposit' && inp.direction !== 'withdraw') return fail('INVALID_DIRECTION');
  const uids = readUidList(inp.uids, LIMITS.maxBatchUids);
  const characterUids = readUidList(inp.characterUids, LIMITS.maxItemsPerStore);
  const stashUids = readUidList(inp.stashUids, LIMITS.maxItemsPerStore);
  if (!uids || uids.length === 0 || !characterUids || !stashUids) return fail('INVALID_UIDS');
  const expected = readPlain(inp.expected, new Set(['characterRevision', 'stashRevision']));
  const current = readPlain(inp.current, new Set(['characterRevision', 'stashRevision']));
  if (!expected || !current
    || !isInt(expected.characterRevision, 0, Number.MAX_SAFE_INTEGER - 1)
    || !isInt(expected.stashRevision, 0, Number.MAX_SAFE_INTEGER - 1)
    || !isInt(current.characterRevision, 0, Number.MAX_SAFE_INTEGER - 1)
    || !isInt(current.stashRevision, 0, Number.MAX_SAFE_INTEGER - 1)) return fail('INVALID_REVISION');
  if (expected.characterRevision !== current.characterRevision
    || expected.stashRevision !== current.stashRevision) return fail('STALE_REVISION');
  const charSet = new Set(characterUids); const stashSet = new Set(stashUids);
  for (const uid of characterUids) if (stashSet.has(uid)) return fail('DUPLICATED_UID_STATE');
  const source = inp.direction === 'deposit' ? charSet : stashSet;
  const dest = inp.direction === 'deposit' ? stashSet : charSet;
  for (const uid of uids) {
    if (!source.has(uid)) return fail('UID_NOT_IN_SOURCE');
    if (dest.has(uid)) return fail('UID_ALREADY_IN_DEST');
  }
  const moveSet = new Set(uids);
  const nextCharacter = inp.direction === 'deposit'
    ? characterUids.filter((u) => !moveSet.has(u)) : [...characterUids, ...uids];
  const nextStash = inp.direction === 'deposit'
    ? [...stashUids, ...uids] : stashUids.filter((u) => !moveSet.has(u));
  if (nextCharacter.length > LIMITS.maxItemsPerStore || nextStash.length > LIMITS.maxItemsPerStore) return fail('STORE_CAP');
  return candidate('stash_transfer', inp.requestId, {
    accountId: inp.accountId, characterId: inp.characterId, direction: inp.direction,
    uids: [...uids].sort(),
    moves: [...uids].sort().map((uid) => Object.freeze({
      uid, from: inp.direction === 'deposit' ? 'character' : 'stash',
      to: inp.direction === 'deposit' ? 'stash' : 'character',
    })),
    before: Object.freeze({ characterUids: [...characterUids].sort(), stashUids: [...stashUids].sort() }),
    after: Object.freeze({ characterUids: [...nextCharacter].sort(), stashUids: [...nextStash].sort() }),
    preconditions: Object.freeze({ ...expected }),
    nextRevisions: Object.freeze({
      characterRevision: expected.characterRevision + 1, stashRevision: expected.stashRevision + 1,
    }),
  });
}

// 신규 캐릭터: 계정 공용 창고는 절대 초기화하지 않는다. 보존이 candidate에 명시된다.
export function planNewCharacterPreservingStash(input) {
  const inp = readPlain(input, new Set(['accountId', 'requestId', 'newCharacterId',
    'existingCharacterIds', 'stashUids', 'stashRevision']));
  if (!inp || !isId(inp.accountId) || !isId(inp.requestId) || !isId(inp.newCharacterId)) return fail('INVALID_INPUT');
  const existingRaw = readArray(inp.existingCharacterIds, LIMITS.maxCharacters);
  const stashUids = readUidList(inp.stashUids, LIMITS.maxItemsPerStore);
  if (!existingRaw || !stashUids || !isInt(inp.stashRevision, 0, Number.MAX_SAFE_INTEGER - 1)) return fail('INVALID_INPUT');
  const existing = new Set();
  for (const id of existingRaw) {
    if (!isId(id) || existing.has(id)) return fail('INVALID_CHARACTERS');
    existing.add(id);
  }
  if (existing.has(inp.newCharacterId)) return fail('CHARACTER_EXISTS');
  return candidate('new_character', inp.requestId, {
    accountId: inp.accountId, newCharacterId: inp.newCharacterId,
    stashAction: 'preserve', stashUids: [...stashUids].sort(),
    preconditions: Object.freeze({ stashRevision: inp.stashRevision }),
    nextRevisions: Object.freeze({ stashRevision: inp.stashRevision }),
  });
}

// 상점 구매 계획: 화면 선택과 현재 offer의 itemId·price·day가 정확히 같아야 한다.
// 자정에 generic offer가 바뀌면 OFFER_CHANGED로 거부하고 재선택을 요구한다.
export function planShopPurchase(input) {
  const inp = readPlain(input, new Set(['accountId', 'characterId', 'requestId', 'offer',
    'selected', 'gold', 'inventoryUids', 'newUid', 'expectedRevision', 'currentRevision']));
  if (!inp || !isId(inp.accountId) || !isId(inp.characterId) || !isId(inp.requestId)) return fail('INVALID_INPUT');
  const offer = readPlain(inp.offer, new Set(['offerId', 'itemId', 'price', 'day', 'stock']));
  const selected = readPlain(inp.selected, new Set(['itemId', 'price', 'day']));
  if (!offer || !selected || !isId(offer.offerId) || !isId(offer.itemId) || !isId(selected.itemId)) return fail('INVALID_OFFER');
  if (!isInt(offer.price, 0, LIMITS.maxGold) || !isInt(selected.price, 0, LIMITS.maxGold)
    || !isInt(offer.day, 0, 1000000) || !isInt(selected.day, 0, 1000000)
    || !isInt(offer.stock, 0, LIMITS.maxQty)) return fail('INVALID_OFFER');
  if (offer.itemId !== selected.itemId || offer.price !== selected.price || offer.day !== selected.day) return fail('OFFER_CHANGED');
  if (offer.stock === 0) return fail('OUT_OF_STOCK');
  if (!isInt(inp.gold, 0, LIMITS.maxGold)) return fail('INVALID_GOLD');
  if (inp.gold < offer.price) return fail('INSUFFICIENT_GOLD');
  const inventoryUids = readUidList(inp.inventoryUids, LIMITS.maxItemsPerStore);
  if (!inventoryUids || !isUid(inp.newUid)) return fail('INVALID_INVENTORY');
  if (inventoryUids.includes(inp.newUid)) return fail('UID_EXISTS');
  if (inventoryUids.length >= LIMITS.maxItemsPerStore) return fail('STORE_CAP');
  if (!isInt(inp.expectedRevision, 0, Number.MAX_SAFE_INTEGER - 1)
    || !isInt(inp.currentRevision, 0, Number.MAX_SAFE_INTEGER - 1)) return fail('INVALID_REVISION');
  if (inp.expectedRevision !== inp.currentRevision) return fail('STALE_REVISION');
  return candidate('shop_purchase', inp.requestId, {
    accountId: inp.accountId, characterId: inp.characterId,
    offerId: offer.offerId, itemId: offer.itemId, price: offer.price, day: offer.day,
    goldBefore: inp.gold, goldAfter: inp.gold - offer.price,
    stockBefore: offer.stock, stockAfter: offer.stock - 1, newUid: inp.newUid,
    preconditions: Object.freeze({ revision: inp.expectedRevision }),
    nextRevisions: Object.freeze({ revision: inp.expectedRevision + 1 }),
  });
}

// 같은 requestId 재전송: 정확히 같은 candidate면 부작용 없는 replay,
// 내용이 다르면 conflict. txId만 같고 requestId가 달라도 conflict다.
export function replayDecision(input) {
  const inp = readPlain(input, new Set(['candidate', 'processed']));
  if (!inp) return fail('INVALID_INPUT');
  const cand = readPlain(inp.candidate, new Set(['requestId', 'txId', 'digest',
    'ok', 'kind', 'txKind', 'payload', 'verified', 'applied', 'successAllowed']));
  const processedRaw = readArray(inp.processed, LIMITS.maxProcessed);
  if (!cand || !processedRaw || !isId(cand.requestId)
    || typeof cand.txId !== 'string' || typeof cand.digest !== 'string') return fail('INVALID_INPUT');
  for (const entry of processedRaw) {
    const e = readPlain(entry, new Set(['requestId', 'txId', 'digest']));
    if (!e || !isId(e.requestId) || typeof e.txId !== 'string' || typeof e.digest !== 'string') return fail('INVALID_PROCESSED');
    if (e.requestId === cand.requestId && e.txId === cand.txId && e.digest === cand.digest) {
      return Object.freeze({ ok: true, outcome: 'exact_replay_no_side_effect', verified: false, applied: false });
    }
    if (e.requestId === cand.requestId || e.txId === cand.txId) {
      return Object.freeze({ ok: false, reason: 'REQUEST_CONFLICT', outcome: 'conflict', verified: false, applied: false });
    }
  }
  return Object.freeze({ ok: true, outcome: 'new', verified: false, applied: false });
}

// 저장 결과 분류: 부분 실패·불명·readback 불일치는 절대 성공이 아니다.
// committed는 전 store ok + readback after + 영수증 txId 일치일 때만이다.
export function classifyPersistOutcome(input) {
  const inp = readPlain(input, new Set(['txId', 'stores', 'readback']));
  if (!inp || typeof inp.txId !== 'string' || inp.txId.length === 0 || inp.txId.length > 160) return fail('INVALID_INPUT');
  const stores = readPlain(inp.stores, new Set(['character', 'stash', 'receipt']));
  const readback = readPlain(inp.readback, new Set(['placement', 'receiptTxId']));
  if (!stores || !readback) return fail('INVALID_INPUT');
  const states = [stores.character, stores.stash, stores.receipt];
  if (!states.every((s) => s === 'ok' || s === 'failed' || s === 'unknown')) return fail('INVALID_STORE_STATE');
  if (!['before', 'after', 'mixed', 'unknown'].includes(readback.placement)) return fail('INVALID_READBACK');
  if (readback.receiptTxId !== null && typeof readback.receiptTxId !== 'string') return fail('INVALID_READBACK');
  const base = { ok: true, txId: inp.txId, verified: false, applied: false };
  if (states.every((s) => s === 'ok') && readback.placement === 'after' && readback.receiptTxId === inp.txId) {
    return Object.freeze({ ...base, outcome: 'committed', successAllowed: true, retryAllowed: false, recoveryRequired: false });
  }
  if (states.every((s) => s === 'failed') && readback.placement === 'before' && readback.receiptTxId === null) {
    return Object.freeze({ ...base, outcome: 'failed_clean', successAllowed: false, retryAllowed: true, recoveryRequired: false });
  }
  return Object.freeze({ ...base, outcome: 'indeterminate', successAllowed: false, retryAllowed: false, recoveryRequired: true });
}

// 가방 표시 서명: UID·rarity·atk·name 등 실제 표시 필드를 전부 포함한다.
// 같은 catalog/수량이라도 UID나 표시값이 바뀌면 서명이 달라져 재렌더된다.
const BAG_KEYS = new Set(['uid', 'catalogId', 'qty', 'eq', 'stage', 'rarity', 'atk', 'name', 'revision']);
export function bagViewSignature(items) {
  const arr = readArray(items, 256);
  if (!arr) return fail('INVALID_ITEMS');
  const seen = new Set(); const rows = [];
  for (const raw of arr) {
    const it = readPlain(raw, BAG_KEYS);
    if (!it || !isUid(it.uid) || !isId(it.catalogId) || !isInt(it.qty, 0, LIMITS.maxQty)) return fail('INVALID_ITEM');
    if (seen.has(it.uid)) return fail('DUPLICATE_UID');
    seen.add(it.uid);
    const eq = it.eq === undefined ? null : it.eq;
    const stage = it.stage === undefined ? null : it.stage;
    const rarity = it.rarity === undefined ? null : it.rarity;
    const atk = it.atk === undefined ? null : it.atk;
    const name = it.name === undefined ? null : it.name;
    const revision = it.revision === undefined ? null : it.revision;
    if (eq !== null && typeof eq !== 'boolean') return fail('INVALID_ITEM');
    if (stage !== null && !isInt(stage, 0, 100)) return fail('INVALID_ITEM');
    if (rarity !== null && !isId(rarity)) return fail('INVALID_ITEM');
    if (atk !== null && !isInt(atk, 0, LIMITS.maxStat)) return fail('INVALID_ITEM');
    if (name !== null && (typeof name !== 'string' || name.length > 64 || /[\u0000-\u001f]/.test(name))) return fail('INVALID_ITEM');
    if (revision !== null && !isInt(revision, 0, Number.MAX_SAFE_INTEGER)) return fail('INVALID_ITEM');
    rows.push([it.uid, it.catalogId, it.qty, eq, stage, rarity, atk, name, revision]);
  }
  rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const signature = JSON.stringify(rows);
  return Object.freeze({ ok: true, signature, digest: digestOf(signature), verified: false, applied: false });
}
export function bagNeedsRender(previousSignature, items) {
  const next = bagViewSignature(items);
  if (!next.ok) return Object.freeze({ ok: false, reason: next.reason, needsRender: true, verified: false, applied: false });
  return Object.freeze({
    ok: true, needsRender: previousSignature !== next.signature, signature: next.signature,
    verified: false, applied: false,
  });
}
