// 경제 — 가격 공식·거래·정산. 전부 순수 함수(상태를 바꾸지 않는다).
import { clamp } from './format.js';
import * as Prog from './rpg/progression.js';

export const SEASON_KEYS = ['spring', 'summer', 'autumn', 'winter'];
export const SEASON_NAMES = { spring: '봄', summer: '여름', autumn: '가을', winter: '겨울' };

// 호위 단계 0/1/2/3 → balance.json escort 키(없음·용병·기병·정예).
// (구 버그: `1Cost`·`2Cost`로 잘못 조회해 18·48·150이 정산에서 0 처리됐다.)
export const ESCORT_KEYS = Object.freeze(['none', 'merc', 'cavalry', 'elite']);
export function escortKey(level) {
  const i = Math.max(0, Math.min(ESCORT_KEYS.length - 1, Math.floor(Number(level) || 0)));
  return ESCORT_KEYS[i];
}
export function escortCost(level, B) {
  return (B && B.escort && B.escort[escortKey(level) + 'Cost']) || 0;
}

export function seasonKey(turn, B) {
  return SEASON_KEYS[Math.floor((turn - 1) / B.turn.perSeason) % SEASON_KEYS.length];
}
export function seasonName(turn, B) { return SEASON_NAMES[seasonKey(turn, B)]; }
export function dayOf(turn, B) { return (turn - 1) * B.turn.days + 1; }
export function monthOf(turn, B) { return Math.min(12, 1 + Math.floor((dayOf(turn, B) - 1) / 30)); }

export function capacity(state, B) {
  let cap = B.cargo.capacity;
  if (state.upgrades.includes('wagon1')) cap = B.upgrade.wagon1.cap;
  if (state.upgrades.includes('wagon2')) cap = B.upgrade.wagon2.cap;
  // RPG 성장·장비 보너스(수레지기 +2, 마차 파츠 cargo) — 기본은 0
  return cap + Prog.capacityBonus(state);
}

/* ── 해상 항로 — 살트미어 ↔ 카스텔 로쉬 전용 수로 ── */
export const SEA_PAIR = ['castel', 'saltmier'];
export function isSeaPair(a, b) {
  if (!a || !b || a === b) return false;
  const key = [a, b].slice().sort().join('-');
  return key === SEA_PAIR.slice().sort().join('-');
}
/** 경로별 이동 턴 — 이 항구 구간의 육로만 해안 절벽을 돌아 longHaulTurns(2턴)이다. */
export function routeTurnsFor(route, from, to, B) {
  const base = B.route['turns' + route[0].toUpperCase() + route.slice(1)] || 1;
  if (route !== 'sea' && isSeaPair(from, to)) return Math.max(base, B.route.longHaulTurns || base);
  return base;
}
/** 해상 대량 수송 이점 — 실어 나른 단위수가 많을수록 매출 보너스가 커진다(상한 있음). */
export function seaBulkBonus(unitsSold, B) {
  if (!(unitsSold > 0)) return 0;
  return Math.min(B.route.seaBulkMax || 0, (B.route.seaBulkPerUnit || 0) * unitsSold);
}

export function goodWeight(state, good, B, route) {
  let w = B.good[good].weight;
  if (route === 'water' && (good === 'spice' || good === 'jewel')) w *= 1 - B.route.waterWeightCut;
  return w;
}

export function cargoWeight(state, B, route) {
  return Object.keys(state.cargo).reduce((s, g) => s + state.cargo[g] * goodWeight(state, g, B, route), 0);
}

export function demandFactor(state, city, good, B) {
  const d = state.depth[city + ':' + good] || 0;
  return Math.max(B.demand.floor, 1 - B.demand.perUnit * d);
}

function shockFor(state, city, good) {
  let m = 1;
  for (const s of state.shocks) {
    if (s.city === city && s.good === good && s.until >= state.turn) m *= s.mult;
  }
  return m;
}

function rumorFor(state, city, good) {
  let best = null;
  for (const r of state.rumors) {
    if (r.city !== city || r.good !== good) continue;
    if (r.expiresTurn < state.turn) continue;
    if (!best || Math.abs(r.actual - 1) > Math.abs(best.actual - 1)) best = r;
  }
  return best;
}

export function activeRumor(state, city, good) {
  return rumorFor(state, city, good);
}

export function grudgeFor(state, city) {
  const until = state.grudge[city] || 0;
  return until >= state.turn;
}

/** 가격 = 기준가 × 도시계수 × 계절계수 × 정세(지역충격) × 소문계수 */
export function priceOf(state, city, good, ctx) {
  const { B } = ctx;
  let p = B.good[good].base * B.coef[city][good];
  const sc = B.season[seasonKey(state.turn, B)][good];
  if (sc) p *= sc;
  p *= shockFor(state, city, good);
  const r = rumorFor(state, city, good);
  if (r) p *= r.actual;
  return p;
}

export function buyPrice(state, city, good, ctx) {
  return priceOf(state, city, good, ctx) * ctx.B.price.buySpread * Prog.buyPriceMult(state);
}

export function sellPrice(state, city, good, ctx) {
  const { B } = ctx;
  let p = priceOf(state, city, good, ctx) * B.price.sellSpread;
  p *= demandFactor(state, city, good, B);
  if (grudgeFor(state, city)) p *= 1 - B.greed.grudgeSell;
  return p * Prog.sellPriceMult(state);
}

/** 도착 예상가 — 소문의 '예고값(promised)'으로 계산한다. 실제 시장은 도착해야 안다. */
export function promisedPriceOf(state, city, good, ctx) {
  const { B } = ctx;
  let p = B.good[good].base * B.coef[city][good];
  const sc = B.season[seasonKey(state.turn, B)][good];
  if (sc) p *= sc;
  p *= shockFor(state, city, good);
  let best = null;
  for (const r of state.rumors) {
    if (r.city !== city || r.good !== good || r.expiresTurn < state.turn) continue;
    if (!best || Math.abs(r.promised - 1) > Math.abs(best.promised - 1)) best = r;
  }
  if (best) p *= best.promised;
  return p;
}

export function estimatedSellPrice(state, city, good, ctx) {
  const { B } = ctx;
  return promisedPriceOf(state, city, good, ctx) * B.price.sellSpread * demandFactor(state, city, good, B) * Prog.sellPriceMult(state);
}

export function maxAffordable(state, city, good, ctx) {
  const unit = buyPrice(state, city, good, ctx);
  return unit <= 0 ? 0 : Math.floor(state.silver / unit);
}

export function maxLoadable(state, city, good, ctx) {
  const B = ctx.B;
  const free = capacity(state, B) - cargoWeight(state, B);
  const w = B.good[good].weight;
  return Math.max(0, Math.floor(free / w + 1e-9));
}

/** 매입 가능 수량 상한 = 은화와 적재 칸 중 작은 쪽 (브리프 불변식: 적재 초과 불가) */
export function maxBuy(state, city, good, ctx) {
  return Math.min(maxAffordable(state, city, good, ctx), maxLoadable(state, city, good, ctx));
}

export function sellUnitValue(state, city, ctx) {
  const { B } = ctx;
  return Object.keys(state.cargo).reduce(
    (sum, g) => sum + state.cargo[g] * sellPrice(state, city, g, ctx), 0
  );
}

export function cargoUnits(state) {
  return Object.keys(state.cargo).reduce((s, g) => s + state.cargo[g], 0);
}

export function minTradePrice(state, city, ctx) {
  const { B, C } = ctx;
  return Math.min(...C.goodOrder.map((g) => buyPrice(state, city, g, ctx)));
}

/** 도시 시장 6줄 (읽기용) */
export function marketView(state, city, ctx) {
  const { B, C } = ctx;
  return C.goodOrder.map((g) => {
    const buy = buyPrice(state, city, g, ctx);
    const sell = sellPrice(state, city, g, ctx);
    const ref = B.good[g].base;
    const r = activeRumor(state, city, g);
    return {
      good: g, buy, sell, ref,
      held: state.cargo[g] || 0,
      weight: B.good[g].weight,
      demand: demandFactor(state, city, g, B),
      rumor: r ? r.dir : null,
      rumorGrade: r ? r.grade : null,
      shock: shockFor(state, city, g),
      change: (buy - ref) / ref,
    };
  });
}

/**
 * 도착 정산 견적 — 순수(난수 없음). 같은 상태·같은 선택이면 항상 같은 숫자.
 * choice: contract | delay | greed | break | spot
 */
export function quoteSettlement(state, ctx, choice) {
  const { B } = ctx;
  const city = state.city;
  const trip = state.trip;
  const contract = state.contract && state.contract.city === city ? state.contract : null;
  const cargo = { ...state.cargo };
  const sold = {};
  let revenue = 0;
  let trust = 0;
  let awe = 0;
  let penalty = 0;
  let grudge = 0;
  let greedy = false;
  let contractQty = 0;

  const sellUnits = (good, qty, factor = 1) => {
    qty = Math.min(qty, cargo[good] || 0);
    if (qty <= 0) return 0;
    const unit = sellPrice(state, city, good, ctx) * factor;
    revenue += unit * qty;
    sold[good] = (sold[good] || 0) + qty;
    cargo[good] -= qty;
    return unit * qty;
  };

  if (choice === 'contract' || choice === 'delay' || choice === 'break') {
    if (!contract) return { ok: false, reason: '이 도시에 계약이 없습니다.' };
    const held = state.cargo[contract.good] || 0;
    if (held < contract.qty) {
      return { ok: false, reason: '납품할 물량이 모자랍니다. ' + contract.qty + '단위 중 ' + held + '단위뿐입니다.' };
    }
    const value = contract.qty * contract.unitPrice;
    contractQty = contract.qty;
    if (choice === 'contract') {
      if (state.turn > contract.dueTurn) return { ok: false, reason: '납기가 지났습니다. 이제 계약 이행이 아닙니다.' };
      sellUnits(contract.good, contract.qty, contract.unitPrice / sellPrice(state, city, contract.good, ctx));
      trust += B.rep.trustContract;
    } else if (choice === 'delay') {
      sellUnits(contract.good, contract.qty, (contract.unitPrice * (1 + B.contract.delayPremium)) / sellPrice(state, city, contract.good, ctx));
      const cut = state.upgrades.includes('talentAccountant') ? B.upgrade.talentAccountant.penaltyCut : 0;
      penalty += value * B.contract.delayPenalty * (1 - cut);
      trust += B.rep.trustDelay;
    } else {
      penalty += value * B.contract.breakPenalty;
      trust += B.rep.trustBreak;
      awe += B.rep.aweBreak;
    }
  } else if (choice === 'greed') {
    const boost = state.shocks.some((s) => s.city === city && s.mult >= 1.25 && s.until >= state.turn);
    sellUnitsAll(cargo, (g, qty) => {
      const factor = boost ? B.greed.famineMult : B.greed.spotMult;
      return sellUnits(g, qty, factor);
    });
    greedy = true;
    trust += B.rep.trustGreed;
    awe += B.rep.aweGreed;
    grudge = B.greed.grudgeTurns;
  }

  // 남은 화물은 현물 판매
  sellUnitsAll(cargo, (g, qty) => sellUnits(g, qty, 1));

  // 해상 항로 — 대량 수송 이점(매출 보너스)
  const unitsSold = Object.values(sold).reduce((a, b) => a + b, 0);
  const bulkBonus = trip && trip.route === 'sea' ? seaBulkBonus(unitsSold, B) : 0;
  if (bulkBonus > 0) revenue *= 1 + bulkBonus;

  const tollRate = trip ? B.route[trip.route + 'Toll'] || 0 : 0;
  const toll = revenue * tollRate;
  const escortFee = trip ? escortCost(trip.escort, B) : 0;
  const misc = B.misc.perTrip;
  const cost = toll + escortFee + misc + penalty;
  const net = revenue - cost;

  return {
    ok: true, choice, city, revenue, toll, escortFee, misc, penalty, cost, net,
    trust, awe, grudge, greedy, sold, contractQty, contract,
    bulkBonus, unitsSold,
    boost: choice === 'greed' && state.shocks.some((s) => s.city === city && s.mult >= 1.25 && s.until >= state.turn),
  };
}

function sellUnitsAll(cargo, fn) {
  for (const g of Object.keys(cargo)) {
    if (cargo[g] > 0) fn(g, cargo[g]);
  }
}

/** 정산 1줄 — 이 게임의 대사. */
export function ledgerLine(quote, state, ctx) {
  const { C } = ctx;
  const parts = [];
  const t = String(state.turn).padStart(2, '0');
  parts.push('[턴 ' + t + ']');
  parts.push(C.cities[quote.city].name);
  const soldGoods = Object.keys(quote.sold).filter((g) => quote.sold[g] > 0);
  if (soldGoods.length === 0) {
    parts.push('빈 마차');
  } else {
    const main = soldGoods.sort((a, b) => quote.sold[b] - quote.sold[a])[0];
    parts.push(C.goods[main].name + ' ' + quote.sold[main] + '단위');
    if (soldGoods.length > 1) parts.push('외 ' + (soldGoods.length - 1) + '종');
  }
  if (quote.greedy) parts.push((quote.boost ? '폭리 ×' + ctx.B.greed.famineMult.toFixed(2) : '폭리 ×' + ctx.B.greed.spotMult.toFixed(2)));
  if (quote.bulkBonus > 0) parts.push('대량 수송 +' + Math.round(quote.bulkBonus * 100) + '%');
  if (quote.choice === 'contract') parts.push('계약 이행');
  if (quote.choice === 'delay') parts.push('지연 납품 · 위약금 ' + Math.round(quote.penalty));
  if (quote.choice === 'break') parts.push('파기 · 위약금 ' + Math.round(quote.penalty));
  parts.push((quote.net >= 0 ? '순이익 ' : '손실 ') + Math.abs(Math.round(quote.net)).toLocaleString('ko-KR'));
  if (quote.trust) parts.push('신뢰 ' + (quote.trust > 0 ? '+' : '−') + Math.abs(quote.trust));
  if (quote.awe) parts.push('위압 +' + quote.awe);
  return parts.join(' · ');
}

export function repairEstimate(state, ctx) {
  return 35;
}

export function trustCapClamp(trust, awe, B) {
  let t = clamp(trust, 0, 100);
  let a = clamp(awe, 0, 100);
  const cap = B.rep.cap;
  if (t + a > cap) {
    const over = t + a - cap;
    const share = t / (t + a || 1);
    t -= over * share;
    a -= over * (1 - share);
  }
  return [Math.round(t), Math.round(a)];
}
