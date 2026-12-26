import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as eq from '../modules/equipped_state_11plus2_v1.js';
import * as af from '../modules/item_affix_generator_v1.js';
import * as cf from '../modules/craft_forge_recipes_v1.js';
import * as contract from '../modules/shared_equip_contract_v1.js';

test('정본 표 동일성: 슬롯/직업/희귀도/weaponType/옵션/스탯 상한', () => {
  assert.deepEqual(eq.EQUIPMENT_SLOTS, af.EQUIPMENT_SLOTS);
  assert.deepEqual(eq.EQUIPMENT_SLOTS, cf.EQUIPMENT_SLOTS);
  assert.deepEqual(eq.JOBS, af.JOBS);
  assert.deepEqual(eq.JOBS, cf.JOBS);
  assert.deepEqual(eq.RARITIES, af.RARITIES.map((r) => r.id));
  assert.deepEqual(eq.RARITIES, cf.RARITIES);
  assert.deepEqual(eq.WEAPON_TYPE_DEFS, af.WEAPON_TYPE_DEFS);
  assert.deepEqual(eq.WEAPON_TYPE_DEFS, cf.WEAPON_TYPE_DEFS);
  assert.deepEqual(eq.AFFIX_DEFS, af.AFFIXES);
  assert.deepEqual(eq.AFFIX_DEFS, cf.AFFIX_DEFS);
  assert.deepEqual(eq.STAT_CAPS_LV50, af.STAT_CAPS_LV50);
  assert.deepEqual(eq.STAT_CAPS_LV50, cf.STAT_CAPS_LV50);
  assert.deepEqual(eq.STAT_KEYS, af.STAT_KEYS);
  // #749/#790 단일 공유 스펙: 본편 12장비+2물약, 초기 상의·바지·신발.
  // eq는 사본이 아니라 공통 계약 객체를 그대로 재노출한다(동일 객체).
  assert.equal(eq.SHARED_EQUIP_SPEC, contract.SHARED_EQUIP_SPEC);
  assert.equal(eq.SLOT_SOCKETS, contract.SLOT_SOCKETS);
  assert.equal(eq.SHARED_EQUIP_CONTRACT_ID, contract.SHARED_EQUIP_CONTRACT_ID);
  assert.equal(eq.SHARED_EQUIP_SPEC_VERSION, contract.SHARED_EQUIP_SPEC_VERSION);
  assert.deepEqual(eq.SHARED_EQUIP_SPEC, af.SHARED_EQUIP_SPEC);
  assert.deepEqual(eq.SHARED_EQUIP_SPEC, cf.SHARED_EQUIP_SPEC);
  assert.equal(eq.SHARED_EQUIP_SPEC.equipmentCount, 12);
  assert.deepEqual(eq.SHARED_EQUIP_SPEC.initialGrantSlots, ['armor', 'pants', 'boots']);
  assert.deepEqual(eq.POTION_SLOTS, af.POTION_SLOTS);
  assert.deepEqual(eq.POTION_SLOTS, cf.POTION_SLOTS);
});

test('제작→canEquip→equip→mirror→분해 1회 전체 흐름', () => {
  const ownerId = 'hero_1';
  const inv = { ownerId, gold: 100000, materials: Object.fromEntries(cf.MATERIALS.map((m) => [m.id, 500])), itemIds: [], consumedInstanceIds: [] };
  const rolled = af.rollAffixes({ seed: 42, rarity: 'fine', slot: 'weapon', level: 20, job: 'mage' });
  assert.equal(rolled.ok, true);
  const made = cf.craft({
    recipeId: 'forge_band_20_29_weapon', level: 20, inventory: inv, instanceId: 'flow_1',
    ownerId, job: 'mage', weaponType: 'staff', affixes: rolled.affixes,
  });
  assert.equal(made.ok, true, JSON.stringify(made));
  assert.equal(af.canEquip(made.item, 'mage', 20).ok, true);
  assert.equal(af.canEquip(made.item, 'warrior', 20).ok, false);
  const s0 = eq.createEquippedState(ownerId).state;
  const equipped = eq.equip(s0, 'weapon', made.item, { ownerId, job: 'mage', level: 20 });
  assert.equal(equipped.ok, true, JSON.stringify(equipped));
  assert.equal(eq.verifyBagCharacterMirror(equipped.state, equipped.state).ok, true);
  const released = eq.releaseForDismantle(equipped.state, 'weapon');
  assert.equal(released.ok, true);
  const dismantled = cf.dismantle(released.item, made.inventory, { ownerId });
  assert.equal(dismantled.ok, true, JSON.stringify(dismantled));
  assert.equal(cf.dismantle(released.item, dismantled.inventory, { ownerId }).reason, 'INSTANCE_ALREADY_CONSUMED');
});

test('mutable 입력 실패 시 동결 금지(3모듈 공통)', () => {
  const item = { id: 'x_1', slot: 'weapon', weaponType: 'constructor', rarity: 'rare', level: 10, stats: { attack: 5 } };
  assert.equal(af.canEquip(item, 'warrior', 50).ok, false);
  assert.equal(Object.isFrozen(item), false);
  assert.equal(Object.isFrozen(item.stats), false);
  const inv = { ownerId: 'hero_1', gold: 0, materials: {}, itemIds: [], consumedInstanceIds: [] };
  assert.equal(cf.craft({ recipeId: 'forge_band_1_9_weapon', level: 1, inventory: inv, instanceId: 'y_1', ownerId: 'hero_1', job: 'warrior', weaponType: 'sword' }).ok, false);
  assert.equal(Object.isFrozen(inv), false);
  assert.equal(Object.isFrozen(inv.materials), false);
});

test('DOT 반례2: 비plain/순환/bigint 입력은 throw·동결 없이 거부(3모듈 공통)', () => {
  const when = new Date(0);
  const r1 = eq.validateItem({ id: 'w_1', slot: 'weapon', weaponType: when, rarity: 'rare', level: 10, stats: {} });
  assert.equal(r1.reason, 'UNKNOWN_WEAPON_TYPE');
  assert.equal(Object.isFrozen(when), false, 'details로 echo된 외부 객체 동결 금지');
  const box = new Map();
  assert.equal(af.canEquip({ id: 'w_1', slot: 'weapon', weaponType: box, rarity: 'rare', level: 10 }, 'warrior', 50).reason, 'UNKNOWN_WEAPON_TYPE');
  assert.equal(Object.isFrozen(box), false);
  const inv = { ownerId: 'hero_1', gold: 9999, materials: { scrap_iron: 99, wood: 99 }, itemIds: [], consumedInstanceIds: [] };
  const r3 = cf.craft({ recipeId: 'forge_band_1_9_weapon', level: 1, inventory: inv, instanceId: 'i_9', ownerId: 'hero_1', job: 'warrior', weaponType: box });
  assert.equal(r3.reason, 'UNKNOWN_WEAPON_TYPE');
  assert.equal(Object.isFrozen(box), false);
  const cyc = {}; cyc.self = cyc;
  assert.equal(eq.validateItem({ id: 'w_1', slot: 'weapon', weaponType: cyc, rarity: 'rare', level: 10, stats: {} }).ok, false);
  assert.equal(eq.validateItem({ id: 'w_1', slot: 'weapon', weaponType: 'sword', rarity: 'rare', level: 10, stats: { attack: cyc } }).reason, 'STAT_OUT_OF_RANGE');
  const big = eq.validateItem({ id: 'w_1', slot: 'weapon', weaponType: 10n, rarity: 'rare', level: 10, stats: {} });
  assert.equal(big.ok, false);
  assert.doesNotThrow(() => JSON.stringify(big));
  assert.doesNotThrow(() => JSON.stringify(r1));
});

test('소켓 projection 정본 통일: 표 동일, 위조 소켓은 canEquip/분해에서도 거부', () => {
  assert.deepEqual(eq.SLOT_SOCKETS, af.SLOT_SOCKETS);
  assert.deepEqual(eq.SLOT_SOCKETS, cf.SLOT_SOCKETS);
  const good = {
    id: 's_1', slot: 'weapon', weaponType: 'sword', rarity: 'rare', level: 20,
    classes: ['warrior'], stats: { attack: 10 },
    socket: { slot: 'weapon', anchor: 'socket_hand_r', itemId: 's_1', weaponType: 'sword' },
  };
  assert.equal(af.canEquip(good, 'warrior', 50).ok, true);
  assert.equal(cf.dismantleYield(good).ok, true);
  const forged = { ...good, socket: { slot: 'offhand', anchor: 'socket_hand_l', itemId: 's_1', weaponType: 'shield' } };
  assert.equal(af.canEquip(forged, 'warrior', 50).reason, 'SOCKET_PROJECTION_MISMATCH');
  assert.equal(cf.dismantleYield(forged).reason, 'SOCKET_PROJECTION_MISMATCH');
  assert.equal(af.canEquip({ ...good, name: 123 }, 'warrior', 50).reason, 'INVALID_ITEM_NAME');
  assert.equal(cf.dismantleYield({ ...good, amount: 999 }).reason, 'INVALID_AMOUNT');
  assert.equal(cf.dismantleYield({ ...good, classes: ['mage'] }).reason, 'WEAPON_TYPE_CLASS_MISMATCH');
});

test('닷 경계: #749 createEquippedState는 빈 컨테이너, 지급은 호스트 원장 계약', () => {
  const created = eq.createEquippedState('hero_1');
  assert.equal(created.meta.boundary, 'empty_container');
  assert.equal(created.meta.equippedCount, 0);
  assert.equal(created.meta.grantsInitialItems, false);
  assert.equal(eq.isEmptyEquippedState(created.state), true);
  assert.deepEqual(eq.createEmptyEquippedState('hero_1').state, created.state);
  assert.equal(eq.EQUIP_BOUNDARY.emptyContainer.equippedCount, 0);
  assert.equal(eq.EQUIP_BOUNDARY.initialGrantState.equippedCount, 3);
  // 원장 없는 자칭 지급 주장은 unverified로 거부된다.
  const forged = eq.evaluateInitialGrant({
    contractId: eq.SHARED_EQUIP_CONTRACT_ID,
    specVersion: eq.SHARED_EQUIP_SPEC_VERSION,
    characterId: 'hero_1', grantId: 'grant_hero1_001', ledgerEntries: [],
    claimedReceipt: { grantId: 'grant_hero1_001', characterId: 'hero_1' },
  });
  assert.equal(forged.reason, 'UNVERIFIED_SELF_CLAIMED_RECEIPT');
  assert.equal(forged.verified, false);
});
