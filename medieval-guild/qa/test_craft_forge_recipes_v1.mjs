import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  VERSION, MATERIALS, LEVEL_BANDS, RECIPES, MAX_MATERIAL,
  bandForLevel, getRecipe, listRecipes, validateInventory,
  canCraft, craft, dismantleYield, dismantle,
} from '../modules/craft_forge_recipes_v1.js';

const rich = () => ({
  gold: 100000,
  materials: Object.fromEntries(MATERIALS.map((m) => [m.id, 500])),
});

test('Lv1→50 구간 6단, 레시피 36종(구간6×슬롯6), 구간 경계', () => {
  assert.equal(VERSION, 1);
  assert.deepEqual(LEVEL_BANDS.map((b) => [b.min, b.max]), [[1, 9], [10, 19], [20, 29], [30, 39], [40, 49], [50, 50]]);
  assert.equal(RECIPES.length, 36);
  assert.equal(new Set(RECIPES.map((r) => r.id)).size, 36);
  assert.equal(bandForLevel(1).id, 'band_1_9');
  assert.equal(bandForLevel(9).id, 'band_1_9');
  assert.equal(bandForLevel(10).id, 'band_10_19');
  assert.equal(bandForLevel(49).id, 'band_40_49');
  assert.equal(bandForLevel(50).id, 'band_50');
  assert.equal(bandForLevel(0), null);
  assert.equal(bandForLevel(51), null);
  // 모든 레벨 1~50이 정확히 한 구간에 속함
  for (let level = 1; level <= 50; level += 1) assert.ok(bandForLevel(level), `level ${level}`);
  for (const band of LEVEL_BANDS) {
    assert.equal(RECIPES.filter((r) => r.bandId === band.id).length, 6, band.id);
  }
  assert.equal(listRecipes({ level: 25 }).recipes.length, 6);
  assert.equal(listRecipes({ slot: 'weapon' }).recipes.length, 6);
  assert.equal(listRecipes().recipes.length, 36);
  assert.equal(listRecipes({ level: 99 }).reason, 'INVALID_LEVEL');
  assert.equal(listRecipes({ slot: 'lantern' }).reason, 'UNKNOWN_SLOT');
  assert.equal(getRecipe('forge_band_50_weapon').rarity, 'legendary');
  assert.equal(getRecipe('nope'), null);
  assert.ok(Object.isFrozen(RECIPES) && RECIPES.every((r) => Object.isFrozen(r) && Object.isFrozen(r.materials)));
});

test('구간 상승 시 재료 등급·스탯·비용 단조 증가', () => {
  const weapons = LEVEL_BANDS.map((b) => getRecipe(`forge_${b.id}_weapon`));
  assert.deepEqual(weapons.map((r) => Object.keys(r.materials)[0]),
    ['scrap_iron', 'iron_ingot', 'steel_ingot', 'mithril_ingot', 'adamant_ingot', 'dragonsteel_ingot']);
  for (let i = 1; i < weapons.length; i += 1) {
    assert.ok(weapons[i].resultStats.attack > weapons[i - 1].resultStats.attack);
    assert.ok(weapons[i].goldCost > weapons[i - 1].goldCost);
    assert.ok(weapons[i].requiredLevel > weapons[i - 1].requiredLevel);
  }
});

test('제작 성공: 재료/골드 차감, 결과 아이템, 입력 불변', () => {
  const inv = rich();
  const snapshot = JSON.stringify(inv);
  const recipe = getRecipe('forge_band_20_29_weapon');
  const r = craft({ recipeId: recipe.id, level: 20, inventory: inv, instanceId: 'crafted_1' });
  assert.equal(r.ok, true);
  assert.equal(JSON.stringify(inv), snapshot, '입력 불변');
  assert.equal(Object.isFrozen(inv), false);
  assert.equal(r.inventory.gold, inv.gold - recipe.goldCost);
  for (const [id, qty] of Object.entries(recipe.materials)) {
    assert.equal(r.inventory.materials[id], inv.materials[id] - qty, id);
  }
  assert.deepEqual(
    { id: r.item.id, slot: r.item.slot, rarity: r.item.rarity, level: r.item.level, isHeirloom: r.item.isHeirloom },
    { id: 'crafted_1', slot: 'weapon', rarity: 'fine', level: 20, isHeirloom: false },
  );
  assert.ok(r.item.stats.attack > 0);
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.item) && Object.isFrozen(r.inventory.materials));
});

test('제작 거부: 재료 부족/골드 부족/레벨 부족/미지 레시피, 부분 차감 없음', () => {
  const recipe = getRecipe('forge_band_30_39_armor');
  const poor = { gold: 100000, materials: { mithril_ingot: 1 } };
  const r = craft({ recipeId: recipe.id, level: 35, inventory: poor, instanceId: 'x_1' });
  assert.equal(r.reason, 'INSUFFICIENT_MATERIALS');
  assert.ok(r.details.missing.mithril_ingot > 0);
  assert.deepEqual(poor, { gold: 100000, materials: { mithril_ingot: 1 } });

  const noGold = rich();
  noGold.gold = recipe.goldCost - 1;
  assert.equal(canCraft(recipe.id, 35, noGold).reason, 'INSUFFICIENT_GOLD');
  assert.equal(canCraft(recipe.id, 29, rich()).reason, 'LEVEL_TOO_LOW');
  assert.equal(canCraft('forge_nope', 35, rich()).reason, 'UNKNOWN_RECIPE');
  assert.equal(canCraft(recipe.id, 0, rich()).reason, 'INVALID_LEVEL');
  assert.equal(craft({ recipeId: recipe.id, level: 35, inventory: rich(), instanceId: 'Bad Id' }).reason, 'INVALID_INSTANCE_ID');
  assert.equal(craft({ recipeId: recipe.id, level: 35, inventory: rich(), instanceId: 'ok_1', cheat: 1 }).reason, 'INVALID_REQUEST');
});

test('인벤토리 검증: 음수/소수/미지 재료/음수 골드 거부', () => {
  assert.equal(validateInventory(rich()).ok, true);
  assert.equal(validateInventory({ gold: 0, materials: {} }).ok, true);
  assert.equal(validateInventory({ gold: -1, materials: {} }).reason, 'INVALID_GOLD');
  assert.equal(validateInventory({ gold: 1.5, materials: {} }).reason, 'INVALID_GOLD');
  assert.equal(validateInventory({ gold: 0, materials: { iron_ingot: -3 } }).reason, 'INVALID_MATERIAL_QTY');
  assert.equal(validateInventory({ gold: 0, materials: { iron_ingot: 2.5 } }).reason, 'INVALID_MATERIAL_QTY');
  assert.equal(validateInventory({ gold: 0, materials: { unobtanium: 1 } }).reason, 'UNKNOWN_MATERIAL');
  assert.equal(validateInventory({ gold: 0, materials: { iron_ingot: MAX_MATERIAL + 1 } }).reason, 'INVALID_MATERIAL_QTY');
  assert.equal(validateInventory(null).reason, 'INVALID_INVENTORY');
  assert.equal(validateInventory({ gold: 0 }).reason, 'INVALID_INVENTORY');
});

test('분해: 유품 불가, 제작품은 재료 절반 환급, 희귀도 보너스', () => {
  const heirloom = { id: 'heir_1', slot: 'weapon', rarity: 'legendary', level: 50, isHeirloom: true };
  assert.equal(dismantleYield(heirloom).reason, 'HEIRLOOM_PROTECTED');
  assert.equal(dismantle(heirloom, rich()).reason, 'HEIRLOOM_PROTECTED');

  // 제작 → 분해 왕복: 환급은 투입 이하 (재료 복제 불가)
  const recipe = getRecipe('forge_band_20_29_armor');
  const made = craft({ recipeId: recipe.id, level: 25, inventory: rich(), instanceId: 'armor_1' });
  const back = dismantle(made.item, made.inventory);
  assert.equal(back.ok, true);
  for (const [id, qty] of Object.entries(back.materials)) {
    assert.ok(qty <= (recipe.materials[id] ?? 0) + 1, `${id} 환급 과다`);
    assert.equal(back.inventory.materials[id], made.inventory.materials[id] + qty);
  }

  // 제작 불가 슬롯(cloak)도 분해 가능, 전설은 정수/보석 보너스
  const cloak = { id: 'cloak_1', slot: 'cloak', rarity: 'legendary', level: 50, isHeirloom: false };
  const y = dismantleYield(cloak);
  assert.equal(y.ok, true);
  assert.ok(y.materials.dragonsteel_ingot >= 4);
  assert.ok(y.materials.essence >= 1 && y.materials.gem_shard >= 1);
  // 결정론
  assert.deepEqual(dismantleYield(cloak), y);
});

test('분해 거부: 물약/등불/미지 슬롯·희귀도/레벨 범위/오버플로', () => {
  const base = { id: 'it_1', slot: 'weapon', rarity: 'rare', level: 30 };
  assert.equal(dismantleYield({ ...base, slot: 'potion_hp', amount: 1 }).reason, 'NOT_DISMANTLABLE');
  assert.equal(dismantleYield({ ...base, slot: 'lantern' }).reason, 'LANTERN_NOT_EQUIPMENT');
  assert.equal(dismantleYield({ ...base, slot: 'hat' }).reason, 'UNKNOWN_SLOT');
  assert.equal(dismantleYield({ ...base, rarity: 'mythic' }).reason, 'INVALID_RARITY');
  assert.equal(dismantleYield({ ...base, level: 0 }).reason, 'INVALID_ITEM_LEVEL');
  assert.equal(dismantleYield({ ...base, level: 51 }).reason, 'INVALID_ITEM_LEVEL');
  assert.equal(dismantleYield({ ...base, level: -5 }).reason, 'INVALID_ITEM_LEVEL');

  const full = rich();
  for (const m of MATERIALS) full.materials[m.id] = MAX_MATERIAL;
  assert.equal(dismantle(base, full).reason, 'MATERIAL_OVERFLOW');
  assert.equal(dismantle(base, { gold: -1, materials: {} }).reason, 'INVALID_GOLD');
});

test('순수성: 난수/시계/브라우저 전역 없음', () => {
  const src = readFileSync(new URL('../modules/craft_forge_recipes_v1.js', import.meta.url), 'utf8');
  assert.ok(!/Math\.random|Date\.|new Date|document\.|window\.|localStorage|fetch\(/.test(src));
});
