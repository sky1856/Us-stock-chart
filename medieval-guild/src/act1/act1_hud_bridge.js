/* ============================================================================
 * act1_hud_bridge.js — 《꺼져가는 등불의 순례》 1막 HUD 아이콘·직위 브리지 (ES 모듈)
 * ────────────────────────────────────────────────────────────────────────────
 * · PR #773 컬러 다크판타지 SVG 아이콘 팩(act1_item_icons_hd.js — 아이템 34종 + 상단 메뉴 5종)을
 *   클래식 스크립트(HUD 본체 act1_combat.js)에서 곧바로 쓸 수 있게 window.Act1HudBridge 로 노출한다.
 *     - itemIcon(id, opts)        아이템 컬러 아이콘(getItemIconSvg) · opts.frame=true 희귀도 프레임
 *     - menuIcon(id, opts)        상단 메뉴 5버튼 컬러 아이콘(menu_bag · menu_skills · menu_quests · menu_rank · menu_settings)
 *     - slotSilhouette(slotId)    빈 장비 슬롯 실루엣(11슬롯 · currentColor)
 *     - rarityCss                 희귀도 6단계 프레임 CSS(1회 주입 결과)
 * · PR #770 직위·칭호(act1_rank_titles.js — 5단계 직위 · 칭호 8종 · 서임 배너) 상태 인스턴스를
 *   하나만 만들어 HUD 뱃지(rankBadge() → getHudBadge())로 공급한다.
 * · 34종 카탈로그에 없는 '천 바지'(pants 슬롯)만 동일 흑금·그라데이션 화법의 컬러 아이콘을 보충한다.
 *   (clothPantsSvg · pantsSilhouette)
 * · 외부 URL 0 · 의존성 0(로컬 모듈 2개 import) · 로드 즉시 프레임 CSS 주입 · window 이벤트 1회 발신.
 *
 * 전역: window.Act1HudBridge · (모듈 자체) window.Act1ItemIconsHD · window.Act1RankTitles
 * ========================================================================== */
import * as IconsHD from './act1_item_icons_hd.js';
import * as RankTitles from './act1_rank_titles.js';

export const MODULE_ID = 'act1_hud_bridge';
export const MODULE_VERSION = '1.0.0';
export const CLOTH_PANTS_ID = 'cloth_pants';

const hasDocument = (typeof document !== 'undefined' && !!document && typeof document.createElement === 'function');

function cleanSize(v, dflt) {
  const n = typeof v === 'number' ? v : Number(v);
  if (!isFinite(n) || n <= 0) return dflt;
  return Math.max(8, Math.min(1024, Math.round(n)));
}

/* ── 34종 카탈로그 보충: 천 바지(숯색 울 · 허리끈) — 흑금·다층 그라데이션 화법 ── */
function clothPantsSvgInner(uid) {
  return '<defs>' +
    '<linearGradient id="' + uid + 'w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a8375"/><stop offset="1" stop-color="#463f37"/></linearGradient>' +
    '<linearGradient id="' + uid + 'l" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#797266"/><stop offset="0.42" stop-color="#55504a"/><stop offset="1" stop-color="#2d2b29"/></linearGradient>' +
    '<linearGradient id="' + uid + 'b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2d08a"/><stop offset="1" stop-color="#8b6137"/></linearGradient>' +
    '<radialGradient id="' + uid + 'g" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#040302" stop-opacity="0.72"/><stop offset="0.6" stop-color="#040302" stop-opacity="0.38"/><stop offset="1" stop-color="#040302" stop-opacity="0"/></radialGradient>' +
    '</defs>' +
    '<ellipse cx="32" cy="57.6" rx="21" ry="4.6" fill="url(#' + uid + 'g)"/>' +
    '<path d="M18.2 8.6 L45.8 8.6 L47.4 14.6 L44.6 53.2 C44.5 55.2 42.8 56.4 40.6 56.4 L35.4 56.4 C33.4 56.4 32 55 32 53 L32 29.4 L32 53 C32 55 30.6 56.4 28.6 56.4 L23.4 56.4 C21.2 56.4 19.5 55.2 19.4 53.2 L16.6 14.6 Z" fill="url(#' + uid + 'l)" stroke="#0d0c0a" stroke-width="1.4" stroke-linejoin="round"/>' +
    '<path d="M18.2 8.6 L45.8 8.6 L47.4 14.6 L16.6 14.6 Z" fill="url(#' + uid + 'w)" stroke="#0d0c0a" stroke-width="1.2" stroke-linejoin="round"/>' +
    '<path d="M20.4 17.2 L22.4 50.6" stroke="#b7b0a0" stroke-width="1.2" opacity="0.55" stroke-linecap="round"/>' +
    '<path d="M43.6 17.2 L41.6 50.6" stroke="#121110" stroke-width="1.2" opacity="0.6" stroke-linecap="round"/>' +
    '<path d="M32 15 L32 29.4" stroke="#15130f" stroke-width="1.5" opacity="0.8"/>' +
    '<path d="M24 27.6 C27 29.2 30 29.6 32 29.6 C34 29.6 37 29.2 40 27.6" fill="none" stroke="#b0a999" stroke-width="1" opacity="0.5"/>' +
    '<path d="M19.6 20.4 C22 22 25 22.4 27.4 21.4 M44.4 20.4 C42 22 39 22.4 36.6 21.4" fill="none" stroke="#0f0e0c" stroke-width="1" opacity="0.5"/>' +
    '<rect x="27.2" y="10" width="9.6" height="3.4" rx="1.3" fill="url(#' + uid + 'b)" stroke="#3a2a10" stroke-width="0.7"/>';
}

const PANTS_SILHOUETTE = '<path d="M18.2 8.6 L45.8 8.6 L47.4 14.6 L44.6 53.2 C44.5 55.2 42.8 56.4 40.6 56.4 L35.4 56.4 C33.4 56.4 32 55 32 53 L32 30.4 L32 53 C32 55 30.6 56.4 28.6 56.4 L23.4 56.4 C21.2 56.4 19.5 55.2 19.4 53.2 L16.6 14.6 Z"/><path d="M18.2 8.6 L45.8 8.6 L47.4 14.6 L16.6 14.6 Z"/>';

let pantsSeq = 0;

/** 천 바지 컬러 아이콘 — opts { size, frame, rarity, className, label } (getItemIconSvg opts 와 동일 감각) */
export function clothPantsSvg(opts) {
  const o = (opts && typeof opts === 'object') ? opts : {};
  const size = cleanSize(o.size, 48);
  const uid = 'hdp' + (++pantsSeq) + '_';
  const extraCls = (typeof o.className === 'string' ? o.className.replace(/[^A-Za-z0-9 _-]/g, '').trim().slice(0, 64) : '');
  const label = (typeof o.label === 'string' && o.label.trim()) ? ' role="img" aria-label="' + o.label.trim().slice(0, 80).replace(/"/g, '&quot;') + '"' : ' aria-hidden="true" focusable="false"';
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" class="hd-svg' + (extraCls ? ' ' + extraCls : '') + '" viewBox="0 0 64 64" width="' + size + '" height="' + size +
    '" data-hd-type="item" data-icon="cloth_pants" data-hd-icon="cloth_pants"' + label + '><title>천 바지</title>' + clothPantsSvgInner(uid) + '</svg>';
  if (o.frame === true) {
    const r = IconsHD.resolveRarityKey ? (IconsHD.resolveRarityKey(o.rarity) || 'common') : 'common';
    return '<span class="hd-ico r-' + r + '" style="--hd-size:' + size + 'px" data-hd-frame="cloth_pants" data-hd-rarity="' + r + '">' + svg +
      '<span class="hd-gloss" aria-hidden="true"></span><i class="hd-corner tl" aria-hidden="true"></i><i class="hd-corner tr" aria-hidden="true"></i><i class="hd-corner bl" aria-hidden="true"></i><i class="hd-corner br" aria-hidden="true"></i></span>';
  }
  return svg;
}

/** 빈 '천 바지' 슬롯 실루엣 — 다른 11슬롯 getSlotSilhouetteSvg 와 같은 규격(stroke=currentColor) */
export function pantsSilhouette(opts) {
  const o = (opts && typeof opts === 'object') ? opts : {};
  const size = cleanSize(o.size, 32);
  return '<svg xmlns="http://www.w3.org/2000/svg" class="hd-slot-sil" viewBox="0 0 64 64" width="' + size + '" height="' + size +
    '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" data-hd-type="slot-silhouette" data-slot="pants" aria-hidden="true" focusable="false">' + PANTS_SILHOUETTE + '</svg>';
}

/* ── 안전 래퍼(모듈 내부 예외가 HUD 를 깨지 않게) ── */
export function itemIcon(id, opts) {
  try { return IconsHD.getItemIconSvg(id, opts); } catch (e) { return ''; }
}
export function menuIcon(id, opts) {
  try { return IconsHD.getMenuIconSvg(id, opts); } catch (e) { return ''; }
}
export function slotSilhouette(slotId, opts) {
  try { return IconsHD.getSlotSilhouetteSvg(slotId, opts); } catch (e) { return ''; }
}

/* ── PR #770 직위·칭호 상태(1개) ── */
const rankState = RankTitles.createRankTitleState({ rankId: 'youth', unlockedTitles: [], equippedTitleId: null });
export function rankBadge() { return rankState.getHudBadge(); }
export function rankSnapshot() {
  const st = rankState.getState();
  const next = rankState.getNextRank();
  return {
    rankId: st.rankId, rankLevel: st.rankLevel, rankNameKo: st.rankNameKo, tierKo: st.tierKo,
    badge: st.badge, gates: st.gates, unlockedTitles: st.unlockedTitles.slice(), equippedTitleId: st.equippedTitleId,
    requirementKo: rankState.getRank().requirementKo || '',
    next: next ? { id: next.id, nameKo: next.nameKo, level: next.level, tierKo: next.tierKo, requirementKo: next.requirementKo || '' } : null,
    titles: rankState.getTitles()
  };
}
export function promoteRank(rankId) { return rankState.promoteTo(rankId); }
export function unlockTitle(titleId) { return rankState.unlockTitle(titleId); }
export function equipTitle(titleId) { return rankState.equipTitle(titleId); }

/* ── CSS 주입 + 전역 노출 ── */
let cssEl = null;
if (hasDocument) {
  try { cssEl = IconsHD.injectRarityCss(document); } catch (e) { cssEl = null; }
}

export const API = {
  MODULE_ID, MODULE_VERSION, CLOTH_PANTS_ID,
  itemIcon, menuIcon, slotSilhouette, clothPantsSvg, pantsSilhouette,
  rankBadge, rankSnapshot, promoteRank, unlockTitle, equipTitle,
  menuIconIds: IconsHD.listMenuIconIds ? IconsHD.listMenuIconIds() : [],
  itemIconIds: IconsHD.listIconIds ? IconsHD.listIconIds() : [],
  rarityCssInjected: !!cssEl
};

if (typeof window !== 'undefined') {
  window.Act1RankTitles = RankTitles;
  window.Act1HudBridge = API;
  try { window.dispatchEvent(new CustomEvent('act1-hud-bridge-ready')); } catch (e) {}
}
export default API;
