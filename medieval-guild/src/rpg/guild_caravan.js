// 《잿빛 길드: 심연의 상인》 — 길드·카라반 순수 모듈 (MUSE, 블록19)
// 암시장 경매(예치/상회 환불/마감 원자 낙찰/한정 수량) + 카라반 호위 정산.
// 규칙: DOM 접근 없음, Math.random 금지, 상태 저장 없음(입력 -> 새 상태 반환).
// 난수는 인자 rng만 사용하며 두 형식을 모두 받는다:
//   - 함수형: rng() -> [0,1)
//   - 엔진형: rng.next() -> [0,1)   (src/rng.js createRng)
// rng가 없거나 잘못된 값을 주면 0으로 취급해 결정적으로 동작한다.
// 본체 조립(state 연결·연출)은 통합 담당이 맡는다. 수치는 테스트 가설이다.
//
// 원자성 규약: 경매/카라반 상태와 장부(ledger)는 항상 한 번의 반환으로 함께
// 바뀐다. 호출자는 반환된 state와 ledger를 함께 저장해야 한다. 옛 state를
// 재생(replay)하는 것은 순수 함수로 막을 수 없으므로, 저장된 최신 state를
// 다시 넣는 재시도(재접속·재로딩 포함)만 멱등을 보장한다.
//
// 장부(ledger) 형식: { silver: { [id]: 잔액 }, items: { [id]: { [itemId]: 수량 } } }
// 없는 id의 잔액/수량은 0으로 본다. 입력 state/ledger는 절대 변형하지 않는다.
// 거부(ok:false) 시에는 입력 state/ledger 참조를 그대로 돌려준다(무변경).

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const intAtLeast = (v, d, lo) => Math.max(lo, Math.floor(num(v, d)));
const isId = (v) => typeof v === 'string' && v.length > 0;

// rng 양쪽 호환 추첨. 반환값은 [0, 1) 로 고정한다(1이 와도 마지막 칸을 넘지 않음).
export function drawRng(rng) {
  const v = typeof rng === 'function' ? rng()
    : rng && typeof rng.next === 'function' ? rng.next() : NaN;
  return Number.isFinite(v) ? clamp(v, 0, 0.999999) : 0;
}

// 지갑 은화는 소수일 수 있다(#82 지갑 표현). 입찰액·보상 같은 거래 금액은
// 정수지만, 기존 잔액의 소수 부분을 내림으로 깎아서는 안 된다.
const silverOf = (ledger, id) => Math.max(0, num(ledger && ledger.silver && ledger.silver[id], 0));

// 장부 복제 후 은화 증감을 적용한다. 잔액은 음수가 되지 않는다(호출 전 검증 전제).
// 소수 잔액은 그대로 보존하고 정수 거래액만 더하고 뺀다.
function withSilver(ledger, deltas) {
  const silver = { ...((ledger && ledger.silver) || {}) };
  for (const [id, delta] of Object.entries(deltas)) {
    if (!delta) continue;
    silver[id] = Math.max(0, Math.max(0, num(silver[id], 0)) + delta);
  }
  return { silver, items: (ledger && ledger.items) || {} };
}

// ---------------------------------------------------------------- 암시장 경매
// 한정 수량(stock) 중 qty개를 한 번에 낙찰받는 단일 낙찰자 경매다.
// 입찰액 amount는 qty개 전체에 대한 총액이다.
// 예치 규약(닷 ACK):
//   - 신규/상회 입찰: 입찰액 전액을 지갑에서 예치로 옮기고, 밀려난 최고
//     입찰자에게는 기존 예치 전액을 같은 반환 안에서 환불한다.
//   - 자기 입찰 인상: 이미 예치된 금액과의 차액만 추가로 예치한다.
//     (전액을 다시 걷으면 이중 예치가 된다.)
//   - 어느 경우든 예치는 최고 입찰액과 정확히 같게 유지된다(escrowAmount).
// 마감 규약(닷 ACK): closeAuction은 낙찰자 아이템 지급 + 판매자 대금 지급 +
// 재고 차감 + 예치 해제를 한 번에 수행하고 status를 'settled'로 남긴다.
// 저장된 settled state로 재시도하면 지급 없이 멱등하게 끝난다(중복 지급 차단).
export const BLACK_MARKET_AUCTION = Object.freeze({
  defaultMinIncrement: 10,
  defaultDurationSec: 3600,
});

export function createAuction(opts = {}) {
  const stock = intAtLeast(opts.stock, 0, 0);
  const startsAt = num(opts.startsAt, 0);
  const endsAt = Number.isFinite(opts.endsAt)
    ? opts.endsAt
    : startsAt + intAtLeast(opts.durationSec, BLACK_MARKET_AUCTION.defaultDurationSec, 0);
  return {
    auctionId: isId(opts.auctionId) ? opts.auctionId : 'auction_1',
    itemId: isId(opts.itemId) ? opts.itemId : 'unknown_item',
    sellerId: isId(opts.sellerId) ? opts.sellerId : null,
    stock,
    remaining: stock,
    startPrice: intAtLeast(opts.startPrice, 1, 1),
    minIncrement: intAtLeast(opts.minIncrement, BLACK_MARKET_AUCTION.defaultMinIncrement, 1),
    startsAt,
    endsAt,
    status: stock > 0 ? 'open' : 'sold_out',
    highestBid: null, // { bidderId, amount, qty }
    escrowAmount: 0,
    winnerId: null,
    winningAmount: 0,
    grantedQty: 0,
    sellerProceeds: 0,
    settledAt: null,
  };
}

const bidReject = (auction, ledger, reason) => ({
  ok: false, reason, auction, ledger, escrowed: 0, refund: null,
});

// 입찰. bid = { bidderId, amount, qty?, now }
// 경계: now < startsAt 이면 개장 전이라 거부하고, now === startsAt 은 받는다.
// now === endsAt 이면 이미 마감이라 거부한다(마감은 closeAuction 몫).
export function placeBid(auction, ledger, bid = {}) {
  if (!auction) return bidReject(auction, ledger, 'no_auction');
  if (auction.status !== 'open') {
    return bidReject(auction, ledger, auction.status === 'sold_out' ? 'out_of_stock' : 'auction_closed');
  }
  if (!isId(bid.bidderId)) return bidReject(auction, ledger, 'invalid_bidder');
  if (auction.sellerId && bid.bidderId === auction.sellerId) {
    return bidReject(auction, ledger, 'seller_bid');
  }
  if (!Number.isFinite(bid.now)) return bidReject(auction, ledger, 'invalid_time');
  if (bid.now < num(auction.startsAt)) return bidReject(auction, ledger, 'auction_not_started');
  if (bid.now >= num(auction.endsAt)) return bidReject(auction, ledger, 'auction_ended');
  if (!isInt(bid.amount) || bid.amount <= 0) return bidReject(auction, ledger, 'invalid_amount');
  const qty = bid.qty === undefined ? 1 : bid.qty;
  if (!isInt(qty) || qty <= 0) return bidReject(auction, ledger, 'invalid_qty');
  if (qty > intAtLeast(auction.remaining, 0, 0)) return bidReject(auction, ledger, 'exceeds_stock');

  const prev = auction.highestBid;
  const selfRaise = !!(prev && prev.bidderId === bid.bidderId);
  if (!prev && bid.amount < intAtLeast(auction.startPrice, 1, 1)) {
    return bidReject(auction, ledger, 'below_start_price');
  }
  if (prev && !selfRaise
      && bid.amount < prev.amount + intAtLeast(auction.minIncrement, 1, 1)) {
    return bidReject(auction, ledger, 'below_min_increment');
  }
  // 자기 인상은 최소 인상폭을 강제하지 않되, 같은 금액/인하는 거부한다.
  if (selfRaise && bid.amount <= prev.amount) {
    return bidReject(auction, ledger, 'not_higher_than_own_bid');
  }

  // 실제 지갑에서 빠져나가는 금액: 자기 인상은 차액만, 그 외는 전액.
  const escrowed = selfRaise ? bid.amount - prev.amount : bid.amount;
  if (silverOf(ledger, bid.bidderId) < escrowed) {
    // 잔액 부족이면 밀려날 입찰자 환불도 일어나지 않는다(원자 거부).
    return bidReject(auction, ledger, 'insufficient_silver');
  }

  const deltas = { [bid.bidderId]: -escrowed };
  let refund = null;
  if (prev && !selfRaise) {
    deltas[prev.bidderId] = (deltas[prev.bidderId] || 0) + prev.amount;
    refund = { bidderId: prev.bidderId, amount: prev.amount };
  }
  return {
    ok: true,
    reason: null,
    auction: {
      ...auction,
      highestBid: { bidderId: bid.bidderId, amount: bid.amount, qty },
      escrowAmount: bid.amount,
    },
    ledger: withSilver(ledger, deltas),
    escrowed,
    refund,
  };
}

const closeReject = (auction, ledger, reason) => ({
  ok: false, reason, auction, ledger,
  alreadySettled: false, winnerId: null, grantedQty: 0, sellerProceeds: 0,
});

// 마감. opts = { now }  경계: now === endsAt 이면 마감할 수 있다.
// 입찰이 없으면 'closed_no_bids'로 끝나고 재고/장부는 그대로다.
// 재시도: settled/closed_no_bids/sold_out state를 다시 넣으면 지급·차감 없이
// alreadySettled:true 로 멱등하게 반환한다(재로딩 후 재시도 포함).
export function closeAuction(auction, ledger, opts = {}) {
  if (!auction) return closeReject(auction, ledger, 'no_auction');
  if (auction.status === 'settled' || auction.status === 'closed_no_bids'
      || auction.status === 'sold_out') {
    return {
      ok: true, reason: null, auction, ledger, alreadySettled: true,
      winnerId: auction.winnerId || null,
      grantedQty: 0, sellerProceeds: 0,
    };
  }
  if (!Number.isFinite(opts.now)) return closeReject(auction, ledger, 'invalid_time');
  if (opts.now < num(auction.endsAt)) return closeReject(auction, ledger, 'not_ended');

  const prev = auction.highestBid;
  if (!prev) {
    return {
      ok: true, reason: null, alreadySettled: false,
      auction: { ...auction, status: 'closed_no_bids', escrowAmount: 0, settledAt: opts.now },
      ledger, winnerId: null, grantedQty: 0, sellerProceeds: 0,
    };
  }

  // 한정 수량: 지급 수량은 남은 재고를 절대 넘지 않는다.
  const grantedQty = Math.min(intAtLeast(prev.qty, 1, 1), intAtLeast(auction.remaining, 0, 0));
  const proceeds = intAtLeast(prev.amount, 0, 0);
  const items = { ...((ledger && ledger.items) || {}) };
  if (grantedQty > 0) {
    const mine = { ...(items[prev.bidderId] || {}) };
    mine[auction.itemId] = intAtLeast(mine[auction.itemId], 0, 0) + grantedQty;
    items[prev.bidderId] = mine;
  }
  const nextLedger = auction.sellerId
    ? { ...withSilver(ledger, { [auction.sellerId]: proceeds }), items }
    : { silver: (ledger && ledger.silver) || {}, items };
  return {
    ok: true, reason: null, alreadySettled: false,
    auction: {
      ...auction,
      status: 'settled',
      remaining: intAtLeast(auction.remaining, 0, 0) - grantedQty,
      escrowAmount: 0,
      winnerId: prev.bidderId,
      winningAmount: proceeds,
      grantedQty,
      sellerProceeds: proceeds,
      settledAt: opts.now,
    },
    ledger: nextLedger,
    winnerId: prev.bidderId,
    grantedQty,
    sellerProceeds: proceeds,
  };
}

// 저장된 경매 state의 불변식 검사(재로딩 후 오염 탐지용).
export function validateAuction(auction) {
  const reasons = [];
  if (!auction || typeof auction !== 'object') return { ok: false, reasons: ['no_auction'] };
  if (intAtLeast(auction.remaining, 0, 0) > intAtLeast(auction.stock, 0, 0)) {
    reasons.push('remaining_exceeds_stock');
  }
  if (auction.status === 'open') {
    const expected = auction.highestBid ? intAtLeast(auction.highestBid.amount, 0, 0) : 0;
    if (intAtLeast(auction.escrowAmount, 0, 0) !== expected) reasons.push('escrow_mismatch');
  }
  if (auction.status === 'settled') {
    if (!isId(auction.winnerId)) reasons.push('settled_without_winner');
    if (intAtLeast(auction.escrowAmount, 0, 0) !== 0) reasons.push('settled_with_escrow');
    if (intAtLeast(auction.grantedQty, 0, 0) > intAtLeast(auction.stock, 0, 0)) {
      reasons.push('granted_exceeds_stock');
    }
  }
  return { ok: reasons.length === 0, reasons };
}

// ---------------------------------------------------------------- 카라반 호위
// 출발(departsAt) -> 도착(arrivesAt) 동안 호위하고 도착 시 보상을 정산한다.
// 시간 규약: 음수 경과(출발 전 조회/시계 역행)는 0으로, 초과 경과는 전체
// 소요시간으로 클램프한다. 진행률은 항상 [0,1]이다.
// 정산 규약: 도착 전 정산은 거부(무변경, rng 미소비). 도착 후 첫 정산만
// 습격 추첨 + 보상 지급을 하고 status를 'settled'로 남긴다. 저장된 settled
// state로 재시도하면 추첨·지급 없이 멱등하게 끝난다(중복 정산 차단).
export const CARAVAN_ESCORT = Object.freeze({
  defaultDurationSec: 1800,
  defaultAmbushChance: 0.25,
  ambushRewardPct: 0.5, // 습격당하면 보상 절반(내림)
});

export function createCaravan(opts = {}) {
  const departsAt = num(opts.departsAt, 0);
  const arrivesAt = Number.isFinite(opts.arrivesAt)
    ? opts.arrivesAt
    : departsAt + intAtLeast(opts.durationSec, CARAVAN_ESCORT.defaultDurationSec, 0);
  return {
    caravanId: isId(opts.caravanId) ? opts.caravanId : 'caravan_1',
    routeId: isId(opts.routeId) ? opts.routeId : 'unknown_route',
    escortId: isId(opts.escortId) ? opts.escortId : null,
    rewardSilver: intAtLeast(opts.rewardSilver, 0, 0),
    ambushChance: clamp(num(opts.ambushChance, CARAVAN_ESCORT.defaultAmbushChance), 0, 1),
    departsAt,
    arrivesAt,
    status: 'en_route',
    ambushed: null,
    paidSilver: 0,
    settledAt: null,
  };
}

// 진행 상태. 음수 시간은 클램프되어 progress가 음수가 되지 않는다.
export function caravanProgress(caravan, now) {
  if (!caravan) return { elapsedSec: 0, remainingSec: 0, durationSec: 0, progress: 0, arrived: false };
  const departsAt = num(caravan.departsAt);
  const arrivesAt = num(caravan.arrivesAt, departsAt);
  const durationSec = Math.max(0, arrivesAt - departsAt);
  const at = Number.isFinite(now) ? now : departsAt;
  const elapsedSec = clamp(at - departsAt, 0, durationSec);
  return {
    elapsedSec,
    remainingSec: Math.max(0, durationSec - elapsedSec),
    durationSec,
    progress: durationSec > 0 ? elapsedSec / durationSec : (at >= arrivesAt ? 1 : 0),
    arrived: at >= arrivesAt,
  };
}

export function rollCaravanAmbush(rng, chance) {
  return drawRng(rng) < clamp(num(chance, CARAVAN_ESCORT.defaultAmbushChance), 0, 1);
}

const settleReject = (caravan, ledger, reason) => ({
  ok: false, reason, caravan, ledger,
  alreadySettled: false, ambushed: null, paidSilver: 0,
});

// 호위 정산. opts = { now, escortId?, rng? }
// escortId는 caravan에 지정된 호위자와 다르면 거부한다(남의 카라반 정산 방지).
export function settleCaravanEscort(caravan, ledger, opts = {}) {
  if (!caravan) return settleReject(caravan, ledger, 'no_caravan');
  if (caravan.status === 'settled') {
    return {
      ok: true, reason: null, caravan, ledger,
      alreadySettled: true, ambushed: caravan.ambushed, paidSilver: 0,
    };
  }
  if (!Number.isFinite(opts.now)) return settleReject(caravan, ledger, 'invalid_time');
  const escortId = isId(opts.escortId) ? opts.escortId : caravan.escortId;
  if (!isId(escortId)) return settleReject(caravan, ledger, 'no_escort');
  if (caravan.escortId && escortId !== caravan.escortId) {
    return settleReject(caravan, ledger, 'escort_mismatch');
  }
  if (!caravanProgress(caravan, opts.now).arrived) {
    return settleReject(caravan, ledger, 'not_arrived');
  }

  const ambushed = rollCaravanAmbush(opts.rng, caravan.ambushChance);
  const base = intAtLeast(caravan.rewardSilver, 0, 0);
  const paidSilver = ambushed ? Math.floor(base * CARAVAN_ESCORT.ambushRewardPct) : base;
  return {
    ok: true, reason: null, alreadySettled: false, ambushed, paidSilver,
    caravan: {
      ...caravan, escortId, status: 'settled',
      ambushed, paidSilver, settledAt: opts.now,
    },
    ledger: withSilver(ledger, { [escortId]: paidSilver }),
  };
}

// 저장된 카라반 state의 불변식 검사(재로딩 후 오염 탐지용).
export function validateCaravan(caravan) {
  const reasons = [];
  if (!caravan || typeof caravan !== 'object') return { ok: false, reasons: ['no_caravan'] };
  if (caravan.status === 'settled') {
    if (!isId(caravan.escortId)) reasons.push('settled_without_escort');
    if (intAtLeast(caravan.paidSilver, 0, 0) > intAtLeast(caravan.rewardSilver, 0, 0)) {
      reasons.push('paid_exceeds_reward');
    }
  }
  if (num(caravan.arrivesAt) < num(caravan.departsAt)) reasons.push('arrives_before_departs');
  return { ok: reasons.length === 0, reasons };
}
