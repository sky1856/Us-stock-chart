/* ============================================================================
 * act1_hud_v3.js — 《꺼져가는 등불의 순례》 1막 확정 시안(concept-village-wheat-hud-v2.png)
 *                 1:1 전투 HUD v3 단독 모듈 (ES 모듈 · 신규 파일 · 기존 파일 0줄 수정)
 * ────────────────────────────────────────────────────────────────────────────
 * 사용법
 *   import { mountHudV3 } from './src/act1/act1_hud_v3.js';
 *   const hud = mountHudV3(document.getElementById('hv3-root') || document.body, {
 *     onAttack, onHeavy, onDodge, onSkill(n 1..3), onPotion('hp'|'mp'),
 *     onInteract, onBag, onRank, onQuest, onMenu, onSlot(i), onJoystick({active,x,y,len})
 *   }, { initial: {...}, pointerJoystick: false });
 *   hud.update({ hp, maxHp, mp, maxMp, level, gold, expPct, quest, potions, portrait, interact });
 *   hud.setCooldown('attack'|'heavy'|'dodge'|'skill1'|'skill2'|'skill3', frac 0..1, sec);
 *
 * · CSS  : ./act1_hud_v3.css (같은 폴더 · <link rel="stylesheet"> 한 줄)
 * · 배치  : layout() 이 창 크기·safe-area(노치)를 읽어 전부 px 로 배치 (데스크톱 1344×756 시안 비율,
 *           모바일 가로 844×390 노치는 컴팩트 규격 · 터치 영역 40px+)
 * · 기존 1막 HUD 와 같은 DOM id 사용(barHp · txtHp · barMp · txtMp · a1LvBadge · a1Gold ·
 *   a1MinimapCv · a1Stick · a1StickKnob · tAtk · tHeavy · tDodge · pBtnHp · pBtnMp ·
 *   a1BagBtn · a1MenuRank · a1MenuQuests · a1MenuSettings · a1QuestToggle · a1QCnt · a1QCur ·
 *   a1ExpBar · barExp · txtExp · a1Emblem · a1PortraitImg) → act1_combat.js 가 그대로 갱신 가능
 *   (단 구형 #a1Stats·#a1MiniWrap·#a1QuestBox·#a1Touch 는 새 루트(#a1HudV3)로 대체되므로
 *    act1.html 교체 시 구 HUD 마크업은 제거한다).
 * · 결정론: Math.random 0 (미니맵 지형은 고정 시드 LCG) · 외부 URL 0 · 의존성 0
 * ========================================================================== */

export const MODULE_ID = 'act1_hud_v3';
export const MODULE_VERSION = '1.2.0';

/* ──────────────────────────────────────────────────────────────────────────
 * SVG 아이콘 — 확정 시안 화법
 *  · 메뉴 4종: 네모 박스 없는 실버 메탈 라인 글리프(공유 그라데이션 #hv3-silver)
 *  · 전투 부채꼴: 아이콘만 (글자 없음) · 은은한 에칭 라인 화법
 *  · 공격: 파란 발광 링 위의 은빛 검 하나
 * ────────────────────────────────────────────────────────────────────────── */
const SVG_DEFS =
  '<svg class="hv3-defs" aria-hidden="true" focusable="false" width="0" height="0">' +
  '<defs>' +
  '<linearGradient id="hv3-silver" x1="0" y1="0" x2="0" y2="1">' +
  '<stop offset="0" stop-color="#fffdf7"/><stop offset=".42" stop-color="#ddd8cc"/>' +
  '<stop offset=".72" stop-color="#b1ab9e"/><stop offset="1" stop-color="#837e74"/>' +
  '</linearGradient>' +
  '<linearGradient id="hv3-silver-2" x1="0" y1="0" x2="0" y2="1">' +
  '<stop offset="0" stop-color="#f2efe7"/><stop offset="1" stop-color="#9b968b"/>' +
  '</linearGradient>' +
  '<linearGradient id="hv3-blade" x1="0" y1="0" x2="1" y2="1">' +
  '<stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#d3e0ee"/>' +
  '<stop offset="1" stop-color="#8ea3b8"/>' +
  '</linearGradient>' +
  '<linearGradient id="hv3-hilt" x1="0" y1="0" x2="0" y2="1">' +
  '<stop offset="0" stop-color="#f1f5fa"/><stop offset="1" stop-color="#97a3b0"/>' +
  '</linearGradient>' +
  '<radialGradient id="hv3-coin" cx=".35" cy=".3" r=".82">' +
  '<stop offset="0" stop-color="#fff3bc"/><stop offset=".45" stop-color="#e7b550"/>' +
  '<stop offset=".85" stop-color="#a2702a"/><stop offset="1" stop-color="#6b4715"/>' +
  '</radialGradient>' +
  '</defs></svg>';

/* 메뉴 4종 — 실버 메탈 글리프 (다크 외곽선 + 그라데이션 은색) */
const MENU_ICONS = {
  bag:
    '<path d="M22 22V17c0-5.2 4.2-9 10-9s10 3.8 10 9v5" fill="none" stroke="url(#hv3-silver)" stroke-width="5" stroke-linecap="round"/>' +
    '<path d="M13 24h38c3.4 0 6 2.7 6 6v21c0 3.4-2.7 6-6 6H13c-3.4 0-6-2.6-6-6V30c0-3.3 2.6-6 6-6z" fill="url(#hv3-silver)" stroke="#15130f" stroke-width="2.6" stroke-linejoin="round"/>' +
    '<path d="M7 32c7 5.4 16 8.4 25 8.4S50 37.4 57 32" fill="none" stroke="#15130f" stroke-width="2.6" stroke-linecap="round"/>' +
    '<rect x="27" y="30" width="10" height="11.5" rx="2.6" fill="#f6f2e8" stroke="#15130f" stroke-width="2.4"/>',
  helm:
    '<path d="M12 36C12 18 20.5 6 32 6s20 12 20 30v17l-7 5V35H19v23l-7-5V36z" fill="url(#hv3-silver)" stroke="#15130f" stroke-width="2.6" stroke-linejoin="round"/>' +
    '<path d="M19 27h26v7H34.6v13h-5.2V34H19v-7z" fill="#15130f"/>' +
    '<path d="M22 18c2.6-4.4 6-6.8 10-6.8" fill="none" stroke="rgba(255,253,244,.75)" stroke-width="2.4" stroke-linecap="round"/>',
  quest:
    '<path d="M8 15c8-4.4 16-4.4 24 0 8-4.4 16-4.4 24 0v33c-8-4.4-16-4.4-24 0-8-4.4-16-4.4-24 0V15z" fill="url(#hv3-silver)" stroke="#15130f" stroke-width="2.6" stroke-linejoin="round"/>' +
    '<path d="M32 15.4v32.8" stroke="#15130f" stroke-width="2.6"/>' +
    '<path d="M14.6 25c0-4.4 3-7.4 6.8-7.4 3.8 0 6.6 2.8 6.6 6.6 0 3.4-3 4.4-4.8 6.2-1 1-1.4 1.8-1.4 3.2" fill="none" stroke="#15130f" stroke-width="3.6" stroke-linecap="round"/>' +
    '<circle cx="21.6" cy="41" r="2.4" fill="#15130f"/>' +
    '<path d="M39 22h11M39 28h11M39 34h8" fill="none" stroke="#15130f" stroke-width="2.6" stroke-linecap="round"/>',
  menu:
    '<rect x="8" y="13" width="48" height="8.4" rx="4.2" fill="url(#hv3-silver)" stroke="#15130f" stroke-width="2.4"/>' +
    '<rect x="8" y="28" width="48" height="8.4" rx="4.2" fill="url(#hv3-silver)" stroke="#15130f" stroke-width="2.4"/>' +
    '<rect x="8" y="43" width="48" height="8.4" rx="4.2" fill="url(#hv3-silver)" stroke="#15130f" stroke-width="2.4"/>'
};

/* ── 컬러 스킬/물약 아이콘 — 저장소 최신 PNG (medieval-guild/assets/skills/*.png) ──
 *  단색 라인 SVG 대신 이미 저장소에 있는 컬러 아이콘을 원형 버튼 안에 꽉 차게(object-fit:cover) 넣는다.
 *  경로는 이 모듈(import.meta.url) 기준 상대 → act1.html · hud-v3-preview.html · qa 하네스 어디서든 동일 */
function skillAsset(file) {
  try { return new URL('../../assets/skills/' + file, import.meta.url).href; }
  catch (e) { return './assets/skills/' + file; }
}
/* 12시 필살기 — 《여신의 등불》 성물 실사 GLB 아이콘(assets/icons/glb/relic-lantern-stage1.png) */
function relicAsset(file) {
  try { return new URL('../../assets/icons/glb/' + file, import.meta.url).href; }
  catch (e) { return './assets/icons/glb/' + file; }
}
const SKILL_ICON = {
  attack:   skillAsset('basic_attack.png'),   /* 기본 공격 — 교차 검 */
  heavy:    skillAsset('whirlwind.png'),      /* 강공격 — 붉은 회오리 */
  dodge:    skillAsset('dash.png'),           /* 회피 — 질주 잔상 */
  skill1:   skillAsset('fireball.png'),       /* 주력 스킬 1 (기본 기술서 해금) */
  skill2:   skillAsset('multishot.png'),      /* 주력 스킬 2 */
  ult:      relicAsset('relic-lantern-stage1.png'),   /* 필살기 — 《여신의 등불》 꺼져가는 불씨 */
  reserve:  skillAsset('poison_dagger.png'),  /* 독 단검(예비) */
  potionHp: skillAsset('hp_potion.png'),      /* HP 물약 */
  potionMp: skillAsset('mp_potion.png')       /* MP 물약 */
};

/* 잠금 실루엣 배지 — 어두운 윤곽 위에 덮이는 자물쇠 (DOM <svg> 아님 — CSS 배경 데이터 URI) */
const LOCK_BG = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 64 64\'%3E%3Cpath d=\'M20 29V20a12 12 0 0 1 24 0v9\' fill=\'none\' stroke=\'%23d6ccb4\' stroke-width=\'5\' stroke-linecap=\'round\'/%3E%3Crect x=\'13\' y=\'28\' width=\'38\' height=\'27\' rx=\'6\' fill=\'none\' stroke=\'%23d6ccb4\' stroke-width=\'5\'/%3E%3Ccircle cx=\'32\' cy=\'41\' r=\'3.6\' fill=\'%23d6ccb4\'/%3E%3C/svg%3E")';

function pngIcon(src, cls) {
  return '<img class="hv3-cbtn__img' + (cls ? ' ' + cls : '') + '" src="' + src + '" alt="" aria-hidden="true" draggable="false">';
}

/* 부채꼴 동적 상호작용 아이콘 — 라인 에칭 (currentColor · 글자 0) */
const LINE_G = '<g fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round">';

const INTERACT_ICON = /* 상호작용 — 도는 화살표 + 손가락 점 */ LINE_G +
  '<path d="M51 31 A19 19 0 1 1 41 15"/>' +
  '<path d="M41 8 L42 16 L33 17"/>' +
  '<circle cx="32" cy="32" r="5" fill="currentColor" stroke="none"/>' +
  '</g>';

const COIN_ICON =
  '<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">' +
  '<circle cx="32" cy="32" r="27" fill="url(#hv3-coin)" stroke="#6b4715" stroke-width="3.4"/>' +
  '<circle cx="32" cy="32" r="19.5" fill="none" stroke="#8f6320" stroke-width="2.4" opacity=".85"/>' +
  '<path d="M23 39 L27 24 L32 32 L37 24 L41 39" fill="none" stroke="#8a5c1c" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>' +
  '<path d="M12 22 C16 12 25 7 34 7" fill="none" stroke="rgba(255,255,240,.65)" stroke-width="3" stroke-linecap="round"/>' +
  '</svg>';

/* 좌상단 HP/MP 바 왼쪽 시작점 아이콘 힌트 — 방패(HP) · 물방울(MP) */
const SHIELD_ICON =
  '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">' +
  '<path d="M8 .9 13.8 2.7v4.9c0 3.7-2.3 6.4-5.8 7.9C4.5 14 2.2 11.3 2.2 7.6V2.7z" fill="#e6bf76" stroke="#2e1c0d" stroke-width="1.1" stroke-linejoin="round"/>' +
  '<path d="M8 2.5 12.3 3.9v3.7c0 2.9-1.7 5-4.3 6.2C5.4 12.6 3.7 10.5 3.7 7.6V3.9z" fill="#9b2c26" stroke="#4a1512" stroke-width=".7"/>' +
  '<path d="M8 4.1v7.6" stroke="rgba(255,226,186,.55)" stroke-width=".8"/>' +
  '</svg>';
const DROP_ICON =
  '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">' +
  '<path d="M8 1.1C8 1.1 3.3 6.5 3.3 10a4.7 4.7 0 0 0 9.4 0C12.7 6.5 8 1.1 8 1.1z" fill="#4f9be8" stroke="#0c2544" stroke-width="1.1"/>' +
  '<path d="M6 10.4c.2 1.5 1.1 2.4 2.4 2.6" fill="none" stroke="rgba(224,244,255,.75)" stroke-width="1.1" stroke-linecap="round"/>' +
  '</svg>';

function silverSvg(inner) {
  return '<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">' + inner + '</svg>';
}
function lineSvg(inner, cls) {
  return '<svg class="hv3-ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' + inner + '</svg>';
}

/* 부채꼴 배치 — 엄지 호(Arc) 인체공학 재배치 (박지훈 님: "부채꼴 스킬 사용편하게" · "위치조정" · "오른쪽 밑은 손가락이 눌러지나")
 *  · 파란 발광 기본 공격(tAtk)을 우하단 안전 여백 안 기준점으로 두고,
 *    스킬 5개는 오직 왼쪽~위쪽 방향(9시 → 12시 = 186° ~ 274.4°, 22.1° 등간격)에만 배치.
 *  · 2026-12-26 1막 3단계 해금 공식(박지훈 님 확정) 반영:
 *      186°(9시) = hv3-tSkill1 — 주력 스킬(기본 기술서로 해금 · 수령 전 잠금 실루엣)
 *      208.1°   = tHeavy       — 강공격
 *      230.2°   = hv3-tSkill2 — 주력 스킬 2
 *      252.3°   = tDodge       — 회피 구르기
 *      274.4°(12시) = hv3-tSkill3 — 필살기 《등불 각성기》(여신의 등불로 해금 · 100% 발광)
 *  · 오른쪽 아래·바로 아래(3시~6시)에는 스킬을 두지 않는다(손바닥·홈바에 가림). */
const ORBIT = [
  { id: 'hv3-tSkill1', act: 'skill1', deg: 186 },
  { id: 'tHeavy', act: 'heavy', deg: 208.1 },
  { id: 'hv3-tSkill2', act: 'skill2', deg: 230.2 },
  { id: 'tDodge', act: 'dodge', deg: 252.3 },
  { id: 'hv3-tSkill3', act: 'ult', deg: 274.4 },
  { id: 'tAct', act: 'interact', deg: 165, inner: true, hidden: true }
];
const ARC_STEP_DEG = 22.1;   /* 스킬 5개 등간격 — 186° → 274.4° (9시 → 12시) */

const SLOT_COUNT = 8;
const SLOT_VISIBLE = 6;

/* 하단 중앙 퀵슬롯 — 용도별 3그룹 × 2칸 (요리/버프 · 비약/귀환 · 탐험/탈것) + 숨김 2칸(DOM/ID 호환) */
const SLOT_GROUPS = [
  { key: 'cook', label: '요리', slots: [0, 1], wm: 'wmCook' },
  { key: 'elixir', label: '비약', slots: [2, 3], wm: 'wmElixir' },
  { key: 'explore', label: '탐험', slots: [4, 5], wm: 'wmExplore' }
];

/* 빈 퀵슬롯 워터마크 — 그룹 용도를 한눈에 알려주는 작은 반투명 실루엣 */
const SLOT_WM = {
  wmCook: '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><g fill="currentColor"><path d="M11.2 6c.9 0 1.5.7 1.5 1.5V15c0 1.3.6 2.1 1.6 2.4V6.8c0-.8.6-1.3 1.4-1.3s1.4.5 1.4 1.3v10.6c1-.3 1.6-1.1 1.6-2.4V7.5c0-.8.6-1.5 1.5-1.5s1.5.7 1.5 1.5V15c0 3.2-1.9 5.3-4.6 5.9V33c0 1-.8 1.7-1.8 1.7s-1.8-.7-1.8-1.7V20.9c-2.7-.6-4.6-2.7-4.6-5.9V7.5C9.7 6.7 10.3 6 11.2 6z"/><path d="M27 6c2.8 0 5 3 5 7 0 2.7-1.2 4.6-3.2 5.4V33c0 1-.8 1.7-1.8 1.7s-1.8-.7-1.8-1.7V6.6c0-.3.3-.6.8-.6z"/></g><path d="M8 32h24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  wmElixir: '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 7h6M18.5 7v5.2L12 24.5c-1.1 2.2.4 4.8 2.9 4.8h10.2c2.5 0 4-2.6 2.9-4.8l-6.5-12.3V7"/><path d="M13.8 25.5c3 1.6 9.4 1.6 12.4 0"/></g><circle cx="17.4" cy="28.4" r="1.3" fill="currentColor"/><circle cx="21.8" cy="30.2" r="1" fill="currentColor"/></svg>',
  wmExplore: '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6v3M14.5 9h11M17 9c0 6 5 7 5 13 0 4-2 7-2 10M23 9c0 6-5 7-5 13 0 4 2 7 2 10"/><path d="M11 30c3-2.2 5.6-2.2 9 0s6 2.2 9 0"/></g></svg>'
};

/* ── 자동 먹기 (아래로 스와이프 ↓ · 길게 누르기 · 우클릭) — localStorage 저장 ── */
const AUTO_KEYS = ['cook', 'elixir', 'explore', 'hp', 'mp'];
const AUTO_DEFAULT = { cook: false, elixir: false, explore: false, hp: true, mp: true };
const AUTO_STORE_KEY = 'hv3.autoUse.v1';
const AUTO_THRESHOLD_KEY = 'hv3.autoThreshold.v1';
const AUTO_POTION_THRESHOLD = 0.35;   /* 물약 자동 먹기 임계치 — HP/MP 35% 이하 */
const AUTO_POTION_COOLDOWN_MS = 1500; /* 중복 연속 호출 방지 */
const SWIPE_THRESHOLD = 22;           /* ↓ 스와이프 인정 거리(px) */
const LONGPRESS_MS = 650;

const DEFAULT_STATE = {
  level: 1,
  hp: 100, maxHp: 100,
  mp: 60, maxMp: 60,
  gold: 0,
  expPct: 0,
  quest: { index: 1, total: 4, title: '촌장님의 편지' },
  potions: { hp: 2, mp: 1 },
  portrait: '',
  interact: false
};

const clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

function seeded(seed) {
  var s = (seed >>> 0) || 1;
  return function () {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ──────────────────────────────────────────────────────────────────────────
 * 미니맵 지형 레이어 — 확정 시안 2안(concept-hud-topleft-b-engraved.png)의 고밀도 마을 지도
 *  둥근 돌 광장 · 방사형 흙길 · 지붕/건물 배치 · 북쪽/외곽 숲 · 서남 시냇물 · 황금 그리드
 *  overlay=true 이면 본편 paintMinimap 실시간 점/화살표/마커 위에 은은하게(overlay 블렌드) 겹친다.
 *  결정론(고정 시드) · 외부 이미지 0
 * ────────────────────────────────────────────────────────────────────────── */
function paintEngravedVillage(ctx, S, overlay) {
  var U = S / 134;
  var cx = S * 0.5, cy = S * 0.5;
  ctx.save();
  if (overlay) ctx.globalCompositeOperation = 'overlay';
  var i, a, r, x, y;

  if (!overlay) {
    ctx.clearRect(0, 0, S, S);
    var base = ctx.createRadialGradient(cx, cy, S * 0.05, cx, cy, S * 0.78);
    base.addColorStop(0, '#6f6a4c'); base.addColorStop(0.5, '#57523a'); base.addColorStop(0.82, '#3c3826'); base.addColorStop(1, '#262417');
    ctx.fillStyle = base; ctx.fillRect(0, 0, S, S);
    var rnd = seeded(20261226);
    for (i = 0; i < 90; i++) {
      x = rnd() * S; y = rnd() * S; r = (4 + rnd() * 9) * U;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(128,116,72,.20)' : (i % 3 === 1 ? 'rgba(74,84,52,.20)' : 'rgba(160,140,90,.12)');
      ctx.beginPath(); ctx.ellipse(x, y, r * (1 + rnd() * 0.7), r, rnd() * 3, 0, Math.PI * 2); ctx.fill();
    }
  }

  /* 길이 뚫고 나가는 8방향(북·북동·동·남동·남·남서·서·북서) — 숲 사이 틈 */
  var roadDirs = [
    [0.0, -1.0], [0.72, -0.72], [1.0, -0.08], [0.62, 0.78],
    [-0.08, 1.0], [-0.74, 0.68], [-1.0, -0.05], [-0.7, -0.7]
  ];
  function nearRoad(px, py) {
    for (var d = 0; d < roadDirs.length; d++) {
      var dx = px - cx, dy = py - cy;
      var len = Math.sqrt(roadDirs[d][0] * roadDirs[d][0] + roadDirs[d][1] * roadDirs[d][1]);
      var ux = roadDirs[d][0] / len, uy = roadDirs[d][1] / len;
      var t = dx * ux + dy * uy; if (t < 0) continue;
      var px2 = dx - ux * t, py2 = dy - uy * t;
      if (Math.sqrt(px2 * px2 + py2 * py2) < S * 0.075) return true;
    }
    return false;
  }

  /* 외곽 숲 — 북쪽 두터운 띠 + 사방 가장자리 숲 (결정론) */
  var fr = seeded(771);
  var forestCol = overlay ? 'rgba(40,62,34,.9)' : '#2e4027';
  var forestHi = overlay ? 'rgba(66,92,48,.8)' : '#3d5230';
  for (i = 0; i < 420; i++) {
    a = fr() * Math.PI * 2;
    var rad = (0.41 + fr() * 0.22) * S;
    x = cx + Math.cos(a) * rad; y = cy + Math.sin(a) * rad * 0.96;
    if (x < -6 || x > S + 6 || y < -6 || y > S + 6) continue;
    if (nearRoad(x, y)) continue;
    if (y > cy + S * 0.34 && fr() < 0.45) continue;
    r = (4.2 + fr() * 5.2) * U;
    ctx.fillStyle = fr() < 0.35 ? forestHi : forestCol;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  /* 북쪽 숲 띠 (시안처럼 짙은 숲 벽) */
  for (i = 0; i < 80; i++) {
    x = (i / 80) * S + (fr() - 0.5) * 4 * U;
    y = (0.045 + fr() * 0.075) * S;
    if (nearRoad(x, y)) continue;
    r = (4.8 + fr() * 3.6) * U;
    ctx.fillStyle = fr() < 0.4 ? forestHi : forestCol;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }

  /* 서남 시냇물 — 굽이치는 푸른 물줄기 */
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  function stream(w, col) {
    ctx.beginPath();
    ctx.moveTo(S * 0.02, S * 0.66);
    ctx.bezierCurveTo(S * 0.16, S * 0.76, S * 0.24, S * 0.84, S * 0.34, S * 0.88);
    ctx.bezierCurveTo(S * 0.42, S * 0.91, S * 0.46, S * 0.97, S * 0.52, S * 1.02);
    ctx.lineWidth = w; ctx.strokeStyle = col; ctx.stroke();
  }
  stream(8.5 * U, overlay ? 'rgba(36,74,112,.9)' : '#25455f');
  stream(5.6 * U, overlay ? 'rgba(86,150,196,.9)' : '#3f78a3');
  stream(1.8 * U, overlay ? 'rgba(170,220,246,.7)' : 'rgba(160,210,240,.6)');
  ctx.restore();

  /* 방사형 흙길 — 밝은 황토 + 가운데 하이라이트 */
  function road(deg, len, w) {
    var ra = deg * Math.PI / 180;
    var ex = cx + Math.cos(ra) * len, ey = cy + Math.sin(ra) * len;
    var bend = (deg % 45 === 0 ? 0 : 1) * S * 0.03;
    var mx = (cx + ex) / 2 + Math.cos(ra + 1.57) * bend, my = (cy + ey) / 2 + Math.sin(ra + 1.57) * bend;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.quadraticCurveTo(mx, my, ex, ey);
    ctx.lineCap = 'round'; ctx.lineWidth = w; ctx.stroke();
  }
  var roadAngles = [-90, -45, 0, 45, 90, 135, 180, -135];
  for (i = 0; i < roadAngles.length; i++) {
    road(roadAngles[i], S * 0.62, 8.6 * U);
    ctx.strokeStyle = overlay ? 'rgba(120,96,58,.95)' : '#6a5638';
    ctx.stroke();
  }
  for (i = 0; i < roadAngles.length; i++) {
    road(roadAngles[i], S * 0.62, 5.6 * U);
    ctx.strokeStyle = overlay ? 'rgba(236,214,168,.95)' : '#c9b384';
    ctx.stroke();
  }
  for (i = 0; i < roadAngles.length; i++) {
    road(roadAngles[i], S * 0.62, 2.2 * U);
    ctx.strokeStyle = overlay ? 'rgba(255,242,208,.9)' : 'rgba(232,218,182,.85)';
    ctx.stroke();
  }

  /* 둥근 돌 광장 — 조약돌 원 + 바깥 고리 */
  ctx.beginPath(); ctx.arc(cx, cy, S * 0.175, 0, Math.PI * 2);
  var pg = ctx.createRadialGradient(cx - S * 0.04, cy - S * 0.05, S * 0.02, cx, cy, S * 0.18);
  if (!overlay) { pg.addColorStop(0, '#b9aa86'); pg.addColorStop(0.7, '#8f8162'); pg.addColorStop(1, '#6a5f46'); }
  else { pg.addColorStop(0, 'rgba(232,218,186,.95)'); pg.addColorStop(0.7, 'rgba(180,160,120,.9)'); pg.addColorStop(1, 'rgba(120,104,74,.8)'); }
  ctx.fillStyle = pg; ctx.fill();
  ctx.lineWidth = 1.6 * U; ctx.strokeStyle = overlay ? 'rgba(60,44,24,.85)' : '#3f3220'; ctx.stroke();
  ctx.lineWidth = 1 * U; ctx.strokeStyle = overlay ? 'rgba(255,240,206,.6)' : 'rgba(236,220,186,.55)';
  ctx.beginPath(); ctx.arc(cx, cy, S * 0.12, 0, Math.PI * 2); ctx.stroke();
  var sr = seeded(404);
  for (i = 0; i < 130; i++) {
    a = sr() * Math.PI * 2; r = Math.sqrt(sr()) * S * 0.165;
    x = cx + Math.cos(a) * r; y = cy + Math.sin(a) * r;
    var stn = (0.7 + sr() * 1.6) * U;
    ctx.fillStyle = (i % 4 === 0) ? 'rgba(250,238,210,.42)' : 'rgba(40,32,20,.34)';
    ctx.beginPath(); ctx.arc(x, y, stn, 0, Math.PI * 2); ctx.fill();
  }

  /* 건물/지붕 — 광장을 둘러싼 마을 집들 (지붕 2색 + 용마루) */
  var homes = [
    [-0.60, -1.30, 0], [-0.38, -1.62, 14], [0.10, -1.66, -8], [0.46, -1.42, -18],
    [-1.56, -0.52, 90], [-1.64, -0.14, 82], [-1.70, 0.34, 96],
    [1.52, -0.44, -88], [1.66, -0.02, -94], [1.58, 0.42, -82],
    [-1.44, 0.52, 120], [-1.16, 0.86, 140],
    [1.30, 0.54, -120], [1.04, 0.92, -138],
    [-0.42, 1.50, 8], [-0.02, 1.68, -6], [0.44, 1.50, -16],
    [0.86, -0.92, -30], [-0.86, -0.94, 30]
  ];
  function house(hx, hy, deg, big) {
    var hw = (big ? 9.6 : 7.4) * U, hh = (big ? 7.2 : 5.6) * U;
    ctx.save();
    ctx.translate(cx + hx * S * 0.215, cy + hy * S * 0.215);
    ctx.rotate(deg * Math.PI / 180);
    ctx.fillStyle = 'rgba(8,6,4,.45)'; ctx.fillRect(-hw / 2 + 1.6 * U, -hh / 2 + 2 * U, hw, hh);
    var rg = ctx.createLinearGradient(0, -hh / 2, 0, hh / 2);
    if (!overlay) { rg.addColorStop(0, big ? '#b0764a' : '#9c6a44'); rg.addColorStop(0.55, big ? '#86522f' : '#7a4a2c'); rg.addColorStop(1, '#40251a'); }
    else { rg.addColorStop(0, 'rgba(214,150,96,.95)'); rg.addColorStop(0.55, 'rgba(156,96,54,.95)'); rg.addColorStop(1, 'rgba(70,40,24,.95)'); }
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(-hw / 2, -hh / 2); ctx.lineTo(hw / 2, -hh / 2); ctx.lineTo(hw / 2 + 1.2 * U, hh / 2); ctx.lineTo(-hw / 2 - 1.2 * U, hh / 2); ctx.closePath(); ctx.fill();
    ctx.lineWidth = 1.1 * U; ctx.strokeStyle = overlay ? 'rgba(38,24,14,.9)' : '#2a180f'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -hh / 2); ctx.lineTo(0, hh / 2); ctx.lineWidth = 1 * U; ctx.strokeStyle = 'rgba(255,226,186,.34)'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-hw / 2, 0); ctx.lineTo(hw / 2, 0); ctx.strokeStyle = 'rgba(30,18,10,.42)'; ctx.stroke();
    ctx.restore();
  }
  for (i = 0; i < homes.length; i++) house(homes[i][0], homes[i][1], homes[i][2], i === 2 || i === 15);
  /* 광장 북동쪽 작은 우물 원 */
  ctx.beginPath(); ctx.arc(cx + S * 0.075, cy - S * 0.085, 3.2 * U, 0, Math.PI * 2);
  ctx.fillStyle = overlay ? 'rgba(210,196,156,.95)' : '#cbb98c'; ctx.fill();
  ctx.lineWidth = 1 * U; ctx.strokeStyle = '#3c3122'; ctx.stroke();

  /* 밀밭 — 북동 · 남서 황금 패치 */
  ctx.save();
  ctx.fillStyle = overlay ? 'rgba(214,176,92,.55)' : 'rgba(206,170,86,.36)';
  ctx.beginPath(); ctx.ellipse(S * 0.80, S * 0.26, S * 0.13, S * 0.085, -0.55, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(S * 0.20, S * 0.60, S * 0.08, S * 0.05, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  /* 미니맵 안쪽 은은한 황금 그리드 (8×8) */
  ctx.save();
  ctx.strokeStyle = overlay ? 'rgba(246,220,166,.22)' : 'rgba(242,214,150,.15)';
  ctx.lineWidth = Math.max(1, 0.8 * U);
  for (i = 1; i < 8; i++) {
    var gp = S * i / 8;
    ctx.beginPath(); ctx.moveTo(gp, 0); ctx.lineTo(gp, S); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, gp); ctx.lineTo(S, gp); ctx.stroke();
  }
  ctx.restore();

  if (!overlay) {
    var vg = ctx.createRadialGradient(cx, cy, S * 0.3, cx, cy, S * 0.76);
    vg.addColorStop(0, 'rgba(10,8,6,0)'); vg.addColorStop(1, 'rgba(10,8,6,.56)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, S, S);
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(14,11,7,.6)'; ctx.strokeRect(1, 1, S - 2, S - 2);
  } else {
    var vg2 = ctx.createRadialGradient(cx, cy, S * 0.28, cx, cy, S * 0.74);
    vg2.addColorStop(0, 'rgba(0,0,0,0)'); vg2.addColorStop(1, 'rgba(0,0,0,.34)');
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = vg2; ctx.fillRect(0, 0, S, S);
  }
  ctx.restore();
}

/* ──────────────────────────────────────────────────────────────────────────
 * mountHudV3(root, callbacks, options)
 * ────────────────────────────────────────────────────────────────────────── */
export function mountHudV3(root, callbacks, options) {
  if (typeof document === 'undefined') return null;
  var host = (typeof root === 'string') ? document.querySelector(root) : root;
  if (!host) host = document.body;
  var cb = (callbacks && typeof callbacks === 'object') ? callbacks : {};
  var opt = (options && typeof options === 'object') ? options : {};

  var state = {
    level: DEFAULT_STATE.level,
    hp: DEFAULT_STATE.hp, maxHp: DEFAULT_STATE.maxHp,
    mp: DEFAULT_STATE.mp, maxMp: DEFAULT_STATE.maxMp,
    gold: DEFAULT_STATE.gold,
    expPct: DEFAULT_STATE.expPct,
    quest: { index: DEFAULT_STATE.quest.index, total: DEFAULT_STATE.quest.total, title: DEFAULT_STATE.quest.title },
    potions: { hp: DEFAULT_STATE.potions.hp, mp: DEFAULT_STATE.potions.mp },
    portrait: '', interact: false,
    autoHunt: { enabled: false, active: false, state: 'off', reason: 'off', autoUlt: false }
  };
  if (opt.initial && typeof opt.initial === 'object') {
    var ini = opt.initial;
    if (ini.level != null) state.level = ini.level;
    if (ini.hp != null) state.hp = ini.hp;
    if (ini.maxHp != null) state.maxHp = ini.maxHp;
    if (ini.mp != null) state.mp = ini.mp;
    if (ini.maxMp != null) state.maxMp = ini.maxMp;
    if (ini.gold != null) state.gold = ini.gold;
    if (ini.expPct != null) state.expPct = ini.expPct;
    if (ini.quest) state.quest = { index: ini.quest.index != null ? ini.quest.index : 1, total: ini.quest.total != null ? ini.quest.total : 4, title: ini.quest.title != null ? ini.quest.title : '' };
    if (ini.potions) state.potions = { hp: ini.potions.hp != null ? ini.potions.hp : 0, mp: ini.potions.mp != null ? ini.potions.mp : 0 };
    if (ini.portrait) state.portrait = String(ini.portrait);
    if (ini.interact) state.interact = !!ini.interact;
  }

  /* ── DOM 생성 ── */
  var dom = document.createElement('div');
  dom.className = 'hv3';
  dom.id = 'a1HudV3';
  dom.setAttribute('data-hv3-root', '');
  dom.innerHTML =
    SVG_DEFS +
    '<div class="hv3-status" data-hv3id="status">' +
      '<div class="hv3-lv" id="a1Emblem" aria-label="레벨">' +
        '<span class="hv3-lv__frame" aria-hidden="true"></span>' +
        '<img class="hv3-lv__portrait" id="a1PortraitImg" alt="" draggable="false">' +
        '<span class="hv3-lv__gloss" aria-hidden="true"></span>' +
        '<i class="hv3-lv__rivet hv3-lv__rivet--n" aria-hidden="true"></i>' +
        '<i class="hv3-lv__rivet hv3-lv__rivet--e" aria-hidden="true"></i>' +
        '<i class="hv3-lv__rivet hv3-lv__rivet--s" aria-hidden="true"></i>' +
        '<i class="hv3-lv__rivet hv3-lv__rivet--w" aria-hidden="true"></i>' +
        '<span class="hv3-lv__text" id="a1LvBadge">Lv.1</span>' +
      '</div>' +
      '<div class="hv3-bars">' +
        '<div class="hv3-bar hv3-bar--hp" id="barHp" role="progressbar" aria-label="체력" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100">' +
          '<span class="hv3-bar__ico" aria-hidden="true">' + SHIELD_ICON + '</span>' +
          '<div class="hv3-bar__track"></div><div class="hv3-bar__inner"><i></i><span class="hv3-bar__ticks" aria-hidden="true"></span></div>' +
          '<b class="hv3-bar__val" id="hv3HpVal">100/100</b><em id="txtHp" class="hv3-sr"></em>' +
        '</div>' +
        '<div class="hv3-bar hv3-bar--mp" id="barMp" role="progressbar" aria-label="마나" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100">' +
          '<span class="hv3-bar__ico" aria-hidden="true">' + DROP_ICON + '</span>' +
          '<div class="hv3-bar__track"></div><div class="hv3-bar__inner"><i></i><span class="hv3-bar__ticks" aria-hidden="true"></span></div>' +
          '<b class="hv3-bar__val" id="hv3MpVal">60/60</b><em id="txtMp" class="hv3-sr"></em>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="hv3-minimap" id="a1Minimap" data-hv3id="minimap" role="img" aria-label="미니맵">' +
      '<canvas id="a1MinimapCv" width="256" height="256"></canvas>' +
      '<span class="hv3-mini-cmp hv3-mini-cmp--n" aria-hidden="true"><i>N</i></span>' +
      '<span class="hv3-mini-cmp hv3-mini-cmp--e" aria-hidden="true"><i>E</i></span>' +
      '<span class="hv3-mini-cmp hv3-mini-cmp--s" aria-hidden="true"><i>S</i></span>' +
      '<span class="hv3-mini-cmp hv3-mini-cmp--w" aria-hidden="true"><i>W</i></span>' +
      '<span class="hv3-mini-label" aria-hidden="true">작은 고향 마을</span>' +
    '</div>' +
    '<button type="button" class="hv3-autohunt" id="hv3AutoHunt" aria-pressed="false" aria-label="자동사냥 AUTO — 켜면 가까운 적을 자동 사냥"><i class="hv3-autohunt__dot" aria-hidden="true"></i><b>AUTO</b><span class="hv3-autohunt__sub">자동사냥</span></button>' +
    '<div class="hv3-gold" data-hv3id="gold" aria-label="골드">' +
      '<span class="hv3-gold__coin" id="hv3GoldCoin">' + COIN_ICON + '</span>' +
      '<b id="a1Gold">0</b><span class="hv3-gold__unit">G</span>' +
    '</div>' +
    '<div class="hv3-menu" id="a1MiniWrap" data-hv3id="menu" role="toolbar" aria-label="상단 메뉴">' +
      '<button type="button" class="hv3-mbtn" id="a1BagBtn" data-hv3="bag" aria-label="가방">' + silverSvg(MENU_ICONS.bag) + '</button>' +
      '<button type="button" class="hv3-mbtn" id="a1MenuRank" data-hv3="rank" aria-label="직위">' + silverSvg(MENU_ICONS.helm) + '<i class="hv3-mbtn__badge hv3-sr" id="a1RankLv">1</i></button>' +
      '<button type="button" class="hv3-mbtn" id="a1MenuQuests" data-hv3="quest-menu" aria-label="퀘스트">' + silverSvg(MENU_ICONS.quest) + '</button>' +
      '<button type="button" class="hv3-mbtn" id="a1MenuSettings" data-hv3="menu" aria-label="메뉴">' + silverSvg(MENU_ICONS.menu) + '</button>' +
    '</div>' +
    '<button type="button" class="hv3-quest" id="a1QuestToggle" data-hv3id="quest" aria-label="퀘스트 추적기">' +
      '<b id="a1QCnt">1/4</b><span id="a1QCur">촌장님의 편지</span>' +
    '</button>' +
    '<div class="hv3-slots" id="hv3SlotRow" data-hv3id="slots" aria-label="퀵슬롯"></div>' +
    '<svg class="hv3-cluster-ring" id="hv3ClusterRing" aria-hidden="true" focusable="false"></svg>' +
    '<button type="button" class="hv3-cbtn hv3-cbtn--atk" id="tAtk" data-hv3="attack" aria-label="기본 공격">' +
      pngIcon(SKILL_ICON.attack, 'hv3-cbtn__img--atk') + '<span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
    '</button>' +
    '<button type="button" class="hv3-cbtn" id="hv3-tSkill2" data-hv3="skill2" aria-label="주력 스킬 2">' +
      pngIcon(SKILL_ICON.skill2) + '<span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
    '</button>' +
    '<button type="button" class="hv3-cbtn" id="tHeavy" data-hv3="heavy" aria-label="강공격">' +
      pngIcon(SKILL_ICON.heavy) + '<span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
    '</button>' +
    '<button type="button" class="hv3-cbtn" id="hv3-tSkill1" data-hv3="skill1" aria-label="주력 스킬">' +
      pngIcon(SKILL_ICON.skill1) + '<span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
      '<span class="hv3-cbtn__lock" aria-hidden="true"></span>' +
    '</button>' +
    '<button type="button" class="hv3-cbtn hv3-cbtn--ult" id="hv3-tSkill3" data-hv3="ult" aria-label="필살기 — 등불 각성기">' +
      pngIcon(SKILL_ICON.ult) + '<span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
      '<span class="hv3-cbtn__thr hv3-cbtn__thr--ult" data-val="0%" aria-hidden="true"></span>' +
      '<span class="hv3-cbtn__lock" aria-hidden="true"></span>' +
    '</button>' +
    '<button type="button" class="hv3-cbtn" id="tDodge" data-hv3="dodge" aria-label="회피 구르기">' +
      pngIcon(SKILL_ICON.dodge) + '<span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
    '</button>' +
    '<button type="button" class="hv3-cbtn hv3-cbtn--pot" id="pBtnHp" data-hv3="potion-hp" aria-label="체력 물약">' +
      pngIcon(SKILL_ICON.potionHp, 'hv3-cbtn__img--pot') + '<i class="hv3-cbtn__cnt" id="pCntHp">2</i><span class="hv3-cbtn__thr" aria-hidden="true"></span><span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
    '</button>' +
    '<button type="button" class="hv3-cbtn hv3-cbtn--pot" id="pBtnMp" data-hv3="potion-mp" aria-label="마나 물약">' +
      pngIcon(SKILL_ICON.potionMp, 'hv3-cbtn__img--pot') + '<i class="hv3-cbtn__cnt" id="pCntMp">1</i><span class="hv3-cbtn__thr" aria-hidden="true"></span><span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
    '</button>' +
    '<button type="button" class="hv3-cbtn hv3-cbtn--act is-hidden" id="tAct" data-hv3="interact" aria-label="상호작용">' +
      lineSvg(INTERACT_ICON) + '<span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
    '</button>' +
    '<div class="hv3-joy" id="a1Stick" data-hv3id="joystick" aria-hidden="true"><div class="hv3-joy__knob" id="a1StickKnob"></div></div>' +
    '<div class="hv3-toast" id="hv3Toast" role="status" aria-live="polite"></div>' +
    '<div class="hv3-exp" id="a1ExpBar" data-hv3id="exp" role="progressbar" aria-label="경험치" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' +
      '<div class="hv3-exp__track" id="barExp"><i></i></div><span class="hv3-exp__ticks" aria-hidden="true"></span><em id="txtExp" class="hv3-sr">EXP 0%</em>' +
    '</div>';
  host.appendChild(dom);

  function $(id) { return dom.querySelector('#' + id); }
  var els = {
    status: dom.querySelector('[data-hv3id="status"]'),
    lv: $('a1Emblem'), lvText: $('a1LvBadge'), portrait: $('a1PortraitImg'),
    bars: dom.querySelector('.hv3-bars'), barHp: $('barHp'), barMp: $('barMp'),
    txtHp: $('txtHp'), txtMp: $('txtMp'), hpVal: $('hv3HpVal'), mpVal: $('hv3MpVal'),
    minimap: $('a1Minimap'), minimapCv: $('a1MinimapCv'),
    gold: dom.querySelector('[data-hv3id="gold"]'), goldCoin: $('hv3GoldCoin'), goldNum: $('a1Gold'),
    menu: $('a1MiniWrap'), menuBtns: Array.prototype.slice.call(dom.querySelectorAll('.hv3-mbtn')),
    quest: $('a1QuestToggle'), qCnt: $('a1QCnt'), qCur: $('a1QCur'),
    autoHunt: $('hv3AutoHunt'),
    slotRow: $('hv3SlotRow'), slots: [], groups: {}, seps: [],
    ring: $('hv3ClusterRing'),
    atk: $('tAtk'), potHp: $('pBtnHp'), potMp: $('pBtnMp'),
    exp: $('a1ExpBar'), expFill: dom.querySelector('#barExp > i'), txtExp: $('txtExp'),
    stick: $('a1Stick'), knob: $('a1StickKnob'), toast: $('hv3Toast')
  };
  ['barHp', 'barMp', 'barExp'].forEach(function (id) {
    var n = $(id); n.querySelector('i').style.transform = 'scaleX(0)';
  });

  /* ── 하단 중앙 퀵슬롯 — 용도별 3그룹 × 2칸(요리 · 비약 · 탐험) + 숨김 2칸(DOM/ID 호환) ── */
  function makeSlot(si, groupKey, wmKey, extra, groupLabel) {
    var sEl = document.createElement('div');
    sEl.className = 'hv3-slot' + (extra ? ' hv3-slot--extra is-hidden' : '');
    sEl.id = 'hv3-q' + si;
    sEl.setAttribute('data-slot', String(si));
    sEl.setAttribute('data-group', groupKey);
    sEl.setAttribute('aria-label', (groupLabel ? groupLabel + ' ' : '') + '퀵슬롯 ' + ((si % 2) + 1));
    sEl.innerHTML = (wmKey ? '<span class="hv3-slot__wm" aria-hidden="true">' + SLOT_WM[wmKey] + '</span>' : '') +
      '<span class="hv3-slot__ico"></span><i class="hv3-slot__cnt"></i>';
    els.slots[si] = sEl;
    sEl.addEventListener('click', function (e) {
      if (Date.now() < slotClickSuppressUntil) return;
      e.preventDefault();
      if (typeof cb.onSlot === 'function') { try { cb.onSlot(si); } catch (err) {} }
    });
    if (wmKey) bindSwipeAuto(sEl, groupKey);
    return sEl;
  }
  SLOT_GROUPS.forEach(function (g, gi) {
    if (gi > 0) {
      var sep = document.createElement('i');
      sep.className = 'hv3-slotsep';
      sep.setAttribute('aria-hidden', 'true');
      els.slotRow.appendChild(sep);
      els.seps.push(sep);
    }
    var gEl = document.createElement('div');
    gEl.className = 'hv3-slotgrp';
    gEl.setAttribute('data-group', g.key);
    gEl.innerHTML = '<span class="hv3-slotgrp__label" aria-hidden="true"><i class="hv3-slotgrp__arrow">↓</i>' + g.label + '</span>' +
      '<span class="hv3-slotgrp__auto" aria-hidden="true">자동</span>' +
      '<div class="hv3-slotgrp__cells"><span class="hv3-slotgrp__ring" aria-hidden="true"></span></div>';
    els.slotRow.appendChild(gEl);
    var cells = gEl.querySelector('.hv3-slotgrp__cells');
    els.groups[g.key] = { el: gEl, cells: cells, labelEl: gEl.querySelector('.hv3-slotgrp__label'), label: g.label };
    g.slots.forEach(function (si) { cells.appendChild(makeSlot(si, g.key, g.wm, false, g.label)); });
  });
  /* 기존 8칸 호환 — 6칸 표시 후 남는 2칸은 숨김(잠금)으로 DOM/ID 만 유지(향후 확장용) */
  var extraWrap = document.createElement('div');
  extraWrap.className = 'hv3-slots__extra';
  extraWrap.setAttribute('aria-hidden', 'true');
  els.slotRow.appendChild(extraWrap);
  for (var si = SLOT_VISIBLE; si < SLOT_COUNT; si++) extraWrap.appendChild(makeSlot(si, 'reserve', null, true, ''));

  /* ── 레이아웃 ── */
  var metrics = null;
  var minimapPainter = null;
  var slotClickSuppressUntil = 0;
  var swipe = { id: null, key: null, el: null, x0: 0, y0: 0, armed: false, timer: 0 };

  /* ── 자동 먹기 상태 (localStorage 저장 · 기본: 물약 HP/MP ON · 슬롯 그룹 OFF) ── */
  function readStore(key, fallback) {
    try {
      var raw = window.localStorage ? window.localStorage.getItem(key) : null;
      if (!raw) return fallback;
      var v = JSON.parse(raw);
      return (v && typeof v === 'object') ? v : fallback;
    } catch (e) { return fallback; }
  }
  function writeStore(key, val) {
    try { if (window.localStorage) window.localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }
  var autoUse = {};
  (function () {
    var saved = readStore(AUTO_STORE_KEY, {});
    AUTO_KEYS.forEach(function (k) { autoUse[k] = (typeof saved[k] === 'boolean') ? saved[k] : AUTO_DEFAULT[k]; });
  })();
  var autoThreshold = {};
  (function () {
    var saved = readStore(AUTO_THRESHOLD_KEY, {});
    ['hp', 'mp'].forEach(function (k) {
      var v = Number(saved[k]);
      autoThreshold[k] = (isFinite(v) && v > 0 && v < 1) ? v : AUTO_POTION_THRESHOLD;
    });
  })();
  var autoPotReadyAt = { hp: 0, mp: 0 };
  function nowMs() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }

  var toastTimer = 0;
  function showToast(text) {
    if (!els.toast) return;
    els.toast.textContent = String(text || '');
    els.toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove('is-on'); }, 1500);
  }
  function renderAuto() {
    Object.keys(els.groups).forEach(function (k) {
      var g = els.groups[k];
      g.el.classList.toggle('is-auto', !!autoUse[k]);
      g.el.setAttribute('data-auto', autoUse[k] ? '1' : '0');
    });
    [{ el: els.potHp, key: 'hp' }, { el: els.potMp, key: 'mp' }].forEach(function (p) {
      if (!p.el) return;
      p.el.classList.toggle('hv3-auto', !!autoUse[p.key]);
      p.el.setAttribute('data-auto', autoUse[p.key] ? '1' : '0');
      var pct = Math.round(autoThreshold[p.key] * 100) + '%';
      p.el.setAttribute('data-threshold', pct);
      var th = p.el.querySelector('.hv3-cbtn__thr');
      if (th) th.setAttribute('data-val', pct);
    });
  }
  function setAutoUse(key, enabled) {
    if (AUTO_KEYS.indexOf(key) < 0) return api;
    enabled = !!enabled;
    if (autoUse[key] === enabled) { renderAuto(); return api; }
    autoUse[key] = enabled;
    writeStore(AUTO_STORE_KEY, autoUse);
    renderAuto();
    showToast('자동 먹기 ' + (enabled ? '켜짐' : '꺼짐'));
    try { dom.dispatchEvent(new CustomEvent('hv3-auto-use-change', { detail: { slotKey: key, enabled: enabled } })); } catch (e) {}
    if (typeof cb.onAutoUseChange === 'function') { try { cb.onAutoUseChange(key, enabled); } catch (e) {} }
    return api;
  }
  function toggleAutoUse(key) { return setAutoUse(key, !autoUse[key]); }
  function setAutoThreshold(key, ratio) {
    if (key !== 'hp' && key !== 'mp') return api;
    var r = Number(ratio);
    if (!isFinite(r)) return api;
    autoThreshold[key] = clamp(r, 0.05, 0.95);
    writeStore(AUTO_THRESHOLD_KEY, autoThreshold);
    renderAuto();
    return api;
  }
  /* 물약 자동 사용 — HP/MP 가 임계치(기본 35%) 이하 · 자동 ON · 재고 > 0 · 쿨타임 완료 시 1회 */
  function maybeAutoPotion() {
    var t = nowMs();
    ['hp', 'mp'].forEach(function (k) {
      if (!autoUse[k]) return;
      var cur = (k === 'hp') ? state.hp : state.mp;
      var max = (k === 'hp') ? state.maxHp : state.maxMp;
      if (!(max > 0)) return;
      if (cur / max > autoThreshold[k] + 1e-9) return;
      if ((Number(state.potions[k]) || 0) <= 0) return;
      if (t < autoPotReadyAt[k]) return;
      autoPotReadyAt[k] = t + AUTO_POTION_COOLDOWN_MS;
      try {
        if (typeof cb.onAutoPotion === 'function') cb.onAutoPotion(k);
        else if (typeof cb.onPotion === 'function') cb.onPotion(k);
      } catch (e) {}
      try { dom.dispatchEvent(new CustomEvent('hv3-auto-potion', { detail: { kind: k, ratio: cur / max } })); } catch (e) {}
    });
  }

  /* ── 아래로 스와이프(↓ Δy ≥ 22px) · 길게 누르기 · 우클릭 → 자동 먹기 ON/OFF ── */
  function cancelSwipe() {
    clearTimeout(swipe.timer);
    if (swipe.el) swipe.el.classList.remove('is-armed');
    swipe.id = null; swipe.key = null; swipe.el = null; swipe.armed = false;
  }
  function bindSwipeAuto(node, key) {
    if (!node) return;
    node.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      clearTimeout(swipe.timer);
      swipe.id = e.pointerId; swipe.key = key; swipe.el = node; swipe.x0 = e.clientX; swipe.y0 = e.clientY; swipe.armed = false;
      try { if (node.setPointerCapture) node.setPointerCapture(e.pointerId); } catch (err) {}
      swipe.timer = setTimeout(function () {
        if (swipe.id === e.pointerId) {
          slotClickSuppressUntil = Date.now() + 450;
          toggleAutoUse(key);
          swipe.id = null; swipe.el = null; swipe.armed = false;
        }
      }, LONGPRESS_MS);
    });
    node.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      slotClickSuppressUntil = Date.now() + 300;
      toggleAutoUse(key);
    });
  }
  function onSwipeMove(e) {
    if (swipe.id === null || e.pointerId !== swipe.id) return;
    var dy = e.clientY - swipe.y0, dx = e.clientX - swipe.x0;
    if (Math.abs(dx) > 16 && Math.abs(dx) > Math.abs(dy)) { cancelSwipe(); return; }
    if (dy >= SWIPE_THRESHOLD && dy > Math.abs(dx)) {
      if (!swipe.armed) { swipe.armed = true; if (swipe.el) swipe.el.classList.add('is-armed'); }
    } else if (swipe.armed && dy < SWIPE_THRESHOLD - 8) {
      swipe.armed = false; if (swipe.el) swipe.el.classList.remove('is-armed');
    }
  }
  function onSwipeUp(e) {
    if (swipe.id === null || e.pointerId !== swipe.id) return;
    var armed = swipe.armed, key = swipe.key;
    clearTimeout(swipe.timer);
    if (swipe.el) swipe.el.classList.remove('is-armed');
    swipe.id = null; swipe.el = null; swipe.armed = false;
    if (armed && key) { slotClickSuppressUntil = Date.now() + 450; toggleAutoUse(key); }
  }
  function onSwipeCancel(e) { if (swipe.id !== null && e.pointerId === swipe.id) cancelSwipe(); }


  function readSafe() {
    var cs = getComputedStyle(dom);
    function pick(names) {
      for (var i = 0; i < names.length; i++) {
        var v = cs.getPropertyValue(names[i]).trim();
        if (!v || v.indexOf('env(') === 0) continue;
        var f = parseFloat(v);
        if (isFinite(f)) return f;
      }
      return 0;
    }
    return {
      top: pick(['--sT', '--safe-top']),
      right: pick(['--sR', '--safe-right']),
      bottom: pick(['--sB', '--safe-bottom']),
      left: pick(['--sL', '--safe-left'])
    };
  }

  function computeMetrics(vw, vh, s) {
    var short = Math.min(vw, vh);
    var desk = short >= 560;
    var m = { desk: desk, vw: vw, vh: vh, safe: s };
    if (desk) {
      var u = Math.max(0.72, Math.min(1.25, Math.min(vw / 1344, vh / 756)));
      m.u = u;
      m.lvD = Math.round(53 * u);
      m.lvFont = Math.round(20 * u);
      m.stLeft = Math.round(s.left + 24 * u);
      m.stTop = Math.round(s.top + 18 * u);
      m.barW = Math.round(172 * u);
      m.hpH = Math.max(11, Math.round(14 * u));
      m.mpH = Math.max(10, Math.round(13 * u));
      m.barGap = Math.max(3, Math.round(3 * u));
      m.mmSize = Math.round(134 * u);
      m.mmLeft = m.stLeft;
      m.mmTop = m.stTop + m.lvD + Math.round(17 * u);      m.goldTop = Math.round(s.top + 23 * u);
      m.goldH = Math.round(29 * u);
      m.goldFont = Math.round(20 * u);
      m.goldIcon = Math.round(22 * u);
      m.goldPad = Math.round(26 * u);
      m.goldGap = Math.round(6 * u);
      m.menuTop = Math.round(s.top + 18 * u);
      m.menuBtn = 44;
      m.menuSvg = Math.round(34 * u);
      m.menuGap = Math.max(4, Math.round(59 * u - m.menuBtn));
      m.menuRight = Math.max(6, Math.round(s.right + 45 * u - m.menuBtn / 2));
      m.questTop = Math.round(s.top + 92 * u);
      m.questH = Math.round(44 * u);
      m.questFont = Math.round(19 * u);
      m.questPadL = Math.round(18 * u);
      m.questPadR = Math.round(20 * u);
      m.questGap = Math.round(8 * u);
      m.questMinW = Math.round(250 * u);
      m.slotSize = Math.round(41 * u);
      m.slotGap = Math.round(10 * u);
      m.slotsBottom = Math.round(26 * u);
      m.expH = 4;
      m.atk = Math.round(100 * u);
      m.skill = Math.max(44, Math.round(44 * u));
      /* 엄지 호 반지름 — 22.1° 등간격에서 이웃 버튼 간 최소 간격(≥ 8px)을 보장 */
      m.orbitR = Math.ceil((m.skill + 8) / (2 * Math.sin((ARC_STEP_DEG / 2) * Math.PI / 180)));
      m.atkMarginR = Math.round(20 * u);
      m.atkMarginB = Math.round(20 * u);
      m.clusterInset = m.orbitR + m.skill / 2 + Math.round(10 * u);
      m.pot = Math.round(46 * u);
      m.potGap = Math.round(12 * u);
      m.potInner = Math.round(10 * u);
      m.slotSep = Math.round(12 * u);
      m.slotLabelFont = Math.max(9, Math.round(10 * u));
      m.joyBase = Math.round(Math.max(96, Math.min(136, short * 0.17)));
    } else {
      var k = Math.max(0.88, Math.min(1.18, short / 390));
      m.u = k;
      m.lvD = Math.round(40 * k);
      m.lvFont = Math.round(15 * k);
      m.stLeft = Math.round(s.left + 8 * k);
      m.stTop = Math.round(s.top + 8 * k);
      m.barW = Math.round(Math.max(110, Math.min(150, 128 * k)));
      m.hpH = Math.round(Math.max(12, 13 * k));
      m.mpH = Math.round(Math.max(12, 13 * k));
      m.barGap = Math.max(2, Math.round(2 * k));
      m.mmSize = Math.round(78 * k);
      m.mmLeft = m.stLeft;
      m.mmTop = m.stTop + m.lvD + Math.round(16 * k);
      m.goldTop = Math.round(s.top + 4 * k);
      m.goldH = Math.round(25 * k);
      m.goldFont = Math.round(16 * k);
      m.goldIcon = Math.round(17 * k);
      m.goldPad = Math.round(18 * k);
      m.goldGap = Math.round(5 * k);
      m.menuTop = Math.round(s.top + 3 * k);
      m.menuBtn = Math.max(40, Math.round(42 * k));
      m.menuSvg = Math.round(27 * k);
      m.menuGap = Math.round(4 * k);
      m.menuRight = Math.round(s.right + 6 * k);
      m.questTop = Math.round(s.top + 50 * k);
      m.questH = Math.round(32 * k);
      m.questFont = Math.round(14 * k);
      m.questPadL = Math.round(12 * k);
      m.questPadR = Math.round(14 * k);
      m.questGap = Math.round(6 * k);
      m.questMinW = 0;
      m.slotSize = Math.round(34 * k);
      m.slotGap = Math.round(6 * k);
      m.slotsBottom = Math.round(8 * k);
      m.expH = 3;
      m.atk = Math.round(68 * k);
      m.skill = Math.max(44, Math.round(44 * k));
      /* 엄지 호 — 844×390 실측: 186°~274.4° 등간격 · 이웃 버튼 간격 ≥ 8px · 터치 영역 ≥ 44px
       *  · 하단 베젤(홈바 safe-area)에서 30px 올려 엄지 볼 아래 여유를 두고, 우측은 safe-area 경계 안쪽에 붙인다
       *    (호가 넓어져 왼쪽 스킬이 화면 중앙 개방 영역 밖으로 나오기 위한 최소 여유) */
      m.orbitR = Math.ceil((m.skill + 8) / (2 * Math.sin((ARC_STEP_DEG / 2) * Math.PI / 180)));
      m.atkMarginR = 2;
      m.atkMarginB = Math.round(30 * k);
      m.clusterInset = m.orbitR + m.skill / 2 + Math.round(6 * k);
      m.pot = Math.max(42, Math.round(44 * k));
      m.potGap = Math.round(12 * k);
      m.potInner = Math.round(10 * k);
      m.slotSep = Math.round(8 * k);
      m.slotLabelFont = Math.max(8, Math.round(8 * k));
      m.joyBase = Math.round(92 * k);
    }
    return m;
  }

  function placeBtn(node, cx, cy, size) {
    if (!node) return;
    node.style.width = size + 'px';
    node.style.height = size + 'px';
    /* 0.01px 정밀 배치 — 정수 반올림으로 이웃 스킬 간격이 8px 아래로 좁아지지 않게 */
    node.style.left = (Math.round((cx - size / 2) * 100) / 100) + 'px';
    node.style.top = (Math.round((cy - size / 2) * 100) / 100) + 'px';
  }

  var joy = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0, vec: { x: 0, y: 0 }, len: 0, engages: 0, releases: 0, deadzone: 0.12 };

  function layout() {
    if (!dom.isConnected) return metrics;
    var vw = window.innerWidth, vh = window.innerHeight;
    var s = readSafe();
    var m = computeMetrics(vw, vh, s);
    /* 기본 공격 기준점 — 하단·우측 베젤(safe-area)에서 여유 있게 안쪽으로 올린다 */
    m.atkCx = Math.round(vw - s.right - m.atkMarginR - m.atk / 2);
    m.atkCy = Math.round(vh - s.bottom - m.atkMarginB - m.atk / 2);
    metrics = m;

    /* ① 좌상단 — 메달리온 + 슬림 HP/MP 바 */
    els.status.style.left = m.stLeft + 'px';
    els.status.style.top = m.stTop + 'px';
    els.lv.style.width = m.lvD + 'px';
    els.lv.style.height = m.lvD + 'px';
    els.lv.style.fontSize = m.lvFont + 'px';
    els.bars.style.width = m.barW + 'px';
    els.bars.style.gap = m.barGap + 'px';
    els.barHp.style.height = m.hpH + 'px';
    els.barMp.style.height = m.mpH + 'px';
    var tipHp = Math.round(m.hpH * 0.58), tipMp = Math.round(m.mpH * 0.58);
    els.barHp.style.setProperty('--tip', tipHp + 'px');
    els.barHp.style.setProperty('--tip2', Math.max(2, tipHp - 2) + 'px');
    els.barMp.style.setProperty('--tip', tipMp + 'px');
    els.barMp.style.setProperty('--tip2', Math.max(2, tipMp - 2) + 'px');
    if (els.hpVal) els.hpVal.style.fontSize = Math.max(8, Math.round(m.hpH * 0.72)) + 'px';
    if (els.mpVal) els.mpVal.style.fontSize = Math.max(8, Math.round(m.mpH * 0.72)) + 'px';
    [els.barHp, els.barMp].forEach(function (bn, bi) {
      if (!bn) return;
      var ic = bn.querySelector('.hv3-bar__ico');
      if (ic) { var isz = Math.max(10, Math.round((bi === 0 ? m.hpH : m.mpH) * 0.86)); ic.style.width = isz + 'px'; ic.style.height = isz + 'px'; }
    });

    /* ① 아래 — 사각 미니맵 */
    els.minimap.style.left = m.mmLeft + 'px';
    els.minimap.style.top = m.mmTop + 'px';
    els.minimap.style.width = m.mmSize + 'px';
    els.minimap.style.height = m.mmSize + 'px';
    /* #26 자동사냥 AUTO 토글 — 미니맵 바로 아래 좌측 정렬 (좌하단 조이스틱 홈·중앙 개방영역과 겹침 0) */
    if (els.autoHunt) {
      var ahH = Math.round(Math.max(26, 28 * m.u));
      if (!m.desk) ahH = Math.max(34, Math.round(36 * m.u));   /* 모바일 터치 — 다른 터치 버튼(≥40px)처럼 누르기 쉬운 높이 */
      els.autoHunt.style.left = m.mmLeft + 'px';
      els.autoHunt.style.top = (m.mmTop + m.mmSize + Math.round(8 * m.u)) + 'px';
      els.autoHunt.style.height = ahH + 'px';
      els.autoHunt.style.padding = '0 ' + Math.round((m.desk ? 10 : 12) * m.u) + 'px 0 ' + Math.round((m.desk ? 8 : 10) * m.u) + 'px';
      els.autoHunt.style.gap = Math.round(5 * m.u) + 'px';
      els.autoHunt.style.fontSize = Math.round(Math.max(10, (m.desk ? 11.5 : 12.5) * m.u)) + 'px';
      var ahSub = els.autoHunt.querySelector('.hv3-autohunt__sub');
      if (ahSub) ahSub.style.fontSize = Math.round(Math.max(8, (m.desk ? 9.5 : 10.5) * m.u)) + 'px';
      var ahDot = els.autoHunt.querySelector('.hv3-autohunt__dot');
      if (ahDot) { var ads = Math.round(Math.max(6, 7 * m.u)); ahDot.style.width = ads + 'px'; ahDot.style.height = ads + 'px'; }
    }
    var back = Math.max(160, Math.round(m.mmSize * 2));
    if (els.minimapCv.width !== back) { els.minimapCv.width = back; els.minimapCv.height = back; }

    /* ② 상단 중앙 — 골드 */
    els.gold.style.top = m.goldTop + 'px';
    els.gold.style.height = m.goldH + 'px';
    els.gold.style.fontSize = m.goldFont + 'px';
    els.gold.style.padding = '0 ' + m.goldPad + 'px';
    els.gold.style.gap = m.goldGap + 'px';
    els.goldCoin.style.width = m.goldIcon + 'px';
    els.goldCoin.style.height = m.goldIcon + 'px';

    /* ③ 우상단 — 실버 아이콘 4개 */
    els.menu.style.top = m.menuTop + 'px';
    els.menu.style.right = m.menuRight + 'px';
    els.menu.style.gap = m.menuGap + 'px';
    els.menu.style.setProperty('--msvg', m.menuSvg + 'px');
    for (var i = 0; i < els.menuBtns.length; i++) {
      els.menuBtns[i].style.width = m.menuBtn + 'px';
      els.menuBtns[i].style.height = m.menuBtn + 'px';
    }
    /* ③ 아래 — 퀘스트 1줄 스트립 */
    els.quest.style.top = m.questTop + 'px';
    els.quest.style.right = m.safe.right + 'px';
    els.quest.style.height = m.questH + 'px';
    els.quest.style.fontSize = m.questFont + 'px';
    els.quest.style.padding = '0 ' + m.questPadR + 'px 0 ' + m.questPadL + 'px';
    els.quest.style.gap = m.questGap + 'px';
    els.quest.style.minWidth = m.questMinW + 'px';

    /* ⑤ 퀵슬롯 — 3그룹 × 2칸(요리 · 비약 · 탐험) + 그룹 사이 앤틱 골드 헤어라인 */
    els.slotRow.style.bottom = (m.safe.bottom + m.slotsBottom) + 'px';
    els.slotRow.style.gap = '0px';
    Object.keys(els.groups).forEach(function (gk) {
      var gg = els.groups[gk];
      gg.cells.style.gap = m.slotGap + 'px';
      if (gg.labelEl) gg.labelEl.style.fontSize = m.slotLabelFont + 'px';
    });
    for (var sj = 0; sj < els.seps.length; sj++) els.seps[sj].style.margin = '0 ' + m.slotSep + 'px';
    for (var j = 0; j < els.slots.length; j++) {
      els.slots[j].style.width = m.slotSize + 'px';
      els.slots[j].style.height = m.slotSize + 'px';
    }
    m.slotRowW = SLOT_VISIBLE * m.slotSize + (SLOT_VISIBLE - SLOT_GROUPS.length) * m.slotGap +
      (SLOT_GROUPS.length - 1) * (1 + 2 * m.slotSep);
    m.slotRowLeft = Math.round(vw / 2 - m.slotRowW / 2);

    /* ④-물약 독립 트랙 — 부채꼴 밖 · 퀵슬롯 줄 바로 왼쪽 · 하단 정렬 (HP · MP 2개) */
    var potBottom = vh - s.bottom - m.slotsBottom;
    var potCy = potBottom - m.pot / 2;
    var potRight = m.slotRowLeft - m.potGap;
    placeBtn(els.potHp, potRight - m.pot / 2, potCy, m.pot);
    placeBtn(els.potMp, potRight - m.pot - m.potInner - m.pot / 2, potCy, m.pot);
    m.potRight = potRight; m.potCy = potCy;
    [[els.potHp], [els.potMp]].forEach(function (pp) {
      var pnode = pp[0];
      if (!pnode) return;
      var pcd = pnode.querySelector('.hv3-cbtn__cd');
      if (pcd) pcd.style.fontSize = Math.round(m.pot * 0.26) + 'px';
      var pcnt = pnode.querySelector('.hv3-cbtn__cnt');
      if (pcnt) {
        var pcs = Math.round(m.pot * 0.42);
        pcnt.style.minWidth = pcs + 'px';
        pcnt.style.height = pcs + 'px';
        pcnt.style.fontSize = Math.round(m.pot * 0.26) + 'px';
        pcnt.style.right = -Math.round(m.pot * 0.08) + 'px';
        pcnt.style.bottom = -Math.round(m.pot * 0.08) + 'px';
      }
    });

    /* ⑤ EXP 바 — 화면 맨 아래 끝(홈바 safe-area 위) */
    els.exp.style.bottom = m.safe.bottom + 'px';
    els.exp.style.height = m.expH + 'px';

    /* ④ 우하단 — 파란 발광 공격 + 스킬 엄지 호(왼쪽~위쪽 186°~274°) + 동적 상호작용 */
    placeBtn(els.atk, m.atkCx, m.atkCy, m.atk);
    var arcR = m.orbitR;
    var innerR = Math.max(m.atk / 2 + m.skill / 2 + 8, arcR - m.skill - 10);
    for (var oi = 0; oi < ORBIT.length; oi++) {
      var o = ORBIT[oi];
      var node = $(o.id);
      if (!node) continue;
      var a = o.deg * Math.PI / 180;
      var rr = o.inner ? innerR : arcR;
      var cx = m.atkCx + Math.cos(a) * rr;
      var cy = m.atkCy + Math.sin(a) * rr;
      placeBtn(node, cx, cy, m.skill);
      node.setAttribute('data-deg', String(o.deg));
      node.setAttribute('data-orbit-r', String(Math.round(rr)));
      var cdEl = node.querySelector('.hv3-cbtn__cd');
      if (cdEl) cdEl.style.fontSize = Math.round(m.skill * 0.26) + 'px';
      var cntEl = node.querySelector('.hv3-cbtn__cnt');
      if (cntEl) {
        var cs = Math.round(m.skill * 0.38);
        cntEl.style.minWidth = cs + 'px';
        cntEl.style.height = cs + 'px';
        cntEl.style.fontSize = Math.round(m.skill * 0.22) + 'px';
        cntEl.style.right = -Math.round(m.skill * 0.09) + 'px';
        cntEl.style.bottom = -Math.round(m.skill * 0.09) + 'px';
      }
    }
    var pad = Math.round(10 * m.u);
    var rs = Math.ceil((arcR + m.skill / 2 + pad) * 2);
    els.ring.style.left = Math.round(m.atkCx - rs / 2) + 'px';
    els.ring.style.top = Math.round(m.atkCy - rs / 2) + 'px';
    els.ring.style.width = rs + 'px';
    els.ring.style.height = rs + 'px';
    els.ring.setAttribute('viewBox', '0 0 ' + rs + ' ' + rs);
    /* 장식 호 — 186°~274° 구간만 은은한 원호 + 스킬 눈금 5개 */
    var rc = rs / 2;
    var a0 = 186 * Math.PI / 180, a1 = 274 * Math.PI / 180;
    var x0 = rc + Math.cos(a0) * arcR, y0 = rc + Math.sin(a0) * arcR;
    var x1 = rc + Math.cos(a1) * arcR, y1 = rc + Math.sin(a1) * arcR;
    var sw = Math.max(1, Math.round(1.4 * m.u));
    var ringHtml = '<path d="M' + x0.toFixed(1) + ' ' + y0.toFixed(1) + ' A' + arcR + ' ' + arcR + ' 0 0 1 ' + x1.toFixed(1) + ' ' + y1.toFixed(1) + '" fill="none" stroke="rgba(206,200,184,.28)" stroke-width="' + sw + '" stroke-linecap="round"/>';
    for (var ti = 0; ti < 5; ti++) {
      var ta = (186 + ARC_STEP_DEG * ti) * Math.PI / 180;
      var tx0 = rc + Math.cos(ta) * (arcR - m.skill / 2 - 4), ty0 = rc + Math.sin(ta) * (arcR - m.skill / 2 - 4);
      var tx1 = rc + Math.cos(ta) * (arcR - m.skill / 2 - 1), ty1 = rc + Math.sin(ta) * (arcR - m.skill / 2 - 1);
      ringHtml += '<line x1="' + tx0.toFixed(1) + '" y1="' + ty0.toFixed(1) + '" x2="' + tx1.toFixed(1) + '" y2="' + ty1.toFixed(1) + '" stroke="rgba(242,220,166,.5)" stroke-width="' + sw + '" stroke-linecap="round"/>';
    }
    els.ring.innerHTML = ringHtml;

    /* ⑤ 플로팅 조이스틱 (평소 숨김 · 좌하단 홈으로 대기) */
    if (els.toast) els.toast.style.bottom = (m.safe.bottom + m.slotsBottom + m.slotSize + m.slotLabelFont + 14) + 'px';
    els.stick.style.width = m.joyBase + 'px';
    els.stick.style.height = m.joyBase + 'px';
    var kd = Math.round(m.joyBase * 0.42);
    els.knob.style.width = kd + 'px';
    els.knob.style.height = kd + 'px';
    els.knob.style.marginLeft = (-kd / 2) + 'px';
    els.knob.style.marginTop = (-kd / 2) + 'px';
    m.joyTravel = Math.round(m.joyBase / 2 - kd / 2);
    if (!joy.active) {
      els.stick.style.left = Math.round(s.left + 14) + 'px';
      els.stick.style.top = Math.round(vh - s.bottom - 14 - m.joyBase) + 'px';
    }

    drawMinimap();
    return m;
  }

  /* ── 미니맵 ── */
  function drawMinimap() {
    var cv = els.minimapCv;
    if (!cv) return;
    var ctx = cv.getContext('2d');
    if (!ctx) return;
    try {
      if (typeof minimapPainter === 'function') {
        /* 본편 — paintMinimap 이 그린 실시간 점/화살표/퀘스트 마커 그대로 두고
         * 그 위에 마을 지형 레이어를 overlay 블렌드로 은은하게 겹친다 */
        minimapPainter(ctx, cv.width, state, metrics);
        ctx.save(); ctx.globalAlpha = 0.28; paintEngravedVillage(ctx, cv.width, true); ctx.restore();
      } else {
        paintEngravedVillage(ctx, cv.width, false);
      }
    } catch (e) {}
  }

  /* ── 상태 반영 ── */
  function renderHp() {
    var f = state.maxHp > 0 ? clamp(state.hp / state.maxHp, 0, 1) : 0;
    els.barHp.querySelector('i').style.transform = 'scaleX(' + f.toFixed(3) + ')';
    els.barHp.setAttribute('aria-valuenow', String(Math.round(f * 100)));
    els.txtHp.textContent = 'HP ' + Math.ceil(state.hp) + ' / ' + Math.ceil(state.maxHp);
    if (els.hpVal) els.hpVal.textContent = Math.ceil(state.hp) + '/' + Math.ceil(state.maxHp);
  }
  function renderMp() {
    var f = state.maxMp > 0 ? clamp(state.mp / state.maxMp, 0, 1) : 0;
    els.barMp.querySelector('i').style.transform = 'scaleX(' + f.toFixed(3) + ')';
    els.barMp.setAttribute('aria-valuenow', String(Math.round(f * 100)));
    els.txtMp.textContent = 'MP ' + Math.floor(state.mp) + ' / ' + Math.ceil(state.maxMp);
    if (els.mpVal) els.mpVal.textContent = Math.floor(state.mp) + '/' + Math.ceil(state.maxMp);
  }
  function renderLevel() {
    els.lvText.textContent = 'Lv.' + state.level;
    els.lv.setAttribute('aria-label', '레벨 ' + state.level);
  }
  function renderGold() { els.goldNum.textContent = String(state.gold); }
  function renderExp() {
    var f = clamp(state.expPct / 100, 0, 1);
    els.expFill.style.transform = 'scaleX(' + f.toFixed(3) + ')';
    els.exp.setAttribute('aria-valuenow', String(Math.round(f * 100)));
    els.txtExp.textContent = 'EXP ' + Math.round(state.expPct) + '%';
  }
  function renderQuest() {
    els.qCnt.textContent = String(state.quest.index) + '/' + String(state.quest.total);
    els.qCur.textContent = String(state.quest.title || '');
  }
  function renderPotions() {
    var hp = $('pCntHp'), mp = $('pCntMp');
    if (hp) hp.textContent = String(state.potions.hp);
    if (mp) mp.textContent = String(state.potions.mp);
  }
  function renderPortrait() {
    if (state.portrait) {
      els.portrait.src = state.portrait;
      els.portrait.style.display = 'block';
      els.lv.classList.add('has-portrait');
    } else {
      els.portrait.removeAttribute('src');
      els.portrait.style.display = 'none';
      els.lv.classList.remove('has-portrait');
    }
  }
  function renderInteract() {
    var act = $('tAct');
    if (!act) return;
    act.classList.toggle('is-hidden', !state.interact);
  }

  /* ── 조이스틱 (플로팅 · 평소 숨김 · 터치 지점에 떠오름) ── */
  function joyEngage(x, y, id) {
    if (joy.active || !metrics) return false;
    if (!isFinite(x) || !isFinite(y)) return false;
    var R = metrics.joyBase / 2;
    var vw = window.innerWidth, vh = window.innerHeight;
    var cx = clamp(x, R + 4, Math.max(R + 4, vw - R - 4));
    var cy = clamp(y, R + 4, Math.max(R + 4, vh - R - 4));
    joy.active = true; joy.id = (id == null ? 'm' : id);
    joy.ox = cx; joy.oy = cy; joy.dx = 0; joy.dy = 0; joy.len = 0; joy.vec = { x: 0, y: 0 };
    joy.engages++;
    els.stick.style.left = Math.round(cx - R) + 'px';
    els.stick.style.top = Math.round(cy - R) + 'px';
    els.stick.classList.add('is-on');
    els.stick.setAttribute('aria-hidden', 'false');
    els.knob.style.transform = '';
    if (typeof cb.onJoystick === 'function') { try { cb.onJoystick({ active: true, x: 0, y: 0, dx: 0, dy: 0, len: 0 }); } catch (e) {} }
    return true;
  }
  function joyMove(x, y) {
    if (!joy.active || !metrics) return;
    var dx = x - joy.ox, dy = y - joy.oy;
    var d = Math.sqrt(dx * dx + dy * dy), travel = metrics.joyTravel || 30;
    if (d > travel && d > 0) { dx = dx / d * travel; dy = dy / d * travel; }
    joy.dx = dx; joy.dy = dy;
    var dist = Math.min(d, travel);
    els.knob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
    var norm = Math.min(1, dist / travel), dz = joy.deadzone;
    var n = norm <= dz ? 0 : (norm - dz) / (1 - dz);
    joy.len = n;
    if (n <= 0) { joy.vec = { x: 0, y: 0 }; } else {
      var ang = Math.atan2(dy, dx);
      joy.vec = { x: Math.cos(ang) * n, y: Math.sin(ang) * n };
    }
    if (typeof cb.onJoystick === 'function') {
      try { cb.onJoystick({ active: true, x: joy.vec.x, y: joy.vec.y, dx: dx, dy: dy, len: n }); } catch (e) {}
    }
  }
  function joyRelease() {
    if (!joy.active) return;
    joy.active = false; joy.id = null; joy.dx = 0; joy.dy = 0; joy.len = 0; joy.vec = { x: 0, y: 0 };
    joy.releases++;
    els.knob.style.transform = '';
    els.stick.classList.remove('is-on');
    els.stick.setAttribute('aria-hidden', 'true');
    if (typeof cb.onJoystick === 'function') { try { cb.onJoystick({ active: false, x: 0, y: 0, dx: 0, dy: 0, len: 0 }); } catch (e) {} }
  }

  function isUiTarget(t) {
    if (!t || !t.closest) return false;
    return !!t.closest('button, a, input, .hv3-minimap, .hv3-quest, .hv3-gold, .hv3-slot, .hv3-slots');
  }
  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && !opt.pointerJoystick) return;
    if (joy.active) return;
    var vw = window.innerWidth, vh = window.innerHeight;
    if (e.clientX > vw * (metrics && metrics.desk ? 0.42 : 0.5)) return;
    if (e.clientY < vh * 0.2) return;
    if (isUiTarget(e.target)) return;
    if (joyEngage(e.clientX, e.clientY, e.pointerId)) {
      if (e.cancelable) e.preventDefault();
    }
  }
  function onPointerMove(e) {
    if (!joy.active || e.pointerId !== joy.id) return;
    joyMove(e.clientX, e.clientY);
    if (e.cancelable) e.preventDefault();
  }
  function onPointerUp(e) {
    if (!joy.active || e.pointerId !== joy.id) return;
    joyRelease();
  }

  /* ── 버튼 바인딩 ── */
  function bindClick(id, fn) {
    var b = $(id);
    if (!b) return;
    b.addEventListener('click', function (e) {
      e.preventDefault();
      if (Date.now() < slotClickSuppressUntil) return;   /* ↓ 스와이프·길게 누르기 직후 클릭 1회 무시 */
      if (typeof fn === 'function') { try { fn(e); } catch (err) {} }
    });
  }
  bindClick('tAtk', function () { if (cb.onAttack) cb.onAttack(); });
  bindClick('tHeavy', function () { if (cb.onHeavy) cb.onHeavy(); });
  bindClick('tDodge', function () { if (cb.onDodge) cb.onDodge(); });
  bindClick('tAct', function () { if (cb.onInteract) cb.onInteract(); });
  bindClick('hv3-tSkill1', function () { if (cb.onSkill) cb.onSkill(1); });
  bindClick('hv3-tSkill2', function () { if (cb.onSkill) cb.onSkill(2); });
  bindClick('hv3-tSkill3', function () { if (cb.onSkill) cb.onSkill(3); });
  bindClick('pBtnHp', function () { if (cb.onPotion) cb.onPotion('hp'); });
  bindClick('pBtnMp', function () { if (cb.onPotion) cb.onPotion('mp'); });
  bindClick('a1BagBtn', function () { if (cb.onBag) cb.onBag(); });
  bindClick('a1MenuRank', function () { if (cb.onRank) cb.onRank(); });
  bindClick('a1MenuQuests', function () { if (cb.onQuest) cb.onQuest(); });
  bindClick('a1MenuSettings', function () { if (cb.onMenu) cb.onMenu(); });
  bindClick('a1QuestToggle', function () { if (cb.onQuest) cb.onQuest(); });
  /* #26 자동사냥 AUTO 토글 — 기본 OFF. 클릭 시 cb.onAutoHuntToggle() → act1_combat.toggleAutoHunt */
  bindClick('hv3AutoHunt', function () {
    var cur = !!state.autoHunt.enabled;
    if (typeof cb.onAutoHuntToggle === 'function') { try { cb.onAutoHuntToggle(!cur); } catch (e) {} }
    else setAutoHunt({ enabled: !cur });
    try { dom.dispatchEvent(new CustomEvent('hv3-auto-hunt-toggle', { detail: { enabled: !!state.autoHunt.enabled } })); } catch (e) {}
  });

  /* 물약 2개(HP · MP)도 ↓ 스와이프 / 길게 누르기 / 우클릭으로 자동 먹기 ON·OFF */
  bindSwipeAuto(els.potHp, 'hp');
  bindSwipeAuto(els.potMp, 'mp');

  var onResize = function () { layout(); };
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);
  window.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('pointermove', onPointerMove, true);
  window.addEventListener('pointerup', onPointerUp, true);
  window.addEventListener('pointercancel', onPointerUp, true);
  window.addEventListener('pointermove', onSwipeMove);
  window.addEventListener('pointerup', onSwipeUp);
  window.addEventListener('pointercancel', onSwipeCancel);

  /* ── 공개 API ── */
  function update(patch) {
    if (!patch || typeof patch !== 'object') return api;
    if (patch.level != null) state.level = patch.level;
    if (patch.hp != null) state.hp = patch.hp;
    if (patch.maxHp != null) state.maxHp = patch.maxHp;
    if (patch.mp != null) state.mp = patch.mp;
    if (patch.maxMp != null) state.maxMp = patch.maxMp;
    if (patch.gold != null) state.gold = patch.gold;
    if (patch.expPct != null) state.expPct = patch.expPct;
    if (patch.quest && typeof patch.quest === 'object') {
      if (patch.quest.index != null) state.quest.index = patch.quest.index;
      if (patch.quest.total != null) state.quest.total = patch.quest.total;
      if (patch.quest.title != null) state.quest.title = patch.quest.title;
    }
    if (patch.potions && typeof patch.potions === 'object') {
      if (patch.potions.hp != null) state.potions.hp = patch.potions.hp;
      if (patch.potions.mp != null) state.potions.mp = patch.potions.mp;
    }
    if (patch.portrait != null) state.portrait = String(patch.portrait);
    if (patch.interact != null) state.interact = !!patch.interact;
    renderAll();
    maybeAutoPotion();
    return api;
  }
  function renderAll() {
    renderHp(); renderMp(); renderLevel(); renderGold(); renderExp(); renderQuest(); renderPotions(); renderPortrait(); renderInteract();
  }

  var CD_LAST = {};
  function setCooldown(name, frac, sec) {
    var map = { attack: 'tAtk', heavy: 'tHeavy', dodge: 'tDodge', skill1: 'hv3-tSkill1', skill2: 'hv3-tSkill2', skill3: 'hv3-tSkill3', ult: 'hv3-tSkill3', interact: 'tAct' };
    var id = map[name] || name;
    var e = $(id); if (!e) return;
    var cd = clamp(Number(frac) || 0, 0, 1);
    var key = cd.toFixed(3) + ':' + (Number(sec) || 0);
    if (CD_LAST[id] === key) return;
    CD_LAST[id] = key;
    e.style.setProperty('--cd', cd.toFixed(3));
    e.classList.toggle('cooling', cd > 0.004);
    var t = e.querySelector('.hv3-cbtn__cd');
    if (t) t.textContent = cd > 0.004 ? String(Math.max(0.1, Math.round((Number(sec) || 0) * 10) / 10).toFixed(1)) : '';
  }

  function setSlots(items) {
    var arr = Array.isArray(items) ? items : [];
    for (var i = 0; i < els.slots.length; i++) {
      var sEl = els.slots[i], it = arr[i];
      var ico = sEl.querySelector('.hv3-slot__ico'), cnt = sEl.querySelector('.hv3-slot__cnt');
      if (it && (it.icon || it.count != null)) {
        sEl.classList.add('is-filled');
        ico.innerHTML = it.icon || '';
        cnt.textContent = it.count != null ? String(it.count) : '';
      } else {
        sEl.classList.remove('is-filled');
        ico.innerHTML = '';
        cnt.textContent = '';
      }
    }
    return api;
  }

  function setPortrait(url) { state.portrait = url ? String(url) : ''; renderPortrait(); return api; }
  function setInteract(on) { state.interact = !!on; renderInteract(); return api; }

  /* ── 2026-12-26 1막 3단계 스토리 해금 UI ──
   *  setSkillLocks({ attack, skill1, ult }) — true = 잠금 실루엣 (수령 전) · false = 해금
   *  setUlt(gaugePct 0..100, mode 'locked'|'charging'|'ready') — 12시 필살기 불씨 게이지·발광 */
  var LOCK_LAST = {};
  var ULT_LAST = '';
  function setSkillLocks(map) {
    if (!map || typeof map !== 'object') return api;
    var ids = { attack: 'tAtk', skill1: 'hv3-tSkill1', ult: 'hv3-tSkill3' };
    Object.keys(ids).forEach(function (k) {
      if (!(k in map)) return;
      var locked = !!map[k];
      if (LOCK_LAST[k] === locked) return;
      LOCK_LAST[k] = locked;
      var e = $(ids[k]); if (!e) return;
      e.classList.toggle('is-locked', locked);
      e.setAttribute('aria-disabled', locked ? 'true' : 'false');
      var lk = e.querySelector('.hv3-cbtn__lock');
      if (lk) lk.style.backgroundImage = locked ? LOCK_BG : '';
    });
    return api;
  }
  function setUlt(gaugePct, mode) {
    var g = clamp(Number(gaugePct) || 0, 0, 100);
    var m = (mode === 'ready' || mode === 'charging' || mode === 'locked') ? mode : 'locked';
    var key = Math.round(g) + ':' + m;
    if (ULT_LAST === key) return api;
    ULT_LAST = key;
    var e = $('hv3-tSkill3'); if (!e) return api;
    e.style.setProperty('--ult', (g / 100).toFixed(3));
    e.classList.toggle('is-ult-ready', m === 'ready');
    e.classList.toggle('is-ult-charging', m === 'charging');
    var thr = e.querySelector('.hv3-cbtn__thr--ult');
    if (thr) thr.setAttribute('data-val', Math.round(g) + '%');
    e.setAttribute('aria-label', m === 'locked' ? '필살기 — 잠김 (여신의 등불 필요)' : ('필살기 — 등불 각성기 · 불씨 ' + Math.round(g) + '%' + (m === 'ready' ? ' · 발동 가능' : '')));
    return api;
  }
  function setMinimapPainter(fn) { minimapPainter = (typeof fn === 'function') ? fn : null; drawMinimap(); return api; }

  /* ── #26 자동사냥 AUTO 토글 상태 표시 ──
   *  info = { enabled, active, state, reason, autoUlt } — enabled = 사용자가 켠 토글(기본 OFF),
   *  active = 지금 실제로 자동 전투 중(안전지대·수동 입력·대상 없음이면 false). */
  var AH_LAST = '';
  var AH_SUB = { off: '자동사냥', paused: '정지', searching: '탐색', hunting: '사냥 중', manual: '수동', dead: '정지', travel: '이동' };
  function setAutoHunt(info) {
    if (!info || typeof info !== 'object') return api;
    var cur = state.autoHunt;
    if (info.enabled != null) cur.enabled = !!info.enabled;
    if (info.active != null) cur.active = !!info.active;
    if (info.state != null) cur.state = String(info.state);
    if (info.reason != null) cur.reason = String(info.reason);
    if (info.autoUlt != null) cur.autoUlt = !!info.autoUlt;
    var key = (cur.enabled ? '1' : '0') + '|' + (cur.active ? '1' : '0') + '|' + cur.state + '|' + cur.autoUlt;
    if (AH_LAST === key) return api;
    AH_LAST = key;
    var e = els.autoHunt;
    if (!e) return api;
    e.classList.toggle('is-on', cur.enabled);
    e.classList.toggle('is-active', cur.enabled && cur.active);
    e.setAttribute('aria-pressed', cur.enabled ? 'true' : 'false');
    e.setAttribute('data-state', cur.state);
    e.setAttribute('data-auto-ult', cur.autoUlt ? '1' : '0');
    var sub = e.querySelector('.hv3-autohunt__sub');
    if (sub) sub.textContent = cur.enabled ? (AH_SUB[cur.state] || (cur.active ? '사냥 중' : '대기')) : '자동사냥';
    e.setAttribute('aria-label', '자동사냥 AUTO ' + (cur.enabled ? ('켜짐 — ' + (AH_SUB[cur.state] || '사냥 중')) : '꺼짐') + ' · 필살기 자동 ' + (cur.autoUlt ? '켜짐' : '꺼짐'));
    return api;
  }

  var api = {
    MODULE_ID: MODULE_ID,
    MODULE_VERSION: MODULE_VERSION,
    root: dom,
    els: els,
    state: state,
    layout: layout,
    update: update,
    setHp: function (cur, max) { state.hp = cur; if (max != null) state.maxHp = max; renderHp(); return api; },
    setMp: function (cur, max) { state.mp = cur; if (max != null) state.maxMp = max; renderMp(); return api; },
    setLevel: function (n) { state.level = n; renderLevel(); return api; },
    setGold: function (n) { state.gold = n; renderGold(); return api; },
    setExp: function (pct) { state.expPct = pct; renderExp(); return api; },
    setQuest: function (q) { if (q && typeof q === 'object') { if (q.index != null) state.quest.index = q.index; if (q.total != null) state.quest.total = q.total; if (q.title != null) state.quest.title = q.title; } renderQuest(); return api; },
    setPotions: function (hp, mp) { if (hp != null) state.potions.hp = hp; if (mp != null) state.potions.mp = mp; renderPotions(); return api; },
    setPortrait: setPortrait,
    setInteract: setInteract,
    setSkillLocks: setSkillLocks,
    setUlt: setUlt,
    setAutoHunt: setAutoHunt,
    getAutoHunt: function () { return { enabled: !!state.autoHunt.enabled, active: !!state.autoHunt.active, state: state.autoHunt.state, reason: state.autoHunt.reason, autoUlt: !!state.autoHunt.autoUlt }; },
    setCooldown: setCooldown,
    setSlots: setSlots,
    setMinimapPainter: setMinimapPainter,
    drawMinimap: drawMinimap,
    getMinimapCanvas: function () { return els.minimapCv; },
    getMetrics: function () { return metrics; },
    joyState: function () {
      return {
        active: joy.active, id: joy.id, origin: { x: Math.round(joy.ox), y: Math.round(joy.oy) },
        dx: Math.round(joy.dx), dy: Math.round(joy.dy), len: joy.len,
        vec: { x: Math.round(joy.vec.x * 100) / 100, y: Math.round(joy.vec.y * 100) / 100 },
        engages: joy.engages, releases: joy.releases,
        floating: els.stick.classList.contains('is-on')
      };
    },
    joyEngage: joyEngage,
    joyMove: joyMove,
    joyRelease: joyRelease,
    /* 자동 먹기 API — ↓ 스와이프/길게 누르기/우클릭과 같은 상태 · localStorage 저장 */
    setAutoUse: setAutoUse,
    toggleAutoUse: toggleAutoUse,
    getAutoUse: function (key) { return !!autoUse[key]; },
    autoUseState: function () { return { cook: !!autoUse.cook, elixir: !!autoUse.elixir, explore: !!autoUse.explore, hp: !!autoUse.hp, mp: !!autoUse.mp }; },
    setAutoThreshold: setAutoThreshold,
    getAutoThreshold: function (key) { return (autoThreshold[key] != null) ? autoThreshold[key] : AUTO_POTION_THRESHOLD; },
    checkAutoPotion: maybeAutoPotion,
    destroy: function () {
      clearTimeout(toastTimer);
      cancelSwipe();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('pointerup', onPointerUp, true);
      window.removeEventListener('pointercancel', onPointerUp, true);
      window.removeEventListener('pointermove', onSwipeMove);
      window.removeEventListener('pointerup', onSwipeUp);
      window.removeEventListener('pointercancel', onSwipeCancel);
      if (dom.parentNode) dom.parentNode.removeChild(dom);
    }
  };

  layout();
  renderAll();
  renderAuto();
  return api;
}

export const AUTO_POTION_THRESHOLD_DEFAULT = AUTO_POTION_THRESHOLD;

export default { mountHudV3: mountHudV3, MODULE_ID: MODULE_ID, MODULE_VERSION: MODULE_VERSION };

if (typeof window !== 'undefined') {
  window.Act1HudV3 = { mountHudV3: mountHudV3, MODULE_ID: MODULE_ID, MODULE_VERSION: MODULE_VERSION };
  try { window.dispatchEvent(new CustomEvent('act1-hud-v3-ready')); } catch (e) {}
}
