import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_SLOTS, EQUIP_SLOTS, POTION_SLOTS, VERSION,
  createEquipState, stepEquip, validateEquipState,
} from '../modules/ai_equip_auto_slot_v1.js';

let serial = 0;
function item(overrides = {}) {
  return {
    uid: 'uid-1', id: 'iron_sword', kind: 'weapon', nameKo: '철검',
    atkBonus: 10, defBonus: 0, visualId: 'weapon_iron_sword', ...overrides,
  };
}
function acquire(state, it, receiptOverrides = {}) {
  serial += 1;
  return stepEquip(state, {
    action: 'acquire',
    item: it,
    hostReceipt: {
      id: `receipt-${serial}`, kind: 'item_acquire', serial,
      uid: it.uid, itemId: it.id, atkBonus: it.atkBonus, defBonus: it.defBonus,
      ...receiptOverrides,
    },
  });
}

test('v1.1.0 canonical 11 slots + 2 potion slots, cloth tunic only at start', () => {
  assert.equal(VERSION, '1.1.0');
  assert.deepEqual([...EQUIP_SLOTS], [
    'helm', 'cape', 'armor', 'gloves', 'boots', 'weapon',
    'offhand', 'belt', 'amulet', 'ring1', 'ring2',
  ]);
  assert.deepEqual([...POTION_SLOTS], ['potion1', 'potion2']);
  const s = createEquipState().state;
  assert.deepEqual(Object.keys(s.equipped).sort(), [...ALL_SLOTS].sort());
  assert.equal(s.equipped.armor.id, 'cloth_tunic');
  assert.equal(ALL_SLOTS.filter((slot) => s.equipped[slot]).length, 1);
  assert.equal(s.totalAtk, 0);
  assert.equal(s.totalDef, 2);
  assert.equal(s.visuals.armor, 'armor_cloth_tunic');
  assert.equal(s.visuals.weapon, null);
  assert.equal(s.bag.length, 0);
});

test('heirloom weapon auto-equips; occupied slot goes to bag; swap syncs visuals', () => {
  serial = 0;
  let s = createEquipState().state;
  const heirloom = item({
    uid: 'uid-heirloom', id: 'heirloom_rusty_sword', nameKo: '유품 검',
    atkBonus: 18, visualId: 'weapon_heirloom_rusty_sword',
  });
  const r1 = acquire(s, heirloom);
  assert.equal(r1.ok, true);
  assert.equal(r1.state.equipped.weapon.id, 'heirloom_rusty_sword');
  assert.equal(r1.state.totalAtk, 18);
  assert.equal(r1.state.visuals.weapon, 'weapon_heirloom_rusty_sword');
  assert.ok(r1.events.includes('AUTO_EQUIPPED:weapon:heirloom_rusty_sword'));
  assert.ok(r1.events.includes('SYNC_STATS_AND_VISUALS'));

  const jerkin = item({
    uid: 'uid-jerkin', id: 'leather_jerkin', kind: 'armor', nameKo: '가죽옷',
    atkBonus: 0, defBonus: 8, visualId: 'armor_leather_jerkin',
  });
  const r2 = acquire(r1.state, jerkin);
  assert.equal(r2.state.equipped.armor.id, 'cloth_tunic');
  assert.equal(r2.state.bag.length, 1);
  assert.ok(r2.events.includes('STORED_IN_BAG:leather_jerkin'));

  const r3 = stepEquip(r2.state, { action: 'swap_from_bag', bagIndex: 0 });
  assert.equal(r3.state.equipped.armor.id, 'leather_jerkin');
  assert.equal(r3.state.bag[0].id, 'cloth_tunic');
  assert.equal(r3.state.totalDef, 8);
  assert.equal(r3.state.visuals.armor, 'armor_leather_jerkin');

  const r4 = stepEquip(r3.state, { action: 'unequip', slot: 'armor' });
  assert.equal(r4.state.equipped.armor, null);
  assert.equal(r4.state.visuals.armor, null);
  assert.equal(r4.state.bag.length, 2);
  assert.equal(stepEquip(r4.state, { action: 'unequip', slot: 'armor' }).reason,
    'SLOT_ALREADY_EMPTY');
  assert.equal(stepEquip(r4.state, { action: 'unequip', slot: 'accessory' }).reason,
    'UNKNOWN_SLOT');
  assert.equal(stepEquip(r4.state, { action: 'unequip', slot: '__proto__' }).reason,
    'UNKNOWN_SLOT');
});

test('DOT: same id/atkBonus=99999999 twice cannot duplicate into bag', () => {
  serial = 100;
  const s = createEquipState().state;
  const forged = item({ uid: 'uid-forge', atkBonus: 99999999 });
  assert.equal(acquire(s, forged).ok, false);
  assert.equal(acquire(s, forged).reason, 'INVALID_ITEM_STATS');

  const legit = item({ uid: 'uid-legit' });
  const first = acquire(s, legit);
  assert.equal(first.ok, true);
  // 같은 UID 재획득(복제) 거부 — receipt가 새것이어도.
  assert.equal(acquire(first.state, legit).reason, 'DUPLICATE_ITEM_UID');
  assert.equal(first.state.bag.length, 0);
  // receipt 재사용/serial 역행 거부.
  const other = item({ uid: 'uid-other', id: 'oak_bow', nameKo: '활' });
  assert.equal(acquire(first.state, other, { id: first.state.consumedReceiptIds[0] }).reason,
    'DUPLICATE_RECEIPT_ID');
  assert.equal(acquire(first.state, other, { serial: 1 }).reason, 'STALE_HOST_SERIAL');
  // receipt 없는 획득/스탯 불일치 receipt 거부.
  assert.equal(stepEquip(s, { action: 'acquire', item: legit }).ok, false);
  serial += 1;
  assert.equal(stepEquip(s, {
    action: 'acquire', item: legit,
    hostReceipt: {
      id: 'receipt-x', kind: 'item_acquire', serial,
      uid: legit.uid, itemId: legit.id, atkBonus: 999, defBonus: 0,
    },
  }).reason, 'HOST_RECEIPT_MISMATCH');
});

test('DOT: accessory is not sequential; amulet/ring/tool use compatible slots only', () => {
  serial = 200;
  let s = createEquipState().state;
  const accessory = item({ uid: 'uid-acc', id: 'mystery_charm', kind: 'accessory' });
  assert.equal(acquire(s, accessory).reason, 'AMBIGUOUS_ACCESSORY_KIND');

  const necklace = item({
    uid: 'uid-neck', id: 'amber_necklace', kind: 'necklace', nameKo: '목걸이',
    atkBonus: 0, defBonus: 1, visualId: 'amulet_amber',
  });
  s = acquire(s, necklace).state;
  assert.equal(s.equipped.amulet.id, 'amber_necklace');
  assert.equal(s.equipped.ring1, null);

  const ringA = item({ uid: 'uid-ring-a', id: 'copper_ring', kind: 'ring', nameKo: '반지' });
  const ringB = item({ uid: 'uid-ring-b', id: 'silver_ring', kind: 'ring', nameKo: '반지' });
  const ringC = item({ uid: 'uid-ring-c', id: 'gold_ring', kind: 'ring', nameKo: '반지' });
  s = acquire(s, ringA).state;
  assert.equal(s.equipped.ring1.id, 'copper_ring');
  s = acquire(s, ringB).state;
  assert.equal(s.equipped.ring2.id, 'silver_ring');
  const third = acquire(s, ringC);
  assert.equal(third.state.bag.at(-1).id, 'gold_ring');
  s = third.state;
  // 가방 반지 교체는 ring1과만 교체(amulet 불침범).
  const swapped = stepEquip(s, { action: 'swap_from_bag', bagIndex: s.bag.length - 1 });
  assert.equal(swapped.state.equipped.ring1.id, 'gold_ring');
  assert.equal(swapped.state.equipped.amulet.id, 'amber_necklace');
  s = swapped.state;

  const tool = item({
    uid: 'uid-tool', id: 'smith_hammer', kind: 'tool', nameKo: '망치',
    atkBonus: 2, visualId: 'tool_smith_hammer',
  });
  s = acquire(s, tool).state;
  assert.equal(s.equipped.offhand.id, 'smith_hammer');
  const shield = item({
    uid: 'uid-shield', id: 'oak_shield', kind: 'shield', nameKo: '방패',
    atkBonus: 0, defBonus: 5, visualId: 'offhand_oak_shield',
  });
  const shieldResult = acquire(s, shield);
  assert.equal(shieldResult.state.bag.at(-1).id, 'oak_shield');
  s = shieldResult.state;

  const potionA = item({
    uid: 'uid-pot-a', id: 'red_potion', kind: 'potion', nameKo: '물약',
    atkBonus: 0, visualId: 'potion_red',
  });
  const potionB = item({ ...potionA, uid: 'uid-pot-b' });
  s = acquire(s, potionA).state;
  assert.equal(s.equipped.potion1.id, 'red_potion');
  s = acquire(s, potionB).state;
  assert.equal(s.equipped.potion2.id, 'red_potion');
});

test('DOT: second cloth tunic / second heirloom / non-weapon heirloom rejected', () => {
  serial = 300;
  const s = createEquipState().state;
  const cloth = item({
    uid: 'uid-cloth-2', id: 'cloth_tunic', kind: 'armor', nameKo: '천옷',
    atkBonus: 0, defBonus: 2, visualId: 'armor_cloth_tunic',
  });
  assert.equal(acquire(s, cloth).reason, 'DUPLICATE_CLOTH_TUNIC');
  const fakeHeirloom = item({ uid: 'uid-fake-h', id: 'fathers_heirloom' });
  assert.equal(acquire(s, fakeHeirloom).reason, 'UNKNOWN_HEIRLOOM_ID');
  const armorHeirloom = item({
    uid: 'uid-armor-h', id: 'heirloom_rusty_sword', kind: 'armor',
  });
  assert.equal(acquire(s, armorHeirloom).reason, 'HEIRLOOM_MUST_BE_WEAPON');
  const h1 = item({ uid: 'uid-h1', id: 'heirloom_rusty_sword', atkBonus: 18 });
  const withHeirloom = acquire(s, h1).state;
  const h2 = item({ uid: 'uid-h2', id: 'heirloom_oak_staff', atkBonus: 18 });
  assert.equal(acquire(withHeirloom, h2).reason, 'DUPLICATE_HEIRLOOM');
});

test('DOT: forged state (bag:null, totals, bogus slot, dup uid) fails closed', () => {
  const s = createEquipState().state;
  assert.equal(stepEquip({ ...s, bag: null }, { action: 'unequip', slot: 'armor' }).ok,
    false);
  assert.equal(validateEquipState({ ...s, bag: null }).ok, false);
  assert.equal(validateEquipState({ ...s, totalAtk: 999999 }).ok, false);
  assert.equal(validateEquipState({
    ...s, visuals: { ...s.visuals, armor: 'armor_fake' },
  }).ok, false);
  assert.equal(validateEquipState({
    ...s, equipped: { ...s.equipped, bogus: null },
  }).ok, false);
  assert.equal(validateEquipState({
    ...s,
    equipped: {
      ...s.equipped,
      weapon: item({ uid: 'initial_cloth_tunic' }),
    },
  }).ok, false);
  assert.equal(validateEquipState(s).ok, true);
});

test('fails closed on getter, throwing Proxy and revoked Proxy (state and input)', () => {
  const s = createEquipState().state;
  const bad = {};
  Object.defineProperty(bad, 'action', { get() { throw new Error('boom'); } });
  assert.equal(stepEquip(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepEquip(s, proxy).ok, false);
  assert.equal(stepEquip(proxy, { action: 'unequip', slot: 'armor' }).ok, false);
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.equal(stepEquip(revoked.proxy, { action: 'unequip', slot: 'armor' }).ok, false);
  assert.equal(stepEquip(s, revoked.proxy).ok, false);
  assert.equal(validateEquipState(revoked.proxy).ok, false);
  const getterState = { ...s };
  Object.defineProperty(getterState, 'bag', { get() { throw new Error('boom'); } });
  assert.equal(stepEquip(getterState, { action: 'unequip', slot: 'armor' }).ok, false);
});
