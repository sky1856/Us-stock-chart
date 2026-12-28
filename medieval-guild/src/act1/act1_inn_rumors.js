/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_inn_rumors.js
 *   #19 여관 소문 & 떠돌이 상인
 *
 *   ① 여관 소문 — 여관 주인 헬레나의 대화창에 [여관 소문 듣기] 버튼을 더해,
 *      1막 퀘스트 진행 단계에 맞춘 소문 5~6종을 순환해 들려준다.
 *      (세계관 · 들짐승 · 보스 · 숨은 비밀상자 · 아덴성 왕 실종 단서 — 100% 한글 · "몹" 대신 "들짐승")
 *      AI 호출 0 · 오프라인 로컬 표 · 외부 URL 0.
 *   ② 떠돌이 상인 — 고향 마을 광장 남서쪽 가로등 곁(-6.6, 4.4)에 상인 NPC 3D 실배치.
 *      · Batch 17 기존 NPC .glb 재사용(b17-npc-plague-doctor-sf3d.glb) — 2D 누끼 0건 · 새 .glb 생성 0.
 *      · 1막 기준 소모품(생명력 물약 · 마나 물약) · 강화 재료(녹슨 철조각 · 거친 가죽) · 일반~고급 장비(매일 순환)
 *      · #85 (2026-12-29) — 세로 목록 → 공통 등급별 유리광 격자 카드(act1_item_tile.css .a1-itile)
 *        + 하단 선택 바(선택 장비 착용 대비 비교 '공격력 +36 · 현재 +6 (+30 ↑)') · 100% 한글
 *        · 가끔 희귀 장비(하루 1점 한정) 4~6종 판매.
 *      · 현재 골드(S.gold) 연동 · 잔액 부족 가드 · 중복 구매 가드(이미 보유 장비 · 연타 방지 · 희귀 품절).
 *      · 기존 HUD 톤(다크 에스프레소 + 앤틱 골드) UI 패널 · 상점 구매는 실제 S.gold / S.potions / S.mats /
 *        A1.qaGrantCatalog(id) 경로로 반영 + A1.updateHud() + 자동 저장.
 *
 *  · 신규 모듈(ES module · Three r169 = act1_hometown_darkengine.js 와 같은 벤더 인스턴스).
 *    기존 파일 무수정 — 마을 다크엔진 씬(town.getScene())에 상인 피벗·소품만 추가한다.
 *  · 여관 주인 대화창 버튼은 #npcTalkActions DOM 관찰(MutationObserver)로 재렌더마다 재주입.
 *  · 저장(전용 안전 키): `darksalt_act1.inn_rumors_v1` — 읽은 소문 · 순환 위치 · 상점 구매 기록.
 *    `?mode=new`(새로 시작하기) 이면 초기화.
 *  · QA/디버그: window.Act1InnRumors (info · rumorState · openRumors · nextRumor · closeRumors ·
 *    openShop · closeShop · offers · buyOffer · shopState · setForceRare).
 * ========================================================================== */
import * as THREE from '../../vendor/three/three.module.min.js';
import { GLTFLoader } from '../../vendor/three/addons/loaders/GLTFLoader.js';

export const MODULE_ID = 'act1_inn_rumors';
export const MODULE_VERSION = '1.1.0';
export const STORAGE_KEY = 'darksalt_act1.inn_rumors_v1';

const win = (typeof window !== 'undefined') ? window : {};
const doc = (typeof document !== 'undefined') ? document : null;

function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function smooth01(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
function a1() { return win.A1 || null; }
function world() { return win.Act1World || null; }
function townNow() { var W = world(); var v = W && W.village; return (v && v.town && v.ready) ? v.town : null; }

/* ═══════════════════════════════════════════════════════════════════════════
   단일 기준표 — 떠돌이 상인 자리
     · 광장 남서쪽 가장자리(-6.6, 4.4) — 가로등 1(-4.9,5.5) 곁 · 화단 울타리·우물·모닥불·여신 성소·
       여관 주인(-6.96,-5.91) · 잡화상(7.92,5.12) · 거점 포탈(9.4,-1.0) · 개인 포탈(-9.8,0.3) ·
       주민 5명 동선 · 파수견 순찰로와 겹침 0 (QA 실측).
   ═══════════════════════════════════════════════════════════════════════════ */
export const MERCHANT = Object.freeze({
  id: 'wanderingMerchant', name: '떠돌이 상인 오르반', role: '떠돌이 상인', chip: '떠돌이 상인',
  x: -6.6, z: 4.4, height: 1.78, phase: 1.3, labelLift: 0.36, labelRadius: 5.0, reach: 2.9,
  glb: './assets/models/batch17/b17-npc-plague-doctor-sf3d.glb',
  line: '길 위에서 만난 물건은 놓치면 다시 못 봅니다. 가면 속 얼굴은 묻지 마시죠 — 물건값만 착하면 되지 않습니까.'
});

/* ── 여관 소문 16종 — 1막 진행 단계(min~max = 완료한 메인 퀘스트 수)에 맞춰 5~6종 순환 ── */
export const RUMORS = Object.freeze([
  { id: 'ardens_flame', tag: '세계관', min: 0, max: 10, pri: 9,
    text: '아덴성의 큰 등불이 꺼져 가고 있다더군. 왕께서 사라지신 뒤로 성의 빛이 예전 같지 않다고 해. 아덴성으로 가는 길이 열리면 꼭 그 불빛을 찾아봐.' },
  { id: 'father_knight', tag: '세계관', min: 0, max: 4, pri: 8,
    text: '네 아버지는 끝까지 이 마을을 지킨 기사였지. 녹슨 유품에도 옛 문장이 살아 있다더군. 함부로 팔거나 두고 가지 말게나.' },
  { id: 'east_field_beasts', tag: '들짐승', min: 0, max: 4, pri: 8,
    text: '동쪽 문 밖 초원에 들짐승이 부쩍 늘었어. 들쥐와 잿빛 슬라임은 건드리지만 않으면 조용하지만, 소나무 숲 언덕의 어린 늑대는 먼저 달려든다더군.' },
  { id: 'inn_merchant', tag: '떠돌이 상인', min: 0, max: 10, pri: 6,
    text: '광장 남서쪽 가로등 곁에 떠돌이 상인이 자리를 폈다더군. 가면을 쓴 약재상인데 물건값은 착하다고 해. 물약도 재료도, 가끔은 희귀한 장비도 들고 온다더군.' },
  { id: 'well_lamp', tag: '마을', min: 0, max: 3, pri: 7,
    text: '광장 우물물이 다시 차가워졌어. 네가 돌아온 뒤로 마을의 가로등도 조금씩 밝아지는 것 같구나. 사람이 돌아오면 마을도 살아나는 법이지.' },
  { id: 'inn_stew', tag: '여관', min: 0, max: 2, pri: 5,
    text: '우리 여관 스튜 냄새는 멀리서도 난다지. 몸이 지쳤을 땐 불곁에서 몸을 녹이게나. 여관에서 한숨 쉬고 나면 기력이 쭉 오를 거야.' },
  { id: 'well_passage', tag: '숨은 길', min: 2, max: 10, pri: 7,
    text: '여관 지하창고의 비밀 계단과 광장 우물 사다리가 지하 비밀 수로로 이어진다더군. 그 깊은 곳의 철문 너머는 잊혀진 지하 묘지라니, 밤에는 가지 말게나.' },
  { id: 'goddess_lantern', tag: '여신', min: 2, max: 10, pri: 6,
    text: '광장 성소의 여신님이 내려 주신 등불은 꺼지지 않아. 기도하면 《등불의 가호》가 깃들어 공격력과 방어력이 오르고 기력도 회복된다더군.' },
  { id: 'hidden_chest_meadow', tag: '숨은 비밀상자', min: 3, max: 10, pri: 7,
    text: '동쪽 초원 입구 남쪽 덤불 뒤에 오래된 상자가 숨겨져 있다더군. 냄새를 잘 맡는 강아지라면 찾아낼지도 몰라. 상자는 스스로 모습을 드러내지 않는다고 해.' },
  { id: 'hidden_chest_pine', tag: '숨은 비밀상자', min: 4, max: 10, pri: 4,
    text: '소나무 숲 언덕 북쪽 이끼 바위 그늘에도 상자가 있다는 소문이 돌더군. 던전 세 곳 구석에도 더 값진 상자가 숨어 있다니, 강아지를 꼭 데리고 가 보게.' },
  { id: 'goblin_camp', tag: '의뢰', min: 4, max: 6, pri: 8,
    text: '브란의 화덕에 불을 다시 지우려면 고블린 야영지에서 빼앗긴 재료를 되찾아야 한대. 소나무 숲 언덕 너머에 고블린들이 자리를 잡았다더군.' },
  { id: 'missing_watch', tag: '의뢰', min: 6, max: 9, pri: 8,
    text: '동쪽 망루에서 사람들이 자꾸 사라진다더군. 경비병 로크도 밤마다 목책 문을 몇 번씩 확인한다고 해. 해 질 무렵엔 동쪽 문을 멀리하지 말게나.' },
  { id: 'scout_captain', tag: '보스', min: 6, max: 10, pri: 9,
    text: '동쪽 망루 폐허에 잿빛 깃발을 단 정찰대장이 자리 잡았다더군. 예전엔 왕실 정찰대였는데… 지금은 사람들을 사라지게 하는 자라더군. 단단히 벼려 가야 할 걸세.' },
  { id: 'arden_seal', tag: '아덴성 왕 실종 단서', min: 8, max: 10, pri: 10,
    text: '정찰대장이 아덴성 인장이 찍힌 명령서를 지니고 있다는 소문이 돌고 있어. 혹시 왕께서 스스로 사라지신 게 아닐지도 모르지. 그 명령서를 꼭 손에 넣게나.' },
  { id: 'arden_road', tag: '2막', min: 9, max: 10, pri: 10,
    text: '아덴성으로 가는 노을 가도와 성문 언덕길이 열렸다더군. 아덴 외성의 시장은 아직 불이 켜져 있으니, 성문 앞 경비병에게 말을 걸어 보게나.' }
]);

/* ── 1막 진행 단계(완료한 메인 퀘스트 수 0~10) ── */
function stageNow() {
  var A = a1(); var S = A && A.S;
  if (!S || !Array.isArray(S.quest)) return 0;
  var n = 0;
  for (var i = 0; i < S.quest.length; i++) if (S.quest[i] && S.quest[i].done) n++;
  if (S.act1Done && n < 10) n = Math.max(n, 10);
  return clamp(n, 0, 10);
}
export function rumorRotation(stage) {
  var st = (stage == null) ? stageNow() : stage;
  var av = RUMORS.filter(function (r) { return st >= r.min && st <= r.max; });
  av.sort(function (a, b) { return (b.pri - a.pri) || (RUMORS.indexOf(a) - RUMORS.indexOf(b)); });
  return av.slice(0, 6);
}

/* ═══════════════════════════════════════════════════════════════════════════
   상태 · 저장 (전용 안전 키)
   ═══════════════════════════════════════════════════════════════════════════ */
function freshState() {
  return { v: 1, rumorCursor: 0, seen: {}, listened: 0, shop: { day: '', bought: 0, soldRareDay: '', buyBy: {} }, updatedAt: 0 };
}
function sanitize(raw) {
  var st = freshState();
  if (!raw || typeof raw !== 'object') return st;
  st.rumorCursor = Math.max(0, raw.rumorCursor | 0);
  st.listened = Math.max(0, raw.listened | 0);
  if (raw.seen && typeof raw.seen === 'object') { Object.keys(raw.seen).forEach(function (k) { if (raw.seen[k]) st.seen[k] = 1; }); }
  if (raw.shop && typeof raw.shop === 'object') {
    st.shop.day = String(raw.shop.day || '');
    st.shop.bought = Math.max(0, raw.shop.bought | 0);
    st.shop.soldRareDay = String(raw.shop.soldRareDay || '');
    if (raw.shop.buyBy && typeof raw.shop.buyBy === 'object') Object.keys(raw.shop.buyBy).forEach(function (k) { var n = raw.shop.buyBy[k] | 0; if (n > 0) st.shop.buyBy[k] = n; });
  }
  st.updatedAt = raw.updatedAt || 0;
  return st;
}
var STATE = freshState();
function bootModeNow() { var A = a1(); try { return (A && A.saveState) ? (A.saveState().bootMode || null) : null; } catch (e) { return null; } }
function queryMode() { try { return (new URLSearchParams(win.location.search)).get('mode'); } catch (e) { return null; } }
function loadState() {
  if ((bootModeNow() || queryMode()) === 'new') {
    STATE = freshState();
    try { if (win.localStorage) win.localStorage.removeItem(STORAGE_KEY); } catch (e) {}
    return STATE;
  }
  try {
    var raw = win.localStorage ? win.localStorage.getItem(STORAGE_KEY) : null;
    STATE = sanitize(raw ? JSON.parse(raw) : null);
  } catch (e2) { STATE = freshState(); }
  return STATE;
}
function saveState() {
  try {
    var ls = win.localStorage;
    if (!ls || typeof ls.setItem !== 'function') return false;
    STATE.updatedAt = Date.now();
    var body = JSON.stringify(STATE);
    ls.setItem(STORAGE_KEY, body);
    if (typeof ls.getItem === 'function' && ls.getItem(STORAGE_KEY) !== body) return false;   /* 쓰기 확인 실패 = 저장 안 됨 */
    return true;
  } catch (e) { return false; }
}

/* ═══════════════════════════════════════════════════════════════════════════
   토스트 · 사운드
   ═══════════════════════════════════════════════════════════════════════════ */
function toast(text) {
  try {
    var A = win.A1 || null;
    if (A && typeof A.toast === 'function') { A.toast(text); return; }   /* #88① 공용 1줄 토스트 큐 */
    var host = doc && doc.getElementById('a1Toast'); if (!host) return;
    var d = doc.createElement('div'); d.className = 'a1-toast a1-glass'; d.textContent = text;
    host.appendChild(d);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 2700);
  } catch (e) {}
}
function sfx(kind) { try { if (win.Act1Audio && typeof win.Act1Audio.sfx === 'function') win.Act1Audio.sfx(kind); } catch (e) {} }

/* ═══════════════════════════════════════════════════════════════════════════
   상점 단일 기준표 — 1막 소모품 · 강화 재료 · 일반~고급(가끔 희귀) 장비
   ═══════════════════════════════════════════════════════════════════════════ */
export const UNCOMMON_POOL = Object.freeze(['u_iron_helm', 'u_leather_armor', 'u_wool_cloak', 'u_battleaxe', 'u_spear', 'u_bow', 'u_staff', 'u_wood_shield']);
export const RARE_POOL = Object.freeze(['r_plate_cuirass', 'r_gauntlets', 'r_crossbow', 'r_mace', 'r_wand']);
const MAT_LABEL = { rustIron: '녹슨 철조각', roughLeather: '거친 가죽', rawMeat: '생고기', herb: '야생 허브', mushroom: '들버섯', steelIngot: '강철 주괴', blueCrystal: '푸른 마석' };

function pad2(n) { return (n < 10 ? '0' : '') + n; }
function dayKey(d) { var t = d || new Date(); return '' + t.getFullYear() + pad2(t.getMonth() + 1) + pad2(t.getDate()); }
function hashStr(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

var _forceRare = null;      /* QA/캡처용 — true 면 오늘 희귀 재고 강제, false 면 없음, null 이면 날짜 규칙 */
var _catalogCache = null;
function catalogMap() {
  if (_catalogCache) return _catalogCache;
  _catalogCache = {};
  try {
    var A = a1();
    var list = (A && A.bagCatalog) ? A.bagCatalog() : [];
    for (var i = 0; i < list.length; i++) { var c = list[i]; if (c && c.id) _catalogCache[c.id] = c; }
  } catch (e) {}
  return _catalogCache;
}
function gearMeta(id) {
  var c = catalogMap()[id];
  if (c) return { id: id, name: c.name, sig: c.sig || '', rarity: c.rarity || 'common', icon: c.icon || ('./assets/icons/glb/' + (c.glb || 'eq-cloth-tunic') + '.png'), stats: c.stats || null };
  return { id: id, name: id, sig: '', rarity: 'common', icon: './assets/icons/glb/eq-cloth-tunic.png', stats: null };
}
function rarityName(rk) { return ({ common: '일반', uncommon: '고급', rare: '희귀', epic: '영웅', set: '세트', legendary: '전설' })[rk] || '일반'; }

/** 오늘의 행상 물건 목록 계산(날짜 시드 고정 · 가끔 희귀) */
function computeOffers(dayOverride) {
  var dk = dayOverride || dayKey();
  var seed = hashStr('darksalt-merchant|' + dk);
  var unId = UNCOMMON_POOL[seed % UNCOMMON_POOL.length];
  var rareRoll = ((seed >>> 7) % 3) === 0;
  var rareInStock = _forceRare === null ? rareRoll : !!_forceRare;
  var rareId = RARE_POOL[(seed >>> 11) % RARE_POOL.length];
  var un = gearMeta(unId);
  var unPrice = 108 + ((seed >>> 3) % 5) * 6;         /* 108 ~ 132 G */
  var offers = [
    { key: 'potion_hp', type: 'potion', potion: 'hp', name: '생명력 물약', sub: '생명력 +40 · 1개', price: 22, iconSvg: 'potion_hp' },
    { key: 'potion_mp', type: 'potion', potion: 'mp', name: '마나 물약', sub: '마력 +30 · 1개', price: 18, iconSvg: 'potion_mp' },
    { key: 'mat_iron', type: 'mats', mats: { rustIron: 3 }, name: '녹슨 철조각 묶음', sub: '녹슨 철조각 ×3 · 강화 재료', price: 30, iconSvg: 'rust_iron' },
    { key: 'mat_leather', type: 'mats', mats: { roughLeather: 2 }, name: '거친 가죽 묶음', sub: '거친 가죽 ×2 · 강화 재료', price: 28, iconSvg: 'leather' },
    { key: 'gear_uncommon', type: 'gear', gearId: unId, name: un.name, sub: '고급 ' + (un.sig || '') + ' · 오늘의 물건', price: unPrice, icon: un.icon, rarity: un.rarity },
    rareInStock
      ? { key: 'gear_rare', type: 'gear', gearId: rareId, name: gearMeta(rareId).name, sub: '희귀 ' + (gearMeta(rareId).sig || '') + ' · 하루 1점 한정', price: 265, icon: gearMeta(rareId).icon, rarity: 'rare', limitedDay: dk }
      : { key: 'gear_rare', type: 'gear', gearId: null, name: '희귀 물건 — 오늘은 없음', sub: '다음 행상이 들고 온다 (가끔 입수)', price: 0, icon: null, rarity: 'rare', soldOut: true, limitedDay: dk }
  ];
  return { day: dk, rareInStock: rareInStock, offers: offers };
}

/* ═══════════════════════════════════════════════════════════════════════════
   CSS — 여관 소문 · 떠돌이 상인 · 행동 메달 (다크 에스프레소 + 앤틱 골드)
   ═══════════════════════════════════════════════════════════════════════════ */
function injectCss() {
  if (!doc || doc.getElementById('a1irCss')) return;
  var st = doc.createElement('style'); st.id = 'a1irCss';
  st.textContent = [
    '#a1InnRumors,#a1MerchPanel{position:fixed;inset:0;z-index:57;display:flex;align-items:center;justify-content:center;padding:calc(10px + env(safe-area-inset-top,0px)) calc(12px + env(safe-area-inset-right,0px)) calc(10px + env(safe-area-inset-bottom,0px)) calc(12px + env(safe-area-inset-left,0px));background:radial-gradient(120% 100% at 50% 38%,rgba(13,11,9,.32) 0%,rgba(6,5,4,.7) 100%);}',
    '@media (min-width:1000px){#a1MerchPanel{justify-content:flex-end;padding-right:44px;}.a1mr-card{width:min(760px,100%);}}',
    '#a1InnRumors.a1-hidden,#a1MerchPanel.a1-hidden{display:none !important;}',
    '.a1ir-card{position:relative;width:min(540px,100%);max-height:100%;overflow:auto;-webkit-overflow-scrolling:touch;border-radius:14px;padding:15px 17px 12px;color:#f4ecd8;background:linear-gradient(180deg,rgba(34,25,16,.98) 0%,rgba(18,14,10,.98) 58%,rgba(11,9,7,.99) 100%);border:1px solid rgba(226,181,106,.8);box-shadow:0 20px 52px rgba(0,0,0,.7),inset 0 1px 0 rgba(246,220,160,.18),inset 0 0 0 1px rgba(0,0,0,.62);animation:a1pop .26s cubic-bezier(.2,1.4,.4,1);}',
    '.a1ir-card::before{content:\'\';position:absolute;left:16px;right:16px;top:0;height:1px;background:linear-gradient(90deg,transparent,rgba(246,220,160,.8),transparent);pointer-events:none;}',
    '.a1ir-head{display:flex;align-items:center;gap:8px;padding-bottom:9px;margin-bottom:10px;border-bottom:1px solid rgba(226,181,106,.34);}',
    '.a1ir-chip{flex:none;font:700 10px/1 var(--sans,"Noto Sans KR",sans-serif);letter-spacing:.08em;color:#17120b;padding:4px 8px;border-radius:6px;background:linear-gradient(180deg,#f6dca0,#c9a44c);border:1px solid rgba(40,28,10,.9);}',
    '.a1ir-name{font-family:var(--serif,"Noto Serif KR",serif);font-size:16px;font-weight:700;color:#f6dca0;letter-spacing:.04em;}',
    '.a1ir-x{margin-left:auto;flex:none;width:30px;height:30px;border-radius:8px;border:1px solid rgba(226,181,106,.45);background:rgba(0,0,0,.34);color:#f6dca0;font-size:12px;line-height:1;cursor:pointer;}',
    '.a1ir-x:hover{border-color:#f6dca0;}',
    '.a1ir-tagrow{display:flex;align-items:center;gap:8px;margin-bottom:6px;}',
    '.a1ir-tag{display:inline-block;font:700 10px/1 var(--sans,"Noto Sans KR",sans-serif);letter-spacing:.06em;color:#ffe4b0;padding:4px 9px;border-radius:6px;background:rgba(201,164,76,.16);border:1px solid rgba(226,181,106,.55);}',
    '.a1ir-idx{margin-left:auto;font-size:10.5px;color:#a5977f;letter-spacing:.04em;}',
    '.a1ir-line{margin:0 0 10px;font-family:var(--serif,"Noto Serif KR",serif);font-size:13.5px;line-height:1.72;color:#f4ecd8;letter-spacing:.01em;word-break:keep-all;min-height:78px;}',
    '.a1ir-line.is-fresh{animation:a1irLine .32s ease both;}',
    '@keyframes a1irLine{from{opacity:0;transform:translateY(5px);}to{opacity:1;transform:none;}}',
    '.a1ir-note{font-size:11px;line-height:1.62;color:#cfc8b8;padding:8px 10px;margin-bottom:10px;border-radius:9px;background:rgba(0,0,0,.32);border:1px solid rgba(226,181,106,.22);word-break:keep-all;}',
    '.a1ir-note b{color:#f6dca0;font-weight:700;}',
    '.a1ir-note .ok{color:#9ad08e;font-weight:700;}',
    '.a1ir-actions{display:flex;flex-wrap:wrap;gap:8px;}',
    '.a1ir-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:9px 14px;border-radius:10px;font-family:var(--sans,"Noto Sans KR",sans-serif);font-size:12.5px;font-weight:600;letter-spacing:.02em;line-height:1.25;color:#f4ecd8;cursor:pointer;background:linear-gradient(180deg,rgba(54,39,24,.94),rgba(24,17,11,.95));border:1px solid rgba(226,181,106,.62);transition:border-color .15s,background .15s;}',
    '.a1ir-btn:hover:not(:disabled){border-color:#f6dca0;background:linear-gradient(180deg,rgba(72,52,31,.96),rgba(30,21,13,.96));}',
    '.a1ir-btn:active:not(:disabled){background:rgba(226,181,106,.2);}',
    '.a1ir-btn.primary{color:#17120b;background:linear-gradient(180deg,#f6dca0,#c9a44c);border-color:#f6dca0;font-weight:800;}',
    '.a1ir-btn.primary:hover:not(:disabled){background:linear-gradient(180deg,#ffe9b8,#d8b25a);}',
    '.a1ir-btn:disabled{opacity:.42;cursor:default;filter:saturate(.55);}',
    '.a1ir-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:10px;padding-top:8px;border-top:1px solid rgba(226,181,106,.18);font-size:10.5px;color:#a5977f;letter-spacing:.03em;}',
    '.a1ir-foot b{color:#f6dca0;font-weight:700;}',
    /* ── #85 떠돌이 상인 상점 v2 — 공통 등급별 유리광 격자 카드 + 하단 선택 바 ── */
    '.a1mr-goldrow{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;margin-bottom:8px;border-radius:9px;background:rgba(0,0,0,.32);border:1px solid rgba(226,181,106,.24);font-size:11px;color:#cfc8b8;}',
    '.a1mr-goldrow b{color:#f6dca0;font-weight:700;}',
    '.a1mr-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;}',
    '.a1mr-tile{appearance:none;-webkit-appearance:none;cursor:pointer;font:inherit;color:inherit;text-align:center;display:flex;flex-direction:column;align-items:center;gap:4px;min-width:0;padding:10px 8px 9px;border:0;border-radius:11px;overflow:hidden;transition:transform .14s ease,filter .14s ease;}',
    '.a1mr-tile:hover{transform:translateY(-2px);filter:brightness(1.08);}',
    '.a1mr-tile:focus-visible{outline:2px solid #ffecb8;outline-offset:2px;}',
    '.a1mr-tile-art{position:relative;flex:none;width:58px;height:58px;display:flex;align-items:center;justify-content:center;border-radius:50%;}',
    '.a1mr-tile-art::before{content:\'\';position:absolute;inset:2px;border-radius:50%;pointer-events:none;background:radial-gradient(circle,rgba(var(--rt),.42) 0%,rgba(var(--rt),.14) 48%,rgba(var(--rt),0) 72%);box-shadow:inset 0 0 0 1px rgba(var(--rt),.45);}',
    '.a1mr-tile-art img{position:relative;z-index:1;width:48px;height:48px;object-fit:contain;filter:drop-shadow(0 3px 4px rgba(0,0,0,.8)) drop-shadow(0 0 8px rgba(var(--rt),.4));}',
    '.a1mr-tile-art svg{position:relative;z-index:1;width:44px;height:44px;max-width:100%;max-height:100%;display:block;}',
    '.a1mr-tile-art .hd-ico{--hd-size:44px;}',
    '.a1mr-tile-name{font-family:var(--serif,"Noto Serif KR",serif);font-size:12.5px;font-weight:700;color:#f6ecd4;letter-spacing:.02em;line-height:1.25;word-break:keep-all;}',
    '.a1mr-tile-rar{font-family:var(--sans,"Noto Sans KR",sans-serif);font-size:9px;font-weight:800;padding:0 8px;border-radius:999px;color:var(--rhi);border:1px solid rgba(var(--rt),.7);background:rgba(var(--rt),.2);letter-spacing:.04em;}',
    '.a1mr-tile-price{display:inline-flex;align-items:center;gap:4px;font-family:var(--sans,"Noto Sans KR",sans-serif);font-size:12px;font-weight:800;color:#ffe6a8;font-variant-numeric:tabular-nums;}',
    '.a1mr-coin{width:11px;height:11px;border-radius:50%;display:inline-block;flex:none;background:radial-gradient(circle at 35% 30%,#ffe9a8 0%,#d9a43c 55%,#8a5f1c 100%);box-shadow:inset 0 0 0 1px rgba(90,60,15,.7);}',
    '.a1mr-tile-state{font-family:var(--sans,"Noto Sans KR",sans-serif);font-size:9.5px;font-weight:700;color:#a5977f;letter-spacing:.02em;}',
    '.a1mr-tile.is-owned .a1mr-tile-state{color:#a8e08a;}',
    '.a1mr-tile.is-soldout .a1mr-tile-state{color:#ffb27a;}',
    '.a1mr-tile.is-poor .a1mr-tile-price{color:#ff9c7a;}',
    '.a1mr-bar{display:flex;align-items:center;gap:10px;min-height:58px;margin-top:8px;padding:6px 10px;border-radius:10px;background:linear-gradient(180deg,rgba(38,29,18,.86),rgba(13,10,8,.92));border:1px solid rgba(226,181,106,.36);box-shadow:inset 0 1px 0 rgba(255,225,160,.06);}',
    '.a1mr-baricon{flex:none;width:44px;height:44px;border-radius:9px;display:flex;align-items:center;justify-content:center;overflow:hidden;}',
    '.a1mr-baricon img{width:36px;height:36px;object-fit:contain;}',
    '.a1mr-baricon svg{width:34px;height:34px;max-width:100%;max-height:100%;display:block;}',
    '.a1mr-baricon .hd-ico{--hd-size:34px;}',
    '.a1mr-barmeta{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;}',
    '.a1mr-barname{display:flex;align-items:center;gap:7px;font-family:var(--serif,"Noto Serif KR",serif);font-size:14px;font-weight:700;color:#f6ecd4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '.a1mr-barrar{font-style:normal;flex:none;font-family:var(--sans,"Noto Sans KR",sans-serif);font-size:9px;font-weight:800;padding:1px 7px;border-radius:999px;color:var(--rhi);border:1px solid rgba(var(--rt),.7);background:rgba(var(--rt),.2);}',
    '.a1mr-barsub{font-family:var(--sans,"Noto Sans KR",sans-serif);font-size:10.5px;color:#b7a98d;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.3;}',
    '.a1mr-barsub .ng{color:#ffb27a;font-weight:700;}',
    '.a1mr-cmp{font-family:var(--sans,"Noto Sans KR",sans-serif);font-size:10.5px;color:#ffe6a8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.3;}',
    '.a1mr-cmp .cur{color:#a5977f;}',
    '.a1mr-cmp b{color:#a8e08a;font-weight:800;}',
    '.a1mr-cmp.is-down b{color:#ff9c8a;}',
    '.a1mr-cmp.is-eq b{color:#d7c9a8;}',
    '.a1mr-barprice{flex:none;display:inline-flex;align-items:center;gap:5px;font-family:var(--sans,"Noto Sans KR",sans-serif);font-size:14px;font-weight:800;color:#ffe6a8;white-space:nowrap;font-variant-numeric:tabular-nums;}',
    '.a1mr-barprice.is-poor{color:#ff9c7a;}',
    '.a1mr-buy{flex:none;min-height:44px;min-width:108px;padding:8px 16px;border-radius:9px;font-family:var(--serif,"Noto Serif KR",serif);font-size:13.5px;font-weight:800;letter-spacing:.04em;color:#17120b;cursor:pointer;background:linear-gradient(180deg,#f6dca0,#c9a44c);border:1px solid #f6dca0;box-shadow:0 2px 0 #5d4318,0 0 14px rgba(240,190,90,.24);}',
    '.a1mr-buy:hover:not(:disabled){background:linear-gradient(180deg,#ffe9b8,#d8b25a);}',
    '.a1mr-buy:disabled{opacity:.45;cursor:default;filter:saturate(.55);color:#c9bda6;background:linear-gradient(180deg,rgba(54,39,24,.94),rgba(24,17,11,.95));border-color:rgba(226,181,106,.4);box-shadow:none;}',
    /* 떠돌이 상인 행동 메달 · 프롬프트 */
    '#a1MerchAct{position:fixed;left:0;top:0;z-index:41;display:none;align-items:center;justify-content:center;border-radius:50%;border:2px solid rgba(248,224,166,.96);background:radial-gradient(circle at 40% 26%,rgba(126,96,52,.92) 0%,rgba(62,44,24,.94) 46%,rgba(20,14,9,.98) 100%);box-shadow:0 0 0 1px rgba(8,6,4,.96),0 0 18px 4px rgba(242,196,110,.55),0 4px 12px rgba(0,0,0,.62),inset 0 0 18px rgba(255,206,120,.30);color:#ffe9b4;cursor:pointer;padding:0;animation:hv3ActPulse 1.6s ease-in-out infinite;touch-action:manipulation;}',
    '#a1MerchAct.is-on{display:flex;}',
    '#a1MerchAct svg{width:44%;height:44%;margin-top:-18%;color:#ffe9b4;filter:drop-shadow(0 1px 2px rgba(0,0,0,.9));}',
    '#a1MerchAct .a1mr-actlab{position:absolute;left:50%;bottom:11%;transform:translateX(-50%);font-family:var(--serif,"Noto Serif KR",serif);font-weight:800;font-size:12px;line-height:1;letter-spacing:.04em;color:#ffe9b4;text-shadow:0 1px 2px rgba(0,0,0,.95);white-space:nowrap;pointer-events:none;}',
    '#a1MerchPrompt{position:fixed;left:50%;bottom:calc(56px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:42;padding:4px 12px;font-size:11.5px;text-align:center;display:none;align-items:center;gap:5px;white-space:nowrap;pointer-events:none;}',
    '#a1MerchPrompt.is-on{display:flex;}',
    '#a1MerchPrompt b{color:#f6dca0;}',
    '@media (max-width:640px),(max-height:430px){.a1ir-card{padding:10px 12px 9px;}.a1ir-name{font-size:14px;}.a1ir-line{font-size:11.5px;line-height:1.55;margin-bottom:6px;min-height:60px;}.a1ir-note{font-size:10px;padding:6px 8px;margin-bottom:7px;}.a1ir-btn{min-height:38px;padding:7px 10px;font-size:11.5px;}.a1mr-card{width:min(820px,100%);}.a1mr-card .a1ir-line{display:none;}.a1mr-card .a1ir-head{padding-bottom:6px;margin-bottom:6px;}.a1mr-card .a1ir-foot{margin-top:5px;padding-top:4px;}.a1mr-grid{grid-template-columns:repeat(6,minmax(0,1fr));gap:5px;}.a1mr-tile{padding:6px 4px 5px;gap:2px;border-radius:8px;}.a1mr-tile-art{width:40px;height:40px;}.a1mr-tile-art img{width:34px;height:34px;}.a1mr-tile-art svg{width:32px;height:32px;}.a1mr-tile-art .hd-ico{--hd-size:30px;}.a1mr-tile-name{font-size:10px;}.a1mr-tile-rar{font-size:7.5px;padding:0 5px;}.a1mr-tile-price{font-size:10px;gap:3px;}.a1mr-coin{width:9px;height:9px;}.a1mr-tile-state{font-size:8px;}.a1mr-bar{min-height:40px;margin-top:5px;padding:4px 7px;gap:7px;border-radius:8px;}.a1mr-baricon{width:30px;height:30px;border-radius:6px;}.a1mr-baricon img{width:25px;height:25px;}.a1mr-baricon .hd-ico{--hd-size:24px;}.a1mr-barname{font-size:11px;gap:5px;}.a1mr-barsub,.a1mr-cmp{font-size:8.5px;}.a1mr-barprice{font-size:11px;}.a1mr-buy{min-height:34px;min-width:84px;padding:5px 10px;font-size:11px;}.a1ir-foot{margin-top:6px;padding-top:5px;font-size:9.5px;}}',
  ].join('\n');
  (doc.head || doc.documentElement).appendChild(st);
}

/* ═══════════════════════════════════════════════════════════════════════════
   여관 소문 패널
   ═══════════════════════════════════════════════════════════════════════════ */
var RUMOR_UI = { open: false, built: false, current: null, lastShownAt: 0 };
var RUMOR_PANEL_ID = 'a1InnRumors';

function iconSvgOf(id) {
  try {
    var B = win.Act1HudBridge;
    if (B && B.itemIcon) return B.itemIcon(id, { size: 34, frame: false });
  } catch (e) {}
  return '';
}

function ensureRumorPanel() {
  if (!doc || RUMOR_UI.built) return;
  if (!doc.getElementById(RUMOR_PANEL_ID)) {
    var d = doc.createElement('div');
    d.id = RUMOR_PANEL_ID; d.className = 'a1-hidden';
    d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', '여관 소문');
    d.innerHTML =
      '<div class="a1ir-card" id="a1irCard">' +
        '<div class="a1ir-head">' +
          '<span class="a1ir-chip">여관 소문</span>' +
          '<b class="a1ir-name">여관 「잿빛 멧돼지」 · 헬레나</b>' +
          '<button type="button" id="a1irClose" class="a1ir-x" aria-label="소문 닫기">✕</button>' +
        '</div>' +
        '<div class="a1ir-tagrow"><span class="a1ir-tag" id="a1irTag">세계관</span><span class="a1ir-idx" id="a1irIdx">소문 1 / 6</span></div>' +
        '<p class="a1ir-line" id="a1irLine"></p>' +
        '<div class="a1ir-note" id="a1irNote"></div>' +
        '<div class="a1ir-actions">' +
          '<button type="button" class="a1ir-btn primary" id="a1irNext">다음 소문 듣기</button>' +
          '<button type="button" class="a1ir-btn" id="a1irClose2">그만 듣기</button>' +
        '</div>' +
        '<div class="a1ir-foot"><span id="a1irSeen"></span><span>E · Esc 로 닫기</span></div>' +
      '</div>';
    (doc.body || doc.documentElement).appendChild(d);
    d.addEventListener('click', function (e) { if (e.target === d) closeRumors(); });
    var x1 = doc.getElementById('a1irClose'); if (x1) x1.addEventListener('click', function (e) { if (e) e.stopPropagation(); closeRumors(); });
    var x2 = doc.getElementById('a1irClose2'); if (x2) x2.addEventListener('click', function (e) { if (e) e.stopPropagation(); closeRumors(); });
    var nx = doc.getElementById('a1irNext'); if (nx) nx.addEventListener('click', function (e) { if (e) e.stopPropagation(); nextRumor(); });
  }
  RUMOR_UI.built = true;
}

function renderRumor(fresh) {
  if (!doc) return;
  var line = doc.getElementById('a1irLine'); if (!line) return;
  var rot = rumorRotation();
  if (!rot.length) return;
  var cur = rot[((STATE.rumorCursor % rot.length) + rot.length) % rot.length];
  RUMOR_UI.current = cur;
  var tagEl = doc.getElementById('a1irTag'); if (tagEl) tagEl.textContent = cur.tag;
  var idxEl = doc.getElementById('a1irIdx'); if (idxEl) idxEl.textContent = '소문 ' + (((STATE.rumorCursor % rot.length) + rot.length) % rot.length + 1) + ' / ' + rot.length;
  line.textContent = cur.text;
  if (fresh) { line.classList.remove('is-fresh'); try { void line.offsetWidth; } catch (e) {} line.classList.add('is-fresh'); }
  var note = doc.getElementById('a1irNote');
  if (note) {
    var extra = '';
    if (cur.id === 'inn_merchant') extra = ' <span class="ok">— 광장 남서쪽 가로등 곁</span>';
    else if (cur.id === 'arden_seal' || cur.id === 'scout_captain') extra = ' <span class="ok">— 동쪽 망루 폐허</span>';
    else if (cur.id === 'hidden_chest_meadow' || cur.id === 'hidden_chest_pine') extra = ' <span class="ok">— 강아지와 함께</span>';
    else if (cur.id === 'goddess_lantern') extra = ' <span class="ok">— 광장 성소</span>';
    note.innerHTML = '헬레나의 이야기 — 오늘은 이 소문을 들려줄게.' + extra + '<br>1막 진행 <b>' + stageNow() + ' / 10</b> 단계 — 여정이 나아가면 새로운 소문이 돌기 시작한다.';
  }
  var seenEl = doc.getElementById('a1irSeen');
  if (seenEl) {
    var seenN = 0;
    rot.forEach(function (r) { if (STATE.seen[r.id]) seenN++; });
    seenEl.innerHTML = '이번 순환에서 들은 소문 <b>' + seenN + ' / ' + rot.length + '</b> · 모두 들은 소문 <b>' + Object.keys(STATE.seen).length + ' / ' + RUMORS.length + '</b>';
  }
}

function openRumors() {
  ensureRumorPanel();
  var d = doc && doc.getElementById(RUMOR_PANEL_ID); if (!d) return false;
  RUMOR_UI.open = true;
  var rot = rumorRotation();
  if (rot.length) STATE.seen[rot[((STATE.rumorCursor % rot.length) + rot.length) % rot.length].id] = 1;
  STATE.listened = (STATE.listened | 0) + 1;
  saveState();
  d.classList.remove('a1-hidden');
  renderRumor(true);
  sfx('ui');
  return true;
}
function closeRumors() {
  if (!RUMOR_UI.open) return false;
  RUMOR_UI.open = false;
  var d = doc && doc.getElementById(RUMOR_PANEL_ID); if (d) d.classList.add('a1-hidden');
  sfx('ui');
  return true;
}
function nextRumor() {
  var rot = rumorRotation();
  if (!rot.length) return null;
  STATE.rumorCursor = (STATE.rumorCursor + 1) % rot.length;
  STATE.seen[rot[STATE.rumorCursor].id] = 1;
  STATE.listened = (STATE.listened | 0) + 1;
  saveState();
  renderRumor(true);
  sfx('ui');
  return rot[STATE.rumorCursor];
}

/* ── 여관 주인 대화창에 [여관 소문 듣기] 버튼 주입 (DOM 관찰만 · 기존 코드 무수정) ── */
function injectInnRumorButton() {
  try {
    if (!doc) return;
    var host = doc.getElementById('npcTalkActions');
    if (!host) return;
    if (host.getAttribute('data-ir-obs') !== '1') {
      host.setAttribute('data-ir-obs', '1');
      var mo = new MutationObserver(function () { try { kickRumorBtn(); } catch (e) {} });
      mo.observe(host, { childList: true });
      host.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('#npcActInnRumor') : null;
        if (!b) return;
        e.stopPropagation();
        try { if (a1() && a1().closeNpcTalk) a1().closeNpcTalk(); } catch (e2) {}
        openRumors();
      });
    }
    kickRumorBtn();
  } catch (e) { /* noop */ }
}
function kickRumorBtn() {
  var host = doc.getElementById('npcTalkActions'); if (!host) return;
  var A = a1(); var st = A && A.npcTalkState ? A.npcTalkState() : null;
  if (!st || !st.open || st.id !== 'innkeeper') return;
  if (host.querySelector('#npcActInnRumor')) return;
  var b = doc.createElement('button');
  b.type = 'button'; b.className = 'a1-nt-btn'; b.id = 'npcActInnRumor';
  b.innerHTML = '<span>여관 소문 듣기</span> <span class="a1-nt-sub">보물 · 보스 · 아덴성 단서</span>';
  host.appendChild(b);
}

/* ═══════════════════════════════════════════════════════════════════════════
   떠돌이 상인 — 3D NPC (Batch 17 .glb 재사용) + 좌판 소품
   ═══════════════════════════════════════════════════════════════════════════ */
var M3D = {
  town: null, bound: false, loading: false, status: 'idle', error: null,
  pivot: null, body: null, label: null, labelCanvas: null, labelTex: null, blob: null, propGrp: null,
  x: MERCHANT.x, z: MERCHANT.z, yaw: 0, groundY: 0, height: MERCHANT.height, scale: 1, footOffset: 0,
  mats: [], geos: [], promptOn: false, near: false, dist: 99, labelVisible: false
};

function merchantYaw(x, z) {
  /* 마을 NPC 규약: 메쉬 정면 = -Z → rotation.y = 광장 중심을 향하는 각 + π */
  var fx = 0 - x, fz = 0.5 - z;
  var y = Math.atan2(fx, fz) + Math.PI;
  return Math.atan2(Math.sin(y), Math.cos(y));
}

function makeMerchantLabel(town, text) {
  try {
    var ctx = town.context;
    var cv = doc.createElement('canvas'); cv.width = 512; cv.height = 128;
    var g = cv.getContext('2d'); if (!g) return null;
    g.clearRect(0, 0, 512, 128);
    var r = 26, x0 = 8, y0 = 6, w = 496, h = 90;
    g.beginPath();
    g.moveTo(x0 + r, y0); g.lineTo(x0 + w - r, y0); g.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
    g.lineTo(x0 + w, y0 + h - r); g.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
    g.lineTo(256 + 16, y0 + h); g.lineTo(256, y0 + h + 26); g.lineTo(256 - 16, y0 + h);
    g.lineTo(x0 + r, y0 + h); g.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
    g.lineTo(x0, y0 + r); g.quadraticCurveTo(x0, y0, x0 + r, y0); g.closePath();
    g.fillStyle = 'rgba(12,9,7,0.9)'; g.fill();
    g.lineWidth = 4; g.strokeStyle = 'rgba(201,164,76,0.95)'; g.stroke();
    g.font = '700 46px "Noto Serif KR", "Nanum Myeongjo", Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.lineWidth = 7; g.strokeStyle = 'rgba(0,0,0,0.85)';
    g.strokeText(text, 256, y0 + h / 2 + 2);
    g.fillStyle = '#ffe7ba'; g.fillText(text, 256, y0 + h / 2 + 2);
    var tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
    ctx.track(tex);
    var mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false });
    ctx.track(mat);
    var sp = new THREE.Sprite(mat); sp.name = 'NPCLabel:wanderingMerchant';
    sp.scale.set(2.35, 0.5875, 1); sp.renderOrder = 8; sp.visible = false;
    M3D.labelCanvas = cv; M3D.labelTex = tex;
    return sp;
  } catch (e) { return null; }
}

function makeBlobTexture(town) {
  try {
    var cv = doc.createElement('canvas'); cv.width = 128; cv.height = 128;
    var g = cv.getContext('2d'); if (!g) return null;
    var grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    grd.addColorStop(0, 'rgba(14,9,4,0.62)'); grd.addColorStop(0.55, 'rgba(14,9,4,0.34)'); grd.addColorStop(1, 'rgba(14,9,4,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    var tex = new THREE.CanvasTexture(cv); town.context.track(tex); return tex;
  } catch (e) { return null; }
}

/* 좌판 소품 — 마을 기존 재질(M.timber·beam·ironDark·sackCloth·lanternGlass) 재사용 · 새 텍스처 0 */
function buildMerchantProps(town, px, pz, gy, yaw) {
  try {
    var ctx = town.context, M = ctx.M;
    var grp = new THREE.Group(); grp.name = 'WanderingMerchantProps';
    grp.position.set(px, gy, pz); grp.rotation.y = yaw;
    var track = function (o) { return ctx.track(o); };
    function add(geo, mat, x, y, z, rx, ry, rz) {
      track(geo);
      var m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
      if (rx) m.rotation.x = rx; if (ry) m.rotation.y = ry; if (rz) m.rotation.z = rz;
      m.castShadow = true; m.receiveShadow = true; grp.add(m); return m;
    }
    /* 상인 뒤쪽(로컬 -Z 가 바라보는 앞이므로 등 뒤 = +Z? 메쉬 정면=-Z → 로컬 +Z 가 등 뒤) */
    /* 좌판 상자 + 천 + 약병 */
    add(new THREE.BoxGeometry(1.0, 0.56, 0.66), M.timber, -0.95, 0.28, 0.15, 0, 0.22, 0);
    add(new THREE.BoxGeometry(1.08, 0.05, 0.72), M.beam, -0.95, 0.585, 0.15, 0, 0.22, 0);
    add(new THREE.CylinderGeometry(0.055, 0.07, 0.2, 8), track(new THREE.MeshStandardMaterial({ color: 0xb8473c, roughness: 0.6 })), -1.14, 0.71, 0.25);
    add(new THREE.CylinderGeometry(0.05, 0.065, 0.2, 8), track(new THREE.MeshStandardMaterial({ color: 0x4e7fbf, roughness: 0.6 })), -0.86, 0.71, 0.05);
    add(new THREE.CylinderGeometry(0.045, 0.055, 0.16, 8), M.ceramic || M.stone, -0.98, 0.69, 0.36);
    /* 큰 자루(짐) */
    var sack = add(new THREE.SphereGeometry(0.34, 10, 8), M.sackCloth, 0.95, 0.3, 0.28);
    sack.scale.set(1, 0.86, 1);
    add(new THREE.ConeGeometry(0.16, 0.22, 8), M.sackCloth, 0.95, 0.63, 0.28);
    /* 등롱 기둥 — 따뜻한 빛(가산 스프라이트) */
    add(new THREE.CylinderGeometry(0.04, 0.06, 2.05, 8), M.beam, -1.62, 1.02, -0.35);
    add(new THREE.BoxGeometry(0.5, 0.05, 0.05), M.beam, -1.42, 2.02, -0.35, 0, 0, 0.18);
    add(new THREE.BoxGeometry(0.2, 0.26, 0.2), M.lanternGlass, -1.2, 1.82, -0.35);
    add(new THREE.ConeGeometry(0.19, 0.16, 4), M.ironDark, -1.2, 2.03, -0.35, 0, Math.PI / 4, 0);
    var gm = new THREE.SpriteMaterial({ map: ctx.T.glow, color: 0xffb45c, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
    track(gm);
    var gs = new THREE.Sprite(gm); gs.scale.set(1.7, 1.7, 1); gs.position.set(-1.2, 1.86, -0.35); gs.renderOrder = 3; grp.add(gs);
    ctx.scene.add(grp);
    M3D.propGrp = grp;
    return grp;
  } catch (e) { return null; }
}

function placeMerchant(town, gltf) {
  try {
    var ctx = town.context;
    var px = MERCHANT.x, pz = MERCHANT.z;
    var gy = (town.getTerrainHeight ? town.getTerrainHeight(px, pz) : 0);
    M3D.groundY = gy;
    M3D.yaw = merchantYaw(px, pz);
    var pivot = new THREE.Group(); pivot.name = 'WanderingMerchant';
    var body = new THREE.Group(); body.name = 'WanderingMerchantBody';
    var obj = gltf.scene;
    obj.traverse(function (n) {
      if (!n.isMesh) return;
      var mats = Array.isArray(n.material) ? n.material : [n.material];
      var cloned = mats.map(function (m) { var c = m.clone(); c.needsUpdate = true; M3D.mats.push(c); return c; });
      n.material = Array.isArray(n.material) ? cloned : cloned[0];
      n.castShadow = true; n.receiveShadow = true;
      if (n.geometry) M3D.geos.push(n.geometry);
    });
    obj.updateMatrixWorld(true);
    var bb = new THREE.Box3().setFromObject(obj);
    var size = new THREE.Vector3(); bb.getSize(size);
    var s = size.y > 1e-6 ? MERCHANT.height / size.y : 1;
    obj.scale.multiplyScalar(s);
    obj.updateMatrixWorld(true);
    bb.setFromObject(obj);
    var center = new THREE.Vector3(); bb.getCenter(center);
    obj.position.x -= center.x; obj.position.z -= center.z;
    obj.position.y -= bb.min.y;
    M3D.scale = +s.toFixed(4); M3D.footOffset = +(-bb.min.y).toFixed(4);
    body.add(obj); pivot.add(body);
    pivot.position.set(px, gy + 0.02, pz);
    pivot.rotation.y = M3D.yaw;
    pivot.userData.growth = 'wanderingMerchant';
    /* 발밑 접지 그림자 */
    var bt = makeBlobTexture(town);
    if (bt) {
      var bm = new THREE.MeshBasicMaterial({ map: bt, transparent: true, opacity: 0.58, depthWrite: false });
      ctx.track(bm);
      var blob = new THREE.Mesh(ctx.track(new THREE.PlaneGeometry(1.05, 1.05)), bm);
      blob.rotation.x = -Math.PI / 2; blob.position.y = 0.02; blob.renderOrder = 0;
      pivot.add(blob); M3D.blob = blob;
    }
    /* 이름 말풍선(근접 5m 페이드) */
    var label = makeMerchantLabel(town, MERCHANT.name);
    if (label) { label.position.y = MERCHANT.height + MERCHANT.labelLift; pivot.add(label); M3D.label = label; }
    ctx.scene.add(pivot);
    M3D.pivot = pivot; M3D.body = body;
    buildMerchantProps(town, px, pz, gy, M3D.yaw);
    M3D.status = 'glb'; M3D.loading = false;
    M3D.town = town;
    return true;
  } catch (e) {
    M3D.status = 'error'; M3D.error = String(e && e.message || e); M3D.loading = false;
    return false;
  }
}

function loadMerchant(town) {
  if (M3D.bound || M3D.loading) return;
  M3D.bound = true;
  M3D.town = town;
  M3D.groundY = (town.getTerrainHeight ? town.getTerrainHeight(MERCHANT.x, MERCHANT.z) : 0);
  M3D.yaw = merchantYaw(MERCHANT.x, MERCHANT.z);
  M3D.loading = true; M3D.status = 'loading';
  /* GLB 실패해도 좌판 소품은 세운다 */
  buildMerchantProps(town, MERCHANT.x, MERCHANT.z, M3D.groundY, M3D.yaw);
  try {
    var loader = new GLTFLoader();
    var url = MERCHANT.glb;
    loader.load(url, function (g) {
      var ok = placeMerchant(town, g);
      if (ok) toast('마을 소식 — 광장 남서쪽 가로등 곁에 떠돌이 상인이 자리를 폈다');
    }, undefined, function (err) {
      M3D.status = 'error'; M3D.error = 'gltf-load-failed:' + String(err && (err.message || err)); M3D.loading = false;
    });
  } catch (e) { M3D.status = 'error'; M3D.error = String(e && e.message || e); M3D.loading = false; }
}

/* ═══════════════════════════════════════════════════════════════════════════
   떠돌이 상인 상점 패널
   ═══════════════════════════════════════════════════════════════════════════ */
var SHOP_UI = { open: false, built: false };
var SHOP_PANEL_ID = 'a1MerchPanel';
var _buyLock = 0;
/* P0 — 화면에 마지막으로 그린 행상 목록 스냅샷(날짜·품목·가격·한정일).
 *  자정이 지나 행상이 바뀐 뒤 옛 화면의 선택을 그대로 사면 다른 물건/다른 값이 결제되므로,
 *  buyOffer 는 화면 스냅샷(또는 버튼이 들고 온 기대값)과 지금 계산한 offer 의 day·itemId·price 를 재대조한다. */
var SHOP_VIEW = { day: '', offers: {}, at: 0 };
function shopViewSig(o) { return [o.key, o.type || '', o.gearId || '', o.price | 0, o.limitedDay || '', o.soldOut ? 1 : 0].join('|'); }
function recordShopView(v) {
  SHOP_VIEW.day = v.offers.day; SHOP_VIEW.at = Date.now(); SHOP_VIEW.offers = {};
  v.offers.offers.forEach(function (o) {
    SHOP_VIEW.offers[o.key] = { day: v.offers.day, key: o.key, type: o.type, gearId: o.gearId || null, price: o.price | 0, limitedDay: o.limitedDay || null, soldOut: !!o.soldOut, sig: shopViewSig(o) };
  });
}
var SHOP_LAST = { buys: 0, fails: 0, lastAction: null, lastAt: 0, blockedOwned: 0, blockedGold: 0, blockedSoldOut: 0, throttled: 0 };

/* #85 — 전 화면 공통 등급별 유리광 타일(act1_item_tile.css) 헬퍼 */
function shopTileClass(rarity, extra) {
  var H = win.Act1ItemTile;
  if (H && typeof H.tileClass === 'function') return H.tileClass(rarity, extra);
  return 'a1-itile r-' + (rarity || 'common') + (extra ? ' ' + extra : '');
}

function ensureShopPanel() {
  if (!doc || SHOP_UI.built) return;
  if (!doc.getElementById(SHOP_PANEL_ID)) {
    var d = doc.createElement('div');
    d.id = SHOP_PANEL_ID; d.className = 'a1-hidden';
    d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', '떠돌이 상인 상점');
    d.innerHTML =
      '<div class="a1ir-card a1mr-card" id="a1mrCard">' +
        '<div class="a1ir-head">' +
          '<span class="a1ir-chip">떠돌이 상인</span>' +
          '<b class="a1ir-name">떠돌이 상인 오르반</b>' +
          '<button type="button" id="a1mrClose" class="a1ir-x" aria-label="상점 닫기">✕</button>' +
        '</div>' +
        '<p class="a1ir-line" id="a1mrLine">' + esc(MERCHANT.line) + '</p>' +
        '<div class="a1mr-goldrow"><span id="a1mrGold">보유 0 G</span><span id="a1mrDay">오늘의 행상</span></div>' +
        '<div class="a1mr-grid" id="a1mrList" role="listbox" aria-label="오르반의 오늘 물건"></div>' +
        '<div class="a1mr-bar" id="a1mrBar"></div>' +
        '<div class="a1ir-foot"><span id="a1mrNote">물약 · 재료는 몇 번이고, 장비는 하나만 — 이미 지닌 장비는 다시 팔지 않는다.</span><span>E · Esc 로 닫기</span></div>' +
      '</div>';
    (doc.body || doc.documentElement).appendChild(d);
    d.addEventListener('click', function (e) {
      if (e.target === d) { closeShop(); return; }
      var pick = e.target && e.target.closest ? e.target.closest('[data-offer]') : null;
      if (pick) { e.stopPropagation(); selectOffer(pick.getAttribute('data-offer')); return; }
      var b = e.target && e.target.closest ? e.target.closest('[data-buy]') : null;
      if (!b || b.disabled) return;
      e.stopPropagation();
      buyOffer(b.getAttribute('data-buy'), {
        gearId: b.getAttribute('data-buy-gear') || null,
        price: parseInt(b.getAttribute('data-buy-price'), 10) || 0,
        day: b.getAttribute('data-buy-day') || null
      });
    });
    var x = doc.getElementById('a1mrClose'); if (x) x.addEventListener('click', function (e) { if (e) e.stopPropagation(); closeShop(); });
  }
  SHOP_UI.built = true;
}

function ownedGearIds() {
  var out = {};
  try {
    var A = a1();
    var list = (A && A.allOwnedGear) ? A.allOwnedGear() : [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id) out[list[i].id] = 1;
  } catch (e) {}
  return out;
}

function shopRowState(o, S, dk, owned) {
  if (o.type === 'potion' || o.type === 'mats') {
    if ((S.gold || 0) < o.price) return { can: false, why: '골드 부족' };
    return { can: true, why: '' };
  }
  if (o.type === 'gear') {
    if (o.soldOut) return { can: false, why: '오늘은 없음' };
    if (o.limitedDay && STATE.shop.soldRareDay === o.limitedDay) return { can: false, why: '오늘 품절' };
    if (o.gearId && owned[o.gearId]) return { can: false, why: '보유 중' };
    if ((S.gold || 0) < o.price) return { can: false, why: '골드 부족' };
    return { can: true, why: '' };
  }
  return { can: false, why: '' };
}

/* ── 상점 v2 카드/하단 바 표시 도우미 ── */
var SHOP_SEL = null;
var _shopSig = '';
function offerRarity(o) { return (o.type === 'gear' && o.rarity) ? o.rarity : 'common'; }
function offerIconHtml(o) {
  if (o && o.icon) return '<img src="' + esc(o.icon) + '" alt="" aria-hidden="true" draggable="false" onerror="this.style.display=\'none\'">';
  if (o && o.iconSvg) return iconSvgOf(o.iconSvg) || '';
  return '';
}
function offerSubText(o, S) {
  var sub = o.sub || '';
  if (o.type === 'potion') {
    var cnt = ((S.potions || {})[o.potion] | 0);
    sub += ' · 보유 ' + cnt;
  } else if (o.type === 'mats') {
    var parts = [];
    Object.keys(o.mats).forEach(function (k) { parts.push('보유 ' + ((S.mats || {})[k] | 0)); });
    sub += ' · ' + parts.join(' · ');
  }
  return sub;
}
function offerStateText(o, st, owned) {
  if (o.type === 'gear') {
    if (o.soldOut) return '오늘은 없음';
    if (o.limitedDay && STATE.shop.soldRareDay === o.limitedDay) return '오늘 품절';
    if (o.gearId && owned[o.gearId]) return '보유 중';
    return '미보유';
  }
  return '상시 판매';
}
/* 장비 선택 시 하단 비교 한 줄 — '공격력 +24 · 현재 +12 (+12 ↑)' */
function gearCompareLine(o) {
  if (!o || o.type !== 'gear' || !o.gearId) return null;
  var cat = catalogMap()[o.gearId] || null;
  if (!cat || !cat.stats) return null;
  var H = win.Act1ItemTile;
  var A = a1(); var S = A && A.S;
  var cur = (S && S.equipped && cat.slot) ? S.equipped[cat.slot] : null;
  var p = (H && typeof H.primaryStat === 'function') ? H.primaryStat(cat.stats, cat.slot) : (cat.stats.atk ? 'atk' : (cat.stats.def ? 'def' : null));
  if (!p) return null;
  var names = { atk: '공격력', def: '방어력', hp: '생명력', mp: '마력', crit: '치명타', speed: '이동속도' };
  var label = (H && H.STAT_KO && H.STAT_KO[p]) || names[p] || p;
  var nextV = cat.stats[p] || 0;
  var curV = (cur && cur.stats && cur.stats[p]) || 0;
  var diff = nextV - curV;
  var fmt = function (v) { return p === 'crit' ? Math.round(v * 100) + '%' : String(v); };
  var text = label + ' +' + fmt(nextV) + ' · ' + (cur ? ('현재 +' + fmt(curV)) : '현재 없음');
  var delta = (diff > 0 ? '+' : '') + fmt(diff) + (diff > 0 ? ' ↑' : (diff < 0 ? ' ↓' : ' ='));
  return { text: text, delta: delta, cls: diff > 0 ? 'is-up' : (diff < 0 ? 'is-down' : 'is-eq'), curName: cur ? cur.name : null };
}
function shopViewNow() {
  var A = a1();
  var S = (A && A.S) ? A.S : { gold: 0, potions: {}, mats: {} };
  var offers = computeOffers();
  var owned = ownedGearIds();
  var rows = offers.offers.map(function (o) {
    var st = shopRowState(o, S, offers.day, owned);
    return { o: o, st: st, rk: offerRarity(o), stateText: offerStateText(o, st, owned) };
  });
  return { A: A, S: S, offers: offers, rows: rows };
}
function renderShopBar(v) {
  var barEl = doc && doc.getElementById('a1mrBar'); if (!barEl) return;
  var sel = null;
  for (var i = 0; i < v.rows.length; i++) if (v.rows[i].o.key === SHOP_SEL) { sel = v.rows[i]; break; }
  if (!sel) { barEl.innerHTML = ''; return; }
  var o = sel.o, st = sel.st, rk = sel.rk, S = v.S;
  var sub = esc(offerSubText(o, S)) + (st.can ? '' : ' · <span class="ng">' + esc(st.why || '구매 불가') + '</span>');
  var cmp = gearCompareLine(o);
  var cmpHtml = cmp
    ? '<span class="a1mr-cmp ' + cmp.cls + '" title="' + esc(cmp.curName ? ('현재 착용: ' + cmp.curName) : '현재 빈 슬롯') + '">' + esc(cmp.text) + ' <b>' + esc('(' + cmp.delta + ')') + '</b></span>'
    : '';
  barEl.innerHTML =
    '<span class="a1mr-baricon ' + shopTileClass(rk) + '">' + offerIconHtml(o) + '</span>' +
    '<span class="a1mr-barmeta">' +
      '<span class="a1mr-barname">' + esc(o.name) + ' <em class="a1mr-barrar">' + esc(rarityName(rk)) + '</em></span>' +
      '<span class="a1mr-barsub">' + sub + '</span>' + cmpHtml +
    '</span>' +
    (o.price ? '<span class="a1mr-barprice' + (st.can ? '' : ' is-poor') + '"><i class="a1mr-coin" aria-hidden="true"></i>' + o.price + ' G</span>' : '') +
    '<button type="button" class="a1mr-buy" data-buy="' + esc(o.key) + '" data-buy-gear="' + esc(o.gearId || '') + '" data-buy-price="' + (o.price | 0) + '" data-buy-day="' + esc(v.offers.day) + '"' + (st.can ? '' : ' disabled') + ' aria-label="' + esc(o.name + ' 구매하기' + (o.price ? ' · ' + o.price + ' 골드' : '')) + '">구매하기</button>';
}

function renderShop(force) {
  if (!doc) return;
  var listEl = doc.getElementById('a1mrList'); if (!listEl) return;
  var v = shopViewNow();
  var S = v.S, offers = v.offers;
  recordShopView(v);
  if (!SHOP_SEL || !offers.offers.some(function (o) { return o.key === SHOP_SEL; })) {
    var first = offers.offers[0] || null;
    SHOP_SEL = first ? first.key : null;
  }
  var sig = offers.day + '|' + (S.gold || 0) + '|' + SHOP_SEL + '|' + (STATE.shop.soldRareDay || '') + '|' +
    JSON.stringify(S.potions || {}) + '|' + JSON.stringify(S.mats || {}) + '|' +
    JSON.stringify(v.rows.map(function (r) { return [r.st.can, r.st.why, r.stateText]; })) + '|' + !!(v.A && v.A.bagOpen);
  if (!force && sig === _shopSig) return;
  _shopSig = sig;
  var html = '';
  v.rows.forEach(function (r) {
    var o = r.o, st = r.st, rk = r.rk;
    var extra = (o.key === SHOP_SEL ? 'sel' : '') +
      (st.can ? '' : ' is-poor') +
      (r.stateText === '보유 중' ? ' is-owned' : '') +
      ((r.stateText === '오늘은 없음' || r.stateText === '오늘 품절') ? ' is-soldout' : '');
    var aria = o.name + ' — ' + rarityName(rk) + (o.price ? ' · ' + o.price + ' 골드' : '') + ' · ' + r.stateText + (st.can ? '' : (' · ' + st.why));
    html += '<button type="button" role="option" aria-selected="' + (o.key === SHOP_SEL ? 'true' : 'false') + '" class="a1mr-tile ' + shopTileClass(rk, extra.trim()) + '" data-offer="' + esc(o.key) + '" data-state="' + (st.can ? 'ready' : 'blocked') + '" data-rarity="' + esc(rk) + '" aria-label="' + esc(aria) + '">' +
      '<span class="a1mr-tile-art">' + offerIconHtml(o) + '</span>' +
      '<b class="a1mr-tile-name">' + esc(o.name) + '</b>' +
      '<span class="a1mr-tile-rar">' + esc(rarityName(rk)) + '</span>' +
      (o.price ? '<span class="a1mr-tile-price"><i class="a1mr-coin" aria-hidden="true"></i>' + o.price + ' G</span>' : '<span class="a1mr-tile-price">—</span>') +
      '<span class="a1mr-tile-state">' + esc(r.stateText) + '</span>' +
    '</button>';
  });
  listEl.innerHTML = html;
  renderShopBar(v);
  var g = doc.getElementById('a1mrGold'); if (g) g.innerHTML = '보유 <b>' + (S.gold || 0) + ' G</b>';
  var dEl = doc.getElementById('a1mrDay'); if (dEl) dEl.textContent = '오늘의 행상 · ' + offers.day.slice(4, 6) + '월 ' + offers.day.slice(6, 8) + '일' + (offers.rareInStock ? ' · 희귀 물건 있음' : '');
}

function selectOffer(key) {
  if (!SHOP_UI.open || !key) return SHOP_SEL;
  SHOP_SEL = key;
  sfx('ui');
  renderShop(true);
  return SHOP_SEL;
}

function openShop() {
  ensureShopPanel();
  var d = doc && doc.getElementById(SHOP_PANEL_ID); if (!d) return false;
  SHOP_UI.open = true;
  _shopSig = '';
  renderShop(true);
  d.classList.remove('a1-hidden');
  if (M3D.promptOn) setPrompt(false);
  sfx('ui');
  return true;
}
function closeShop() {
  if (!SHOP_UI.open) return false;
  SHOP_UI.open = false;
  _shopSig = '';
  var d = doc && doc.getElementById(SHOP_PANEL_ID); if (d) d.classList.add('a1-hidden');
  sfx('ui');
  return true;
}

/* P0 — 구매 직전 스냅샷(골드·물약·재료·가방·장착·상점 상태)와 실패 복구 */
function snapshotShopPurchase(S) {
  var eq = {}; Object.keys(S.equipped || {}).forEach(function (k) { eq[k] = S.equipped[k]; });
  return {
    gold: S.gold, potions: JSON.parse(JSON.stringify(S.potions || {})), mats: JSON.parse(JSON.stringify(S.mats || {})),
    backpack: (S.backpack || []).slice(), equipped: eq, state: JSON.parse(JSON.stringify(STATE))
  };
}
function restoreShopPurchase(S, snap) {
  if (!snap) return;
  S.gold = snap.gold;
  if (S.potions) { Object.keys(S.potions).forEach(function (k) { delete S.potions[k]; }); Object.keys(snap.potions).forEach(function (k) { S.potions[k] = snap.potions[k]; }); }
  if (S.mats) { Object.keys(S.mats).forEach(function (k) { delete S.mats[k]; }); Object.keys(snap.mats).forEach(function (k) { S.mats[k] = snap.mats[k]; }); }
  if (Array.isArray(S.backpack)) { S.backpack.length = 0; for (var i = 0; i < snap.backpack.length; i++) S.backpack.push(snap.backpack[i]); }
  if (S.equipped) { Object.keys(S.equipped).forEach(function (k) { S.equipped[k] = snap.equipped[k] || null; }); }
  STATE = JSON.parse(JSON.stringify(snap.state));
}
function buyOffer(key, expect) {
  var A = a1(); if (!A || !A.S) return { ok: false, reason: 'no-player' };
  var S = A.S;
  try { if (S.dead) return { ok: false, reason: 'dead' }; } catch (e) {}
  var offers = computeOffers();
  var o = null;
  for (var i = 0; i < offers.offers.length; i++) if (offers.offers[i].key === key) { o = offers.offers[i]; break; }
  if (!o) return { ok: false, reason: 'unknown' };
  /* ① 화면 선택과 실제 구매의 itemId·price·day 재검증 (자정 넘어 행상이 바뀐 뒤 옛 화면 클릭 차단) */
  var stale = false;
  if (expect) {
    if (expect.day && String(expect.day) !== offers.day) stale = true;
    if (expect.gearId !== undefined && (o.gearId || null) !== (expect.gearId || null)) stale = true;
    if (expect.price !== undefined && (o.price | 0) !== (expect.price | 0)) stale = true;
  }
  if (!stale && SHOP_UI.open && SHOP_VIEW.day) {
    var shown = SHOP_VIEW.offers[key];
    if (SHOP_VIEW.day !== offers.day || !shown || shown.sig !== shopViewSig(o)) stale = true;
  }
  if (stale) {
    SHOP_LAST.fails++; SHOP_LAST.lastAction = 'offer-changed:' + key; SHOP_LAST.lastAt = Date.now();
    _shopSig = ''; if (SHOP_UI.open) renderShop(true);
    toast('떠돌이 상인 — 날짜가 바뀌어 행상의 물건이 바뀌었다. 새 물건을 확인하십시오.');
    sfx('ui');
    return { ok: false, reason: 'offer-changed', key: key, day: offers.day, offer: { gearId: o.gearId || null, price: o.price | 0, day: offers.day } };
  }
  var owned = ownedGearIds();
  var st = shopRowState(o, S, offers.day, owned);
  if (!st.can) {
    SHOP_LAST.fails++; SHOP_LAST.lastAction = 'blocked:' + key + ':' + st.why; SHOP_LAST.lastAt = Date.now();
    if (st.why === '보유 중') SHOP_LAST.blockedOwned++;
    else if (st.why === '골드 부족') SHOP_LAST.blockedGold++;
    else SHOP_LAST.blockedSoldOut++;
    toast('떠돌이 상인 — ' + o.name + ' : ' + st.why);
    sfx('ui'); renderShop(true);
    return { ok: false, reason: st.why, key: key };
  }
  var now = Date.now();
  if (now - _buyLock < 450) {           /* 연타·중복 구매 가드(느린 기기 포함 0.45초) */
    SHOP_LAST.throttled++; SHOP_LAST.lastAction = 'throttled:' + key;
    return { ok: false, reason: 'throttled', key: key };
  }
  _buyLock = now;
  var snapBefore = snapshotShopPurchase(S);
  /* 결제 */
  S.gold = Math.max(0, (S.gold || 0) - o.price);
  var detail = '';
  if (o.type === 'potion') {
    S.potions[o.potion] = (S.potions[o.potion] | 0) + 1;
    detail = o.name + ' ×1';
  } else if (o.type === 'mats') {
    Object.keys(o.mats).forEach(function (k) { S.mats[k] = (S.mats[k] | 0) + o.mats[k]; });
    detail = MAT_LABEL[Object.keys(o.mats)[0]] + ' 등 재료';
  } else if (o.type === 'gear') {
    var res = null;
    try { res = A.qaGrantCatalog ? A.qaGrantCatalog(o.gearId) : null; } catch (e2) { res = null; }
    if (!res) {
      /* 지급 실패 → 전체 원상 복구 */
      restoreShopPurchase(S, snapBefore);
      try { if (A.recalcStats) A.recalcStats(); if (A.updateHud) A.updateHud(); } catch (e2b) {}
      SHOP_LAST.fails++; SHOP_LAST.lastAction = 'grant-failed:' + key; SHOP_LAST.lastAt = Date.now();
      toast('떠돌이 상인 — 물건을 건네지 못했다 (골드 환급)');
      if (SHOP_UI.open) renderShop(true); return { ok: false, reason: 'grant-failed', key: key };
    }
    if (o.limitedDay) STATE.shop.soldRareDay = o.limitedDay;
    detail = o.name + (res.equipped ? ' — 바로 장착' : ' — 가방 보관');
  }
  STATE.shop.day = offers.day; STATE.shop.bought = (STATE.shop.bought | 0) + 1;
  STATE.shop.buyBy[key] = (STATE.shop.buyBy[key] | 0) + 1;
  /* ② 캐릭터 저장(saveNow) 결과를 먼저 확인 — 실패하면 골드/아이템/재고 확정 없이 롤백 */
  var charOk = false;
  try {
    if (typeof A.saveNow === 'function') { var sr = A.saveNow(); charOk = !!(sr && sr.ok === true); }
    else charOk = true;
  } catch (eSave) { charOk = false; }
  if (!charOk) {
    restoreShopPurchase(S, snapBefore);
    try { if (A.recalcStats) A.recalcStats(); if (A.updateHud) A.updateHud(); } catch (e5) {}
    SHOP_LAST.fails++; SHOP_LAST.lastAction = 'save-failed:' + key; SHOP_LAST.lastAt = Date.now();
    toast('떠돌이 상인 — 저장에 실패해 거래를 취소했다');
    if (SHOP_UI.open) renderShop(true);
    return { ok: false, reason: 'save-failed', key: key };
  }
  /* ③ 상점 상태 저장(saveState)도 확인 — 실패하면 캐릭터 저장까지 원래 스냅샷으로 되돌린다 */
  if (!saveState()) {
    restoreShopPurchase(S, snapBefore);
    try { var sr2 = A.saveNow(); } catch (eSave2) {}
    try { saveState(); } catch (eS3) {}
    try { if (A.recalcStats) A.recalcStats(); if (A.updateHud) A.updateHud(); } catch (e6) {}
    SHOP_LAST.fails++; SHOP_LAST.lastAction = 'shop-save-failed:' + key; SHOP_LAST.lastAt = Date.now();
    toast('떠돌이 상인 — 상점 기록 저장에 실패해 거래를 취소했다');
    if (SHOP_UI.open) renderShop(true);
    return { ok: false, reason: 'shop-save-failed', key: key };
  }
  SHOP_LAST.buys++; SHOP_LAST.lastAction = 'buy:' + key; SHOP_LAST.lastAt = now;
  sfx('gold');
  toast('떠돌이 상인 — ' + detail + ' · ' + o.price + ' G (보유 ' + S.gold + ' G)');
  try { if (A.updateHud) A.updateHud(); } catch (e3) {}
  SHOP_SEL = key;
  if (SHOP_UI.open) renderShop(true);
  return { ok: true, key: key, price: o.price, gold: S.gold, detail: detail, day: offers.day };
}

/* ═══════════════════════════════════════════════════════════════════════════
   상인 행동 메달 · 프롬프트 · 입력
   ═══════════════════════════════════════════════════════════════════════════ */
var ACT_BTN = null, ACT_PROMPT = null;
function ensureActDom() {
  if (!doc || ACT_BTN) return;
  ACT_BTN = doc.getElementById('a1MerchAct');
  if (!ACT_BTN) {
    ACT_BTN = doc.createElement('button');
    ACT_BTN.type = 'button'; ACT_BTN.id = 'a1MerchAct'; ACT_BTN.setAttribute('aria-label', '떠돌이 상인에게 말 걸기');
    ACT_BTN.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.6 8.6h14.8l-1.4 9.8H6L4.6 8.6z"/><path d="M8.4 8.6V7a3.6 3.6 0 0 1 7.2 0v1.6"/></svg><span class="a1mr-actlab">말 걸기</span>';
    (doc.body || doc.documentElement).appendChild(ACT_BTN);
    ACT_BTN.addEventListener('click', function (e) { if (e) e.stopPropagation(); openShop(); });
  }
  ACT_PROMPT = doc.getElementById('a1MerchPrompt');
  if (!ACT_PROMPT) {
    ACT_PROMPT = doc.createElement('div');
    ACT_PROMPT.id = 'a1MerchPrompt'; ACT_PROMPT.className = 'a1-glass';
    ACT_PROMPT.innerHTML = '<b>떠돌이 상인 오르반</b>에게 말 걸기 — E';
    (doc.body || doc.documentElement).appendChild(ACT_PROMPT);
  }
}
function setPrompt(on) {
  if (M3D.promptOn === !!on) return;
  M3D.promptOn = !!on;
  ensureActDom();
  if (ACT_BTN) ACT_BTN.classList.toggle('is-on', !!on);
  if (ACT_PROMPT) ACT_PROMPT.classList.toggle('is-on', !!on);
  if (on) syncActRect();
}
function syncActRect() {
  if (!ACT_BTN || !M3D.promptOn) return;
  try {
    var t = doc.getElementById('tAct');
    if (t) {
      var r = t.getBoundingClientRect();
      if (r.width > 8 && r.height > 8) {
        ACT_BTN.style.left = Math.round(r.left) + 'px'; ACT_BTN.style.top = Math.round(r.top) + 'px';
        ACT_BTN.style.width = Math.round(r.width) + 'px'; ACT_BTN.style.height = Math.round(r.height) + 'px';
        return;
      }
    }
  } catch (e) {}
  /* 폴백 — 우하단 */
  var s = Math.min(window.innerWidth || 800, window.innerHeight || 450) * 0.2;
  s = Math.max(54, Math.min(92, s));
  ACT_BTN.style.width = s + 'px'; ACT_BTN.style.height = s + 'px';
  ACT_BTN.style.left = ((window.innerWidth || 800) - s - 26) + 'px';
  ACT_BTN.style.top = ((window.innerHeight || 450) - s - 26) + 'px';
}

function modalBusy(A) {
  if (!A) return true;
  if (A.mode !== 'outdoor') return true;
  try { if (A.S && A.S.dead) return true; } catch (e) {}
  if (A.bagOpen || A.npcTalkOpen || A.charWinOpen || A.questOpen) return true;
  try { if (A.npcTalkState && A.npcTalkState().open) return true; } catch (e2) {}
  try { if (A.menuState && A.menuState().visible) return true; } catch (e3) {}
  try { var o = A.opening ? A.opening() : null; if (o && ((o.wake && o.wake.active && !o.wake.done) || (o.chestCinema && o.chestCinema.active) || o.phase !== 'free')) return true; } catch (e4) {}
  try { if (win.Act1CharWindow && win.Act1CharWindow.isOpen && win.Act1CharWindow.isOpen()) return true; } catch (e5) {}
  return false;
}

function onKey(e) {
  var code = e.code || '';
  var A = a1();
  if (SHOP_UI.open || RUMOR_UI.open) {
    if (code === 'Escape' || (code === 'KeyE' && !e.repeat)) {
      if (SHOP_UI.open) closeShop(); else closeRumors();
      e.preventDefault(); e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      return;
    }
    /* 패널이 열린 동안 이동 · 공격 · 다른 상호작용 입력을 막는다 (F 키 제외) */
    if (!/^F\d+$/.test(code)) {
      e.preventDefault();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    }
    return;
  }
  if (code === 'KeyE' && !e.repeat && M3D.promptOn && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (RUMOR_UI.open || SHOP_UI.open) return;
    e.preventDefault(); e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    openShop();
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   루프 — 상인 표정/호흡 · 이름표 페이드 · 가까울 때 메달 표시
   ═══════════════════════════════════════════════════════════════════════════ */
var _raf = 0, _lastT = 0, _t = 0, _uiT = 0, _hooked = false, _bootChecked = false;
function loop(now) {
  _raf = 0;
  if (!win.Act1InnRumors) return;
  try {
    var A = a1();
    if (A && A.booted) {
      if (!_bootChecked) {
        _bootChecked = true;
        /* ?mode=new(새로 시작하기) — 부팅 뒤 BOOT_MODE 확정 시 한 번 더 확인해 초기화 */
        try {
          if (bootModeNow() === 'new' && (STATE.listened > 0 || Object.keys(STATE.seen).length > 0 || (STATE.shop && (STATE.shop.bought > 0 || STATE.shop.soldRareDay)))) {
            STATE = freshState();
            try { if (win.localStorage) win.localStorage.removeItem(STORAGE_KEY); } catch (e0) {}
          }
        } catch (e1) {}
      }
      if (!_hooked) { _hooked = true; injectCss(); ensureRumorPanel(); ensureShopPanel(); ensureActDom(); }
      if (!M3D.bound) { var tw = townNow(); if (tw) loadMerchant(tw); }
      var dt = Math.min(0.05, Math.max(0.001, (now - _lastT) / 1000));
      _t += dt;
      var pl = A.player;
      var px = (pl && isFinite(pl.x)) ? pl.x : NaN, pz = (pl && isFinite(pl.z)) ? pl.z : NaN;
      var hasP = isFinite(px) && isFinite(pz);
      M3D.dist = hasP ? Math.hypot(px - MERCHANT.x, pz - MERCHANT.z) : 99;
      /* 호흡 + 이름표 페이드 */
      if (M3D.body) {
        var rm = false; try { rm = !!(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e0) {}
        M3D.body.scale.y = rm ? 1 : 1 + 0.008 * Math.sin(_t * 1.55 + MERCHANT.phase);
        M3D.body.rotation.z = rm ? 0 : 0.004 * Math.sin(_t * 1.55 * 0.5 + MERCHANT.phase * 1.7);
      }
      if (M3D.label) {
        var d = hasP ? M3D.dist : NaN;
        var a = isFinite(d) ? 1 - smooth01((d - (MERCHANT.labelRadius - 1.4)) / 1.4) : 0;
        M3D.labelVisible = a > 0.004;
        M3D.label.visible = M3D.labelVisible;
        if (M3D.label.visible) { M3D.label.material.opacity = a; M3D.label.position.y = MERCHANT.height + MERCHANT.labelLift + 0.022 * Math.sin(_t * 1.35 + MERCHANT.phase); }
      }
      /* 프롬프트 판정 — 5Hz */
      _uiT += dt;
      if (_uiT >= 0.2) {
        _uiT = 0;
        var can = !modalBusy(A) && M3D.dist <= MERCHANT.reach && !SHOP_UI.open && !RUMOR_UI.open;
        /* 다른 상호작용 대상이 떠 있으면(같은 자리 NPC 등) 양보 — 상인 자리는 겹침 0 이지만 안전빵 */
        if (can) {
          try { var stt = A.npcTalkState ? A.npcTalkState() : null; if (stt && stt.open) can = false; } catch (e1) {}
        }
        M3D.near = M3D.dist <= MERCHANT.reach;
        if (M3D.promptOn !== can) setPrompt(can);
        if (M3D.promptOn) syncActRect();
        if (SHOP_UI.open) renderShop();
        if (RUMOR_UI.open) renderRumor(false);
        /* 여관 주인 버튼 재주입(팝오버 새 렌더 대비) */
        kickRumorBtn();
      }
      /* 존 이탈 시 패널 닫기 */
      if ((SHOP_UI.open || RUMOR_UI.open) && A.mode !== 'outdoor') { closeShop(); closeRumors(); }
    }
  } catch (e) { M3D.error = 'loop:' + String(e && e.message || e); }
  _lastT = now;
  _raf = requestAnimationFrame(loop);
}

function boot() {
  if (!doc) return;
  loadState();
  injectCss();
  ensureRumorPanel(); ensureShopPanel(); ensureActDom();
  win.addEventListener('keydown', onKey, true);
  var tries = 0;
  var timer = setInterval(function () {
    tries++;
    injectInnRumorButton();
    if (doc.getElementById('npcTalkActions')) clearInterval(timer);
    if (tries > 200) clearInterval(timer);
  }, 300);
  _lastT = performance.now();
  if (!_raf) _raf = requestAnimationFrame(loop);
}

/* ═══════════════════════════════════════════════════════════════════════════
   공개 API
   ═══════════════════════════════════════════════════════════════════════════ */
function info() {
  var rot = rumorRotation();
  return {
    module: MODULE_ID, version: MODULE_VERSION, stage: stageNow(),
    rumorOpen: RUMOR_UI.open, rumorCurrent: RUMOR_UI.current ? { id: RUMOR_UI.current.id, tag: RUMOR_UI.current.tag, text: RUMOR_UI.current.text } : null,
    rumorRotationIds: rot.map(function (r) { return r.id; }), rumorCount: RUMORS.length,
    shopOpen: SHOP_UI.open, gold: (a1() && a1().S) ? a1().S.gold : null,
    merchant: {
      bound: M3D.bound, status: M3D.status, error: M3D.error, loading: M3D.loading,
      x: M3D.x, z: M3D.z, yaw: Math.round(M3D.yaw * 1000) / 1000, groundY: Math.round(M3D.groundY * 1000) / 1000,
      scale: M3D.scale, footOffset: M3D.footOffset, height: MERCHANT.height,
      inScene: !!(M3D.pivot && M3D.pivot.parent), pivotName: M3D.pivot ? M3D.pivot.name : null,
      labelVisible: M3D.labelVisible, hasLabel: !!M3D.label, hasProps: !!M3D.propGrp, hasBlob: !!M3D.blob,
      near: M3D.near, promptOn: M3D.promptOn, dist: Math.round(M3D.dist * 100) / 100, reach: MERCHANT.reach,
      glb: MERCHANT.glb, mats: M3D.mats.length
    },
    last: Object.assign({}, SHOP_LAST), saved: !!(win.localStorage && win.localStorage.getItem(STORAGE_KEY))
  };
}
function shopState() {
  var offers = computeOffers();
  var S = (a1() && a1().S) ? a1().S : { gold: 0, potions: {}, mats: {} };
  var owned = ownedGearIds();
  return {
    open: SHOP_UI.open, gold: S.gold || 0, day: offers.day, rareInStock: offers.rareInStock, selected: SHOP_SEL,
    forceRare: _forceRare, soldRareDay: STATE.shop.soldRareDay, bought: STATE.shop.bought || 0,
    offers: offers.offers.map(function (o) { var st = shopRowState(o, S, offers.day, owned); return { key: o.key, type: o.type, name: o.name, sub: o.sub, price: o.price, gearId: o.gearId || null, rarity: o.rarity || null, soldOut: !!o.soldOut, can: st.can, why: st.why }; })
  };
}
function rumorState() {
  var rot = rumorRotation();
  var cur = rot[((STATE.rumorCursor % Math.max(1, rot.length)) + rot.length) % Math.max(1, rot.length)] || null;
  return {
    open: RUMOR_UI.open, cursor: STATE.rumorCursor, listened: STATE.listened || 0, stage: stageNow(),
    rotation: rot.map(function (r) { return { id: r.id, tag: r.tag, text: r.text }; }),
    current: cur ? { id: cur.id, tag: cur.tag, text: cur.text } : null,
    seenCount: Object.keys(STATE.seen).length, seen: Object.assign({}, STATE.seen),
    dom: (function () {
      var line = doc && doc.getElementById('a1irLine');
      var tag = doc && doc.getElementById('a1irTag');
      return { visible: !!(doc && doc.getElementById('a1InnRumors') && !doc.getElementById('a1InnRumors').classList.contains('a1-hidden')), line: line ? line.textContent : '', tag: tag ? tag.textContent : '' };
    })()
  };
}
function setForceRare(v) { _forceRare = (v === null || v === undefined) ? null : !!v; if (SHOP_UI.open) renderShop(); return _forceRare; }

const API = {
  MODULE_ID, MODULE_VERSION, STORAGE_KEY, MERCHANT, RUMORS, UNCOMMON_POOL, RARE_POOL,
  info: info, rumorState: rumorState, rumorRotation: rumorRotation,
  openRumors: openRumors, closeRumors: closeRumors, nextRumor: nextRumor,
  openShop: openShop, closeShop: closeShop, shopState: shopState, offers: function () { return computeOffers(); }, selectOffer: selectOffer,
  buyOffer: buyOffer, setForceRare: setForceRare,
  state: function () { return JSON.parse(JSON.stringify(STATE)); },
  _m3d: M3D,
  _dbg: function () { return { raf: _raf, hooked: _hooked, t: Math.round(_t * 100) / 100, uiT: Math.round(_uiT * 1000) / 1000, dist: M3D.dist, bound: M3D.bound, loading: M3D.loading, status: M3D.status, error: M3D.error, promptOn: M3D.promptOn }; }
};

if (typeof window !== 'undefined') {
  window.Act1InnRumors = API;
  try { window.dispatchEvent(new CustomEvent('act1-inn-rumors-ready')); } catch (e) {}
}
export default API;

if (doc) {
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else boot();
}
