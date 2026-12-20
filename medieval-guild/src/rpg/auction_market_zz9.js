// ZZ9 거래소/경매 시세·수수료·최저가 시뮬레이션 순수 로직 팩
// 순수 ES module: DOM 없음, Math.random 없음, 입력→반환만 수행한다.
// 모든 수치는 테스트 가설이며 본편 경제 밸런스로 확정된 값이 아니다.
// 오염 입력(getter/sparse/프로토타입 키/거대 수치)은 descriptor 스냅샷으로
// fail-closed 처리한다. getter는 절대 실행하지 않는다.

export const VERIFICATION_LEVELS = Object.freeze({
  MODULE: 'module_only',        // 이 파일의 순수 로직 QA만 통과
  INTEGRATED: 'integrated',     // 본편 거래소/원장/저장과 연결 검증 (미검증)
  DEVICE: 'device_verified',    // 실기기 화면 검증 (미검증)
});

const MAX_PRICE = 10000000;          // 은화 상한 (테스트 가설)
const MAX_LISTINGS = 500;
const MAX_HISTORY = 365;
const MAX_STEPS = 365;
const ANTI_SNIPE_WINDOW_SEC = 300;   // 종료 임박 입찰 시 연장 창
const ANTI_SNIPE_EXTEND_SEC = 300;
const MAX_EXTENSIONS = 5;

export const FEE_POLICY = Object.freeze({
  listingFeeBps: 100,        // 등록 수수료 1%
  listingFeeMin: 1,
  listingFeeMax: 5000,
  commissionBps: 500,        // 낙찰 수수료 5%
  commissionMin: 1,
  commissionMax: 50000,
  cancelFeeBps: 200,         // 입찰 있는 경매 취소 위약 2%
  cancelFeeMax: 10000,
  minIncrementBps: 500,      // 최소 입찰 인상폭 5%
  floorRatioBps: 7000,       // 권장 최저가 = 중앙값의 70%
  ceilingRatioBps: 15000,    // 권장 상한가 = 중앙값의 150%
});

// 카테고리: 수수료 할인(bps, 낙찰 수수료에서 차감)과 한글 라벨
export const MARKET_CATEGORIES = Object.freeze({
  weapon:   Object.freeze({ labelKo: '무기',     commissionDiscountBps: 0 }),
  armor:    Object.freeze({ labelKo: '방어구',   commissionDiscountBps: 0 }),
  accessory:Object.freeze({ labelKo: '장신구',   commissionDiscountBps: 50 }),
  material: Object.freeze({ labelKo: '재료',     commissionDiscountBps: 200 }),
  consumable:Object.freeze({ labelKo: '소모품',  commissionDiscountBps: 100 }),
  gem:      Object.freeze({ labelKo: '보석',     commissionDiscountBps: 0 }),
  scroll:   Object.freeze({ labelKo: '주문서',   commissionDiscountBps: 50 }),
  cosmetic: Object.freeze({ labelKo: '외형',     commissionDiscountBps: 0 }),
});

const GRADES = Object.freeze({
  common:    Object.freeze({ labelKo: '일반', floorMultiplierBps: 8000 }),
  rare:      Object.freeze({ labelKo: '희귀', floorMultiplierBps: 9000 }),
  epic:      Object.freeze({ labelKo: '영웅', floorMultiplierBps: 10000 }),
  legendary: Object.freeze({ labelKo: '전설', floorMultiplierBps: 11000 }),
  ancient:   Object.freeze({ labelKo: '고대', floorMultiplierBps: 12000 }),
});

// ---------- descriptor 스냅샷 (getter 미실행, fail-closed) ----------
function snapObject(input, allowedKeys, requiredKeys) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return null;
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) return null;
  const descs = Object.getOwnPropertyDescriptors(input);
  const ownKeys = Reflect.ownKeys(descs);
  const allowed = new Set(allowedKeys);
  const out = {};
  for (const key of ownKeys) {
    if (typeof key !== 'string' || !allowed.has(key)) return null;
    const d = descs[key];
    if (!('value' in d)) return null; // accessor(getter/setter) 거부, 호출 안 함
    out[key] = d.value;
  }
  for (const key of requiredKeys) {
    if (!Object.prototype.hasOwnProperty.call(out, key)) return null;
  }
  return out;
}

function snapArray(input, maxLen) {
  if (!Array.isArray(input)) return null;
  const lenDesc = Object.getOwnPropertyDescriptor(input, 'length');
  if (!lenDesc || !('value' in lenDesc)) return null;
  const len = lenDesc.value;
  if (!Number.isSafeInteger(len) || len < 0 || len > maxLen) return null;
  // length 외 추가 own 프로퍼티 거부
  for (const key of Reflect.ownKeys(input)) {
    if (key === 'length') continue;
    if (typeof key !== 'string') return null;
    const idx = Number(key);
    if (!Number.isSafeInteger(idx) || String(idx) !== key || idx < 0 || idx >= len) return null;
  }
  const out = new Array(len);
  for (let i = 0; i < len; i++) {
    const d = Object.getOwnPropertyDescriptor(input, String(i));
    if (!d || !('value' in d)) return null; // sparse hole / getter 거부
    out[i] = d.value;
  }
  return out;
}

const ID_RE = /^[a-z][a-z0-9_]{2,63}$/;
const RECEIPT_RE = /^[a-z][a-z0-9_:.-]{2,95}$/;
const KO_RE = /^[가-힣][가-힣0-9 ]{0,29}$/;

function isId(v) { return typeof v === 'string' && ID_RE.test(v); }
function isReceipt(v) { return typeof v === 'string' && RECEIPT_RE.test(v); }
function isIntIn(v, lo, hi) { return Number.isSafeInteger(v) && v >= lo && v <= hi; }
function isPrice(v) { return isIntIn(v, 1, MAX_PRICE); }

function fail(reason) { return Object.freeze({ ok: false, reason }); }

// bps 수수료: BigInt로 정확히 올림 계산 후 상·하한 클램프
function feeOf(price, bps, minFee, maxFee) {
  if (bps <= 0) return 0;
  const raw = (BigInt(price) * BigInt(bps) + 9999n) / 10000n;
  const n = Number(raw);
  return Math.min(maxFee, Math.max(minFee, n));
}
function ratioFloor(price, bps) {
  return Number((BigInt(price) * BigInt(bps)) / 10000n);
}

// ---------- 매물 검증 ----------
const LISTING_KEYS = ['listingId', 'itemId', 'itemNameKo', 'category', 'grade',
  'sellerId', 'price', 'buyoutPrice', 'quantity', 'listedAt', 'expiresAt', 'status'];
const LISTING_STATUSES = new Set(['active', 'sold', 'cancelled', 'expired']);

export function validateListing(input) {
  const s = snapObject(input, LISTING_KEYS, LISTING_KEYS);
  if (!s) return fail('listing_shape');
  if (!isId(s.listingId) || !isId(s.itemId) || !isId(s.sellerId)) return fail('listing_id');
  if (typeof s.itemNameKo !== 'string' || !KO_RE.test(s.itemNameKo)) return fail('listing_name');
  if (!Object.prototype.hasOwnProperty.call(MARKET_CATEGORIES, s.category)) return fail('listing_category');
  if (!Object.prototype.hasOwnProperty.call(GRADES, s.grade)) return fail('listing_grade');
  if (!isPrice(s.price)) return fail('listing_price');
  if (!(s.buyoutPrice === null || (isPrice(s.buyoutPrice) && s.buyoutPrice >= s.price))) {
    return fail('listing_buyout');
  }
  if (!isIntIn(s.quantity, 1, 999)) return fail('listing_quantity');
  if (!isIntIn(s.listedAt, 0, 4102444800) || !isIntIn(s.expiresAt, 0, 4102444800)) return fail('listing_time');
  if (s.expiresAt <= s.listedAt) return fail('listing_time_order');
  if (!LISTING_STATUSES.has(s.status)) return fail('listing_status');
  return Object.freeze({ ok: true, listing: Object.freeze({ ...s }) });
}

// ---------- 시세 통계 (최근 거래가 배열) ----------
export function marketStats(input) {
  const s = snapObject(input, ['prices'], ['prices']);
  if (!s) return fail('stats_shape');
  const prices = snapArray(s.prices, MAX_HISTORY);
  if (!prices || prices.length === 0) return fail('stats_prices');
  for (const p of prices) if (!isPrice(p)) return fail('stats_price_value');

  const sorted = [...prices].sort((a, b) => a - b);
  const n = sorted.length;
  const median = n % 2 === 1
    ? sorted[(n - 1) / 2]
    : Math.floor((sorted[n / 2 - 1] + sorted[n / 2]) / 2);
  // 절사평균: 상·하위 10% 제거 (표본 10개 미만이면 전체 평균)
  const trim = n >= 10 ? Math.floor(n * 0.1) : 0;
  const core = sorted.slice(trim, n - trim);
  const trimmedMean = Math.floor(core.reduce((a, b) => a + b, 0) / core.length);
  const mean = prices.reduce((a, b) => a + b, 0) / n;
  const variance = prices.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
  const volatilityBps = mean > 0 ? Math.round((Math.sqrt(variance) / mean) * 10000) : 0;
  const first = prices[0];
  const last = prices[n - 1];
  const trendBps = Math.round(((last - first) / first) * 10000);

  return Object.freeze({
    ok: true,
    count: n,
    min: sorted[0],
    max: sorted[n - 1],
    median,
    trimmedMean,
    volatilityBps,
    trendBps,
    lastPrice: last,
  });
}

// ---------- 권장 시세/최저가 견적 ----------
export function quotePrice(input) {
  const s = snapObject(input, ['category', 'grade', 'prices'], ['category', 'grade', 'prices']);
  if (!s) return fail('quote_shape');
  if (!Object.prototype.hasOwnProperty.call(MARKET_CATEGORIES, s.category)) return fail('quote_category');
  if (!Object.prototype.hasOwnProperty.call(GRADES, s.grade)) return fail('quote_grade');
  const stats = marketStats({ prices: s.prices });
  if (!stats.ok) return fail('quote_prices');

  const base = stats.median;
  const gradeBps = GRADES[s.grade].floorMultiplierBps;
  const floorPrice = Math.max(1, ratioFloor(ratioFloor(base, FEE_POLICY.floorRatioBps), gradeBps));
  const suggestedPrice = Math.max(floorPrice, base);
  const ceilingPrice = Math.max(suggestedPrice, ratioFloor(base, FEE_POLICY.ceilingRatioBps));
  return Object.freeze({
    ok: true,
    category: s.category,
    grade: s.grade,
    median: base,
    floorPrice,          // 이 아래 등록은 시세 이탈로 경고 대상
    suggestedPrice,
    ceilingPrice,
    volatilityBps: stats.volatilityBps,
    trendBps: stats.trendBps,
    sampleCount: stats.count,
    // 표본이 적으면 시세 신뢰도가 낮다 — 화면에 그대로 확정 표기 금지
    confidence: stats.count >= 30 ? 'high' : stats.count >= 10 ? 'medium' : 'low',
  });
}

// ---------- 수수료 계산 ----------
export function computeFees(input) {
  const s = snapObject(input, ['category', 'salePrice'], ['category', 'salePrice']);
  if (!s) return fail('fee_shape');
  if (!Object.prototype.hasOwnProperty.call(MARKET_CATEGORIES, s.category)) return fail('fee_category');
  if (!isPrice(s.salePrice)) return fail('fee_price');

  const discount = MARKET_CATEGORIES[s.category].commissionDiscountBps;
  const commissionBps = Math.max(0, FEE_POLICY.commissionBps - discount);
  const listingFee = feeOf(s.salePrice, FEE_POLICY.listingFeeBps,
    FEE_POLICY.listingFeeMin, FEE_POLICY.listingFeeMax);
  const commission = feeOf(s.salePrice, commissionBps,
    FEE_POLICY.commissionMin, FEE_POLICY.commissionMax);
  const netProceeds = s.salePrice - commission;
  if (netProceeds < 0) return fail('fee_net_negative');
  return Object.freeze({
    ok: true,
    salePrice: s.salePrice,
    listingFee,          // 등록 시점 선납
    commissionBps,
    commission,          // 낙찰 시 차감
    netProceeds,         // 판매자 실수령 (등록 수수료 제외)
    totalSellerCost: listingFee + commission,
  });
}

// ---------- 최저가 조회 ----------
export function lowestPrice(input) {
  const s = snapObject(input, ['itemId', 'listings', 'now'], ['itemId', 'listings', 'now']);
  if (!s) return fail('lowest_shape');
  if (!isId(s.itemId)) return fail('lowest_item');
  if (!isIntIn(s.now, 0, 4102444800)) return fail('lowest_now');
  const listings = snapArray(s.listings, MAX_LISTINGS);
  if (!listings) return fail('lowest_listings');

  const seen = new Set();
  const candidates = [];
  for (const raw of listings) {
    const v = validateListing(raw);
    if (!v.ok) return fail('lowest_listing_invalid');
    const l = v.listing;
    if (seen.has(l.listingId)) return fail('lowest_duplicate_listing');
    seen.add(l.listingId);
    if (l.itemId !== s.itemId) continue;
    if (l.status !== 'active') continue;
    if (l.expiresAt <= s.now) continue; // 만료 매물 제외
    candidates.push(l);
  }
  if (candidates.length === 0) {
    return Object.freeze({ ok: true, found: false, count: 0, lowest: null });
  }
  // 최저가 → 동가면 먼저 등록된 매물 우선 (결정론)
  candidates.sort((a, b) => (a.price - b.price) || (a.listedAt - b.listedAt)
    || (a.listingId < b.listingId ? -1 : 1));
  const prices = candidates.map((c) => c.price);
  const stats = marketStats({ prices });
  return Object.freeze({
    ok: true,
    found: true,
    count: candidates.length,
    lowest: candidates[0],
    medianActivePrice: stats.median,
    // 최저가가 중앙값의 50% 미만이면 시세 이탈(미끼/오등록) 경고
    suspiciouslyLow: candidates.length >= 3
      && candidates[0].price * 2 < stats.median,
  });
}

// ---------- 입찰 계획 ----------
const BID_KEYS = ['listingId', 'sellerId', 'bidderId', 'currentBid', 'bidAmount',
  'buyoutPrice', 'now', 'endsAt', 'extensionsUsed', 'receiptId', 'claimedReceiptIds'];

export function planBid(input) {
  const s = snapObject(input, BID_KEYS, BID_KEYS);
  if (!s) return fail('bid_shape');
  if (!isId(s.listingId) || !isId(s.sellerId) || !isId(s.bidderId)) return fail('bid_id');
  if (s.bidderId === s.sellerId) return fail('bid_self');
  if (!isIntIn(s.currentBid, 0, MAX_PRICE)) return fail('bid_current');
  if (!isPrice(s.bidAmount)) return fail('bid_amount');
  if (!(s.buyoutPrice === null || isPrice(s.buyoutPrice))) return fail('bid_buyout');
  if (!isIntIn(s.now, 0, 4102444800) || !isIntIn(s.endsAt, 0, 4102444800)) return fail('bid_time');
  if (!isIntIn(s.extensionsUsed, 0, MAX_EXTENSIONS)) return fail('bid_extensions');
  if (!isReceipt(s.receiptId)) return fail('bid_receipt');
  const claimed = snapArray(s.claimedReceiptIds, 10000);
  if (!claimed) return fail('bid_claimed');
  for (const r of claimed) if (!isReceipt(r)) return fail('bid_claimed_value');

  if (claimed.includes(s.receiptId)) {
    // 재전송/재접속: 같은 영수증은 다시 입찰로 처리하지 않는다
    return Object.freeze({ ok: true, duplicate: true, accepted: false, payout: 0 });
  }
  if (s.now >= s.endsAt) return fail('bid_closed');

  const minIncrement = s.currentBid === 0
    ? 1
    : Math.max(1, Number((BigInt(s.currentBid) * BigInt(FEE_POLICY.minIncrementBps) + 9999n) / 10000n));
  const minNextBid = s.currentBid === 0 ? s.bidAmount : s.currentBid + minIncrement;

  // 즉시구매: 초과 입찰해도 즉시구매가까지만 체결
  if (s.buyoutPrice !== null && s.bidAmount >= s.buyoutPrice) {
    if (s.currentBid > 0 && s.buyoutPrice < minNextBid && s.bidAmount < minNextBid) {
      return fail('bid_below_minimum');
    }
    return Object.freeze({
      ok: true, duplicate: false, accepted: true, buyout: true,
      finalPrice: s.buyoutPrice, newCurrentBid: s.buyoutPrice,
      endsAt: s.now, extended: false,
      receiptId: s.receiptId,
      saveAtomically: Object.freeze(['auction_state', 'silver_hold', 'receipt']),
    });
  }
  if (s.currentBid > 0 && s.bidAmount < minNextBid) return fail('bid_below_minimum');

  // 안티 스나이핑: 종료 임박 입찰은 종료 시각 연장 (상한 있음)
  let endsAt = s.endsAt;
  let extended = false;
  if (s.endsAt - s.now <= ANTI_SNIPE_WINDOW_SEC && s.extensionsUsed < MAX_EXTENSIONS) {
    endsAt = s.endsAt + ANTI_SNIPE_EXTEND_SEC;
    extended = true;
  }
  return Object.freeze({
    ok: true, duplicate: false, accepted: true, buyout: false,
    finalPrice: null, newCurrentBid: s.bidAmount, minIncrement,
    endsAt, extended,
    receiptId: s.receiptId,
    saveAtomically: Object.freeze(['auction_state', 'silver_hold', 'receipt']),
  });
}

// ---------- 낙찰 정산 계획 ----------
const SETTLE_KEYS = ['listingId', 'category', 'sellerId', 'winnerId', 'finalPrice',
  'currentBid', 'receiptId', 'claimedReceiptIds'];

export function planSettle(input) {
  const s = snapObject(input, SETTLE_KEYS, SETTLE_KEYS);
  if (!s) return fail('settle_shape');
  if (!isId(s.listingId) || !isId(s.sellerId) || !isId(s.winnerId)) return fail('settle_id');
  if (s.winnerId === s.sellerId) return fail('settle_self');
  if (!isPrice(s.finalPrice) || !isPrice(s.currentBid)) return fail('settle_price');
  // 정본 입찰 기록과 낙찰가가 다르면 위조로 보고 지급 0
  if (s.finalPrice !== s.currentBid) return fail('settle_price_mismatch');
  if (!isReceipt(s.receiptId)) return fail('settle_receipt');
  const claimed = snapArray(s.claimedReceiptIds, 10000);
  if (!claimed) return fail('settle_claimed');
  for (const r of claimed) if (!isReceipt(r)) return fail('settle_claimed_value');

  // 정산키는 매물당 하나로 고정한다. 호출자가 새 receiptId를 발급해
  // 같은 매물을 다시 정산(재지급)하는 경로를 차단한다.
  const settlementKey = `settle:${s.listingId}`;
  if (claimed.includes(settlementKey) || claimed.includes(s.receiptId)) {
    return Object.freeze({
      ok: true, duplicate: true, settlementKey,
      sellerNet: 0, commission: 0, payout: 0,
    });
  }
  if (s.receiptId !== settlementKey) return fail('settle_receipt_mismatch');
  const fees = computeFees({ category: s.category, salePrice: s.finalPrice });
  if (!fees.ok) return fail('settle_fees');
  return Object.freeze({
    ok: true, duplicate: false,
    listingId: s.listingId,
    winnerId: s.winnerId,
    finalPrice: s.finalPrice,
    commission: fees.commission,
    sellerNet: fees.netProceeds,
    receiptId: settlementKey,
    settlementKey,
    // 아이템 이전·은화·영수증은 한 번에 저장해야 중복 정산이 없다
    saveAtomically: Object.freeze(['item_transfer', 'silver_ledger', 'receipt']),
  });
}

// ---------- 취소 위약 계획 ----------
export function planCancel(input) {
  const s = snapObject(input,
    ['listingId', 'startPrice', 'hasBids'], ['listingId', 'startPrice', 'hasBids']);
  if (!s) return fail('cancel_shape');
  if (!isId(s.listingId)) return fail('cancel_id');
  if (!isPrice(s.startPrice)) return fail('cancel_price');
  if (typeof s.hasBids !== 'boolean') return fail('cancel_has_bids');
  const penalty = s.hasBids
    ? feeOf(s.startPrice, FEE_POLICY.cancelFeeBps, 1, FEE_POLICY.cancelFeeMax)
    : 0;
  return Object.freeze({ ok: true, listingId: s.listingId, penalty });
}

// ---------- 결정론 시세 시뮬레이션 (시드 기반, Math.random 없음) ----------
export function simulateMarket(input) {
  const s = snapObject(input,
    ['basePrice', 'seed', 'steps', 'volatilityBps', 'demandBps'],
    ['basePrice', 'seed', 'steps', 'volatilityBps', 'demandBps']);
  if (!s) return fail('sim_shape');
  if (!isPrice(s.basePrice)) return fail('sim_base');
  if (!isIntIn(s.seed, 1, 4294967295)) return fail('sim_seed');
  if (!isIntIn(s.steps, 1, MAX_STEPS)) return fail('sim_steps');
  if (!isIntIn(s.volatilityBps, 0, 3000)) return fail('sim_volatility');
  if (!isIntIn(s.demandBps, -500, 500)) return fail('sim_demand');

  const floor = Math.max(1, ratioFloor(s.basePrice, 3000));   // 기준가 30% 하한
  const ceiling = Math.min(MAX_PRICE, ratioFloor(s.basePrice, 30000)); // 300% 상한
  let state = s.seed >>> 0;
  let price = s.basePrice;
  const path = [price];
  for (let i = 0; i < s.steps; i++) {
    // LCG (Numerical Recipes 상수) — 같은 시드는 항상 같은 경로
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const unit = state / 4294967296;                    // [0,1)
    const shockBps = Math.round((unit * 2 - 1) * s.volatilityBps);
    const driftBps = s.demandBps + shockBps;
    const delta = Math.round((price * driftBps) / 10000);
    price = Math.min(ceiling, Math.max(floor, price + delta));
    path.push(price);
  }
  const changeBps = Math.round(((price - s.basePrice) / s.basePrice) * 10000);
  return Object.freeze({
    ok: true,
    path: Object.freeze(path),
    startPrice: s.basePrice,
    finalPrice: price,
    minPrice: Math.min(...path),
    maxPrice: Math.max(...path),
    changeBps,
    floor,
    ceiling,
  });
}
