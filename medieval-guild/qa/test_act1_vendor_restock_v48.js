import assert from 'node:assert/strict';
import { VENDORS, DISCOUNT_EVENTS, validateCatalog, validateItem, getVendor, listVendors,
  activeDiscountEvents, reputationDiscountBp, quotePrice, planVendorStock, planRestock,
  planPurchase, receiptIdFor } from '../src/rpg/act1_vendor_restock_v48.js';
let pass = 0; const t = (name, fn) => { fn(); pass++; };

t('catalog ok', () => { const r = validateCatalog(); assert.equal(r.ok, true); assert.equal(r.vendors, 3); assert.equal(r.items, 17); assert.equal(r.events, 4); });
t('vendors listed', () => assert.deepEqual(listVendors().map(v => v.id), ['merchant', 'blacksmith', 'alchemist']));
t('unknown vendor / prototype key', () => { assert.equal(getVendor('constructor').ok, false); assert.equal(planVendorStock({ vendorId: '__proto__', dayIndex: 0 }).ok, false); });
t('catalog tamper: duplicate item', () => {
  const c = structuredClone(VENDORS); c[1].items[0].id = 'potion_hp';
  assert.equal(validateCatalog(c).ok, false);
});
t('catalog tamper: wrong vendor category', () => {
  const c = structuredClone(VENDORS); c[2].items[0].category = 'weapon';
  assert.equal(validateCatalog(c).ok, false);
});
t('catalog tamper: rotation window>=period', () => {
  const c = structuredClone(VENDORS); c[0].items[3].rotation.window = 4;
  assert.equal(validateCatalog(c).ok, false);
});
t('catalog tamper: event discount over cap', () => {
  const e = structuredClone(DISCOUNT_EVENTS); e[0].discountBp = 5000;
  assert.equal(validateCatalog(VENDORS, e).ok, false);
});
t('item numeric name / huge price', () => {
  assert.equal(validateItem({ id: 'x_item', name: '123', category: 'material', grade: 'common', basePrice: 10, stockCap: 1, levelReq: 1, rotation: null }).ok, false);
  assert.equal(validateItem({ id: 'x_item', name: '재료', category: 'material', grade: 'common', basePrice: 1e250, stockCap: 1, levelReq: 1, rotation: null }).ok, false);
});
t('core always, rotating by day', () => {
  const d0 = planVendorStock({ vendorId: 'merchant', dayIndex: 0 }).items.map(i => i.itemId);
  assert.ok(d0.includes('potion_hp') && d0.includes('silver_charm') && !d0.includes('traveler_boots'));
  const d2 = planVendorStock({ vendorId: 'merchant', dayIndex: 2 }).items.map(i => i.itemId);
  assert.ok(!d2.includes('silver_charm') && d2.includes('traveler_boots'));
});
t('rotation deterministic repeat', () => {
  const a = planVendorStock({ vendorId: 'blacksmith', dayIndex: 6 });
  const b = planVendorStock({ vendorId: 'blacksmith', dayIndex: 6 });
  assert.deepEqual(a, b);
});
t('level lock flag', () => {
  const r = planVendorStock({ vendorId: 'blacksmith', dayIndex: 8, playerLevel: 10 });
  assert.equal(r.items.find(i => i.itemId === 'azgorath_fang_blade').locked, true);
  const r2 = planVendorStock({ vendorId: 'blacksmith', dayIndex: 8, playerLevel: 16 });
  assert.equal(r2.items.find(i => i.itemId === 'azgorath_fang_blade').locked, false);
});
t('stock map applied / unknown entry rejected / over cap rejected', () => {
  const r = planVendorStock({ vendorId: 'merchant', dayIndex: 0, stock: { potion_hp: 3 } });
  assert.equal(r.items.find(i => i.itemId === 'potion_hp').stock, 3);
  assert.equal(r.items.find(i => i.itemId === 'potion_mp').stock, 0);
  assert.equal(planVendorStock({ vendorId: 'merchant', dayIndex: 0, stock: { nope_item: 1 } }).ok, false);
  assert.equal(planVendorStock({ vendorId: 'merchant', dayIndex: 0, stock: { potion_hp: 21 } }).ok, false);
  assert.equal(planVendorStock({ vendorId: 'merchant', dayIndex: 0, stock: { constructor: 1 } }).ok, false);
});
t('market day event boundary', () => {
  assert.equal(activeDiscountEvents('merchant', 0).eventBp, 1000);
  assert.equal(activeDiscountEvents('merchant', 1).eventBp, 0);
  assert.equal(activeDiscountEvents('merchant', 7).eventBp, 1000);
});
t('vendor event only own shop, best of overlapping', () => {
  // day 14: market_day(14%7=0) + smith_fair((14-4)%10=0) 동시 → 큰 쪽 1500만
  const r = activeDiscountEvents('blacksmith', 14);
  assert.deepEqual(r.events.sort(), ['market_day', 'smith_fair']);
  assert.equal(r.eventBp, 1500); assert.equal(r.bestEventId, 'smith_fair');
  assert.equal(activeDiscountEvents('merchant', 4).eventBp, 0); // smith_fair는 대장장이 전용, day4 시장 아님
});
t('reputation tiers', () => {
  assert.equal(reputationDiscountBp(0).discountBp, 0);
  assert.equal(reputationDiscountBp(99).discountBp, 0);
  assert.equal(reputationDiscountBp(100).discountBp, 300);
  assert.equal(reputationDiscountBp(600).discountBp, 800);
  assert.equal(reputationDiscountBp(-1).ok, false);
  assert.equal(reputationDiscountBp(1e250).ok, false);
});
t('quote integer price with event+reputation', () => {
  // day0 시장 1000bp + 평판 800bp = 1800bp, 철검 300 → floor(300*0.82)=246
  const q = quotePrice({ vendorId: 'blacksmith', itemId: 'iron_sword', dayIndex: 0, reputation: 600 });
  assert.equal(q.discountBp, 1800); assert.equal(q.unitPrice, 246);
});
t('quote total discount cap 30%', () => {
  // day8: merchant_clearance 2000bp + 평판 800 = 2800 (상한 이내), 은 부적은 day8 진열(8%4=0)
  const q = quotePrice({ vendorId: 'merchant', itemId: 'silver_charm', dayIndex: 8, reputation: 600 });
  assert.equal(q.discountBp, 2800); assert.equal(q.unitPrice, Math.floor(480 * 0.72));
});
t('legendary discount cap 10%', () => {
  // day8 전설검 진열((8+6)%14=0), 평판 최대여도 1000bp 상한 (day8 이벤트 없음: 8%7=1, (8-4)%10=4≥2)
  const q = quotePrice({ vendorId: 'blacksmith', itemId: 'azgorath_fang_blade', dayIndex: 8, reputation: 600 });
  assert.equal(q.discountBp, 800);
  const q2 = quotePrice({ vendorId: 'blacksmith', itemId: 'azgorath_fang_blade', dayIndex: 20, reputation: 600 });
  // day20: 진열 아님(20+6)%14=12≥1 이지만 견적은 가능, inRotation false. 시장(20%7=6) 없음
  assert.equal(q2.inRotation, false);
});
t('quote unknown item / other vendor item', () => {
  assert.equal(quotePrice({ vendorId: 'merchant', itemId: 'iron_sword', dayIndex: 0 }).ok, false);
  assert.equal(quotePrice({ vendorId: 'merchant', itemId: 'constructor', dayIndex: 0 }).ok, false);
});
t('restock next day refills today rotation only', () => {
  const r = planRestock({ vendorId: 'merchant', lastRestockDay: 0, currentDay: 2, stock: { potion_hp: 1, silver_charm: 0, traveler_boots: 0 } });
  assert.equal(r.ok, true); assert.equal(r.duplicate, false);
  assert.equal(r.nextStock.potion_hp, 20);       // core 채움
  assert.equal(r.nextStock.traveler_boots, 2);   // day2 진열 채움
  assert.equal(r.nextStock.silver_charm, 0);     // day2 미진열 유지
  assert.ok(r.refilled.includes('potion_hp'));
});
t('restock same day duplicate no refill', () => {
  const r = planRestock({ vendorId: 'merchant', lastRestockDay: 2, currentDay: 2, stock: { potion_hp: 1 } });
  assert.equal(r.duplicate, true); assert.equal(r.nextStock.potion_hp, 1); assert.deepEqual(r.refilled, []);
});
t('restock day rollback rejected', () => assert.equal(planRestock({ vendorId: 'merchant', lastRestockDay: 5, currentDay: 4 }).ok, false));
t('restock forged stock rejected', () => {
  assert.equal(planRestock({ vendorId: 'merchant', lastRestockDay: 0, currentDay: 1, stock: { iron_sword: 1 } }).ok, false);
  assert.equal(planRestock({ vendorId: 'merchant', lastRestockDay: 0, currentDay: 1, stock: { potion_hp: -1 } }).ok, false);
  assert.equal(planRestock({ vendorId: 'merchant', lastRestockDay: 0, currentDay: 1, stock: { potion_hp: 1.5 } }).ok, false);
});
t('purchase ok exact charge', () => {
  const r = planPurchase({ vendorId: 'merchant', itemId: 'potion_hp', dayIndex: 1, qty: 3, silver: 200, eventId: 'ev_1' });
  assert.equal(r.ok, true); assert.equal(r.unitPrice, 40); assert.equal(r.charged, 120);
  assert.equal(r.silverAfter, 80); assert.equal(r.stockAfter, 17);
  assert.equal(r.receiptId, 'vendor_buy:ev_1:merchant:potion_hp');
});
t('purchase with discount day', () => {
  const r = planPurchase({ vendorId: 'merchant', itemId: 'potion_hp', dayIndex: 0, qty: 1, silver: 100, eventId: 'ev_2' });
  assert.equal(r.unitPrice, 36); assert.equal(r.charged, 36); // 시장 10%
});
t('purchase duplicate charged 0', () => {
  const r = planPurchase({ vendorId: 'merchant', itemId: 'potion_hp', dayIndex: 1, qty: 3, silver: 200, eventId: 'ev_1',
    claimedReceiptIds: [receiptIdFor('ev_1', 'merchant', 'potion_hp')] });
  assert.equal(r.duplicate, true); assert.equal(r.charged, 0);
});
t('purchase event reuse other item/vendor rejected', () => {
  assert.equal(planPurchase({ vendorId: 'merchant', itemId: 'potion_mp', dayIndex: 1, silver: 200, eventId: 'ev_1',
    claimedReceiptIds: ['vendor_buy:ev_1:merchant:potion_hp'] }).ok, false);
  assert.equal(planPurchase({ vendorId: 'alchemist', itemId: 'antidote', dayIndex: 1, silver: 200, eventId: 'ev_1',
    claimedReceiptIds: ['vendor_buy:ev_1:merchant:potion_hp'] }).ok, false);
});
t('purchase not in rotation / level gate', () => {
  assert.equal(planPurchase({ vendorId: 'merchant', itemId: 'traveler_boots', dayIndex: 0, silver: 9999, playerLevel: 16, eventId: 'ev_3' }).reason, 'not-in-rotation');
  assert.equal(planPurchase({ vendorId: 'blacksmith', itemId: 'azgorath_fang_blade', dayIndex: 8, silver: 99999, playerLevel: 10, eventId: 'ev_4' }).reason, 'level-gate');
});
t('purchase out of stock / insufficient / exact silver', () => {
  assert.equal(planPurchase({ vendorId: 'merchant', itemId: 'potion_hp', dayIndex: 1, qty: 2, silver: 999, stock: { potion_hp: 1 }, eventId: 'ev_5' }).reason, 'out-of-stock');
  assert.equal(planPurchase({ vendorId: 'merchant', itemId: 'potion_hp', dayIndex: 1, qty: 1, silver: 39, eventId: 'ev_6' }).reason, 'insufficient-silver');
  const exact = planPurchase({ vendorId: 'merchant', itemId: 'potion_hp', dayIndex: 1, qty: 1, silver: 40, eventId: 'ev_7' });
  assert.equal(exact.ok, true); assert.equal(exact.silverAfter, 0);
});
t('purchase forged inputs', () => {
  const base = { vendorId: 'merchant', itemId: 'potion_hp', dayIndex: 1, silver: 200, eventId: 'ev_8' };
  assert.equal(planPurchase({ ...base, qty: 0 }).ok, false);
  assert.equal(planPurchase({ ...base, qty: 1.5 }).ok, false);
  // 닷 보완: 기존 소수점 잔액은 거부하지 않고 센트 정밀도를 보존한다(표시는 정수).
  const dec = planPurchase({ ...base, silver: 200.5 });
  assert.equal(dec.ok, true); assert.equal(dec.silverAfter, 160.5); assert.equal(dec.silverDisplayAfter, 160);
  assert.equal(planPurchase({ ...base, silver: 40.25 }).silverAfter, 0.25);
  assert.equal(planPurchase({ ...base, silver: 39.99 }).reason, 'insufficient-silver');
  assert.equal(planPurchase({ ...base, silver: 200.001 }).ok, false); // 센트 미만 거부
  assert.equal(planPurchase({ ...base, silver: -0.5 }).ok, false);
  assert.equal(planPurchase({ ...base, silver: 1e250 }).ok, false);
  assert.equal(planPurchase({ ...base, dayIndex: -1 }).ok, false);
  assert.equal(planPurchase({ ...base, receiptId: 'vendor_buy:ev_8:merchant:potion_hp' }).reason, 'external-receipt');
  assert.equal(planPurchase({ ...base, claimedReceiptIds: ['vendor_buy:bad'] }).reason, 'ledger-forged');
  assert.equal(planPurchase({ ...base, claimedReceiptIds: ['story:ch1', 'story:ch1'] }).reason, 'ledger-duplicate');
});
t('foreign ledger receipts ignored', () => {
  const r = planPurchase({ vendorId: 'merchant', itemId: 'potion_hp', dayIndex: 1, silver: 200, eventId: 'ev_9',
    claimedReceiptIds: ['story:ch1', 'act1_drop:ev_9:potion_hp', 'boss_defeat:blood_lord'] });
  assert.equal(r.ok, true); assert.equal(r.charged, 40);
});
t('ledger capacity precheck 1000 / 999', () => {
  const full = Array.from({ length: 1000 }, (_, i) => `story:ch_${i}`);
  const r = planPurchase({ vendorId: 'merchant', itemId: 'potion_hp', dayIndex: 1, silver: 200, eventId: 'ev_10', claimedReceiptIds: full });
  assert.equal(r.ok, false); assert.equal(r.reason, 'save-capacity'); assert.equal(r.charged, 0);
  const almost = Array.from({ length: 999 }, (_, i) => `story:ch_${i}`);
  assert.equal(planPurchase({ vendorId: 'merchant', itemId: 'potion_hp', dayIndex: 1, silver: 200, eventId: 'ev_10', claimedReceiptIds: almost }).ok, true);
  // 가득 차 있어도 이미 산 영수증 중복 판정은 동작
  const dupFull = [...almost, receiptIdFor('ev_10', 'merchant', 'potion_hp')];
  assert.equal(planPurchase({ vendorId: 'merchant', itemId: 'potion_hp', dayIndex: 1, silver: 200, eventId: 'ev_10', claimedReceiptIds: dupFull }).duplicate, true);
});
t('getter never executed', () => {
  let n = 0; const o = { vendorId: 'merchant', itemId: 'potion_hp', dayIndex: 1, silver: 200, eventId: 'ev_11' };
  Object.defineProperty(o, 'silver', { get() { n++; throw new Error('x'); } });
  assert.equal(planPurchase(o).ok, false); assert.equal(n, 0);
  let m = 0; const s = {}; Object.defineProperty(s, 'potion_hp', { enumerable: false, get() { m++; throw new Error('x'); } });
  assert.equal(planVendorStock({ vendorId: 'merchant', dayIndex: 0, stock: s }).ok, false); assert.equal(m, 0);
});
t('sparse ledger rejected', () => {
  const a = ['story:ch1']; a.length = 2;
  assert.equal(planPurchase({ vendorId: 'merchant', itemId: 'potion_hp', dayIndex: 1, silver: 200, eventId: 'ev_12', claimedReceiptIds: a }).ok, false);
});
t('huge day / level rejected', () => {
  assert.equal(planVendorStock({ vendorId: 'merchant', dayIndex: Number.MAX_VALUE }).ok, false);
  assert.equal(planVendorStock({ vendorId: 'merchant', dayIndex: 0, playerLevel: 61 }).ok, false);
});
console.log(`HHH6 QA ${pass} pass, 0 fail`);
