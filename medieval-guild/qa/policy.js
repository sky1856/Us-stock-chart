// qa/policy.js — 테스트·시뮬레이션용 플레이어 정책. UI를 거치지 않고 reduce만 쓴다.
import { reduce } from '../src/fsm.js';
import * as Econ from '../src/economy.js';

export function act(state, intent, ctx, { strict = false } = {}) {
  const res = reduce(state, intent, ctx);
  if (!res.ok) {
    if (strict) throw new Error('rejected ' + intent.type + ': ' + res.reason);
    return { ok: false, state, reason: res.reason };
  }
  return { ok: true, state: res.state, effects: res.effects };
}

function planFrom(state, ctx) {
  const { C } = ctx;
  let best = null;
  for (const good of C.goodOrder) {
    const buy = Econ.buyPrice(state, state.city, good, ctx);
    const qty = Econ.maxBuy(state, state.city, good, ctx);
    if (qty < 1) continue;
    for (const dest of C.cityOrder) {
      if (dest === state.city) continue;
      const sell = Econ.estimatedSellPrice(state, dest, good, ctx);
      const margin = (sell - buy) * qty;
      if (!best || margin > best.margin) best = { good, dest, buy, sell, qty, margin };
    }
  }
  return best;
}

function potentialFrom(state, city, ctx) {
  const { C } = ctx;
  let best = null;
  for (const good of C.goodOrder) {
    const buy = Econ.buyPrice(state, city, good, ctx);
    const budgetQty = buy > 0 ? Math.floor(state.silver / buy) : 0;
    const qty = Math.min(budgetQty, Math.floor(Econ.capacity(state, ctx.B) / ctx.B.good[good].weight));
    if (qty < 1) continue;
    for (const dest of C.cityOrder) {
      if (dest === city) continue;
      const sell = Econ.promisedPriceOf(state, dest, good, ctx) * ctx.B.price.sellSpread;
      const margin = (sell - buy) * qty;
      if (!best || margin > best.margin) best = { margin };
    }
  }
  return best ? best.margin : -1e9;
}

/** 한 턴을 끝까지 진행한다(HUB → … → HUB/ENDING). */
export function playTurn(state, ctx) {
  let st = state;
  if (st.phase === 'TITLE') st = act(st, { type: 'START_GAME' }, ctx, { strict: true }).state;

  // HUB: 계약 수락 · 상환
  if (st.debt > 0 && st.silver > 1100) {
    const r = act(st, { type: 'REPAY', amount: 600 }, ctx);
    if (r.ok) st = r.state;
  }
  if (st.turn >= 14 && st.debt > 0 && st.silver > st.debt) {
    const r = act(st, { type: 'REPAY', amount: 'all' }, ctx);
    if (r.ok) st = r.state;
  }
  if (!st.contract && st.offers && st.offers.length) {
    const r = act(st, { type: 'ACCEPT_CONTRACT', id: st.offers[0].id }, ctx);
    if (r.ok) st = r.state;
  }

  // MARKET
  if (st.phase === 'HUB') st = act(st, { type: 'OPEN_MARKET' }, ctx, { strict: true }).state;
  // 지금 도시에서 팔 수 있는 것은 판다(계약 품목은 남긴다)
  for (const g of ctx.C.goodOrder) {
    const hold = st.cargo[g] || 0;
    if (hold <= 0) continue;
    const keep = st.contract && st.contract.good === g ? Math.min(hold, st.contract.qty) : 0;
    const sellQty = hold - keep;
    if (sellQty > 0) {
      const r = act(st, { type: 'SELL', good: g, qty: sellQty }, ctx);
      if (r.ok) st = r.state;
    }
  }

  let plan = planFrom(st, ctx);
  let dest = plan ? plan.dest : null;

  if (st.contract) {
    const need = Max(0, st.contract.qty - (st.cargo[st.contract.good] || 0));
    if (need > 0) {
      const unit = Econ.buyPrice(st, st.city, st.contract.good, ctx);
      const qty = Math.min(need, Econ.maxBuy(st, st.city, st.contract.good, ctx));
      if (qty > 0 && unit * qty <= st.silver) {
        const r = act(st, { type: 'BUY', good: st.contract.good, qty }, ctx);
        if (r.ok) st = r.state;
      }
    }
    dest = st.contract.city;
  } else if (plan && plan.margin >= 25) {
    const r = act(st, { type: 'BUY', good: plan.good, qty: plan.qty }, ctx);
    if (r.ok) st = r.state;
  } else {
    // 지금 도시에서 장사가 안 되면, 다음 도시의 기회를 보고 빈 마차로 이동한다.
    let bestCity = null, bestPot = -1e9;
    for (const c of ctx.C.cityOrder) {
      if (c === st.city) continue;
      const pot = potentialFrom(st, c, ctx);
      if (pot > bestPot) { bestPot = pot; bestCity = c; }
    }
    dest = bestCity;
  }

  if (!dest || dest === st.city) dest = ctx.C.cityOrder.find((c) => c !== st.city);

  // ROUTE
  const r1 = act(st, { type: 'PLAN_ROUTE', to: dest }, ctx);
  if (!r1.ok) return st;
  st = r1.state;
  const water = Econ.seasonKey(st.turn, ctx.B) !== 'winter' && st.cargo.spice + st.cargo.jewel > 14;
  const route = Econ.isSeaPair(st.city, dest) ? 'sea' : (water ? 'water' : 'road');
  const escort = st.silver > 350 ? 1 : 0;
  const r2 = act(st, { type: 'PICK_ROUTE', route, escort }, ctx);
  if (!r2.ok) return st;
  st = r2.state;

  // TRANSIT
  let guard = 0;
  while (st.phase === 'TRANSIT' && guard++ < 8) {
    if (st.event) {
      const picked = pickChoice(st, ctx);
      const r = act(st, { type: 'RESOLVE_EVENT', choiceId: picked.id }, ctx);
      if (!r.ok) return st;
      st = r.state;
    } else {
      const r = act(st, { type: 'ADVANCE' }, ctx);
      if (!r.ok) return st;
      st = r.state;
    }
  }

  // SETTLE
  if (st.phase === 'SETTLE') {
    const hasContract = st.contract && st.contract.city === st.city;
    let choice = 'spot';
    if (hasContract) {
      const q = Econ.quoteSettlement(st, ctx, 'contract');
      const d = Econ.quoteSettlement(st, ctx, 'delay');
      if (q.ok) choice = 'contract';
      else if (d.ok) choice = 'delay';
      else choice = 'greed';
    } else if (st.trust > 60) {
      choice = 'spot';
    } else {
      choice = 'greed';
    }
    let r = act(st, { type: 'CONFIRM_SETTLEMENT', choice }, ctx);
    if (!r.ok) r = act(st, { type: 'CONFIRM_SETTLEMENT', choice: 'spot' }, ctx);
    if (r.ok) st = r.state;
    const r3 = act(st, { type: 'NEXT_TURN' }, ctx);
    if (r3.ok) st = r3.state;
  }
  return st;
}

function Max(a, b) { return a > b ? a : b; }

/** 이벤트 선택 — 전술이 있으면 호위·위압·은화를 보고 고르고, 아니면 첫 선택지(곡물 요구는 피한다). */
function pickChoice(st, ctx) {
  const choices = st.event.choices;
  const tactics = choices.filter((c) => c.effects && c.effects.tactic);
  if (tactics.length) {
    const B = ctx.B;
    const strong = st.awe >= B.tactic.chargeAwe || st.escort >= B.tactic.chargeEscort;
    const charge = tactics.find((c) => c.effects.tactic === 'charge');
    const bait = tactics.find((c) => c.effects.tactic === 'bait');
    const toll = tactics.find((c) => c.effects.tactic === 'toll');
    const tollCost = toll ? (toll.effects.tacticSilver != null ? toll.effects.tacticSilver : B.tactic.tollSilver) : Infinity;
    if (strong && charge) return charge;
    if (toll && st.silver >= tollCost) return toll;
    if (bait) return bait;
  }
  for (const c of choices) {
    const need = c.effects && c.effects.goods && c.effects.goods.grain;
    if (!need || (st.cargo.grain || 0) >= -need) return c;
  }
  return choices[0];
}

/** 챕터를 끝까지(최대 maxTurns) 진행한다. */
export function playChapter(seedState, ctx, maxTurns = 16) {
  let st = seedState;
  let turns = 0;
  const trace = [];
  while (st.phase !== 'ENDING' && turns < maxTurns) {
    const before = st;
    st = playTurn(st, ctx);
    if (st === before) break; // 교착
    turns += 1;
    trace.push({ turn: st.turn, silver: Math.round(st.silver), debt: Math.round(st.debt), trust: st.trust, awe: st.awe, phase: st.phase });
  }
  return { state: st, turns, trace };
}
