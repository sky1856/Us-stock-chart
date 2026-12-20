// ZZ9 경매 시세 로직 독립 QA
import {
  VERIFICATION_LEVELS, FEE_POLICY, MARKET_CATEGORIES,
  validateListing, marketStats, quotePrice, computeFees,
  lowestPrice, planBid, planSettle, planCancel, simulateMarket,
} from '../src/rpg/auction_market_zz9.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass++; } else { fail++; console.log('FAIL', name); }
}
const NOW = 1800000000;
function listing(over = {}) {
  return {
    listingId: 'lst_001', itemId: 'iron_sword', itemNameKo: '철검',
    category: 'weapon', grade: 'rare', sellerId: 'seller_a',
    price: 1000, buyoutPrice: 2000, quantity: 1,
    listedAt: NOW - 3600, expiresAt: NOW + 86400, status: 'active',
    ...over,
  };
}

// 기본 검증
check('valid listing', validateListing(listing()).ok);
check('levels', VERIFICATION_LEVELS.MODULE === 'module_only');
check('categories ko', MARKET_CATEGORIES.material.labelKo === '재료');
check('prototype category', !validateListing(listing({ category: 'constructor' })).ok);
check('prototype grade', !validateListing(listing({ grade: '__proto__' })).ok);
check('numeric name', !validateListing(listing({ itemNameKo: 123 })).ok);
check('english name', !validateListing(listing({ itemNameKo: 'Sword' })).ok);
check('huge price', !validateListing(listing({ price: 1e250 })).ok);
check('max value price', !validateListing(listing({ price: Number.MAX_VALUE })).ok);
check('zero price', !validateListing(listing({ price: 0 })).ok);
check('fraction price', !validateListing(listing({ price: 100.5 })).ok);
check('buyout below price', !validateListing(listing({ buyoutPrice: 500 })).ok);
check('buyout null ok', validateListing(listing({ buyoutPrice: null })).ok);
check('time order', !validateListing(listing({ expiresAt: NOW - 7200 })).ok);
check('extra key', !validateListing({ ...listing(), hack: 1 }).ok);
check('missing key', !validateListing((() => { const l = listing(); delete l.price; return l; })()).ok);
check('null input', !validateListing(null).ok);
check('array input', !validateListing([]).ok);

// getter 미실행
let getterCalls = 0;
const evil = listing();
Object.defineProperty(evil, 'price', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
check('getter listing rejected', !validateListing(evil).ok);
check('getter not called', getterCalls === 0);
const evilBid = {
  listingId: 'lst_001', sellerId: 'seller_a', bidderId: 'buyer_b',
  currentBid: 1000, bidAmount: 1100, buyoutPrice: null,
  now: NOW, endsAt: NOW + 3600, extensionsUsed: 0,
  claimedReceiptIds: [],
};
Object.defineProperty(evilBid, 'receiptId', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
check('getter bid rejected', !planBid(evilBid).ok);
check('getter still not called', getterCalls === 0);

// 시세 통계
const stats = marketStats({ prices: [100, 200, 300, 400, 10000] });
check('stats ok', stats.ok);
check('stats median', stats.median === 300);
check('stats minmax', stats.min === 100 && stats.max === 10000);
check('stats trend', stats.trendBps === 990000);
check('stats empty', !marketStats({ prices: [] }).ok);
const sparse = [100, , 300]; // eslint-disable-line no-sparse-arrays
check('stats sparse', !marketStats({ prices: sparse }).ok);
check('stats huge', !marketStats({ prices: [100, 1e250] }).ok);
const many = Array.from({ length: 20 }, (_, i) => 1000 + i * 10);
const statsMany = marketStats({ prices: many });
check('trimmed mean in range', statsMany.trimmedMean > 1000 && statsMany.trimmedMean < 1200);

// 견적
const quote = quotePrice({ category: 'weapon', grade: 'epic', prices: many });
check('quote ok', quote.ok);
check('quote floor<suggested<=ceiling',
  quote.floorPrice < quote.suggestedPrice && quote.suggestedPrice <= quote.ceilingPrice);
check('quote confidence medium', quote.confidence === 'medium');
check('quote low confidence',
  quotePrice({ category: 'gem', grade: 'common', prices: [500] }).confidence === 'low');
check('quote bad category', !quotePrice({ category: 'constructor', grade: 'epic', prices: many }).ok);

// 수수료
const fees = computeFees({ category: 'weapon', salePrice: 10000 });
check('fees ok', fees.ok);
check('listing fee 1%', fees.listingFee === 100);
check('commission 5%', fees.commission === 500);
check('net', fees.netProceeds === 9500);
const matFees = computeFees({ category: 'material', salePrice: 10000 });
check('material discount', matFees.commission === 300);
const tiny = computeFees({ category: 'weapon', salePrice: 1 });
check('fee min clamp', tiny.commission === 1 && tiny.netProceeds === 0);
const big = computeFees({ category: 'weapon', salePrice: 10000000 });
check('commission cap', big.commission === FEE_POLICY.commissionMax);
check('listing fee cap', big.listingFee === FEE_POLICY.listingFeeMax);
check('fee huge price', !computeFees({ category: 'weapon', salePrice: Number.MAX_VALUE }).ok);

// 최저가
const listings = [
  listing({ listingId: 'lst_001', price: 1500 }),
  listing({ listingId: 'lst_002', price: 1200, listedAt: NOW - 100 }),
  listing({ listingId: 'lst_003', price: 1200, listedAt: NOW - 200 }),
  listing({ listingId: 'lst_004', price: 100, status: 'sold' }),
  listing({ listingId: 'lst_005', price: 50, expiresAt: NOW - 1, listedAt: NOW - 90000 }),
  listing({ listingId: 'lst_006', itemId: 'oak_bow', price: 10 }),
];
const low = lowestPrice({ itemId: 'iron_sword', listings, now: NOW });
check('lowest found', low.ok && low.found && low.count === 3);
check('lowest tie earliest', low.lowest.listingId === 'lst_003' && low.lowest.price === 1200);
check('lowest none', lowestPrice({ itemId: 'no_such_item', listings, now: NOW }).found === false);
check('lowest duplicate id', !lowestPrice({
  itemId: 'iron_sword', now: NOW,
  listings: [listing(), listing({ price: 900 })],
}).ok);
check('lowest invalid listing', !lowestPrice({
  itemId: 'iron_sword', now: NOW, listings: [listing({ price: -5 })],
}).ok);
const bait = lowestPrice({
  itemId: 'iron_sword', now: NOW,
  listings: [
    listing({ listingId: 'lst_101', price: 100 }),
    listing({ listingId: 'lst_102', price: 1000 }),
    listing({ listingId: 'lst_103', price: 1100 }),
  ],
});
check('suspicious bait flagged', bait.suspiciouslyLow === true);

// 입찰
function bid(over = {}) {
  return {
    listingId: 'lst_001', sellerId: 'seller_a', bidderId: 'buyer_b',
    currentBid: 1000, bidAmount: 1050, buyoutPrice: 2000,
    now: NOW, endsAt: NOW + 3600, extensionsUsed: 0,
    receiptId: 'bid:lst_001:1', claimedReceiptIds: [],
    ...over,
  };
}
check('bid min increment exact', planBid(bid()).ok);
check('bid below minimum', !planBid(bid({ bidAmount: 1049 })).ok);
check('bid self', !planBid(bid({ bidderId: 'seller_a' })).ok);
check('bid closed', !planBid(bid({ now: NOW + 3600 })).ok);
check('bid first', planBid(bid({ currentBid: 0, bidAmount: 800 })).newCurrentBid === 800);
const buyout = planBid(bid({ bidAmount: 9999 }));
check('buyout caps price', buyout.ok && buyout.buyout && buyout.finalPrice === 2000);
const snipe = planBid(bid({ endsAt: NOW + 60 }));
check('anti-snipe extends', snipe.ok && snipe.extended && snipe.endsAt === NOW + 360);
const snipeMax = planBid(bid({ endsAt: NOW + 60, extensionsUsed: 5 }));
check('anti-snipe cap', snipeMax.ok && !snipeMax.extended);
const dupBid = planBid(bid({ claimedReceiptIds: ['bid:lst_001:1'] }));
check('bid duplicate receipt', dupBid.ok && dupBid.duplicate && !dupBid.accepted);

// 정산
function settle(over = {}) {
  return {
    listingId: 'lst_001', category: 'weapon', sellerId: 'seller_a',
    winnerId: 'buyer_b', finalPrice: 10000, currentBid: 10000,
    receiptId: 'settle:lst_001', claimedReceiptIds: [],
    ...over,
  };
}
const settled = planSettle(settle());
check('settle ok', settled.ok && settled.sellerNet === 9500 && settled.commission === 500);
check('settle atomic spec', settled.saveAtomically.includes('receipt'));
check('settle forged price', !planSettle(settle({ finalPrice: 99999 })).ok);
check('settle self', !planSettle(settle({ winnerId: 'seller_a' })).ok);
const dupSettle = planSettle(settle({ claimedReceiptIds: ['settle:lst_001'] }));
check('settle duplicate pays 0', dupSettle.ok && dupSettle.duplicate && dupSettle.sellerNet === 0);
// 정산키 고정: 새 receiptId로 바꿔 같은 매물 재지급 불가
const reSettle = planSettle(settle({ receiptId: 'settle:lst_001:retry2', claimedReceiptIds: ['settle:lst_001'] }));
check('settle new receipt after claimed pays 0', reSettle.ok && reSettle.duplicate && reSettle.sellerNet === 0 && reSettle.payout === 0);
check('settle arbitrary receipt rejected', !planSettle(settle({ receiptId: 'settle:lst_001:retry2' })).ok);
check('settle other listing key rejected', !planSettle(settle({ receiptId: 'settle:lst_999' })).ok);
check('settle canonical key exposed', settled.settlementKey === 'settle:lst_001' && settled.receiptId === 'settle:lst_001');

// 취소
check('cancel no bids free', planCancel({ listingId: 'lst_001', startPrice: 10000, hasBids: false }).penalty === 0);
check('cancel with bids 2%', planCancel({ listingId: 'lst_001', startPrice: 10000, hasBids: true }).penalty === 200);

// 시뮬레이션 결정론·경계
const sim1 = simulateMarket({ basePrice: 1000, seed: 42, steps: 30, volatilityBps: 500, demandBps: 50 });
const sim2 = simulateMarket({ basePrice: 1000, seed: 42, steps: 30, volatilityBps: 500, demandBps: 50 });
check('sim deterministic', JSON.stringify(sim1.path) === JSON.stringify(sim2.path));
check('sim length', sim1.path.length === 31);
check('sim bounds', sim1.minPrice >= sim1.floor && sim1.maxPrice <= sim1.ceiling);
const simFlat = simulateMarket({ basePrice: 1000, seed: 7, steps: 10, volatilityBps: 0, demandBps: 0 });
check('sim flat', simFlat.finalPrice === 1000 && simFlat.changeBps === 0);
const simCrash = simulateMarket({ basePrice: 1000, seed: 7, steps: 365, volatilityBps: 0, demandBps: -500 });
check('sim floor clamp', simCrash.finalPrice === simCrash.floor);
check('sim bad seed', !simulateMarket({ basePrice: 1000, seed: 0, steps: 10, volatilityBps: 0, demandBps: 0 }).ok);
check('sim huge steps', !simulateMarket({ basePrice: 1000, seed: 1, steps: 1e250, volatilityBps: 0, demandBps: 0 }).ok);

console.log(`ZZ9 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
