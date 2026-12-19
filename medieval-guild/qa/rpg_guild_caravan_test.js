// 블록19 guild_caravan 반례 테스트 — node qa/rpg_guild_caravan_test.js
import {
  createAuction, placeBid, closeAuction, validateAuction,
  createCaravan, caravanProgress, rollCaravanAmbush, settleCaravanEscort, validateCaravan,
} from '../src/rpg/guild_caravan.js';

let pass = 0, fail = 0;
const check = (n, c) => { if (c) pass++; else { fail++; console.log('FAIL', n); } };
const clone = (v) => JSON.parse(JSON.stringify(v));

// ---------------------------------------------------------- 경매: 예치/환불
const a0 = createAuction({
  auctionId: 'bm1', itemId: 'abyss_relic', sellerId: 'seller',
  stock: 2, startPrice: 100, minIncrement: 10, startsAt: 0, endsAt: 1000,
});
const l0 = { silver: { alice: 1000, bob: 1000, seller: 0 }, items: {} };
check('경매 생성 open·재고', a0.status === 'open' && a0.remaining === 2 && a0.escrowAmount === 0);

// 시작가 미만 / 판매자 자기 입찰 / 마감 시각 입찰 거부 무변경
check('시작가 미만 거부 무변경', (() => { const r = placeBid(a0, l0, { bidderId: 'alice', amount: 99, now: 10 }); return !r.ok && r.reason === 'below_start_price' && r.auction === a0 && r.ledger === l0; })());
check('판매자 입찰 거부 무변경', (() => { const r = placeBid(a0, l0, { bidderId: 'seller', amount: 500, now: 10 }); return !r.ok && r.reason === 'seller_bid' && r.ledger === l0; })());
check('마감 시각(now===endsAt) 입찰 거부', placeBid(a0, l0, { bidderId: 'alice', amount: 500, now: 1000 }).reason === 'auction_ended');
// 닷 반례: 개장 100·마감 200 경매에 99 시점 20은화 입찰은 무변경 거부
check('개장 전 입찰 거부 무변경(닷 반례)', (() => {
  const timed = createAuction({ auctionId: 'timed', itemId: 'x', sellerId: 'seller', stock: 1, startPrice: 10, startsAt: 100, endsAt: 200 });
  const tl = { silver: { alice: 1000 }, items: {} };
  const r = placeBid(timed, tl, { bidderId: 'alice', amount: 20, now: 99 });
  return !r.ok && r.reason === 'auction_not_started' && r.auction === timed && r.ledger === tl
    && timed.highestBid === null && tl.silver.alice === 1000;
})());
check('개장 시각(now===startsAt) 입찰 허용', (() => {
  const timed = createAuction({ auctionId: 'timed2', itemId: 'x', sellerId: 'seller', stock: 1, startPrice: 10, startsAt: 100, endsAt: 200 });
  const r = placeBid(timed, { silver: { alice: 1000 }, items: {} }, { bidderId: 'alice', amount: 20, now: 100 });
  return r.ok && r.ledger.silver.alice === 980;
})());
// 닷 반례: 소수 은화 잔액은 입찰/환불/정산에서 내림으로 깎이지 않는다(#82 지갑 표현)
check('소수 잔액 입찰 보존(닷 반례)', (() => {
  const frac = { silver: { alice: 287.20896, bob: 1000, seller: 10.5 }, items: {} };
  const cheap = createAuction({ auctionId: 'cheap', itemId: 'x', sellerId: 'seller', stock: 1, startPrice: 10, startsAt: 0, endsAt: 1000 });
  const r = placeBid(cheap, frac, { bidderId: 'alice', amount: 20, now: 10 });
  return r.ok && r.ledger.silver.alice === 267.20896;
})());
check('소수 잔액 환불·마감 정산 보존', (() => {
  const frac = { silver: { alice: 287.20896, bob: 1000.25, seller: 10.5 }, items: {} };
  const first = placeBid(a0, frac, { bidderId: 'alice', amount: 100, now: 10 });
  const outbid = placeBid(first.auction, first.ledger, { bidderId: 'bob', amount: 110, now: 20 });
  const closed = closeAuction(outbid.auction, outbid.ledger, { now: 1000 });
  return outbid.ok && outbid.ledger.silver.alice === 287.20896
    && outbid.ledger.silver.bob === 890.25
    && closed.ok && closed.ledger.silver.seller === 120.5
    && closed.ledger.silver.alice === 287.20896 && closed.ledger.silver.bob === 890.25;
})());
check('소수/음수/NaN 입찰액 거부', [100.5, -5, NaN, Infinity].every((amount) => !placeBid(a0, l0, { bidderId: 'alice', amount, now: 10 }).ok));
check('재고 초과 수량 거부 무변경', (() => { const r = placeBid(a0, l0, { bidderId: 'alice', amount: 500, qty: 3, now: 10 }); return !r.ok && r.reason === 'exceeds_stock' && r.ledger === l0; })());
check('수량 0/소수 거부', [0, 1.5, -1].every((qty) => !placeBid(a0, l0, { bidderId: 'alice', amount: 500, qty, now: 10 }).ok));

// 첫 입찰: 전액 예치
const b1 = placeBid(a0, l0, { bidderId: 'alice', amount: 600, qty: 2, now: 10 });
check('첫 입찰 전액 예치', b1.ok && b1.escrowed === 600 && b1.refund === null
  && b1.ledger.silver.alice === 400 && b1.auction.escrowAmount === 600);
check('입력 무변형', l0.silver.alice === 1000 && a0.highestBid === null);

// 닷 ACK: 자기 입찰 인상은 차액만 예치 (전액 재예치 금지)
const b2 = placeBid(b1.auction, b1.ledger, { bidderId: 'alice', amount: 900, qty: 2, now: 20 });
check('자기 인상 차액만 예치', b2.ok && b2.escrowed === 300 && b2.refund === null
  && b2.ledger.silver.alice === 100 && b2.auction.escrowAmount === 900);
check('자기 동일/인하 입찰 거부 무변경', [900, 800].every((amount) => {
  const r = placeBid(b2.auction, b2.ledger, { bidderId: 'alice', amount, qty: 2, now: 30 });
  return !r.ok && r.reason === 'not_higher_than_own_bid' && r.auction === b2.auction && r.ledger === b2.ledger;
}));
// 차액이 잔액을 넘으면 거부 (예치 900 + 잔액 100 으로 1200 불가)
check('자기 인상 차액 잔액 부족 거부 무변경', (() => {
  const r = placeBid(b2.auction, b2.ledger, { bidderId: 'alice', amount: 1200, qty: 2, now: 30 });
  return !r.ok && r.reason === 'insufficient_silver' && r.ledger === b2.ledger;
})());

// 상회 입찰: 밀려난 입찰자 전액 환불 + 새 입찰자 전액 예치가 한 번에
check('최소 인상폭 미만 상회 거부', placeBid(b2.auction, b2.ledger, { bidderId: 'bob', amount: 905, now: 40 }).reason === 'below_min_increment');
const b3 = placeBid(b2.auction, b2.ledger, { bidderId: 'bob', amount: 950, qty: 1, now: 40 });
check('상회 시 전액 환불+전액 예치', b3.ok && b3.escrowed === 950
  && b3.refund.bidderId === 'alice' && b3.refund.amount === 900
  && b3.ledger.silver.alice === 1000 && b3.ledger.silver.bob === 50
  && b3.auction.escrowAmount === 950);
// 잔액 부족한 상회 시도는 기존 최고 입찰자 환불까지 일어나지 않는다(원자 거부)
check('잔액 부족 상회 원자 거부', (() => {
  const poor = { silver: { alice: 0, bob: 50, carol: 100 }, items: {} };
  const r = placeBid(b3.auction, poor, { bidderId: 'carol', amount: 960, now: 50 });
  return !r.ok && r.reason === 'insufficient_silver' && r.ledger === poor && r.auction === b3.auction;
})());
check('장부에 없는 입찰자 잔액 0 거부', placeBid(a0, l0, { bidderId: 'ghost', amount: 100, now: 10 }).reason === 'insufficient_silver');

// ---------------------------------------------------------- 경매: 마감 원자 낙찰
check('마감 전 close 거부 무변경', (() => { const r = closeAuction(b3.auction, b3.ledger, { now: 999 }); return !r.ok && r.reason === 'not_ended' && r.auction === b3.auction && r.ledger === b3.ledger; })());
const c1 = closeAuction(b3.auction, b3.ledger, { now: 1000 }); // 경계: endsAt 에 마감 가능
check('마감 원자 낙찰', c1.ok && !c1.alreadySettled && c1.winnerId === 'bob'
  && c1.grantedQty === 1 && c1.sellerProceeds === 950
  && c1.auction.status === 'settled' && c1.auction.remaining === 1 && c1.auction.escrowAmount === 0
  && c1.ledger.silver.seller === 950 && c1.ledger.silver.bob === 50 && c1.ledger.silver.alice === 1000
  && c1.ledger.items.bob.abyss_relic === 1);
check('낙찰 후 입찰 거부', placeBid(c1.auction, c1.ledger, { bidderId: 'alice', amount: 2000, now: 1001 }).reason === 'auction_closed');

// 닷 ACK: 마감 재시도 중복지급 차단·멱등 (재로딩 후에도)
const c2 = closeAuction(c1.auction, c1.ledger, { now: 2000 });
check('마감 재시도 멱등 무지급', c2.ok && c2.alreadySettled && c2.grantedQty === 0
  && c2.sellerProceeds === 0 && c2.auction === c1.auction && c2.ledger === c1.ledger);
const c3 = closeAuction(clone(c1.auction), clone(c1.ledger), { now: 3000 });
check('재로딩 후 마감 재시도 멱등', c3.alreadySettled && c3.ledger.silver.seller === 950
  && c3.ledger.items.bob.abyss_relic === 1 && c3.auction.remaining === 1);

// 한정 수량 전량 낙찰: 재고 0, 지급은 재고를 넘지 않음
const full = placeBid(a0, { silver: { alice: 5000 }, items: {} }, { bidderId: 'alice', amount: 300, qty: 2, now: 10 });
const fullClose = closeAuction(full.auction, full.ledger, { now: 1000 });
check('한정 수량 전량 낙찰 재고 0', fullClose.grantedQty === 2 && fullClose.auction.remaining === 0
  && fullClose.ledger.items.alice.abyss_relic === 2);
check('재고 0 경매는 sold_out·입찰 거부', (() => {
  const empty = createAuction({ itemId: 'x', stock: 0, startPrice: 10, endsAt: 100 });
  return empty.status === 'sold_out'
    && placeBid(empty, l0, { bidderId: 'alice', amount: 100, now: 1 }).reason === 'out_of_stock'
    && closeAuction(empty, l0, { now: 100 }).alreadySettled;
})());

// 입찰 없는 마감 + 재시도 멱등, 재고/장부 무변경
const noBid = closeAuction(a0, l0, { now: 1000 });
check('무입찰 마감', noBid.ok && noBid.winnerId === null && noBid.auction.status === 'closed_no_bids'
  && noBid.auction.remaining === 2 && noBid.ledger === l0);
check('무입찰 마감 재시도 멱등', closeAuction(noBid.auction, noBid.ledger, { now: 2000 }).alreadySettled);

// validateAuction: 정상/오염 탐지
check('validateAuction 정상', validateAuction(b3.auction).ok && validateAuction(c1.auction).ok);
check('validateAuction 예치 불일치 탐지', !validateAuction({ ...b3.auction, escrowAmount: 1 }).ok);
check('validateAuction settled 예치 잔존 탐지', !validateAuction({ ...c1.auction, escrowAmount: 950 }).ok);

// ---------------------------------------------------------- 카라반: 시간 클램프
const cv = createCaravan({
  caravanId: 'cv1', routeId: 'salt_road', escortId: 'alice',
  rewardSilver: 800, ambushChance: 0.25, departsAt: 1000, arrivesAt: 2800,
});
const before = caravanProgress(cv, 400); // 출발 전(음수 경과)
check('음수 시간 클램프', before.elapsedSec === 0 && before.progress === 0
  && before.remainingSec === 1800 && !before.arrived);
const mid = caravanProgress(cv, 1900);
check('중간 진행률', mid.elapsedSec === 900 && mid.progress === 0.5 && mid.remainingSec === 900 && !mid.arrived);
const after = caravanProgress(cv, 99999);
check('초과 시간 클램프', after.elapsedSec === 1800 && after.progress === 1 && after.remainingSec === 0 && after.arrived);
check('도착 시각 경계 arrived', caravanProgress(cv, 2800).arrived && !caravanProgress(cv, 2799).arrived);

// ---------------------------------------------------------- 카라반: 정산 중복 차단
let rngCalls = 0;
const countingRng = () => { rngCalls++; return 0.99; }; // 습격 없음
const cl0 = { silver: { alice: 100 }, items: {} };
const early = settleCaravanEscort(cv, cl0, { now: 500, rng: countingRng }); // 출발 전
check('도착 전 정산 거부 무변경·rng 미소비', !early.ok && early.reason === 'not_arrived'
  && early.caravan === cv && early.ledger === cl0 && rngCalls === 0);
check('남의 카라반 정산 거부', settleCaravanEscort(cv, cl0, { now: 2800, escortId: 'bob', rng: countingRng }).reason === 'escort_mismatch' && rngCalls === 0);

const s1 = settleCaravanEscort(cv, cl0, { now: 2800, rng: countingRng });
check('도착 정산 지급', s1.ok && !s1.alreadySettled && !s1.ambushed && s1.paidSilver === 800
  && s1.ledger.silver.alice === 900 && s1.caravan.status === 'settled' && rngCalls === 1);
check('정산 입력 무변형', cl0.silver.alice === 100 && cv.status === 'en_route');
check('소수 잔액 카라반 정산 보존', (() => {
  const r = settleCaravanEscort(cv, { silver: { alice: 100.25 }, items: {} }, { now: 2800, rng: () => 0.99 });
  return r.ok && r.paidSilver === 800 && r.ledger.silver.alice === 900.25;
})());

const s2 = settleCaravanEscort(s1.caravan, s1.ledger, { now: 5000, rng: countingRng });
check('정산 재시도 중복 차단·rng 미소비', s2.ok && s2.alreadySettled && s2.paidSilver === 0
  && s2.caravan === s1.caravan && s2.ledger === s1.ledger && rngCalls === 1);
const s3 = settleCaravanEscort(clone(s1.caravan), clone(s1.ledger), { now: 6000, rng: countingRng });
check('재로딩 후 정산 재시도 중복 차단', s3.alreadySettled && s3.ledger.silver.alice === 900 && rngCalls === 1);

// 습격: 보상 절반(내림), rng 양쪽 형식 동일 결과
const ambushFn = settleCaravanEscort({ ...cv, rewardSilver: 801 }, cl0, { now: 2800, rng: () => 0.1 });
const ambushObj = settleCaravanEscort({ ...cv, rewardSilver: 801 }, cl0, { now: 2800, rng: { next: () => 0.1 } });
check('습격 보상 절반 내림', ambushFn.ambushed && ambushFn.paidSilver === 400 && ambushFn.ledger.silver.alice === 500);
check('rng 양쪽 형식 동일', ambushObj.ambushed === ambushFn.ambushed && ambushObj.paidSilver === ambushFn.paidSilver);
check('습격 확률 클램프', rollCaravanAmbush(() => 0.999, 5) === true && rollCaravanAmbush(() => 0, -1) === false);
check('rng 없으면 결정적(0 취급)', rollCaravanAmbush(null, 0.25) === true && rollCaravanAmbush(undefined, 0) === false);

// 호위자 미지정 카라반은 정산 시 escortId 필요
const noEscort = createCaravan({ rewardSilver: 100, departsAt: 0, arrivesAt: 10 });
check('호위자 없으면 정산 거부', settleCaravanEscort(noEscort, cl0, { now: 10, rng: () => 0.99 }).reason === 'no_escort');
check('정산 시 호위자 지정 가능', settleCaravanEscort(noEscort, cl0, { now: 10, escortId: 'bob', rng: () => 0.99 }).ledger.silver.bob === 100);

// 음수 보상/역행 일정 방어 + validateCaravan
check('음수 보상 0 클램프', createCaravan({ rewardSilver: -50 }).rewardSilver === 0);
check('validateCaravan 정상/오염', validateCaravan(s1.caravan).ok
  && !validateCaravan({ ...s1.caravan, paidSilver: 99999 }).ok
  && !validateCaravan({ ...cv, arrivesAt: 0 }).ok);

console.log(`rpg_guild_caravan_test: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
