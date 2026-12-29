// dark_salt_economy_tx_guard_v1 — 본편 경제 거래 순수 계약 (import 0)
// 닷 8161849295 P0/P1 + 8166216721 HOLD 5건 보완:
// 1) candidate payload deep immutable + canonical 전체 재검증(txKind/계정/캐릭터/
//    requestId/before·after/revisions/authority/storeBindings 결속)
// 2) processed 원장 전체 검증 후에만 replay 판정(중복·충돌·손상 fail-closed,
//    exact payload 증거 대조, digest 문자열 재사용 금지)
// 3) 입력 상한(512)과 게임 용량 분리: 창고 48·가방 capacity·계정 캐릭터 제한을
//    권위 설정 authority+configRevision으로 결속
// 4) 가방 서명은 표시 순서+viewRevision/folder/선택/capacity/표시 필드 전부 포함
// 5) persist 분류는 exact candidate+store revision/digest+durable receipt+
//    readback source/attempt 증거 결속 시에만 committed, 불명은 quarantine/freeze.
// 닷 8168686505 HOLD 3건 보완:
// 6) new_character는 account_roster 공통 CAS store에 roster revision/digest와
//    before/after 목록을 결속한다. 동시 생성 후보가 둘 다 valid여도 같은
//    expectedRevision·beforeDigest라 host CAS에서 하나만 commit 가능하다.
// 7) persist 증거는 현재 실행 expectedAttempt(attemptId+epoch)와 readback·
//    receipt가 모두 일치할 때만 인정한다. 옛 attempt 증거 재사용은 quarantine.
// 8) replay 원장은 durable commit receipt 기록만 인정한다. 미적용 plan 후보
//    자체를 넣으면 INVALID_PROCESSED이며 exact replay가 되지 않는다.
// 순수 분류기는 실제 저장 보장이 아니며 #947 host 원자성은 별도 CHOCO 범위다.
// verified/applied=false. 초코 본편 파일 수정 0줄.
export const MODULE_ID = 'dark_salt_economy_tx_guard_v1';
export const MODULE_VERSION = '1.2.0';
export const BLOCK_META = Object.freeze({ id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]) });
export const LIMITS = Object.freeze({
  maxInputItems: 512, maxBatchUids: 64, maxProcessed: 1000,
  stashCapacity: 48, maxBagCapacity: 256, maxCharactersCap: 64,
  maxGold: 999999999, maxQty: 9999, maxStat: 999999, maxCanonicalChars: 65536,
});

const ID_RE = /^[A-Za-z0-9_-]{1,48}$/;
const UID_RE = /^[A-Za-z0-9_:-]{1,64}$/;
const DIGEST_RE = /^[0-9a-f]{16}$/;
const fail = (reason, extra) => Object.freeze({ ok: false, reason, verified: false, applied: false, ...(extra || {}) });
const isId = (v) => typeof v === 'string' && ID_RE.test(v) && v !== '__proto__' && v !== 'constructor' && v !== 'prototype';
const isUid = (v) => typeof v === 'string' && UID_RE.test(v) && v !== '__proto__' && v !== 'constructor' && v !== 'prototype';
const isInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const isRev = (v) => isInt(v, 0, Number.MAX_SAFE_INTEGER - 1);

function isPlain(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  try { const p = Object.getPrototypeOf(v); return p === Object.prototype || p === null; } catch { return false; }
}
function readPlain(v, allowed) {
  try {
    if (!isPlain(v)) return null;
    const keys = Reflect.ownKeys(v);
    if (allowed && keys.length !== allowed.size) return null; // 누락 필드도 불일치
    const out = {};
    for (const k of keys) {
      if (typeof k !== 'string' || (allowed && !allowed.has(k))) return null;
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
  for (const uid of arr) { if (!isUid(uid) || seen.has(uid)) return null; seen.add(uid); }
  return arr;
}
// descriptor 기반 deep snapshot: plain data만, getter/Proxy/순환/과깊이 거부.
function snapshotDeep(v, depth, seen) {
  if (depth > 8) return undefined;
  if (v === null || typeof v === 'boolean' || typeof v === 'string') {
    return typeof v === 'string' && v.length > 256 ? undefined : v;
  }
  if (typeof v === 'number') return Number.isSafeInteger(v) ? v : undefined;
  if (typeof v !== 'object' || seen.has(v)) return undefined;
  seen.add(v);
  try {
    if (Array.isArray(v)) {
      const arr = readArray(v, LIMITS.maxInputItems);
      if (!arr) return undefined;
      const out = [];
      for (const el of arr) { const s = snapshotDeep(el, depth + 1, seen); if (s === undefined) return undefined; out.push(s); }
      return out;
    }
    if (!isPlain(v)) return undefined;
    const out = {};
    for (const k of Reflect.ownKeys(v)) {
      if (typeof k !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,47}$/.test(k)
        || k === '__proto__' || k === 'constructor' || k === 'prototype') return undefined;
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !('value' in d)) return undefined;
      const s = snapshotDeep(d.value, depth + 1, seen);
      if (s === undefined) return undefined;
      out[k] = s;
    }
    return out;
  } catch { return undefined; } finally { seen.delete(v); }
}
function deepFreeze(v) {
  if (v && typeof v === 'object') { for (const k of Object.keys(v)) deepFreeze(v[k]); Object.freeze(v); }
  return v;
}
function canonical(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
}
function digestOf(s) {
  let h1 = 2166136261; let h2 = 42424242;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 ^= c; h1 = Math.imul(h1, 16777619);
    h2 ^= c + i; h2 = Math.imul(h2, 2654435761);
  }
  return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0'));
}
const stateDigest = (obj) => digestOf(canonical(obj));
const sorted = (a) => [...a].sort();
const eqArr = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]);
const isSortedUidList = (a, cap) => Array.isArray(a) && a.length <= cap
  && a.every(isUid) && eqArr(a, sorted(a)) && new Set(a).size === a.length;

// 권위 설정: 창고 48 고정 canon, 가방/캐릭터 제한+configRevision 결속.
function readAuthority(v) {
  const a = readPlain(v, new Set(['stashCapacity', 'bagCapacity', 'maxCharacters', 'configRevision', 'expectedConfigRevision']));
  if (!a || a.stashCapacity !== LIMITS.stashCapacity
    || !isInt(a.bagCapacity, 1, LIMITS.maxBagCapacity)
    || !isInt(a.maxCharacters, 1, LIMITS.maxCharactersCap)
    || !isRev(a.configRevision) || a.configRevision !== a.expectedConfigRevision) return null;
  return { stashCapacity: a.stashCapacity, bagCapacity: a.bagCapacity, maxCharacters: a.maxCharacters, configRevision: a.configRevision };
}
function validAuthority(a) {
  return isPlain(a) && Object.keys(a).length === 4 && a.stashCapacity === LIMITS.stashCapacity
    && isInt(a.bagCapacity, 1, LIMITS.maxBagCapacity)
    && isInt(a.maxCharacters, 1, LIMITS.maxCharactersCap) && isRev(a.configRevision);
}
function binding(store, expectedRevision, nextRevision, beforeState, afterState) {
  return { store, expectedRevision, nextRevision, beforeDigest: stateDigest(beforeState), afterDigest: stateDigest(afterState) };
}
function candidate(txKind, payload) {
  const snap = snapshotDeep(payload, 0, new Set());
  const digest = digestOf(canonical(snap));
  return deepFreeze({
    ok: true, kind: 'host_tx_candidate', txKind, requestId: snap.requestId,
    txId: `tx:${snap.requestId}:${digest}`, digest, payload: snap,
    verified: false, applied: false, successAllowed: false,
  });
}

// ---- candidate 의미 재검증 (canonical 재계산의 전제) ----
function validBindings(bs, expected) {
  if (!Array.isArray(bs) || bs.length !== expected.length) return false;
  return bs.every((b, i) => isPlain(b) && Object.keys(b).length === 5
    && b.store === expected[i].store && b.expectedRevision === expected[i].expectedRevision
    && b.nextRevision === expected[i].nextRevision
    && b.beforeDigest === expected[i].beforeDigest && b.afterDigest === expected[i].afterDigest);
}
function validPayload(p) {
  if (!isPlain(p) || !isId(p.accountId) || !isId(p.requestId) || !validAuthority(p.authority)) return false;
  const auth = p.authority;
  if (p.txKind === 'stash_transfer') {
    if (Object.keys(p).length !== 13 || !isId(p.characterId)) return false;
    if (p.direction !== 'deposit' && p.direction !== 'withdraw') return false;
    if (!isSortedUidList(p.uids, LIMITS.maxBatchUids) || p.uids.length === 0) return false;
    if (!isPlain(p.before) || !isPlain(p.after)) return false;
    if (!isSortedUidList(p.before.characterUids, LIMITS.maxInputItems)
      || !isSortedUidList(p.before.stashUids, LIMITS.maxInputItems)
      || !isSortedUidList(p.after.characterUids, LIMITS.maxInputItems)
      || !isSortedUidList(p.after.stashUids, LIMITS.maxInputItems)) return false;
    if (p.before.stashUids.length > auth.stashCapacity || p.after.stashUids.length > auth.stashCapacity
      || p.before.characterUids.length > auth.bagCapacity || p.after.characterUids.length > auth.bagCapacity) return false;
    const charSet = new Set(p.before.characterUids);
    if (p.before.stashUids.some((u) => charSet.has(u))) return false;
    const move = new Set(p.uids);
    const src = p.direction === 'deposit' ? p.before.characterUids : p.before.stashUids;
    const dst = p.direction === 'deposit' ? p.before.stashUids : p.before.characterUids;
    if (!p.uids.every((u) => src.includes(u) && !dst.includes(u))) return false;
    const nextChar = p.direction === 'deposit'
      ? p.before.characterUids.filter((u) => !move.has(u)) : sorted([...p.before.characterUids, ...p.uids]);
    const nextStash = p.direction === 'deposit'
      ? sorted([...p.before.stashUids, ...p.uids]) : p.before.stashUids.filter((u) => !move.has(u));
    if (!eqArr(p.after.characterUids, nextChar) || !eqArr(p.after.stashUids, nextStash)) return false;
    if (!Array.isArray(p.moves) || p.moves.length !== p.uids.length) return false;
    const from = p.direction === 'deposit' ? 'character' : 'stash';
    const to = p.direction === 'deposit' ? 'stash' : 'character';
    if (!p.moves.every((m, i) => isPlain(m) && Object.keys(m).length === 3 && m.uid === p.uids[i] && m.from === from && m.to === to)) return false;
    if (!isPlain(p.preconditions) || !isPlain(p.nextRevisions)
      || !isRev(p.preconditions.characterRevision) || !isRev(p.preconditions.stashRevision)
      || p.nextRevisions.characterRevision !== p.preconditions.characterRevision + 1
      || p.nextRevisions.stashRevision !== p.preconditions.stashRevision + 1) return false;
    return validBindings(p.storeBindings, [
      binding('character', p.preconditions.characterRevision, p.nextRevisions.characterRevision,
        { characterId: p.characterId, uids: p.before.characterUids }, { characterId: p.characterId, uids: p.after.characterUids }),
      binding('stash', p.preconditions.stashRevision, p.nextRevisions.stashRevision,
        { accountId: p.accountId, uids: p.before.stashUids }, { accountId: p.accountId, uids: p.after.stashUids }),
    ]);
  }
  if (p.txKind === 'new_character') {
    if (Object.keys(p).length !== 14 || !isId(p.characterId) || p.characterId !== p.newCharacterId) return false;
    if (p.stashAction !== 'preserve') return false;
    const isRoster = (a) => Array.isArray(a) && a.every(isId)
      && eqArr(a, sorted(a)) && new Set(a).size === a.length;
    if (!isRoster(p.existingCharacterIds) || !isRoster(p.rosterBefore) || !isRoster(p.rosterAfter)) return false;
    if (!eqArr(p.existingCharacterIds, p.rosterBefore)
      || p.rosterBefore.length >= auth.maxCharacters
      || p.rosterBefore.includes(p.newCharacterId)
      || !eqArr(p.rosterAfter, sorted([...p.rosterBefore, p.newCharacterId]))
      || p.rosterAfter.length > auth.maxCharacters) return false;
    if (!isSortedUidList(p.stashUids, LIMITS.maxInputItems) || p.stashUids.length > auth.stashCapacity) return false;
    if (!isPlain(p.preconditions) || !isPlain(p.nextRevisions)
      || Object.keys(p.preconditions).length !== 2 || Object.keys(p.nextRevisions).length !== 2
      || !isRev(p.preconditions.stashRevision) || !isRev(p.preconditions.rosterRevision)
      || p.nextRevisions.stashRevision !== p.preconditions.stashRevision
      || p.nextRevisions.rosterRevision !== p.preconditions.rosterRevision + 1) return false;
    return validBindings(p.storeBindings, [
      binding('character', 0, 1, { characterId: p.characterId, exists: false }, { characterId: p.characterId, exists: true, uids: [] }),
      binding('stash', p.preconditions.stashRevision, p.nextRevisions.stashRevision,
        { accountId: p.accountId, uids: p.stashUids }, { accountId: p.accountId, uids: p.stashUids }),
      binding('account_roster', p.preconditions.rosterRevision, p.nextRevisions.rosterRevision,
        { accountId: p.accountId, characterIds: p.rosterBefore },
        { accountId: p.accountId, characterIds: p.rosterAfter }),
    ]);
  }
  if (p.txKind === 'shop_purchase') {
    if (Object.keys(p).length !== 19 || !isId(p.characterId) || !isId(p.offerId) || !isId(p.itemId)) return false;
    if (!isInt(p.price, 0, LIMITS.maxGold) || !isInt(p.day, 0, 1000000)
      || !isInt(p.goldBefore, 0, LIMITS.maxGold) || p.goldAfter !== p.goldBefore - p.price || p.goldAfter < 0
      || !isInt(p.stockBefore, 1, LIMITS.maxQty) || p.stockAfter !== p.stockBefore - 1) return false;
    if (!isUid(p.newUid) || !isSortedUidList(p.inventoryBefore, LIMITS.maxInputItems)
      || !isSortedUidList(p.inventoryAfter, LIMITS.maxInputItems)) return false;
    if (p.inventoryBefore.includes(p.newUid)
      || !eqArr(p.inventoryAfter, sorted([...p.inventoryBefore, p.newUid]))
      || p.inventoryAfter.length > auth.bagCapacity) return false;
    if (!isPlain(p.preconditions) || !isPlain(p.nextRevisions) || !isRev(p.preconditions.revision)
      || p.nextRevisions.revision !== p.preconditions.revision + 1) return false;
    return validBindings(p.storeBindings, [
      binding('character', p.preconditions.revision, p.nextRevisions.revision,
        { characterId: p.characterId, gold: p.goldBefore, inventoryUids: p.inventoryBefore, offerId: p.offerId, stock: p.stockBefore },
        { characterId: p.characterId, gold: p.goldAfter, inventoryUids: p.inventoryAfter, offerId: p.offerId, stock: p.stockAfter }),
    ]);
  }
  return false;
}
export function validateCandidate(raw) {
  const c = readPlain(raw, new Set(['ok', 'kind', 'txKind', 'requestId', 'txId', 'digest', 'payload', 'verified', 'applied', 'successAllowed']));
  if (!c || c.ok !== true || c.kind !== 'host_tx_candidate'
    || c.verified !== false || c.applied !== false || c.successAllowed !== false
    || !isId(c.requestId) || typeof c.digest !== 'string' || !DIGEST_RE.test(c.digest)) return null;
  const payload = snapshotDeep(c.payload, 0, new Set());
  if (!payload || !validPayload(payload)) return null;
  if (payload.txKind !== c.txKind || payload.requestId !== c.requestId) return null;
  const canon = canonical(payload);
  if (canon.length > LIMITS.maxCanonicalChars) return null;
  const digest = digestOf(canon);
  if (digest !== c.digest || c.txId !== `tx:${c.requestId}:${digest}`) return null;
  return deepFreeze({ ...c, payload });
}

// ---- 계획 ----
export function planStashTransfer(input) {
  const inp = readPlain(input, new Set(['accountId', 'characterId', 'requestId', 'direction',
    'uids', 'characterUids', 'stashUids', 'expected', 'current', 'authority']));
  if (!inp || !isId(inp.accountId) || !isId(inp.characterId) || !isId(inp.requestId)) return fail('INVALID_INPUT');
  if (inp.direction !== 'deposit' && inp.direction !== 'withdraw') return fail('INVALID_DIRECTION');
  const authority = readAuthority(inp.authority);
  if (!authority) return fail('INVALID_AUTHORITY');
  const uids = readUidList(inp.uids, LIMITS.maxBatchUids);
  const characterUids = readUidList(inp.characterUids, LIMITS.maxInputItems);
  const stashUids = readUidList(inp.stashUids, LIMITS.maxInputItems);
  if (!uids || uids.length === 0 || !characterUids || !stashUids) return fail('INVALID_UIDS');
  if (stashUids.length > authority.stashCapacity || characterUids.length > authority.bagCapacity) return fail('STORE_CAP');
  const expected = readPlain(inp.expected, new Set(['characterRevision', 'stashRevision']));
  const current = readPlain(inp.current, new Set(['characterRevision', 'stashRevision']));
  if (!expected || !current || !isRev(expected.characterRevision) || !isRev(expected.stashRevision)
    || !isRev(current.characterRevision) || !isRev(current.stashRevision)) return fail('INVALID_REVISION');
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
  if (nextStash.length > authority.stashCapacity || nextCharacter.length > authority.bagCapacity) return fail('STORE_CAP');
  const before = { characterUids: sorted(characterUids), stashUids: sorted(stashUids) };
  const after = { characterUids: sorted(nextCharacter), stashUids: sorted(nextStash) };
  const nextRevisions = { characterRevision: expected.characterRevision + 1, stashRevision: expected.stashRevision + 1 };
  return candidate('stash_transfer', {
    txKind: 'stash_transfer', requestId: inp.requestId, accountId: inp.accountId, characterId: inp.characterId,
    direction: inp.direction, uids: sorted(uids),
    moves: sorted(uids).map((uid) => ({ uid, from: inp.direction === 'deposit' ? 'character' : 'stash', to: inp.direction === 'deposit' ? 'stash' : 'character' })),
    before, after, preconditions: { ...expected }, nextRevisions, authority,
    storeBindings: [
      binding('character', expected.characterRevision, nextRevisions.characterRevision,
        { characterId: inp.characterId, uids: before.characterUids }, { characterId: inp.characterId, uids: after.characterUids }),
      binding('stash', expected.stashRevision, nextRevisions.stashRevision,
        { accountId: inp.accountId, uids: before.stashUids }, { accountId: inp.accountId, uids: after.stashUids }),
    ],
  });
}

export function planNewCharacterPreservingStash(input) {
  const inp = readPlain(input, new Set(['accountId', 'requestId', 'newCharacterId',
    'existingCharacterIds', 'stashUids', 'stashRevision', 'rosterRevision', 'authority']));
  if (!inp || !isId(inp.accountId) || !isId(inp.requestId) || !isId(inp.newCharacterId)) return fail('INVALID_INPUT');
  const authority = readAuthority(inp.authority);
  if (!authority) return fail('INVALID_AUTHORITY');
  const existingRaw = readArray(inp.existingCharacterIds, LIMITS.maxInputItems);
  const stashUids = readUidList(inp.stashUids, LIMITS.maxInputItems);
  if (!existingRaw || !stashUids || !isRev(inp.stashRevision) || !isRev(inp.rosterRevision)) return fail('INVALID_INPUT');
  if (stashUids.length > authority.stashCapacity) return fail('STORE_CAP');
  const existing = new Set();
  for (const id of existingRaw) { if (!isId(id) || existing.has(id)) return fail('INVALID_CHARACTERS'); existing.add(id); }
  if (existing.has(inp.newCharacterId)) return fail('CHARACTER_EXISTS');
  if (existing.size >= authority.maxCharacters) return fail('CHARACTER_CAP');
  const stashSorted = sorted(stashUids);
  const rosterBefore = sorted([...existing]);
  const rosterAfter = sorted([...rosterBefore, inp.newCharacterId]);
  return candidate('new_character', {
    txKind: 'new_character', requestId: inp.requestId, accountId: inp.accountId,
    characterId: inp.newCharacterId, newCharacterId: inp.newCharacterId,
    existingCharacterIds: rosterBefore, rosterBefore, rosterAfter,
    stashAction: 'preserve', stashUids: stashSorted,
    preconditions: { stashRevision: inp.stashRevision, rosterRevision: inp.rosterRevision },
    nextRevisions: { stashRevision: inp.stashRevision, rosterRevision: inp.rosterRevision + 1 },
    authority,
    storeBindings: [
      binding('character', 0, 1, { characterId: inp.newCharacterId, exists: false }, { characterId: inp.newCharacterId, exists: true, uids: [] }),
      binding('stash', inp.stashRevision, inp.stashRevision,
        { accountId: inp.accountId, uids: stashSorted }, { accountId: inp.accountId, uids: stashSorted }),
      binding('account_roster', inp.rosterRevision, inp.rosterRevision + 1,
        { accountId: inp.accountId, characterIds: rosterBefore },
        { accountId: inp.accountId, characterIds: rosterAfter }),
    ],
  });
}

export function planShopPurchase(input) {
  const inp = readPlain(input, new Set(['accountId', 'characterId', 'requestId', 'offer',
    'selected', 'gold', 'inventoryUids', 'newUid', 'expectedRevision', 'currentRevision', 'authority']));
  if (!inp || !isId(inp.accountId) || !isId(inp.characterId) || !isId(inp.requestId)) return fail('INVALID_INPUT');
  const authority = readAuthority(inp.authority);
  if (!authority) return fail('INVALID_AUTHORITY');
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
  const inventoryUids = readUidList(inp.inventoryUids, LIMITS.maxInputItems);
  if (!inventoryUids || !isUid(inp.newUid)) return fail('INVALID_INVENTORY');
  if (inventoryUids.includes(inp.newUid)) return fail('UID_EXISTS');
  if (inventoryUids.length >= authority.bagCapacity) return fail('STORE_CAP');
  if (!isRev(inp.expectedRevision) || !isRev(inp.currentRevision)) return fail('INVALID_REVISION');
  if (inp.expectedRevision !== inp.currentRevision) return fail('STALE_REVISION');
  const inventoryBefore = sorted(inventoryUids);
  const inventoryAfter = sorted([...inventoryUids, inp.newUid]);
  return candidate('shop_purchase', {
    txKind: 'shop_purchase', requestId: inp.requestId, accountId: inp.accountId, characterId: inp.characterId,
    offerId: offer.offerId, itemId: offer.itemId, price: offer.price, day: offer.day,
    goldBefore: inp.gold, goldAfter: inp.gold - offer.price,
    stockBefore: offer.stock, stockAfter: offer.stock - 1, newUid: inp.newUid,
    inventoryBefore, inventoryAfter,
    preconditions: { revision: inp.expectedRevision }, nextRevisions: { revision: inp.expectedRevision + 1 },
    authority,
    storeBindings: [
      binding('character', inp.expectedRevision, inp.expectedRevision + 1,
        { characterId: inp.characterId, gold: inp.gold, inventoryUids: inventoryBefore, offerId: offer.offerId, stock: offer.stock },
        { characterId: inp.characterId, gold: inp.gold - offer.price, inventoryUids: inventoryAfter, offerId: offer.offerId, stock: offer.stock - 1 }),
    ],
  });
}

// replay 원장은 durable commit receipt 기록만 인정한다. 미적용 plan 후보
// 자체(kind=host_tx_candidate)를 넣으면 INVALID_PROCESSED다.
const RECEIPT_KEYS = new Set(['kind', 'txId', 'digest', 'requestId', 'accountId',
  'characterId', 'durable', 'attemptId', 'epoch', 'candidate']);
export function validateDurableReceipt(raw) {
  const r = readPlain(raw, RECEIPT_KEYS);
  if (!r || r.kind !== 'durable_commit_receipt' || r.durable !== true
    || !isId(r.requestId) || !isId(r.accountId) || !isId(r.characterId)
    || !isId(r.attemptId) || !isInt(r.epoch, 0, Number.MAX_SAFE_INTEGER)
    || typeof r.digest !== 'string' || !DIGEST_RE.test(r.digest)) return null;
  const cand = validateCandidate(r.candidate);
  if (!cand || cand.txId !== r.txId || cand.digest !== r.digest
    || cand.requestId !== r.requestId
    || cand.payload.accountId !== r.accountId
    || cand.payload.characterId !== r.characterId) return null;
  return deepFreeze({ ...r, candidate: cand });
}
export function buildDurableReceiptRecord(input) {
  const inp = readPlain(input, new Set(['candidate', 'attemptId', 'epoch']));
  if (!inp || !isId(inp.attemptId) || !isInt(inp.epoch, 0, Number.MAX_SAFE_INTEGER)) return fail('INVALID_INPUT');
  const cand = validateCandidate(inp.candidate);
  if (!cand) return fail('INVALID_CANDIDATE');
  // 순수 기록 구성일 뿐 durable 보장이 아니다. host가 실제 commit 후에만
  // 이 기록을 원장에 넣어야 하며 verified/applied는 false로 유지된다.
  return deepFreeze({
    kind: 'durable_commit_receipt', txId: cand.txId, digest: cand.digest,
    requestId: cand.requestId, accountId: cand.payload.accountId,
    characterId: cand.payload.characterId, durable: true,
    attemptId: inp.attemptId, epoch: inp.epoch, candidate: cand,
  });
}
export function replayDecision(input) {
  const inp = readPlain(input, new Set(['candidate', 'processed']));
  if (!inp) return fail('INVALID_INPUT');
  const cand = validateCandidate(inp.candidate);
  const processedRaw = readArray(inp.processed, LIMITS.maxProcessed);
  if (!cand || !processedRaw) return fail('INVALID_INPUT');
  const entries = [];
  const seenReq = new Set(); const seenTx = new Set();
  for (const raw of processedRaw) {
    const e = validateDurableReceipt(raw);
    if (!e || seenReq.has(e.requestId) || seenTx.has(e.txId)) return fail('INVALID_PROCESSED');
    seenReq.add(e.requestId); seenTx.add(e.txId); entries.push(e);
  }
  for (const e of entries) {
    if (e.requestId === cand.requestId || e.txId === cand.txId) {
      if (e.requestId === cand.requestId && e.txId === cand.txId && e.digest === cand.digest
        && canonical(e.candidate.payload) === canonical(cand.payload)) {
        return Object.freeze({ ok: true, outcome: 'exact_replay_no_side_effect', verified: false, applied: false });
      }
      return Object.freeze({ ok: false, reason: 'REQUEST_CONFLICT', outcome: 'conflict', verified: false, applied: false });
    }
  }
  return Object.freeze({ ok: true, outcome: 'new', verified: false, applied: false });
}

// 증거 결속 분류. caller 문자열만으로는 committed가 될 수 없다.
export function classifyPersistOutcome(input) {
  const bad = (reason) => fail(reason, { successAllowed: false, retryAllowed: false, recoveryRequired: true, quarantine: true, freeze: true });
  const inp = readPlain(input, new Set(['candidate', 'evidence', 'expectedAttempt']));
  if (!inp) return bad('INVALID_INPUT');
  const cand = validateCandidate(inp.candidate);
  if (!cand) return bad('INVALID_CANDIDATE');
  const exp = readPlain(inp.expectedAttempt, new Set(['attemptId', 'epoch']));
  if (!exp || !isId(exp.attemptId) || !isInt(exp.epoch, 0, Number.MAX_SAFE_INTEGER)) return bad('INVALID_EXPECTED_ATTEMPT');
  const ev = readPlain(inp.evidence, new Set(['accountId', 'characterId', 'stores', 'readback']));
  if (!ev || ev.accountId !== cand.payload.accountId || ev.characterId !== cand.payload.characterId) return bad('EVIDENCE_IDENTITY_MISMATCH');
  const storesRaw = readArray(ev.stores, 8);
  const rb = readPlain(ev.readback, new Set(['placement', 'source', 'attemptId', 'epoch', 'candidateDigest', 'receipt']));
  if (!storesRaw || !rb || !['before', 'after', 'mixed', 'unknown'].includes(rb.placement)
    || rb.source !== 'host_durable_readback' || !isId(rb.attemptId)
    || !isInt(rb.epoch, 0, Number.MAX_SAFE_INTEGER) || rb.candidateDigest !== cand.digest) return bad('INVALID_READBACK');
  if (rb.attemptId !== exp.attemptId || rb.epoch !== exp.epoch) return bad('STALE_ATTEMPT_EVIDENCE');
  const bindings = cand.payload.storeBindings;
  if (storesRaw.length !== bindings.length) return bad('INVALID_STORES');
  const byStore = new Map();
  for (const raw of storesRaw) {
    const s = readPlain(raw, new Set(['store', 'state', 'revision', 'digest']));
    if (!s || !isId(s.store) || byStore.has(s.store)
      || !['ok', 'failed', 'unknown'].includes(s.state)
      || !isInt(s.revision, 0, Number.MAX_SAFE_INTEGER)
      || typeof s.digest !== 'string' || !DIGEST_RE.test(s.digest)) return bad('INVALID_STORES');
    byStore.set(s.store, s);
  }
  if (!bindings.every((b) => byStore.has(b.store))) return bad('INVALID_STORES');
  let receipt = null;
  if (rb.receipt !== null) {
    receipt = readPlain(rb.receipt, new Set(['txId', 'digest', 'accountId', 'characterId', 'durable', 'attemptId', 'epoch']));
    if (!receipt) return bad('INVALID_RECEIPT');
  }
  const base = { ok: true, txId: cand.txId, verified: false, applied: false };
  const allAfter = bindings.every((b) => { const s = byStore.get(b.store); return s.state === 'ok' && s.revision === b.nextRevision && s.digest === b.afterDigest; });
  const receiptExact = receipt && receipt.txId === cand.txId && receipt.digest === cand.digest
    && receipt.accountId === cand.payload.accountId && receipt.characterId === cand.payload.characterId
    && receipt.durable === true && receipt.attemptId === exp.attemptId && receipt.epoch === exp.epoch;
  if (allAfter && rb.placement === 'after' && receiptExact) {
    return Object.freeze({ ...base, outcome: 'committed', successAllowed: true, retryAllowed: false, recoveryRequired: false, quarantine: false, freeze: false });
  }
  const allBefore = bindings.every((b) => { const s = byStore.get(b.store); return s.state === 'failed' && s.revision === b.expectedRevision && s.digest === b.beforeDigest; });
  if (allBefore && rb.placement === 'before' && receipt === null) {
    return Object.freeze({ ...base, outcome: 'failed_clean', successAllowed: false, retryAllowed: true, recoveryRequired: false, quarantine: false, freeze: false });
  }
  return Object.freeze({ ...base, outcome: 'indeterminate', successAllowed: false, retryAllowed: false, recoveryRequired: true, quarantine: true, freeze: true });
}

// 가방 서명: 표시 순서 그대로 + view 상태 + 표시 필드 전부.
const BAG_KEYS = new Set(['uid', 'catalogId', 'qty', 'eq', 'stage', 'rarity', 'atk', 'name', 'revision']);
export function bagViewSignature(items, view) {
  const v = readPlain(view, new Set(['viewRevision', 'folderId', 'selectedUid', 'capacity', 'sortMode']));
  if (!v || !isInt(v.viewRevision, 0, Number.MAX_SAFE_INTEGER) || !isId(v.folderId)
    || !(v.selectedUid === null || isUid(v.selectedUid))
    || !isInt(v.capacity, 1, LIMITS.maxBagCapacity) || v.sortMode !== 'display_order') return fail('INVALID_VIEW');
  const arr = readArray(items, LIMITS.maxBagCapacity);
  if (!arr || arr.length > v.capacity) return fail('INVALID_ITEMS');
  const seen = new Set(); const rows = [];
  arr.forEach((raw, index) => {
    const it = readPlain(raw, BAG_KEYS);
    if (!it || !isUid(it.uid) || !isId(it.catalogId) || !isInt(it.qty, 0, LIMITS.maxQty)
      || typeof it.eq !== 'boolean' || !isInt(it.stage, 0, 100) || !isId(it.rarity)
      || !isInt(it.atk, 0, LIMITS.maxStat)
      || typeof it.name !== 'string' || it.name.length === 0 || it.name.length > 64 || /[\u0000-\u001f]/.test(it.name)
      || !isInt(it.revision, 0, Number.MAX_SAFE_INTEGER) || seen.has(it.uid)) { rows.push(null); return; }
    seen.add(it.uid);
    rows.push([index, it.uid, it.catalogId, it.qty, it.eq, it.stage, it.rarity, it.atk, it.name, it.revision]);
  });
  if (rows.includes(null)) return fail('INVALID_ITEM');
  if (v.selectedUid !== null && !seen.has(v.selectedUid)) return fail('INVALID_VIEW');
  const signature = canonical({ view: v, rows });
  return Object.freeze({ ok: true, signature, digest: digestOf(signature), verified: false, applied: false });
}
export function bagNeedsRender(previousSignature, items, view) {
  const next = bagViewSignature(items, view);
  if (!next.ok) return Object.freeze({ ok: false, reason: next.reason, needsRender: true, verified: false, applied: false });
  return Object.freeze({ ok: true, needsRender: previousSignature !== next.signature, signature: next.signature, verified: false, applied: false });
}
