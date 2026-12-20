// YY4 QA — node --experimental-default-type=module medieval-guild/qa/test_alchemy_cooking_yy4.js
import {
  VERIFICATION_LEVELS, RECIPES, INGREDIENTS, validateRecipe, validateCatalog,
  getRecipe, listRecipes, planCraft, planConsume,
} from '../src/rpg/alchemy_cooking_yy4.js';

let pass = 0, fail = 0;
const t = (name, cond) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const clone = o => JSON.parse(JSON.stringify(o));

t('levels', VERIFICATION_LEVELS.data === 'module-qa-only' && VERIFICATION_LEVELS.integration === 'not-verified');
const cat = validateCatalog();
t('catalog ok', cat.ok && cat.recipeCount === RECIPES.length && cat.ingredientCount === INGREDIENTS.length);
t('categories present', cat.byCategory.potion >= 3 && cat.byCategory.elixir >= 3 && cat.byCategory.food >= 3);
for (const r of RECIPES) t(`valid ${r.id}`, validateRecipe(r).ok);
t('unique ids', new Set(RECIPES.map(r => r.id)).size === RECIPES.length);

// 오염/위조 반례
const base = clone(RECIPES[0]);
t('empty catalog rejected', !validateCatalog([]).ok);
t('sparse rejected', !validateCatalog([,]).ok);
t('numeric name rejected', !validateRecipe({ ...base, nameKo: 123 }).ok);
t('english-only name rejected', !validateRecipe({ ...base, nameKo: 'Potion' }).ok);
t('proto id rejected', !validateRecipe({ ...base, id: 'constructor' }).ok || getRecipe('constructor') === null);
t('unregistered ingredient rejected', !validateRecipe({ ...base, inputs: [{ ingredientId: 'mithril_x', qty: 1 }] }).ok);
t('duplicate ingredient rejected', !validateRecipe({ ...base, inputs: [base.inputs[0], base.inputs[0]] }).ok);
t('huge qty rejected', !validateRecipe({ ...base, inputs: [{ ingredientId: 'red_herb', qty: 1e250 }] }).ok);
t('nan silver rejected', !validateRecipe({ ...base, silverCost: NaN }).ok);
t('station mismatch rejected', !validateRecipe({ ...base, station: 'cooking' }).ok);
const food = clone(RECIPES.find(r => r.category === 'food'));
t('food at alchemy rejected', !validateRecipe({ ...food, station: 'alchemy' }).ok);
const buff = clone(RECIPES.find(r => r.effect.kind === 'buff'));
t('buff over cap rejected', !validateRecipe({ ...buff, effect: { ...buff.effect, buffPct: 51 } }).ok);
t('buff unregistered stat rejected', !validateRecipe({ ...buff, effect: { ...buff.effect, stat: 'luck' } }).ok);
t('buff stackGroup none rejected', !validateRecipe({ ...buff, stackGroup: 'none' }).ok);
t('heal over 100 rejected', !validateRecipe({ ...base, effect: { kind: 'heal', healPct: 101 } }).ok);
t('effect extra key rejected', !validateRecipe({ ...base, effect: { kind: 'heal', healPct: 25, stat: 'atk' } }).ok);
const cleanse = clone(RECIPES.find(r => r.effect.kind === 'cleanse'));
t('cleanse unregistered rejected', !validateRecipe({ ...cleanse, effect: { kind: 'cleanse', cleanses: ['curse'] } }).ok);
t('cleanse duplicate rejected', !validateRecipe({ ...cleanse, effect: { kind: 'cleanse', cleanses: ['poison', 'poison'] } }).ok);

// 던지는 getter 미실행
let getterCalls = 0;
const evil = {};
Object.defineProperty(evil, 'id', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
t('getter recipe rejected', !validateRecipe(evil).ok && getterCalls === 0);
const evilCraft = { recipeId: 'potion_minor_heal', inventory: {}, silver: 999, level: 10, claimedReceiptIds: [] };
Object.defineProperty(evilCraft, 'receiptId', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
t('getter craft rejected', !planCraft(evilCraft).ok && getterCalls === 0);

// 조회
t('getRecipe', getRecipe('potion_minor_heal')?.nameKo === '하급 회복 물약');
t('getRecipe unknown', getRecipe('nope') === null && getRecipe('constructor') === null && getRecipe(42) === null);
t('list filter', listRecipes({ category: 'food' }).every(r => r.category === 'food'));
t('list bad filter', listRecipes({ category: 'drink' }) === null && listRecipes({ maxLevel: 0 }) === null);

// 제작
const inv = { red_herb: 10, spring_water: 5 };
const crafted = planCraft({ recipeId: 'potion_minor_heal', inventory: inv, silver: 100, level: 5, receiptId: 'r1', claimedReceiptIds: [] });
t('craft ok', crafted.ok && crafted.output.qty === 3 && crafted.nextSilver === 70);
t('craft consumes', crafted.nextInventory.red_herb === 8 && crafted.nextInventory.spring_water === 4
  && crafted.nextInventory.potion_minor_heal === 3);
t('craft atomic', crafted.claimReceiptId === 'r1' && crafted.atomicSaveWith.includes('claimedReceiptIds'));
t('craft input untouched', inv.red_herb === 10 && !('potion_minor_heal' in inv));
t('craft already claimed', !planCraft({ recipeId: 'potion_minor_heal', inventory: inv, silver: 100, level: 5, receiptId: 'r1', claimedReceiptIds: ['r1'] }).ok);
t('craft level gate', planCraft({ recipeId: 'elixir_dragons_blood', inventory: {}, silver: 99999, level: 39, receiptId: 'r2', claimedReceiptIds: [] }).errors.includes('level-too-low'));
t('craft missing reported', (() => {
  const r = planCraft({ recipeId: 'potion_minor_heal', inventory: { red_herb: 1 }, silver: 100, level: 5, receiptId: 'r3', claimedReceiptIds: [] });
  return !r.ok && r.consumeNothing && r.missing.length === 2;
})());
t('craft silver gate', !planCraft({ recipeId: 'potion_minor_heal', inventory: inv, silver: 29, level: 5, receiptId: 'r4', claimedReceiptIds: [] }).ok);
t('craft unregistered', !planCraft({ recipeId: 'constructor', inventory: inv, silver: 100, level: 5, receiptId: 'r5', claimedReceiptIds: [] }).ok);
t('craft bad inventory key', !planCraft({ recipeId: 'potion_minor_heal', inventory: { gold: 5 }, silver: 100, level: 5, receiptId: 'r6', claimedReceiptIds: [] }).ok);

// 사용
const useInv = { potion_heal: 2, elixir_strength: 1, elixir_focus: 1, food_bread: 1 };
const healed = planConsume({ itemId: 'potion_heal', inventory: useInv, hpPct: 80, nowSec: 1000, receiptId: 'u1', claimedReceiptIds: [] });
t('heal clamp', healed.ok && healed.applied.healedPct === 20 && healed.applied.nextHpPct === 100);
t('heal consumes one', healed.nextInventory.potion_heal === 1 && useInv.potion_heal === 2);
t('hp full rejected no consume', (() => {
  const r = planConsume({ itemId: 'potion_heal', inventory: useInv, hpPct: 100, nowSec: 1000, receiptId: 'u2', claimedReceiptIds: [] });
  return !r.ok && r.consumeNothing;
})());
t('cooldown blocks', (() => {
  const r = planConsume({ itemId: 'potion_heal', inventory: useInv, hpPct: 50, nowSec: 1010, cooldowns: { potion: 1000 }, receiptId: 'u3', claimedReceiptIds: [] });
  return !r.ok && r.errors.includes('cooldown') && r.retryAfterSec === 20;
})());
t('cooldown expired ok', planConsume({ itemId: 'potion_heal', inventory: useInv, hpPct: 50, nowSec: 1030, cooldowns: { potion: 1000 }, receiptId: 'u4', claimedReceiptIds: [] }).ok);
t('buff stack group replaced', (() => {
  const r = planConsume({
    itemId: 'elixir_focus', inventory: useInv, hpPct: 50, nowSec: 2000, receiptId: 'u5', claimedReceiptIds: [],
    activeEffects: [{ itemId: 'elixir_strength', stackGroup: 'combat', expiresAtSec: 2600 }],
  });
  return r.ok && r.replacedStackGroupEffects.includes('elixir_strength') && r.applied.expiresAtSec === 2600;
})());
t('expired buff not replaced', (() => {
  const r = planConsume({
    itemId: 'elixir_focus', inventory: useInv, hpPct: 50, nowSec: 3000, receiptId: 'u6', claimedReceiptIds: [],
    activeEffects: [{ itemId: 'elixir_strength', stackGroup: 'combat', expiresAtSec: 2600 }],
  });
  return r.ok && r.replacedStackGroupEffects.length === 0;
})());
t('forged active effect rejected', !planConsume({
  itemId: 'elixir_focus', inventory: useInv, hpPct: 50, nowSec: 2000, receiptId: 'u7', claimedReceiptIds: [],
  activeEffects: [{ itemId: 'elixir_strength', stackGroup: 'defense', expiresAtSec: 2600 }],
}).ok);
t('consume already claimed', !planConsume({ itemId: 'potion_heal', inventory: useInv, hpPct: 50, nowSec: 1000, receiptId: 'u1', claimedReceiptIds: ['u1'] }).ok);
t('consume missing item', !planConsume({ itemId: 'potion_greater_heal', inventory: useInv, hpPct: 50, nowSec: 1000, receiptId: 'u8', claimedReceiptIds: [] }).ok);
t('hot applied', (() => {
  const r = planConsume({ itemId: 'food_bread', inventory: useInv, hpPct: 50, nowSec: 500, receiptId: 'u9', claimedReceiptIds: [] });
  return r.ok && r.applied.kind === 'heal_over_time' && r.applied.expiresAtSec === 560;
})());

console.log(`YY4 QA ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
