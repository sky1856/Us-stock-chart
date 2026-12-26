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
export const MODULE_VERSION = '1.0.0';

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

/* 공격 버튼 — 은빛 검 (좌상단으로 뻗은 대각선 검) */
const SWORD_ICON =
  '<g transform="rotate(-45 32 32)">' +
  '<path d="M32 2.5 L39.5 13.5 V40 H24.5 V13.5 Z" fill="url(#hv3-blade)" stroke="#0c1a29" stroke-width="2.2" stroke-linejoin="round"/>' +
  '<path d="M32 5.5 V40" stroke="#74889c" stroke-width="1.6" stroke-linecap="round"/>' +
  '<rect x="14" y="40" width="36" height="7.2" rx="3.4" fill="url(#hv3-hilt)" stroke="#0c1a29" stroke-width="2.2"/>' +
  '<rect x="28.6" y="47" width="6.8" height="10" rx="2" fill="#8e9aa9" stroke="#0c1a29" stroke-width="2"/>' +
  '<circle cx="32" cy="59.4" r="3.7" fill="url(#hv3-hilt)" stroke="#0c1a29" stroke-width="2"/>' +
  '</g>';

/* 부채꼴 아이콘 — 라인 에칭 (currentColor · 글자 0) */
const LINE_G = '<g fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round">';
const SUN_ICON =
  '<circle cx="32" cy="32" r="6.4" fill="currentColor" stroke="none"/>' +
  LINE_G +
  [0, 45, 90, 135, 180, 225, 270, 315].map(function (a) {
    var r = a * Math.PI / 180;
    return '<line x1="' + (32 + Math.cos(r) * 11.5).toFixed(1) + '" y1="' + (32 + Math.sin(r) * 11.5).toFixed(1) +
      '" x2="' + (32 + Math.cos(r) * 22).toFixed(1) + '" y2="' + (32 + Math.sin(r) * 22).toFixed(1) + '"/>';
  }).join('') + '</g>';

const SLASH_ICON = /* 연속 베기 */ LINE_G +
  '<path d="M10 46 C20 24 38 12 56 14"/>' +
  '<path d="M12 30 C24 14 40 7 56 9"/>' +
  '<path d="M14 56 C26 46 40 42 56 43"/>' +
  '</g>';

const THRUST_ICON = /* 돌진 찌르기 */ LINE_G +
  '<path d="M10 54 L48 16"/>' +
  '<path d="M48 16 L36 19"/><path d="M48 16 L45 28"/>' +
  '<path d="M13 51 L7 45"/><path d="M19 45 L14 40"/>' +
  '<path d="M30 42 H18"/><path d="M36 36 H24"/>' +
  '</g>';

const HEAVY_ICON = /* 강공격 — 내려찍는 전투망치 */ '<g fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round">' +
  '<rect x="14" y="9" width="36" height="16" rx="3.6" fill="currentColor" stroke="none"/>' +
  '<path d="M32 25 V52"/>' +
  '<path d="M22 56 H42"/>' +
  '<path d="M10 40 L16 45"/><path d="M54 40 L48 45"/>' +
  '</g>';

const DODGE_ICON = /* 구르기 — 초승달 궤적 */ LINE_G +
  '<path d="M12 50 C18 27 37 11 55 13 C43 20 31 33 25 54 Z" fill="currentColor" stroke="none"/>' +
  '<path d="M8 37 L19 39"/><path d="M9 46 L20 45"/>' +
  '</g>';

function potionIcon(liquid) {
  return LINE_G +
    '<path d="M25 8 H39"/><path d="M28 8 V20 C20 24 17 34 19 42 C21 53 43 53 45 42 C47 34 44 24 36 20 V8"/>' +
    '</g>' +
    '<path d="M22 37 C24 30.5 40 30.5 42 37 C43.5 44 41 48 32 48 C23 48 20.5 44 22 37 Z" fill="' + liquid + '" stroke="none"/>' +
    '<circle cx="27.4" cy="39" r="2" fill="rgba(255,255,255,.55)" stroke="none"/>';
}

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

function silverSvg(inner) {
  return '<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">' + inner + '</svg>';
}
function lineSvg(inner, cls) {
  return '<svg class="hv3-ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' + inner + '</svg>';
}

/* 부채꼴 배치 — 확정 시안 각도(도) · 7개 고정 + 동적 상호작용 1개(기본 숨김) */
const ORBIT = [
  { id: 'hv3-tSkill2', act: 'skill2', deg: -134 },
  { id: 'tHeavy', act: 'heavy', deg: -88 },
  { id: 'hv3-tSkill1', act: 'skill1', deg: -44 },
  { id: 'hv3-tSkill3', act: 'skill3', deg: 0 },
  { id: 'pBtnHp', act: 'potion-hp', deg: 48 },
  { id: 'tDodge', act: 'dodge', deg: 130 },
  { id: 'pBtnMp', act: 'potion-mp', deg: 176 },
  { id: 'tAct', act: 'interact', deg: 89, hidden: true }
];

const SLOT_COUNT = 8;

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
 * 미니맵 기본 화가 — 확정 시안의 밀밭 마을 지형(양피지 지도 · 길 · 숲 · 연못 · NPC 점 · 흰 화살표)
 * ────────────────────────────────────────────────────────────────────────── */
function paintConceptMinimap(ctx, S) {
  var U = S / 134;
  ctx.clearRect(0, 0, S, S);
  var g = ctx.createLinearGradient(0, 0, S, S);
  g.addColorStop(0, '#a89d7e'); g.addColorStop(0.48, '#938c6d'); g.addColorStop(1, '#79745a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);

  var rnd = seeded(20261226);
  var i, x, y, r;
  /* 지형 얼룩 (결정론) */
  for (i = 0; i < 80; i++) {
    x = rnd() * S; y = rnd() * S; r = (4 + rnd() * 9) * U;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(130,126,90,.20)' : (i % 3 === 1 ? 'rgba(88,97,66,.20)' : 'rgba(166,156,116,.16)');
    ctx.beginPath(); ctx.ellipse(x, y, r * (1 + rnd() * 0.7), r, rnd() * 3, 0, Math.PI * 2); ctx.fill();
  }
  function cluster(cx, cy, rw, rh, n, fill, sd) {
    var rr = seeded(sd || 7);
    for (var k = 0; k < n; k++) {
      var ax = (cx + (rr() - 0.5) * rw * 2) * S, ay = (cy + (rr() - 0.5) * rh * 2) * S, ar = (3.2 + rr() * 3.4) * U;
      ctx.fillStyle = fill;
      ctx.beginPath(); ctx.ellipse(ax, ay, ar * 1.25, ar, rr() * 3, 0, Math.PI * 2); ctx.fill();
    }
  }
  /* 숲 덩어리 — 좌상단 · 위쪽 · 우하단 근처 */
  cluster(0.10, 0.36, 0.08, 0.12, 12, 'rgba(62,74,54,.78)', 31);
  cluster(0.33, 0.13, 0.10, 0.07, 11, 'rgba(66,78,58,.72)', 32);
  cluster(0.20, 0.80, 0.08, 0.10, 12, 'rgba(56,68,50,.80)', 33);
  cluster(0.64, 0.80, 0.07, 0.08, 8, 'rgba(70,82,60,.62)', 34);
  cluster(0.60, 0.56, 0.045, 0.05, 5, 'rgba(62,86,56,.66)', 35);
  /* 밀밭 (우상단 밝은 황금빛) */
  ctx.save();
  ctx.fillStyle = 'rgba(214,193,132,.30)';
  ctx.beginPath(); ctx.ellipse(0.84 * S, 0.20 * S, 0.22 * S, 0.16 * S, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0.72 * S, 0.34 * S, 0.14 * S, 0.09 * S, 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  /* 길 — 오른쪽 위에서 내려와 중앙 교차 → 왼쪽 · 아래로 */
  function road(pts, w, col) {
    ctx.beginPath(); ctx.moveTo(pts[0] * S, pts[1] * S);
    for (var k = 2; k < pts.length; k += 6) {
      ctx.quadraticCurveTo(pts[k] * S, pts[k + 1] * S, pts[k + 2] * S, pts[k + 3] * S);
    }
    ctx.lineWidth = w; ctx.strokeStyle = col; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
  }
  var mainRd = [0.76, 0.0, 0.66, 0.16, 0.56, 0.34, 0.50, 0.50, 0.52, 0.70, 0.54, 1.0];
  var leftRd = [0.0, 0.58, 0.16, 0.54, 0.34, 0.52, 0.50, 0.50, 0.68, 0.46, 0.86, 0.42];
  road(mainRd, 12 * U, 'rgba(70,60,40,.42)'); road(leftRd, 12 * U, 'rgba(70,60,40,.42)');
  road(mainRd, 9 * U, '#d6cba9'); road(leftRd, 9 * U, '#d6cba9');
  road(mainRd, 5.5 * U, 'rgba(226,217,188,.85)'); road(leftRd, 5.5 * U, 'rgba(226,217,188,.85)');

  /* 연못 (좌하단) */
  ctx.beginPath(); ctx.arc(0.075 * S, 0.70 * S, 6.2 * U, 0, Math.PI * 2);
  ctx.fillStyle = '#62809a'; ctx.fill();
  ctx.lineWidth = 1.6 * U; ctx.strokeStyle = '#3d5366'; ctx.stroke();
  ctx.beginPath(); ctx.arc(0.075 * S, 0.70 * S, 3.6 * U, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(150,190,215,.45)'; ctx.fill();

  /* 바위 · 관목 점 (작은 동그라미) */
  var dots = [
    [0.38, 0.42, 4.2, '#e5cb72', '#4a3a12'],
    [0.40, 0.89, 4.6, '#f0a23c', '#4a2a08'],
    [0.21, 0.20, 3.6, '#6f95c4', '#1d2d42'],
    [0.79, 0.62, 3.2, '#d0a74e', '#3d2c10'],
    [0.22, 0.52, 2.6, '#59492f', null],
    [0.72, 0.30, 2.8, '#59492f', null],
    [0.58, 0.16, 2.6, '#4f6046', null],
    [0.30, 0.68, 2.8, '#4f6046', null]
  ];
  for (i = 0; i < dots.length; i++) {
    var d = dots[i];
    ctx.beginPath(); ctx.arc(d[0] * S, d[1] * S, d[2] * U, 0, Math.PI * 2);
    ctx.fillStyle = d[3]; ctx.fill();
    if (d[4]) { ctx.lineWidth = 1.3 * U; ctx.strokeStyle = d[4]; ctx.stroke(); }
  }
  /* 마을 집 아이콘 (우상단) */
  ctx.save();
  ctx.translate(0.845 * S, 0.115 * S); ctx.scale(U, U);
  ctx.fillStyle = 'rgba(24,18,12,.55)'; ctx.fillRect(-7.5, -6.5, 17, 17);
  ctx.fillStyle = '#f4efe2'; ctx.fillRect(-6, -5, 14, 14);
  ctx.fillStyle = '#3a3026'; ctx.beginPath(); ctx.moveTo(-7, -5); ctx.lineTo(1, -10); ctx.lineTo(9, -5); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5a4632'; ctx.fillRect(-1.6, 1.5, 4.2, 7.5);
  ctx.restore();

  /* 플레이어 — 흰 4각 화살촉 (중앙) */
  ctx.save();
  ctx.translate(0.50 * S, 0.50 * S);
  ctx.beginPath();
  ctx.moveTo(0, -9.6 * U); ctx.lineTo(5.6 * U, 6 * U); ctx.lineTo(0, 2.8 * U); ctx.lineTo(-5.6 * U, 6 * U); ctx.closePath();
  ctx.fillStyle = '#fffdf3'; ctx.fill();
  ctx.lineWidth = 1.7 * U; ctx.strokeStyle = '#262016'; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.restore();

  /* 가장자리 어둠 (비네트) */
  var vg = ctx.createRadialGradient(S * 0.5, S * 0.5, S * 0.28, S * 0.5, S * 0.5, S * 0.74);
  vg.addColorStop(0, 'rgba(12,10,7,0)'); vg.addColorStop(1, 'rgba(12,10,7,.52)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, S, S);
  ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(20,16,10,.55)'; ctx.strokeRect(1, 1, S - 2, S - 2);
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
    portrait: '', interact: false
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
        '<img class="hv3-lv__portrait" id="a1PortraitImg" alt="" draggable="false">' +
        '<span class="hv3-lv__text" id="a1LvBadge">Lv.1</span>' +
      '</div>' +
      '<div class="hv3-bars">' +
        '<div class="hv3-bar hv3-bar--hp" id="barHp" role="progressbar" aria-label="체력" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100">' +
          '<div class="hv3-bar__track"></div><div class="hv3-bar__inner"><i></i></div><em id="txtHp" class="hv3-sr"></em>' +
        '</div>' +
        '<div class="hv3-bar hv3-bar--mp" id="barMp" role="progressbar" aria-label="마나" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100">' +
          '<div class="hv3-bar__track"></div><div class="hv3-bar__inner"><i></i></div><em id="txtMp" class="hv3-sr"></em>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="hv3-minimap" id="a1Minimap" data-hv3id="minimap" role="img" aria-label="미니맵">' +
      '<canvas id="a1MinimapCv" width="256" height="256"></canvas>' +
    '</div>' +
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
    '<button type="button" class="hv3-cbtn hv3-cbtn--atk" id="tAtk" data-hv3="attack" aria-label="공격">' +
      lineSvg(SWORD_ICON, 'hv3-ic--sword') + '<span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
    '</button>' +
    '<button type="button" class="hv3-cbtn" id="hv3-tSkill2" data-hv3="skill2" aria-label="연속 베기">' +
      lineSvg(SLASH_ICON) + '<span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
    '</button>' +
    '<button type="button" class="hv3-cbtn" id="tHeavy" data-hv3="heavy" aria-label="강공격">' +
      lineSvg(HEAVY_ICON) + '<span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
    '</button>' +
    '<button type="button" class="hv3-cbtn" id="hv3-tSkill1" data-hv3="skill1" aria-label="휩쓸기">' +
      lineSvg(SUN_ICON) + '<span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
    '</button>' +
    '<button type="button" class="hv3-cbtn" id="hv3-tSkill3" data-hv3="skill3" aria-label="돌진 찌르기">' +
      lineSvg(THRUST_ICON) + '<span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
    '</button>' +
    '<button type="button" class="hv3-cbtn hv3-cbtn--pot" id="pBtnHp" data-hv3="potion-hp" aria-label="체력 물약">' +
      lineSvg(potionIcon('#d9534a'), 'hv3-ic--pot') + '<i class="hv3-cbtn__cnt" id="pCntHp">2</i><span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
    '</button>' +
    '<button type="button" class="hv3-cbtn" id="tDodge" data-hv3="dodge" aria-label="회피">' +
      lineSvg(DODGE_ICON) + '<span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
    '</button>' +
    '<button type="button" class="hv3-cbtn hv3-cbtn--pot" id="pBtnMp" data-hv3="potion-mp" aria-label="마나 물약">' +
      lineSvg(potionIcon('#4b86cc'), 'hv3-ic--pot') + '<i class="hv3-cbtn__cnt" id="pCntMp">1</i><span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
    '</button>' +
    '<button type="button" class="hv3-cbtn hv3-cbtn--act is-hidden" id="tAct" data-hv3="interact" aria-label="상호작용">' +
      lineSvg(INTERACT_ICON) + '<span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
    '</button>' +
    '<div class="hv3-joy" id="a1Stick" data-hv3id="joystick" aria-hidden="true"><div class="hv3-joy__knob" id="a1StickKnob"></div></div>' +
    '<div class="hv3-exp" id="a1ExpBar" data-hv3id="exp" role="progressbar" aria-label="경험치" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' +
      '<div class="hv3-exp__track" id="barExp"><i></i></div><span class="hv3-exp__ticks" aria-hidden="true"></span><em id="txtExp" class="hv3-sr">EXP 0%</em>' +
    '</div>';
  host.appendChild(dom);

  function $(id) { return dom.querySelector('#' + id); }
  var els = {
    status: dom.querySelector('[data-hv3id="status"]'),
    lv: $('a1Emblem'), lvText: $('a1LvBadge'), portrait: $('a1PortraitImg'),
    bars: dom.querySelector('.hv3-bars'), barHp: $('barHp'), barMp: $('barMp'),
    txtHp: $('txtHp'), txtMp: $('txtMp'),
    minimap: $('a1Minimap'), minimapCv: $('a1MinimapCv'),
    gold: dom.querySelector('[data-hv3id="gold"]'), goldCoin: $('hv3GoldCoin'), goldNum: $('a1Gold'),
    menu: $('a1MiniWrap'), menuBtns: Array.prototype.slice.call(dom.querySelectorAll('.hv3-mbtn')),
    quest: $('a1QuestToggle'), qCnt: $('a1QCnt'), qCur: $('a1QCur'),
    slotRow: $('hv3SlotRow'), slots: [],
    ring: $('hv3ClusterRing'),
    atk: $('tAtk'),
    exp: $('a1ExpBar'), expFill: dom.querySelector('#barExp > i'), txtExp: $('txtExp'),
    stick: $('a1Stick'), knob: $('a1StickKnob')
  };
  ['barHp', 'barMp', 'barExp'].forEach(function (id) {
    var n = $(id); n.querySelector('i').style.transform = 'scaleX(0)';
  });

  /* 퀵슬롯 8칸 (빈 칸 = 반투명 사각 프레임) */
  for (var si = 0; si < SLOT_COUNT; si++) {
    var sEl = document.createElement('div');
    sEl.className = 'hv3-slot';
    sEl.id = 'hv3-q' + si;
    sEl.setAttribute('data-slot', String(si));
    sEl.setAttribute('aria-label', '퀵슬롯 ' + (si + 1));
    sEl.innerHTML = '<span class="hv3-slot__ico"></span><i class="hv3-slot__cnt"></i>';
    els.slotRow.appendChild(sEl);
    els.slots.push(sEl);
    (function (idx) {
      sEl.addEventListener('click', function (e) {
        e.preventDefault();
        if (typeof cb.onSlot === 'function') { try { cb.onSlot(idx); } catch (err) {} }
      });
    })(si);
  }

  /* ── 레이아웃 ── */
  var metrics = null;
  var minimapPainter = null;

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
      m.barW = Math.round(154 * u);
      m.hpH = Math.max(9, Math.round(12 * u));
      m.mpH = Math.max(9, Math.round(11 * u));
      m.barGap = Math.max(3, Math.round(4 * u));
      m.mmSize = Math.round(134 * u);
      m.mmLeft = m.stLeft;
      m.mmTop = m.stTop + m.lvD + Math.round(17 * u);
      m.goldTop = Math.round(s.top + 23 * u);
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
      m.skill = Math.max(41, Math.round(43 * u));
      m.orbitR = Math.round(90 * u);
      m.clusterInset = m.orbitR + m.skill / 2 + Math.round(10 * u);
      m.joyBase = Math.round(Math.max(96, Math.min(136, short * 0.17)));
    } else {
      var k = Math.max(0.88, Math.min(1.18, short / 390));
      m.u = k;
      m.lvD = Math.round(40 * k);
      m.lvFont = Math.round(15 * k);
      m.stLeft = Math.round(s.left + 8 * k);
      m.stTop = Math.round(s.top + 8 * k);
      m.barW = Math.round(Math.max(100, Math.min(140, 118 * k)));
      m.hpH = Math.round(Math.max(8, 9 * k));
      m.mpH = Math.round(Math.max(8, 8 * k));
      m.barGap = Math.max(2, Math.round(3 * k));
      m.mmSize = Math.round(78 * k);
      m.mmLeft = m.stLeft;
      m.mmTop = m.stTop + m.lvD + Math.round(8 * k);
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
      m.skill = Math.max(40, Math.round(44 * k));
      m.orbitR = Math.round(70 * k);
      m.clusterInset = m.orbitR + m.skill / 2 + Math.round(6 * k);
      m.joyBase = Math.round(92 * k);
    }
    return m;
  }

  function placeBtn(node, cx, cy, size) {
    if (!node) return;
    node.style.width = size + 'px';
    node.style.height = size + 'px';
    node.style.left = Math.round(cx - size / 2) + 'px';
    node.style.top = Math.round(cy - size / 2) + 'px';
  }

  var joy = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0, vec: { x: 0, y: 0 }, len: 0, engages: 0, releases: 0, deadzone: 0.12 };

  function layout() {
    if (!dom.isConnected) return metrics;
    var vw = window.innerWidth, vh = window.innerHeight;
    var s = readSafe();
    var m = computeMetrics(vw, vh, s);
    m.atkCx = vw - s.right - m.clusterInset;
    m.atkCy = vh - s.bottom - m.clusterInset;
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

    /* ① 아래 — 사각 미니맵 */
    els.minimap.style.left = m.mmLeft + 'px';
    els.minimap.style.top = m.mmTop + 'px';
    els.minimap.style.width = m.mmSize + 'px';
    els.minimap.style.height = m.mmSize + 'px';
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

    /* ⑤ 퀵슬롯 8칸 */
    els.slotRow.style.bottom = (m.safe.bottom + m.slotsBottom) + 'px';
    els.slotRow.style.gap = m.slotGap + 'px';
    for (var j = 0; j < els.slots.length; j++) {
      els.slots[j].style.width = m.slotSize + 'px';
      els.slots[j].style.height = m.slotSize + 'px';
    }

    /* ⑤ EXP 바 — 화면 맨 아래 끝(홈바 safe-area 위) */
    els.exp.style.bottom = m.safe.bottom + 'px';
    els.exp.style.height = m.expH + 'px';

    /* ④ 우하단 — 파란 발광 공격 + 부채꼴 7 + 동적 상호작용 */
    placeBtn(els.atk, m.atkCx, m.atkCy, m.atk);
    for (var oi = 0; oi < ORBIT.length; oi++) {
      var o = ORBIT[oi];
      var node = $(o.id);
      if (!node) continue;
      var a = o.deg * Math.PI / 180;
      var cx = m.atkCx + Math.cos(a) * m.orbitR;
      var cy = m.atkCy + Math.sin(a) * m.orbitR;
      placeBtn(node, cx, cy, m.skill);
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
    var rs = Math.ceil((m.orbitR + m.skill / 2 + pad) * 2);
    els.ring.style.left = Math.round(m.atkCx - rs / 2) + 'px';
    els.ring.style.top = Math.round(m.atkCy - rs / 2) + 'px';
    els.ring.style.width = rs + 'px';
    els.ring.style.height = rs + 'px';
    els.ring.setAttribute('viewBox', '0 0 ' + rs + ' ' + rs);
    els.ring.innerHTML = '<circle cx="' + (rs / 2) + '" cy="' + (rs / 2) + '" r="' + m.orbitR +
      '" fill="none" stroke="rgba(206,200,184,.22)" stroke-width="' + Math.max(1, Math.round(1.4 * m.u)) + '"/>' +
      '<line x1="' + (rs / 2) + '" y1="' + (rs / 2 - m.orbitR) + '" x2="' + (rs / 2) + '" y2="' + (rs / 2 - m.atk / 2) +
      '" stroke="rgba(206,200,184,.18)" stroke-width="' + Math.max(1, Math.round(1.3 * m.u)) + '"/>';

    /* ⑤ 플로팅 조이스틱 (평소 숨김 · 좌하단 홈으로 대기) */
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
      if (typeof minimapPainter === 'function') minimapPainter(ctx, cv.width, state, metrics);
      else paintConceptMinimap(ctx, cv.width);
    } catch (e) {}
  }

  /* ── 상태 반영 ── */
  function renderHp() {
    var f = state.maxHp > 0 ? clamp(state.hp / state.maxHp, 0, 1) : 0;
    els.barHp.querySelector('i').style.transform = 'scaleX(' + f.toFixed(3) + ')';
    els.barHp.setAttribute('aria-valuenow', String(Math.round(f * 100)));
    els.txtHp.textContent = 'HP ' + Math.ceil(state.hp) + ' / ' + Math.ceil(state.maxHp);
  }
  function renderMp() {
    var f = state.maxMp > 0 ? clamp(state.mp / state.maxMp, 0, 1) : 0;
    els.barMp.querySelector('i').style.transform = 'scaleX(' + f.toFixed(3) + ')';
    els.barMp.setAttribute('aria-valuenow', String(Math.round(f * 100)));
    els.txtMp.textContent = 'MP ' + Math.floor(state.mp) + ' / ' + Math.ceil(state.maxMp);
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
    return !!t.closest('button, a, input, .hv3-minimap, .hv3-quest, .hv3-gold, .hv3-slot.is-filled');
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

  var onResize = function () { layout(); };
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);
  window.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('pointermove', onPointerMove, true);
  window.addEventListener('pointerup', onPointerUp, true);
  window.addEventListener('pointercancel', onPointerUp, true);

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
    return api;
  }
  function renderAll() {
    renderHp(); renderMp(); renderLevel(); renderGold(); renderExp(); renderQuest(); renderPotions(); renderPortrait(); renderInteract();
  }

  var CD_LAST = {};
  function setCooldown(name, frac, sec) {
    var map = { attack: 'tAtk', heavy: 'tHeavy', dodge: 'tDodge', skill1: 'hv3-tSkill1', skill2: 'hv3-tSkill2', skill3: 'hv3-tSkill3', interact: 'tAct' };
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
  function setMinimapPainter(fn) { minimapPainter = (typeof fn === 'function') ? fn : null; drawMinimap(); return api; }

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
    destroy: function () {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('pointerup', onPointerUp, true);
      window.removeEventListener('pointercancel', onPointerUp, true);
      if (dom.parentNode) dom.parentNode.removeChild(dom);
    }
  };

  layout();
  renderAll();
  return api;
}

export default { mountHudV3: mountHudV3, MODULE_ID: MODULE_ID, MODULE_VERSION: MODULE_VERSION };

if (typeof window !== 'undefined') {
  window.Act1HudV3 = { mountHudV3: mountHudV3, MODULE_ID: MODULE_ID, MODULE_VERSION: MODULE_VERSION };
  try { window.dispatchEvent(new CustomEvent('act1-hud-v3-ready')); } catch (e) {}
}
