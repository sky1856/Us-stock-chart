/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_village_growth.js
 *   #21 1막 기초 복구 5종 진화 — 고향 마을의 다섯 기초 시설이 1막 진행(퀘스트 단계)과
 *   기부(골드 + 재료)에 따라 한 단계씩 눈에 보이게 복구·진화한다.
 *
 *   ① 우물 · 가로등  : 우물 곁 등롱 + 가로등 불빛 강화(6기) + 금빛 룬 고리
 *   ② 대장간 화덕    : 브란의 화덕 불꽃·불티·연기·점광 강화 + 화덕 앞 노을빛 풀
 *   ③ 여관 정비      : 여관 「잿빛 멧돼지」 창문 7곳 등불 + 간판 광채 + 처마 깃발 + 문 앞 등불
 *   ④ 동쪽 목책·망루 : 동쪽 주 문 화로·깃발·말뚝 방벽 + 망루 2기 봉화
 *   ⑤ 모닥불 성소    : 모닥불 돌 테두리 + 금빛 룬 고리 + 등롱 네 기
 *
 *  · 신규 모듈(ES module · Three r169 = act1_hometown_darkengine.js 와 같은 벤더 인스턴스).
 *    기존 파일 무수정 — 마을 다크엔진(town.getScene())의 기존 그룹에 자식 오브젝트만 얹는다.
 *  · 기존 nature_darkengine.js · NPC 3종 · 일반 주민 5명 · 모닥불 · 포탈 · 주민 동선과 겹침 0.
 *  · 저장: 전용 안전 키 `darksalt_act1.village_growth_v1` (localStorage).
 *      - 복구 단계 5종 · 기부 누계 · 복구 기록 · updatedAt
 *      - `?mode=new`(새로 시작하기) 이면 초기화. 이어하기·재접속 시 자동 복원.
 *      - 기존 저장 정본(save_envelope_v1)은 건드리지 않는다(전용 안전 키).
 *  · 1막 진행 자동 복구(자유) — 퀘스트 단계(autoStage)에 도달하면 기부 없이 자동으로 한 단계 복구.
 *    그 전에 골드+재료를 기부하면 먼저 복구할 수 있다.
 *  · 외부 URL 0 · AI 호출 0 · OS 이모지 0 · 100% 한글.
 *  · QA/디버그: window.Act1VillageGrowth (info · state · stage · nextInfo · canDonate · donate ·
 *    setLevel · reset · open · close · isOpen · refreshVisuals).
 * ========================================================================== */
import * as THREE from '../../vendor/three/three.module.min.js';

export const MODULE_ID = 'act1_village_growth';
export const MODULE_VERSION = '1.0.0';
export const STORAGE_KEY = 'darksalt_act1.village_growth_v1';
export const MAX_LEVEL = 2;

const win = (typeof window !== 'undefined') ? window : {};
const doc = (typeof document !== 'undefined') ? document : null;

/* ── 재료 한글 이름(가방·재료와 동일 표기) ── */
export const MAT_LABEL = Object.freeze({
  rustIron: '녹슨 철조각', roughLeather: '거친 가죽', rawMeat: '생고기', herb: '야생 허브', mushroom: '들버섯'
});

/* ═══════════════════════════════════════════════════════════════════════════
   단일 기준표 — 다섯 기초 시설 × 레벨 0(낡음) · 1(복구) · 2(진화)
     cost      : 기부 비용(골드 + 재료). 그 단계로 올리는 비용.
     autoStage : 1막 메인 퀘스트 완료 단계 수(0~10)가 이 값 이상이면 자동(무료) 복구.
   ═══════════════════════════════════════════════════════════════════════════ */
export const FACILITIES = Object.freeze([
  Object.freeze({
    id: 'well_lamp', name: '우물 · 가로등', short: '우물·가로등', icon: 'well',
    blurb: '광장 우물과 여섯 가로등에 다시 불을 밝힌다',
    levels: Object.freeze([
      Object.freeze({ lv: 1, name: '따뜻한 등불', desc: '우물 곁에 등롱이 켜지고 가로등 불빛이 환해진다.', cost: Object.freeze({ gold: 50, mats: Object.freeze({ rustIron: 3 }) }), autoStage: 3 }),
      Object.freeze({ lv: 2, name: '빛나는 등불 우물', desc: '우물 둘레에 금빛 룬 고리가 돌고 등롱이 광장을 넓게 비춘다.', cost: Object.freeze({ gold: 120, mats: Object.freeze({ rustIron: 4, roughLeather: 2 }) }), autoStage: 9 })
    ])
  }),
  Object.freeze({
    id: 'forge', name: '대장간 화덕', short: '대장간 화덕', icon: 'forge',
    blurb: '브란의 화덕에 불씨를 되살린다',
    levels: Object.freeze([
      Object.freeze({ lv: 1, name: '다시 타오르는 화덕', desc: '화덕의 불꽃이 커지고 잔불이 더 환히 번진다.', cost: Object.freeze({ gold: 60, mats: Object.freeze({ rustIron: 4 }) }), autoStage: 5 }),
      Object.freeze({ lv: 2, name: '활활 타오르는 화덕', desc: '불길이 굴뚝까지 치솟고 연기와 불티가 화덕을 감싼다.', cost: Object.freeze({ gold: 140, mats: Object.freeze({ rustIron: 5, roughLeather: 3 }) }), autoStage: 7 })
    ])
  }),
  Object.freeze({
    id: 'inn', name: '여관 정비', short: '여관 정비', icon: 'inn',
    blurb: '여관 「잿빛 멧돼지」의 창문과 간판을 정돈한다',
    levels: Object.freeze([
      Object.freeze({ lv: 1, name: '불 켜진 창문', desc: '여관 창문마다 따뜻한 불빛이 켜지고 간판이 환해진다.', cost: Object.freeze({ gold: 50, mats: Object.freeze({ roughLeather: 3 }) }), autoStage: 2 }),
      Object.freeze({ lv: 2, name: '단장한 여관', desc: '처마에 붉은 깃발이 걸리고 문 앞까지 등불이 번진다.', cost: Object.freeze({ gold: 130, mats: Object.freeze({ roughLeather: 4, herb: 2 }) }), autoStage: 8 })
    ])
  }),
  Object.freeze({
    id: 'east_wall', name: '동쪽 목책 · 망루', short: '동쪽 목책·망루', icon: 'wall',
    blurb: '동쪽 주 문과 망루 두 기를 보강한다',
    levels: Object.freeze([
      Object.freeze({ lv: 1, name: '보강된 목책', desc: '동쪽 문에 횃불 화로와 붉은 깃발, 말뚝 방벽이 서고 망루에 불이 들어온다.', cost: Object.freeze({ gold: 70, mats: Object.freeze({ rustIron: 5 }) }), autoStage: 8 }),
      Object.freeze({ lv: 2, name: '경계 초소', desc: '망루마다 봉화가 타오르고 문 위로 큰 깃발과 철갑 말뚝이 늘어선다.', cost: Object.freeze({ gold: 160, mats: Object.freeze({ rustIron: 6, roughLeather: 2 }) }), autoStage: 9 })
    ])
  }),
  Object.freeze({
    id: 'shrine', name: '모닥불 성소', short: '모닥불 성소', icon: 'shrine',
    blurb: '광장 모닥불을 돌 성소로 다듬는다',
    levels: Object.freeze([
      Object.freeze({ lv: 1, name: '돌 테두리 성소', desc: '모닥불 둘레에 돌 테두리가 놓이고 불꽃이 한결 안정된다.', cost: Object.freeze({ gold: 50, mats: Object.freeze({ rawMeat: 2, rustIron: 2 }) }), autoStage: 4 }),
      Object.freeze({ lv: 2, name: '등불 성소', desc: '금빛 룬 고리가 돌고 등롱 네 기가 모닥불을 호위한다.', cost: Object.freeze({ gold: 120, mats: Object.freeze({ rawMeat: 3, herb: 2, mushroom: 2 }) }), autoStage: 10 })
    ])
  })
]);

const FAC_BY_ID = {};
FACILITIES.forEach(function (f) { FAC_BY_ID[f.id] = f; });
export const TOTAL_STEPS = FACILITIES.reduce(function (a, f) { return a + f.levels.length; }, 0);

/* ── 유틸 ── */
function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function clampInt(v, lo, hi) { var n = v | 0; return n < lo ? lo : (n > hi ? hi : n); }
function nowMs() { return (typeof performance !== 'undefined' && performance.now) ? Math.round(performance.now()) : Date.now(); }
function rng32(seed) { var a = seed >>> 0; return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function a1() { return win.A1 || null; }
function world() { return win.Act1World || null; }
function townNow() {
  var W = world();
  var v = W && W.village;
  return (v && v.town && v.ready) ? v.town : null;
}

/* ═══════════════════════════════════════════════════════════════════════════
   상태 · 저장
   ═══════════════════════════════════════════════════════════════════════════ */
function freshState() {
  var lv = {};
  FACILITIES.forEach(function (f) { lv[f.id] = 0; });
  return { v: 1, levels: lv, donated: { gold: 0, mats: {} }, log: [], updatedAt: 0, saves: 0 };
}
function sanitizeState(raw) {
  var st = freshState();
  if (!raw || typeof raw !== 'object') return st;
  if (raw.levels && typeof raw.levels === 'object') {
    FACILITIES.forEach(function (f) { st.levels[f.id] = clampInt(raw.levels[f.id], 0, MAX_LEVEL); });
  }
  if (raw.donated && typeof raw.donated === 'object') {
    st.donated.gold = Math.max(0, raw.donated.gold | 0);
    if (raw.donated.mats && typeof raw.donated.mats === 'object') {
      Object.keys(raw.donated.mats).forEach(function (k) { var v = raw.donated.mats[k] | 0; if (v > 0) st.donated.mats[k] = v; });
    }
  }
  if (Array.isArray(raw.log)) st.log = raw.log.slice(-40);
  st.updatedAt = raw.updatedAt || 0;
  st.saves = raw.saves | 0;
  return st;
}
var STATE = freshState();
var loaded = false;

function readStore() {
  try {
    if (!win.localStorage) return null;
    var raw = win.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) { return null; }
}
function writeStore() {
  try {
    if (!win.localStorage) return false;
    STATE.updatedAt = Date.now();
    STATE.saves = (STATE.saves | 0) + 1;
    win.localStorage.setItem(STORAGE_KEY, JSON.stringify(STATE));
    return true;
  } catch (e) { return false; }
}
function bootModeNow() {
  var A = a1();
  try { return (A && A.saveState) ? (A.saveState().bootMode || null) : null; } catch (e) { return null; }
}
function queryMode() { try { return (new URLSearchParams(win.location.search)).get('mode'); } catch (e) { return null; } }
function loadState() {
  var bm = bootModeNow() || queryMode();     /* 모듈 평가는 combat boot() 전이라 saveState().bootMode 가 아직 null 일 수 있어 URL mode 도 함께 본다 */
  if (bm === 'new') {
    /* 새로 시작하기 — 복구 상태 초기화 */
    STATE = freshState();
    try { if (win.localStorage) win.localStorage.removeItem(STORAGE_KEY); } catch (e) {}
    loaded = true;
    return STATE;
  }
  STATE = sanitizeState(readStore());
  loaded = true;
  return STATE;
}
function saveState() { loaded = true; return writeStore(); }

/* ── 1막 진행 단계(완료한 메인 퀘스트 수 0~10) ── */
function stageNow() {
  var A = a1(); var S = A && A.S;
  if (!S || !Array.isArray(S.quest)) return 0;
  var n = 0;
  for (var i = 0; i < S.quest.length; i++) if (S.quest[i] && S.quest[i].done) n++;
  if (S.act1Done && n < 10) n = Math.max(n, 10);
  return clampInt(n, 0, 10);
}
function levelOf(id) { return STATE.levels[id] | 0; }
function nextLevelOf(id) {
  var f = FAC_BY_ID[id]; if (!f) return null;
  var cur = levelOf(id);
  return (cur < MAX_LEVEL) ? f.levels[cur] : null;
}
function levelLabelOf(id, lv) {
  if (!lv) return '낡은 모습';
  var f = FAC_BY_ID[id]; if (!f) return '';
  return (f.levels[lv - 1] && f.levels[lv - 1].name) || '';
}
function totalDone() {
  var n = 0; FACILITIES.forEach(function (f) { n += levelOf(f.id); }); return n;
}

/* ═══════════════════════════════════════════════════════════════════════════
   토스트 · 사운드 (기존 HUD 톤 재사용)
   ═══════════════════════════════════════════════════════════════════════════ */
/* 2026-12-28 — 수령(획득) 팝업이 화면에 떠 있는 동안에는 토스트 가로줄을 겹쳐 띄우지 않는다.
   (광장 여신 《여신의 등불》 수령 팝업 위로 「마을 복구 — 우물 · 가로등」 가로줄이 쌓이던 중복 알림 차단) */
function receivePopupOpen() {
  try {
    var ids = ['a1ItemPop', 'a1RelicPop', 'a1SkillBookPop', 'a1LetterPop'];
    for (var i = 0; i < ids.length; i++) {
      var p = doc && doc.getElementById(ids[i]);
      if (p && !p.classList.contains('a1-hidden')) return true;
    }
  } catch (e) { /* noop */ }
  return false;
}
function toast(text) {
  try {
    if (receivePopupOpen()) return;
    var A = win.A1 || null;
    if (A && typeof A.toast === 'function') { A.toast(text); return; }   /* #88① 공용 1줄 토스트 큐 */
    var host = doc && doc.getElementById('a1Toast');
    if (!host) return;
    var d = doc.createElement('div');
    d.className = 'a1-toast a1-glass';
    d.textContent = text;
    host.appendChild(d);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 2700);
  } catch (e) { /* noop */ }
}
function sfx(kind) {
  try { if (win.Act1Audio && typeof win.Act1Audio.sfx === 'function') win.Act1Audio.sfx(kind); } catch (e) {}
}

/* ═══════════════════════════════════════════════════════════════════════════
   CSS (다크 에스프레소 + 앤틱 골드 — 기존 #a1NpcTalk 카드와 한 세트)
   ═══════════════════════════════════════════════════════════════════════════ */
function injectCss() {
  if (!doc || doc.getElementById('a1vgCss')) return;
  var st = doc.createElement('style');
  st.id = 'a1vgCss';
  st.textContent = [
    '#a1GrowthPanel{position:fixed;inset:0;z-index:57;display:flex;align-items:center;justify-content:center;padding:calc(10px + env(safe-area-inset-top,0px)) calc(12px + env(safe-area-inset-right,0px)) calc(10px + env(safe-area-inset-bottom,0px)) calc(12px + env(safe-area-inset-left,0px));background:radial-gradient(120% 100% at 50% 38%,rgba(13,11,9,.5) 0%,rgba(6,5,4,.82) 100%);}',
    '#a1GrowthPanel.a1-hidden{display:none !important;}',
    '.a1vg-card{position:relative;width:min(680px,100%);max-height:100%;overflow:auto;-webkit-overflow-scrolling:touch;border-radius:14px;padding:14px 16px 11px;color:#f4ecd8;background:linear-gradient(180deg,rgba(34,25,16,.98) 0%,rgba(18,14,10,.98) 58%,rgba(11,9,7,.99) 100%);border:1px solid rgba(226,181,106,.8);box-shadow:0 20px 52px rgba(0,0,0,.7),inset 0 1px 0 rgba(246,220,160,.18),inset 0 0 0 1px rgba(0,0,0,.62);animation:a1pop .26s cubic-bezier(.2,1.4,.4,1);}',
    '.a1vg-card::before{content:\'\';position:absolute;left:16px;right:16px;top:0;height:1px;background:linear-gradient(90deg,transparent,rgba(246,220,160,.8),transparent);pointer-events:none;}',
    '.a1vg-head{display:flex;align-items:center;gap:8px;padding-bottom:8px;margin-bottom:8px;border-bottom:1px solid rgba(226,181,106,.34);}',
    '.a1vg-chip{flex:none;font:700 10px/1 var(--sans,"Noto Sans KR",sans-serif);letter-spacing:.08em;color:#17120b;padding:4px 8px;border-radius:6px;background:linear-gradient(180deg,#f6dca0,#c9a44c);border:1px solid rgba(40,28,10,.9);}',
    '.a1vg-title{font-family:var(--serif,"Noto Serif KR",serif);font-size:16px;font-weight:700;color:#f6dca0;letter-spacing:.05em;}',
    '.a1vg-x{margin-left:auto;flex:none;width:30px;height:30px;border-radius:8px;border:1px solid rgba(226,181,106,.45);background:rgba(0,0,0,.34);color:#f6dca0;font-size:12px;line-height:1;cursor:pointer;}',
    '.a1vg-x:hover{border-color:#f6dca0;}',
    '.a1vg-sub{margin:0 0 8px;font-size:11px;line-height:1.55;color:#cfc8b8;word-break:keep-all;}',
    '.a1vg-prog{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;margin-bottom:8px;border-radius:9px;background:rgba(0,0,0,.32);border:1px solid rgba(226,181,106,.24);font-size:11px;color:#cfc8b8;}',
    '.a1vg-prog b{color:#f6dca0;font-weight:700;}',
    '.a1vg-list{display:grid;gap:6px;}',
    '.a1vg-row{display:grid;grid-template-columns:34px 1fr auto;gap:8px;align-items:center;padding:7px 8px;border-radius:10px;background:rgba(0,0,0,.28);border:1px solid rgba(226,181,106,.22);}',
    '.a1vg-row.is-ready{border-color:rgba(246,220,160,.6);background:rgba(60,42,20,.34);}',
    '.a1vg-row.is-done{border-color:rgba(120,190,110,.42);}',
    '.a1vg-ico{width:34px;height:34px;border-radius:9px;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 36% 28%,rgba(96,72,38,.9),rgba(20,14,9,.94) 74%);border:1px solid rgba(226,181,106,.5);}',
    '.a1vg-ico svg{width:22px;height:22px;color:#f2d79a;}',
    '.a1vg-mid{min-width:0;}',
    '.a1vg-nm{display:flex;align-items:center;gap:6px;font-family:var(--serif,"Noto Serif KR",serif);font-size:12.5px;font-weight:700;color:#f6dca0;letter-spacing:.02em;}',
    '.a1vg-lv{font-family:var(--sans,"Noto Sans KR",sans-serif);font-size:9px;font-weight:700;color:#17120b;background:linear-gradient(180deg,#f6dca0,#c9a44c);border-radius:5px;padding:2px 6px;letter-spacing:.02em;}',
    '.a1vg-lv.is-zero{color:#cfc8b8;background:rgba(0,0,0,.36);border:1px solid rgba(226,181,106,.3);}',
    '.a1vg-desc{font-size:10.5px;line-height:1.5;color:#cfc8b8;margin-top:2px;word-break:keep-all;}',
    '.a1vg-desc b{color:#f6dca0;}',
    '.a1vg-desc .ng{color:#e8a79c;font-weight:700;}',
    '.a1vg-desc .ok{color:#9ad08e;font-weight:700;}',
    '.a1vg-dots{display:inline-flex;gap:3px;margin-left:2px;vertical-align:middle;}',
    '.a1vg-dot{width:7px;height:7px;border-radius:50%;background:rgba(201,164,76,.22);border:1px solid rgba(201,164,76,.45);}',
    '.a1vg-dot.on{background:linear-gradient(180deg,#ffe9b4,#c9a44c);border-color:#f6dca0;box-shadow:0 0 5px rgba(246,220,160,.5);}',
    '.a1vg-act{flex:none;min-height:40px;max-width:132px;padding:7px 11px;border-radius:9px;font-family:var(--sans,"Noto Sans KR",sans-serif);font-size:11.5px;font-weight:700;line-height:1.25;letter-spacing:.02em;color:#f4ecd8;cursor:pointer;background:linear-gradient(180deg,rgba(54,39,24,.94),rgba(24,17,11,.95));border:1px solid rgba(226,181,106,.62);}',
    '.a1vg-act:hover:not(:disabled){border-color:#f6dca0;}',
    '.a1vg-act.primary{color:#17120b;background:linear-gradient(180deg,#f6dca0,#c9a44c);border-color:#f6dca0;font-weight:800;}',
    '.a1vg-act:disabled{opacity:.45;cursor:default;filter:saturate(.55);}',
    '.a1vg-act small{display:block;font-size:9.5px;font-weight:500;opacity:.85;margin-top:1px;}',
    '.a1vg-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px;padding-top:7px;border-top:1px solid rgba(226,181,106,.18);font-size:10.5px;color:#a5977f;letter-spacing:.03em;}',
    '.a1vg-foot .a1vg-gold{color:#f6dca0;font-weight:700;}',
    '@media (max-width:640px),(max-height:430px){.a1vg-card{padding:9px 10px 8px;}.a1vg-head{padding-bottom:6px;margin-bottom:6px;}.a1vg-title{font-size:13.5px;}.a1vg-sub{font-size:10px;margin-bottom:5px;}.a1vg-prog{padding:4px 8px;margin-bottom:6px;font-size:10px;}.a1vg-row{grid-template-columns:28px 1fr auto;gap:6px;padding:5px 6px;}.a1vg-ico{width:28px;height:28px;}.a1vg-ico svg{width:18px;height:18px;}.a1vg-nm{font-size:11px;}.a1vg-desc{font-size:9.5px;line-height:1.42;}.a1vg-act{min-height:34px;padding:5px 8px;font-size:10.5px;max-width:104px;}.a1vg-foot{margin-top:5px;padding-top:5px;font-size:9.5px;}}'
  ].join('\n');
  (doc.head || doc.documentElement).appendChild(st);
}

/* 시설 아이콘 (인라인 SVG · OS 이모지 0) */
var FAC_SVG = {
  well: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10.5h16M6.2 10.5v8.2h11.6v-8.2"/><path d="M8.6 10.5c0 2 1.5 3.4 3.4 3.4s3.4-1.4 3.4-3.4"/><path d="M12 4.2v4.6M9.4 4.2h5.2"/><path d="M4.6 21h14.8"/></svg>',
  forge: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.4 3.2c1 2.7 3.9 4.2 3.9 7.7 0 2.6-1.7 4.4-3.9 4.4s-3.9-1.6-3.9-4c0-1.2.5-2.2 1.2-3 .2 1.1.7 1.8 1.4 2 .1-2.6.8-4.8 1.3-7.1z"/><path d="M4.6 18.6h14.8M6.6 21h10.8"/></svg>',
  inn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 11.4 12 4.2l8.8 7.2"/><path d="M5.4 10.2v9.6h13.2v-9.6"/><path d="M9.6 19.8v-5.4h4.8v5.4"/><path d="M8.2 7.6V4.4h2.2v1.4"/></svg>',
  wall: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20.4h16"/><path d="M6.4 20.4V9.6L8.2 6l1.8 3.6v10.8M14 20.4V9.6L15.8 6l1.8 3.6v10.8"/><path d="M8.2 6V3.8l1.6 1.1L11.4 3.8V6M15.8 6V3.8l1.6 1.1 1.6-1.1V6"/><path d="M6.4 13.4h3.6M14 13.4h3.6"/></svg>',
  shrine: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.3 3.4c.8 2.1 3 3.3 3 6 0 2-1.3 3.4-3 3.4s-3-1.2-3-3.1c0-.9.4-1.7 1-2.3.1.8.5 1.4 1 1.5.1-2 .6-3.7 1-5.5z"/><path d="M4.2 16.8c2.6-1.2 5.2-1.8 7.8-1.8s5.2.6 7.8 1.8"/><path d="M5.4 20.2c2.2-.8 4.4-1.2 6.6-1.2s4.4.4 6.6 1.2"/></svg>'
};

/* ═══════════════════════════════════════════════════════════════════════════
   UI 패널 — 고향 마을 기초 복구
   ═══════════════════════════════════════════════════════════════════════════ */
var UI = { open: false, built: false };
var PANEL_ID = 'a1GrowthPanel';

function ensurePanel() {
  if (!doc || UI.built) return;
  if (!doc.getElementById(PANEL_ID)) {
    var d = doc.createElement('div');
    d.id = PANEL_ID; d.className = 'a1-hidden';
    d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', '고향 마을 기초 복구');
    d.innerHTML =
      '<div class="a1vg-card" id="a1vgCard">' +
        '<div class="a1vg-head">' +
          '<span class="a1vg-chip">마을 복구</span>' +
          '<b class="a1vg-title">고향 마을 기초 복구</b>' +
          '<button type="button" id="a1vgClose" class="a1vg-x" aria-label="닫기">✕</button>' +
        '</div>' +
        '<p class="a1vg-sub">여정을 나아가거나 골드와 재료를 기부해, 고향 마을의 다섯 기초 시설을 한 단계씩 되살립니다.</p>' +
        '<div class="a1vg-prog"><b id="a1vgProgTxt">복구 0 / 10 단계</b><span id="a1vgStageTxt">1막 진행 0 / 10</span></div>' +
        '<div class="a1vg-list" id="a1vgList"></div>' +
        '<div class="a1vg-foot"><span class="a1vg-gold" id="a1vgGold">보유 0 G</span><span>E · Esc 로 닫기</span></div>' +
      '</div>';
    (doc.body || doc.documentElement).appendChild(d);
    d.addEventListener('click', function (e) { if (e.target === d) closePanel(); });
  }
  var x = doc.getElementById('a1vgClose');
  if (x) x.addEventListener('click', function (e) { if (e) e.stopPropagation(); closePanel(); });
  var list = doc.getElementById('a1vgList');
  if (list) list.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-donate]') : null;
    if (!b || b.disabled) return;
    e.stopPropagation();
    var id = b.getAttribute('data-donate');
    donate(id);
  });
  UI.built = true;
}

function rowHtml(f) {
  var lv = levelOf(f.id);
  var nx = nextLevelOf(f.id);
  var S = a1() && a1().S ? a1().S : { gold: 0, mats: {} };
  var gold = S.gold || 0, mats = S.mats || {};
  var dots = '';
  for (var i = 1; i <= MAX_LEVEL; i++) dots += '<span class="a1vg-dot' + (lv >= i ? ' on' : '') + '"></span>';
  var desc = '';
  if (lv > 0) desc += '<span class="ok">' + esc(levelLabelOf(f.id, lv)) + '</span> — ' + esc(f.levels[lv - 1].desc);
  else desc += '낡은 모습 — ' + esc(f.blurb);
  var actHtml = '';
  var cls = 'a1vg-row';
  if (!nx) {
    cls += ' is-done';
    actHtml = '<button type="button" class="a1vg-act" disabled>완성<small>' + MAX_LEVEL + '/' + MAX_LEVEL + ' 단계</small></button>';
  } else {
    var cd = nx.cost;
    var okGold = gold >= cd.gold;
    var okMats = true;
    var needParts = [], lackParts = [];
    Object.keys(cd.mats).forEach(function (k) {
      var have = mats[k] | 0, need = cd.mats[k];
      if (have < need) okMats = false;
      needParts.push((MAT_LABEL[k] || k) + ' ' + have + '/' + need);
      if (have < need) lackParts.push(MAT_LABEL[k] || k);
    });
    var autoIn = nx.autoStage - stageNow();
    var can = okGold && okMats;
    if (can) cls += ' is-ready';
    desc += '<br><b>다음 · ' + esc(nx.name) + '</b>(' + esc(nx.desc) + ')<br>' +
      '기부 — <b>' + cd.gold + ' G</b> · ' + esc(needParts.join(' · ')) +
      (can ? ' <span class="ok">— 기부 가능</span>' : ' <span class="ng">— ' + (!okGold ? '골드 ' + (cd.gold - gold) + ' 부족' : lackParts.join('·') + ' 부족') + '</span>') +
      (autoIn <= 0 ? '' : '<br>또는 1막 ' + nx.autoStage + '단계 완료 시 자동 복구 (앞으로 ' + autoIn + '단계)');
    actHtml = '<button type="button" class="a1vg-act' + (can ? ' primary' : '') + '" data-donate="' + esc(f.id) + '"' + (can ? '' : ' disabled') + '>기부해 복구<small>' + cd.gold + ' G</small></button>';
  }
  return '<div class="' + cls + '" data-fac="' + esc(f.id) + '" data-level="' + lv + '">' +
    '<span class="a1vg-ico">' + (FAC_SVG[f.icon] || '') + '</span>' +
    '<div class="a1vg-mid">' +
      '<div class="a1vg-nm">' + esc(f.name) + ' <span class="a1vg-lv' + (lv ? '' : ' is-zero') + '">' + (lv ? 'Lv.' + lv + ' ' + esc(levelLabelOf(f.id, lv)) : 'Lv.0 낡음') + '</span><span class="a1vg-dots" aria-hidden="true">' + dots + '</span></div>' +
      '<div class="a1vg-desc">' + desc + '</div>' +
    '</div>' +
    actHtml +
  '</div>';
}

function renderPanel() {
  if (!doc) return;
  var box = doc.getElementById('a1vgList'); if (!box) return;
  box.innerHTML = FACILITIES.map(rowHtml).join('');
  var pt = doc.getElementById('a1vgProgTxt'); if (pt) pt.textContent = '복구 ' + totalDone() + ' / ' + TOTAL_STEPS + ' 단계';
  var st = doc.getElementById('a1vgStageTxt'); if (st) st.textContent = '1막 진행 ' + stageNow() + ' / 10';
  var g = doc.getElementById('a1vgGold');
  var S = a1() && a1().S ? a1().S : { gold: 0 };
  if (g) g.textContent = '보유 ' + (S.gold || 0) + ' G';
}
function openPanel() {
  ensurePanel();
  var d = doc && doc.getElementById(PANEL_ID); if (!d) return false;
  UI.open = true;
  renderPanel();
  d.classList.remove('a1-hidden');
  try { if (a1() && a1().closeMenu) a1().closeMenu(); } catch (e) {}
  sfx('ui');
  return true;
}
function closePanel() {
  if (!UI.open) return false;
  UI.open = false;
  var d = doc && doc.getElementById(PANEL_ID); if (d) d.classList.add('a1-hidden');
  sfx('ui');
  return true;
}

/* ── 메뉴 팝오버 · 여관 주인 대화창에 [마을 복구] 진입 버튼 주입 (DOM 관찰만 · 기존 코드 무수정) ── */
function injectMenuButton() {
  try {
    if (!doc) return;
    var pop = doc.getElementById('a1MenuPop');
    if (!pop) return;
    if (pop.getAttribute('data-vg-obs') !== '1') {
      pop.setAttribute('data-vg-obs', '1');
      var mo = new MutationObserver(function () { try { kickMenuBtn(); } catch (e) {} });
      mo.observe(pop, { childList: true });
      pop.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('#a1MpGrowthBtn') : null;
        if (!b) return;
        e.stopPropagation();
        try { if (a1() && a1().closeMenu) a1().closeMenu(); } catch (e2) {}
        openPanel();
      });
    }
    kickMenuBtn();
  } catch (e) { /* noop */ }
}
function kickMenuBtn() {
  var pop = doc.getElementById('a1MenuPop'); if (!pop) return;
  var A = a1(); var ms = A && A.menuState ? A.menuState() : null;
  if (!ms || ms.open !== 'menu') return;
  if (pop.querySelector('#a1MpGrowthBtn')) return;
  var b = doc.createElement('button');
  b.type = 'button'; b.className = 'a1-mp-btn'; b.id = 'a1MpGrowthBtn';
  b.textContent = '고향 마을 기초 복구 현황 — ' + totalDone() + '/' + TOTAL_STEPS + ' 단계';
  pop.appendChild(b);
}
function injectInnTalkButton() {
  try {
    if (!doc) return;
    var host = doc.getElementById('npcTalkActions');
    if (!host) return;
    if (host.getAttribute('data-vg-obs') !== '1') {
      host.setAttribute('data-vg-obs', '1');
      var mo = new MutationObserver(function () { try { kickInnBtn(); } catch (e) {} });
      mo.observe(host, { childList: true });
      host.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('#npcActVillageGrowth') : null;
        if (!b) return;
        e.stopPropagation();
        try { if (a1() && a1().closeNpcTalk) a1().closeNpcTalk(); } catch (e2) {}
        openPanel();
      });
    }
    kickInnBtn();
  } catch (e) { /* noop */ }
}
function kickInnBtn() {
  var host = doc.getElementById('npcTalkActions'); if (!host) return;
  var A = a1(); var st = A && A.npcTalkState ? A.npcTalkState() : null;
  if (!st || !st.open || st.id !== 'innkeeper') return;
  if (host.querySelector('#npcActVillageGrowth')) return;
  var b = doc.createElement('button');
  b.type = 'button'; b.className = 'a1-nt-btn'; b.id = 'npcActVillageGrowth';
  b.innerHTML = '<span>마을 기초 복구</span> <span class="a1-nt-sub">복구 ' + totalDone() + '/' + TOTAL_STEPS + ' 단계</span>';
  host.appendChild(b);
}

/* ═══════════════════════════════════════════════════════════════════════════
   3D — 마을 다크엔진(town.getScene()) 위에 복구 단계별 시각 오브젝트
   ═══════════════════════════════════════════════════════════════════════════ */
var RIG = {
  ready: false, town: null, parts: [], anims: [], lights: [], colliders: [],
  refs: null, errors: []
};

function isDescendant(obj, anc) { var p = obj; while (p) { if (p === anc) return true; p = p.parent; } return false; }
function mkGlowMat(ctx, color, opacity) {
  var m = new THREE.SpriteMaterial({ map: ctx.T.glow, color: color, transparent: true, opacity: opacity, blending: THREE.AdditiveBlending, depthWrite: false });
  ctx.track(m); return m;
}
function mkSprite(ctx, mat, sx, sy) {
  var s = new THREE.Sprite(mat); s.scale.set(sx, sy || sx, 1); s.renderOrder = 3; return s;
}
function mkMesh(ctx, geo, mat, x, y, z, rx, ry, rz) {
  ctx.track(geo);
  var m = new THREE.Mesh(geo, mat);
  m.position.set(x || 0, y || 0, z || 0);
  if (rx) m.rotation.x = rx; if (ry) m.rotation.y = ry; if (rz) m.rotation.z = rz;
  m.castShadow = false; m.receiveShadow = false;
  return m;
}
function mkBasicMat(ctx, color, opacity, additive) {
  var m = new THREE.MeshBasicMaterial({ color: color, transparent: opacity != null && opacity < 1, opacity: opacity == null ? 1 : opacity });
  if (additive) { m.blending = THREE.AdditiveBlending; m.depthWrite = false; m.toneMapped = false; }
  ctx.track(m); return m;
}
function addTownLight(ctx, light, base, speed, phase, flicker) {
  var entry = { light: light, base: base, speed: speed, phase: phase, flicker: flicker == null ? 0.12 : flicker };
  ctx.lights.push(entry);
  RIG.lights.push(entry);
  return entry;
}
/* 부품 등록 — 각 리그가 reg(obj, min) 로 등록하고 min 이상 레벨에서만 보인다 */
function makeReg(out) {
  out.__parts = [];
  return function (obj, min) {
    obj.visible = false;
    out.__parts.push({ obj: obj, min: min || 1 });
    return obj;
  };
}

/* ── ① 우물 · 가로등 ── */
function buildWellLampRig(ctx) {
  var out = { lampEntries: [], lampDist: [], wellEntry: null, lanternMat: ctx.M.lanternGlass || null, lanternBase: (ctx.M.lanternGlass && ctx.M.lanternGlass.emissiveIntensity) || 2.4, haloMat: null, wellGlowMat: null, ringMesh: null, beam: null, wellLight: null };
  var reg = makeReg(out);
  var well = ctx.well;
  if (!well) return out;
  var g = new THREE.Group(); g.name = 'GrowthWellLamp'; well.add(g);

  /* Lv1 — 우물 곁 등롱 기둥(충돌 반경 1.35 안쪽 · 광장 쪽) */
  var lx = 1.14, lz = 0.62;
  var postMat = ctx.M.beam || ctx.M.timber, iron = ctx.M.ironDark || ctx.M.iron;
  var p1 = new THREE.Group(); p1.name = 'GrowthWellLanternPost';
  p1.add(mkMesh(ctx, new THREE.CylinderGeometry(0.04, 0.055, 1.5, 8), postMat, lx, 0.75, lz));
  p1.add(mkMesh(ctx, new THREE.BoxGeometry(0.26, 0.05, 0.26), iron, lx, 1.52, lz));
  p1.add(mkMesh(ctx, new THREE.BoxGeometry(0.2, 0.26, 0.2), ctx.M.lanternGlass || mkBasicMat(ctx, 0xffc46a, 1), lx, 1.68, lz));
  p1.add(mkMesh(ctx, new THREE.ConeGeometry(0.19, 0.16, 4), iron, lx, 1.9, lz, 0, Math.PI / 4, 0));
  var wlMat = mkGlowMat(ctx, 0xffb45c, 0.55); out.wellGlowMat = wlMat;
  var wlSp = mkSprite(ctx, wlMat, 1.7); wlSp.position.set(lx, 1.72, lz); p1.add(wlSp);
  var wellLight = new THREE.PointLight(0xffbe6a, 0, 10, 1.9); wellLight.position.set(lx, 1.75, lz); p1.add(wellLight);
  out.wellEntry = addTownLight(ctx, wellLight, 0, 8.4, 1.1, 0.14);
  out.wellLight = wellLight;
  g.add(reg(p1, 1));

  /* Lv2 — 금빛 룬 고리 + 작은 룬돌 8개 + 우물 위 은은한 빛기둥 */
  var p2 = new THREE.Group(); p2.name = 'GrowthWellRune';
  var ringMat = mkBasicMat(ctx, 0xffd27a, 0.34, true);
  var ring = mkMesh(ctx, new THREE.RingGeometry(1.32, 1.42, 48), ringMat, 0, 0.062, 0, -Math.PI / 2, 0, 0);
  ringMat.side = THREE.DoubleSide;
  p2.add(ring);
  out.ringMesh = ring;
  var runeMat = mkBasicMat(ctx, 0xffd586, 0.9, false);
  for (var i = 0; i < 8; i++) {
    var a = (i / 8) * Math.PI * 2 + 0.2;
    var rx = Math.cos(a) * 1.37, rz = Math.sin(a) * 1.37;
    var stone = mkMesh(ctx, new THREE.DodecahedronGeometry(0.14, 0), ctx.M.stoneLight || ctx.M.stone, rx, 0.12, rz, i * 0.4, i * 0.9, 0);
    stone.scale.set(1, 0.75, 1);
    p2.add(stone);
    p2.add(mkMesh(ctx, new THREE.OctahedronGeometry(0.055, 0), runeMat, rx, 0.3, rz));
  }
  var beamMat = mkGlowMat(ctx, 0xffd99a, 0.22); out.beamMat = beamMat;
  var beam = mkSprite(ctx, beamMat, 1.5, 3.2); beam.position.set(0, 2.5, 0); p2.add(beam);
  out.beam = beam;
  g.add(reg(p2, 2));

  /* 가로등 6기 — 불빛(점광 3기) · 후광 스프라이트 6기 */
  var slots = (ctx.glbSlots || []).filter(function (s) { return s.key === 'lampPost' && s.world; });
  out.haloMat = mkGlowMat(ctx, 0xffc26a, 0.0);
  out.halos = [];
  for (var k = 0; k < slots.length; k++) {
    var s = slots[k];
    var hs = mkSprite(ctx, out.haloMat, 1.9); hs.position.set(s.x, (s.y || 0) + 2.86, s.z); (s.parent || ctx.scene).add(hs);
    out.halos.push(hs);
    reg(hs, 1);
  }
  /* 가로등 점광(attachSlotLights 가 만든 speed 8.6 항목) */
  for (var j = 0; j < ctx.lights.length; j++) {
    var L = ctx.lights[j];
    if (!L || !L.light || Math.abs((L.speed || 0) - 8.6) > 1e-6) continue;
    if (!isDescendant(L.light, ctx.worldGroup || ctx.scene)) continue;
    out.lampEntries.push(L);
    out.lampDist.push(L.light.distance || 9.5);
  }
  out.apply = function (lv) {
    /* 가로등 점광 3기: base 9 → 14.5 → 21 · 사거리 9.5 → 12.5 → 15.5 */
    var b = lv >= 2 ? 21 : (lv >= 1 ? 14.5 : 9);
    var d = lv >= 2 ? 15.5 : (lv >= 1 ? 12.5 : 9.5);
    for (var i = 0; i < out.lampEntries.length; i++) { out.lampEntries[i].base = b; out.lampEntries[i].light.distance = d; }
    /* 후광 스프라이트 6기 */
    out.haloMat.opacity = lv >= 2 ? 0.62 : (lv >= 1 ? 0.42 : 0);
    var hsScale = lv >= 2 ? 2.5 : 1.9;
    for (var k2 = 0; k2 < (out.halos || []).length; k2++) out.halos[k2].scale.set(hsScale, hsScale, 1);
    /* 우물 등롱 */
    out.wellEntry.base = lv >= 2 ? 11.5 : (lv >= 1 ? 6.5 : 0);
    if (out.wellLight) out.wellLight.distance = lv >= 2 ? 13 : 10;
    out.wellGlowMat.opacity = lv >= 2 ? 0.7 : 0.55;
    if (out.beamMat) out.beamMat.opacity = lv >= 2 ? 0.22 : 0;
    /* 등롱 유리(가로등·문 기둥 공용 재질) — 마을이 밝아질수록 환하게 */
    if (out.lanternMat) out.lanternMat.emissiveIntensity = lv >= 2 ? (out.lanternBase + 1.7) : (lv >= 1 ? (out.lanternBase + 0.7) : out.lanternBase);
  };
  out.anim = function (t) {
    if (out.ringMesh) out.ringMesh.rotation.z = t * 0.25;
  };
  return out;
}

/* ── ② 대장간 화덕 ── */
function buildForgeRig(ctx) {
  var out = { flameMats: [], flameBase: [], fireGrp: null, emberMat: null, smokeMat: null, forgeEntry: null, glow1: null, glow2: null, pool: null, poolMat: null, smokeAnchor: null };
  var reg = makeReg(out);
  var smithy = ctx.smithy || ctx.scene.getObjectByName('Blacksmith');
  if (!smithy) return out;
  var stacks = (ctx.flameStacks || []).filter(function (s) { return isDescendant(s, smithy); });
  if (stacks.length) out.fireGrp = stacks[0];
  for (var i = 0; i < stacks.length; i++) {
    var mats = (stacks[i].userData && stacks[i].userData.mats) || [];
    for (var m = 0; m < mats.length; m++) {
      out.flameMats.push(mats[m].uniforms.uIntensity);
      out.flameBase.push(mats[m].uniforms.uIntensity.value);
    }
  }
  /* 불티(화덕 fireGrp 자식 Points) · 연기(smithy 직속 Points) */
  smithy.traverse(function (o) {
    if (!o.isPoints) return;
    if (out.fireGrp && isDescendant(o, out.fireGrp)) { if (!out.emberMat) out.emberMat = o.material; }
    else if (o.parent === smithy) { if (!out.smokeMat) { out.smokeMat = o.material; out.smokeAnchor = o.position.clone(); } }
  });
  /* 화덕 점광 */
  for (var j = 0; j < ctx.lights.length; j++) {
    var L = ctx.lights[j];
    if (L && L.light && Math.abs((L.speed || 0) - 9.1) < 1e-6) { out.forgeEntry = L; break; }
  }
  var g = new THREE.Group(); g.name = 'GrowthForge'; smithy.add(g);
  /* Lv1 — 화덕 앞 불빛 번짐 강화 */
  out.glow1 = mkGlowMat(ctx, 0xff9a46, 0.32);
  var s1 = mkSprite(ctx, out.glow1, 2.4); s1.position.set(-1.4, 0.9, -0.12); g.add(reg(s1, 1));
  /* Lv2 — 불길 후광 + 화덕 앞 바닥 노을빛 + 굴뚝 불티 */
  out.glow2 = mkGlowMat(ctx, 0xffb35c, 0.26);
  var s2 = mkSprite(ctx, out.glow2, 3.4); s2.position.set(-1.4, 1.3, 0.0); g.add(reg(s2, 2));
  var poolMat = new THREE.MeshBasicMaterial({ map: ctx.T.glow, color: 0xff8a3a, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  ctx.track(poolMat); out.poolMat = poolMat;
  var pool = mkMesh(ctx, new THREE.PlaneGeometry(6.0, 5.2), poolMat, -1.4, 0.07, 0.55, -Math.PI / 2, 0, 0);
  pool.renderOrder = 0;
  g.add(reg(pool, 2));
  if (out.smokeAnchor) {
    var topGlow = mkGlowMat(ctx, 0xffa050, 0.3);
    var ts = mkSprite(ctx, topGlow, 1.7); ts.position.set(out.smokeAnchor.x, out.smokeAnchor.y + 0.2, out.smokeAnchor.z); g.add(reg(ts, 2));
  }
  out.apply = function (lv) {
    var fm = lv >= 2 ? 2.15 : (lv >= 1 ? 1.5 : 1);
    for (var i2 = 0; i2 < out.flameMats.length; i2++) out.flameMats[i2].value = out.flameBase[i2] * fm;
    if (out.fireGrp) { var sc = lv >= 2 ? 1.52 : (lv >= 1 ? 1.22 : 1); out.fireGrp.scale.setScalar(sc); }
    if (out.forgeEntry) { out.forgeEntry.base = lv >= 2 ? 44 : (lv >= 1 ? 30 : 20); out.forgeEntry.light.distance = lv >= 2 ? 19 : (lv >= 1 ? 15 : 12); }
    if (out.emberMat && out.emberMat.uniforms && out.emberMat.uniforms.uOpacity) out.emberMat.uniforms.uOpacity.value = lv >= 2 ? 1.8 : (lv >= 1 ? 1.3 : 1.0);
    if (out.smokeMat && out.smokeMat.uniforms && out.smokeMat.uniforms.uOpacity) out.smokeMat.uniforms.uOpacity.value = lv >= 2 ? 0.4 : (lv >= 1 ? 0.3 : 0.22);
    if (out.glow1) out.glow1.opacity = lv >= 1 ? 0.32 : 0;
    if (out.glow2) out.glow2.opacity = lv >= 2 ? 0.26 : 0;
    if (out.poolMat) out.poolMat.opacity = lv >= 2 ? 0.16 : 0;
  };
  return out;
}

/* ── ③ 여관 정비 ── */
function buildInnRig(ctx) {
  var out = { winMats: [], flagMats: [], signMat: null, poolMat: null, light: null, lightEntry: null };
  var reg = makeReg(out);
  var inn = ctx.scene.getObjectByName('Inn');
  if (!inn) return out;
  var g = new THREE.Group(); g.name = 'GrowthInn'; inn.add(g);
  /* Lv1 — 창문 7곳 따뜻한 불빛(앞 1층 2 · 앞 2층 3 · 좌우 1층 각 1) + 간판 광채 */
  var winMat = mkGlowMat(ctx, 0xffb45c, 0.42); out.winMat = winMat;
  var wins = [
    { x: -2.35, y: 1.875, z: 3.18, s: 1.75 }, { x: 2.45, y: 1.875, z: 3.18, s: 1.75 },
    { x: -2.8, y: 4.33, z: 3.44, s: 1.65 }, { x: 0.0, y: 4.33, z: 3.44, s: 1.65 }, { x: 2.8, y: 4.33, z: 3.44, s: 1.65 },
    { x: 4.47, y: 1.875, z: -1.1, s: 1.6 }, { x: -4.47, y: 1.875, z: 0.9, s: 1.6 }
  ];
  for (var i = 0; i < wins.length; i++) {
    var w = wins[i];
    var sp = mkSprite(ctx, winMat, w.s); sp.position.set(w.x, w.y, w.z); g.add(reg(sp, 1));
    out.winMats.push(sp);
  }
  var signMat = mkGlowMat(ctx, 0xffc46a, 0.42); out.signMat = signMat;
  var sg = mkSprite(ctx, signMat, 1.7); sg.position.set(-1.72, 3.15, 3.2); g.add(reg(sg, 1));
  /* Lv2 — 처마 깃발 줄(붉은 천 + 금빛 술) · 문 위 금빛 문장 · 문 앞 등불 + 따뜻한 바닥 풀 */
  var flagRed = ctx.M.clothRed || mkBasicMat(ctx, 0xa3362c, 1);
  var flagGold = mkBasicMat(ctx, 0xe0b258, 1);
  var p2 = new THREE.Group(); p2.name = 'GrowthInnFlags';
  var N = 11;
  for (var k = 0; k < N; k++) {
    var u = k / (N - 1);
    var fx = -3.7 + u * 7.4;
    var sag = Math.sin(u * Math.PI) * 0.22;
    var fy = 3.06 - sag;
    var flag = mkMesh(ctx, new THREE.BoxGeometry(0.24, 0.34, 0.03), k % 2 ? flagGold : flagRed, fx, fy, 3.5, 0, 0, (k % 2 ? 0.06 : -0.06));
    p2.add(flag);
  }
  p2.add(mkMesh(ctx, new THREE.BoxGeometry(7.8, 0.035, 0.035), ctx.M.rope || ctx.M.beam, 0, 3.22, 3.5));
  g.add(reg(p2, 2));
  /* 문 위 금빛 문장 */
  var emblem = mkMesh(ctx, new THREE.CircleGeometry(0.32, 20), mkBasicMat(ctx, 0xf2c96b, 0.95), 0, 2.82, 3.06);
  g.add(reg(emblem, 2));
  /* 문 앞 등불 후광 + 점광 + 바닥 풀 */
  var doorGlowMat = mkGlowMat(ctx, 0xffbf6a, 0.5);
  var dg = mkSprite(ctx, doorGlowMat, 2.1); dg.position.set(1.02, 2.4, 3.35); g.add(reg(dg, 2));
  var poolMat = new THREE.MeshBasicMaterial({ map: ctx.T.glow, color: 0xffb45c, transparent: true, opacity: 0.15, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  ctx.track(poolMat); out.poolMat = poolMat;
  var pool = mkMesh(ctx, new THREE.PlaneGeometry(5.4, 4.2), poolMat, 0.4, 0.08, 4.2, -Math.PI / 2, 0, 0); pool.renderOrder = 0;
  g.add(reg(pool, 2));
  var pl = new THREE.PointLight(0xffbe6c, 0, 12.5, 1.9); pl.position.set(0.5, 2.7, 4.5); g.add(pl);
  out.light = pl;
  out.lightEntry = addTownLight(ctx, pl, 0, 8.2, 2.2, 0.1);
  out.apply = function (lv) {
    if (out.winMat) out.winMat.opacity = lv >= 2 ? 0.62 : (lv >= 1 ? 0.42 : 0);
    if (out.signMat) out.signMat.opacity = lv >= 2 ? 0.66 : (lv >= 1 ? 0.42 : 0);
    if (out.poolMat) out.poolMat.opacity = lv >= 2 ? 0.15 : 0;
    if (out.lightEntry) out.lightEntry.base = lv >= 2 ? 9 : 0;
    if (out.light) out.light.visible = lv >= 2;
  };
  return out;
}

/* ── ④ 동쪽 목책 · 망루 ── */
function palisadeRadiusLocal(phi) {
  var r = 1 / Math.hypot(Math.cos(phi) / 19.5, Math.sin(phi) / 18.5);
  var t = (phi - 0.58) / 0.26;
  return r + ((t > -1 && t < 1) ? 4.6 * (0.5 + 0.5 * Math.cos(t * Math.PI)) : 0);
}
function sampleGround(town, x, z) {
  try { if (town && town.getTerrainHeight) return town.getTerrainHeight(x, z); } catch (e) {}
  try { var W = world(); if (W && W.groundY) return W.groundY(x, z); } catch (e2) {}
  return 0;
}
function buildEastWallRig(ctx, town) {
  var out = { gate: null, towers: [], gateMat: null, beaconMat: null, bannerMeshes: [], lightEntry: null, light: null, poolMat: null };
  var reg = makeReg(out);
  var gate = null;
  try {
    var gates = (town && town.safeZone && town.safeZone.gates) || [];
    for (var i = 0; i < gates.length; i++) if (gates[i].id === 'east') { gate = gates[i]; break; }
  } catch (e) { gate = null; }
  if (!gate) return out;
  out.gate = { x: gate.x, z: gate.z, phi: gate.phi, R: gate.R, halfW: gate.halfW, dirX: gate.dirX, dirZ: gate.dirZ };
  var gx = gate.x, gz = gate.z, dx = gate.dirX, dz = gate.dirZ;
  var tx = -dz, tz = dx;                 /* 목책 접선 */
  var gy = sampleGround(town, gx, gz);
  var root = new THREE.Group(); root.name = 'GrowthEastWall';
  ctx.scene.add(root);
  var rnd = rng32(0xea57);

  /* 망루 두 기 위치 (모듈 buildPalisade 와 같은 식) */
  for (var sgn = -1; sgn <= 1; sgn += 2) {
    var tp = gate.phi + sgn * (gate.halfW + 1.9) / gate.R;
    var rr = palisadeRadiusLocal(tp) + 1.75;
    var wxp = Math.cos(tp) * rr, wzp = -0.5 + Math.sin(tp) * rr;
    out.towers.push({ x: wxp, z: wzp, y: sampleGround(town, wxp, wzp), phi: tp });
  }

  /* Lv1 — 동쪽 문 화로 2기 + 붉은 깃발 + 바깥 말뚝 방벽 10본 + 망루 불빛 2기 */
  var p1 = new THREE.Group(); p1.name = 'GrowthEastGateLv1';
  var iron = ctx.M.ironDark || ctx.M.iron;
  var wood = ctx.M.timber || ctx.M.beam;
  var red = ctx.M.clothRed || mkBasicMat(ctx, 0xa3362c, 1);
  var gold = ctx.M.brass || mkBasicMat(ctx, 0xd8ab52, 1);
  var coalMat = mkBasicMat(ctx, 0xff8a3c, 1);
  out.gateMat = mkGlowMat(ctx, 0xffa64a, 0.55);
  var braziers = [];
  for (var s2 = -1; s2 <= 1; s2 += 2) {
    var bx = gx + tx * s2 * (gate.halfW + 1.35) - dx * 1.35;
    var bz = gz + tz * s2 * (gate.halfW + 1.35) - dz * 1.35;
    var by = sampleGround(town, bx, bz);
    braziers.push({ x: bx, z: bz });
    var br = new THREE.Group(); br.position.set(bx, by, bz);
    br.add(mkMesh(ctx, new THREE.CylinderGeometry(0.34, 0.24, 0.26, 12), iron, 0, 1.0, 0));
    for (var l = 0; l < 3; l++) { var la = (l / 3) * Math.PI * 2 + 0.4; br.add(mkMesh(ctx, new THREE.CylinderGeometry(0.035, 0.045, 1.0, 6), iron, Math.cos(la) * 0.3, 0.5, Math.sin(la) * 0.3, Math.cos(la) * 0.22, 0, -Math.sin(la) * 0.22)); }
    br.add(mkMesh(ctx, new THREE.DodecahedronGeometry(0.2, 0), coalMat, 0, 1.16, 0));
    var bs = mkSprite(ctx, out.gateMat, 1.9); bs.position.set(0, 1.45, 0); br.add(bs);
    p1.add(br);
  }
  /* 문 위 붉은 깃발 2기 (아치 들보 아래) */
  var faceRy = Math.atan2(dx, dz);
  for (var s3 = -1; s3 <= 1; s3 += 2) {
    var fx = gx + tx * s3 * gate.halfW * 0.52 + dx * 0.1;
    var fz = gz + tz * s3 * gate.halfW * 0.52 + dz * 0.1;
    var flag = mkMesh(ctx, new THREE.BoxGeometry(0.5, 1.18, 0.04), red, fx, gy + 3.08, fz, 0, faceRy, 0);
    p1.add(flag);
    p1.add(mkMesh(ctx, new THREE.CylinderGeometry(0.025, 0.025, 0.66, 8), gold, fx, gy + 3.74, fz, 0, faceRy, Math.PI / 2));
    out.bannerMeshes.push(flag);
  }
  /* 바깥 말뚝 방벽 10본 (문 좌우 바깥쪽 · 길은 비운다) */
  var stakeGeo = new THREE.ConeGeometry(0.1, 1.05, 6);
  ctx.track(stakeGeo);
  var stakes1 = [];
  for (var sd = -1; sd <= 1; sd += 2) {
    for (var q = 0; q < 5; q++) {
      var along = 3.3 + (q % 2) * 0.75 + rnd() * 0.25;
      var lat = sd * (gate.halfW + 0.9 + q * 0.62 + rnd() * 0.2);
      var sx = gx + dx * along + tx * lat, sz = gz + dz * along + tz * lat;
      var sy = sampleGround(town, sx, sz);
      var st = mkMesh(ctx, stakeGeo, wood, sx, sy + 0.5, sz, 0, rnd() * Math.PI, sd * 0.42);
      p1.add(st); stakes1.push(st);
    }
  }
  root.add(reg(p1, 1));

  /* 망루 불빛 2기(1단계) — 망루 마루 등롱 글로우 + 불티 빛 */
  out.towerMats = mkGlowMat(ctx, 0xffb050, 0.45);
  out.towerBase = mkGlowMat(ctx, 0xff8a3c, 0.5);
  for (var t = 0; t < out.towers.length; t++) {
    var tw = out.towers[t];
    var ts1 = mkSprite(ctx, out.towerMats, 2.6); ts1.position.set(tw.x, tw.y + 5.6, tw.z); root.add(reg(ts1, 1));
    var base = new THREE.Group(); base.position.set(tw.x, tw.y + 4.4, tw.z); root.add(reg(base, 1));
    base.add(mkMesh(ctx, new THREE.CylinderGeometry(0.3, 0.22, 0.28, 10), iron, 0, 0.14, 0));
    base.add(mkMesh(ctx, new THREE.DodecahedronGeometry(0.17, 0), coalMat, 0, 0.34, 0));   /* 망루 마루 위 화로 불씨 */
    var ts0 = mkSprite(ctx, out.towerBase, 1.7); ts0.position.set(0, 0.56, 0); base.add(ts0);
  }

  /* Lv2 — 봉화(망루 꼭대기 불길) + 큰 깃발 2기 + 철갑 말뚝 8본 + 금빛 문장 + 따뜻한 빛 풀 */
  var p2 = new THREE.Group(); p2.name = 'GrowthEastGateLv2';
  out.beaconMat = mkGlowMat(ctx, 0xff9a3c, 0.6);
  out.beaconCoreMat = mkGlowMat(ctx, 0xffe2a0, 0.55);
  for (var t2 = 0; t2 < out.towers.length; t2++) {
    var tw2 = out.towers[t2];
    var bc = mkSprite(ctx, out.beaconMat, 3.6); bc.position.set(tw2.x, tw2.y + 5.75, tw2.z); root.add(reg(bc, 2));
    var bc2 = mkSprite(ctx, out.beaconCoreMat, 1.9); bc2.position.set(tw2.x, tw2.y + 5.75, tw2.z); root.add(reg(bc2, 2));
    var pole = new THREE.Group(); pole.position.set(tw2.x, tw2.y + 5.0, tw2.z); root.add(reg(pole, 2));
    pole.add(mkMesh(ctx, new THREE.CylinderGeometry(0.3, 0.24, 0.3, 10), iron, 0, 1.05, 0));
    pole.add(mkMesh(ctx, new THREE.DodecahedronGeometry(0.22, 0), coalMat, 0, 1.26, 0));
  }
  /* 문 기둥 큰 세로 깃발 2기 + 문 위 금빛 문장 */
  for (var s4 = -1; s4 <= 1; s4 += 2) {
    var bfx = gx + tx * s4 * (gate.halfW + 0.02) + dx * 0.16;
    var bfz = gz + tz * s4 * (gate.halfW + 0.02) + dz * 0.16;
    p2.add(mkMesh(ctx, new THREE.BoxGeometry(0.62, 2.3, 0.05), red, bfx, gy + 2.75, bfz, 0, faceRy, 0));
    p2.add(mkMesh(ctx, new THREE.BoxGeometry(0.68, 0.12, 0.06), gold, bfx, gy + 3.94, bfz, 0, faceRy, 0));
    p2.add(mkMesh(ctx, new THREE.BoxGeometry(0.68, 0.1, 0.06), gold, bfx, gy + 1.58, bfz, 0, faceRy, 0));
  }
  var crest = mkMesh(ctx, new THREE.CircleGeometry(0.4, 22), mkBasicMat(ctx, 0xf2c96b, 0.95), gx + dx * 0.32, gy + 4.52, gz + dz * 0.32, 0, faceRy, 0);
  p2.add(crest);
  /* 바깥 철갑 말뚝 8본 (2단계 — 더 멀리 · 촘촘히) */
  var rnd2 = rng32(0xbeef);
  for (var sd2 = -1; sd2 <= 1; sd2 += 2) {
    for (var q2 = 0; q2 < 4; q2++) {
      var along2 = 5.2 + (q2 % 2) * 0.8 + rnd2() * 0.25;
      var lat2 = sd2 * (gate.halfW + 0.45 + q2 * 0.62 + rnd2() * 0.2);
      var sx2 = gx + dx * along2 + tx * lat2, sz2 = gz + dz * along2 + tz * lat2;
      var sy2 = sampleGround(town, sx2, sz2);
      p2.add(mkMesh(ctx, stakeGeo, wood, sx2, sy2 + 0.55, sz2, 0, rnd2() * Math.PI, sd2 * 0.5));
    }
  }
  /* 문 앞 따뜻한 빛 풀 + 점광 1기 */
  var poolMat = new THREE.MeshBasicMaterial({ map: ctx.T.glow, color: 0xffa64a, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  ctx.track(poolMat); out.poolMat = poolMat;
  var pool = mkMesh(ctx, new THREE.PlaneGeometry(7.5, 7.5), poolMat, gx - dx * 1.0, gy + 0.06, gz - dz * 1.0, -Math.PI / 2, 0, 0); pool.renderOrder = 0;
  p2.add(pool);
  root.add(reg(p2, 2));
  var pl = new THREE.PointLight(0xffa650, 0, 15, 1.9); pl.position.set(gx - dx * 1.2, gy + 3.4, gz - dz * 1.2); root.add(pl);
  out.light = pl; out.lightEntry = addTownLight(ctx, pl, 0, 7.9, 0.4, 0.16);
  /* 스폰 제외 원 (WORLD.colliders — 몬스터 스폰 검증 전용 · 플레이어 충돌과 무관) */
  braziers.forEach(function (b) { RIG.colliders.push({ x: b.x, z: b.z, r: 0.55 }); });
  out.apply = function (lv) {
    if (out.gateMat) out.gateMat.opacity = lv >= 1 ? 0.55 : 0;
    if (out.towerMats) out.towerMats.opacity = lv >= 1 ? 0.45 : 0;
    if (out.towerBase) out.towerBase.opacity = lv >= 1 ? 0.5 : 0;
    if (out.beaconMat) out.beaconMat.opacity = lv >= 2 ? 0.6 : 0;
    if (out.beaconCoreMat) out.beaconCoreMat.opacity = lv >= 2 ? 0.55 : 0;
    if (out.poolMat) out.poolMat.opacity = lv >= 2 ? 0.16 : 0;
    if (out.lightEntry) out.lightEntry.base = lv >= 2 ? 13 : 0;
    if (out.light) out.light.visible = lv >= 2;
  };
  return out;
}

/* ── ⑤ 모닥불 성소 ── */
function buildShrineRig(ctx) {
  var out = { flameMats: [], flameBase: [], fireGrp: null, emberMat: null, fireEntry: null, poolMat: null, ringMesh: null, pillarMats: [], runeMat: null, stoneGroup: null };
  var reg = makeReg(out);
  var cf = ctx.campfire; if (!cf) return out;
  var stacks = (ctx.flameStacks || []).filter(function (s) { return isDescendant(s, cf); });
  if (stacks.length) out.fireGrp = stacks[0];
  for (var i = 0; i < stacks.length; i++) {
    var mats = (stacks[i].userData && stacks[i].userData.mats) || [];
    for (var m = 0; m < mats.length; m++) { out.flameMats.push(mats[m].uniforms.uIntensity); out.flameBase.push(mats[m].uniforms.uIntensity.value); }
  }
  cf.traverse(function (o) {
    if (o.isPoints && !out.emberMat && out.fireGrp && isDescendant(o, out.fireGrp)) out.emberMat = o.material;
    if (o.isMesh && !out.poolMat && o.material && o.material.isMeshBasicMaterial && o.material.blending === THREE.AdditiveBlending && o.material.color && o.material.color.getHex() === 0xff8a3a) out.poolMat = o.material;
  });
  for (var j = 0; j < ctx.lights.length; j++) {
    var L = ctx.lights[j];
    if (L && L.light && Math.abs((L.speed || 0) - 9.3) < 1e-6) { out.fireEntry = L; break; }
  }
  var g = new THREE.Group(); g.name = 'GrowthShrine'; cf.add(g);

  /* Lv1 — 돌 테두리(여신 성소 쪽은 열어 둔다: 각도 -0.55 ~ 0.2 비움) + 룬돌 4 */
  var stG = new THREE.Group(); stG.name = 'GrowthShrineStones'; g.add(reg(stG, 1));
  out.stoneMatRim = mkBasicMat(ctx, 0xffb45c, 0.95);
  var N = 18, placed = 0;
  for (var k = 0; k < N; k++) {
    var a = (k / N) * Math.PI * 2;
    if (a > Math.PI * 2 - 0.55 || a < 0.2) continue;     /* 여신 성소 방향(≈ -0.155) 개방 */
    var rx = Math.cos(a) * 1.1, rz = Math.sin(a) * 1.1;
    var sm = mkMesh(ctx, new THREE.DodecahedronGeometry(0.2, 0), (k % 2 ? ctx.M.stoneLight : ctx.M.stone) || ctx.M.stone, rx, 0.14, rz, k * 0.3, k * 0.7, 0);
    sm.scale.set(1.15, 0.72, 0.95);
    stG.add(sm);
    placed++;
  }
  out.stoneCount = placed;
  /* 룬 꺼진 돌 4개 — 노란 호박빛 */
  for (var r = 0; r < 4; r++) {
    var ra = (r / 4) * Math.PI * 2 + 0.9;
    var rrx = Math.cos(ra) * 1.1, rrz = Math.sin(ra) * 1.1;
    stG.add(mkMesh(ctx, new THREE.OctahedronGeometry(0.07, 0), out.stoneMatRim, rrx, 0.34, rrz));
  }
  /* Lv2 — 금빛 룬 고리 + 등롱 네 기 */
  var p2 = new THREE.Group(); p2.name = 'GrowthShrineLv2'; g.add(reg(p2, 2));
  var ringMat = mkBasicMat(ctx, 0xffd27a, 0.34, true);
  ringMat.side = THREE.DoubleSide;
  out.ringMesh = mkMesh(ctx, new THREE.RingGeometry(1.26, 1.4, 56), ringMat, 0, 0.03, 0, -Math.PI / 2, 0, 0);
  out.ringMesh.renderOrder = 1;
  p2.add(out.ringMesh);
  var iron = ctx.M.ironDark || ctx.M.iron;
  var angles = [1.15, 2.75, 4.35, 5.45];
  out.pillarMats = [];
  for (var p = 0; p < angles.length; p++) {
    var pa = angles[p];
    var px = Math.cos(pa) * 1.62, pz = Math.sin(pa) * 1.62;
    var pg = new THREE.Group(); pg.position.set(px, 0, pz);
    pg.add(mkMesh(ctx, new THREE.CylinderGeometry(0.07, 0.11, 1.15, 8), ctx.M.stone || ctx.M.stoneDark, 0, 0.575, 0));
    pg.add(mkMesh(ctx, new THREE.BoxGeometry(0.24, 0.28, 0.24), ctx.M.lanternGlass || mkBasicMat(ctx, 0xffc46a, 1), 0, 1.32, 0));
    pg.add(mkMesh(ctx, new THREE.ConeGeometry(0.22, 0.18, 4), iron, 0, 1.56, 0, 0, Math.PI / 4, 0));
    var pm = mkGlowMat(ctx, 0xffc46a, 0.5); out.pillarMats.push(pm);
    var ps = mkSprite(ctx, pm, 1.35); ps.position.set(0, 1.36, 0); pg.add(ps);
    p2.add(pg);
  }
  out.apply = function (lv) {
    var fm = lv >= 2 ? 1.32 : (lv >= 1 ? 1.12 : 1);
    for (var i2 = 0; i2 < out.flameMats.length; i2++) out.flameMats[i2].value = out.flameBase[i2] * fm;
    if (out.fireEntry) { out.fireEntry.base = lv >= 2 ? 33 : (lv >= 1 ? 28 : 24); out.fireEntry.light.distance = lv >= 2 ? 17.5 : (lv >= 1 ? 15.8 : 15); }
    if (out.emberMat && out.emberMat.uniforms && out.emberMat.uniforms.uOpacity) out.emberMat.uniforms.uOpacity.value = lv >= 2 ? 1.3 : (lv >= 1 ? 1.12 : 1);
    if (out.poolMat) out.poolMat.opacity = lv >= 2 ? 0.3 : (lv >= 1 ? 0.26 : 0.22);
    if (out.stoneMatRim) out.stoneMatRim.opacity = lv >= 1 ? 0.95 : 0;
    for (var q = 0; q < out.pillarMats.length; q++) out.pillarMats[q].opacity = lv >= 2 ? 0.55 : 0;
  };
  out.anim = function (t) { if (out.ringMesh) out.ringMesh.rotation.z = -t * 0.22; };
  return out;
}

/* ── 마을 준비 완료 → 복구 리그 조립 ── */
function buildRig(town) {
  if (RIG.ready || !town) return;
  try {
    var ctx = town.context || {};
    if (!ctx.scene || !ctx.T || !ctx.M) return;
    RIG.town = town;
    var rigs = {};
    try { rigs.well_lamp = buildWellLampRig(ctx); } catch (e1) { RIG.errors.push('well_lamp:' + String(e1 && e1.message || e1)); }
    try { rigs.forge = buildForgeRig(ctx); } catch (e2) { RIG.errors.push('forge:' + String(e2 && e2.message || e2)); }
    try { rigs.inn = buildInnRig(ctx); } catch (e3) { RIG.errors.push('inn:' + String(e3 && e3.message || e3)); }
    try { rigs.east_wall = buildEastWallRig(ctx, town); } catch (e4) { RIG.errors.push('east_wall:' + String(e4 && e4.message || e4)); }
    try { rigs.shrine = buildShrineRig(ctx); } catch (e5) { RIG.errors.push('shrine:' + String(e5 && e5.message || e5)); }
    RIG.rigs = rigs;
    RIG.ctx = ctx;
    RIG.ready = true;
    /* 스폰 제외 원 등록(WORLD.colliders — 몬스터 스폰 검증 전용) */
    try {
      var W = world();
      if (W && Array.isArray(W.colliders)) {
        RIG.colliders.forEach(function (c) { W.colliders.push({ x: c.x, z: c.z, r: c.r, growth: true }); });
      }
    } catch (e6) { /* noop */ }
    applyVisuals();
  } catch (e) { RIG.errors.push('build:' + String(e && e.message || e)); }
}

function applyVisuals() {
  if (!RIG.ready || !RIG.rigs) return;
  Object.keys(RIG.rigs).forEach(function (id) {
    var r = RIG.rigs[id];
    if (!r) return;
    setPartVis(r, levelOf(id));
    if (typeof r.apply === 'function') { try { r.apply(levelOf(id)); } catch (e) { RIG.errors.push('apply:' + id + ':' + String(e && e.message || e)); } }
  });
}

function setPartVis(rig, lv) {
  if (!rig || !rig.__parts) return;
  for (var i = 0; i < rig.__parts.length; i++) {
    var p = rig.__parts[i];
    p.obj.visible = lv >= p.min;
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   자동 복구(퀘스트 단계) · 기부
   ═══════════════════════════════════════════════════════════════════════════ */
var _lastStage = -1;

function pushLog(kind, id, lv, cost) {
  STATE.log.push({ t: Date.now(), kind: kind, id: id, lv: lv, cost: cost || null });
  if (STATE.log.length > 40) STATE.log = STATE.log.slice(-40);
}

function syncAuto(silent) {
  var stage = stageNow();
  var changed = [];
  FACILITIES.forEach(function (f) {
    var cur = levelOf(f.id);
    for (var i = cur; i < MAX_LEVEL; i++) {
      var def = f.levels[i];
      if (stage >= def.autoStage) {
        STATE.levels[f.id] = i + 1;
        pushLog('quest', f.id, i + 1, null);
        changed.push(f.name + ' — ' + def.name);
        cur = i + 1;
      } else break;
    }
  });
  if (changed.length) {
    saveState();
    applyVisuals();
    if (!silent) {
      if (changed.length <= 2) changed.forEach(function (c) { toast('마을 복구 — ' + c); });
      else toast('마을 복구 — 여정이 나아지자 마을 시설 ' + changed.length + '곳이 한꺼번에 되살아났다');
      sfx('quest');
    }
    if (UI.open) renderPanel();
    return changed.length;
  }
  return 0;
}

function canDonateInfo(id) {
  var f = FAC_BY_ID[id];
  if (!f) return { ok: false, reason: 'unknown' };
  var nx = nextLevelOf(id);
  if (!nx) return { ok: false, reason: 'complete' };
  var S = a1() && a1().S ? a1().S : null;
  if (!S) return { ok: false, reason: 'no-player' };
  var gold = S.gold || 0, mats = S.mats || {};
  var lackGold = Math.max(0, nx.cost.gold - gold);
  var lackMats = [];
  Object.keys(nx.cost.mats).forEach(function (k) { var need = nx.cost.mats[k], have = mats[k] | 0; if (have < need) lackMats.push({ mat: k, name: MAT_LABEL[k] || k, need: need, have: have }); });
  var ok = lackGold === 0 && lackMats.length === 0;
  return { ok: ok, reason: ok ? 'ok' : 'insufficient', id: id, level: levelOf(id) + 1, cost: nx.cost, next: nx.name, lackGold: lackGold, lackMats: lackMats };
}

var _donateLock = 0;
function donate(id) {
  var A = a1();
  if (!A || !A.S) return { ok: false, reason: 'no-player' };
  try { if (A.S.dead) return { ok: false, reason: 'dead' }; } catch (e) {}
  syncAuto(true);
  var info = canDonateInfo(id);
  if (!info.ok) {
    if (info.reason === 'complete') toast('이 시설은 이미 완성 단계다');
    else if (info.reason === 'insufficient') toast('기부 재료가 모자라다 — ' + (info.lackGold ? '골드 ' + info.lackGold + ' 부족' : '') + (info.lackGold && info.lackMats.length ? ' · ' : '') + (info.lackMats.length ? info.lackMats.map(function (m) { return m.name + ' ' + (m.need - m.have) + '개 부족'; }).join(' · ') : ''));
    sfx('ui');
    return info;
  }
  var now = Date.now();
  if (now - _donateLock < 600) return { ok: false, reason: 'throttled' };      /* 중복 클릭 가드(연타·이중 기부 방지 — 느린 기기 포함 0.6초) */
  _donateLock = now;

  var S = A.S;
  var c = info.cost;
  S.gold = Math.max(0, (S.gold || 0) - c.gold);
  STATE.donated.gold = (STATE.donated.gold | 0) + c.gold;
  Object.keys(c.mats).forEach(function (k) {
    S.mats[k] = Math.max(0, (S.mats[k] | 0) - c.mats[k]);
    STATE.donated.mats[k] = (STATE.donated.mats[k] | 0) + c.mats[k];
  });
  var f = FAC_BY_ID[id];
  var lv = levelOf(id) + 1;
  STATE.levels[id] = lv;
  pushLog('donate', id, lv, { gold: c.gold, mats: c.mats });
  saveState();
  applyVisuals();
  if (UI.open) renderPanel();
  sfx('gold');
  var def = f.levels[lv - 1];
  toast('마을 복구 — ' + f.name + ' Lv.' + lv + ' 「' + def.name + '」 · ' + c.gold + ' G 기부');
  try { if (A.updateHud) A.updateHud(); } catch (e2) {}
  try { if (A.saveNow) A.saveNow(); } catch (e3) {}
  return { ok: true, id: id, level: lv, name: def.name, cost: c };
}

/* QA/직접 설정 — 시각·저장 함께 반영 */
function setLevel(id, lv, opts) {
  if (!FAC_BY_ID[id]) return false;
  STATE.levels[id] = clampInt(lv, 0, MAX_LEVEL);
  if (!opts || opts.save !== false) saveState();
  applyVisuals();
  if (UI.open) renderPanel();
  return true;
}
function setAllLevels(lv, opts) {
  FACILITIES.forEach(function (f) { STATE.levels[f.id] = clampInt(lv, 0, MAX_LEVEL); });
  if (!opts || opts.save !== false) saveState();
  applyVisuals();
  if (UI.open) renderPanel();
  return true;
}
function resetAll() {
  STATE = freshState();
  try { if (win.localStorage) win.localStorage.removeItem(STORAGE_KEY); } catch (e) {}
  applyVisuals();
  if (UI.open) renderPanel();
  return true;
}

/* ═══════════════════════════════════════════════════════════════════════════
   입력 차단(패널 열림 중) · 루프
   ═══════════════════════════════════════════════════════════════════════════ */
function onKey(e) {
  if (!UI.open) return;
  var code = e.code || '';
  if (code === 'Escape' || (code === 'KeyE' && !e.repeat)) {
    closePanel();
    e.preventDefault(); e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    return;
  }
  /* 패널이 열린 동안 이동·공격·다른 상호작용 입력을 막는다 */
  e.preventDefault();
  if (e.stopImmediatePropagation) e.stopImmediatePropagation();
}

var _raf = 0, _lastT = 0, _t = 0, _logicT = 0, _bootChecked = false;
function loop(now) {
  _raf = 0;
  if (!win.Act1VillageGrowth) return;
  try {
    var A = a1();
    if (A && A.booted) {
      if (!_bootChecked) {
        _bootChecked = true;
        /* ?mode=new(새로 시작하기) — 모듈 평가 뒤에야 BOOT_MODE 가 확정되므로 부팅 직후 한 번 더 확인해 초기화 */
        try {
          if (bootModeNow() === 'new' && (totalDone() > 0 || (STATE.donated && STATE.donated.gold > 0))) {
            STATE = freshState();
            try { if (win.localStorage) win.localStorage.removeItem(STORAGE_KEY); } catch (e0) {}
            applyVisuals(); if (UI.open) renderPanel();
          }
        } catch (e1) {}
      }
      if (!UI.built) { injectCss(); ensurePanel(); }
      if (!RIG.ready) { var tw = townNow(); if (tw) buildRig(tw); }
      if (RIG.ready) {
        var dt = Math.min(0.05, Math.max(0.001, (now - _lastT) / 1000));
        _t += dt;
        var outdoor = A.mode === 'outdoor';
        if (outdoor) {
          Object.keys(RIG.rigs).forEach(function (id) { var r = RIG.rigs[id]; if (r && typeof r.anim === 'function') { try { r.anim(_t); } catch (e) {} } });
        }
        _logicT += dt;
        if (_logicT >= 0.5) {
          _logicT = 0;
          var stg = stageNow();
          if (stg !== _lastStage) {
            if (_lastStage >= 0) syncAuto(false); else syncAuto(true);
            _lastStage = stg;
          }
          if (UI.open) {
            if (A.mode !== 'outdoor' && A.mode !== 'chief' && A.mode !== 'indoor') closePanel();
            else renderPanel();        /* 골드·재료 실시간 갱신 */
          }
          /* 메뉴 팝오버 열림 감지(팝오버가 새로 그려질 때 버튼 재주입) */
          var ms = A.menuState ? A.menuState() : null;
          if (ms && ms.open === 'menu') kickMenuBtn();
        }
      }
    }
  } catch (e) { RIG.errors.push('loop:' + String(e && e.message || e)); }
  _lastT = now;
  _raf = requestAnimationFrame(loop);
}

function boot() {
  if (!doc) return;
  loadState();
  injectCss();
  ensurePanel();
  win.addEventListener('keydown', onKey, true);
  /* 메뉴 버튼 주입 — a1MenuPop 은 부트 중 만들어진다 */
  var tries = 0;
  var timer = setInterval(function () {
    tries++;
    injectMenuButton();
    injectInnTalkButton();
    if (doc.getElementById('a1MenuPop') && doc.getElementById('npcTalkActions')) clearInterval(timer);
    if (tries > 200) clearInterval(timer);
  }, 300);
  _lastT = performance.now();
  if (!_raf) _raf = requestAnimationFrame(loop);
}

/* ═══════════════════════════════════════════════════════════════════════════
   공개 API
   ═══════════════════════════════════════════════════════════════════════════ */
function info() {
  var levels = {};
  FACILITIES.forEach(function (f) { levels[f.id] = { level: levelOf(f.id), label: levelLabelOf(f.id, levelOf(f.id)), max: MAX_LEVEL, next: nextLevelOf(f.id) ? nextLevelOf(f.id).name : null }; });
  var partsVis = {};
  if (RIG.rigs) Object.keys(RIG.rigs).forEach(function (id) { var r = RIG.rigs[id]; partsVis[id] = (r && r.__parts) ? r.__parts.filter(function (p) { return p.obj.visible; }).length : 0; });
  return {
    module: MODULE_ID, version: MODULE_VERSION, ready: RIG.ready, errors: RIG.errors.slice(),
    stage: stageNow(), totalDone: totalDone(), totalSteps: TOTAL_STEPS,
    levels: levels, partsVisible: partsVis,
    panelOpen: UI.open, storageKey: STORAGE_KEY, saved: !!(win.localStorage && win.localStorage.getItem(STORAGE_KEY)),
    lightCount: (RIG.rigs ? Object.keys(RIG.rigs).reduce(function (n, k) { var r = RIG.rigs[k]; return n + (r && r.lightEntry ? 1 : 0); }, 0) : 0),
    errorsCount: RIG.errors.length
  };
}
function placeInfo() {
  var out = { well: null, forge: null, inn: null, eastGate: null, towers: null, shrine: null, merchantNotHere: true };
  try {
    if (RIG.rigs && RIG.rigs.east_wall) { out.eastGate = RIG.rigs.east_wall.gate; out.towers = RIG.rigs.east_wall.towers; }
  } catch (e) {}
  try {
    out.shrine = { stoneCount: RIG.rigs && RIG.rigs.shrine ? RIG.rigs.shrine.stoneCount : 0 };
  } catch (e2) {}
  try {
    if (RIG.rigs && RIG.rigs.well_lamp) out.well = { lampLights: RIG.rigs.well_lamp.lampEntries.length };
  } catch (e3) {}
  return out;
}

const API = {
  MODULE_ID, MODULE_VERSION, STORAGE_KEY, FACILITIES, MAT_LABEL, MAX_LEVEL, TOTAL_STEPS,
  info: info, placeInfo: placeInfo,
  state: function () { return JSON.parse(JSON.stringify(STATE)); },
  stage: stageNow,
  nextInfo: function (id) { var nx = nextLevelOf(id); return nx ? JSON.parse(JSON.stringify(nx)) : null; },
  canDonate: canDonateInfo,
  donate: donate,
  setLevel: setLevel, setAllLevels: setAllLevels, reset: resetAll,
  syncAuto: function () { return syncAuto(false); },
  refreshVisuals: applyVisuals,
  open: openPanel, close: closePanel, isOpen: function () { return UI.open; },
  render: renderPanel,
  /* 내부 참조(QA) */
  _rig: RIG
};

if (typeof window !== 'undefined') {
  window.Act1VillageGrowth = API;
  try { window.dispatchEvent(new CustomEvent('act1-village-growth-ready')); } catch (e) {}
}

export default API;

/* ── 부팅 ── */
if (doc) {
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else boot();
}
