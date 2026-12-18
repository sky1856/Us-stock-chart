// fsm.js — 코드의 유일한 흐름 정의. 표에 없는 인텐트는 어떤 상태에서도 실행 불가.
import { createRng } from './rng.js';
import { clone, pushLedger, applyRep } from './state.js';
import * as Econ from './economy.js';
import * as Rumors from './rumors.js';
import * as Events from './events.js';
import { recordVerdict, buildVerdict } from './verdict.js';
import { silver as fSilver, gradeName, choiceName } from './format.js';

export const TRANSITIONS = Object.freeze({
  TITLE: { START_GAME: 'HUB' },
  HUB: {
    OPEN_MARKET: 'MARKET', CLOSE_MARKET: 'HUB', UPGRADE: 'HUB', ACCEPT_CONTRACT: 'HUB',
    REPAY: 'HUB', REST: 'HUB', OPEN_LEDGER: 'HUB', PLAN_ROUTE: 'ROUTE',
  },
  MARKET: {
    BUY: 'MARKET', SELL: 'MARKET', BUY_RUMOR: 'MARKET',
    PLAN_ROUTE: 'ROUTE', CLOSE_MARKET: 'HUB',
  },
  // 목적지 화면에서도 다시 고를 수 있고(PLAN_ROUTE), 시장을 잠깐 열 수 있다(OPEN_MARKET).
  ROUTE: { PICK_ROUTE: 'TRANSIT', BACK: 'MARKET', PLAN_ROUTE: 'ROUTE', OPEN_MARKET: 'MARKET' },
  TRANSIT: { ADVANCE: 'TRANSIT', RESOLVE_EVENT: 'TRANSIT' },
  SETTLE: { CONFIRM_SETTLEMENT: 'SETTLE', NEXT_TURN: 'HUB' },
  ENDING: {},
});

const cap = (s) => s[0].toUpperCase() + s.slice(1);

export function routeTurns(state, route, B, from, to) {
  return Econ.routeTurnsFor(route, from || state.city, to || state.dest, B);
}

export function can(state, intent, ctx) {
  const { B, C } = ctx;
  const t = TRANSITIONS[state.phase];
  if (!t) return { ok: false, reason: '지금은 행동할 수 없습니다.' };
  if (!(intent.type in t) && intent.type !== 'OPEN_LEDGER') {
    return { ok: false, reason: '지금 단계에서는 할 수 없습니다.' };
  }
  switch (intent.type) {
    case 'BUY': {
      if (!C.goodOrder.includes(intent.good)) return { ok: false, reason: '없는 교역품입니다.' };
      const qty = Number(intent.qty);
      if (!Number.isFinite(qty) || qty <= 0 || Math.floor(qty) !== qty) return { ok: false, reason: '수량을 확인하세요.' };
      const affordable = Econ.maxAffordable(state, state.city, intent.good, ctx);
      const loadable = Econ.maxLoadable(state, state.city, intent.good, ctx);
      if (qty > affordable) return { ok: false, reason: '은화가 ' + fSilver(Econ.buyPrice(state, state.city, intent.good, ctx) * qty - state.silver) + ' 부족합니다.' };
      if (qty > loadable) return { ok: false, reason: '적재 ' + Econ.capacity(state, B) + '칸을 넘습니다 (남은 ' + fSilver(Econ.capacity(state, B) - Econ.cargoWeight(state, B)) + '칸).' };
      return { ok: true };
    }
    case 'SELL': {
      const qty = Number(intent.qty);
      if (!Number.isFinite(qty) || qty <= 0 || Math.floor(qty) !== qty) return { ok: false, reason: '수량을 확인하세요.' };
      if ((state.cargo[intent.good] || 0) < qty) return { ok: false, reason: '보유 수량이 부족합니다.' };
      return { ok: true };
    }
    case 'BUY_RUMOR': {
      const lock = Rumors.gradeLocked(state, intent.grade, B);
      if (lock) return { ok: false, reason: lock };
      const meta = Rumors.gradeMeta(intent.grade, B);
      if (state.silver < meta.price) return { ok: false, reason: '은화가 ' + (meta.price - Math.floor(state.silver)) + ' 부족합니다.' };
      if (!state.rumorShop.some((o) => o.id === intent.offerId)) return { ok: false, reason: '이미 사라진 소문입니다.' };
      return { ok: true };
    }
    case 'PLAN_ROUTE': {
      if (!C.cityOrder.includes(intent.to)) return { ok: false, reason: '없는 도시입니다.' };
      if (intent.to === state.city) return { ok: false, reason: '지금 있는 도시입니다.' };
      return { ok: true };
    }
    case 'PICK_ROUTE': {
      if (!state.dest) return { ok: false, reason: '목적지를 먼저 정하세요.' };
      if (intent.route !== 'sea' && !C.routeOrder.includes(intent.route)) return { ok: false, reason: '없는 경로입니다.' };
      if (intent.route === 'sea' && !Econ.isSeaPair(state.city, state.dest)) return { ok: false, reason: '이 두 도시 사이에는 해상 항로가 없습니다.' };
      if (intent.route === 'water' && Econ.seasonKey(state.turn, B) === 'winter') return { ok: false, reason: '겨울에는 수로가 폐쇄됩니다.' };
      if (![0, 1, 2, 3].includes(intent.escort)) return { ok: false, reason: '호위 편성이 잘못되었습니다.' };
      const load = Econ.cargoWeight(state, B, intent.route);
      if (load > Econ.capacity(state, B) + 1e-9) return { ok: false, reason: '적재가 마차 칸을 넘습니다.' };
      return { ok: true };
    }
    case 'ADVANCE': {
      if (state.event) return { ok: false, reason: '먼저 이벤트를 처리하세요.' };
      if (!state.trip) return { ok: false, reason: '여정이 없습니다.' };
      return { ok: true };
    }
    case 'RESOLVE_EVENT': {
      if (!state.event) return { ok: false, reason: '처리할 이벤트가 없습니다.' };
      const ch = state.event.choices.find((c) => c.id === intent.choiceId);
      if (!ch) return { ok: false, reason: '없는 선택입니다.' };
      const need = ch.effects && ch.effects.goods && ch.effects.goods.grain;
      if (need && (state.cargo.grain || 0) < -need) return { ok: false, reason: '나눌 곡물이 모자랍니다.' };
      if (ch.effects && ch.effects.tactic === 'toll') {
        const cost = ch.effects.tacticSilver != null ? ch.effects.tacticSilver : ((B.tactic && B.tactic.tollSilver) || 70);
        if (state.silver < cost) return { ok: false, reason: '은화가 ' + Math.round(cost - state.silver) + ' 부족합니다.' };
      }
      return { ok: true };
    }
    case 'CONFIRM_SETTLEMENT': {
      if (state.settleResult) return { ok: false, reason: '이미 정산된 여정입니다.' };
      if (state.trip && state.trip.settled) return { ok: false, reason: '이미 정산된 여정입니다.' };
      const q = Econ.quoteSettlement(state, ctx, intent.choice);
      if (!q.ok) return { ok: false, reason: q.reason };
      return { ok: true };
    }
    case 'NEXT_TURN': {
      if (!state.settleResult) return { ok: false, reason: '정산을 먼저 확정하세요.' };
      return { ok: true };
    }
    case 'ACCEPT_CONTRACT': {
      if (state.contract) return { ok: false, reason: '이미 진행 중인 계약이 있습니다.' };
      if (!state.offers.some((o) => o.id === intent.id)) return { ok: false, reason: '이미 사라진 제안입니다.' };
      return { ok: true };
    }
    case 'REPAY': {
      if (state.debt <= 0) return { ok: false, reason: '갚을 빚이 없습니다.' };
      if (intent.amount !== 'all' && (!(Number(intent.amount) > 0))) return { ok: false, reason: '상환액을 확인하세요.' };
      const amount = intent.amount === 'all' ? Math.min(state.silver, state.debt) : Number(intent.amount);
      if (amount > state.silver) return { ok: false, reason: '은화가 부족합니다.' };
      if (amount > state.debt) return { ok: false, reason: '빚보다 많이 갚을 수 없습니다.' };
      return { ok: true };
    }
    case 'UPGRADE': {
      const u = C.upgrades.find((x) => x.id === intent.id);
      if (!u) return { ok: false, reason: '없는 설비입니다.' };
      if (state.upgrades.includes(u.id)) return { ok: false, reason: '이미 보유했습니다.' };
      if (u.need && !state.upgrades.includes(u.need)) return { ok: false, reason: '이전 단계가 필요합니다.' };
      if (state.silver < u.cost) return { ok: false, reason: '은화가 ' + fSilver(u.cost - state.silver) + ' 부족합니다.' };
      return { ok: true };
    }
    default:
      return { ok: true };
  }
}

export function reduce(state, intent, ctx) {
  const { B, C } = ctx;
  const check = can(state, intent, ctx);
  if (!check.ok) return { ok: false, reason: check.reason, state };

  const s = clone(state);
  const rng = createRng(s.rngState);
  const effects = [];

  switch (intent.type) {
    case 'START_GAME': {
      s.phase = 'HUB';
      s.startedAt = Date.now();
      s.rumorShop = Rumors.rollShop(s, ctx, rng);
      s.offers = rollOffers(s, ctx, rng);
      s.rumors.push(Events.grantRumor(s, 'fact', ctx, rng));
      pushLedger(s, '[턴 01] 아버지의 장부 첫 장 — 확답 1건을 손에 넣었다', { kind: 'story', net: 0 });
      effects.push({ type: 'SFX', id: 'paper' });
      break;
    }
    case 'OPEN_MARKET':
      s.phase = 'MARKET';
      break;
    case 'CLOSE_MARKET':
      s.phase = 'HUB';
      break;
    case 'BUY': {
      const unit = Econ.buyPrice(s, s.city, intent.good, ctx);
      const total = unit * intent.qty;
      s.silver -= total;
      s.cargo[intent.good] += intent.qty;
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] ' + C.cities[s.city].name + ' · ' + C.goods[intent.good].name + ' ' + intent.qty + '단위 매입 · ' + fSilver(total) + ' 은화', { kind: 'buy', net: -total });
      effects.push({ type: 'SFX', id: 'coin' });
      break;
    }
    case 'SELL': {
      const unit = Econ.sellPrice(s, s.city, intent.good, ctx);
      const total = unit * intent.qty;
      s.silver += total;
      s.cargo[intent.good] -= intent.qty;
      const key = s.city + ':' + intent.good;
      s.depth[key] = (s.depth[key] || 0) + intent.qty;
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] ' + C.cities[s.city].name + ' · ' + C.goods[intent.good].name + ' ' + intent.qty + '단위 매도 · +' + fSilver(total) + ' 은화', { kind: 'sell', net: total });
      effects.push({ type: 'SFX', id: 'coin' });
      break;
    }
    case 'BUY_RUMOR': {
      const res = Rumors.buyRumor(s, intent.offerId, intent.grade, ctx, rng);
      if (!res.ok) return { ok: false, reason: res.reason, state };
      s.silver -= res.price;
      s.rumors.push(res.rumor);
      s.rumorShop = s.rumorShop.filter((o) => o.id !== intent.offerId);
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 소문 구입 · ' + gradeName(intent.grade) + ' · ' + C.cities[res.rumor.city].name + ' ' + C.goods[res.rumor.good].name + (res.warn ? ' · 리아의 경고' : ''), { kind: 'rumor', net: -res.price });
      effects.push({ type: 'SFX', id: 'rumor' });
      effects.push({ type: 'RIPPLE', city: res.rumor.city, good: res.rumor.good });
      break;
    }
    case 'PLAN_ROUTE':
      s.dest = intent.to;
      s.phase = 'ROUTE';
      break;
    case 'BACK':
      s.phase = 'MARKET';
      s.dest = null;
      break;
    case 'PICK_ROUTE': {
      const turns = routeTurns(s, intent.route, B);
      s.trip = {
        id: 'trip-' + s.seed + '-' + s.turn,
        settlementId: 'st-' + s.seed + '-' + s.turn + '-' + s.city + '-' + s.dest + '-' + intent.route,
        from: s.city,
        to: s.dest,
        route: intent.route,
        vessel: intent.route === 'sea' ? 'ship' : 'wagon',
        escort: intent.escort,
        turns: turns,
        turnsTotal: turns,
        turnsLeft: turns,
        settled: false,
        riskBonus: 0,
      };
      s.escort = intent.escort;
      s.eventsThisTrip = 0;
      s.event = null;
      s.phase = 'TRANSIT';
      if (intent.route === 'sea') {
        recordVerdict(s, {
          kind: 'sea',
          text: C.cities[s.trip.from].name + ' → ' + C.cities[s.trip.to].name + ' · 해상 항로 출항(범선) · 육로 두 계절을 한 계절로',
        });
      }
      s.event = Events.rollEvent(s, ctx, rng, intent.route);
      if (s.event) s.lastEventId = s.event.id;
      effects.push({ type: 'SFX', id: 'depart' });
      break;
    }
    case 'RESOLVE_EVENT': {
      const ch = s.event.choices.find((c) => c.id === intent.choiceId);
      const title = s.event.title;
      const plan = Events.resolveChoice(s, ch, ctx, rng);
      // 화물 손실
      for (const [g, q] of Object.entries(plan.lost)) {
        const take = Math.min(s.cargo[g] || 0, q);
        s.cargo[g] -= take;
        if (take > 0) plan.line = (plan.line ? plan.line + ' · ' : '') + C.goods[g].name + ' ' + take + '단위 손실';
      }
      s.silver = Math.max(0, s.silver + plan.silver);
      applyRep(s, plan.trust, plan.awe, B);
      s.trip.turnsLeft += plan.delay;
      s.trip.riskBonus += plan.risk;
      if (plan.rumorGrade) {
        s.rumors.push(Events.grantRumor(s, plan.rumorGrade, ctx, rng));
        s.rumorShop = s.rumorShop;
      }
      s.eventsThisTrip += 1;
      s.event = null;
      // 판결문 — 전술·해상 선택은 결과까지 한 줄로 남긴다.
      if (plan.verdict) recordVerdict(s, plan.verdict);
      else if (s.trip.route === 'sea') recordVerdict(s, { kind: 'wreck', text: title + ' — ' + ch.label + (plan.line ? ' · ' + plan.line : '') });
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] ' + C.cities[s.trip.from].name + '→' + C.cities[s.trip.to].name + ' · ' + ch.label + (plan.ledgerNote ? ' · ' + plan.ledgerNote : ''), { kind: 'event', net: plan.silver });
      effects.push({ type: 'SFX', id: plan.ledgerNote ? 'seal' : 'paper' });
      if (plan.line) effects.push({ type: 'TOAST', text: plan.line });
      break;
    }
    case 'ADVANCE': {
      s.trip.turnsLeft -= 1;
      if (s.trip.turnsLeft > 0) {
        s.event = Events.rollEvent(s, ctx, rng, s.trip.route);
        if (s.event) s.lastEventId = s.event.id;
      } else {
        s.city = s.trip.to;
        s.phase = 'SETTLE';
        s.settleChoice = null;
        s.settleResult = null;
        effects.push({ type: 'SFX', id: 'arrive' });
      }
      break;
    }
    case 'CONFIRM_SETTLEMENT': {
      const q = Econ.quoteSettlement(s, ctx, intent.choice);
      if (!q.ok) return { ok: false, reason: q.reason, state };
      if (s.settledIds.includes(s.trip.settlementId)) return { ok: false, reason: '이미 정산된 여정입니다.', state };
      const before = s.silver;
      let net = q.net;
      for (const g of Object.keys(q.sold)) {
        s.cargo[g] = Math.max(0, s.cargo[g] - q.sold[g]);
        const key = s.city + ':' + g;
        s.depth[key] = (s.depth[key] || 0) + q.sold[g];
      }
      if (before + net < 0) { net = -before; }
      s.silver = Math.max(0, before + net);
      applyRep(s, q.trust, q.awe, B);
      if (q.grudge) s.grudge[s.city] = s.turn + q.grudge - 1;
      const line = Econ.ledgerLine(q, s, ctx);
      pushLedger(s, line, { kind: 'settle', net: q.net, city: s.city });
      if (q.choice !== 'spot' || q.revenue > 0) {
        recordVerdict(s, {
          kind: q.choice,
          text: C.cities[s.city].name + ' 도착 — ' + choiceName(q.choice) + ' · ' + (q.net >= 0 ? '순이익 ' : '손실 ') + Math.abs(Math.round(q.net)) + ' 은화',
        });
      }
      s.settleResult = { ...q, net: q.net, line, silverBefore: before, silverAfter: s.silver };
      s.trip.settled = true;
      s.settledIds.push(s.trip.settlementId);
      if (q.choice === 'contract' || q.choice === 'delay' || q.choice === 'break') s.contract = null;
      effects.push({ type: 'SFX', id: q.greedy ? 'greed' : 'seal' });
      effects.push({ type: 'TOAST', text: line });
      break;
    }
    case 'NEXT_TURN': {
      endTurn(s, ctx, rng, effects);
      break;
    }
    case 'ACCEPT_CONTRACT': {
      const o = s.offers.find((x) => x.id === intent.id);
      s.contract = { ...o, acceptedTurn: s.turn, advance: o.advance };
      s.silver += o.advance;
      s.offers = s.offers.filter((x) => x.id !== o.id);
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 계약 · ' + o.client.name + ' · ' + C.goods[o.good].name + ' ' + o.qty + '단위 → ' + C.cities[o.city].name + ' (계약금 +' + fSilver(o.advance) + ')', { kind: 'contract', net: o.advance });
      effects.push({ type: 'SFX', id: 'paper' });
      break;
    }
    case 'REPAY': {
      const amount = intent.amount === 'all' ? Math.min(s.silver, s.debt) : Number(intent.amount);
      s.silver -= amount;
      s.debt -= amount;
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 채권자 도렌 · 상환 ' + fSilver(amount) + ' 은화 · 남은 빚 ' + fSilver(s.debt), { kind: 'repay', net: -amount });
      effects.push({ type: 'SFX', id: 'coin' });
      if (s.debt <= 0) {
        s.phase = 'ENDING';
        s.ending = {
          id: 'cleared',
          title: '빚의 장부가 닫혔다',
          body: '15번의 계절 안에 3,000 은화가 사라졌다. 남은 것은 아버지의 장부 한 권과, 당신의 이름으로 쓰인 새 장부 한 권이다.',
          trust: s.trust,
        };
        s.ending.verdict = buildVerdict(s, ctx);
      }
      break;
    }
    case 'UPGRADE': {
      const u = C.upgrades.find((x) => x.id === intent.id);
      s.silver -= u.cost;
      s.upgrades.push(u.id);
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 설비 · ' + u.name + ' · −' + fSilver(u.cost) + ' 은화', { kind: 'upgrade', net: -u.cost });
      effects.push({ type: 'SFX', id: 'paper' });
      break;
    }
    case 'REST': {
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] ' + C.cities[s.city].name + '에서 하루를 묵었다 · 잡비 ' + fSilver(B.misc.perTrip), { kind: 'rest', net: -B.misc.perTrip });
      s.silver = Math.max(0, s.silver - B.misc.perTrip);
      endTurn(s, ctx, rng, effects, true);
      break;
    }
    default:
      return { ok: false, reason: '알 수 없는 명령입니다.', state };
  }

  s.rngState = rng.state();
  return { ok: true, state: s, effects };
}

export function rollOffers(state, ctx, rng) {
  const { B, C } = ctx;
  if (state.contract) return [];
  if (!rng.chance(B.contract.offerChance)) return [];
  const city = rng.pick(C.cityOrder.filter((c) => c !== state.city));
  const good = rng.pick(C.goodOrder);
  const qty = Math.max(3, Math.round(B.contract.baseQty + state.trust * B.contract.qtyPerTrust));
  const unit = Econ.priceOf(state, city, good, ctx) * (1 + B.contract.premium);
  const dueTurn = state.turn + 2 + rng.int(2);
  const advance = Math.round(unit * qty * B.contract.advance);
  const clientByCity = { arden: 'guild', saltmier: 'order', velkar: 'miners', miren: 'landlord', castel: 'free' };
  const client = C.clients.find((c) => c.id === clientByCity[city]) || rng.pick(C.clients);
  return [{
    id: 'ct-' + state.turn + '-' + city + '-' + good,
    client, city, good, qty,
    unitPrice: Math.round(unit * 10) / 10,
    dueTurn, advance,
  }];
}

function endTurn(s, ctx, rng, effects, isRest) {
  const { B, C } = ctx;
  for (const k of Object.keys(s.depth)) s.depth[k] = s.depth[k] * (1 - B.demand.recover);
  s.rumors = s.rumors.filter((r) => r.expiresTurn >= s.turn);
  s.shocks = s.shocks.filter((x) => x.until >= s.turn + 1);
  for (const k of Object.keys(s.grudge)) if (s.grudge[k] < s.turn + 1) delete s.grudge[k];

  if (s.contract && s.turn >= s.contract.dueTurn) {
    s.contract = null;
    applyRep(s, -6, 0, B);
    pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 납기 초과 · ' + C.cities[s.city].name + ' 계약이 소멸했다 · 신뢰 −6', { kind: 'contract' });
  }

  s.turn += 1;
  s.trip = null;
  s.event = null;
  s.eventsThisTrip = 0;
  s.dest = null;
  s.settleResult = null;
  s.settleChoice = null;
  s.lastEventId = null;

  if (s.turn > B.chapter.turns) {
    s.phase = 'ENDING';
    s.ending = s.debt > 0
      ? {
          id: 'bankrupt',
          title: '열다섯 번째 계절',
          body: '빚은 남았고, 채권자는 기다리지 않았다. 장부는 압수되었고 마지막 장은 여전히 찢겨 있다. 아버지가 끝난 자리에서 당신도 끝났다.',
          trust: s.trust,
        }
      : { id: 'cleared', title: '빚의 장부가 닫혔다', body: '15번의 계절 안에 빚이 사라졌다.', trust: s.trust };
    s.ending.verdict = buildVerdict(s, ctx);
    effects.push({ type: 'SFX', id: 'ending' });
    return;
  }

  s.rumorShop = Rumors.rollShop(s, ctx, rng);
  s.offers = rollOffers(s, ctx, rng);
  s.escort = 0;
  s.phase = 'HUB';
  effects.push({ type: 'TURN_END' });
  // 야간 야영 — 턴을 넘기면 모닥불 곁에서 밤을 낸다(연출).
  effects.push({ type: 'CAMP', city: s.city });
  if (!isRest) effects.push({ type: 'SFX', id: 'turn' });
}
