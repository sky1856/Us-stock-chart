// DDD9 QA — 1막 대장간 제작·강화·분해
import {
  RECIPES, MATERIALS, ENHANCE_RATES, MAX_ENHANCE,
  validateRecipe, validateCatalog, getRecipe, listRecipes,
  planCraft, quoteEnhance, planEnhance, planDismantle, materialName,
} from '../src/rpg/act1_craft_smithing_v48.js';

let pass = 0, failCount = 0;
const t = (name, cond) => { if (cond) pass++; else { failCount++; console.log('FAIL', name); } };
const wallet = (over = {}) => ({
  silver: 100000,
  materials: { iron_ore: 100, oak_wood: 100, leather: 100, steel_ingot: 100, blood_crystal: 100, abyss_shard: 100, protection_scroll: 5 },
  claimedReceiptIds: [],
  ...over,
});
const eq = (over = {}) => ({ uid: 'eq_001', grade: 'rare', slot: 'weapon', itemLevel: 10, enhanceLevel: 0, ...over });

// 카탈로그
t('catalog ok', validateCatalog().ok && validateCatalog().count === 12);
t('materials 7', MATERIALS.length === 7 && materialName('iron_ore') === '철광석' && materialName('constructor') === null);
t('rates monotonic', ENHANCE_RATES.length === MAX_ENHANCE && ENHANCE_RATES.every((r, i) => i === 0 || r < ENHANCE_RATES[i - 1]));
t('get/list', getRecipe('iron_sword').slot === 'weapon' && getRecipe('nope') === null
  && listRecipes({ classId: 'mage' }).some((r) => r.id === 'oak_staff')
  && listRecipes({ slot: 'constructor' }).length === 0);
t('legendary not craftable', !validateRecipe({ ...RECIPES[0], id: 'legend_blade', grade: 'legendary', minLevel: 20, smithLevel: 9 }).ok);
t('abyss material grade gate', !validateRecipe({ ...RECIPES[0], materials: { abyss_shard: 1 } }).ok);
t('protection not material', !validateRecipe({ ...RECIPES[0], materials: { protection_scroll: 1 } }).ok);
t('duplicate catalog', !validateCatalog([RECIPES[0], RECIPES[0]]).ok);
t('sparse catalog', !validateCatalog([RECIPES[0], , RECIPES[1]]).ok);
t('huge silver recipe', !validateRecipe({ ...RECIPES[0], silver: Number.MAX_VALUE }).ok);
t('numeric name', !validateRecipe({ ...RECIPES[0], nameKo: 123 }).ok);

// 제작
const craft = planCraft({ recipeId: 'iron_sword', runId: 'run_1', playerLevel: 1, smithLevel: 1, wallet: wallet() });
t('craft ok', craft.ok && craft.equipmentUid === 'eq:run_1:iron_sword' && craft.nextSilver === 100000 - 60
  && craft.nextMaterials.iron_ore === 96 && craft.receiptKey === 'craft:run_1:iron_sword');
t('craft duplicate', (() => {
  const d = planCraft({ recipeId: 'iron_sword', runId: 'run_1', playerLevel: 1, smithLevel: 1, wallet: wallet({ claimedReceiptIds: ['craft:run_1:iron_sword', 'boss_defeat:blood_lord'] }) });
  return !d.ok && d.duplicate && d.silverCost === 0;
})());
t('craft level gates', !planCraft({ recipeId: 'blood_blade', runId: 'run_1', playerLevel: 5, smithLevel: 9, wallet: wallet() }).ok
  && !planCraft({ recipeId: 'blood_blade', runId: 'run_1', playerLevel: 20, smithLevel: 1, wallet: wallet() }).ok);
t('craft insufficient', planCraft({ recipeId: 'iron_sword', runId: 'run_1', playerLevel: 1, smithLevel: 1, wallet: wallet({ silver: 10 }) }).reason === 'silver-insufficient'
  && planCraft({ recipeId: 'iron_sword', runId: 'run_1', playerLevel: 1, smithLevel: 1, wallet: wallet({ materials: { iron_ore: 1 } }) }).reason === 'material-insufficient');
t('craft unknown/external receipt', !planCraft({ recipeId: 'nope', runId: 'run_1', playerLevel: 1, smithLevel: 1, wallet: wallet() }).ok
  && !planCraft({ recipeId: 'iron_sword', runId: 'run_1', playerLevel: 1, smithLevel: 1, wallet: wallet(), receiptId: 'craft:fake' }).ok);

// 강화 견적
t('quote scale', quoteEnhance('common', 0).silverCost === 20 && quoteEnhance('legendary', 0).silverCost === 320
  && quoteEnhance('rare', 9).ratePct === 30 && quoteEnhance('rare', 10).maxed
  && quoteEnhance('constructor', 0) === null && quoteEnhance('rare', 1e250) === null);

// 강화 성공/실패/체크포인트/보호서
const enh = (over = {}) => planEnhance({ equipment: eq(), attemptSeq: 1, wallet: wallet(), rng: () => 0, ...over });
t('enhance success', (() => { const r = enh(); return r.ok && r.success && r.enhanceLevel === 1 && r.receiptKey === 'enhance:eq_001:1'; })());
t('enhance fail keep low', (() => {
  const r = enh({ equipment: eq({ enhanceLevel: 3 }), rng: { next: () => 0.99 } });
  return r.ok && !r.success && r.enhanceLevel === 3 && !r.protectionUsed;
})());
t('enhance checkpoint floor', (() => {
  const r = enh({ equipment: eq({ enhanceLevel: 5 }), rng: () => 0.99 });
  return r.ok && !r.success && r.enhanceLevel === 5;
})());
t('enhance downgrade', (() => {
  const r = enh({ equipment: eq({ enhanceLevel: 7 }), rng: () => 0.99 });
  return r.ok && !r.success && r.enhanceLevel === 6;
})());
t('protection consumed only on downgrade', (() => {
  const r = enh({ equipment: eq({ enhanceLevel: 7 }), useProtection: true, rng: () => 0.99 });
  const s = enh({ equipment: eq({ enhanceLevel: 7 }), useProtection: true, rng: () => 0 });
  return r.ok && r.protectionUsed && r.enhanceLevel === 7 && r.nextMaterials.protection_scroll === 4
    && s.ok && !s.protectionUsed && s.nextMaterials.protection_scroll === 5;
})());
t('protection insufficient', (() => {
  const w = wallet(); w.materials = { ...w.materials, protection_scroll: 0 };
  return !enh({ equipment: eq({ enhanceLevel: 7 }), useProtection: true, wallet: w, rng: () => 0.99 }).ok;
})());
t('enhance duplicate', (() => {
  const r = enh({ wallet: wallet({ claimedReceiptIds: ['enhance:eq_001:1'] }) });
  return !r.ok && r.duplicate && r.silverCost === 0;
})());
t('enhance maxed/quest', !enh({ equipment: eq({ enhanceLevel: 10 }) }).ok && !enh({ equipment: eq({ questItem: true }) }).ok);
t('rng invalid no substitute', [() => 1, () => NaN, () => Infinity, () => { throw new Error('x'); }, null, 42]
  .every((rng) => { const r = enh({ rng }); return !r.ok && r.silverCost === 0; }));
t('enhance insufficient materials', (() => {
  const w = wallet({ materials: { iron_ore: 0 } });
  return enh({ wallet: w }).reason === 'material-insufficient';
})());

// 분해
const dis = (over = {}) => planDismantle({ equipment: eq(), wallet: wallet(), ...over });
t('dismantle rare', (() => {
  const r = dis();
  return r.ok && r.receiptKey === 'dismantle:eq_001' && r.materialGains.steel_ingot === 2
    && r.nextMaterials.steel_ingot === 102 && r.removedEquipmentUid === 'eq_001';
})());
t('dismantle enhance bonus', (() => {
  const r = dis({ equipment: eq({ grade: 'epic', enhanceLevel: 9 }) });
  return r.ok && r.materialGains.steel_ingot === 5 && r.materialGains.blood_crystal === 2;
})());
t('dismantle duplicate fixed key', (() => {
  const r = dis({ wallet: wallet({ claimedReceiptIds: ['dismantle:eq_001', 'dismantle:other_eq'] }) });
  return !r.ok && r.duplicate && Object.keys(r.materialGains).length === 0;
})());
t('dismantle equipped/quest', !dis({ equipment: eq({ equipped: true }) }).ok && !dis({ equipment: eq({ questItem: true }) }).ok);
t('dismantle save capacity', (() => {
  const w = wallet(); w.materials = { ...w.materials, steel_ingot: 9999 };
  const r = dis({ wallet: w });
  return !r.ok && r.reason === 'save-capacity';
})());
t('other ledger receipts ignored', dis({ wallet: wallet({ claimedReceiptIds: ['boss_defeat:blood_lord', 'craft:run_1:iron_sword'] }) }).ok);

// 오염 입력: getter 미실행, sparse, 프로토타입 키, 거대 수치
let getterCalls = 0;
const evil = { recipeId: 'iron_sword', runId: 'run_1', playerLevel: 1, smithLevel: 1 };
Object.defineProperty(evil, 'wallet', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
t('getter not executed craft', !planCraft(evil).ok && getterCalls === 0);
const evilEq = { uid: 'eq_001', grade: 'rare', slot: 'weapon', itemLevel: 10 };
Object.defineProperty(evilEq, 'enhanceLevel', { enumerable: false, get() { getterCalls++; throw new Error('boom'); } });
t('getter not executed equipment', !planEnhance({ equipment: evilEq, attemptSeq: 1, wallet: wallet(), rng: () => 0 }).ok && getterCalls === 0);
t('sparse ledger', !dis({ wallet: wallet({ claimedReceiptIds: ['a', , 'b'] }) }).ok);
t('constructor material', !dis({ wallet: wallet({ materials: { constructor: 5 } }) }).ok);
t('huge silver wallet', !dis({ wallet: wallet({ silver: Number.MAX_VALUE }) }).ok);
t('huge enhance level', !enh({ equipment: eq({ enhanceLevel: 1e250 }) }).ok);
t('non-string ledger', !dis({ wallet: wallet({ claimedReceiptIds: [42] }) }).ok);
t('atomic spec', craft.atomicSave.receiptKey === craft.receiptKey && craft.atomicSave.saveTogether.includes('equipment'));

// 장부 용량 선검사: 가득 찬 장부에서 성공을 반환하면 다음 요청이 wallet-shape로 깨진다.
const fullLedger = Array.from({ length: 1000 }, (_, i) => `other:${i}`);
t('craft ledger full rejected', (() => {
  const r = planCraft({ recipeId: 'iron_sword', runId: 'run_1', playerLevel: 1, smithLevel: 1, wallet: wallet({ claimedReceiptIds: fullLedger }) });
  return !r.ok && r.reason === 'save-capacity' && r.silverCost === 0 && r.receiptKey === 'craft:run_1:iron_sword';
})());
t('enhance ledger full rejected rng untouched', (() => {
  let calls = 0;
  const r = enh({ wallet: wallet({ claimedReceiptIds: fullLedger }), rng: () => { calls++; return 0; } });
  return !r.ok && r.reason === 'save-capacity' && r.silverCost === 0 && calls === 0;
})());
t('dismantle ledger full rejected', (() => {
  const r = dis({ wallet: wallet({ claimedReceiptIds: fullLedger }) });
  return !r.ok && r.reason === 'save-capacity' && Object.keys(r.materialGains).length === 0;
})());
t('ledger 999 craft succeeds and next state valid', (() => {
  const before = fullLedger.slice(0, 999);
  const r = planCraft({ recipeId: 'iron_sword', runId: 'run_1', playerLevel: 1, smithLevel: 1, wallet: wallet({ claimedReceiptIds: before }) });
  if (!r.ok) return false;
  const after = [...before, r.receiptKey];
  const dup = planCraft({ recipeId: 'iron_sword', runId: 'run_1', playerLevel: 1, smithLevel: 1, wallet: wallet({ claimedReceiptIds: after }) });
  const next = planCraft({ recipeId: 'iron_sword', runId: 'run_2', playerLevel: 1, smithLevel: 1, wallet: wallet({ claimedReceiptIds: after }) });
  return after.length === 1000 && dup.duplicate && next.reason === 'save-capacity';
})());

console.log(`QA ${pass} pass, ${failCount} fail`);
if (failCount) process.exit(1);
