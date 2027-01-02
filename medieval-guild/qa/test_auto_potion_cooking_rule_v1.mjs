// QA for auto_potion_cooking_rule_v1 v1.0.0 (module-qa-only)
// run: node medieval-guild/qa/test_auto_potion_cooking_rule_v1.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  BLOCK_META, AUTO_POTION_HP_THRESHOLD_PERCENT, AUTO_COOKING_SATIETY_THRESHOLD_PERCENT,
  POTION_COOLDOWN_MS, COOKING_COOLDOWN_MS,
  createAutoRuleState, evaluateAutoPotion, evaluateAutoCooking,
  setAutoPotionEnabled, setAutoCookingEnabled,
  applyAutoPotionCheck, applyAutoCookingCheck, getConsumptionTotals,
  isValidAutoRuleState, serializeState, deserializeState,
} from '../modules/auto_potion_cooking_rule_v1.js';

let checks = 0; let failures = 0;
function check(label, cond) {
  checks += 1;
  if (!cond) { failures += 1; console.error(`FAIL: ${label}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clone = (v) => JSON.parse(JSON.stringify(v));
const HERE = dirname(fileURLToPath(import.meta.url));

check('meta/constants', BLOCK_META.id === 'auto_potion_cooking_rule_v1'
  && AUTO_POTION_HP_THRESHOLD_PERCENT === 35 && AUTO_COOKING_SATIETY_THRESHOLD_PERCENT === 30
  && POTION_COOLDOWN_MS === 3000 && COOKING_COOLDOWN_MS === 5000
  && BLOCK_META.verification.module === 'module-qa-only');

const created = createAutoRuleState({ ownerId: 'hero_1' });
check('defaults potion ON cooking OFF', created.ok
  && created.state.autoPotionEnabled === true && created.state.autoCookingEnabled === false);
check('create invalid', !createAutoRuleState({ ownerId: 'Hero!' }).ok
  && !createAutoRuleState({ ownerId: 'hero_1', threshold: 50 }).ok);

let state = created.state;
// HP boundary: exactly 35% triggers, 36% does not (integer cross-multiply)
check('hp 35/100 triggers', evaluateAutoPotion(state, { hp: 35, maxHp: 100, potionCount: 1 }, 0).triggered);
check('hp 36/100 no', evaluateAutoPotion(state, { hp: 36, maxHp: 100, potionCount: 1 }, 0).reason === 'hp-above-threshold');
check('hp 7/20 =35% triggers', evaluateAutoPotion(state, { hp: 7, maxHp: 20, potionCount: 1 }, 0).triggered);
check('hp 1/3 ~33% triggers', evaluateAutoPotion(state, { hp: 1, maxHp: 3, potionCount: 1 }, 0).triggered);
check('dead no potion', evaluateAutoPotion(state, { hp: 0, maxHp: 100, potionCount: 5 }, 0).reason === 'dead');
check('no stock', evaluateAutoPotion(state, { hp: 10, maxHp: 100, potionCount: 0 }, 0).reason === 'no-potion');
check('vitals invalid hp>max', !evaluateAutoPotion(state, { hp: 101, maxHp: 100, potionCount: 1 }, 0).ok);

// potion consumption + receipt idempotency
let r = applyAutoPotionCheck(state, {
  eventId: 'e1', atMs: 1000, receiptId: 'rcpt_p1', itemId: 'potion_red',
  hp: 30, maxHp: 100, potionCount: 3,
});
check('potion consumed receipt', r.ok && r.triggered && r.receipt.receiptId === 'rcpt_p1'
  && r.receipt.quantity === 1 && eq(r.effects.map((e) => e.type), ['potion_consumed']));
state = r.state;
check('cooldown blocks immediate', evaluateAutoPotion(state, { hp: 20, maxHp: 100, potionCount: 2 }, 2000).reason === 'cooldown');
check('cooldown boundary 3000 ok', evaluateAutoPotion(state, { hp: 20, maxHp: 100, potionCount: 2 }, 4000).triggered);
// exact retransmission, new eventId: duplicate receipt, no double consume
r = applyAutoPotionCheck(state, {
  eventId: 'e2', atMs: 1000, receiptId: 'rcpt_p1', itemId: 'potion_red',
  hp: 30, maxHp: 100, potionCount: 3,
});
check('receipt idempotent replay', r.ok && r.receiptDuplicate && r.effects.length === 0
  && r.state.receipts.length === 1);
state = r.state;
// same receiptId, different payload: conflict
r = applyAutoPotionCheck(state, {
  eventId: 'e3', atMs: 5000, receiptId: 'rcpt_p1', itemId: 'potion_blue',
  hp: 30, maxHp: 100, potionCount: 3,
});
check('receipt conflict', !r.ok && r.code === 'receipt-conflict' && r.state.receipts.length === 1);
// rejected eventId not consumed: reuse e3 for a valid second potion
r = applyAutoPotionCheck(state, {
  eventId: 'e3', atMs: 5000, receiptId: 'rcpt_p2', itemId: 'potion_red',
  hp: 20, maxHp: 100, potionCount: 2,
});
check('second potion after cooldown', r.ok && r.triggered && r.state.receipts.length === 2);
state = r.state;
// duplicate eventId
r = applyAutoPotionCheck(state, {
  eventId: 'e3', atMs: 9000, receiptId: 'rcpt_p3', itemId: 'potion_red',
  hp: 20, maxHp: 100, potionCount: 2,
});
check('duplicate eventId no consume', r.ok && r.duplicate && r.state.receipts.length === 2);
// non-trigger check does not consume receiptId
r = applyAutoPotionCheck(state, {
  eventId: 'e4', atMs: 9000, receiptId: 'rcpt_p3', itemId: 'potion_red',
  hp: 90, maxHp: 100, potionCount: 2,
});
check('non-trigger no receipt', r.ok && !r.triggered && r.reason === 'hp-above-threshold'
  && r.receipt === null && r.state.receipts.length === 2);
state = r.state;
r = applyAutoPotionCheck(state, {
  eventId: 'e5', atMs: 10000, receiptId: 'rcpt_p3', itemId: 'potion_red',
  hp: 10, maxHp: 100, potionCount: 2,
});
check('receiptId reusable after non-trigger', r.ok && r.triggered && r.state.receipts.length === 3);
state = r.state;

// --- ON/OFF separation
r = setAutoPotionEnabled(state, { eventId: 't1', atMs: 11000, enabled: false });
check('potion OFF, cooking untouched', r.ok && r.state.autoPotionEnabled === false
  && r.state.autoCookingEnabled === false);
state = r.state;
check('disabled potion no trigger',
  evaluateAutoPotion(state, { hp: 10, maxHp: 100, potionCount: 2 }, 20000).reason === 'disabled');
r = setAutoCookingEnabled(state, { eventId: 't2', atMs: 12000, enabled: true });
check('cooking ON, potion stays OFF', r.ok && r.state.autoCookingEnabled === true
  && r.state.autoPotionEnabled === false);
state = r.state;
check('potion still disabled after cooking toggle',
  evaluateAutoPotion(state, { hp: 10, maxHp: 100, potionCount: 2 }, 20000).reason === 'disabled');

// cooking rules
check('cooking satiety 30 boundary triggers',
  evaluateAutoCooking(state, { satietyPercent: 30, context: 'campfire', ingredientCount: 1 }, 13000).triggered);
check('cooking satiety 31 no',
  evaluateAutoCooking(state, { satietyPercent: 31, context: 'campfire', ingredientCount: 1 }, 13000).reason === 'satiety-above-threshold');
check('cooking field no',
  evaluateAutoCooking(state, { satietyPercent: 10, context: 'field', ingredientCount: 1 }, 13000).reason === 'not-campfire');
check('cooking no ingredients',
  evaluateAutoCooking(state, { satietyPercent: 10, context: 'campfire', ingredientCount: 0 }, 13000).reason === 'no-ingredients');
r = applyAutoCookingCheck(state, {
  eventId: 'c1', atMs: 13000, receiptId: 'rcpt_c1', recipeId: 'stew_herb',
  satietyPercent: 20, context: 'campfire', ingredientCount: 2,
});
check('cooking consumed', r.ok && r.triggered && r.receipt.kind === 'cooking'
  && eq(r.effects.map((e) => e.type), ['cooking_consumed']));
state = r.state;
check('cooking cooldown independent of potion',
  evaluateAutoCooking(state, { satietyPercent: 10, context: 'campfire', ingredientCount: 1 }, 14000).reason === 'cooldown');
r = applyAutoCookingCheck(state, {
  eventId: 'c2', atMs: 13000, receiptId: 'rcpt_c1', recipeId: 'stew_herb',
  satietyPercent: 20, context: 'campfire', ingredientCount: 2,
});
check('cooking receipt idempotent', r.ok && r.receiptDuplicate && r.state.receipts.length === 4);
state = r.state;
// cross-kind receiptId reuse is a conflict
r = setAutoPotionEnabled(state, { eventId: 't3', atMs: 20000, enabled: true });
state = r.state;
r = applyAutoPotionCheck(state, {
  eventId: 'e9', atMs: 21000, receiptId: 'rcpt_c1', itemId: 'potion_red',
  hp: 10, maxHp: 100, potionCount: 1,
});
check('cross-kind receipt conflict', !r.ok && r.code === 'receipt-conflict');

// totals
const totals = getConsumptionTotals(state);
check('totals', totals.ok && totals.potionCount === 3 && totals.cookingCount === 1
  && totals.byItem.potion_red === 3 && totals.byItem.stew_herb === 1);

// time regression / invalid
r = setAutoCookingEnabled(state, { eventId: 't9', atMs: 100, enabled: false });
check('time regression', !r.ok && r.code === 'time-regression');
r = setAutoCookingEnabled(state, { eventId: 't9', atMs: 22000, enabled: 'yes' });
check('toggle non-bool rejected, eventId free', !r.ok && r.code === 'invalid_input');

// getter fail-closed
let getterCalls = 0;
const evil = { eventId: 'gx', atMs: 23000 };
Object.defineProperty(evil, 'enabled', { enumerable: true, get() { getterCalls += 1; return true; } });
r = setAutoPotionEnabled(state, evil);
check('getter rejected not called', !r.ok && getterCalls === 0);
check('input state not mutated/frozen leak', Object.isFrozen(state) && state.receipts.length === 4);

// serialize roundtrip + forged
const ser = serializeState(state);
check('serialize ok', ser.ok);
const de = deserializeState(ser.json);
check('roundtrip', de.ok && eq(de.state, clone(state)) && isValidAutoRuleState(de.state));
const forged = clone(state); forged.receipts[0].hpBefore = 99; // above threshold receipt
check('forged receipt above threshold rejected', !isValidAutoRuleState(forged)
  && !deserializeState(JSON.stringify(forged)).ok);
const forged2 = clone(state); forged2.lastPotionAtMs = 123;
check('forged lastPotion rejected', !isValidAutoRuleState(forged2));
const forged3 = clone(state); forged3.receipts.push(clone(forged3.receipts[0]));
check('forged dup receipt rejected', !isValidAutoRuleState(forged3));
check('deserialize garbage', !deserializeState('[]').ok && !deserializeState(null).ok);

const src = readFileSync(join(HERE, '../modules/auto_potion_cooking_rule_v1.js'), 'utf8');
for (const banned of ['Date.now', 'Math.random', 'document.', 'window.', 'fetch(', 'require(', 'process.']) {
  check(`purity no ${banned}`, !src.includes(banned));
}

console.log(`auto_potion_cooking_rule_v1: ${checks - failures}/${checks} PASS`);
if (failures > 0) process.exit(1);
