import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  VERSION, LEFT_SLOTS, RIGHT_SLOTS, EQUIPMENT_SLOTS, POTION_SLOTS, ALL_SLOTS, BAG_LAYOUT,
  createEquippedState, validateState, validateItem, equip, unequip, getEquipped,
  listEquipped, totalStats, canSell, canDismantle, releaseForSell, releaseForDismantle,
  verifyBagCharacterMirror, isEquipmentSlot, summarize,
} from '../modules/equipped_state_11plus2_v1.js';

const sword = { id: 'sword_1', slot: 'weapon', rarity: 'rare', level: 10, stats: { attack: 20, critBp: 100 } };
const helm = { id: 'helm_1', slot: 'helm', stats: { defense: 5, hp: 30 } };

test('슬롯 구성: 좌5+우6=장비11, 물약2, 등불 제외', () => {
  assert.equal(VERSION, 1);
  assert.deepEqual(LEFT_SLOTS, ['helm', 'cloak', 'armor', 'gloves', 'boots']);
  assert.deepEqual(RIGHT_SLOTS, ['weapon', 'offhand', 'belt', 'amulet', 'ring1', 'ring2']);
  assert.equal(EQUIPMENT_SLOTS.length, 11);
  assert.deepEqual(POTION_SLOTS, ['potion_hp', 'potion_mp']);
  assert.equal(ALL_SLOTS.length, 13);
  assert.ok(!ALL_SLOTS.includes('lantern'));
  assert.deepEqual(BAG_LAYOUT.left, [...LEFT_SLOTS]);
  assert.deepEqual(BAG_LAYOUT.right, [...RIGHT_SLOTS]);
  assert.deepEqual(BAG_LAYOUT.bottom, [...POTION_SLOTS]);
  assert.equal(isEquipmentSlot('weapon'), true);
  assert.equal(isEquipmentSlot('potion_hp'), false);
  assert.equal(isEquipmentSlot('lantern'), false);
  assert.ok(Object.isFrozen(BAG_LAYOUT) && Object.isFrozen(BAG_LAYOUT.left));
});

test('빈 상태 생성/검증, 착용·교체·해제', () => {
  const s0 = createEquippedState().state;
  assert.equal(validateState(s0).ok, true);
  assert.ok(Object.values(s0.slots).every((v) => v === null));
  assert.ok(Object.isFrozen(s0) && Object.isFrozen(s0.slots));

  const r1 = equip(s0, 'weapon', sword);
  assert.equal(r1.ok, true);
  assert.equal(r1.previous, null);
  assert.equal(r1.replaced, false);
  assert.equal(s0.slots.weapon, null, '입력 불변');

  const sword2 = { id: 'sword_2', slot: 'weapon', stats: { attack: 30 } };
  const r2 = equip(r1.state, 'weapon', sword2);
  assert.equal(r2.replaced, true);
  assert.equal(r2.previous.id, 'sword_1', '교체 시 기존 아이템 반환');
  assert.equal(r2.state.slots.weapon.id, 'sword_2');

  const r3 = unequip(r2.state, 'weapon');
  assert.equal(r3.removed.id, 'sword_2');
  assert.equal(r3.state.slots.weapon, null);
  assert.equal(unequip(r3.state, 'weapon').reason, 'EMPTY_SLOT');
  assert.equal(getEquipped(r3.state, 'weapon').empty, true);
});

test('거부: 등불/미지 슬롯/슬롯 불일치/중복/빈 아이템, 실패 시 상태 동일 참조', () => {
  const s0 = createEquippedState().state;
  const lantern = { id: 'lamp_1', slot: 'lantern', stats: {} };
  assert.equal(equip(s0, 'lantern', lantern).reason, 'LANTERN_NOT_EQUIPMENT');
  assert.equal(equip(s0, 'weapon', lantern).reason, 'LANTERN_NOT_EQUIPMENT');
  assert.equal(equip(s0, 'hat', helm).reason, 'UNKNOWN_SLOT');
  assert.equal(equip(s0, 'armor', helm).reason, 'SLOT_MISMATCH');
  assert.equal(equip(s0, 'weapon', null).reason, 'EMPTY_ITEM');
  const failed = equip(s0, 'armor', helm);
  assert.equal(failed.state, s0);
  assert.equal(failed.ok, false);

  const s1 = equip(s0, 'weapon', sword).state;
  assert.equal(equip(s1, 'weapon', sword).reason, 'ALREADY_EQUIPPED');
  // 같은 id를 다른 슬롯 아이템으로 위장해도 중복 거부 (1:1 복제 방지)
  assert.equal(equip(s1, 'offhand', { id: 'sword_1', slot: 'offhand', stats: {} }).reason, 'DUPLICATE_ITEM');
});

test('반지 ring은 ring1/ring2 양쪽, 물약 amount 필수', () => {
  const s0 = createEquippedState().state;
  const ring = { id: 'ring_a', slot: 'ring', stats: { attack: 3 } };
  const s1 = equip(s0, 'ring1', ring).state;
  assert.equal(s1.slots.ring1.id, 'ring_a');
  assert.equal(equip(s0, 'amulet', ring).reason, 'SLOT_MISMATCH');

  const potion = { id: 'hp_pot', slot: 'potion_hp', amount: 5, stats: { hp: 999 } };
  const s2 = equip(s1, 'potion_hp', potion).state;
  assert.equal(s2.slots.potion_hp.amount, 5);
  assert.equal(equip(s0, 'potion_hp', { id: 'p2', slot: 'potion_hp' }).reason, 'INVALID_POTION_AMOUNT');
  assert.equal(equip(s0, 'potion_mp', potion).reason, 'SLOT_MISMATCH');
  // 물약 스탯은 합산 제외
  assert.equal(totalStats(s2).stats.hp, 0);
  assert.equal(totalStats(s2).potionCount, 1);
});

test('합산 스탯: 장비 11슬롯만, 전 슬롯 장착', () => {
  let state = createEquippedState().state;
  for (const slot of EQUIPMENT_SLOTS) {
    const item = { id: `it_${slot}`, slot, stats: { attack: 1, defense: 2, hp: 10 } };
    const r = equip(state, slot, item);
    assert.equal(r.ok, true, slot);
    state = r.state;
  }
  const totals = totalStats(state);
  assert.equal(totals.equippedCount, 11);
  assert.equal(totals.emptyEquipmentSlots, 0);
  assert.deepEqual(
    { attack: totals.stats.attack, defense: totals.stats.defense, hp: totals.stats.hp, mp: totals.stats.mp },
    { attack: 11, defense: 22, hp: 110, mp: 0 },
  );
  const listed = listEquipped(state);
  assert.equal(listed.entries.length, 13);
  assert.deepEqual(listed.entries.map((e) => e.side),
    ['left', 'left', 'left', 'left', 'left', 'right', 'right', 'right', 'right', 'right', 'right', 'bottom', 'bottom']);
  assert.equal(summarize(state).equippedCount, 11);
});

test('직업/레벨 제한 옵션', () => {
  const s0 = createEquippedState().state;
  const staff = { id: 'staff_1', slot: 'weapon', level: 20, classes: ['mage'], stats: { intelligence: 9 } };
  assert.equal(equip(s0, 'weapon', staff, { job: 'warrior', level: 50 }).reason, 'CLASS_RESTRICTED');
  assert.equal(equip(s0, 'weapon', staff, { job: 'mage', level: 10 }).reason, 'LEVEL_TOO_LOW');
  assert.equal(equip(s0, 'weapon', staff, { job: 'mage', level: 20 }).ok, true);
  assert.equal(equip(s0, 'weapon', staff, { job: 'paladin' }).reason, 'UNKNOWN_JOB');
  assert.equal(equip(s0, 'weapon', staff, { level: 0 }).reason, 'INVALID_LEVEL');
  assert.equal(equip(s0, 'weapon', staff, { cheat: 1 }).reason, 'INVALID_OPTIONS');
});

test('유품 판매/분해 거부, 일반 아이템 허용', () => {
  const heirloom = { id: 'heir_1', slot: 'amulet', isHeirloom: true, stats: { hp: 50 } };
  assert.equal(canSell(heirloom).reason, 'HEIRLOOM_PROTECTED');
  assert.equal(canDismantle(heirloom).reason, 'HEIRLOOM_PROTECTED');
  assert.equal(canSell(sword).ok, true);
  assert.equal(canDismantle(sword).ok, true);
  assert.equal(canDismantle({ id: 'p', slot: 'potion_hp', amount: 1 }).reason, 'NOT_DISMANTLABLE');

  const s0 = createEquippedState().state;
  const s1 = equip(s0, 'amulet', heirloom).state;
  const sellTry = releaseForSell(s1, 'amulet');
  assert.equal(sellTry.ok, false);
  assert.equal(sellTry.state, s1, '거부 시 착용 유지');
  assert.equal(releaseForDismantle(s1, 'amulet').reason, 'HEIRLOOM_PROTECTED');
  // 해제는 가능 (판매/분해만 금지)
  assert.equal(unequip(s1, 'amulet').ok, true);

  const s2 = equip(s0, 'weapon', sword).state;
  const released = releaseForSell(s2, 'weapon');
  assert.equal(released.ok, true);
  assert.equal(released.item.id, 'sword_1');
  assert.equal(released.state.slots.weapon, null);
  assert.equal(releaseForSell(s2, 'helm').reason, 'EMPTY_SLOT');
  assert.equal(summarize(s1).heirloomCount, 1);
});

test('가방↔캐릭터 1:1 미러 대조', () => {
  let state = createEquippedState().state;
  state = equip(state, 'weapon', sword).state;
  state = equip(state, 'helm', helm).state;
  const mirror = verifyBagCharacterMirror(state.slots, state.slots);
  assert.equal(mirror.ok, true);
  assert.equal(mirror.slotCount, 13);

  const diverged = { ...state.slots, weapon: { id: 'other', slot: 'weapon', stats: {} } };
  const bad = verifyBagCharacterMirror(state.slots, diverged);
  assert.equal(bad.reason, 'MIRROR_MISMATCH');
  assert.deepEqual(bad.details.mismatches, [{ slot: 'weapon', bagItemId: 'sword_1', characterItemId: 'other' }]);
  const missing = { ...state.slots };
  delete missing.ring2;
  assert.equal(verifyBagCharacterMirror(missing, state.slots).reason, 'MIRROR_SLOT_MISSING');
  assert.equal(verifyBagCharacterMirror({ ...state.slots, lantern: null }, state.slots).reason, 'LANTERN_NOT_EQUIPMENT');
});

test('불변성: 입력 미변경·미동결, 반환 동결, 잘못된 상태 거부', () => {
  const item = { id: 'boots_1', slot: 'boots', stats: { speed: 2 } };
  const snapshot = JSON.stringify(item);
  const s0 = createEquippedState().state;
  const r = equip(s0, 'boots', item);
  assert.equal(JSON.stringify(item), snapshot);
  assert.equal(Object.isFrozen(item), false, '입력은 동결하지 않음');
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.state) && Object.isFrozen(r.state.slots.boots)
    && Object.isFrozen(r.state.slots.boots.stats));
  assert.throws(() => { r.state.slots.boots.stats.speed = 99; }, TypeError);
  assert.equal(r.state.slots.boots.stats.speed, 2);

  assert.equal(validateState(null).ok, false);
  assert.equal(validateState({ version: 1, slots: {} }).ok, false);
  assert.equal(equip(null, 'weapon', sword).reason, 'INVALID_STATE');
  assert.equal(validateItem({ id: 'x', slot: 'weapon', stats: { luck: 1 } }).reason, 'INVALID_STATS');
  assert.equal(validateItem({ id: 'x', slot: 'weapon', stats: { attack: 1.5 } }).reason, 'INVALID_STATS');
  assert.equal(validateItem({ id: 'Bad Id', slot: 'weapon' }).reason, 'INVALID_ITEM_ID');
  assert.equal(validateItem({ id: 'x', slot: 'weapon', cheat: 1 }).reason, 'INVALID_ITEM');
});

test('순수성: 난수/시계/브라우저 전역 없음', () => {
  const src = readFileSync(new URL('../modules/equipped_state_11plus2_v1.js', import.meta.url), 'utf8');
  assert.ok(!/Math\.random|Date\.|new Date|document\.|window\.|localStorage|fetch\(/.test(src));
});
