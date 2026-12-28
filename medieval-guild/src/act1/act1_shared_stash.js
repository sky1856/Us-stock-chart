/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_shared_stash.js  (Batch 12 / PR #868 통합)
 *
 *   계정 공용 창고 — 계정(`acct_local_main`)의 4캐릭터(전사·궁수·마법사·도적)가 함께 쓰는 24칸 보관함.
 *   저장 키: `darksalt_shared_stash_v1` (localStorage · ?mode=new 초기화)
 *
 *   · 스킬책 · 공통 오라 책 · 전직 변경권  → PR #868 `shared_stash_ledger_v1.mjs` 정본 원장
 *       createSharedStashState · depositToSharedStash · withdrawFromSharedStash
 *       serializeSharedStash · restoreSharedStash (stateDigest 권위 대조 + revision CAS)
 *       1 UID = 1권(책) · 변경권은 1장씩 스택 · 계정/캐릭터 결속 · 중복 UID/txId 방어
 *   · 장비(가방의 미착용 장비) · 재료(S.mats) → 호스트 보관(host items) — 같은 24칸을 나눠 쓰고,
 *       총 칸 수(canon + host)를 24칸으로 제한한다. (정본 원장의 입고 허용표는 스킬책·변경권 68종 전용)
 *   · 전직 변경권을 창고에 맡기고 되찾는 전이는 PR #868 전직 원장의 외부 전이 영수증
 *       (kind: stash_deposit / stash_withdraw, 원장 revision 연속)으로 그대로 기록돼
 *       `changePromotionWithScroll` 계보 검증을 통과한다.
 *
 *   · QA/디버그: window.Act1SharedStash
 *       info · state · slots · items · ledger
 *       open · close · uiState · depositBook · withdrawCanonical
 *       depositGear · withdrawGear · depositMaterial · withdrawMaterial
 * ========================================================================== */
import {
  createSharedStashState,
  depositToSharedStash,
  withdrawFromSharedStash,
  serializeSharedStash,
  restoreSharedStash,
  STASH_ITEM_CATALOG,
  DEFAULT_MAX_SLOTS,
  HARD_MAX_SLOTS,
} from '../gemini/batch12_v1/shared_stash_ledger_v1.mjs';
import { SKILL_ITEM_BY_ITEM_ID, SKILL_CATALOG, SKILL_BOOK_CHOICE_CATALOG } from '../gemini/batch12_v1/skill_catalog_65_v1.mjs';
/* 전직·스킬책 브리지(act1_job_change.js)는 같은 페이지 전역(window.Act1JobChange)으로만 접근한다 —
 * 모듈 URL(?v=) 이중 로드로 인한 인스턴스 분리(상태 불일치)를 막기 위해 직접 import 하지 않는다. */

export const MODULE_ID = 'act1_shared_stash';
export const MODULE_VERSION = '1.0.0';
export const STORAGE_KEY = 'darksalt_shared_stash_v1';
export const MAX_SLOTS = DEFAULT_MAX_SLOTS;   /* 24칸 (정본 DEFAULT_MAX_SLOTS) */
export const ACCOUNT_ID = 'acct_local_main';
export const CHARACTER_IDS = Object.freeze(['char_warrior', 'char_ranger', 'char_mage', 'char_rogue']);
export const CHANGE_SCROLL_ITEM_ID = 'promotion_change_scroll';

const RARITY_KO = { common: '일반', uncommon: '고급', rare: '희귀', epic: '영웅', legendary: '전설' };
const CLASS_KO = { warrior: '전사', ranger: '궁수', mage: '마법사', rogue: '도적' };
const MAT_LABEL = Object.freeze({
  rustIron: '녹슨 철조각', roughLeather: '거친 가죽', rawMeat: '생고기', herb: '야생 허브',
  mushroom: '들버섯', steelIngot: '강철 주괴', blueCrystal: '푸른 마석',
});
const MAT_ICON = Object.freeze({
  rustIron: 'b14-cargo-iron-ingots', roughLeather: 'b12-cloak-wolf-fur', rawMeat: 'con-food-steak', herb: 'b19-det-herb-bundle',
});
const MAT_ORDER = ['rustIron', 'roughLeather', 'rawMeat', 'herb', 'mushroom', 'steelIngot', 'blueCrystal'];

const win = (typeof window !== 'undefined') ? window : {};
const doc = (typeof document !== 'undefined') ? document : null;

function J() { const A = win.Act1JobChange; if (!A) throw new Error('Act1JobChange_not_ready'); return A; }

function a1() { return win.A1 || null; }
function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function clone(v) { return JSON.parse(JSON.stringify(v)); }
function iconPath(name) {
  if (!name) return null;
  try { if (win.Act1BagIcons && typeof win.Act1BagIcons.path === 'function') return win.Act1BagIcons.path(name); } catch (e) {}
  return './assets/icons/glb/' + name + '.png';
}
function toast(text) {
  try {
    const host = doc && doc.getElementById('a1Toast'); if (!host) return;
    const d = doc.createElement('div'); d.className = 'a1-toast a1-glass'; d.textContent = text;
    host.appendChild(d);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 2800);
  } catch (e) {}
}
function sfx(kind) { try { if (win.Act1Audio && typeof win.Act1Audio.sfx === 'function') win.Act1Audio.sfx(kind); } catch (e) {} }

/* ═══════════════════════════════════════════════════════════════════════════
   저장 스냅샷 (darksalt_shared_stash_v1)
     { v:1, accountId, maxSlots:24,
       canon: { revision, digest, json },     // shared_stash_ledger_v1 직렬화 스냅샷
       host: { seq, items: [...] },           // 장비 · 재료 (호스트 보관)
       txSeq, receiptSeq, stats, updatedAt }
   ═══════════════════════════════════════════════════════════════════════════ */
let SNAP = null;
let CANON = null;     // shared_stash_ledger_v1 state (frozen)

function bootModeNew() {
  try {
    const A = a1();
    const bm = (A && A.saveState) ? A.saveState().bootMode : null;
    if (bm === 'new') return true;
    return new URLSearchParams(win.location.search).get('mode') === 'new';
  } catch (e) { return false; }
}
function freshSnap() {
  const r = createSharedStashState({ accountId: ACCOUNT_ID, characterIds: CHARACTER_IDS.slice(), maxSlots: MAX_SLOTS });
  if (!r || !r.ok) return null;
  CANON = r.state;
  const ser = serializeSharedStash(CANON);
  return {
    v: 1, accountId: ACCOUNT_ID, maxSlots: MAX_SLOTS,
    canon: { revision: CANON.revision, digest: CANON.stateDigest, json: ser.json },
    host: { seq: 0, items: [] },
    txSeq: 0, receiptSeq: 0, stats: { deposits: 0, withdrawals: 0, last: null }, updatedAt: 0,
  };
}
function sanitizeHostItem(it) {
  if (!it || typeof it !== 'object' || typeof it.uid !== 'string') return null;
  const kind = it.kind === 'gear' || it.kind === 'material' ? it.kind : null;
  if (!kind) return null;
  return {
    uid: it.uid, kind: kind, key: String(it.key || ''), name: String(it.name || ''),
    qty: Math.max(1, Math.min(99, it.qty | 0)), depositedBy: String(it.depositedBy || ''),
    snapshot: it.snapshot && typeof it.snapshot === 'object' ? it.snapshot : null,
  };
}
function loadStash() {
  if (SNAP && CANON) return SNAP;
  if (bootModeNew()) { SNAP = freshSnap(); persistStash(); try { if (win.localStorage) win.localStorage.removeItem(STORAGE_KEY); } catch (e) {} return SNAP; }
  let raw = null;
  try { const s = win.localStorage ? win.localStorage.getItem(STORAGE_KEY) : null; raw = s ? JSON.parse(s) : null; } catch (e2) { raw = null; }
  if (raw && raw.v === 1 && raw.accountId === ACCOUNT_ID && raw.canon && typeof raw.canon.json === 'string') {
    const restored = restoreSharedStash(raw.canon.json, {
      expectedAccountId: ACCOUNT_ID,
      expectedRevision: raw.canon.revision | 0,
      expectedStateDigest: raw.canon.digest,
    });
    if (restored && restored.ok && restored.state) {
      CANON = restored.state;
      SNAP = {
        v: 1, accountId: ACCOUNT_ID, maxSlots: MAX_SLOTS,
        canon: { revision: CANON.revision, digest: CANON.stateDigest, json: serializeSharedStash(CANON).json },
        host: { seq: Math.max(0, (raw.host && raw.host.seq) | 0), items: (raw.host && Array.isArray(raw.host.items) ? raw.host.items.map(sanitizeHostItem).filter(Boolean) : []).slice(0, HARD_MAX_SLOTS) },
        txSeq: Math.max(0, raw.txSeq | 0), receiptSeq: Math.max(0, raw.receiptSeq | 0),
        stats: Object.assign({ deposits: 0, withdrawals: 0, last: null }, raw.stats || {}),
        updatedAt: raw.updatedAt || 0,
      };
      return SNAP;
    }
  }
  SNAP = freshSnap();
  persistStash();
  return SNAP;
}
function persistStash() {
  try {
    if (!SNAP || !CANON) return false;
    SNAP.updatedAt = Date.now();
    SNAP.canon = { revision: CANON.revision, digest: CANON.stateDigest, json: serializeSharedStash(CANON).json };
    if (win.localStorage) win.localStorage.setItem(STORAGE_KEY, JSON.stringify(SNAP));
    return true;
  } catch (e) { return false; }
}
function applyCanon(nextState) { CANON = nextState; }
function nextStashTx() { SNAP.txSeq = (SNAP.txSeq | 0) + 1; return 'stx_' + SNAP.txSeq.toString(36); }
function nextStashReceipt() { SNAP.receiptSeq = (SNAP.receiptSeq | 0) + 1; return 'src_' + SNAP.receiptSeq.toString(36); }
function nextHostUid(kind) { SNAP.host.seq = (SNAP.host.seq | 0) + 1; return 'st_' + (kind === 'gear' ? 'g' : 'm') + SNAP.host.seq.toString(36); }

function charIdNow() { return J().characterIdNow(); }
function totalSlots() { loadStash(); return CANON.items.length + SNAP.host.items.length; }
export function slotsInfo() { loadStash(); return { used: totalSlots(), max: MAX_SLOTS, canon: CANON.items.length, host: SNAP.host.items.length, free: Math.max(0, MAX_SLOTS - totalSlots()) }; }

/* ═══════════════════════════════════════════════════════════════════════════
   정본 원장 입출고 — 스킬책 · 공통 오라 책 · 전직 변경권
   ═══════════════════════════════════════════════════════════════════════════ */
function scrollReceipt(kind, uid, before, after, prevRev) {
  return {
    receiptId: nextStashReceipt(), kind: kind,
    accountId: ACCOUNT_ID, characterId: J().jobCharacterId(), itemUid: uid, itemId: CHANGE_SCROLL_ITEM_ID,
    qtyBefore: before, qtyAfter: after, deltaQty: after - before,
    ledgerRevisionBefore: prevRev, ledgerRevisionAfter: prevRev + 1,
  };
}

export function depositBook(uid) {
  loadStash();
  const job = J().getState();
  if (totalSlots() >= MAX_SLOTS) return { ok: false, error: 'STASH_FULL', message: '공유 창고 24칸이 가득 찼다' };
  const bidx = job.books.findIndex(function (b) { return b.uid === uid; });
  const sc = job.scrolls[uid];
  let itemId = null; let isScroll = false;
  if (bidx >= 0) itemId = job.books[bidx].itemId;
  else if (sc && sc.qty === 1 && !sc.consumed) { itemId = CHANGE_SCROLL_ITEM_ID; isScroll = true; }
  else return { ok: false, error: 'ITEM_NOT_OWNED', message: '가방에 없는 스킬책이다' };

  const txId = nextStashTx();
  let res = null;
  try {
    res = depositToSharedStash(CANON, {
      accountId: ACCOUNT_ID, characterId: charIdNow(), txId: txId, expectedRevision: CANON.revision,
      item: { itemUid: uid, itemId: itemId, qty: 1 },
    });
  } catch (e) { return { ok: false, error: 'EXCEPTION', message: String(e && e.message || e) }; }
  if (!res || !res.ok) {
    const m = res && res.error === 'STASH_FULL' ? '공유 창고 24칸이 가득 찼다' : ('맡기지 못했다 (' + (res && res.error) + ')');
    return { ok: false, error: res ? res.error : 'FAILED', detail: res ? res.detail : null, message: m };
  }
  applyCanon(res.state);
  /* 호스트 적용 — 캐릭터 인벤토리에서 제거 + 변경권은 스택 원장 전이 영수증 기록 */
  if (isScroll) {
    const prevRev = sc.ledgerRevision | 0;
    sc.qty = 0; sc.ledgerRevision = prevRev + 1;
    sc.receipts = (sc.receipts || []).concat([scrollReceipt('stash_deposit', uid, 1, 0, prevRev)]);
  } else {
    job.books.splice(bidx, 1);
  }
  J().persistState();
  SNAP.stats.deposits = (SNAP.stats.deposits | 0) + 1;
  SNAP.stats.last = { op: 'deposit', uid: uid, itemId: itemId, at: Date.now(), txId: txId };
  persistStash();
  sfx('ui');
  toast('공유 창고에 맡김 — ' + itemLabel(itemId) + ' · ' + totalSlots() + '/' + MAX_SLOTS + '칸');
  return { ok: true, uid: uid, itemId: itemId, revision: CANON.revision, stateDigest: CANON.stateDigest, txId: txId };
}

export function withdrawCanonical(itemUid) {
  loadStash();
  const item = CANON.items.filter(function (it) { return it.itemUid === itemUid; })[0];
  if (!item) return { ok: false, error: 'ITEM_NOT_FOUND', message: '공유 창고에 없는 물건이다' };
  const txId = nextStashTx();
  let res = null;
  try {
    res = withdrawFromSharedStash(CANON, {
      accountId: ACCOUNT_ID, characterId: charIdNow(), txId: txId, expectedRevision: CANON.revision, itemUid: itemUid,
    });
  } catch (e) { return { ok: false, error: 'EXCEPTION', message: String(e && e.message || e) }; }
  if (!res || !res.ok) return { ok: false, error: res ? res.error : 'FAILED', detail: res ? res.detail : null, message: '꺼내지 못했다 (' + (res && res.error) + ')' };
  applyCanon(res.state);
  const job = J().getState();
  const gotUid = res.withdrawnItemUid || itemUid;
  if (res.itemId === CHANGE_SCROLL_ITEM_ID) {
    const st = job.scrolls[itemUid];
    if (st) {
      const prevRev = st.ledgerRevision | 0;
      st.qty = 1; st.consumed = false; st.ledgerRevision = prevRev + 1;
      st.receipts = (st.receipts || []).concat([scrollReceipt('stash_withdraw', itemUid, 0, 1, prevRev)]);
    } else {
      job.scrolls[gotUid] = { uid: gotUid, qty: 1, ledgerRevision: 0, receipts: [], consumed: false };
    }
  } else {
    job.books.push({ uid: gotUid, itemId: res.itemId });
  }
  J().persistState();
  SNAP.stats.withdrawals = (SNAP.stats.withdrawals | 0) + 1;
  SNAP.stats.last = { op: 'withdraw', uid: gotUid, itemId: res.itemId, at: Date.now(), txId: txId };
  persistStash();
  sfx('ui');
  toast('공유 창고에서 꺼냄 — ' + itemLabel(res.itemId) + ' · ' + totalSlots() + '/' + MAX_SLOTS + '칸');
  return { ok: true, uid: gotUid, itemId: res.itemId, skillId: res.skillId || null, revision: CANON.revision, stateDigest: CANON.stateDigest, txId: txId };
}

function itemLabel(itemId) {
  const it = SKILL_ITEM_BY_ITEM_ID[itemId];
  if (it) {
    const sk = SKILL_CATALOG[it.skillId];
    return '「' + (J().displayName(it.skillId) || sk.nameKo) + '」 ' + (it.kind === 'aura_book' ? '오라 스킬책' : '스킬책');
  }
  if (SKILL_BOOK_CHOICE_CATALOG[itemId]) return '스킬책 선택권 (' + RARITY_KO[SKILL_BOOK_CHOICE_CATALOG[itemId].rarity] + ')';
  if (itemId === CHANGE_SCROLL_ITEM_ID) return '전직 변경권';
  return itemId;
}

/* ═══════════════════════════════════════════════════════════════════════════
   호스트 보관 — 장비(가방 미착용) · 재료(S.mats)  [같은 24칸 제한]
   ═══════════════════════════════════════════════════════════════════════════ */
function gearIconUrl(it) {
  try {
    const B = win.Act1BagIcons;
    if (B && typeof B.resolve === 'function') {
      const A = a1(); const g = B.resolve(it, { classId: A && A.S ? A.S.classId : 'warrior' });
      if (g) return iconPath(g);
    }
  } catch (e) {}
  if (it && it.glb) return iconPath(it.glb);
  return null;
}

export function depositGear(backpackIndex) {
  loadStash();
  const A = a1(); const S = A && A.S;
  if (!S || !Array.isArray(S.backpack)) return { ok: false, error: 'NO_GAME', message: '가방을 읽지 못했다' };
  const idx = backpackIndex | 0;
  const it = S.backpack[idx];
  if (!it) return { ok: false, error: 'ITEM_NOT_FOUND', message: '가방에 없는 장비다' };
  if (totalSlots() >= MAX_SLOTS) return { ok: false, error: 'STASH_FULL', message: '공유 창고 24칸이 가득 찼다' };
  const uid = nextHostUid('gear');
  SNAP.host.items.push({
    uid: uid, kind: 'gear', key: String(it.id || ''), name: String(it.name || '장비'),
    qty: 1, depositedBy: charIdNow(), snapshot: clone(it),
  });
  S.backpack.splice(idx, 1);
  SNAP.stats.deposits = (SNAP.stats.deposits | 0) + 1;
  SNAP.stats.last = { op: 'deposit_gear', uid: uid, itemId: it.id || null, at: Date.now() };
  persistStash();
  sfx('ui');
  toast('공유 창고에 맡김 — ' + (it.name || '장비') + ' · ' + totalSlots() + '/' + MAX_SLOTS + '칸');
  try { if (A.updateHud) A.updateHud(); } catch (e2) {}
  return { ok: true, uid: uid, name: it.name || '장비', gearId: it.id || null };
}

export function withdrawGear(uid) {
  loadStash();
  const A = a1(); const S = A && A.S;
  if (!S || !Array.isArray(S.backpack)) return { ok: false, error: 'NO_GAME', message: '가방을 읽지 못했다' };
  const idx = SNAP.host.items.findIndex(function (h) { return h.uid === uid && h.kind === 'gear'; });
  if (idx < 0) return { ok: false, error: 'ITEM_NOT_FOUND', message: '공유 창고에 없는 장비다' };
  const h = SNAP.host.items[idx];
  if (!h.snapshot || typeof h.snapshot !== 'object') return { ok: false, error: 'SNAPSHOT_MISSING', message: '장비 기록이 손상되었다' };
  S.backpack.push(clone(h.snapshot));
  SNAP.host.items.splice(idx, 1);
  SNAP.stats.withdrawals = (SNAP.stats.withdrawals | 0) + 1;
  SNAP.stats.last = { op: 'withdraw_gear', uid: uid, itemId: h.key, at: Date.now() };
  persistStash();
  sfx('ui');
  toast('공유 창고에서 꺼냄 — ' + h.name + ' · ' + totalSlots() + '/' + MAX_SLOTS + '칸');
  try { if (A.updateHud) A.updateHud(); } catch (e2) {}
  return { ok: true, uid: uid, name: h.name, gearId: h.key };
}

export function depositMaterial(key, qty) {
  loadStash();
  const A = a1(); const S = A && A.S;
  if (!S || !S.mats || !(key in MAT_LABEL)) return { ok: false, error: 'INVALID_MATERIAL', message: '맡길 수 없는 재료다' };
  let n = Math.max(1, Math.min(99, qty | 0));
  const have = S.mats[key] | 0;
  if (have < 1) return { ok: false, error: 'ITEM_NOT_OWNED', message: '보유한 재료가 없다' };
  if (n > have) n = have;
  /* 같은 재료 스택이 있으면 합치기(99 상한) */
  let stack = SNAP.host.items.filter(function (h) { return h.kind === 'material' && h.key === key && h.qty < 99; })[0] || null;
  let moved = 0;
  if (stack) {
    moved = Math.min(n, 99 - stack.qty);
    stack.qty += moved;
  } else {
    if (totalSlots() >= MAX_SLOTS) return { ok: false, error: 'STASH_FULL', message: '공유 창고 24칸이 가득 찼다' };
    moved = n;
    SNAP.host.items.push({ uid: nextHostUid('mat'), kind: 'material', key: key, name: MAT_LABEL[key], qty: moved, depositedBy: charIdNow(), snapshot: null });
  }
  if (moved <= 0) return { ok: false, error: 'STACK_QTY_EXCEEDED', message: '같은 재료 스택이 99개로 가득 찼다' };
  S.mats[key] = have - moved;
  SNAP.stats.deposits = (SNAP.stats.deposits | 0) + 1;
  SNAP.stats.last = { op: 'deposit_material', key: key, qty: moved, at: Date.now() };
  persistStash();
  sfx('ui');
  toast('공유 창고에 맡김 — ' + MAT_LABEL[key] + ' ×' + moved + ' · ' + totalSlots() + '/' + MAX_SLOTS + '칸');
  try { if (A.updateHud) A.updateHud(); } catch (e2) {}
  return { ok: true, key: key, qty: moved, name: MAT_LABEL[key] };
}

export function withdrawMaterial(uid, qty) {
  loadStash();
  const A = a1(); const S = A && A.S;
  if (!S || !S.mats) return { ok: false, error: 'NO_GAME', message: '게임 상태를 읽지 못했다' };
  const idx = SNAP.host.items.findIndex(function (h) { return h.uid === uid && h.kind === 'material'; });
  if (idx < 0) return { ok: false, error: 'ITEM_NOT_FOUND', message: '공유 창고에 없는 재료다' };
  const h = SNAP.host.items[idx];
  let n = Math.max(1, Math.min(h.qty, qty == null ? h.qty : (qty | 0)));
  S.mats[h.key] = (S.mats[h.key] | 0) + n;
  h.qty -= n;
  if (h.qty <= 0) SNAP.host.items.splice(idx, 1);
  SNAP.stats.withdrawals = (SNAP.stats.withdrawals | 0) + 1;
  SNAP.stats.last = { op: 'withdraw_material', key: h.key, qty: n, at: Date.now() };
  persistStash();
  sfx('ui');
  toast('공유 창고에서 꺼냄 — ' + h.name + ' ×' + n + ' · ' + totalSlots() + '/' + MAX_SLOTS + '칸');
  try { if (A.updateHud) A.updateHud(); } catch (e2) {}
  return { ok: true, uid: uid, key: h.key, qty: n, name: h.name };
}

/* ═══════════════════════════════════════════════════════════════════════════
   목록 조회 (UI · QA 공용)
   ═══════════════════════════════════════════════════════════════════════════ */
function canonItemView(it) {
  const skillItem = SKILL_ITEM_BY_ITEM_ID[it.itemId] || null;
  let name = it.itemId; let rarity = 'rare'; let sub = ''; let icon = null; let skillId = it.skillId || null;
  if (skillItem) {
    const sk = SKILL_CATALOG[skillItem.skillId];
    name = '「' + (J().displayName(skillItem.skillId) || sk.nameKo) + '」 ' + (skillItem.kind === 'aura_book' ? '오라 스킬책' : '스킬책');
    rarity = sk.rarity;
    sub = sk.category === 'shared_aura' ? '공통 보조 오라 · 전 직업 공용' : (CLASS_KO[sk.hostClassId] + ' · ' + J().branchNameKo(sk.branchId));
    icon = J().bookIconUrl(it.itemId);
    skillId = skillItem.skillId;
  } else if (SKILL_BOOK_CHOICE_CATALOG[it.itemId]) {
    const ch = SKILL_BOOK_CHOICE_CATALOG[it.itemId];
    name = '기본 스킬책 선택권 (' + RARITY_KO[ch.rarity] + ')'; rarity = ch.rarity; sub = '스킬 미지정 선택권';
    icon = J().bookIconUrl(CHANGE_SCROLL_ITEM_ID);
  } else if (it.itemId === CHANGE_SCROLL_ITEM_ID) {
    name = '전직 변경권'; rarity = 'rare'; sub = '같은 직업 안에서 갈래 변경'; icon = J().bookIconUrl(CHANGE_SCROLL_ITEM_ID);
  }
  return { uid: it.itemUid, kind: 'canon', itemId: it.itemId, name: name, rarity: rarity, rarityKo: RARITY_KO[rarity] || rarity, sub: sub, qty: it.qty, depositedBy: it.depositedBy, icon: icon, skillId: skillId };
}
function hostItemView(h) {
  if (h.kind === 'gear') {
    const snap = h.snapshot || {};
    const rk = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'set', 'unique', 'mythic'].indexOf(snap.rarity) >= 0 ? snap.rarity : (snap.rarity || 'common');
    const rarityKo = ({ common: '일반', uncommon: '고급', rare: '희귀', epic: '영웅', legendary: '전설', set: '세트', unique: '유니크', mythic: '신화' })[rk] || rk;
    return { uid: h.uid, kind: 'host', hostKind: 'gear', itemId: h.key, name: h.name, rarity: rk, rarityKo: rarityKo, sub: '장비 · ' + (CLASS_KO[String(h.depositedBy || '').replace('char_', '')] || '여정') + ' 보관', qty: 1, depositedBy: h.depositedBy, icon: gearIconUrl(snap) };
  }
  const mi = MAT_ICON[h.key];
  return { uid: h.uid, kind: 'host', hostKind: 'material', itemId: h.key, name: h.name || MAT_LABEL[h.key] || h.key, rarity: 'common', rarityKo: '재료', sub: '재료', qty: h.qty, depositedBy: h.depositedBy, icon: mi ? iconPath(mi) : null };
}

export function listStash(filter) {
  loadStash();
  const f = filter || 'all';
  const out = [];
  CANON.items.forEach(function (it) {
    const v = canonItemView(it);
    if (f === 'all' || (f === 'book' && v.kind === 'canon') || (f === 'scroll' && v.itemId === CHANGE_SCROLL_ITEM_ID)) out.push(v);
  });
  SNAP.host.items.forEach(function (h) {
    const v = hostItemView(h);
    if (f === 'all' || (f === 'gear' && v.hostKind === 'gear') || (f === 'material' && v.hostKind === 'material')) out.push(v);
  });
  return out;
}
export function listCarried(filter) {
  loadStash();
  const f = filter || 'all';
  const A = a1(); const S = A && A.S;
  const job = J().getState();
  const out = [];
  if (S && Array.isArray(S.backpack)) {
    S.backpack.forEach(function (it, i) {
      if (f !== 'all' && f !== 'gear') return;
      out.push({ source: 'gear', idx: i, uid: null, name: it.name || (it.id || '장비'), sub: '장비 · 가방', qty: 1, rarity: it.rarity || 'common', icon: gearIconUrl(it) });
    });
  }
  if (S && S.mats) {
    MAT_ORDER.forEach(function (k) {
      if (f !== 'all' && f !== 'material') return;
      const n = S.mats[k] | 0; if (n <= 0) return;
      out.push({ source: 'material', idx: null, uid: null, key: k, name: MAT_LABEL[k], sub: '재료', qty: n, rarity: 'common', icon: MAT_ICON[k] ? iconPath(MAT_ICON[k]) : null });
    });
  }
  if (f === 'all' || f === 'book' || f === 'scroll') {
    job.books.forEach(function (b) {
      const si = SKILL_ITEM_BY_ITEM_ID[b.itemId] || null;
      if (!si) return;
      const sk = SKILL_CATALOG[si.skillId];
      if (f === 'scroll') return;
      out.push({ source: 'book', idx: null, uid: b.uid, name: '「' + (J().displayName(si.skillId) || sk.nameKo) + '」 ' + (si.kind === 'aura_book' ? '오라 스킬책' : '스킬책'), sub: (sk.category === 'shared_aura' ? '공통 보조 오라' : (CLASS_KO[sk.hostClassId] + ' · ' + J().branchNameKo(sk.branchId))) + ' · ' + RARITY_KO[sk.rarity], qty: 1, rarity: sk.rarity, icon: J().bookIconUrl(b.itemId), skillId: si.skillId });
    });
    Object.keys(job.scrolls).forEach(function (uid) {
      const sc = job.scrolls[uid];
      if (!(sc && sc.qty === 1 && !sc.consumed)) return;
      out.push({ source: 'scroll', idx: null, uid: uid, name: '전직 변경권', sub: '희귀 · 같은 직업 안에서 갈래 변경', qty: 1, rarity: 'rare', icon: J().bookIconUrl(CHANGE_SCROLL_ITEM_ID) });
    });
  }
  return out;
}

/* ═══════════════════════════════════════════════════════════════════════════
   UI — 공유 창고 창 (#a1StashWin)
   ═══════════════════════════════════════════════════════════════════════════ */
const UI = { open: false, filter: 'all', lastAction: null, opens: 0, msg: '' };
function $(id) { return doc ? doc.getElementById(id) : null; }

function ensureStashDom() {
  if (!doc || $('a1StashWin')) return;
  const div = doc.createElement('div');
  div.id = 'a1StashWin'; div.className = 'a1-hidden';
  div.setAttribute('role', 'dialog'); div.setAttribute('aria-modal', 'true'); div.setAttribute('aria-label', '공유 창고');
  div.innerHTML =
    '<div class="st-frame"><div class="st-sheet">' +
      '<header class="st-head">' +
        '<div class="st-brand"><em>다크 솔트</em><b>공유 창고</b></div>' +
        '<div class="st-cur" id="a1StCur"></div>' +
        '<button type="button" class="st-x" id="a1StClose" aria-label="공유 창고 닫기">✕</button>' +
      '</header>' +
      '<nav class="st-tabs" id="a1StTabs" role="tablist"></nav>' +
      '<div class="st-body"><div class="st-cols">' +
        '<section class="st-col" aria-label="내 소지품"><div class="st-colh"><b>내 소지품</b><span>가방 · 재료 · 스킬책</span><span class="chip" id="a1StCarryChip"></span></div><div class="st-list" id="a1StCarry"></div></section>' +
        '<section class="st-col" aria-label="공유 창고"><div class="st-colh"><b>공유 창고</b><span>계정 공용 · 4캐릭터</span><span class="chip" id="a1StSlotsChip"></span></div><div class="st-list" id="a1StItems"></div></section>' +
      '</div></div>' +
      '<div class="st-note" id="a1StNote"></div>' +
    '</div></div>';
  doc.body.appendChild(div);
  div.addEventListener('click', function (ev) {
    const t = ev.target;
    if (t === div) { close(); return; }
    const tab = t.closest ? t.closest('[data-st-tab]') : null;
    if (tab) { UI.filter = tab.getAttribute('data-st-tab'); render(); return; }
    const act = t.closest ? t.closest('[data-st-act]') : null;
    if (act) { doAction(act.getAttribute('data-st-act'), act.getAttribute('data-st-arg') || '', act.getAttribute('data-st-arg2') || ''); return; }
  });
  const x = $('a1StClose'); if (x) x.addEventListener('click', function () { close(); });
  doc.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && UI.open) close(); });
}
function tabsDef() {
  return [{ key: 'all', label: '전체' }, { key: 'gear', label: '장비' }, { key: 'book', label: '스킬책' }, { key: 'material', label: '재료' }];
}
function renderStashTabs() {
  const tabs = $('a1StTabs'); if (!tabs) return;
  tabs.innerHTML = tabsDef().map(function (t) {
    return '<button type="button" role="tab" class="st-tab' + (UI.filter === t.key ? ' on' : '') + '" data-st-tab="' + t.key + '" aria-selected="' + (UI.filter === t.key ? 'true' : 'false') + '">' + esc(t.label) + '</button>';
  }).join('');
}
function itemRowHtml(v, action, arg, arg2, btnLabel, disabled, titleKo) {
  const pic = v.icon
    ? '<img src="' + esc(v.icon) + '" alt="" aria-hidden="true" draggable="false" onerror="this.style.display=\'none\'">'
    : '<span class="glyph" aria-hidden="true">' + esc((v.name || '?').charAt(0)) + '</span>';
  return '<div class="st-item r-' + esc(v.rarity || 'common') + '" data-st-uid="' + esc(v.uid || '') + '">' +
    '<span class="pic">' + pic + '</span>' +
    '<span class="tx"><b>' + esc(v.name) + '</b><small><span class="r">' + esc(v.rarityKo || '') + '</span>' + (v.sub ? ' · ' + esc(v.sub) : '') + '</small></span>' +
    '<span class="qty">' + (v.qty > 1 ? ('×' + v.qty) : '') + '</span>' +
    '<button type="button" class="jc-btn sm" data-st-act="' + action + '" data-st-arg="' + esc(arg) + '"' + (arg2 ? ' data-st-arg2="' + esc(arg2) + '"' : '') + (disabled ? ' disabled' : '') + ' aria-label="' + esc(titleKo || (btnLabel + ' ' + v.name)) + '">' + esc(btnLabel) + '</button>' +
  '</div>';
}
function render() {
  ensureStashDom();
  loadStash();
  const cur = $('a1StCur');
  const sl = slotsInfo();
  const A = a1(); const S = A && A.S;
  if (cur) cur.innerHTML = '<span>계정 <b>공용</b> · ' + esc(CLASS_KO[J().getState().classId]) + ' 캐릭터</span><span>보관 칸 <b>' + sl.used + ' / ' + sl.max + '</b></span><span>골드 <b>' + (S ? (S.gold | 0) : 0) + ' G</b></span>';
  renderStashTabs();
  const carry = listCarried(UI.filter);
  const stored = listStash(UI.filter);
  const carryEl = $('a1StCarry'); const itemsEl = $('a1StItems');
  if ($('a1StSlotsChip')) $('a1StSlotsChip').textContent = sl.used + ' / ' + sl.max + '칸';
  if ($('a1StCarryChip')) $('a1StCarryChip').textContent = carry.length + '종';
  if (carryEl) {
    carryEl.innerHTML = carry.length ? carry.map(function (v) {
      if (v.source === 'gear') return itemRowHtml(v, 'deposit-gear', String(v.idx), '', '맡기기', sl.free <= 0, '공유 창고에 맡기기 — ' + v.name);
      if (v.source === 'material') return itemRowHtml(v, 'deposit-mat', v.key, String(v.qty), '맡기기', sl.free <= 0, '공유 창고에 맡기기 — ' + v.name);
      return itemRowHtml(v, 'deposit-item', v.uid, '', '맡기기', sl.free <= 0, '공유 창고에 맡기기 — ' + v.name);
    }).join('') : '<div class="st-empty">이 갈래(필터)에 맡길 수 있는 물건이 없다.</div>';
  }
  if (itemsEl) {
    itemsEl.innerHTML = stored.length ? stored.map(function (v) {
      if (v.kind === 'canon') return itemRowHtml(v, 'withdraw-canon', v.uid, '', '꺼내기', false, '공유 창고에서 꺼내기 — ' + v.name);
      if (v.hostKind === 'gear') return itemRowHtml(v, 'withdraw-gear', v.uid, '', '꺼내기', false, '공유 창고에서 꺼내기 — ' + v.name);
      return itemRowHtml(v, 'withdraw-mat', v.uid, '', '꺼내기', false, '공유 창고에서 꺼내기 — ' + v.name);
    }).join('') : '<div class="st-empty">공유 창고가 비어 있다.<br>왼쪽 소지품에서 [맡기기]를 누르면 계정 공용으로 보관된다.</div>';
  }
  const note = $('a1StNote');
  if (note) {
    let msg = UI.msg ? (esc(UI.msg) + ' · ') : '';
    msg += '<b>계정 공용 ' + sl.max + '칸</b> — 전사·궁수·마법사·도적 4캐릭터가 함께 쓴다. 스킬책·공통 오라 책·전직 변경권은 정본 원장(1권 = 고유 번호 1개 · 원장 개정 ' + CANON.revision + ')으로, 장비·재료는 같은 칸을 나눠 보관한다.';
    note.innerHTML = msg;
  }
}
function doAction(act, arg, arg2) {
  let r = null;
  if (act === 'deposit-gear') r = depositGear(Number(arg));
  else if (act === 'deposit-mat') r = depositMaterial(arg, Number(arg2) || 1);
  else if (act === 'deposit-item') r = depositBook(arg);
  else if (act === 'withdraw-canon') r = withdrawCanonical(arg);
  else if (act === 'withdraw-gear') r = withdrawGear(arg);
  else if (act === 'withdraw-mat') r = withdrawMaterial(arg, null);
  UI.lastAction = r ? { act: act, arg: arg, ok: !!r.ok, error: r.error || null, message: r.message || null, at: Date.now() } : null;
  if (r && !r.ok) { UI.msg = r.message || '처리하지 못했다'; if (r.message) toast(r.message); sfx('ui'); }
  else UI.msg = '';
  render();
  try { const A = a1(); if (r && r.ok && A && A.saveNow) A.saveNow(); } catch (e) {}
}

export function openStash(opts) {
  ensureStashDom();
  if (opts && opts.filter) UI.filter = opts.filter;
  UI.open = true; UI.opens += 1; UI.msg = '';
  const el = $('a1StashWin'); if (el) { el.classList.remove('a1-hidden'); el.setAttribute('aria-hidden', 'false'); }
  sfx('ui');
  render();
  return true;
}
export function close() {
  UI.open = false; UI.msg = '';
  const el = $('a1StashWin'); if (el) { el.classList.add('a1-hidden'); el.setAttribute('aria-hidden', 'true'); }
  /* 가방이 열려 있었다면 내용(보유 칸·무게)을 최신으로 다시 그린다 */
  try { const A = a1(); if (A && A.bagOpen && A.openBag) A.openBag(); } catch (e) {}
  return true;
}
export function uiState() {
  const el = $('a1StashWin');
  return {
    open: UI.open, filter: UI.filter, opens: UI.opens, msg: UI.msg, lastAction: UI.lastAction,
    visible: !!(el && !el.classList.contains('a1-hidden')),
    slots: slotsInfo(), ledger: { revision: CANON ? CANON.revision : null, digest: CANON ? CANON.stateDigest : null },
    carryRows: ($('a1StCarry') || {}).children ? $('a1StCarry').children.length : 0,
    stashRows: ($('a1StItems') || {}).children ? $('a1StItems').children.length : 0,
    texts: el ? el.innerText : '',
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   공개 API
   ═══════════════════════════════════════════════════════════════════════════ */
export const API = {
  MODULE_ID, MODULE_VERSION, STORAGE_KEY, MAX_SLOTS, ACCOUNT_ID, CHARACTER_IDS, MAT_LABEL,
  info: function () {
    loadStash();
    return {
      module: MODULE_ID, version: MODULE_VERSION, storageKey: STORAGE_KEY,
      accountId: ACCOUNT_ID, characterIds: CHARACTER_IDS.slice(), characterId: charIdNow(),
      slots: slotsInfo(), ledger: { revision: CANON.revision, digest: CANON.stateDigest, items: CANON.items.length, consumedTxIds: CANON.consumedTxIds.length, moduleId: CANON.moduleId, version: CANON.version },
      hostItems: SNAP.host.items.length, stats: clone(SNAP.stats),
      saved: !!(win.localStorage && win.localStorage.getItem(STORAGE_KEY)),
      ui: { open: UI.open, opens: UI.opens },
    };
  },
  state: function () { loadStash(); return { canon: clone(CANON), host: clone(SNAP.host), txSeq: SNAP.txSeq, receiptSeq: SNAP.receiptSeq }; },
  slots: slotsInfo, slotsInfo: slotsInfo, listStash, listCarried, ledger: function () { loadStash(); return clone(CANON); },
  depositBook, withdrawCanonical, depositGear, withdrawGear, depositMaterial, withdrawMaterial,
  open: openStash, close, uiState,
  reload: function () { SNAP = null; CANON = null; loadStash(); return API.info(); },
  qaResetAll: function () { CANON = null; SNAP = freshSnap(); persistStash(); return API.info(); },
  qaResetStashOnly: function () { CANON = null; SNAP = freshSnap(); persistStash(); return API.info(); },
};
try { win.Act1SharedStash = API; } catch (e) {}
setTimeout(function () { try { loadStash(); } catch (e) {} }, 700);

export default API;
