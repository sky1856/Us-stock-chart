/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_job_change.js  (Batch 12 / PR #868 통합)
 *
 *   ① 10갈래 고정 전직 — 4직업(전사·궁수·마법사·도적) → 10갈래(3/2/2/3)
 *      · 1차 전직(4직업 → 10갈래) 규칙 · 전직 변경권/NPC 안내 · 100% 한글
 *      · 다크 에스프레소 + 앤틱 골드 UI (#a1JobWin)
 *      · 전이 정본은 PR #868 `job_promotion_tree_v1.mjs` —
 *        createCharacterClassState · promoteCharacter · changePromotionWithScroll 를
 *        호스트 원장(이 파일의 STATE)이 증거·CAS 결속을 갖춰 호출하고, 후보 state 를 커밋한다.
 *   ② 스킬책 65종 카탈로그 — `skill_catalog_65_v1.mjs` (10갈래×6 + 공통 오라 5)
 *      · 타 직업 스킬책 습득 불가 · 상점/드랍 분리 규칙 실연결
 *        - 상점: `purchaseFromShop` (일반 120 G · 고급 320 G · 전직 변경권 1,500 G)
 *        - 드랍: `rollDropBook` (필드=희귀 · 던전=희귀/영웅 · 보스=희귀/영웅/전설)
 *        - 학습: `canUseSkillBook` (wrong_class / wrong_branch / promotion_required) +
 *                `applySkillBook` (중복 획득 = 스킬 강화, 만렙 초과분 반환)
 *      · 기존 #73 스킬 선택창(A1.skillWindowData)을 감싸 —
 *        직업 갈래 스킬 · 공통 오라 · '열 갈래 65종' 탭을 전직 스킬 목록/잠금 조건으로 연동.
 *   ③ 저장: 전용 안전 키 `darksalt_act1.job_change_v1` (localStorage · ?mode=new 초기화)
 *      · 계정 공용 창고(act1_shared_stash.js)와 같은 계정·캐릭터 id 규약을 쓴다.
 *
 *   · QA/디버그: window.Act1JobChange
 *       info · state · branches · catalog · skillStates · skillWindowBridge
 *       open · close · uiState · setTab · selectBranch
 *       promote · changeBranch · requirement
 *       buySkillBook · buyChangeScroll · learnBook · books · scrolls · rollDrop · syncDrops
 * ========================================================================== */
import {
  PROMOTION_BRANCHES,
  PROMOTION_NPC_IDS,
  PROMOTION_QUEST_IDS,
  HOST_CLASS_TO_MODULE_CLASS,
  MODULE_CLASS_TO_HOST_CLASS,
  HOST_BASE_CLASSES,
  listBranchesForClass,
  createCharacterClassState,
  promoteCharacter,
  changePromotionWithScroll,
  MAX_NPC_DISTANCE_M,
  CHANGE_SCROLL_ITEM_ID,
} from '../gemini/batch12_v1/job_promotion_tree_v1.mjs';
import {
  SKILL_CATALOG,
  ALL_SKILL_IDS,
  SKILL_ITEM_BY_ITEM_ID,
  SKILL_ITEM_CATALOG,
  SKILL_BOOK_CHOICE_CATALOG,
  TOTAL_SKILL_COUNT,
} from '../gemini/batch12_v1/skill_catalog_65_v1.mjs';
import {
  canUseSkillBook,
  applySkillBook,
  booksRequiredForNextLevel,
  computeSkillPowerMultiplier,
} from '../gemini/batch12_v1/skill_book_rules_v1.mjs';
import {
  SHOP_CATALOG,
  SKILL_BOOK_SHOP_PRICES,
  purchaseFromShop,
  rollDropBook,
} from '../gemini/batch12_v1/skill_shop_drop_ledger_v1.mjs';

export const MODULE_ID = 'act1_job_change';
export const MODULE_VERSION = '2.0.0';
export const STORAGE_KEY = 'darksalt_act1.job_change_v1';
export const MIN_PROMOTION_LEVEL = 5;
export const ACCOUNT_ID = 'acct_local_main';
export const CHARACTER_IDS = Object.freeze(['char_warrior', 'char_ranger', 'char_mage', 'char_rogue']);
/* 마을 전직 접수 · 스킬책 상점 NPC — 잡화상 마를렌 (광장 동쪽, 기존 말 걸기 NPC) */
export const HOST_NPC = Object.freeze({ id: 'generalMerchant', name: '잡화상 마를렌', role: '마을 상점 · 전직 접수', x: 8.394, z: 5.397 });
/* 필드 킬 1회당 스킬책 드랍 확률 (10000 기준) — 상점/드랍 분리 원장의 field 풀=희귀, dungeon 풀=희귀·영웅 */
export const DROP_CHANCE_PER_10000 = Object.freeze({ field: 220, dungeonRare: 520, dungeonEpic: 110 });

export const RARITY_KO = Object.freeze({ common: '일반', uncommon: '고급', rare: '희귀', epic: '영웅', legendary: '전설' });
export const CLASS_KO = Object.freeze({ warrior: '전사', ranger: '궁수', mage: '마법사', rogue: '도적' });
const SKILL_ICON_BY_CLASS = Object.freeze({ warrior: 'b23-book-warrior-crimson', ranger: 'b23-book-archer-forest', mage: 'b23-book-mage-sapphire', rogue: 'b23-book-rogue-obsidian' });
const AURA_ICON = Object.freeze({ flame: 'b23-aura-flame', frost: 'b23-aura-frost', lightning: 'b23-aura-lightning', holy: 'b23-aura-holy', venom: 'b23-aura-venom' });
const SCROLL_ICON = 'b23-scroll-class-change';
const CLASS_BOOK_LEGEND_ICON = 'b23-book-legend-gold';
const CLASS_BOOK_MYTHIC_ICON = 'b23-book-mythic-crimson';
const GENERIC_BOOK_ICON = 'con-skill-book';

const win = (typeof window !== 'undefined') ? window : {};
const doc = (typeof document !== 'undefined') ? document : null;

/* ── 유틸 ── */
function a1() { return win.A1 || null; }
function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function clone(v) { return JSON.parse(JSON.stringify(v)); }
function round3(n) { return Math.round(n * 1000) / 1000; }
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
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 2900);
  } catch (e) {}
}
function sfx(kind) { try { if (win.Act1Audio && typeof win.Act1Audio.sfx === 'function') win.Act1Audio.sfx(kind); } catch (e) {} }

/* ═══════════════════════════════════════════════════════════════════════════
   표시명 · 아이콘 단일 매핑표 (CT-03 대응)
     · 정본 id·등급·획득처·itemId = `skill_catalog_65_v1.mjs`
     · 표시명·역할·아이콘 = `notes/darksalt-skill-catalog.md` 기준(이미 #73 스킬 선택창에
       라이브된 이름과 1:1 유지 — `act1_skill_catalog.js` 의 갈래 순서/스킬 순서와 짝지어 도출)
   ═══════════════════════════════════════════════════════════════════════════ */
function buildDisplayMap() {
  const out = {};
  const PV = (win.Act1SkillCatalog) ? win.Act1SkillCatalog : null;
  for (let ci = 0; ci < HOST_BASE_CLASSES.length; ci++) {
    const hostClass = HOST_BASE_CLASSES[ci];
    const moduleClass = HOST_CLASS_TO_MODULE_CLASS[hostClass];
    const branches = Object.keys(PROMOTION_BRANCHES).map(function (k) { return PROMOTION_BRANCHES[k]; }).filter(function (b) { return b.baseClass === moduleClass; });
    const pvCls = (PV && PV.CLASSES) ? PV.CLASSES[hostClass] : null;
    for (let bi = 0; bi < branches.length; bi++) {
      const b = branches[bi];
      const skills = ALL_SKILL_IDS.map(function (id) { return SKILL_CATALOG[id]; }).filter(function (s) { return s.branchId === b.id; });
      const pvB = (pvCls && pvCls.branches) ? pvCls.branches[bi] : null;
      for (let si = 0; si < skills.length; si++) {
        const s = skills[si];
        const pv = (pvB && pvB.skills) ? pvB.skills[si] : null;
        out[s.id] = {
          name: (pv && pv.name) || s.nameKo,
          role: (pv && pv.role) || '',
          icon: (pv && pv.icon) || null,
          weaponLabel: pvB ? pvB.label : null,
        };
      }
    }
  }
  const pvAuras = (PV && PV.AURAS) ? PV.AURAS : [];
  for (let i = 0; i < ALL_SKILL_IDS.length; i++) {
    const s = SKILL_CATALOG[ALL_SKILL_IDS[i]];
    if (s.category !== 'shared_aura') continue;
    const pv = pvAuras.filter(function (a) { return a.id === s.id; })[0] || null;
    out[s.id] = {
      name: (pv && pv.name) || s.nameKo,
      role: (pv && pv.role) || '',
      effect: (pv && pv.effect) || '',
      icon: (pv && pv.icon) || AURA_ICON[s.element] || null,
      weaponLabel: '공통 보조 오라',
    };
  }
  return out;
}
const DISPLAY = buildDisplayMap();

export function displayName(skillId) {
  const d = DISPLAY[skillId]; if (d && d.name) return d.name;
  const s = SKILL_CATALOG[skillId]; return s ? s.nameKo : skillId;
}
/* 스킬 카드(#73 스킬 선택창)용 — 각 스킬의 무기 모티프(act1_skill_catalog 아이콘)·오라 책·전설 책 */
function skillIconName(skill) {
  const d = DISPLAY[skill.id];
  if (skill.category === 'shared_aura') return AURA_ICON[skill.element] || (d && d.icon) || 'b23-aura-flame';
  if (skill.rarity === 'legendary') return CLASS_BOOK_LEGEND_ICON;
  return (d && d.icon) || SKILL_ICON_BY_CLASS[skill.hostClassId] || 'b23-book-warrior-crimson';
}
export function skillIconUrl(skill) { return iconPath(skillIconName(skill)); }
/* 스킬책 아이콘 단일 기준표 (Batch 23 실사 책·두루마리 PNG) — 무기/방패 아이콘을 섞지 않는다.
 *   전사·궁수·마법사·도적 스킬책 → 직업별 책 (b23-book-*)
 *   공통 오라 책 → 속성별 오라 책 (b23-aura-*)
 *   전설 → b23-book-legend-gold · 신화 → b23-book-mythic-crimson · 전직 변경권 → b23-scroll-class-change
 *   등급 테두리는 행/칸의 r-<rarity> CSS 변수(--rc/--rt)로 그린다. */
export function bookIconName(skill) {
  if (!skill) return GENERIC_BOOK_ICON;
  if (skill.category === 'shared_aura') return AURA_ICON[skill.element] || 'b23-aura-flame';
  if (skill.rarity === 'legendary') return CLASS_BOOK_LEGEND_ICON;
  if (skill.rarity === 'mythic') return CLASS_BOOK_MYTHIC_ICON;
  return SKILL_ICON_BY_CLASS[skill.hostClassId] || 'b23-book-warrior-crimson';
}
export function bookIconUrl(itemId) {
  const it = SKILL_ITEM_BY_ITEM_ID[itemId] || null;
  if (it) return iconPath(bookIconName(SKILL_CATALOG[it.skillId]));
  if (itemId === CHANGE_SCROLL_ITEM_ID) return iconPath(SCROLL_ICON);
  /* 기본 스킬책 선택권(일반·고급) · 미등록 id — 스킬 미지정 범용 스킬책 아이콘 */
  return iconPath(GENERIC_BOOK_ICON);
}

/* ═══════════════════════════════════════════════════════════════════════════
   전직 창 v2 — 카드 일러스트(PR #911 · 3D 2:3) · 한 단어 역할 · 한 줄 특징 · 대표 스킬 2개
     · 카드 id 와 파일명이 다른 두 갈래(marksman → sharpshooter · blademaster → blade_dancer)는 여기서 단일 매핑.
     · 카드 위엔 「이름 + 한 단어 역할」만 — 누르면 아래 설명 줄이 동적으로 바뀐다.
   ═══════════════════════════════════════════════════════════════════════════ */
const PROMO_ART = Object.freeze({
  shield_knight: 'shield_knight', berserker: 'berserker', lancer: 'lancer',
  ranger: 'ranger', marksman: 'sharpshooter',
  sage: 'sage', archmage: 'archmage',
  assassin: 'assassin', blood_claw: 'blood_claw', blademaster: 'blade_dancer',
});
const BRANCH_PRESENT = Object.freeze({
  shield_knight: Object.freeze({ role: '방어', trait: '방패로 막고 도발해 아군을 지키는 방벽', skills: Object.freeze(['sk_shield_knight_shield_bash', 'sk_shield_knight_citadel_judgment']) }),
  berserker: Object.freeze({ role: '광역', trait: '양손 대검으로 적을 휩쓰는 파괴자', skills: Object.freeze(['sk_berserker_heavy_cleave', 'sk_berserker_crimson_execution']) }),
  lancer: Object.freeze({ role: '돌진', trait: '긴 창으로 직선을 꿰뚫고 돌진하는 선봉', skills: Object.freeze(['sk_lancer_quick_thrust', 'sk_lancer_dragon_spiral']) }),
  ranger: Object.freeze({ role: '연사', trait: '빠른 연사와 도약으로 거리를 조절하는 사냥꾼', skills: Object.freeze(['sk_ranger_snap_shot', 'sk_ranger_forest_tempest']) }),
  marksman: Object.freeze({ role: '저격', trait: '차징 관통 사격으로 멀리서 적을 노리는 명사수', skills: Object.freeze(['sk_marksman_aimed_shot', 'sk_marksman_rail_snipe']) }),
  sage: Object.freeze({ role: '지원', trait: '보호막과 룬으로 아군을 돕는 마법 학자', skills: Object.freeze(['sk_sage_arcane_dart', 'sk_sage_grand_sigil']) }),
  archmage: Object.freeze({ role: '폭격', trait: '혜성과 소용돌이로 전장을 폭격하는 대마법사', skills: Object.freeze(['sk_archmage_star_bolt', 'sk_archmage_ember_comet']) }),
  assassin: Object.freeze({ role: '암습', trait: '은신과 배후 치명타로 급소를 노리는 암살자', skills: Object.freeze(['sk_assassin_quick_stab', 'sk_assassin_night_reaper']) }),
  blood_claw: Object.freeze({ role: '출혈', trait: '쌍클로로 파고들어 출혈을 쏟아내는 야수', skills: Object.freeze(['sk_blood_claw_rend_claw', 'sk_blood_claw_blood_eclipse']) }),
  blademaster: Object.freeze({ role: '회전', trait: '양날 검을 회전시켜 전방을 베어내는 검무사', skills: Object.freeze(['sk_blademaster_twin_arc', 'sk_blademaster_eclipse_waltz']) }),
});
export function promotionArtUrl(branchId) {
  const f = PROMO_ART[branchId];
  return f ? ('./assets/promotions/' + f + '.png') : null;
}
export function branchPresent(branchId) {
  const p = BRANCH_PRESENT[branchId];
  if (!p) return { role: '', trait: '', skills: [] };
  return { role: p.role, trait: p.trait, skills: p.skills.slice() };
}
/* 스킬 한 줄 효과 — #73 스킬 선택창(Act1SkillCatalog) 역할/효과 문구 단일 기준 */
export function skillEffectText(skillId) {
  const d = DISPLAY[skillId];
  if (!d) return '';
  return d.effect || d.role || '';
}

/* 갈래 메타 — 정본(PROMOTION_BRANCHES) + 노트 표시용 무기 라벨(act1_skill_catalog.js 갈래 label) */
const BRANCH_VIEW = (function () {
  const out = {};
  for (let ci = 0; ci < HOST_BASE_CLASSES.length; ci++) {
    const hostClass = HOST_BASE_CLASSES[ci];
    const moduleClass = HOST_CLASS_TO_MODULE_CLASS[hostClass];
    const res = listBranchesForClass(hostClass);
    const branches = (res && res.ok) ? res.branches : [];
    const PV = win.Act1SkillCatalog;
    const pvCls = (PV && PV.CLASSES) ? PV.CLASSES[hostClass] : null;
    for (let bi = 0; bi < branches.length; bi++) {
      const b = branches[bi];
      const pvB = (pvCls && pvCls.branches) ? pvCls.branches[bi] : null;
      out[b.id] = {
        id: b.id, baseClass: b.baseClass, hostBaseClass: b.hostBaseClass, hostClassId: b.hostBaseClass,
        nameKo: b.nameKo, finalNameKo: b.finalNameKo, weaponLine: b.weaponLine,
        weaponLabel: pvB ? pvB.label : b.weaponLine,
        npcId: b.npcId, promotionQuestId: b.promotionQuestId, finalQuestId: b.finalQuestId,
      };
    }
  }
  return out;
})();

/* ═══════════════════════════════════════════════════════════════════════════
   호스트 원장 상태 · 저장 (darksalt_act1.job_change_v1)
   ═══════════════════════════════════════════════════════════════════════════ */
function classIdNow() {
  const A = a1();
  return (A && A.S && typeof A.S.classId === 'string' && CLASS_KO[A.S.classId]) ? A.S.classId : 'warrior';
}
export function characterIdNow() { return 'char_' + classIdNow(); }
function classIdForState() { return STATE ? STATE.classId : classIdNow(); }
export function jobCharacterId() { return 'char_' + classIdForState(); }

function freshState(hostClass) {
  return {
    v: 1, classId: hostClass, revision: 0, seq: 0,
    consumedTxIds: [], consumedItemUids: [],
    job: null, skills: {}, books: [], scrolls: {},
    legacySynced: 0, killsSynced: 0,
    stats: { promotes: 0, changes: 0, buys: 0, learns: 0, drops: 0, last: null },
    updatedAt: 0,
  };
}
function bootModeNew() {
  try {
    const A = a1();
    const bm = (A && A.saveState) ? A.saveState().bootMode : null;
    if (bm === 'new') return true;
    const q = new URLSearchParams(win.location.search).get('mode');
    return q === 'new';
  } catch (e) { return false; }
}
function sanitize(raw, hostClass) {
  const st = freshState(hostClass);
  if (!raw || typeof raw !== 'object' || raw.v !== 1) return st;
  if (raw.classId !== hostClass) return st;          /* 다른 직업 = 다른 여정 — 새 상태 */
  st.revision = Math.max(0, raw.revision | 0);
  st.seq = Math.max(0, raw.seq | 0);
  st.consumedTxIds = Array.isArray(raw.consumedTxIds) ? raw.consumedTxIds.filter(function (x) { return typeof x === 'string'; }).slice(-2048) : [];
  st.consumedItemUids = Array.isArray(raw.consumedItemUids) ? raw.consumedItemUids.filter(function (x) { return typeof x === 'string'; }).slice(-2048) : [];
  st.legacySynced = Math.max(0, raw.legacySynced | 0);
  st.killsSynced = Math.max(0, raw.killsSynced | 0);
  if (raw.job && typeof raw.job === 'object' && raw.job.moduleId === 'job_promotion_tree_v1' && raw.job.baseClass === HOST_CLASS_TO_MODULE_CLASS[hostClass]) {
    st.job = raw.job;
  }
  if (raw.skills && typeof raw.skills === 'object') {
    Object.keys(raw.skills).forEach(function (k) {
      const e = raw.skills[k];
      if (!SKILL_CATALOG[k] || !e || typeof e !== 'object') return;
      const lv = Math.max(0, Math.min(SKILL_CATALOG[k].maxLevel, e.level | 0));
      const dup = Math.max(0, e.dup | 0);
      if (lv > 0 || dup > 0) st.skills[k] = { level: lv, dup: dup };
    });
  }
  if (Array.isArray(raw.books)) {
    raw.books.forEach(function (b) {
      if (!b || typeof b.uid !== 'string') return;
      if (SKILL_ITEM_BY_ITEM_ID[b.itemId] || SKILL_BOOK_CHOICE_CATALOG[b.itemId] || b.itemId === CHANGE_SCROLL_ITEM_ID) st.books.push({ uid: b.uid, itemId: b.itemId });
    });
  }
  if (raw.scrolls && typeof raw.scrolls === 'object') {
    Object.keys(raw.scrolls).forEach(function (uid) {
      const s = raw.scrolls[uid];
      if (!s || typeof s !== 'object') return;
      st.scrolls[uid] = {
        uid: uid, qty: Math.max(0, Math.min(1, s.qty | 0)), ledgerRevision: Math.max(0, s.ledgerRevision | 0),
        receipts: Array.isArray(s.receipts) ? s.receipts.slice(-64) : [], consumed: !!s.consumed,
      };
    });
  }
  if (raw.stats && typeof raw.stats === 'object') st.stats = Object.assign(st.stats, raw.stats);
  st.updatedAt = raw.updatedAt || 0;
  return st;
}

let STATE = null;
let STATE_CLASS = null;

function loadState() {
  const hostClass = classIdNow();
  if (STATE && STATE_CLASS === hostClass) return STATE;
  STATE_CLASS = hostClass;
  if (bootModeNew()) {
    STATE = freshState(hostClass);
    try { if (win.localStorage) win.localStorage.removeItem(STORAGE_KEY); } catch (e) {}
    return STATE;
  }
  try {
    const raw = win.localStorage ? win.localStorage.getItem(STORAGE_KEY) : null;
    STATE = sanitize(raw ? JSON.parse(raw) : null, hostClass);
  } catch (e2) { STATE = freshState(hostClass); }
  return STATE;
}
export function getState() { return loadState(); }
export function persistState() {
  try {
    if (!STATE) return false;
    STATE.updatedAt = Date.now();
    if (win.localStorage) win.localStorage.setItem(STORAGE_KEY, JSON.stringify(STATE));
    return true;
  } catch (e) { return false; }
}
function nextId(prefix) {
  STATE.seq = Math.max(0, STATE.seq | 0) + 1;
  return prefix + STATE.seq.toString(36);
}

/* ── 호스트 원장 상태가 저장/로드로 classId 가 바뀌면 재로드 ── */
function syncClass() {
  const c = classIdNow();
  if (STATE && STATE_CLASS !== c) { STATE = null; STATE_CLASS = null; }
  return loadState();
}

/* ═══════════════════════════════════════════════════════════════════════════
   전직 — 정본 모듈 호출 (createCharacterClassState · promoteCharacter · changePromotionWithScroll)
   ═══════════════════════════════════════════════════════════════════════════ */
function ensureJobState() {
  if (STATE.job) return STATE.job;
  const r = createCharacterClassState({ accountId: ACCOUNT_ID, characterId: characterIdNow(), baseClass: STATE.classId });
  if (r && r.ok) { STATE.job = clone(r.state); persistState(); return STATE.job; }
  return null;
}

function npcPos() {
  try {
    const A = a1();
    const st = (A && A.npcTalkState) ? A.npcTalkState() : null;
    const list = (st && st.npcs) ? st.npcs : [];
    for (let i = 0; i < list.length; i++) if (list[i] && list[i].id === HOST_NPC.id) return { x: list[i].x, z: list[i].z, name: list[i].name || HOST_NPC.name };
  } catch (e) {}
  return { x: HOST_NPC.x, z: HOST_NPC.z, name: HOST_NPC.name };
}
function playerPos() {
  const A = a1();
  const p = A && A.player;
  if (p && typeof p.x === 'number' && typeof p.z === 'number') return { x: p.x, z: p.z };
  return null;
}
export function npcDistanceNow() {
  const p = playerPos(); if (!p) return null;
  const n = npcPos();
  return round3(Math.sqrt((p.x - n.x) * (p.x - n.x) + (p.z - n.z) * (p.z - n.z)));
}
function outdoorNow() { const A = a1(); return !!(A && A.mode === 'outdoor'); }

/* UI 문맥: 잡화상 마를렌 대화에서 열었는지 */
let AT_NPC = false;
export function setAtNpc(v) { AT_NPC = !!v; }
export function atNpcNow() { return AT_NPC; }

export function requirement() {
  syncClass();
  const A = a1(); const S = A && A.S;
  const level = S ? (S.level | 0) : 1;
  const tier = (STATE.job && STATE.job.promotionTier) || 0;
  const branchId = (STATE.job && STATE.job.branchId) || null;
  const dist = npcDistanceNow();
  const near = dist != null && dist <= MAX_NPC_DISTANCE_M;
  return {
    minLevel: MIN_PROMOTION_LEVEL, level: level, levelOk: level >= MIN_PROMOTION_LEVEL,
    tier: tier, branchId: branchId, atNpc: AT_NPC, nearNpc: near, distanceM: dist,
    npc: HOST_NPC.name, scrolls: countScrolls(),
    canPromote: tier === 0 && level >= MIN_PROMOTION_LEVEL && AT_NPC && near,
    canChange: tier >= 1 && AT_NPC && near && countScrolls() > 0,
  };
}
export function countScrolls() {
  let n = 0;
  Object.keys(STATE.scrolls).forEach(function (k) { if (STATE.scrolls[k].qty === 1 && !STATE.scrolls[k].consumed) n += 1; });
  return n;
}

const PROMOTE_ERROR_KO = {
  LEVEL_NOT_MET: '레벨이 부족하다',
  ALREADY_PROMOTED_USE_CHANGE_SCROLL: '이미 1차 전직을 마쳤다 — 갈래 변경은 전직 변경권으로',
  BRANCH_CLASS_MISMATCH: '다른 직업의 갈래다',
  UNKNOWN_BRANCH_ID: '알 수 없는 갈래다',
  NPC_ID_MISMATCH: '전직 접수 NPC 가 맞지 않는다',
  NPC_DISTANCE_TOO_FAR: 'NPC 와 너무 멀다 — 마을 잡화상 마를렌 앞에서',
  NPC_REQUIRED: '마을 잡화상 마를렌에게서 전직 상담을 받아야 한다',
  CHANGE_SCROLL_REQUIRED: '전직 변경권이 없다 — 스킬책 상점에서 살 수 있다 (1,500 G)',
  SAME_BRANCH_NO_CHANGE: '이미 그 갈래다',
  NOT_YET_PROMOTED: '먼저 1차 전직을 해야 한다',
  REVISION_MISMATCH: '기록이 어긋났다 — 다시 시도해 주십시오',
  DUPLICATE_TX_ID: '중복 거래다',
};
function koError(error, fallback) {
  return PROMOTE_ERROR_KO[error] || fallback || ('처리하지 못했다 (' + (error || 'unknown') + ')');
}

export function promote(branchId) {
  syncClass();
  const A = a1(); const S = A && A.S;
  if (!A || !S) return { ok: false, error: 'NO_GAME', message: '게임 상태를 읽지 못했다' };
  const b = PROMOTION_BRANCHES[branchId];
  if (!b) return { ok: false, error: 'UNKNOWN_BRANCH_ID', message: PROMOTE_ERROR_KO.UNKNOWN_BRANCH_ID };
  const moduleClass = HOST_CLASS_TO_MODULE_CLASS[STATE.classId];
  if (b.baseClass !== moduleClass) return { ok: false, error: 'BRANCH_CLASS_MISMATCH', message: PROMOTE_ERROR_KO.BRANCH_CLASS_MISMATCH };
  if ((S.level | 0) < MIN_PROMOTION_LEVEL) return { ok: false, error: 'LEVEL_NOT_MET', message: '레벨 ' + MIN_PROMOTION_LEVEL + ' 이상이어야 한다 (현재 레벨 ' + (S.level | 0) + ')' };
  const dist = npcDistanceNow();
  if (!AT_NPC || dist == null || dist > MAX_NPC_DISTANCE_M) {
    return { ok: false, error: 'NPC_REQUIRED', message: PROMOTE_ERROR_KO.NPC_REQUIRED };
  }
  let job = ensureJobState();
  if (!job) return { ok: false, error: 'JOB_STATE_FAILED', message: '전직 기록을 만들지 못했다' };
  job = clone(job);
  if (job.promotionTier !== 0) return { ok: false, error: 'ALREADY_PROMOTED_USE_CHANGE_SCROLL', message: PROMOTE_ERROR_KO.ALREADY_PROMOTED_USE_CHANGE_SCROLL };

  const revision = job.revision;
  const txId = nextId('tx');
  const receiptId = nextId('rc');
  const npcId = PROMOTION_NPC_IDS[moduleClass];
  const qid = PROMOTION_QUEST_IDS[branchId];
  const d = round3(dist);
  const questReceipt = {
    receiptId: receiptId, questId: qid, accountId: ACCOUNT_ID, characterId: job.characterId,
    baseClass: job.baseClass, branchId: branchId, fromTier: 0, toTier: 1, issuedRevision: revision, consumed: false,
  };
  const npcEvidence = {
    npcId: npcId, accountId: ACCOUNT_ID, characterId: job.characterId, baseClass: job.baseClass,
    fromBranchId: null, targetBranchId: branchId, fromTier: 0, toTier: 1, distanceM: d, observedRevision: revision,
  };
  const hostContext = {
    accountId: ACCOUNT_ID, characterId: job.characterId, expectedRevision: revision, txId: txId,
    hostRevision: revision, hostBranchId: job.branchId, hostPromotionTier: job.promotionTier, hostHistory: clone(job.history),
    questId: qid, questReceiptId: receiptId, questReceipt: questReceipt,
    npcId: npcId, distanceM: d, npcEvidence: npcEvidence,
  };
  let res = null;
  try { res = promoteCharacter(job, { branchId: branchId, hostContext: hostContext }); } catch (e) { return { ok: false, error: 'EXCEPTION', message: String(e && e.message || e) }; }
  if (!res || !res.ok) return { ok: false, error: res ? res.error : 'FAILED', detail: res ? res.detail : null, message: koError(res && res.error, '전직을 확정하지 못했다') };

  STATE.job = clone(res.state);
  STATE.stats.promotes = (STATE.stats.promotes | 0) + 1;
  STATE.stats.last = { kind: 'promote', branchId: branchId, at: Date.now() };
  persistState();
  sfx('level');
  toast('전직 완료 — 「' + BRANCH_VIEW[branchId].nameKo + '」 · 최종 전직 「' + BRANCH_VIEW[branchId].finalNameKo + '」');
  return { ok: true, branchId: branchId, tier: STATE.job.promotionTier, revision: STATE.job.revision, event: res.event, state: clone(STATE.job) };
}

export function changeBranch(targetBranchId) {
  syncClass();
  const A = a1(); const S = A && A.S;
  if (!A || !S) return { ok: false, error: 'NO_GAME', message: '게임 상태를 읽지 못했다' };
  const target = PROMOTION_BRANCHES[targetBranchId];
  if (!target) return { ok: false, error: 'UNKNOWN_BRANCH_ID', message: PROMOTE_ERROR_KO.UNKNOWN_BRANCH_ID };
  const moduleClass = HOST_CLASS_TO_MODULE_CLASS[STATE.classId];
  if (target.baseClass !== moduleClass) return { ok: false, error: 'BRANCH_CLASS_MISMATCH', message: PROMOTE_ERROR_KO.BRANCH_CLASS_MISMATCH };
  let job = STATE.job;
  if (!job) return { ok: false, error: 'NOT_YET_PROMOTED', message: PROMOTE_ERROR_KO.NOT_YET_PROMOTED };
  if (job.promotionTier < 1 || !job.branchId) return { ok: false, error: 'NOT_YET_PROMOTED', message: PROMOTE_ERROR_KO.NOT_YET_PROMOTED };
  if (job.branchId === targetBranchId) return { ok: false, error: 'SAME_BRANCH_NO_CHANGE', message: PROMOTE_ERROR_KO.SAME_BRANCH_NO_CHANGE };
  const dist = npcDistanceNow();
  if (!AT_NPC || dist == null || dist > MAX_NPC_DISTANCE_M) return { ok: false, error: 'NPC_REQUIRED', message: PROMOTE_ERROR_KO.NPC_REQUIRED };
  const uid = Object.keys(STATE.scrolls).filter(function (k) { const sc = STATE.scrolls[k]; return sc.qty === 1 && !sc.consumed; })[0] || null;
  if (!uid) return { ok: false, error: 'CHANGE_SCROLL_REQUIRED', message: PROMOTE_ERROR_KO.CHANGE_SCROLL_REQUIRED };

  job = clone(job);
  const scroll = STATE.scrolls[uid];
  const revision = job.revision;
  const txId = nextId('tx');
  const npcId = PROMOTION_NPC_IDS[moduleClass];
  const d = round3(dist);
  const prevBranch = job.branchId;
  const scrollEvidence = {
    scrollItemUid: uid, itemId: CHANGE_SCROLL_ITEM_ID, accountId: ACCOUNT_ID, characterId: job.characterId, baseClass: job.baseClass,
    fromBranchId: prevBranch, targetBranchId: targetBranchId, fromTier: job.promotionTier, toTier: 1,
    consumed: false, observedRevision: revision,
    ownedQty: 1, consumedQty: 1, remainingQty: 0,
    externalTransitions: clone(scroll.receipts || []),
    externalLedgerRevision: scroll.ledgerRevision | 0,
  };
  const npcEvidence = {
    npcId: npcId, accountId: ACCOUNT_ID, characterId: job.characterId, baseClass: job.baseClass,
    fromBranchId: prevBranch, targetBranchId: targetBranchId, fromTier: job.promotionTier, toTier: 1, distanceM: d, observedRevision: revision,
  };
  const hostContext = {
    accountId: ACCOUNT_ID, characterId: job.characterId, expectedRevision: revision, txId: txId,
    hostRevision: revision, hostBranchId: job.branchId, hostPromotionTier: job.promotionTier, hostHistory: clone(job.history),
    scrollItemUid: uid, scrollEvidence: scrollEvidence, hostScrollLedgerRevision: scroll.ledgerRevision | 0,
    npcId: npcId, distanceM: d, npcEvidence: npcEvidence,
  };
  let res = null;
  try { res = changePromotionWithScroll(job, { targetBranchId: targetBranchId, hostContext: hostContext }); } catch (e) { return { ok: false, error: 'EXCEPTION', message: String(e && e.message || e) }; }
  if (!res || !res.ok) return { ok: false, error: res ? res.error : 'FAILED', detail: res ? res.detail : null, message: koError(res && res.error, '갈래를 바꾸지 못했다') };

  STATE.job = clone(res.state);
  /* resetPolicy — 이전 갈래 스킬 초기화 · 공통 오라 유지 · 스탯 분배 초기화(전액 환급) */
  Object.keys(STATE.skills).forEach(function (sid) {
    const sk = SKILL_CATALOG[sid];
    if (sk && sk.category === 'branch' && sk.branchId !== targetBranchId) delete STATE.skills[sid];
  });
  const sc2 = STATE.scrolls[uid];
  sc2.qty = 0; sc2.consumed = true;
  try {
    const W = win.Act1Wired;
    if (W && W.stats && typeof W.stats.resetStats === 'function') { W.stats.resetStats(); if (A.recalcStats) A.recalcStats(); }
  } catch (e2) {}
  STATE.stats.changes = (STATE.stats.changes | 0) + 1;
  STATE.stats.last = { kind: 'change', from: prevBranch, to: targetBranchId, at: Date.now() };
  persistState();
  sfx('level');
  toast('전직 변경 — 「' + BRANCH_VIEW[prevBranch].nameKo + '」 → 「' + BRANCH_VIEW[targetBranchId].nameKo + '」 · 이전 갈래 스킬 초기화');
  return { ok: true, from: prevBranch, to: targetBranchId, tier: STATE.job.promotionTier, revision: STATE.job.revision, event: res.event, resetPolicy: res.resetPolicy || null };
}

/* ═══════════════════════════════════════════════════════════════════════════
   스킬책 65종 — 상점 구매 · 드랍 · 학습 (정본 규칙 모듈 호출)
   ═══════════════════════════════════════════════════════════════════════════ */
export function skillStateOf(skillId) {
  const sk = SKILL_CATALOG[skillId];
  if (!sk) return null;
  const st = STATE.skills[skillId] || { level: 0, dup: 0 };
  const lv = st.level | 0;
  const pow = lv > 0 ? (computeSkillPowerMultiplier(lv).multiplier || 1) : 1;
  const nextReq = lv < sk.maxLevel ? booksRequiredForNextLevel(lv).requiredBooks : 0;
  return {
    skillId: skillId, itemId: sk.itemId, kind: sk.kind, category: sk.category, branchId: sk.branchId, baseClass: sk.baseClass, hostBaseClass: sk.hostBaseClass,
    rarity: sk.rarity, rarityKo: RARITY_KO[sk.rarity], source: sk.source, nameKo: sk.nameKo, displayName: displayName(skillId),
    role: (DISPLAY[skillId] && DISPLAY[skillId].role) || '', element: sk.element || null,
    level: lv, dup: st.dup | 0, learned: lv > 0, maxLevel: sk.maxLevel, power: pow, nextBooks: nextReq,
  };
}
export function skillStates() {
  syncClass();
  const out = {};
  ALL_SKILL_IDS.forEach(function (id) { out[id] = skillStateOf(id); });
  return out;
}

export function canLearn(skillId) {
  syncClass();
  const sk = SKILL_CATALOG[skillId];
  if (!sk) return { ok: false, allowed: false, reason: 'unknown_skill_id' };
  const characterBranch = (STATE.job && STATE.job.branchId) || null;
  const r = canUseSkillBook({ skillId: skillId, characterClass: STATE.classId, characterBranch: characterBranch });
  return r;
}
const LEARN_REASON_KO = {
  wrong_class: '타 직업 전용 스킬책 — 습득할 수 없다 (공유 창고로 부캐 전달·판매 전용)',
  wrong_branch: '다른 갈래의 스킬책 — 전직 변경권으로 갈래를 맞춰야 배울 수 있다',
  promotion_required: '전직이 필요하다 — 먼저 1차 전직으로 갈래를 정해야 한다',
  already_max_level: '이미 최대 레벨이다',
  item_not_owned: '보유하지 않은 스킬책이다',
  invalid_character_branch: '갈래 정보가 어긋났다',
  insufficient_inventory: '스킬책이 부족하다',
  invalid_level_state: '스킬 레벨 상태가 어긋났다',
  unreachable_level_state: '스킬 레벨 상태가 어긋났다',
};
function learnReasonKo(r) {
  const code = (r && (r.reason || r.error)) || 'unknown';
  return LEARN_REASON_KO[code] || ('배울 수 없다 (' + code + ')');
}

export function buySkillBook(skillId) {
  syncClass();
  const A = a1(); const S = A && A.S;
  if (!A || !S) return { ok: false, error: 'NO_GAME', message: '게임 상태를 읽지 못했다' };
  const sk = SKILL_CATALOG[skillId];
  if (!sk) return { ok: false, error: 'UNKNOWN_SKILL_ID', message: '알 수 없는 스킬책이다' };
  if (sk.source !== 'shop') return { ok: false, error: 'NOT_SOLD_IN_SHOP', message: '드랍 전용 스킬책이다 — 상점에서는 팔지 않는다' };
  const txId = nextId('tx');
  let res = null;
  try {
    res = purchaseFromShop({
      skillId: skillId, qty: 1, currentGold: S.gold | 0, txId: txId, expectedRevision: STATE.revision,
      accountId: ACCOUNT_ID, characterId: characterIdNow(), consumedTxIds: STATE.consumedTxIds.slice(),
    });
  } catch (e) { return { ok: false, error: 'EXCEPTION', message: String(e && e.message || e) }; }
  if (!res || !res.ok) {
    const msg = res && res.error === 'INSUFFICIENT_GOLD' ? '골드가 부족하다' : ('구매하지 못했다 (' + (res && res.error) + ')');
    return { ok: false, error: res ? res.error : 'FAILED', detail: res ? res.detail : null, message: msg };
  }
  S.gold = Math.max(0, res.resultingGold);
  const uid = nextId('uid_b');
  STATE.books.push({ uid: uid, itemId: res.itemId });
  STATE.consumedTxIds.push(txId);
  STATE.revision += 1;
  STATE.stats.buys = (STATE.stats.buys | 0) + 1;
  STATE.stats.last = { kind: 'buy_book', skillId: skillId, uid: uid, price: res.totalCostGold, at: Date.now() };
  persistState();
  sfx('gold');
  toast('스킬책 구매 — 「' + displayName(skillId) + '」 · -' + res.totalCostGold + ' G (보유 ' + S.gold + ' G)');
  try { if (A.updateHud) A.updateHud(); } catch (e2) {}
  return { ok: true, uid: uid, itemId: res.itemId, skillId: skillId, price: res.totalCostGold, gold: S.gold };
}

export function buyChangeScroll() {
  syncClass();
  const A = a1(); const S = A && A.S;
  if (!A || !S) return { ok: false, error: 'NO_GAME', message: '게임 상태를 읽지 못했다' };
  const txId = nextId('tx');
  let res = null;
  try {
    res = purchaseFromShop({
      itemId: CHANGE_SCROLL_ITEM_ID, qty: 1, currentGold: S.gold | 0, txId: txId, expectedRevision: STATE.revision,
      accountId: ACCOUNT_ID, characterId: characterIdNow(), consumedTxIds: STATE.consumedTxIds.slice(),
    });
  } catch (e) { return { ok: false, error: 'EXCEPTION', message: String(e && e.message || e) }; }
  if (!res || !res.ok) {
    const msg = res && res.error === 'INSUFFICIENT_GOLD' ? '골드가 부족하다 — 전직 변경권 1,500 G' : ('구매하지 못했다 (' + (res && res.error) + ')');
    return { ok: false, error: res ? res.error : 'FAILED', detail: res ? res.detail : null, message: msg };
  }
  S.gold = Math.max(0, res.resultingGold);
  const uid = nextId('uid_s');
  STATE.scrolls[uid] = { uid: uid, qty: 1, ledgerRevision: 0, receipts: [], consumed: false };
  STATE.consumedTxIds.push(txId);
  STATE.revision += 1;
  STATE.stats.buys = (STATE.stats.buys | 0) + 1;
  STATE.stats.last = { kind: 'buy_scroll', uid: uid, price: res.totalCostGold, at: Date.now() };
  persistState();
  sfx('gold');
  toast('전직 변경권 구매 — -' + res.totalCostGold + ' G (보유 ' + S.gold + ' G) · 마을 잡화상 마를렌에게서 갈래를 바꿀 수 있다');
  try { if (A.updateHud) A.updateHud(); } catch (e2) {}
  return { ok: true, uid: uid, itemId: CHANGE_SCROLL_ITEM_ID, price: res.totalCostGold, gold: S.gold };
}

export function learnBook(uid) {
  syncClass();
  const A = a1(); const S = A && A.S;
  if (!A || !S) return { ok: false, error: 'NO_GAME', message: '게임 상태를 읽지 못했다' };
  const book = STATE.books.filter(function (b) { return b.uid === uid; })[0];
  if (!book) return { ok: false, error: 'item_not_owned', message: LEARN_REASON_KO.item_not_owned };
  const item = SKILL_ITEM_BY_ITEM_ID[book.itemId] || null;
  if (!item) {
    if (SKILL_BOOK_CHOICE_CATALOG[book.itemId]) return { ok: false, error: 'choice_book_not_supported', message: '선택권은 2막에서 개방된다' };
    return { ok: false, error: 'not_skill_book', message: '스킬책이 아니다' };
  }
  const sk = SKILL_CATALOG[item.skillId];
  if (!sk) return { ok: false, error: 'UNKNOWN_SKILL_ID', message: '알 수 없는 스킬이다' };

  const characterBranch = (STATE.job && STATE.job.branchId) || null;
  const guard = canUseSkillBook({ skillId: sk.id, characterClass: STATE.classId, characterBranch: characterBranch });
  if (!guard || !guard.ok || guard.allowed !== true) {
    return { ok: false, error: (guard && (guard.reason || guard.error)) || 'not_allowed', message: learnReasonKo(guard) };
  }
  const cur = STATE.skills[sk.id] || { level: 0, dup: 0 };
  if (cur.level >= sk.maxLevel) return { ok: false, error: 'already_max_level', message: LEARN_REASON_KO.already_max_level };

  const uids = STATE.books.filter(function (b) { return b.itemId === book.itemId; }).map(function (b) { return b.uid; });
  if (uids.length < 1 || uids.length > 100) return { ok: false, error: 'invalid_books_qty', message: LEARN_REASON_KO.insufficient_inventory };
  const txId = nextId('tx');
  let res = null;
  try {
    res = applySkillBook({
      txId: txId, accountId: ACCOUNT_ID, characterId: characterIdNow(), expectedRevision: STATE.revision,
      currentLevel: cur.level, storedDuplicates: cur.dup,
      skillId: sk.id, characterClass: STATE.classId, characterBranch: characterBranch,
      itemUids: uids, booksQty: uids.length,
      consumedItemUids: STATE.consumedItemUids.slice(), consumedTxIds: STATE.consumedTxIds.slice(),
      inventoryEvidence: {
        accountId: ACCOUNT_ID, characterId: characterIdNow(), skillId: sk.id, itemId: item.itemId,
        itemUids: uids.slice(), ownedQty: uids.length, observedRevision: STATE.revision,
      },
    });
  } catch (e) { return { ok: false, error: 'EXCEPTION', message: String(e && e.message || e) }; }
  if (!res || !res.ok) return { ok: false, error: res ? (res.reason || res.error) : 'FAILED', detail: res ? res.detail : null, message: learnReasonKo(res) };

  STATE.skills[sk.id] = { level: res.newLevel | 0, dup: res.storedDuplicates | 0 };
  const consumed = (res.consumedItemUids || []).slice();
  const consumedSet = {};
  consumed.forEach(function (u) { consumedSet[u] = 1; });
  STATE.books = STATE.books.filter(function (b) { return !consumedSet[b.uid]; });
  consumed.forEach(function (u) { STATE.consumedItemUids.push(u); });
  STATE.consumedTxIds.push(txId);
  STATE.revision += 1;
  STATE.stats.learns = (STATE.stats.learns | 0) + 1;
  STATE.stats.last = { kind: 'learn', skillId: sk.id, action: res.action, newLevel: res.newLevel, at: Date.now() };
  persistState();
  sfx('level');
  const nm = displayName(sk.id);
  if (res.action === 'learned') toast('스킬책 습득 — 「' + nm + '」 레벨 ' + res.newLevel + ' (위력 ×' + Number(res.powerMultiplier).toFixed(2) + ')');
  else if (res.action === 'upgraded') toast('스킬 강화 — 「' + nm + '」 레벨 ' + res.newLevel + ' (위력 ×' + Number(res.powerMultiplier).toFixed(2) + ')');
  else toast('중복 스킬책 — 「' + nm + '」 다음 강화 재료로 보관 (' + res.storedDuplicates + '권)');
  if (res.booksReturned > 0) toast('만렙 초과분 ' + res.booksReturned + '권은 소비하지 않고 돌려주었다');
  return { ok: true, action: res.action, skillId: sk.id, newLevel: res.newLevel, maxLevel: res.maxLevel, powerMultiplier: res.powerMultiplier, booksConsumed: res.booksConsumed, booksReturned: res.booksReturned, consumedItemUids: consumed, returnedItemUids: res.returnedItemUids || [] };
}

/* ── 드랍 (상점/드랍 분리 원장 · rollDropBook) ── */
let dropRng = 0;
function nextSeed() {
  dropRng = (dropRng + 1) | 0;
  const t = (Date.now() & 0xffffffff) >>> 0;
  let h = (t ^ Math.imul((STATE.seq | 0) + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(dropRng + 1, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12;
  return h >>> 0;
}
export function rollDrop(source, extra) {
  syncClass();
  const A = a1(); const S = A && A.S;
  if (!A || !S) return { ok: false, error: 'NO_GAME' };
  const txId = nextId('tx');
  const input = {
    source: source, seed: nextSeed(), txId: txId, expectedRevision: STATE.revision,
    accountId: ACCOUNT_ID, characterId: characterIdNow(), consumedTxIds: STATE.consumedTxIds.slice(),
  };
  if (extra && typeof extra === 'object') {
    ['rarity', 'category', 'baseClass', 'branchId', 'auraElement'].forEach(function (k) {
      if (typeof extra[k] === 'string') input[k] = extra[k];
    });
  }
  let res = null;
  try { res = rollDropBook(input); } catch (e) { return { ok: false, error: 'EXCEPTION' }; }
  if (!res || !res.ok || !res.dropped) return { ok: false, error: res ? res.error : 'NO_DROP' };
  const uid = nextId('uid_b');
  STATE.books.push({ uid: uid, itemId: res.itemId });
  STATE.consumedTxIds.push(txId);
  STATE.revision += 1;
  STATE.stats.drops = (STATE.stats.drops | 0) + 1;
  STATE.stats.last = { kind: 'drop', source: source, skillId: res.skillId, itemId: res.itemId, rarity: res.rarity, uid: uid, at: Date.now() };
  persistState();
  return { ok: true, uid: uid, itemId: res.itemId, skillId: res.skillId, rarity: res.rarity, nameKo: displayName(res.skillId), source: source };
}

/* 보스(정찰대장) 기존 보상 S.skillBooks · 필드/던전 킬 → 정본 드랍 풀로 변환 */
function tickDrops() {
  const A = a1(); const S = A && A.S;
  if (!A || !S) return;
  const legacy = Array.isArray(S.skillBooks) ? S.skillBooks : [];
  if (legacy.length > STATE.legacySynced) {
    const fresh = legacy.slice(STATE.legacySynced);
    STATE.legacySynced = legacy.length;
    for (let i = 0; i < fresh.length; i++) {
      const e = fresh[i] || {};
      let r = null;
      if (e.kind === 'aura') r = rollDrop('boss', { category: 'shared_aura' });
      else r = rollDrop('boss', { category: 'branch', baseClass: STATE.classId, rarity: 'rare' });
      if (r && r.ok) toast('보스 드랍 스킬책 — 「' + r.nameKo + '」 (' + RARITY_KO[r.rarity] + ') · 보유 스킬책에서 배울 수 있다');
    }
  }
  const kills = S.kills | 0;
  if (kills > STATE.killsSynced) {
    const delta = Math.min(kills - STATE.killsSynced, 20);
    STATE.killsSynced = kills;
    const mode = A.mode;
    for (let i = 0; i < delta; i++) {
      let r = null;
      if (mode === 'east' || mode === 'road') {
        if (Math.random() * 10000 < DROP_CHANCE_PER_10000.field) r = rollDrop('field', { rarity: 'rare' });
      } else if (mode === 'dungeon') {
        const roll = Math.random() * 10000;
        if (roll < DROP_CHANCE_PER_10000.dungeonEpic) r = rollDrop('dungeon', { rarity: 'epic' });
        else if (roll < DROP_CHANCE_PER_10000.dungeonEpic + DROP_CHANCE_PER_10000.dungeonRare) r = rollDrop('dungeon', { rarity: 'rare' });
      }
      if (r && r.ok) toast('스킬책 드랍 — 「' + r.nameKo + '」 (' + RARITY_KO[r.rarity] + ')');
    }
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   #73 스킬 선택창 연동 — A1.skillWindowData 를 감싼다 (act1_combat.js 무수정)
   ═══════════════════════════════════════════════════════════════════════════ */
export function branchNameKo(branchId) { return (BRANCH_VIEW[branchId] && BRANCH_VIEW[branchId].nameKo) || branchId; }
function lockInfo(skill) {
  syncClass();
  const hostClass = STATE.classId;
  const moduleClass = HOST_CLASS_TO_MODULE_CLASS[hostClass];
  const tier = (STATE.job && STATE.job.promotionTier) || 0;
  const curBranch = (STATE.job && STATE.job.branchId) || null;
  const st = STATE.skills[skill.id] || { level: 0, dup: 0 };
  const learned = (st.level | 0) > 0;
  if (learned) return { locked: false, lockReason: null, lockTag: null };
  if (skill.category === 'shared_aura') return { locked: true, lockTag: '미습득', lockReason: '미습득 — 드랍 스킬책 (전 직업 공용 보조 오라)' };
  if (skill.baseClass !== moduleClass) return { locked: true, lockTag: '타 직업', lockReason: '타 직업 전용 — 습득 불가 (공유 창고로 부캐 전달·판매만)' };
  if (skill.branchId !== curBranch) {
    if (tier === 0) return { locked: true, lockTag: '전직 필요', lockReason: '1차 전직 필요 — 「' + branchNameKo(skill.branchId) + '」 갈래를 골라야 개방' };
    return { locked: true, lockTag: '다른 갈래', lockReason: '다른 갈래 — 「' + branchNameKo(skill.branchId) + '」 (전직 변경권으로 갈래 변경)' };
  }
  if (skill.source === 'shop') return { locked: true, lockTag: '미습득', lockReason: '미습득 — 상점 스킬책 (' + SKILL_BOOK_SHOP_PRICES[skill.rarity] + ' G · 잡화상 마를렌)' };
  return { locked: true, lockTag: '미습득', lockReason: '미습득 — 드랍 스킬책 (' + RARITY_KO[skill.rarity] + ' · 필드·던전·보스)' };
}
function swCard(skill, extra) {
  const st = skillStateOf(skill.id);
  const li = lockInfo(skill);
  const weapon = (DISPLAY[skill.id] && DISPLAY[skill.id].weaponLabel) || '';
  const sourceKo = skill.source === 'shop' ? ('상점 ' + SKILL_BOOK_SHOP_PRICES[skill.rarity] + ' G') : ('드랍 전용 · ' + RARITY_KO[skill.rarity]);
  const branch = skill.category === 'shared_aura' ? '공통 보조 오라' : branchNameKo(skill.branchId);
  const d = DISPLAY[skill.id] || {};
  const bullets = [];
  if (d.role) bullets.push(d.role);
  if (d.effect) bullets.push(d.effect);
  bullets.push('등급 ' + RARITY_KO[skill.rarity] + ' · 획득처 ' + sourceKo);
  bullets.push(skill.category === 'shared_aura' ? '전 직업 공용 — 몸·발밑 전용 오라' : ('직업 ' + CLASS_KO[skill.hostClassId] + (weapon ? ' · ' + weapon : '')));
  if (st.learned) bullets.push('스킬책 레벨 ' + st.level + '/' + st.maxLevel + ' · 위력 ×' + st.power.toFixed(2));
  else bullets.push('스킬책 ' + skill.nameKo + ' · 최대 레벨 ' + st.maxLevel + (st.dup > 0 ? (' · 중복 ' + st.dup + '권') : ''));
  const card = {
    id: 'job:' + skill.id, name: st.displayName, desc: d.role || d.effect || '',
    icon: skillIconUrl(skill), mp: null, cd: null, bullets: bullets,
    locked: li.locked, lockReason: li.lockReason, lockTag: li.lockTag, assignable: false, fixed: false, preview: false,
    kind: 'jobskill', typeKo: skill.category === 'shared_aura' ? '보조 오라' : '전직 스킬',
    tierKo: st.learned ? ('레벨 ' + st.level + ' 습득') : '미습득',
    cardTag: st.learned ? ('레벨 ' + st.level + ' 습득') : null,
    rarity: skill.rarity, rarityKo: RARITY_KO[skill.rarity], source: sourceKo, branch: branch,
    branchTag: branch,
    readonlyNote: st.learned ? ('스킬책 습득 레벨 ' + st.level + ' · 위력 ×' + st.power.toFixed(2) + ' — 1막 열람 전용, 장착은 2막에서') : (li.lockReason || '미습득'),
    learned: st.learned, skillLevel: st.level, isTa: (skill.category !== 'shared_aura' && skill.baseClass !== HOST_CLASS_TO_MODULE_CLASS[STATE.classId]),
  };
  if (extra) Object.assign(card, extra);
  return card;
}

function enrichSkillWindow(d) {
  if (!d || !d.classId) return d;
  syncClass();
  if (STATE.classId !== d.classId) return d;      /* 다른 직업 하네스 데이터면 그대로 */
  const moduleClass = HOST_CLASS_TO_MODULE_CLASS[STATE.classId];
  const keep = (d.classSkills || []).filter(function (s) { return !(s && typeof s.id === 'string' && s.id.indexOf('cat:') === 0); });
  const branches = Object.keys(PROMOTION_BRANCHES).map(function (k) { return PROMOTION_BRANCHES[k]; }).filter(function (b) { return b.baseClass === moduleClass; });
  const classCards = [];
  branches.forEach(function (b) {
    ALL_SKILL_IDS.forEach(function (id) {
      const s = SKILL_CATALOG[id];
      if (s.category === 'branch' && s.branchId === b.id) classCards.push(swCard(s));
    });
  });
  const auraCards = [];
  ALL_SKILL_IDS.forEach(function (id) { const s = SKILL_CATALOG[id]; if (s.category === 'shared_aura') auraCards.push(swCard(s)); });
  const allCards = [];
  ALL_SKILL_IDS.forEach(function (id) {
    const s = SKILL_CATALOG[id];
    const c = swCard(s);
    const clsKo = s.category === 'shared_aura' ? '공통' : CLASS_KO[s.hostClassId];
    c.branchTag = clsKo + ' · ' + c.branch;
    if (c.isTa) { c.locked = true; c.lockTag = '타 직업'; c.lockReason = '타 직업 전용 — 습득 불가 (공유 창고로 부캐 전달·판매만)'; c.readonlyNote = c.lockReason; c.typeKo = '타 직업'; }
    allCards.push(c);
  });
  d.classSkills = keep.concat(classCards);
  d.auras = auraCards;
  d.branchCatalog = allCards;
  d.tabs = [
    { key: 'class', label: d.className || CLASS_KO[STATE.classId] },
    { key: 'aura', label: '공통 오라' },
    { key: 'branches', label: '열 갈래 65종' },
  ];
  d.note = '스킬 65종 — 열 갈래 × 6종 + 공통 보조 오라 5종 · 상점은 일반·고급 스킬책, 드랍은 희귀~전설 스킬책과 오라 책. 타 직업 스킬책은 배울 수 없다.';
  return d;
}

function installSkillWindowBridge() {
  const A = a1();
  if (!A || typeof A.skillWindowData !== 'function' || A.__jobChangeSkillHook) return false;
  A.__jobChangeSkillHook = true;
  const orig = A.skillWindowData;
  A.skillWindowData = function () {
    const d = orig.apply(this, arguments);
    try { return enrichSkillWindow(d); } catch (e) { return d; }
  };
  return true;
}

/* ═══════════════════════════════════════════════════════════════════════════
   UI — 전직 · 열 갈래 창 (#a1JobWin)
   ═══════════════════════════════════════════════════════════════════════════ */
const UI = { open: false, tab: 'job', selBranch: null, shopFolder: null, shopPick: null, lastAction: null, opens: 0, msg: '' };
/* #85 — 스킬책 상점 v2: 갈래별 색상 폴더 탭(내 직업 갈래만 + 변경권 퍼플) · 4열 격자 카드 · 하단 단일 구매 바 */
const BRANCH_FOLDER_THEME = Object.freeze({
  shield_knight: 'gold', berserker: 'crimson', lancer: 'steel',
  ranger: 'forest', marksman: 'teal', sage: 'indigo', archmage: 'ember',
  assassin: 'night', blood_claw: 'blood', blademaster: 'jade',
});
function $(id) { return doc ? doc.getElementById(id) : null; }

function ensureJobDom() {
  if (!doc || $('a1JobWin')) return;
  const div = doc.createElement('div');
  div.id = 'a1JobWin'; div.className = 'a1-hidden';
  div.setAttribute('role', 'dialog'); div.setAttribute('aria-modal', 'true'); div.setAttribute('aria-label', '전직 — 열 갈래');
  div.innerHTML =
    '<div class="jc-frame"><div class="jc-sheet">' +
      '<header class="jc-head">' +
        '<div class="jc-brand"><em>다크 솔트</em><b>전직 · 열 갈래</b></div>' +
        '<div class="jc-cur" id="a1JcCur"></div>' +
        '<button type="button" class="jc-x" id="a1JcClose" aria-label="전직 창 닫기">✕</button>' +
      '</header>' +
      '<nav class="jc-tabs" id="a1JcTabs" role="tablist"></nav>' +
      '<div class="jc-body" id="a1JcBody"></div>' +
      '<div class="jc-confirm" id="a1JcConfirm"></div>' +
      '<div class="jc-note" id="a1JcNote"></div>' +
    '</div></div>';
  doc.body.appendChild(div);
  div.addEventListener('click', function (ev) {
    const t = ev.target;
    if (t === div) { closeJob(); return; }
    const tabBtn = t.closest ? t.closest('[data-jc-tab]') : null;
    if (tabBtn) { UI.tab = tabBtn.getAttribute('data-jc-tab'); renderJob(); return; }
    const folderBtn = t.closest ? t.closest('[data-jc-folder]') : null;
    if (folderBtn) { UI.shopFolder = folderBtn.getAttribute('data-jc-folder'); UI.shopPick = null; UI.tab = 'shop'; renderJob(); return; }
    const pickBtn = t.closest ? t.closest('[data-jc-pick]') : null;
    if (pickBtn) { UI.shopPick = pickBtn.getAttribute('data-jc-pick'); renderJob(); return; }
    const card = t.closest ? t.closest('[data-jc-branch]') : null;
    if (card) { UI.selBranch = card.getAttribute('data-jc-branch'); renderJob(); return; }
    const actBtn = t.closest ? t.closest('[data-jc-act]') : null;
    if (actBtn) { handleAction(actBtn.getAttribute('data-jc-act'), actBtn.getAttribute('data-jc-arg') || ''); return; }
  });
  const x = $('a1JcClose'); if (x) x.addEventListener('click', function () { closeJob(); });
  doc.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && UI.open) { closeJob(); } });
}

function refreshHeader() {
  const cur = $('a1JcCur'); if (!cur) return;
  const A = a1(); const S = A && A.S;
  const tier = (STATE.job && STATE.job.promotionTier) || 0;
  const bid = (STATE.job && STATE.job.branchId) || null;
  const branchTxt = bid ? ('갈래 <b>' + esc(branchNameKo(bid)) + '</b>' + (tier >= 2 ? ' · 최종 전직 완료' : ' · 1차 전직')) : '갈래 <b>미전직</b>';
  cur.innerHTML = '<span>현재 — <b>' + esc(CLASS_KO[STATE.classId]) + '</b> · 레벨 ' + (S ? (S.level | 0) : 1) + ' · ' + branchTxt + '</span>' +
    '<span>골드 <b>' + (S ? (S.gold | 0) : 0) + ' G</b></span><span>전직 변경권 <b>' + countScrolls() + '장</b></span>';
}

function myBranches() {
  const moduleClass = HOST_CLASS_TO_MODULE_CLASS[STATE.classId];
  return Object.keys(PROMOTION_BRANCHES).map(function (k) { return PROMOTION_BRANCHES[k]; }).filter(function (b) { return b.baseClass === moduleClass; });
}
function shopBooksOfBranch(branchId) {
  const out = [];
  ALL_SKILL_IDS.forEach(function (id) {
    const s = SKILL_CATALOG[id];
    if (s.category === 'branch' && s.branchId === branchId && s.source === 'shop' && Object.prototype.hasOwnProperty.call(SKILL_BOOK_SHOP_PRICES, s.rarity)) out.push(s);
  });
  return out;
}
function scrollPriceNow() { return SHOP_CATALOG.promotion_change_scroll.priceGold | 0; }
function shopItemCountNow() {
  let n = 1;   /* 전직 변경권 폴더 */
  myBranches().forEach(function (b) { n += shopBooksOfBranch(b.id).length; });
  return n;
}
function tabDefs() {
  const bookCount = STATE.books.length;
  return [
    { key: 'job', label: '전직 갈래', n: String(myBranches().length) },
    { key: 'shop', label: '스킬책 상점', n: String(shopItemCountNow()) },
    { key: 'books', label: '보유 스킬책', n: String(bookCount) },
  ];
}
function renderTabs() {
  const tabs = $('a1JcTabs'); if (!tabs) return;
  tabs.innerHTML = tabDefs().map(function (t) {
    return '<button type="button" role="tab" class="jc-tab' + (UI.tab === t.key ? ' on' : '') + '" data-jc-tab="' + t.key + '" aria-selected="' + (UI.tab === t.key ? 'true' : 'false') + '">' + esc(t.label) + '<span class="n">' + esc(t.n) + '</span></button>';
  }).join('');
}

function branchSkillChips(branchId) {
  const curBranch = (STATE.job && STATE.job.branchId) || null;
  return ALL_SKILL_IDS.map(function (id) { return SKILL_CATALOG[id]; }).filter(function (s) { return s.category === 'branch' && s.branchId === branchId; }).map(function (s) {
    const st = STATE.skills[s.id];
    const own = curBranch === branchId;
    const cls = 'jc-sk r-' + s.rarity + (st && st.level > 0 ? ' is-learned' : '');
    return '<span class="' + cls + '" title="' + esc(displayName(s.id) + ' · ' + RARITY_KO[s.rarity]) + '"><i></i>' + esc(displayName(s.id)) +
      ((st && st.level > 0) ? '<em>레벨 ' + st.level + '</em>' : '') + '</span>';
  }).join('');
}

/* 전직 갈래 탭 v2 — 내 직업 계열 카드 2~3장만 크게. 카드 위엔 이름 + 한 단어 역할만. */
function renderJobTab() {
  const curModule = HOST_CLASS_TO_MODULE_CLASS[STATE.classId];
  const curBranch = (STATE.job && STATE.job.branchId) || null;
  const tier = (STATE.job && STATE.job.promotionTier) || 0;
  const branches = myBranches();
  if (!UI.selBranch || !PROMOTION_BRANCHES[UI.selBranch] || PROMOTION_BRANCHES[UI.selBranch].baseClass !== curModule) {
    UI.selBranch = curBranch || (branches[0] && branches[0].id) || null;
  }
  let html = '<div class="jc-v2" data-jc-class="' + esc(STATE.classId) + '">';
  html += '<div class="jc-v2-title">' +
    '<span class="orn left" aria-hidden="true"></span>' +
    '<h2 class="jc-v2-h">' + esc(CLASS_KO[STATE.classId]) + ' 전직</h2>' +
    '<span class="orn right" aria-hidden="true"></span>' +
    '<div class="jc-v2-sub">' + (tier === 0 ? '내 직업 계열 ' + branches.length + '갈래 — 마음에 드는 갈래를 고르십시오' : '전직 변경권으로 같은 직업의 다른 갈래로 — 이전 갈래 스킬은 초기화') + '</div>' +
  '</div>';
  html += '<div class="jc-v2-cards" role="radiogroup" aria-label="' + esc(CLASS_KO[STATE.classId]) + ' 전직 갈래 ' + branches.length + '종">';
  for (let bi = 0; bi < branches.length; bi++) {
    const b = branches[bi];
    const v = BRANCH_VIEW[b.id];
    const P = BRANCH_PRESENT[b.id] || { role: '', trait: '', skills: [] };
    const isCur = curBranch === b.id && tier >= 1;
    const isSel = UI.selBranch === b.id;
    const skillTxt = P.skills.map(function (sid) { return displayName(sid); }).join(' · ');
    html += '<button type="button" class="jc-v2-card' + (isSel ? ' sel' : '') + (isCur ? ' cur' : '') + '" role="radio" aria-checked="' + (isSel ? 'true' : 'false') + '" data-jc-branch="' + esc(b.id) + '" data-jc-role="' + esc(P.role) + '" aria-label="' + esc(v.nameKo + ' — ' + P.role + '. ' + P.trait + '. 대표 스킬 ' + skillTxt + '. 최종 전직 ' + v.finalNameKo + (isCur ? ' · 현재 갈래' : '')) + '">' +
      '<span class="jc-v2-art"><img src="' + esc(promotionArtUrl(b.id)) + '" alt="" aria-hidden="true" draggable="false"></span>' +
      '<span class="jc-v2-sheen" aria-hidden="true"></span>' +
      (isCur ? '<span class="jc-v2-cur">현재 갈래</span>' : '') +
      '<span class="jc-v2-plate"><b class="jc-v2-name">' + esc(v.nameKo) + '</b><em class="jc-v2-role">' + esc(P.role) + '</em></span>' +
    '</button>';
  }
  html += '</div></div>';
  return html;
}

export function weaponLineKo(line) {
  const map = {
    one_hand_sword_shield: '한손검·도끼 + 방패', greatsword_axe: '양손 대검·도끼', spear: '창', shortbow_quiver: '단궁 + 화살통',
    longbow_crossbow: '장궁 · 석궁', wand_grimoire: '완드 + 마법서', staff_orb: '지팡이 · 마법 대보주',
    twin_dagger: '단검 + 단검 (쌍검)', battle_claw: '전투 손톱 (쌍클로)', twinblade: '양날 검 (트윈블레이드)',
  };
  return map[line] || line;
}

function renderConfirm() {
  const box = $('a1JcConfirm'); if (!box) return;
  const req = requirement();
  const curModule = HOST_CLASS_TO_MODULE_CLASS[STATE.classId];
  const curBranch = (STATE.job && STATE.job.branchId) || null;
  const tier = req.tier;
  const sel = UI.selBranch;
  const selB = sel ? PROMOTION_BRANCHES[sel] : null;
  const selMine = !!(selB && selB.baseClass === curModule);
  const selV = sel ? BRANCH_VIEW[sel] : null;
  let info = '';
  let btn = '';
  if (UI.tab === 'job') {
    if (!selV) { info = '<b>갈래를 고르십시오.</b>'; }
    else if (!selMine) { info = '<b>' + esc(selV.nameKo) + '</b> — 타 직업의 갈래다.<span class="req no">' + esc(CLASS_KO[selV.hostClassId]) + ' 직업만 전직할 수 있다.</span>'; btn = '<button type="button" class="jc-btn" disabled>전직하기</button>'; }
    else {
      const P = BRANCH_PRESENT[sel] || { role: '', trait: '', skills: [] };
      const skillTxt = P.skills.map(function (sid) { return displayName(sid); }).join(' · ');
      const desc = '<div class="jc-v2-desc" id="a1JcDesc" data-jc-desc="' + esc(sel) + '">' +
        '<span class="jc-v2-d-wpn">' + esc(selV.weaponLabel || weaponLineKo(selV.weaponLine)) + '</span>' +
        '<span class="jc-v2-d-sep" aria-hidden="true">◆</span>' +
        '<span class="jc-v2-d-trait">' + esc(P.trait) + '</span>' +
        '<span class="jc-v2-d-sep" aria-hidden="true">◆</span>' +
        '<span class="jc-v2-d-sk">대표 스킬 <b>' + esc(skillTxt) + '</b></span>' +
        '<span class="jc-v2-d-sep" aria-hidden="true">◆</span>' +
        '<span class="jc-v2-d-final">최종 전직 <b>' + esc(selV.finalNameKo) + '</b></span>' +
      '</div>';
      if (tier === 0) {
        const reqs = [];
        reqs.push('<span class="' + (req.levelOk ? 'req ok' : 'req no') + '">· 레벨 ' + req.level + ' / ' + MIN_PROMOTION_LEVEL + (req.levelOk ? ' 충족' : ' — 아직 부족') + '</span>');
        reqs.push('<span class="' + ((req.atNpc && req.nearNpc) ? 'req ok' : 'req no') + '">· ' + esc(HOST_NPC.name) + '의 전직 상담' + ((req.atNpc && req.nearNpc) ? ' 접수됨' : ' — 마을 광장 동쪽 상점에서 [전직 상담]') + '</span>');
        const can = req.canPromote;
        info = desc + '<div class="jc-v2-reqs">' + reqs.join('') + '</div>';
        btn = '<button type="button" class="jc-btn jc-v2-go" data-jc-act="promote" data-jc-arg="' + esc(sel) + '"' + (can ? '' : ' disabled') + '>전직하기</button>';
      } else {
        const isCur = curBranch === sel;
        const reqs = [];
        reqs.push('<span class="' + (req.scrolls > 0 ? 'req ok' : 'req no') + '">· 전직 변경권 ' + req.scrolls + '장' + (req.scrolls > 0 ? '' : ' — 스킬책 상점 1,500 G') + '</span>');
        reqs.push('<span class="' + ((req.atNpc && req.nearNpc) ? 'req ok' : 'req no') + '">· ' + esc(HOST_NPC.name) + '의 전직 상담' + ((req.atNpc && req.nearNpc) ? ' 접수됨' : ' 필요') + '</span>');
        info = desc + (isCur ? '<div class="jc-v2-reqs"><span class="req">지금 갈래다 — 바꾸려면 다른 갈래를 고르십시오. (이전 갈래 스킬 초기화 · 공통 오라 유지)</span></div>'
          : ('<div class="jc-v2-reqs">' + reqs.join('') + '<span class="req">변경 시 이전 갈래 스킬은 초기화되고 전직 변경권 1장을 쓴다.</span></div>'));
        btn = '<button type="button" class="jc-btn jc-v2-go" data-jc-act="change" data-jc-arg="' + esc(sel) + '"' + ((!isCur && req.canChange) ? '' : ' disabled') + '>' + (isCur ? '현재 갈래' : '갈래 변경하기') + '</button>';
      }
    }
  } else if (UI.tab === 'shop') {
    /* #85 — 하단 단일 구매 바: 선택 책 아이콘 · 한글 이름 · 한 줄 효과 · 상태 배지 · 가격 · [구매하기] */
    box.classList.add('is-buybar');
    box.innerHTML = shopBuyBarHtml(ensureShopPick());
    return;
  } else {
    info = '<b>보유 스킬책 ' + STATE.books.length + '권</b><span class="req">스킬책은 1권 = 1장이다. 중복 스킬책은 스킬 강화 재료로 쓴다. 타 직업 스킬책은 배울 수 없다 — 공유 창고로 부캐에게 넘기거나 상점에 팔 수 있다.</span>';
  }
  box.classList.remove('is-buybar');
  box.innerHTML = '<div class="selinfo">' + info + '</div>' + btn;
}

/* ═══ #85 스킬책 상점 v2 — 갈래별 색상 폴더 탭 + 4열 격자 카드 + 하단 단일 구매 바 ═══ */
function tileH() { return win.Act1ItemTile || null; }
function shopTileClass(rarity, extra) {
  const H = tileH();
  if (H && typeof H.tileClass === 'function') return H.tileClass(rarity, extra);
  return 'a1-itile r-' + (rarity || 'common') + (extra ? ' ' + extra : '');
}
function shopRarityKo(r) { return RARITY_KO[r] || r; }
function folderDefs() {
  const out = myBranches().map(function (b) {
    return { key: 'b:' + b.id, branchId: b.id, label: branchNameKo(b.id), theme: BRANCH_FOLDER_THEME[b.id] || 'gold', kind: 'branch' };
  });
  out.push({ key: 'scroll', branchId: null, label: '변경권', theme: 'purple', kind: 'scroll' });
  return out;
}
/* 폴더별 진열 카드 — 상점 판매 정본만: 갈래별 일반·고급 스킬책(3종) + 전직 변경권(1종) */
function shopFolderCards(folderKey) {
  if (folderKey === 'scroll') {
    const price = scrollPriceNow();
    const n = countScrolls();
    return [{
      key: 'scroll', act: 'buy-scroll', arg: '', rarity: 'rare', name: '전직 변경권',
      effect: '같은 직업의 다른 갈래로 변경 · 이전 갈래 스킬 초기화 · 공통 오라 유지',
      price: price, icon: iconPath(SCROLL_ICON), learned: n > 0, owned: n > 0,
      stateText: n > 0 ? ('보유 ' + n + '장') : '미보유', maxLevel: 1, level: n,
    }];
  }
  const bid = folderKey.indexOf('b:') === 0 ? folderKey.slice(2) : folderKey;
  return shopBooksOfBranch(bid).map(function (s) {
    const st = skillStateOf(s.id);
    const price = SKILL_BOOK_SHOP_PRICES[s.rarity] | 0;
    return {
      key: s.id, act: 'buy-book', arg: s.id, rarity: s.rarity, name: displayName(s.id),
      effect: branchNameKo(s.branchId) + (st.role ? ' · ' + st.role : ''),
      price: price, icon: bookIconUrl(s.itemId),
      learned: !!st.learned, owned: !!st.learned,
      stateText: st.learned ? ('보유 중 · 레벨 ' + st.level) : '미습득', maxLevel: st.maxLevel, level: st.level,
    };
  });
}
function ensureShopPick() {
  const folders = folderDefs();
  if (!UI.shopFolder || !folders.some(function (f) { return f.key === UI.shopFolder; })) UI.shopFolder = folders[0].key;
  const cards = shopFolderCards(UI.shopFolder);
  if (!UI.shopPick || !cards.some(function (c) { return c.key === UI.shopPick; })) UI.shopPick = cards.length ? cards[0].key : null;
  const A = a1(); const S = A && A.S;
  return {
    folders: folders, cards: cards,
    folder: folders.filter(function (f) { return f.key === UI.shopFolder; })[0] || folders[0],
    card: cards.filter(function (c) { return c.key === UI.shopPick; })[0] || cards[0] || null,
    gold: S ? (S.gold | 0) : 0,
  };
}
function shopBuyBarHtml(f) {
  const c = f.card;
  if (!c) return '<div class="jc-buybar is-empty"><span class="jc-buyname">이 갈래에는 상점 스킬책이 없다</span></div>';
  const can = f.gold >= c.price;
  return '<div class="jc-buybar" data-jc-buy-for="' + esc(c.key) + '">' +
    '<span class="jc-buyicon ' + shopTileClass(c.rarity) + '"><img src="' + esc(c.icon) + '" alt="" aria-hidden="true" draggable="false"></span>' +
    '<span class="jc-buymeta">' +
      '<span class="jc-buyname">' + esc(c.name) + '<em class="jc-buystate ' + (c.learned ? 'is-owned' : 'is-new') + '">' + esc(c.stateText) + '</em></span>' +
      '<span class="jc-buyeff">' + esc(c.effect) + '</span>' +
    '</span>' +
    '<span class="jc-buyprice' + (can ? '' : ' is-poor') + '"><i class="jc-coin" aria-hidden="true"></i>' + c.price + ' G</span>' +
    '<button type="button" class="jc-btn jc-buygo" data-jc-act="' + esc(c.act) + '" data-jc-arg="' + esc(c.arg) + '"' + (can ? '' : ' disabled') + ' aria-label="' + esc(c.name + ' 구매하기 · ' + c.price + ' 골드') + '">구매하기</button>' +
  '</div>';
}
function renderShopTab() {
  syncClass();
  const f = ensureShopPick();
  let html = '<section class="jc-shopv2" data-jc-shop-v2="1" data-jc-folder-on="' + esc(UI.shopFolder) + '">';
  html += '<nav class="jc-folders" role="tablist" aria-label="스킬책 갈래 폴더 — ' + esc(CLASS_KO[STATE.classId]) + '">';
  f.folders.forEach(function (fd) {
    const on = fd.key === UI.shopFolder;
    const cnt = fd.kind === 'scroll' ? 1 : shopBooksOfBranch(fd.branchId).length;
    html += '<button type="button" role="tab" class="jc-folder fc-' + esc(fd.theme) + (on ? ' on' : '') + '" data-jc-folder="' + esc(fd.key) + '" aria-selected="' + (on ? 'true' : 'false') + '">' +
      '<span>' + esc(fd.label) + '</span><i class="n">' + cnt + '</i></button>';
  });
  html += '</nav>';
  html += '<div class="jc-shelf" role="listbox" aria-label="' + esc(f.folder.label) + ' 스킬책 ' + f.cards.length + '종">';
  f.cards.forEach(function (c) {
    const on = c.key === UI.shopPick;
    const poor = f.gold < c.price;
    html += '<button type="button" role="option" aria-selected="' + (on ? 'true' : 'false') + '" class="jc-book ' + shopTileClass(c.rarity, on ? 'sel' : '') + (poor ? ' is-poor' : '') + '" data-jc-pick="' + esc(c.key) + '" data-jc-shop="' + esc(c.arg) + '" aria-label="' + esc(c.name + ' — ' + shopRarityKo(c.rarity) + ' · ' + c.price + ' 골드 · ' + c.stateText) + '">' +
      '<span class="jc-book-art"><img src="' + esc(c.icon) + '" alt="" aria-hidden="true" draggable="false"></span>' +
      '<b class="jc-book-name">' + esc(c.name) + '</b>' +
      '<span class="jc-book-rar">' + esc(shopRarityKo(c.rarity)) + '</span>' +
      '<span class="jc-book-price"><i class="jc-coin" aria-hidden="true"></i>' + c.price + ' G</span>' +
      '<span class="jc-book-state' + (c.learned ? ' is-owned' : '') + '">' + esc(c.stateText) + '</span>' +
    '</button>';
  });
  html += '</div></section>';
  return html;
}

function renderBooksTab() {
  syncClass();
  const curBranch = (STATE.job && STATE.job.branchId) || null;
  let html = '';
  const books = STATE.books.slice();
  if (!books.length) {
    html = '<div class="jc-books-empty">보유한 스킬책이 없다.<br>「스킬책 상점」에서 기본 스킬책을 사거나, 필드·던전·보스 드랍으로 얻을 수 있다.</div>';
  } else {
    html = '<section class="jc-sec"><div class="jc-sechead"><b>보유 스킬책</b><span>1권 = 1장 · 같은 스킬책 중복은 강화 재료</span></div><div class="jc-rows">';
    books.forEach(function (b) {
      const item = SKILL_ITEM_BY_ITEM_ID[b.itemId] || null;
      if (!item) {
        html += '<div class="jc-row"><span class="pic"><img src="' + esc(bookIconUrl(b.itemId)) + '" alt="" aria-hidden="true"></span><span class="tx"><b>' + esc(b.itemId) + '</b><small>기타 · 사용처 없음</small></span><span class="state">—</span></div>';
        return;
      }
      const sk = SKILL_CATALOG[item.skillId];
      const st = skillStateOf(sk.id);
      const guard = canUseSkillBook({ skillId: sk.id, characterClass: STATE.classId, characterBranch: curBranch });
      const allowed = !!(guard && guard.ok && guard.allowed);
      const canUse = allowed && st.level < sk.maxLevel;
      let badge = '<span class="jc-badge no">습득 불가</span>';
      let sub = learnReasonKo(guard);
      if (allowed) {
        if (st.level >= sk.maxLevel) { badge = '<span class="jc-badge mid">최대 레벨</span>'; sub = '이미 최대 레벨 (레벨 ' + st.level + ')'; }
        else { badge = '<span class="jc-badge ok">습득 가능</span>'; sub = (st.learned ? ('레벨 ' + st.level + ' → 다음 강화까지 ' + st.nextBooks + '권 · 현재 ' + st.dup + '권') : ('미습득 · 첫 습득에 1권')); }
      } else if (st.level > 0) {
        /* 이미 습득해 둔 스킬의 같은 책 (다른 갈래로 바뀐 뒤 등) */
        sub = '이미 습득: 레벨 ' + st.level + ' — ' + learnReasonKo(guard);
      }
      const branch = sk.category === 'shared_aura' ? '공통 보조 오라' : (CLASS_KO[sk.hostClassId] + ' · ' + branchNameKo(sk.branchId));
      html += '<div class="jc-row r-' + sk.rarity + '" data-jc-book="' + esc(b.uid) + '">' +
        '<span class="pic"><img src="' + esc(bookIconUrl(sk.itemId)) + '" alt="" aria-hidden="true" draggable="false"></span>' +
        '<span class="tx"><b>' + esc(displayName(sk.id)) + ' — 스킬책</b><small><span class="r">' + RARITY_KO[sk.rarity] + '</span> · ' + esc(branch) + ' · ' + esc(sub) + '</small></span>' +
        badge +
        '<button type="button" class="jc-btn sm" data-jc-act="learn" data-jc-arg="' + esc(b.uid) + '"' + (canUse ? '' : ' disabled') + ' aria-label="' + esc(displayName(sk.id) + ' 스킬책 배우기') + '">배우기</button>' +
      '</div>';
    });
    html += '</div></section>';
  }
  const scrolls = Object.keys(STATE.scrolls).filter(function (k) { return STATE.scrolls[k].qty === 1 && !STATE.scrolls[k].consumed; });
  if (scrolls.length) {
    html += '<section class="jc-sec"><div class="jc-sechead"><b>전직 변경권</b><span>마을 잡화상 마를렌에게서 갈래를 바꿀 때 1장 소모</span></div><div class="jc-rows">' +
      '<div class="jc-row r-rare"><span class="pic"><img src="' + esc(iconPath(SCROLL_ICON)) + '" alt="" aria-hidden="true"></span><span class="tx"><b>전직 변경권 ×' + scrolls.length + '</b><small>같은 직업 안에서 다른 갈래로 변경</small></span><span class="state">보유</span></div>' +
      '</div></section>';
  }
  return html;
}

function renderNote() {
  const note = $('a1JcNote'); if (!note) return;
  const req = requirement();
  let txt = '';
  if (UI.msg) txt += '<span class="warn">' + esc(UI.msg) + '</span> · ';
  if (UI.tab === 'job') {
    if ((STATE.job && STATE.job.promotionTier) >= 1) txt += '1차 전직 완료 — 갈래 「' + esc(branchNameKo(STATE.job.branchId)) + '」는 고정된다. 최종 전직(2차)은 2막에서 열린다. 갈래 변경은 전직 변경권 1장 + 마을 ' + esc(HOST_NPC.name) + '.';
    else txt += '전직 규칙 — 4직업 중 하나로 시작해 <b>레벨 ' + MIN_PROMOTION_LEVEL + '</b>이 되면 마을 <b>' + esc(HOST_NPC.name) + '</b>에게서 <b>열 갈래 중 하나</b>를 골라 1차 전직한다. 고른 갈래는 고정되며, <b>전직 변경권</b>(스킬책 상점 1,500 G)으로 같은 직업 안에서만 바꿀 수 있다.';
  } else if (UI.tab === 'shop') {
    txt += '상점·드랍 분리 — 상점: 일반·고급 스킬책 · 전직 변경권 / 드랍: 희귀·영웅·전설 스킬책과 공통 보조 오라 책 (필드·던전·보스).';
  } else {
    txt += '보유 ' + STATE.books.length + '권 · 전직 변경권 ' + countScrolls() + '장 · 학습한 스킬 ' + Object.keys(STATE.skills).length + '종. 스킬 선택창(우상단 책 아이콘)의 「열 갈래 65종」 탭에서 모든 스킬의 잠금 조건을 볼 수 있다.';
  }
  note.innerHTML = txt;
}

function renderJob() {
  ensureJobDom();
  refreshHeader();
  renderTabs();
  const body = $('a1JcBody'); if (!body) return;
  if (UI.tab === 'job') body.innerHTML = renderJobTab();
  else if (UI.tab === 'shop') body.innerHTML = renderShopTab();
  else body.innerHTML = renderBooksTab();
  renderConfirm();
  renderNote();
}

function handleAction(act, arg) {
  let r = null;
  if (act === 'promote') r = promote(arg);
  else if (act === 'change') r = changeBranch(arg);
  else if (act === 'buy-book') r = buySkillBook(arg);
  else if (act === 'buy-scroll') r = buyChangeScroll();
  else if (act === 'learn') r = learnBook(arg);
  UI.lastAction = r ? { act: act, arg: arg, ok: !!r.ok, error: r.error || null, message: r.message || null, at: Date.now() } : null;
  if (r && !r.ok) { UI.msg = r.message || '처리하지 못했다'; if (r.message) toast(r.message); sfx('ui'); }
  else UI.msg = '';
  renderJob();
  if (r && r.ok && act === 'promote' && win.A1 && win.A1.saveNow) { try { win.A1.saveNow(); } catch (e) {} }
}

export function openJob(opts) {
  syncClass();
  opts = opts || {};
  ensureJobDom();
  if (opts.atNpc !== undefined) AT_NPC = !!opts.atNpc;
  if (opts.tab) UI.tab = opts.tab;
  UI.open = true; UI.opens += 1; UI.msg = '';
  const el = $('a1JobWin'); if (el) { el.classList.remove('a1-hidden'); el.setAttribute('aria-hidden', 'false'); }
  try { document.body.classList.add('a1-job-open'); } catch (e) {}
  sfx('ui');
  renderJob();
  return true;
}
export function closeJob() {
  UI.open = false; UI.msg = '';
  const el = $('a1JobWin'); if (el) { el.classList.add('a1-hidden'); el.setAttribute('aria-hidden', 'true'); }
  try { document.body.classList.remove('a1-job-open'); } catch (e) {}
  return true;
}
export function setTab(tab) { if (tab === 'job' || tab === 'shop' || tab === 'books') { UI.tab = tab; if (UI.open) renderJob(); } return UI.tab; }
export function selectBranch(id) { if (PROMOTION_BRANCHES[id]) { UI.selBranch = id; if (UI.open) renderJob(); } return UI.selBranch; }
export function uiState() {
  const body = $('a1JcBody');
  return {
    open: UI.open, tab: UI.tab, selBranch: UI.selBranch, msg: UI.msg, opens: UI.opens, lastAction: UI.lastAction,
    atNpc: AT_NPC, shopFolder: UI.shopFolder, shopPick: UI.shopPick, cards: body ? body.querySelectorAll('.jc-v2-card, .jc-card').length : 0,
    texts: body ? body.innerText : '', confirm: ($('a1JcConfirm') || {}).innerText || '', note: ($('a1JcNote') || {}).innerText || '',
    visible: !!(($('a1JobWin') || {}).classList && !$('a1JobWin').classList.contains('a1-hidden')),
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   진입점 — 우상단 메뉴(#a1MenuPop) · 잡화상 마를렌 대화(#npcTalkActions) · 가방
     · act1_combat.js 무수정 — DOM 관찰(MutationObserver)로 버튼만 주입한다.
   ═══════════════════════════════════════════════════════════════════════════ */
function openFromNpc() {
  try { const A = a1(); if (A && A.closeNpcTalk) A.closeNpcTalk(); } catch (e) {}
  AT_NPC = true;
  UI.tab = 'job'; UI.selBranch = null;
  openJob({ atNpc: true, tab: 'job' });
}
function injectMenuButtons(pop) {
  if (!pop || pop.classList.contains('a1-hidden')) return;
  if (pop.querySelector('.a1-jc-menubtn')) return;
  const head = pop.querySelector('.a1-mp-head'); if (!head) return;
  const html = '<button type="button" class="a1-mp-btn a1-jc-menubtn" id="a1JcMenuBtn">전직 · 열 갈래 — 레벨 ' + MIN_PROMOTION_LEVEL + ' · ' + HOST_NPC.name + '</button>' +
    '<button type="button" class="a1-mp-btn a1-jc-menubtn" id="a1JcStashMenuBtn">공유 창고 — 계정 공용 보관함</button>';
  head.insertAdjacentHTML('afterend', html);
  const jb = $('a1JcMenuBtn'); if (jb) jb.addEventListener('click', function (e) { e.stopPropagation(); const A = a1(); if (A && A.closeMenu) A.closeMenu(); AT_NPC = false; UI.tab = 'job'; UI.selBranch = null; openJob({ atNpc: false, tab: 'job' }); });
  const sb = $('a1JcStashMenuBtn'); if (sb) sb.addEventListener('click', function (e) { e.stopPropagation(); const A = a1(); if (A && A.closeMenu) A.closeMenu(); if (win.Act1SharedStash && win.Act1SharedStash.open) win.Act1SharedStash.open(); });
}
function injectNpcButtons(actEl) {
  if (!actEl) return;
  if (actEl.querySelector('#npcActJobChange')) return;
  /* 잡화상 마를렌(generalMerchant) 대화창에만 — 기존 물약 구매 버튼(npcActBuyHp)이 표시될 때 */
  if (!actEl.querySelector('#npcActBuyHp')) return;
  const btnHtml =
    '<button type="button" class="a1-nt-btn primary a1-jc-npcbtn" id="npcActJobChange"><span class="a1-ico" aria-hidden="true">' + svgScroll() + '</span><span>전직 상담 · 열 갈래 <span class="a1-nt-sub">레벨 ' + MIN_PROMOTION_LEVEL + ' · 갈래 선택</span></span></button>' +
    '<button type="button" class="a1-nt-btn a1-jc-npcbtn" id="npcActSkillShop"><span class="a1-ico" aria-hidden="true">' + svgBook() + '</span><span>스킬책 상점 <span class="a1-nt-sub">일반·고급 스킬책 · 전직 변경권</span></span></button>';
  actEl.insertAdjacentHTML('beforeend', btnHtml);
  const jb = $('npcActJobChange'); if (jb) jb.addEventListener('click', function () { openFromNpc(); });
  const sb = $('npcActSkillShop'); if (sb) sb.addEventListener('click', function () { try { const A = a1(); if (A && A.closeNpcTalk) A.closeNpcTalk(); } catch (e) {} AT_NPC = true; UI.tab = 'shop'; openJob({ atNpc: true, tab: 'shop' }); });
}
function svgScroll() {
  return '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 4h12a2 2 0 0 1 2 2v1H4V6a2 2 0 0 1 2-2Zm-2 5h16v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9Z" fill="none" stroke="#f0cf86" stroke-width="1.7"/><path d="M8 12h8M8 15h5" stroke="#f0cf86" stroke-width="1.5" stroke-linecap="round"/></svg>';
}
function svgBook() {
  return '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H19v16H7.5A2.5 2.5 0 0 0 5 21.5v-16Z" fill="none" stroke="#f0cf86" stroke-width="1.7"/><path d="M5 18.5A2.5 2.5 0 0 1 7.5 16H19M9 7h6" stroke="#f0cf86" stroke-width="1.5" stroke-linecap="round"/></svg>';
}

function injectIntoDom() {
  if (!doc) return;
  /* 가방 헤더에 [공유 창고] 버튼 1회 주입 */
  try {
    const head = doc.querySelector('#a1Bag .gbag-head');
    if (head && !$('a1BagStashBtn')) {
      const x = head.querySelector('#bagClose');
      const b = doc.createElement('button');
      b.type = 'button'; b.id = 'a1BagStashBtn'; b.className = 'gbtn ghost';
      b.setAttribute('aria-label', '공유 창고 열기');
      b.style.cssText = 'margin-right:8px;padding:5px 10px;font-size:11.5px;';
      b.innerHTML = svgBook() + ' 공유 창고';
      b.addEventListener('click', function () { if (win.Act1SharedStash && win.Act1SharedStash.open) win.Act1SharedStash.open(); });
      if (x && x.parentNode) x.parentNode.insertBefore(b, x); else head.appendChild(b);
    }
  } catch (e) {}
  /* 메뉴 · NPC 대화창 DOM 관찰 */
  try {
    const pop = $('a1MenuPop');
    if (pop) {
      const mo = new MutationObserver(function () { injectMenuButtons(pop); });
      mo.observe(pop, { childList: true, attributes: true, attributeFilter: ['class'] });
      injectMenuButtons(pop);
    }
    const act = $('npcTalkActions');
    if (act) {
      const mo2 = new MutationObserver(function () { injectNpcButtons(act); });
      mo2.observe(act, { childList: true });
      injectNpcButtons(act);
    }
  } catch (e2) {}
}

/* ═══════════════════════════════════════════════════════════════════════════
   부트 — A1 준비 후 스킬창 브리지 · updateHud 훅(드랍/보상 변환) · DOM 주입
   ═══════════════════════════════════════════════════════════════════════════ */
let HOOKED = false;
function hookUpdateHud() {
  const A = a1();
  if (!A || typeof A.updateHud !== 'function' || A.__jobChangeHudHook) return;
  A.__jobChangeHudHook = true;
  const orig = A.updateHud;
  let busy = false;
  A.updateHud = function () {
    const r = orig.apply(this, arguments);
    if (!busy) {
      busy = true;
      try { syncClass(); tickDrops(); } catch (e) {} finally { busy = false; }
    }
    return r;
  };
}

function boot() {
  if (HOOKED) return;
  const A = a1();
  if (!A || !A.S) return;
  HOOKED = true;
  syncClass();
  installSkillWindowBridge();
  hookUpdateHud();
  injectIntoDom();
  try { tickDrops(); } catch (e) {}
  if (UI.open) renderJob();
}

/* ── 공개 API ── */
export const API = {
  MODULE_ID, MODULE_VERSION, STORAGE_KEY, MIN_PROMOTION_LEVEL, ACCOUNT_ID, CHARACTER_IDS, HOST_NPC,
  TOTAL_SKILL_COUNT, RARITY_KO, CLASS_KO, DROP_CHANCE_PER_10000,
  info: function () {
    syncClass();
    const A = a1(); const S = A && A.S;
    return {
      module: MODULE_ID, version: MODULE_VERSION, storageKey: STORAGE_KEY,
      classId: STATE.classId, className: CLASS_KO[STATE.classId], characterId: characterIdNow(),
      level: S ? (S.level | 0) : null, gold: S ? (S.gold | 0) : null,
      tier: (STATE.job && STATE.job.promotionTier) || 0, branchId: (STATE.job && STATE.job.branchId) || null,
      branchName: STATE.job && STATE.job.branchId ? branchNameKo(STATE.job.branchId) : null,
      revision: STATE.revision, jobRevision: STATE.job ? STATE.job.revision : null,
      books: STATE.books.length, scrolls: countScrolls(), learned: Object.keys(STATE.skills).length,
      saved: !!(win.localStorage && win.localStorage.getItem(STORAGE_KEY)),
      skillCatalogCount: ALL_SKILL_IDS.length, catalogTotal: TOTAL_SKILL_COUNT,
      atNpc: AT_NPC, hooks: { skillWindow: !!(A && A.__jobChangeSkillHook), hud: !!(A && A.__jobChangeHudHook) },
      stats: clone(STATE.stats),
    };
  },
  state: function () { syncClass(); return clone(STATE); },
  getState: function () { return loadState(); },
  persistState: persistState,
  characterIdNow: characterIdNow,
  jobCharacterId: function () { return jobCharacterId(); },
  reload: function () { STATE = null; STATE_CLASS = null; loadState(); return API.info(); },
  branches: function () { return Object.keys(BRANCH_VIEW).map(function (k) { return clone(BRANCH_VIEW[k]); }); },
  catalog: function () { return ALL_SKILL_IDS.map(function (id) { return skillStateOf(id); }); },
  skillStates, skillStateOf, canLearn, learnReasonKo,
  requirement, open: openJob, close: closeJob, setTab, selectBranch, uiState, npcDistanceNow,
  promote, changeBranch, buySkillBook, buyChangeScroll, learnBook, rollDrop, syncDrops: function () { syncClass(); tickDrops(); return API.info(); },
  countScrolls, setAtNpc, displayName, skillIconUrl, bookIconName, bookIconUrl, branchNameKo, weaponLineKo,
  promotionArtUrl, branchPresent, skillEffectText,
  /* QA 전용 — 실제 규칙 경로(구매/드랍/학습/전직)를 그대로 호출한다 */
  qaGrantBook: function (skillId) {
    syncClass();
    const sk = SKILL_CATALOG[skillId];
    if (!sk) return { ok: false, error: 'UNKNOWN_SKILL_ID' };
    const uid = nextId('uid_b');
    STATE.books.push({ uid: uid, itemId: sk.itemId });
    if (STATE.killsSynced === 0) STATE.killsSynced = 0;
    persistState();
    return { ok: true, uid: uid, itemId: sk.itemId, skillId: skillId };
  },
  qaSetState: function (patch) {
    syncClass();
    if (patch && typeof patch === 'object') {
      if (Number.isFinite(patch.legacySynced)) STATE.legacySynced = patch.legacySynced | 0;
      if (Number.isFinite(patch.killsSynced)) STATE.killsSynced = patch.killsSynced | 0;
    }
    persistState(); return API.info();
  },
  qaResetAll: function () {
    const c = classIdNow();
    STATE = freshState(c); STATE_CLASS = c; persistState();
    return API.info();
  },
};

let BOOT_TRIES = 0;
function bootWhenReady() {
  boot();
  if (HOOKED) return;
  if (BOOT_TRIES++ < 120) setTimeout(bootWhenReady, 250);
  if (doc && doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot, { once: true });
}
try { win.Act1JobChange = API; } catch (e) {}
if (doc) { if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', bootWhenReady, { once: true }); else bootWhenReady(); }
setTimeout(bootWhenReady, 600);

export default API;
