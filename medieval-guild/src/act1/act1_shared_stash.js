/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_shared_stash.js  (Batch 12 / PR #868 통합)
 *
 *   계정 공용 창고 — 계정(`acct_local_main`)의 4캐릭터(전사·궁수·마법사·도적)가 함께 쓰는 48칸 보관함(6×4 × 2페이지).
 *   저장 키: `darksalt_shared_stash_v1` (localStorage · 계정 공용 — 새 캐릭터 시작/?mode=new 로도 초기화하지 않는다)
 *   · 입출고는 캐릭터, 창고, 전직 기록을 거래 단위로 저장한다. 쓰기 또는 복구가 실패하면 성공으로 표시하지 않는다.
 *     일괄 이동은 인덱스가 아니라 장비 객체 UID(`uid`/`itemUid`) 기반 + 중복 요청 차단.
 *   · 2026-12-28 v2 — 24칸 → 48칸 확장(창고 1 · 창고 2) · 기존 24칸 세이브는 자동 확장(보관 물건 보존).
 *   · 정본 원장 maxSlots 도 48로 생성하고, 기존 24칸 스냅샷의 거래 이력과 보관 순서를 유지한다.
 *
 *   · 스킬책 · 공통 오라 책 · 전직 변경권  → PR #868 `shared_stash_ledger_v1.mjs` 정본 원장
 *       createSharedStashState · depositToSharedStash · withdrawFromSharedStash
 *       serializeSharedStash · restoreSharedStash (stateDigest 권위 대조 + revision CAS)
 *       1 UID = 1권(책) · 변경권은 1장씩 스택 · 계정/캐릭터 결속 · 중복 UID/txId 방어
 *   · 장비(가방의 미착용 장비) · 재료(S.mats) → 호스트 보관(host items) — 같은 48칸을 나눠 쓰고,
 *       총 칸 수(canon + host)를 48칸으로 제한한다. (정본 원장의 입고 허용표는 스킬책·변경권 68종 전용)
 *   · 전직 변경권을 창고에 맡기고 되찾는 전이는 PR #868 전직 원장의 외부 전이 영수증
 *       (kind: stash_deposit / stash_withdraw, 원장 revision 연속)으로 그대로 기록돼
 *       `changePromotionWithScroll` 계보 검증을 통과한다.
 *
 *   · QA/디버그: window.Act1SharedStash
 *       info · state · slots · slotsInfo · items · ledger
 *       open · close · uiState · depositBook · withdrawCanonical
 *       depositGear · withdrawGear · depositMaterial · withdrawMaterial
 *       depositBatch · withdrawBatch · setFilter · setPage · setSelectMode
 * ========================================================================== */
import { act1Storage, ECONOMY_KEYS, saveAct1Economy } from './act1_economy_storage.js';
import {
  createSharedStashState,
  depositToSharedStash,
  withdrawFromSharedStash,
  serializeSharedStash,
  restoreSharedStash,
  restoreSharedStash24To48,
  DEFAULT_MAX_SLOTS,
} from '../gemini/batch12_v1/shared_stash_ledger_v1.mjs?v=stash48';
import { SKILL_ITEM_BY_ITEM_ID, SKILL_CATALOG, SKILL_BOOK_CHOICE_CATALOG } from '../gemini/batch12_v1/skill_catalog_65_v1.mjs';
/* 전직·스킬책 브리지(act1_job_change.js)는 같은 페이지 전역(window.Act1JobChange)으로만 접근한다 —
 * 모듈 URL(?v=) 이중 로드로 인한 인스턴스 분리(상태 불일치)를 막기 위해 직접 import 하지 않는다. */

export const MODULE_ID = 'act1_shared_stash';
export const MODULE_VERSION = '2.2.0';
export const STORAGE_KEY = ECONOMY_KEYS.stash;
export const MAX_SLOTS = 48;                 /* 6×4 × 2페이지 = 48칸 (정본 HARD_MAX_SLOTS 60 이내) */
export const SLOTS_PER_PAGE = 24;            /* 창고 1 · 창고 2 — 페이지당 6×4 */
export const PAGE_COUNT = 2;
export const GRID_COLS = 6;
export const GRID_ROWS = 4;
export const ACCOUNT_ID = 'acct_local_main';
export const CHARACTER_IDS = Object.freeze(['char_warrior', 'char_ranger', 'char_mage', 'char_rogue']);
export const CHANGE_SCROLL_ITEM_ID = 'promotion_change_scroll';

const RARITY_KO = { common: '일반', uncommon: '고급', rare: '희귀', epic: '영웅', legendary: '전설' };
const CLASS_KO = { warrior: '전사', ranger: '궁수', mage: '마법사', rogue: '도적' };
const MAX_STACK = 99;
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
    const A = win.A1 || null;
    if (A && typeof A.toast === 'function') { A.toast(text); return; }   /* #88① 공용 1줄 토스트 큐 */
    const host = doc && doc.getElementById('a1Toast'); if (!host) return;
    const d = doc.createElement('div'); d.className = 'a1-toast a1-glass'; d.textContent = text;
    host.appendChild(d);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 2800);
  } catch (e) {}
}
function sfx(kind) { try { if (win.Act1Audio && typeof win.Act1Audio.sfx === 'function') win.Act1Audio.sfx(kind); } catch (e) {} }
/* 일괄 이동 중에는 개별 토스트·효과음을 숨기고 한 번만 요약한다 */
let QUIET = false;
function say(text) { if (!QUIET) toast(text); }
function ping(kind) { if (!QUIET) sfx(kind); }

/* ═══════════════════════════════════════════════════════════════════════════
   저장 스냅샷 (darksalt_shared_stash_v1)
     { v:1, accountId, maxSlots:48,
       canon: { revision, digest, json },     // shared_stash_ledger_v1 직렬화 스냅샷
       host: { seq, items: [...] },           // 장비 · 재료 (호스트 보관)
       txSeq, receiptSeq, stats, updatedAt }
   ═══════════════════════════════════════════════════════════════════════════ */
let SNAP = null;
let sourceBytes = null; // Exact committed bytes, never a staged or re-serialized approximation.
let loadError = null;
let CANON = null;     // shared_stash_ledger_v1 state (frozen)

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
function nonempty(s) { return typeof s === 'string' && s.trim().length > 0; }
function validCounter(n) { return Number.isSafeInteger(n) && n >= 0 && n < Number.MAX_SAFE_INTEGER; }
function validHost(host, canon) {
  if (!host || !validCounter(host.seq) || !Array.isArray(host.items) ||
      host.items.length + canon.items.length > MAX_SLOTS) return false;
  // Batch withdrawals address both lists by the same key. Gear instance
  // identity is separate, and older snapshots may have no instance ID.
  const rows = new Set(canon.items.map(item => item.itemUid));
  const gear = new Set();
  for (const row of host.items) {
    if (!row || !nonempty(row.uid) || rows.has(row.uid) || !nonempty(row.key) ||
        !CHARACTER_IDS.includes(row.depositedBy)) return false;
    rows.add(row.uid);
    if (row.kind === 'material') {
      if (!Object.hasOwn(MAT_LABEL, row.key) || !Number.isInteger(row.qty) ||
          row.qty < 1 || row.qty > MAX_STACK || row.snapshot != null) return false;
      continue;
    }
    const item = row.snapshot;
    if (row.kind !== 'gear' || row.qty !== 1 || !item || item.id !== row.key) return false;
    if (item.stats != null && (typeof item.stats !== 'object' || Array.isArray(item.stats) ||
        Object.values(item.stats).some(n => !Number.isFinite(n)))) return false;
    if (item.uid !== undefined || item.itemUid !== undefined) {
      const id = item.uid ?? item.itemUid;
      if (!nonempty(id) || gear.has(id) || (item.uid !== undefined && item.uid !== id) ||
          (item.itemUid !== undefined && item.itemUid !== id)) return false;
      gear.add(id);
    }
  }
  return true;
}

function protectStash(reason) {
  loadError = Object.freeze({
    ok: false, error: 'STASH_PROTECTED', reason,
    message: '공유 창고 기록을 확인할 수 없어 입출고를 중단했습니다. 저장본을 확인한 뒤 다시 불러오세요.',
  });
  if (UI.open) { close(); toast(loadError.message); }
  return null;
}

// Restore the old authority first. Never replay deposits to expand a ledger:
// doing so discards withdrawals and makes previously consumed txIds reusable.
function upgradeCanonSlots(raw) {
  const restore = raw.maxSlots === DEFAULT_MAX_SLOTS ? restoreSharedStash24To48 : restoreSharedStash;
  return restore(raw.canon.json, {
    expectedAccountId: ACCOUNT_ID, expectedCharacterIds: CHARACTER_IDS.slice(),
    expectedMaxSlots: raw.maxSlots, expectedRevision: raw.canon.revision,
    expectedStateDigest: raw.canon.digest,
  });
}

function loadStash() {
  if (loadError) return null;
  if (SNAP) return SNAP;
  try { sourceBytes = act1Storage.getItem(STORAGE_KEY); }
  catch { return protectStash('read_failed'); }
  // Only a missing key creates an empty stash. Unreadable content is never
  // normalized, filtered or replaced, including during background startup.
  if (sourceBytes === null) {
    SNAP = freshSnap();
    return commitStashOnly();
  }
  let raw;
  try { raw = JSON.parse(sourceBytes); }
  catch { return protectStash('invalid_json'); }
  if (!raw || raw.v !== 1 || raw.accountId !== ACCOUNT_ID || !raw.canon ||
      ![DEFAULT_MAX_SLOTS, MAX_SLOTS].includes(raw.maxSlots) ||
      !validCounter(raw.txSeq) || !validCounter(raw.receiptSeq)) return protectStash('invalid_header');
  const restored = upgradeCanonSlots(raw);
  if (!restored.ok) return protectStash(restored.error);
  if (!validHost(raw.host, restored.state)) return protectStash('invalid_host');
  CANON = restored.state;
  SNAP = { ...raw, maxSlots: MAX_SLOTS, stats: { deposits: 0, withdrawals: 0, last: null, ...raw.stats } };
  return raw.maxSlots === MAX_SLOTS ? SNAP : commitStashOnly();
}

function sourceMatches() {
  if (loadError) return false;
  try {
    if (act1Storage.getItem(STORAGE_KEY) === sourceBytes) return true;
    protectStash('source_changed');
  } catch { protectStash('read_failed'); }
  return false;
}

function canTransfer() {
  return !!loadStash() && sourceMatches();
}

// Called inside the journal transaction. Do not advance sourceBytes until the
// transaction has verified *all* records and removed its undo marker.
function stageStash() {
  if (!SNAP || !CANON || !validHost(SNAP.host, CANON) ||
      !validCounter(SNAP.txSeq) || !validCounter(SNAP.receiptSeq)) return null;
  const ser = serializeSharedStash(CANON);
  if (!ser.ok) return null;
  SNAP.updatedAt = Date.now();
  SNAP.canon = { revision: CANON.revision, digest: CANON.stateDigest, json: ser.json };
  const body = JSON.stringify(SNAP);
  if (!sourceMatches()) return null;
  act1Storage.setItem(STORAGE_KEY, body);
  return body;
}

function commitStashOnly() {
  let staged;
  const result = act1Storage.transact([STORAGE_KEY], () => {
    staged = stageStash();
    return { ok: !!staged };
  });
  if (!result.ok) return protectStash(loadError?.reason || 'stash_save_failed');
  sourceBytes = staged;
  return SNAP;
}
function applyCanon(nextState) { CANON = nextState; }

function saveTransfer(before, restoreCharacter, action, saveJob = false) {
  const keys = saveJob ? [ECONOMY_KEYS.job, STORAGE_KEY] : [STORAGE_KEY];
  let staged;
  const result = saveAct1Economy(a1()?.economySnapshot, keys, () => {
    if (saveJob && J().persistState() !== true) return { ok: false, reason: 'job_save_failed', key: ECONOMY_KEYS.job };
    staged = stageStash();
    if (!staged) return { ok: false, reason: 'stash_save_failed', key: STORAGE_KEY };
    return { ok: true };
  });
  if (result.ok) { sourceBytes = staged; return result; }
  SNAP = before.snap;
  CANON = before.canon;
  restoreCharacter();
  if (loadError) return loadError;
  if (result.reason === 'recovery_required') {
    return { ok: false, error: 'RECOVERY_REQUIRED', reason: result.reason, message: '저장 복구가 필요합니다. 재접속한 뒤 다시 확인하십시오.' };
  }
  const stashFailed = result.key === STORAGE_KEY;
  return {
    ok: false, error: stashFailed ? 'STASH_SAVE_FAILED' : 'SAVE_FAILED',
    reason: result.key === ECONOMY_KEYS.job ? 'job_save_failed' : result.reason,
    message: (stashFailed ? '공유 창고' : '캐릭터') + ' 저장에 실패해 ' + action + ' 못했다',
  };
}
function restorePlainInPlace(target, source) {
  if (!target || !source) return;
  Object.keys(target).forEach(function (k) { delete target[k]; });
  Object.keys(source).forEach(function (k) { target[k] = source[k]; });
}
function restoreBackpack(S, bp) {
  if (!S || !Array.isArray(S.backpack) || !Array.isArray(bp)) return;
  S.backpack.length = 0;
  for (let i = 0; i < bp.length; i++) S.backpack.push(bp[i]);
}
function restoreJob(job, snap) {
  if (!job || !snap) return;
  Object.keys(job).forEach(function (k) { delete job[k]; });
  Object.keys(snap).forEach(function (k) { job[k] = snap[k]; });
}

// The live game and the stash use the same ID, even for frozen catalog
// items. Standalone stash consumers can run without the classic boot script.
const standaloneIds = new WeakMap();
function ensureGearUid(it) {
  if (!it || typeof it !== 'object') return null;
  if (win.Act1SaveBoot?.gearUid) return win.Act1SaveBoot.gearUid(it);
  if (typeof it.uid === 'string' && it.uid) return it.uid;
  if (typeof it.itemUid === 'string' && it.itemUid) return it.itemUid;
  if (!standaloneIds.has(it)) standaloneIds.set(it, 'cg_' + globalThis.crypto.getRandomValues(new Uint32Array(4)).join('-'));
  return standaloneIds.get(it);
}

// Stash slot IDs (st_g...) address rows. They must not replace the identity
// of the gear inside a row or disambiguate a duplicated inventory.
function gearConflict(S) {
  const ids = new Set();
  const rows = new Set();
  function unique(item) {
    const id = ensureGearUid(item);
    if (!id || !id.trim() || ids.has(id) || (item.itemUid && item.itemUid !== id)) return false;
    ids.add(id);
    return true;
  }
  for (const item of S.backpack) if (!unique(item)) return true;
  for (const item of Object.values(S.equipped || {})) if (item && !unique(item)) return true;
  for (const row of SNAP.host.items) {
    if (rows.has(row.uid)) return true;
    rows.add(row.uid);
    if (row.kind === 'gear' && row.snapshot && !unique(row.snapshot)) return true;
  }
  return false;
}
function duplicateGear() {
  return { ok: false, error: 'GEAR_UID_CONFLICT', message: '장비 고유번호가 중복되거나 올바르지 않아 이동을 중단했습니다.' };
}
function findGearIndexByUid(bp, uid) {
  if (!Array.isArray(bp) || !uid) return -1;
  for (let i = 0; i < bp.length; i++) { if (ensureGearUid(bp[i]) === uid) return i; }
  return -1;
}
let BATCH_BUSY = false;

function nextStashTx() {
  let uid;
  do { uid = 'stx_' + (++SNAP.txSeq).toString(36); } while (validCounter(SNAP.txSeq) && CANON.consumedTxIds.includes(uid));
  return uid;
}
function nextStashReceipt() { return 'src_' + (++SNAP.receiptSeq).toString(36); }
function nextHostUid(kind) {
  const prefix = kind === 'gear' ? 'st_g' : 'st_m';
  let uid;
  do { uid = prefix + (++SNAP.host.seq).toString(36); }
  while (validCounter(SNAP.host.seq) && (SNAP.host.items.some(h => h.uid === uid) || CANON.items.some(it => it.itemUid === uid)));
  return uid;
}

function charIdNow() { return J().characterIdNow(); }
function totalSlots() { return CANON.items.length + SNAP.host.items.length; }
export function slotsInfo() {
  const layout = { max: MAX_SLOTS, pageSize: SLOTS_PER_PAGE, pages: PAGE_COUNT, cols: GRID_COLS, rows: GRID_ROWS };
  if (!loadStash()) return { ...layout, used: null, canon: null, host: null, free: null, readOnly: true };
  const used = totalSlots();
  return { ...layout, used, canon: CANON.items.length, host: SNAP.host.items.length, free: MAX_SLOTS - used };
}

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

function duplicateBook() {
  return { ok: false, error: 'BOOK_UID_CONFLICT', message: '스킬책 또는 변경권의 고유번호가 겹쳐 이동을 중단했습니다.' };
}
export function depositBook(uid) {
  if (!canTransfer()) return loadError;
  const job = J().getState();
  if (totalSlots() >= MAX_SLOTS) return { ok: false, error: 'STASH_FULL', message: '공유 창고 48칸이 가득 찼다' };
  // A new journey may restart its local sequence. Never combine two
  // independent scrolls under one slot UID or overwrite the carried one.
  if (CANON.items.some(item => item.itemUid === uid) || SNAP.host.items.some(row => row.uid === uid)) return duplicateBook();
  const bidx = job.books.findIndex(function (b) { return b.uid === uid; });
  const sc = job.scrolls[uid];
  if (bidx >= 0 && (sc || job.books.some((b, i) => i !== bidx && b.uid === uid))) return duplicateBook();
  let itemId = null; let isScroll = false;
  if (bidx >= 0) itemId = job.books[bidx].itemId;
  else if (sc && sc.qty === 1 && !sc.consumed) { itemId = CHANGE_SCROLL_ITEM_ID; isScroll = true; }
  else return { ok: false, error: 'ITEM_NOT_OWNED', message: '가방에 없는 스킬책이다' };

  const before = { snap: clone(SNAP), canon: CANON, job: clone(job) };
  const txId = nextStashTx();
  let res = null;
  try {
    res = depositToSharedStash(CANON, {
      accountId: ACCOUNT_ID, characterId: charIdNow(), txId: txId, expectedRevision: CANON.revision,
      item: { itemUid: uid, itemId: itemId, qty: 1 },
    });
  } catch (e) { SNAP = before.snap; CANON = before.canon; return { ok: false, error: 'EXCEPTION', message: String(e && e.message || e) }; }
  if (!res || !res.ok) {
    SNAP = before.snap; CANON = before.canon;
    const m = res && res.error === 'STASH_FULL' ? '공유 창고 48칸이 가득 찼다' : ('맡기지 못했다 (' + (res && res.error) + ')');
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
  SNAP.stats.deposits = (SNAP.stats.deposits | 0) + 1;
  SNAP.stats.last = { op: 'deposit', uid: uid, itemId: itemId, at: Date.now(), txId: txId };
  const saved = saveTransfer(before, () => restoreJob(job, before.job), '맡기지', true);
  if (!saved.ok) return saved;
  ping('ui');
  say('공유 창고에 맡김 — ' + itemLabel(itemId) + ' · ' + totalSlots() + '/' + MAX_SLOTS + '칸');
  return { ok: true, uid: uid, itemId: itemId, revision: CANON.revision, stateDigest: CANON.stateDigest, txId: txId };
}

export function withdrawCanonical(itemUid) {
  if (!canTransfer()) return loadError;
  const item = CANON.items.filter(function (it) { return it.itemUid === itemUid; })[0];
  if (!item) return { ok: false, error: 'ITEM_NOT_FOUND', message: '공유 창고에 없는 물건이다' };
  const job = J().getState();
  const previous = job.scrolls[itemUid];
  if (job.books.some(b => b.uid === itemUid) ||
      (previous && (item.itemId !== CHANGE_SCROLL_ITEM_ID || previous.qty !== 0 || previous.consumed))) return duplicateBook();
  const before = { snap: clone(SNAP), canon: CANON, job: clone(job) };
  const txId = nextStashTx();
  // Job inventory stores one scroll per UID. A legacy stack must be
  // split by the ledger so the remaining units keep their original UID.
  const split = item.qty > 1 ? { qty: 1, withdrawnItemUid: 'scroll_' + txId } : null;
  if (split && (job.scrolls[split.withdrawnItemUid] || job.books.some(b => b.uid === split.withdrawnItemUid) ||
      SNAP.host.items.some(row => row.uid === split.withdrawnItemUid))) {
    SNAP = before.snap;
    return duplicateBook();
  }
  let res = null;
  try {
    res = withdrawFromSharedStash(CANON, {
      accountId: ACCOUNT_ID, characterId: charIdNow(), txId: txId, expectedRevision: CANON.revision, itemUid: itemUid,
      ...split,
    });
  } catch (e) { SNAP = before.snap; CANON = before.canon; return { ok: false, error: 'EXCEPTION', message: String(e && e.message || e) }; }
  if (!res || !res.ok) { SNAP = before.snap; CANON = before.canon; return { ok: false, error: res ? res.error : 'FAILED', detail: res ? res.detail : null, message: '꺼내지 못했다 (' + (res && res.error) + ')' }; }
  applyCanon(res.state);
  const gotUid = res.withdrawnItemUid || itemUid;
  if (res.itemId === CHANGE_SCROLL_ITEM_ID) {
    const st = job.scrolls[gotUid];
    if (st) {
      const prevRev = st.ledgerRevision | 0;
      st.qty = 1; st.consumed = false; st.ledgerRevision = prevRev + 1;
      st.receipts = (st.receipts || []).concat([scrollReceipt('stash_withdraw', gotUid, 0, 1, prevRev)]);
    } else {
      job.scrolls[gotUid] = { uid: gotUid, qty: 1, ledgerRevision: 0, receipts: [], consumed: false };
    }
  } else {
    job.books.push({ uid: gotUid, itemId: res.itemId });
  }
  SNAP.stats.withdrawals = (SNAP.stats.withdrawals | 0) + 1;
  SNAP.stats.last = { op: 'withdraw', uid: gotUid, itemId: res.itemId, at: Date.now(), txId: txId };
  const saved = saveTransfer(before, () => restoreJob(job, before.job), '꺼내지', true);
  if (!saved.ok) return saved;
  ping('ui');
  const message = res.partial ? '전직 변경권 1장 꺼냄 · 창고에 ' + res.remainingQty + '장 남음' : '';
  say(message || '공유 창고에서 꺼냄 — ' + itemLabel(res.itemId) + ' · ' + totalSlots() + '/' + MAX_SLOTS + '칸');
  return { ok: true, uid: gotUid, itemId: res.itemId, skillId: res.skillId || null, revision: CANON.revision,
    stateDigest: CANON.stateDigest, txId, qty: res.qty, partial: res.partial, remainingQty: res.remainingQty, message };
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
   호스트 보관 — 장비(가방 미착용) · 재료(S.mats)  [같은 48칸 제한]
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

export function depositGear(indexOrUid) {
  if (!canTransfer()) return loadError;
  const A = a1(); const S = A && A.S;
  if (!S || !Array.isArray(S.backpack)) return { ok: false, error: 'NO_GAME', message: '가방을 읽지 못했다' };
  /* 숫자 인자는 단일 선택 UI·기존 QA 호환용 인덱스. 일괄 이동은 반드시 UID 문자열로 찾는다 */
  let idx = -1;
  if (Number.isInteger(indexOrUid)) idx = indexOrUid;
  else if (typeof indexOrUid === 'string' && indexOrUid) idx = findGearIndexByUid(S.backpack, indexOrUid);
  const it = idx >= 0 ? S.backpack[idx] : null;
  if (!it) return { ok: false, error: 'ITEM_NOT_FOUND', message: '가방에 없는 장비다' };
  if (totalSlots() >= MAX_SLOTS) return { ok: false, error: 'STASH_FULL', message: '공유 창고 48칸이 가득 찼다' };
  if (gearConflict(S)) return duplicateGear();
  const before = { snap: clone(SNAP), canon: CANON, bp: S.backpack.slice() };
  const uid = nextHostUid('gear');
  SNAP.host.items.push({
    uid: uid, kind: 'gear', key: String(it.id || ''), name: String(it.name || '장비'),
    qty: 1, depositedBy: charIdNow(), snapshot: { ...clone(it), uid: ensureGearUid(it) },
  });
  S.backpack.splice(idx, 1);
  SNAP.stats.deposits = (SNAP.stats.deposits | 0) + 1;
  SNAP.stats.last = { op: 'deposit_gear', uid: uid, itemId: it.id || null, at: Date.now() };
  const saved = saveTransfer(before, () => restoreBackpack(S, before.bp), '맡기지');
  if (!saved.ok) return saved;
  ping('ui');
  say('공유 창고에 맡김 — ' + (it.name || '장비') + ' · ' + totalSlots() + '/' + MAX_SLOTS + '칸');
  try { if (A.updateHud) A.updateHud(); } catch (e2) {}
  return { ok: true, uid: uid, name: it.name || '장비', gearId: it.id || null };
}

export function withdrawGear(uid) {
  if (!canTransfer()) return loadError;
  const A = a1(); const S = A && A.S;
  if (!S || !Array.isArray(S.backpack)) return { ok: false, error: 'NO_GAME', message: '가방을 읽지 못했다' };
  const idx = SNAP.host.items.findIndex(function (h) { return h.uid === uid && h.kind === 'gear'; });
  if (idx < 0) return { ok: false, error: 'ITEM_NOT_FOUND', message: '공유 창고에 없는 장비다' };
  const h = SNAP.host.items[idx];
  if (!h.snapshot || typeof h.snapshot !== 'object' || h.snapshot.id !== h.key) return { ok: false, error: 'SNAPSHOT_MISSING', message: '장비 기록이 손상되었다' };
  if (gearConflict(S)) return duplicateGear();
  const before = { snap: clone(SNAP), canon: CANON, bp: S.backpack.slice() };
  S.backpack.push({ ...clone(h.snapshot), uid: ensureGearUid(h.snapshot) });
  SNAP.host.items.splice(idx, 1);
  SNAP.stats.withdrawals = (SNAP.stats.withdrawals | 0) + 1;
  SNAP.stats.last = { op: 'withdraw_gear', uid: uid, itemId: h.key, at: Date.now() };
  const saved = saveTransfer(before, () => restoreBackpack(S, before.bp), '꺼내지');
  if (!saved.ok) return saved;
  ping('ui');
  say('공유 창고에서 꺼냄 — ' + h.name + ' · ' + totalSlots() + '/' + MAX_SLOTS + '칸');
  try { if (A.updateHud) A.updateHud(); } catch (e2) {}
  return { ok: true, uid: uid, name: h.name, gearId: h.key };
}

function invalidQty() {
  return { ok: false, error: 'INVALID_QTY', message: '재료 수량을 확인하세요.' };
}

function depositLimit(view, free) {
  if (view.source !== 'material') return free > 0 ? 1 : 0;
  const available = SNAP.host.items.reduce((n, row) =>
    row.kind === 'material' && row.key === view.matKey ? n + MAX_STACK - row.qty : n, free * MAX_STACK);
  return Math.min(view.qty, available);
}

export function depositMaterial(key, qty = 1) {
  if (!canTransfer()) return loadError;
  const A = a1(); const S = A && A.S;
  if (!S || !S.mats || !Object.hasOwn(MAT_LABEL, key)) return { ok: false, error: 'INVALID_MATERIAL', message: '맡길 수 없는 재료다' };
  const have = S.mats[key] ?? 0;
  if (!Number.isSafeInteger(have) || have > 0x7fffffff || !Number.isSafeInteger(qty) || qty < 1) return invalidQty();
  if (have < 1) return { ok: false, error: 'ITEM_NOT_OWNED', message: '보유한 재료가 없다' };
  const requested = Math.min(qty, have);
  const before = { snap: clone(SNAP), canon: CANON, mats: clone(S.mats) };
  // Fill existing stacks first, including when there are no empty slots.
  // A single material selection is committed or rolled back as one trade.
  let remaining = requested;
  for (const row of SNAP.host.items) {
    if (row.kind !== 'material' || row.key !== key) continue;
    const add = Math.min(remaining, MAX_STACK - row.qty);
    row.qty += add;
    remaining -= add;
    if (!remaining) break;
  }
  while (remaining && totalSlots() < MAX_SLOTS) {
    const add = Math.min(remaining, MAX_STACK);
    SNAP.host.items.push({ uid: nextHostUid('mat'), kind: 'material', key, name: MAT_LABEL[key],
      qty: add, depositedBy: charIdNow(), snapshot: null });
    remaining -= add;
  }
  const moved = requested - remaining;
  if (!moved) return { ok: false, error: 'STASH_FULL', message: '공유 창고 48칸이 가득 찼다' };
  S.mats[key] = have - moved;
  SNAP.stats.deposits = (SNAP.stats.deposits | 0) + 1;
  SNAP.stats.last = { op: 'deposit_material', key: key, qty: moved, at: Date.now() };
  const saved = saveTransfer(before, () => restorePlainInPlace(S.mats, before.mats), '맡기지');
  if (!saved.ok) return saved;
  ping('ui');
  const message = remaining ? MAT_LABEL[key] + ' ' + moved + '개 맡김 · 공간 부족으로 ' + remaining + '개 남음' : '';
  say(message || '공유 창고에 맡김 — ' + MAT_LABEL[key] + ' ×' + moved + ' · ' + totalSlots() + '/' + MAX_SLOTS + '칸');
  try { if (A.updateHud) A.updateHud(); } catch (e2) {}
  return { ok: true, key, qty: moved, name: MAT_LABEL[key], partial: remaining > 0, remainingQty: remaining, message };
}

export function withdrawMaterial(uid, qty) {
  if (!canTransfer()) return loadError;
  const A = a1(); const S = A && A.S;
  if (!S || !S.mats) return { ok: false, error: 'NO_GAME', message: '게임 상태를 읽지 못했다' };
  const idx = SNAP.host.items.findIndex(function (h) { return h.uid === uid && h.kind === 'material'; });
  if (idx < 0) return { ok: false, error: 'ITEM_NOT_FOUND', message: '공유 창고에 없는 재료다' };
  const h = SNAP.host.items[idx];
  if (qty != null && (!Number.isSafeInteger(qty) || qty < 1)) return invalidQty();
  const n = Math.min(h.qty, qty ?? h.qty);
  const have = S.mats[h.key] ?? 0;
  if (!Number.isSafeInteger(have) || have < 0 || have + n > 0x7fffffff) return invalidQty();
  const before = { snap: clone(SNAP), canon: CANON, mats: clone(S.mats) };
  S.mats[h.key] = have + n;
  h.qty -= n;
  if (h.qty <= 0) SNAP.host.items.splice(idx, 1);
  SNAP.stats.withdrawals = (SNAP.stats.withdrawals | 0) + 1;
  SNAP.stats.last = { op: 'withdraw_material', key: h.key, qty: n, at: Date.now() };
  const saved = saveTransfer(before, () => restorePlainInPlace(S.mats, before.mats), '꺼내지');
  if (!saved.ok) return saved;
  ping('ui');
  say('공유 창고에서 꺼냄 — ' + h.name + ' ×' + n + ' · ' + totalSlots() + '/' + MAX_SLOTS + '칸');
  try { if (A.updateHud) A.updateHud(); } catch (e2) {}
  return { ok: true, uid: uid, key: h.key, qty: n, name: h.name };
}

/* ═══════════════════════════════════════════════════════════════════════════
   목록 조회 (UI · QA 공용) — 각 항목에 하단 선택 바용 한 줄 detail(능력치·효과) 포함
   ═══════════════════════════════════════════════════════════════════════════ */
function gearStatLine(snap) {
  const s = snap && snap.stats;
  if (s && typeof s === 'object') {
    const out = [];
    if (s.atk) out.push('공격 +' + s.atk);
    if (s.def) out.push('방어 +' + s.def);
    if (s.hp) out.push('최대 HP +' + s.hp);
    if (s.mp) out.push('최대 MP +' + s.mp);
    if (s.crit) out.push('치명타 +' + Math.round(s.crit * 100) + '%');
    if (s.speed) out.push('이동속도 +' + s.speed);
    if (out.length) return out.join(' · ');
  }
  if (snap && snap.sig) return String(snap.sig);
  return '능력치 없음';
}
function bookDetailText(sk) {
  if (!sk) return '';
  let eff = '';
  try { eff = (J().skillEffectText && J().skillEffectText(sk.id)) || ''; } catch (e) {}
  const where = sk.category === 'shared_aura' ? '공통 보조 오라' : J().branchNameKo(sk.branchId);
  return where + (eff ? ' · ' + eff : '');
}
function canonItemView(it) {
  const skillItem = SKILL_ITEM_BY_ITEM_ID[it.itemId] || null;
  let name = it.itemId; let rarity = 'rare'; let sub = ''; let icon = null; let skillId = it.skillId || null; let detail = '';
  if (skillItem) {
    const sk = SKILL_CATALOG[skillItem.skillId];
    name = '「' + (J().displayName(skillItem.skillId) || sk.nameKo) + '」 ' + (skillItem.kind === 'aura_book' ? '오라 스킬책' : '스킬책');
    rarity = sk.rarity;
    sub = sk.category === 'shared_aura' ? '공통 보조 오라 · 전 직업 공용' : (CLASS_KO[sk.hostClassId] + ' · ' + J().branchNameKo(sk.branchId));
    detail = bookDetailText(sk);
    icon = J().bookIconUrl(it.itemId);
    skillId = skillItem.skillId;
  } else if (SKILL_BOOK_CHOICE_CATALOG[it.itemId]) {
    const ch = SKILL_BOOK_CHOICE_CATALOG[it.itemId];
    name = '기본 스킬책 선택권 (' + RARITY_KO[ch.rarity] + ')'; rarity = ch.rarity; sub = '스킬 미지정 선택권';
    detail = '스킬 미지정 선택권 · 2막에서 개방';
    icon = J().bookIconUrl(it.itemId);
  } else if (it.itemId === CHANGE_SCROLL_ITEM_ID) {
    name = '전직 변경권'; rarity = 'rare'; sub = '같은 직업 안에서 갈래 변경'; icon = J().bookIconUrl(CHANGE_SCROLL_ITEM_ID);
    detail = it.qty > 1 ? '한 번에 1장씩 꺼낼 수 있습니다' : '같은 직업 안에서 갈래 변경';
  }
  return { key: 'c:' + it.itemUid, uid: it.itemUid, kind: 'canon', itemId: it.itemId, name: name, rarity: rarity, rarityKo: RARITY_KO[rarity] || rarity, sub: sub, detail: detail, qty: it.qty, depositedBy: it.depositedBy, icon: icon, skillId: skillId };
}
function hostItemView(h) {
  if (h.kind === 'gear') {
    const snap = h.snapshot || {};
    const rk = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'set', 'unique', 'mythic'].indexOf(snap.rarity) >= 0 ? snap.rarity : (snap.rarity || 'common');
    const rarityKo = ({ common: '일반', uncommon: '고급', rare: '희귀', epic: '영웅', legendary: '전설', set: '세트', unique: '유니크', mythic: '신화' })[rk] || rk;
    return { key: 'h:' + h.uid, uid: h.uid, kind: 'host', hostKind: 'gear', itemId: h.key, name: h.name, rarity: rk, rarityKo: rarityKo, sub: '장비 · ' + (CLASS_KO[String(h.depositedBy || '').replace('char_', '')] || '여정') + ' 보관', detail: gearStatLine(snap), qty: 1, depositedBy: h.depositedBy, icon: gearIconUrl(snap) };
  }
  const mi = MAT_ICON[h.key];
  return { key: 'h:' + h.uid, uid: h.uid, kind: 'host', hostKind: 'material', itemId: h.key, name: h.name || MAT_LABEL[h.key] || h.key, rarity: 'common', rarityKo: '재료', sub: '재료', detail: '보관 ×' + h.qty + ' · 강화/복구/요리 재료', qty: h.qty, depositedBy: h.depositedBy, icon: mi ? iconPath(mi) : null };
}

export function listStash(filter) {
  if (!loadStash()) return [];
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
      /* 인덱스가 아니라 장비 객체의 안정 UID 로 키를 만든다 — 가방 순서가 밀려도 다른 장비가 선택되지 않는다 */
      const guid = ensureGearUid(it);
      out.push({ key: 'g:' + (guid || ('i' + i)), source: 'gear', idx: i, uid: guid, name: it.name || (it.id || '장비'), sub: '장비 · 가방', detail: gearStatLine(it), qty: 1, rarity: it.rarity || 'common', rarityKo: ({ common: '일반', uncommon: '고급', rare: '희귀', epic: '영웅', legendary: '전설', set: '세트', unique: '유니크', mythic: '신화' })[it.rarity] || (it.rarity || '일반'), icon: gearIconUrl(it) });
    });
  }
  if (S && S.mats) {
    MAT_ORDER.forEach(function (k) {
      if (f !== 'all' && f !== 'material') return;
      const n = S.mats[k] | 0; if (n <= 0) return;
      out.push({ key: 'm:' + k, source: 'material', idx: null, uid: null, matKey: k, name: MAT_LABEL[k], sub: '재료', detail: '보유 ×' + n + ' · 강화/복구/요리 재료', qty: n, rarity: 'common', rarityKo: '재료', icon: MAT_ICON[k] ? iconPath(MAT_ICON[k]) : null });
    });
  }
  if (f === 'all' || f === 'book' || f === 'scroll') {
    job.books.forEach(function (b) {
      const si = SKILL_ITEM_BY_ITEM_ID[b.itemId] || null;
      if (!si) return;
      const sk = SKILL_CATALOG[si.skillId];
      if (f === 'scroll') return;
      out.push({ key: 'b:' + b.uid, source: 'book', idx: null, uid: b.uid, name: '「' + (J().displayName(si.skillId) || sk.nameKo) + '」 ' + (si.kind === 'aura_book' ? '오라 스킬책' : '스킬책'), sub: (sk.category === 'shared_aura' ? '공통 보조 오라' : (CLASS_KO[sk.hostClassId] + ' · ' + J().branchNameKo(sk.branchId))) + ' · ' + RARITY_KO[sk.rarity], detail: bookDetailText(sk), qty: 1, rarity: sk.rarity, rarityKo: RARITY_KO[sk.rarity], icon: J().bookIconUrl(b.itemId), skillId: si.skillId });
    });
    Object.keys(job.scrolls).forEach(function (uid) {
      const sc = job.scrolls[uid];
      if (!(sc && sc.qty === 1 && !sc.consumed)) return;
      out.push({ key: 's:' + uid, source: 'scroll', idx: null, uid: uid, name: '전직 변경권', sub: '희귀 · 같은 직업 안에서 갈래 변경', detail: '같은 직업 안에서 갈래 변경', qty: 1, rarity: 'rare', rarityKo: '희귀', icon: J().bookIconUrl(CHANGE_SCROLL_ITEM_ID) });
    });
  }
  return out;
}

/* ═══════════════════════════════════════════════════════════════════════════
   그룹 일괄 이동 — 선택한 칸들을 한 번에 맡기기 / 꺼내기
   ═══════════════════════════════════════════════════════════════════════════ */
/* 중복 요청 차단 — 같은 키/UID 를 한 번만 남기고 몇 건이 중복이었는지 센다 */
function dedupeRequests(list) {
  const seen = new Set(); const out = []; let dup = 0;
  for (let i = 0; i < list.length; i++) {
    const k = list[i];
    if (seen.has(k)) { dup += 1; continue; }
    seen.add(k); out.push(k);
  }
  return { list: out, duplicates: dup };
}
// A full grid can still accept a selected material in a partially filled
// stack. Only stop processing later requests on a storage or identity error.
const BATCH_CRITICAL = new Set(['STASH_PROTECTED', 'GEAR_UID_CONFLICT', 'BOOK_UID_CONFLICT',
  'SAVE_FAILED', 'STASH_SAVE_FAILED', 'RECOVERY_REQUIRED', 'NO_GAME']);

function depositSelected(key) {
  const id = key.slice(2);
  if (key.startsWith('g:')) return depositGear(id);
  if (key.startsWith('m:')) return depositMaterial(id, a1()?.S?.mats?.[id]);
  if (key.startsWith('b:') || key.startsWith('s:')) return depositBook(id);
  return { ok: false, error: 'UNKNOWN_KEY', message: '알 수 없는 물건이다' };
}

function withdrawSelected(uid) {
  if (CANON.items.some(it => it.itemUid === uid)) return withdrawCanonical(uid);
  const row = SNAP.host.items.find(h => h.uid === uid);
  if (row?.kind === 'gear') return withdrawGear(uid);
  if (row?.kind === 'material') return withdrawMaterial(uid, null);
  return { ok: false, error: 'ITEM_NOT_FOUND', message: '공유 창고에 없는 물건이다' };
}

function selectedUnits(key, deposit) {
  if (!deposit) return CANON.items.find(it => it.itemUid === key)?.qty ??
    SNAP.host.items.find(row => row.uid === key)?.qty ?? 0;
  const id = key.slice(2);
  const S = a1()?.S;
  if (key.startsWith('m:')) {
    const qty = S?.mats?.[id];
    return Object.hasOwn(MAT_LABEL, id) && Number.isSafeInteger(qty) && qty > 0 ? qty : 0;
  }
  if (key.startsWith('g:')) return findGearIndexByUid(S?.backpack, id) >= 0 ? 1 : 0;
  if (key.startsWith('b:')) return J().getState().books.some(b => b.uid === id) ? 1 : 0;
  if (key.startsWith('s:')) return J().getState().scrolls[id]?.qty === 1 ? 1 : 0;
  return 0;
}

function transferBatch(keys, deposit) {
  const empty = { ok: false, moved: 0, movedQty: 0, failed: 0, partial: false };
  if (BATCH_BUSY) return { ...empty, error: 'BUSY', message: '이미 옮기는 중이다' };
  const raw = Array.isArray(keys) ? keys.filter(k => typeof k === 'string' && k) : [];
  if (!raw.length) return { ...empty, error: 'NO_SELECTION', message: '선택한 물건이 없다' };
  const { list, duplicates } = dedupeRequests(raw);
  if (!canTransfer()) return { ...empty, ...loadError, failed: list.length, duplicates };
  // Preserve the old "moved" count (selected rows). Report units separately
  // so one material spanning multiple slots isn't reported as a single unit.
  const requestedQty = list.reduce((sum, key) => sum + selectedUnits(key, deposit), 0);
  let moved = 0, movedQty = 0, lastErr = null;
  BATCH_BUSY = true; QUIET = true;
  try {
    for (const key of list) {
      const r = deposit ? depositSelected(key) : withdrawSelected(key);
      if (!r.ok) {
        lastErr = r;
        if (BATCH_CRITICAL.has(r.error)) break;
        continue;
      }
      moved++;
      movedQty += r.qty ?? 1;
    }
  } finally { BATCH_BUSY = false; QUIET = false; }
  const failed = list.length - moved;
  const remainingQty = Math.max(0, requestedQty - movedQty);
  const partial = moved > 0 && (failed > 0 || remainingQty > 0);
  let message = lastErr?.message || '';
  if (moved > 0) {
    const summary = movedQty + (deposit ? '개 맡김' : '개 꺼냄') +
      (remainingQty ? (deposit ? ' · 가방에 ' : ' · 창고에 ') + remainingQty + '개 남음' : '') +
      (failed ? ' · ' + failed + '개 항목 미이동' : '');
    message = partial ? summary + (lastErr ? ' · ' + lastErr.message : '') : '';
    sfx('ui');
    toast(message || '공유 창고 · ' + summary + ' · ' + totalSlots() + '/' + MAX_SLOTS + '칸');
  }
  return { ok: moved > 0, moved, movedQty, requestedQty, remainingQty, partial, failed, duplicates,
    error: lastErr?.error || null, message, slots: slotsInfo() };
}
export function depositBatch(keys) { return transferBatch(keys, true); }
export function withdrawBatch(uids) { return transferBatch(uids, false); }

/* ═══════════════════════════════════════════════════════════════════════════
   UI — 공유 창고 창 v2 (#a1StashWin)
     · 좌 내 가방 ↔ 우 공유 창고 나란히 (6×4 정사각 격자 · 반투명 다크 글래스)
     · 우측 상단 색상 폴더 탭: 전체(골드) · 장비(은청) · 스킬책(사파이어) · 재료(앰버)
     · [창고 1] [창고 2] 2페이지 × 24칸 = 48칸
     · [선택] 그룹 다중 선택 → [전체 선택] → 하단 [N개 한 번에 맡기기 / 꺼내기]
     · 단일 선택 시 하단 바: 아이콘 + 이름 + 등급 배지 + 핵심 능력치·효과 1줄 + [맡기기/꺼내기]
   ═══════════════════════════════════════════════════════════════════════════ */
const UI = {
  open: false, filter: 'all', page: 0,
  selectMode: false, selCarry: {}, selStash: {}, selSide: null, lastSide: 'stash', lastPick: null,
  focus: null, lastAction: null, opens: 0, msg: '',
};
const LAST = { carry: [], carryAll: [], stashAll: [], stashPage: [] };
const FILTERS = Object.freeze([
  { key: 'all', label: '전체' },
  { key: 'gear', label: '장비' },
  { key: 'book', label: '스킬책' },
  { key: 'material', label: '재료' },
]);
function $(id) { return doc ? doc.getElementById(id) : null; }
function selCount(map) { return Object.keys(map || {}).length; }
function clearSelection() { UI.selCarry = {}; UI.selStash = {}; UI.selSide = null; UI.lastPick = null; }
function clearFocus() { UI.focus = null; }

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
      '<div class="st-body"><div class="st-cols">' +
        '<section class="st-col st-col-bag" aria-label="내 가방">' +
          '<div class="st-baghead"><b>내 가방</b><span class="st-chip" id="a1StCarryChip"></span></div>' +
          '<div class="st-gridwrap"><div class="st-grid" id="a1StCarry" role="grid" aria-label="내 가방 6×4 격자"></div></div>' +
          '<div class="st-bagfoot" id="a1StCarryMore"></div>' +
        '</section>' +
        '<div class="st-div" aria-hidden="true"><i>◆</i></div>' +
        '<section class="st-col st-col-stash" aria-label="공유 창고">' +
          '<div class="st-stashhead"><b>공유 창고</b><span class="st-slots" id="a1StSlotsChip"></span></div>' +
          '<nav class="st-ftabs" id="a1StTabs" role="tablist" aria-label="보관 종류"></nav>' +
          '<div class="st-panel">' +
            '<div class="st-pagerow">' +
              '<div class="st-pages" id="a1StPages" role="tablist" aria-label="창고 페이지"></div>' +
              '<div class="st-pagetools">' +
                '<button type="button" class="st-mini" id="a1StSelAll" aria-label="보이는 물건 전체 선택">전체 선택</button>' +
                '<button type="button" class="st-mini" id="a1StSelMode" aria-pressed="false" aria-label="그룹 선택 모드">≡ 선택</button>' +
              '</div>' +
            '</div>' +
            '<div class="st-gridwrap"><div class="st-grid" id="a1StItems" role="grid" aria-label="공유 창고 6×4 격자"></div></div>' +
          '</div>' +
        '</section>' +
      '</div></div>' +
      '<footer class="st-foot" id="a1StFoot"></footer>' +
    '</div></div>';
  doc.body.appendChild(div);
  div.addEventListener('click', onRootClick);
  const x = $('a1StClose'); if (x) x.addEventListener('click', function () { close(); });
  doc.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && UI.open) close(); });
}

function onRootClick(ev) {
  const t = ev.target; if (!t || !t.closest) return;
  if (t.id === 'a1StashWin') { close(); return; }
  const ft = t.closest('[data-st-tab]'); if (ft) { setFilter(ft.getAttribute('data-st-tab')); return; }
  const pg = t.closest('[data-st-page]'); if (pg) { setPage(parseInt(pg.getAttribute('data-st-page'), 10) || 0); return; }
  const cell = t.closest('[data-st-cell]'); if (cell) { onCellClick(cell); return; }
  if (t.closest('#a1StSelMode')) { setSelectMode(!UI.selectMode); return; }
  if (t.closest('#a1StSelAll')) { onSelectAll(); return; }
  if (t.closest('[data-st-act]')) { onFootAction(); return; }
}

export function setFilter(f) {
  if (['all', 'gear', 'book', 'material'].indexOf(f) < 0) return UI.filter;
  UI.filter = f; UI.page = 0;
  clearSelection(); clearFocus();
  if (UI.open) { ping('ui'); render(); }
  return UI.filter;
}
export function setPage(p) {
  UI.page = Math.max(0, Math.min(PAGE_COUNT - 1, p | 0));
  clearFocus();
  if (UI.open) { ping('ui'); render(); }
  return UI.page;
}
export function setSelectMode(on) {
  UI.selectMode = !!on;
  clearSelection(); clearFocus();
  if (UI.open) { ping('ui'); render(); }
  return UI.selectMode;
}

function onCellClick(el) {
  const side = el.getAttribute('data-side');
  UI.lastSide = side;
  const has = el.getAttribute('data-has') === '1';
  if (!has) {
    if (!UI.selectMode) { clearFocus(); render(); }
    return;
  }
  const key = el.getAttribute('data-key');
  if (UI.selectMode) {
    if (UI.selSide && UI.selSide !== side) { UI.selCarry = {}; UI.selStash = {}; }
    UI.selSide = side;
    const map = side === 'carry' ? UI.selCarry : UI.selStash;
    if (map[key]) delete map[key]; else map[key] = true;
    if (selCount(map) === 0) UI.selSide = null;
    UI.lastPick = { side: side, key: key };
  } else {
    if (UI.focus && UI.focus.side === side && UI.focus.key === key) clearFocus();
    else UI.focus = { side: side, key: key };
  }
  ping('ui'); render();
}

function onSelectAll() {
  const side = UI.selSide || UI.lastSide || 'stash';
  if (side === 'carry') {
    UI.selCarry = {};
    (LAST.carry || []).forEach(function (v) { if (v && v.key) UI.selCarry[v.key] = true; });
    if (selCount(UI.selCarry) === 0) UI.selSide = null;
    else { UI.selSide = 'carry'; UI.selStash = {}; UI.lastPick = { side: 'carry', key: Object.keys(UI.selCarry)[0] }; }
  } else {
    UI.selStash = {};
    (LAST.stashPage || []).forEach(function (v) { if (v && v.key) UI.selStash[v.key] = true; });
    if (selCount(UI.selStash) === 0) UI.selSide = null;
    else { UI.selSide = 'stash'; UI.selCarry = {}; UI.lastPick = { side: 'stash', key: Object.keys(UI.selStash)[0] }; }
  }
  ping('ui'); render();
}

function focusView() {
  if (!UI.focus) return null;
  const pool = UI.focus.side === 'carry' ? LAST.carryAll : LAST.stashAll;
  return pool.filter(function (v) { return v.key === UI.focus.key; })[0] || null;
}

function onFootAction() {
  let r = null;
  if (UI.selectMode) {
    const side = UI.selSide;
    if (!side) return;
    if (side === 'carry') {
      const keys = Object.keys(UI.selCarry); if (!keys.length) return;
      r = depositBatch(keys);
      UI.lastAction = r ? { act: 'deposit-batch', n: keys.length, ok: !!r.ok, moved: r.moved || 0, movedQty: r.movedQty, remainingQty: r.remainingQty, partial: r.partial, error: r.error || null, message: r.message || null, at: Date.now() } : null;
    } else {
      const keys = Object.keys(UI.selStash); if (!keys.length) return;
      const uids = (LAST.stashAll || []).filter(function (v) { return keys.indexOf(v.key) >= 0 && v.uid; }).map(function (v) { return v.uid; });
      r = withdrawBatch(uids);
      UI.lastAction = r ? { act: 'withdraw-batch', n: uids.length, ok: !!r.ok, moved: r.moved || 0, movedQty: r.movedQty, remainingQty: r.remainingQty, partial: r.partial, error: r.error || null, message: r.message || null, at: Date.now() } : null;
    }
  } else {
    if (!UI.focus) return;
    const side = UI.focus.side; const key = UI.focus.key;
    const pool = side === 'carry' ? LAST.carryAll : LAST.stashAll;
    const v = pool.filter(function (x) { return x.key === key; })[0];
    if (!v) { clearFocus(); render(); return; }
    if (side === 'carry') {
      if (v.source === 'gear') r = depositGear(v.uid);   /* 인덱스가 아닌 장비 UID — 선택 뒤 가방이 바뀌어도 다른 장비를 맡기지 않는다 */
      else if (v.source === 'material') r = depositMaterial(v.matKey || v.key, v.qty);
      else r = depositBook(v.uid);
      UI.lastAction = r ? { act: 'deposit-' + v.source, key: key, ok: !!r.ok, error: r.error || null, message: r.message || null, at: Date.now() } : null;
    } else {
      if (v.kind === 'canon') r = withdrawCanonical(v.uid);
      else if (v.hostKind === 'gear') r = withdrawGear(v.uid);
      else r = withdrawMaterial(v.uid, null);
      UI.lastAction = r ? { act: 'withdraw-' + (v.hostKind || 'canon'), key: key, ok: !!r.ok, error: r.error || null, message: r.message || null, at: Date.now() } : null;
    }
  }
  if (r && !r.ok) { UI.msg = r.message || '처리하지 못했다'; if (r.message) toast(r.message); ping('ui'); }
  else UI.msg = (r && r.message) || '';
  clearSelection(); clearFocus();
  render();
  /* 입출고 함수가 거래 저장을 확인한 뒤 결과를 반환하므로
   * UI 는 반환된 r.ok 만 믿는다 — 반환값을 무시한 별도 저장 호출 없음. */
}

function cellHtml(side, v) {
  if (!v) {
    return '<button type="button" class="st-cell" data-st-cell="1" data-side="' + side + '" data-has="0" tabindex="-1" aria-label="빈 칸"></button>';
  }
  const selected = side === 'carry' ? !!UI.selCarry[v.key] : !!UI.selStash[v.key];
  const focused = !UI.selectMode && UI.focus && UI.focus.side === side && UI.focus.key === v.key;
  const pic = v.icon
    ? '<img src="' + esc(v.icon) + '" alt="" aria-hidden="true" draggable="false" onerror="this.style.display=\'none\'">'
    : '<span class="glyph" aria-hidden="true">' + esc((v.name || '?').charAt(0)) + '</span>';
  const qty = v.qty > 1 ? '<span class="qty">×' + esc(v.qty) + '</span>' : '';
  const label = v.name + (v.rarityKo ? ' · ' + v.rarityKo : '') + (v.qty > 1 ? ' ×' + v.qty : '');
  /* #85 — 전 화면 공통 등급별 유리광 타일(act1_item_tile.css .a1-itile) */
  return '<button type="button" class="st-cell a1-itile has r-' + esc(v.rarity || 'common') + (selected ? ' sel' : '') + (focused ? ' focus' : '') + '"' +
    ' data-st-cell="1" data-side="' + side + '" data-key="' + esc(v.key) + '" data-has="1" data-uid="' + esc(v.uid || '') + '"' +
    ' aria-pressed="' + (selected ? 'true' : 'false') + '" aria-label="' + esc(label) + '">' +
    pic + qty + '<span class="chk" aria-hidden="true">✓</span></button>';
}

function renderFolderTabs() {
  const tabs = $('a1StTabs'); if (!tabs) return;
  tabs.innerHTML = FILTERS.map(function (t) {
    return '<button type="button" role="tab" class="st-ftab f-' + t.key + (UI.filter === t.key ? ' on' : '') + '" data-st-tab="' + t.key + '" aria-selected="' + (UI.filter === t.key ? 'true' : 'false') + '">' + esc(t.label) + '</button>';
  }).join('');
}

function renderPages() {
  const pagesEl = $('a1StPages');
  const counts = [0, 1].map(function (p) { return LAST.stashAll.slice(p * SLOTS_PER_PAGE, p * SLOTS_PER_PAGE + SLOTS_PER_PAGE).length; });
  if (pagesEl) {
    pagesEl.innerHTML = [0, 1].map(function (p) {
      return '<button type="button" role="tab" class="st-page' + (UI.page === p ? ' on' : '') + '" data-st-page="' + p + '" aria-selected="' + (UI.page === p ? 'true' : 'false') + '" aria-label="창고 ' + (p + 1) + ' — ' + counts[p] + '칸 사용">창고 ' + (p + 1) + '</button>';
    }).join('<span class="st-dot" aria-hidden="true">·</span>');
  }
  const selModeBtn = $('a1StSelMode');
  if (selModeBtn) {
    selModeBtn.classList.toggle('on', UI.selectMode);
    selModeBtn.setAttribute('aria-pressed', UI.selectMode ? 'true' : 'false');
  }
  const selAllBtn = $('a1StSelAll');
  if (selAllBtn) {
    selAllBtn.classList.toggle('is-hidden', !UI.selectMode);
    const side = UI.selSide || UI.lastSide || 'stash';
    selAllBtn.setAttribute('aria-label', side === 'carry' ? '내 가방 물건 전체 선택' : ('공유 창고 ' + (UI.page + 1) + '페이지 물건 전체 선택'));
  }
}

function renderFooter() {
  const foot = $('a1StFoot'); if (!foot) return;
  const sl = slotsInfo();
  let item = null; let title = ''; let detail = ''; let badge = ''; let rarity = 'common';
  let btnText = '물건을 선택하십시오'; let btnDis = true;
  if (UI.selectMode) {
    const side = UI.selSide;
    const count = side === 'carry' ? selCount(UI.selCarry) : (side === 'stash' ? selCount(UI.selStash) : 0);
    if (count === 0) {
      title = '그룹 선택'; detail = '칸을 눌러 물건을 고르십시오 — 한쪽 물건을 여러 개 고르면 한 번에 옮긴다';
      btnText = '선택한 물건 없음'; btnDis = true;
    } else {
      const pool = side === 'carry' ? LAST.carryAll : LAST.stashAll;
      const map = side === 'carry' ? UI.selCarry : UI.selStash;
      const pickKey = (UI.lastPick && UI.lastPick.side === side && map[UI.lastPick.key]) ? UI.lastPick.key : Object.keys(map)[0];
      item = pool.filter(function (v) { return v.key === pickKey; })[0] || null;
      if (item) { badge = item.rarityKo || ''; rarity = item.rarity || 'common'; }
      if (count === 1 && item) {
        title = item.name; detail = item.detail || '';
      } else {
        title = count + '개 선택됨';
        detail = item ? ((side === 'carry' ? '가방' : '창고') + ' 물건 ' + count + '개 — 마지막 선택: ' + item.name) : '';
      }
      if (side === 'carry') {
        btnText = count + '개 한 번에 맡기기';
        btnDis = !pool.some(v => map[v.key] && depositLimit(v, sl.free) > 0);
        if (count === 1 && item?.source === 'material') btnText = depositLimit(item, sl.free) + '개 맡기기';
        if (btnDis) detail = '공유 창고 48칸이 가득 찼다';
      } else {
        btnText = count + '개 한 번에 꺼내기'; btnDis = false;
      }
    }
  } else {
    const v = focusView();
    if (v) {
      item = v; title = v.name; badge = v.rarityKo || ''; rarity = v.rarity || 'common'; detail = v.detail || '';
      if (v.source) {
        const limit = depositLimit(v, sl.free);
        btnText = v.source === 'material' && limit < v.qty ? limit + '개 맡기기' : '맡기기';
        btnDis = limit === 0;
        if (btnDis) detail = '공유 창고 48칸이 가득 찼다';
      } else { btnText = '꺼내기'; btnDis = false; }
    } else {
      title = '물건을 선택하십시오'; detail = '칸을 누르면 이름 · 등급 · 능력치가 여기에 표시된다'; btnText = '맡기기 / 꺼내기'; btnDis = true;
    }
  }
  const iconHtml = item && item.icon
    ? '<img src="' + esc(item.icon) + '" alt="" aria-hidden="true" draggable="false" onerror="this.style.display=\'none\'">'
    : '<span class="glyph" aria-hidden="true">' + esc(item ? (item.name || '?').charAt(0) : '◇') + '</span>';
  foot.innerHTML =
    '<div class="st-focus' + (item ? (' r-' + esc(rarity)) : ' is-empty') + '">' +
      '<span class="ficon' + (item ? (' a1-itile r-' + esc(rarity)) : ' is-empty') + '">' + iconHtml + '</span>' +
      '<span class="fmeta">' +
        '<span class="fname">' + esc(title) + (badge ? ' <em class="st-badge">' + esc(badge) + '</em>' : '') + '</span>' +
        '<span class="fdetail">' + esc(detail) + '</span>' +
      '</span>' +
    '</div>' +
    '<button type="button" class="st-actbtn" data-st-act="foot"' + (btnDis ? ' disabled' : '') + ' aria-label="' + esc(btnText) + '">' + esc(btnText) + '</button>';
}

function render() {
  if (!loadStash()) return;
  ensureStashDom();
  const sl = slotsInfo();
  const A = a1(); const S = A && A.S;
  const cur = $('a1StCur');
  if (cur) {
    cur.innerHTML = '<span class="st-acct">계정 <b>공용</b> · ' + esc(CLASS_KO[J().getState().classId]) + '</span>' +
      '<span class="st-gold"><i class="st-coin" aria-hidden="true"></i><b>' + (S ? (S.gold | 0) : 0) + '</b> G</span>';
  }
  renderFolderTabs();
  const carryAll = listCarried(UI.filter);
  const carry = carryAll.slice(0, SLOTS_PER_PAGE);
  const stashAll = listStash(UI.filter);
  if (UI.page < 0 || UI.page >= PAGE_COUNT) UI.page = 0;
  const stashPage = stashAll.slice(UI.page * SLOTS_PER_PAGE, UI.page * SLOTS_PER_PAGE + SLOTS_PER_PAGE);
  LAST.carryAll = carryAll; LAST.carry = carry; LAST.stashAll = stashAll; LAST.stashPage = stashPage;
  /* 필터·페이지가 바뀌어 안 보이는 물건의 선택/포커스는 정리 */
  Object.keys(UI.selCarry).forEach(function (k) { if (!carryAll.some(function (v) { return v.key === k; })) delete UI.selCarry[k]; });
  Object.keys(UI.selStash).forEach(function (k) { if (!stashAll.some(function (v) { return v.key === k; })) delete UI.selStash[k]; });
  if (UI.selSide === 'carry' && selCount(UI.selCarry) === 0) UI.selSide = null;
  if (UI.selSide === 'stash' && selCount(UI.selStash) === 0) UI.selSide = null;
  if (UI.focus && !focusView()) clearFocus();
  const chip = $('a1StCarryChip');
  if (chip) chip.textContent = carryAll.length + '종' + (carryAll.length > SLOTS_PER_PAGE ? (' · 앞 ' + SLOTS_PER_PAGE + '종') : '');
  if ($('a1StSlotsChip')) $('a1StSlotsChip').textContent = sl.used + ' / ' + sl.max;
  const more = $('a1StCarryMore');
  if (more) more.textContent = carryAll.length > SLOTS_PER_PAGE ? ('가방에 ' + carryAll.length + '종 — 앞 ' + SLOTS_PER_PAGE + '종만 표시. 종류 탭으로 좁혀 보십시오.') : '';
  const carryEl = $('a1StCarry');
  if (carryEl) {
    let h = '';
    for (let i = 0; i < SLOTS_PER_PAGE; i++) h += cellHtml('carry', carry[i] || null);
    carryEl.innerHTML = h;
  }
  const itemsEl = $('a1StItems');
  if (itemsEl) {
    let h = '';
    for (let i = 0; i < SLOTS_PER_PAGE; i++) h += cellHtml('stash', stashPage[i] || null);
    itemsEl.innerHTML = h;
  }
  renderPages();
  renderFooter();
}

export function openStash(opts) {
  if (!canTransfer()) { toast(loadError.message); return false; }
  ensureStashDom();
  if (opts && opts.filter && ['all', 'gear', 'book', 'material'].indexOf(opts.filter) >= 0) UI.filter = opts.filter;
  if (opts && Number.isFinite(opts.page)) UI.page = Math.max(0, Math.min(PAGE_COUNT - 1, opts.page | 0));
  UI.open = true; UI.opens += 1; UI.msg = '';
  UI.selectMode = false; clearSelection(); clearFocus();
  const el = $('a1StashWin'); if (el) { el.classList.remove('a1-hidden'); el.setAttribute('aria-hidden', 'false'); }
  ping('ui');
  render();
  return true;
}
export function close() {
  UI.open = false; UI.msg = ''; UI.selectMode = false; clearSelection(); clearFocus();
  const el = $('a1StashWin'); if (el) { el.classList.add('a1-hidden'); el.setAttribute('aria-hidden', 'true'); }
  /* 가방이 열려 있었다면 내용(보유 칸·무게)을 최신으로 다시 그린다 */
  try { const A = a1(); if (A && A.bagOpen && A.openBag) A.openBag(); } catch (e) {}
  return true;
}
export function uiState() {
  const el = $('a1StashWin');
  const carryHas = doc ? doc.querySelectorAll('#a1StCarry .st-cell.has') : [];
  const stashHas = doc ? doc.querySelectorAll('#a1StItems .st-cell.has') : [];
  return {
    open: UI.open, filter: UI.filter, page: UI.page, selectMode: UI.selectMode,
    selCarry: Object.keys(UI.selCarry), selStash: Object.keys(UI.selStash), selSide: UI.selSide,
    selCount: UI.selSide === 'carry' ? selCount(UI.selCarry) : (UI.selSide === 'stash' ? selCount(UI.selStash) : 0),
    focus: UI.focus ? Object.assign({}, UI.focus) : null,
    opens: UI.opens, msg: UI.msg, lastAction: UI.lastAction,
    visible: !!(el && !el.classList.contains('a1-hidden')),
    slots: slotsInfo(), ledger: loadError ? null : { revision: CANON.revision, digest: CANON.stateDigest },
    carryRows: carryHas.length, stashRows: stashHas.length,
    carryTotal: LAST.carryAll.length, stashTotal: LAST.stashAll.length,
    carryCells: doc ? doc.querySelectorAll('#a1StCarry .st-cell').length : 0,
    stashCells: doc ? doc.querySelectorAll('#a1StItems .st-cell').length : 0,
    selectedCellCount: doc ? doc.querySelectorAll('#a1StashWin .st-cell.sel').length : 0,
    footText: ($('a1StFoot') || {}).innerText ? $('a1StFoot').innerText.replace(/\s+/g, ' ').trim() : '',
    texts: el ? el.innerText : '',
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   공개 API
   ═══════════════════════════════════════════════════════════════════════════ */
function reload() {
  if (UI.open) close();
  SNAP = null; CANON = null; loadError = null;
  return API.info();
}
function resetForQA() {
  const status = reload();
  if (status.readOnly) return status;
  SNAP = freshSnap();
  commitStashOnly();
  return API.info();
}
export const API = {
  MODULE_ID, MODULE_VERSION, STORAGE_KEY, MAX_SLOTS, SLOTS_PER_PAGE, PAGE_COUNT, GRID_COLS, GRID_ROWS, ACCOUNT_ID, CHARACTER_IDS, MAT_LABEL,
  info: function () {
    canTransfer();
    return {
      module: MODULE_ID, version: MODULE_VERSION, storageKey: STORAGE_KEY,
      accountId: ACCOUNT_ID, characterIds: CHARACTER_IDS.slice(), characterId: charIdNow(),
      readOnly: !!loadError, loadError: loadError?.reason || null,
      slots: slotsInfo(), ledger: loadError ? null : { revision: CANON.revision, digest: CANON.stateDigest, items: CANON.items.length, consumedTxIds: CANON.consumedTxIds.length, moduleId: CANON.moduleId, version: CANON.version },
      hostItems: loadError ? null : SNAP.host.items.length, stats: loadError ? null : clone(SNAP.stats),
      saved: !loadError && sourceBytes !== null,
      ui: { open: UI.open, opens: UI.opens, filter: UI.filter, page: UI.page, selectMode: UI.selectMode },
    };
  },
  state: function () {
    if (!loadStash()) return { readOnly: true, loadError: loadError.reason, canon: null, host: null };
    return { canon: clone(CANON), host: clone(SNAP.host), txSeq: SNAP.txSeq, receiptSeq: SNAP.receiptSeq };
  },
  slots: slotsInfo, slotsInfo: slotsInfo, listStash, listCarried, ledger: function () { return loadStash() ? clone(CANON) : null; },
  depositBook, withdrawCanonical, depositGear, withdrawGear, depositMaterial, withdrawMaterial, depositBatch, withdrawBatch,
  setFilter, setPage, setSelectMode,
  open: openStash, close, uiState,
  reload, qaResetAll: resetForQA, qaResetStashOnly: resetForQA,
};
try { win.Act1SharedStash = API; } catch (e) {}
setTimeout(function () { try { loadStash(); } catch (e) {} }, 700);

export default API;
