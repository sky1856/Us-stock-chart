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
export const MODULE_VERSION = '1.6.0';
/* 1.5.0 (2026-12-28) — #68 등불 필살기 전용 프레임 · #69 AUTO 앤틱 브론즈 메달리온 · #70 안전 구역 전투 버튼 자동 숨김
 *   · #71 반투명 둥근 네모 미니맵 + 전체 지도 모달 · #72 원형 앤틱 골드 초상화 메달(확대) + 루비/사파이어 슬림 바
 * 1.6.0 (2026-12-28) — #73 스킬 선택창: 좌측 직업 스킬 격자(탭 직업/공통 오라 · 65종 잠긴 미리보기) + 우측 상세 + [슬롯 장착]
 *   · 하단 부채꼴 스킬 슬롯 4칸(9시·10시·11시 + 12시 등불 필살기 고정) + 중앙 공격키 · 드래그 앤 드롭(마우스·터치 길게)
 *   · setFanLoadout / onFanSlot(pos) / skillWindowState / isSkillsOpen */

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
  /* #63 우상단 메뉴 4종 — 다크 에스프레소 메달리온 위 앤틱 골드/웜브론즈 금속 그라데이션 */
  '<linearGradient id="hv3-gold-metal" x1="0" y1="0" x2="0" y2="1">' +
  '<stop offset="0" stop-color="#fff6d8"/><stop offset=".26" stop-color="#f7d992"/>' +
  '<stop offset=".54" stop-color="#d9a857"/><stop offset=".8" stop-color="#9a692d"/>' +
  '<stop offset="1" stop-color="#5c3a16"/>' +
  '</linearGradient>' +
  '<linearGradient id="hv3-gold-hi" x1="0" y1="0" x2="0" y2="1">' +
  '<stop offset="0" stop-color="#fffbe9"/><stop offset=".5" stop-color="#f3d28a"/>' +
  '<stop offset="1" stop-color="#b9873f"/>' +
  '</linearGradient>' +
  /* 빈 요리 슬롯 워터마크(웜브론즈) — 슬롯 2칸이 같은 그라데이션을 공유(중복 id 0) */
  '<linearGradient id="hv3wm-bronze" x1="0" y1="0" x2="0" y2="1">' +
  '<stop offset="0" stop-color="#ffecc2"/><stop offset=".48" stop-color="#d2a866"/>' +
  '<stop offset="1" stop-color="#7c5a2e"/>' +
  '</linearGradient>' +
  /* #68 12시 필살기 등불 전용 프레임 — 각인 앤틱 골드 */
  '<linearGradient id="hv3-ult-gold" x1="0" y1="0" x2="0" y2="1">' +
  '<stop offset="0" stop-color="#fff8e2"/><stop offset=".24" stop-color="#f9dd9a"/>' +
  '<stop offset=".52" stop-color="#dcaa55"/><stop offset=".78" stop-color="#9c6a2c"/>' +
  '<stop offset="1" stop-color="#5a3815"/>' +
  '</linearGradient>' +
  '<linearGradient id="hv3-ult-gold-hi" x1="0" y1="0" x2="1" y2="1">' +
  '<stop offset="0" stop-color="#fffbe9"/><stop offset=".5" stop-color="#f4cf86"/>' +
  '<stop offset="1" stop-color="#c08a3c"/>' +
  '</linearGradient>' +
  /* #69 AUTO 버튼 앤틱 브론즈 메달리온 */
  '<linearGradient id="hv3-auto-bronze" x1="0" y1="0" x2="0" y2="1">' +
  '<stop offset="0" stop-color="#ffe4b4"/><stop offset=".28" stop-color="#d9a25a"/>' +
  '<stop offset=".58" stop-color="#9a6630"/><stop offset=".82" stop-color="#5e3c1d"/>' +
  '<stop offset="1" stop-color="#2e1d0e"/>' +
  '</linearGradient>' +
  '<radialGradient id="hv3-auto-core" cx=".5" cy=".38" r=".72">' +
  '<stop offset="0" stop-color="#4a3520"/><stop offset=".55" stop-color="#261a10"/>' +
  '<stop offset="1" stop-color="#0c0805"/>' +
  '</radialGradient>' +
  '</defs></svg>';

/* 메뉴 4종 — 실사 채색 3D 앤틱 골드 메달리온 PNG (256×256 투명 RGBA · assets/icons/hud/)
 *  · 2026-12-28 박지훈 님 승인 ("지금 잘뽑았네") — 상단 4버튼을 실사 메달리온 아이콘으로 교체.
 *  · PNG 자체가 금테 메달리온(베벨·징·내부 아이콘)까지 포함하므로 버튼 CSS 는 테두리·배경 없이 PNG 만 크게 보여준다(중복 테두리 0). */
function menuAsset(file) {
  try { return new URL('../../assets/icons/hud/' + file, import.meta.url).href; }
  catch (e) { return './assets/icons/hud/' + file; }
}
const MENU_ICON_SRC = {
  bag: menuAsset('hud-bag.png'),     /* 가방 — 가죽 배낭 + 두루마리 */
  helm: menuAsset('hud-helm.png'),   /* 직위 — 각인 강철 투구 */
  codex: menuAsset('hud-codex.png'), /* 퀘스트/도감 — 붉은 가죽 마법서 */
  menu: menuAsset('hud-menu.png')    /* 메뉴 — 앤틱 골드 3줄 각인 */
};
function menuIcon(key) {
  return '<img class="hv3-mbtn__img" src="' + MENU_ICON_SRC[key] + '" alt="" aria-hidden="true" draggable="false">';
}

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
  heavy:    skillAsset('warrior_slam.png'),   /* 강공격 — 내려찍기 붉은·황금 균열 파동 (#61) */
  dodge:    skillAsset('dash.png'),           /* 회피 — 질주 잔상 */
  skill1:   skillAsset('whirlwind.png'),      /* 주력 스킬 1 (기본 기술서 해금) */
  skill2:   skillAsset('warrior_charge.png'), /* 주력 스킬 2 — 돌진 강타 (#61) */
  ult:      relicAsset('relic-lantern-stage1.png'),   /* 필살기 — 《여신의 등불》 꺼져가는 불씨 */
  reserve:  skillAsset('poison_dagger.png'),  /* 독 단검(예비) */
  potionHp: skillAsset('hp_potion.png'),      /* HP 물약 */
  potionMp: skillAsset('mp_potion.png')       /* MP 물약 */
};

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

/* #54 《등불의 가호》 버프 링 아이콘 — 앤틱 골드 등불 (라인 에칭 · 글자 0) */
const LANTERN_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
  '<path d="M9.2 2.2h5.6M10.2 2.2v2.4M13.8 2.2v2.4M12 1.1v1.1" stroke="#ffe6a8" stroke-width="1.5" stroke-linecap="round" fill="none"/>' +
  '<path d="M8.3 5.2h7.4l.5 1.9v8.6l-.5 1.9H8.3l-.5-1.9V7.1z" fill="url(#hv3-gold-metal)" stroke="#2a1a0a" stroke-width="1.25" stroke-linejoin="round"/>' +
  '<path d="M12 7.6c1.8 1.9 2.5 3.3 2.5 4.6a2.5 2.5 0 0 1-5 0c0-1.3.7-2.7 2.5-4.6z" fill="#fff3c4" stroke="#8a5a1c" stroke-width=".8"/>' +
  '<path d="M7.2 19.3h9.6" stroke="#e2b56a" stroke-width="1.5" stroke-linecap="round"/>' +
  '</svg>';

const COIN_ICON =
  '<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">' +
  '<circle cx="32" cy="32" r="27" fill="url(#hv3-coin)" stroke="#6b4715" stroke-width="3.4"/>' +
  '<circle cx="32" cy="32" r="19.5" fill="none" stroke="#8f6320" stroke-width="2.4" opacity=".85"/>' +
  '<path d="M23 39 L27 24 L32 32 L37 24 L41 39" fill="none" stroke="#8a5c1c" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>' +
  '<path d="M12 22 C16 12 25 7 34 7" fill="none" stroke="rgba(255,255,240,.65)" stroke-width="3" stroke-linecap="round"/>' +
  '</svg>';

/* ── #69 AUTO 앤틱 브론즈 메달리온 전용 SVG — 앤틱 브론즈 베젤 링 + 4방향 다이아몬드 징 + ON 시 도는 금빛 화살표 링 ──
 *  · 정적 베젤/징은 그대로 두고 화살표 두 줄기(g.hv3-autohunt__arrows)만 회전한다 */
const AUTO_RING_SVG =
  '<circle cx="32" cy="32" r="27" fill="none" stroke="url(#hv3-auto-bronze)" stroke-width="2.6"/>' +
  '<circle cx="32" cy="32" r="24.2" fill="none" stroke="rgba(18,11,6,.9)" stroke-width="1.3"/>' +
  '<circle cx="32" cy="32" r="22.9" fill="none" stroke="rgba(255,226,170,.28)" stroke-width=".8"/>' +
  '<g class="hv3-autohunt__arrows" fill="none" stroke="currentColor" stroke-width="2.9" stroke-linecap="round">' +
    '<path d="M14.38 17.21 A23 23 0 0 1 53.61 24.13"/>' +
    '<path d="M49.62 46.79 A23 23 0 0 1 10.39 39.87"/>' +
  '</g>' +
  '<g class="hv3-autohunt__heads" fill="currentColor">' +
    '<polygon points="55.66,29.77 50.09,23.81 56.11,21.63"/>' +
    '<polygon points="8.34,34.23 13.91,40.19 7.89,42.37"/>' +
  '</g>' +
  '<g fill="url(#hv3-ult-gold-hi)" stroke="#1a1008" stroke-width=".9" stroke-linejoin="round">' +
    '<path d="M32 1.2 L35.4 4.9 L32 8.6 L28.6 4.9 Z"/>' +
    '<path d="M32 62.8 L35.4 59.1 L32 55.4 L28.6 59.1 Z"/>' +
    '<path d="M1.2 32 L4.9 28.6 L8.6 32 L4.9 35.4 Z"/>' +
    '<path d="M62.8 32 L59.1 28.6 L55.4 32 L59.1 35.4 Z"/>' +
  '</g>';

/* ── #68 12시 필살기 《등불》 전용 화려한 프레임 — 각인 앤틱 골드 이중 링 + 4방향 다이아몬드 포인트 ──
 *  · 일반 스킬 원(가는 금테)과 확실히 구분되는 장식 프레임. 버튼 밖으로 10% 넓게 둘러 포인트가 바깥으로 솟는다.
 *  · 충전 상태는 CSS 변수 --ult(0..1)로 후광·불광 세기를 조절한다(setUlt). */
const ULT_FRAME_SVG =
  '<circle cx="50" cy="50" r="48.4" fill="none" stroke="rgba(24,14,6,.9)" stroke-width="2.2"/>' +
  '<circle class="hv3-ultframe__ring" cx="50" cy="50" r="46" fill="none" stroke="url(#hv3-ult-gold)" stroke-width="3.2"/>' +
  '<circle cx="50" cy="50" r="42.4" fill="none" stroke="rgba(255,242,206,.62)" stroke-width=".9"/>' +
  '<circle cx="50" cy="50" r="49.4" fill="none" stroke="rgba(255,236,190,.5)" stroke-width=".8"/>' +
  /* 각인 눈금 — 대각 4곳 + 상하좌우 짧은 스크래치 */
  '<g stroke="rgba(255,240,204,.78)" stroke-width="1.1" stroke-linecap="round">' +
    '<path d="M15.9 15.9 L19.2 19.2 M84.1 15.9 L80.8 19.2 M15.9 84.1 L19.2 80.8 M84.1 84.1 L80.8 80.8"/>' +
    '<path d="M50 9.2 L50 13.4 M50 86.6 L50 90.8 M9.2 50 L13.4 50 M86.6 50 L90.8 50"/>' +
  '</g>' +
  '<g class="hv3-ultframe__pts" fill="url(#hv3-ult-gold-hi)" stroke="#1a1008" stroke-width="1.2" stroke-linejoin="round">' +
    '<path d="M50 0.4 L55.8 6.4 L50 12.4 L44.2 6.4 Z"/>' +
    '<path d="M50 99.6 L55.8 93.6 L50 87.6 L44.2 93.6 Z"/>' +
    '<path d="M0.4 50 L6.4 44.2 L12.4 50 L6.4 55.8 Z"/>' +
    '<path d="M99.6 50 L93.6 44.2 L87.6 50 L93.6 55.8 Z"/>' +
  '</g>' +
  '<g fill="rgba(255,246,216,.9)">' +
    '<circle cx="50" cy="5.8" r="1.05"/><circle cx="50" cy="94.2" r="1.05"/><circle cx="5.8" cy="50" r="1.05"/><circle cx="94.2" cy="50" r="1.05"/>' +
  '</g>';

/* ── #71 전체 지도 — 1막 1:1 방위 계약 지도(v4) · 현재 위치 핀 좌표(%) ── */
function worldMapAsset(file) {
  try { return new URL('../../assets/' + file, import.meta.url).href; }
  catch (e) { return './assets/' + file; }
}
const WORLD_MAP_SRC = worldMapAsset('act1-world-map-v4.png');
const MAP_PIN = {
  cabin:   { x: 9.4,  y: 78.4, label: '외진 오두막' },
  village: { x: 28.5, y: 80.2, label: '작은 고향 마을' },
  chief:   { x: 24.0, y: 72.6, label: '촌장집' },
  inn:     { x: 20.6, y: 73.8, label: '여관 「잿빛 멧돼지」' },
  well:    { x: 30.4, y: 83.2, label: '우물 아래 비밀 수로' },
  east:    { x: 51.0, y: 67.0, label: '동쪽 초원 사냥터' },
  dungeon: { x: 59.6, y: 57.2, label: '사냥터 북쪽 던전' },
  arden:   { x: 71.0, y: 14.0, label: '아덴 성' }
};
const MAP_FALLBACK = 'village';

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

/* ── 퀘스트 스트립(반투명 다크 글래스 + 골드 세공) — 2026-12-28 확정 시안 ──
 *  · QUEST_MARK_SVG  : 문구 왼쪽 작은 골드 다이아 ◈ (겹선 마름모 + 밝은 속 다이아)
 *  · QUEST_ORN_SVG   : 오른쪽 끝 세로 헤어라인에 걸친 앤틱 골드 다이아 필리그리(반쪽 마름모 겹선) */
const QUEST_MARK_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
  '<defs><linearGradient id="hv3-qmark-g" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#fff3c4"/><stop offset=".52" stop-color="#e6c47e"/><stop offset="1" stop-color="#b08a45"/>' +
  '</linearGradient></defs>' +
  '<path d="M12 1.8 L22.2 12 L12 22.2 L1.8 12 Z" fill="rgba(20,15,9,.30)" stroke="url(#hv3-qmark-g)" stroke-width="1.9" stroke-linejoin="miter"/>' +
  '<path d="M12 6.6 L17.4 12 L12 17.4 L6.6 12 Z" fill="#ffefb4"/>' +
  '</svg>';
const QUEST_ORN_SVG =
  '<svg viewBox="0 0 18 30" preserveAspectRatio="xMaxYMid meet" aria-hidden="true" focusable="false">' +
  '<defs><linearGradient id="hv3-qorn-g" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#f2d89a" stop-opacity=".55"/><stop offset=".5" stop-color="#ffefc2"/><stop offset="1" stop-color="#f2d89a" stop-opacity=".55"/>' +
  '</linearGradient></defs>' +
  '<path d="M17.4 4 L2.6 15 L17.4 26" fill="none" stroke="url(#hv3-qorn-g)" stroke-width="1.35" stroke-linejoin="miter"/>' +
  '<path d="M17.4 7.8 L9.6 15 L17.4 22.2" fill="none" stroke="#f0d494" stroke-opacity=".58" stroke-width=".9" stroke-linejoin="miter"/>' +
  '<path d="M17.4 4 L17.4 9.4 M17.4 26 L17.4 20.6" fill="none" stroke="#ffe9b8" stroke-opacity=".8" stroke-width="1.15"/>' +
  '</svg>';

function lineSvg(inner, cls) {
  return '<svg class="hv3-ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' + inner + '</svg>';
}

/* 공격 스킬 부채꼴 — 단일 중심(atkCx, atkCy) + 동일 반경 orbitR 극좌표 (박지훈 님 확정 2026-12-28: "스킬은 왜저렇게 벌어져있냐")
 *  · 각도는 수학 표기(0°=3시 · 90°=12시 · 180°=9시 · 270°=6시 · 반시계). 화면 y 는 아래로 증가하므로
 *      cx = atkCx + cos(θ)·R · cy = atkCy − sin(θ)·R  (4개 전부 같은 (atkCx, atkCy) · 같은 R).
 *  · 공격 스킬 호에는 4개만: 82°(12시 필살기) · 124° · 166° · 208°(주력 스킬 1) — 42° 등간격.
 *  · orbitR = 메인 공격 반지름 + 스킬 반지름 + 14px — 메인 공격 외곽 ↔ 스킬 외곽 간격을 14~15px 로 확 당긴 쫀쫀한 호.
 *  · 회피(tDodge)는 호에서 완전히 분리 — 하단 우측 여백의 슬롯 줄 오른쪽에 AUTO 와 나란히 단독 배치(#52).
 *  · 2026-12-26 1막 3단계 해금 공식(박지훈 님 확정) 유지:
 *      hv3-tSkill3 = 필살기 《등불 각성기》 · hv3-tSkill1 = 주력 스킬(기본 기술서) · tDodge = 회피 구르기.
 *  · 동적 상호작용(tAct)은 부채꼴 바깥 128°(주력 스킬 2 ↔ 강공격 사이 바깥 여백) — 기본 숨김. */
const FAN = [
  { id: 'hv3-tSkill3', act: 'ult', deg: 82 },
  { id: 'hv3-tSkill2', act: 'skill2', deg: 124 },
  { id: 'tHeavy', act: 'heavy', deg: 166 },
  { id: 'hv3-tSkill1', act: 'skill1', deg: 208 }
];
const TACT_DEG = 128;        /* 동적 상호작용 버튼 — 부채꼴 바깥 128° (기본 숨김) */
const ARC_START_DEG = 82;    /* 12시 방향(필살기) */
const ARC_STEP_DEG = 42;     /* 4개 등간격 — 82° → 208° (42° × 3) */
const ARC_END_DEG = 208;     /* 8시 방향(주력 스킬 1) */
const ORBIT_GAP_PX = 14;     /* 메인 공격 외곽 ↔ 스킬 외곽 간격(px) */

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
  wmCook: '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false">'
    + '<ellipse cx="20" cy="33" rx="13.4" ry="3.6" fill="none" stroke="url(#hv3wm-bronze)" stroke-width="1.5"/>'
    + '<ellipse cx="20" cy="32.4" rx="8.4" ry="1.9" fill="none" stroke="#ffe9ba" stroke-opacity=".42" stroke-width=".8"/>'
    + '<g fill="url(#hv3wm-bronze)" stroke="#241608" stroke-width=".5" stroke-linejoin="round">'
    + '<path transform="rotate(-9 14 18)" d="M11.2 5.6c.9 0 1.5.7 1.5 1.5v6.6c0 1.2.6 1.9 1.6 2.2V6.2c0-.7.6-1.2 1.4-1.2s1.4.5 1.4 1.2v9.7c1-.3 1.6-1 1.6-2.2V6.9c0-.8.6-1.4 1.5-1.4s1.5.6 1.5 1.4v6.8c0 2.9-1.9 4.8-4.6 5.4v9.3c0 .9-.8 1.6-1.8 1.6s-1.8-.7-1.8-1.6v-9.3c-2.7-.6-4.6-2.5-4.6-5.4V7.1c0-.8.6-1.5 1.3-1.5z"/>'
    + '<path transform="rotate(8 27 18)" d="M26.6 5.4c2.9 0 5.2 2.9 5.2 6.9 0 2.7-1.2 4.6-3.3 5.3v9.3c0 .9-.8 1.6-1.8 1.6s-1.8-.7-1.8-1.6V5.9c0-.3.3-.5.7-.5z"/>'
    + '</g>'
    + '<g fill="none" stroke="#ffe9ba" stroke-opacity=".5" stroke-width="1.1" stroke-linecap="round"><path d="M15.8 3.6c-.9.8.8 1.6-.2 2.5"/><path d="M20.6 3.2c-.9.8.8 1.6-.2 2.5"/><path d="M25 3.8c-.9.8.7 1.5-.2 2.3"/></g>'
    + '</svg>',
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
  quest: { index: 1, total: 4, title: '촌장님의 편지', done: false },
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
 * 미니맵 지형 배경 — 지도를 가로지르는 X·+ 보조선(방사형 길·십자·대각선·격자) 0개.
 *  · 마커(paintMinimap)보다 먼저 깔리는 불투명 정적 배경 — 가장자리 수관 숲 · 남서 시냇물 ·
 *    조약돌 광장 원 · 광장을 돌아앉은 지붕들만 그린다(직선 도로·십자·대각선 없음).
 *  · overlay 블렌드로 마커를 덮지 않아 대비·선명도를 그대로 살린다.
 *  · S = 캔버스 실측 픽셀(HiDPI) → 치수를 전부 S 비율로 계산해 어떤 배율에서도 동일.
 *  · mode: 'outdoor' 마을 / 'indoor'·'chief' 오두막·촌장집 실내 / 그 외 존(사냥터·던전·여관·우물)
 * ────────────────────────────────────────────────────────────────────────── */
function paintMinimapBackdrop(ctx, S, mode) {
  var U = S / 134;
  var cx = S * 0.5, cy = S * 0.515;
  var i, a, r, x, y;
  ctx.save();
  ctx.clearRect(0, 0, S, S);
  /* #71 반투명 지도 — 지형 실루엣만 62% 불투명으로 깔아 게임 화면이 비쳐 보인다(마커는 painter 가 불투명하게) */
  ctx.globalAlpha = 0.52;
  if (!mode || mode === 'outdoor' || mode === 'village') {
    /* ── 야외 마을 ── */
    var base = ctx.createRadialGradient(cx, cy, S * 0.04, cx, cy, S * 0.78);
    base.addColorStop(0, '#6c6d48'); base.addColorStop(0.5, '#4c5235'); base.addColorStop(0.82, '#333a26'); base.addColorStop(1, '#20261a');
    ctx.fillStyle = base; ctx.fillRect(0, 0, S, S);
    /* 부드러운 흙/풀 얼룩 (직선 없음) */
    var rnd = seeded(20261227);
    for (i = 0; i < 46; i++) {
      x = rnd() * S; y = rnd() * S; r = (5 + rnd() * 10) * U;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(126,116,70,.14)' : (i % 3 === 1 ? 'rgba(66,82,48,.16)' : 'rgba(150,136,92,.09)');
      ctx.beginPath(); ctx.ellipse(x, y, r * (1 + rnd() * 0.6), r, rnd() * 3, 0, Math.PI * 2); ctx.fill();
    }
    /* 남서 시냇물 — 굽이치는 곡선(대각선 직선 아님) */
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    var stream = function (w, col) {
      ctx.beginPath();
      ctx.moveTo(S * 0.00, S * 0.70);
      ctx.bezierCurveTo(S * 0.14, S * 0.78, S * 0.22, S * 0.86, S * 0.32, S * 0.90);
      ctx.bezierCurveTo(S * 0.40, S * 0.93, S * 0.44, S * 0.98, S * 0.49, S * 1.03);
      ctx.lineWidth = w; ctx.strokeStyle = col; ctx.stroke();
    };
    stream(7.2 * U, '#1f3f5c');
    stream(4.6 * U, '#3d7cae');
    stream(1.5 * U, 'rgba(178,226,250,.78)');
    ctx.restore();
    /* 외곽 숲 — 가장자리 둘레 짙은 수관(원형) · 가운데는 비워 둔다 */
    var fr = seeded(771);
    for (i = 0; i < 300; i++) {
      a = fr() * Math.PI * 2;
      var rad = (0.385 + fr() * 0.16) * S;
      x = cx + Math.cos(a) * rad; y = cy + Math.sin(a) * rad;
      if (x < -4 || x > S + 4 || y < -4 || y > S + 4) continue;
      r = (2.6 + fr() * 2.6) * U;
      ctx.fillStyle = fr() < 0.34 ? '#3f5a33' : '#2a3f24';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(120,158,88,.28)';
      ctx.beginPath(); ctx.arc(x - r * 0.28, y - r * 0.3, r * 0.46, 0, Math.PI * 2); ctx.fill();
    }
    /* 광장 — 조약돌 원반(동심 고리) */
    var py = cy, pr = S * 0.155;
    ctx.beginPath(); ctx.arc(cx, py, pr, 0, Math.PI * 2);
    var pg = ctx.createRadialGradient(cx - pr * 0.3, py - pr * 0.32, pr * 0.1, cx, py, pr);
    pg.addColorStop(0, '#cbba92'); pg.addColorStop(0.62, '#9a8a64'); pg.addColorStop(1, '#6c6044');
    ctx.fillStyle = pg; ctx.fill();
    ctx.lineWidth = 1.5 * U; ctx.strokeStyle = '#2c2113'; ctx.stroke();
    ctx.lineWidth = 0.9 * U; ctx.strokeStyle = 'rgba(255,240,204,.5)';
    ctx.beginPath(); ctx.arc(cx, py, pr * 0.66, 0, Math.PI * 2); ctx.stroke();
    var sr = seeded(404);
    for (i = 0; i < 46; i++) {
      a = sr() * Math.PI * 2; r = Math.sqrt(sr()) * pr * 0.88;
      x = cx + Math.cos(a) * r; y = py + Math.sin(a) * r;
      ctx.fillStyle = (i % 4 === 0) ? 'rgba(255,244,216,.36)' : 'rgba(38,28,14,.30)';
      ctx.beginPath(); ctx.arc(x, y, (0.7 + sr() * 1.1) * U, 0, Math.PI * 2); ctx.fill();
    }
    /* 지붕들 — 광장을 돌아앉은 11채 (직선 도로 없음) */
    var roofs = [
      [-0.36, -0.94, 0], [0.02, -0.98, 6], [0.40, -0.92, -10],
      [0.86, -0.26, -78], [0.86, 0.30, -102], [-0.86, -0.28, 74], [-0.86, 0.28, 106],
      [0.30, 0.94, 14], [-0.20, 0.98, -12], [0.68, 0.72, -40], [-0.66, 0.72, 40]
    ];
    for (i = 0; i < roofs.length; i++) {
      var hx = cx + roofs[i][0] * S * 0.5, hy = py + roofs[i][1] * S * 0.5;
      var hw = 8.4 * U, hh = 6.4 * U;
      ctx.save(); ctx.translate(hx, hy); ctx.rotate(roofs[i][2] * Math.PI / 180);
      ctx.fillStyle = 'rgba(8,6,4,.5)'; ctx.fillRect(-hw / 2 + 1.2 * U, -hh / 2 + 1.6 * U, hw, hh);
      var rg = ctx.createLinearGradient(0, -hh / 2, 0, hh / 2);
      rg.addColorStop(0, i % 2 ? '#b87a48' : '#a86e42'); rg.addColorStop(0.55, i % 2 ? '#8c5630' : '#7e4c2c'); rg.addColorStop(1, '#40251a');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.moveTo(-hw / 2, -hh / 2); ctx.lineTo(hw / 2, -hh / 2); ctx.lineTo(hw / 2 + 1 * U, hh / 2); ctx.lineTo(-hw / 2 - 1 * U, hh / 2); ctx.closePath(); ctx.fill();
      ctx.lineWidth = 0.9 * U; ctx.strokeStyle = '#23140c'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -hh / 2); ctx.lineTo(0, hh / 2); ctx.lineWidth = 0.8 * U; ctx.strokeStyle = 'rgba(255,226,186,.40)'; ctx.stroke();
      ctx.restore();
    }
    /* 우물 점 (광장 북동) */
    ctx.beginPath(); ctx.arc(cx + S * 0.085, py - S * 0.085, 2.8 * U, 0, Math.PI * 2);
    ctx.fillStyle = '#6aa6d8'; ctx.fill(); ctx.lineWidth = 0.9 * U; ctx.strokeStyle = '#12202e'; ctx.stroke();
    /* 가장자리 비네트 */
    var vg = ctx.createRadialGradient(cx, cy, S * 0.34, cx, cy, S * 0.78);
    vg.addColorStop(0, 'rgba(6,8,5,0)'); vg.addColorStop(1, 'rgba(6,8,5,.52)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, S, S);
  } else if (mode === 'indoor' || mode === 'chief') {
    /* ── 오두막 · 촌장집 실내: 따뜻한 마루 배경 ── */
    var fg = ctx.createRadialGradient(cx, cy, S * 0.06, cx, cy, S * 0.8);
    fg.addColorStop(0, '#4a3726'); fg.addColorStop(0.6, '#33261a'); fg.addColorStop(1, '#1a130c');
    ctx.fillStyle = fg; ctx.fillRect(0, 0, S, S);
    var fr2 = seeded(91);
    for (i = 0; i < 30; i++) {
      x = fr2() * S; y = fr2() * S; r = (7 + fr2() * 12) * U;
      ctx.fillStyle = i % 2 ? 'rgba(120,88,56,.10)' : 'rgba(14,10,6,.16)';
      ctx.beginPath(); ctx.ellipse(x, y, r * 1.5, r * 0.5, 0.5, 0, Math.PI * 2); ctx.fill();
    }
    var vg2 = ctx.createRadialGradient(cx, cy, S * 0.34, cx, cy, S * 0.78);
    vg2.addColorStop(0, 'rgba(6,4,3,0)'); vg2.addColorStop(1, 'rgba(6,4,3,.55)');
    ctx.fillStyle = vg2; ctx.fillRect(0, 0, S, S);
  } else {
    /* ── 새 존(사냥터 · 던전 · 여관 · 우물): 차가운 석판 배경 ── */
    var zg = ctx.createRadialGradient(cx, cy, S * 0.06, cx, cy, S * 0.8);
    zg.addColorStop(0, '#2f3a48'); zg.addColorStop(0.6, '#1e2733'); zg.addColorStop(1, '#0f141c');
    ctx.fillStyle = zg; ctx.fillRect(0, 0, S, S);
    var zr2 = seeded(317);
    for (i = 0; i < 26; i++) {
      x = zr2() * S; y = zr2() * S; r = (6 + zr2() * 10) * U;
      ctx.fillStyle = i % 2 ? 'rgba(110,138,170,.09)' : 'rgba(6,9,14,.18)';
      ctx.beginPath(); ctx.ellipse(x, y, r * 1.4, r * 0.6, zr2() * 3, 0, Math.PI * 2); ctx.fill();
    }
    var vg3 = ctx.createRadialGradient(cx, cy, S * 0.34, cx, cy, S * 0.78);
    vg3.addColorStop(0, 'rgba(4,6,10,0)'); vg3.addColorStop(1, 'rgba(4,6,10,.5)');
    ctx.fillStyle = vg3; ctx.fillRect(0, 0, S, S);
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
    quest: { index: DEFAULT_STATE.quest.index, total: DEFAULT_STATE.quest.total, title: DEFAULT_STATE.quest.title, done: !!DEFAULT_STATE.quest.done },
    potions: { hp: DEFAULT_STATE.potions.hp, mp: DEFAULT_STATE.potions.mp },
    portrait: '', interact: false, interactLabel: '',
    buff: { active: false, remainMs: 0, totalMs: 0, label: '등불의 가호' }, buffPopOpen: false,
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
    if (ini.quest) state.quest = { index: ini.quest.index != null ? ini.quest.index : 1, total: ini.quest.total != null ? ini.quest.total : 4, title: ini.quest.title != null ? ini.quest.title : '', done: !!ini.quest.done };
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
    /* #54 좌상단 HP/MP 바 바로 오른쪽 — 《등불의 가호》 원형 링 (평소 숫자 없음 · 누르면 남은 분 팝오버) */
    '<button type="button" class="hv3-buff is-off" id="hv3Buff" data-hv3="buff" aria-label="등불의 가호 — 축복 없음" aria-pressed="false">' +
      '<svg class="hv3-buff__ring" viewBox="0 0 44 44" aria-hidden="true" focusable="false">' +
        '<circle class="hv3-buff__bg" cx="22" cy="22" r="18"></circle>' +
        '<circle class="hv3-buff__fg" id="hv3BuffFg" cx="22" cy="22" r="18"></circle>' +
      '</svg>' +
      '<span class="hv3-buff__ico" aria-hidden="true">' + LANTERN_ICON + '</span>' +
    '</button>' +
    '<div class="hv3-buff-pop is-hidden" id="hv3BuffPop" role="status" aria-live="polite">' +
      '<b class="hv3-buff-pop__name" id="hv3BuffName">《등불의 가호》</b>' +
      '<span class="hv3-buff-pop__time" id="hv3BuffTime">남은 시간 15분</span>' +
      '<span class="hv3-buff-pop__fx">공격력 +10% · 방어력 +10% · 경험치 +15%</span>' +
    '</div>' +
    /* 2026-12-28 — #892 병합 잔재: 구형 미니맵 div(#a1Minimap)·구형 AUTO 점 버튼(#hv3AutoHunt) 중복 제거.
     *  같은 id 가 두 벌이라 getElementById 가 구형을 집어, 전투 구역에서 256px 미니맵·좌상단 AUTO 글자가 새어 나왔다. */
    /* #71 반투명 둥근 네모 미니맵 — N/E/S/W 알약·라벨 제거 · 누르면 전체 지도(모달) */
    '<button type="button" class="hv3-minimap" id="a1Minimap" data-hv3id="minimap" aria-label="미니맵 — 누르면 전체 지도 열기" aria-haspopup="dialog">' +
      '<canvas id="a1MinimapCv" width="256" height="256" aria-hidden="true"></canvas>' +
    '</button>' +
    /* #69 AUTO — 앤틱 브론즈 메달리온(회피/스킬보다 15~20% 아담) · OFF 차분한 브론즈 / ON 금빛 회전 화살표 링 발광 */
    '<button type="button" class="hv3-autohunt" id="hv3AutoHunt" aria-pressed="false" aria-label="자동사냥 AUTO — 켜면 가까운 적을 자동 사냥">' +
      '<svg class="hv3-autohunt__medal" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' + AUTO_RING_SVG + '</svg>' +
      '<b>AUTO</b><span class="hv3-autohunt__sub">자동사냥</span></button>' +
    '<div class="hv3-gold" data-hv3id="gold" aria-label="골드">' +
      '<span class="hv3-gold__coin" id="hv3GoldCoin">' + COIN_ICON + '</span>' +
      '<b id="a1Gold">0</b><span class="hv3-gold__unit">G</span>' +
    '</div>' +
    '<div class="hv3-menu" id="a1MiniWrap" data-hv3id="menu" role="toolbar" aria-label="상단 메뉴">' +
      '<button type="button" class="hv3-mbtn" id="a1BagBtn" data-hv3="bag" aria-label="가방">' + menuIcon('bag') + '</button>' +
      '<button type="button" class="hv3-mbtn" id="a1MenuRank" data-hv3="rank" aria-label="직위">' + menuIcon('helm') + '<i class="hv3-mbtn__badge hv3-sr" id="a1RankLv">1</i></button>' +
      '<button type="button" class="hv3-mbtn" id="a1MenuQuests" data-hv3="skills" aria-label="스킬" title="스킬">' + menuIcon('codex') + '</button>' +
      '<button type="button" class="hv3-mbtn" id="a1MenuSettings" data-hv3="menu" aria-label="메뉴">' + menuIcon('menu') + '</button>' +
    '</div>' +
    /* 퀘스트 스트립(2026-12-28 확정 시안) — 반투명 스모크 다크 글래스 + 좌측 골드 다이아 ◈
     *  + 흰색 퀘스트 문구 + 작은 골드 '진행 중'/'완료' 서브 라벨 + 오른쪽 끝 앤틱 골드 세공 헤어라인 */
    '<button type="button" class="hv3-quest" id="a1QuestToggle" data-hv3id="quest" aria-label="퀘스트 추적기">' +
      '<span class="hv3-quest__row">' +
        '<span class="hv3-quest__mark" aria-hidden="true">' + QUEST_MARK_SVG + '</span>' +
        '<b id="a1QCnt">1/10</b><span class="hv3-quest__title" id="a1QCur">오두막의 참나무 상자</span>' +
      '</span>' +
      '<i class="hv3-quest__sub" id="a1QSub">진행 중</i>' +
      '<span class="hv3-quest__orn" aria-hidden="true">' + QUEST_ORN_SVG + '</span>' +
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
    /* #68 12시 필살기 《등불》 — 낡은 철제 등불 아이콘 유지 + 각인 앤틱 골드 4방향 다이아몬드 프레임 + 충전 발광 */
    '<button type="button" class="hv3-cbtn hv3-cbtn--ult" id="hv3-tSkill3" data-hv3="ult" aria-label="필살기 — 등불 각성기">' +
      '<span class="hv3-ult-aura" aria-hidden="true"></span>' +
      pngIcon(SKILL_ICON.ult) +
      '<span class="hv3-ult-ember" aria-hidden="true"></span>' +
      '<svg class="hv3-ultframe" viewBox="0 0 100 100" aria-hidden="true" focusable="false">' + ULT_FRAME_SVG + '</svg>' +
      '<span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
      '<span class="hv3-cbtn__thr hv3-cbtn__thr--ult" data-val="0%" aria-hidden="true"></span>' +
      '<span class="hv3-cbtn__lock" aria-hidden="true"></span>' +
    '</button>' +
    '<button type="button" class="hv3-cbtn hv3-cbtn--dodge" id="tDodge" data-hv3="dodge" aria-label="회피 구르기">' +
      pngIcon(SKILL_ICON.dodge) + '<span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
    '</button>' +
    '<button type="button" class="hv3-cbtn hv3-cbtn--pot" id="pBtnHp" data-hv3="potion-hp" aria-label="체력 물약">' +
      pngIcon(SKILL_ICON.potionHp, 'hv3-cbtn__img--pot') + '<i class="hv3-cbtn__cnt" id="pCntHp">2</i><span class="hv3-cbtn__thr" aria-hidden="true"></span><span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
    '</button>' +
    '<button type="button" class="hv3-cbtn hv3-cbtn--pot" id="pBtnMp" data-hv3="potion-mp" aria-label="마나 물약">' +
      pngIcon(SKILL_ICON.potionMp, 'hv3-cbtn__img--pot') + '<i class="hv3-cbtn__cnt" id="pCntMp">1</i><span class="hv3-cbtn__thr" aria-hidden="true"></span><span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
    '</button>' +
    /* #70 안전 구역 상황별 원형 메달 버튼 — [대화]/[들어가기]/[나가기]/[열기]/[가호]/[이동] 짧은 라벨 */
    '<button type="button" class="hv3-cbtn hv3-cbtn--act is-hidden" id="tAct" data-hv3="interact" aria-label="행동">' +
      lineSvg(INTERACT_ICON) + '<span class="hv3-cbtn__label" id="hv3ActLabel" aria-hidden="true"></span><span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
    '</button>' +
    '<div class="hv3-joy" id="a1Stick" data-hv3id="joystick" aria-hidden="true"><div class="hv3-joy__knob" id="a1StickKnob"></div></div>' +
    '<div class="hv3-toast" id="hv3Toast" role="status" aria-live="polite"></div>' +
    '<div class="hv3-exp" id="a1ExpBar" data-hv3id="exp" role="progressbar" aria-label="경험치" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' +
      '<div class="hv3-exp__track" id="barExp"><i></i></div><span class="hv3-exp__ticks" aria-hidden="true"></span><em id="txtExp" class="hv3-sr">EXP 0%</em>' +
    '</div>' +
    /* #71 전체 지도 모달 — 미니맵 터치로 열린다 */
    '<div class="hv3-mapmodal" id="hv3MapModal" role="dialog" aria-modal="true" aria-label="전체 지도" aria-hidden="true">' +
      '<div class="hv3-mapmodal__dim" data-map-close></div>' +
      '<div class="hv3-mapmodal__frame" role="document">' +
        '<div class="hv3-mapmodal__head">' +
          '<div class="hv3-mapmodal__title"><b>아덴 왕국 전도</b><span id="hv3MapLoc">작은 고향 마을</span></div>' +
          '<button type="button" class="hv3-mapmodal__x" id="hv3MapClose" aria-label="전체 지도 닫기">×</button>' +
        '</div>' +
        '<div class="hv3-mapmodal__stage">' +
          '<img class="hv3-mapmodal__img" id="hv3MapImg" src="' + WORLD_MAP_SRC + '" alt="아덴 왕국 전체 지도" draggable="false">' +
          '<i class="hv3-mapmodal__pin" id="hv3MapPin" aria-hidden="true"></i>' +
        '</div>' +
        '<div class="hv3-mapmodal__hint">미니맵·바깥을 누르거나 닫기 버튼으로 돌아간다</div>' +
      '</div>' +
    '</div>' +
    /* #73 스킬 선택창 — 우상단 3번째 책 메달리온(스킬)으로 열린다.
     *  시안(downloads/skill-window-mockup.png): 다크 에스프레소 + 앤틱 골드 프레임 · 100% 한글 ·
     *  좌측 직업 스킬 격자(탭: 직업 / 공통 오라) · 우측 상세(아이콘·이름·등급·마나·쿨타임·설명·[슬롯 장착]) ·
     *  하단 부채꼴 스킬 슬롯 4칸(9시·10시·11시 + 12시 등불 필살기 고정) + 중앙 공격키. */
    '<div class="hv3-skillpanel" id="hv3SkillPanel" role="dialog" aria-modal="true" aria-label="스킬" aria-hidden="true">' +
      '<div class="hv3-skillpanel__dim" data-skill-close></div>' +
      '<div class="hv3-skillpanel__frame" role="document">' +
        '<div class="hv3-skillpanel__head">' +
          '<div class="hv3-skillpanel__title"><b>스킬</b><span id="hv3SkillClass">전사</span></div>' +
          '<div class="hv3-sw__crest" aria-hidden="true">' + menuIcon('codex') + '</div>' +
          '<button type="button" class="hv3-mapmodal__x" id="hv3SkillClose" aria-label="스킬 창 닫기">×</button>' +
        '</div>' +
        '<div class="hv3-sw__body">' +
          '<div class="hv3-sw__left">' +
            '<div class="hv3-sw__tabs" id="hv3SwTabs" role="tablist" aria-label="스킬 갈래"></div>' +
            '<div class="hv3-skillpanel__list hv3-sw__grid" id="hv3SkillList" role="listbox" aria-label="스킬 목록"></div>' +
          '</div>' +
          '<div class="hv3-sw__detail" id="hv3SwDetail" aria-live="polite"></div>' +
        '</div>' +
        '<div class="hv3-sw__bar">' +
          '<p class="hv3-sw__hint" id="hv3SwHint">터치하거나 드래그하여 슬롯에 장착하십시오</p>' +
          '<div class="hv3-sw__slots" id="hv3SwSlots" role="group" aria-label="부채꼴 스킬 슬롯"></div>' +
          '<div class="hv3-skillpanel__future" id="hv3SwNote"><b>스킬 65종 · 스킬책</b><span>직업별 65종 스킬과 스킬책으로 배우는 스킬은 차례로 이 창에 펼쳐진다.</span></div>' +
        '</div>' +
      '</div>' +
    '</div>';
  host.appendChild(dom);
  dom.setAttribute('data-combat', 'combat');

  function $(id) { return dom.querySelector('#' + id); }
  var els = {
    status: dom.querySelector('[data-hv3id="status"]'),
    lv: $('a1Emblem'), lvText: $('a1LvBadge'), portrait: $('a1PortraitImg'),
    bars: dom.querySelector('.hv3-bars'), barHp: $('barHp'), barMp: $('barMp'),
    txtHp: $('txtHp'), txtMp: $('txtMp'), hpVal: $('hv3HpVal'), mpVal: $('hv3MpVal'),
    minimap: $('a1Minimap'), minimapCv: $('a1MinimapCv'),
    mapModal: $('hv3MapModal'), mapClose: $('hv3MapClose'), mapImg: $('hv3MapImg'), mapPin: $('hv3MapPin'), mapLoc: $('hv3MapLoc'),
    skillPanel: $('hv3SkillPanel'), skillClose: $('hv3SkillClose'), skillList: $('hv3SkillList'), skillClass: $('hv3SkillClass'),
    swTabs: $('hv3SwTabs'), swDetail: $('hv3SwDetail'), swSlots: $('hv3SwSlots'), swNote: $('hv3SwNote'), swHint: $('hv3SwHint'),
    gold: dom.querySelector('[data-hv3id="gold"]'), goldCoin: $('hv3GoldCoin'), goldNum: $('a1Gold'),
    menu: $('a1MiniWrap'), menuBtns: Array.prototype.slice.call(dom.querySelectorAll('.hv3-mbtn')),
    quest: $('a1QuestToggle'), qCnt: $('a1QCnt'), qCur: $('a1QCur'), qSub: $('a1QSub'),
    autoHunt: $('hv3AutoHunt'),
    slotRow: $('hv3SlotRow'), slots: [], groups: {}, seps: [],
    ring: $('hv3ClusterRing'),
    atk: $('tAtk'), dodge: $('tDodge'), potHp: $('pBtnHp'), potMp: $('pBtnMp'), act: $('tAct'), actLabel: $('hv3ActLabel'),
    exp: $('a1ExpBar'), expFill: dom.querySelector('#barExp > i'), txtExp: $('txtExp'),
    stick: $('a1Stick'), knob: $('a1StickKnob'), toast: $('hv3Toast'),
    buff: $('hv3Buff'), buffFg: $('hv3BuffFg'), buffPop: $('hv3BuffPop'), buffTime: $('hv3BuffTime'), buffName: $('hv3BuffName')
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
  var combatMode = true;              /* #70 전투 구역 = true · 안전 구역 = false (전투 버튼 자동 숨김) */
  var mapOpen = false;
  var mapCurrent = { key: MAP_FALLBACK, label: MAP_PIN[MAP_FALLBACK].label };
  var skillsOpen = false;
  var skillInfo = null;              /* { className, classId, skills: [{ slot, name, desc, icon, locked }] } — combat 이 setSkillInfo 로 넘긴다 */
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
      /* #72 원형 앤틱 골드 초상화 메달 — 기존 팔각 53u 보다 +17% 큰 62u(얼굴이 프레임에 꽉 차게 확대 크롭) */
      m.lvD = Math.round(62 * u);
      m.lvFont = Math.round(22 * u);
      m.lvBadgeH = Math.max(13, Math.round(m.lvD * 0.25));
      m.lvBadgeFont = Math.max(10, Math.round(m.lvD * 0.185));
      m.lvBadgeOver = Math.round(m.lvBadgeH * 0.42);   /* 메달 하단에 걸치는 Lv.1 배지 돌출 */
      m.stLeft = Math.round(s.left + 24 * u);
      m.stTop = Math.round(s.top + 18 * u);
      m.barW = Math.round(178 * u);
      m.hpH = Math.max(12, Math.round(15 * u));
      m.mpH = Math.max(11, Math.round(14 * u));
      m.barGap = Math.max(3, Math.round(4 * u));
      m.mmSize = Math.round(144 * u);
      m.mmLeft = m.stLeft;
      m.mmTop = m.stTop + m.lvD + m.lvBadgeOver + Math.round(10 * u);      m.goldTop = Math.round(s.top + 23 * u);
      m.goldH = Math.round(29 * u);
      m.goldFont = Math.round(20 * u);
      m.goldIcon = Math.round(22 * u);
      m.goldPad = Math.round(26 * u);
      m.goldGap = Math.round(6 * u);
      m.menuTop = Math.round(s.top + 18 * u);
      m.menuBtn = 44;
      m.menuSvg = Math.round(m.menuBtn * 0.60);   /* #63 다크 에스프레소 메달리온 안 앤틱 골드 글리프 */
      m.menuGap = Math.max(4, Math.round(59 * u - m.menuBtn));
      m.menuRight = Math.max(6, Math.round(s.right + 45 * u - m.menuBtn / 2));
      /* 퀘스트 스트립(2줄 — 문구 + '진행 중' 서브 라벨): 확정 시안 비율 — 높이 ≈ 메달리온 지름×1.6 · 문구 18u · 서브 12u · 왼쪽 페이드 여백 포함 */
      m.questTop = Math.round(s.top + 92 * u);
      m.questH = Math.round(64 * u);
      m.questFont = Math.round(18 * u);
      m.questSubFont = Math.max(9, Math.round(12 * u));
      m.questPadL = Math.round(38 * u);
      m.questPadR = Math.round(24 * u);
      m.questGap = Math.round(8 * u);
      m.questMinW = Math.round(250 * u);
      m.questOrnW = Math.round(11 * u);
      m.questOrnH = Math.round(17 * u);
      m.slotSize = Math.round(41 * u);
      m.slotGap = Math.round(10 * u);
      m.slotsBottom = Math.round(26 * u);
      m.expH = 4;
      m.atk = Math.round(100 * u);
      m.skill = Math.max(44, Math.round(44 * u));
      /* 공격 스킬 호 4개(82°~208° · 42° 등간격) — orbitR = 메인 공격 반지름 + 스킬 반지름 + 14px
       *  → 메인 공격 외곽 ↔ 스킬 외곽 간격 14~15px 쫀쫀한 호 (2026-12-28 박지훈 님 확정) */
      m.orbitR = Math.ceil(m.atk / 2 + m.skill / 2 + ORBIT_GAP_PX * u);
      m.atkMarginR = Math.round(20 * u);
      m.atkMarginB = Math.round(46 * u);   /* 퀵슬롯 줄 중심선과 시선 균형(하단 베젤에서 46u 올림) */
      m.clusterInset = m.orbitR + m.skill / 2 + Math.round(10 * u);
      m.pot = Math.round(m.slotSize * 1.06);   /* 물약 1·2 — 퀵슬롯 높이와 균형(≈106%) · 하단 기준선 정렬 */
      m.autoSize = Math.round(m.skill * 0.84);  /* #69 AUTO 메달리온 — 회피/스킬(44u)보다 16% 아담 */
      m.autoGap = Math.round(12 * u);          /* 슬롯 줄 ↔ AUTO 간격 */
      m.dodge = m.skill;                       /* 회피 버튼 — 스킬 버튼과 같은 지름(호에서 분리된 단독 버튼) */
      m.dodgeGap = Math.round(10 * u);         /* AUTO ↔ 회피 간격 */
      m.potGap = Math.round(12 * u);
      m.potInner = Math.round(10 * u);
      m.slotSep = Math.round(12 * u);
      m.slotLabelFont = Math.max(9, Math.round(10 * u));
      m.joyBase = Math.round(Math.max(96, Math.min(136, short * 0.17)));
      m.buffSize = Math.round(34 * u);
      m.buffGap = Math.round(14 * u);
    } else {
      var k = Math.max(0.88, Math.min(1.18, short / 390));
      m.u = k;
      /* #72 원형 앤틱 골드 초상화 메달 — 기존 40k 보다 +17.5% 큰 47k */
      m.lvD = Math.round(47 * k);
      m.lvFont = Math.round(17 * k);
      m.lvBadgeH = Math.max(12, Math.round(m.lvD * 0.25));
      m.lvBadgeFont = Math.max(9, Math.round(m.lvD * 0.185));
      m.lvBadgeOver = Math.round(m.lvBadgeH * 0.42);
      m.stLeft = Math.round(s.left + 8 * k);
      m.stTop = Math.round(s.top + 8 * k);
      m.barW = Math.round(Math.max(110, Math.min(150, 132 * k)));
      m.hpH = Math.round(Math.max(13, 14 * k));
      m.mpH = Math.round(Math.max(13, 14 * k));
      m.barGap = Math.max(2, Math.round(3 * k));
      m.mmSize = Math.round(98 * k);   /* 88 → 98 — 얇은 둥근 네모 경계선·실루엣이 읽히게 소폭 상향 */
      m.mmLeft = m.stLeft;
      m.mmTop = m.stTop + m.lvD + m.lvBadgeOver + Math.round(8 * k);
      m.goldTop = Math.round(s.top + 4 * k);
      m.goldH = Math.round(25 * k);
      m.goldFont = Math.round(16 * k);
      m.goldIcon = Math.round(17 * k);
      m.goldPad = Math.round(18 * k);
      m.goldGap = Math.round(5 * k);
      m.menuTop = Math.round(s.top + 3 * k);
      m.menuBtn = Math.max(40, Math.round(42 * k));
      m.menuSvg = Math.round(m.menuBtn * 0.60);   /* #63 다크 에스프레소 메달리온 안 앤틱 골드 글리프 */
      m.menuGap = Math.round(4 * k);
      m.menuRight = Math.round(s.right + 6 * k);
      m.questTop = Math.round(s.top + 50 * k);
      m.questH = Math.round(38 * k);
      m.questFont = Math.round(14 * k);
      m.questSubFont = Math.max(9, Math.round(10 * k));
      m.questPadL = Math.round(15 * k);
      m.questPadR = Math.round(12 * k);
      m.questGap = Math.round(5 * k);
      m.questMinW = 0;
      m.questOrnW = Math.round(9 * k);
      m.questOrnH = Math.round(13 * k);
      m.slotSize = Math.round(34 * k);
      m.slotGap = Math.round(6 * k);
      m.slotsBottom = Math.round(8 * k);
      m.expH = 3;
      m.atk = Math.round(68 * k);
      m.skill = Math.max(42, Math.round(42 * k));   /* 44→42 — 4개 호(42° 등간격)에서 이웃 스킬 간격 7.5px 확보 */
      /* 엄지 호 — 공격 스킬 호 4개(82°~208° · 42° 등간격) · orbitR = 34 + 21 + 14 = 69px
       *  · 메인 공격 외곽 ↔ 스킬 외곽 간격 14px 로 확 당김 · 터치 영역 ≥ 42px
       *  · 회피는 호에서 분리해 하단 우측 슬롯 줄 오른쪽(AUTO 왼쪽)에 단독 배치 */
      m.orbitR = Math.ceil(m.atk / 2 + m.skill / 2 + ORBIT_GAP_PX * k);
      m.atkMarginR = Math.round(12 * k);
      m.atkMarginB = Math.round(52 * k);
      m.clusterInset = m.orbitR + m.skill / 2 + Math.round(6 * k);
      m.pot = Math.round(m.slotSize * 1.06);   /* 물약 1·2 — 44→36px(82%) · 요리/비약/탐험 칸과 한 줄 균형 · 하단 기준선 정렬 */
      m.autoSize = Math.round(m.skill * 0.84);  /* #69 AUTO 메달리온 — 회피/스킬(42k)보다 16% 아담(35px) */
      m.autoGap = Math.round(12 * k);          /* 슬롯 줄 ↔ AUTO 간격 */
      m.dodge = m.skill;                       /* 회피 버튼 — 스킬 버튼과 같은 지름 42px */
      m.dodgeGap = Math.round(10 * k);         /* AUTO ↔ 회피 간격 */
      m.potGap = Math.round(12 * k);
      m.potInner = Math.round(10 * k);
      m.slotSep = Math.round(8 * k);
      m.slotLabelFont = Math.max(8, Math.round(8 * k));
      m.joyBase = Math.round(92 * k);
      m.buffSize = Math.round(Math.max(30, 30 * k));
      m.buffGap = Math.round(10 * k);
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

  /* #70 상호작용 버튼 배치 — 전투 구역: 부채꼴 바깥 128° · 안전 구역: 우하단 메달 자리(공격 버튼 자리)에 상황별 메달 1개 */
  function placeInteract() {
    var m = metrics; var actNode = els.act || $('tAct'); if (!m || !actNode) return;
    if (!combatMode) {
      placeBtn(actNode, m.atkCx, m.atkCy, m.atk);
      actNode.removeAttribute('data-deg'); actNode.removeAttribute('data-orbit-r');
      actNode.setAttribute('data-placement', 'safe-context');
      actNode.style.setProperty('--actLabel', Math.round(m.atk * 0.165) + 'px');
      var acd0 = actNode.querySelector('.hv3-cbtn__cd');
      if (acd0) acd0.style.fontSize = Math.round(m.atk * 0.24) + 'px';
    } else {
      var actR = m.orbitR + m.skill + Math.round(10 * m.u);
      var actA = TACT_DEG * Math.PI / 180;
      var actCx = m.atkCx + Math.cos(actA) * actR;
      var actCy = m.atkCy - Math.sin(actA) * actR;
      placeBtn(actNode, actCx, actCy, m.skill);
      actNode.setAttribute('data-deg', String(TACT_DEG));
      actNode.setAttribute('data-orbit-r', String(Math.round(actR * 100) / 100));
      actNode.removeAttribute('data-placement');
      var acd = actNode.querySelector('.hv3-cbtn__cd');
      if (acd) acd.style.fontSize = Math.round(m.skill * 0.26) + 'px';
    }
  }

  function layout() {
    if (!dom.isConnected) return metrics;
    var vw = window.innerWidth, vh = window.innerHeight;
    var s = readSafe();
    var m = computeMetrics(vw, vh, s);
    /* 기본 공격 기준점 — 하단·우측 베젤(safe-area)에서 여유 있게 안쪽으로 올린다 */
    m.atkCx = Math.round(vw - s.right - m.atkMarginR - m.atk / 2);
    m.atkCy = Math.round(vh - s.bottom - m.atkMarginB - m.atk / 2);
    metrics = m;

    /* ① 좌상단 — 원형 앤틱 골드 초상화 메달 + 하단 작은 Lv.1 배지 + 슬림 루비/사파이어 HP/MP 바 (#72) */
    els.status.style.left = m.stLeft + 'px';
    els.status.style.top = m.stTop + 'px';
    els.lv.style.width = m.lvD + 'px';
    els.lv.style.height = m.lvD + 'px';
    els.lv.style.fontSize = m.lvFont + 'px';
    els.lv.style.setProperty('--lvb', m.lvBadgeOver + 'px');
    els.lv.style.setProperty('--lvbh', m.lvBadgeH + 'px');
    els.lv.style.setProperty('--lvbf', m.lvBadgeFont + 'px');
    els.bars.style.width = m.barW + 'px';
    els.bars.style.gap = m.barGap + 'px';
    els.bars.style.marginLeft = (-Math.round(m.lvD * 0.10)) + 'px';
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

    /* ① 오른쪽 — #54 《등불의 가호》 원형 링 (HP/MP 바 끝에서 ~14px · 팝오버는 링 아래)
     *  2026-12-28 — 🐾 강아지 배지(48px · 바 끝 +14px)가 보이면 가호 링은 그 오른쪽으로 비켜 앉는다(겹침 0). */
    if (els.buff) {
      var bsz = m.buffSize;
      var dkBadgeOn = false;
      try { var dkEl = document.getElementById('dkBadge'); dkBadgeOn = !!(dkEl && !dkEl.classList.contains('dk-hidden')); } catch (eDk) {}
      var bl = Math.round(m.stLeft + m.lvD - 3 + m.barW + m.buffGap + (dkBadgeOn ? 48 + 10 : 0));
      var bt = Math.round(m.stTop + (m.lvD - bsz) / 2);
      m.buffLeft = bl; m.buffTop = bt; m.buffSize = bsz;
      els.buff.style.left = bl + 'px'; els.buff.style.top = bt + 'px';
      els.buff.style.width = bsz + 'px'; els.buff.style.height = bsz + 'px';
      if (els.buffPop) {
        var pw = 208;
        var pl = Math.min(Math.max(6, bl), Math.max(6, vw - pw - 6));
        els.buffPop.style.left = pl + 'px';
        els.buffPop.style.top = (bt + bsz + 8) + 'px';
        els.buffPop.style.width = pw + 'px';
      }
    }
    /* ① 아래 — 반투명 둥근 네모 미니맵 (HiDPI: devicePixelRatio 최소 2배 · 1.5배 슈퍼샘플 → 흐릿함/계단 제거) */
    els.minimap.style.left = m.mmLeft + 'px';
    els.minimap.style.top = m.mmTop + 'px';
    els.minimap.style.width = m.mmSize + 'px';
    els.minimap.style.height = m.mmSize + 'px';
    var hidpi = Math.max(2, Math.min(4, window.devicePixelRatio || 1));
    var back = Math.max(256, Math.round(m.mmSize * hidpi * 1.5));
    if (els.minimapCv.width !== back) { els.minimapCv.width = back; els.minimapCv.height = back; }

    /* ④-2 #26 자동사냥 AUTO · #52 회피 — 하단 슬롯 줄 오른쪽으로 이동(슬롯 줄 계산 뒤에 배치) */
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
    /* ③ 아래 — 퀘스트 스트립(반투명 다크 글래스 + 골드 세공) */
    els.quest.style.top = m.questTop + 'px';
    els.quest.style.right = m.safe.right + 'px';
    els.quest.style.height = m.questH + 'px';
    els.quest.style.fontSize = m.questFont + 'px';
    els.quest.style.padding = '0 ' + m.questPadR + 'px 0 ' + m.questPadL + 'px';
    els.quest.style.minWidth = m.questMinW + 'px';
    els.quest.style.setProperty('--qgap', m.questGap + 'px');
    els.quest.style.setProperty('--qsub', m.questSubFont + 'px');
    els.quest.style.setProperty('--qornw', m.questOrnW + 'px');
    els.quest.style.setProperty('--qornh', m.questOrnH + 'px');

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
    m.slotRowRight = m.slotRowLeft + Math.round(m.slotRowW);

    /* ④-3 하단 슬롯 줄 바로 오른쪽 — AUTO(자동사냥) → 회피(tDodge) 순서로 하단 기준선 정렬 (#52 · #26)
     *  · 회피는 공격 스킬 호에서 완전히 분리된 단독 버튼 · AUTO 는 그 왼쪽 여백(퀵슬롯과 겹침 0) */
    var rowBottom = vh - s.bottom - m.slotsBottom;
    var autoCy = rowBottom - m.autoSize / 2;
    var autoCx = m.slotRowRight + m.autoGap + m.autoSize / 2;
    if (els.autoHunt) {
      placeBtn(els.autoHunt, autoCx, autoCy, m.autoSize);
      els.autoHunt.style.fontSize = Math.round(Math.max(8, m.autoSize * 0.235)) + 'px';
      m.autoCx = autoCx; m.autoCy = autoCy; m.autoR = m.autoSize / 2;
    }
    var dodgeCy = rowBottom - m.dodge / 2;
    var dodgeCx = autoCx + m.autoSize / 2 + m.dodgeGap + m.dodge / 2;
    if (els.dodge) {
      placeBtn(els.dodge, dodgeCx, dodgeCy, m.dodge);
      els.dodge.setAttribute('data-placement', 'standalone-bottom');
      els.dodge.removeAttribute('data-deg'); els.dodge.removeAttribute('data-orbit-r');
      var dcdEl = els.dodge.querySelector('.hv3-cbtn__cd');
      if (dcdEl) dcdEl.style.fontSize = Math.round(m.dodge * 0.26) + 'px';
    }
    m.dodgeCx = dodgeCx; m.dodgeCy = dodgeCy; m.dodgeR = m.dodge / 2;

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
      var pthr = pnode.querySelector('.hv3-cbtn__thr');
      if (pthr) {
        pthr.style.fontSize = Math.round(Math.max(7, m.pot * 0.22)) + 'px';
        pthr.style.height = Math.round(Math.max(11, m.pot * 0.32)) + 'px';
        pthr.style.top = (-Math.round(Math.max(12, m.pot * 0.32 + 2))) + 'px';
      }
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

    /* ④ 우하단 — 파란 발광 공격 + 공격 스킬 4개 극좌표 호(82°~208° · 42° 등간격 · 모두 같은 R · orbitR = atk/2 + skill/2 + 14px)
     *    단일 중심 (m.atkCx, m.atkCy) · 같은 반경 m.orbitR · 화면 y 는 아래로 증가 → cy = atkCy − sin(θ)·R
     *    · 회피(tDodge)는 이 호에 없음 — 하단 슬롯 줄 오른쪽 단독 배치(#52) */
    placeBtn(els.atk, m.atkCx, m.atkCy, m.atk);
    var arcR = m.orbitR;
    var actR = arcR + m.skill + Math.round(10 * m.u);   /* tAct — 부채꼴 바깥 여백(124°·166° 사이 128°) */
    for (var oi = 0; oi < FAN.length; oi++) {
      var o = FAN[oi];
      var node = $(o.id);
      if (!node) continue;
      var a = o.deg * Math.PI / 180;
      var cx = m.atkCx + Math.cos(a) * arcR;
      var cy = m.atkCy - Math.sin(a) * arcR;
      placeBtn(node, cx, cy, m.skill);
      node.setAttribute('data-deg', String(o.deg));
      node.setAttribute('data-orbit-r', String(Math.round(arcR * 100) / 100));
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
    /* 동적 상호작용(tAct) — 전투 구역: 부채꼴 바깥 128° 호 버튼 · 안전 구역: 우하단 메달 자리(공격 버튼 중심)에 단독 메달(placeInteract) */
    placeInteract();
    /* 장식 호 — 수학 82°~208° 구간만 은은한 원호 + 스킬 눈금 4개(42° 등간격) — 회피는 호 밖 단독 버튼 */
    var pad = Math.round(10 * m.u);
    var rs = Math.ceil((arcR + m.skill / 2 + pad) * 2);
    els.ring.style.left = Math.round(m.atkCx - rs / 2) + 'px';
    els.ring.style.top = Math.round(m.atkCy - rs / 2) + 'px';
    els.ring.style.width = rs + 'px';
    els.ring.style.height = rs + 'px';
    els.ring.setAttribute('viewBox', '0 0 ' + rs + ' ' + rs);
    var rc = rs / 2;
    function ringPt(degMath, rad) {
      var ra = degMath * Math.PI / 180;
      return [rc + Math.cos(ra) * rad, rc - Math.sin(ra) * rad];
    }
    var rp0 = ringPt(ARC_END_DEG, arcR), rp1 = ringPt(ARC_START_DEG, arcR);
    var sw = Math.max(1, Math.round(1.4 * m.u));
    var ringHtml = '<path d="M' + rp0[0].toFixed(1) + ' ' + rp0[1].toFixed(1) + ' A' + arcR + ' ' + arcR + ' 0 0 1 ' + rp1[0].toFixed(1) + ' ' + rp1[1].toFixed(1) + '" fill="none" stroke="rgba(210,204,188,.30)" stroke-width="' + sw + '" stroke-linecap="round"/>';
    for (var ti = 0; ti < FAN.length; ti++) {
      var tdeg = ARC_START_DEG + ARC_STEP_DEG * ti;
      var tt0 = ringPt(tdeg, arcR - m.skill / 2 - 4), tt1 = ringPt(tdeg, arcR - m.skill / 2 - 1);
      ringHtml += '<line x1="' + tt0[0].toFixed(1) + '" y1="' + tt0[1].toFixed(1) + '" x2="' + tt1[0].toFixed(1) + '" y2="' + tt1[1].toFixed(1) + '" stroke="rgba(242,220,166,.55)" stroke-width="' + sw + '" stroke-linecap="round"/>';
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

  /* ── 미니맵 ──
   *  1) paintMinimapBackdrop — X·+ 보조선 없는 정적 지형(HiDPI 실측 픽셀 기준)
   *  2) minimapPainter — 본편 실시간 점/화살표/퀘스트 마커를 지형 위에 또렷하게
   *  mmMode: 'outdoor' 마을 · 'indoor'/'chief' 실내 · 그 외 존(사냥터·던전·여관·우물) — setMinimapMode 로 동기화 */
  var mmMode = '';
  function drawMinimap() {
    var cv = els.minimapCv;
    if (!cv) return;
    var ctx = cv.getContext('2d');
    if (!ctx) return;
    try {
      var S = cv.width;
      paintMinimapBackdrop(ctx, S, mmMode || 'outdoor');
      if (typeof minimapPainter === 'function') minimapPainter(ctx, S, state, metrics);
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
    var done = !!state.quest.done;
    els.qCnt.textContent = String(state.quest.index) + '/' + String(state.quest.total);
    els.qCur.textContent = String(state.quest.title || '');
    if (els.qSub) els.qSub.textContent = done ? '완료' : '진행 중';
    if (els.quest) {
      els.quest.classList.toggle('is-done', done);
      els.quest.setAttribute('data-quest-state', done ? 'done' : 'progress');
      els.quest.setAttribute('aria-label', '퀘스트 추적기 — ' + (done ? '완료' : '진행 중') + ' ' + (state.quest.title || ''));
    }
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
    var lab = els.actLabel || $('hv3ActLabel');
    if (lab) lab.textContent = state.interactLabel || '';
    if (state.interact && state.interactLabel) act.setAttribute('aria-label', state.interactLabel);
    else act.setAttribute('aria-label', '행동');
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
  /* #73 — 부채꼴 3칸은 장착 스킬(loadout)에 따라 실행 스킬이 바뀐다. onFanSlot 이 있으면 그것을 우선 호출, 없으면 기존 onHeavy/onSkill(하네스 호환) */
  bindClick('tHeavy', function () { if (typeof cb.onFanSlot === 'function') cb.onFanSlot('s166'); else if (cb.onHeavy) cb.onHeavy(); });
  bindClick('tDodge', function () { if (cb.onDodge) cb.onDodge(); });
  bindClick('tAct', function () { if (cb.onInteract) cb.onInteract(); });
  bindClick('hv3-tSkill1', function () { if (typeof cb.onFanSlot === 'function') cb.onFanSlot('s208'); else if (cb.onSkill) cb.onSkill(1); });
  bindClick('hv3-tSkill2', function () { if (typeof cb.onFanSlot === 'function') cb.onFanSlot('s124'); else if (cb.onSkill) cb.onSkill(2); });
  bindClick('hv3-tSkill3', function () { if (cb.onSkill) cb.onSkill(3); });
  bindClick('pBtnHp', function () { if (cb.onPotion) cb.onPotion('hp'); });
  bindClick('pBtnMp', function () { if (cb.onPotion) cb.onPotion('mp'); });
  bindClick('hv3Buff', function () {
    if (!state.buff.active) return;
    state.buffPopOpen = !state.buffPopOpen;
    if (els.buffPop) { els.buffPop.classList.toggle('is-on', state.buffPopOpen); els.buffPop.classList.toggle('is-hidden', !state.buffPopOpen); }
    els.buff.setAttribute('aria-pressed', state.buffPopOpen ? 'true' : 'false');
  });
  bindClick('a1BagBtn', function () { if (cb.onBag) cb.onBag(); });
  bindClick('a1MenuRank', function () { if (cb.onRank) cb.onRank(); });
  /* 2026-12-28 박지훈 님 확정 ("책은 스킬이지" · "스킬 종류 많으니") — 3번째 책 메달리온 = 스킬 패널. 퀘스트는 우측 퀘스트 배너(a1QuestToggle)에서만. */
  bindClick('a1MenuQuests', function () { if (skillsOpen) closeSkills(); else openSkills(); if (cb.onSkills) cb.onSkills(); });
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

  /* ── #71 미니맵 터치 → 전체 지도 모달 · #70 안전 구역 전투 버튼 숨김 ── */
  function syncMapPin() {
    var p = MAP_PIN[mapCurrent.key] || MAP_PIN[MAP_FALLBACK];
    if (els.mapPin) { els.mapPin.style.left = p.x + '%'; els.mapPin.style.top = p.y + '%'; }
    if (els.mapLoc) els.mapLoc.textContent = mapCurrent.label || p.label;
  }
  function openMap() {
    if (!els.mapModal) return api;
    if (skillsOpen) closeSkills();
    mapOpen = true;
    syncMapPin();
    els.mapModal.classList.add('is-open');
    els.mapModal.setAttribute('aria-hidden', 'false');
    if (els.minimap) els.minimap.setAttribute('aria-expanded', 'true');
    return api;
  }
  function closeMap() {
    if (!els.mapModal) return api;
    mapOpen = false;
    els.mapModal.classList.remove('is-open');
    els.mapModal.setAttribute('aria-hidden', 'true');
    if (els.minimap) els.minimap.setAttribute('aria-expanded', 'false');
    return api;
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * #73 (2026-12-28) 스킬 선택창 — 좌측 직업 스킬 격자 + 우측 상세 + 하단 부채꼴 슬롯 4칸
   *  · 시안: downloads/skill-window-mockup.png — 다크 에스프레소 + 앤틱 골드 · 100% 한글 · 필살기
   *  · 데이터 정본: window.A1.skillWindowData() (act1_combat.js) · 없으면 setSkillInfo() 레거시 정보로 폴백(하네스/QA)
   *  · 장착: 드래그 앤 드롭(마우스 바로 · 터치 190ms 길게 누른 뒤) + 선택 후 [슬롯 장착] 버튼 둘 다
   *  · 9시(s208) · 10시(s166) · 11시(s124) 3칸 교체 가능 — 12시 등불 필살기(ult) · 중앙 공격키(attack) 고정
   * ══════════════════════════════════════════════════════════════════════════ */
  var SW_FAN = ['s208', 's166', 's124'];
  var SW_CLOCK = { s208: '9시', s166: '10시', s124: '11시' };
  var swSel = null;
  var swTab = 'class';
  var swTarget = 's208';
  var swLocalLoadout = { s208: 'skill1', s166: 'heavy', s124: 'skill2' };
  var swFlash = '';
  var swFlashTimer = 0;
  var swLastEquip = null;

  function swEsc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function swFlashMsg(txt) {
    swFlash = String(txt || '');
    clearTimeout(swFlashTimer);
    swFlashTimer = setTimeout(function () { swFlash = ''; if (els.swHint) els.swHint.textContent = '터치하거나 드래그하여 슬롯에 장착하십시오'; }, 2200);
    if (els.swHint) els.swHint.textContent = swFlash;
  }
  function defaultSkillInfo() {
    function aria(id) { var e = $(id); return e ? (e.getAttribute('aria-label') || '') : ''; }
    function img(id) { var e = $(id); var i = e ? e.querySelector('img.hv3-cbtn__img') : null; return i ? i.getAttribute('src') : ''; }
    return {
      className: '모험자',
      classId: '',
      skills: [
        { slot: '기본 공격', name: '기본 공격', desc: '무기로 베어내는 기본 공격', icon: img('tAtk'), locked: false },
        { slot: '10시 강공격', name: '강공격', desc: '한 박자 묵직한 강공격', icon: img('tHeavy'), locked: false },
        { slot: '9시 주력', name: aria('hv3-tSkill1') || '주력 스킬', desc: '기본 기술서로 익히는 주력 스킬', icon: img('hv3-tSkill1'), locked: false },
        { slot: '11시 주력 2', name: aria('hv3-tSkill2') || '주력 스킬 2', desc: '두 번째 주력 스킬', icon: img('hv3-tSkill2'), locked: false },
        { slot: '12시 필살기', name: '등불 각성기', desc: '등불 불씨 100%에서 발동하는 필살기', icon: img('hv3-tSkill3'), locked: false },
        { slot: '회피', name: '회피 구르기', desc: '빠르게 굴러 공격을 흘린다', icon: img('tDodge'), locked: false }
      ]
    };
  }
  /* 레거시 setSkillInfo(하네스·구캐시) → 새 선택창 형태로 변환 */
  function swFallbackInfo() {
    var leg = skillInfo || defaultSkillInfo();
    function legId(sk) {
      var s = String(sk.slot || '') + ' ' + String(sk.name || '');
      if (s.indexOf('기본 공격') >= 0) return 'basic';
      if (s.indexOf('강공격') >= 0 || s.indexOf('10시') >= 0) return 'heavy';
      if (s.indexOf('9시') >= 0) return 'skill1';
      if (s.indexOf('11시') >= 0) return 'skill2';
      if (s.indexOf('12시') >= 0) return 'ult';
      if (s.indexOf('회피') >= 0) return 'dodge';
      return 'x' + Math.abs(String(sk.name || '').length);
    }
    var list = (leg.skills || []).map(function (sk) {
      var id = legId(sk);
      var fixed = (id === 'ult' || id === 'dodge');
      return { id: id, name: sk.name || '', desc: sk.desc || '', icon: sk.icon || '', mp: null, cd: null, bullets: [], locked: !!sk.locked, lockReason: sk.locked ? '아직 배우지 않았다' : null,
        assignable: !fixed && id !== 'basic' ? true : (id === 'basic' || id === 'heavy' ? true : false), fixed: fixed, kind: id === 'ult' ? 'ult' : 'active', typeKo: id === 'ult' ? '필살기' : '액티브', tierKo: fixed ? '고정' : '1단계', rarity: 'common', rarityKo: '일반', source: '기본', branch: '기본' };
    });
    var byId = {}; list.forEach(function (s) { byId[s.id] = s; });
    var lockedNow = swLocalLoadout;
    var slots = SW_FAN.map(function (pos) {
      var sid = lockedNow[pos]; var sk = byId[sid] || null;
      return { pos: pos, clock: SW_CLOCK[pos], label: SW_CLOCK[pos] + ' 슬롯', skillId: sid, skill: sk, locked: !!(sk && sk.locked), dropable: true };
    });
    return {
      classId: leg.classId || '', className: leg.className || '모험자', epithet: '',
      tabs: [{ key: 'class', label: leg.className || '직업' }],
      classSkills: list.filter(function (s) { return s.id !== 'ult' && s.id !== 'dodge'; }).concat(list.filter(function (s) { return s.id === 'ult' || s.id === 'dodge'; })),
      auras: [], slots: slots,
      ult: { pos: 'ult', clock: '12시', label: '필살기', skill: byId.ult || null },
      attackKey: { pos: 'attack', clock: '중앙', label: '공격키', skill: byId.basic || null },
      hint: '터치하거나 드래그하여 슬롯에 장착하십시오',
      note: '스킬 65종 · 스킬책 — 12시 등불 필살기는 고정입니다.',
      loadout: { s208: lockedNow.s208, s166: lockedNow.s166, s124: lockedNow.s124 }
    };
  }
  function getSwInfo() {
    try {
      if (typeof window !== 'undefined' && window.A1 && typeof window.A1.skillWindowData === 'function') {
        var d = window.A1.skillWindowData();
        if (d && d.classSkills) return d;
      }
    } catch (e) { /* 폴백 */ }
    return swFallbackInfo();
  }
  function swFind(info, id) {
    if (!info || !id) return null;
    var pools = [info.classSkills || [], info.auras || [], info.branchCatalog || []];
    for (var p = 0; p < pools.length; p++) for (var i = 0; i < pools[p].length; i++) if (pools[p][i].id === id) return pools[p][i];
    if (info.ult && info.ult.skill && info.ult.skill.id === id) return info.ult.skill;
    if (info.attackKey && info.attackKey.skill && info.attackKey.skill.id === id) return info.attackKey.skill;
    return null;
  }
  function swEquip(skillId, pos) {
    var A = (typeof window !== 'undefined') ? window.A1 : null;
    if (A && typeof A.equipSkillToSlot === 'function') {
      var r = null;
      try { r = A.equipSkillToSlot(skillId, pos); } catch (e) { r = null; }
      if (r && r.ok) { swLastEquip = { ok: true, skillId: skillId, pos: pos, swapped: !!r.swapped, same: !!r.same, at: Date.now() }; return r; }
      swLastEquip = { ok: false, skillId: skillId, pos: pos, reason: r ? r.reason : '장착 실패', at: Date.now() };
      return r || { ok: false, reason: '장착 실패' };
    }
    /* 하네스/구캐시 폴백 — 로컬 loadout 만 바꾼다 */
    var info = getSwInfo(); var sk = swFind(info, skillId);
    if (!info || SW_FAN.indexOf(pos) < 0) return { ok: false, reason: '고정 자리다 — 장착할 수 없다' };
    if (!sk) return { ok: false, reason: '아직 배우지 않은 스킬이다' };
    if (sk.locked) return { ok: false, reason: sk.lockReason || '아직 배우지 않은 스킬이다' };
    var cur = swLocalLoadout[pos];
    if (cur === skillId) return { ok: true, same: true, swapped: false, pos: pos };
    for (var i = 0; i < SW_FAN.length; i++) if (swLocalLoadout[SW_FAN[i]] === skillId) swLocalLoadout[SW_FAN[i]] = cur;
    swLocalLoadout[pos] = skillId;
    swLastEquip = { ok: true, skillId: skillId, pos: pos, swapped: false, same: false, at: Date.now() };
    return { ok: true, same: false, swapped: true, pos: pos };
  }

  function renderSwTabs(info) {
    if (!els.swTabs) return;
    els.swTabs.innerHTML = (info.tabs || []).map(function (t) {
      return '<button type="button" role="tab" class="hv3-sw__tab' + (swTab === t.key ? ' on' : '') + '" data-sw-tab="' + swEsc(t.key) + '" aria-selected="' + (swTab === t.key ? 'true' : 'false') + '">' + swEsc(t.label) + '</button>';
    }).join('');
  }
  function renderSwGrid(info) {
    if (!els.skillList) return;
    var cards = (swTab === 'aura') ? (info.auras || []) : ((swTab === 'branches' && info.branchCatalog) ? info.branchCatalog : (info.classSkills || []));
    if (!cards.length) {
      els.skillList.innerHTML = '<div class="hv3-sw__empty">이 갈래에는 아직 펼쳐진 스킬이 없다.</div>';
      return;
    }
    els.skillList.innerHTML = cards.map(function (sk) {
      var ic = sk.icon ? '<img class="hv3-skillpanel__ico" src="' + swEsc(sk.icon) + '" alt="" aria-hidden="true" draggable="false">' : '';
      var eqPos = null;
      if (sk.assignable && SW_FAN.indexOf(swLocalSlotOf(info, sk.id)) >= 0) eqPos = swLocalSlotOf(info, sk.id);
      var cls = 'hv3-skillpanel__row hv3-sw__card r-' + (sk.rarity || 'common') + (swSel === sk.id ? ' sel' : '') + (sk.locked ? ' is-locked' : '') + (eqPos ? ' is-eq' : '');
      return '<button type="button" class="' + cls + '" data-sw-skill="' + swEsc(sk.id) + '" role="option" aria-selected="' + (swSel === sk.id ? 'true' : 'false') + '" aria-label="' + swEsc(sk.name + (sk.locked ? ' — 미습득' : '')) + '" title="' + swEsc(sk.name) + '">' +
        '<span class="hv3-sw__cardpic">' + ic + (sk.locked ? '<i class="hv3-sw__padlock" aria-hidden="true"></i>' : '') + '</span>' +
        '<b>' + swEsc(sk.name) + '</b>' +
        (sk.branchTag ? '<span class="hv3-sw__branchtag">' + swEsc(sk.branchTag) + '</span>' : '') +
        '<em class="hv3-sw__cardtag">' + swEsc(sk.locked ? (sk.lockTag || '미습득') : (eqPos ? SW_CLOCK[eqPos] : (sk.assignable ? '장착 가능' : (sk.cardTag || sk.typeKo || '고정')))) + '</em>' +
      '</button>';
    }).join('');
  }
  function swLocalSlotOf(info, skillId) {
    var lo = (info && info.loadout) || swLocalLoadout;
    for (var i = 0; i < SW_FAN.length; i++) if (lo[SW_FAN[i]] === skillId) return SW_FAN[i];
    return null;
  }
  function renderSwDetail(info) {
    if (!els.swDetail) return;
    var sk = swFind(info, swSel);
    if (!sk) {
      els.swDetail.innerHTML = '<div class="hv3-sw__dempty"><b>스킬을 골라 주세요</b><span>왼쪽 격자에서 스킬을 누르면 여기에 설명이 펼쳐진다.</span></div>';
      return;
    }
    var ic = sk.icon ? '<img src="' + swEsc(sk.icon) + '" alt="" aria-hidden="true" draggable="false">' : '';
    var chips = '';
    if (sk.mp != null) chips += '<i>마나 소모 ' + swEsc(sk.mp) + '</i>';
    if (sk.cd != null) chips += '<i>쿨타임 ' + swEsc(sk.cd) + '초</i>';
    var bul = (sk.bullets || []).map(function (b) { return '<li>' + swEsc(b) + '</li>'; }).join('');
    var eqPos = swLocalSlotOf(info, sk.id);
    var canEquip = !!sk.assignable && !sk.locked && SW_FAN.indexOf(swTarget) >= 0;
    var btnTxt = '슬롯 장착';
    var sub = '';
    if (sk.locked) {
      sub = '<span class="hv3-sw__dnote">' + swEsc(sk.lockReason || '아직 배우지 않았다') + '</span>';
    } else if (!sk.assignable) {
      sub = '<span class="hv3-sw__dnote">' + swEsc(sk.readonlyNote || (sk.kind === 'ult' ? '12시 등불 필살기 — 고정 자리' : (sk.kind === 'dodge' ? '회피 버튼 — 고정 자리' : '중앙 공격키 — 고정 자리'))) + '</span>';
    } else {
      sub = '<span class="hv3-sw__dtarget">대상 · ' + swEsc(SW_CLOCK[swTarget] || '') + ' 슬롯</span>' + (eqPos ? '<span class="hv3-sw__deq">지금 ' + swEsc(SW_CLOCK[eqPos]) + ' 슬롯 장착 중</span>' : '');
    }
    els.swDetail.innerHTML =
      '<div class="hv3-sw__dhero">' +
        '<span class="hv3-sw__dmedal r-' + (sk.rarity || 'common') + (sk.locked ? ' is-locked' : '') + '">' + ic + '</span>' +
        '<div class="hv3-sw__dhead">' +
          '<b class="hv3-sw__dname">' + swEsc(sk.name) + '</b>' +
          '<span class="hv3-sw__dmeta">' + swEsc((sk.typeKo || '액티브') + ' · ' + (sk.locked ? '미습득' : (sk.tierKo || '1단계'))) + (sk.branch ? ' · ' + swEsc(sk.branch) : '') + '</span>' +
          '<div class="hv3-sw__dchips">' + chips + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="hv3-sw__dbox">' +
        '<p class="hv3-sw__ddesc">' + swEsc(sk.desc || '') + '</p>' +
        (bul ? '<ul class="hv3-sw__dbul">' + bul + '</ul>' : '') +
      '</div>' +
      '<div class="hv3-sw__dact">' +
        '<button type="button" class="hv3-sw__equip' + (canEquip ? '' : ' is-off') + '" id="hv3SwEquip"' + (canEquip ? '' : ' disabled') + ' aria-label="슬롯 장착">' + btnTxt + '</button>' +
        '<div class="hv3-sw__dsub">' + sub + '</div>' +
      '</div>';
  }
  function renderSwBar(info) {
    if (!els.swSlots) return;
    var html = '';
    (info.slots || []).forEach(function (sl) {
      var sk = sl.skill;
      var ic = sk && sk.icon ? '<img src="' + swEsc(sk.icon) + '" alt="" aria-hidden="true" draggable="false">' : '';
      var cls = 'hv3-sw__slot' + (sk ? ' has' : ' empty') + (sl.locked ? ' is-locked' : '') + (swTarget === sl.pos ? ' target' : '') + (swSel === sl.skillId ? ' sel' : '');
      html += '<button type="button" class="' + cls + '" data-sw-slot="' + swEsc(sl.pos) + '"' + (sk ? ' data-skill="' + swEsc(sl.skillId) + '"' : '') + ' aria-label="' + swEsc(sl.clock + ' 슬롯' + (sk ? ' — ' + sk.name + (sl.locked ? ' (미습득)' : '') : ' — 빈 자리')) + '">' +
        '<span class="hv3-sw__pic">' + ic + '</span><i class="hv3-sw__tag">' + swEsc(sl.clock) + '</i></button>';
    });
    if (info.ult && info.ult.skill) {
      var u = info.ult.skill;
      html += '<span class="hv3-sw__sep" aria-hidden="true"></span>';
      html += '<button type="button" class="hv3-sw__slot hv3-sw__slot--ult' + (u.locked ? ' is-locked' : '') + (swSel === u.id ? ' sel' : '') + '" data-sw-slot="ult" data-fixed="1" data-skill="' + swEsc(u.id) + '" aria-label="12시 필살기 — ' + swEsc(u.name) + ' (고정)">' +
        '<span class="hv3-sw__pic">' + (u.icon ? '<img src="' + swEsc(u.icon) + '" alt="" aria-hidden="true" draggable="false">' : '') + '</span><i class="hv3-sw__tag">필살기</i><em class="hv3-sw__fixed">고정</em></button>';
    }
    if (info.attackKey && info.attackKey.skill) {
      var a = info.attackKey.skill;
      html += '<button type="button" class="hv3-sw__slot hv3-sw__slot--atk' + (a.locked ? ' is-locked' : '') + (swSel === a.id ? ' sel' : '') + '" data-sw-slot="attack" data-fixed="1" data-skill="' + swEsc(a.id) + '" aria-label="공격키 — ' + swEsc(a.name) + ' (고정)">' +
        '<span class="hv3-sw__pic">' + (a.icon ? '<img src="' + swEsc(a.icon) + '" alt="" aria-hidden="true" draggable="false">' : '') + '</span><i class="hv3-sw__tag">공격키</i></button>';
    }
    els.swSlots.innerHTML = html;
    if (els.swHint) els.swHint.textContent = swFlash || info.hint || '터치하거나 드래그하여 슬롯에 장착하십시오';
    if (els.swNote) els.swNote.innerHTML = '<b>스킬 65종 · 스킬책</b><span>' + swEsc(info.note || '스킬 65종 · 스킬책으로 배우는 스킬은 차례로 이 창에 펼쳐진다.') + '</span>';
  }
  function renderSkillPanel() {
    if (!els.skillList) return;
    var info = getSwInfo();
    if (els.skillClass) els.skillClass.textContent = info.className || '모험자';
    if (swTab !== 'class' && !((info.tabs || []).some(function (t) { return t.key === swTab; }))) swTab = 'class';
    if (swSel == null || !swFind(info, swSel)) {
      var first = null;
      for (var i = 0; i < (info.classSkills || []).length; i++) { var c0 = info.classSkills[i]; if (!c0.locked) { first = c0; break; } }
      if (!first) first = (info.classSkills || [])[0] || null;
      swSel = first ? first.id : null;
    }
    renderSwTabs(info);
    renderSwGrid(info);
    renderSwDetail(info);
    renderSwBar(info);
    return info;
  }
  function openSkills() {
    if (!els.skillPanel) return api;
    if (mapOpen) closeMap();
    skillsOpen = true;
    swFlash = '';
    var info = getSwInfo();
    /* 열 때마다 9시 슬롯(기본 자리)을 대상으로, 그 슬롯의 스킬을 선택 상태로 시작 */
    var target = 's208';
    var tslot = (info.slots || []).filter(function (s) { return s.pos === target; })[0];
    if (tslot && tslot.skillId && swFind(info, tslot.skillId)) { swSel = tslot.skillId; } else if (!swSel) { swSel = null; }
    swTarget = target; swTab = 'class';
    renderSkillPanel();
    els.skillPanel.classList.add('is-open');
    els.skillPanel.setAttribute('aria-hidden', 'false');
    try { document.body.classList.add('hv3-skill-open'); } catch (e0) {}
    return api;
  }
  function closeSkills() {
    if (!els.skillPanel) return api;
    skillsOpen = false;
    cancelSwDrag();
    els.skillPanel.classList.remove('is-open');
    els.skillPanel.setAttribute('aria-hidden', 'true');
    try { document.body.classList.remove('hv3-skill-open'); } catch (e1) {}
    return api;
  }
  function setSkillInfo(info) {
    if (!info || typeof info !== 'object') return api;
    skillInfo = { className: String(info.className || '모험자'), classId: String(info.classId || ''), skills: Array.isArray(info.skills) ? info.skills.slice() : [] };
    if (skillsOpen) renderSkillPanel();
    return api;
  }
  /* #73 — 부채꼴 버튼(9시·10시·11시)을 현재 장착 스킬 아이콘·이름·잠금으로 동기화 (combat.applyLoadout → 호출) */
  function setFanLoadout(map) {
    if (!map || typeof map !== 'object') return api;
    var pos2btn = { s208: 'hv3-tSkill1', s166: 'tHeavy', s124: 'hv3-tSkill2' };
    Object.keys(pos2btn).forEach(function (pos) {
      var sk = map[pos]; var b = $(pos2btn[pos]); if (!b || !sk) return;
      var img = b.querySelector('img.hv3-cbtn__img');
      if (img && sk.icon && img.getAttribute('src') !== sk.icon) img.src = sk.icon;
      b.classList.toggle('is-locked', !!sk.locked);
      b.setAttribute('aria-disabled', sk.locked ? 'true' : 'false');
      b.setAttribute('aria-label', sk.locked ? (sk.name + ' — 아직 배우지 않은 빈 자리') : (sk.name + ' — 스킬 버튼'));
      b.setAttribute('data-skill-id', sk.id || '');
    });
    return api;
  }
  function skillWindowState() {
    var info = getSwInfo();
    var slots = (info.slots || []).map(function (s) { return { pos: s.pos, clock: s.clock, skillId: s.skillId, name: s.skill ? s.skill.name : null, locked: !!s.locked }; });
    return { open: skillsOpen, tab: swTab, sel: swSel, target: swTarget, loadout: (info.loadout || swLocalLoadout), slots: slots,
      cards: els.skillList ? els.skillList.querySelectorAll('.hv3-skillpanel__row').length : 0, lastEquip: swLastEquip };
  }

  /* ── #73 드래그 앤 드롭 (Pointer Events) — 마우스 바로 · 터치 190ms 길게 누른 뒤 ── */
  var SW_DRAG = { id: null, skillId: null, card: null, armed: false, active: false, timer: 0, x0: 0, y0: 0, ghost: null, over: null, ptr: '' };
  function swSlotAt(x, y) {
    var e = document.elementFromPoint ? document.elementFromPoint(x, y) : null;
    return (e && e.closest) ? e.closest('[data-sw-slot]') : null;
  }
  function swGhostCreate(card, x, y) {
    var img = card.querySelector('img.hv3-skillpanel__ico');
    var g = document.createElement('div');
    g.className = 'hv3-sw__ghost';
    g.innerHTML = img ? '<img src="' + swEsc(img.getAttribute('src')) + '" alt="">' : '';
    document.body.appendChild(g);
    SW_DRAG.ghost = g;
    swGhostMove(x, y);
  }
  function swGhostMove(x, y) { if (SW_DRAG.ghost) { SW_DRAG.ghost.style.left = x + 'px'; SW_DRAG.ghost.style.top = y + 'px'; } }
  function swGhostRemove() { if (SW_DRAG.ghost && SW_DRAG.ghost.parentNode) SW_DRAG.ghost.parentNode.removeChild(SW_DRAG.ghost); SW_DRAG.ghost = null; }
  function cancelSwDrag() {
    clearTimeout(SW_DRAG.timer); SW_DRAG.timer = 0;
    if (SW_DRAG.card) SW_DRAG.card.classList.remove('is-dragarmed');
    if (SW_DRAG.over) SW_DRAG.over.classList.remove('drop-ok', 'drop-no');
    swGhostRemove();
    SW_DRAG.id = null; SW_DRAG.skillId = null; SW_DRAG.card = null; SW_DRAG.armed = false; SW_DRAG.active = false; SW_DRAG.over = null;
  }
  function swBeginDrag(e) {
    SW_DRAG.active = true;
    if (SW_DRAG.card) SW_DRAG.card.classList.add('is-dragging');
    swGhostCreate(SW_DRAG.card, e.clientX, e.clientY);
    if (els.skillPanel) els.skillPanel.classList.add('is-dragging');
  }
  function swDragMove(e) {
    swGhostMove(e.clientX, e.clientY);
    var sl = swSlotAt(e.clientX, e.clientY);
    if (SW_DRAG.over && SW_DRAG.over !== sl) SW_DRAG.over.classList.remove('drop-ok', 'drop-no');
    SW_DRAG.over = sl;
    if (sl) {
      var pos = sl.getAttribute('data-sw-slot');
      var slk = swFind(getSwInfo(), SW_DRAG.skillId);
      var ok = SW_FAN.indexOf(pos) >= 0 && slk && slk.assignable && !slk.locked;
      sl.classList.toggle('drop-ok', !!ok); sl.classList.toggle('drop-no', !ok);
    }
  }
  function swDragEnd(e) {
    var wasActive = SW_DRAG.active; var sid = SW_DRAG.skillId; var sl = SW_DRAG.over;
    var pos = sl ? sl.getAttribute('data-sw-slot') : null;
    cancelSwDrag();
    if (els.skillPanel) els.skillPanel.classList.remove('is-dragging');
    if (!wasActive) return;
    if (pos && sid) {
      var info = getSwInfo();
      if (SW_FAN.indexOf(pos) < 0) { swFlashMsg('고정된 자리다 — 9시 · 10시 · 11시 슬롯에만 장착할 수 있다'); renderSwBar(info); return; }
      swTarget = pos;
      var r = swEquip(sid, pos);
      var sk = swFind(info, sid);
      if (r && r.ok) { swSel = sid; renderSkillPanel(); swFlashMsg('「' + (sk ? sk.name : '') + '」 → ' + SW_CLOCK[pos] + ' 슬롯 장착'); }
      else { renderSkillPanel(); swFlashMsg((r && r.reason) || '장착할 수 없다'); }
    }
  }
  if (els.skillPanel) {
    els.skillPanel.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button !== 0) return;
      var card = (e.target && e.target.closest) ? e.target.closest('.hv3-sw__card') : null;
      if (!card || !card.getAttribute('data-sw-skill')) return;
      var ptr = e.pointerType || 'mouse';
      SW_DRAG.id = e.pointerId; SW_DRAG.skillId = card.getAttribute('data-sw-skill'); SW_DRAG.card = card;
      SW_DRAG.x0 = e.clientX; SW_DRAG.y0 = e.clientY; SW_DRAG.ptr = ptr; SW_DRAG.over = null;
      SW_DRAG.armed = (ptr === 'mouse'); SW_DRAG.active = false;
      clearTimeout(SW_DRAG.timer); SW_DRAG.timer = 0;
      if (ptr !== 'mouse') {
        SW_DRAG.timer = setTimeout(function () {
          if (SW_DRAG.id === e.pointerId && !SW_DRAG.active) { SW_DRAG.armed = true; card.classList.add('is-dragarmed'); }
        }, 190);
      }
    });
    els.skillPanel.addEventListener('pointermove', function (e) {
      if (SW_DRAG.id == null || e.pointerId !== SW_DRAG.id) return;
      var dx = e.clientX - SW_DRAG.x0, dy = e.clientY - SW_DRAG.y0;
      if (!SW_DRAG.active) {
        if (!SW_DRAG.armed) {
          if (Math.abs(dx) > 10 || Math.abs(dy) > 10) { clearTimeout(SW_DRAG.timer); SW_DRAG.id = null; SW_DRAG.card = null; }
          return;
        }
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        swBeginDrag(e);
      }
      if (e.cancelable) e.preventDefault();
      swDragMove(e);
    });
    els.skillPanel.addEventListener('pointerup', function (e) {
      if (SW_DRAG.id == null || e.pointerId !== SW_DRAG.id) return;
      clearTimeout(SW_DRAG.timer); SW_DRAG.timer = 0;
      if (SW_DRAG.active) swDragEnd(e);
      else { cancelSwDrag(); }
    });
    els.skillPanel.addEventListener('pointercancel', function () { cancelSwDrag(); });
    els.skillPanel.addEventListener('touchmove', function (e) { if (SW_DRAG.active && e.cancelable) e.preventDefault(); }, { passive: false });
    els.skillPanel.addEventListener('contextmenu', function (e) { if (SW_DRAG.active || SW_DRAG.armed) e.preventDefault(); });
    /* 클릭 위임 — 탭 전환 · 카드 선택 · 슬롯 대상 선택 · [슬롯 장착] */
    els.skillPanel.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var tab = t.closest('[data-sw-tab]');
      if (tab) { swTab = tab.getAttribute('data-sw-tab'); renderSkillPanel(); return; }
      var card = t.closest('.hv3-sw__card');
      if (card) {
        /* 카드를 누르면 그 스킬을 선택한다 — 대상 슬롯은 왼쪽 하단 슬롯을 눌러 바꾼다([슬롯 장착] 은 대상 슬롯으로 간다) */
        swSel = card.getAttribute('data-sw-skill');
        renderSkillPanel();
        return;
      }
      var slot = t.closest('[data-sw-slot]');
      if (slot) {
        var pos = slot.getAttribute('data-sw-slot');
        var info = getSwInfo();
        if (SW_FAN.indexOf(pos) >= 0) {
          swTarget = pos;
          var sl = (info.slots || []).filter(function (s) { return s.pos === pos; })[0];
          if (sl && sl.skillId) swSel = sl.skillId;
        } else if (slot.getAttribute('data-skill')) {
          swSel = slot.getAttribute('data-skill');
        }
        renderSkillPanel();
        return;
      }
      var eq = t.closest('#hv3SwEquip');
      if (eq) {
        var info2 = getSwInfo();
        var r = swEquip(swSel, swTarget);
        var sk = swFind(info2, swSel);
        if (r && r.ok) { renderSkillPanel(); swFlashMsg(r.same ? '이미 ' + SW_CLOCK[swTarget] + ' 슬롯에 장착되어 있다' : ('「' + (sk ? sk.name : '') + '」 → ' + SW_CLOCK[swTarget] + ' 슬롯 장착' + (r.swapped ? ' · 자리 맞바꿈' : ''))); }
        else { renderSkillPanel(); swFlashMsg((r && r.reason) || '장착할 수 없다'); }
        return;
      }
    });
  }

  if (els.skillClose) els.skillClose.addEventListener('click', function (e) { e.preventDefault(); closeSkills(); });
  if (els.skillPanel) els.skillPanel.addEventListener('click', function (e) {
    if (e.target === els.skillPanel || (e.target && e.target.closest && e.target.closest('[data-skill-close]'))) closeSkills();
  });
  if (els.minimap) {
    els.minimap.addEventListener('click', function (e) {
      e.preventDefault();
      if (typeof cb.onMap === 'function') { try { cb.onMap(); } catch (err) {} }
      if (mapOpen) closeMap(); else openMap();
    });
  }
  if (els.mapClose) els.mapClose.addEventListener('click', function (e) { e.preventDefault(); closeMap(); });
  if (els.mapModal) els.mapModal.addEventListener('click', function (e) {
    if (e.target === els.mapModal || (e.target && e.target.closest && e.target.closest('[data-map-close]'))) closeMap();
  });
  function onMapKey(e) { if (e.key === 'Escape') { if (mapOpen) closeMap(); if (skillsOpen) closeSkills(); } }
  window.addEventListener('keydown', onMapKey);

  function setCombatMode(on) {
    on = !!on;
    if (combatMode === on) return api;
    combatMode = on;
    dom.setAttribute('data-combat', on ? 'combat' : 'safe');
    placeInteract();   /* 우하단 자리(전투 부채꼴 ↔ 안전 구역 메달 자리) 재배치 */
    try { dom.dispatchEvent(new CustomEvent('hv3-combat-mode', { detail: { combat: on } })); } catch (e) {}
    return api;
  }
  function setMapCurrent(key, label) {
    key = String(key || '');
    if (!MAP_PIN[key]) key = MAP_FALLBACK;
    var lab = label != null ? String(label) : MAP_PIN[key].label;
    if (mapCurrent.key === key && mapCurrent.label === lab) return api;
    mapCurrent = { key: key, label: lab };
    if (mapOpen) syncMapPin();
    return api;
  }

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
      if (patch.quest.done != null) state.quest.done = !!patch.quest.done;
    }
    if (patch.potions && typeof patch.potions === 'object') {
      if (patch.potions.hp != null) state.potions.hp = patch.potions.hp;
      if (patch.potions.mp != null) state.potions.mp = patch.potions.mp;
    }
    if (patch.portrait != null) state.portrait = String(patch.portrait);
    if (patch.interact != null) state.interact = !!patch.interact;
    if (patch.interactLabel != null) state.interactLabel = String(patch.interactLabel);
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
  function setInteract(on, label) { state.interact = !!on; if (label != null) state.interactLabel = String(label); renderInteract(); return api; }
  /* #51 — tAct 버튼 aria-label 을 상황에 맞는 행동 문구로 (딱딱한 '상호작용' 제거) */
  function setInteractLabel(text) {
    var a = $('tAct'); if (!a) return api;
    var t = String(text || '').trim();
    a.setAttribute('aria-label', t || '행동');
    a.setAttribute('title', t || '');
    return api;
  }
  /* #54 《등불의 가호》 15분 버프 링 — active·remainMs·totalMs·label. 평소 숫자 타이머 숨김, 누르면 남은 분 팝오버 */
  var BUFF_C = 2 * Math.PI * 18;
  function setBuff(info) {
    var act = !!(info && info.active && info.remainMs > 0);
    var rem = act ? Math.max(0, Number(info.remainMs) || 0) : 0;
    var total = act ? Math.max(1, Number(info.totalMs) || rem) : 0;
    var label = (info && info.label) || '등불의 가호';
    state.buff.active = act; state.buff.remainMs = rem; state.buff.totalMs = total; state.buff.label = label;
    if (els.buff) {
      els.buff.classList.toggle('is-on', act);
      els.buff.classList.toggle('is-off', !act);
      els.buff.classList.toggle('is-ending', act && rem < 60000);
      var mins = Math.max(1, Math.ceil(rem / 60000));
      els.buff.setAttribute('aria-label', act ? ('《' + label + '》 — 남은 시간 ' + mins + '분 · 탭하면 효과 보기') : '등불의 가호 — 축복 없음');
    }
    if (els.buffFg) {
      els.buffFg.style.strokeDasharray = BUFF_C.toFixed(2);
      els.buffFg.style.strokeDashoffset = act ? (BUFF_C * (1 - Math.min(1, rem / total))).toFixed(2) : BUFF_C.toFixed(2);
    }
    if (els.buffName) els.buffName.textContent = '《' + label + '》';
    if (els.buffTime) els.buffTime.textContent = act ? ('남은 시간 ' + Math.max(0, Math.ceil(rem / 60000)) + '분') : '축복 없음';
    if (!act && state.buffPopOpen) { state.buffPopOpen = false; if (els.buffPop) { els.buffPop.classList.remove('is-on'); els.buffPop.classList.add('is-hidden'); } if (els.buff) els.buff.setAttribute('aria-pressed', 'false'); }
    return api;
  }
  function buffState() {
    var r = els.buff ? els.buff.getBoundingClientRect() : null;
    var pop = els.buffPop ? els.buffPop.getBoundingClientRect() : null;
    var cs = els.buff ? getComputedStyle(els.buff) : null;
    return {
      active: !!state.buff.active, remainMs: Math.round(state.buff.remainMs), remainMin: Math.ceil(state.buff.remainMs / 60000), totalMs: state.buff.totalMs,
      label: state.buff.label, popOpen: !!state.buffPopOpen, ending: !!(els.buff && els.buff.classList.contains('is-ending')),
      visible: !!(els.buff && els.buff.classList.contains('is-on')), opacity: cs ? Number(cs.opacity) : 0,
      rect: r ? { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) } : null,
      popRect: pop ? { l: Math.round(pop.left), t: Math.round(pop.top), w: Math.round(pop.width), h: Math.round(pop.height) } : null,
      timeText: els.buffTime ? els.buffTime.textContent : '', ringDashOffset: els.buffFg ? els.buffFg.style.strokeDashoffset : null,
      aria: els.buff ? els.buff.getAttribute('aria-label') : ''
    };
  }

  /* ── 2026-12-26 1막 3단계 스토리 해금 UI ──
   *  setSkillLocks({ attack, skill1, ult }) — true = 아직 안 배운 자리(잠금) · false = 해금
   *  #53 2026-12-28 — 미습득 스킬 칸은 자물쇠·검은 소용돌이 아이콘 없이 '조용한 빈 원'(테두리만 은은)으로 자리만 유지(CSS .is-locked)
   *  setUlt(gaugePct 0..100, mode 'locked'|'charging'|'ready') — 12시 필살기 불씨 게이지·발광 */
  var LOCK_LAST = {};
  var ULT_LAST = '';
  var LOCK_NAMES = {
    attack: ['기본 공격', '기본 공격 — 아직 무기를 얻지 않음'],
    skill1: ['주력 스킬', '주력 스킬 — 아직 배우지 않은 빈 자리'],
    ult: ['필살기 — 등불 각성기', '필살기 — 아직 배우지 않은 빈 자리']
  };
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
      if (LOCK_NAMES[k]) e.setAttribute('aria-label', LOCK_NAMES[k][locked ? 1 : 0]);
      var lk = e.querySelector('.hv3-cbtn__lock');
      if (lk) lk.style.backgroundImage = '';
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
  function setMinimapMode(mode) { mode = String(mode || ''); if (mode === mmMode) return api; mmMode = mode; drawMinimap(); return api; }
  /* ── 직업별 스킬 아이콘 매칭 (2026-12-27 박지훈 님: "직업에 맞게") ──
   *  map = { heavy, skill1, skill2 } — 장착 직업(S.classId)의 실제 스킬과 1:1 아이콘으로 교체(css url). */
  var SKILL_ICON_IDS = { heavy: 'tHeavy', skill1: 'hv3-tSkill1', skill2: 'hv3-tSkill2' };
  function setSkillIcons(map) {
    if (!map || typeof map !== 'object') return api;
    Object.keys(SKILL_ICON_IDS).forEach(function (k) {
      if (!map[k]) return;
      var e = $(SKILL_ICON_IDS[k]); if (!e) return;
      var img = e.querySelector('img.hv3-cbtn__img'); if (!img) return;
      var url = String(map[k]);
      if (img.getAttribute('src') === url) return;
      img.setAttribute('src', url);
      e.setAttribute('data-icon', url);
    });
    return api;
  }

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
    var ahLabel = '자동사냥 AUTO ' + (cur.enabled ? ('켜짐 — ' + (AH_SUB[cur.state] || '사냥 중')) : '꺼짐') + ' · 필살기 자동 ' + (cur.autoUlt ? '켜짐' : '꺼짐');
    e.setAttribute('aria-label', ahLabel);
    e.setAttribute('title', ahLabel);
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
    setQuest: function (q) { if (q && typeof q === 'object') { if (q.index != null) state.quest.index = q.index; if (q.total != null) state.quest.total = q.total; if (q.title != null) state.quest.title = q.title; if (q.done != null) state.quest.done = !!q.done; } renderQuest(); return api; },
    setPotions: function (hp, mp) { if (hp != null) state.potions.hp = hp; if (mp != null) state.potions.mp = mp; renderPotions(); return api; },
    setPortrait: setPortrait,
    setInteract: setInteract,
    setInteractLabel: setInteractLabel,
    setBuff: setBuff,
    buffState: buffState,
    setSkillLocks: setSkillLocks,
    setUlt: setUlt,
    setAutoHunt: setAutoHunt,
    /* #70 안전 구역 전투 버튼 숨김 · #71 전체 지도 모달 / 현재 위치 핀 */
    setCombatMode: setCombatMode,
    getCombatMode: function () { return combatMode; },
    openMap: openMap,
    closeMap: closeMap,
    isMapOpen: function () { return mapOpen; },
    setMapCurrent: setMapCurrent,
    /* 스킬 선택창 — 3번째 책 메달리온(스킬) · #73 */
    setSkillInfo: setSkillInfo,
    setFanLoadout: setFanLoadout,
    skillWindowState: skillWindowState,
    openSkills: openSkills,
    closeSkills: closeSkills,
    isSkillsOpen: function () { return skillsOpen; },
    getMapPin: function () { var p = MAP_PIN[mapCurrent.key] || MAP_PIN[MAP_FALLBACK]; return { key: mapCurrent.key, label: mapCurrent.label, x: p.x, y: p.y }; },
    getAutoHunt: function () { return { enabled: !!state.autoHunt.enabled, active: !!state.autoHunt.active, state: state.autoHunt.state, reason: state.autoHunt.reason, autoUlt: !!state.autoHunt.autoUlt }; },
    setCooldown: setCooldown,
    setSlots: setSlots,
    setMinimapPainter: setMinimapPainter,
    setMinimapMode: setMinimapMode,
    setSkillIcons: setSkillIcons,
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
      window.removeEventListener('keydown', onMapKey);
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
