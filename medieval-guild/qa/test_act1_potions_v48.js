// FFF3 QA — Act I potions (12 kinds). Run: node medieval-guild/qa/test_act1_potions_v48.js
import assert from 'node:assert/strict';
import {
  POTIONS, validatePotion, validateCatalog, getPotion, listPotions,
  planUsePotion, planBuyPotion, planSellPotion, RECEIPT_LEDGER_CAP,
} from '../src/rpg/act1_potions_v48.js';

let pass = 0; let failCount = 0;
function check(name, fn) {
  try { fn(); pass++; } catch (e) { failCount++; console.error(`FAIL ${name}: ${e.message}`); }
}
const base = (over = {}) => ({
  potionId: 'healing_potion', eventId: 'evt-1', level: 10, inventoryCount: 3,
  hp: 100, maxHp: 500, mp: 50, maxMp: 200, receipts: [], ...over,
});

check('catalog 12 kinds, categories', () => {
  assert.equal(POTIONS.length, 12);
  assert.equal(validateCatalog(POTIONS).ok, true);
  assert.equal(listPotions().length, 12);
  assert.equal(listPotions('heal').length, 3);
  assert.equal(listPotions('mana').length, 3);
  assert.equal(listPotions('buff').length, 3);
  assert.equal(listPotions('nope'), null);
  assert.equal(getPotion('constructor'), null);
  assert.equal(getPotion('__proto__'), null);
  for (const p of POTIONS) assert.match(p.nameKo, /^[가-힣]/);
});
check('tampered / duplicate / missing catalog rejected', () => {
  const copy = JSON.parse(JSON.stringify(POTIONS));
  copy[0].priceSilver = 1;
  assert.equal(validateCatalog(copy).ok, false);
  const dup = JSON.parse(JSON.stringify(POTIONS)); dup[1] = dup[0];
  assert.equal(validateCatalog(dup).ok, false);
  assert.equal(validateCatalog(POTIONS.slice(0, 11)).ok, false);
  assert.equal(validatePotion({ ...getPotion('antidote'), effect: { type: 'cure', amount: 999, durationSec: 0, cures: 'poison' } }).ok, false);
  assert.equal(validatePotion({ ...getPotion('antidote'), nameKo: 'Antidote' }).ok, false);
  assert.equal(validatePotion({ ...getPotion('antidote'), nameKo: 123 }).ok, false);
});
check('heal capped at maxHp, consumes 1', () => {
  const r = planUsePotion(base({ hp: 450 }));
  assert.equal(r.ok, true); assert.equal(r.nextHp, 500); assert.equal(r.applied, 50);
  assert.equal(r.nextInventoryCount, 2); assert.equal(r.receiptId, 'potion_use:evt-1:healing_potion');
});
check('full hp / dead / empty / level rejected, no consume', () => {
  assert.equal(planUsePotion(base({ hp: 500 })).reason, 'full-hp');
  assert.equal(planUsePotion(base({ hp: 0 })).reason, 'dead');
  assert.equal(planUsePotion(base({ inventoryCount: 0 })).reason, 'empty');
  assert.equal(planUsePotion(base({ level: 1 })).reason, 'level');
  assert.equal(planUsePotion(base({ hp: 500 })).consumed, 0);
});
check('mana / stamina / cure / buff / revive', () => {
  assert.equal(planUsePotion(base({ potionId: 'mana_potion', mp: 150 })).nextMp, 200);
  assert.equal(planUsePotion(base({ potionId: 'mana_potion', mp: 200 })).reason, 'full-mp');
  const st = planUsePotion(base({ potionId: 'stamina_tonic', stamina: 10, maxStamina: 100 }));
  assert.equal(st.nextStamina, 70);
  const cure = planUsePotion(base({ potionId: 'antidote', statusEffects: ['poison', 'burn'] }));
  assert.deepEqual(cure.nextStatusEffects, ['burn']);
  assert.equal(planUsePotion(base({ potionId: 'antidote', statusEffects: ['burn'] })).reason, 'nothing-to-cure');
  const buff = planUsePotion(base({ potionId: 'might_elixir', nowSec: 1000 }));
  assert.equal(buff.buff.stat, 'attack'); assert.equal(buff.buff.expiresAtSec, 1060);
  assert.equal(planUsePotion(base({ potionId: 'might_elixir', activeBuffStats: ['attack'] })).reason, 'buff-already-active');
  const rev = planUsePotion(base({ potionId: 'phoenix_draught', hp: 0, maxHp: 501, level: 12 }));
  assert.equal(rev.nextHp, 251);
  assert.equal(planUsePotion(base({ potionId: 'phoenix_draught', hp: 10, level: 12 })).reason, 'not-dead');
});
check('duplicate retransmission consumes 0, even after reconnect/empty', () => {
  const r = planUsePotion(base({ inventoryCount: 0, hp: 500, receipts: ['potion_use:evt-1:healing_potion'] }));
  assert.equal(r.ok, true); assert.equal(r.duplicate, true); assert.equal(r.consumed, 0);
});
check('event reuse for another potion rejected; foreign receipts ignored', () => {
  assert.equal(planUsePotion(base({ receipts: ['potion_use:evt-1:mana_potion'] })).reason, 'event-reuse');
  assert.equal(planUsePotion(base({ receipts: ['act1_drop:run1:boss', 'story:ch1'] })).ok, true);
  assert.equal(planUsePotion(base({ receipts: ['potion_use:evt-9:forged_potion'] })).reason, 'receipt-forged');
  assert.equal(planUsePotion(base({ receipts: ['potion_use:bad:event:healing_potion'] })).reason, 'receipt-forged');
  assert.equal(planUsePotion(base({ receipts: ['x', 'x'] })).reason, 'receipt-duplicate');
});
check('cooldown boundary', () => {
  assert.equal(planUsePotion(base({ nowSec: 104, lastUsedAtSec: 100 })).reason, 'cooldown');
  assert.equal(planUsePotion(base({ nowSec: 104, lastUsedAtSec: 100 })).retryAfterSec, 1);
  assert.equal(planUsePotion(base({ nowSec: 105, lastUsedAtSec: 100 })).ok, true);
  assert.equal(planUsePotion(base({ nowSec: 99, lastUsedAtSec: 100 })).reason, 'clock');
});
check('ledger capacity precheck, duplicate still ok at cap', () => {
  const full = Array.from({ length: RECEIPT_LEDGER_CAP }, (_, i) => `other:${i}`);
  assert.equal(planUsePotion(base({ receipts: full })).reason, 'save-capacity');
  const fullDup = [...full.slice(0, 999), 'potion_use:evt-1:healing_potion'];
  assert.equal(planUsePotion(base({ receipts: fullDup })).duplicate, true);
});
check('buy/sell arithmetic, stack cap, silver, duplicate', () => {
  const buy = { potionId: 'healing_potion', eventId: 'b1', level: 10, quantity: 3, currentStack: 2, silver: 500, receipts: [] };
  const r = planBuyPotion(buy);
  assert.equal(r.ok, true); assert.equal(r.nextStack, 5); assert.equal(r.nextSilver, 260);
  assert.equal(planBuyPotion({ ...buy, currentStack: 19 }).reason, 'stack-full');
  assert.equal(planBuyPotion({ ...buy, silver: 100 }).reason, 'silver');
  assert.equal(planBuyPotion({ ...buy, level: 1 }).reason, 'level');
  assert.equal(planBuyPotion({ ...buy, silver: 0, receipts: ['potion_buy:b1:healing_potion'] }).duplicate, true);
  const sell = planSellPotion({ potionId: 'healing_potion', eventId: 's1', level: 10, quantity: 2, currentStack: 5, silver: 100, receipts: [] });
  assert.equal(sell.nextSilver, 164); assert.equal(sell.nextStack, 3);
  assert.equal(planSellPotion({ potionId: 'healing_potion', eventId: 's1', level: 10, quantity: 9, currentStack: 5, silver: 100, receipts: [] }).reason, 'empty');
});
check('external receiptId injection rejected', () => {
  assert.equal(planUsePotion({ ...base(), receiptId: 'potion_use:x:healing_potion' }).ok, false);
  assert.equal(planBuyPotion({ potionId: 'antidote', eventId: 'b', level: 9, quantity: 1, currentStack: 0, silver: 99, receipts: [], receiptId: 'x' }).ok, false);
});
check('throwing getters never executed (enumerable + non-enumerable)', () => {
  let calls = 0;
  const evil = base();
  Object.defineProperty(evil, 'hp', { enumerable: true, get() { calls++; throw new Error('boom'); } });
  assert.equal(planUsePotion(evil).ok, false);
  const evil2 = base();
  Object.defineProperty(evil2, 'hidden', { enumerable: false, get() { calls++; throw new Error('boom'); } });
  assert.equal(planUsePotion(evil2).ok, false);
  const evil3 = base({ receipts: [] });
  Object.defineProperty(evil3.receipts, '0', { enumerable: true, get() { calls++; throw new Error('boom'); } });
  evil3.receipts.length = 1;
  assert.equal(planUsePotion(evil3).ok, false);
  assert.equal(calls, 0);
});
check('sparse / huge / prototype / shape counterexamples', () => {
  const sparse = []; sparse.length = 2;
  assert.equal(planUsePotion(base({ receipts: sparse })).ok, false);
  assert.equal(planUsePotion(base({ hp: 1e250 })).ok, false);
  assert.equal(planUsePotion(base({ hp: Number.MAX_VALUE })).ok, false);
  assert.equal(planUsePotion(base({ hp: NaN })).ok, false);
  assert.equal(planUsePotion(base({ potionId: 'constructor' })).ok, false);
  assert.equal(planUsePotion(base({ statusEffects: ['poison', 'poison'] })).ok, false);
  assert.equal(planUsePotion(base({ statusEffects: ['constructor'] })).ok, false);
  assert.equal(planUsePotion(null).ok, false);
  assert.equal(planUsePotion(base({ extra: 1 })).ok, false);
  assert.equal(validateCatalog(sparse).ok, false);
});
check('input not mutated', () => {
  const input = base({ statusEffects: ['poison'], potionId: 'antidote' });
  const before = JSON.stringify(input);
  planUsePotion(input);
  assert.equal(JSON.stringify(input), before);
});

console.log(`FFF3 potions QA: ${pass} pass, ${failCount} fail`);
if (failCount > 0) process.exit(1);
