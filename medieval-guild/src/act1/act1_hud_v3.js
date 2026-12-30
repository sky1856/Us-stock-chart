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
export const MODULE_VERSION = '1.7.0';
/* 1.7.0 (2026-12-28) — 좌상단 HUD 확정 시안 1:1 (topleft-hud-closeup-mockup.png):
 *   · 초상화 메달리온 확대(60k/74u) + 앤틱 골드 4방향 다이아 세공 링(LV_ORN_SVG) + 하단 Lv.1 명패
 *   · HP/MP 바 두께감·우측 화살촉 베벨 확대 · 내부 방패/물방울 아이콘·눈금 제거 · 중앙 정렬 '128 / 128' 수치
 *   · 미니맵: Lv.1 명패 아래 6~10px 여백 · 반투명 다크 스톤 바탕+등고선(paintMinimapBackdrop)
 *     + 실제 방/마을/사냥터 지형·벽선·길·문·오브젝트 윤곽(paintMinimapTerrain · drawMinimapTerrain)
 *   · 하단 퀵바 라벨(↓ 요리·비약·탐험) 반투명 다크 알약 배경 · 미니맵 테두리 10% 둥근 네모 */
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

/* 좌상단 HUD — 확정 시안(downloads/topleft-hud-closeup-mockup.png)에서 그대로 추출한 투명 PNG 앤틱 브론즈 프레임 세트 (2026-12-29)
 *  · hud-topleft-frame.png  980×323 RGBA : 메달 링(세공·징) + Lv 명패 + 뾰족 HP/MP 바 프레임 (초상화 원·게이지 내부는 투명 구멍)
 *  · hud-topleft-fill-hp/-mp.png        : 시안 채색 루비/사파이어 게이지 텍스처(숫자 인페인트)
 *  · 기하 상수 = 프레임 PNG 픽셀 실측 — 메달 원 중심 (160.0, 157.8) · 반지름 143.0(지름 286.0 = lvD) · 우측 화살촉 끝 976.5 */
const HUD_TL = { W: 980, H: 323, CX: 160.0, CY: 157.8, R: 143.0, TIP_X: 976.5 };
const HUD_TL_TIPK = (HUD_TL.TIP_X - (HUD_TL.CX - HUD_TL.R)) / (2 * HUD_TL.R);   /* 메달 원 왼쪽 → 화살촉 끝 = 3.355 lvD */
const HUD_TL_FRAME_SRC = menuAsset('hud-topleft-frame.png?v=1');
const HUD_TL_FILL_HP = menuAsset('hud-topleft-fill-hp.png?v=1');
const HUD_TL_FILL_MP = menuAsset('hud-topleft-fill-mp.png?v=1');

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
/* ── #84 안전 구역 상황 버튼 — 확정 시안(downloads/context-buttons-aaa-mockup.png)에서 직접 추출한
 *  256×256 투명 RGBA 메달리온 PNG 5종(assets/icons/hud/ctx-*.png). CSS/SVG 흉내 금지! ── */
function hudCtxAsset(file) {
  try { return new URL('../../assets/icons/hud/' + file, import.meta.url).href; }
  catch (e) { return './assets/icons/hud/' + file; }
}
const CTX_MEDAL = {
  pray: hudCtxAsset('ctx-pray.png'),   /* 가호 — 빛줄기 아래 두 손 기도 */
  rest: hudCtxAsset('ctx-rest.png'),   /* 쉬기 — 모닥불 */
  talk: hudCtxAsset('ctx-talk.png'),   /* 대화 — 밀랍 봉인 양피지 · 깃펜 */
  open: hudCtxAsset('ctx-open.png'),   /* 열기 — 보물상자 */
  move: hudCtxAsset('ctx-move.png')    /* 이동 — 룬 포탈 */
};
/* 짧은 라벨(interactShortLabel) → 메달 PNG — 5종 확정 시안에 없는 문·읽기·요리·연마는 가장 가까운 의미로 */
const CTX_MEDAL_BY_LABEL = {
  '가호': 'pray',
  '쉬기': 'rest', '요리': 'rest',
  '대화': 'talk', '읽기': 'talk',
  '열기': 'open', '연마': 'open',
  '이동': 'move', '들어가기': 'move', '나가기': 'move'
};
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

/* 좌상단 초상화 메달리온 세공 오버레이 — 앤틱 골드 4방향 다이아몬드 징 + 각인 테 + 대각선 작은 징
 *  2026-12-28 확정 시안(downloads/topleft-hud-closeup-mockup.png) 1:1 — 방패/물방울 아이콘은 제거(시안에 없음) */
const LV_ORN_SVG =
  '<defs>' +
    '<linearGradient id="hv3-orn-rim" x1="0" y1="0" x2=".65" y2="1">' +
      '<stop offset="0" stop-color="#fff9e3"/><stop offset=".24" stop-color="#f7dc9a"/>' +
      '<stop offset=".52" stop-color="#d5a355"/><stop offset=".78" stop-color="#95662c"/><stop offset="1" stop-color="#583715"/>' +
    '</linearGradient>' +
    '<linearGradient id="hv3-orn-hi" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#fffbe9"/><stop offset=".5" stop-color="#f6d793"/><stop offset="1" stop-color="#b68238"/>' +
    '</linearGradient>' +
    '<radialGradient id="hv3-orn-stud" cx=".36" cy=".3" r=".82">' +
      '<stop offset="0" stop-color="#fffbe8"/><stop offset=".42" stop-color="#f4d18a"/>' +
      '<stop offset=".8" stop-color="#b98134"/><stop offset="1" stop-color="#6a4519"/>' +
    '</radialGradient>' +
  '</defs>' +
  '<circle cx="60" cy="60" r="59" fill="none" stroke="rgba(12,7,4,.92)" stroke-width="1.9"/>' +
  '<circle cx="60" cy="60" r="57.2" fill="none" stroke="url(#hv3-orn-rim)" stroke-width="2.1"/>' +
  '<circle cx="60" cy="60" r="50.4" fill="none" stroke="rgba(16,10,6,.9)" stroke-width="1.8"/>' +
  '<circle cx="60" cy="60" r="49" fill="none" stroke="url(#hv3-orn-hi)" stroke-width="1" stroke-opacity=".85"/>' +
  /* 4방향 다이아몬드 세공 N·E·S·W — 링 가장자리에 걸쳐 바깥으로 솟는다 */
  '<path d="M60 0.4 L66.6 7 L60 13.6 L53.4 7 Z" fill="url(#hv3-orn-stud)" stroke="#1a1008" stroke-width="1.4" stroke-linejoin="round"/>' +
  '<path d="M60 3.4 L63.6 7 L60 10.6 L56.4 7 Z" fill="#fff3c9" fill-opacity=".92"/>' +
  '<path d="M119.6 60 L113 66.6 L106.4 60 L113 53.4 Z" fill="url(#hv3-orn-stud)" stroke="#1a1008" stroke-width="1.4" stroke-linejoin="round"/>' +
  '<path d="M116.6 60 L113 63.6 L109.4 60 L113 56.4 Z" fill="#fff3c9" fill-opacity=".92"/>' +
  '<path d="M60 119.6 L53.4 113 L60 106.4 L66.6 113 Z" fill="url(#hv3-orn-stud)" stroke="#1a1008" stroke-width="1.4" stroke-linejoin="round"/>' +
  '<path d="M60 116.6 L56.4 113 L60 109.4 L63.6 113 Z" fill="#fff3c9" fill-opacity=".92"/>' +
  '<path d="M0.4 60 L7 53.4 L13.6 60 L7 66.6 Z" fill="url(#hv3-orn-stud)" stroke="#1a1008" stroke-width="1.4" stroke-linejoin="round"/>' +
  '<path d="M3.4 60 L7 56.4 L10.6 60 L7 63.6 Z" fill="#fff3c9" fill-opacity=".92"/>' +
  /* 대각선 작은 징 4개 — 링 위 45° 지점 */
  '<path d="M21.8 18.4 L25.2 21.8 L21.8 25.2 L18.4 21.8 Z" fill="url(#hv3-orn-stud)" stroke="#1a1008" stroke-width="1"/>' +
  '<path d="M98.2 18.4 L101.6 21.8 L98.2 25.2 L95.2 21.8 Z" fill="url(#hv3-orn-stud)" stroke="#1a1008" stroke-width="1"/>' +
  '<path d="M21.8 94.8 L25.2 98.2 L21.8 101.6 L18.4 98.2 Z" fill="url(#hv3-orn-stud)" stroke="#1a1008" stroke-width="1"/>' +
  '<path d="M98.2 94.8 L101.6 98.2 L98.2 101.6 L95.2 98.2 Z" fill="url(#hv3-orn-stud)" stroke="#1a1008" stroke-width="1"/>';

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
 * 미니맵 — 2026-12-28 좌상단 HUD v2 (확정 시안 topleft-hud-closeup-mockup.png 1:1)
 *   1) paintMinimapBackdrop — 반투명 다크 스톤 지도 바탕 + 옅은 등고선 음각 + 비네트
 *   2) paintMinimapTerrain  — 실제 방/마을/사냥터 지형: 석조 벽선·길·물길·문·건물·오브젝트 윤곽
 *      (본편 paintMinimap 이 월드 좌표 변환 c·u·cx·cy·sc 와 geo 를 넘겨 호출 → 마커와 1:1 정합)
 *   3) minimapPainter       — 본편 실시간 점 · 금빛 다이아 목표 마커 · 금빛 플레이어 화살촉
 * ────────────────────────────────────────────────────────────────────────── */
const MM_PAL = {
  wallDark: 'rgba(6,5,4,.88)', wallStone: 'rgba(210,198,170,.90)', wallHi: 'rgba(255,248,228,.46)', wallJoint: 'rgba(24,18,12,.72)'
};

/* 둥근 사각 경로 (구형 Safari 호환 — ctx.roundRect 미사용) */
function mmRoundRect(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/* 반투명 다크 스톤 지도 바탕 — 게임 화면이 은은히 비치는 석판 + 등고선 음각 (모드별 색온도만 다르다) */
function paintMinimapBackdrop(ctx, S, mode) {
  var U = S / 134;
  var i, x, y, r;
  ctx.save();
  ctx.clearRect(0, 0, S, S);
  var indoorM = (mode === 'indoor' || mode === 'chief');
  var wild = (mode === 'outdoor' || mode === 'village');
  var frontier = (mode === 'east' || mode === 'road' || mode === 'dungeon');
  var c0, c1, c2;
  if (indoorM) { c0 = '#3b3229'; c1 = '#241d17'; c2 = '#100d0a'; }
  else if (wild) { c0 = '#3b3d2f'; c1 = '#22251c'; c2 = '#0d0f0b'; }
  else if (frontier) { c0 = '#343c46'; c1 = '#1d232b'; c2 = '#0a0d12'; }
  else { c0 = '#353a40'; c1 = '#1d2228'; c2 = '#0b0e11'; }
  /* 반투명 0.80 — 뒤의 3D 오두막·마을이 20% 비쳐 보인다 */
  ctx.globalAlpha = 0.80;
  var base = ctx.createRadialGradient(S * 0.5, S * 0.46, S * 0.04, S * 0.5, S * 0.5, S * 0.80);
  base.addColorStop(0, c0); base.addColorStop(0.58, c1); base.addColorStop(1, c2);
  ctx.fillStyle = base; ctx.fillRect(0, 0, S, S);
  /* 석판 결 — 큰 얼룩 + 미세 석영 점 (고정 시드) */
  var rnd = seeded(20261228);
  for (i = 0; i < 70; i++) {
    x = rnd() * S; y = rnd() * S; r = (4 + rnd() * 13) * U;
    ctx.fillStyle = (i % 3 === 0) ? 'rgba(214,204,184,.055)' : (i % 3 === 1 ? 'rgba(4,4,6,.17)' : 'rgba(128,118,100,.045)');
    ctx.beginPath(); ctx.ellipse(x, y, r * (1 + rnd() * 0.9), r * 0.62, rnd() * Math.PI, 0, Math.PI * 2); ctx.fill();
  }
  for (i = 0; i < 110; i++) {
    ctx.fillStyle = (i % 2) ? 'rgba(238,226,198,.075)' : 'rgba(0,0,0,.17)';
    ctx.fillRect(rnd() * S, rnd() * S, Math.max(1, 0.8 * U), Math.max(1, 0.8 * U));
  }
  /* 지도 등고선 — 가로지르는 아주 옅은 곡선 7줄 (모형 시안의 지형 음각 화법) */
  var cr = seeded(indoorM ? 4401 : (frontier ? 4403 : 4402));
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 1.6 * U; ctx.shadowOffsetY = 0.8 * U;
  for (i = 0; i < 7; i++) {
    var y0 = (0.08 + i * 0.142 + (cr() - 0.5) * 0.045) * S;
    var px = -S * 0.04, py = y0;
    ctx.beginPath(); ctx.moveTo(px, py);
    for (var k = 0; k < 5; k++) {
      var nx = px + S * 0.215, ny2 = y0 + (cr() - 0.5) * S * 0.15;
      ctx.quadraticCurveTo(px + S * 0.11, py + (cr() - 0.5) * S * 0.13, nx, ny2);
      px = nx; py = ny2;
    }
    ctx.lineWidth = Math.max(0.8, 0.95 * U);
    ctx.strokeStyle = 'rgba(228,214,180,' + (0.06 + (i % 3) * 0.02).toFixed(3) + ')';
    ctx.stroke();
  }
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  /* 가장자리 비네트 */
  var vg = ctx.createRadialGradient(S * 0.5, S * 0.5, S * 0.30, S * 0.5, S * 0.5, S * 0.74);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.56)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, S, S);
  ctx.restore();
}

/* ── 지형 그리기 헬퍼 (월드 좌표 → 캔버스 X()/Z() 변환은 scene 이 준다) ── */
function mmTracePath(ctx, pts, X, Z, smooth) {
  if (!pts || pts.length < 0) return;
  ctx.beginPath();
  ctx.moveTo(X(pts[0][0]), Z(pts[0][1]));
  if (smooth && pts.length > 2) {
    for (var i = 1; i < pts.length - 1; i++) {
      var mx = (pts[i][0] + pts[i + 1][0]) / 2, mz = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(X(pts[i][0]), Z(pts[i][1]), X(mx), Z(mz));
    }
    ctx.lineTo(X(pts[pts.length - 1][0]), Z(pts[pts.length - 1][1]));
  } else {
    for (var j = 1; j < pts.length; j++) ctx.lineTo(X(pts[j][0]), Z(pts[j][1]));
  }
}

function mmRoad(ctx, pts, widthM, X, Z, sc, u, opt) {
  if (!pts || pts.length < 2) return;
  opt = opt || {};
  var w = Math.max(opt.min || 2.3 * u, widthM * sc);
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  mmTracePath(ctx, pts, X, Z, true);
  ctx.lineWidth = w + Math.max(1.7, 2.3 * u); ctx.strokeStyle = 'rgba(8,7,5,.60)'; ctx.stroke();
  mmTracePath(ctx, pts, X, Z, true);
  ctx.lineWidth = w; ctx.strokeStyle = opt.col || 'rgba(184,166,130,.80)'; ctx.stroke();
  mmTracePath(ctx, pts, X, Z, true);
  ctx.lineWidth = Math.max(0.7, w * 0.30); ctx.strokeStyle = opt.hi || 'rgba(246,234,206,.42)'; ctx.stroke();
  ctx.restore();
}

function mmWater(ctx, pts, widthM, X, Z, sc, u) {
  if (!pts || pts.length < 2) return;
  var w = Math.max(2.0 * u, widthM * sc);
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  mmTracePath(ctx, pts, X, Z, true);
  ctx.lineWidth = w + Math.max(1.8, 2.4 * u); ctx.strokeStyle = 'rgba(5,10,16,.74)'; ctx.stroke();
  mmTracePath(ctx, pts, X, Z, true);
  ctx.lineWidth = w; ctx.strokeStyle = 'rgba(70,118,158,.86)'; ctx.stroke();
  mmTracePath(ctx, pts, X, Z, true);
  ctx.lineWidth = Math.max(0.7, w * 0.34); ctx.strokeStyle = 'rgba(172,218,246,.50)'; ctx.stroke();
  ctx.restore();
}

/* 석조 벽 한 줄 — 어두운 외곽선 + 따뜻한 석재 베벨 + 석재 이음매 절개선 */
function mmWallLine(ctx, ax, az, bx, bz, X, Z, u, wpx, opt) {
  opt = opt || {};
  var x0 = X(ax), y0 = Z(az), x1 = X(bx), y1 = Z(bz);
  var dx = x1 - x0, dy = y1 - y0, len = Math.sqrt(dx * dx + dy * dy);
  if (len < 0.4) return;
  ctx.save();
  ctx.lineCap = opt.cap || 'square';
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
  ctx.lineWidth = wpx + Math.max(1.5, 2.1 * u); ctx.strokeStyle = opt.dark || MM_PAL.wallDark; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
  ctx.lineWidth = wpx; ctx.strokeStyle = opt.stone || MM_PAL.wallStone; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
  ctx.lineWidth = Math.max(0.7, wpx * 0.30); ctx.strokeStyle = opt.hi || MM_PAL.wallHi; ctx.stroke();
  if (opt.joints !== false && len > 15 * u) {
    var nx = -dy / len, ny = dx / len, step = opt.step || 13 * u;
    ctx.beginPath();
    for (var t = step * 0.6; t < len - 2 * u; t += step) {
      var px = x0 + dx * (t / len), py = y0 + dy * (t / len);
      ctx.moveTo(px + nx * wpx * 0.46, py + ny * wpx * 0.46);
      ctx.lineTo(px - nx * wpx * 0.46, py - ny * wpx * 0.46);
    }
    ctx.lineWidth = Math.max(0.7, 0.9 * u); ctx.strokeStyle = MM_PAL.wallJoint; ctx.stroke();
  }
  ctx.restore();
}

/* 방 벽 사각형 — edges 별 gap([from,to] 월드 좌표)을 비워 문·창을 만든다 */
function mmWallRect(ctx, x0, z0, x1, z1, X, Z, u, opt) {
  opt = opt || {};
  var wpx = opt.w || Math.max(3.0, 3.6 * u);
  var gaps = opt.gaps || {};
  function run(a, b, list, horiz, fixed) {
    var segs = [[a, b]];
    (list || []).slice().sort(function (p, q) { return p[0] - q[0]; }).forEach(function (g) {
      var next = [];
      segs.forEach(function (s) {
        if (g[1] <= s[0] || g[0] >= s[1]) { next.push(s); return; }
        if (g[0] > s[0]) next.push([s[0], g[0]]);
        if (g[1] < s[1]) next.push([g[1], s[1]]);
      });
      segs = next;
    });
    segs.forEach(function (s) {
      if (s[1] - s[0] < 0.02) return;
      if (horiz) mmWallLine(ctx, s[0], fixed, s[1], fixed, X, Z, u, wpx, opt);
      else mmWallLine(ctx, fixed, s[0], fixed, s[1], X, Z, u, wpx, opt);
    });
  }
  run(x0, x1, gaps.n, true, z0);
  run(x0, x1, gaps.s, true, z1);
  run(z0, z1, gaps.w, false, x0);
  run(z0, z1, gaps.e, false, x1);
}

/* 지붕 건물(마을) — 따뜻한 목조 지붕 + 석재 테두리 + 용마루 */
function mmBuilding(ctx, x, z, w, d, X, Z, u, opt) {
  opt = opt || {};
  var x0 = X(x - w / 2), x1 = X(x + w / 2), z0 = Z(z - d / 2), z1 = Z(z + d / 2);
  var ww = x1 - x0, hh = z1 - z0, rr = Math.max(1.5, 2.4 * u);
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.38)';
  mmRoundRect(ctx, x0 + 1.6 * u, z0 + 2.4 * u, ww, hh, rr); ctx.fill();
  var g = ctx.createLinearGradient(x0, z0, x0, z1);
  g.addColorStop(0, opt.c0 || 'rgba(156,108,66,.90)');
  g.addColorStop(0.52, opt.c1 || 'rgba(112,76,46,.90)');
  g.addColorStop(1, opt.c2 || 'rgba(60,40,26,.92)');
  ctx.fillStyle = g; mmRoundRect(ctx, x0, z0, ww, hh, rr); ctx.fill();
  ctx.lineWidth = Math.max(1.3, 1.7 * u); ctx.strokeStyle = 'rgba(8,6,4,.90)'; mmRoundRect(ctx, x0, z0, ww, hh, rr); ctx.stroke();
  ctx.lineWidth = Math.max(0.7, 0.9 * u); ctx.strokeStyle = 'rgba(226,208,168,.72)'; mmRoundRect(ctx, x0, z0, ww, hh, rr); ctx.stroke();
  /* 지붕 기왓골(세로) + 용마루 */
  ctx.beginPath();
  for (var t = 0.28; t < 0.92; t += 0.24) { ctx.moveTo(x0 + ww * t, z0 + 1.3 * u); ctx.lineTo(x0 + ww * t, z1 - 1.3 * u); }
  ctx.lineWidth = Math.max(0.7, 0.85 * u); ctx.strokeStyle = 'rgba(28,16,9,.42)'; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x0 + ww / 2, z0 + 1.1 * u); ctx.lineTo(x0 + ww / 2, z1 - 1.1 * u);
  ctx.lineWidth = Math.max(0.8, 1.0 * u); ctx.strokeStyle = 'rgba(255,232,190,.36)'; ctx.stroke();
  ctx.restore();
}

function mmTree(ctx, x, z, rWorld, X, Z, sc, u, kind) {
  var px = X(x), pz = Z(z);
  var r = Math.max(1.7 * u, rWorld * sc);
  if (px < -r || pz < -r || px > 1e9) return;
  ctx.save();
  ctx.beginPath(); ctx.arc(px + 0.7 * u, pz + 0.9 * u, r, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,.38)'; ctx.fill();
  ctx.beginPath(); ctx.arc(px, pz, r + Math.max(0.7, 0.9 * u), 0, Math.PI * 2); ctx.fillStyle = 'rgba(6,12,7,.80)'; ctx.fill();
  var g = ctx.createRadialGradient(px - r * 0.30, pz - r * 0.34, r * 0.12, px, pz, r);
  if (kind === 'oak') { g.addColorStop(0, '#9aae68'); g.addColorStop(0.55, '#5f7d4a'); g.addColorStop(1, '#2a3f26'); }
  else { g.addColorStop(0, '#86a270'); g.addColorStop(0.55, '#47664b'); g.addColorStop(1, '#1d3327'); }
  ctx.beginPath(); ctx.arc(px, pz, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
  if (r > 3.4 * u) {
    ctx.beginPath(); ctx.arc(px - r * 0.28, pz - r * 0.30, r * 0.42, 0, Math.PI * 2); ctx.fillStyle = 'rgba(214,232,178,.30)'; ctx.fill();
  }
  ctx.restore();
}

function mmFlame(ctx, px, pz, r, u) {
  ctx.save();
  var g = ctx.createRadialGradient(px, pz, r * 0.1, px, pz, r * 2.6);
  g.addColorStop(0, 'rgba(255,196,96,.62)'); g.addColorStop(0.5, 'rgba(255,150,60,.20)'); g.addColorStop(1, 'rgba(255,140,50,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, pz, r * 2.6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(px, pz - r * 1.35);
  ctx.quadraticCurveTo(px + r * 0.95, pz - r * 0.1, px + r * 0.52, pz + r * 0.62);
  ctx.quadraticCurveTo(px, pz + r * 1.05, px - r * 0.52, pz + r * 0.62);
  ctx.quadraticCurveTo(px - r * 0.95, pz - r * 0.1, px, pz - r * 1.35);
  var fg = ctx.createLinearGradient(px, pz - r * 1.4, px, pz + r);
  fg.addColorStop(0, '#fff0b0'); fg.addColorStop(0.45, '#ffb347'); fg.addColorStop(1, '#d2541e');
  ctx.fillStyle = fg; ctx.fill();
  ctx.lineWidth = Math.max(0.8, 0.9 * u); ctx.strokeStyle = 'rgba(40,16,6,.85)'; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(px, pz - r * 0.55);
  ctx.quadraticCurveTo(px + r * 0.42, pz + r * 0.1, px, pz + r * 0.66);
  ctx.quadraticCurveTo(px - r * 0.42, pz + r * 0.1, px, pz - r * 0.55);
  ctx.fillStyle = 'rgba(255,246,204,.82)'; ctx.fill();
  ctx.restore();
}

/* 오두막 실내 기준표 — act1_cabin_interior_darkengine.ROOM · ANCHORS · BED (6.5×5.5m)
 *  · 내벽 6.12×5.14 · 창(서벽) z −0.50..0.95 · 문(동벽) z 0.92..1.98 · 벽난로 (−1.95,−2.15) · 상자 (−0.15,−1.35)
 *  · 침대 x 1.645..3.005 · z −2.56..−0.04 · 식탁 (−1.98,1.58) · 러그 (0.18,0.44) 2.92×2.06 */
function mmCabinPlan(ctx, X, Z, sc, u, geo) {
  var rx0 = -3.06, rx1 = 3.06, rz0 = -2.57, rz1 = 2.57;
  var wallW = Math.max(3.1, 3.8 * u);
  /* 1) 바깥 흙마당 힌트 — 문 앞 흙길 + 풀숲 포인트 */
  mmRoad(ctx, [[3.1, 1.45], [4.6, 1.45], [5.3, 1.1]], 0.9, X, Z, sc, u, { min: 2.0 * u });
  var gr = seeded(5150), gi, gx, gz;
  for (gi = 0; gi < 36; gi++) {
    gx = -4.3 + gr() * 8.6; gz = -3.4 + gr() * 7.0;
    if (gx > rx0 - 0.28 && gx < rx1 + 0.28 && gz > rz0 - 0.28 && gz < rz1 + 0.28) continue;
    var px = X(gx), pz = Z(gz);
    /* 잔디 두돌 — 작은 풀숲 점(예전 큰 원 얼룩 제거) */
    ctx.beginPath(); ctx.ellipse(px, pz, (0.15 + gr() * 0.12) * sc, (0.07 + gr() * 0.05) * sc, gr() * 3.14, 0, Math.PI * 2);
    ctx.fillStyle = (gi % 3 === 0) ? 'rgba(108,132,82,.50)' : 'rgba(84,110,70,.36)'; ctx.fill();
  }
  /* 2) 마루 — 따뜻한 목판 + 판자 이음매 */
  var fx0 = X(rx0), fx1 = X(rx1), fz0 = Z(rz0), fz1 = Z(rz1);
  var fg = ctx.createLinearGradient(fx0, fz0, fx1, fz1);
  fg.addColorStop(0, 'rgba(126,96,64,.44)'); fg.addColorStop(0.55, 'rgba(94,70,48,.40)'); fg.addColorStop(1, 'rgba(62,45,30,.44)');
  ctx.fillStyle = fg; ctx.fillRect(fx0, fz0, fx1 - fx0, fz1 - fz0);
  ctx.save();
  ctx.beginPath(); ctx.rect(fx0, fz0, fx1 - fx0, fz1 - fz0); ctx.clip();
  ctx.beginPath();
  for (var bz = rz0 + 0.52; bz < rz1; bz += 0.52) { ctx.moveTo(fx0, Z(bz)); ctx.lineTo(fx1, Z(bz)); }
  ctx.lineWidth = Math.max(0.7, 0.8 * u); ctx.strokeStyle = 'rgba(22,14,8,.34)'; ctx.stroke();
  ctx.restore();
  /* 3) 러그 — 붉은 직조 윤곽 + 마름모 문양 */
  var rg = geo.rug || { x: 0.18, z: 0.44, w: 2.92, h: 2.06 };
  var gx0 = X(rg.x - rg.w / 2), gz0 = Z(rg.z - rg.h / 2), gw = rg.w * sc, gh = rg.h * sc;
  ctx.save();
  ctx.fillStyle = 'rgba(132,44,34,.34)'; mmRoundRect(ctx, gx0, gz0, gw, gh, 1.6 * u); ctx.fill();
  ctx.lineWidth = Math.max(0.8, 0.9 * u); ctx.strokeStyle = 'rgba(232,196,128,.46)'; mmRoundRect(ctx, gx0 + 1.4 * u, gz0 + 1.4 * u, gw - 2.8 * u, gh - 2.8 * u, 1.2 * u); ctx.stroke();
  var rcx = X(rg.x), rcz = Z(rg.z), dw = gw * 0.21, dh = gh * 0.26;
  ctx.beginPath(); ctx.moveTo(rcx, rcz - dh); ctx.lineTo(rcx + dw, rcz); ctx.lineTo(rcx, rcz + dh); ctx.lineTo(rcx - dw, rcz); ctx.closePath();
  ctx.strokeStyle = 'rgba(240,208,140,.50)'; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(rcx, rcz - dh * 0.45); ctx.lineTo(rcx + dw * 0.45, rcz); ctx.lineTo(rcx, rcz + dh * 0.45); ctx.lineTo(rcx - dw * 0.45, rcz); ctx.closePath();
  ctx.fillStyle = 'rgba(240,208,140,.36)'; ctx.fill();
  ctx.restore();
  /* 4) 벽난로 — 북벽 돌출 화덕 + 화염 글로우 */
  var hx = geo.hearthX != null ? geo.hearthX : -1.95, hz = geo.hearthZ != null ? geo.hearthZ : -2.15;
  var hw = 1.34, hd = 0.62;
  var hpx0 = X(hx - hw / 2), hpz0 = Z(-2.57), hpx1 = X(hx + hw / 2), hpz1 = Z(-2.57 + hd);
  ctx.save();
  var hg = ctx.createLinearGradient(hpx0, hpz0, hpx0, hpz1);
  hg.addColorStop(0, 'rgba(150,138,120,.88)'); hg.addColorStop(1, 'rgba(84,74,62,.90)');
  ctx.fillStyle = hg; mmRoundRect(ctx, hpx0, hpz0, hpx1 - hpx0, hpz1 - hpz0, 1.4 * u); ctx.fill();
  ctx.lineWidth = Math.max(1.1, 1.4 * u); ctx.strokeStyle = 'rgba(8,6,4,.88)'; ctx.stroke();
  ctx.lineWidth = Math.max(0.6, 0.8 * u); ctx.strokeStyle = 'rgba(240,226,192,.5)'; mmRoundRect(ctx, hpx0 + 1.2 * u, hpz0 + 1.2 * u, hpx1 - hpx0 - 2.4 * u, hpz1 - hpz0 - 2.4 * u, 1 * u); ctx.stroke();
  mmFlame(ctx, X(hx), Z(hz - 0.18), Math.max(2.4 * u, 0.34 * sc), u);
  ctx.restore();
  /* 5) 침대 — 머리판·베개·붉은 이불(대각 해칭) */
  var bx0 = X(1.645), bx1 = X(3.005), bz0 = Z(-2.56), bz1 = Z(-0.04);
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.35)'; mmRoundRect(ctx, bx0 + 1.2 * u, bz0 + 2 * u, bx1 - bx0, bz1 - bz0, 2 * u); ctx.fill();
  var bg = ctx.createLinearGradient(bx0, bz0, bx1, bz1);
  bg.addColorStop(0, 'rgba(196,180,150,.62)'); bg.addColorStop(0.3, 'rgba(150,132,104,.58)'); bg.addColorStop(1, 'rgba(104,80,58,.62)');
  ctx.fillStyle = bg; mmRoundRect(ctx, bx0, bz0, bx1 - bx0, bz1 - bz0, 2 * u); ctx.fill();
  ctx.lineWidth = Math.max(1.1, 1.35 * u); ctx.strokeStyle = 'rgba(8,6,4,.88)'; mmRoundRect(ctx, bx0, bz0, bx1 - bx0, bz1 - bz0, 2 * u); ctx.stroke();
  ctx.lineWidth = Math.max(0.6, 0.8 * u); ctx.strokeStyle = 'rgba(244,226,188,.60)'; mmRoundRect(ctx, bx0 + 1.1 * u, bz0 + 1.1 * u, bx1 - bx0 - 2.2 * u, bz1 - bz0 - 2.2 * u, 1.4 * u); ctx.stroke();
  /* 머리판 + 베개 */
  ctx.fillStyle = 'rgba(86,56,34,.86)'; ctx.fillRect(bx0, bz0, bx1 - bx0, Math.max(1.8 * u, 0.2 * sc));
  ctx.fillStyle = 'rgba(238,226,200,.66)'; mmRoundRect(ctx, X(2.325 - 0.48), Z(-2.28), 0.96 * sc, 0.5 * sc, 2.4 * u); ctx.fill();
  ctx.lineWidth = Math.max(0.7, 0.85 * u); ctx.strokeStyle = 'rgba(44,30,18,.72)'; mmRoundRect(ctx, X(2.325 - 0.48), Z(-2.28), 0.96 * sc, 0.5 * sc, 2.4 * u); ctx.stroke();
  /* 붉은 이불 — 대각 해칭 + 금선 두 줄 */
  ctx.save();
  ctx.beginPath(); ctx.rect(X(1.645), Z(-1.78), (3.005 - 1.645) * sc, (1.74) * sc); ctx.clip();
  ctx.beginPath();
  for (var dg = -4; dg < 8; dg++) { ctx.moveTo(bx0 + dg * 4 * u, Z(-1.78)); ctx.lineTo(bx0 + dg * 4 * u + 14 * u, Z(-0.04)); }
  ctx.lineWidth = Math.max(0.7, 0.8 * u); ctx.strokeStyle = 'rgba(146,40,32,.42)'; ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.moveTo(bx0 + 1.4 * u, Z(-1.4)); ctx.lineTo(bx1 - 1.4 * u, Z(-1.4)); ctx.moveTo(bx0 + 1.4 * u, Z(-0.72)); ctx.lineTo(bx1 - 1.4 * u, Z(-0.72));
  ctx.lineWidth = Math.max(0.7, 0.9 * u); ctx.strokeStyle = 'rgba(228,190,110,.55)'; ctx.stroke();
  ctx.restore();
  /* 6) 상자(유품) — 따뜻한 목판 + 금속 띠 + 자물쇠 (목표 다이아는 painter 가 그 위에) */
  var ch = geo.chest || { x: -0.15, z: -1.35 };
  var cx0 = X(ch.x - 0.5), cz0 = Z(ch.z - 0.31), cw = 1.0 * sc, chh = 0.62 * sc;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.36)'; mmRoundRect(ctx, cx0 + 1.2 * u, cz0 + 1.8 * u, cw, chh, 1.6 * u); ctx.fill();
  var cg = ctx.createLinearGradient(cx0, cz0, cx0, cz0 + chh);
  cg.addColorStop(0, 'rgba(178,128,72,.95)'); cg.addColorStop(0.55, 'rgba(130,88,48,.95)'); cg.addColorStop(1, 'rgba(76,50,28,.95)');
  ctx.fillStyle = cg; mmRoundRect(ctx, cx0, cz0, cw, chh, 1.6 * u); ctx.fill();
  ctx.lineWidth = Math.max(1.1, 1.35 * u); ctx.strokeStyle = 'rgba(8,6,4,.92)'; mmRoundRect(ctx, cx0, cz0, cw, chh, 1.6 * u); ctx.stroke();
  ctx.lineWidth = Math.max(0.6, 0.8 * u); ctx.strokeStyle = 'rgba(246,214,142,.78)'; mmRoundRect(ctx, cx0 + 1.1 * u, cz0 + 1.1 * u, cw - 2.2 * u, chh - 2.2 * u, 1.1 * u); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx0 + cw * 0.30, cz0); ctx.lineTo(cx0 + cw * 0.30, cz0 + chh); ctx.moveTo(cx0 + cw * 0.70, cz0); ctx.lineTo(cx0 + cw * 0.70, cz0 + chh);
  ctx.lineWidth = Math.max(0.7, 0.9 * u); ctx.strokeStyle = 'rgba(250,220,150,.55)'; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx0 + cw / 2, cz0 + chh * 0.56, Math.max(1.2 * u, 1.5 * u), 0, Math.PI * 2); ctx.fillStyle = '#f2d27e'; ctx.fill();
  ctx.restore();
  /* 7) 식탁 + 의자 + 촛불 */
  var tx = geo.tableX != null ? geo.tableX : -1.98, tz = geo.tableZ != null ? geo.tableZ : 1.58;
  var tw = 1.68 * sc, td = 0.78 * sc;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.34)'; mmRoundRect(ctx, X(tx - 0.84) + 1.2 * u, Z(tz - 0.39) + 1.8 * u, tw, td, 2.2 * u); ctx.fill();
  var tg = ctx.createLinearGradient(X(tx - 0.84), Z(tz - 0.39), X(tx - 0.84), Z(tz + 0.39));
  tg.addColorStop(0, 'rgba(160,118,74,.92)'); tg.addColorStop(1, 'rgba(92,64,40,.94)');
  ctx.fillStyle = tg; mmRoundRect(ctx, X(tx - 0.84), Z(tz - 0.39), tw, td, 2.2 * u); ctx.fill();
  ctx.lineWidth = Math.max(1.1, 1.3 * u); ctx.strokeStyle = 'rgba(8,6,4,.9)'; mmRoundRect(ctx, X(tx - 0.84), Z(tz - 0.39), tw, td, 2.2 * u); ctx.stroke();
  ctx.lineWidth = Math.max(0.6, 0.8 * u); ctx.strokeStyle = 'rgba(244,222,176,.56)'; mmRoundRect(ctx, X(tx - 0.84) + 1.1 * u, Z(tz - 0.39) + 1.1 * u, tw - 2.2 * u, td - 2.2 * u, 1.4 * u); ctx.stroke();
  /* 접시·양초 작은 점 */
  ctx.beginPath(); ctx.arc(X(tx - 0.3), Z(tz - 0.1), Math.max(1.1 * u, 1.3 * u), 0, Math.PI * 2); ctx.fillStyle = 'rgba(236,224,196,.8)'; ctx.fill();
  var px2 = X(tx + 0.04), pz2 = Z(tz + 0.06);
  var cgl = ctx.createRadialGradient(px2, pz2, 0.3, px2, pz2, 4.5 * u);
  cgl.addColorStop(0, 'rgba(255,224,140,.75)'); cgl.addColorStop(1, 'rgba(255,200,100,0)');
  ctx.fillStyle = cgl; ctx.beginPath(); ctx.arc(px2, pz2, 4.5 * u, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(px2, pz2, Math.max(1.0 * u, 1.2 * u), 0, Math.PI * 2); ctx.fillStyle = '#ffe9a8'; ctx.fill();
  /* 의자 2개 (남/북) */
  [tz - 0.86, tz + 0.86].forEach(function (szz) {
    ctx.beginPath(); ctx.arc(X(tx - 0.08), Z(szz), Math.max(2.0 * u, 0.27 * sc), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(120,86,54,.9)'; ctx.fill();
    ctx.lineWidth = Math.max(0.8, 1.0 * u); ctx.strokeStyle = 'rgba(8,6,4,.9)'; ctx.stroke();
  });
  ctx.restore();
  /* 8) 방 벽 — 동벽 문(0.92..1.98) · 서벽 창(−0.50..0.95) */
  var dSpan = (geo.door && geo.door.span) ? geo.door.span : 0.53;
  var dz = (geo.door && geo.door.z != null) ? geo.door.z : 1.45;
  mmWallRect(ctx, rx0, rz0, rx1, rz1, X, Z, u, { w: wallW, gaps: { e: [[dz - dSpan, dz + dSpan]], w: [[-0.50, 0.95]] }, step: 12 * u });
  /* 창 — 서벽 유리(하늘빛) + 창살 3개 */
  ctx.save();
  ctx.beginPath(); ctx.moveTo(X(rx0), Z(-0.50)); ctx.lineTo(X(rx0), Z(0.95));
  ctx.lineWidth = Math.max(1.8, 2.2 * u); ctx.strokeStyle = 'rgba(8,12,18,.85)'; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(X(rx0), Z(-0.50)); ctx.lineTo(X(rx0), Z(0.95));
  ctx.lineWidth = Math.max(1.1, 1.4 * u); ctx.strokeStyle = 'rgba(150,196,226,.86)'; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(X(rx0), Z(0.0)); ctx.lineTo(X(rx0), Z(0.0));
  for (var wz = -0.5 + 0.36; wz < 0.95; wz += 0.36) { ctx.moveTo(X(rx0) - 1.6 * u, Z(wz)); ctx.lineTo(X(rx0) + 1.6 * u, Z(wz)); }
  ctx.lineWidth = Math.max(0.7, 0.85 * u); ctx.strokeStyle = 'rgba(30,44,58,.85)'; ctx.stroke();
  ctx.restore();
  /* 문 — 문틀 기둥 + 안쪽으로 열린 문짝 + 여닫이 호 */
  ctx.save();
  var dpx = X(rx1), dpz0 = Z(dz - dSpan), dpz1 = Z(dz + dSpan);
  ctx.fillStyle = 'rgba(226,196,134,.92)';
  ctx.fillRect(dpx - 1.9 * u, dpz0 - 1.9 * u, 3.8 * u, 3.8 * u);
  ctx.fillRect(dpx - 1.9 * u, dpz1 - 1.9 * u, 3.8 * u, 3.8 * u);
  ctx.strokeStyle = 'rgba(8,6,4,.9)'; ctx.lineWidth = Math.max(0.8, 0.9 * u);
  ctx.strokeRect(dpx - 1.9 * u, dpz0 - 1.9 * u, 3.8 * u, 3.8 * u); ctx.strokeRect(dpx - 1.9 * u, dpz1 - 1.9 * u, 3.8 * u, 3.8 * u);
  /* 문짝(안쪽으로 90° 열림) — 경첩은 남쪽(dpz1) */
  var leafLen = (dpz1 - dpz0) * 0.96;
  ctx.beginPath(); ctx.moveTo(dpx, dpz1); ctx.lineTo(dpx - leafLen, dpz1);
  ctx.lineWidth = Math.max(1.6, 1.9 * u); ctx.strokeStyle = 'rgba(8,6,4,.88)'; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(dpx, dpz1); ctx.lineTo(dpx - leafLen, dpz1);
  ctx.lineWidth = Math.max(0.9, 1.1 * u); ctx.strokeStyle = 'rgba(226,190,120,.92)'; ctx.stroke();
  ctx.beginPath(); ctx.arc(dpx, dpz1, leafLen, Math.PI, Math.PI * 1.5);
  ctx.setLineDash([3 * u, 2.4 * u]); ctx.lineWidth = Math.max(0.7, 0.85 * u); ctx.strokeStyle = 'rgba(240,220,170,.6)'; ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

/* 촌장집 실내 — 8.0×6.8m(±3.74 × ±3.14) · 촌장 책상 · 동벽 문 */
function mmChiefPlan(ctx, X, Z, sc, u, geo) {
  var rx0 = -3.74, rx1 = 3.74, rz0 = -3.14, rz1 = 3.14;
  var wallW = Math.max(3.1, 3.8 * u);
  var fx0 = X(rx0), fx1 = X(rx1), fz0 = Z(rz0), fz1 = Z(rz1);
  var fg = ctx.createLinearGradient(fx0, fz0, fx1, fz1);
  fg.addColorStop(0, 'rgba(120,94,64,.42)'); fg.addColorStop(0.55, 'rgba(92,70,48,.38)'); fg.addColorStop(1, 'rgba(58,43,30,.42)');
  ctx.fillStyle = fg; ctx.fillRect(fx0, fz0, fx1 - fx0, fz1 - fz0);
  ctx.save();
  ctx.beginPath(); ctx.rect(fx0, fz0, fx1 - fx0, fz1 - fz0); ctx.clip();
  ctx.beginPath();
  for (var bz = rz0 + 0.55; bz < rz1; bz += 0.55) { ctx.moveTo(fx0, Z(bz)); ctx.lineTo(fx1, Z(bz)); }
  ctx.lineWidth = Math.max(0.7, 0.8 * u); ctx.strokeStyle = 'rgba(22,14,8,.32)'; ctx.stroke();
  ctx.restore();
  /* 책상(촌장 자리) + 의자 + 책·촛불 */
  var c = geo.chief || { x: 0.62, z: -2.60 };
  var dx0 = X(c.x - 1.05), dz0 = Z(c.z - 0.42), dw = 2.1 * sc, dh = 0.84 * sc;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.34)'; mmRoundRect(ctx, dx0 + 1.2 * u, dz0 + 1.8 * u, dw, dh, 2 * u); ctx.fill();
  var dg = ctx.createLinearGradient(dx0, dz0, dx0, dz0 + dh);
  dg.addColorStop(0, 'rgba(160,116,70,.94)'); dg.addColorStop(1, 'rgba(88,60,36,.95)');
  ctx.fillStyle = dg; mmRoundRect(ctx, dx0, dz0, dw, dh, 2 * u); ctx.fill();
  ctx.lineWidth = Math.max(1.1, 1.3 * u); ctx.strokeStyle = 'rgba(8,6,4,.9)'; mmRoundRect(ctx, dx0, dz0, dw, dh, 2 * u); ctx.stroke();
  ctx.lineWidth = Math.max(0.6, 0.8 * u); ctx.strokeStyle = 'rgba(246,224,178,.58)'; mmRoundRect(ctx, dx0 + 1.1 * u, dz0 + 1.1 * u, dw - 2.2 * u, dh - 2.2 * u, 1.3 * u); ctx.stroke();
  /* 책 · 편지 봉랍 */
  ctx.fillStyle = 'rgba(214,196,160,.86)'; ctx.fillRect(X(c.x + 0.18), Z(c.z - 0.16), 0.46 * sc, 0.30 * sc);
  ctx.strokeStyle = 'rgba(30,20,12,.8)'; ctx.lineWidth = Math.max(0.6, 0.7 * u); ctx.strokeRect(X(c.x + 0.18), Z(c.z - 0.16), 0.46 * sc, 0.30 * sc);
  var spx = X(c.x - 0.55), spz = Z(c.z - 0.05);
  ctx.beginPath(); ctx.arc(spx, spz, Math.max(1.1 * u, 1.4 * u), 0, Math.PI * 2); ctx.fillStyle = '#ffe9a8'; ctx.fill();
  ctx.beginPath(); ctx.arc(X(c.x), Z(c.z + 0.72), Math.max(2.2 * u, 0.3 * sc), 0, Math.PI * 2); ctx.fillStyle = 'rgba(120,86,54,.9)'; ctx.fill();
  ctx.lineWidth = Math.max(0.8, 1.0 * u); ctx.strokeStyle = 'rgba(8,6,4,.9)'; ctx.stroke();
  /* 북벽 책장 2개 */
  [[-3.05, -1.75], [-1.45, -0.25]].forEach(function (r) {
    var sx = X(r[0]), sz = Z(-3.10), sw = (r[1] - r[0]) * sc, sh = 0.44 * sc;
    ctx.fillStyle = 'rgba(102,70,42,.9)'; mmRoundRect(ctx, sx, sz, sw, sh, 1.2 * u); ctx.fill();
    ctx.lineWidth = Math.max(0.9, 1.1 * u); ctx.strokeStyle = 'rgba(8,6,4,.9)'; mmRoundRect(ctx, sx, sz, sw, sh, 1.2 * u); ctx.stroke();
    ctx.beginPath(); for (var bx = sx + sw * 0.2; bx < sx + sw - 1.5 * u; bx += Math.max(2.2 * u, sw * 0.12)) { ctx.moveTo(bx, sz + 1.2 * u); ctx.lineTo(bx, sz + sh - 1.2 * u); }
    ctx.lineWidth = Math.max(0.6, 0.75 * u); ctx.strokeStyle = 'rgba(232,208,160,.42)'; ctx.stroke();
  });
  ctx.restore();
  /* 벽 + 동벽 문(1.515 ±0.55) */
  var dz = (geo.door && geo.door.z != null) ? geo.door.z : 1.515;
  mmWallRect(ctx, rx0, rz0, rx1, rz1, X, Z, u, { w: wallW, gaps: { e: [[dz - 0.56, dz + 0.56]] }, step: 12 * u });
  ctx.save();
  var dpx = X(rx1), dpz0 = Z(dz - 0.56), dpz1 = Z(dz + 0.56);
  ctx.fillStyle = 'rgba(226,196,134,.92)';
  ctx.fillRect(dpx - 1.9 * u, dpz0 - 1.9 * u, 3.8 * u, 3.8 * u); ctx.fillRect(dpx - 1.9 * u, dpz1 - 1.9 * u, 3.8 * u, 3.8 * u);
  ctx.strokeStyle = 'rgba(8,6,4,.9)'; ctx.lineWidth = Math.max(0.8, 0.9 * u);
  ctx.strokeRect(dpx - 1.9 * u, dpz0 - 1.9 * u, 3.8 * u, 3.8 * u); ctx.strokeRect(dpx - 1.9 * u, dpz1 - 1.9 * u, 3.8 * u, 3.8 * u);
  ctx.restore();
}

/* 마을 야외 — 조약돌 광장 · 흙길 · 개울 · 오두막/대장간/촌장집 · 우물 · 모닥불 · 동쪽 성문 · 나무 */
function mmVillagePlan(ctx, X, Z, sc, u, geo) {
  var S = 1e9;
  /* 1) 개울 (남서쪽) */
  mmWater(ctx, [[-35, 21], [-27, 24], [-18, 27], [-11, 33], [-5, 43], [-1, 52]], 3.1, X, Z, sc, u);
  /* 2) 광장 — 조약돌 원반 + 동심 고리 + 자갈 점 */
  var pl = geo.plaza || { x: 0, z: 0.5, r: 12.5 };
  var pcx = X(pl.x), pcz = Z(pl.z), pr = pl.r * sc;
  if (pr > 2) {
    ctx.save();
    ctx.beginPath(); ctx.arc(pcx, pcz, pr, 0, Math.PI * 2);
    var pg = ctx.createRadialGradient(pcx - pr * 0.3, pcz - pr * 0.34, pr * 0.08, pcx, pcz, pr);
    pg.addColorStop(0, 'rgba(208,190,150,.80)'); pg.addColorStop(0.62, 'rgba(156,138,102,.74)'); pg.addColorStop(1, 'rgba(104,90,66,.72)');
    ctx.fillStyle = pg; ctx.fill();
    ctx.lineWidth = Math.max(1.4, 2.0 * u); ctx.strokeStyle = 'rgba(8,6,4,.86)'; ctx.stroke();
    ctx.lineWidth = Math.max(0.7, 0.95 * u); ctx.strokeStyle = 'rgba(250,232,190,.55)'; ctx.beginPath(); ctx.arc(pcx, pcz, pr - 1.4 * u, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(pcx, pcz, pr * 0.68, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(40,28,14,.42)'; ctx.stroke();
    ctx.beginPath(); ctx.arc(pcx, pcz, pr * 0.38, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(250,232,190,.36)'; ctx.stroke();
    var sr = seeded(404);
    for (var i = 0; i < 54; i++) {
      var a = sr() * Math.PI * 2, rr = Math.sqrt(sr()) * pr * 0.9;
      ctx.beginPath(); ctx.arc(pcx + Math.cos(a) * rr, pcz + Math.sin(a) * rr, (0.6 + sr() * 1.0) * u, 0, Math.PI * 2);
      ctx.fillStyle = (i % 4 === 0) ? 'rgba(255,244,214,.36)' : 'rgba(28,20,10,.34)'; ctx.fill();
    }
    ctx.restore();
  }
  /* 3) 흙길 — 오두막 문 → 광장 → 동쪽 문, 갈래(대장간·촌장집·우물) */
  if (geo.road) mmRoad(ctx, geo.road, 2.9, X, Z, sc, u);
  if (geo.toForge) mmRoad(ctx, geo.toForge, 1.9, X, Z, sc, u);
  if (geo.toChief) mmRoad(ctx, geo.toChief, 1.9, X, Z, sc, u);
  if (geo.toWell) mmRoad(ctx, geo.toWell, 1.5, X, Z, sc, u);
  /* 4) 건물들 */
  if (geo.cabin) mmBuilding(ctx, geo.cabin.x, geo.cabin.z, 6.6, 5.8, X, Z, u);
  if (geo.forge) {
    mmBuilding(ctx, geo.forge.x, geo.forge.z, 5.8, 4.8, X, Z, u, { c0: 'rgba(130,104,84,.92)', c1: 'rgba(92,70,56,.92)', c2: 'rgba(48,34,28,.94)' });
    mmFlame(ctx, X(geo.forge.x + 0.4), Z(geo.forge.z - 1.2), Math.max(2.2 * u, 0.42 * sc), u);
  }
  if (geo.chief) mmBuilding(ctx, geo.chief.x, geo.chief.z, 5.4, 4.3, X, Z, u, { c0: 'rgba(150,112,72,.92)', c1: 'rgba(106,76,48,.92)', c2: 'rgba(56,38,26,.94)' });
  /* 5) 우물 — 원형 돌테 + 물빛 */
  if (geo.well) {
    var wx = X(geo.well.x), wz = Z(geo.well.z), wr = Math.max(3.2 * u, 1.5 * sc);
    ctx.save();
    ctx.beginPath(); ctx.arc(wx, wz, wr + Math.max(1.4, 1.8 * u), 0, Math.PI * 2); ctx.fillStyle = 'rgba(8,6,4,.88)'; ctx.fill();
    ctx.beginPath(); ctx.arc(wx, wz, wr, 0, Math.PI * 2); ctx.fillStyle = 'rgba(206,196,172,.92)'; ctx.fill();
    ctx.beginPath(); ctx.arc(wx, wz, wr * 0.62, 0, Math.PI * 2);
    var wg = ctx.createRadialGradient(wx - wr * 0.2, wz - wr * 0.2, 0.4, wx, wz, wr * 0.62);
    wg.addColorStop(0, '#9ad2f0'); wg.addColorStop(1, '#2e6a94');
    ctx.fillStyle = wg; ctx.fill();
    ctx.lineWidth = Math.max(0.7, 0.9 * u); ctx.strokeStyle = 'rgba(8,14,20,.85)'; ctx.stroke();
    ctx.restore();
  }
  /* 6) 모닥불(여신 성소 곁) */
  if (geo.campfire) mmFlame(ctx, X(geo.campfire.x), Z(geo.campfire.z), Math.max(2.6 * u, 0.45 * sc), u);
  /* 7) 동쪽 성문 — 문주 2개 + 바깥 울타리 */
  if (geo.eastGate) {
    var g = geo.eastGate, gx = X(g.x), gz = Z(g.z), nx = -g.dirZ, nz = g.dirX;
    var hw = (g.halfW || 2.15);
    ctx.save();
    for (var sg = -1; sg <= 1; sg += 2) {
      var postX = X(g.x + nx * hw * sg), postZ = Z(g.z + nz * hw * sg);
      var esX = X(g.x + nx * (hw + 2.6) * sg), esZ = Z(g.z + nz * (hw + 2.6) * sg);
      mmWallLine(ctx, g.x + nx * hw * sg, g.z + nz * hw * sg, g.x + nx * (hw + 2.4) * sg, g.z + nz * (hw + 2.4) * sg, X, Z, u, Math.max(2.4, 2.8 * u), { joints: false });
      ctx.fillStyle = 'rgba(242,214,150,.95)';
      var ps = Math.max(2.6, 3.0 * u);
      ctx.fillRect(postX - ps, postZ - ps, ps * 2, ps * 2);
      ctx.strokeStyle = 'rgba(8,6,4,.92)'; ctx.lineWidth = Math.max(0.8, 0.9 * u); ctx.strokeRect(postX - ps, postZ - ps, ps * 2, ps * 2);
    }
    /* 문 앞 통과선 (점선) */
    ctx.beginPath(); ctx.moveTo(X(g.x + nx * hw), Z(g.z + nz * hw)); ctx.lineTo(X(g.x - nx * hw), Z(g.z - nz * hw));
    ctx.setLineDash([3 * u, 2.6 * u]); ctx.lineWidth = Math.max(0.8, 1.0 * u); ctx.strokeStyle = 'rgba(246,224,166,.55)'; ctx.stroke(); ctx.setLineDash([]);
    ctx.restore();
  }
  /* 8) 마을 나무 — 시드 고정, 광장·길·건물 자리를 비운다 */
  var tr = seeded(771), placed = [];
  function nearXZ(x, z, list, r) {
    for (var i = 0; i < list.length; i++) if (Math.hypot(x - list[i], z - list[i + 1]) < r) return true;
    return false;
  }
  var avoid = [[pl.x, pl.z, pl.r + 4.5]];
  if (geo.cabin) avoid.push([geo.cabin.x, geo.cabin.z, 6.0]);
  if (geo.forge) avoid.push([geo.forge.x, geo.forge.z, 5.4]);
  if (geo.chief) avoid.push([geo.chief.x, geo.chief.z, 5.2]);
  if (geo.well) avoid.push([geo.well.x, geo.well.z, 3.2]);
  var roadPts = geo.road || [];
  for (var n = 0; n < 120 && placed.length < 46; n++) {
    var tx = -32 + tr() * 64, tz = -30 + tr() * 56;
    var ok = true;
    for (var a2 = 0; a2 < avoid.length; a2++) if (Math.hypot(tx - avoid[a2][0], tz - avoid[a2][1]) < avoid[a2][2]) { ok = false; break; }
    if (!ok) continue;
    if (nearXZ(tx, tz, roadPts, 4.4)) continue;
    if (placed.length && nearXZ(tx, tz, placed, 3.6)) continue;
    placed.push(tx, tz);
    mmTree(ctx, tx, tz, 1.25 + tr() * 0.7, X, Z, sc, u, tr() > 0.5 ? 'pine' : 'oak');
  }
}

/* 동쪽 초보 사냥터 — 초원 입구 · 소나무 숲 언덕 · 낡은 망루 폐허 (2.6..133 × −30..28) */
function mmEastPlan(ctx, X, Z, sc, u, geo) {
  /* 구역 띠 — 은은한 초원·숲·폐허 바탕 톤 */
  var b = geo.bounds || { minX: 2.6, maxX: 133, minZ: -30, maxZ: 28 };
  var splits = geo.zoneSplit || [46, 92];
  var band = [['rgba(108,128,84,.16)', b.minX, splits[0]], ['rgba(72,102,82,.18)', splits[0], splits[1]], ['rgba(120,116,108,.16)', splits[1], b.maxX]];
  band.forEach(function (bd) {
    ctx.fillStyle = bd[0]; ctx.fillRect(X(bd[1]), Z(b.minZ + 4), (bd[2] - bd[1]) * sc, (b.maxZ - b.minZ - 8) * sc);
  });
  /* 구역 경계 점선 */
  ctx.save(); ctx.setLineDash([4 * u, 4 * u]); ctx.lineWidth = Math.max(0.7, 0.9 * u); ctx.strokeStyle = 'rgba(236,222,190,.38)';
  splits.forEach(function (sx) { ctx.beginPath(); ctx.moveTo(X(sx), Z(b.minZ + 4)); ctx.lineTo(X(sx), Z(b.maxZ - 4)); ctx.stroke(); });
  ctx.restore();
  /* 구역 외곽 울타리(초원 능선) — 둥근 점선 경계 */
  ctx.save(); ctx.setLineDash([5 * u, 4 * u]); ctx.lineWidth = Math.max(0.8, 1.0 * u); ctx.strokeStyle = 'rgba(232,218,186,.34)';
  mmRoundRect(ctx, X(b.minX + 0.6), Z(b.minZ + 3.5), (b.maxX - b.minX - 1.2) * sc, (b.maxZ - b.minZ - 7) * sc, 7 * u); ctx.stroke(); ctx.restore();
  /* 개울 + 나무다리 */
  if (geo.stream) mmWater(ctx, geo.stream, 3.2, X, Z, sc, u);
  if (geo.bridge) {
    var br = geo.bridge, bx0 = X(br.x - br.len / 2), bx1 = X(br.x + br.len / 2), bz0 = Z(br.z - br.width / 2), bz1 = Z(br.z + br.width / 2);
    ctx.fillStyle = 'rgba(176,132,84,.95)'; ctx.fillRect(bx0, bz0, bx1 - bx0, bz1 - bz0);
    ctx.strokeStyle = 'rgba(8,6,4,.9)'; ctx.lineWidth = Math.max(1.0, 1.2 * u); ctx.strokeRect(bx0, bz0, bx1 - bx0, bz1 - bz0);
    ctx.beginPath(); for (var px = bx0 + 2 * u; px < bx1; px += Math.max(2.4 * u, 0.6 * sc)) { ctx.moveTo(px, bz0); ctx.lineTo(px, bz1); }
    ctx.lineWidth = Math.max(0.6, 0.7 * u); ctx.strokeStyle = 'rgba(40,24,12,.6)'; ctx.stroke();
  }
  /* 순례길 + 야영지 갈래길 */
  if (geo.path) mmRoad(ctx, geo.path, 2.9, X, Z, sc, u);
  if (geo.spur) mmRoad(ctx, geo.spur, 1.8, X, Z, sc, u);
  /* 나무들 — LAYOUT.trees (소나무·참나무) */
  if (geo.trees) for (var i = 0; i < geo.trees.length; i++) { var t = geo.trees[i]; mmTree(ctx, t.x, t.z, t.species === 'oak' ? 2.0 : 1.6, X, Z, sc, u, t.species); }
  /* 야영지 — 안전지대 링 + 모닥불 + 천막 */
  if (geo.camp) {
    ctx.save(); ctx.beginPath(); ctx.arc(X(geo.camp.x), Z(geo.camp.z), 7.4 * sc, 0, Math.PI * 2);
    ctx.setLineDash([3.4 * u, 3.2 * u]); ctx.lineWidth = Math.max(0.8, 0.95 * u); ctx.strokeStyle = 'rgba(246,220,150,.46)'; ctx.stroke(); ctx.restore();
    mmFlame(ctx, X(geo.camp.x), Z(geo.camp.z), Math.max(2.6 * u, 0.9 * sc), u);
  }
  if (geo.tent) {
    var tx = X(geo.tent.x), tz = Z(geo.tent.z), ts = Math.max(3 * u, 2.2 * sc);
    ctx.save(); ctx.beginPath(); ctx.moveTo(tx, tz - ts); ctx.lineTo(tx + ts, tz + ts * 0.8); ctx.lineTo(tx - ts, tz + ts * 0.8); ctx.closePath();
    ctx.fillStyle = 'rgba(140,96,60,.86)'; ctx.fill(); ctx.lineWidth = Math.max(0.9, 1.1 * u); ctx.strokeStyle = 'rgba(8,6,4,.9)'; ctx.stroke(); ctx.restore();
  }
  /* 망루 폐허 — 원형 석조 탑 + 성벽 아치 + 기둥·화로 */
  if (geo.tower) {
    var twx = X(geo.tower.x), twz = Z(geo.tower.z), twr = Math.max(5 * u, geo.tower.r * sc);
    ctx.save();
    ctx.beginPath(); ctx.arc(twx, twz, twr + Math.max(1.6, 2.2 * u), 0, Math.PI * 2); ctx.fillStyle = 'rgba(8,6,4,.88)'; ctx.fill();
    ctx.beginPath(); ctx.arc(twx, twz, twr, 0, Math.PI * 2); ctx.fillStyle = 'rgba(198,188,166,.92)'; ctx.fill();
    ctx.beginPath(); ctx.arc(twx, twz, twr * 0.58, 0, Math.PI * 2); ctx.fillStyle = 'rgba(70,62,54,.92)'; ctx.fill();
    ctx.lineWidth = Math.max(0.7, 0.9 * u); ctx.strokeStyle = 'rgba(250,238,208,.55)'; ctx.stroke();
    /* 흉벽 눈금 8개 */
    ctx.beginPath();
    for (var k = 0; k < 8; k++) { var a = k * Math.PI / 4; ctx.moveTo(twx + Math.cos(a) * twr * 0.66, twz + Math.sin(a) * twr * 0.66); ctx.lineTo(twx + Math.cos(a) * twr * 0.98, twz + Math.sin(a) * twr * 0.98); }
    ctx.lineWidth = Math.max(0.8, 1.0 * u); ctx.strokeStyle = 'rgba(24,18,12,.72)'; ctx.stroke();
    ctx.restore();
  }
  if (geo.arch) {
    var ax = X(geo.arch.x), az0 = Z(geo.arch.z - (geo.arch.half || 2.2)), az1 = Z(geo.arch.z + (geo.arch.half || 2.2));
    var ps2 = Math.max(2.2, 2.6 * u);
    [az0, az1].forEach(function (az) {
      ctx.fillStyle = 'rgba(208,198,174,.95)'; ctx.fillRect(ax - ps2, az - ps2, ps2 * 2, ps2 * 2);
      ctx.strokeStyle = 'rgba(8,6,4,.9)'; ctx.lineWidth = Math.max(0.8, 1.0 * u); ctx.strokeRect(ax - ps2, az - ps2, ps2 * 2, ps2 * 2);
    });
  }
  if (geo.circles) {
    for (var ci = 0; ci < geo.circles.length; ci++) {
      var cc = geo.circles[ci], id = String(cc.id || '');
      if (id.indexOf('tower') === 0 || id.indexOf('arch') === 0 || id.indexOf('bridge') === 0 || id.indexOf('gate') === 0) continue;
      var qx = X(cc.x), qz = Z(cc.z), qr = Math.max(1.2 * u, (cc.r || 0.6) * sc * 0.8);
      var fire = id.indexOf('campfire') === 0 || id.indexOf('brazier') === 0;
      ctx.beginPath(); ctx.arc(qx, qz, qr + 0.8 * u, 0, Math.PI * 2); ctx.fillStyle = 'rgba(8,6,4,.82)'; ctx.fill();
      ctx.beginPath(); ctx.arc(qx, qz, qr, 0, Math.PI * 2); ctx.fillStyle = fire ? 'rgba(255,168,84,.95)' : 'rgba(196,186,164,.88)'; ctx.fill();
    }
  }
  /* 서쪽 성문·포탈 · 동쪽 망루 출구 */
  if (geo.gate) {
    var gx = X(geo.gate.x), gz = Z(geo.gate.z), gs = Math.max(2.4, 2.8 * u);
    ctx.save(); ctx.strokeStyle = 'rgba(246,224,166,.9)'; ctx.lineWidth = Math.max(1.0, 1.2 * u);
    ctx.beginPath(); ctx.moveTo(gx - gs, gz - gs); ctx.lineTo(gx + gs, gz - gs); ctx.moveTo(gx - gs, gz + gs); ctx.lineTo(gx + gs, gz + gs); ctx.stroke(); ctx.restore();
  }
  if (geo.portal) {
    var ptx = X(geo.portal.x), ptz = Z(geo.portal.z), prs = Math.max(1.8, 2.2 * u);
    ctx.save(); ctx.beginPath(); ctx.arc(ptx, ptz, prs, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(130,190,246,.92)'; ctx.lineWidth = Math.max(1.0, 1.2 * u); ctx.stroke();
    ctx.beginPath(); ctx.arc(ptx, ptz, prs * 0.45, 0, Math.PI * 2); ctx.fillStyle = 'rgba(150,204,250,.9)'; ctx.fill(); ctx.restore();
  }
}

/* 노을 가도 · 성문 언덕길 — 굽이치는 길 + 강줄기 + 야영지 + 성문 */
function mmRoadPlan(ctx, X, Z, sc, u, geo) {
  var b = geo.bounds || { minX: 2.6, maxX: 173, minZ: -30, maxZ: 30 };
  ctx.fillStyle = 'rgba(112,104,86,.14)'; ctx.fillRect(X(b.minX + 1), Z(b.minZ + 8), (b.maxX - b.minX - 2) * sc, (b.maxZ - b.minZ - 16) * sc);
  if (geo.river) mmWater(ctx, geo.river, 4.6, X, Z, sc, u);
  if (geo.path) mmRoad(ctx, geo.path, 3.2, X, Z, sc, u);
  (geo.camps || []).forEach(function (c) {
    ctx.save(); ctx.beginPath(); ctx.arc(X(c.x), Z(c.z), c.r * sc, 0, Math.PI * 2);
    ctx.setLineDash([3.4 * u, 3.2 * u]); ctx.lineWidth = Math.max(0.8, 0.95 * u); ctx.strokeStyle = 'rgba(246,220,150,.42)'; ctx.stroke(); ctx.restore();
    mmFlame(ctx, X(c.x), Z(c.z), Math.max(2.4 * u, 0.8 * sc), u);
  });
  if (geo.waypoint) {
    var wx = X(geo.waypoint.x), wz = Z(geo.waypoint.z), wr = Math.max(2.6, 3.0 * u);
    ctx.save(); ctx.translate(wx, wz); ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = 'rgba(140,196,250,.95)'; ctx.lineWidth = Math.max(1.0, 1.2 * u); ctx.strokeRect(-wr, -wr, wr * 2, wr * 2); ctx.restore();
  }
  if (geo.gate) {
    var gx = X(geo.gate.x), gz = Z(geo.gate.z), gs = Math.max(3.2, 3.6 * u);
    ctx.save(); ctx.fillStyle = 'rgba(222,196,132,.94)';
    ctx.fillRect(gx - gs, gz - gs * 2.2, gs * 0.7, gs * 4.4); ctx.fillRect(gx + gs * 0.3, gz - gs * 2.2, gs * 0.7, gs * 4.4);
    ctx.strokeStyle = 'rgba(8,6,4,.9)'; ctx.lineWidth = Math.max(0.8, 1.0 * u);
    ctx.strokeRect(gx - gs, gz - gs * 2.2, gs * 0.7, gs * 4.4); ctx.strokeRect(gx + gs * 0.3, gz - gs * 2.2, gs * 0.7, gs * 4.4); ctx.restore();
  }
  /* 길가 수목 — 시드 고정 */
  var tr = seeded(881), placed = [], path = geo.path || [];
  function nearP(x, z, list, r) { for (var i = 0; i < list.length; i++) if (Math.hypot(x - list[i][0], z - list[i][1]) < r) return true; return false; }
  for (var n = 0; n < 70 && placed.length < 26; n++) {
    var tx = b.minX + 4 + tr() * (b.maxX - b.minX - 8), tz = b.minZ + 4 + tr() * (b.maxZ - b.minZ - 8);
    if (nearP(tx, tz, path, 6.0)) continue;
    if (geo.river && nearP(tx, tz, geo.river, 5.0)) continue;
    if (placed.length && nearP(tx, tz, placed, 9.0)) continue;
    placed.push([tx, tz]);
    mmTree(ctx, tx, tz, 1.3 + tr() * 0.8, X, Z, sc, u, tr() > 0.5 ? 'pine' : 'oak');
  }
}

/* 여관 · 우물 지하 · 던전 — 석조 방 경계 + 계단·사물 윤곽 */
function mmRoomPlan(ctx, X, Z, sc, u, geo, kind) {
  var b = geo.bounds || { minX: -5, maxX: 5, minZ: -4, maxZ: 4 };
  var wallW = Math.max(3.0, 3.6 * u);
  ctx.fillStyle = 'rgba(78,86,96,.30)'; ctx.fillRect(X(b.minX), Z(b.minZ), (b.maxX - b.minX) * sc, (b.maxZ - b.minZ) * sc);
  /* 바닥 석판 격자 */
  ctx.save();
  ctx.beginPath(); ctx.rect(X(b.minX), Z(b.minZ), (b.maxX - b.minX) * sc, (b.maxZ - b.minZ) * sc); ctx.clip();
  ctx.beginPath();
  var step = 1.6;
  for (var gx = Math.ceil(b.minX / step) * step; gx < b.maxX; gx += step) { ctx.moveTo(X(gx), Z(b.minZ)); ctx.lineTo(X(gx), Z(b.maxZ)); }
  for (var gz = Math.ceil(b.minZ / step) * step; gz < b.maxZ; gz += step) { ctx.moveTo(X(b.minX), Z(gz)); ctx.lineTo(X(b.maxX), Z(gz)); }
  ctx.lineWidth = Math.max(0.6, 0.75 * u); ctx.strokeStyle = 'rgba(206,196,170,.16)'; ctx.stroke();
  ctx.restore();
  mmWallRect(ctx, b.minX + 0.15, b.minZ + 0.15, b.maxX - 0.15, b.maxZ - 0.15, X, Z, u, { w: wallW, step: 12 * u });
  function stairs(px, pz, wpx, hpx) { /* 계단 글리프 */
    var x0 = X(px), y0 = Z(pz), n = 5;
    ctx.save(); ctx.fillStyle = 'rgba(214,198,160,.86)';
    for (var i = 0; i < n; i++) ctx.fillRect(x0 - wpx / 2 + i * (wpx / n), y0 - hpx / 2 + i * (hpx / n), wpx / n * 0.86, hpx / n * 0.86);
    ctx.restore();
  }
  var g = geo.anchors || {};
  if (kind === 'inn') {
    if (geo.hatch) stairs(geo.hatch.x, geo.hatch.z, 7 * u, 7 * u);
    if (geo.exit) { var ex = X(geo.exit.x), ez = Z(geo.exit.z); ctx.fillStyle = 'rgba(242,214,150,.95)'; ctx.fillRect(ex - 2 * u, ez - 2 * u, 4 * u, 4 * u); }
  } else if (kind === 'well') {
    if (g.ladder) stairs(g.ladder.x, g.ladder.z, 6 * u, 6 * u);
    if (g.innStairs) stairs(g.innStairs.x, g.innStairs.z, 6 * u, 6 * u);
    if (g.chest) { var cx2 = X(g.chest.x), cz2 = Z(g.chest.z); ctx.fillStyle = 'rgba(176,128,72,.94)'; ctx.fillRect(cx2 - 2.6 * u, cz2 - 2.0 * u, 5.2 * u, 4.0 * u); ctx.strokeStyle = 'rgba(8,6,4,.9)'; ctx.lineWidth = Math.max(0.8, 0.9 * u); ctx.strokeRect(cx2 - 2.6 * u, cz2 - 2.0 * u, 5.2 * u, 4.0 * u); }
    if (g.ironDoor) { var ix = X(g.ironDoor.x), iz = Z(g.ironDoor.z); ctx.strokeStyle = 'rgba(150,196,250,.95)'; ctx.lineWidth = Math.max(1.2, 1.5 * u); ctx.strokeRect(ix - 2.4 * u, iz - 2.4 * u, 4.8 * u, 4.8 * u); }
  } else if (kind === 'dungeon' && geo.door) {
    var dx = X(geo.door.x), dz = Z(geo.door.z); ctx.fillStyle = 'rgba(150,196,250,.95)'; ctx.fillRect(dx - 2.4 * u, dz - 2.4 * u, 4.8 * u, 4.8 * u);
  }
}

/* 미니맵 지형 오버레이 진입점 — 본편 paintMinimap 이 scene 을 넘겨 호출 */
export function paintMinimapTerrain(ctx, S, scene) {
  if (!ctx || !scene || !scene.sc || !scene.geo) return;
  var c = scene.c, u = scene.u, sc = scene.sc, cx = scene.cx, cy = scene.cy;
  function X(x) { return c + (x - cx) * sc; }
  function Z(z) { return c + (z - cy) * sc; }
  var kind = scene.geo.kind || scene.mode;
  ctx.save();
  try {
    if (kind === 'cabin' || scene.mode === 'indoor') mmCabinPlan(ctx, X, Z, sc, u, scene.geo);
    else if (kind === 'chief' || scene.mode === 'chief') mmChiefPlan(ctx, X, Z, sc, u, scene.geo);
    else if (kind === 'village' || scene.mode === 'outdoor') mmVillagePlan(ctx, X, Z, sc, u, scene.geo);
    else if (kind === 'east' || scene.mode === 'east') mmEastPlan(ctx, X, Z, sc, u, scene.geo);
    else if (kind === 'road' || scene.mode === 'road') mmRoadPlan(ctx, X, Z, sc, u, scene.geo);
    else mmRoomPlan(ctx, X, Z, sc, u, scene.geo, scene.mode);
  } catch (e) {}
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
    /* 2026-12-29 — 좌상단: 시안에서 추출한 투명 PNG 금속 프레임(hud-topleft-frame.png) 한 장을 맨 위에 씌우고,
     *  그 구멍 뒤에 초상화(실제 주인공)·게이지 트랙/채색 텍스처를, 위에 숫자·Lv.1 텍스트를 % 좌표로 얹는다. */
    '<div class="hv3-status" data-hv3id="status">' +
      '<div class="hv3-lv" id="a1Emblem" aria-label="레벨">' +
        '<img class="hv3-lv__portrait" id="a1PortraitImg" alt="" draggable="false">' +
        '<span class="hv3-lv__vig" aria-hidden="true"></span>' +
        '<div class="hv3-bars">' +
          '<div class="hv3-bar hv3-bar--hp" id="barHp" role="progressbar" aria-label="체력" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100">' +
            '<div class="hv3-bar__inner"><i></i></div>' +
          '</div>' +
          '<div class="hv3-bar hv3-bar--mp" id="barMp" role="progressbar" aria-label="마나" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100">' +
            '<div class="hv3-bar__inner"><i></i></div>' +
          '</div>' +
        '</div>' +
        '<img class="hv3-lv__frame" id="a1LvFrame" src="' + HUD_TL_FRAME_SRC + '" alt="" aria-hidden="true" draggable="false">' +
        '<b class="hv3-bar__val hv3-bar__val--hp" id="hv3HpVal">100 / 100</b>' +
        '<b class="hv3-bar__val hv3-bar__val--mp" id="hv3MpVal">60 / 60</b>' +
        '<em id="txtHp" class="hv3-sr"></em><em id="txtMp" class="hv3-sr"></em>' +
        '<span class="hv3-lv__text" id="a1LvBadge">Lv.1</span>' +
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
    '<button type="button" class="hv3-cbtn hv3-cbtn--act is-hidden" id="tAct" data-hv3="interact" data-ctx="pray" aria-label="행동">' +
      lineSvg(INTERACT_ICON) +
      '<img class="hv3-act-medal" data-ctx="pray" data-on src="' + CTX_MEDAL.pray + '" alt="" aria-hidden="true" draggable="false">' +
      '<img class="hv3-act-medal" data-ctx="rest" src="' + CTX_MEDAL.rest + '" alt="" aria-hidden="true" draggable="false">' +
      '<img class="hv3-act-medal" data-ctx="talk" src="' + CTX_MEDAL.talk + '" alt="" aria-hidden="true" draggable="false">' +
      '<img class="hv3-act-medal" data-ctx="open" src="' + CTX_MEDAL.open + '" alt="" aria-hidden="true" draggable="false">' +
      '<img class="hv3-act-medal" data-ctx="move" src="' + CTX_MEDAL.move + '" alt="" aria-hidden="true" draggable="false">' +
      '<span class="hv3-cbtn__label" id="hv3ActLabel" aria-hidden="true"></span><span class="hv3-cbtn__cd" aria-hidden="true"></span>' +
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
  /* 좌상단 게이지 채색 텍스처 — 모듈 상대 경로(import.meta.url) 로 CSS 변수에 꽂는다 */
  dom.style.setProperty('--hv3-fill-hp', 'url("' + HUD_TL_FILL_HP + '")');
  dom.style.setProperty('--hv3-fill-mp', 'url("' + HUD_TL_FILL_MP + '")');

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
    atk: $('tAtk'), dodge: $('tDodge'), potHp: $('pBtnHp'), potMp: $('pBtnMp'), act: $('tAct'), actLabel: $('hv3ActLabel'), actMedals: dom.querySelectorAll('#tAct .hv3-act-medal'),
    exp: $('a1ExpBar'), expFill: dom.querySelector('#barExp > i'), txtExp: $('txtExp'),
    stick: $('a1Stick'), knob: $('a1StickKnob'), toast: $('hv3Toast'),
    buff: $('hv3Buff'), buffFg: $('hv3BuffFg'), buffPop: $('hv3BuffPop'), buffTime: $('hv3BuffTime'), buffName: $('hv3BuffName')
  };
  ['barHp', 'barMp'].forEach(function (id) {
    var n = $(id); n.querySelector('i').style.clipPath = 'inset(0 100% 0 0)';
  });
  ['barExp'].forEach(function (id) {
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
    gEl.innerHTML = '<span class="hv3-slotgrp__label" aria-hidden="true"><span class="hv3-slotgrp__pill"><i class="hv3-slotgrp__arrow">↓</i>' + g.label + '</span></span>' +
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
      /* #72+v2 원형 앤틱 골드 초상화 메달 — 2026-12-28 확정 시안 1:1 (74u · 4방향 다이아 세공 링 · 하단 Lv.1 명패) */
      m.lvD = Math.round(74 * u);
      m.lvBadgeH = Math.max(15, Math.round(m.lvD * 0.26));
      m.lvBadgeFont = Math.max(8, Math.round(m.lvD * 0.138 * 10) / 10);   /* Lv.1 명패 세리프 — 시안 실측 0.138D */
      m.lvBadgeOver = Math.round(m.lvBadgeH * 0.42);   /* 미니맵 상단 여백 계산용(시안 명패 돌출부) */
      m.barValFont = Math.max(11, Math.round(m.lvD * 0.194));    /* HP/MP 수치 세리프 — 시안 실측 0.194D */
      m.lvFont = m.barValFont;
      m.stLeft = Math.round(s.left + 24 * u);
      m.stTop = Math.round(s.top + 18 * u);
      m.barW = Math.round(m.lvD * (HUD_TL_TIPK - 1) + Math.round(m.lvD * 0.10));   /* 화살촉 끝까지 = 3.355 lvD (시안 실측) */
      m.hpH = Math.max(15, Math.round(m.lvD * 0.285)); /* 두께감 있는 루비 바 */
      m.mpH = Math.max(14, Math.round(m.lvD * 0.265));
      m.barGap = Math.max(3, Math.round(m.lvD * 0.085));
      m.mmSize = Math.round(160 * u);
      m.mmLeft = m.stLeft;
      m.mmTop = m.stTop + m.lvD + m.lvBadgeOver + Math.max(6, Math.min(10, Math.round(9 * u)));   /* Lv.1 명패 아래 6~10px 여백 */
      m.goldTop = Math.round(s.top + 23 * u);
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
      /* #72+v2 원형 앤틱 골드 초상화 메달 — 2026-12-28 확정 시안 1:1 (47k→60k, 얼굴 꽉 차게 + 링·징 확대) */
      m.lvD = Math.round(60 * k);
      m.lvBadgeH = Math.max(14, Math.round(m.lvD * 0.26));
      m.lvBadgeFont = Math.max(8, Math.round(m.lvD * 0.138 * 10) / 10);
      m.lvBadgeOver = Math.round(m.lvBadgeH * 0.42);
      m.barValFont = Math.max(10, Math.round(m.lvD * 0.194));
      m.lvFont = m.barValFont;
      m.stLeft = Math.round(s.left + 8 * k);
      m.stTop = Math.round(s.top + 8 * k);
      m.barW = Math.round(m.lvD * (HUD_TL_TIPK - 1) + Math.round(m.lvD * 0.10));   /* 화살촉 끝까지 = 3.355 lvD (시안 실측) */
      m.hpH = Math.round(Math.max(15, m.lvD * 0.285)); /* 60 → 17 — 두께감 있는 루비 바 */
      m.mpH = Math.round(Math.max(14, m.lvD * 0.265)); /* 60 → 16 */
      m.barGap = Math.max(3, Math.round(m.lvD * 0.085));
      m.mmSize = Math.round(102 * k);   /* 98 → 102 — 지형·벽선·문 윤곽이 읽히는 크기 */
      m.mmLeft = m.stLeft;
      m.mmTop = m.stTop + m.lvD + m.lvBadgeOver + Math.max(6, Math.min(10, Math.round(9 * k)));   /* Lv.1 명패 아래 6~10px 여백 */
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
      m.slotLabelFont = Math.max(9, Math.round(9 * k));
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

    /* ① 좌상단 — 확정 시안 추출 투명 PNG 금속 프레임(980×323) + 실시간 초상화·게이지·숫자·Lv.1 (2026-12-29)
     *    · stLeft/stTop = 메달 원(지름 lvD)의 좌상단 → 🐾 배지·가호 링 공식(getMetrics) 호환 유지.
     *    · 프레임 상자는 원 좌상단보다 (CX−R, CY−R) 시안px 만큼 왼쪽·위로 걸쳐 있다(장식 끝 여백). */
    var fsc = m.lvD / (2 * HUD_TL.R);
    m.stW = m.lvD * (HUD_TL.W / (2 * HUD_TL.R));
    m.stH = m.lvD * (HUD_TL.H / (2 * HUD_TL.R));
    els.status.style.left = (m.stLeft - (HUD_TL.CX - HUD_TL.R) * fsc).toFixed(2) + 'px';
    els.status.style.top = (m.stTop - (HUD_TL.CY - HUD_TL.R) * fsc).toFixed(2) + 'px';
    els.status.style.width = m.stW.toFixed(2) + 'px';
    els.status.style.height = m.stH.toFixed(2) + 'px';
    els.lv.style.setProperty('--lvbf', m.lvBadgeFont + 'px');
    if (els.hpVal) els.hpVal.style.fontSize = m.barValFont + 'px';
    if (els.mpVal) els.mpVal.style.fontSize = m.barValFont + 'px';

    /* ① 오른쪽 — #54 《등불의 가호》 원형 링 (HP/MP 바 끝에서 ~14px · 팝오버는 링 아래)
     *  2026-12-28 — 🐾 강아지 배지(48px · 바 끝 +14px)가 보이면 가호 링은 그 오른쪽으로 비켜 앉는다(겹침 0). */
    if (els.buff) {
      var bsz = m.buffSize;
      var dkBadgeOn = false;
      try { var dkEl = document.getElementById('dkBadge'); dkBadgeOn = !!(dkEl && !dkEl.classList.contains('dk-hidden')); } catch (eDk) {}
      var barsRightT = m.stLeft + m.lvD - Math.round(m.lvD * 0.10) + m.barW;
      var bl = dkBadgeOn
        ? Math.round(barsRightT + 14 + 48 + 10)          /* 🐾 배지(바 끝 +14 · 48px) 오른쪽 10px */
        : Math.round(barsRightT + Math.max(10, m.buffGap));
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
    els.barHp.querySelector('i').style.clipPath = 'inset(0 ' + ((1 - f) * 100).toFixed(2) + '% 0 0)';
    els.barHp.setAttribute('aria-valuenow', String(Math.round(f * 100)));
    els.txtHp.textContent = 'HP ' + Math.ceil(state.hp) + ' / ' + Math.ceil(state.maxHp);
    if (els.hpVal) els.hpVal.textContent = Math.ceil(state.hp) + ' / ' + Math.ceil(state.maxHp);
  }
  function renderMp() {
    var f = state.maxMp > 0 ? clamp(state.mp / state.maxMp, 0, 1) : 0;
    els.barMp.querySelector('i').style.clipPath = 'inset(0 ' + ((1 - f) * 100).toFixed(2) + '% 0 0)';
    els.barMp.setAttribute('aria-valuenow', String(Math.round(f * 100)));
    els.txtMp.textContent = 'MP ' + Math.floor(state.mp) + ' / ' + Math.ceil(state.maxMp);
    if (els.mpVal) els.mpVal.textContent = Math.floor(state.mp) + ' / ' + Math.ceil(state.maxMp);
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
    /* #84 상황별 실사 투명 PNG 메달리온 — 짧은 라벨(가호·쉬기·대화·열기·이동)에 맞는 메달로 교체.
     *  5종 img 를 한번에 로드해 두고 data-on 토글로 표시(live 중 src 교체 · 요청 끊김 0) */
    var mk = CTX_MEDAL_BY_LABEL[state.interactLabel] || 'open';
    if (act.getAttribute('data-ctx') !== mk) act.setAttribute('data-ctx', mk);
    var meds = els.actMedals || [];
    for (var mi = 0; mi < meds.length; mi++) meds[mi].toggleAttribute('data-on', meds[mi].getAttribute('data-ctx') === mk);
  }

  /* ── 조이스틱 (플로팅 · 평소 숨김 · 터치 지점에 떠오름) ── */
  function joyEngage(x, y, id) {
    if (joy.active || !metrics) return false;
    if (mtLocked()) { MT.blocked++; return false; }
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
    if (mtLocked()) return;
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

  /* #88⑤ (2026-12-29) 우상단 HUD 버튼 터치 관통 차단 — HUD/오버레이(가방·캐릭터 창·퀘스트·메뉴·스킬·지도·NPC 대화)의
   *  모든 터치는 조이스틱·카메라·월드 입력으로 새지 않는다. 모달이 열려 있으면 조이스틱 자체를 시작하지 않는다. */
  function isUiTarget(t) {
    if (!t || !t.closest) return false;
    if (t.closest('.hv3')) return true;   /* HUD v3 루트 내부(버튼·오버레이·팝오버 전부) */
    return !!t.closest('button, a, input, select, textarea, [role="dialog"], #a1Bag, #a1CharWin, #a1MenuPop, #a1Quests, #a1NpcTalk, #a1SkillBookPop, #a1RelicPop, #a1ItemPop, #a1LetterPop, #a1NotePop, #a1OrderPop, #a1Waypoint, #a1ArdenGate, #a1OpenReplay');
  }
  function overlayOpenNow() { return !!(skillsOpen || mapOpen); }
  /* ── 멀티터치(두 손가락 핀치/클로즈) 가드 — 2026-12-31 실기기 "양손 클로즈하면 왼쪽이 이동버튼이 나옴" ──
   *  · 활성 포인터/손가락이 2개 이상이 되는 순간 즉시 가상 조이스틱을 숨기고 이동 입력을 0 으로 되돌린다.
   *  · 한 손가락으로 줄어들어도 모든 손가락이 떼질 때까지( + 뗀 뒤 쿨다운 MT_COOLDOWN_MS) 제스처 락을 유지해
   *    남은 손가락·합성 마우스로 조이스틱이 다시 끼어들지 않는다. */
  var MT = { ptr: {}, count: 0, touches: 0, locked: false, lockUntil: 0, interrupts: 0, blocked: 0, lastAt: 0, lastReason: null };
  var MT_COOLDOWN_MS = 260;
  function mtNow() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }
  function mtInterrupt(reason) {
    var now = mtNow(), was = joy.active;
    if (joy.active) { try { joyRelease(); } catch (e) {} }
    if (!MT.locked || was) MT.interrupts++;
    MT.locked = true; MT.lockUntil = Math.max(MT.lockUntil, now + MT_COOLDOWN_MS);
    MT.lastAt = now; MT.lastReason = reason || 'multi';
  }
  function mtLocked() {
    var now = mtNow();
    if (MT.count >= 2 || MT.touches >= 2) return true;
    if (!MT.locked) return false;
    if (MT.count <= 0 && MT.touches <= 0 && now >= MT.lockUntil) { MT.locked = false; return false; }
    return true;
  }
  function mtDown(e) {
    if (!e || e.pointerType === 'mouse') return;
    var id = (e.pointerId != null) ? e.pointerId : 't';
    if (!MT.ptr[id]) { MT.ptr[id] = 1; MT.count++; }
    if (MT.count >= 2) mtInterrupt('pointerdown:' + MT.count);
  }
  function mtUp(e) {
    if (!e || e.pointerType === 'mouse') return;
    var id = (e.pointerId != null) ? e.pointerId : 't';
    if (MT.ptr[id]) { delete MT.ptr[id]; MT.count = Math.max(0, MT.count - 1); }
    if (MT.count <= 0) { MT.ptr = {}; MT.count = 0; if (MT.locked) MT.lockUntil = Math.max(MT.lockUntil, mtNow() + MT_COOLDOWN_MS); }
  }
  function onTouchMulti(e) {
    var n = (e && e.touches) ? e.touches.length : 0;
    MT.touches = n;
    if (n >= 2) mtInterrupt('touch:' + n);
    else if (n === 0 && MT.locked) MT.lockUntil = Math.max(MT.lockUntil, mtNow() + MT_COOLDOWN_MS);
  }
  function onPointerDown(e) {
    mtDown(e);
    if (e.pointerType === 'mouse' && !opt.pointerJoystick) return;
    if (joy.active) return;
    if (mtLocked()) { MT.blocked++; return; }   /* 두 손가락 핀치 중·직후 — 조이스틱 미개입 */
    if (overlayOpenNow()) return;   /* 스킬창·전체지도 모달 중에는 조이스틱 미개입 */
    var vw = window.innerWidth, vh = window.innerHeight;
    if (e.clientX > vw * (metrics && metrics.desk ? 0.42 : 0.5)) return;
    if (e.clientY < vh * 0.2) return;
    if (isUiTarget(e.target)) return;
    if (joyEngage(e.clientX, e.clientY, e.pointerId)) {
      if (e.cancelable) e.preventDefault();
    }
  }
  /* #88⑤ — HUD 버튼/오버레이에서 시작한 pointerdown · touchstart · click 이 document·window 로 버블되지 않게 차단 */
  ['pointerdown', 'touchstart', 'click'].forEach(function (type) {
    document.addEventListener(type, function (e) {
      if (!isUiTarget(e.target)) return;
      if (type === 'pointerdown' && typeof cb.onUiTap === 'function') { try { cb.onUiTap(); } catch (err2) {} }   /* #88⑤ HUD 탭 시각 기록 · 이동 취소 */
      try { e.stopPropagation(); } catch (err) {}
    }, type === 'touchstart' ? { passive: true } : false);
  });
  function notifyOverlayOpen(kind) {
    try { if (joy.active) joyRelease(); } catch (e0) {}
    if (typeof cb.onOverlayOpen === 'function') { try { cb.onOverlayOpen(kind || 'hud'); } catch (e) {} }
  }
  function releaseJoystick() { if (joy.active) joyRelease(); return true; }
  function onPointerMove(e) {
    if (!joy.active || e.pointerId !== joy.id) return;
    joyMove(e.clientX, e.clientY);
    if (e.cancelable) e.preventDefault();
  }
  function onPointerUp(e) {
    mtUp(e);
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
    notifyOverlayOpen('map');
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
    notifyOverlayOpen('skills');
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
  window.addEventListener('touchstart', onTouchMulti, { capture: true, passive: true });
  window.addEventListener('touchmove', onTouchMulti, { capture: true, passive: true });
  window.addEventListener('touchend', onTouchMulti, { capture: true, passive: true });
  window.addEventListener('touchcancel', onTouchMulti, { capture: true, passive: true });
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
    /* 지형 오버레이 — 본편 paintMinimap 이 실제 월드 좌표 변환·지형 데이터(scene)를 넘겨 호출 */
    drawMinimapTerrain: function (ctx, S, scene) { try { paintMinimapTerrain(ctx, S, scene); } catch (e) {} return api; },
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
        floating: els.stick.classList.contains('is-on'),
        touchLocked: mtLocked(), pointers: MT.count, touchPoints: MT.touches, mtInterrupts: MT.interrupts, mtBlocked: MT.blocked, mtLast: MT.lastReason
      };
    },
    mtState: function () { return { locked: mtLocked(), lockedRaw: MT.locked, pointers: MT.count, touches: MT.touches, interrupts: MT.interrupts, blocked: MT.blocked, cooldownMs: MT_COOLDOWN_MS, lastReason: MT.lastReason, lastAt: Math.round(MT.lastAt) }; },
    joyEngage: joyEngage,
    joyMove: joyMove,
    joyRelease: joyRelease,
    releaseJoystick: releaseJoystick,
    isModalOpen: overlayOpenNow,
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
      window.removeEventListener('touchstart', onTouchMulti, true);
      window.removeEventListener('touchmove', onTouchMulti, true);
      window.removeEventListener('touchend', onTouchMulti, true);
      window.removeEventListener('touchcancel', onTouchMulti, true);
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
