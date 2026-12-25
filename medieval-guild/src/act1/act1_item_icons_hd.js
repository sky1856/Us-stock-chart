/* ============================================================================
 * act1_item_icons_hd.js — 《꺼져가는 등불의 순례》 「A안 컬러 다크판타지」 아이템 · 상단 메뉴
 *   고급 인라인 SVG 아이콘 팩 + 6단계 희귀도 앤틱골드 프레임 CSS 모듈
 * ────────────────────────────────────────────────────────────────────────────
 * · 기준 시안: 박지훈 님 확정 가방 A안 (downloads/bag-ui-concept-a-diablo.png)
 *   — 어두운 흑금(黑金) 패널 위에 다층 <linearGradient>/<radialGradient> 로
 *     금속 하이라이트 · 림라이트 · 보석 글로우 · 바닥 그림자를 그린 입체 컬러 아이콘.
 * · 외부 CDN 0 · 외부 URL 0 · 이미지 파일 0 · 의존성 0 (정적 import 0, 순수 SVG 문자열 조립).
 * · 실행 중인 act1.html 은 이 PR 에서 건드리지 않는다(다음 배선 PR 에서 1줄 import).
 *
 * 공개 API (export):
 *   getItemIconSvg(id, opts)      아이템 아이콘 SVG (opts.frame=true → 희귀도 프레임 래퍼 마크업)
 *   getMenuIconSvg(id, opts)      상단 메뉴 아이콘 SVG (menu_bag · menu_skills · menu_quests · menu_rank · menu_settings)
 *   getSlotSilhouetteSvg(slotId)  빈 장비 슬롯 실루엣 (11슬롯 · currentColor)
 *   RARITY_STYLES                6단계 희귀도 기준표 (일반·고급·희귀·전설·유니크·유품)
 *   ICON_CATALOG                 아이템 아이콘 카탈로그 (동결 배열)
 *   MENU_ICON_CATALOG            상단 메뉴 아이콘 카탈로그 5종 (동결 배열)
 *   INJECT_RARITY_CSS            6단계 프레임 + 상단 메뉴 바 CSS 문자열 (인라인 주입용)
 *   (+ 보조: RARITY_ORDER · SLOT_IDS · resolveIconId · resolveRarityKey · validateIconCatalog ·
 *            injectRarityCss · listIconIds · getIconMeta · ICON_INDEX)
 *
 * opts (getItemIconSvg / getMenuIconSvg):
 *   size       px (8~1024, 기본 48)          idPrefix  gradient id 접두어(영문·숫자·_-)
 *   frame      true → <span class="hd-ico r-…"> 프레임 래퍼로 감싼다
 *   rarity     'common'|'uncommon'|'rare'|'legendary'|'unique'|'heirloom' 또는 한글(일반·고급·희귀·전설·유니크·유품)
 *   tier       1~5 (아버지의 유품 전용 · 5 또는 lv45:true → Lv 45 불꽃 오라 최종형)
 *   label      접근성 라벨(있으면 role="img" aria-label, 없으면 aria-hidden="true")
 *   className  추가 클래스(영문·숫자·공백·_- 만 허용)
 *   title      false 면 <title> 생략 (기본: 카탈로그 이름으로 <title> 포함)
 *
 * 미리보기: medieval-guild/icons-preview.html
 * QA:       node medieval-guild/qa/test_item_icons_hd.js
 * ========================================================================== */

export const MODULE_ID = 'act1_item_icons_hd';
export const MODULE_VERSION = '1.0.0';
export const ICON_VIEWBOX = '0 0 64 64';
export const ICON_BASE_SIZE = 48;
export const FALLBACK_ICON_ID = 'unknown_item';
export const RARITY_CSS_STYLE_ID = 'hd-icon-rarity-css';

/* ─────────────────────────────── SVG 미니 헬퍼 (순수 문자열) ─────────────────────────────── */

function stops(list) {
  let s = '';
  for (let i = 0; i < list.length; i++) {
    const st = list[i];
    s += '<stop offset="' + st[0] + '" stop-color="' + st[1] + '"';
    if (st.length > 2 && st[2] !== 1) s += ' stop-opacity="' + st[2] + '"';
    s += '/>';
  }
  return s;
}

/* linearGradient (objectBoundingBox 기준 좌표 0..1) */
function lg(id, x1, y1, x2, y2, list) {
  return '<linearGradient id="' + id + '" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '">' + stops(list) + '</linearGradient>';
}

/* radialGradient */
function rg(id, cx, cy, r, list, fx, fy) {
  let extra = '';
  if (fx !== undefined && fy !== undefined) extra = ' fx="' + fx + '" fy="' + fy + '"';
  return '<radialGradient id="' + id + '" cx="' + cx + '" cy="' + cy + '" r="' + r + '"' + extra + '>' + stops(list) + '</radialGradient>';
}

/* 4각 별 반짝임 (금속·보석 스파클) */
function sparkle(x, y, r, fill, op) {
  const k = r * 0.2;
  return '<path d="M' + x + ' ' + (y - r) + ' L' + (x + k) + ' ' + (y - k) + ' L' + (x + r) + ' ' + y +
    ' L' + (x + k) + ' ' + (y + k) + ' L' + x + ' ' + (y + r) + ' L' + (x - k) + ' ' + (y + k) +
    ' L' + (x - r) + ' ' + y + ' L' + (x - k) + ' ' + (y - k) + ' Z" fill="' + fill + '" opacity="' + (op === undefined ? 0.85 : op) + '"/>';
}

/* 다이아 반짝임 (가는 4각) */
function glint(x, y, r, fill, op) {
  const k = r * 0.16;
  return '<path d="M' + x + ' ' + (y - r) + ' L' + (x + k) + ' ' + (y - k) + ' L' + (x + r) + ' ' + y +
    ' L' + (x + k) + ' ' + (y + k) + ' L' + x + ' ' + (y + r) + ' L' + (x - k) + ' ' + (y + k) +
    ' L' + (x - r) + ' ' + y + ' L' + (x - k) + ' ' + (y - k) + ' Z" fill="' + fill + '" opacity="' + (op === undefined ? 0.9 : op) + '"/>';
}

/* 바닥 접지 그림자 (검정 타원) */
function ground(id, cx, cy, rx, ry) {
  return {
    d: rg(id, 0.5, 0.5, 0.5, [[0, '#040302', 0.72], [0.6, '#040302', 0.38], [1, '#040302', 0]]),
    b: '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="url(#' + id + ')"/>'
  };
}

/* 여러 조각을 묶어 반환 */
function join() {
  let o = '';
  for (let i = 0; i < arguments.length; i++) o += arguments[i] || '';
  return o;
}

/* 공용 팔레트 (A안 시안 채집 — 채도는 절제하고 금속 하이라이트로 입체감) */
export const ICON_PALETTE = Object.freeze({
  ink: '#140d08',
  steel: ['#f7fafc', '#cbd6e1', '#93a3b4', '#5d6d81', '#2c3745'],
  gold: ['#fff7d1', '#f4d27a', '#cf9f45', '#8a5f20', '#3f2909'],
  leather: ['#c9915a', '#93603a', '#5f3b21', '#331d0f'],
  wood: ['#c9a06a', '#93673c', '#5a3a21', '#2b1a0c'],
  purple: ['#dcbcff', '#a06be0', '#5f309b', '#2c124d'],
  ruby: ['#ffd5c9', '#ff6d58', '#c4201f', '#5a070c'],
  sapphire: ['#d6edff', '#6fadff', '#2859c9', '#0a1d59'],
  emerald: ['#d2ffea', '#4fe09c', '#168a5d', '#063a26'],
  flame: ['#fff9cd', '#ffc552', '#e3651c', '#7e2708']
});
/* ════════════════════════════════════════════════════════════════════════════
 * 1) 장비 슬롯 & 대표 아이템 (11슬롯 · 14아이콘)
 *    helm · cape · armor · gloves · boots · sword · staff · daggers · bow
 *    shield(보조) · belt · amulet · ring1 · ring2
 * ══════════════════════════════════════════════════════════════════════════ */
const SLOT_DRAWERS = {

  /* ── 투구 ── */
  helm: function (u) {
    const gs = ground(u + 'gs', 32, 59.5, 22, 4.2);
    const D = [
      gs.d,
      lg(u + 'dome', 0, 0, 1, 0, [[0, '#f3f8fc'], [0.16, '#c6d2de'], [0.5, '#8d9daf'], [0.8, '#4f5f73'], [1, '#28323f']]),
      lg(u + 'ridge', 0, 0, 1, 0, [[0, 'rgba(255,255,255,0.06)'], [0.4, '#f2f7fb'], [0.7, '#a3b4c6'], [1, 'rgba(20,28,38,0.10)']]),
      lg(u + 'goldH', 0, 0, 1, 0, [[0, '#fff6d2'], [0.4, '#f0c964'], [0.75, '#b5812c'], [1, '#6b4715']]),
      lg(u + 'goldV', 0, 0, 0, 1, [[0, '#fff3c2'], [0.4, '#e8bd58'], [1, '#6b4715']]),
      rg(u + 'rub', 0.5, 0.5, 0.5, [[0, '#ffd2c4'], [0.35, '#ff6f57'], [0.75, '#b81c1c'], [1, '#4d0509']], 0.35, 0.3),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#bfe0ff', 0.30], [1, '#bfe0ff', 0]]),
      rg(u + 'cheek', 0.4, 0.3, 0.7, [[0, '#ffffff', 0.30], [0.6, '#ffffff', 0.05], [1, '#ffffff', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="30" rx="27" ry="26" fill="url(#${u}glow)"/>
      <path d="M29.2 8.8 C29.8 5.6 31.2 4.2 32 4.2 C32.8 4.2 34.2 5.6 34.8 8.8 L35.2 11.4 L28.8 11.4 Z" fill="url(#${u}goldV)" stroke="#3d2709" stroke-width="1" stroke-linejoin="round"/>
      <path d="M30.6 8.4 C31 6.4 31.6 5.6 32 5.6 C32.4 5.6 33 6.4 33.4 8.4" fill="none" stroke="#fff6d0" stroke-width=".8" stroke-linecap="round" opacity=".8"/>
      <path d="M11.5 31 C11.5 17.4 20.6 8.4 32 8.4 C43.4 8.4 52.5 17.4 52.5 31 L52.5 43.5 C52.5 50 47.5 55.6 40.5 57.6 L32 60 L23.5 57.6 C16.5 55.6 11.5 50 11.5 43.5 Z" fill="url(#${u}dome)" stroke="#15100b" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M32 9.2 C43.2 9.2 52 17.8 52 31 L52 43.5 C52 50 47 55.2 40.2 57.2 L32 59.4 Z" fill="#0e1620" opacity=".36"/>
      <path d="M13.8 43.5 C13.8 33 17.4 22.4 26.4 15.2 C19.6 21 15.4 30 15.4 40 Z" fill="url(#${u}cheek)"/>
      <path d="M29.4 8.8 C30.6 8.5 33.4 8.5 34.6 8.8 L35 31 L35 37 L29 37 L29 31 Z" fill="url(#${u}ridge)" opacity=".9"/>
      <path d="M32 9.6 L32 54" stroke="#f7fbff" stroke-width="1" opacity=".55"/>
      <path d="M12.4 29.6 C19 26.6 25 25.6 32 25.6 C39 25.6 45 26.6 51.6 29.6 L51.6 34.8 C45 31.6 39 30.6 32 30.6 C25 30.6 19 31.6 12.4 34.8 Z" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M14.8 30.4 C20.4 28.2 25.8 27.4 32 27.4 C38.2 27.4 43.6 28.2 49.2 30.4" fill="none" stroke="#fff9df" stroke-width="1" opacity=".75" stroke-linecap="round"/>
      <circle cx="17.4" cy="31.8" r="1.05" fill="#7a5216"/><circle cx="17" cy="31.4" r=".45" fill="#fff3c2"/>
      <circle cx="24" cy="29.8" r="1.05" fill="#7a5216"/><circle cx="23.6" cy="29.4" r=".45" fill="#fff3c2"/>
      <circle cx="32" cy="29" r="1.4" fill="url(#${u}rub)" stroke="#5c3b10" stroke-width=".6"/>
      <circle cx="40" cy="29.8" r="1.05" fill="#7a5216"/><circle cx="39.6" cy="29.4" r=".45" fill="#fff3c2"/>
      <circle cx="46.6" cy="31.8" r="1.05" fill="#7a5216"/><circle cx="46.2" cy="31.4" r=".45" fill="#fff3c2"/>
      <path d="M16.2 38.6 C20.6 36.9 25.4 36.5 29.2 37.3 L29.2 40.5 C25.4 39.9 20.6 40.5 16.2 42 Z" fill="#120d0a" stroke="#56687c" stroke-width=".6"/>
      <path d="M47.8 38.6 C43.4 36.9 38.6 36.5 34.8 37.3 L34.8 40.5 C38.6 39.9 43.4 40.5 47.8 42 Z" fill="#0c0907" stroke="#42526a" stroke-width=".6"/>
      <path d="M17.4 39.1 C21.2 37.7 25.4 37.4 28.6 37.9" fill="none" stroke="#a9bdd1" stroke-width=".55" opacity=".7"/>
      <path d="M29.6 34.4 L34.4 34.4 L34 46.4 L32 48.6 L30 46.4 Z" fill="#d3dde8" stroke="#26313e" stroke-width=".9" stroke-linejoin="round"/>
      <path d="M30.4 35.4 L30.9 45.6" stroke="#ffffff" stroke-width=".8" opacity=".7"/>
      <path d="M33.2 35.4 L32.9 45.8" stroke="#44556a" stroke-width=".7" opacity=".7"/>
      <g fill="#131c26">
        <circle cx="41.2" cy="43.6" r=".95"/><circle cx="44.6" cy="43.2" r=".95"/><circle cx="47.4" cy="42.6" r=".85"/>
        <circle cx="42.2" cy="46.8" r=".95"/><circle cx="45.4" cy="46.4" r=".95"/><circle cx="48.2" cy="45.6" r=".8"/>
        <circle cx="43.4" cy="50" r=".9"/><circle cx="46.2" cy="49.4" r=".85"/>
      </g>
      <g fill="#0f171f" opacity=".85">
        <circle cx="18.4" cy="44" r=".8"/><circle cx="21.4" cy="44.6" r=".8"/><circle cx="19.2" cy="47.4" r=".8"/><circle cx="22.4" cy="48" r=".75"/>
      </g>
      <path d="M13.2 42.8 C16.6 45.4 20 47 23.2 47.8" fill="none" stroke="#2b3746" stroke-width=".9" opacity=".7"/>
      <path d="M50.8 42.8 C47.4 45.4 44 47 40.8 47.8" fill="none" stroke="#0f171f" stroke-width=".9" opacity=".8"/>
      <path d="M23.8 57.2 L32 59.4 L40.2 57.2" fill="none" stroke="#fff3c2" stroke-width=".9" opacity=".35" stroke-linecap="round"/>
      <path d="M13.4 30.6 C14.3 19.6 21.8 10.6 31.4 10.2" fill="none" stroke="#ffffff" stroke-width="1.6" opacity=".6" stroke-linecap="round"/>
      <path d="M49.4 17.6 C51.1 21.2 51.8 25.4 51.8 30" fill="none" stroke="#0f1620" stroke-width="1.6" opacity=".55" stroke-linecap="round"/>
    `;
    return { d: D, b: B };
  },

  /* ── 망토 (후드 망토 · 보라) ── */
  cape: function (u) {
    const gs = ground(u + 'gs', 32, 59, 25, 4);
    const D = [
      gs.d,
      lg(u + 'cloak', 0.15, 0, 0.85, 1, [[0, '#a06be0'], [0.28, '#7e4cc0'], [0.62, '#552b8e'], [1, '#29114a']]),
      lg(u + 'hoodIn', 0, 0, 0, 1, [[0, '#1c0f33'], [0.55, '#2c1650'], [1, '#160b2b']]),
      lg(u + 'foldHi', 0, 0, 0, 1, [[0, '#e3cbff', 0.55], [0.6, '#b98cf0', 0.28], [1, '#b98cf0', 0]]),
      lg(u + 'goldH', 0, 0, 1, 0, [[0, '#fff6d2'], [0.4, '#f0c964'], [0.78, '#b5812c'], [1, '#6b4715']]),
      rg(u + 'gem', 0.5, 0.5, 0.5, [[0, '#ffd9cf'], [0.4, '#ff6f57'], [0.8, '#a8191d'], [1, '#47060a']], 0.35, 0.3),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#c7a2ff', 0.30], [1, '#c7a2ff', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="30" rx="27" ry="27" fill="url(#${u}glow)"/>
      <path d="M32 6.5 C24 6.5 18.4 11.4 15.2 19.6 L7.4 28.8 C9.6 31 11.8 32 14.2 32 C11 40 9.6 48.4 10.6 57.6 L15.6 55.4 L19 59 L23.6 55.8 L28 59 L32 56 L36 59 L40.4 55.8 L45 59 L48.4 55.4 L53.4 57.6 C54.4 48.4 53 40 49.8 32 C52.2 32 54.4 31 56.6 28.8 L48.8 19.6 C45.6 11.4 40 6.5 32 6.5 Z" fill="url(#${u}cloak)" stroke="#150b28" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M32 6.5 C40 6.5 45.6 11.4 48.8 19.6 L56.6 28.8 C54.4 31 52.2 32 49.8 32 C53 40 54.4 48.4 53.4 57.6 L48.4 55.4 L45 59 L40.4 55.8 L36 59 L32 56 Z" fill="#120826" opacity=".30"/>
      <path d="M15.4 19.8 C19.4 17.2 24.6 16 32 16 C39.4 16 44.6 17.2 48.6 19.8 L49.8 23.4 C43.6 21 24.4 21 14.2 23.4 Z" fill="#ffffff" opacity=".08"/>
      <path d="M32 9.4 C24.8 9.4 20.2 14.2 20.2 22.4 C20.2 28.4 24.6 33 32 33 C39.4 33 43.8 28.4 43.8 22.4 C43.8 14.2 39.2 9.4 32 9.4 Z" fill="url(#${u}hoodIn)" stroke="#3a1f66" stroke-width="1.6"/>
      <path d="M32 9.2 C39.2 9.2 43.8 14.2 43.8 22.4 C43.8 27.6 40.4 31.8 34.6 32.8 C38.2 30 40.2 26.4 40.2 22.2 C40.2 15.4 36.8 11.2 32 10 Z" fill="#4a2480" opacity=".85"/>
      <path d="M25.4 31.4 C26.6 28 28.8 26.2 32 26.2 C35.2 26.2 37.4 28 38.6 31.4" fill="none" stroke="#3d2168" stroke-width="1.2" opacity=".8"/>
      <path d="M21.4 16.4 C23.8 12.6 27.4 10.4 32 10.4" fill="none" stroke="#e3cbff" stroke-width="1.4" opacity=".7" stroke-linecap="round"/>
      <path d="M14.6 24.6 C12.8 27 11.4 29.2 10 31" fill="none" stroke="#d6b8fa" stroke-width="1.2" opacity=".5" stroke-linecap="round"/>
      <path d="M21 35 C18.4 42 17.4 50 18 57.4" fill="none" stroke="url(#${u}foldHi)" stroke-width="2.4" stroke-linecap="round" opacity=".75"/>
      <path d="M27.6 36.4 C26 44 25.6 51 26.2 57.6" fill="none" stroke="url(#${u}foldHi)" stroke-width="2" stroke-linecap="round" opacity=".6"/>
      <path d="M37.4 36.4 C39 44 39.4 51 38.8 57.6" fill="none" stroke="#1c0c36" stroke-width="2.2" stroke-linecap="round" opacity=".55"/>
      <path d="M44 35 C46.6 42 47.6 50 47 57.4" fill="none" stroke="#1c0c36" stroke-width="2.4" stroke-linecap="round" opacity=".6"/>
      <path d="M12.4 53.4 C20 50.6 44 50.6 51.6 53.4" fill="none" stroke="#e8c778" stroke-width=".9" stroke-dasharray="2.2 2.2" opacity=".75"/>
      <path d="M9.8 57.2 L15.6 55.2 L19 58.8 L23.6 55.6 L28 58.8 L32 55.8 L36 58.8 L40.4 55.6 L45 58.8 L48.4 55.2 L54.2 57.2" fill="none" stroke="#e8c778" stroke-width="1" opacity=".85" stroke-linejoin="round"/>
      <path d="M18.4 30.8 C22.6 33.8 27 35.6 31 36.4 L31 38.6 C26.4 37.8 21.8 35.8 17.6 32.6 Z" fill="#e3b95a" stroke="#4d3410" stroke-width=".8"/>
      <path d="M45.6 30.8 C41.4 33.8 37 35.6 33 36.4 L33 38.6 C37.6 37.8 42.2 35.8 46.4 32.6 Z" fill="#c99a3e" stroke="#4d3410" stroke-width=".8"/>
      <circle cx="32" cy="37.4" r="4.6" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width="1.1"/>
      <circle cx="32" cy="37.4" r="2.8" fill="url(#${u}gem)" stroke="#5c0d0d" stroke-width=".6"/>
      <circle cx="30.9" cy="36.1" r=".8" fill="#ffffff" opacity=".75"/>
      <path d="M13.6 25.6 C15.4 13.6 22.6 7.4 32 7.4" fill="none" stroke="#e3cbff" stroke-width="1.4" opacity=".55" stroke-linecap="round"/>
      ${sparkle(49.6, 12.6, 2.2, '#f3e6ff', 0.7)}
    `;
    return { d: D, b: B };
  },

  /* ── 갑옷 (흉갑) ── */
  armor: function (u) {
    const gs = ground(u + 'gs', 32, 58.6, 22, 4.2);
    const D = [
      gs.d,
      lg(u + 'plate', 0, 0, 1, 0, [[0, '#f1f6fa'], [0.16, '#c8d3df'], [0.5, '#8d9daf'], [0.8, '#4d5c70'], [1, '#28323f']]),
      lg(u + 'chestL', 0.2, 0, 0.9, 1, [[0, '#ffffff', 0.55], [0.45, '#dbe5ef', 0.25], [1, '#7c8c9f', 0.0]]),
      lg(u + 'chestR', 0, 0, 1, 1, [[0, '#1c2634', 0.0], [0.6, '#1c2634', 0.35], [1, '#0e141c', 0.6]]),
      lg(u + 'goldH', 0, 0, 1, 0, [[0, '#fff6d2'], [0.4, '#f0c964'], [0.78, '#b5812c'], [1, '#6b4715']]),
      lg(u + 'goldV', 0, 0, 0, 1, [[0, '#fff3c2'], [0.45, '#e2b551'], [1, '#6b4715']]),
      lg(u + 'strap', 0, 0, 0, 1, [[0, '#8b5a34'], [0.5, '#5e3a1f'], [1, '#331d0f']]),
      rg(u + 'gem', 0.5, 0.5, 0.5, [[0, '#ffd9cf'], [0.4, '#ff6f57'], [0.8, '#a8191d'], [1, '#47060a']], 0.35, 0.3),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#bfe0ff', 0.26], [1, '#bfe0ff', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="31" rx="27" ry="26" fill="url(#${u}glow)"/>
      <path d="M13.6 14.6 L24.4 10 C26.2 13 29 15 32 15 C35 15 37.8 13 39.6 10 L50.4 14.6 L54.6 24.4 L48.4 26.6 L47 51.6 C42.4 55.6 36.6 57.4 32 57.4 C27.4 57.4 21.6 55.6 17 51.6 L15.6 26.6 L9.4 24.4 Z" fill="url(#${u}plate)" stroke="#15100b" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M32 15.4 C35.4 15.4 38 13.4 39.8 10.4 L50.2 14.8 L54 24 L48 26.2 L46.6 51.4 C42.2 55.2 36.6 57 32 57 Z" fill="#0e1620" opacity=".34"/>
      <path d="M17.4 27.4 C22.4 25.2 27.8 24.8 31 26.4 L31 42.4 C26 43.4 21.4 42.4 18 40.4 Z" fill="url(#${u}chestL)"/>
      <path d="M32 26.4 C35.6 24.8 41.2 25.2 46.4 27.4 L45.6 40.4 C42.2 42.4 37.6 43.4 32 42.4 Z" fill="url(#${u}chestR)"/>
      <path d="M16.4 14.8 L24.8 11.4 C26.6 14.6 29.2 16.6 32 16.6 C34.8 16.6 37.4 14.6 39.2 11.4 L47.6 14.8 L49 18.2 C45.4 19 41 18 38.4 16.4 C36 18.4 34 19.6 32 19.6 C30 19.6 28 18.4 25.6 16.4 C23 18 18.6 19 15 18.2 Z" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width="1.1" stroke-linejoin="round"/>
      <path d="M17.6 16.2 L24 13.6 C25.6 15.8 27.2 17.2 28.8 18" fill="none" stroke="#fff9df" stroke-width="1" opacity=".75" stroke-linecap="round"/>
      <path d="M31.4 17 V56.6" stroke="#1d2836" stroke-width="1.4" opacity=".85"/>
      <path d="M32.6 17 V56.2" stroke="#f4f8fc" stroke-width=".9" opacity=".55"/>
      <path d="M18.2 30.6 C22.4 29.2 26.4 28.8 29.4 29.6" fill="none" stroke="#ffffff" stroke-width="1.1" opacity=".55" stroke-linecap="round"/>
      <path d="M18.6 36.4 C22.6 35 26.6 34.8 29.4 35.6" fill="none" stroke="#2b3847" stroke-width=".9" opacity=".6" stroke-linecap="round"/>
      <path d="M17.6 45.4 C23 48.2 28 49.4 32 49.4 C36 49.4 41 48.2 46.4 45.4 L46.2 50.2 C41.4 53 36.4 54.4 32 54.4 C27.6 54.4 22.6 53 17.8 50.2 Z" fill="url(#${u}strap)" stroke="#24140a" stroke-width="1.1"/>
      <rect x="27.6" y="46.4" width="8.8" height="8.2" rx="1.4" fill="url(#${u}goldV)" stroke="#3d2709" stroke-width="1"/>
      <rect x="30.2" y="48.6" width="3.6" height="3.8" rx=".7" fill="#1a1109" opacity=".85"/>
      <circle cx="32" cy="50.4" r="1.1" fill="url(#${u}gem)"/>
      <circle cx="20.4" cy="24.4" r="1.2" fill="url(#${u}goldV)" stroke="#4d3410" stroke-width=".5"/><circle cx="43.6" cy="24.4" r="1.2" fill="url(#${u}goldV)" stroke="#4d3410" stroke-width=".5"/>
      <circle cx="20.8" cy="47.6" r="1" fill="#d9b25b"/><circle cx="43.2" cy="47.6" r="1" fill="#d9b25b"/>
      <path d="M14.6 16.2 C15.8 14.2 17.6 13 20 12.4" fill="none" stroke="#ffffff" stroke-width="1.5" opacity=".6" stroke-linecap="round"/>
      <path d="M14.8 27.4 C17.4 25.4 21.4 23.8 25.4 23.2" fill="none" stroke="#ffffff" stroke-width="1.4" opacity=".6" stroke-linecap="round"/>
      <path d="M49.4 16.4 C51.6 18.8 52.8 21.6 53.2 24.6" fill="none" stroke="#0f1620" stroke-width="1.5" opacity=".55" stroke-linecap="round"/>
    `;
    return { d: D, b: B };
  },

  /* ── 장갑 (가죽 소매 + 강철 건틀릿 · 대각선) ── */
  gloves: function (u) {
    const gs = ground(u + 'gs', 32, 58.6, 22, 4.2);
    const D = [
      gs.d,
      lg(u + 'cuff', 0, 0, 1, 0, [[0, '#c9915a'], [0.35, '#93603a'], [0.72, '#5f3b21'], [1, '#331d0f']]),
      lg(u + 'steel', 0, 0, 1, 0.2, [[0, '#f6fafd'], [0.2, '#cfd9e4'], [0.55, '#93a3b4'], [0.82, '#54647a'], [1, '#2d3846']]),
      lg(u + 'steelV', 0, 0, 0, 1, [[0, '#e9eff5'], [0.5, '#9aabbc'], [1, '#4b5b6f']]),
      lg(u + 'goldH', 0, 0, 1, 0, [[0, '#fff6d2'], [0.4, '#f0c964'], [0.78, '#b5812c'], [1, '#6b4715']]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#bfe0ff', 0.26], [1, '#bfe0ff', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="32" rx="26" ry="26" fill="url(#${u}glow)"/>
      <g transform="rotate(-16 32 32)">
        <path d="M20.6 6.4 L42.6 6.4 C44.6 6.4 46 7.6 46.4 9.6 L48.6 20 L17.6 20 L19.4 9.6 C19.8 7.6 20.8 6.4 20.6 6.4 Z" fill="url(#${u}cuff)" stroke="#1b110a" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M21.6 9 C23.4 8 26.4 7.8 28.4 8.2" fill="none" stroke="#ffdcae" stroke-width="1.2" opacity=".6" stroke-linecap="round"/>
        <path d="M19.6 15.4 L46.8 15.4" stroke="#d9b25b" stroke-width="1.6" opacity=".9"/>
        <path d="M19.2 17.2 L47 17.2" stroke="#2a170b" stroke-width=".8" opacity=".7"/>
        <rect x="30.6" y="12.6" width="6.4" height="6" rx="1.2" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width=".9"/>
        <rect x="32.6" y="14.4" width="2.4" height="2.4" rx=".5" fill="#3a2610"/>
        <path d="M16.4 34.6 C14.6 35 11.8 37.4 11.2 41 C10.8 44.4 12.6 47.4 15.6 47.8 C18 48 20 46 21 43.6 L23 36.6 Z" fill="url(#${u}steel)" stroke="#15100b" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M14.2 39.4 C14.8 37.6 16.2 36.6 18 36.4" fill="none" stroke="#ffffff" stroke-width="1.3" opacity=".65" stroke-linecap="round"/>
        <path d="M21 20 L43.4 20 L47 34.4 C47.6 38.6 45.6 41.6 41.6 43.4 L23.6 43.4 C19.6 41.6 17.6 38.6 18.2 34.4 Z" fill="url(#${u}steel)" stroke="#15100b" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M32 20.6 L32 42.6" stroke="#34414f" stroke-width="1" opacity=".7"/>
        <path d="M33 20.8 L33 41.6" stroke="#ffffff" stroke-width=".8" opacity=".5"/>
        <path d="M21.4 23 C24 21.8 27.8 21.4 30.4 21.6" fill="none" stroke="#ffffff" stroke-width="1.3" opacity=".55" stroke-linecap="round"/>
        <path d="M43 24 C45 27 46.6 31 46.8 34.4" fill="none" stroke="#0f1620" stroke-width="2" opacity=".45" stroke-linecap="round"/>
        <path d="M20 41.2 C26 44.6 38 44.6 45 41.2 L45.4 45.4 C38 48.8 26 48.8 19.6 45.4 Z" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M21 42.6 C26.6 45.4 37.4 45.4 44 42.6" fill="none" stroke="#fff9df" stroke-width=".9" opacity=".8" stroke-linecap="round"/>
        <path d="M19.6 44 L19.6 57 C19.6 59 20.8 60.2 22.6 60.2 C24.4 60.2 25.6 59 25.6 57 L25.6 44 Z" fill="url(#${u}steelV)" stroke="#15100b" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M25.4 44 L25.4 58.6 C25.4 60.8 26.8 62 28.6 62 C30.4 62 31.6 60.8 31.6 58.6 L31.6 44 Z" fill="url(#${u}steel)" stroke="#15100b" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M31.4 44 L31.4 57.6 C31.4 59.8 32.8 61 34.6 61 C36.4 61 37.6 59.8 37.6 57.6 L37.6 44 Z" fill="url(#${u}steel)" stroke="#15100b" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M37.4 44 L37.4 54.6 C37.4 56.6 38.6 57.8 40.2 57.8 C41.8 57.8 43 56.6 43 54.6 L43 44 Z" fill="url(#${u}steelV)" stroke="#15100b" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M22 48.4 L22 56.4 M28 48.4 L28 57.6 M34 48.4 L34 56.6 M40 48.4 L40 53.4" stroke="#ffffff" stroke-width=".9" opacity=".5" stroke-linecap="round"/>
        <path d="M25.8 47.4 L31 47.4 M32 47.4 L37.2 47.4" stroke="#26313e" stroke-width="1" opacity=".8"/>
        <circle cx="22.6" cy="27" r="1.1" fill="url(#${u}goldH)"/><circle cx="41.6" cy="27" r="1.1" fill="url(#${u}goldH)"/>
      </g>
      ${sparkle(46.6, 15.4, 2, '#fff3c2', 0.75)}
    `;
    return { d: D, b: B };
  },

  /* ── 신발 (강철 각갑 장화) ── */
  boots: function (u) {
    const gs = ground(u + 'gs', 33, 58.8, 24, 4.2);
    const D = [
      gs.d,
      lg(u + 'steel', 0, 0, 1, 0.3, [[0, '#f6fafd'], [0.2, '#cfd9e4'], [0.52, '#93a3b4'], [0.8, '#54647a'], [1, '#2c3745']]),
      lg(u + 'cuff', 0, 0, 1, 0, [[0, '#c9915a'], [0.4, '#8b5a34'], [0.8, '#5a371e'], [1, '#2f1b0d']]),
      lg(u + 'goldH', 0, 0, 1, 0, [[0, '#fff6d2'], [0.4, '#f0c964'], [0.78, '#b5812c'], [1, '#6b4715']]),
      lg(u + 'goldV', 0, 0, 0, 1, [[0, '#fff3c2'], [0.45, '#e2b551'], [1, '#6b4715']]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#bfe0ff', 0.24], [1, '#bfe0ff', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="33" cy="32" rx="27" ry="26" fill="url(#${u}glow)"/>
      <g transform="rotate(4 32 32)">
        <path d="M20.4 7 L43 7 L44.4 13 L19 13 Z" fill="url(#${u}cuff)" stroke="#1d120a" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M21 8.8 L42.4 8.8" stroke="#ffdcae" stroke-width="1" opacity=".55" stroke-linecap="round"/>
        <path d="M22.4 13.4 L42.6 13.4 C43.4 22 43.4 31 42.4 38.6 C41.8 42.4 41.8 45.4 44.4 47.4 L56 51.4 C59.6 52.6 60 57.4 56.6 58.6 L23.4 58.6 C20.4 56 19.2 51 19.4 45.4 C19.8 34 21 22 22.4 13.4 Z" fill="url(#${u}steel)" stroke="#15100b" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="M42.8 18 C43.4 26 43.2 34 42.4 38.6 C41.8 42.4 41.8 45.4 44.4 47.4 L56 51.4 C59 52.4 59.8 55.6 58 57.4 L44 57.4 C42 52 42.6 44 41.4 37 C40.2 30 40.2 24 40.4 18 Z" fill="#0e1620" opacity=".36"/>
        <path d="M23.4 15.4 C22.4 24 21.6 34 21.4 44 C21.4 49 22.2 53.6 24 57" fill="none" stroke="#ffffff" stroke-width="1.6" opacity=".6" stroke-linecap="round"/>
        <path d="M32.4 14 L32.6 46" stroke="#26313e" stroke-width="1.2" opacity=".75"/>
        <path d="M31.4 14.6 L31.6 45" stroke="#f4f8fc" stroke-width=".9" opacity=".55"/>
        <path d="M19.4 46.4 C25 48.6 32 49.6 40 49.6 L40 54.4 C32 54.4 25 53.4 19.6 51 Z" fill="url(#${u}cuff)" stroke="#24140a" stroke-width="1"/>
        <rect x="34.4" y="48.2" width="6.8" height="6.2" rx="1.2" fill="url(#${u}goldV)" stroke="#3d2709" stroke-width=".9"/>
        <path d="M37.8 49.4 L37.8 53.4" stroke="#3a2610" stroke-width="1"/>
        <path d="M44.4 47.4 L56 51.4 C59 52.4 59.8 55.6 58 57.4 L50 57.4 C51 54.6 50.4 51.6 47 49.4 Z" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M46.8 49.8 C49.6 51.2 52 52.4 53.4 54.2" fill="none" stroke="#fff9df" stroke-width="1" opacity=".7" stroke-linecap="round"/>
        <path d="M44.6 51.6 C45.4 53.6 45.6 55.6 45 57.6 M49 52.6 C49.6 54.4 49.6 56 49.2 57.6" fill="none" stroke="#26313e" stroke-width="1" opacity=".75"/>
        <path d="M23 58.4 L56.6 58.4" stroke="#140e09" stroke-width="2" stroke-linecap="round"/>
        <path d="M21 20.4 C26 20 31 20 37 20.4" fill="none" stroke="#2b3847" stroke-width=".9" opacity=".65"/>
        <circle cx="22.2" cy="38" r="1.05" fill="url(#${u}goldH)"/><circle cx="41.6" cy="38" r="1.05" fill="url(#${u}goldH)"/>
      </g>
      ${sparkle(48, 20, 2, '#fff3c2', 0.7)}
    `;
    return { d: D, b: B };
  },

  /* ── 검 (전사 · 대각선) ── */
  sword: function (u) {
    const gs = ground(u + 'gs', 32, 59, 21, 4);
    const D = [
      gs.d,
      lg(u + 'blade', 0, 0, 1, 0, [[0, '#fbfdff'], [0.28, '#d5dfe9'], [0.56, '#93a4b6'], [0.82, '#526176'], [1, '#2c3746']]),
      lg(u + 'facetL', 0, 0, 1, 0, [[0, '#ffffff', 0.85], [0.6, '#e6eef6', 0.5], [1, '#b8c6d5', 0.2]]),
      lg(u + 'guard', 0, 0, 1, 0, [[0, '#fff6d2'], [0.3, '#f2cd72'], [0.68, '#bb872e'], [1, '#6b4715']]),
      lg(u + 'guardV', 0, 0, 0, 1, [[0, '#fff3c2'], [0.4, '#e2b551'], [1, '#6b4715']]),
      lg(u + 'grip', 0, 0, 1, 0, [[0, '#a56d40'], [0.4, '#74472a'], [0.8, '#44270f'], [1, '#2a170b']]),
      rg(u + 'gem', 0.5, 0.5, 0.5, [[0, '#ffd9cf'], [0.4, '#ff6f57'], [0.8, '#a8191d'], [1, '#47060a']], 0.35, 0.3),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#cfe4ff', 0.30], [1, '#cfe4ff', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="32" rx="27" ry="27" fill="url(#${u}glow)"/>
      <g transform="rotate(-135 32 32)">
        <path d="M32 2.4 L36.6 8.6 L36.6 37.6 L27.4 37.6 L27.4 8.6 Z" fill="url(#${u}blade)" stroke="#15100b" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M32 2.4 L27.4 8.6 L27.4 37.6 L30.6 37.6 L30.6 9.4 Z" fill="url(#${u}facetL)"/>
        <path d="M35 9.4 L35 37.4" stroke="#334152" stroke-width="1" opacity=".6"/>
        <path d="M32 8.6 L32 35.4" stroke="#3a4a5c" stroke-width="1.2" opacity=".85"/>
        <path d="M31 9.4 L31 35" stroke="#ffffff" stroke-width=".8" opacity=".65"/>
        <path d="M33.4 9.6 L36.2 8.8" stroke="#ffffff" stroke-width="1.2" opacity=".8" stroke-linecap="round"/>
        <path d="M16.4 38.2 C19 37 22 37.6 24.6 38.4 L39.4 38.4 C42 37.6 45 37 47.6 38.2 L47.6 40 L45.6 44.2 L40.4 43.4 L23.6 43.4 L18.4 44.2 L16.4 40 Z" fill="url(#${u}guard)" stroke="#3d2709" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M18 39.4 C20.6 38.6 22.6 39 24.6 39.6 L39.4 39.6 C41.4 39 43.4 38.6 46 39.4" fill="none" stroke="#fff9df" stroke-width="1" opacity=".8" stroke-linecap="round"/>
        <circle cx="17.6" cy="41.2" r="2.2" fill="url(#${u}guardV)" stroke="#3d2709" stroke-width=".9"/>
        <circle cx="46.4" cy="41.2" r="2.2" fill="url(#${u}guardV)" stroke="#3d2709" stroke-width=".9"/>
        <circle cx="32" cy="41.2" r="3" fill="url(#${u}guardV)" stroke="#3d2709" stroke-width=".9"/>
        <circle cx="32" cy="41.2" r="2" fill="url(#${u}gem)" stroke="#5c0d0d" stroke-width=".5"/>
        <circle cx="31.3" cy="40.4" r=".6" fill="#ffffff" opacity=".8"/>
        <path d="M28.4 43.6 L35.6 43.6 L35.2 55.6 L28.8 55.6 Z" fill="url(#${u}grip)" stroke="#1c1008" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M28.6 46.4 L35.4 45.4 M28.6 49.6 L35.4 48.6 M28.8 52.8 L35.3 51.8" stroke="#2a170b" stroke-width="1.1" opacity=".85"/>
        <path d="M29.6 44.6 L29.9 54.6" stroke="#ffdcae" stroke-width=".8" opacity=".45" stroke-linecap="round"/>
        <circle cx="32" cy="58.2" r="4.2" fill="url(#${u}guardV)" stroke="#3d2709" stroke-width="1.1"/>
        <circle cx="32" cy="58.2" r="1.7" fill="url(#${u}gem)"/>
        <path d="M29.4 56.6 C30.2 55.6 31.2 55.2 32 55.2" fill="none" stroke="#fff9df" stroke-width=".9" opacity=".8" stroke-linecap="round"/>
      </g>
      ${sparkle(42.4, 24.4, 2.6, '#ffffff', 0.8)}
      ${glint(24, 47, 1.8, '#fff3c2', 0.6)}
    `;
    return { d: D, b: B };
  },

  /* ── 지팡이 (마법사 · 푸른 수정) ── */
  staff: function (u) {
    const gs = ground(u + 'gs', 32, 59, 21, 4);
    const D = [
      gs.d,
      lg(u + 'wood', 0, 0, 1, 0, [[0, '#d3aa72'], [0.3, '#a5764a'], [0.62, '#6e4726'], [1, '#3a2210']]),
      lg(u + 'goldH', 0, 0, 1, 0, [[0, '#fff6d2'], [0.4, '#f0c964'], [0.78, '#b5812c'], [1, '#6b4715']]),
      lg(u + 'goldV', 0, 0, 0, 1, [[0, '#fff3c2'], [0.45, '#e2b551'], [1, '#6b4715']]),
      lg(u + 'crystal', 0, 0, 1, 1, [[0, '#f2fbff'], [0.25, '#b4dcff'], [0.55, '#5b9dff'], [0.82, '#2853c4'], [1, '#101f66']]),
      rg(u + 'core', 0.5, 0.5, 0.5, [[0, '#ffffff'], [0.35, '#c6e8ff'], [0.7, '#5b9dff'], [1, '#18347c']], 0.38, 0.32),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#7db6ff', 0.55], [0.5, '#5b9dff', 0.22], [1, '#5b9dff', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <g transform="rotate(31 32 32)">
        <ellipse cx="33" cy="13" rx="19" ry="17" fill="url(#${u}glow)"/>
        <path d="M28.3 61 C27.4 50 28.8 38 30.6 26 L34.8 26 C33.3 38 31.9 50 31.9 61 Z" fill="url(#${u}wood)" stroke="#1c1108" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M29.8 58 C29.4 48 30.4 38 31.6 28" fill="none" stroke="#f0d6ae" stroke-width="1" opacity=".55" stroke-linecap="round"/>
        <path d="M31.4 42 C31.9 46 32.2 50 31.8 56" fill="none" stroke="#2a170b" stroke-width=".9" opacity=".7"/>
        <path d="M28.6 39.6 L35 39.6 L34.8 46.4 L28.8 46.4 Z" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width="1"/>
        <path d="M28.6 42 L35 42 M28.8 44.4 L34.8 44.4" stroke="#4d3410" stroke-width=".8" opacity=".8"/>
        <path d="M28.4 23.6 L36 23.6 L36 27.6 L28.4 27.6 Z" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width="1"/>
        <path d="M29.2 25.6 L35.2 25.6" stroke="#4d3410" stroke-width=".8" opacity=".7"/>
        <path d="M26.4 27 C20.6 21 21.6 12.6 28.6 8.2 C26.8 13.4 27.8 19.2 31.6 23.6 Z" fill="url(#${u}goldV)" stroke="#3d2709" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M39.6 27 C45.4 21 44.4 12.6 37.4 8.2 C39.2 13.4 38.2 19.2 34.4 23.6 Z" fill="url(#${u}goldV)" stroke="#3d2709" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M24.6 20.4 C24.4 15 26.4 11.4 29 9.4" fill="none" stroke="#fff9df" stroke-width="1" opacity=".75" stroke-linecap="round"/>
        <path d="M33 1.6 L40 11 L36.4 22.6 L29.6 22.6 L26 11 Z" fill="url(#${u}crystal)" stroke="#0e1a44" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M33 1.6 L26 11 L29.6 22.6 L33 15 Z" fill="#e9f7ff" opacity=".55"/>
        <path d="M33 1.6 L40 11 L36.4 22.6 L33 15 Z" fill="#0d2266" opacity=".35"/>
        <path d="M33 3.4 L33 21.6" stroke="#ffffff" stroke-width=".9" opacity=".7"/>
        <circle cx="31.6" cy="12.4" r="5.4" fill="url(#${u}core)" opacity=".9"/>
        <path d="M29 9.4 L31 7.8" stroke="#ffffff" stroke-width="1.2" opacity=".85" stroke-linecap="round"/>
        <path d="M34.8 27.6 L36.8 27.6 L36.8 31.6 L34.8 31.6 Z" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width=".7"/>
        ${sparkle(41.6, 6.2, 2.6, '#e9f7ff', 0.9)}
        ${glint(24.4, 5.6, 1.8, '#bfe2ff', 0.8)}
      </g>
    `;
    return { d: D, b: B };
  },

  /* ── 쌍단검 (도적 · 교차) ── */
  daggers: function (u) {
    const gs = ground(u + 'gs', 32, 58.6, 23, 4);
    const D = [
      gs.d,
      lg(u + 'bladeA', 0, 0, 1, 0, [[0, '#f0e9fb'], [0.3, '#b9a8dc'], [0.62, '#7763a8'], [0.86, '#41326c'], [1, '#241a44']]),
      lg(u + 'bladeB', 0, 0, 1, 0, [[0, '#f6f2ff'], [0.3, '#cbbce9'], [0.65, '#8a75bd'], [1, '#3a2c62']]),
      lg(u + 'facet', 0, 0, 1, 0, [[0, '#ffffff', 0.75], [1, '#cdbcf0', 0.15]]),
      lg(u + 'goldH', 0, 0, 1, 0, [[0, '#fff6d2'], [0.4, '#f0c964'], [0.78, '#b5812c'], [1, '#6b4715']]),
      lg(u + 'goldV', 0, 0, 0, 1, [[0, '#fff3c2'], [0.45, '#e2b551'], [1, '#6b4715']]),
      lg(u + 'grip', 0, 0, 1, 0, [[0, '#6d4a6f'], [0.5, '#46304c'], [1, '#22162a']]),
      rg(u + 'gem', 0.5, 0.5, 0.5, [[0, '#efe0ff'], [0.4, '#b97bff'], [0.8, '#6430a8'], [1, '#28104d']], 0.35, 0.3),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#b995ff', 0.36], [1, '#b995ff', 0]])
    ].join('');
    const one = (pre, rot, op) => `
      <g transform="rotate(${rot} 32 32)" opacity="${op}">
        <path d="M32 2.4 C36 7.4 37.4 13.4 37.2 21.4 L36.2 34 L27.8 34 L26.8 21.4 C26.6 13.4 28 7.4 32 2.4 Z" fill="url(#${u}blade${pre})" stroke="#120c18" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M32 2.4 C28 7.4 26.6 13.4 26.8 21.4 L27.8 34 L30.6 34 L30.6 9.4 Z" fill="url(#${u}facet)"/>
        <path d="M32 8.6 L32 32.4" stroke="#2a1e46" stroke-width="1.1" opacity=".8"/>
        <path d="M31 9.4 L31 31.6" stroke="#ffffff" stroke-width=".7" opacity=".55"/>
        <path d="M23.6 34.4 C26.6 33.2 29.4 33.8 30.4 34.4 L33.6 34.4 C34.6 33.8 37.4 33.2 40.4 34.4 L40 38.6 L24 38.6 Z" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M25 35.2 L30 35.2 M34 35.2 L39 35.2" stroke="#fff9df" stroke-width=".8" opacity=".75" stroke-linecap="round"/>
        <circle cx="32" cy="36.4" r="1.6" fill="url(#${u}gem)" stroke="#3d2709" stroke-width=".5"/>
        <path d="M29.6 38.8 L34.4 38.8 L34 51 L30 51 Z" fill="url(#${u}grip)" stroke="#120c18" stroke-width="1.1"/>
        <path d="M29.8 41.6 L34.2 40.6 M29.8 44.6 L34.2 43.6 M29.8 47.6 L34.1 46.6" stroke="#1d1220" stroke-width="1" opacity=".85"/>
        <circle cx="32" cy="54.6" r="3.6" fill="none" stroke="url(#${u}goldV)" stroke-width="2.2"/>
        <circle cx="32" cy="54.6" r="1.3" fill="url(#${u}gem)"/>
      </g>`;
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="32" rx="27" ry="27" fill="url(#${u}glow)"/>
      ${one('B', -38, 0.82)}
      ${one('A', 38, 1)}
      ${sparkle(32, 20.4, 2.8, '#efe0ff', 0.9)}
      ${glint(47, 45, 1.8, '#d9c2ff', 0.7)}
    `;
    return { d: D, b: B };
  },

  /* ── 활 (궁수) ── */
  bow: function (u) {
    const gs = ground(u + 'gs', 32, 59, 22, 4);
    const D = [
      gs.d,
      lg(u + 'wood', 0, 0, 0, 1, [[0, '#f0d09a'], [0.25, '#c99a5e'], [0.6, '#8a5c32'], [0.85, '#55341b'], [1, '#2d1a0b']]),
      lg(u + 'grip', 0, 0, 1, 0, [[0, '#a56d40'], [0.45, '#6e4423'], [1, '#331c0c']]),
      lg(u + 'goldH', 0, 0, 1, 0, [[0, '#fff6d2'], [0.4, '#f0c964'], [0.78, '#b5812c'], [1, '#6b4715']]),
      lg(u + 'shaft', 0, 0, 1, 0, [[0, '#e9c88e'], [0.6, '#9a6c3c'], [1, '#4a2c13']]),
      lg(u + 'head', 0, 0, 1, 0, [[0, '#ffffff'], [0.4, '#cfd9e4'], [1, '#5d6d81']]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#ffe6b0', 0.34], [1, '#ffe6b0', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="32" rx="27" ry="27" fill="url(#${u}glow)"/>
      <path d="M45.4 4.6 C28.6 8.6 10.4 17.6 10.4 32 C10.4 46.4 28.6 55.4 45.4 59.4 L48.2 56 C33.4 51.8 17.8 43.6 17.8 32 C17.8 20.4 33.4 12.2 48.2 8 Z" fill="url(#${u}wood)" stroke="#1c1108" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M45.2 6.6 C30.2 10.2 13.2 18.6 13 31.6" fill="none" stroke="#ffe6b8" stroke-width="1.3" opacity=".6" stroke-linecap="round"/>
      <path d="M13 34 C13.6 45 28 52.6 43.6 57.2" fill="none" stroke="#2a170b" stroke-width="1.4" opacity=".55" stroke-linecap="round"/>
      <path d="M45.4 4.6 C47.8 4.2 49.6 5.4 50.6 7.6 L48.2 10.6 C47.2 9 46 8 45.2 8.2 Z" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width="1"/>
      <path d="M45.4 59.4 C47.8 59.8 49.6 58.6 50.6 56.4 L48.2 53.4 C47.2 55 46 56 45.2 55.8 Z" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width="1"/>
      <path d="M8.6 29.4 L20.6 28.4 L21.4 36.4 L9.2 37.4 Z" fill="url(#${u}grip)" stroke="#1c1008" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M10.4 31.4 L20.6 30.6 M10.8 34.6 L21 33.8" stroke="#d9b25b" stroke-width="1" opacity=".85"/>
      <path d="M12 37.8 L22 37" stroke="#3d2709" stroke-width="1.2" opacity=".6"/>
      <path d="M45.4 5.6 C47.4 17.4 47.4 46.6 45.4 58.4" fill="none" stroke="#efe6d2" stroke-width="1.4"/>
      <path d="M46.2 5.8 C48.2 17.4 48.2 46.6 46.2 58.2" fill="none" stroke="#1b130a" stroke-width=".7" opacity=".7"/>
      <path d="M7.4 36.4 L57.4 26.4" stroke="#1b1108" stroke-width="4.2" stroke-linecap="round" opacity=".9"/>
      <path d="M8 35.8 L57.4 25.8" stroke="url(#${u}shaft)" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M8.4 35.2 L57 25.2" stroke="#ffe9c2" stroke-width=".7" stroke-linecap="round" opacity=".55"/>
      <path d="M58.8 25.4 L50.4 23.6 L52.6 27 L49.8 30.4 Z" fill="url(#${u}head)" stroke="#15100b" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M57.6 25.4 L52.4 24.4" stroke="#ffffff" stroke-width=".8" opacity=".75" stroke-linecap="round"/>
      <path d="M14.6 34.8 C10.6 31.4 5.8 31 3 34.4 C6.2 35.6 9.6 36.8 14.8 37.6 Z" fill="#b6342c" stroke="#3d0d0b" stroke-width=".9" stroke-linejoin="round"/>
      <path d="M15 37.8 C11 39.4 6.6 40.2 3.4 38.6 C6 36.6 10 36 15.6 35.4 Z" fill="#e7d6b4" stroke="#3d2c14" stroke-width=".9" stroke-linejoin="round"/>
      <path d="M5.6 33.4 C8.4 32.8 11.4 33.4 13.8 34.8 M6 38.8 C8.8 38.6 11.6 37.8 14 37.2" fill="none" stroke="#3d0d0b" stroke-width=".7" opacity=".6"/>
      ${sparkle(51.6, 19.4, 2.2, '#fff3c2', 0.8)}
    `;
    return { d: D, b: B };
  },

  /* ── 방패 (보조 · 금장 문장 방패) ── */
  shield: function (u) {
    const gs = ground(u + 'gs', 32, 59.4, 20, 4);
    const D = [
      gs.d,
      lg(u + 'rim', 0, 0, 1, 1, [[0, '#fff6d2'], [0.3, '#f1cb70'], [0.62, '#b8832c'], [0.85, '#7a5216'], [1, '#3d2709']]),
      lg(u + 'field', 0, 0, 0.6, 1, [[0, '#3f5f96'], [0.35, '#27406c'], [0.7, '#172647'], [1, '#0b1327']]),
      lg(u + 'emblem', 0, 0, 1, 1, [[0, '#fff6d2'], [0.45, '#f0c964'], [0.85, '#a8782c'], [1, '#5c3b10']]),
      rg(u + 'gem', 0.5, 0.5, 0.5, [[0, '#ffd9cf'], [0.4, '#ff6f57'], [0.8, '#a8191d'], [1, '#47060a']], 0.35, 0.3),
      rg(u + 'sheen', 0.3, 0.2, 0.8, [[0, '#ffffff', 0.34], [0.45, '#ffffff', 0.08], [1, '#ffffff', 0]])
    ].join('');
    const starPts = (cx, cy, R, r, n) => {
      let d = '';
      for (let i = 0; i < n * 2; i++) {
        const a = (Math.PI / n) * i - Math.PI / 2;
        const rad = i % 2 === 0 ? R : r;
        d += (i === 0 ? 'M' : 'L') + (cx + Math.cos(a) * rad).toFixed(2) + ' ' + (cy + Math.sin(a) * rad).toFixed(2) + ' ';
      }
      return d + 'Z';
    };
    const B = `
      ${gs.b}
      <path d="M32 4.4 L54.6 9.6 C54.6 30.4 49.2 46.6 32 59.6 C14.8 46.6 9.4 30.4 9.4 9.6 Z" fill="url(#${u}rim)" stroke="#1b130a" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M32 8.6 L50.6 12.8 C50.6 30.6 45.8 44.4 32 55.6 C18.2 44.4 13.4 30.6 13.4 12.8 Z" fill="url(#${u}field)" stroke="#0c0805" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M32 8.6 L13.4 12.8 C13.4 30.6 18.2 44.4 32 55.6 Z" fill="url(#${u}sheen)" opacity=".8"/>
      <path d="M32 9.6 L32 54.4" stroke="#ffffff" stroke-width=".9" opacity=".28"/>
      <path d="M14 13.4 C14.2 29.6 18.6 42.6 30.4 53.4" fill="none" stroke="#ffffff" stroke-width="1.2" opacity=".55" stroke-linecap="round"/>
      <path d="M50.6 13.4 C50.4 29.6 46 42.6 34 53.2" fill="none" stroke="#0a1020" stroke-width="1.6" opacity=".6" stroke-linecap="round"/>
      <path d="${starPts(32, 30.6, 11.4, 4.6, 8)}" fill="url(#${u}emblem)" stroke="#3d2709" stroke-width="1" stroke-linejoin="round"/>
      <circle cx="32" cy="30.6" r="4.4" fill="url(#${u}rim)" stroke="#3d2709" stroke-width=".9"/>
      <circle cx="32" cy="30.6" r="2.8" fill="url(#${u}gem)" stroke="#5c0d0d" stroke-width=".5"/>
      <circle cx="31.2" cy="29.6" r=".8" fill="#ffffff" opacity=".75"/>
      <circle cx="23.4" cy="8.4" r="1.15" fill="#8a5f20"/><circle cx="40.6" cy="8.4" r="1.15" fill="#f0c964"/>
      <circle cx="13.8" cy="20.4" r="1.15" fill="#8a5f20"/><circle cx="50.2" cy="20.4" r="1.15" fill="#f0c964"/>
      <circle cx="16.4" cy="37.6" r="1.1" fill="#8a5f20"/><circle cx="47.6" cy="37.6" r="1.1" fill="#f0c964"/>
      <path d="M33.6 52 L36 48.4 L38.4 52 Z" fill="#0a1020" opacity=".7"/>
      ${sparkle(44.6, 16.6, 2.2, '#fff3c2', 0.75)}
    `;
    return { d: D, b: B };
  },

  /* ── 허리띠 (가죽 허리띠 + 금 버클) ── */
  belt: function (u) {
    const gs = ground(u + 'gs', 32, 58.6, 24, 4);
    const D = [
      gs.d,
      lg(u + 'strap', 0, 0, 0, 1, [[0, '#d09a62'], [0.3, '#96623a'], [0.65, '#5f3b21'], [1, '#301b0c']]),
      lg(u + 'strapV', 0, 0, 0, 1, [[0, '#8f5d36'], [0.5, '#5c3920'], [1, '#2b180b']]),
      lg(u + 'goldH', 0, 0, 1, 0, [[0, '#fff6d2'], [0.35, '#f0c964'], [0.72, '#b5812c'], [1, '#6b4715']]),
      lg(u + 'goldV', 0, 0, 0, 1, [[0, '#fff3c2'], [0.45, '#e2b551'], [1, '#6b4715']]),
      rg(u + 'gem', 0.5, 0.5, 0.5, [[0, '#ffd9cf'], [0.4, '#ff6f57'], [0.8, '#a8191d'], [1, '#47060a']], 0.35, 0.3),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#ffd9a0', 0.26], [1, '#ffd9a0', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="32" rx="28" ry="25" fill="url(#${u}glow)"/>
      <path d="M41.6 30.4 L51.6 31.4 C52.2 40.4 50.4 50 46 58 L37.6 56.8 C42.4 49 43.4 40 41.6 30.4 Z" fill="url(#${u}strapV)" stroke="#1a1008" stroke-width="1.4" stroke-linejoin="round"/>
      <g fill="#1d1209">
        <circle cx="43.8" cy="38.6" r="1.25"/><circle cx="42.6" cy="44.6" r="1.25"/><circle cx="41" cy="50.6" r="1.25"/>
      </g>
      <g fill="#e9c27a" opacity=".55">
        <circle cx="43.4" cy="38.2" r=".5"/><circle cx="42.2" cy="44.2" r=".5"/><circle cx="40.6" cy="50.2" r=".5"/>
      </g>
      <path d="M38.4 55.6 L45.6 56.6 L44.4 60 L38 59.2 Z" fill="url(#${u}goldV)" stroke="#3d2709" stroke-width=".9" stroke-linejoin="round"/>
      <path d="M5.4 20.4 C17 12.4 43 12.4 58.6 19.6 L58.6 31 C43 24.4 17 24.4 5.4 31.2 Z" fill="url(#${u}strap)" stroke="#1a1008" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M7 22.4 C18 15.4 42.6 15.4 57 21.6" fill="none" stroke="#ffdcae" stroke-width="1.2" opacity=".55" stroke-linecap="round"/>
      <path d="M7 29.4 C18 23.4 42.6 23.4 57 28.6" fill="none" stroke="#2a170b" stroke-width="1.3" opacity=".55" stroke-linecap="round"/>
      <path d="M8.6 23.6 C19.6 16.8 42 16.8 56 22.8" fill="none" stroke="#f0d2a0" stroke-width=".8" stroke-dasharray="2 2" opacity=".75"/>
      <path d="M8.6 28.6 C19.6 22.8 42 22.8 56 27.4" fill="none" stroke="#f0d2a0" stroke-width="8" opacity="0"/>
      <path d="M8.6 28.4 C19.6 22.6 42 22.6 56 27.2" fill="none" stroke="#f0d2a0" stroke-width=".8" stroke-dasharray="2 2" opacity=".55"/>
      <circle cx="51.4" cy="24.4" r="1.5" fill="url(#${u}goldV)"/><circle cx="46" cy="22" r="1.2" fill="url(#${u}goldV)"/>
      <circle cx="12.4" cy="25.4" r="1.5" fill="url(#${u}goldV)"/><circle cx="17.6" cy="22.6" r="1.2" fill="url(#${u}goldV)"/>
      <rect x="22.4" y="10.6" width="19.2" height="22.8" rx="3.6" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width="1.4"/>
      <rect x="22.4" y="10.6" width="19.2" height="22.8" rx="3.6" fill="none" stroke="#fff9df" stroke-width=".8" opacity=".5"/>
      <rect x="26" y="14.4" width="12" height="15.2" rx="1.8" fill="#2a170b" stroke="#4d3410" stroke-width="1"/>
      <path d="M26.6 17 C29 15.4 35 15.4 37.4 17" fill="none" stroke="#8a5c32" stroke-width="1" opacity=".8"/>
      <rect x="30.6" y="19" width="2.8" height="9.4" rx="1.2" fill="url(#${u}goldV)" stroke="#3d2709" stroke-width=".7"/>
      <circle cx="32" cy="12.4" r="1.7" fill="url(#${u}gem)" stroke="#5c0d0d" stroke-width=".5"/>
      <circle cx="24.4" cy="14.2" r="1.05" fill="#8a5f20"/><circle cx="39.6" cy="14.2" r="1.05" fill="#8a5f20"/>
      <circle cx="24.4" cy="29.8" r="1.05" fill="#8a5f20"/><circle cx="39.6" cy="29.8" r="1.05" fill="#8a5f20"/>
      <path d="M23.4 12.4 C23.8 11.4 24.6 10.8 25.6 10.6" fill="none" stroke="#ffffff" stroke-width="1.2" opacity=".8" stroke-linecap="round"/>
      ${sparkle(41.6, 13.4, 2.2, '#fff3c2', 0.8)}
    `;
    return { d: D, b: B };
  },

  /* ── 목걸이 (금 사슬 + 사파이어 메달리온) ── */
  amulet: function (u) {
    const gs = ground(u + 'gs', 32, 59.4, 17, 3.6);
    const D = [
      gs.d,
      lg(u + 'chain', 0, 0, 0, 1, [[0, '#fff6d2'], [0.35, '#f0c964'], [0.75, '#a8782c'], [1, '#5c3b10']]),
      lg(u + 'gold', 0, 0, 1, 1, [[0, '#fff6d2'], [0.3, '#f1cb70'], [0.65, '#b8832c'], [1, '#5c3b10']]),
      lg(u + 'goldV', 0, 0, 0, 1, [[0, '#fff3c2'], [0.45, '#e2b551'], [1, '#6b4715']]),
      rg(u + 'gem', 0.5, 0.5, 0.6, [[0, '#eef9ff'], [0.28, '#9cd0ff'], [0.58, '#3d7ce6'], [0.85, '#183a96'], [1, '#081444']], 0.36, 0.28),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#7db6ff', 0.5], [0.55, '#5b9dff', 0.18], [1, '#5b9dff', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="40" rx="22" ry="21" fill="url(#${u}glow)"/>
      <path d="M9.6 6.6 C13.4 21 22.4 29.4 32 33.4 C41.6 29.4 50.6 21 54.4 6.6" fill="none" stroke="#1b1108" stroke-width="4" stroke-linecap="round"/>
      <path d="M9.6 6.6 C13.4 21 22.4 29.4 32 33.4 C41.6 29.4 50.6 21 54.4 6.6" fill="none" stroke="url(#${u}chain)" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M9.6 6.6 C13.4 21 22.4 29.4 32 33.4 C41.6 29.4 50.6 21 54.4 6.6" fill="none" stroke="#fff9df" stroke-width="1" stroke-dasharray="2.2 2.6" stroke-linecap="round" opacity=".85"/>
      <circle cx="32" cy="33" r="3.2" fill="none" stroke="url(#${u}goldV)" stroke-width="2"/>
      <circle cx="32" cy="41.4" r="14.6" fill="url(#${u}gold)" stroke="#1b130a" stroke-width="1.5"/>
      <circle cx="32" cy="41.4" r="12.4" fill="none" stroke="#fff9df" stroke-width=".8" opacity=".55"/>
      <circle cx="32" cy="41.4" r="11.4" fill="#1a2c5c"/>
      <circle cx="32" cy="41.4" r="10.8" fill="url(#${u}gem)" stroke="#0a1638" stroke-width="1"/>
      <path d="M32 31.6 L34.6 38.8 L41.8 41.4 L34.6 44 L32 51.2 L29.4 44 L22.2 41.4 L29.4 38.8 Z" fill="#fff3c2" opacity=".42"/>
      <path d="M32 31.8 V51 M22.4 41.4 H41.6" stroke="#ffe9a8" stroke-width=".9" opacity=".75"/>
      <circle cx="32" cy="41.4" r="2.6" fill="#fff6cf" opacity=".9"/>
      <circle cx="32" cy="41.4" r="1.3" fill="#ffffff"/>
      <path d="M23 34.4 C25 29.8 28.2 27.4 32 26.8" fill="none" stroke="#ffffff" stroke-width="1.5" opacity=".75" stroke-linecap="round"/>
      <circle cx="32" cy="41.4" r="14.6" fill="none" stroke="#2a170b" stroke-width=".6" opacity=".6"/>
      <path d="M32 55.4 C30 58.4 29.6 61 32 62.4 C34.4 61 34 58.4 32 55.4 Z" fill="url(#${u}goldV)" stroke="#3d2709" stroke-width=".9"/>
      <circle cx="32" cy="60" r="1.2" fill="url(#${u}gem)"/>
      ${sparkle(39.4, 34.6, 2.6, '#e9f7ff', 0.9)}
      ${glint(24.6, 47.4, 1.6, '#bfe2ff', 0.7)}
    `;
    return { d: D, b: B };
  },

  /* ── 반지1 (황금 반지 + 루비) ── */
  ring1: function (u) {
    const gs = ground(u + 'gs', 32, 56.6, 20, 3.8);
    const D = [
      gs.d,
      lg(u + 'band', 0, 0, 0, 1, [[0, '#fff7d1'], [0.22, '#f4d27a'], [0.5, '#c9993f'], [0.78, '#8a5f20'], [1, '#3f2909']]),
      lg(u + 'bezel', 0, 0, 1, 1, [[0, '#fff6d2'], [0.4, '#e8bd58'], [1, '#6b4715']]),
      rg(u + 'gem', 0.5, 0.5, 0.6, [[0, '#ffe4da'], [0.25, '#ff8a70'], [0.55, '#e22a25'], [0.85, '#8c1014'], [1, '#3d0408']], 0.35, 0.28),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#ff8a70', 0.42], [0.55, '#ff5a4a', 0.15], [1, '#ff5a4a', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="38" rx="25" ry="24" fill="url(#${u}glow)"/>
      <path fill-rule="evenodd" d="M32 25.4 A17.4 14 0 1 0 32 53.4 A17.4 14 0 1 0 32 25.4 Z M32 32.4 A11.4 8.2 0 1 1 32 48.8 A11.4 8.2 0 1 1 32 32.4 Z" fill="url(#${u}band)" stroke="#1b130a" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M17 31.6 C19.4 26.4 25 23.4 32 23.4 C39 23.4 44.6 26.4 47 31.6" fill="none" stroke="#ffffff" stroke-width="1.6" opacity=".7" stroke-linecap="round"/>
      <path d="M47.6 45.4 C45 50.4 39.4 53.6 32 53.6 C24.6 53.6 19 50.4 16.4 45.4" fill="none" stroke="#2a170b" stroke-width="1.6" opacity=".55" stroke-linecap="round"/>
      <path d="M21.6 44.6 C25.4 49 28.6 50.4 32 50.4 C35.4 50.4 38.6 49 42.4 44.6" fill="none" stroke="#fff3c2" stroke-width=".9" opacity=".5" stroke-linecap="round"/>
      <path d="M20.6 30.4 C22.4 28.2 25 26.8 27.6 26.2" fill="none" stroke="#ffffff" stroke-width="1.4" opacity=".8" stroke-linecap="round"/>
      <circle cx="32" cy="20.6" r="10" fill="url(#${u}bezel)" stroke="#3d2709" stroke-width="1.2"/>
      <path d="M32 10.6 L40.6 20.6 L32 31 L23.4 20.6 Z" fill="url(#${u}gem)" stroke="#4d0609" stroke-width="1"/>
      <path d="M32 10.6 L23.4 20.6 L32 31 Z" fill="#ffffff" opacity=".16"/>
      <path d="M32 11.6 L26.4 20.6 M32 11.6 L37.6 20.6" stroke="#ffd2c4" stroke-width=".8" opacity=".6"/>
      <ellipse cx="28.8" cy="16.8" rx="2.6" ry="1.8" fill="#ffffff" opacity=".7" transform="rotate(-32 28.8 16.8)"/>
      <path d="M24 13.4 C24.8 11.4 26.4 10 28.6 9.4" fill="none" stroke="#fff9df" stroke-width="1.3" opacity=".85" stroke-linecap="round"/>
      <circle cx="22.4" cy="22.6" r="1.5" fill="url(#${u}bezel)" stroke="#3d2709" stroke-width=".6"/>
      <circle cx="41.6" cy="22.6" r="1.5" fill="url(#${u}bezel)" stroke="#3d2709" stroke-width=".6"/>
      <circle cx="32" cy="31.8" r="1.4" fill="url(#${u}bezel)" stroke="#3d2709" stroke-width=".6"/>
      ${sparkle(40.6, 13.8, 2.8, '#ffffff', 0.9)}
    `;
    return { d: D, b: B };
  },

  /* ── 반지2 (은빛 반지 + 에메랄드 쿠션 컷) ── */
  ring2: function (u) {
    const gs = ground(u + 'gs', 32, 57, 20, 3.8);
    const D = [
      gs.d,
      lg(u + 'band', 0, 0, 0, 1, [[0, '#ffffff'], [0.24, '#dbe5ef'], [0.52, '#9aabbc'], [0.78, '#5d6d81'], [1, '#2c3745']]),
      lg(u + 'bezel', 0, 0, 1, 1, [[0, '#fff6d2'], [0.4, '#e8bd58'], [1, '#6b4715']]),
      rg(u + 'gem', 0.5, 0.5, 0.6, [[0, '#e8fff4'], [0.28, '#8af0c0'], [0.58, '#1fae76'], [0.85, '#0b5a3c'], [1, '#03261a']], 0.34, 0.28),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#63e6ac', 0.42], [0.55, '#3ed698', 0.15], [1, '#3ed698', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="38" rx="25" ry="24" fill="url(#${u}glow)"/>
      <g transform="rotate(-10 32 36)">
        <path fill-rule="evenodd" d="M32 26.4 A16.6 13.6 0 1 0 32 53.6 A16.6 13.6 0 1 0 32 26.4 Z M32 33.6 A10.8 7.8 0 1 1 32 49.2 A10.8 7.8 0 1 1 32 33.6 Z" fill="url(#${u}band)" stroke="#13100c" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M17.4 32.4 C19.8 27.4 25.2 24.6 32 24.6 C38.8 24.6 44.2 27.4 46.6 32.4" fill="none" stroke="#ffffff" stroke-width="1.6" opacity=".85" stroke-linecap="round"/>
        <path d="M47 46 C44.6 51 39.2 54 32 54 C24.8 54 19.4 51 17 46" fill="none" stroke="#10161e" stroke-width="1.6" opacity=".6" stroke-linecap="round"/>
        <path d="M19.4 38 L44.6 38" stroke="#4a5a6e" stroke-width=".8" opacity=".5"/>
        <path d="M20.6 43.6 L43.4 43.6" stroke="#dfe8f1" stroke-width=".8" opacity=".55"/>
        <path d="M21 30.4 C23 28 25.6 26.6 28.4 26" fill="none" stroke="#ffffff" stroke-width="1.4" opacity=".9" stroke-linecap="round"/>
        <rect x="25.4" y="12.4" width="13.2" height="13.2" rx="2.2" fill="url(#${u}bezel)" stroke="#3d2709" stroke-width="1.2" transform="rotate(45 32 19)"/>
        <rect x="27.4" y="14.4" width="9.2" height="9.2" rx="1.2" fill="url(#${u}gem)" stroke="#053624" stroke-width="1" transform="rotate(45 32 19)"/>
        <rect x="28.8" y="15.8" width="3.6" height="3.6" rx=".6" fill="#ffffff" opacity=".5" transform="rotate(45 30.6 17.6)"/>
        <path d="M26 13 L32 7 L38 13" fill="none" stroke="#fff9df" stroke-width="1.1" opacity=".85" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="22.6" cy="22.6" r="1.7" fill="#ffffff" stroke="#5d6d81" stroke-width=".5"/>
        <circle cx="41.4" cy="22.6" r="1.7" fill="#ffffff" stroke="#5d6d81" stroke-width=".5"/>
        <circle cx="32" cy="31.4" r="1.3" fill="url(#${u}bezel)" stroke="#3d2709" stroke-width=".5"/>
        ${sparkle(40.4, 12.6, 2.6, '#ffffff', 0.9)}
        ${glint(20.6, 18.4, 1.6, '#d6fff0', 0.75)}
      </g>
    `;
    return { d: D, b: B };
  }
};
/* ════════════════════════════════════════════════════════════════════════════
 * 2) 아버지의 유품 4직업 — Lv1 낡은 원형 4종 + Lv45 불꽃 오라 최종형 4종
 *    (heirloom_rusty_sword · heirloom_oak_staff · heirloom_tooth_daggers · heirloom_hunt_bow
 *     + heirloom_dawn_sword · heirloom_dawn_staff · heirloom_dawn_daggers · heirloom_dawn_bow)
 * ══════════════════════════════════════════════════════════════════════════ */

/* Lv 45 불꽃 오라 최종형 변형 배지 (앤틱골드 테두리 + 불씨 문양) */
function dawnBadge(u, x, y, s) {
  const sc = s || 1;
  return {
    d: [
      rg(u + 'bgold', 0.5, 0.5, 0.5, [[0, '#fff6d2'], [0.38, '#f0c964'], [0.78, '#a8782c'], [1, '#5c3b10']]),
      rg(u + 'bbg', 0.5, 0.5, 0.5, [[0, '#6a220c'], [0.6, '#2c0d04'], [1, '#120603']]),
      lg(u + 'bfl', 0, 1, 0, 0, [[0, '#ff7a1c'], [0.5, '#ffc14d'], [1, '#fff8cc']])
    ].join(''),
    b: `<g transform="translate(${x} ${y}) scale(${sc})">
      <circle r="10.4" fill="#120a05" opacity=".45" transform="translate(.8 1)"/>
      <circle r="10.2" fill="url(#${u}bgold)" stroke="#1b130a" stroke-width="1.3"/>
      <circle r="8.4" fill="url(#${u}bbg)" stroke="#fff0bd" stroke-width=".6" opacity=".9"/>
      <circle r="9.3" fill="none" stroke="#fff0bd" stroke-width=".55" opacity=".55" stroke-dasharray="1.2 2.2"/>
      <path d="M0 -6 C1.8 -2.8 4.6 -1 4.2 1.8 C4 4.2 2.2 5.8 0 6.4 C-2.2 5.8 -4 4.2 -4.2 1.8 C-4.6 -1 -1.8 -2.8 0 -6 Z" fill="url(#${u}bfl)"/>
      <path d="M0 -2.6 C1 -.8 2.2 .2 2 2 C1.9 3.1 1 3.8 0 4.2 C-1 3.8 -1.9 3.1 -2 2 C-2.2 .2 -1 -.8 0 -2.6 Z" fill="#fff8cc" opacity=".92"/>
      <path d="M-9.4 -4.6 C-10.8 -5.6 -12.2 -5.4 -13.2 -4.4 C-12 -3.6 -10.6 -3.8 -9.4 -4.6 Z M9.4 -4.6 C10.8 -5.6 12.2 -5.4 13.2 -4.4 C12 -3.6 10.6 -3.8 9.4 -4.6 Z" fill="url(#${u}bgold)" stroke="#3d2709" stroke-width=".5"/>
      ${sparkle(7.8, -7.6, 1.8, '#fff3c2', 0.95)}
    </g>`
  };
}

const HEIRLOOM_DRAWERS = {

  /* ── 녹슨 아버지의 쇠검 (Lv 1 · 전사) ── */
  heirloom_rusty_sword: function (u) {
    const gs = ground(u + 'gs', 32, 59, 21, 4);
    const D = [
      gs.d,
      lg(u + 'blade', 0, 0, 1, 0, [[0, '#eef1f1'], [0.25, '#bcc3c4'], [0.55, '#838c90'], [0.82, '#4d565c'], [1, '#262d32']]),
      lg(u + 'rust', 0, 0, 0.6, 1, [[0, '#c27a42', 0.9], [0.45, '#8f4f24', 0.85], [1, '#4a2410', 0.9]]),
      lg(u + 'guard', 0, 0, 1, 0, [[0, '#d2b78c'], [0.35, '#9a7c4e'], [0.7, '#5e4828'], [1, '#2c2010']]),
      lg(u + 'grip', 0, 0, 1, 0, [[0, '#a17c56'], [0.4, '#745437'], [0.8, '#452f1b'], [1, '#2a1b0e']]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#d9cfc0', 0.20], [1, '#d9cfc0', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="32" rx="27" ry="27" fill="url(#${u}glow)"/>
      <g transform="rotate(-135 32 32)">
        <path d="M32 3.4 L36 9.4 L36.2 15 L34.8 17.4 L36 19.4 L36 28.6 L36.6 37 L27.6 37 L28.3 30 L27.2 27.6 L28.4 25.4 L27.6 18.6 L28.6 16 L27.9 9.6 Z" fill="url(#${u}blade)" stroke="#14100c" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M32 3.4 L27.9 9.6 L28.6 16 L27.6 18.6 L28.4 25.4 L27.2 27.6 L28.3 30 L27.6 37 L30.8 37 L30.8 9.8 Z" fill="#f4f6f6" opacity=".38"/>
        <path d="M32 8.6 L32 34.4" stroke="#2c3338" stroke-width="1.1" opacity=".75"/>
        <path d="M31 9.4 L31 33.6" stroke="#ffffff" stroke-width=".7" opacity=".45"/>
        <path d="M35.4 21.6 C33 23.4 29.4 24.6 28.2 27.8 C27.6 30.4 28.4 33.6 27.8 36.6 L33.4 36.6 C33 33 35 30 36 27.4 Z" fill="url(#${u}rust)" opacity=".85"/>
        <path d="M29.4 11.6 C31.4 12.4 34 13.4 35.8 15.6 L35.8 19.4 C34 18 31.6 17.2 29 16.8 Z" fill="url(#${u}rust)" opacity=".72"/>
        <path d="M31.2 19 C32.6 20 32.8 22.6 31.4 24.6" fill="none" stroke="#2a1a0e" stroke-width=".8" opacity=".8"/>
        <path d="M33.2 28 C34.6 29.6 34.2 32 33 33.6" fill="none" stroke="#2a1a0e" stroke-width=".8" opacity=".75"/>
        <g fill="#3d2412" opacity=".85">
          <circle cx="33.6" cy="12.4" r=".7"/><circle cx="30.4" cy="14.6" r=".55"/><circle cx="33.8" cy="24.6" r=".8"/>
          <circle cx="29.8" cy="29.6" r=".65"/><circle cx="31.4" cy="33.4" r=".6"/><circle cx="34.4" cy="34.8" r=".55"/>
          <circle cx="35" cy="16.4" r=".45"/><circle cx="29" cy="22.4" r=".5"/>
        </g>
        <path d="M34.8 15.8 L36.2 15.4 M27.2 27.6 L28.4 27.2" stroke="#ffe0b8" stroke-width=".7" opacity=".5"/>
        <path d="M18.2 37.8 C23 36.6 28 37 32 37.2 C36 37 41 36.6 45.8 37.8 L45 41.8 C41 41.2 36 41.4 32 41.4 C28 41.4 23 41.2 19 41.8 Z" fill="url(#${u}guard)" stroke="#1b130a" stroke-width="1.3" stroke-linejoin="round"/>
        <path d="M19.6 39 C24 38 28 38.2 32 38.4 C36 38.2 40 38 44.4 39" fill="none" stroke="#fff3d4" stroke-width=".9" opacity=".55" stroke-linecap="round"/>
        <circle cx="21.4" cy="39.6" r="1.3" fill="#4a3a22"/><circle cx="42.6" cy="39.6" r="1.3" fill="#4a3a22"/>
        <circle cx="21.2" cy="39.4" r=".5" fill="#e6d2ac" opacity=".7"/><circle cx="42.4" cy="39.4" r=".5" fill="#e6d2ac" opacity=".7"/>
        <circle cx="24.6" cy="39.4" r=".6" fill="#5d7a66" opacity=".55"/><circle cx="39.4" cy="39.8" r=".7" fill="#5d7a66" opacity=".5"/>
        <path d="M28.6 41.8 L35.4 41.8 L35 55.2 L29 55.2 Z" fill="url(#${u}grip)" stroke="#1a110a" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M28.8 45 L35.2 43.8 M28.8 48.4 L35.2 47.2 M29 51.8 L35 50.6" stroke="#2a1a0e" stroke-width="1.15" opacity=".85"/>
        <path d="M29.6 42.6 L29.9 54" stroke="#ffe6c2" stroke-width=".7" opacity=".4" stroke-linecap="round"/>
        <path d="M29.2 47.6 C26.6 49 25 51 24.6 53.4 M34.8 50.8 C36.6 52 37.2 53.6 37 55.4" fill="none" stroke="#8a6a48" stroke-width="1" opacity=".8" stroke-linecap="round"/>
        <circle cx="32" cy="57.8" r="4" fill="none" stroke="url(#${u}guard)" stroke-width="2.4"/>
        <circle cx="32" cy="57.8" r="4" fill="none" stroke="#1b130a" stroke-width=".7" opacity=".7"/>
        <path d="M29 56.4 C30 55.2 31 54.8 32 54.8" fill="none" stroke="#fff3d4" stroke-width=".8" opacity=".6" stroke-linecap="round"/>
        <path d="M29.6 57.2 C31 59.6 33.4 59.8 35 58" fill="none" stroke="#7a5a38" stroke-width="1.1" stroke-linecap="round"/>
      </g>
      ${glint(39.6, 27.4, 1.8, '#ffffff', 0.55)}
    `;
    return { d: D, b: B };
  },

  /* ── 여명의 대성검 (Lv 45 · 전사 최종형 · 불꽃 오라) ── */
  heirloom_dawn_sword: function (u) {
    const gs = ground(u + 'gs', 32, 59, 22, 4.2);
    const bd = dawnBadge(u, 51.4, 51.4, 1);
    const D = [
      gs.d,
      lg(u + 'blade', 0, 0, 1, 0, [[0, '#ffffff'], [0.3, '#e9f0f6'], [0.6, '#b9c8d8'], [0.84, '#7a8ca3'], [1, '#3a4759']]),
      lg(u + 'edge', 0, 0, 1, 0, [[0, '#fff8cc'], [0.5, '#ffd76a'], [1, '#ff9a2e']]),
      lg(u + 'guard', 0, 0, 1, 0, [[0, '#fff8d8'], [0.32, '#f4cf70'], [0.66, '#c0902f'], [1, '#6b4715']]),
      lg(u + 'guardV', 0, 0, 0, 1, [[0, '#fff3c2'], [0.45, '#e2b551'], [1, '#6b4715']]),
      lg(u + 'grip', 0, 0, 1, 0, [[0, '#a83a32'], [0.45, '#761f1e'], [1, '#3a0c0d']]),
      lg(u + 'aura', 0, 1, 0, 0, [[0, '#ff6a16', 0.15], [0.35, '#ff8a24', 0.62], [0.72, '#ffc552', 0.8], [1, '#fff6c2', 0.85]]),
      rg(u + 'gem', 0.5, 0.5, 0.5, [[0, '#fffbe0'], [0.3, '#ffe08a'], [0.6, '#ffb13b'], [0.85, '#e3561a'], [1, '#7e2708']], 0.36, 0.3),
      rg(u + 'halo', 0.5, 0.5, 0.5, [[0, '#ffb347', 0.6], [0.5, '#ff8a2a', 0.28], [1, '#ff8a2a', 0]]),
      rg(u + 'ember', 0.5, 0.5, 0.5, [[0, '#fff8cc'], [0.45, '#ffb13b'], [1, '#ff6a16', 0.2]])
    ].join('') + bd.d;
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="32" rx="30" ry="30" fill="url(#${u}halo)"/>
      <g transform="rotate(-135 32 32)">
        <path d="M32 -3 C22 7 19.4 16 21.6 24.6 C23 30 24.4 34 25.4 40 L38.6 40 C39.6 34 41 30 42.4 24.6 C44.6 16 42 7 32 -3 Z" fill="url(#${u}aura)" opacity=".9"/>
        <path d="M27 6 C21 12 20 20 23 27 C25 23 25.4 19 26.8 15.6 C27.6 18 29 19.6 30 22 C30.4 16 30 11 32 4 Z" fill="#ffd76a" opacity=".65"/>
        <path d="M37 6 C43 12 44 20 41 27 C39 23 38.6 19 37.2 15.6 C36.4 18 35 19.6 34 22 C33.6 16 34 11 32 4 Z" fill="#ffb347" opacity=".6"/>
        <path d="M32 1.8 L36.8 8.4 L36.8 37.6 L27.2 37.6 L27.2 8.4 Z" fill="url(#${u}blade)" stroke="#1b130a" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M32 1.8 L27.2 8.4 L27.2 37.6 L30.5 37.6 L30.5 9.4 Z" fill="#ffffff" opacity=".6"/>
        <path d="M27.6 8.8 L27.6 37.2 M36.4 8.8 L36.4 37.2" stroke="url(#${u}edge)" stroke-width="1.3" opacity=".95"/>
        <path d="M32 8.4 L32 35.6" stroke="#fff8cc" stroke-width="1.6" opacity=".95"/>
        <path d="M32 8.4 L32 35.6" stroke="#ffb13b" stroke-width="2.6" opacity=".35"/>
        <path d="M32 12 L34.6 15 L32 18 L29.4 15 Z M32 21 L34.2 24 L32 27 L29.8 24 Z M32 29.4 L33.8 32 L32 34.4 L30.2 32 Z" fill="none" stroke="#fff3b0" stroke-width="1.1" stroke-linejoin="round" opacity=".95"/>
        <path d="M12.6 38 C16.6 35.8 21 36.6 24.4 37.6 L39.6 37.6 C43 36.6 47.4 35.8 51.4 38 L50.6 40.4 L47.6 44.8 L44.8 43.6 L40.6 42.8 L23.4 42.8 L19.2 43.6 L16.4 44.8 L13.4 40.4 Z" fill="url(#${u}guard)" stroke="#3d2709" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M14.6 38.8 C18.4 37.4 21.6 38 24.6 38.8 L39.4 38.8 C42.4 38 45.6 37.4 49.4 38.8" fill="none" stroke="#fffbe6" stroke-width="1" opacity=".85" stroke-linecap="round"/>
        <circle cx="32" cy="41" r="5" fill="url(#${u}guardV)" stroke="#3d2709" stroke-width="1"/>
        <circle cx="32" cy="41" r="3.6" fill="url(#${u}gem)" stroke="#6b1d07" stroke-width=".6"/>
        <circle cx="30.8" cy="39.6" r="1" fill="#ffffff" opacity=".85"/>
        <circle cx="15.6" cy="41.4" r="1.9" fill="url(#${u}gem)" stroke="#3d2709" stroke-width=".6"/>
        <circle cx="48.4" cy="41.4" r="1.9" fill="url(#${u}gem)" stroke="#3d2709" stroke-width=".6"/>
        <path d="M28.2 43.6 L35.8 43.6 L35.4 55.8 L28.6 55.8 Z" fill="url(#${u}grip)" stroke="#1c0a08" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M28.6 46.6 L35.5 45.4 M28.6 49.8 L35.5 48.6 M28.8 53 L35.4 51.8" stroke="#f0c964" stroke-width="1.1" opacity=".9"/>
        <path d="M29.6 44.6 L29.9 54.6" stroke="#ffd0c2" stroke-width=".8" opacity=".5" stroke-linecap="round"/>
        <circle cx="32" cy="58.4" r="4.6" fill="url(#${u}guardV)" stroke="#3d2709" stroke-width="1.1"/>
        <circle cx="32" cy="58.4" r="2.4" fill="url(#${u}gem)"/>
        <path d="M32 53.8 V53.2 M32 62.4 V63 M27.4 58.4 H26.8 M37.2 58.4 H37.8" stroke="#fff3c2" stroke-width="1" stroke-linecap="round" opacity=".8"/>
      </g>
      <circle cx="19.4" cy="44.6" r="1.8" fill="url(#${u}ember)" opacity=".9"/>
      <circle cx="14.6" cy="35.4" r="1.3" fill="url(#${u}ember)" opacity=".85"/>
      <circle cx="44.6" cy="19.6" r="1.6" fill="url(#${u}ember)" opacity=".9"/>
      <circle cx="48.4" cy="27.4" r="1.2" fill="url(#${u}ember)" opacity=".8"/>
      <circle cx="24.4" cy="15.4" r="1.2" fill="url(#${u}ember)" opacity=".8"/>
      ${sparkle(41.4, 21.4, 3, '#fffbe6', 0.95)}
      ${glint(20.4, 41.4, 2, '#ffd76a', 0.8)}
      ${bd.b}
    `;
    return { d: D, b: B };
  },

  /* ── 금 간 참나무 지팡이 (Lv 1 · 마법사) ── */
  heirloom_oak_staff: function (u) {
    const gs = ground(u + 'gs', 32, 59, 21, 4);
    const D = [
      gs.d,
      lg(u + 'wood', 0, 0, 1, 0, [[0, '#dcbd90'], [0.3, '#b08a5c'], [0.62, '#7a5834'], [1, '#3d2915']]),
      lg(u + 'crystal', 0, 0, 1, 1, [[0, '#f2f6f7'], [0.3, '#c6d3da'], [0.6, '#8ea3b1'], [0.85, '#566b7c'], [1, '#2c3a47']]),
      lg(u + 'bind', 0, 0, 1, 0, [[0, '#b99262'], [0.45, '#7d5a36'], [1, '#3c2813']]),
      lg(u + 'leaf', 0, 0, 1, 1, [[0, '#cfe89a'], [0.5, '#7fae4e'], [1, '#385a22']]),
      rg(u + 'gn', 0.5, 0.5, 0.5, [[0, '#c6d3da', 0.35], [1, '#c6d3da', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <g transform="rotate(28 32 32)">
        <ellipse cx="32" cy="12" rx="17" ry="16" fill="url(#${u}gn)"/>
        <path d="M28.4 61 C26.6 52 29.4 45 28.2 38 C27.4 32 30.2 27 30.4 21.4 L35.2 21.4 C34.4 28 32.6 33 33.6 39 C34.6 46 31.8 53 32.2 61 Z" fill="url(#${u}wood)" stroke="#1c1108" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M29.8 58.4 C28.8 51 30.4 45 29.8 38.6 C29.4 33 31.4 28 31.8 23.4" fill="none" stroke="#f6e3c4" stroke-width="1.1" opacity=".55" stroke-linecap="round"/>
        <path d="M30.6 34 C31.4 38 31.8 42 31.2 47 C30.8 51 30 55 30.2 58" fill="none" stroke="#3a2513" stroke-width=".9" opacity=".7"/>
        <path d="M28.8 50.4 C27.6 48 27.8 45 29.2 43.6 C30.8 45 31 48 29.8 50.4 Z" fill="none" stroke="#4a3018" stroke-width=".9" opacity=".85"/>
        <ellipse cx="29.8" cy="47.4" rx="1.3" ry="1.9" fill="#3a2513" opacity=".85"/>
        <path d="M33.6 31.4 C36.8 28.6 40 28.4 42.6 30.6 C39.8 31.4 37.4 32.6 35.4 34.4 Z" fill="url(#${u}wood)" stroke="#1c1108" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M34.6 20.4 C33 15.4 28.6 12.6 25.6 10.6 C26.4 15 28.6 18.6 31.6 20.8 Z" fill="url(#${u}bind)" stroke="#1c1108" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M29.6 20.4 C31 16 35.4 13.4 38.4 11.6 C37.8 16 35.4 19.2 32.8 21.2 Z" fill="url(#${u}bind)" stroke="#1c1108" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M32.8 2.8 L40.4 10.6 L38.4 17 L34 21 L29.2 18.6 L25.6 10.6 Z" fill="url(#${u}crystal)" stroke="#16222b" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M32.8 2.8 L25.6 10.6 L29.2 18.6 L34 21 L32.8 14 Z" fill="#ffffff" opacity=".42"/>
        <path d="M32.8 2.8 L40.4 10.6 L38.4 17 L34 21 L32.8 14 Z" fill="#16222b" opacity=".32"/>
        <path d="M32.8 3.4 L30.4 9 L34.6 12.2 L31.4 17.6" fill="none" stroke="#22313c" stroke-width="1.3" stroke-linejoin="round"/>
        <path d="M33.4 3.2 L31.2 8.8 M35 12.4 L35.8 15.6" stroke="#ffffff" stroke-width=".7" opacity=".65" stroke-linecap="round"/>
        <path d="M29.4 19.4 C31 21.4 34 21.6 35.8 19.6" fill="none" stroke="#e6cfa6" stroke-width="1.2" stroke-dasharray="1.6 1.4" stroke-linecap="round"/>
        <rect x="28.4" y="22.2" width="8.4" height="3" rx=".8" fill="url(#${u}bind)" stroke="#1c1108" stroke-width=".9"/>
        <path d="M37.2 27.6 C41 25 45 25.6 47.2 28.2 C43.8 29.4 40.6 30 37.4 30.4 Z" fill="url(#${u}leaf)" stroke="#1f3311" stroke-width="1" stroke-linejoin="round"/>
        <path d="M38 28.6 C41 27.4 43.8 27.4 46 28.2" fill="none" stroke="#e6f7bd" stroke-width=".7" opacity=".65" stroke-linecap="round"/>
        <path d="M38.8 30 C39.6 32.2 41 33.4 43 33.8 C43.4 31.8 42.6 30.4 41.2 29.8 Z" fill="#a6783e" stroke="#33200e" stroke-width=".9"/>
        ${glint(30.4, 8.4, 1.6, '#ffffff', 0.6)}
      </g>
    `;
    return { d: D, b: B };
  },

  /* ── 여명의 대성지팡이 (Lv 45 · 마법사 최종형 · 불꽃 오라) ── */
  heirloom_dawn_staff: function (u) {
    const gs = ground(u + 'gs', 32, 59, 21, 4);
    const bd = dawnBadge(u, 51.4, 51.4, 1);
    const D = [
      gs.d,
      lg(u + 'wood', 0, 0, 1, 0, [[0, '#f0d6a6'], [0.3, '#c49a66'], [0.62, '#8a6038'], [1, '#4a3018']]),
      lg(u + 'goldH', 0, 0, 1, 0, [[0, '#fff8d8'], [0.35, '#f4cf70'], [0.7, '#c0902f'], [1, '#6b4715']]),
      lg(u + 'goldV', 0, 0, 0, 1, [[0, '#fff3c2'], [0.45, '#e2b551'], [1, '#6b4715']]),
      lg(u + 'crystal', 0, 0, 1, 1, [[0, '#fffdf0'], [0.25, '#fff3b0'], [0.5, '#ffc94f'], [0.78, '#f07a1e'], [1, '#8c2a08']]),
      rg(u + 'core', 0.5, 0.5, 0.5, [[0, '#ffffff'], [0.35, '#fff6c2'], [0.7, '#ffc14d'], [1, '#e3561a']], 0.4, 0.34),
      rg(u + 'halo', 0.5, 0.5, 0.5, [[0, '#ffb347', 0.68], [0.5, '#ff8a2a', 0.3], [1, '#ff8a2a', 0]]),
      rg(u + 'ember', 0.5, 0.5, 0.5, [[0, '#fff8cc'], [0.45, '#ffb13b'], [1, '#ff6a16', 0.2]])
    ].join('') + bd.d;
    const B = `
      ${gs.b}
      <g transform="rotate(28 32 32)">
        <ellipse cx="33" cy="12" rx="22" ry="20" fill="url(#${u}halo)"/>
        <path d="M32.8 -4 C24.6 3 22.6 10.4 24.6 17.4 C26 22.4 27 26 27.6 30 L38 30 C38.6 26 39.6 22.4 41 17.4 C43 10.4 41 3 32.8 -4 Z" fill="#ffc14d" opacity=".7"/>
        <path d="M27.6 4 C22.4 8 21.6 14 24.4 19.4 C25.6 16.4 26.4 13.4 27.6 11 C28.4 13 29.6 14.6 30.4 16.6 C30.6 11.6 30.6 7.6 32.8 1.4 Z" fill="#ffe08a" opacity=".75"/>
        <path d="M38 4 C43.2 8 44 14 41.2 19.4 C40 16.4 39.2 13.4 38 11 C37.2 13 36 14.6 35.2 16.6 C35 11.6 35 7.6 32.8 1.4 Z" fill="#ff9a2e" opacity=".7"/>
        <path d="M28 61 C26 52 28.8 45 27.6 38 C26.8 32 29.6 27 29.8 21.4 L35.4 21.4 C34.6 28 32.8 33 33.8 39 C34.8 46 32 53 32.4 61 Z" fill="url(#${u}wood)" stroke="#1c1108" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M29.4 58.4 C28.4 51 30 45 29.4 38.6 C29 33 31 28 31.4 23.4" fill="none" stroke="#fff0d4" stroke-width="1.1" opacity=".6" stroke-linecap="round"/>
        <path d="M30 34 L31.2 39.4 L30.2 45 L32.4 50.4 L30.6 56.6 M33 38.4 L33.4 43.4 L32.6 47.6" fill="none" stroke="#ffd76a" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" opacity=".95"/>
        <path d="M28.2 38.6 L35.4 38.6 L35.2 43 L28.4 43 Z" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width="1"/>
        <path d="M28.8 40.8 L35 40.8" stroke="#fff8d8" stroke-width=".8" opacity=".9"/>
        <path d="M27.2 50.6 L34.8 50.6 L34.6 54.4 L27.4 54.4 Z" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width="1"/>
        <path d="M28 22.6 L36 22.6 L36 27 L28 27 Z" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width="1"/>
        <path d="M29 24.8 L35 24.8" stroke="#4d3410" stroke-width=".8" opacity=".7"/>
        <path d="M26.4 27 C19.6 20.6 20.4 11.6 28.4 6.6 C26.4 12.4 27.6 18.8 31.6 23.6 Z" fill="url(#${u}goldV)" stroke="#3d2709" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M40 27 C46.8 20.6 46 11.6 38 6.6 C40 12.4 38.8 18.8 34.8 23.6 Z" fill="url(#${u}goldV)" stroke="#3d2709" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M24.4 20 C24 14 26 9.8 29 7.6" fill="none" stroke="#fffbe6" stroke-width="1" opacity=".85" stroke-linecap="round"/>
        <path d="M42 20 C42.4 14 40.4 9.8 37.4 7.6" fill="none" stroke="#fffbe6" stroke-width="1" opacity=".8" stroke-linecap="round"/>
        <path d="M33 0.6 L41 10.6 L38.4 21.6 L29.2 21.6 L25.4 10.6 Z" fill="url(#${u}crystal)" stroke="#4a1606" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M33 0.6 L25.4 10.6 L29.2 21.6 L33 14 Z" fill="#ffffff" opacity=".55"/>
        <path d="M33 0.6 L41 10.6 L38.4 21.6 L33 14 Z" fill="#7e2708" opacity=".3"/>
        <path d="M33 2.4 V21" stroke="#fffbe6" stroke-width="1" opacity=".85"/>
        <circle cx="32" cy="11.4" r="5.6" fill="url(#${u}core)"/>
        <path d="M29 8.2 L31 6.4" stroke="#ffffff" stroke-width="1.3" opacity=".9" stroke-linecap="round"/>
        ${sparkle(42.4, 5.8, 2.8, '#fffbe6', 0.95)}
        ${glint(23.4, 5.4, 2, '#ffe08a', 0.85)}
        <circle cx="44.4" cy="26.4" r="1.5" fill="url(#${u}ember)"/>
        <circle cx="21.4" cy="31.4" r="1.4" fill="url(#${u}ember)"/>
      </g>
      <circle cx="52.4" cy="24.4" r="1.5" fill="url(#${u}ember)" opacity=".85"/>
      ${bd.b}
    `;
    return { d: D, b: B };
  },

  /* ── 이빨 나간 쌍단검 (Lv 1 · 도적) ── */
  heirloom_tooth_daggers: function (u) {
    const gs = ground(u + 'gs', 32, 58.6, 23, 4);
    const D = [
      gs.d,
      lg(u + 'blade', 0, 0, 1, 0, [[0, '#f0f1ef'], [0.3, '#c3c7c4'], [0.62, '#8a918f'], [0.86, '#525b59'], [1, '#2a3130']]),
      lg(u + 'tarnish', 0, 0, 0.6, 1, [[0, '#b07a48', 0.85], [0.5, '#7a4c28', 0.8], [1, '#40240f', 0.9]]),
      lg(u + 'guard', 0, 0, 1, 0, [[0, '#cdb68e'], [0.4, '#977c52'], [0.75, '#5a4628'], [1, '#291e10']]),
      lg(u + 'grip', 0, 0, 1, 0, [[0, '#d6c6a8'], [0.45, '#a08a66'], [1, '#54432c']]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#d9cfc0', 0.20], [1, '#d9cfc0', 0]])
    ].join('');
    const one = (rot, op) => `
      <g transform="rotate(${rot} 32 32)" opacity="${op}">
        <path d="M32 2.8 C35.4 7.2 36.8 12 37 18 L34.2 20.6 L37.2 23 L36.6 34 L27.6 34 L26.8 21.6 L29.6 19.4 L26.6 17.4 C26.8 12 28.4 7.2 32 2.8 Z" fill="url(#${u}blade)" stroke="#12100c" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M32 2.8 C28.4 7.2 26.8 12 26.6 17.4 L29.6 19.4 L26.8 21.6 L27.6 34 L30.6 34 L30.6 9.6 Z" fill="#f6f6f4" opacity=".4"/>
        <path d="M32 8.4 L32 32.4" stroke="#2c3130" stroke-width="1.1" opacity=".75"/>
        <path d="M36.2 24.4 C34 26 30.4 27 29.2 29.6 L28 33.8 L33.4 33.8 C33.4 31 34.8 28.8 36.2 27 Z" fill="url(#${u}tarnish)" opacity=".82"/>
        <path d="M28.8 12 C30.6 12.6 32.6 13.6 34.4 15.4 L34.8 17.6 C33 16.4 31 15.6 28.6 15.2 Z" fill="url(#${u}tarnish)" opacity=".7"/>
        <g fill="#38200e" opacity=".85">
          <circle cx="33.4" cy="12.4" r=".7"/><circle cx="30.4" cy="23.4" r=".6"/><circle cx="33.6" cy="29.4" r=".75"/>
          <circle cx="31" cy="31.6" r=".55"/><circle cx="35" cy="15.4" r=".5"/>
        </g>
        <path d="M29 25.6 L31.4 26.4 M32.6 30.6 L34.4 31.2" stroke="#e9dfcc" stroke-width=".7" opacity=".6"/>
        <path d="M23.8 34.4 C26.8 33.2 29.4 33.8 30.4 34.4 L33.6 34.4 C34.6 33.8 37.2 33.2 40.2 34.4 L39.8 38.2 L24.2 38.2 Z" fill="url(#${u}guard)" stroke="#1b130a" stroke-width="1.15" stroke-linejoin="round"/>
        <path d="M25.2 35.2 L30 35.2 M34 35.2 L38.8 35.2" stroke="#fff3d4" stroke-width=".8" opacity=".55" stroke-linecap="round"/>
        <circle cx="32" cy="36.2" r="1.4" fill="#3a2c18"/>
        <path d="M29.8 38.4 L34.2 38.4 L33.9 51 L30.1 51 Z" fill="url(#${u}grip)" stroke="#1a120b" stroke-width="1.1"/>
        <path d="M30 40.8 L34 39.8 M30 43.6 L34 42.6 M30 46.4 L34 45.4 M30 49.2 L33.9 48.2" stroke="#4a3a24" stroke-width="1" opacity=".8"/>
        <path d="M30.6 50.8 C29 52.6 27.8 54.4 27.6 56.8 M33.6 50.4 C35.2 52 36 53.8 36.2 55.8" fill="none" stroke="#c9b896" stroke-width="1" opacity=".85" stroke-linecap="round"/>
        <circle cx="32" cy="54.4" r="3.2" fill="none" stroke="url(#${u}guard)" stroke-width="2"/>
        <path d="M30.4 56.6 C31.4 58 33 58 34 56.6" fill="none" stroke="#7a5a38" stroke-width="1" stroke-linecap="round"/>
      </g>`;
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="32" rx="27" ry="27" fill="url(#${u}glow)"/>
      ${one(-36, 0.8)}
      ${one(36, 1)}
      ${glint(44.4, 18.6, 1.8, '#ffffff', 0.5)}
    `;
    return { d: D, b: B };
  },

  /* ── 여명의 쌍성검 (Lv 45 · 도적 최종형 · 불꽃 오라) ── */
  heirloom_dawn_daggers: function (u) {
    const gs = ground(u + 'gs', 32, 58.6, 24, 4.2);
    const bd = dawnBadge(u, 32, 56.8, 0.86);
    const D = [
      gs.d,
      lg(u + 'bladeA', 0, 0, 1, 0, [[0, '#ffffff'], [0.3, '#f4e6c8'], [0.6, '#d9a85c'], [0.85, '#9a5a20'], [1, '#4a2208']]),
      lg(u + 'bladeB', 0, 0, 1, 0, [[0, '#ffffff'], [0.3, '#ffe9c2'], [0.6, '#e0a458'], [1, '#5a2a0a']]),
      lg(u + 'edge', 0, 0, 1, 0, [[0, '#fff8cc'], [0.5, '#ffd05a'], [1, '#ff8a1e']]),
      lg(u + 'goldH', 0, 0, 1, 0, [[0, '#fff8d8'], [0.35, '#f4cf70'], [0.7, '#c0902f'], [1, '#6b4715']]),
      lg(u + 'goldV', 0, 0, 0, 1, [[0, '#fff3c2'], [0.45, '#e2b551'], [1, '#6b4715']]),
      lg(u + 'grip', 0, 0, 1, 0, [[0, '#a83a32'], [0.45, '#761f1e'], [1, '#3a0c0d']]),
      lg(u + 'aura', 0, 1, 0, 0, [[0, '#ff6a16', 0.12], [0.4, '#ff8a24', 0.62], [0.75, '#ffc552', 0.8], [1, '#fff6c2', 0.85]]),
      rg(u + 'gem', 0.5, 0.5, 0.5, [[0, '#fffbe0'], [0.3, '#ffe08a'], [0.6, '#ffb13b'], [0.85, '#e3561a'], [1, '#7e2708']], 0.36, 0.3),
      rg(u + 'halo', 0.5, 0.5, 0.5, [[0, '#ffb347', 0.62], [0.5, '#ff8a2a', 0.28], [1, '#ff8a2a', 0]]),
      rg(u + 'ember', 0.5, 0.5, 0.5, [[0, '#fff8cc'], [0.45, '#ffb13b'], [1, '#ff6a16', 0.2]])
    ].join('') + bd.d;
    const one = (pre, rot, op) => `
      <g transform="rotate(${rot} 32 32)" opacity="${op}">
        <path d="M32 -2 C25.4 5.4 23 12 24.8 19 C26 23.4 26.6 27 27 32 L37 32 C37.4 27 38 23.4 39.2 19 C41 12 38.6 5.4 32 -2 Z" fill="url(#${u}aura)" opacity=".85"/>
        <path d="M32 2.2 C36.2 7 37.8 13 37.6 21 L36.6 34 L27.4 34 L26.4 21 C26.2 13 27.8 7 32 2.2 Z" fill="url(#${u}blade${pre})" stroke="#2a1206" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M32 2.2 C27.8 7 26.2 13 26.4 21 L27.4 34 L30.4 34 L30.4 9.2 Z" fill="#ffffff" opacity=".55"/>
        <path d="M26.8 20.6 L27.6 33.4 M37.2 20.6 L36.4 33.4" stroke="url(#${u}edge)" stroke-width="1.2" opacity=".95"/>
        <path d="M32 8 L32 32.4" stroke="#fff8cc" stroke-width="1.4" opacity=".95"/>
        <path d="M32 8 L32 32.4" stroke="#ffb13b" stroke-width="2.2" opacity=".35"/>
        <path d="M23.2 34.4 C26.4 33.2 29.2 33.8 30.4 34.4 L33.6 34.4 C34.8 33.8 37.6 33.2 40.8 34.4 L40.2 38.6 L23.8 38.6 Z" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width="1.1" stroke-linejoin="round"/>
        <circle cx="32" cy="36.4" r="1.9" fill="url(#${u}gem)" stroke="#3d2709" stroke-width=".5"/>
        <path d="M29.4 38.8 L34.6 38.8 L34.1 51.2 L29.9 51.2 Z" fill="url(#${u}grip)" stroke="#1c0a08" stroke-width="1.1"/>
        <path d="M29.7 41.6 L34.4 40.6 M29.7 44.6 L34.4 43.6 M29.7 47.6 L34.3 46.6" stroke="#f0c964" stroke-width="1" opacity=".9"/>
        <circle cx="32" cy="54.6" r="3.6" fill="url(#${u}goldV)" stroke="#3d2709" stroke-width="1"/>
        <circle cx="32" cy="54.6" r="1.7" fill="url(#${u}gem)"/>
      </g>`;
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="32" rx="30" ry="30" fill="url(#${u}halo)"/>
      ${one('B', -37, 0.85)}
      ${one('A', 37, 1)}
      <circle cx="12.6" cy="22.4" r="1.4" fill="url(#${u}ember)" opacity=".85"/>
      <circle cx="14.4" cy="41.6" r="1.6" fill="url(#${u}ember)" opacity=".85"/>
      <circle cx="50.4" cy="25.4" r="1.5" fill="url(#${u}ember)" opacity=".85"/>
      <circle cx="49.4" cy="40.4" r="1.2" fill="url(#${u}ember)" opacity=".8"/>
      ${sparkle(32, 17.6, 3, '#fffbe6', 0.95)}
      ${glint(45.4, 44.4, 1.8, '#ffd76a', 0.8)}
      ${bd.b}
    `;
    return { d: D, b: B };
  },

  /* ── 느슨한 사냥 나무활 (Lv 1 · 궁수) ── */
  heirloom_hunt_bow: function (u) {
    const gs = ground(u + 'gs', 32, 59, 22, 4);
    const D = [
      gs.d,
      lg(u + 'wood', 0, 0, 0, 1, [[0, '#e9d2a8'], [0.25, '#bc9a6e'], [0.6, '#84613c'], [0.85, '#52381e'], [1, '#2c1b0c']]),
      lg(u + 'grip', 0, 0, 1, 0, [[0, '#b7855a'], [0.45, '#7a5030'], [1, '#3d2412']]),
      lg(u + 'shaft', 0, 0, 1, 0, [[0, '#e2c594'], [0.6, '#96703f'], [1, '#4a2f16']]),
      lg(u + 'head', 0, 0, 1, 0, [[0, '#ffffff'], [0.4, '#d6d9d6'], [1, '#6b7270']]),
      lg(u + 'horn', 0, 0, 1, 1, [[0, '#f4ead2'], [0.5, '#c9b68e'], [1, '#7a6a48']]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#ffe6b0', 0.26], [1, '#ffe6b0', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="32" rx="27" ry="27" fill="url(#${u}glow)"/>
      <path d="M45.4 4.8 C28.6 8.8 10.4 17.6 10.4 32 C10.4 46.4 28.6 55.2 45.4 59.2 L48 56.2 C33.4 51.8 17.8 43.6 17.8 32 C17.8 20.4 33.4 12.2 48 8 Z" fill="url(#${u}wood)" stroke="#1c1108" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M45.2 6.8 C30.2 10.4 13.2 18.6 13 31.6" fill="none" stroke="#fff0d0" stroke-width="1.2" opacity=".55" stroke-linecap="round"/>
      <path d="M13 34 C13.6 45 28 52.4 43.4 56.8" fill="none" stroke="#2a170b" stroke-width="1.3" opacity=".55" stroke-linecap="round"/>
      <path d="M26 14.6 C23.4 16.4 21.4 18.4 19.6 20.6 M40 10.4 C37 11.6 34 13.2 31.4 15.2 M22.6 49 C25.6 50.6 28.6 51.8 31.6 52.8" fill="none" stroke="#4a3218" stroke-width=".8" opacity=".7" stroke-linecap="round"/>
      <path d="M45.4 4.8 C47.6 4.4 49.2 5.4 50.2 7.4 L47.8 10.8 C47 9.2 46 8.2 45.2 8.4 Z" fill="url(#${u}horn)" stroke="#2a2012" stroke-width="1"/>
      <path d="M45.4 59.2 C47.6 59.6 49.2 58.6 50.2 56.6 L47.8 53.2 C47 54.8 46 55.8 45.2 55.6 Z" fill="url(#${u}horn)" stroke="#2a2012" stroke-width="1"/>
      <path d="M8.6 29.4 L20.6 28.4 L21.4 36.4 L9.2 37.4 Z" fill="url(#${u}grip)" stroke="#1c1008" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M10.4 31.4 L20.6 30.6 M10.8 34.6 L21 33.8" stroke="#d9c19a" stroke-width=".9" opacity=".7"/>
      <path d="M11.6 36.6 C10.6 38.8 10.4 40.6 11 42.4 M19.4 36.2 C20.6 38.2 20.8 39.8 20.2 41.6" fill="none" stroke="#a07a4e" stroke-width="1" opacity=".8" stroke-linecap="round"/>
      <path d="M45.4 5.8 C39.2 19.4 39.2 44.6 45.4 58.2" fill="none" stroke="#efe6d2" stroke-width="1.3" opacity=".95"/>
      <path d="M46.2 6 C40.2 19.4 40.2 44.6 46.2 58" fill="none" stroke="#1b130a" stroke-width=".7" opacity=".65"/>
      <path d="M7.4 36.6 L55.6 28" stroke="#1b1108" stroke-width="4.2" stroke-linecap="round" opacity=".9"/>
      <path d="M8 36 L55.6 27.4" stroke="url(#${u}shaft)" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M8.4 35.4 L55.2 26.8" stroke="#ffe9c2" stroke-width=".7" stroke-linecap="round" opacity=".55"/>
      <path d="M57.4 27.2 L48.6 25.2 L51 29 L48 32.4 Z" fill="url(#${u}head)" stroke="#15100b" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M56 27 L51 26.2" stroke="#ffffff" stroke-width=".8" opacity=".7" stroke-linecap="round"/>
      <path d="M14.6 35.2 C10.6 31.8 5.8 31.4 3 34.8 C6.2 36 9.6 37.2 14.8 38 Z" fill="#9a5a3c" stroke="#3d1d0b" stroke-width=".9" stroke-linejoin="round"/>
      <path d="M15 38.2 C11 39.8 6.6 40.6 3.4 39 C6 37 10 36.4 15.6 35.8 Z" fill="#d6c6a4" stroke="#3d2c14" stroke-width=".9" stroke-linejoin="round"/>
      <path d="M5.6 33.8 C8.4 33.2 11.4 33.8 13.8 35.2 M6 39.2 C8.8 39 11.6 38.2 14 37.6" fill="none" stroke="#3d1d0b" stroke-width=".7" opacity=".6"/>
      ${glint(49.4, 23.4, 1.8, '#ffffff', 0.55)}
    `;
    return { d: D, b: B };
  },

  /* ── 여명의 대성궁 (Lv 45 · 궁수 최종형 · 불꽃 오라) ── */
  heirloom_dawn_bow: function (u) {
    const gs = ground(u + 'gs', 32, 59, 22, 4);
    const bd = dawnBadge(u, 11.8, 53.4, 0.92);
    const D = [
      gs.d,
      lg(u + 'wood', 0, 0, 0, 1, [[0, '#fff3c8'], [0.25, '#e8b862'], [0.55, '#b4762a'], [0.82, '#6e4314'], [1, '#3a2208']]),
      lg(u + 'goldH', 0, 0, 1, 0, [[0, '#fff8d8'], [0.35, '#f4cf70'], [0.7, '#c0902f'], [1, '#6b4715']]),
      lg(u + 'goldV', 0, 0, 0, 1, [[0, '#fff3c2'], [0.45, '#e2b551'], [1, '#6b4715']]),
      lg(u + 'shaft', 0, 0, 1, 0, [[0, '#fff3c8'], [0.5, '#e0a850'], [1, '#6b3f12']]),
      lg(u + 'head', 0, 0, 1, 1, [[0, '#ffffff'], [0.35, '#fff3b0'], [0.7, '#ffb13b'], [1, '#c2400c']]),
      lg(u + 'grip', 0, 0, 1, 0, [[0, '#a83a32'], [0.45, '#761f1e'], [1, '#3a0c0d']]),
      rg(u + 'halo', 0.5, 0.5, 0.5, [[0, '#ffb347', 0.55], [0.5, '#ff8a2a', 0.24], [1, '#ff8a2a', 0]]),
      rg(u + 'sun', 0.5, 0.5, 0.5, [[0, '#ffffff'], [0.3, '#fff3b0'], [0.62, '#ffc14d'], [0.88, '#e3561a'], [1, '#7e2708']], 0.4, 0.34),
      rg(u + 'ember', 0.5, 0.5, 0.5, [[0, '#fff8cc'], [0.45, '#ffb13b'], [1, '#ff6a16', 0.2]])
    ].join('') + bd.d;
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="32" rx="30" ry="30" fill="url(#${u}halo)"/>
      <path d="M45.4 3.4 C27.4 7.6 8.4 16.8 8.4 32 C8.4 47.2 27.4 56.4 45.4 60.6 L48.8 56.6 C33 52 15.8 43.8 15.8 32 C15.8 20.2 33 12 48.8 7.4 Z" fill="url(#${u}wood)" stroke="#2a1606" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M45 5.6 C28.6 9.4 11 17.8 10.8 31.4" fill="none" stroke="#fffbe6" stroke-width="1.4" opacity=".75" stroke-linecap="round"/>
      <path d="M10.8 34 C11.6 46 27 53.8 43 58.4" fill="none" stroke="#3a1e06" stroke-width="1.4" opacity=".55" stroke-linecap="round"/>
      <path d="M45.4 3.4 C48.2 3 50.4 4.4 51.6 6.8 L48.6 10.6 C47.6 8.6 46.4 7.6 45.2 7.8 Z" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width="1"/>
      <path d="M45.4 60.6 C48.2 61 50.4 59.6 51.6 57.2 L48.6 53.4 C47.6 55.4 46.4 56.4 45.2 56.2 Z" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width="1"/>
      <path d="M8 28.6 L21 27.6 L21.8 36.8 L8.6 37.8 Z" fill="url(#${u}grip)" stroke="#1c0a08" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M10 30.8 L21 30 M10.4 34.4 L21.4 33.6" stroke="#f0c964" stroke-width="1" opacity=".9"/>
      <circle cx="14.6" cy="32.4" r="4.6" fill="url(#${u}goldV)" stroke="#3d2709" stroke-width="1"/>
      <circle cx="14.6" cy="32.4" r="2.8" fill="url(#${u}sun)"/>
      <path d="M14.6 27.4 V26 M14.6 38.8 V37.4 M9.6 32.4 H8.2 M21 32.4 H19.6" stroke="#fff3c2" stroke-width="1" stroke-linecap="round" opacity=".85"/>
      <path d="M45.4 5 C39.6 19.4 39.6 44.6 45.4 59" fill="none" stroke="#ffe08a" stroke-width="2.4" opacity=".5"/>
      <path d="M45.4 5 C39.6 19.4 39.6 44.6 45.4 59" fill="none" stroke="#fff8cc" stroke-width="1.3"/>
      <path d="M6.6 36.8 L55 27.6" stroke="#2a1206" stroke-width="4.6" stroke-linecap="round" opacity=".9"/>
      <path d="M7.2 36.2 L55 27" stroke="url(#${u}shaft)" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M7.6 35.4 L54.6 26.2" stroke="#fff8cc" stroke-width=".9" stroke-linecap="round" opacity=".8"/>
      <path d="M58.6 26.4 L47.6 24 L50.6 28.6 L47 32.8 Z" fill="url(#${u}head)" stroke="#4a1606" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M57 26 L50 25" stroke="#ffffff" stroke-width=".9" opacity=".85" stroke-linecap="round"/>
      <path d="M14 35.4 C9.6 31.4 4.4 31 1.6 34.8 C5 36.2 8.8 37.4 14.2 38.4 Z" fill="#d9a441" stroke="#4d3108" stroke-width=".9" stroke-linejoin="round"/>
      <path d="M14.4 38.6 C10 40.4 5.2 41.2 1.8 39.4 C4.6 37.2 8.8 36.6 15 36 Z" fill="#fff3c2" stroke="#6b4715" stroke-width=".9" stroke-linejoin="round"/>
      <circle cx="53.4" cy="14.6" r="1.5" fill="url(#${u}ember)" opacity=".9"/>
      <circle cx="55.4" cy="44.4" r="1.3" fill="url(#${u}ember)" opacity=".85"/>
      ${sparkle(50.4, 20.6, 3, '#fffbe6', 0.95)}
      ${glint(24.4, 14.4, 1.8, '#ffd76a', 0.8)}
      ${bd.b}
    `;
    return { d: D, b: B };
  }
};
/* ════════════════════════════════════════════════════════════════════════════
 * 3) 물약 & 재료 — 루비 HP 플라스크 · 사파이어 MP 플라스크
 *    철조각 · 가죽 · 강철 주괴 · 푸른 마석 · 성광 광석 · 꺼지지 않는 불씨 ·
 *    열쇠 · 편지(양피지 두루마리) (+ 적 간부 증표 · 성유물 파편)
 * ══════════════════════════════════════════════════════════════════════════ */
const ITEM_DRAWERS = {

  /* ── 루비 HP 플라스크 ── */
  potion_hp: function (u) {
    const gs = ground(u + 'gs', 32, 58.2, 18, 3.8);
    const D = [
      gs.d,
      lg(u + 'glass', 0, 0, 1, 1, [[0, '#f4fbff', 0.65], [0.3, '#cfe2f0', 0.32], [0.7, '#6f8598', 0.28], [1, '#324252', 0.45]]),
      lg(u + 'neck', 0, 0, 1, 0, [[0, '#f6fcff', 0.95], [0.35, '#cbdce9', 0.7], [0.75, '#74899c', 0.6], [1, '#394a5c', 0.75]]),
      rg(u + 'ruby', 0.5, 0.5, 0.62, [[0, '#ffb39c'], [0.22, '#ff6a50'], [0.55, '#d6241e'], [0.82, '#8a0d12'], [1, '#43050a']], 0.36, 0.32),
      rg(u + 'inner', 0.5, 0.5, 0.5, [[0, '#ffd0b8', 0.85], [0.5, '#ff5a3c', 0.35], [1, '#ff5a3c', 0]]),
      lg(u + 'cork', 0, 0, 1, 0, [[0, '#d6a86a'], [0.4, '#a2743f'], [0.78, '#654221'], [1, '#33200e']]),
      lg(u + 'wax', 0, 0, 1, 0, [[0, '#ff7a66'], [0.4, '#c22a24'], [0.8, '#7e1114'], [1, '#470709']]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#ff6248', 0.5], [0.55, '#ff4a34', 0.18], [1, '#ff4a34', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="40" rx="27" ry="26" fill="url(#${u}glow)"/>
      <path d="M27 21.4 L37 21.4 L37 25 C37 28 47 31.4 47 41 C47 50.4 40.4 56.6 32 56.6 C23.6 56.6 17 50.4 17 41 C17 31.4 27 28 27 25 Z" fill="url(#${u}glass)"/>
      <path d="M20.4 39 C21.4 34 25.6 31.4 32 31.4 C38.4 31.4 42.6 34 43.6 39 C44.4 47.4 40.6 53.6 32 53.6 C23.4 53.6 19.6 47.4 20.4 39 Z" fill="url(#${u}ruby)"/>
      <ellipse cx="32" cy="33.8" rx="9.4" ry="2.2" fill="#ffc2ac" opacity=".85"/>
      <ellipse cx="30.4" cy="40.6" rx="7.4" ry="7.8" fill="url(#${u}inner)" opacity=".8"/>
      <circle cx="27.4" cy="44.4" r="2" fill="#ffd9c9" opacity=".5"/>
      <circle cx="34.6" cy="47.6" r="1.5" fill="#ffd9c9" opacity=".45"/>
      <circle cx="37.4" cy="41.4" r="1.1" fill="#ffd9c9" opacity=".5"/>
      <circle cx="24.6" cy="38.6" r=".9" fill="#ffd9c9" opacity=".55"/>
      <path d="M28.4 36.6 C26.8 39.6 26.8 43.4 28.6 46.4" fill="none" stroke="#ffe0d2" stroke-width="1.2" opacity=".35" stroke-linecap="round"/>
      <path d="M27 21.4 L37 21.4 L37 25 C37 28 47 31.4 47 41 C47 50.4 40.4 56.6 32 56.6 C23.6 56.6 17 50.4 17 41 C17 31.4 27 28 27 25 Z" fill="none" stroke="#231208" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M22.4 37.4 C20.2 41 20.4 46.6 23.4 50.4" fill="none" stroke="#ffffff" stroke-width="2.4" opacity=".85" stroke-linecap="round"/>
      <circle cx="23.6" cy="34.2" r="1.2" fill="#ffffff" opacity=".8"/>
      <path d="M41.6 36.4 C43.6 40 43.6 45.4 41 49.4" fill="none" stroke="#ffffff" stroke-width="1.1" opacity=".35" stroke-linecap="round"/>
      <path d="M24.8 19.6 L39.2 19.6 C40.4 19.6 41 20.4 41 21.6 L41 23.4 L23 23.4 L23 21.6 C23 20.4 23.6 19.6 24.8 19.6 Z" fill="url(#${u}neck)" stroke="#231208" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M25.4 21 L30 21" stroke="#ffffff" stroke-width="1.1" opacity=".8" stroke-linecap="round"/>
      <path d="M27.8 10.2 L36.2 10.2 C37.2 10.2 37.8 11 37.6 12 L36.6 19.6 L27.4 19.6 L26.4 12 C26.2 11 26.8 10.2 27.8 10.2 Z" fill="url(#${u}cork)" stroke="#1c110a" stroke-width="1.3" stroke-linejoin="round"/>
      <path d="M29 11.8 L28 17.6" stroke="#ffe0b8" stroke-width="1" opacity=".55" stroke-linecap="round"/>
      <path d="M31.4 11.4 L31.8 17.8 M33.6 11.4 L33.2 17.8" stroke="#5a3818" stroke-width=".7" opacity=".7"/>
      <path d="M25.4 18.2 C29.4 20.8 34.6 20.8 38.6 18.2 L38.8 22.2 C34.8 24.8 29.2 24.8 25.2 22.2 Z" fill="url(#${u}wax)" stroke="#3d0608" stroke-width="1.1" stroke-linejoin="round"/>
      <path d="M26.8 19.6 C30 21.4 34 21.4 37.2 19.6" fill="none" stroke="#ffc7b8" stroke-width=".9" opacity=".75" stroke-linecap="round"/>
      <path d="M38 22.4 C38.6 24.8 38 27 36.6 28.4 C36 26.6 36.2 24.6 36.8 22.6 Z" fill="url(#${u}wax)"/>
      ${sparkle(44.6, 15.4, 2.6, '#ffd9cf', 0.9)}
      ${glint(19.4, 29.4, 1.8, '#ffe6de', 0.75)}
    `;
    return { d: D, b: B };
  },

  /* ── 사파이어 MP 플라스크 ── */
  potion_mp: function (u) {
    const gs = ground(u + 'gs', 32, 58.2, 18, 3.8);
    const D = [
      gs.d,
      lg(u + 'glass', 0, 0, 1, 1, [[0, '#f4fbff', 0.65], [0.3, '#cfe2f0', 0.32], [0.7, '#6f8598', 0.28], [1, '#324252', 0.45]]),
      lg(u + 'neck', 0, 0, 1, 0, [[0, '#f6fcff', 0.95], [0.35, '#cbdce9', 0.7], [0.75, '#74899c', 0.6], [1, '#394a5c', 0.75]]),
      rg(u + 'sapp', 0.5, 0.5, 0.62, [[0, '#c4e6ff'], [0.22, '#6fb0ff'], [0.55, '#2859d6'], [0.82, '#102a8a'], [1, '#060f42']], 0.36, 0.3),
      rg(u + 'inner', 0.5, 0.5, 0.5, [[0, '#d6f0ff', 0.85], [0.5, '#4a8cff', 0.35], [1, '#4a8cff', 0]]),
      lg(u + 'cork', 0, 0, 1, 0, [[0, '#d6a86a'], [0.4, '#a2743f'], [0.78, '#654221'], [1, '#33200e']]),
      lg(u + 'wax', 0, 0, 1, 0, [[0, '#8ac6ff'], [0.4, '#2f68d8'], [0.8, '#16318c'], [1, '#0a1748']]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#4a8cff', 0.5], [0.55, '#2f6fe0', 0.18], [1, '#2f6fe0', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="40" rx="27" ry="26" fill="url(#${u}glow)"/>
      <path d="M25.6 22.6 L38.4 22.6 C42 25 45 30 45 36.4 L45 45.6 C45 52 40.6 56.6 34.6 56.6 L29.4 56.6 C23.4 56.6 19 52 19 45.6 L19 36.4 C19 30 22 25 25.6 22.6 Z" fill="url(#${u}glass)"/>
      <path d="M22.4 36 C23.4 30.4 27 27 32 27 C37 27 40.6 30.4 41.6 36 L41.6 45 C41.6 50 38 53.6 32 53.6 C26 53.6 22.4 50 22.4 45 Z" fill="url(#${u}sapp)"/>
      <ellipse cx="32" cy="30.4" rx="8.6" ry="2" fill="#bfe2ff" opacity=".85"/>
      <ellipse cx="30" cy="40.6" rx="6.6" ry="7.2" fill="url(#${u}inner)" opacity=".85"/>
      <path d="M32 34.4 L33.5 38.6 L37.8 40.2 L33.5 41.8 L32 46 L30.5 41.8 L26.2 40.2 L30.5 38.6 Z" fill="#ffffff" opacity=".92"/>
      <circle cx="26.6" cy="45.4" r="1.4" fill="#cfe8ff" opacity=".55"/>
      <circle cx="36.4" cy="48.4" r="1.1" fill="#cfe8ff" opacity=".55"/>
      <circle cx="39" cy="36.4" r=".9" fill="#cfe8ff" opacity=".55"/>
      <path d="M25.6 22.6 L38.4 22.6 C42 25 45 30 45 36.4 L45 45.6 C45 52 40.6 56.6 34.6 56.6 L29.4 56.6 C23.4 56.6 19 52 19 45.6 L19 36.4 C19 30 22 25 25.6 22.6 Z" fill="none" stroke="#231208" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M22.6 34.4 C21.4 39 21.6 46 23.8 50.4" fill="none" stroke="#ffffff" stroke-width="2.4" opacity=".85" stroke-linecap="round"/>
      <path d="M21.4 29.4 L22.4 27.6" stroke="#ffffff" stroke-width="1.6" opacity=".8" stroke-linecap="round"/>
      <circle cx="23.8" cy="32" r="1.1" fill="#ffffff" opacity=".8"/>
      <path d="M41 33.4 C42.6 38 42.6 44.4 40.6 49" fill="none" stroke="#ffffff" stroke-width="1.1" opacity=".4" stroke-linecap="round"/>
      <path d="M26.4 19.4 L37.6 19.4 C38.8 19.4 39.4 20.2 39.4 21.4 L39.4 23.6 L24.6 23.6 L24.6 21.4 C24.6 20.2 25.2 19.4 26.4 19.4 Z" fill="url(#${u}neck)" stroke="#231208" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M27 20.8 L31 20.8" stroke="#ffffff" stroke-width="1.1" opacity=".85" stroke-linecap="round"/>
      <path d="M28.4 10 L35.6 10 C36.8 10 37.4 10.8 37.2 12 L36.4 19.4 L27.6 19.4 L26.8 12 C26.6 10.8 27.2 10 28.4 10 Z" fill="url(#${u}cork)" stroke="#1c110a" stroke-width="1.3" stroke-linejoin="round"/>
      <path d="M29.4 11.6 L28.6 17.6" stroke="#ffe0b8" stroke-width="1" opacity=".55" stroke-linecap="round"/>
      <path d="M31.6 11.2 L32 17.8 M33.8 11.2 L33.4 17.8" stroke="#5a3818" stroke-width=".7" opacity=".7"/>
      <path d="M27.2 17.6 C30.6 19.8 34.4 19.8 37.8 17.6 L38 21.6 C34.6 23.8 30.4 23.8 27 21.6 Z" fill="url(#${u}wax)" stroke="#081236" stroke-width="1.1" stroke-linejoin="round"/>
      <path d="M28.4 18.8 C31 20.4 34.2 20.4 36.8 18.8" fill="none" stroke="#cfe8ff" stroke-width=".9" opacity=".8" stroke-linecap="round"/>
      <path d="M37.6 21.8 C38.4 24.6 37.6 26.6 36.4 27.6 C35.8 25.8 36 23.8 36.6 22 Z" fill="url(#${u}wax)"/>
      ${sparkle(44.4, 15.6, 2.6, '#d6edff', 0.9)}
      ${glint(19.6, 28.4, 1.8, '#cfe8ff', 0.75)}
    `;
    return { d: D, b: B };
  },

  /* ── 철조각 (녹슨 철조각) ── */
  rust_iron: function (u) {
    const gs = ground(u + 'gs', 32, 58.4, 22, 4.2);
    const D = [
      gs.d,
      lg(u + 'rustA', 0, 0, 1, 1, [[0, '#d9a46c'], [0.3, '#aa6a38'], [0.65, '#6e3e1c'], [1, '#3a1e0c']]),
      lg(u + 'ironB', 0, 0, 1, 1, [[0, '#d6c2a6'], [0.28, '#9a8062'], [0.62, '#5e4c38'], [0.86, '#3a2e22'], [1, '#1f1812']]),
      lg(u + 'steelC', 0, 0, 1, 1, [[0, '#c9cfd3'], [0.35, '#868f94'], [0.7, '#4d5559'], [1, '#252a2d']]),
      rg(u + 'blotch', 0.5, 0.5, 0.5, [[0, '#e08a3e', 0.85], [0.6, '#9a4a18', 0.6], [1, '#5a2a0c', 0]]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#d9a46c', 0.22], [1, '#d9a46c', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="33" rx="28" ry="27" fill="url(#${u}glow)"/>
      <path d="M9.6 21.6 L26.4 9.4 L37.8 18.4 L31.4 31.6 L14.4 33.8 Z" fill="url(#${u}rustA)" stroke="#1a100a" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M9.6 21.6 L26.4 9.4 L28.4 19.6 L14.4 27.4 Z" fill="#ffe0b8" opacity=".22"/>
      <path d="M12.4 20.4 L25.4 11.6" stroke="#ffe9c8" stroke-width="1.1" opacity=".6" stroke-linecap="round"/>
      <circle cx="24.4" cy="20.4" r="1.8" fill="#2a1a0e" opacity=".85"/>
      <circle cx="16.4" cy="27.4" r="1.2" fill="#2a1a0e" opacity=".75"/>
      <path d="M18.4 16.4 L24 13.4 M27 24.4 L31.4 27.4" stroke="#5a3014" stroke-width=".8" opacity=".7"/>
      <path d="M38.6 46.6 L46.4 42.4 L47.6 52 L40.8 56.8 Z" fill="url(#${u}steelC)" stroke="#14100c" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M39.4 47 L46 43.6 L44.4 49.4 Z" fill="#ffffff" opacity=".3"/>
      <path d="M23.4 31.4 L44 19.6 L55.4 30.4 L51 44.6 L35 49.6 L21.6 43 Z" fill="url(#${u}ironB)" stroke="#1a100a" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M23.4 31.4 L44 19.6 L46.4 28.6 L30.4 38.4 Z" fill="#fff3df" opacity=".26"/>
      <path d="M25.4 31 L43.4 21.6" stroke="#fff3df" stroke-width="1.1" opacity=".6" stroke-linecap="round"/>
      <path d="M44.4 21.4 L53 30.4 L49.4 42.4 L37.4 46.6 L36 36.4 Z" fill="#0e0906" opacity=".26"/>
      <ellipse cx="40.4" cy="37.4" rx="7.4" ry="5.6" fill="url(#${u}blotch)" opacity=".7"/>
      <ellipse cx="27.4" cy="40.6" rx="5.4" ry="3.6" fill="url(#${u}blotch)" opacity=".62"/>
      <path d="M33.4 27.4 L36.6 33.4 L34.6 39.4 L37.8 44.4" fill="none" stroke="#2a1a0e" stroke-width="1" opacity=".8" stroke-linejoin="round"/>
      <path d="M28.4 34.4 L25.4 39.4" fill="none" stroke="#2a1a0e" stroke-width=".9" opacity=".75"/>
      <circle cx="45.4" cy="29.4" r="1.6" fill="#22160d" opacity=".85"/>
      <circle cx="30.4" cy="41.4" r="1.2" fill="#22160d" opacity=".8"/>
      <g fill="#3d2412" opacity=".8">
        <circle cx="48.6" cy="36.4" r=".7"/><circle cx="23.6" cy="36.4" r=".7"/><circle cx="41.4" cy="43.4" r=".8"/><circle cx="33.4" cy="23.6" r=".6"/>
      </g>
      <path d="M11.6 39.6 L22.4 35.4 L31 44 L26.6 56.4 L11.4 54.4 Z" fill="url(#${u}steelC)" stroke="#14100c" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M11.6 39.6 L22.4 35.4 L24.4 44 L14.4 47.6 Z" fill="#ffffff" opacity=".28"/>
      <path d="M13.4 40.4 L21.4 37.2" stroke="#ffffff" stroke-width="1.1" opacity=".65" stroke-linecap="round"/>
      <ellipse cx="21.4" cy="49.4" rx="5.4" ry="4.4" fill="url(#${u}blotch)" opacity=".7"/>
      <circle cx="17.4" cy="45.4" r="1.1" fill="#1a110b" opacity=".8"/>
      <path d="M24.4 47.4 L28.4 51.4" stroke="#1a110b" stroke-width=".9" opacity=".7"/>
      ${sparkle(40.6, 16.6, 2.2, '#ffe9c8', 0.75)}
      ${glint(48.4, 47.4, 1.6, '#fff3df', 0.6)}
    `;
    return { d: D, b: B };
  },

  /* ── 가죽 (거친 가죽) ── */
  leather: function (u) {
    const gs = ground(u + 'gs', 32, 58.6, 23, 4.2);
    const D = [
      gs.d,
      lg(u + 'hide', 0.1, 0, 0.9, 1, [[0, '#dcab78'], [0.28, '#b07c4e'], [0.6, '#7a5232'], [0.85, '#4c301c'], [1, '#2c1a0e']]),
      rg(u + 'sheen', 0.3, 0.25, 0.7, [[0, '#ffe6c4', 0.5], [0.5, '#ffe6c4', 0.12], [1, '#ffe6c4', 0]]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#d9a46c', 0.22], [1, '#d9a46c', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="33" rx="28" ry="27" fill="url(#${u}glow)"/>
      <path d="M11.4 15.4 C19 10.4 25.6 15.4 32 13 C39.6 10.4 46.4 12 52.6 16.4 L54.6 24.4 C50.6 28.4 54 34.4 50.6 40.4 C52.6 46.4 48.6 50.6 44.4 54.6 L34 56.8 C28 52.8 22 55.6 16.4 52.6 C12.4 46.6 14.4 40.6 10.4 34.6 C13.4 28.6 10.4 22.4 11.4 15.4 Z" fill="url(#${u}hide)" stroke="#1c110a" stroke-width="1.7" stroke-linejoin="round"/>
      <path d="M11.4 15.4 C19 10.4 25.6 15.4 32 13 C39.6 10.4 46.4 12 52.6 16.4 L53.6 22 C46.4 18 39.6 16.6 32 19 C25.6 21 19 16.6 12.4 21.4 Z" fill="url(#${u}sheen)"/>
      <path d="M46.4 13 C50 14.4 52.4 16.4 54.2 20 L50.4 23.4 C49 19.4 47 16.6 44 15 Z" fill="#0e0805" opacity=".25"/>
      <path d="M15.4 20.6 C21.6 16.6 26.6 19.6 32 17.6 C38.6 15.4 44.4 16.6 50 20.4" fill="none" stroke="#ffe6c4" stroke-width="1.4" opacity=".55" stroke-linecap="round"/>
      <path d="M17.4 52.4 C21.6 53.6 24.4 50.6 28.4 51.6 C30.4 52.2 32 53.2 34 53.4 C38 51.4 42 50.4 46 47.4" fill="none" stroke="#1c110a" stroke-width="1.4" opacity=".55" stroke-linecap="round"/>
      <path d="M16.6 18.4 C20 16.4 24.4 18.4 28 19 C22 21.4 17.4 26.4 15.6 33.4 C13.4 28.4 13.4 22 16.6 18.4 Z" fill="#ffe6c4" opacity=".18"/>
      <path d="M15.6 20.4 C20.6 16.6 25.6 18.6 31.4 17.2 C38.4 15.4 44.4 16.4 50 20 C52.6 24 51.6 28.6 49.6 32 C50 37.4 49.6 42.6 46.6 47 C47 50.6 43.6 52.6 39 53.4 C34.6 55.2 30.4 52.4 26 51.4 C22.4 51 18.6 52.4 16.4 50 C14.4 45.4 16.4 41 15.4 36.4 C14.4 32.4 12.6 28.4 14.4 24.4 Z" fill="none" stroke="#f2d6a6" stroke-width=".9" stroke-dasharray="2.2 2.2" opacity=".75"/>
      <g stroke="#4a2c16" fill="none" stroke-linecap="round" opacity=".5">
        <path d="M22.4 26.4 C24 25.4 25.6 25.6 27 26.4" stroke-width=".9"/>
        <path d="M34.4 22.4 C36.4 21.6 38 22 39.4 23.4" stroke-width=".9"/>
        <path d="M21.4 42.4 C23.4 41.6 25 42 26.4 43.4" stroke-width=".9"/>
        <path d="M44.4 36.4 C46 35.6 47.4 36 48.4 37" stroke-width=".9"/>
        <path d="M28.4 35.4 C29.6 34.6 31 34.6 32.4 35.4" stroke-width=".8"/>
        <path d="M18.4 32.4 C19.4 31.8 20.4 31.8 21.4 32.4" stroke-width=".8"/>
      </g>
      <circle cx="38.4" cy="35.4" r="5.6" fill="none" stroke="#3a2110" stroke-width="1.1" opacity=".55"/>
      <circle cx="38.4" cy="35.4" r="3.6" fill="none" stroke="#3a2110" stroke-width=".8" opacity=".5" stroke-dasharray="1.4 1.4"/>
      <path d="M38.4 32.6 L39.6 35.4 L38.4 38.2 L37.2 35.4 Z" fill="#3a2110" opacity=".5"/>
      <circle cx="21.4" cy="22.6" r="1.4" fill="#2a170b" opacity=".8"/>
      <circle cx="44.4" cy="46.4" r="1.2" fill="#2a170b" opacity=".75"/>
      <path d="M13.4 15.8 C16 13.4 19.6 13 22.6 13.8" fill="none" stroke="#ffe6c4" stroke-width="1.5" opacity=".65" stroke-linecap="round"/>
      ${glint(47.4, 15.4, 1.8, '#ffe9c8', 0.6)}
    `;
    return { d: D, b: B };
  },

  /* ── 강철 주괴 ── */
  steel_ingot: function (u) {
    const gs = ground(u + 'gs', 32, 57.6, 26, 4.4);
    const D = [
      gs.d,
      lg(u + 'top', 0, 0, 1, 1, [[0, '#ffffff'], [0.35, '#e2ebf3'], [0.7, '#b3c1d0'], [1, '#8494a7']]),
      lg(u + 'left', 0, 0, 0, 1, [[0, '#b6c4d2'], [0.45, '#7f8fa1'], [1, '#4a5869']]),
      lg(u + 'right', 0, 0, 0, 1, [[0, '#647386'], [0.5, '#414f61'], [1, '#242e3b']]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#bfe0ff', 0.30], [1, '#bfe0ff', 0]])
    ].join('');
    const bar = (top, lf, rf, hl, stamp) => `
      <path d="${lf}" fill="url(#${u}left)" stroke="#12100c" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="${rf}" fill="url(#${u}right)" stroke="#12100c" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="${top}" fill="url(#${u}top)" stroke="#12100c" stroke-width="1.4" stroke-linejoin="round"/>
      ${stamp ? `<circle cx="${stamp[0]}" cy="${stamp[1]}" r="2.6" fill="none" stroke="#1f2833" stroke-width="1" opacity=".55"/><circle cx="${stamp[0]}" cy="${stamp[1]}" r="1.1" fill="#1f2833" opacity=".5"/>` : ''}
      <path d="${hl}" stroke="#ffffff" stroke-width="1.1" opacity=".75" stroke-linecap="round"/>`;
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="34" rx="30" ry="27" fill="url(#${u}glow)"/>
      ${bar('M30 40.4 L45.8 33 L57.8 39.8 L42 47.2 Z', 'M42 47.2 L57.8 39.8 L57.8 47.4 L42 54.8 Z', 'M30 40.4 L42 47.2 L42 54.8 L30 48 Z', 'M32.4 40.6 L44.6 34.6', [49.4, 43.6])}
      ${bar('M6.6 40 L22.4 32.6 L34.4 39.4 L18.6 46.8 Z', 'M6.6 40 L18.6 46.8 L18.6 54.4 L6.6 47.6 Z', 'M18.6 46.8 L34.4 39.4 L34.4 47 L18.6 54.4 Z', 'M8.6 40.2 L20.6 34.4', [26.6, 43.6])}
      ${bar('M16.6 26 L32.4 18.6 L44.4 25.4 L28.6 32.8 Z', 'M16.6 26 L28.6 32.8 L28.6 40.4 L16.6 33.6 Z', 'M28.6 32.8 L44.4 25.4 L44.4 33 L28.6 40.4 Z', 'M18.6 26 L30.4 20.4', [36.6, 29.6])}
      <path d="M22.4 32.6 L34.4 39.4 M28.6 32.8 L44.4 25.4" stroke="#ffffff" stroke-width=".9" opacity=".35" stroke-linecap="round"/>
      <path d="M28.8 40.6 L44 33.4" stroke="#2a3644" stroke-width="1" opacity=".6" stroke-linecap="round"/>
      <path d="M18.8 54.4 L34.2 47 L34.2 45.8" stroke="#11161d" stroke-width="1" opacity=".6" fill="none"/>
      ${sparkle(35.4, 22.4, 2.8, '#ffffff', 0.95)}
      ${glint(11.4, 39.4, 1.8, '#ffffff', 0.8)}
    `;
    return { d: D, b: B };
  },

  /* ── 푸른 마석 ── */
  blue_crystal: function (u) {
    const gs = ground(u + 'gs', 32, 58.4, 21, 4.2);
    const D = [
      gs.d,
      lg(u + 'rock', 0, 0, 1, 1, [[0, '#7e8ca2'], [0.4, '#48546c'], [1, '#1c2334']]),
      lg(u + 'facetL', 0, 0, 0.8, 1, [[0, '#f2fbff'], [0.3, '#b4e0ff'], [0.7, '#5c9cff'], [1, '#2f62d8']]),
      lg(u + 'facetR', 0, 0, 1, 1, [[0, '#4a8cf2'], [0.45, '#2250bd'], [1, '#0a1a5c']]),
      lg(u + 'side', 0, 0, 0.6, 1, [[0, '#8fc4ff'], [0.5, '#2f60cc'], [1, '#10246e']]),
      lg(u + 'sideR', 0, 0, 1, 1, [[0, '#3566d2'], [0.5, '#17358e'], [1, '#081446']]),
      rg(u + 'core', 0.5, 0.5, 0.5, [[0, '#ffffff', 0.9], [0.4, '#bfe6ff', 0.55], [1, '#5c9cff', 0]]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#5c9cff', 0.5], [0.55, '#3f7cf0', 0.2], [1, '#3f7cf0', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="33" rx="29" ry="28" fill="url(#${u}glow)"/>
      <path d="M14.6 51 L20 44.6 L44.4 43.6 L51 50 L44.6 57.6 L22 58 Z" fill="url(#${u}rock)" stroke="#0e1220" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M14.6 51 L20 44.6 L28.4 44.2 L24.4 56 Z" fill="#aebfe0" opacity=".22"/>
      <path d="M16.6 45.6 L21.4 28.6 L26 25.6 L28.6 44.6 Z" fill="url(#${u}side)" stroke="#0c1c4a" stroke-width="1.3" stroke-linejoin="round"/>
      <path d="M21.4 28.6 L26 25.6 L27 37 L22.6 39.4 Z" fill="#ffffff" opacity=".25"/>
      <path d="M40.6 45 L44 26.6 L49.4 30.4 L48.6 46.4 Z" fill="url(#${u}sideR)" stroke="#0c1c4a" stroke-width="1.3" stroke-linejoin="round"/>
      <path d="M44 26.6 L49.4 30.4 L48 34.4 L43 31.6 Z" fill="#bfe2ff" opacity=".3"/>
      <path d="M32 3.6 L41.6 15 L39.6 44.6 L32 55 L24.4 44.6 L22.4 15 Z" fill="url(#${u}facetR)" stroke="#0c1c4a" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M32 3.6 L22.4 15 L24.4 44.6 L32 55 Z" fill="url(#${u}facetL)"/>
      <path d="M32 3.6 L22.4 15 L24.4 44.6 L32 55" fill="none" stroke="#0c1c4a" stroke-width="1.5" stroke-linejoin="round"/>
      <ellipse cx="30.4" cy="30.4" rx="5.6" ry="13.4" fill="url(#${u}core)" opacity=".85"/>
      <path d="M32 4.4 L32 54.4" stroke="#ffffff" stroke-width="1.1" opacity=".8"/>
      <path d="M27.4 16.4 L28.6 40.4" stroke="#ffffff" stroke-width="1.4" opacity=".5" stroke-linecap="round"/>
      <path d="M35.4 19.4 L34.6 42.4" stroke="#0a1a5c" stroke-width="1.1" opacity=".7" stroke-linecap="round"/>
      <path d="M25.4 30.4 L30 34.4 L32 30.4 L34.4 35.4" fill="none" stroke="#d6f0ff" stroke-width=".8" opacity=".6" stroke-linejoin="round"/>
      <path d="M24.4 44.6 L32 55 L39.6 44.6" fill="none" stroke="#0a1a5c" stroke-width="1.2" opacity=".8"/>
      <path d="M20 44.6 L24.4 44.6 M39.6 44.6 L44.4 43.6" stroke="#8fc4ff" stroke-width="1" opacity=".6"/>
      ${sparkle(44.6, 15.4, 3, '#e9f8ff', 0.95)}
      ${glint(19.4, 36.4, 1.9, '#bfe6ff', 0.8)}
      ${glint(48.4, 50.4, 1.6, '#bfe6ff', 0.7)}
    `;
    return { d: D, b: B };
  },

  /* ── 성광 광석 ── */
  starlight_ore: function (u) {
    const gs = ground(u + 'gs', 32, 58.4, 22, 4.2);
    const D = [
      gs.d,
      lg(u + 'rock', 0, 0, 1, 1, [[0, '#9aa2c8'], [0.3, '#5f688c'], [0.65, '#343b58'], [1, '#161a2c']]),
      lg(u + 'rockHi', 0, 0, 1, 1, [[0, '#e6e9ff', 0.7], [0.5, '#aab2e0', 0.2], [1, '#aab2e0', 0]]),
      lg(u + 'star', 0, 0, 1, 1, [[0, '#fffbe2'], [0.3, '#ffe89a'], [0.62, '#f0b13e'], [0.85, '#b8661a'], [1, '#6a3208']]),
      lg(u + 'vein', 0, 0, 1, 1, [[0, '#fffbe2'], [0.5, '#ffd76a'], [1, '#e08a2a']]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#ffd76a', 0.55], [0.5, '#ffb13b', 0.24], [1, '#ffb13b', 0]])
    ].join('');
    const starPts = (cx, cy, R, r, n) => {
      let d = '';
      for (let i = 0; i < n * 2; i++) {
        const a = (Math.PI / n) * i - Math.PI / 2;
        const rad = i % 2 === 0 ? R : r;
        d += (i === 0 ? 'M' : 'L') + (cx + Math.cos(a) * rad).toFixed(2) + ' ' + (cy + Math.sin(a) * rad).toFixed(2) + ' ';
      }
      return d + 'Z';
    };
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="33" rx="30" ry="29" fill="url(#${u}glow)"/>
      <path d="M10.6 34.4 L17.4 19.6 L29.6 13.4 L44 15.6 L54.4 25.6 L52.6 42.4 L42.6 54.4 L26 56.6 L14 48.6 Z" fill="url(#${u}rock)" stroke="#0d1020" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M10.6 34.4 L17.4 19.6 L29.6 13.4 L34 25.4 L22.4 37.4 Z" fill="url(#${u}rockHi)"/>
      <path d="M44 15.6 L54.4 25.6 L52.6 42.4 L42.6 54.4 L38.4 38.4 L46 27 Z" fill="#0a0d1a" opacity=".34"/>
      <path d="M12.6 33.4 L18.4 21 L29 15.4" fill="none" stroke="#e6e9ff" stroke-width="1.2" opacity=".6" stroke-linecap="round"/>
      <path d="M22.4 37.4 L34 25.4 L46 27 L38.4 38.4 L26 46 Z" fill="#0a0d1a" opacity=".2"/>
      <g fill="none" stroke-linecap="round" stroke-linejoin="round">
        <path d="M32 32.6 L20.4 24.4 L15.4 25.4 M32 32.6 L44.4 22.4 L47.4 17.4 M32 32.6 L27.4 45.4 L22.4 50.4 M32 32.6 L45.4 42.4 L46.4 48.4" stroke="url(#${u}vein)" stroke-width="3.4" opacity=".32"/>
        <path d="M32 32.6 L20.4 24.4 L15.4 25.4 M32 32.6 L44.4 22.4 L47.4 17.4 M32 32.6 L27.4 45.4 L22.4 50.4 M32 32.6 L45.4 42.4 L46.4 48.4" stroke="url(#${u}vein)" stroke-width="1.3"/>
      </g>
      <path d="${starPts(32, 32.6, 13, 4.8, 8)}" fill="url(#${u}star)" stroke="#4a2208" stroke-width="1.1" stroke-linejoin="round"/>
      <path d="${starPts(32, 32.6, 6.4, 2.2, 4)}" fill="#ffffff" opacity=".95"/>
      <path d="${starPts(18.4, 43.4, 5.4, 2, 4)}" fill="url(#${u}star)" stroke="#4a2208" stroke-width=".9" stroke-linejoin="round"/>
      <path d="${starPts(45, 20.4, 5, 1.8, 4)}" fill="url(#${u}star)" stroke="#4a2208" stroke-width=".9" stroke-linejoin="round"/>
      <path d="M23.4 20.4 L25.4 18.4 L26.4 21.4 Z" fill="url(#${u}vein)" opacity=".85"/>
      <path d="M37.4 46.4 L40.4 44.4 L40 48 Z" fill="url(#${u}vein)" opacity=".85"/>
      <path d="M31.4 13.4 L33 15.4 L29.8 15.6 Z" fill="url(#${u}vein)" opacity=".8"/>
      ${sparkle(47.4, 34.4, 2.8, '#fffbe6', 0.95)}
      ${sparkle(15.4, 36.4, 2.2, '#fffbe6', 0.85)}
      ${glint(38.4, 17.4, 1.8, '#ffffff', 0.75)}
      ${glint(24.4, 49.4, 1.5, '#ffe89a', 0.7)}
    `;
    return { d: D, b: B };
  },

  /* ── 꺼지지 않는 불씨 ── */
  eternal_ember: function (u) {
    const gs = ground(u + 'gs', 32, 58.6, 22, 4.2);
    const D = [
      gs.d,
      lg(u + 'stone', 0, 0, 1, 1, [[0, '#6a5a4e'], [0.4, '#3d322b'], [1, '#1a1410']]),
      lg(u + 'flame', 0, 1, 0, 0, [[0, '#d14a12'], [0.3, '#ff7a1c'], [0.62, '#ffc14d'], [1, '#fff8cc']]),
      lg(u + 'flameIn', 0, 1, 0, 0, [[0, '#ff9a2e'], [0.5, '#ffd76a'], [1, '#fffbe6']]),
      lg(u + 'core', 0, 1, 0, 0, [[0, '#ffd76a', 0.8], [1, '#ffffff']]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#ffb13b', 0.65], [0.5, '#ff7a1c', 0.25], [1, '#ff7a1c', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="31" rx="30" ry="30" fill="url(#${u}glow)"/>
      <circle cx="32" cy="31" r="24" fill="none" stroke="#ffd76a" stroke-width="1.1" opacity=".35"/>
      <circle cx="32" cy="31" r="23.4" fill="none" stroke="#ffe89a" stroke-width="1.4" stroke-dasharray="1.4 4.6" opacity=".7" stroke-linecap="round"/>
      <path d="M14.6 50.4 L24 44.6 L38.6 45.4 L49.6 51.4 L45 58 L23.4 58 Z" fill="url(#${u}stone)" stroke="#100b08" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M14.6 50.4 L24 44.6 L29.4 46.4 L22.4 54.4 Z" fill="#cabaa8" opacity=".2"/>
      <g fill="none" stroke-linecap="round">
        <path d="M20.4 51.4 L26.4 48.4 L30.4 52.4 M36.4 48.4 L42.4 51.4 L44.4 55.4" stroke="#ff8a24" stroke-width="2.6" opacity=".35"/>
        <path d="M20.4 51.4 L26.4 48.4 L30.4 52.4 M36.4 48.4 L42.4 51.4 L44.4 55.4" stroke="#ffd76a" stroke-width="1.1"/>
      </g>
      <path d="M32 4.4 C34.4 10.6 41.6 13.4 44.4 21.4 C47.4 29.4 44.6 39 38.4 44.8 C41.4 38.6 40 33 36.6 29 C36.8 33.6 35.2 36.6 32 39 C32 33 28.6 29.4 26 25.6 C24.6 30 25 34.4 27 37.6 C22.6 34.6 18 28.4 20.4 21.4 C22.6 14.6 29 11.4 32 4.4 Z" fill="url(#${u}flame)" stroke="#7a2508" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M32 16.4 C34 20.4 38.4 22.6 37.6 29.4 C37 34.4 34.6 37.4 32 40 C29.4 37.4 27 34.4 26.4 29.4 C25.6 22.6 30 20.4 32 16.4 Z" fill="url(#${u}flameIn)"/>
      <path d="M32 25 C33.4 27.6 35.4 29.4 34.6 33.4 C34 36 33 37.4 32 38.6 C31 37.4 30 36 29.4 33.4 C28.6 29.4 30.6 27.6 32 25 Z" fill="url(#${u}core)"/>
      <path d="M29.4 13.4 C25.4 16.6 22.8 21.4 22.4 27.4" fill="none" stroke="#fffbe6" stroke-width="1.3" opacity=".65" stroke-linecap="round"/>
      <path d="M36.6 44.4 C40 40.4 41.6 35.4 41.4 30.4" fill="none" stroke="#7a2508" stroke-width="1.1" opacity=".45" stroke-linecap="round"/>
      <circle cx="19.4" cy="15.4" r="1.5" fill="#ffd76a" opacity=".9"/><circle cx="45.4" cy="12.4" r="1.8" fill="#ffe89a" opacity=".9"/>
      <circle cx="40.4" cy="7.4" r="1.2" fill="#ffc14d" opacity=".85"/><circle cx="24.4" cy="6.4" r="1.1" fill="#ffe89a" opacity=".8"/>
      <circle cx="50.4" cy="20.4" r="1" fill="#ffd76a" opacity=".8"/><circle cx="13.4" cy="25.4" r=".9" fill="#ffc14d" opacity=".75"/>
      ${sparkle(44.6, 14.4, 2.4, '#fffbe6', 0.95)}
      ${glint(21.4, 10.4, 1.6, '#fff3c2', 0.8)}
    `;
    return { d: D, b: B };
  },

  /* ── 열쇠 (앤틱골드 열쇠 · 대각선) ── */
  key: function (u) {
    const gs = ground(u + 'gs', 32, 58.4, 21, 4);
    const D = [
      gs.d,
      lg(u + 'goldH', 0, 0, 1, 0, [[0, '#fff8d8'], [0.3, '#f4cf70'], [0.62, '#cf9a3c'], [0.85, '#8f6220'], [1, '#4a300c']]),
      lg(u + 'goldV', 0, 0, 0, 1, [[0, '#fff3c2'], [0.4, '#e8bd58'], [0.8, '#9a6a24'], [1, '#4a300c']]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#ffd76a', 0.36], [1, '#ffd76a', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <g transform="rotate(38 32 32)">
        <ellipse cx="32" cy="32" rx="27" ry="27" fill="url(#${u}glow)"/>
        <circle cx="32" cy="7.8" r="5.4" fill="url(#${u}goldV)" stroke="#2a1a06" stroke-width="1.3"/>
        <circle cx="21.4" cy="18.6" r="5.4" fill="url(#${u}goldH)" stroke="#2a1a06" stroke-width="1.3"/>
        <circle cx="42.6" cy="18.6" r="5.4" fill="url(#${u}goldH)" stroke="#2a1a06" stroke-width="1.3"/>
        <path fill-rule="evenodd" d="M32 5.4 A10.8 10.8 0 1 0 32 27 A10.8 10.8 0 1 0 32 5.4 Z M32 10.6 A5.6 5.6 0 1 1 32 21.8 A5.6 5.6 0 1 1 32 10.6 Z" fill="url(#${u}goldV)" stroke="#2a1a06" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M23.4 12.6 C24.6 9.8 27 7.8 29.8 7.2" fill="none" stroke="#fffbe6" stroke-width="1.3" opacity=".8" stroke-linecap="round"/>
        <circle cx="32" cy="5.6" r="2" fill="#6b4715" opacity=".7"/>
        <rect x="27" y="24.4" width="10" height="4.4" rx="1.4" fill="url(#${u}goldH)" stroke="#2a1a06" stroke-width="1.2"/>
        <path d="M28.4 26 L35.6 26" stroke="#fffbe6" stroke-width=".9" opacity=".8"/>
        <path d="M29.8 28.8 L34.2 28.8 L34.2 58.4 L29.8 58.4 Z" fill="url(#${u}goldH)" stroke="#2a1a06" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M31 29.8 L31 57.4" stroke="#fffbe6" stroke-width="1.1" opacity=".7" stroke-linecap="round"/>
        <path d="M33.4 30.4 L33.4 56.8" stroke="#5e3d10" stroke-width=".8" opacity=".7"/>
        <ellipse cx="32" cy="32.4" rx="3.8" ry="2.6" fill="url(#${u}goldH)" stroke="#2a1a06" stroke-width="1.1"/>
        <path d="M29 32 L35 32" stroke="#fffbe6" stroke-width=".8" opacity=".8"/>
        <path d="M34 43.4 L47 43.4 L47 47.8 L42.8 47.8 L42.8 51 L46.2 51 L46.2 54.8 L42.8 54.8 L42.8 57.6 L34 57.6 Z" fill="url(#${u}goldH)" stroke="#2a1a06" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M34.6 44.6 L46 44.6" stroke="#fffbe6" stroke-width=".9" opacity=".8" stroke-linecap="round"/>
        <path d="M42.8 48.8 L42.8 54" stroke="#5e3d10" stroke-width=".8" opacity=".7"/>
        <path d="M35.4 44.6 L35.4 56.4" stroke="#5e3d10" stroke-width=".8" opacity=".6"/>
        <path d="M36.4 52.4 L40.6 52.4" stroke="#fffbe6" stroke-width=".7" opacity=".55"/>
      </g>
      ${sparkle(46.4, 15.4, 2.6, '#fff3c2', 0.9)}
      ${glint(21.4, 44.4, 1.8, '#ffe9a8', 0.75)}
    `;
    return { d: D, b: B };
  },

  /* ── 편지 (양피지 두루마리 + 밀랍 봉인) ── */
  letter: function (u) {
    const gs = ground(u + 'gs', 32, 58.8, 22, 4.2);
    const D = [
      gs.d,
      lg(u + 'sheet', 0, 0, 0.3, 1, [[0, '#f6e8c8'], [0.35, '#e0c594'], [0.75, '#b8986a'], [1, '#8a6c44']]),
      lg(u + 'roll', 0, 0, 0, 1, [[0, '#fbf0d6'], [0.3, '#e6cfa2'], [0.7, '#c2a274'], [1, '#86683e']]),
      lg(u + 'rollD', 0, 0, 0, 1, [[0, '#d6bc8c'], [0.5, '#a98a5c'], [1, '#6e5230']]),
      lg(u + 'wax', 0, 0, 1, 0, [[0, '#ff7a66'], [0.4, '#c22a24'], [0.8, '#7e1114'], [1, '#470709']]),
      lg(u + 'ribbon', 0, 0, 0, 1, [[0, '#c2312c'], [0.5, '#8a181a'], [1, '#4a0a0c']]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#ffe0a8', 0.3], [1, '#ffe0a8', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="34" rx="28" ry="25" fill="url(#${u}glow)"/>
      <g transform="rotate(-7 32 32)">
        <path d="M17.4 42.4 L36.4 58.4 L41 54.4 L23 38 Z" fill="url(#${u}ribbon)" stroke="#2a0708" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M39.4 41.6 L46.4 57.4 L51.4 53.6 L45.4 38 Z" fill="url(#${u}ribbon)" stroke="#2a0708" stroke-width="1.1" stroke-linejoin="round"/>
        <rect x="12.4" y="45" width="39.6" height="10.6" rx="5.3" fill="url(#${u}rollD)" stroke="#1c110a" stroke-width="1.5"/>
        <path d="M14 48 C24 49.4 40 49.4 50.4 48" fill="none" stroke="#ffe9c2" stroke-width=".9" opacity=".5"/>
        <circle cx="50.4" cy="50.3" r="4.8" fill="#d9bc8a" stroke="#1c110a" stroke-width="1.3"/>
        <path d="M50.4 50.3 m-2.6 0 a2.6 2.6 0 1 1 2.6 2.6" fill="none" stroke="#5c4020" stroke-width="1.1" stroke-linecap="round"/>
        <path d="M15 18 L49.4 18 L49.8 46 L14.6 46 Z" fill="url(#${u}sheet)" stroke="#1c110a" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M49.4 18 L49.8 46 L45.4 46 C46.6 37 46.6 27 45.4 18 Z" fill="#0e0805" opacity=".22"/>
        <path d="M15.4 19 C22 19.6 42 19.6 48.6 19" fill="none" stroke="#fff3d6" stroke-width="1.1" opacity=".6"/>
        <ellipse cx="24.4" cy="25.4" rx="6.4" ry="3.4" fill="#b08850" opacity=".25"/>
        <ellipse cx="42.4" cy="28.4" rx="4.4" ry="2.8" fill="#b08850" opacity=".2"/>
        <path d="M19.4 24.4 H43.4 M19.4 28.4 H41.4 M19.4 32.4 H44.4 M19.4 36.4 H36.4" stroke="#4a331c" stroke-width="1.4" stroke-linecap="round" opacity=".72"/>
        <path d="M19.4 40.4 H31.4" stroke="#4a331c" stroke-width="1.2" stroke-linecap="round" opacity=".55"/>
        <path d="M19.4 30.4 H24.4 M19.4 34.4 H23.4" stroke="#8a6a44" stroke-width="1" stroke-linecap="round" opacity=".5"/>
        <circle cx="38.4" cy="40.6" r="6.8" fill="url(#${u}wax)" stroke="#3d0608" stroke-width="1.2"/>
        <circle cx="38.4" cy="40.6" r="5" fill="none" stroke="#ffb3a2" stroke-width=".9" opacity=".6"/>
        <path d="M38.4 37.4 L39.6 39.8 L42.2 40.6 L39.6 41.4 L38.4 43.8 L37.2 41.4 L34.6 40.6 L37.2 39.8 Z" fill="#ffd9cf" opacity=".85"/>
        <path d="M34.8 38.2 C35.6 36.6 37 35.6 38.6 35.4" fill="none" stroke="#ffe9e2" stroke-width="1" opacity=".75" stroke-linecap="round"/>
        <rect x="12.4" y="8.6" width="39.6" height="10.6" rx="5.3" fill="url(#${u}roll)" stroke="#1c110a" stroke-width="1.5"/>
        <path d="M14 11.4 C24 10 40 10 50.4 11.4" fill="none" stroke="#ffffff" stroke-width="1.2" opacity=".65" stroke-linecap="round"/>
        <path d="M15 15.8 C25 17 39 17 49.6 15.8" fill="none" stroke="#6e5230" stroke-width="1.1" opacity=".55"/>
        <circle cx="50.4" cy="13.9" r="4.8" fill="#e6cfa2" stroke="#1c110a" stroke-width="1.3"/>
        <path d="M50.4 13.9 m-2.6 0 a2.6 2.6 0 1 1 2.6 2.6" fill="none" stroke="#6e5230" stroke-width="1.1" stroke-linecap="round"/>
        <path d="M14 45.8 C22 46.6 42 46.6 49.6 45.8" fill="none" stroke="#6e5230" stroke-width="1.1" opacity=".6"/>
      </g>
      ${glint(47.4, 25.4, 1.8, '#fff3d6', 0.65)}
    `;
    return { d: D, b: B };
  },

  /* ── 적 간부 증표 (보너스 재료) ── */
  officer_token: function (u) {
    const gs = ground(u + 'gs', 32, 58.6, 19, 4);
    const D = [
      gs.d,
      lg(u + 'ribbonL', 0, 0, 0, 1, [[0, '#c2312c'], [0.5, '#8a181a'], [1, '#4a0a0c']]),
      lg(u + 'ribbonR', 0, 0, 0, 1, [[0, '#9a2422'], [0.5, '#621012'], [1, '#35070a']]),
      lg(u + 'rim', 0, 0, 1, 1, [[0, '#fff0c4'], [0.28, '#e0b45e'], [0.62, '#9a6a2a'], [0.85, '#5e3c12'], [1, '#2e1c06']]),
      rg(u + 'enamel', 0.5, 0.5, 0.6, [[0, '#ff6a5a'], [0.35, '#c22a2a'], [0.7, '#7a1418'], [1, '#3d070c']], 0.36, 0.3),
      lg(u + 'silver', 0, 0, 1, 1, [[0, '#ffffff'], [0.4, '#cfd9e4'], [0.8, '#7a8a9e'], [1, '#3d4a5c']]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#ff6a5a', 0.42], [0.55, '#c22a2a', 0.16], [1, '#c22a2a', 0]])
    ].join('');
    const starPts = (cx, cy, R, r, n) => {
      let d = '';
      for (let i = 0; i < n * 2; i++) {
        const a = (Math.PI / n) * i - Math.PI / 2;
        const rad = i % 2 === 0 ? R : r;
        d += (i === 0 ? 'M' : 'L') + (cx + Math.cos(a) * rad).toFixed(2) + ' ' + (cy + Math.sin(a) * rad).toFixed(2) + ' ';
      }
      return d + 'Z';
    };
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="32" rx="27" ry="26" fill="url(#${u}glow)"/>
      <path d="M24.4 38 L22.4 58.6 L28.4 55 L31.4 58.8 L32.4 42 Z" fill="url(#${u}ribbonL)" stroke="#2a0708" stroke-width="1.3" stroke-linejoin="round"/>
      <path d="M32.4 42 L33.4 58.8 L36.4 55 L42.4 58.6 L40.4 38 Z" fill="url(#${u}ribbonR)" stroke="#2a0708" stroke-width="1.3" stroke-linejoin="round"/>
      <path d="M25.6 43.4 L24.4 56.4 M38.4 43.4 L40.4 56.4" stroke="#e0b45e" stroke-width="1" opacity=".7"/>
      <circle cx="32" cy="10.6" r="3.6" fill="none" stroke="url(#${u}rim)" stroke-width="2.2"/>
      <circle cx="32" cy="28.4" r="17.4" fill="url(#${u}rim)" stroke="#1b130a" stroke-width="1.5"/>
      <circle cx="32" cy="28.4" r="14.2" fill="#2a1a10" stroke="#3d2709" stroke-width="1"/>
      <circle cx="32" cy="28.4" r="13.2" fill="url(#${u}enamel)" stroke="#1a0a08" stroke-width="1"/>
      <circle cx="32" cy="28.4" r="11.2" fill="none" stroke="#ffd9a8" stroke-width=".7" stroke-dasharray="1.2 2.4" opacity=".65"/>
      <path d="${starPts(32, 28.4, 9, 3.4, 8)}" fill="url(#${u}silver)" stroke="#1c2430" stroke-width=".9" stroke-linejoin="round"/>
      <path d="M32 21.4 L34.6 27.4 L32 34.4 L29.4 27.4 Z" fill="#ffffff" opacity=".5"/>
      <circle cx="32" cy="28.4" r="2.4" fill="url(#${u}rim)" stroke="#3d2709" stroke-width=".6"/>
      <circle cx="32" cy="28.4" r="1.3" fill="#ffd76a"/>
      <path d="M19.4 20.4 C21.4 16 25 13 29.4 11.6" fill="none" stroke="#fffbe6" stroke-width="1.6" opacity=".75" stroke-linecap="round"/>
      <path d="M45.6 36.4 C44 41 40.4 44.4 35.6 45.8" fill="none" stroke="#1a0e06" stroke-width="1.6" opacity=".5" stroke-linecap="round"/>
      <path d="M45.4 24.4 L48.4 26.4 L46.4 29.4 L44 26.6 Z" fill="#1a0e06" opacity=".55"/>
      ${sparkle(45.4, 15.4, 2.6, '#fff3c2', 0.9)}
      ${glint(20.4, 39.4, 1.8, '#ffb3a2', 0.7)}
    `;
    return { d: D, b: B };
  },

  /* ── 성유물 파편 (보너스 재료) ── */
  relic_shard: function (u) {
    const gs = ground(u + 'gs', 32, 59, 18, 3.8);
    const D = [
      gs.d,
      lg(u + 'facetL', 0, 0, 0.7, 1, [[0, '#fffdf0'], [0.3, '#fff1bf'], [0.65, '#f0cc7a'], [1, '#b98a3c']]),
      lg(u + 'facetR', 0, 0, 1, 1, [[0, '#e8c272'], [0.4, '#b98a3c'], [0.75, '#7a5218'], [1, '#3c2608']]),
      rg(u + 'core', 0.5, 0.5, 0.5, [[0, '#ffffff', 0.95], [0.4, '#fff3c2', 0.6], [1, '#ffd76a', 0]]),
      lg(u + 'arc', 0, 0, 1, 1, [[0, '#fffbe6'], [0.5, '#ffd76a'], [1, '#c9862a']]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#ffe08a', 0.55], [0.5, '#ffc552', 0.24], [1, '#ffc552', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="31" rx="29" ry="29" fill="url(#${u}glow)"/>
      <path d="M32 31 m-22 0 a22 22 0 1 1 44 0" fill="none" stroke="url(#${u}arc)" stroke-width="1.5" stroke-dasharray="1.6 4.4" opacity=".7" stroke-linecap="round"/>
      <path d="M12.4 20.4 L18.4 15.4 L19.4 22.4 Z" fill="url(#${u}facetL)" stroke="#4a2c08" stroke-width=".9" stroke-linejoin="round" opacity=".9"/>
      <path d="M46.4 46.4 L52.4 42.4 L51.4 50.4 Z" fill="url(#${u}facetR)" stroke="#4a2c08" stroke-width=".9" stroke-linejoin="round" opacity=".9"/>
      <path d="M32 3.6 L42.6 15 L40 29 L46.6 43 L36.4 58.6 L27.6 48 L22 34 L26 19.4 Z" fill="url(#${u}facetR)" stroke="#2e1c06" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M32 3.6 L26 19.4 L22 34 L27.6 48 L36.4 58.6 L33 34 Z" fill="url(#${u}facetL)"/>
      <path d="M32 3.6 L26 19.4 L22 34 L27.6 48 L36.4 58.6" fill="none" stroke="#2e1c06" stroke-width="1.5" stroke-linejoin="round"/>
      <ellipse cx="31.4" cy="31.4" rx="6.4" ry="12.4" fill="url(#${u}core)"/>
      <path d="M32 4.6 L33 34 L36 57.4" fill="none" stroke="#ffffff" stroke-width="1" opacity=".75"/>
      <path d="M27.4 20.4 L25.4 33.4 L28.6 45.4" fill="none" stroke="#ffffff" stroke-width="1.3" opacity=".55" stroke-linecap="round"/>
      <path d="M36.4 19.4 L38 30.4" fill="none" stroke="#4a2c08" stroke-width="1" opacity=".65" stroke-linecap="round"/>
      <path d="M28.4 28.4 L31 31 L29 34.4" fill="none" stroke="#fffbe6" stroke-width="1" opacity=".8" stroke-linejoin="round"/>
      ${sparkle(43.4, 15.4, 3.4, '#fffbe6', 0.95)}
      ${sparkle(18.4, 45.4, 2.4, '#fff3c2', 0.85)}
      ${glint(42.4, 47.4, 1.8, '#ffe89a', 0.75)}
    `;
    return { d: D, b: B };
  }
};
/* ════════════════════════════════════════════════════════════════════════════
 * 4) 상단 메뉴 아이콘 5종 — "상단 메뉴도 이미지화 고급버튼" (박지훈 님 추가 요구)
 *    menu_bag · menu_skills · menu_quests · menu_rank · menu_settings
 * ══════════════════════════════════════════════════════════════════════════ */
const MENU_DRAWERS = {

  /* ── 가방: 가죽 배낭 + 황금 버클·잠금장치 ── */
  menu_bag: function (u) {
    const gs = ground(u + 'gs', 32, 59, 24, 3.8);
    const D = [
      gs.d,
      lg(u + 'body', 0, 0, 1, 0.7, [[0, '#ddab74'], [0.28, '#b07a4a'], [0.6, '#7a502e'], [0.85, '#4c2f1a'], [1, '#2a190c']]),
      lg(u + 'flap', 0, 0, 0.4, 1, [[0, '#e8bc88'], [0.35, '#b98250'], [0.75, '#6e4526'], [1, '#3d2412']]),
      lg(u + 'pocket', 0, 0, 0.6, 1, [[0, '#c4905c'], [0.45, '#84562f'], [1, '#3c2311']]),
      lg(u + 'goldH', 0, 0, 1, 0, [[0, '#fff8d8'], [0.35, '#f4cf70'], [0.7, '#c0902f'], [1, '#6b4715']]),
      lg(u + 'goldV', 0, 0, 0, 1, [[0, '#fff3c2'], [0.45, '#e2b551'], [1, '#6b4715']]),
      rg(u + 'gem', 0.5, 0.5, 0.5, [[0, '#ffd9cf'], [0.4, '#ff6f57'], [0.8, '#a8191d'], [1, '#47060a']], 0.35, 0.3),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#ffd9a0', 0.34], [1, '#ffd9a0', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="34" rx="29" ry="27" fill="url(#${u}glow)"/>
      <path d="M24.4 13.4 C24.4 6.2 39.6 6.2 39.6 13.4" fill="none" stroke="#2a180c" stroke-width="5.2" stroke-linecap="round"/>
      <path d="M24.4 13.4 C24.4 6.6 39.6 6.6 39.6 13.4" fill="none" stroke="#a8703f" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M26 8.4 C28.4 6.4 35.6 6.4 38 8.4" fill="none" stroke="#ffdcae" stroke-width=".9" opacity=".6" stroke-linecap="round"/>
      <path d="M50.4 35.4 C54.6 35.4 57.4 38.4 57.4 43 L57.4 50 C57.4 53.4 55 55.8 51.6 55.8 L48.6 55.8 Z" fill="url(#${u}pocket)" stroke="#1a100a" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M51.4 37.4 C53.6 38 54.8 39.8 54.8 42" fill="none" stroke="#ffe0bb" stroke-width="1.1" opacity=".5" stroke-linecap="round"/>
      <circle cx="52.6" cy="46.6" r="1.5" fill="url(#${u}goldV)"/>
      <path d="M13.4 21.4 C13.4 17 16.6 14.6 21 14.6 L43 14.6 C47.4 14.6 50.6 17 50.6 21.4 L52.4 49.4 C52.6 54.4 49 57.8 44 57.8 L20 57.8 C15 57.8 11.4 54.4 11.6 49.4 Z" fill="url(#${u}body)" stroke="#1a100a" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M44 15.4 C47.4 16 49.8 18.4 50 21.6 L51.8 49.4 C52 53.6 49.4 56.6 45.4 57.2 L36 57.4 C41.4 55 44.4 51 44 45 L42.4 15.6 Z" fill="#140b06" opacity=".3"/>
      <path d="M13.8 51.4 C14.4 54 16.6 56.2 20 56.4" fill="none" stroke="#ffe0bb" stroke-width="1.2" opacity=".4" stroke-linecap="round"/>
      <path d="M22.4 41 C22.4 37.4 25.2 35.4 32 35.4 C38.8 35.4 41.6 37.4 41.6 41 L42.4 51.4 C42.6 54.4 40.6 56.4 37.8 56.4 L26.2 56.4 C23.4 56.4 21.4 54.4 21.6 51.4 Z" fill="url(#${u}pocket)" stroke="#1a100a" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M23 50.4 C23.4 53 24.8 54.6 27 54.8" fill="none" stroke="#ffe0bb" stroke-width="1.1" opacity=".5" stroke-linecap="round"/>
      <path d="M24.4 40.4 C24.8 38.4 27.4 37.2 31 37" fill="none" stroke="#ffe0bb" stroke-width="1" opacity=".45" stroke-linecap="round"/>
      <path d="M23.6 52.4 C27.4 54.6 36.6 54.6 40.4 52.4" fill="none" stroke="#f0d2a0" stroke-width=".8" stroke-dasharray="1.8 1.8" opacity=".65"/>
      <path d="M13.8 21 C13.8 15.4 18.4 12 32 12 C45.6 12 50.2 15.4 50.2 21 L50.4 29.4 C46.4 33.6 40 35.8 32 35.8 C24 35.8 17.6 33.6 13.6 29.4 Z" fill="url(#${u}flap)" stroke="#1a100a" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M15.4 20.4 C15.8 15.6 19.6 13.2 32 13.2 C44.4 13.2 48.2 15.6 48.6 20.4" fill="none" stroke="#ffe6c4" stroke-width="1.4" opacity=".55" stroke-linecap="round"/>
      <path d="M17.4 21.4 C17.4 17.6 20.6 15.4 32 15.4 C43.4 15.4 46.6 17.6 46.6 21.4 L46.8 27.4 C43.2 30.6 38 32.4 32 32.4 C26 32.4 20.8 30.6 17.2 27.4 Z" fill="none" stroke="#f5d9a8" stroke-width=".9" stroke-dasharray="2.2 2.2" opacity=".7"/>
      <path d="M14.8 27.4 C19.4 35.4 44.6 35.4 49.2 27.4 L50.2 30 C46.2 37 17.8 37 13.8 30 Z" fill="#140b06" opacity=".35"/>
      <circle cx="18.6" cy="23.4" r="1.7" fill="url(#${u}goldV)" stroke="#3d2709" stroke-width=".5"/><circle cx="18.2" cy="22.9" r=".55" fill="#fff9df"/>
      <circle cx="45.4" cy="23.4" r="1.7" fill="url(#${u}goldV)" stroke="#3d2709" stroke-width=".5"/><circle cx="45" cy="22.9" r=".55" fill="#fff9df"/>
      <path d="M28.8 31.4 L35.2 31.4 L35.2 43.4 L28.8 43.4 Z" fill="#3a2413" stroke="#140b06" stroke-width="1.1"/>
      <rect x="25.8" y="34.6" width="12.4" height="9.2" rx="2.2" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width="1.2"/>
      <rect x="28.6" y="37.4" width="6.8" height="3.6" rx="1" fill="#2c1a0c" stroke="#4d3410" stroke-width=".7"/>
      <rect x="31.2" y="36.4" width="1.8" height="5.6" rx=".8" fill="url(#${u}goldV)" stroke="#2c1a0c" stroke-width=".5"/>
      <path d="M27.4 36 C28 35.4 28.8 35.2 29.8 35.2" fill="none" stroke="#fffbe6" stroke-width="1" opacity=".85" stroke-linecap="round"/>
      <path d="M26.6 44.2 L37.4 44.2 C38.6 44.2 39.4 45 39.4 46.2 L39.4 50.8 C39.4 52.2 36.6 55 32 56 C27.4 55 24.6 52.2 24.6 50.8 L24.6 46.2 C24.6 45 25.4 44.2 26.6 44.2 Z" fill="url(#${u}goldH)" stroke="#2a1706" stroke-width="1.3" stroke-linejoin="round"/>
      <circle cx="32" cy="48.6" r="2.1" fill="#2a1706"/><path d="M32 48.6 L32 52.4" stroke="#2a1706" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M26.4 46 C26.8 45.4 27.4 45.2 28 45.2" fill="none" stroke="#fffbe6" stroke-width="1.1" opacity=".85" stroke-linecap="round"/>
      <path d="M30.6 44.4 H33.4" stroke="#fffbe6" stroke-width=".8" opacity=".7"/>
      <circle cx="32" cy="31.6" r="1.5" fill="url(#${u}gem)" stroke="#3d2709" stroke-width=".5"/>
      ${sparkle(45.4, 17.4, 2.4, '#fff3c2', 0.85)}
      ${glint(20.4, 46.4, 1.7, '#ffe9c8', 0.65)}
    `;
    return { d: D, b: B };
  },

  /* ── 스킬: 황금 룬 문양 마법서 (은은한 광택) ── */
  menu_skills: function (u) {
    const gs = ground(u + 'gs', 31, 59, 24, 3.8);
    const D = [
      gs.d,
      lg(u + 'cover', 0, 0, 1, 1, [[0, '#6252b0'], [0.3, '#43348a'], [0.65, '#251b5a'], [1, '#0e0a2c']]),
      lg(u + 'spine', 0, 0, 1, 0, [[0, '#3a2c7a'], [0.5, '#241a56'], [1, '#120d34']]),
      lg(u + 'pages', 0, 0, 1, 0, [[0, '#fff6dc'], [0.4, '#e2cfa2'], [0.8, '#b39664'], [1, '#7a6138']]),
      lg(u + 'goldH', 0, 0, 1, 0, [[0, '#fff8d8'], [0.32, '#f4cf70'], [0.68, '#c0902f'], [1, '#6b4715']]),
      lg(u + 'goldV', 0, 0, 0, 1, [[0, '#fff3c2'], [0.45, '#e2b551'], [1, '#6b4715']]),
      lg(u + 'rune', 0, 1, 0, 0, [[0, '#ffb13b'], [0.5, '#ffd76a'], [1, '#fffbe6']]),
      rg(u + 'sigGlow', 0.5, 0.5, 0.5, [[0, '#ffd76a', 0.62], [0.5, '#ffb13b', 0.25], [1, '#ffb13b', 0]]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#a98cff', 0.36], [1, '#a98cff', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="33" rx="29" ry="27" fill="url(#${u}glow)"/>
      <path d="M48.6 12.6 L52 14 L50.4 51.6 L46.8 51 Z" fill="url(#${u}pages)" stroke="#1a120a" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M49.6 16.4 L49 48.4 M50.8 17 L50.2 47.4 M48.4 18 L48 46.4" stroke="#7a6138" stroke-width=".7" opacity=".7"/>
      <path d="M10.6 14.6 C10.6 12.4 11.8 11.4 13.8 11.2 L46 8.4 C49.6 8.2 51.6 10.4 51.4 14 L49.4 50.4 C49.2 54 47.2 55.8 43.6 56 L12.8 58 C9.8 58.2 8.4 56.4 8.6 53.4 Z" fill="url(#${u}cover)" stroke="#0b0820" stroke-width="1.7" stroke-linejoin="round"/>
      <path d="M46 9.6 C49.2 9.4 50.6 11.2 50.4 14.2 L48.4 50.2 C48.2 53.2 46.8 54.8 44 55.2 L36 55.6 C40.4 53.4 42.6 50.4 42.8 46.6 L44.8 10.8 Z" fill="#06041a" opacity=".36"/>
      <path d="M10 15 C10.2 13 11.2 12.2 13 12 L16.4 11.6 L14.8 56.8 L12 57 C10.6 57.2 9.8 56 10 54.4 Z" fill="url(#${u}spine)" stroke="#0b0820" stroke-width="1.4" stroke-linejoin="round"/>
      <rect x="8.8" y="19.4" width="7.2" height="3" rx="1.2" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width=".8"/>
      <rect x="8.4" y="30.8" width="7.2" height="3" rx="1.2" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width=".8"/>
      <rect x="8" y="42.2" width="7.2" height="3" rx="1.2" fill="url(#${u}goldH)" stroke="#3d2709" stroke-width=".8"/>
      <path d="M51.4 11.8 C51.4 9.8 50.4 8.8 48.4 8.8 L41 9.6 L42 17.4 L50.2 17 Z" fill="url(#${u}goldH)" stroke="#2a1706" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M49.4 50.4 L49.2 52.8 C49 54.8 48 55.8 45.8 56 L39.6 56.4 L40.4 49.4 Z" fill="url(#${u}goldH)" stroke="#2a1706" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M42.4 11.6 L47.4 11 C48.8 11 49.6 11.8 49.8 13" fill="none" stroke="#fffbe6" stroke-width="1" opacity=".8" stroke-linecap="round"/>
      <path d="M41.6 51.4 L46.4 51" fill="none" stroke="#fffbe6" stroke-width=".9" opacity=".7" stroke-linecap="round"/>
      <circle cx="30.4" cy="33" r="15.4" fill="url(#${u}sigGlow)"/>
      <circle cx="30.4" cy="33" r="10.4" fill="none" stroke="#2a1706" stroke-width="3.2" opacity=".7"/>
      <circle cx="30.4" cy="33" r="10.4" fill="none" stroke="url(#${u}rune)" stroke-width="1.9"/>
      <circle cx="30.4" cy="33" r="6.8" fill="none" stroke="url(#${u}rune)" stroke-width="1" opacity=".85"/>
      <path d="M30.4 26.4 L30.4 39.6 M30.4 26.8 L35.4 31 L30.4 35.4 M30.4 30.8 L25.6 35 M26.8 40.4 L34 40.4" fill="none" stroke="#ffb13b" stroke-width="4.4" opacity=".35" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M30.4 26.4 L30.4 39.6 M30.4 26.8 L35.4 31 L30.4 35.4 M30.4 30.8 L25.6 35 M26.8 40.4 L34 40.4" fill="none" stroke="url(#${u}rune)" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
      <g stroke="url(#${u}rune)" stroke-width="1.4" stroke-linecap="round">
        <path d="M30.4 20.6 V18.8"/><path d="M30.4 45.4 V47.2"/><path d="M18 33 H19.8"/><path d="M42.8 33 H41"/>
        <path d="M21.6 24.2 L22.9 25.5"/><path d="M39.2 41.8 L37.9 40.5"/><path d="M39.2 24.2 L37.9 25.5"/><path d="M21.6 41.8 L22.9 40.5"/>
      </g>
      <path d="M17.4 20.4 C19.6 17.6 23 16 26.8 15.4" fill="none" stroke="#c9b8ff" stroke-width="1.5" opacity=".55" stroke-linecap="round"/>
      <path d="M17.6 42 C18.4 46.4 21.4 50 26 52.4" fill="none" stroke="#ffd76a" stroke-width="1.1" opacity=".5" stroke-linecap="round"/>
      <path d="M17.4 29.4 C17 32 17 34 17.4 36.4" fill="none" stroke="#ffd76a" stroke-width="1.2" opacity=".55" stroke-linecap="round"/>
      <rect x="46.4" y="28.4" width="6" height="8.4" rx="1.6" fill="#3a2c6a" stroke="#0b0820" stroke-width="1.1"/>
      <circle cx="49.4" cy="32.6" r="1.8" fill="url(#${u}goldV)" stroke="#2a1706" stroke-width=".5"/>
      ${sparkle(40.4, 17.4, 2.8, '#fffbe6', 0.95)}
      ${glint(20.4, 17.4, 1.8, '#fff3c2', 0.8)}
    `;
    return { d: D, b: B };
  },

  /* ── 퀘스트: 붉은 밀랍 봉인이 찍힌 양피지 두루마리 ── */
  menu_quests: function (u) {
    const gs = ground(u + 'gs', 32, 59, 23, 3.8);
    const D = [
      gs.d,
      lg(u + 'sheet', 0, 0, 0.25, 1, [[0, '#f8ebcd'], [0.3, '#e6cc9c'], [0.7, '#c2a172'], [1, '#8f7148']]),
      lg(u + 'roll', 0, 0, 0, 1, [[0, '#fcf2da'], [0.3, '#e8d1a4'], [0.7, '#c4a476'], [1, '#86683e']]),
      lg(u + 'rollD', 0, 0, 0, 1, [[0, '#d6bc8c'], [0.5, '#a98a5c'], [1, '#6e5230']]),
      lg(u + 'wax', 0, 0, 1, 0, [[0, '#ff8470'], [0.35, '#d0322a'], [0.75, '#8a1518'], [1, '#470709']]),
      lg(u + 'ribbon', 0, 0, 0, 1, [[0, '#c2312c'], [0.5, '#8a181a'], [1, '#4a0a0c']]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#ffe0a8', 0.34], [1, '#ffe0a8', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="34" rx="28" ry="25" fill="url(#${u}glow)"/>
      <g transform="rotate(-5 32 32)">
        <path d="M34 44 L31.4 61 L36.4 57.8 L40.4 61.6 L41.4 45.4 Z" fill="url(#${u}ribbon)" stroke="#2a0708" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M36.4 46.4 L35.4 57.4 M39.4 46.4 L39 55.4" stroke="#e0b45e" stroke-width=".8" opacity=".65"/>
        <rect x="11.4" y="45" width="41.6" height="11" rx="5.5" fill="url(#${u}rollD)" stroke="#1c110a" stroke-width="1.5"/>
        <path d="M13 48 C24 49.6 40.4 49.6 51.4 48" fill="none" stroke="#ffe9c2" stroke-width=".9" opacity=".5"/>
        <circle cx="50.6" cy="50.5" r="4.9" fill="#d9bc8a" stroke="#1c110a" stroke-width="1.3"/>
        <path d="M50.6 50.5 m-2.6 0 a2.6 2.6 0 1 1 2.6 2.6" fill="none" stroke="#5c4020" stroke-width="1.1" stroke-linecap="round"/>
        <path d="M14.4 19 L49.4 19 C50.2 26 49.4 32 50.2 38 C49.4 42 49.8 44 49.2 46 L14.8 46 C14 40 15 34 14.2 28 C15 24 14.2 21.6 14.4 19 Z" fill="url(#${u}sheet)" stroke="#1c110a" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M49.4 19 C50.2 26 49.4 32 50.2 38 C49.4 42 49.8 44 49.2 46 L45 46 C46.4 37 46.2 27 44.8 19 Z" fill="#0e0805" opacity=".22"/>
        <path d="M15 20 C22 20.6 42 20.6 48.8 20" fill="none" stroke="#fff3d6" stroke-width="1.1" opacity=".6"/>
        <ellipse cx="24.4" cy="26.4" rx="6" ry="3.2" fill="#b08850" opacity=".24"/>
        <ellipse cx="43.4" cy="29.4" rx="3.8" ry="2.4" fill="#b08850" opacity=".2"/>
        <path d="M19.4 25.4 H43.4 M19.4 29.4 H40.4 M19.4 33.4 H42.4 M19.4 37.4 H33.4" stroke="#4a331c" stroke-width="1.5" stroke-linecap="round" opacity=".75"/>
        <path d="M19.4 41.4 H27.4" stroke="#4a331c" stroke-width="1.2" stroke-linecap="round" opacity=".55"/>
        <circle cx="38.6" cy="40.6" r="8.6" fill="url(#${u}wax)" stroke="#3d0608" stroke-width="1.3"/>
        <g fill="url(#${u}wax)" stroke="#3d0608" stroke-width=".8">
          <circle cx="32.4" cy="36.4" r="2.6"/><circle cx="44.8" cy="36.4" r="2.6"/><circle cx="32.4" cy="44.8" r="2.6"/><circle cx="44.8" cy="44.8" r="2.6"/>
        </g>
        <circle cx="38.6" cy="40.6" r="7" fill="url(#${u}wax)" stroke="#3d0608" stroke-width=".8"/>
        <circle cx="38.6" cy="40.6" r="5.6" fill="none" stroke="#ffb3a2" stroke-width=".9" opacity=".6"/>
        <path d="M38.6 36.6 L40 39.6 L43.2 40.6 L40 41.6 L38.6 44.6 L37.2 41.6 L34 40.6 L37.2 39.6 Z" fill="#ffd9cf" opacity=".9"/>
        <path d="M34.4 37.8 C35.4 36 37 35 38.8 34.8" fill="none" stroke="#ffe9e2" stroke-width="1.1" opacity=".75" stroke-linecap="round"/>
        <path d="M14.8 45.8 C22 46.8 42 46.8 49.4 45.8" fill="none" stroke="#6e5230" stroke-width="1.1" opacity=".6"/>
        <rect x="11.4" y="8.4" width="41.6" height="11" rx="5.5" fill="url(#${u}roll)" stroke="#1c110a" stroke-width="1.5"/>
        <path d="M13 11.4 C24 9.8 40.4 9.8 51.4 11.4" fill="none" stroke="#ffffff" stroke-width="1.2" opacity=".65" stroke-linecap="round"/>
        <path d="M14 15.8 C24.4 17.2 39.4 17.2 50.6 15.8" fill="none" stroke="#6e5230" stroke-width="1.1" opacity=".55"/>
        <circle cx="50.6" cy="13.9" r="4.9" fill="#e6cfa2" stroke="#1c110a" stroke-width="1.3"/>
        <path d="M50.6 13.9 m-2.6 0 a2.6 2.6 0 1 1 2.6 2.6" fill="none" stroke="#6e5230" stroke-width="1.1" stroke-linecap="round"/>
        <rect x="17.4" y="8.2" width="5.6" height="11.4" rx="1.6" fill="url(#${u}ribbon)" stroke="#2a0708" stroke-width=".9"/>
        <path d="M18.6 9.6 L18.6 18.2" stroke="#ffd9a8" stroke-width=".7" opacity=".6"/>
      </g>
      ${glint(48.4, 27.4, 1.8, '#fff3d6', 0.65)}
      ${sparkle(19.4, 12.4, 2.2, '#fffbe6', 0.8)}
    `;
    return { d: D, b: B };
  },

  /* ── 직위: 앤틱골드 왕관 & 방패 문장 ── */
  menu_rank: function (u) {
    const gs = ground(u + 'gs', 32, 59.6, 21, 3.6);
    const D = [
      gs.d,
      lg(u + 'goldH', 0, 0, 1, 0, [[0, '#fff8d8'], [0.3, '#f4cf70'], [0.62, '#cf9a3c'], [0.85, '#8f6220'], [1, '#4a300c']]),
      lg(u + 'goldV', 0, 0, 0, 1, [[0, '#fff3c2'], [0.35, '#e8bd58'], [0.75, '#9a6a24'], [1, '#4a300c']]),
      lg(u + 'crown', 0, 0, 0.2, 1, [[0, '#fffbe6'], [0.25, '#f6d57c'], [0.55, '#c9973a'], [0.85, '#7a5216'], [1, '#3d2709']]),
      lg(u + 'field', 0, 0, 0.6, 1, [[0, '#b02c34'], [0.4, '#7a161e'], [0.75, '#480b12'], [1, '#240408']]),
      lg(u + 'emblem', 0, 0, 1, 1, [[0, '#fffbe6'], [0.4, '#f4cf70'], [0.8, '#b8862c'], [1, '#5c3b10']]),
      rg(u + 'ruby', 0.5, 0.5, 0.5, [[0, '#ffd9cf'], [0.4, '#ff6f57'], [0.8, '#a8191d'], [1, '#47060a']], 0.35, 0.3),
      rg(u + 'sapp', 0.5, 0.5, 0.5, [[0, '#d6edff'], [0.4, '#5b9dff'], [0.8, '#1a3fa0'], [1, '#08144a']], 0.35, 0.3),
      rg(u + 'emerald', 0.5, 0.5, 0.5, [[0, '#d2ffea'], [0.4, '#4fe09c'], [0.8, '#0f6e48'], [1, '#04291a']], 0.35, 0.3),
      rg(u + 'pearl', 0.5, 0.5, 0.5, [[0, '#ffffff'], [0.45, '#fff3d4'], [0.8, '#d9b982'], [1, '#8a6a3a']], 0.35, 0.3),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#ffd76a', 0.5], [0.55, '#ffb13b', 0.18], [1, '#ffb13b', 0]])
    ].join('');
    const starPts = (cx, cy, R, r, n) => {
      let d = '';
      for (let i = 0; i < n * 2; i++) {
        const a = (Math.PI / n) * i - Math.PI / 2;
        const rad = i % 2 === 0 ? R : r;
        d += (i === 0 ? 'M' : 'L') + (cx + Math.cos(a) * rad).toFixed(2) + ' ' + (cy + Math.sin(a) * rad).toFixed(2) + ' ';
      }
      return d + 'Z';
    };
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="34" rx="29" ry="28" fill="url(#${u}glow)"/>
      <path d="M32 21 L51.4 26 C51.4 41 45.4 53.6 32 61.4 C18.6 53.6 12.6 41 12.6 26 Z" fill="url(#${u}goldV)" stroke="#1b130a" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M32 24.6 L48 28.6 C48 41.2 42.8 51.8 32 58.4 C21.2 51.8 16 41.2 16 28.6 Z" fill="url(#${u}field)" stroke="#0c0503" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M32 24.6 L16 28.6 C16 41.2 21.2 51.8 32 58.4 Z" fill="#ffffff" opacity=".07"/>
      <path d="M32 25.6 V57.4" stroke="#ffffff" stroke-width=".8" opacity=".28"/>
      <path d="M17.2 30.4 C18 40.4 22.4 49 30 55" fill="none" stroke="#ffffff" stroke-width="1.2" opacity=".5" stroke-linecap="round"/>
      <path d="M47.6 30.4 C46.4 40.4 42 49 34.4 54.8" fill="none" stroke="#0a0303" stroke-width="1.5" opacity=".5" stroke-linecap="round"/>
      <path d="${starPts(32, 40.4, 10.4, 4.2, 8)}" fill="url(#${u}emblem)" stroke="#3d2709" stroke-width="1" stroke-linejoin="round"/>
      <circle cx="32" cy="40.4" r="3.6" fill="url(#${u}goldV)" stroke="#3d2709" stroke-width=".8"/>
      <circle cx="32" cy="40.4" r="2.2" fill="url(#${u}ruby)" stroke="#5c0d0d" stroke-width=".5"/>
      <circle cx="31.4" cy="39.6" r=".65" fill="#ffffff" opacity=".85"/>
      <path d="M18.6 27.4 C21.4 26.6 23.4 26.6 25.4 27" fill="none" stroke="#fffbe6" stroke-width="1.2" opacity=".75" stroke-linecap="round"/>
      <path d="M15.4 16.6 C22.4 11.4 41.6 11.4 48.6 16.6" fill="#6a151c" stroke="#3d2709" stroke-width="1" opacity=".9"/>
      <path d="M15.6 18 L48.4 18 L49.6 25.4 L14.4 25.4 Z" fill="url(#${u}goldV)" stroke="#1b130a" stroke-width="1.3" stroke-linejoin="round"/>
      <path d="M17 19.4 L47 19.4" stroke="#fffbe6" stroke-width="1" opacity=".8" stroke-linecap="round"/>
      <path d="M13.4 18 L9.4 8.4 L19.6 13.4 L22.6 4.6 L28.6 12.6 L32 3.4 L35.4 12.6 L41.4 4.6 L44.4 13.4 L54.6 8.4 L50.6 18 Z" fill="url(#${u}crown)" stroke="#2a1706" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M11.4 14.4 L9.8 9 L18.4 13.4" fill="none" stroke="#fffbe6" stroke-width="1.1" opacity=".75" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M23 12.6 L23.4 6.8 L28 12.8" fill="none" stroke="#fffbe6" stroke-width="1.1" opacity=".7" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M32 12 L32 4.8" fill="none" stroke="#fffbe6" stroke-width="1.2" opacity=".8" stroke-linecap="round"/>
      <path d="M41 12.8 L40.6 6.8 L36 12.8" fill="none" stroke="#fffbe6" stroke-width="1" opacity=".6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M50.6 13.4 L52.6 9 L50.2 14.6" fill="none" stroke="#2a1706" stroke-width="1" opacity=".5" stroke-linecap="round"/>
      <circle cx="9.2" cy="6.8" r="2" fill="url(#${u}pearl)" stroke="#3d2709" stroke-width=".6"/>
      <circle cx="22.6" cy="3.4" r="2.1" fill="url(#${u}pearl)" stroke="#3d2709" stroke-width=".6"/>
      <circle cx="32" cy="2.2" r="2.3" fill="url(#${u}pearl)" stroke="#3d2709" stroke-width=".6"/>
      <circle cx="41.4" cy="3.4" r="2.1" fill="url(#${u}pearl)" stroke="#3d2709" stroke-width=".6"/>
      <circle cx="54.8" cy="6.8" r="2" fill="url(#${u}pearl)" stroke="#3d2709" stroke-width=".6"/>
      <circle cx="32" cy="21.6" r="2.8" fill="url(#${u}goldH)" stroke="#2a1706" stroke-width=".8"/>
      <circle cx="32" cy="21.6" r="1.9" fill="url(#${u}ruby)"/>
      <circle cx="24.4" cy="21.6" r="2.2" fill="url(#${u}goldH)" stroke="#2a1706" stroke-width=".8"/>
      <circle cx="24.4" cy="21.6" r="1.4" fill="url(#${u}emerald)"/>
      <circle cx="39.6" cy="21.6" r="2.2" fill="url(#${u}goldH)" stroke="#2a1706" stroke-width=".8"/>
      <circle cx="39.6" cy="21.6" r="1.4" fill="url(#${u}emerald)"/>
      <circle cx="17.6" cy="21.6" r="2.2" fill="url(#${u}goldH)" stroke="#2a1706" stroke-width=".8"/>
      <circle cx="17.6" cy="21.6" r="1.4" fill="url(#${u}sapp)"/>
      <circle cx="46.4" cy="21.6" r="2.2" fill="url(#${u}goldH)" stroke="#2a1706" stroke-width=".8"/>
      <circle cx="46.4" cy="21.6" r="1.4" fill="url(#${u}sapp)"/>
      <circle cx="30.6" cy="20.4" r=".7" fill="#ffffff" opacity=".8"/>
      ${sparkle(43.4, 12.4, 2.8, '#fffbe6', 0.95)}
      ${glint(17.4, 12.4, 1.8, '#fff3c2', 0.8)}
    `;
    return { d: D, b: B };
  },

  /* ── 설정: 청동·황금 톱니 + 나침반 ── */
  menu_settings: function (u) {
    const gs = ground(u + 'gs', 32, 59, 24, 3.8);
    /* 8이빨 톱니 실루엣 (결정적 계산) */
    const cx = 32, cy = 32, rOut = 25.4, rBody = 20.2, teeth = 8;
    let gd = '';
    const pt = (a, r) => (cx + Math.cos(a * Math.PI / 180) * r).toFixed(2) + ' ' + (cy + Math.sin(a * Math.PI / 180) * r).toFixed(2);
    for (let i = 0; i < teeth; i++) {
      const a = i * (360 / teeth) - 90;
      const a1 = a - 8.4, a2 = a - 5.6, a3 = a + 5.6, a4 = a + 8.4;
      const b1 = a + 13.2, b2 = a + (360 / teeth) - 13.2;
      gd += (i === 0 ? 'M' + pt(a1, rBody) : 'A' + rBody + ' ' + rBody + ' 0 0 1 ' + pt(a1, rBody));
      gd += ' L' + pt(a2, rOut) + ' A' + rOut + ' ' + rOut + ' 0 0 1 ' + pt(a3, rOut) + ' L' + pt(a4, rBody);
    }
    gd += ' A' + rBody + ' ' + rBody + ' 0 0 1 ' + pt((teeth - 1) * (360 / teeth) - 90 - 8.4, rBody) + ' Z';
    const D = [
      gs.d,
      lg(u + 'gear', 0, 0, 1, 1, [[0, '#f6dfa4'], [0.28, '#d4a650'], [0.55, '#96662a'], [0.8, '#5a3a12'], [1, '#2e1c06']]),
      lg(u + 'gearHi', 0, 0, 1, 1, [[0, '#fffbe6', 0.7], [0.4, '#ffe0a0', 0.1], [1, '#ffe0a0', 0]]),
      lg(u + 'bezel', 0, 0, 1, 1, [[0, '#fff8d8'], [0.3, '#f4cf70'], [0.62, '#c0902f'], [0.85, '#7a5216'], [1, '#3d2709']]),
      rg(u + 'dial', 0.5, 0.5, 0.6, [[0, '#4a6aa8'], [0.4, '#263f76'], [0.75, '#121f44'], [1, '#070c1e']], 0.38, 0.32),
      lg(u + 'needleN', 0, 0, 1, 1, [[0, '#ffb3a2'], [0.4, '#e8443a'], [1, '#8a1014']]),
      lg(u + 'needleS', 0, 0, 1, 1, [[0, '#ffffff'], [0.4, '#f0d998'], [1, '#a07a3a']]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#ffd76a', 0.42], [0.55, '#ffb13b', 0.16], [1, '#ffb13b', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="32" rx="29" ry="29" fill="url(#${u}glow)"/>
      <path d="${gd}" fill="url(#${u}gear)" stroke="#1b1206" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="${gd}" fill="url(#${u}gearHi)"/>
      <circle cx="32" cy="32" r="17.6" fill="#2a1a0a" opacity=".85"/>
      <circle cx="32" cy="32" r="17.4" fill="none" stroke="#ffe0a0" stroke-width="1" opacity=".5"/>
      <path d="M15.4 24.4 C17.4 18.4 21.4 13.6 27 10.8" fill="none" stroke="#fffbe6" stroke-width="1.4" opacity=".7" stroke-linecap="round"/>
      <circle cx="32" cy="32" r="14.6" fill="url(#${u}bezel)" stroke="#1b130a" stroke-width="1.4"/>
      <circle cx="32" cy="32" r="12" fill="url(#${u}dial)" stroke="#0a0603" stroke-width="1.2"/>
      <g stroke="#ffd76a" stroke-width="1.1" stroke-linecap="round" opacity=".9">
        <path d="M32 21.4 V23.4"/><path d="M32 40.6 V42.6"/><path d="M21.4 32 H23.4"/><path d="M40.6 32 H42.6"/>
      </g>
      <g stroke="#c9a45c" stroke-width=".8" stroke-linecap="round" opacity=".75">
        <path d="M24.6 24.6 L26 26"/><path d="M39.4 24.6 L38 26"/><path d="M24.6 39.4 L26 38"/><path d="M39.4 39.4 L38 38"/>
        <path d="M27.4 23.4 L27.8 24.8"/><path d="M36.6 23.4 L36.2 24.8"/><path d="M27.4 40.6 L27.8 39.2"/><path d="M36.6 40.6 L36.2 39.2"/>
      </g>
      <path d="M32 23.4 L34.2 32 L32 32.8 L29.8 32 Z" fill="url(#${u}needleN)" stroke="#3d0608" stroke-width=".8" stroke-linejoin="round"/>
      <path d="M32 40.6 L34.2 32 L32 31.2 L29.8 32 Z" fill="url(#${u}needleS)" stroke="#3d2709" stroke-width=".8" stroke-linejoin="round"/>
      <path d="M23.4 32 L32 30 L32.8 32 L32 34 Z" fill="url(#${u}needleS)" stroke="#3d2709" stroke-width=".7" stroke-linejoin="round" opacity=".92"/>
      <path d="M40.6 32 L32 30 L31.2 32 L32 34 Z" fill="url(#${u}needleN)" stroke="#3d0608" stroke-width=".7" stroke-linejoin="round" opacity=".92"/>
      <circle cx="32" cy="32" r="2.4" fill="url(#${u}bezel)" stroke="#1b130a" stroke-width=".8"/>
      <circle cx="32" cy="32" r="1" fill="#fffbe6"/>
      <path d="M21.6 29.4 C22.6 25.8 25.4 23.2 28.8 22.2" fill="none" stroke="#ffffff" stroke-width="1.4" opacity=".55" stroke-linecap="round"/>
      <path d="M22.4 32 C22.4 26.8 26.6 22.4 32 22.4" fill="none" stroke="#ffffff" stroke-width="1" opacity=".35" stroke-linecap="round"/>
      <path d="M32 9 L34.4 12.4 L32 15.8 L29.6 12.4 Z" fill="url(#${u}bezel)" stroke="#1b130a" stroke-width=".9"/>
      <circle cx="32" cy="12.4" r="1.2" fill="#fffbe6"/>
      ${sparkle(46.4, 16.4, 2.6, '#fffbe6', 0.9)}
      ${glint(17.4, 46.4, 1.8, '#ffe9a8', 0.75)}
    `;
    return { d: D, b: B };
  }
};
/* ════════════════════════════════════════════════════════════════════════════
 * 5) 안전 폴백 아이콘 — 알 수 없는 ID 도 깨지지 않는 봉인 가죽 주머니
 * ══════════════════════════════════════════════════════════════════════════ */
const FALLBACK_DRAWERS = {
  unknown_item: function (u) {
    const gs = ground(u + 'gs', 32, 58.6, 21, 4);
    const D = [
      gs.d,
      lg(u + 'body', 0, 0, 1, 0.6, [[0, '#c99a6a'], [0.35, '#90643e'], [0.7, '#5c3c24'], [1, '#2e1d10']]),
      lg(u + 'ruff', 0, 0, 0.4, 1, [[0, '#e2b98a'], [0.45, '#a2744c'], [1, '#4e3018']]),
      lg(u + 'cord', 0, 0, 1, 0, [[0, '#fff8d8'], [0.4, '#e8bd58'], [0.8, '#9a6a24'], [1, '#4a300c']]),
      lg(u + 'rune', 0, 1, 0, 0, [[0, '#a8782c'], [0.5, '#e8bd58'], [1, '#fffbe6']]),
      rg(u + 'glow', 0.5, 0.5, 0.5, [[0, '#d9a46c', 0.26], [1, '#d9a46c', 0]])
    ].join('');
    const B = `
      ${gs.b}
      <ellipse cx="32" cy="34" rx="28" ry="27" fill="url(#${u}glow)"/>
      <path d="M20.6 22.4 C14.4 27.4 12.2 36.4 14.2 45.4 C15.8 52.4 21.8 57 32 57 C42.2 57 48.2 52.4 49.8 45.4 C51.8 36.4 49.6 27.4 43.4 22.4 Z" fill="url(#${u}body)" stroke="#1a100a" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M43.4 22.4 C49.6 27.4 51.8 36.4 49.8 45.4 C48.2 52.4 42.2 57 32 57 Z" fill="#0e0805" opacity=".3"/>
      <path d="M17.4 36.4 C15.8 41 16.2 47 19.4 52" fill="none" stroke="#ffe0bb" stroke-width="1.4" opacity=".5" stroke-linecap="round"/>
      <path d="M22.4 21.4 C21 16.6 25 12.6 32 12.6 C39 12.6 43 16.6 41.6 21.4 C39 24.4 25 24.4 22.4 21.4 Z" fill="url(#${u}ruff)" stroke="#1a100a" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M25.4 15.4 C27 14 29 13.4 31 13.4" fill="none" stroke="#ffe6c4" stroke-width="1.1" opacity=".6" stroke-linecap="round"/>
      <path d="M26.4 22 C26.8 18.6 28.6 16.6 32 16.6 C35.4 16.6 37.2 18.6 37.6 22" fill="none" stroke="#3a2212" stroke-width="1" opacity=".65"/>
      <path d="M20.4 20.8 C25 24.4 39 24.4 43.6 20.8 L44.8 25.6 C39.6 29 24.4 29 19.2 25.6 Z" fill="url(#${u}body)" stroke="#1a100a" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M20.4 22 C25 25 39 25 43.6 22" fill="none" stroke="url(#${u}cord)" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M20.4 24.4 C25 27.4 39 27.4 43.6 24.4" fill="none" stroke="url(#${u}cord)" stroke-width="1.4" stroke-linecap="round" opacity=".85"/>
      <path d="M20.6 22.4 C16.6 21 13.6 18 12.4 14.4 C15.4 15 18 16.8 20 19" fill="none" stroke="url(#${u}cord)" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M43.4 22.4 C47.4 21 50.4 18 51.6 14.4 C48.6 15 46 16.8 44 19" fill="none" stroke="url(#${u}cord)" stroke-width="2.6" stroke-linecap="round"/>
      <circle cx="32" cy="25.6" r="2.4" fill="url(#${u}cord)" stroke="#2a1706" stroke-width=".7"/>
      <circle cx="32" cy="40.4" r="9.4" fill="none" stroke="#2a1706" stroke-width="3" opacity=".55"/>
      <circle cx="32" cy="40.4" r="9.4" fill="none" stroke="url(#${u}rune)" stroke-width="1.6"/>
      <path d="M32 34.4 L36 40.4 L32 46.4 L28 40.4 Z" fill="none" stroke="url(#${u}rune)" stroke-width="1.8" stroke-linejoin="round"/>
      <circle cx="32" cy="40.4" r="1.8" fill="url(#${u}rune)"/>
      <path d="M25.4 48.4 C28.4 51.4 35.6 51.4 38.6 48.4" fill="none" stroke="#3a2212" stroke-width="1" opacity=".55" stroke-linecap="round"/>
      ${glint(42.4, 30.4, 1.6, '#ffe9c8', 0.55)}
    `;
    return { d: D, b: B };
  }
};
/* ════════════════════════════════════════════════════════════════════════════
 * 6) 기준표(카탈로그 · 희귀도 6단계 · CSS) + 공개 API
 * ══════════════════════════════════════════════════════════════════════════ */

function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    Object.keys(o).forEach(function (k) { deepFreeze(o[k]); });
  }
  return o;
}

/* ── 6단계 희귀도 기준표 (일반 · 고급 · 희귀 · 전설 · 유니크 · 유품) ── */
export const RARITY_ORDER = Object.freeze(['common', 'uncommon', 'rare', 'legendary', 'unique', 'heirloom']);

export const RARITY_STYLES = deepFreeze({
  common: {
    key: 'common', nameKo: '일반', nameEn: 'Common', rank: 0, tone: '회갈',
    border: '#8a7a66', borderHi: '#cbbba2', bg1: '#2a2620', bg2: '#14110d',
    glow: 'rgba(190,170,140,0.28)', bgGlow: 'rgba(220,200,170,0.10)',
    corner: '#c9b79c', text: '#d8cbb6', doubleCorner: false, sheen: false
  },
  uncommon: {
    key: 'uncommon', nameKo: '고급', nameEn: 'Uncommon', rank: 1, tone: '에메랄드',
    border: '#1f9a66', borderHi: '#7ff0bc', bg1: '#12301f', bg2: '#07160e',
    glow: 'rgba(46,190,130,0.55)', bgGlow: 'rgba(70,220,150,0.18)',
    corner: '#5fe0a4', text: '#a8f0cc', doubleCorner: false, sheen: false
  },
  rare: {
    key: 'rare', nameKo: '희귀', nameEn: 'Rare', rank: 2, tone: '사파이어',
    border: '#2f6fe0', borderHi: '#9cc8ff', bg1: '#12203e', bg2: '#070c1a',
    glow: 'rgba(70,130,255,0.60)', bgGlow: 'rgba(90,150,255,0.20)',
    corner: '#8cc2ff', text: '#a9cdff', doubleCorner: false, sheen: false
  },
  legendary: {
    key: 'legendary', nameKo: '전설', nameEn: 'Legendary', rank: 3, tone: '불꽃 주황·호박',
    border: '#ff8a2a', borderHi: '#ffd98a', bg1: '#341a08', bg2: '#140a04',
    glow: 'rgba(255,140,40,0.70)', bgGlow: 'rgba(255,150,60,0.24)',
    corner: '#ffb24d', text: '#ffc27a', doubleCorner: false, sheen: false
  },
  unique: {
    key: 'unique', nameKo: '유니크', nameEn: 'Unique', rank: 4, tone: '신비 보라',
    border: '#9a5cff', borderHi: '#e0c2ff', bg1: '#24133f', bg2: '#0d0719',
    glow: 'rgba(160,90,255,0.70)', bgGlow: 'rgba(180,120,255,0.24)',
    corner: '#c79cff', text: '#d9b6ff', doubleCorner: false, sheen: false
  },
  heirloom: {
    key: 'heirloom', nameKo: '유품', nameEn: 'Heirloom', rank: 5, tone: '앤틱골드 이중 코너',
    border: '#d9a441', borderHi: '#fff0bd', bg1: '#30210d', bg2: '#130c05',
    glow: 'rgba(242,196,90,0.65)', bgGlow: 'rgba(255,214,120,0.26)',
    corner: '#ffe6a8', text: '#ffe6a8', doubleCorner: true, sheen: true
  }
});

const RARITY_ALIASES = Object.freeze({
  '일반': 'common', '회갈': 'common', 'silver': 'common', 'gray': 'common',
  '고급': 'uncommon', '에메랄드': 'uncommon', 'emerald': 'uncommon', 'green': 'uncommon',
  '희귀': 'rare', '사파이어': 'rare', 'sapphire': 'rare', 'blue': 'rare',
  '전설': 'legendary', '불꽃': 'legendary', 'flame': 'legendary', 'orange': 'legendary', 'amber': 'legendary',
  '유니크': 'unique', '보라': 'unique', 'purple': 'unique', '신비': 'unique', 'mystic': 'unique',
  '유품': 'heirloom', '앤틱골드': 'heirloom', 'gold': 'heirloom', 'antique': 'heirloom'
});

export function resolveRarityKey(rarity) {
  if (typeof rarity !== 'string') return null;
  const t = rarity.trim();
  if (!t || t.length > 32) return null;
  const lower = t.toLowerCase();
  if (hasOwn(RARITY_STYLES, lower)) return lower;
  if (hasOwn(RARITY_ALIASES, t)) return RARITY_ALIASES[t];
  if (hasOwn(RARITY_ALIASES, lower)) return RARITY_ALIASES[lower];
  return null;
}

/* ── 아이템 아이콘 카탈로그 (34종) ── */
export const ICON_CATALOG = deepFreeze([
  /* 장비 슬롯 & 대표 아이템 */
  { id: 'helm', nameKo: '투구', category: 'slot', slot: 'helm', rarity: 'uncommon', desc: '금장 이마띠 · 면갑 슬릿이 있는 강철 중세 투구', aliases: ['helmet', 'head', '투구'] },
  { id: 'cape', nameKo: '망토', category: 'slot', slot: 'cape', rarity: 'rare', desc: '보랏빛 후드 망토 · 금 단추 여밈', aliases: ['cloak', 'hood', '망토'] },
  { id: 'armor', nameKo: '갑옷', category: 'slot', slot: 'armor', rarity: 'uncommon', desc: '금장 깃 · 가죽 허리띠가 있는 강철 흉갑', aliases: ['chest', 'cuirass', '갑옷'] },
  { id: 'gloves', nameKo: '장갑', category: 'slot', slot: 'gloves', rarity: 'common', desc: '가죽 소매 + 강철 건틀릿', aliases: ['gauntlets', '장갑'] },
  { id: 'boots', nameKo: '신발', category: 'slot', slot: 'boots', rarity: 'common', desc: '금장 발끝 각갑 장화', aliases: ['boot', 'greaves', '신발'] },
  { id: 'sword', nameKo: '검', category: 'slot', slot: 'weapon', classId: 'warrior', rarity: 'heirloom', desc: '금 호신세공 · 루비 박힌 장검 (전사 무기)', aliases: ['weapon', 'weapon_warrior', 'longsword', '검'] },
  { id: 'staff', nameKo: '지팡이', category: 'slot', slot: 'weapon', classId: 'mage', rarity: 'rare', desc: '금 갈래에 푸른 수정을 물린 마법 지팡이', aliases: ['weapon_mage', '지팡이'] },
  { id: 'daggers', nameKo: '쌍단검', category: 'slot', slot: 'weapon', classId: 'rogue', rarity: 'rare', desc: '보랏빛 강철과 금장 손잡이의 교차 쌍단검', aliases: ['weapon_rogue', 'dagger', 'twin_daggers', '쌍단검'] },
  { id: 'bow', nameKo: '활', category: 'slot', slot: 'weapon', classId: 'ranger', rarity: 'uncommon', desc: '금장 활고자 · 화살이 걸린 목궁', aliases: ['weapon_ranger', '활'] },
  { id: 'shield', nameKo: '방패', category: 'slot', slot: 'offhand', rarity: 'rare', desc: '금테 방패 · 별 문장과 루비', aliases: ['offhand', '방패'] },
  { id: 'belt', nameKo: '허리띠', category: 'slot', slot: 'belt', rarity: 'common', desc: '스티치 가죽 허리띠 + 앤틱골드 버클', aliases: ['허리띠'] },
  { id: 'amulet', nameKo: '목걸이', category: 'slot', slot: 'amulet', rarity: 'rare', desc: '금 사슬 목걸이 · 사파이어 메달리온', aliases: ['necklace', 'pendant', '목걸이'] },
  { id: 'ring1', nameKo: '반지1', category: 'slot', slot: 'ring1', rarity: 'unique', desc: '황금 반지 · 루비 드롭 세팅', aliases: ['ring', '반지', '반지1'] },
  { id: 'ring2', nameKo: '반지2', category: 'slot', slot: 'ring2', rarity: 'rare', desc: '은빛 반지 · 에메랄드 쿠션 컷', aliases: ['반지2'] },

  /* 아버지의 유품 4직업 (Lv1 원형 + Lv45 최종형) */
  { id: 'heirloom_rusty_sword', nameKo: '녹슨 아버지의 쇠검', category: 'heirloom', classId: 'warrior', tier: 1, rarity: 'heirloom', desc: '녹과 이가 나간 낡은 쇠검 (Lv 1 · 전사 유품)', aliases: ['heirloom_warrior', 'heirloom_sword', 'heirloom_weapon_warrior'] },
  { id: 'heirloom_oak_staff', nameKo: '금 간 참나무 지팡이', category: 'heirloom', classId: 'mage', tier: 1, rarity: 'heirloom', desc: '금 간 수정을 묶어 둔 옛 참나무 지팡이 (Lv 1 · 마법사 유품)', aliases: ['heirloom_mage', 'heirloom_staff', 'heirloom_weapon_mage'] },
  { id: 'heirloom_tooth_daggers', nameKo: '이빨 나간 쌍단검', category: 'heirloom', classId: 'rogue', tier: 1, rarity: 'heirloom', desc: '날이 이 빠진 천으로 감싼 쌍단검 (Lv 1 · 도적 유품)', aliases: ['heirloom_rogue', 'heirloom_daggers', 'heirloom_weapon_rogue'] },
  { id: 'heirloom_hunt_bow', nameKo: '느슨한 사냥 나무활', category: 'heirloom', classId: 'ranger', tier: 1, rarity: 'heirloom', desc: '시위가 느슨해진 묵은 주목 활 (Lv 1 · 궁수 유품)', aliases: ['heirloom_ranger', 'heirloom_bow', 'heirloom_weapon_ranger'] },
  { id: 'heirloom_dawn_sword', nameKo: '여명의 대성검', category: 'heirloom', classId: 'warrior', tier: 5, rarity: 'heirloom', desc: '불꽃 오라 · 룬이 깨어난 Lv 45 최종형 (전사 유품)', aliases: ['heirloom_warrior_lv45', 'heirloom_sword_lv45', 'dawn_sword'] },
  { id: 'heirloom_dawn_staff', nameKo: '여명의 대성지팡이', category: 'heirloom', classId: 'mage', tier: 5, rarity: 'heirloom', desc: '불꽃 오라 · 여명 수정 Lv 45 최종형 (마법사 유품)', aliases: ['heirloom_mage_lv45', 'heirloom_staff_lv45', 'dawn_staff'] },
  { id: 'heirloom_dawn_daggers', nameKo: '여명의 쌍성검', category: 'heirloom', classId: 'rogue', tier: 5, rarity: 'heirloom', desc: '불꽃 오라 · 두 자루 성검 Lv 45 최종형 (도적 유품)', aliases: ['heirloom_rogue_lv45', 'heirloom_daggers_lv45', 'dawn_daggers'] },
  { id: 'heirloom_dawn_bow', nameKo: '여명의 대성궁', category: 'heirloom', classId: 'ranger', tier: 5, rarity: 'heirloom', desc: '불꽃 오라 · 불화살 대성궁 Lv 45 최종형 (궁수 유품)', aliases: ['heirloom_ranger_lv45', 'heirloom_bow_lv45', 'dawn_bow'] },

  /* 물약 */
  { id: 'potion_hp', nameKo: '루비 HP 플라스크', category: 'potion', rarity: 'rare', desc: '루비빛 체력 회복 물약 · 밀랍 봉인 코르크', aliases: ['potion-hp', 'hp_potion', 'hp'] },
  { id: 'potion_mp', nameKo: '사파이어 MP 플라스크', category: 'potion', rarity: 'rare', desc: '사파이어빛 마력 회복 물약 · 별빛 코어', aliases: ['potion-mp', 'mp_potion', 'mp'] },

  /* 재료 */
  { id: 'rust_iron', nameKo: '녹슨 철조각', category: 'material', rarity: 'common', desc: '녹슬고 이가 나간 고철 조각 더미', aliases: ['rustIron', 'iron', '철조각'] },
  { id: 'leather', nameKo: '거친 가죽', category: 'material', rarity: 'common', desc: '털을 다듬어 말린 거친 가죽 조각', aliases: ['roughLeather', 'rough_leather', '가죽'] },
  { id: 'steel_ingot', nameKo: '강철 주괴', category: 'material', rarity: 'uncommon', desc: '광택 나는 강철 주괴 3개 적층', aliases: ['steelIngot'] },
  { id: 'blue_crystal', nameKo: '푸른 마석', category: 'material', rarity: 'rare', desc: '푸른 빛을 머금은 마력 결정 군집', aliases: ['blueCrystal'] },
  { id: 'starlight_ore', nameKo: '성광 광석', category: 'material', rarity: 'legendary', desc: '별빛 결정이 박힌 광석 덩이', aliases: ['starlightOre'] },
  { id: 'eternal_ember', nameKo: '꺼지지 않는 불씨', category: 'material', rarity: 'legendary', desc: '숯돌 위에서 타오르는 마지막 불씨', aliases: ['eternalEmber', 'ember'] },
  { id: 'key', nameKo: '열쇠', category: 'material', rarity: 'uncommon', desc: '앤틱골드 클로버 손잡이 열쇠', aliases: ['old_key', 'gold_key'] },
  { id: 'letter', nameKo: '편지', category: 'material', rarity: 'common', desc: '붉은 밀랍 봉인이 찍힌 양피지 두루마리 편지', aliases: ['scroll', 'parchment', '편지'] },
  { id: 'officer_token', nameKo: '적 간부 증표', category: 'material', rarity: 'rare', desc: '붉은 법랑 · 은빛 별 문장의 간부 메달', aliases: ['officerToken', 'token'] },
  { id: 'relic_shard', nameKo: '성유물 파편', category: 'material', rarity: 'unique', desc: '여명빛이 밴 성유물 조각', aliases: ['relicShard'] }
]);

/* ── 상단 메뉴 아이콘 카탈로그 (5종) ── */
export const MENU_ICON_CATALOG = deepFreeze([
  { id: 'menu_bag', nameKo: '가방', menuLabel: '가방', slot: 'bag', desc: '가죽 배낭 + 황금 버클·잠금장치', aliases: ['bag', 'inventory', '가방'] },
  { id: 'menu_skills', nameKo: '스킬', menuLabel: '스킬', slot: 'skills', desc: '황금 룬 문양 마법서 (은은한 광택)', aliases: ['skills', 'skill', 'spellbook', '스킬'] },
  { id: 'menu_quests', nameKo: '퀘스트', menuLabel: '퀘스트', slot: 'quests', desc: '붉은 밀랍 봉인이 찍힌 양피지 두루마리', aliases: ['quests', 'quest', '퀘스트'] },
  { id: 'menu_rank', nameKo: '직위', menuLabel: '직위', slot: 'rank', desc: '앤틱골드 왕관 & 방패 문장 (직위/칭호)', aliases: ['rank', 'title', 'titles', '직위', '칭호'] },
  { id: 'menu_settings', nameKo: '설정', menuLabel: '설정', slot: 'settings', desc: '청동·황금 톱니 + 나침반 (설정/공지)', aliases: ['settings', 'setting', 'notice', 'compass', '설정', '공지'] }
]);

const ALL_DRAWERS = Object.assign({}, SLOT_DRAWERS, HEIRLOOM_DRAWERS, ITEM_DRAWERS, MENU_DRAWERS, FALLBACK_DRAWERS);
const ICON_INDEX = Object.create(null);
const ICON_ALIASES = Object.create(null);
ICON_CATALOG.forEach(function (e) {
  ICON_INDEX[e.id] = e;
  (e.aliases || []).forEach(function (a) { if (!hasOwn(ICON_ALIASES, a)) ICON_ALIASES[a] = e.id; });
});
const MENU_INDEX = Object.create(null);
const MENU_ALIASES = Object.create(null);
MENU_ICON_CATALOG.forEach(function (e) {
  MENU_INDEX[e.id] = e;
  (e.aliases || []).forEach(function (a) { if (!hasOwn(MENU_ALIASES, a)) MENU_ALIASES[a] = e.id; });
});

/* 유품 Lv1 → Lv45 최종형 매핑 */
const DAWN_OF = Object.freeze({
  heirloom_rusty_sword: 'heirloom_dawn_sword',
  heirloom_oak_staff: 'heirloom_dawn_staff',
  heirloom_tooth_daggers: 'heirloom_dawn_daggers',
  heirloom_hunt_bow: 'heirloom_dawn_bow'
});

export function listIconIds() {
  return ICON_CATALOG.map(function (e) { return e.id; });
}
export function listMenuIconIds() {
  return MENU_ICON_CATALOG.map(function (e) { return e.id; });
}
export function getIconMeta(id) {
  const k = resolveIconId(id);
  if (!k) return null;
  const m = ICON_INDEX[k];
  return { id: m.id, nameKo: m.nameKo, category: m.category, rarity: m.rarity, slot: m.slot || null, classId: m.classId || null, tier: m.tier || null, desc: m.desc };
}

function cleanId(id) {
  if (typeof id !== 'string') return '';
  const t = id.trim();
  if (!t || t.length > 64) return '';
  return t;
}
export function resolveIconId(id) {
  const t = cleanId(id);
  if (!t) return null;
  if (hasOwn(ICON_INDEX, t)) return t;
  const lower = t.toLowerCase();
  if (hasOwn(ICON_INDEX, lower)) return lower;
  if (hasOwn(ICON_ALIASES, t)) return ICON_ALIASES[t];
  if (hasOwn(ICON_ALIASES, lower)) return ICON_ALIASES[lower];
  return null;
}
export function resolveMenuIconId(id) {
  const t = cleanId(id);
  if (!t) return null;
  if (hasOwn(MENU_INDEX, t)) return t;
  const lower = t.toLowerCase();
  if (hasOwn(MENU_INDEX, lower)) return lower;
  if (hasOwn(MENU_ALIASES, t)) return MENU_ALIASES[t];
  if (hasOwn(MENU_ALIASES, lower)) return MENU_ALIASES[lower];
  return null;
}

/* ── 문자열 이스케이프 · 옵션 정규화 ── */
function escAttr(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function escText(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function sanitizeClass(s) {
  if (typeof s !== 'string') return '';
  const t = s.replace(/[^A-Za-z0-9 _-]/g, '').trim().slice(0, 64);
  return t;
}
function normalizeSize(v) {
  const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
  if (!isFinite(n) || n <= 0) return ICON_BASE_SIZE;
  return Math.max(8, Math.min(1024, Math.round(n)));
}
let uidSeq = 0;
function makeUid(idPrefix, key) {
  let p = '';
  if (typeof idPrefix === 'string' && /^[A-Za-z0-9_-]{1,24}$/.test(idPrefix)) p = idPrefix + '_' + key + '_';
  else p = 'hd' + (++uidSeq) + '_';
  return p;
}
function normalizeOpts(opts) {
  return (opts && typeof opts === 'object' && !Array.isArray(opts)) ? opts : {};
}

/* ── 핵심 렌더러 ── */
function buildSvg(drawKey, key, meta, fallbackFlag, o, forcedType) {
  const draw = hasOwn(ALL_DRAWERS, drawKey) ? ALL_DRAWERS[drawKey] : FALLBACK_DRAWERS.unknown_item;
  const uid = makeUid(o.idPrefix, drawKey);
  const out = draw(uid);
  const size = normalizeSize(o.size);
  const extraCls = sanitizeClass(o.className);
  const cls = 'hd-svg' + (extraCls ? ' ' + extraCls : '');
  const labelRaw = typeof o.label === 'string' ? o.label.trim() : '';
  const aria = labelRaw ? ' role="img" aria-label="' + escAttr(labelRaw.slice(0, 80)) + '"' : ' aria-hidden="true" focusable="false"';
  const name = meta && meta.nameKo ? meta.nameKo : '알 수 없는 아이템';
  const title = o.title === false ? '' : '<title>' + escText(name) + '</title>';
  const fb = fallbackFlag ? ' data-fallback="1"' : '';
  const type = forcedType || 'item';
  return '<svg xmlns="http://www.w3.org/2000/svg" class="' + cls + '" viewBox="' + ICON_VIEWBOX + '" width="' + size + '" height="' + size +
    '" data-hd-type="' + type + '" data-icon="' + escAttr(drawKey) + '" data-hd-icon="' + escAttr(key) + '"' + fb + aria + '>' +
    title + '<defs>' + out.d + '</defs>' + out.b + '</svg>';
}

function wrapFrame(svg, key, meta, rarityKey, o) {
  const size = normalizeSize(o.size);
  const extraCls = sanitizeClass(o.className);
  const r = RARITY_STYLES[rarityKey] || RARITY_STYLES.common;
  const labelRaw = typeof o.label === 'string' && o.label.trim() ? o.label.trim().slice(0, 80) : '';
  const aria = labelRaw ? ' role="img" aria-label="' + escAttr(labelRaw) + '"' : '';
  return '<span class="hd-ico r-' + r.key + (extraCls ? ' ' + extraCls : '') + '" style="--hd-size:' + size + 'px" data-hd-frame="' + escAttr(key) +
    '" data-hd-rarity="' + r.key + '"' + aria + '>' +
    svg +
    '<span class="hd-gloss" aria-hidden="true"></span>' +
    '<i class="hd-corner tl" aria-hidden="true"></i><i class="hd-corner tr" aria-hidden="true"></i>' +
    '<i class="hd-corner bl" aria-hidden="true"></i><i class="hd-corner br" aria-hidden="true"></i>' +
    '</span>';
}

/* ── 공개 API: 아이템 아이콘 ── */
export function getItemIconSvg(id, opts) {
  const o = normalizeOpts(opts);
  let key = resolveIconId(id);
  let fallback = false;
  if (!key) { key = FALLBACK_ICON_ID; fallback = true; }
  const meta = ICON_INDEX[key] || null;
  let drawKey = key;
  let useMeta = meta;
  /* 유품 Lv45 변형: opts.tier >= 5 · opts.lv45 === true · opts.variant === 'lv45' */
  if (meta && meta.category === 'heirloom' && hasOwn(DAWN_OF, key)) {
    const tierRaw = o.tier !== undefined ? Number(o.tier) : NaN;
    const wantDawn = (isFinite(tierRaw) && tierRaw >= 5) || o.lv45 === true || o.variant === 'lv45' || o.variant === 'dawn';
    if (wantDawn) {
      drawKey = DAWN_OF[key];
      useMeta = ICON_INDEX[drawKey] || meta;
    }
  }
  let rarityKey = resolveRarityKey(o.rarity) || (useMeta && resolveRarityKey(useMeta.rarity)) || 'common';
  if (meta && meta.category === 'heirloom') rarityKey = 'heirloom';
  const svg = buildSvg(drawKey, key, useMeta, fallback, o, 'item');
  if (o.frame === true) return wrapFrame(svg, drawKey, useMeta, rarityKey, o);
  return svg;
}

/* ── 공개 API: 상단 메뉴 아이콘 ── */
export function getMenuIconSvg(id, opts) {
  const o = normalizeOpts(opts);
  let key = resolveMenuIconId(id);
  let fallback = false;
  if (!key) { key = 'menu_bag'; fallback = true; }
  const meta = MENU_INDEX[key] || null;
  const svg = buildSvg(key, key, meta, fallback, o, 'menu');
  if (o.frame === true) return wrapFrame(svg, key, meta, resolveRarityKey(o.rarity) || 'heirloom', o);
  return svg;
}

/* ── 공개 API: 빈 장비 슬롯 실루엣 (11슬롯) ── */
export const SLOT_IDS = Object.freeze(['helm', 'cape', 'armor', 'gloves', 'boots', 'weapon', 'offhand', 'belt', 'amulet', 'ring1', 'ring2']);
const SLOT_SILHOUETTES = Object.freeze({
  helm: '<path d="M12 31C12 17.6 21 8.4 32 8.4S52 17.6 52 31v12.4c0 6.4-4.8 11.8-11.6 13.8L32 60l-8.4-2.8C16.8 55.2 12 49.8 12 43.4V31z"/><path d="M13.4 30.4C20 27.2 25.6 26.2 32 26.2s12 1 18.6 4.2"/><path d="M16.6 38.6c4.2-1.7 8.4-2.2 12.6-1.4v3.4c-4.2-.6-8.4 0-12.6 1.6zM47.4 38.6c-4.2-1.7-8.4-2.2-12.6-1.4v3.4c4.2-.6 8.4 0 12.6 1.6z"/><path d="M29.6 34.4h4.8l-.4 12-2.4 2-2.4-2z"/>',
  cape: '<path d="M32 6.5c-8 0-13.6 4.9-16.8 13.1l-7.8 9.2c2.2 2.2 4.4 3.2 6.8 3.2-3.2 8-4.6 16.4-3.6 25.6l5-2.2L19 59l4.6-3.2L28 59l4-3 4 3 4.4-3.2L45 59l3.4-3.6 5 2.2c1-9.2-.4-17.6-3.6-25.6 2.4 0 4.6-1 6.8-3.2l-7.8-9.2C45.6 11.4 40 6.5 32 6.5z"/><path d="M32 9.4c-7.2 0-11.8 4.8-11.8 13 0 6 4.4 10.6 11.8 10.6s11.8-4.6 11.8-10.6c0-8.2-4.6-13-11.8-13z"/>',
  armor: '<path d="M13.6 14.6L24.4 10c1.8 3 4.6 5 7.6 5s5.8-2 7.6-5l10.8 4.6 4.2 9.8-6.2 2.2-1.4 25c-4.6 4-10.4 5.8-15 5.8s-10.4-1.8-15-5.8l-1.4-25-6.2-2.2z"/><path d="M24.4 10c1.8 3 4.6 5 7.6 5s5.8-2 7.6-5"/><path d="M32 17v39"/><path d="M17.6 45.4c5.4 2.8 10.4 4 14.4 4s9-1.2 14.4-4"/>',
  gloves: '<path d="M20.6 6.4h22c2 0 3.4 1.2 3.8 3.2l2.2 10.4H17.6l1.8-10.4c.4-2 1.2-3.2 1.2-3.2z"/><path d="M20 20l-2.6 22c-.6 4.2 1.4 7.2 5.4 9h18c4-1.8 6-4.8 5.4-9L43.6 20"/><path d="M20 41.4c6 3.4 18 3.4 24 0"/><path d="M19.6 44v13a3 3 0 0 0 6 0V44M25.6 44v14.6a3 3 0 0 0 6 0V44M31.6 44v13.6a3 3 0 0 0 6 0V44M37.6 44v10.6a2.8 2.8 0 0 0 5.6 0V44"/>',
  boots: '<path d="M22.4 7h20l1.4 6H21L22.4 7z"/><path d="M22.4 13h20c.8 8.6.8 17.6-.2 25.2-.6 3.8-.6 6.8 2 8.8L56 51.4c3.6 1.2 4 6 .6 7.2H23.4c-3-2.6-4.2-7.6-4-13.2.4-11.4 1.6-23.4 3-32.4z"/><path d="M19.4 46.4c5.6 2.2 15.6 3.2 23.6 3.2"/>',
  weapon: '<path d="M32 2.4l4.6 6.2v29H27.4V8.6z"/><path d="M16.4 38.2c2.6-1.2 5.6-.6 8.2.2h14.8c2.6-.8 5.6-1.4 8.2-.2v1.8l-2 4.2-5.2-.8H23.6l-5.2.8-2-4.2z"/><path d="M32 43.4v10.4"/><circle cx="32" cy="55.4" r="3.8"/>',
  offhand: '<path d="M32 4.4l22.6 5.2c0 20.8-5.4 37-22.6 50C14.8 46.6 9.4 30.4 9.4 9.6z"/><path d="M32 8.6v47M32 30.6l-7-6.8M32 30.6l7-6.8M32 30.6v-13"/>',
  belt: '<path d="M5.4 20.4C17 12.4 43 12.4 58.6 19.6v11.4C43 24.4 17 24.4 5.4 31.2z"/><path d="M41.6 30.4l10 1c.6 9-.8 18.6-5.2 26.6l-8.4-1.2c4.8-7.8 5.4-16.8 3.6-26.4z"/><rect x="22.4" y="10.6" width="19.2" height="22.8" rx="3.6"/><rect x="26" y="14.4" width="12" height="15.2" rx="1.8"/>',
  amulet: '<path d="M9.6 6.6C13.4 21 22.4 29.4 32 33.4c9.6-4 18.6-12.4 22.4-26.8"/><circle cx="32" cy="41.4" r="14.6"/><circle cx="32" cy="41.4" r="10.8"/><path d="M32 33.8l2.4 6.2 6.6 2.4-6.6 2.4-2.4 6.2-2.4-6.2-6.6-2.4 6.6-2.4z"/>',
  ring1: '<path fill-rule="evenodd" d="M32 25.4a17.4 14 0 1 0 0 28 17.4 14 0 1 0 0-28zm0 7a11.4 8.2 0 1 1 0 16.4 11.4 8.2 0 1 1 0-16.4z"/><path d="M32 10.6L40.6 20.6 32 31 23.4 20.6z"/>',
  ring2: '<g transform="rotate(-10 32 36)"><path fill-rule="evenodd" d="M32 26.4a16.6 13.6 0 1 0 0 27.2 16.6 13.6 0 1 0 0-27.2zm0 7.2a10.8 7.8 0 1 1 0 15.6 10.8 7.8 0 1 1 0-15.6z"/><rect x="25.4" y="12.4" width="13.2" height="13.2" rx="2.2" transform="rotate(45 32 19)"/></g>'
});
const SLOT_ALIASES = Object.freeze({
  helmet: 'helm', head: 'helm', cloak: 'cape', hood: 'cape', chest: 'armor', cuirass: 'armor', gauntlets: 'gloves',
  boot: 'boots', greaves: 'boots', sword: 'weapon', staff: 'weapon', daggers: 'weapon', bow: 'weapon', weapon_warrior: 'weapon',
  shield: 'offhand', ring: 'ring1', necklace: 'amulet', belt_slot: 'belt'
});

export function resolveSlotId(slotId) {
  const t = cleanId(slotId);
  if (!t) return null;
  if (SLOT_IDS.indexOf(t) !== -1) return t;
  const lower = t.toLowerCase();
  if (SLOT_IDS.indexOf(lower) !== -1) return lower;
  if (hasOwn(SLOT_ALIASES, lower)) return SLOT_ALIASES[lower];
  return null;
}

export function getSlotSilhouetteSvg(slotId, opts) {
  const o = normalizeOpts(opts);
  let slot = resolveSlotId(slotId);
  let fallback = false;
  if (!slot) { slot = 'weapon'; fallback = true; }
  const size = normalizeSize(o.size);
  const extraCls = sanitizeClass(o.className);
  const cls = 'hd-slot-sil' + (extraCls ? ' ' + extraCls : '');
  const labelRaw = typeof o.label === 'string' ? o.label.trim() : '';
  const aria = labelRaw ? ' role="img" aria-label="' + escAttr(labelRaw.slice(0, 80)) + '"' : ' aria-hidden="true" focusable="false"';
  return '<svg xmlns="http://www.w3.org/2000/svg" class="' + cls + '" viewBox="' + ICON_VIEWBOX + '" width="' + size + '" height="' + size +
    '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" data-hd-type="slot-silhouette" data-slot="' + slot + '"' +
    (fallback ? ' data-fallback="1"' : '') + aria + '>' + SLOT_SILHOUETTES[slot] + '</svg>';
}

/* ── 카탈로그 무결성 검증 ── */
const EXTERNAL_URL_RE = /(https?:)?\/\/[^\s"'<>]+/i;
export function validateIconCatalog() {
  const errors = [];
  let checked = 0;
  const seenIds = Object.create(null);
  const seenAliases = Object.create(null);
  const categories = ['slot', 'heirloom', 'potion', 'material'];
  for (let i = 0; i < ICON_CATALOG.length; i++) {
    const e = ICON_CATALOG[i];
    checked += 1;
    if (!e || typeof e.id !== 'string' || !/^[a-z][a-z0-9_]{1,40}$/.test(e.id)) { errors.push('bad id #' + i); continue; }
    if (seenIds[e.id]) errors.push('duplicate id ' + e.id);
    seenIds[e.id] = true;
    if (!e.nameKo) errors.push('missing nameKo ' + e.id);
    if (categories.indexOf(e.category) === -1) errors.push('bad category ' + e.id);
    if (!resolveRarityKey(e.rarity) || resolveRarityKey(e.rarity) !== e.rarity) errors.push('bad rarity ' + e.id);
    if (!hasOwn(ALL_DRAWERS, e.id)) errors.push('missing drawer ' + e.id);
    const aliases = e.aliases || [];
    for (let j = 0; j < aliases.length; j++) {
      const a = aliases[j];
      if (seenAliases[a] || seenIds[a]) errors.push('alias collision ' + e.id + ':' + a);
      seenAliases[a] = e.id;
    }
    const svg = getItemIconSvg(e.id, { idPrefix: 'val' });
    if (svg.indexOf('<svg ') !== 0 || svg.slice(-6) !== '</svg>') errors.push('svg shape ' + e.id);
    if (svg.indexOf('data-fallback="1"') !== -1) errors.push('unexpected fallback ' + e.id);
    const noXmlns = svg.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '');
    if (EXTERNAL_URL_RE.test(noXmlns)) errors.push('external url in ' + e.id);
    if (svg.indexOf('<image') !== -1 || /(href|src)\s*=/.test(svg) || /on[a-z]+\s*=/.test(svg)) errors.push('unsafe svg ' + e.id);
    if (svg.indexOf('url("') !== -1 && svg.indexOf('url("#') === -1) errors.push('bad url() ' + e.id);
  }
  for (let i = 0; i < MENU_ICON_CATALOG.length; i++) {
    const m = MENU_ICON_CATALOG[i];
    checked += 1;
    if (!m || !/^menu_[a-z]+$/.test(m.id)) { errors.push('bad menu id #' + i); continue; }
    if (!hasOwn(ALL_DRAWERS, m.id)) errors.push('missing menu drawer ' + m.id);
    const svg = getMenuIconSvg(m.id, { idPrefix: 'val' });
    if (svg.indexOf('<svg ') !== 0 || svg.slice(-6) !== '</svg>') errors.push('menu svg shape ' + m.id);
    const noXmlns = svg.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '');
    if (EXTERNAL_URL_RE.test(noXmlns)) errors.push('menu external url ' + m.id);
    const aliases = m.aliases || [];
    for (let j = 0; j < aliases.length; j++) {
      if (seenAliases[aliases[j]]) errors.push('menu alias collision ' + m.id + ':' + aliases[j]);
      seenAliases[aliases[j]] = m.id;
    }
  }
  for (let i = 0; i < SLOT_IDS.length; i++) {
    const s = getSlotSilhouetteSvg(SLOT_IDS[i]);
    if (s.indexOf('<svg ') !== 0 || s.slice(-6) !== '</svg>' || s.indexOf('currentColor') === -1) errors.push('slot silhouette ' + SLOT_IDS[i]);
  }
  return { ok: errors.length === 0, errors: errors, checked: checked };
}

/* ── 6단계 희귀도 프레임 + 상단 메뉴 바 CSS (인라인 주입용 · 외부 URL 0) ── */
export const INJECT_RARITY_CSS = [
  '/* act1_item_icons_hd.js — A안 6단계 희귀도 앤틱골드 프레임 · 상단 메뉴 바 (v1.0.0) */',
  '.hd-ico{position:relative;display:inline-grid;place-items:center;box-sizing:border-box;width:var(--hd-size,56px);height:var(--hd-size,56px);padding:calc(var(--hd-size,56px) * 0.1);border-radius:calc(var(--hd-size,56px) * 0.185);border:1.5px solid var(--hd-b,#8a7a66);background:radial-gradient(92% 82% at 50% 26%,var(--hd-bg-glow,rgba(255,255,255,0.07)) 0%,rgba(0,0,0,0) 64%),linear-gradient(160deg,var(--hd-bg1,#2a2620) 0%,var(--hd-bg2,#14110d) 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,0.12),inset 0 -9px 16px rgba(0,0,0,0.58),inset 0 0 0 1px rgba(0,0,0,0.5),0 0 0 1px rgba(0,0,0,0.68),0 5px 13px rgba(0,0,0,0.52),0 0 calc(var(--hd-size,56px) * 0.3) calc(var(--hd-size,56px) * -0.1) var(--hd-glow,transparent);isolation:isolate;vertical-align:middle;line-height:0}',
  '.hd-ico .hd-svg{position:relative;z-index:2;display:block;width:100%;height:100%;filter:drop-shadow(0 2px 2px rgba(0,0,0,0.6))}',
  '.hd-ico .hd-gloss{position:absolute;inset:1px;z-index:3;border-radius:inherit;pointer-events:none;background:linear-gradient(155deg,rgba(255,255,255,0.17) 0%,rgba(255,255,255,0.04) 22%,rgba(0,0,0,0) 42%),radial-gradient(120% 90% at 50% 116%,rgba(0,0,0,0.55) 0%,rgba(0,0,0,0) 56%)}',
  '.hd-ico .hd-corner{position:absolute;z-index:4;width:20%;height:20%;opacity:0;pointer-events:none;border:0 solid var(--hd-corner,#c9b79c)}',
  '.hd-ico .hd-corner.tl{left:2px;top:2px;border-left-width:2px;border-top-width:2px;border-top-left-radius:calc(var(--hd-size,56px) * 0.12)}',
  '.hd-ico .hd-corner.tr{right:2px;top:2px;border-right-width:2px;border-top-width:2px;border-top-right-radius:calc(var(--hd-size,56px) * 0.12)}',
  '.hd-ico .hd-corner.bl{left:2px;bottom:2px;border-left-width:2px;border-bottom-width:2px;border-bottom-left-radius:calc(var(--hd-size,56px) * 0.12)}',
  '.hd-ico .hd-corner.br{right:2px;bottom:2px;border-right-width:2px;border-bottom-width:2px;border-bottom-right-radius:calc(var(--hd-size,56px) * 0.12)}',
  '.hd-ico.r-legendary .hd-corner,.hd-ico.r-unique .hd-corner,.hd-ico.r-heirloom .hd-corner{opacity:0.92}',
  '.hd-ico.r-heirloom{border-width:2px;box-shadow:inset 0 1px 0 rgba(255,246,214,0.28),inset 0 -9px 16px rgba(0,0,0,0.58),inset 0 0 0 1px rgba(0,0,0,0.55),0 0 0 1px rgba(0,0,0,0.72),0 6px 15px rgba(0,0,0,0.55),0 0 calc(var(--hd-size,56px) * 0.42) calc(var(--hd-size,56px) * -0.12) var(--hd-glow,rgba(242,196,90,0.65))}',
  '.hd-ico.r-heirloom::before{content:"";position:absolute;inset:calc(var(--hd-size,56px) * 0.05);z-index:1;border-radius:calc(var(--hd-size,56px) * 0.13);border:1px solid rgba(255,224,150,0.42);box-shadow:inset 0 0 0 1px rgba(0,0,0,0.45),0 0 8px rgba(242,196,90,0.2);pointer-events:none}',
  '.hd-ico.r-heirloom .hd-corner{width:23%;height:23%;border-width:2px;filter:drop-shadow(0 0 3px rgba(255,214,120,0.8))}',
  '.hd-ico.r-heirloom .hd-corner.tl{border-top-left-width:2.2px}',
  '.hd-ico.r-heirloom::after{content:"";position:absolute;inset:0;z-index:3;border-radius:inherit;pointer-events:none;background:linear-gradient(115deg,rgba(0,0,0,0) 36%,rgba(255,236,170,0.10) 47%,rgba(255,246,214,0.24) 50%,rgba(255,236,170,0.10) 53%,rgba(0,0,0,0) 64%);background-size:280% 100%;background-position:120% 0;mix-blend-mode:screen;animation:hd-sheen 4.8s ease-in-out infinite}',
  '.hd-ico.r-legendary{animation:hd-ember 2.6s ease-in-out infinite}',
  '@keyframes hd-sheen{0%,55%{background-position:120% 0}85%,100%{background-position:-60% 0}}',
  '@keyframes hd-ember{0%,100%{box-shadow:inset 0 1px 0 rgba(255,255,255,0.12),inset 0 -9px 16px rgba(0,0,0,0.58),inset 0 0 0 1px rgba(0,0,0,0.5),0 0 0 1px rgba(0,0,0,0.68),0 5px 13px rgba(0,0,0,0.52),0 0 calc(var(--hd-size,56px) * 0.3) calc(var(--hd-size,56px) * -0.1) var(--hd-glow,transparent)}50%{box-shadow:inset 0 1px 0 rgba(255,255,255,0.16),inset 0 -9px 16px rgba(0,0,0,0.58),inset 0 0 0 1px rgba(0,0,0,0.5),0 0 0 1px rgba(0,0,0,0.68),0 5px 13px rgba(0,0,0,0.52),0 0 calc(var(--hd-size,56px) * 0.44) calc(var(--hd-size,56px) * -0.08) var(--hd-glow,transparent)}}',
  '.hd-ico.r-common{--hd-b:#8a7a66;--hd-b-hi:#cbbba2;--hd-bg1:#2a2620;--hd-bg2:#14110d;--hd-glow:rgba(190,170,140,0.28);--hd-bg-glow:rgba(220,200,170,0.10);--hd-corner:#c9b79c;--hd-text:#d8cbb6}',
  '.hd-ico.r-uncommon{--hd-b:#1f9a66;--hd-b-hi:#7ff0bc;--hd-bg1:#12301f;--hd-bg2:#07160e;--hd-glow:rgba(46,190,130,0.55);--hd-bg-glow:rgba(70,220,150,0.18);--hd-corner:#5fe0a4;--hd-text:#a8f0cc}',
  '.hd-ico.r-rare{--hd-b:#2f6fe0;--hd-b-hi:#9cc8ff;--hd-bg1:#12203e;--hd-bg2:#070c1a;--hd-glow:rgba(70,130,255,0.60);--hd-bg-glow:rgba(90,150,255,0.20);--hd-corner:#8cc2ff;--hd-text:#a9cdff}',
  '.hd-ico.r-legendary{--hd-b:#ff8a2a;--hd-b-hi:#ffd98a;--hd-bg1:#341a08;--hd-bg2:#140a04;--hd-glow:rgba(255,140,40,0.70);--hd-bg-glow:rgba(255,150,60,0.24);--hd-corner:#ffb24d;--hd-text:#ffc27a}',
  '.hd-ico.r-unique{--hd-b:#9a5cff;--hd-b-hi:#e0c2ff;--hd-bg1:#24133f;--hd-bg2:#0d0719;--hd-glow:rgba(160,90,255,0.70);--hd-bg-glow:rgba(180,120,255,0.24);--hd-corner:#c79cff;--hd-text:#d9b6ff}',
  '.hd-ico.r-heirloom{--hd-b:#d9a441;--hd-b-hi:#fff0bd;--hd-bg1:#30210d;--hd-bg2:#130c05;--hd-glow:rgba(242,196,90,0.65);--hd-bg-glow:rgba(255,214,120,0.26);--hd-corner:#ffe6a8;--hd-text:#ffe6a8}',
  '.hd-slot-sil{display:block;width:var(--hd-size,32px);height:var(--hd-size,32px);color:#b89a62;opacity:0.62}',
  '/* 상단 메뉴 바 — 앤틱골드 베젤 5버튼 */',
  '.hd-menubar{position:relative;display:inline-flex;align-items:stretch;gap:2px;padding:5px 6px 5px 6px;border-radius:14px;background:linear-gradient(180deg,#2e2113 0%,#1c1309 52%,#0d0804 100%);border:1.5px solid #c99a44;box-shadow:inset 0 1px 0 rgba(255,240,190,0.4),inset 0 0 0 1px rgba(0,0,0,0.62),inset 0 -12px 20px rgba(0,0,0,0.55),0 0 0 1px rgba(0,0,0,0.72),0 10px 26px rgba(0,0,0,0.6),0 0 26px -8px rgba(242,196,90,0.55)}',
  '.hd-menubar::before{content:"";position:absolute;inset:3px;border-radius:10px;border:1px solid rgba(255,224,150,0.32);pointer-events:none}',
  '.hd-menubar::after{content:"";position:absolute;left:14px;right:14px;top:3px;height:1px;background:linear-gradient(90deg,rgba(0,0,0,0),rgba(255,240,190,0.55),rgba(0,0,0,0));pointer-events:none}',
  '.hd-menubtn{position:relative;z-index:1;display:inline-flex;align-items:center;gap:8px;padding:6px 16px 6px 9px;border:0;border-radius:9px;background:linear-gradient(180deg,rgba(66,47,25,0.88) 0%,rgba(34,23,13,0.92) 50%,rgba(16,11,6,0.95) 100%);color:#e9d6ae;font:700 14px/1 "Noto Serif KR","Noto Serif CJK KR","Nanum Myeongjo","Apple SD Gothic Neo",serif;letter-spacing:0.07em;cursor:pointer;box-shadow:inset 0 1px 0 rgba(255,230,170,0.14),inset 0 -1px 0 rgba(0,0,0,0.65),0 1px 0 rgba(0,0,0,0.55);transition:background 0.16s ease,color 0.16s ease,box-shadow 0.16s ease,transform 0.08s ease}',
  '.hd-menubtn .hd-menubtn__ico{display:inline-grid;place-items:center;width:36px;height:36px;flex:none;border-radius:8px;background:radial-gradient(85% 75% at 50% 28%,rgba(112,80,42,0.92),rgba(36,25,14,0.95) 68%,rgba(14,10,6,0.96) 100%);box-shadow:inset 0 0 0 1px rgba(0,0,0,0.55),inset 0 1px 0 rgba(255,230,170,0.22),0 2px 5px rgba(0,0,0,0.5)}',
  '.hd-menubtn .hd-menubtn__ico .hd-svg{width:32px;height:32px;filter:brightness(1.16) saturate(1.06) drop-shadow(0 2px 2px rgba(0,0,0,0.6))}',
  '.hd-menubtn .hd-menubtn__lbl{display:inline-flex;flex-direction:column;align-items:flex-start;gap:2px;white-space:nowrap}',
  '.hd-menubtn .hd-menubtn__lbl small{font:600 9px/1 "Noto Sans KR","Noto Sans CJK KR",sans-serif;letter-spacing:0.16em;color:rgba(233,214,174,0.55);text-transform:uppercase}',
  '.hd-menubtn:hover{background:linear-gradient(180deg,rgba(92,64,34,0.95) 0%,rgba(48,33,18,0.95) 50%,rgba(22,15,8,0.96) 100%);color:#fff3d2;box-shadow:inset 0 1px 0 rgba(255,230,170,0.24),inset 0 -1px 0 rgba(0,0,0,0.65),0 0 14px -3px rgba(242,196,90,0.55)}',
  '.hd-menubtn:active{transform:translateY(1px)}',
  '.hd-menubtn:focus-visible{outline:2px solid #ffe6a8;outline-offset:2px}',
  '.hd-menubtn.is-active{background:linear-gradient(180deg,#fbe6ac 0%,#e2b65a 46%,#96651f 100%);color:#261708;box-shadow:inset 0 1px 0 rgba(255,255,255,0.65),inset 0 -1px 0 rgba(90,60,20,0.6),0 0 16px rgba(242,196,90,0.6)}',
  '.hd-menubtn.is-active .hd-menubtn__ico{background:radial-gradient(80% 70% at 50% 30%,rgba(255,246,214,0.42),rgba(120,80,26,0.42) 72%);box-shadow:inset 0 0 0 1px rgba(90,60,20,0.55),inset 0 1px 0 rgba(255,255,255,0.4),0 1px 4px rgba(0,0,0,0.35)}',
  '.hd-menubtn.is-active .hd-menubtn__lbl small{color:rgba(60,38,10,0.7)}',
  '@media (max-width: 640px){.hd-menubtn{padding:5px 10px 5px 6px;font-size:12px;gap:6px}.hd-menubtn .hd-menubtn__ico{width:28px;height:28px}.hd-menubtn .hd-menubtn__ico .hd-svg{width:25px;height:25px}.hd-menubtn .hd-menubtn__lbl small{display:none}}',
  '@media (prefers-reduced-motion: reduce){.hd-ico.r-heirloom::after{animation:none;display:none}.hd-ico.r-legendary{animation:none}.hd-menubtn{transition:none}}'
].join('\n');

/* 문서에 CSS 1회 주입 (DOM 있을 때만 · 없으면 null) */
export function injectRarityCss(doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!d || typeof d.createElement !== 'function') return null;
  const existing = typeof d.getElementById === 'function' ? d.getElementById(RARITY_CSS_STYLE_ID) : null;
  if (existing) return existing;
  const style = d.createElement('style');
  style.id = RARITY_CSS_STYLE_ID;
  style.setAttribute('data-module', MODULE_ID + '@' + MODULE_VERSION);
  style.textContent = INJECT_RARITY_CSS;
  const head = d.head || d.documentElement;
  if (head && typeof head.appendChild === 'function') head.appendChild(style);
  return style;
}

/* 브라우저 전역 (선택적 — ESM import 없이 콘솔/프리뷰에서도 접근 가능) */
export const API = deepFreeze({
  MODULE_ID: MODULE_ID, MODULE_VERSION: MODULE_VERSION, ICON_VIEWBOX: ICON_VIEWBOX, ICON_BASE_SIZE: ICON_BASE_SIZE,
  FALLBACK_ICON_ID: FALLBACK_ICON_ID, RARITY_CSS_STYLE_ID: RARITY_CSS_STYLE_ID,
  RARITY_ORDER: RARITY_ORDER, RARITY_STYLES: RARITY_STYLES, ICON_CATALOG: ICON_CATALOG, MENU_ICON_CATALOG: MENU_ICON_CATALOG,
  SLOT_IDS: SLOT_IDS, INJECT_RARITY_CSS: INJECT_RARITY_CSS,
  getItemIconSvg: getItemIconSvg, getMenuIconSvg: getMenuIconSvg, getSlotSilhouetteSvg: getSlotSilhouetteSvg,
  resolveIconId: resolveIconId, resolveMenuIconId: resolveMenuIconId, resolveSlotId: resolveSlotId, resolveRarityKey: resolveRarityKey,
  listIconIds: listIconIds, listMenuIconIds: listMenuIconIds, getIconMeta: getIconMeta,
  validateIconCatalog: validateIconCatalog, injectRarityCss: injectRarityCss
});
if (typeof window !== 'undefined') {
  window.Act1ItemIconsHD = API;
}
export default API;
