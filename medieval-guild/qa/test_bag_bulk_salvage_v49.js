import assert from 'node:assert/strict';
import { VERIFICATION_LEVELS, RECEIPT_LEDGER_CAP, planBulkPreview, planBulkExecute } from '../src/rpg/bag_bulk_salvage_v49.js';
let n = 0; const t = (name, f) => { f(); n++; };
const it = (itemId, over = {}) => ({ itemId, name: '낡은 검', grade: 'common', category: 'weapon', level: 5, sellSilver: 10, ...over });
const bag = [
  it('sword_a', { sellSilver: 0.1 }),
  it('sword_b', { name: '튼튼한 갑옷', grade: 'rare', category: 'armor', level: 25, sellSilver: 0.2 }),
  it('epic_ring', { name: '빛나는 반지', grade: 'epic', category: 'accessory', sellSilver: 100 }),
  it('legend_blade', { name: '전설의 검', grade: 'legendary', sellSilver: 9999 }),
  it('locked_axe', { name: '잠긴 도끼', locked: true }),
  it('worn_helm', { name: '쓴 투구', category: 'armor', equipped: true }),
  it('potion_a', { name: '회복 물약', category: 'consumable' }),
];

t('verification levels', () => assert.deepEqual([...VERIFICATION_LEVELS], ['module-qa', 'main-integration', 'real-device']));
t('preview default salvage: common+rare only', () => {
  const r = planBulkPreview({ items: bag });
  assert.equal(r.ok, true); assert.equal(r.mode, 'salvage'); assert.equal(r.maxGrade, 'rare');
  assert.deepEqual(r.eligible.map(e => e.itemId), ['sword_a', 'sword_b']);
  assert.equal(r.totals.protectedCount, 5);
});
t('guard reasons + priority', () => {
  const r = planBulkPreview({ items: bag });
  const by = Object.fromEntries(r.protectedItems.map(p => [p.itemId, p.reason]));
  assert.equal(by.legend_blade, 'legendary-protected');
  assert.equal(by.locked_axe, 'locked');
  assert.equal(by.worn_helm, 'equipped');
  assert.equal(by.potion_a, 'not-equipment');
  assert.equal(by.epic_ring, 'above-max-grade');
  const both = planBulkPreview({ items: [it('leg_locked', { grade: 'legendary', locked: true, equipped: true })] });
  assert.equal(both.protectedItems[0].reason, 'legendary-protected');
});
t('decimal silver exact: sell 0.1+0.2=0.3', () => {
  const r = planBulkPreview({ items: bag, mode: 'sell' });
  assert.equal(r.totals.silverCents, 30); assert.equal(r.totals.silver, 0.3);
  assert.deepEqual(r.totals.materials, {});
});
t('salvage yield: bps floor + materials + level tier', () => {
  const r = planBulkPreview({ items: bag, mode: 'salvage' });
  // sword_a: 10센트*20%=2, 고철1 / sword_b: 20센트*30%=6, 고철2+구간보너스1, 마력가루1
  assert.equal(r.totals.silverCents, 8); assert.equal(r.totals.silver, 0.08);
  assert.deepEqual(r.totals.materials, { iron_scrap: 4, magic_dust: 1 });
});
t('maxGrade epic opens epic, never legendary', () => {
  const r = planBulkPreview({ items: bag, maxGrade: 'epic', mode: 'sell' });
  assert.deepEqual(r.eligible.map(e => e.itemId), ['sword_a', 'sword_b', 'epic_ring']);
  assert.equal(planBulkPreview({ items: bag, maxGrade: 'legendary' }).reason, 'legendary-protected');
  assert.equal(planBulkPreview({ items: bag, maxGrade: 'mythic' }).ok, false);
});
t('count multiplies yield', () => {
  const r = planBulkPreview({ items: [it('stack_a', { count: 3, sellSilver: 1.25 })], mode: 'sell' });
  assert.equal(r.totals.silverCents, 375); assert.equal(r.totals.unitCount, 3);
  const s = planBulkPreview({ items: [it('stack_a', { count: 3 })] });
  assert.deepEqual(s.totals.materials, { iron_scrap: 3 });
});
t('duplicate itemId rejected (even if protected)', () => {
  assert.equal(planBulkPreview({ items: [it('dup_a'), it('dup_a', { locked: true })] }).reason, 'duplicate-item-id');
});
t('invalid items fail-closed', () => {
  assert.equal(planBulkPreview({ items: [it('x_a', { sellSilver: 1.005 })] }).ok, false); // 소수 3자리
  assert.equal(planBulkPreview({ items: [it('x_a', { sellSilver: -1 })] }).ok, false);
  assert.equal(planBulkPreview({ items: [it('x_a', { sellSilver: 0 })] }).ok, false);
  assert.equal(planBulkPreview({ items: [it('x_a', { locked: 'yes' })] }).ok, false);
  assert.equal(planBulkPreview({ items: [it('x_a', { grade: 'mythic' })] }).ok, false);
  assert.equal(planBulkPreview({ items: [it('constructor')] }).ok, true); // id 자체는 유효, 오염 아님
  assert.equal(planBulkPreview({ items: 'nope' }).ok, false);
  assert.equal(planBulkPreview({ items: bag, mode: 'destroy' }).reason, 'invalid-mode');
});
t('getter not executed / sparse / proto / non-finite', () => {
  let c = 0; const o = { items: bag, mode: 'sell' };
  Object.defineProperty(o, 'mode', { get() { c++; throw 0; } });
  assert.equal(planBulkPreview(o).ok, false); assert.equal(c, 0);
  const sparse = []; sparse.length = 1;
  assert.equal(planBulkPreview({ items: sparse }).ok, false);
  assert.equal(planBulkPreview({ items: [it('x_a', { sellSilver: Infinity })] }).ok, false);
  assert.equal(planBulkPreview({ items: [it('x_a', { sellSilver: NaN })] }).ok, false);
  class Evil {} assert.equal(planBulkPreview(new Evil()).ok, false);
});

const exec = (over = {}) => planBulkExecute({ items: bag, mode: 'sell', eventId: 'evt-1', silver: 100.05, receipts: [], ...over });
t('execute sell: removal + exact next silver', () => {
  const r = exec();
  assert.equal(r.ok, true); assert.equal(r.duplicate, false);
  assert.deepEqual(r.removedItemIds, ['sword_a', 'sword_b']);
  assert.equal(r.silverGainCents, 30); assert.equal(r.nextSilverCents, 10035); assert.equal(r.nextSilver, 100.35);
  assert.match(r.receiptId, /^bag_bulk:evt-1:sell:[0-9a-f]{16}:30:2$/);
});
t('execute salvage: materials granted', () => {
  const r = exec({ mode: 'salvage' });
  assert.equal(r.silverGainCents, 8); assert.deepEqual(r.materials, { iron_scrap: 4, magic_dust: 1 });
});
t('idempotent duplicate: zero gain, no removal', () => {
  const first = exec();
  const again = exec({ receipts: [first.receiptId] });
  assert.equal(again.ok, true); assert.equal(again.duplicate, true);
  assert.equal(again.silverGainCents, 0); assert.deepEqual(again.removedItemIds, []);
  assert.equal(again.nextSilverCents, 10005);
});
t('event reuse with different payload rejected', () => {
  const first = exec();
  assert.equal(exec({ mode: 'salvage', receipts: [first.receiptId] }).reason, 'event-reuse');
  assert.equal(exec({ items: bag.slice(0, 1), receipts: [first.receiptId] }).reason, 'event-reuse');
});
t('external receiptId injection rejected', () => {
  assert.equal(exec({ receiptId: 'bag_bulk:evt-1:sell:0000000000000000:30:2' }).reason, 'external-receipt');
  assert.equal(planBulkPreview({ items: bag, receiptId: 'x' }).reason, 'external-receipt');
});
t('other-system receipts ignored, forged own rejected', () => {
  assert.equal(exec({ receipts: ['auction_bid:evt-1:desert_relic:1050', 'quickslot:evt-1:potion_a'] }).ok, true);
  assert.equal(exec({ receipts: ['bag_bulk:forged'] }).reason, 'receipt-forged');
  assert.equal(exec({ receipts: ['bag_bulk:evt-9:sell:nothexnothexnot:30:2'] }).reason, 'receipt-forged');
});
t('ledger cap 1000: save-capacity, duplicate still idempotent', () => {
  const full = Array.from({ length: RECEIPT_LEDGER_CAP }, (_, i) => 'other:' + i);
  assert.equal(exec({ receipts: full }).reason, 'save-capacity');
  const first = exec();
  const withDup = [...full.slice(0, 999), first.receiptId];
  assert.equal(exec({ receipts: withDup }).duplicate, true);
  assert.equal(exec({ receipts: [...full, 'other:1000'] }).reason, 'receipt-ledger');
  assert.equal(exec({ receipts: ['a', 'a'] }).reason, 'receipt-ledger');
});
t('no eligible items: execute rejected, event not burned', () => {
  const r = exec({ items: [it('only_locked', { locked: true })] });
  assert.equal(r.ok, false); assert.equal(r.reason, 'no-eligible-items');
  assert.equal(r.protectedItems[0].reason, 'locked');
});
t('safe-integer pre-check: balance overflow rejected before apply', () => {
  assert.equal(exec({ silver: Number.MAX_SAFE_INTEGER / 100 }).ok, false);
  assert.equal(exec({ silver: 90071992547409.91 }).reason, 'overflow'); // 센트=MAX_SAFE_INTEGER, +30 초과
  assert.equal(exec({ silver: -5 }).reason, 'invalid-silver');
  assert.equal(exec({ silver: 1.234 }).reason, 'invalid-silver');
});
t('invalid event / receipts shape', () => {
  assert.equal(exec({ eventId: 'x' }).reason, 'invalid-event');
  assert.equal(exec({ eventId: 'bad:event' }).reason, 'invalid-event');
  assert.equal(exec({ receipts: 'nope' }).reason, 'receipt-ledger');
  assert.equal(exec({ receipts: [42] }).reason, 'receipt-ledger');
});
t('preview does not mutate input', () => {
  const frozen = JSON.parse(JSON.stringify(bag));
  planBulkPreview({ items: bag, mode: 'salvage', maxGrade: 'epic' });
  assert.deepEqual(bag, frozen);
});
console.log(`PPP3 QA ${n} pass, 0 fail`);
