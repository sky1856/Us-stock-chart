import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  VERSION, MATERIALS, LEVEL_BANDS, RECIPES, MAX_MATERIAL,
  bandForLevel, getRecipe, listRecipes, validateInventory,
  canCraft, craft, dismantleYield, dismantle,
} from '../modules/craft_forge_recipes_v1.js';

const OWNER = 'hero_1';
const rich = (extra = {}) => ({
  ownerId: OWNER, gold: 100000,
  materials: Object.fromEntries(MATERIALS.map((m) => [m.id, 500])),
  itemIds: [], consumedInstanceIds: [], ...extra,
});
const craftWeapon = (inv, instanceId = 'crafted_1', extra = {}) => craft({
  recipeId: 'forge_band_20_29_weapon', level: 20, inventory: inv, instanceId,
  ownerId: OWNER, job: 'mage', weaponType: 'staff', ...extra,
});

test('구간/레시피 기본', () => {
  assert.equal(VERSION, 1);
  assert.deepEqual(LEVEL_BANDS.map((b) => [b.min, b.max]), [[1, 9], [10, 19], [20, 29], [30, 39], [40, 49], [50, 50]]);
  assert.equal(RECIPES.length, 36);
  for (let level = 1; level <= 50; level += 1) assert.ok(bandForLevel(level));
  assert.equal(getRecipe('constructor'), null);
  assert.equal(listRecipes({ slot: 'lantern' }).reason, 'UNKNOWN_SLOT');
});

test('제작 성공: job/weaponType 정본 부여, 원장 기록, 입력 동결 금지', () => {
  const inv = rich();
  const snapshot = JSON.stringify(inv);
  const r = craftWeapon(inv);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(JSON.stringify(inv), snapshot);
  assert.equal(Object.isFrozen(inv), false);
  assert.deepEqual(
    { slot: r.item.slot, weaponType: r.item.weaponType, classes: r.item.classes, rarity: r.item.rarity, level: r.item.level },
    { slot: 'weapon', weaponType: 'staff', classes: ['mage'], rarity: 'fine', level: 20 },
  );
  assert.deepEqual(r.inventory.itemIds, ['crafted_1']);
  assert.equal(r.receipt.instanceId, 'crafted_1');
  assert.ok(r.inventory.gold < inv.gold);
});

test('DOT 반례: 같은 instanceId 제작 2회 차단(반환 원장 기준)', () => {
  const r1 = craftWeapon(rich(), 'dup_1');
  assert.equal(r1.ok, true);
  assert.equal(craftWeapon(r1.inventory, 'dup_1').reason, 'DUPLICATE_INSTANCE_ID');
  assert.equal(craftWeapon(rich({ consumedInstanceIds: ['dup_1'] }), 'dup_1').reason, 'DUPLICATE_INSTANCE_ID');
  assert.equal(craftWeapon(rich({ itemIds: ['dup_1'] }), 'dup_1').reason, 'DUPLICATE_INSTANCE_ID');
  assert.equal(validateInventory(rich({ itemIds: ['x_1'], consumedInstanceIds: ['x_1'] })).reason, 'DUPLICATE_INSTANCE_ID');
});

test('제작 거부: shield→weapon/constructor/직업/owner/재료', () => {
  assert.equal(craftWeapon(rich(), 'a_1', { weaponType: 'shield', job: 'warrior' }).reason, 'WEAPON_TYPE_SLOT_MISMATCH');
  assert.equal(craftWeapon(rich(), 'a_1', { weaponType: 'constructor' }).reason, 'UNKNOWN_WEAPON_TYPE');
  assert.equal(craftWeapon(rich(), 'a_1', { weaponType: 'sword' }).reason, 'CLASS_RESTRICTED'); // mage+sword
  assert.equal(craftWeapon(rich(), 'a_1', { ownerId: 'other_1' }).reason, 'OWNER_MISMATCH');
  assert.equal(craft({ recipeId: 'forge_band_20_29_weapon', level: 20, inventory: rich(), instanceId: 'a_1', job: 'mage', weaponType: 'staff' }).reason, 'OWNER_REQUIRED');
  const poor = rich({ materials: { steel_ingot: 1 } });
  assert.equal(craftWeapon(poor, 'a_1').reason, 'INSUFFICIENT_MATERIALS');
  assert.equal(canCraft('forge_nope', 20, rich()).reason, 'UNKNOWN_RECIPE');
  // 방어구에는 weaponType 금지, job은 classes로 기록
  const armor = craft({ recipeId: 'forge_band_20_29_armor', level: 20, inventory: rich(), instanceId: 'armor_1', ownerId: OWNER, job: 'warrior' });
  assert.equal(armor.ok, true);
  assert.equal(armor.item.weaponType, null);
  assert.deepEqual(armor.item.classes, ['warrior']);
});

test('제작 옵션: 중복/값 범위/개수 차단, 정상 옵션은 스탯 합산', () => {
  const sharp = { id: 'sharp', nameKo: '예리한', stat: 'attack', value: 18 };
  const ok = craftWeapon(rich(), 'opt_1', { affixes: [sharp] });
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.ok(ok.item.stats.attack > getRecipe('forge_band_20_29_weapon').resultStats.attack);
  assert.equal(craftWeapon(rich(), 'opt_2', { affixes: [sharp, sharp] }).reason, 'DUPLICATE_AFFIX');
  assert.equal(craftWeapon(rich(), 'opt_3', { affixes: [{ ...sharp, value: 10000 }] }).reason, 'INVALID_AFFIX_VALUE');
  assert.equal(craftWeapon(rich(), 'opt_4', { affixes: [sharp, { id: 'vital', nameKo: '생명력의', stat: 'hp', value: 85 }] }).reason, 'AFFIX_COUNT_EXCEEDS_RARITY');
});

test('DOT 반례: 같은 item 분해 2회 차단, 미보유/owner 차단, 미리보기는 소비 없음', () => {
  const made = craftWeapon(rich(), 'dis_1');
  assert.equal(dismantleYield(made.item).previewOnly, true);
  assert.equal(dismantleYield(made.item).ok, true); // 미리보기 반복은 허용(소비 아님)
  assert.equal(dismantle(made.item, made.inventory).reason, 'OWNER_REQUIRED');
  assert.equal(dismantle(made.item, made.inventory, { ownerId: 'other_1' }).reason, 'OWNER_MISMATCH');
  assert.equal(dismantle(made.item, rich(), { ownerId: OWNER }).reason, 'INSTANCE_NOT_OWNED');
  const d1 = dismantle(made.item, made.inventory, { ownerId: OWNER });
  assert.equal(d1.ok, true, JSON.stringify(d1));
  assert.deepEqual(d1.inventory.itemIds, []);
  assert.deepEqual(d1.inventory.consumedInstanceIds, ['dis_1']);
  assert.equal(dismantle(made.item, d1.inventory, { ownerId: OWNER }).reason, 'INSTANCE_ALREADY_CONSUMED');
  // 분해 후 같은 id 재제작도 차단
  assert.equal(craftWeapon(d1.inventory, 'dis_1').reason, 'DUPLICATE_INSTANCE_ID');
});

test('분해 거부: 유품/물약/등불/shield 위장/오버플로, 인벤토리 검증', () => {
  const heirloom = { id: 'heir_1', slot: 'weapon', weaponType: 'sword', rarity: 'legendary', level: 50, isHeirloom: true, classes: ['warrior'], stats: { attack: 50 } };
  assert.equal(dismantleYield(heirloom).reason, 'HEIRLOOM_PROTECTED');
  assert.equal(dismantleYield({ id: 'p_1', slot: 'potion_hp', rarity: 'common', level: 1, amount: 1 }).reason, 'NOT_DISMANTLABLE');
  assert.equal(dismantleYield({ id: 'l_1', slot: 'lantern', rarity: 'common', level: 1 }).reason, 'LANTERN_NOT_EQUIPMENT');
  assert.equal(dismantleYield({ id: 's_1', slot: 'weapon', weaponType: 'shield', rarity: 'rare', level: 10, stats: {} }).reason, 'WEAPON_TYPE_SLOT_MISMATCH');
  assert.equal(dismantleYield({ id: 's_2', slot: 'weapon', weaponType: 'constructor', rarity: 'rare', level: 10, stats: {} }).reason, 'UNKNOWN_WEAPON_TYPE');
  assert.equal(validateInventory({ gold: 0, materials: { constructor: 1 } }).reason, 'UNKNOWN_MATERIAL');
  assert.equal(validateInventory({ gold: -1, materials: {} }).reason, 'INVALID_GOLD');
  const full = rich({ itemIds: ['full_1'] });
  for (const m of MATERIALS) full.materials[m.id] = MAX_MATERIAL;
  const item = { id: 'full_1', slot: 'armor', rarity: 'rare', level: 30, classes: ['warrior'], stats: { defense: 20 } };
  assert.equal(dismantle(item, full, { ownerId: OWNER }).reason, 'MATERIAL_OVERFLOW');
  assert.equal(Object.isFrozen(full), false);
});

test('순수성', () => {
  const src = readFileSync(new URL('../modules/craft_forge_recipes_v1.js', import.meta.url), 'utf8');
  assert.ok(!/Math\.random|Date\.|new Date|document\.|window\.|localStorage|fetch\(/.test(src));
});
