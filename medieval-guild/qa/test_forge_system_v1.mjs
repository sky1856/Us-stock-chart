// QA for forge_system_v1 — run: node medieval-guild/qa/test_forge_system_v1.mjs
import { readFileSync } from 'node:fs';
import {
  BLOCK_META,
  QUALITIES,
  FORGE_STAGES,
  RECIPES,
  createForgeState,
  getRecipe,
  isRecipeUnlocked,
  listRecipes,
  unlockRecipeByEvent,
  evaluateForgeTiming,
  getReceipt,
  craftItem,
  BLUEPRINT_TO_RECIPE_ID,
  FORGE_STATE_VERSION,
  validateForgeState,
  recipeIdForBlueprint,
} from '../src/rpg/forge_system_v1.mjs';

let checks = 0;
let failures = 0;
function check(label, condition) {
  checks += 1;
  if (!condition) {
    failures += 1;
    console.error(`FAIL: ${label}`);
  }
}
function deepEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

const perfect = [
  { stage: 'heat', value: 0.75 },
  { stage: 'hammer', value: 0.5 },
  { stage: 'quench', value: 0.65 },
];
const richInventory = {
  iron: 50, coal: 50, leather: 50, venom_sac: 10, silver: 20,
  holy_water: 10, cloth: 20, mist_essence: 10, oak_wood: 20,
  fire_rune: 5, ruby: 5, steel: 50, bell_bronze: 10,
};

// --- BLOCK_META / catalog shape ---
check('BLOCK_META frozen', Object.isFrozen(BLOCK_META));
check('BLOCK_META regions frozen', Object.isFrozen(BLOCK_META.regions) && Object.isFrozen(BLOCK_META.regions[0]));
let metaMutationThrew = false;
try { BLOCK_META.version = '9.9.9'; } catch { metaMutationThrew = true; }
check('BLOCK_META mutation blocked', metaMutationThrew && BLOCK_META.version === '1.1.0');
check('RECIPES frozen deep', Object.isFrozen(RECIPES) && Object.isFrozen(RECIPES[0]) && Object.isFrozen(RECIPES[0].materials));
check('QUALITIES order', deepEqual([...QUALITIES], ['일반', '정교', '명품', '전설']));
check('FORGE_STAGES order', deepEqual(FORGE_STAGES.map((s) => s.id), ['heat', 'hammer', 'quench']));
check('recipes >= 9', RECIPES.length >= 9);
for (const regionId of ['ash_inn', 'mist_monastery', 'bell_tower_castle']) {
  check(`region ${regionId} has 3 recipes`, RECIPES.filter((r) => r.regionId === regionId).length === 3);
}
check('ch1 hidden 암살 강화단검', RECIPES.some((r) => r.name === '암살 강화단검' && r.chapter === 1 && r.hidden));
check('ch2 hidden 화력 룬지팡이', RECIPES.some((r) => r.name === '화력 룬지팡이' && r.chapter === 2 && r.hidden));
check('ch3 hidden 집결 방패', RECIPES.some((r) => r.name === '집결 방패' && r.chapter === 3 && r.hidden));
check('hidden recipes have recipeUnlockedByEvent', RECIPES.filter((r) => r.hidden).every((r) => typeof r.recipeUnlockedByEvent === 'string'));
check('public recipes have no recipeUnlockedByEvent', RECIPES.filter((r) => !r.hidden).every((r) => r.recipeUnlockedByEvent === null));

// --- listing / lookup ---
check('listRecipes hides locked hidden', listRecipes().length === 6);
check('listRecipes includeLocked shows 9', listRecipes({ includeLocked: true }).length === 9);
check('listRecipes region filter', listRecipes({ regionId: 'ash_inn' }).length === 2);
check(
  'listRecipes unlocked event reveals hidden',
  listRecipes({ unlockedEvents: ['event:market_shadow_dealer'] })
    .some((r) => r.id === 'ash_inn_assassin_dagger' && r.unlocked === true),
);
check('listRecipes invalid options -> []', deepEqual(listRecipes({ regionId: 3 }), []) && deepEqual(listRecipes(null), []));
const recipeCopy = getRecipe('ash_inn_iron_dagger');
recipeCopy.materials.iron = 999;
check('getRecipe copy isolation', getRecipe('ash_inn_iron_dagger').materials.iron === 2);
check('getRecipe unknown/proto -> null', getRecipe('nope') === null && getRecipe('__proto__') === null && getRecipe(42) === null);
check('isRecipeUnlocked public true', isRecipeUnlocked('ash_inn_iron_dagger', []) === true);
check('isRecipeUnlocked hidden false w/o event', isRecipeUnlocked('bell_tower_rally_shield', []) === false);
check('isRecipeUnlocked hidden true w/ event', isRecipeUnlocked('bell_tower_rally_shield', ['event:rusted_royal_crest']) === true);
check('isRecipeUnlocked invalid events false', isRecipeUnlocked('bell_tower_rally_shield', 'x') === false);

// --- createForgeState validation ---
const baseState = createForgeState({ inventory: { ...richInventory } });
check('createForgeState ok', baseState !== null && baseState.version === FORGE_STATE_VERSION && FORGE_STATE_VERSION === 2);
check('createForgeState negative rejected', createForgeState({ inventory: { iron: -1 } }) === null);
check('createForgeState fraction rejected', createForgeState({ inventory: { iron: 1.5 } }) === null);
check('createForgeState NaN rejected', createForgeState({ inventory: { iron: NaN } }) === null);
check('createForgeState Infinity rejected', createForgeState({ inventory: { iron: Infinity } }) === null);
check('createForgeState __proto__ key rejected', createForgeState(JSON.parse('{"inventory":{"__proto__":5}}')) === null);
check('createForgeState constructor key rejected', createForgeState({ inventory: { constructor: 5 } }) === null);
let getterCalled = false;
const getterInput = {};
Object.defineProperty(getterInput, 'inventory', {
  enumerable: true,
  get() { getterCalled = true; return { iron: 1 }; },
});
check('createForgeState getter rejected, not invoked', createForgeState(getterInput) === null && getterCalled === false);
const sourceInventory = { iron: 5 };
const isolatedState = createForgeState({ inventory: sourceInventory });
sourceInventory.iron = 0;
check('createForgeState input isolation', isolatedState.inventory.iron === 5);

// --- timing evaluation ---
check('perfect timing -> 전설 score 1', (() => { const r = evaluateForgeTiming(perfect); return r.ok && r.quality === '전설' && r.score === 1; })());
check('near timing -> 명품', evaluateForgeTiming([
  { stage: 'heat', value: 0.7 }, { stage: 'hammer', value: 0.55 }, { stage: 'quench', value: 0.6 },
]).quality === '명품');
check('mid timing -> 정교', evaluateForgeTiming([
  { stage: 'heat', value: 0.6 }, { stage: 'hammer', value: 0.35 }, { stage: 'quench', value: 0.5 },
]).quality === '정교');
check('poor timing -> 일반', evaluateForgeTiming([
  { stage: 'heat', value: 0 }, { stage: 'hammer', value: 0 }, { stage: 'quench', value: 0 },
]).quality === '일반');
check('wrong stage order fails', evaluateForgeTiming([
  { stage: 'hammer', value: 0.5 }, { stage: 'heat', value: 0.75 }, { stage: 'quench', value: 0.65 },
]).ok === false);
check('missing stage fails', evaluateForgeTiming(perfect.slice(0, 2)).ok === false);
check('timing out of range fails', evaluateForgeTiming([
  { stage: 'heat', value: 1.2 }, { stage: 'hammer', value: 0.5 }, { stage: 'quench', value: 0.65 },
]).ok === false);
check('timing NaN fails', evaluateForgeTiming([
  { stage: 'heat', value: NaN }, { stage: 'hammer', value: 0.5 }, { stage: 'quench', value: 0.65 },
]).ok === false);

// --- craft success / purity ---
const beforeJson = JSON.stringify(baseState);
const crafted = craftItem(baseState, {
  craftId: 'craft-001', recipeId: 'ash_inn_iron_dagger', seed: 7, stages: perfect,
});
check('craft ok', crafted.ok === true && crafted.duplicate === false);
check('craft quality 전설', crafted.receipt.quality === '전설');
check('craft deducts materials', crafted.state.inventory.iron === richInventory.iron - 2
  && crafted.state.inventory.coal === richInventory.coal - 1
  && crafted.state.inventory.leather === richInventory.leather - 1);
check('craft original state untouched', JSON.stringify(baseState) === beforeJson);
check('craft item recorded', crafted.state.craftedItems.length === 1 && crafted.item.name === '잿빛 철단검');
check('receipt materialsConsumed', deepEqual(crafted.receipt.materialsConsumed, { iron: 2, coal: 1, leather: 1 }));

// determinism: identical inputs -> identical receipt
const craftedAgain = craftItem(createForgeState({ inventory: { ...richInventory } }), {
  craftId: 'craft-001', recipeId: 'ash_inn_iron_dagger', seed: 7, stages: perfect,
});
check('deterministic receipt', deepEqual(crafted.receipt, craftedAgain.receipt));

// frozen input state still works, untouched
const frozenState = createForgeState({ inventory: { ...richInventory } });
Object.freeze(frozenState); Object.freeze(frozenState.inventory);
const fromFrozen = craftItem(frozenState, {
  craftId: 'craft-frozen', recipeId: 'ash_inn_iron_dagger', seed: 1, stages: perfect,
});
check('craft from frozen state ok', fromFrozen.ok === true && frozenState.inventory.iron === richInventory.iron);

// --- idempotent duplicate ---
const duplicate = craftItem(crafted.state, {
  craftId: 'craft-001', recipeId: 'ash_inn_iron_dagger', seed: 999,
  stages: [{ stage: 'heat', value: 0 }, { stage: 'hammer', value: 0 }, { stage: 'quench', value: 0 }],
});
check('duplicate craftId ok+flag', duplicate.ok === true && duplicate.duplicate === true);
check('duplicate returns original receipt', deepEqual(duplicate.receipt, crafted.receipt));
check('duplicate deducts nothing', duplicate.state.inventory.iron === crafted.state.inventory.iron
  && duplicate.state.craftedItems.length === 1);
const conflict = craftItem(crafted.state, {
  craftId: 'craft-001', recipeId: 'ash_inn_guard_armor', seed: 7, stages: perfect,
});
check('craftId conflict fails closed', conflict.ok === false && conflict.code === 'CRAFT_ID_CONFLICT'
  && deepEqual(conflict.state.inventory, crafted.state.inventory));
// duplicate survives JSON round-trip (persistence)
const revived = JSON.parse(JSON.stringify(crafted.state));
const duplicateAfterReload = craftItem(revived, {
  craftId: 'craft-001', recipeId: 'ash_inn_iron_dagger', seed: 7, stages: perfect,
});
check('duplicate after JSON reload', duplicateAfterReload.ok && duplicateAfterReload.duplicate === true
  && duplicateAfterReload.state.inventory.iron === crafted.state.inventory.iron);

// receipt copy isolation
const receiptCopy = getReceipt(crafted.state, 'craft-001');
receiptCopy.stats.attack = 9999;
check('getReceipt copy isolation', getReceipt(crafted.state, 'craft-001').stats.attack !== 9999);
check('getReceipt unknown -> null', getReceipt(crafted.state, 'nope') === null);

// --- fail-closed paths ---
const poorState = createForgeState({ inventory: { iron: 1 } });
const poorBefore = JSON.stringify(poorState);
const insufficient = craftItem(poorState, {
  craftId: 'craft-poor', recipeId: 'ash_inn_iron_dagger', seed: 0, stages: perfect,
});
check('insufficient materials fails', insufficient.ok === false && insufficient.code === 'INSUFFICIENT_MATERIALS');
check('insufficient leaves state unchanged', JSON.stringify(poorState) === poorBefore
  && deepEqual(insufficient.state.inventory, { iron: 1 }));

const locked = craftItem(baseState, {
  craftId: 'craft-locked', recipeId: 'ash_inn_assassin_dagger', seed: 0, stages: perfect,
});
check('locked hidden recipe fails', locked.ok === false && locked.code === 'RECIPE_LOCKED'
  && deepEqual(locked.state.inventory, richInventory));

check('unknown recipe fails', craftItem(baseState, {
  craftId: 'c-x', recipeId: 'nope', seed: 0, stages: perfect,
}).code === 'UNKNOWN_RECIPE');
check('dangerous craftId fails', craftItem(baseState, {
  craftId: '__proto__', recipeId: 'ash_inn_iron_dagger', seed: 0, stages: perfect,
}).ok === false);
check('extra request field fails', craftItem(baseState, {
  craftId: 'c-y', recipeId: 'ash_inn_iron_dagger', seed: 0, stages: perfect, bonus: 1,
}).ok === false);
check('bad seed fails', craftItem(baseState, {
  craftId: 'c-z', recipeId: 'ash_inn_iron_dagger', seed: -1, stages: perfect,
}).ok === false && craftItem(baseState, {
  craftId: 'c-z2', recipeId: 'ash_inn_iron_dagger', seed: 1.5, stages: perfect,
}).ok === false);
check('invalid state fails with null state', (() => {
  const r = craftItem({ inventory: { iron: -3 } }, {
    craftId: 'c-s', recipeId: 'ash_inn_iron_dagger', seed: 0, stages: perfect,
  });
  return r.ok === false && r.state === null;
})());
let requestGetterCalled = false;
const getterRequest = { craftId: 'c-g', recipeId: 'ash_inn_iron_dagger', seed: 0 };
Object.defineProperty(getterRequest, 'stages', {
  enumerable: true,
  get() { requestGetterCalled = true; return perfect; },
});
check('getter request rejected, not invoked',
  craftItem(baseState, getterRequest).ok === false && requestGetterCalled === false);
check('no throw on garbage inputs', (() => {
  try {
    craftItem(null, null); craftItem(undefined, 'x'); evaluateForgeTiming('x');
    unlockRecipeByEvent(null, null); listRecipes(42); getReceipt(null, null);
    return true;
  } catch { return false; }
})());

// --- hidden blueprint unlock flow ---
const unlock1 = unlockRecipeByEvent(baseState, 'event:market_shadow_dealer');
check('unlock ok', unlock1.ok === true && unlock1.duplicate === false);
check('unlock original untouched', baseState.unlockedEvents.length === 0);
const unlock2 = unlockRecipeByEvent(unlock1.state, 'event:market_shadow_dealer');
check('unlock duplicate idempotent', unlock2.ok === true && unlock2.duplicate === true
  && unlock2.state.unlockedEvents.length === 1);
check('unlock unknown event fails', unlockRecipeByEvent(baseState, 'made_up_event').ok === false);
const assassin = craftItem(unlock1.state, {
  craftId: 'craft-assassin', recipeId: 'ash_inn_assassin_dagger', seed: 3, stages: perfect,
});
check('craft hidden after unlock', assassin.ok === true && assassin.item.name === '암살 강화단검');

// all three hidden recipes craftable after their events
let allUnlocked = createForgeState({ inventory: { ...richInventory } });
for (const eventId of [
  'event:market_shadow_dealer',
  'event:smithy_quench_secret',
  'event:rusted_royal_crest',
]) {
  allUnlocked = unlockRecipeByEvent(allUnlocked, eventId).state;
}
const staff = craftItem(allUnlocked, {
  craftId: 'craft-staff', recipeId: 'mist_monastery_fire_rune_staff', seed: 5, stages: perfect,
});
check('craft 화력 룬지팡이 after unlock', staff.ok === true && staff.item.chapter === 2);
const shield = craftItem(staff.state, {
  craftId: 'craft-shield', recipeId: 'bell_tower_rally_shield', seed: 5, stages: perfect,
});
check('craft 집결 방패 after unlock', shield.ok === true && shield.item.chapter === 3);

// exact-materials craft drains to zero
const exactState = createForgeState({ inventory: { iron: 2, coal: 1, leather: 1 } });
const exact = craftItem(exactState, {
  craftId: 'craft-exact', recipeId: 'ash_inn_iron_dagger', seed: 0, stages: perfect,
});
check('exact materials drain to zero', exact.ok === true
  && exact.state.inventory.iron === 0 && exact.state.inventory.coal === 0);


// --- DOT HOLD: itemId collision / ledger 1:1 / forged save ---
// (1) real FNV32 collision pair from DOT review: distinct craftIds, same old hash
const collisionA = craftItem(createForgeState({ inventory: { ...richInventory } }), {
  craftId: 'craft_1ml8kmo', recipeId: 'ash_inn_iron_dagger', seed: 0, stages: perfect,
});
const collisionB = craftItem(collisionA.state, {
  craftId: 'craft_1g96e32', recipeId: 'ash_inn_iron_dagger', seed: 0, stages: perfect,
});
check('DOT collision pair both craft', collisionA.ok && collisionB.ok);
check('DOT collision pair distinct itemIds',
  collisionA.item.id !== collisionB.item.id
  && collisionA.item.id === 'item_craft_1ml8kmo'
  && collisionB.item.id === 'item_craft_1g96e32'
  && new Set(collisionB.state.craftedItems.map((i) => i.id)).size === 2);
// (2) receipt lost after a completed craft: replay must fail closed, no re-deduct
const receiptLost = JSON.parse(JSON.stringify(crafted.state));
delete receiptLost.receipts['craft-001'];
const receiptLostReplay = craftItem(receiptLost, {
  craftId: 'craft-001', recipeId: 'ash_inn_iron_dagger', seed: 7, stages: perfect,
});
check('DOT receipt-lost replay fail-closed',
  receiptLostReplay.ok === false && receiptLostReplay.code === 'INVALID_STATE'
  && receiptLostReplay.state === null && validateForgeState(receiptLost) === false);
const itemLost = JSON.parse(JSON.stringify(crafted.state));
itemLost.craftedItems = [];
check('DOT item-lost state fail-closed', validateForgeState(itemLost) === false
  && craftItem(itemLost, {
    craftId: 'craft-001', recipeId: 'ash_inn_iron_dagger', seed: 7, stages: perfect,
  }).ok === false);
const extraItem = JSON.parse(JSON.stringify(crafted.state));
extraItem.craftedItems.push({ ...extraItem.craftedItems[0] });
check('DOT duplicate item/craftId in items fail-closed', validateForgeState(extraItem) === false);
// (3) forged saved item/receipt fields: duplicate replay must not return them
for (const [label, mutate] of [
  ['item stats', (st) => { st.craftedItems[0].stats.attack = 999999; }],
  ['receipt stats', (st) => { st.receipts['craft-001'].stats.attack = 999999; st.craftedItems[0].stats.attack = 999999; }],
  ['name', (st) => { st.receipts['craft-001'].name = '위조'; st.craftedItems[0].name = '위조'; }],
  ['region', (st) => { st.receipts['craft-001'].regionId = 'bell_tower_castle'; st.craftedItems[0].regionId = 'bell_tower_castle'; }],
  ['chapter', (st) => { st.receipts['craft-001'].chapter = 3; st.craftedItems[0].chapter = 3; }],
  ['materialsConsumed', (st) => { st.receipts['craft-001'].materialsConsumed = { iron: 0 }; }],
  ['quality', (st) => { st.receipts['craft-001'].quality = '일반'; st.craftedItems[0].quality = '일반'; }],
  ['score', (st) => { st.receipts['craft-001'].score = 0.1; }],
  ['stageScores', (st) => { st.receipts['craft-001'].stageScores.heat = 0; }],
  ['itemId hash form', (st) => { st.receipts['craft-001'].itemId = 'item_6262e13f'; st.craftedItems[0].id = 'item_6262e13f'; }],
  ['seed', (st) => { st.receipts['craft-001'].seed = 12345; }],
]) {
  const forged = JSON.parse(JSON.stringify(crafted.state));
  mutate(forged);
  const replay = craftItem(forged, {
    craftId: 'craft-001', recipeId: 'ash_inn_iron_dagger', seed: 7, stages: perfect,
  });
  check(`DOT forged ${label} fail-closed`, replay.ok === false && replay.code === 'INVALID_STATE');
}
// old state version 1 rejected explicitly (host migration, no silent guess)
const oldVersion = JSON.parse(JSON.stringify(crafted.state));
oldVersion.version = 1;
check('DOT state v1 rejected', validateForgeState(oldVersion) === false);
check('validateForgeState accepts own state', validateForgeState(crafted.state) === true
  && validateForgeState(JSON.parse(JSON.stringify(crafted.state))) === true);
// blueprint <-> recipeId cross-module contract table (pinned identically in #708)
check('blueprint map exact', deepEqual({ ...BLUEPRINT_TO_RECIPE_ID }, {
  shadow_weave_cloak: 'ash_inn_assassin_dagger',
  quenched_edge: 'mist_monastery_fire_rune_staff',
  royal_crest_blade: 'bell_tower_rally_shield',
}));
check('recipe blueprintId matches map', RECIPES.filter((r) => r.hidden)
  .every((r) => BLUEPRINT_TO_RECIPE_ID[r.blueprintId] === r.id
    && recipeIdForBlueprint(r.blueprintId) === r.id));
check('recipeIdForBlueprint unknown/proto null',
  recipeIdForBlueprint('nope') === null && recipeIdForBlueprint('__proto__') === null);

// source hygiene: no ambient randomness / clock in the module
const source = readFileSync(new URL('../src/rpg/forge_system_v1.mjs', import.meta.url), 'utf8');
check('source has no Math.random', !source.includes('Math.random'));
check('source has no Date usage', !source.includes('Date.now') && !source.includes('new Date'));

console.log(`forge_system_v1 QA: ${checks - failures}/${checks} checks passed`);
if (failures > 0) process.exit(1);
