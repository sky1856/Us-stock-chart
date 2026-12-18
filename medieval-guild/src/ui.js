// ui.js — 풀 3D 월드 위의 황동 HUD. 상태 → DOM, 계산 없음.
// 1안 시안: 상단 문장 배지·스탯 필 / 좌하 소문·화물 스트립 / 하단 액션 도크(시장·소문·장부 + 돛을 펴라).
import * as Econ from './economy.js';
import * as Rumors from './rumors.js';
import { statusView } from './state.js';
import * as F from './format.js';
import { play } from './audio.js';
import { gradeName, choiceName } from './format.js';
import * as Partner from './partner.js';
import * as Quests from './rpg/quests.js';
import * as Gear from './rpg/gear.js';
import * as Prog from './rpg/progression.js';
import * as Combat from './rpg/combat.js';
import { canFightEvent } from './fsm.js';
import { initDungeon, syncDungeon, dungeonHandleEffect, setBgm, setBgmEnabled, lockDungeonLandscape, refreshRotateGuide } from './dungeon_ui.js';
import * as Banter from './dungeon/banter.js';
import * as DgRules from './dungeon/rules.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let ctx = null, store = null, dispatch = null, dom = {}, world = null, mounted = false;
const ui = { marketTab: 'goods', drawer: null, sheet: null, qty: 1, route: 'road', escort: 1, landscapeHinted: false, partnerCollapsed: false, rpgTab: 'quests' };
let legacyPhaseRedirect = false; // Batch 3 — 구 무역 단계 → 거점 마을 자동 전환 1회 가드
let legacyGateShown = false;
const travelSeen = {};
const caravanKey = { v: null };
let labelRaf = 0;

/* ───────────── 아이콘 (황동 HUD 전용 인라인 SVG) ───────────── */
const ICO = {
  crest: `<svg viewBox="0 0 48 48" aria-hidden="true">
    <defs><linearGradient id="swBrass" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#F3DEAA"/><stop offset=".5" stop-color="#C9A44C"/><stop offset="1" stop-color="#7E5A2C"/>
    </linearGradient></defs>
    <path d="M24 2.5l17.5 5.2v13.6c0 11.2-7.9 18.6-17.5 24.2C14.4 39.9 6.5 32.5 6.5 21.3V7.7z" fill="url(#swBrass)" stroke="#4A3518" stroke-width="1.1"/>
    <path d="M24 6.6l13.4 4v10.7c0 8.4-6 14.2-13.4 18.7C16.6 35.5 10.6 29.7 10.6 21.3V10.6z" fill="#1A140E" opacity=".92"/>
    <circle cx="24" cy="21.5" r="9" fill="none" stroke="#E7CE94" stroke-width=".9" opacity=".85"/>
    <circle cx="24" cy="21.5" r="5.4" fill="none" stroke="#B08A3E" stroke-width=".7" opacity=".8"/>
    <path d="M24 12.4l2.3 6.8 6.8 2.3-6.8 2.3-2.3 6.8-2.3-6.8-6.8-2.3 6.8-2.3z" fill="url(#swBrass)" stroke="#F7E7BE" stroke-width=".5"/>
    <circle cx="24" cy="21.5" r="1.5" fill="#FFF6E0"/>
    <path d="M24 6.6l13.4 4M24 6.6l-13.4 4" stroke="#F3DEAA" stroke-width=".6" opacity=".5"/>
  </svg>`,
  coin: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="8.2"/><path d="M12 7.4v9.2M9.4 9.6h5.2M9.4 14.4h5.2"/></svg>`,
  debt: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M6 3.2h8.4L19 7.8v13H6z"/><path d="M14.2 3.4v4.6h4.6"/><path d="M9.2 12.4h6.2M9.2 16h4.2"/></svg>`,
  handshake: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M3 11.6l3.4-3.4 3.2 3.2 2.1-2.1 5.4 5.4-2.9 2.9-2.4-2.4-2.3 2.3z"/><path d="M17.6 8.2L21 11.6"/></svg>`,
  dagger: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M14.6 3.6L20 9l-7.4 7.4-2.6-2.6z"/><path d="M9.6 14.4L4.4 19.6M8 16l-2.4 2.4M6.6 11.8l5.2 5.2"/></svg>`,
  crate: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M4 7.4L12 4l8 3.4v9.2L12 20l-8-3.4z"/><path d="M4 7.4L12 10.8l8-3.4M12 10.8V20"/></svg>`,
  music: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9.4 17.6V6.4L18 4.6v11"/><circle cx="6.8" cy="17.8" r="2.6"/><circle cx="15.4" cy="15.8" r="2.6"/></svg>`,
  menu: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h10"/></svg>`,
  compass: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M12 6.4l2.2 5.6-2.2 5.6-2.2-5.6z"/></svg>`,
  scales: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.6v16.8M7.4 20.4h9.2M4.2 8h15.6"/><path d="M6.4 8L3.4 14h6zM17.6 8l-3 6h6z"/></svg>`,
  scroll: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M6.4 4.4h10.4a2 2 0 012 2v11.2a2 2 0 01-2 2H6.4"/><path d="M6.4 4.4a2 2 0 00-2 2v0a2 2 0 002 2h1.2v11.2"/><path d="M9.6 9.6h6.6M9.6 13h6.6M9.6 16.4h4"/></svg>`,
  quill: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M20 3.6c-6.2.4-10.4 3-12.6 7.2-1.2 2.2-1.4 4.4-1 6.2L9.6 14"/><path d="M4 20l3.4-3.4"/><path d="M9.8 17.2c2.6.2 5-.6 6.8-2.4 1.8-1.8 2.8-4.4 3.4-11.2"/></svg>`,
  bubble: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M4 5h16v9.6H9.4L4 18.4z"/><path d="M7.6 9h8.4M7.6 12h5.2"/></svg>`,
  sail: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M12 3v13M12 4.4c3.6 1.8 6 4.8 6.8 8.4H12z"/><path d="M4.4 16.6h15.2l-2.2 3.4H6.6z"/></svg>`,
  sword: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M14.6 3.4L20.6 9.4L11 19L5 21l2-6z"/><path d="M8.4 15.6l4 4M16.4 5.6l2 2"/></svg>`,
  shield: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3l7 2.6v6c0 4.4-3 7.6-7 9.4-4-1.8-7-5-7-9.4v-6z"/><path d="M9 11.6l2.2 2.2L15.4 9.4"/></svg>`,
  quest: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M6 3.4h12v17.2l-3-2-3 2-3-2-3 2z"/><path d="M9 8.4h6M9 12h4"/></svg>`,
  star: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3.2l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17.1 6.6 20l1-6.1-4.4-4.3 6.1-.9z"/></svg>`,
};

export function mount(opts) {
  ctx = opts.ctx; store = opts.store; dispatch = opts.dispatch; dom = opts.dom; world = opts.world;
  ui.route = 'road'; ui.escort = 1;
  // qa/hud.html 전용 레거시 무역 HUD 검증 옵트인 — 실제 게임(main.js)은 켜지 않으므로 상인 턴제 화면은 플레이 동선에 등장하지 않는다.
  ui.legacyMerchantHud = opts.legacyMerchantHud === true;
  // 다크 RPG 메인 무대(심연 던전·거점 마을) — HUD·스토리·동료 배선
  initDungeon({
    ctx, store, dispatch, play, toast,
    onOpenTrade(then) { render(); if (then === 'quests') { ui.drawer = 'rpg'; ui.rpgTab = 'quests'; render(); } },
    onOpenSettings() { ui.sheet = { mode: 'help' }; render(); },
  });
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeDrawer(); ui.sheet = null; render(); }
  });
  // 3D 캔버스 탭 — 도시 핀이면 목적지 선택, 심연 랜드마크면 레이드 진입, 빈 공간이면 드로어 닫기. (카메라 드래그와 분리된 탭만 온다)
  world?.onCanvasTap?.((cityId) => {
    if (ui.sheet) { ui.sheet = null; render(); return; }
    const st = s();
    if (cityId && String(cityId).startsWith('dungeon:')) { run({ type: 'ENTER_DUNGEON', raid: true }); return; }
    if (cityId) { pickDest(cityId); return; }
    if (ui.drawer && st.phase !== 'TRANSIT' && st.phase !== 'SETTLE') { closeDrawer(); render(); }
  });
  store.subscribe(() => render());
  mounted = true;
  render();
  tickLabels();
}

const s = () => store.state;
const B = () => ctx.B;
const C = () => ctx.C;

/* ───────────── 렌더 ───────────── */
export function render() {
  if (!mounted) return;
  const state = s();
  // 다크 RPG 메인 무대(심연 던전·거점 마을) — 무역 HUD를 비우고 3D 던전 HUD를 켠다.
  if (state.phase === 'DUNGEON') {
    document.body.dataset.phase = 'DUNGEON';
    document.body.dataset.drawer = '';
    dom.top.hidden = true; dom.top.innerHTML = '';
    dom.stage.hidden = true; dom.stage.innerHTML = '';
    dom.strip.hidden = true; dom.strip.innerHTML = '';
    dom.partner.hidden = true; dom.partner.innerHTML = '';
    dom.labels.hidden = true; dom.labels.innerHTML = '';
    dom.dock.hidden = true; dom.dock.innerHTML = '';
    dom.drawer.hidden = true;
    // 설정(☰) 시트는 던전 위에서도 보여 준다 — 전체화면 전환 · 아이폰 전체화면 안내 · Gemini BYOK.
    dom.sheet.hidden = !ui.sheet;
    dom.sheet.innerHTML = ui.sheet ? sheetHtml(state) : '';
    setBgmEnabled(state.settings ? state.settings.sfx : true);
    syncDungeon(state);
    return;
  }
  // Batch 3 — 소금·마차 턴제(세계지도·상인 거래) UI 폐지: 무역 단계(HUB·MARKET·ROUTE·TRANSIT·COMBAT·SETTLE)는 화면에 렌더하지 않고
  // 다크 RPG 거점 마을로 바로 전환한다(기존 fsm·모듈은 qa/run.html 테스트용으로 유지, 진입 동선에서만 제외).
  if (!ui.legacyMerchantHud && state.phase !== 'TITLE' && state.phase !== 'ENDING' && state.phase !== 'DUNGEON') {
    document.body.dataset.phase = 'DUNGEON';
    document.body.dataset.drawer = '';
    dom.top.hidden = true; dom.top.innerHTML = '';
    dom.stage.hidden = true; dom.stage.innerHTML = '';
    dom.strip.hidden = true; dom.strip.innerHTML = '';
    dom.partner.hidden = true; dom.partner.innerHTML = '';
    dom.labels.hidden = true; dom.labels.innerHTML = '';
    dom.dock.hidden = true; dom.dock.innerHTML = '';
    dom.drawer.hidden = true;
    dom.sheet.hidden = true;
    if (state.phase === 'HUB') {
      if (!legacyPhaseRedirect) {
        legacyPhaseRedirect = true;
        queueMicrotask(() => { legacyPhaseRedirect = false; if (s().phase === 'HUB') run({ type: 'ENTER_DUNGEON', village: true }); });
      }
    } else if (!legacyGateShown) {
      legacyGateShown = true;
      // 구세이브가 무역 도중 단계에 머문 예외 상황 — 다크 솔트에서 새로 출정 안내
      dom.stage.hidden = false;
      dom.stage.innerHTML = `<section class="sw-title"><div class="sw-title-copy"><span class="sw-kicker">DARK SALT</span><h1>다크 솔트</h1><p>상인 무역 화면은 정리되었습니다.<br>아르덴 성 거점 마을에서 심연으로 출정하세요.</p></div><div class="sw-title-actions"><button class="sw-btn sw-primary" data-act="start">심연으로 내려간다</button></div></section>`;
    }
    return;
  }
  syncDungeon(state);
  // 서브 화면
  setBgm(state.settings && state.settings.sfx === false ? null : 'town');
  const sv = statusView(state, ctx);
  const title = state.phase === 'TITLE';
  const ending = state.phase === 'ENDING';
  const curtain = title || ending;

  document.body.dataset.phase = state.phase;
  document.body.dataset.drawer = ui.drawer || '';
  if (state.phase === 'MARKET' && !ui.drawer) { ui.drawer = 'market'; ui.marketTab = ui.marketTab || 'goods'; }

  dom.top.hidden = curtain;
  dom.top.innerHTML = curtain ? '' : topbar(state, sv);

  dom.stage.innerHTML = stageHtml(state, sv);
  dom.stage.hidden = !dom.stage.innerHTML.trim();

  // 사건·정산·전투 카드가 뜨면 스트립은 비켜준다 — 카드와 겹치지 않게.
  const combat = state.phase === 'COMBAT' && !!(state.rpg && state.rpg.combat);
  const stageCard = state.phase === 'SETTLE' || (state.phase === 'TRANSIT' && !!state.event) || combat;
  dom.strip.hidden = curtain || stageCard;
  dom.strip.innerHTML = (curtain || stageCard) ? '' : stripHtml(state, sv);
  // 파트너 대화창은 스트립 '위'에 앉는다 — 스트립 높이는 화면마다 달라서 실제 높이를 재서 넘긴다.
  const stripH = dom.strip.hidden ? 0 : dom.strip.getBoundingClientRect().height;
  dom.partner.style.setProperty('--strip-h', (Math.round(stripH) || 0) + 'px');

  const advice = (curtain || stageCard) ? null : Partner.advise(state, ctx);
  dom.partner.hidden = curtain || stageCard;
  dom.partner.className = 'sw-partner' + (ui.partnerCollapsed ? ' is-collapsed' : '');
  dom.partner.innerHTML = advice ? partnerHtml(state, sv, advice) : '';
  dom.partner.dataset.who = advice ? advice.who : '';

  // 목적지 패널(sail)에서는 이름표를 남긴다 — 지도에서 도시를 골라 목적지를 정하는 화면.
  const hideLabels = curtain || stageCard || (!!ui.drawer && ui.drawer !== 'sail');
  dom.labels.hidden = hideLabels;
  dom.labels.innerHTML = hideLabels ? '' : labelsHtml(state);

  dom.dock.hidden = curtain || combat;
  dom.dock.innerHTML = (curtain || combat) ? '' : dockHtml(state);

  if (!ui.drawer || combat) dom.drawer.hidden = true;
  else {
    dom.drawer.hidden = false;
    dom.drawer.innerHTML = drawerHtml(state, sv);
    dom.drawer.dataset.tab = ui.drawer;
  }

  dom.sheet.hidden = !ui.sheet;
  dom.sheet.innerHTML = ui.sheet ? sheetHtml(state) : '';

  syncWorld(state);
  syncPanel(state);
  hintLandscape();
}

function caravanTierOf(state) {
  if (state.upgrades.includes('wagon2')) return 2;
  if (state.upgrades.includes('wagon1')) return 1;
  return 0;
}

function syncWorld(state) {
  if (!world) return;
  world.setCaravanTier?.(caravanTierOf(state));
  const inCity = state.phase === 'HUB' || state.phase === 'MARKET' || state.phase === 'ROUTE' || state.phase === 'SETTLE';
  world.setCityPins?.(inCity, state.dest || null, state.city);
  // 목적지가 정해졌을 때만 황금 항로·화살표·빛기둥을 그린다(도시 화면에서).
  world.setGuide?.(inCity && state.dest && state.dest !== state.city
    ? { from: state.city, to: state.dest, route: ui.route }
    : null);
  // 목적지를 아직 안 골랐는데 목적지 패널을 열었으면 — 대륙 전체 지도 뷰로(이름표가 다 보이게).
  world.setOverview?.(inCity && !state.dest && ui.drawer === 'sail');
  if ((state.phase === 'TRANSIT' || state.phase === 'COMBAT') && state.trip) {
    const trip = state.trip;
    const total = Math.max(1, trip.turnsTotal || 1);
    const base = Math.min(1, (total - Math.max(0, trip.turnsLeft) + 0.15) / (total + 0.15));
    const wanted = (state.event || state.phase === 'COMBAT') ? 0.5 : Math.min(1, Math.max(0.9, base));
    const p = Math.max(travelSeen[trip.settlementId] || 0, wanted);
    travelSeen[trip.settlementId] = p;
    world.setScene({ mode: 'travel', from: trip.from, to: trip.to, route: trip.route, progress: p });
    world.setTravelProgress(p, { pause: !!state.event });
  } else if (state.phase === 'TITLE' || state.phase === 'ENDING') {
    world.setScene({ mode: 'title' });
  } else {
    world.setScene({ mode: 'city', city: state.city });
  }
}

/* ───────────── 상단 HUD ───────────── */
function topbar(state, sv) {
  const city = C().cities[state.city];
  const contract = state.contract;
  const seaTurns = sv.capacity ? '' : '';
  return `
    <button class="sw-crest" data-act="open" data-drawer="city" aria-label="도시 열기" title="도시">
      ${ICO.crest}
    </button>
    <div class="sw-tb-left">
      <span class="sw-brand" title="다크 솔트 — DARK SALT">다크 솔트</span>
      <button class="sw-rpg-home" data-act="to-dungeon" title="다크 RPG 메인 무대 — 거점 마을 · 심연 던전">⚔ 심연으로</button>
      <div class="sw-cityline">
        <span class="sw-cityribbon">${ICO.compass}${esc(city.name)}</span>
        <span class="sw-whenplate">${esc(sv.season)} · <b>${sv.turn}/${sv.chapterTurns}턴</b></span>
      </div>
    </div>
    <div class="sw-tb-mid">
      <span class="sw-pill sw-pill-silver" title="은화">${ICO.coin}<b>${F.silverInt(sv.silver)}</b><u>은화</u></span>
      <span class="sw-pill sw-pill-debt" title="남은 빚">${ICO.debt}<b>빚 ${F.silverInt(sv.debt)}</b></span>
      <span class="sw-pill sw-pill-meter sw-pill-trust" title="신뢰 ${sv.trust}">${ICO.handshake}<b>${sv.trust}</b><u>신뢰</u><span class="sw-meterbar"><s style="width:${Math.max(0, Math.min(100, sv.trust))}%"></s></span></span>
      <span class="sw-pill sw-pill-meter sw-pill-awe" title="위압 ${sv.awe}">${ICO.dagger}<b>${sv.awe}</b><u>위압</u><span class="sw-meterbar"><s style="width:${Math.max(0, Math.min(100, sv.awe))}%"></s></span></span>
      <span class="sw-pill sw-pill-meter sw-pill-load" title="적재 ${F.silver(sv.load)} / ${sv.capacity}칸">${ICO.crate}<b>${F.silver(sv.load)}<em>/${sv.capacity}</em></b><u>적재</u><span class="sw-meterbar"><s style="width:${Math.max(0, Math.min(100, sv.loadPct * 100))}%"></s></span></span>
    </div>
    <div class="sw-tb-right">
      ${contract ? `<span class="sw-tb-contract" title="진행 중인 계약 · ${esc(C().cities[contract.city].name)}">${ICO.debt}${esc(C().goods[contract.good].name)} 계약</span>` : ''}
      <button class="sw-icon round ${state.settings.sfx ? '' : 'off'}" data-act="mute" aria-pressed="${state.settings.sfx}" aria-label="소리" title="소리">${ICO.music}</button>
      <button class="sw-icon" data-act="help" aria-label="조작법" title="조작법">${ICO.menu}</button>
    </div>`;
}

/* ───────────── 좌하단 미니 스트립 ───────────── */
function stripHtml(state, sv) {
  const phase = state.phase;
  const cargo = C().goodOrder.filter((g) => (state.cargo[g] || 0) > 0);
  const activeRumors = state.rumors.filter((r) => r.expiresTurn >= state.turn);
  let headline, subline;
  if (phase === 'TRANSIT' && state.trip) {
    const sea = state.trip.route === 'sea';
    headline = `${esc(C().routes[state.trip.route].name)} · ${Math.max(0, state.trip.turnsLeft)}턴 남음`;
  } else if (phase === 'MARKET') {
    headline = `${esc(C().cities[state.city].name)} · 시장 열림`;
  } else if (phase === 'SETTLE') {
    headline = `${esc(C().cities[state.city].name)} · 정산 대기`;
  } else {
    headline = `${esc(C().cities[state.city].name)} · 도시`;
  }
  const cargoText = cargo.length
    ? cargo.slice(0, 3).map((g) => `${esc(C().goods[g].name)} ${state.cargo[g]}`).join(' · ') + (cargo.length > 3 ? ' 외' : '')
    : '빈 수레';
  const rumorText = activeRumors.length
    ? `소문 <b>${activeRumors.length}건</b>`
    : '소문 없음';
  subline = `${cargoText} · <b>${F.silver(sv.load)}/${sv.capacity}칸</b>`;
  const badge = activeRumors.length ? `<em>소문 ${activeRumors.length}</em>` : '';
  return `
    <button class="sw-strip-top" data-act="open" data-drawer="rumor" aria-label="소문 열기">
      ${ICO.bubble}<span>소문 &amp; 화물</span>${badge}
    </button>
    <div class="sw-strip-body">
      <button class="sw-strip-text" data-act="open" data-drawer="rumor" aria-label="소문 요약 열기">
        <span class="sw-strip-line">${headline}</span>
        <span class="sw-strip-line dim">${subline}</span>
      </button>
      <span class="sw-strip-ico" aria-hidden="true">${ICO.crate}${ICO.scroll}</span>
      <button class="sw-strip-ledger" data-act="open" data-drawer="ledger" aria-label="장부 열기">${ICO.quill}</button>
    </div>`;
}

/* ───────────── RPG 파트너 대화창 (2안 시안) ─────────────
   황동 액자 초상화 + 대사 두 줄 + 원터치 행동 2개. 좌하 스트립 위, 중앙 3D 시야를 가리지 않는 크기. */
function partnerHtml(state, sv, a) {
  const p = a.partner;
  const lv = Partner.progressOf(state, p.id).lv;
  if (ui.partnerCollapsed) {
    return `<button class="sw-pt-open" data-act="pt-toggle" aria-expanded="false" aria-label="${esc(p.name)} 대화창 펼치기">
      <span class="sw-pt-thumb"><img src="${p.portrait}" alt="" /></span>
      <span class="sw-pt-open-t"><b>${esc(p.name)}</b><i>${esc(p.role)}</i></span>
      <span class="sw-pt-chev">▸</span>
    </button>`;
  }
  const acts = a.actions.slice(0, 2).map((act, i) => {
    const data = `data-act="pt-act" data-kind="${esc(act.kind)}" data-good="${esc(act.good || '')}" data-qty="${esc(String(act.qty == null ? '' : act.qty))}"`
      + ` data-to="${esc(act.to || '')}" data-choice="${esc(act.choiceId || '')}" data-amount="${esc(String(act.amount == null ? '' : act.amount))}"`;
    return `<button class="sw-pt-act${i ? ' ghost' : ''}" ${data}>${i ? ICO.compass : ICO.crate}<b>${esc(act.label)}</b></button>`;
  }).join('');
  return `
    <div class="sw-pt-frame" data-tone="${esc(p.tone)}">
      <span class="sw-pt-gem tl" aria-hidden="true"></span><span class="sw-pt-gem br" aria-hidden="true"></span>
      <img class="sw-pt-img" src="${p.portrait}" alt="${esc(p.name)} 초상화" />
      <span class="sw-pt-lv">Lv.${lv}</span>
    </div>
    <div class="sw-pt-main">
      <div class="sw-pt-head">
        <b class="sw-pt-name">${esc(p.name)}</b><i class="sw-pt-role">${esc(p.role)}</i>
        <button class="sw-pt-mini" data-act="pt-voice" aria-label="지금 할 말을 다시">♪</button>
        <button class="sw-pt-mini" data-act="pt-toggle" aria-expanded="true" aria-label="파트너 대화창 접기">▾</button>
      </div>
      ${a.lines.map((l, i) => `<p class="sw-pt-line${i ? ' dim' : ''}">${esc(l)}</p>`).join('')}
      <div class="sw-pt-actions">${acts}</div>
    </div>`;
}

/* ───────────── 3D 도시 이름표 ─────────────
   도시 위치를 매 프레임 화면 좌표로 투영해 얹는다. 이름표를 누르면 그 도시가 목적지가 된다. */
function labelsHtml(state) {
  const dest = state.dest;
  return C().cityOrder.map((id) => {
    const city = C().cities[id];
    const here = id === state.city;
    const isDest = id === dest && !here;
    let sub = '';
    if (isDest) {
      const turns = Econ.routeTurnsFor(ui.route, state.city, id, B());
      const rumor = bestRumorFor(state, id);
      sub = `<span class="sw-ml-sub">${turns}턴 소요${rumor ? ` · ${esc(C().goods[rumor.good].name)} ${rumor.dir === 'up' ? '▲' : '▼'}${Math.abs((rumor.promised - 1) * 100).toFixed(0)}%` : ''}</span>`;
    }
    return `<button class="sw-ml${here ? ' is-here' : ''}${isDest ? ' is-dest' : ''}" data-act="dest" data-city="${id}" data-label="${id}" aria-label="${esc(city.name)}" ${here ? 'aria-current="true"' : ''}>
      <span class="sw-ml-top">${isDest ? ICO.compass : ICO.crest}<b>${esc(city.name)}</b>${here ? '<em class="sw-ml-tag here">현재</em>' : ''}${isDest ? '<em class="sw-ml-tag dest">목적지</em>' : ''}</span>
      ${sub}
    </button>`;
  }).join('');
}

/** 이름표 위치 동기화 — 3D 투영값을 그대로 따라간다(매 프레임, 5개뿐). */
function tickLabels() {
  labelRaf = requestAnimationFrame(tickLabels);
  refreshLabels();
}

export function refreshLabels() {
  if (!dom.labels || dom.labels.hidden || !dom.labels.children.length) return;
  const screens = world && world.cityScreens ? world.cityScreens() : null;
  if (!screens) return;
  const box = dom.labels.getBoundingClientRect();
  const hudH = (dom.top && !dom.top.hidden) ? dom.top.getBoundingClientRect().height : 0;
  const topLimit = box.top + hudH + 4;
  // 하단 도크 위까지만 — 이름표가 도크에 깔리지 않게.
  const dockH = (dom.dock && !dom.dock.hidden) ? dom.dock.getBoundingClientRect().height + 10 : 6;
  const bottomLimit = box.bottom - dockH;
  for (const el of dom.labels.children) {
    const sc = screens[el.dataset.label];
    if (!sc || !sc.visible || !sc.onScreen) { el.style.opacity = '0'; el.style.pointerEvents = 'none'; continue; }
    // 화면 밖으로 나가면 숨기고, 가장자리에 걸치면 안으로 당긴다.
    if (sc.x < box.left - 60 || sc.x > box.right + 60 || sc.y < topLimit - 50 || sc.y > bottomLimit + 60) {
      el.style.opacity = '0'; el.style.pointerEvents = 'none'; continue;
    }
    const x = Math.min(box.right - 8, Math.max(box.left + 8, sc.x));
    const y = Math.min(bottomLimit, Math.max(topLimit, sc.y));
    el.style.opacity = '1';
    el.style.pointerEvents = 'auto';
    el.style.transform = `translate(-50%,-100%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  }
}

/* ───────────── 파트너 원터치 행동 ───────────── */
function partnerAct(el) {
  const kind = el.dataset.kind;
  switch (kind) {
    case 'buy': {
      const good = el.dataset.good;
      const qty = Number(el.dataset.qty) || 0;
      if (!good || qty < 1) { toast('지금은 실을 수 있는 여유가 없다.'); return; }
      partnerBuy(good, qty);
      break;
    }
    case 'depart': {
      const to = el.dataset.to;
      if (!to || to === s().city) { ui.drawer = 'sail'; render(); return; }
      pickDest(to);
      break;
    }
    case 'sail': {
      const to = el.dataset.to;
      if (to && s().dest !== to && !run({ type: 'PLAN_ROUTE', to })) return;
      if (run({ type: 'PICK_ROUTE', route: ui.route, escort: ui.escort })) { ui.drawer = null; render(); }
      break;
    }
    case 'advance': run({ type: 'ADVANCE' }); break;
    case 'event': run({ type: 'RESOLVE_EVENT', choiceId: el.dataset.choice }); break;
    case 'repay': run({ type: 'REPAY', amount: el.dataset.amount || 'all' }); break;
    case 'ledger': ui.drawer = 'ledger'; render(); break;
    case 'rumor': toggleDrawer('rumor'); break;
    default: toast('지금은 그 행동을 할 수 없다.'); break;
  }
}

/** 원터치 매입 — 시장 밖(HUB·ROUTE)이면 시장을 열었다가 조용히 닫는다. */
function partnerBuy(good, qty) {
  const st = s();
  const n = Math.min(qty, Econ.maxBuy(st, st.city, good, ctx));
  if (n < 1) { toast('지금은 실을 수 있는 여유가 없다.'); return false; }
  let opened = false;
  if (st.phase !== 'MARKET') {
    if (!run({ type: 'OPEN_MARKET' })) return false;
    opened = true;
  }
  const ok = run({ type: 'BUY', good, qty: n });
  if (opened) { ui.drawer = null; run({ type: 'CLOSE_MARKET' }); }
  ui.drawer = null;
  render();
  return ok;
}

/* ───────────── 하단 액션 도크 ───────────── */
function dockHtml(state) {
  const phase = state.phase;
  const canTrade = phase === 'HUB' || phase === 'MARKET' || phase === 'ROUTE';
  const marketOn = ui.drawer === 'market' && ui.marketTab === 'goods';
  const rumorOn = ui.drawer === 'market' && ui.marketTab === 'rumor';
  const ledgerOn = ui.drawer === 'ledger';
  const rumorCount = state.rumorShop.length;
  const offerBadge = !state.contract && state.offers && state.offers.length && phase === 'HUB';

  const tabs = `
    <button class="sw-tab ${marketOn ? 'on' : ''}" data-act="tab-open" data-drawer="market" ${canTrade ? '' : 'disabled'} aria-label="시장">
      ${ICO.scales}<span>시장</span>${offerBadge ? '<em class="sw-tab-badge">!</em>' : ''}
    </button>
    <button class="sw-tab ${rumorOn ? 'on' : ''}" data-act="tab-open" data-drawer="rumor" ${canTrade ? '' : 'disabled'} aria-label="소문">
      ${ICO.scroll}<span>소문</span>${rumorCount ? `<em class="sw-tab-badge">${rumorCount}</em>` : ''}
    </button>
    <button class="sw-tab ${ledgerOn ? 'on' : ''}" data-act="tab-open" data-drawer="ledger" aria-label="장부">
      ${ICO.quill}<span>장부</span>
    </button>`;

  let note = '';
  let primary = '';
  if (phase === 'TRANSIT') {
    const sea = state.trip && state.trip.route === 'sea';
    const left = state.trip ? Math.max(0, state.trip.turnsLeft) : 0;
    if (state.event) {
      note = `<span class="sw-dock-note">${sea ? '바다 위의 사건 — 지휘가 필요하다' : '길 위의 사건 — 선택이 필요하다'}</span>`;
    } else {
      const label = sea ? '돛을 펴라' : (state.trip && state.trip.turnsTotal > 1 ? '계속 간다' : '계속 간다');
      primary = `<button class="sw-sail" data-act="advance"><b>${label}</b><em>${esc(C().routes[state.trip.route].name)} · ${left}턴</em></button>`;
    }
  } else if (phase === 'SETTLE') {
    note = `<span class="sw-dock-note">${state.settleResult ? '정산 완료 — 다음 턴' : '도착 — 약속과 값 사이에서 고른다'}</span>`;
  } else {
    const dest = state.dest;
    const sub = dest
      ? `${esc(C().cities[dest].name)} · ${esc(C().routes[ui.route] ? C().routes[ui.route].name : C().routes.road.name)} ${Econ.routeTurnsFor(ui.route, state.city, dest, B())}턴`
      : '목적지 · 경로 · 턴수';
    primary = `<button class="sw-sail" data-act="sail"><b>돛을 펴라</b><em>${sub}</em></button>`;
  }
  return `<div class="sw-dock-in">${tabs}${note}${primary}</div>`;
}

function stageHtml(state, sv) {
  if (state.phase === 'TITLE') return titleStage(state);
  if (state.phase === 'ENDING') return endingStage(state);
  if (state.phase === 'TRANSIT' && state.event) return eventStage(state);
  if (state.phase === 'COMBAT' && state.rpg && state.rpg.combat) return combatStage(state);
  if (state.phase === 'SETTLE') return state.settleResult ? receiptStage(state) : dilemmaStage(state);
  return '';
}

/* ───────────── 타이틀 ───────────── */
function titleStage(state) {
  return `
  <section class="sw-title">
    <div class="sw-title-copy">
      <span class="sw-kicker">DARK SALT · 다크 RPG · CHAPTER I~III</span>
      <h1>다크 솔트</h1>
      <p>검은 소금의 빚을 든 기사 아셀과 세 동료가<br>심연의 군주 아즈고라스를 향해 — 3D 핵앤슬래시로 내려간다.</p>
      <div class="sw-chips"><span>3D 핵앤슬래시</span><span>2.5D 실사 스프라이트</span><span>4직업 · 궁수</span><span>거점 마을</span><span>액트 지도 웨이포인트</span></div>
      <div class="sw-hero-class" role="radiogroup" aria-label="주인공 클래스 선택">
        ${DgRules.HERO_CLASS_ORDER.map((id) => {
          const c = DgRules.HERO_CLASSES[id];
          const cur = (state.rpg && state.rpg.heroClass) || 'warrior';
          return `<button class="sw-class-card ${cur === id ? 'on' : ''}" data-act="hero-class" data-class="${id}" role="radio" aria-checked="${cur === id}"><i>${c.icon}</i><b>${esc(c.name)}</b><em>${esc(c.role)}</em><small>${esc(c.desc)}</small></button>`;
        }).join('')}
      </div>
      <div class="sw-hero-gender" role="radiogroup" aria-label="주인공 성별 선택">
        <span class="sw-gender-lbl">성별</span>
        <button class="sw-gender-btn ${((state.rpg && state.rpg.heroGender) || 'M') === 'M' ? 'on' : ''}" data-act="hero-gender" data-gender="M" role="radio" aria-checked="${((state.rpg && state.rpg.heroGender) || 'M') === 'M'}">♂ 남성</button>
        <button class="sw-gender-btn ${((state.rpg && state.rpg.heroGender) || 'M') === 'F' ? 'on' : ''}" data-act="hero-gender" data-gender="F" role="radio" aria-checked="${((state.rpg && state.rpg.heroGender) || 'M') === 'F'}">♀ 여성</button>
        <small class="sw-gender-hint">4직업 모두 남/여 2.5D 실사 스프라이트 — 남성·여성을 고르면 외형이 바로 바뀝니다.</small>
      </div>
    </div>
    <div class="sw-title-actions">
      <button class="sw-btn sw-primary" data-act="start">심연으로 내려간다</button>
      ${state.flags.savedExists ? '<button class="sw-btn sw-ghost" data-act="continue">이어서</button>' : ''}
    </div>
    <div class="sw-title-foot"><span>DARK SALT · Three.js · UnrealBloom · 체력/마나 구체 · 보스 레이드</span><button data-act="mute">${state.settings.sfx ? '소리 켜짐' : '소리 꺼짐'}</button></div>
  </section>`;
}

/* ───────────── 드로어 ───────────── */
function drawerHtml(state, sv) {
  const d = ui.drawer;
  const rpgHead = { quests: '길드 의뢰', gear: '장비 상점', growth: '성장 · 스킬' }[ui.rpgTab] || '길드 의뢰';
  const head = {
    market: ui.marketTab === 'rumor' ? '소문상' : '시장',
    rumor: '소문상', city: '도시', sail: '목적지', route: '목적지', ledger: '장부', rpg: rpgHead, abyss: '심연 장비',
  }[d] || '장부';
  const body =
    d === 'market' ? (ui.marketTab === 'rumor' ? rumorsHtml(state) : goodsHtml(state, sv)) :
    d === 'city' ? cityHtml(state, sv) :
    d === 'rpg' ? (ui.rpgTab === 'gear' ? gearHtml(state) : ui.rpgTab === 'growth' ? growthHtml(state) : questsHtml(state)) :
    d === 'abyss' ? abyssHtml(state) :
    (d === 'sail' || d === 'route') ? sailHtml(state, sv) :
    ledgerHtml(state);
  return `
    <div class="sw-dr-head">
      <div class="sw-dr-title"><span class="sw-kicker">${esc(C().cities[state.city].name)}</span><h2>${head}</h2></div>
      ${d === 'market' ? `<div class="sw-dr-seg" role="tablist" aria-label="시장 · 소문상">
        <button role="tab" class="${ui.marketTab === 'goods' ? 'on' : ''}" data-act="tab" data-tab="goods">시장</button>
        <button role="tab" class="${ui.marketTab === 'rumor' ? 'on' : ''}" data-act="tab" data-tab="rumor">소문상</button>
      </div>` : ''}
      ${d === 'rpg' ? `<div class="sw-dr-seg sw-dr-seg-rpg" role="tablist" aria-label="길드 의뢰 · 장비 · 성장">
        <button role="tab" class="${ui.rpgTab === 'quests' ? 'on' : ''}" data-act="rpg-tab" data-tab="quests">의뢰</button>
        <button role="tab" class="${ui.rpgTab === 'gear' ? 'on' : ''}" data-act="rpg-tab" data-tab="gear">장비</button>
        <button role="tab" class="${ui.rpgTab === 'growth' ? 'on' : ''}" data-act="rpg-tab" data-tab="growth">성장</button>
      </div>` : ''}
      <button class="sw-icon sw-dr-close" data-act="close-drawer" aria-label="닫기">✕</button>
    </div>
    <div class="sw-dr-body">${body}</div>
    ${d === 'market' && ui.marketTab === 'goods' ? marketFoot(state, sv) : ''}`;
}

/* ───────────── 시장 ───────────── */
/** 화물을 가장 비싸게 사 줄 도시 — 예상 차익·평가액의 기준. */
function bestMarketFor(state) {
  let best = null;
  for (const c of C().cityOrder) {
    if (c === state.city) continue;
    let value = 0, gainGood = null, gainDiff = -Infinity;
    for (const g of C().goodOrder) {
      const est = Econ.estimatedSellPrice(state, c, g, ctx);
      value += est * (state.cargo[g] || 0);
      const diff = est - Econ.buyPrice(state, state.city, g, ctx);
      if (diff > gainDiff) { gainDiff = diff; gainGood = g; }
    }
    const score = value > 0 ? value + 0.001 : gainDiff;
    if (!best || score > best.score) best = { city: c, value, gainGood, gainDiff, score };
  }
  return best;
}

function goodsHtml(state, sv) {
  const rows = Econ.marketView(state, state.city, ctx);
  const best = bestMarketFor(state);
  const bestCity = best ? C().cities[best.city].name : '';
  const rowsHtml = rows.map((r) => {
    const maxB = Econ.maxBuy(state, state.city, r.good, ctx);
    const held = r.held;
    const est = best ? Econ.estimatedSellPrice(state, best.city, r.good, ctx) : 0;
    const profit = est - r.buy;
    const chg = r.change > 0.001 ? 'up' : r.change < -0.001 ? 'down' : 'flat';
    const tags = [
      r.rumor ? `소문 ${r.rumor === 'up' ? '▲' : '▼'}` : '',
      r.shock > 1.05 ? '충격' : '',
    ].filter(Boolean).join(' · ');
    return `<article class="sw-grow ${held ? 'is-held' : ''}" data-good="${r.good}">
      <div class="sw-grow-top">
        <span class="sw-grow-name">${esc(C().goods[r.good].name)}<em>${r.weight}칸</em>${tags ? `<i>${tags}</i>` : ''}</span>
        <span class="sw-grow-prices">
          <span>매입<b>${F.silverInt(r.buy)}</b></span>
          <span class="sell">매도<b>${F.silverInt(r.sell)}</b></span>
          <i class="${chg}">${F.pctChange(r.buy, r.ref)}</i>
        </span>
      </div>
      <div class="sw-grow-meta">
        <span class="sw-held">보유 ${held}</span>
        <span class="sw-profit">${best && Number.isFinite(profit) ? `${esc(bestCity)} <b>${profit >= 0 ? '+' : '−'}${F.silverInt(Math.abs(profit))}</b>/개` : '예상 시세 없음'}</span>
        ${held > 0 ? `<span class="sw-sellq" role="group" aria-label="${esc(C().goods[r.good].name)} 빠른 매도">
          <button data-act="quick" data-mode="sell" data-good="${r.good}" data-qty="1" aria-label="1개 매도">−1</button>
          <button data-act="quick" data-mode="sell" data-good="${r.good}" data-qty="5" aria-label="5개 매도">−5</button>
          <button data-act="quick" data-mode="sell" data-good="${r.good}" data-qty="max" aria-label="전량 매도">전량</button>
        </span>` : ''}
      </div>
      <div class="sw-grow-acts">
        <div class="sw-quick" role="group" aria-label="${esc(C().goods[r.good].name)} 빠른 매입">
          <button data-act="quick" data-mode="buy" data-good="${r.good}" data-qty="1" aria-label="1개 매입" ${maxB <= 0 ? 'disabled' : ''}>+1</button>
          <button data-act="quick" data-mode="buy" data-good="${r.good}" data-qty="5" aria-label="5개 매입" ${maxB <= 0 ? 'disabled' : ''}>+5</button>
          <button data-act="quick" data-mode="buy" data-good="${r.good}" data-qty="max" aria-label="최대 매입" ${maxB <= 0 ? 'disabled' : ''}>최대</button>
        </div>
        <button class="sw-big" data-act="sheet" data-mode="buy" data-good="${r.good}" ${maxB <= 0 ? 'disabled' : ''}>매입</button>
        <button class="sw-big sell" data-act="sheet" data-mode="sell" data-good="${r.good}" ${held <= 0 ? 'disabled' : ''}>매도</button>
      </div>
    </article>`;
  }).join('');
  return `
    <div class="sw-goods">${rowsHtml}</div>
    <p class="sw-goods-foot">매입가는 8% 스프레드 포함. 같은 도시에 같은 물건을 계속 팔면 값이 내려간다.</p>`;
}

function marketFoot(state, sv) {
  const best = bestMarketFor(state);
  return `<div class="sw-dr-foot">
    <span>적재</span>
    <span class="sw-loadbar"><u style="width:${Math.max(0, Math.min(100, sv.loadPct * 100))}%"></u></span>
    <b>${F.silver(sv.load)}/${sv.capacity}칸</b>
    ${best && best.value > 0 ? `<b class="sw-foot-val">${esc(C().cities[best.city].name)} 평가 ${F.silverInt(best.value)}</b>` : ''}
  </div>`;
}

function rumorsHtml(state) {
  if (!state.rumorShop.length) return `<p class="sw-muted">오늘은 소문상이 문을 닫았다. 다음 턴에 다시 오라.</p>`;
  return state.rumorShop.map((o) => {
    const promised = 1 + (o.promised - 1) * (1 - B().rumor.ripple);
    const isUp = o.dir === 'up';
    return `<article class="sw-rumor">
      <div class="sw-rumor-head">
        <span class="sw-wax ${isUp ? 'up' : 'down'}">${isUp ? '상승' : '하락'}</span>
        <b>${esc(C().cities[o.city].name)} · ${esc(C().goods[o.good].name)}</b>
        <em>예고 ${isUp ? '+' : '−'}${Math.abs((promised - 1) * 100).toFixed(0)}%</em>
      </div>
      <p class="sw-rumor-text">“${esc(o.text)}”</p>
      <div class="sw-rumor-meta">출처 · ${esc(o.source)} · 파문 −30% 반영</div>
      <div class="sw-rumor-btns">
        ${['gossip', 'info', 'fact'].map((g) => {
          const meta = Rumors.gradeMeta(g, B());
          const lock = Rumors.gradeLocked(state, g, B());
          return `<button class="sw-rb ${g}" data-act="rumor" data-offer="${o.id}" data-grade="${g}"
            ${lock || state.silver < meta.price ? 'disabled' : ''} title="${esc(lock || '정확도 ' + Math.round(meta.accuracy * 100) + '%')}">
            <b>${gradeName(g)}</b><span>${meta.price} · ${Math.round(meta.accuracy * 100)}%</span></button>`;
        }).join('')}
      </div>
    </article>`;
  }).join('') + `<p class="sw-fine">소문을 사면 소문상이 되판다 — 예고 변동폭이 30% 줄어든다. 정확도는 카드에 적혀 있다.</p>`;
}

/* ───────────── 도시 ───────────── */
function cityHtml(state, sv) {
  const city = C().cities[state.city];
  const contract = state.contract;
  const offers = state.offers || [];
  const last = state.ledger[state.ledger.length - 1];
  const rpg = Prog.rpgOf(state);
  const activeQ = rpg.activeQuests.length;
  const readyQ = rpg.activeQuests.filter((q) => q.done).length;
  const equippedN = Prog.equippedIds(state).length;
  const maxLv = Math.max(...Prog.CHAR_IDS.map((id) => Prog.levelOf(state, id)));
  return `
    <p class="sw-note">${esc(city.note)}</p>
    <p class="sw-smell">${esc(city.smell)}</p>
    <div class="sw-hr"></div>
    <div class="sw-card sw-dark sw-rpg-card">
      <div class="sw-card-head"><span>길드 모험</span><em>성장 · 장비 · 의뢰</em></div>
      <div class="sw-rpg-entry">
        <button class="sw-rpg-btn" data-act="rpg-open" data-tab="quests">${ICO.quest}<b>길드 의뢰</b><em>${readyQ ? '보상 ' + readyQ + '건' : activeQ ? '진행 ' + activeQ + '건' : '의뢰판'}</em></button>
        <button class="sw-rpg-btn" data-act="rpg-open" data-tab="gear">${ICO.shield}<b>장비 상점</b><em>${equippedN}/4 장착</em></button>
        <button class="sw-rpg-btn" data-act="rpg-open" data-tab="growth">${ICO.sword}<b>성장·스킬</b><em>최고 Lv.${maxLv}</em></button>
      </div>
    </div>
    <div class="sw-card sw-dark sw-abyss-card">
      <div class="sw-card-head"><span>심연의 규열</span><em>최고 ${DgRules.floorConfig(1) ? Math.max(DgRules.dungeonOf(state).bestFloor, 0) : 0}층 · 전설 ${DgRules.dungeonOf(state).legendary} · 강화석 ${DgRules.dungeonOf(state).stones}</em></div>
      <div class="sw-abyss-row">
        <button class="sw-abyss-enter" data-act="to-dungeon">🌀 거점 마을로 (RPG 메인)</button>
        <button class="sw-abyss-btn" data-act="dungeon-enter" data-floor="1">1층 지하묘지</button>
        <button class="sw-abyss-btn raid" data-act="dungeon-raid">3층 보스 레이드</button>
        <button class="sw-abyss-btn" data-act="open" data-drawer="abyss">심연 장비</button>
      </div>
    </div>
    ${contract ? activeContract(contract, state) : offers.map(offerCard).join('') || `<p class="sw-muted">이번 턴에는 계약 제안이 없다. 시장으로 나가라.</p>`}
    <div class="sw-card sw-dark">
      <div class="sw-card-head"><span>빚</span><em>${F.silverInt(state.debt)} 은화 남음</em></div>
      <div class="sw-debtbar"><i style="width:${Math.max(0, 100 - (state.debt / B().start.debt) * 100)}%"></i></div>
      <div class="sw-debt-actions">
        <button class="sw-btn sw-small" data-act="repay" data-amount="500" ${state.silver < 500 || state.debt <= 0 ? 'disabled' : ''}>500 상환</button>
        <button class="sw-btn sw-small" data-act="repay" data-amount="all" ${state.silver <= 0 || state.debt <= 0 ? 'disabled' : ''}>전액 상환</button>
      </div>
    </div>
    <div class="sw-card sw-dark">
      <div class="sw-card-head"><span>설비</span><em>4축 · 2단계</em></div>
      <div class="sw-upgrades">
        ${C().upgrades.map((u) => {
          const owned = state.upgrades.includes(u.id);
          const locked = u.need && !state.upgrades.includes(u.need);
          return `<div class="sw-up ${owned ? 'is-owned' : ''}">
            <div class="sw-up-l"><b>${esc(u.name)}</b><span>${esc(u.desc)}</span></div>
            ${owned ? `<em class="sw-owned">보유</em>` :
              `<button class="sw-btn sw-small" data-act="upgrade" data-id="${u.id}" ${locked || state.silver < u.cost ? 'disabled' : ''}>${F.silverInt(u.cost)}${locked ? ' · 잠금' : ''}</button>`}
          </div>`;
        }).join('')}
      </div>
    </div>
    <div class="sw-row2">
      <button class="sw-btn sw-primary" data-act="open" data-drawer="market">시장으로</button>
      <button class="sw-btn sw-ghost" data-act="rest">하루 묵기 · ${B().misc.perTrip}</button>
    </div>
    ${last ? `<div class="sw-lastline"><span>장부</span><p>${esc(last.line)}</p></div>` : ''}`;
}

function offerCard(o) {
  return `<article class="sw-card sw-parch">
    <div class="sw-card-head"><span>계약 제안</span><em>${esc(o.client.name)}</em></div>
    <p class="sw-quote">“${esc(o.client.line)}”</p>
    <dl class="sw-terms">
      <div><dt>품목</dt><dd>${esc(C().goods[o.good].name)} ${o.qty}단위</dd></div>
      <div><dt>도착</dt><dd>${esc(C().cities[o.city].name)}</dd></div>
      <div><dt>납기</dt><dd>${o.dueTurn}턴까지</dd></div>
      <div><dt>계약가</dt><dd>${F.silverInt(o.unitPrice)} 은화</dd></div>
      <div><dt>선지급</dt><dd>+${F.silverInt(o.advance)} 은화</dd></div>
    </dl>
    <button class="sw-btn sw-ink" data-act="accept" data-id="${o.id}">계약을 받는다</button>
    <p class="sw-fine">계약금 30% 선지급. 파기하면 계약가 전액을 물린다.</p>
  </article>`;
}

function activeContract(k, state) {
  const left = k.dueTurn - state.turn;
  const held = state.cargo[k.good] || 0;
  return `<article class="sw-card sw-parch">
    <div class="sw-card-head"><span>진행 중인 계약</span><em>${esc(k.client.name)}</em></div>
    <dl class="sw-terms">
      <div><dt>품목</dt><dd>${esc(C().goods[k.good].name)} ${k.qty}단위 <em class="${held >= k.qty ? 'sw-ok' : 'sw-warn'}">보유 ${held}</em></dd></div>
      <div><dt>도착</dt><dd>${esc(C().cities[k.city].name)}</dd></div>
      <div><dt>납기</dt><dd>${k.dueTurn}턴까지 · ${left >= 0 ? left + '턴 남음' : '지남'}</dd></div>
      <div><dt>계약가</dt><dd>${F.silverInt(k.unitPrice)} 은화</dd></div>
    </dl>
  </article>`;
}

/* ───────────── 목적지 · 항로 (돛을 펴라) ───────────── */
function routesFor(state, dest) {
  const list = C().routeOrder.slice();
  if (dest && Econ.isSeaPair(state.city, dest)) list.push('sea');
  return list;
}

function routeMeta(state, route, dest) {
  const R = B().route;
  const turns = Econ.routeTurnsFor(route, state.city, dest, B());
  const risk = route === 'sea' ? R.seaRisk : route === 'short' ? R.shortRisk : route === 'water' ? R.waterRisk : R.roadRisk;
  const toll = route === 'sea' ? R.seaToll : route === 'short' ? R.shortToll : route === 'water' ? R.waterToll : R.roadToll;
  return { turns, risk, toll };
}

function bestRumorFor(state, city) {
  let best = null;
  for (const r of state.rumors) {
    if (r.city !== city || r.expiresTurn < state.turn) continue;
    if (!best || Math.abs(r.promised - 1) > Math.abs(best.promised - 1)) best = r;
  }
  return best;
}

function sailHtml(state, sv) {
  const dest = state.dest;
  const cities = C().cityOrder.filter((c) => c !== state.city);
  const waterClosed = Econ.seasonKey(state.turn, B()) === 'winter';
  const cardFor = (c) => {
    const m = routeMeta(state, 'road', c);
    const rumor = bestRumorFor(state, c);
    const contractHere = state.contract && state.contract.city === c;
    const sea = Econ.isSeaPair(state.city, c);
    return `<button class="sw-destcard ${dest === c ? 'on' : ''}" data-act="dest" data-city="${c}">
      ${contractHere ? '<em class="sw-de-tag">계약</em>' : ''}
      <b>${esc(C().cities[c].name)}</b>
      <span class="sw-de-ep">${esc(C().cities[c].epithet)}</span>
      <span class="sw-de-meta">
        <em>${m.turns}턴</em>
        <em class="${m.risk >= 0.25 ? 'warn' : ''}">위험 ${Math.round(m.risk * 100)}%</em>
        ${sea ? '<em class="good">해상 1턴</em>' : ''}
      </span>
      <span class="sw-de-rumor">${rumor
        ? `${esc(C().goods[rumor.good].name)} <b>${rumor.dir === 'up' ? '▲' : '▼'} ${Math.abs((rumor.promised - 1) * 100).toFixed(0)}%</b> 소문`
        : '소문 없음 · 값은 도착해야 안다'}</span>
    </button>`;
  };

  if (!dest) {
    return `
      <div class="sw-block-head"><h3>어디로</h3><span>${esc(C().cities[state.city].name)}에서</span></div>
      <div class="sw-destgrid">${cities.map(cardFor).join('')}</div>
      <p class="sw-de-empty">도시 카드나 3D 대륙의 도시 핀을 누르면 항로·턴수·위험도가 열린다.</p>`;
  }

  const routes = routesFor(state, dest);
  const load = Econ.cargoWeight(state, B(), ui.route);
  const over = load > sv.capacity + 1e-9;
  const metas = routes.map((r) => ({ r, m: routeMeta(state, r, dest) }));
  const est = C().goodOrder
    .map((g) => ({ g, now: Econ.buyPrice(state, state.city, g, ctx), at: Econ.estimatedSellPrice(state, dest, g, ctx) }))
    .map((x) => ({ ...x, gap: x.at - x.now }))
    .sort((a, b) => b.gap - a.gap)
    .slice(0, 3);
  const destStrip = `<div class="sw-deststrip">${cities.map((c) => {
    const m = routeMeta(state, 'road', c);
    const rumor = bestRumorFor(state, c);
    const contractHere = state.contract && state.contract.city === c;
    return `<button class="sw-dpill ${dest === c ? 'on' : ''}" data-act="dest" data-city="${c}" aria-label="${esc(C().cities[c].name)}">
      <b>${esc(C().cities[c].name)}</b><span>${m.turns}턴${contractHere ? ' · 계약' : ''}${rumor ? ` · ${C().goods[rumor.good].name}${rumor.dir === 'up' ? '▲' : '▼'}` : ''}</span>
    </button>`;
  }).join('')}</div>`;
  return `
    ${destStrip}
    <div class="sw-block-head"><h3>어느 길로</h3><span>${Econ.isSeaPair(state.city, dest) ? '바다를 건너면 한 계절' : '세 길 모두 1턴'}</span></div>
    <div class="sw-routechips">
      ${metas.map(({ r, m }) => {
        const dis = (r === 'water' && waterClosed) || (r === 'sea' && over);
        return `<button class="sw-rchip ${ui.route === r ? 'on' : ''} ${r === 'sea' ? 'sea' : ''}" data-act="route" data-route="${r}" ${dis ? 'disabled' : ''}>
          <b>${esc(C().routes[r].name)}</b>
          <span>${m.turns}턴 · 위험 ${Math.round(m.risk * 100)}%${r === 'water' && waterClosed ? ' · 겨울 폐쇄' : ''}</span>
        </button>`;
      }).join('')}
    </div>
    ${ui.route === 'sea' ? `<p class="sw-sailnote">${esc(C().routes.sea.note)}</p>` : ''}
    <div class="sw-block-head"><h3>호위</h3><span>유지비는 도착 정산</span></div>
    <div class="sw-escortchips">
      ${[[0, '호위 없음', '손실 100%'], [1, '용병 3인', '손실 50% · ' + B().escort.mercCost], [2, '기병 포함', '손실 25% · ' + B().escort.cavalryCost]].map(([lv, name, note]) => `
        <button class="sw-echip ${ui.escort === lv ? 'on' : ''}" data-act="escort" data-level="${lv}">${name}<span>${note}</span></button>`).join('')}
    </div>
    <div class="sw-block-head"><h3>${esc(C().cities[dest].name)} 예상</h3><span>도착해야 실제 값</span></div>
    <div class="sw-estchips">
      ${est.map((x) => `<span>${esc(C().goods[x.g].name)} <b>${F.silverInt(x.at)}</b> <em style="font-style:normal;color:${x.gap >= 0 ? '#8FA98B' : '#D9786B'}">${x.gap >= 0 ? '+' : '−'}${F.silverInt(Math.abs(x.gap))}</em></span>`).join('')}
    </div>
    <div class="sw-sailcta">
      <span class="sw-cta-sum">적재 <b>${F.silver(load)}/${sv.capacity}칸</b><br>${esc(C().routes[ui.route].name)} · ${Econ.routeTurnsFor(ui.route, state.city, dest, B())}턴 · 호위비 ${Econ.escortCost(ui.escort, B())} 은화</span>
      <button class="sw-sail-btn" data-act="depart" ${over ? 'disabled' : ''}>${over ? '적재 초과' : ui.route === 'sea' ? '돛을 펴라' : '마차를 몬다'}</button>
    </div>`;
}

/* ───────────── 이동 이벤트 ───────────── */
function eventStage(state) {
  const kind = state.event.kind || 'road';
  const kicker = kind === 'ambush' ? '매복 구간 · 세 갈래의 답' : kind === 'sea' ? '해상 사건' : '이동 중 이벤트';
  const T = B().tactic;
  const strong = state.awe >= T.chargeAwe || state.escort >= T.chargeEscort;
  return `<article class="sw-eventbar ${kind === 'ambush' ? 'sw-ambush' : ''}">
    <div class="sw-ev-head"><span class="sw-kicker">${kicker}</span><h2>${esc(state.event.title)}</h2></div>
    <p class="sw-scene">${esc(state.event.scene)}</p>
    <div class="sw-ev-choices">
      ${state.event.choices.map((c) => {
        const tactic = c.effects && c.effects.tactic;
        const toll = tactic === 'toll' ? (c.effects.tacticSilver != null ? c.effects.tacticSilver : T.tollSilver) : 0;
        const poor = tactic === 'toll' && state.silver < toll;
        // 카드의 숫자는 밸런스(B)에서 직접 계산한다 — CSV를 고치면 카드도 같이 움직인다.
        const sub = tactic === 'charge' ? `위압 ${T.chargeAwe} 이상·기병 호위면 피해 없이 전리품`
          : tactic === 'bait' ? `화물 ${Math.round(T.baitLoss * 100)}%를 길에 던진다`
          : tactic === 'toll' ? `은화 ${toll}`
          : c.sub;
        const after = tactic === 'charge' ? `약하면 화물 ${Math.round(T.chargeFailLoss * 100)}%를 잃는다`
          : tactic === 'bait' ? '은화도 신뢰도 잃지 않는다'
          : tactic === 'toll' ? '장부에 한 줄, 명성은 그대로'
          : c.after;
        const hint = tactic === 'charge'
          ? (strong ? '<span class="sw-choice-hint ok">돌격 우세 — 위압 ' + state.awe + '</span>' : '<span class="sw-choice-hint">위압 ' + T.chargeAwe + ' 또는 기병 호위 필요</span>')
          : tactic === 'bait' ? '<span class="sw-choice-hint">화물을 버리고 명성을 지킨다</span>'
          : tactic === 'toll' ? `<span class="sw-choice-hint ${poor ? 'warn' : ''}">${poor ? '은화 부족' : '은화 ' + toll + ' 보유'}</span>` : '';
        return `<button class="sw-choice ${tactic ? 'sw-tactic' : ''}" data-act="event" data-choice="${c.id}" ${poor ? 'disabled' : ''}>
          <span class="sw-choice-top"><b>${esc(c.label)}</b></span>
          <span class="sw-choice-sub">${esc(sub)}</span>
          ${after ? `<span class="sw-after">${esc(after)}</span>` : ''}
          ${hint}
        </button>`;
      }).join('')}
    </div>
    ${canFightEvent(state.event) ? `<button class="sw-fight-btn" data-act="fight">${ICO.sword}<b>직접 맞선다 — 턴제 전투</b><em>전리품 · 의뢰 진행 · 전술 후퇴 가능</em></button>` : ''}
    ${canFightEvent(state.event) ? `<button class="sw-fight-btn sw-fight-dungeon" data-act="event-dungeon">${ICO.sword}<b>심연 던전으로 맞선다 — 3D 실시간</b><em>파티 레이드 · 전설 빛기둥 · 스킬 4종</em></button>` : ''}
  </article>`;
}

/* ───────────── 도착 딜레마 ───────────── */
function dilemmaStage(state) {
  const contract = state.contract && state.contract.city === state.city ? state.contract : null;
  const choices = [];
  if (contract) for (const c of ['contract', 'delay', 'break']) choices.push({ id: c, q: Econ.quoteSettlement(state, ctx, c) });
  choices.push({ id: 'greed', q: Econ.quoteSettlement(state, ctx, 'greed') });
  choices.push({ id: 'spot', q: Econ.quoteSettlement(state, ctx, 'spot') });
  return `<article class="sw-dilemma">
    <div class="sw-dl-head">
      <span class="sw-kicker">도착 · ${esc(C().cities[state.city].name)}</span>
      <h2>${contract ? '약속이 기다린다. 시장은 더 준다.' : '약속은 없다. 시장만 있다.'}</h2>
    </div>
    <div class="sw-dl-grid">
      ${choices.map(({ id, q }) => choiceCard(id, q, state)).join('')}
    </div>
    <p class="sw-fine">후과는 회색 글씨로 적혀 있다. 이 게임은 청구서를 숨기지 않는다.</p>
  </article>`;
}

function choiceCard(id, q, state) {
  const disabled = !q.ok;
  const after = {
    contract: `신뢰 +${B().rep.trustContract} · 다음 계약 물량 증가`,
    delay: `신뢰 ${B().rep.trustDelay} · 위약금 ${Math.round(B().contract.delayPenalty * 100)}%`,
    greed: `신뢰 ${B().rep.trustGreed} · 위압 +${B().rep.aweGreed} · ${B().greed.grudgeTurns}턴 탐욕`,
    break: `신뢰 ${B().rep.trustBreak} · 위압 +${B().rep.aweBreak} · 계약가 100% 위약금`,
    spot: '명성 변화 없음',
  }[id];
  return `<button class="sw-choice ${id === 'greed' ? 'sw-danger' : ''}" data-act="settle" data-choice="${id}" ${disabled ? 'disabled' : ''}>
    <span class="sw-choice-top"><b>${choiceName(id)}</b><em>${disabled ? '' : F.signedInt(q.net)}</em></span>
    <span class="sw-choice-sub">${disabled ? esc(q.reason || '') : after}</span>
  </button>`;
}

function receiptStage(state) {
  const r = state.settleResult;
  return `<article class="sw-receipt">
    <div class="sw-rc-head">
      <span class="sw-kicker">정산 · ${esc(C().cities[state.city].name)}</span>
      <h2>${r.net >= 0 ? '이번 턴의 몫' : '이번 턴의 청구서'}</h2>
      <div class="sw-rc-num"><b>${F.signedInt(r.net)}</b><span>은화 ${r.net >= 0 ? '순이익' : '손실'}</span></div>
    </div>
    <dl class="sw-rc-lines">
      <div><dt>매출</dt><dd>+${F.silverInt(r.revenue)}</dd></div>
      <div><dt>통행세</dt><dd>−${F.silverInt(r.toll)}</dd></div>
      <div><dt>호위</dt><dd>−${F.silverInt(r.escortFee)}</dd></div>
      <div><dt>잡비</dt><dd>−${F.silverInt(r.misc)}</dd></div>
      ${r.penalty ? `<div class="sw-pen"><dt>위약금</dt><dd>−${F.silverInt(r.penalty)}</dd></div>` : ''}
      ${r.bulkBonus > 0 ? `<div class="sw-rc-bulk"><dt>대량 수송 (${r.unitsSold}단위)</dt><dd>+${Math.round(r.bulkBonus * 100)}%</dd></div>` : ''}
      <div class="sw-rc-line"><dt>장부</dt><dd>${esc(r.line)}</dd></div>
    </dl>
    <div class="sw-rc-foot"><span>은화</span><b>${F.silverInt(r.silverBefore)} → ${F.silverInt(r.silverAfter)}</b></div>
    <button class="sw-btn sw-primary" data-act="next-turn">다음 턴</button>
  </article>`;
}

function endingStage(state) {
  const e = state.ending || { title: '끝', body: '' };
  const v = e.verdict || null;
  const settles = state.ledger.filter((l) => l.kind === 'settle');
  const best = [...settles].sort((a, b) => b.net - a.net).slice(0, 2);
  const worst = [...settles].sort((a, b) => a.net - b.net).slice(0, 2);
  const lines = v && v.lines ? v.lines : [];
  return `<div class="sw-endwrap"><article class="sw-ending sw-verdict">
    <header class="sw-verdict-head">
      <span class="sw-kicker">${esc(v ? v.kicker : 'CHAPTER I · CLOSED')}</span>
      <h1>${esc(v ? v.heading : e.title)}</h1>
      <p class="sw-verdict-case">${esc(e.title)} · ${esc(e.body)}</p>
    </header>
    <div class="sw-verdict-main">
      <div class="sw-verdict-col">
        ${v ? `<div class="sw-title-chip">
          <span>칭호</span><strong>${esc(v.titleName)}</strong><i>${esc(v.titleLine)}</i>
        </div>
        <p class="sw-verdict-lede">${esc(v.lede)}</p>
        <ol class="sw-verdict-list">
          ${lines.map((l, i) => `<li class="sw-vl-${esc(l.kind)}" style="animation-delay:${(0.25 + i * 0.14).toFixed(2)}s">
            <span class="sw-vl-turn">${l.turn ? '턴 ' + String(l.turn).padStart(2, '0') : '—'}</span>
            <span class="sw-vl-text">${esc(l.text)}</span>
          </li>`).join('') || '<li class="sw-muted">남은 결정이 없다. 장부는 비어 있다.</li>'}
        </ol>` : ''}
      </div>
      <aside class="sw-verdict-side">
        <div class="sw-ending-stats">
          <div><span>턴</span><b>${Math.min(15, state.turn)}</b></div>
          <div><span>은화</span><b>${F.silverInt(state.silver)}</b></div>
          <div><span>신뢰</span><b>${state.trust}</b></div>
          <div><span>위압</span><b>${state.awe}</b></div>
          <div><span>남은 빚</span><b>${F.silverInt(state.debt)}</b></div>
        </div>
        <div class="sw-verdict-picks">
          <h3>가장 큰 이익</h3>
          ${best.map((l) => `<p><b>${F.signedInt(l.net)}</b> ${esc(l.line)}</p>`).join('') || '<p class="sw-muted">기록 없음</p>'}
          <h3>가장 아픈 청구서</h3>
          ${worst.map((l) => `<p><b class="sw-neg">${F.signedInt(l.net)}</b> ${esc(l.line)}</p>`).join('') || '<p class="sw-muted">기록 없음</p>'}
        </div>
        <button class="sw-btn sw-primary" data-act="restart">새 장부를 연다</button>
      </aside>
    </div>
  </article></div>`;
}

/* ───────────── 장부 · 시트 ───────────── */
function ledgerHtml(state) {
  return `<p class="sw-fine">${state.ledger.length}줄 · 모든 결정은 한 줄로 남는다.</p>
    <ol class="sw-ledger-list">
      ${state.ledger.slice().reverse().map((l) => `<li class="sw-lg-${l.kind}"><span>${esc(l.line)}</span>${l.net ? `<em>${F.signedInt(l.net)}</em>` : ''}</li>`).join('')}
    </ol>`;
}

function sheetHtml(state) {
  if (ui.sheet.mode === 'help') return helpHtml(state);
  const { mode, good } = ui.sheet;
  const held = state.cargo[good] || 0;
  const unit = mode === 'buy' ? Econ.buyPrice(state, state.city, good, ctx) : Econ.sellPrice(state, state.city, good, ctx);
  const max = mode === 'buy' ? Econ.maxBuy(state, state.city, good, ctx) : held;
  const qty = Math.max(1, Math.min(ui.qty, Math.max(1, max)));
  return `<div class="sw-sheet-back" data-act="sheet-close"></div>
    <div class="sw-sheet-card">
      <div class="sw-sheet-head"><b>${esc(C().goods[good].name)} ${mode === 'buy' ? '매입' : '매도'}</b><button data-act="sheet-close" aria-label="닫기">✕</button></div>
      <div class="sw-sheet-price">단가 ${F.silverInt(unit)} 은화 · 보유 ${held} · ${mode === 'buy' ? '남은 칸 ' + F.silver(Econ.maxLoadable(state, state.city, good, ctx)) : '매도 가능 ' + held}</div>
      <div class="sw-qty">
        <button data-act="qty" data-delta="-5">−5</button><button data-act="qty" data-delta="-1">−</button>
        <b>${qty}</b>
        <button data-act="qty" data-delta="1">+</button><button data-act="qty" data-delta="5">+5</button><button data-act="qty" data-delta="max">최대</button>
      </div>
      <div class="sw-sheet-total"><span>합계</span><b>${F.silverInt(unit * qty)} 은화</b></div>
      <button class="sw-btn ${mode === 'buy' ? 'sw-primary' : 'sw-ink'}" data-act="sheet-ok" ${max <= 0 ? 'disabled' : ''}>${mode === 'buy' ? '매입한다' : '매도한다'}</button>
    </div>`;
}

function helpHtml(state) {
  return `<div class="sw-sheet-back" data-act="sheet-close"></div>
    <div class="sw-sheet-card sw-help">
      <div class="sw-sheet-head"><b>조작법</b><button data-act="sheet-close" aria-label="닫기">✕</button></div>
      <ul class="sw-help-list">
        <li><b>이동 · 공격</b><span>WASD/방향키 또는 좌하단 조이스틱 · Space/공격 버튼 · 클릭 이동.</span></li>
        <li><b>스킬 · 물약</b><span>1~4 클래스 스킬 · Q 체력 물약 · E 마나 물약 · Shift/Space 구르기 회피.</span></li>
        <li><b>장비 · 길드 · 제작</b><span>상단 [장비 B] · [동료] · [길드] · [제작] · [연대기] 탭. 거점 시설을 직접 눌러도 열린다.</span></li>
        <li><b>액트 지도</b><span>상단 🗺️ 액트 지도 — 디아블로2식 웨이포인트(Act I~IV)를 눌러 즉시 출정.</span></li>
        <li><b>화면</b><span>가로 모드를 권장합니다. 세로이면 회전 안내가 뜨고, 전체화면 시 가로 고정을 시도합니다.</span></li>
      </ul>
      <div class="sw-gemini" id="heroBox">
        <div class="sw-gemini-head"><b>⚔ 주인공 클래스 · 성별</b><em>4직업(전사·마법사·도적·궁수) · 남/여 2.5D 스프라이트</em></div>
        <div class="sw-hero-class sw-hero-class-mini">
          ${DgRules.HERO_CLASS_ORDER.map((id) => { const c = DgRules.HERO_CLASSES[id]; const cur = (state.rpg && state.rpg.heroClass) || 'warrior'; return `<button class="sw-class-card ${cur === id ? 'on' : ''}" data-act="hero-class" data-class="${id}"><i>${c.icon}</i><b>${esc(c.name)}</b><em>${esc(c.role)}</em></button>`; }).join('')}
        </div>
        <div class="sw-hero-gender">
          <span class="sw-gender-lbl">성별</span>
          <button class="sw-gender-btn ${((state.rpg && state.rpg.heroGender) || 'M') === 'M' ? 'on' : ''}" data-act="hero-gender" data-gender="M">♂ 남성</button>
          <button class="sw-gender-btn ${((state.rpg && state.rpg.heroGender) || 'M') === 'F' ? 'on' : ''}" data-act="hero-gender" data-gender="F">♀ 여성</button>
        </div>
      </div>
      <div class="sw-gemini" id="displayBox">
        <div class="sw-gemini-head"><b>⛶ 화면 · 전체화면</b><em>아이폰은 홈 화면에 추가하면 진짜 전체화면</em></div>
        <div class="sw-gemini-row">
          <button class="sw-btn sw-small sw-primary" data-act="fullscreen">⛶ 전체화면 전환</button>
        </div>
        <p class="sw-fine sw-gemini-notice"><b>📱 아이폰 전체화면 안내</b> — Safari 공유 → 홈 화면에 추가 시 주소창 없는 진짜 전체화면(가로 고정 · 노치/다이내믹 아일랜드 안전여백 자동)으로 실행됩니다. 안드로이드 Chrome·데스크톱은 위 버튼으로 전체화면을 켜고 끌 수 있습니다.</p>
        <span class="sw-gemini-msg" id="fsMsg">${document.fullscreenElement ? '전체화면 사용 중' : ''}</span>
      </div>
      <button class="sw-btn sw-ink" data-act="mute">소리 ${state.settings.sfx ? '끄기' : '켜기'}</button>
      <div class="sw-gemini" id="geminiBox">
        <div class="sw-gemini-head"><b>✦ Gemini BYOK — 동료 대사</b><em>${Banter.hasKey() ? '연결됨 · ' + esc(Banter.maskKey(Banter.getKey())) + ' (이 탭 메모리)' : '미연결 — 로컬 전술 대사 사용 중'}</em></div>
        <p class="sw-fine sw-gemini-notice"><b>⚠ 외부(Google Gemini)로 프롬프트가 전송되며 API 요금이 발생할 수 있고, 새로고침 시 키가 초기화됩니다.</b><br>키는 사용자가 직접 저장을 누른 현재 탭의 JS 메모리에만 머물며 브라우저 저장소에는 아무것도 남기지 않습니다. 키가 없으면 외부 네트워크 호출은 0회이고 오프라인·할당량 초과·타임아웃 시 즉시 로컬 대사로 폴백합니다.</p>
        <div class="sw-gemini-row">
          <input type="password" id="geminiKeyInput" class="sw-gemini-input" autocomplete="off" spellcheck="false" placeholder="${Banter.hasKey() ? '연결됨: ' + esc(Banter.maskKey(Banter.getKey())) + ' — 새 키로 교체' : 'Gemini API 키 붙여넣기 (AIza…)'}" aria-label="Gemini API 키" />
          <button class="sw-btn sw-small sw-primary" data-act="gemini-save" data-gemini-optin="1">키 켜고 저장</button>
          <button class="sw-btn sw-small sw-ghost" data-act="gemini-clear">끄기 · 삭제</button>
        </div>
        <span class="sw-gemini-msg" id="geminiMsg"></span>
      </div>
    </div>`;
}

/* ───────────── 길드 의뢰 · 장비 · 성장 · 전투 (풀 RPG) ───────────── */
const QUEST_TYPE_LABEL = { bounty: '현상수배', ruin: '유적 탐사', escort: '호위' };
const QUEST_TYPE_ICO = { bounty: ICO.sword, ruin: ICO.compass, escort: ICO.shield };
const GRADE_NAME = { common: '입문', fine: '정예', rare: '희귀', relic: '전설' };
const SLOT_NAME = { weapon: '무기', armor: '방어구', wagon: '마차 파츠', relic: '유물' };
const STAT_NAME = { atk: '공격', def: '방어', cargo: '적재', speed: '속도', luck: '운', trust: '신뢰', awe: '위압' };

function effText(effects) {
  const parts = Object.entries(effects || {}).map(([k, v]) => `${STAT_NAME[k] || k} ${v > 0 ? '+' : ''}${v}`);
  return parts.length ? parts.join(' · ') : '없음';
}

/** 도시 드로어의 심연 장비 요약 — 장착·해제·분해를 여기서도 할 수 있다(엔진은 같은 fsm 인텐트). */
function abyssHtml(state) {
  const dg = DgRules.dungeonOf(state);
  const ps = DgRules.playerStats(state);
  const inv = dg.inventory || [];
  const slots = DgRules.DUNGEON_SLOTS.map((slot) => {
    const eq = DgRules.equippedItemFor(dg, slot);
    return `<div class="sw-gearslot ${eq ? 'on' : ''}"><span class="sw-gs-slot">${DgRules.SLOT_LABEL[slot]}</span><b>${eq ? esc(eq.item.name) : '빈 슬롯'}</b>${eq ? `<button class="sw-gs-off" data-act="abyss-unequip" data-slot="${slot}">해제</button>` : ''}</div>`;
  }).join('');
  const rows = inv.map((inst) => {
    const item = DgRules.gearOfInstance(inst);
    if (!item) return '';
    const eq = DgRules.isEquippedUid(dg, inst.uid);
    const sv = DgRules.salvageValue(item);
    const stats = Object.entries(item.stats).map(([k, v]) => `${DgRules.SLOT_LABEL[item.slot] ? k.toUpperCase() + ' +' + (k === 'crit' ? Math.round(v * 100) + '%' : v) : ''}`).join(' · ');
    return `<article class="sw-grow ${eq ? 'is-held' : ''}" data-uid="${inst.uid}">
      <div class="sw-grow-top"><span class="sw-grow-name">${esc(item.name)}${inst.lv ? ' +' + inst.lv : ''}<em>${DgRules.SLOT_LABEL[item.slot]}</em><i>${DgRules.GRADE_LABEL[item.grade]}${item.muse ? ' · ' + esc(item.rarity) : ''}${eq ? ' · 장착 중' : ''}</i></span><span class="sw-grow-prices"><span>효과<b>${stats}</b></span></span></div>
      <div class="sw-gear-acts">${eq ? `<button class="sw-gbtn" data-act="abyss-unequip" data-slot="${item.slot}">해제</button>` : `<button class="sw-gbtn" data-act="abyss-equip" data-uid="${inst.uid}">장착</button>`}${eq ? '' : `<button class="sw-gbtn sell" data-act="abyss-salvage" data-uid="${inst.uid}">분해 +${sv.silver} 은화 · 강화석 +${sv.stones}</button>`}</div>
    </article>`;
  }).join('') || '<p class="sw-muted">심연에서 주운 장비가 아직 없다.</p>';
  return `<div class="sw-gear">
    <div class="sw-card sw-dark sw-gear-sum"><div class="sw-card-head"><span>심연 장비 현황</span><em>최고 ${dg.bestFloor}층 · 전설 ${dg.legendary} · 강화석 ${dg.stones}</em></div>
      <div class="sw-gearslots">${slots}</div>
      <p class="sw-fine">공격 ${ps.atk} · 방어 ${ps.def} · 생명력 ${ps.maxHp} · 마나 ${ps.maxMp} · 치명타 ${Math.round(ps.crit * 100)}% — 심연 장비가 던전 전투에 그대로 반영된다.</p>
      <button class="sw-btn sw-small sw-primary" data-act="to-dungeon">🌀 거점 마을 대장간에서 정비</button>
    </div>
    <div class="sw-goods">${rows}</div>
  </div>`;
}

function questsHtml(state) {
  const rpg = Prog.rpgOf(state);
  const city = state.city;
  const activeHtml = rpg.activeQuests.map((inst) => {
    const quest = Quests.getQuest(inst.questId);
    if (!quest) return '';
    const count = inst.progress ? inst.progress.count : 0;
    const pct = Math.min(100, Math.round((count / Math.max(1, quest.target)) * 100));
    const done = Quests.evaluateQuest(quest, { count }).done;
    const canFight = !done && quest.type !== 'escort';
    const acts = done
      ? `<button class="sw-btn sw-small sw-q-claim" data-act="quest-claim" data-inst="${esc(inst.instanceId)}">보상 받기 · +${Quests.cappedReward(quest)} 은화</button>`
      : canFight
        ? `<button class="sw-btn sw-small ${quest.type === 'ruin' ? 'sw-primary' : ''}" data-act="quest-dungeon" data-inst="${esc(inst.instanceId)}">${quest.type === 'ruin' ? '탐사 출동 — 심연 던전' : '소탕 출동 — 심연 던전'}</button>
           <button class="sw-btn sw-small sw-ghost" data-act="quest-fight" data-inst="${esc(inst.instanceId)}">턴제 전투</button>`
        : `<button class="sw-btn sw-small" data-act="quest-go" data-city="${esc(quest.dest)}">${esc(C().cities[quest.dest].name)}로 출발</button>`;
    return `<article class="sw-qcard ${done ? 'is-done' : ''}" data-inst="${esc(inst.instanceId)}">
      <div class="sw-q-top"><span class="sw-q-type">${QUEST_TYPE_ICO[quest.type] || ''}${QUEST_TYPE_LABEL[quest.type] || quest.type}</span><b>${esc(quest.name)}</b><em>${esc(C().cities[quest.city].name)}</em></div>
      <div class="sw-q-prog"><span class="sw-loadbar"><u style="width:${pct}%"></u></span><b>${count}/${quest.target}</b></div>
      <div class="sw-q-acts">${acts}</div>
    </article>`;
  }).join('');

  const accCtx = Prog.questAcceptCtx(state);
  const full = rpg.activeQuests.length >= Prog.MAX_ACTIVE_QUESTS;
  const listHtml = Quests.questsInCity(city).map((quest) => {
    const inst = rpg.activeQuests.find((q) => q.questId === quest.id) || null;
    const acc = Quests.canAccept(quest, accCtx);
    const last = rpg.lastCompletedTurnByQuest[quest.id];
    const cdLeft = typeof last === 'number' ? Math.max(0, last + quest.repeatCooldown - state.turn) : 0;
    const poor = state.silver < quest.cost;
    let btn;
    if (inst) btn = `<button class="sw-btn sw-small" disabled>${inst.done ? '보상 수령 대기' : '수행 중'}</button>`;
    else if (full) btn = `<button class="sw-btn sw-small" disabled>의뢰 최대 ${Prog.MAX_ACTIVE_QUESTS}건</button>`;
    else if (!acc.ok) btn = `<button class="sw-btn sw-small" disabled>${acc.reason === 'cooldown' ? '쿨다운 ' + cdLeft + '턴' : acc.reason === 'trust' ? '신뢰 ' + quest.req.trust + ' 필요' : acc.reason === 'awe' ? '위압 ' + quest.req.awe + ' 필요' : '수락 불가'}</button>`;
    else btn = `<button class="sw-btn sw-small sw-ink" data-act="quest-accept" data-quest="${quest.id}" ${poor ? 'disabled' : ''}>${poor ? '착수금 부족' : '수락 · 착수금 ' + quest.cost}</button>`;
    const goal = quest.type === 'escort' ? `${esc(C().cities[quest.dest].name)} 도착` : `목표 ${quest.target}${quest.type === 'bounty' ? '체' : '단계'} · ${quest.type === 'ruin' ? '유적 탐사' : '소탕'}`;
    return `<article class="sw-qcard" data-quest="${quest.id}">
      <div class="sw-q-top"><span class="sw-q-type">${QUEST_TYPE_ICO[quest.type] || ''}${QUEST_TYPE_LABEL[quest.type] || quest.type}</span><b>${esc(quest.name)}</b></div>
      <p class="sw-q-meta">${goal} · ${quest.turns}턴 · 순보상 <b>+${Quests.cappedReward(quest) - quest.cost}</b> 은화 · 신뢰 +${quest.trust}${quest.awe ? ' · 위압 +' + quest.awe : ''}${quest.req.trust ? ' · 신뢰 ' + quest.req.trust + ' 이상' : ''}</p>
      <div class="sw-q-acts">${btn}</div>
    </article>`;
  }).join('') || '<p class="sw-muted">이 도시 길드에는 오늘 의뢰가 없다.</p>';

  return `<div class="sw-q-list">
    ${activeHtml ? `<h3 class="sw-q-h">수행 중인 의뢰</h3>${activeHtml}` : ''}
    <h3 class="sw-q-h">${esc(C().cities[city].name)} 길드 의뢰판</h3>
    ${listHtml}
    <p class="sw-fine">의뢰 보상은 은화 · 신뢰 · 위압이며 신뢰·위압 합계는 160을 넘지 않는다. 반복 의뢰는 완료 후 쿨다운, 동시 수행은 ${Prog.MAX_ACTIVE_QUESTS}건까지.</p>
  </div>`;
}

function gearHtml(state) {
  const rpg = Prog.rpgOf(state);
  const coef = Prog.cityShopCoef(state.city);
  const trust = Prog.shopTrust(state);
  const gs = Prog.equippedStats(state);
  const slotsHtml = Prog.equippedList(state).map(({ slot, item }) => `<div class="sw-gearslot ${item ? 'on' : ''}">
      <span class="sw-gs-slot">${SLOT_NAME[slot]}</span>
      <b>${item ? esc(item.name) : '빈 슬롯'}</b>
      ${item ? `<button class="sw-gs-off" data-act="gear-equip" data-item="${item.id}">해제</button>` : ''}
    </div>`).join('');
  const rows = Gear.GEAR_ITEMS.map((it) => {
    const price = Gear.shopPrice(it, { cityCoef: coef, trust });
    const sell = Gear.sellPrice(it);
    const owned = Prog.gearCount(state, it.id);
    const equipped = rpg.equipped[it.slot] === it.id;
    const canBuy = state.silver >= price;
    const acts = [
      equipped
        ? `<button class="sw-gbtn on" data-act="gear-equip" data-item="${it.id}">장착 중</button>`
        : owned > 0 ? `<button class="sw-gbtn" data-act="gear-equip" data-item="${it.id}">장착</button>` : '',
      `<button class="sw-gbtn buy" data-act="gear-buy" data-item="${it.id}" ${canBuy ? '' : 'disabled'}>${price} 은화 구매</button>`,
      owned > 0 && !equipped ? `<button class="sw-gbtn sell" data-act="gear-sell" data-item="${it.id}">되팔기 +${sell}</button>` : '',
    ].filter(Boolean).join('');
    return `<article class="sw-grow sw-gear-row ${equipped ? 'is-held' : ''}" data-item="${it.id}">
      <div class="sw-grow-top"><span class="sw-grow-name">${esc(it.name)}<em>${SLOT_NAME[it.slot]}</em><i>${GRADE_NAME[it.grade]}${owned ? ' · 보유 ' + owned : ''}</i></span><span class="sw-grow-prices"><span>효과<b>${effText(it.effects)}</b></span></span></div>
      <div class="sw-gear-acts">${acts}</div>
    </article>`;
  }).join('');
  return `<div class="sw-gear">
    <div class="sw-card sw-dark sw-gear-sum">
      <div class="sw-card-head"><span>장착 현황</span><em>${esc(effText(gs))}</em></div>
      <div class="sw-gearslots">${slotsHtml}</div>
      <p class="sw-fine">스킬·장비 반영: 매입 ×${Prog.buyPriceMult(state).toFixed(2)} · 매도 ×${Prog.sellPriceMult(state).toFixed(2)} · 적재 +${Prog.capacityBonus(state)}칸 · 드롭 운 +${Prog.lootLuck(state)}</p>
    </div>
    <div class="sw-goods">${rows}</div>
    <p class="sw-fine">되팔기는 구매가의 40% — 어떤 도시·신뢰 조합에서도 되팔기로 이득을 볼 수 없다. 입문 장비는 기본 무역 1~2회 순익 수준.</p>
  </div>`;
}

function growthHtml(state) {
  const pMeta = Partner.PARTNERS;
  const cards = Prog.CHAR_IDS.map((id) => {
    const p = pMeta[id];
    const pr = Prog.xpProgress(Prog.xpOf(state, id));
    const aff = Prog.affinityOf(state, id);
    const skills = Prog.skillsOf(state, id).map((sk) => `<li class="${sk.unlocked ? 'on' : ''}"><b>${esc(sk.name)}</b><em>Lv.${sk.lv}</em><span>${esc(sk.desc)}</span></li>`).join('');
    return `<article class="sw-charcard" data-char="${id}">
      <img class="sw-char-portrait" src="${p.portrait}" alt="${esc(p.name)} 초상화" />
      <div class="sw-char-main">
        <div class="sw-char-head"><b>${esc(p.name)}</b><i>${esc(p.role)}</i><span class="sw-char-lv">Lv.${pr.level}</span></div>
        <div class="sw-char-xp"><span>XP</span><span class="sw-loadbar"><u style="width:${Math.round(pr.pct * 100)}%"></u></span><b>${Math.round(pr.into)}/${pr.need || 'MAX'}</b></div>
        <div class="sw-char-aff"><span>호감도</span><span class="sw-loadbar"><u style="width:${aff}%"></u></span><b>${aff}/100</b></div>
        <ul class="sw-char-skills">${skills}</ul>
      </div>
    </article>`;
  }).join('');
  return `<div class="sw-growth">${cards}
    <p class="sw-fine">경험치는 무역 정산(아셀 +15, 리아·코르반 +10, 흑자 +5)·전투 승리(+10)·의뢰 완수(+15)로 쌓인다. 스킬은 레벨 도달 시 자동 습득되고 매입·매도·적재·전투 수치에 실제 반영된다.</p>
  </div>`;
}

function combatLogLine(ev) {
  if (!ev) return '';
  if (ev.type === 'hit') {
    const ally = ['asel', 'lia', 'korban'].includes(ev.from);
    return (ally ? '아군 명중' : '적 명중') + ' — 피해 ' + ev.dmg + (ev.skill === 'cleave' ? ' (회전 베기)' : '');
  }
  if (ev.type === 'heal') return '아군 회복 +' + ev.heal;
  if (ev.type === 'hex') return '소문의 저주 — 적 방어 −2';
  if (ev.type === 'defend') return '방어 태세 — 피해 절반';
  if (ev.type === 'fled') return '전술 후퇴 성공';
  if (ev.type === 'flee_failed') return '후퇴 실패 — 적 반격';
  if (ev.type === 'bribed') return '뇌물로 길을 열었다';
  return '';
}

function combatStage(state) {
  const c = state.rpg.combat;
  const battle = c.battle;
  const meta = c.ctx || {};
  const skill = Prog.partnerSkillFor(battle);
  const cd = battle.skillCd || 0;
  const hpBar = (u) => `<span class="sw-cb-hp"><u style="width:${Math.max(0, Math.min(100, Math.round((u.hp / Math.max(1, u.maxHp)) * 100)))}%"></u></span>`;
  const party = battle.party.map((u) => `<div class="sw-cb-unit ${u.hp <= 0 ? 'down' : ''}">
      <b>${esc(u.name)}</b>${hpBar(u)}<em>${u.hp}/${u.maxHp}</em></div>`).join('');
  const enemies = battle.enemies.map((u) => `<div class="sw-cb-unit enemy ${u.hp <= 0 ? 'down' : ''}">
      <b>${esc(u.name)}</b>${hpBar(u)}<em>${u.hp}/${u.maxHp}</em></div>`).join('');
  const lines = (battle.log || []).map(combatLogLine).filter(Boolean).slice(-2);
  const canBribe = state.silver >= battle.bribeCost;
  return `<article class="sw-combat" data-round="${battle.round}">
    <div class="sw-cb-head">
      <span class="sw-kicker">턴제 전투 · ${esc(meta.title || '조우')}</span>
      <h2>${battle.round}라운드</h2>
      ${lines.length ? `<p class="sw-cb-log">${esc(lines.join(' · '))}</p>` : ''}
    </div>
    <div class="sw-cb-cols">
      <div class="sw-cb-side"><span class="sw-cb-lbl">아군</span>${party}</div>
      <div class="sw-cb-side enemy"><span class="sw-cb-lbl">적</span>${enemies}</div>
    </div>
    <div class="sw-cb-acts">
      <button class="sw-cb-btn" data-act="combat" data-move="attack">${ICO.sword}<b>공격</b><em>약한 적 집중</em></button>
      <button class="sw-cb-btn" data-act="combat" data-move="defend">${ICO.shield}<b>방어</b><em>피해 절반</em></button>
      <button class="sw-cb-btn skill" data-act="combat" data-move="skill" data-skill="${skill.id}" ${cd > 0 ? 'disabled' : ''}>${ICO.star}<b>파트너 스킬</b><em>${esc(skill.name)}${cd > 0 ? ' · 대기 ' + cd : ''}</em></button>
      <button class="sw-cb-btn" data-act="combat" data-move="flee">${ICO.compass}<b>전술 후퇴</b><em>도주 판정</em></button>
      <button class="sw-cb-btn bribe" data-act="combat" data-move="bribe" ${canBribe ? '' : 'disabled'}>${ICO.coin}<b>은화 뇌물</b><em>${battle.bribeCost} 은화</em></button>
    </div>
  </article>`;
}

/* ───────────── 상호작용 ───────────── */
function onClick(ev) {
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const a = el.dataset.act;
  const st = s();
  switch (a) {
    case 'hero-class': dispatch({ type: 'SET_HERO_CLASS', value: el.dataset.class }); render(); break;
    case 'hero-gender': dispatch({ type: 'SET_HERO_GENDER', value: el.dataset.gender }); render(); break;
    case 'start': if (run({ type: 'START_GAME' })) { ui.drawer = null; run({ type: 'ENTER_DUNGEON', village: true }); render(); } break;
    case 'continue': if (dispatch({ type: 'CONTINUE' })) { ui.drawer = null; if (s().phase === 'HUB') run({ type: 'ENTER_DUNGEON', village: true }); render(); } break;
    case 'to-dungeon': ui.drawer = null; ui.sheet = null; run({ type: 'ENTER_DUNGEON', village: true }); break;
    case 'dungeon-enter': ui.drawer = null; run({ type: 'ENTER_DUNGEON', raid: false }); break;
    case 'dungeon-raid': ui.drawer = null; run({ type: 'ENTER_DUNGEON', raid: true }); break;
    case 'quest-dungeon': ui.drawer = null; run({ type: 'ENTER_DUNGEON', instanceId: el.dataset.inst }); break;
    case 'event-dungeon': ui.drawer = null; run({ type: 'ENTER_DUNGEON' }); break;
    case 'abyss-equip': run({ type: 'DUNGEON_EQUIP', uid: el.dataset.uid }); break;
    case 'abyss-unequip': run({ type: 'DUNGEON_UNEQUIP', slot: el.dataset.slot }); break;
    case 'abyss-salvage': run({ type: 'DUNGEON_SALVAGE', uid: el.dataset.uid }); break;
    case 'gemini-save': {
      const input = document.getElementById('geminiKeyInput');
      const res = Banter.setKey(input ? input.value : '');
      const msg = document.getElementById('geminiMsg');
      if (res.ok) { if (input) input.value = ''; if (msg) msg.textContent = '켜짐 — 이 탭 메모리에만 유지됩니다(새로고침 시 초기화). ' + res.masked; toast('Gemini 키 켜짐 — 이 탭 메모리 전용'); }
      else if (msg) msg.textContent = res.reason === 'invalid' ? '키 형식이 올바르지 않습니다.' : '키를 저장할 수 없습니다.';
      break;
    }
    case 'gemini-clear': { Banter.clearKey(); const msg = document.getElementById('geminiMsg'); if (msg) msg.textContent = '꺼짐 — 메모리 키를 지웠습니다. 로컬 전술 대사로 폴백합니다.'; toast('Gemini 키 끔'); break; }
    case 'mute': toggleMute(); break;
    case 'fullscreen': toggleFullscreen(); break;
    case 'help': ui.sheet = { mode: 'help' }; render(); break;
    case 'open': openDrawer(el.dataset.drawer); break;
    case 'tab-open': toggleDrawer(el.dataset.drawer); break;
    case 'sail': ui.drawer = 'sail'; render(); break;
    case 'close-drawer': closeDrawer(); render(); break;
    case 'tab': ui.marketTab = el.dataset.tab; ui.drawer = 'market'; render(); break;
    case 'sheet': openSheet(el.dataset.mode, el.dataset.good); break;
    case 'sheet-close': ui.sheet = null; render(); break;
    case 'qty': changeQty(el.dataset.delta); break;
    case 'sheet-ok': confirmSheet(); break;
    case 'quick': quickTrade(el.dataset.mode, el.dataset.good, el.dataset.qty); break;
    case 'pt-toggle': ui.partnerCollapsed = !ui.partnerCollapsed; play('tap'); render(); break;
    case 'rpg-open': ui.rpgTab = el.dataset.tab || 'quests'; ui.drawer = 'rpg'; play('tap'); render(); break;
    case 'rpg-tab': ui.rpgTab = el.dataset.tab || 'quests'; ui.drawer = 'rpg'; play('tap'); render(); break;
    case 'quest-accept': run({ type: 'ACCEPT_QUEST', questId: el.dataset.quest }); break;
    case 'quest-fight': run({ type: 'START_COMBAT', instanceId: el.dataset.inst }); break;
    case 'quest-claim': run({ type: 'CLAIM_QUEST_REWARD', instanceId: el.dataset.inst }); break;
    case 'quest-go': { closeDrawer(); pickDest(el.dataset.city); break; }
    case 'gear-buy': run({ type: 'BUY_GEAR', itemId: el.dataset.item }); break;
    case 'gear-sell': run({ type: 'SELL_GEAR', itemId: el.dataset.item }); break;
    case 'gear-equip': run({ type: 'EQUIP_GEAR', itemId: el.dataset.item }); break;
    case 'fight': if (run({ type: 'START_COMBAT' })) { ui.drawer = null; render(); } break;
    case 'combat': run({ type: 'COMBAT_ACTION', action: { type: el.dataset.move, skill: el.dataset.skill || undefined } }); break;
    case 'pt-act': partnerAct(el); break;
    case 'pt-voice': { const a = Partner.advise(s(), ctx); toast(a.lines[0]); play('tap'); break; }
    case 'rumor': run({ type: 'BUY_RUMOR', offerId: el.dataset.offer, grade: el.dataset.grade }); break;
    case 'dest': pickDest(el.dataset.city); break;
    case 'route': ui.route = el.dataset.route; render(); break;
    case 'escort': ui.escort = Number(el.dataset.level); render(); break;
    case 'depart': if (run({ type: 'PICK_ROUTE', route: ui.route, escort: ui.escort })) { ui.drawer = null; render(); } break;
    case 'sail': {
      const to = el.dataset.to;
      if (to && s().dest !== to && !run({ type: 'PLAN_ROUTE', to })) return;
      if (run({ type: 'PICK_ROUTE', route: ui.route, escort: ui.escort })) { ui.drawer = null; render(); }
      break;
    }
    case 'advance': run({ type: 'ADVANCE' }); break;
    case 'event': run({ type: 'RESOLVE_EVENT', choiceId: el.dataset.choice }); break;
    case 'settle': run({ type: 'CONFIRM_SETTLEMENT', choice: el.dataset.choice }); break;
    case 'next-turn': ui.marketTab = 'goods'; if (run({ type: 'NEXT_TURN' })) { ui.drawer = null; ui.sheet = null; render(); } break;
    case 'accept': run({ type: 'ACCEPT_CONTRACT', id: el.dataset.id }); break;
    case 'repay': run({ type: 'REPAY', amount: el.dataset.amount }); break;
    case 'upgrade': run({ type: 'UPGRADE', id: el.dataset.id }); break;
    case 'rest': run({ type: 'REST' }); break;
    case 'restart': dispatch({ type: 'RESTART' }); ui.drawer = null; render(); break;
    default: break;
  }
}

/** 드로어 열기 — 시장/소문은 교역 단계에서만, 시장은 OPEN_MARKET을 거친다. */
function openDrawer(name) {
  const st = s();
  if (!name) return;
  if (name === 'market' || name === 'rumor') { toggleDrawer(name); return; }
  if (ui.drawer === name) { closeDrawer(); render(); return; }
  ui.drawer = name;
  render();
}

/** 같은 탭 재클릭 = 닫기. 시장·소문 탭은 한 드로어의 두 얼굴, 장부는 별도 드로어. */
function toggleDrawer(name) {
  const st = s();
  if (name !== 'market' && name !== 'rumor') {
    if (ui.drawer === name) { closeDrawer(); render(); return; }
    ui.drawer = name;
    render();
    return;
  }
  const target = name === 'rumor' ? 'rumor' : 'goods';
  const sameOpen = ui.drawer === 'market' && ui.marketTab === target;
  if (sameOpen) { closeDrawer(); render(); return; }
  if (st.phase === 'HUB' || st.phase === 'ROUTE') dispatch({ type: 'OPEN_MARKET' });
  const now = s();
  if (now.phase !== 'MARKET') {
    toast(now.phase === 'TRANSIT' ? '이동 중에는 시장이 열리지 않는다.' : '지금은 시장이 열리지 않는다.');
    return;
  }
  ui.marketTab = target;
  ui.drawer = 'market';
  render();
}

function closeDrawer() {
  const st = s();
  if (st.phase === 'MARKET') run({ type: 'CLOSE_MARKET' });
  ui.drawer = null;
}

/** 목적지 선택 — 카드·3D 핀 공용. 단계에 맞춰 PLAN_ROUTE를 보낸다. */
function pickDest(city) {
  const st = s();
  if (!city || city === st.city) return;
  if (st.phase === 'HUB' || st.phase === 'MARKET' || st.phase === 'ROUTE') {
    if (st.dest !== city) run({ type: 'PLAN_ROUTE', to: city });
  }
  if (ui.route === 'sea' && !Econ.isSeaPair(s().city, city)) ui.route = 'road';
  ui.drawer = 'sail';
  world?.setDestination?.(city);
  render();
}

/** 빠른 수량 — 시장 드로어의 +1/+5/최대 · −1/−5/전량. */
function quickTrade(mode, good, qtySpec) {
  const st = s();
  if (st.phase !== 'MARKET') return;
  const max = mode === 'buy' ? Econ.maxBuy(st, st.city, good, ctx) : (st.cargo[good] || 0);
  const qty = qtySpec === 'max' ? max : Math.max(1, Math.min(Number(qtySpec) || 1, max));
  if (max <= 0) { toast(mode === 'buy' ? '실을 수 있는 여유가 없다.' : '팔 화물이 없다.'); return; }
  play('tap');
  run(mode === 'buy' ? { type: 'BUY', good, qty } : { type: 'SELL', good, qty });
}

function openSheet(mode, good) { ui.sheet = { mode, good }; ui.qty = 1; play('tap'); render(); }
function changeQty(delta) {
  const st = s();
  const { mode, good } = ui.sheet;
  const max = mode === 'buy' ? Econ.maxBuy(st, st.city, good, ctx) : st.cargo[good] || 0;
  if (delta === 'max') ui.qty = Math.max(1, max);
  else ui.qty = Math.max(1, Math.min(Math.max(1, max), ui.qty + Number(delta)));
  render();
}
function confirmSheet() {
  const { mode, good } = ui.sheet;
  const qty = Math.max(1, ui.qty);
  const ok = run(mode === 'buy' ? { type: 'BUY', good, qty } : { type: 'SELL', good, qty });
  if (ok) { ui.sheet = null; ui.qty = 1; render(); }
}

function run(intent) { return dispatch(intent); }
function toggleMute() { const on = !s().settings.sfx; dispatch({ type: 'SET_SFX', value: on }); }

/** ⛶ 전체화면 전환 — 지원 브라우저(데스크톱·안드로이드 Chrome)용. iOS Safari는 홈 화면 추가(PWA)로 진짜 전체화면. */
function toggleFullscreen() {
  const el = document.documentElement;
  const fsEl = document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement;
  const msg = document.getElementById('fsMsg');
  try {
    if (fsEl) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
      if (exit) { const p = exit.call(document); if (p && p.catch) p.catch(() => {}); }
      if (msg) msg.textContent = '전체화면을 나왔습니다.';
      setTimeout(refreshRotateGuide, 120);
      toast('전체화면 종료');
    } else {
      const req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
      if (!req) {
        if (msg) msg.textContent = '이 브라우저는 전체화면 API를 지원하지 않습니다 — 아이폰은 홈 화면에 추가해 주세요.';
        toast('이 브라우저는 전체화면 미지원 — 아이폰은 홈 화면에 추가');
        return;
      }
      const p = req.call(el, { navigationUI: 'hide' });
      if (p && p.catch) p.catch(() => {
        if (msg) msg.textContent = '전체화면 요청이 차단되었습니다 — 사용자 클릭 후 다시 시도하거나 아이폰은 홈 화면에 추가해 주세요.';
        toast('전체화면 요청 차단 — 다시 시도하거나 홈 화면에 추가');
      });
      // Batch 3 — 전체화면 전환 시 가로 방향 잠금 시도 + 세로 안내 갱신
      lockDungeonLandscape();
      setTimeout(refreshRotateGuide, 120);
      if (msg) msg.textContent = '전체화면 요청 — 켜지지 않으면 아이폰은 홈 화면에 추가해 주세요.';
      toast('⛶ 전체화면 전환');
    }
  } catch (e) {
    if (msg) msg.textContent = '전체화면을 전환할 수 없습니다 — 아이폰은 홈 화면에 추가해 주세요.';
    toast('전체화면 전환 실패');
  }
}

export function handleEffects(effects) {
  const levelUps = [];
  for (const e of effects || []) {
    if (e.type === 'SFX') play(e.id);
    if (e.type === 'TOAST') toast(e.text);
    if (e.type === 'RIPPLE') ripple();
    if (e.type === 'LEVEL_UP') levelUps.push(e);
    dungeonHandleEffect(e);
    if (e.type === 'CAMP') {
      const shown = world && world.playCamp ? world.playCamp({ city: e.city }) : false;
      if (shown) setTimeout(() => toast('모닥불 곁에서 밤을 냈다 · 호위들이 둘러앉았다'), 260);
    }
  }
  if (levelUps.length) {
    const txt = levelUps.map((e) => {
      const name = ({ asel: '아셀', lia: '리아', korban: '코르반' })[e.id] || e.id;
      const skillTxt = (e.skills || []).map((sid) => (Prog.SKILL_BY_ID.get(sid) || {}).name).filter(Boolean).join(', ');
      return name + ' Lv.' + e.lv + (skillTxt ? ' (' + skillTxt + ')' : '');
    }).join(' · ');
    setTimeout(() => toast('레벨 업! ' + txt), 2700);
  }
}

export function toast(text) {
  if (!dom.toast) return;
  dom.toast.textContent = text;
  dom.toast.classList.add('on');
  clearTimeout(dom.toast._t);
  dom.toast._t = setTimeout(() => dom.toast.classList.remove('on'), 2600);
}

function ripple() {
  const el = document.createElement('div');
  el.className = 'sw-ripple';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 900);
}

function syncPanel(state) {
  if (!world || !world.setPanelOffset) return;
  const landscape = window.innerWidth > window.innerHeight;
  const open = !!ui.drawer && !dom.drawer.hidden;
  const w = dom.drawer.getBoundingClientRect().width || 0;
  if (state.phase === 'TITLE' && landscape) world.setPanelOffset(-Math.min(190, window.innerWidth * 0.14), 0);
  else if (open && landscape) world.setPanelOffset(w, 0);
  else if (open && !landscape) world.setPanelOffset(0, w ? dom.drawer.getBoundingClientRect().height * 0.45 : 0);
  else world.setPanelOffset(0, 0);
}

function hintLandscape() {
  if (ui.landscapeHinted) return;
  if (window.innerHeight > window.innerWidth && window.innerWidth < 600) {
    ui.landscapeHinted = true;
    setTimeout(() => toast('가로로 돌리면 대륙이 더 넓게 보입니다.'), 900);
  }
}

export function setUi(patch) { Object.assign(ui, patch); render(); }
export function getUi() { return ui; }
