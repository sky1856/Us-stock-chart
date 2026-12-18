// qa/policy.js — 테스트·시뮬레이션용 플레이어 정책. UI를 거치지 않고 reduce만 쓴다.
import { reduce } from '../src/fsm.js';
import * as Econ from '../src/economy.js';
import * as Quests from '../src/rpg/quests.js';
import * as Prog from '../src/rpg/progression.js';
import * as Gear from '../src/rpg/gear.js';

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

/** 한 턴을 끝까지 진행한다(HUB → … → HUB/ENDING). opts.rpg === false 면 RPG 행동을 건너뛴다(기준선). */
export function playTurn(state, ctx, opts = {}) {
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
  // 풀 RPG — 의뢰 수령·수락·전투(기준선 비교에서는 opts.rpg=false)
  if (opts.rpg !== false) st = playRpg(st, ctx, opts);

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

  // 호위 의뢰가 있으면 그 목적지로 간다(도착하면 완료).
  if (opts.rpg !== false) {
    const escort = Prog.rpgOf(st).activeQuests.find((inst) => {
      const q = Quests.getQuest(inst.questId);
      return !inst.done && q && q.type === 'escort' && q.dest && q.dest !== st.city;
    });
    if (escort) dest = Quests.getQuest(escort.questId).dest;
  }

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

/** 풀 RPG 행동 — 의뢰 보상 수령 · 수락 · 전투형 의뢰 출동(공격/스킬/방어). 결정론적. */
function playRpg(st, ctx, opts = {}) {
  let s = st;
  // 1) 달성한 의뢰 보상 수령
  for (const inst of [...Prog.rpgOf(s).activeQuests]) {
    if (!inst.done) continue;
    const r = act(s, { type: 'CLAIM_QUEST_REWARD', instanceId: inst.instanceId }, ctx);
    if (r.ok) s = r.state;
  }
  // 2) 의뢰 수락 — 순보상 높은 순, 은화 여유(착수금 + 40)가 있을 때
  if (Prog.rpgOf(s).activeQuests.length < Prog.MAX_ACTIVE_QUESTS) {
    const cands = Quests.questsInCity(s.city)
      .map((q) => ({ q, net: Quests.cappedReward(q) - (q.cost || 0) }))
      .sort((a, b) => b.net - a.net);
    for (const { q } of cands) {
      if (Prog.rpgOf(s).activeQuests.length >= Prog.MAX_ACTIVE_QUESTS) break;
      if (!Quests.canAccept(q, Prog.questAcceptCtx(s)).ok) continue;
      if (s.silver - (q.cost || 0) < 40) continue;
      const r = act(s, { type: 'ACCEPT_QUEST', questId: q.id }, ctx);
      if (r.ok) s = r.state;
    }
  }
  // 3) 장비 — 보유(전리품 포함) 장비 중 슬롯별 최고가를 무료로 장착. 구매는 은화가 아주 넉넉할 때만(≥1100 여유).
  if (opts.gear !== false) {
    const rpg2 = Prog.rpgOf(s);
    for (const slot of ['weapon', 'armor', 'wagon', 'relic']) {
      const cur = rpg2.equipped[slot] ? Gear.getGear(rpg2.equipped[slot]) : null;
      const ownedBest = rpg2.inventory
        .map((id) => Gear.getGear(id))
        .filter((it) => it && it.slot === slot && (!cur || it.price > cur.price))
        .sort((a, b) => b.price - a.price)[0];
      if (ownedBest) {
        const r2 = act(s, { type: 'EQUIP_GEAR', itemId: ownedBest.id }, ctx);
        if (r2.ok) s = r2.state;
        continue;
      }
      const options = Gear.gearBySlot(slot)
        .filter((it) => (!cur || it.price > cur.price) && it.price <= 260)
        .sort((a, b) => a.price - b.price);
      const pick = options.find((it) => {
        const price = Gear.shopPrice(it, { cityCoef: Prog.cityShopCoef(s.city), trust: Prog.shopTrust(s) });
        return s.silver - price >= 1100;
      });
      if (!pick) continue;
      const r = act(s, { type: 'BUY_GEAR', itemId: pick.id }, ctx);
      if (!r.ok) continue;
      s = r.state;
      const r3 = act(s, { type: 'EQUIP_GEAR', itemId: pick.id }, ctx);
      if (r3.ok) s = r3.state;
    }
  }
  // 4) 전투형 의뢰(현상수배·유적 탐사) 출동 — 체력 낮으면 방어, 쿨마다 파트너 스킬
  for (const inst of [...Prog.rpgOf(s).activeQuests]) {
    if (inst.done) continue;
    const q = Quests.getQuest(inst.questId);
    if (!q || q.type === 'escort') continue;
    const start = act(s, { type: 'START_COMBAT', instanceId: inst.instanceId }, ctx);
    if (!start.ok) continue;
    s = start.state;
    let guard = 0;
    while (s.phase === 'COMBAT' && guard++ < 30) {
      const battle = s.rpg.combat.battle;
      const aliveParty = battle.party.filter((u) => u.hp > 0);
      const hpFrac = aliveParty.reduce((a, u) => a + u.hp, 0) / Math.max(1, aliveParty.reduce((a, u) => a + u.maxHp, 0));
      let action = { type: 'attack' };
      if (hpFrac < 0.3) action = { type: 'defend' };
      else if ((battle.skillCd || 0) === 0) action = { type: 'skill', skill: Prog.partnerSkillFor(battle).id };
      const r = act(s, { type: 'COMBAT_ACTION', action }, ctx);
      if (!r.ok) break;
      s = r.state;
    }
    for (const inst2 of [...Prog.rpgOf(s).activeQuests]) {
      if (!inst2.done) continue;
      const r = act(s, { type: 'CLAIM_QUEST_REWARD', instanceId: inst2.instanceId }, ctx);
      if (r.ok) s = r.state;
    }
  }
  return s;
}

/** 챕터를 끝까지(최대 maxTurns) 진행한다. opts 그대로 playTurn에 전달. */
export function playChapter(seedState, ctx, maxTurns = 16, opts = {}) {
  let st = seedState;
  let turns = 0;
  const trace = [];
  while (st.phase !== 'ENDING' && turns < maxTurns) {
    const before = st;
    st = playTurn(st, ctx, opts);
    if (st === before) break; // 교착
    turns += 1;
    trace.push({ turn: st.turn, silver: Math.round(st.silver), debt: Math.round(st.debt), trust: st.trust, awe: st.awe, phase: st.phase });
  }
  return { state: st, turns, trace };
}
