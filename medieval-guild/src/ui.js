// ui.js — 풀 3D 월드 위의 플로팅 HUD. 상태 → DOM, 계산 없음.
import * as Econ from './economy.js';
import * as Rumors from './rumors.js';
import { statusView } from './state.js';
import * as F from './format.js';
import { play } from './audio.js';
import { gradeName, choiceName } from './format.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let ctx = null, store = null, dispatch = null, dom = {}, world = null, mounted = false;
const ui = { marketTab: 'goods', drawer: null, sheet: null, qty: 1, route: 'road', escort: 1, landscapeHinted: false };
const travelSeen = {};
const caravanKey = { v: null };

export function mount(opts) {
  ctx = opts.ctx; store = opts.store; dispatch = opts.dispatch; dom = opts.dom; world = opts.world;
  ui.route = 'road'; ui.escort = 1;
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeDrawer(); ui.sheet = null; render(); }
  });
  store.subscribe(() => render());
  mounted = true;
  render();
}

const s = () => store.state;
const B = () => ctx.B;
const C = () => ctx.C;

/* ───────────── 렌더 ───────────── */
export function render() {
  if (!mounted) return;
  const state = s();
  const sv = statusView(state, ctx);
  const title = state.phase === 'TITLE';
  const ending = state.phase === 'ENDING';

  document.body.dataset.phase = state.phase;
  if (state.phase === 'MARKET' && !ui.drawer) ui.drawer = 'market';
  dom.top.hidden = title || ending;
  dom.top.innerHTML = title || ending ? '' : topbar(state, sv);

  dom.stage.innerHTML = stageHtml(state, sv);
  dom.stage.hidden = !dom.stage.innerHTML.trim();

  dom.dock.hidden = title || ending;
  dom.dock.innerHTML = title || ending ? '' : dockHtml(state);

  if (!ui.drawer) dom.drawer.hidden = true;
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
  if (state.phase === 'TRANSIT' && state.trip) {
    const trip = state.trip;
    const total = Math.max(1, trip.turnsTotal || 1);
    const base = Math.min(1, (total - Math.max(0, trip.turnsLeft) + 0.15) / (total + 0.15));
    const wanted = state.event ? 0.5 : Math.min(1, Math.max(0.9, base));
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

function topbar(state, sv) {
  return `
    <div class="sw-tb-left">
      <span class="sw-tb-brand">소금과 소문</span>
      <span class="sw-tb-city">${esc(C().cities[state.city].name)}</span>
      <span class="sw-tb-when">${sv.season} · ${sv.turn}턴/${sv.chapterTurns}</span>
    </div>
    <div class="sw-tb-mid">
      <span class="sw-tb-purse"><b>${F.silver(sv.silver)}</b><i>은화</i></span>
      <span class="sw-tb-debt">빚 ${F.integer(sv.debt)}</span>
      <span class="sw-meter"><i>신뢰</i><b>${sv.trust}</b><u><s style="width:${sv.trust}%"></s></u></span>
      <span class="sw-meter awe"><i>위압</i><b>${sv.awe}</b><u><s style="width:${sv.awe}%"></s></u></span>
      <span class="sw-meter load"><i>적재</i><b>${F.silver(sv.load)}<em>/${sv.capacity}</em></b><u><s style="width:${Math.min(100, sv.loadPct * 100)}%"></s></u></span>
    </div>
    <div class="sw-tb-right">
      ${state.contract ? `<span class="sw-tb-contract" title="진행 중인 계약">계약 · ${esc(C().goods[state.contract.good].name)}</span>` : ''}
      <button class="sw-icon" data-act="mute" aria-pressed="${state.settings.sfx}" title="소리">${state.settings.sfx ? '♪' : '×'}</button>
      <button class="sw-icon" data-act="open" data-drawer="ledger" title="장부">▤</button>
    </div>`;
}

function dockHtml(state) {
  const d = ui.drawer;
  const phase = state.phase;
  if (phase === 'TRANSIT') {
    const sea = state.trip && state.trip.route === 'sea';
    const left = state.trip ? Math.max(0, state.trip.turnsLeft) : 0;
    return `<div class="sw-dock-in">
      <span class="sw-dock-note">${state.event ? (sea ? '바다 위의 사건 — 지휘가 필요하다' : '길 위의 사건 — 선택이 필요하다') : (sea ? '해상 · ' + left + '턴' : (state.trip && state.trip.turnsTotal > 1 ? '해안 육로 · ' + left + '턴' : '대로 · ' + left + '턴'))}</span>
      ${state.event ? '' : `<button class="sw-btn sw-primary sw-dockbtn" data-act="advance">${sea ? '돛을 펴라' : '계속 간다'}</button>`}
      <button class="sw-dockbtn" data-act="open" data-drawer="ledger">장부</button>
    </div>`;
  }
  if (phase === 'SETTLE' && !state.settleResult) {
    return `<div class="sw-dock-in"><span class="sw-dock-note">도착 — 약속과 값 사이에서 고른다</span></div>`;
  }
  const items = [
    ['market', '시장', phase === 'MARKET' && ui.marketTab === 'goods' && d === 'market'],
    ['rumor', '소문', phase === 'MARKET' && ui.marketTab === 'rumor' && d === 'market'],
    ['city', '도시', d === 'city'],
    ['route', '길', d === 'route' || phase === 'ROUTE'],
    ['ledger', '장부', d === 'ledger'],
  ];
  return `<div class="sw-dock-in">
    ${items.map(([key, label, on]) => `<button class="sw-dockbtn ${on ? 'on' : ''}" data-act="open" data-drawer="${key}">${label}</button>`).join('')}
    ${phase === 'HUB' && state.offers && state.offers.length ? `<span class="sw-dock-badge">계약 제안</span>` : ''}
  </div>`;
}

function stageHtml(state, sv) {
  if (state.phase === 'TITLE') return titleStage(state);
  if (state.phase === 'ENDING') return endingStage(state);
  if (state.phase === 'TRANSIT' && state.event) return eventStage(state);
  if (state.phase === 'SETTLE') return state.settleResult ? receiptStage(state) : dilemmaStage(state);
  return '';
}

/* ───────────── 타이틀 ───────────── */
function titleStage(state) {
  return `
  <section class="sw-title">
    <div class="sw-title-copy">
      <span class="sw-kicker">SALT &amp; WHISPER · CHAPTER I</span>
      <h1>소금과 소문</h1>
      <p>소문을 사서 길을 정하고,<br>도착한 시장에서 사람이 될지 상인이 될지 고르는 게임.</p>
      <div class="sw-chips"><span>도시 5</span><span>교역품 6</span><span>은화 300</span><span>빚 3,000</span><span>15턴</span></div>
    </div>
    <div class="sw-title-actions">
      <button class="sw-btn sw-primary" data-act="start">장부를 연다</button>
      ${state.flags.savedExists ? '<button class="sw-btn sw-ghost" data-act="continue">이어서</button>' : ''}
    </div>
    <div class="sw-title-foot"><span>Three.js · 황동 천구 · 밤의 대륙</span><button data-act="mute">${state.settings.sfx ? '소리 켜짐' : '소리 꺼짐'}</button></div>
  </section>`;
}

/* ───────────── 드로어 ───────────── */
function drawerHtml(state, sv) {
  const d = ui.drawer;
  const head = {
    market: ui.marketTab === 'rumor' ? '소문상' : '시장',
    rumor: '소문상', city: '도시', route: '길', ledger: '장부',
  }[d] || '장부';
  const body =
    d === 'market' ? (ui.marketTab === 'rumor' ? rumorsHtml(state) : goodsHtml(state, sv)) :
    d === 'city' ? cityHtml(state, sv) :
    d === 'route' ? routeHtml(state, sv) :
    ledgerHtml(state);
  return `
    <div class="sw-dr-head">
      <div><span class="sw-kicker">${esc(C().cities[state.city].name)}</span><h2>${head}</h2></div>
      <button class="sw-icon" data-act="close-drawer" aria-label="닫기">✕</button>
    </div>
    ${d === 'market' ? `<div class="sw-seg">
      <button class="${ui.marketTab === 'goods' ? 'on' : ''}" data-act="tab" data-tab="goods">시장</button>
      <button class="${ui.marketTab === 'rumor' ? 'on' : ''}" data-act="tab" data-tab="rumor">소문상</button>
    </div>` : ''}
    <div class="sw-dr-body">${body}</div>`;
}

/* ───────────── 시장 ───────────── */
function goodsHtml(state, sv) {
  const rows = Econ.marketView(state, state.city, ctx);
  return `
    <table class="sw-market">
      <thead><tr><th>품목</th><th>매입</th><th>매도</th><th>보유</th><th></th></tr></thead>
      <tbody>${rows.map((r) => {
        const chg = r.change > 0.001 ? 'up' : r.change < -0.001 ? 'down' : 'flat';
        return `<tr>
          <td class="sw-good"><b>${esc(C().goods[r.good].name)}</b><span>${r.weight}칸${r.rumor ? ` · 소문 ${r.rumor === 'up' ? '▲' : '▼'}` : ''}${r.shock > 1.05 ? ' · 충격' : ''}</span></td>
          <td class="sw-num">${F.silver(r.buy)}</td>
          <td class="sw-num sw-dim">${F.silver(r.sell)}<i class="${chg}">${F.pctChange(r.buy, r.ref)}</i></td>
          <td class="sw-num ${r.held ? 'sw-held' : 'sw-dim'}">${r.held}</td>
          <td class="sw-acts">
            <button class="sw-buy" data-act="sheet" data-mode="buy" data-good="${r.good}" ${Econ.maxBuy(state, state.city, r.good, ctx) <= 0 ? 'disabled' : ''}>매입</button>
            <button class="sw-sellbtn" data-act="sheet" data-mode="sell" data-good="${r.good}" ${r.held <= 0 ? 'disabled' : ''}>매도</button>
          </td></tr>`;
      }).join('')}</tbody>
    </table>
    <div class="sw-loadline">
      <span>적재 ${F.silver(sv.load)} / ${sv.capacity}칸</span>
      <i class="sw-bar"><u style="width:${Math.min(100, sv.loadPct * 100)}%"></u></i>
    </div>
    <p class="sw-fine">매입가는 8% 스프레드 포함. 같은 도시에 같은 물건을 계속 팔면 값이 내려간다.</p>`;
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
  return `
    <p class="sw-note">${esc(city.note)}</p>
    <p class="sw-smell">${esc(city.smell)}</p>
    <div class="sw-hr"></div>
    ${contract ? activeContract(contract, state) : offers.map(offerCard).join('') || `<p class="sw-muted">이번 턴에는 계약 제안이 없다. 시장으로 나가라.</p>`}
    <div class="sw-card sw-dark">
      <div class="sw-card-head"><span>빚</span><em>${F.integer(state.debt)} 은화 남음</em></div>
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
              `<button class="sw-btn sw-small" data-act="upgrade" data-id="${u.id}" ${locked || state.silver < u.cost ? 'disabled' : ''}>${F.integer(u.cost)}${locked ? ' · 잠금' : ''}</button>`}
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
      <div><dt>계약가</dt><dd>${F.silver(o.unitPrice)} 은화</dd></div>
      <div><dt>선지급</dt><dd>+${F.integer(o.advance)} 은화</dd></div>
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
      <div><dt>계약가</dt><dd>${F.silver(k.unitPrice)} 은화</dd></div>
    </dl>
  </article>`;
}

/* ───────────── 길 ───────────── */
function routesFor(state, dest) {
  const list = C().routeOrder.slice();
  if (dest && Econ.isSeaPair(state.city, dest)) list.push('sea');
  return list;
}

function routeHtml(state, sv) {
  const dest = state.dest;
  const cities = C().cityOrder.filter((c) => c !== state.city);
  const waterClosed = Econ.seasonKey(state.turn, B()) === 'winter';
  const load = Econ.cargoWeight(state, B(), ui.route);
  const routes = dest ? routesFor(state, dest) : C().routeOrder;
  const turnsOf = (r) => (dest ? Econ.routeTurnsFor(r, state.city, dest, B()) : 1);
  const rows = dest ? C().goodOrder.map((g) => ({ g, value: Econ.estimatedSellPrice(state, dest, g, ctx), base: B().good[g].base })) : [];
  const seaNow = dest && Econ.isSeaPair(state.city, dest);
  return `
    <div class="sw-block-head"><h3>어디로</h3><span>${esc(C().cities[state.city].name)}에서</span></div>
    <div class="sw-dests">
      ${cities.map((c) => `<button class="sw-dest ${dest === c ? 'on' : ''}" data-act="dest" data-city="${c}">
        <b>${esc(C().cities[c].name)}</b><span>${esc(C().cities[c].epithet)}</span>${Econ.isSeaPair(state.city, c) ? '<em class="sw-portmark">항구</em>' : ''}</button>`).join('')}
    </div>
    ${dest ? `
    <div class="sw-block-head"><h3>어느 길로</h3><span>${seaNow ? '바다를 건너면 한 계절' : '세 길 모두 1턴'}</span></div>
    <div class="sw-routes">
      ${routes.map((r) => {
        const dis = r === 'water' && waterClosed;
        const t = turnsOf(r);
        const line = r === 'sea'
          ? '대량 수송 +최대 ' + Math.round(B().route.seaBulkMax * 100) + '% · 해적·풍랑'
          : C().routes[r].line;
        return `<button class="sw-route ${ui.route === r ? 'on' : ''} ${r === 'sea' ? 'sw-route-sea' : ''}" data-act="route" data-route="${r}" ${dis ? 'disabled' : ''}>
          <b>${esc(C().routes[r].name)}</b><span>${esc(line)}</span>
          <span class="sw-route-tags">${t > 1 ? `<em class="sw-turnbadge">${t}턴</em>` : ''}${r === 'sea' ? '<em class="sw-shipbadge">범선</em>' : ''}${dis ? '<em>겨울 폐쇄</em>' : ''}</span></button>`;
      }).join('')}
    </div>
    ${ui.route === 'sea' ? `<p class="sw-seanote">${esc(C().routes.sea.note)}</p>` : ''}
    <div class="sw-block-head"><h3>호위</h3><span>${ui.route === 'sea' ? '유지비는 도착 정산' : '유지비는 도착 정산'}</span></div>
    <div class="sw-escorts">
      ${[[0, '호위 없음', '손실 100%'], [1, '용병 3인', '손실 50% · ' + B().escort.mercCost], [2, '기병 포함', '손실 25% · ' + B().escort.cavalryCost]].map(([lv, name, note]) => `
        <button class="sw-escort ${ui.escort === lv ? 'on' : ''}" data-act="escort" data-level="${lv}"><b>${name}</b><span>${note}</span></button>`).join('')}
    </div>
    <div class="sw-block-head"><h3>${esc(C().cities[dest].name)} 예상 시세</h3><span>도착해야 실제 값</span></div>
    <table class="sw-est">${rows.map((r) => `<tr><td>${esc(C().goods[r.g].name)}</td><td class="sw-num">${F.silver(r.value)}</td><td>기준 ${r.base}</td></tr>`).join('')}</table>
    <p class="sw-fine">예상 시세는 소문의 예고값이다. 정확도만큼 실제 시장이 다르다.</p>
    <div class="sw-depart">
      <div class="sw-depart-sum"><span>적재 ${F.silver(load)} / ${sv.capacity}칸</span><span>${esc(C().routes[ui.route].name)} · ${turnsOf(ui.route)}턴</span></div>
      <button class="sw-btn sw-primary" data-act="depart" ${load > sv.capacity + 1e-9 ? 'disabled' : ''}>${load > sv.capacity + 1e-9 ? '적재 초과' : (ui.route === 'sea' ? '돛을 펴라' : '마차를 몬다')}</button>
    </div>` : `<p class="sw-fine">목적지를 고르면 예상 시세가 열린다.</p>`}`;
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
    <span class="sw-choice-top"><b>${choiceName(id)}</b><em>${disabled ? '' : (q.net >= 0 ? '+' : '−') + F.integer(Math.abs(Math.round(q.net)))}</em></span>
    <span class="sw-choice-sub">${disabled ? esc(q.reason || '') : after}</span>
  </button>`;
}

function receiptStage(state) {
  const r = state.settleResult;
  return `<article class="sw-receipt">
    <div class="sw-rc-head">
      <span class="sw-kicker">정산 · ${esc(C().cities[state.city].name)}</span>
      <h2>${r.net >= 0 ? '이번 턴의 몫' : '이번 턴의 청구서'}</h2>
      <div class="sw-rc-num"><b>${F.integer(Math.round(r.net))}</b><span>은화 ${r.net >= 0 ? '순이익' : '손실'}</span></div>
    </div>
    <dl class="sw-rc-lines">
      <div><dt>매출</dt><dd>+${F.silver(r.revenue)}</dd></div>
      <div><dt>통행세</dt><dd>−${F.silver(r.toll)}</dd></div>
      <div><dt>호위</dt><dd>−${F.silver(r.escortFee)}</dd></div>
      <div><dt>잡비</dt><dd>−${F.silver(r.misc)}</dd></div>
      ${r.penalty ? `<div class="sw-pen"><dt>위약금</dt><dd>−${F.silver(r.penalty)}</dd></div>` : ''}
      ${r.bulkBonus > 0 ? `<div class="sw-rc-bulk"><dt>대량 수송 (${r.unitsSold}단위)</dt><dd>+${Math.round(r.bulkBonus * 100)}%</dd></div>` : ''}
      <div class="sw-rc-line"><dt>장부</dt><dd>${esc(r.line)}</dd></div>
    </dl>
    <div class="sw-rc-foot"><span>은화</span><b>${F.integer(r.silverBefore)} → ${F.integer(r.silverAfter)}</b></div>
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
          <div><span>은화</span><b>${F.integer(state.silver)}</b></div>
          <div><span>신뢰</span><b>${state.trust}</b></div>
          <div><span>위압</span><b>${state.awe}</b></div>
          <div><span>남은 빚</span><b>${F.integer(state.debt)}</b></div>
        </div>
        <div class="sw-verdict-picks">
          <h3>가장 큰 이익</h3>
          ${best.map((l) => `<p><b>+${F.integer(l.net)}</b> ${esc(l.line)}</p>`).join('') || '<p class="sw-muted">기록 없음</p>'}
          <h3>가장 아픈 청구서</h3>
          ${worst.map((l) => `<p><b class="sw-neg">${F.integer(l.net)}</b> ${esc(l.line)}</p>`).join('') || '<p class="sw-muted">기록 없음</p>'}
        </div>
        <button class="sw-btn sw-primary" data-act="restart">새 장부를 연다</button>
      </aside>
    </div>
  </article></div>`;
}

/* ───────────── 장부 · 수량 시트 ───────────── */
function ledgerHtml(state) {
  return `<p class="sw-fine">${state.ledger.length}줄 · 모든 결정은 한 줄로 남는다.</p>
    <ol class="sw-ledger-list">
      ${state.ledger.slice().reverse().map((l) => `<li class="sw-lg-${l.kind}"><span>${esc(l.line)}</span>${l.net ? `<em>${l.net > 0 ? '+' : ''}${F.integer(l.net)}</em>` : ''}</li>`).join('')}
    </ol>`;
}

function sheetHtml(state) {
  const { mode, good } = ui.sheet;
  const held = state.cargo[good] || 0;
  const unit = mode === 'buy' ? Econ.buyPrice(state, state.city, good, ctx) : Econ.sellPrice(state, state.city, good, ctx);
  const max = mode === 'buy' ? Econ.maxBuy(state, state.city, good, ctx) : held;
  const qty = Math.max(1, Math.min(ui.qty, Math.max(1, max)));
  return `<div class="sw-sheet-back" data-act="sheet-close"></div>
    <div class="sw-sheet-card">
      <div class="sw-sheet-head"><b>${esc(C().goods[good].name)} ${mode === 'buy' ? '매입' : '매도'}</b><button data-act="sheet-close">✕</button></div>
      <div class="sw-sheet-price">단가 ${F.silver(unit)} 은화 · 보유 ${held} · ${mode === 'buy' ? '남은 칸 ' + F.silver(Econ.maxLoadable(state, state.city, good, ctx)) : '매도 가능 ' + held}</div>
      <div class="sw-qty">
        <button data-act="qty" data-delta="-5">−5</button><button data-act="qty" data-delta="-1">−</button>
        <b>${qty}</b>
        <button data-act="qty" data-delta="1">+</button><button data-act="qty" data-delta="5">+5</button><button data-act="qty" data-delta="max">최대</button>
      </div>
      <div class="sw-sheet-total"><span>합계</span><b>${F.silver(unit * qty)} 은화</b></div>
      <button class="sw-btn ${mode === 'buy' ? 'sw-primary' : 'sw-ink'}" data-act="sheet-ok" ${max <= 0 ? 'disabled' : ''}>${mode === 'buy' ? '매입한다' : '매도한다'}</button>
    </div>`;
}

/* ───────────── 상호작용 ───────────── */
function onClick(ev) {
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const a = el.dataset.act;
  const st = s();
  switch (a) {
    case 'start': if (run({ type: 'START_GAME' })) { ui.drawer = null; render(); } break;
    case 'continue': if (dispatch({ type: 'CONTINUE' })) { ui.drawer = null; render(); } break;
    case 'mute': toggleMute(); break;
    case 'open': openDrawer(el.dataset.drawer); break;
    case 'close-drawer': closeDrawer(); render(); break;
    case 'tab': ui.marketTab = el.dataset.tab; render(); break;
    case 'sheet': openSheet(el.dataset.mode, el.dataset.good); break;
    case 'sheet-close': ui.sheet = null; render(); break;
    case 'qty': changeQty(el.dataset.delta); break;
    case 'sheet-ok': confirmSheet(); break;
    case 'rumor': run({ type: 'BUY_RUMOR', offerId: el.dataset.offer, grade: el.dataset.grade }); break;
    case 'dest':
      if (run({ type: 'PLAN_ROUTE', to: el.dataset.city }) && ui.route === 'sea' && !Econ.isSeaPair(s().city, el.dataset.city)) ui.route = 'road';
      break;
    case 'route': ui.route = el.dataset.route; render(); break;
    case 'escort': ui.escort = Number(el.dataset.level); render(); break;
    case 'depart': if (run({ type: 'PICK_ROUTE', route: ui.route, escort: ui.escort })) { ui.drawer = null; render(); } break;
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

function openDrawer(name) {
  const st = s();
  if (!name) return;
  if (name === 'market' || name === 'rumor') {
    ui.marketTab = name === 'rumor' ? 'rumor' : ui.marketTab;
    if (st.phase === 'HUB' || st.phase === 'ROUTE') run({ type: 'OPEN_MARKET' });
    if (st.phase === 'ROUTE') ui.drawer = null;
  }
  ui.drawer = name;
  render();
}

function closeDrawer() {
  const st = s();
  if (st.phase === 'MARKET') run({ type: 'CLOSE_MARKET' });
  ui.drawer = null;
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

export function handleEffects(effects) {
  for (const e of effects || []) {
    if (e.type === 'SFX') play(e.id);
    if (e.type === 'TOAST') toast(e.text);
    if (e.type === 'RIPPLE') ripple();
    if (e.type === 'CAMP') {
      const shown = world && world.playCamp ? world.playCamp({ city: e.city }) : false;
      if (shown) setTimeout(() => toast('모닥불 곁에서 밤을 냈다 · 호위들이 둘러앉았다'), 260);
    }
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
