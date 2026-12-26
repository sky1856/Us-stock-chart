import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACQUIRE_VERIFIED, ALL_SLOTS, EQUIP_SLOTS, POTION_SLOTS, SHARED_EQUIP_SPEC,
  UNVERIFIED_REASON, VERSION,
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

test('v1.2.0 본편 12장비+2물약, 초기 상의·바지·신발, #749 공유 스펙', () => {
  assert.equal(VERSION, '1.2.0');
  assert.deepEqual([...EQUIP_SLOTS], [
    'helm', 'cloak', 'armor', 'pants', 'gloves', 'boots',
    'weapon', 'offhand', 'belt', 'amulet', 'ring1', 'ring2',
  ]);
  assert.deepEqual([...POTION_SLOTS], ['potion_hp', 'potion_mp']);
  assert.equal(SHARED_EQUIP_SPEC.equipmentCount, 12);
  assert.equal(SHARED_EQUIP_SPEC.potionCount, 2);
  assert.deepEqual([...SHARED_EQUIP_SPEC.initialGrantSlots], ['armor', 'pants', 'boots']);
  const r = createEquipState();
  assert.equal(r.ok, true);
  assert.equal(r.verified, false);
  const s = r.state;
  assert.deepEqual(Object.keys(s.equipped).sort(), [...ALL_SLOTS].sort());
  assert.equal(s.equipped.armor.id, 'cloth_tunic');
  assert.equal(s.equipped.pants.id, 'cloth_pants');
  assert.equal(s.equipped.boots.id, 'cloth_shoes');
  assert.equal(ALL_SLOTS.filter((slot) => s.equipped[slot]).length, 3);
  assert.equal(s.totalAtk, 0);
  assert.equal(s.totalDef, 4);
  assert.equal(s.bag.length, 0);
  assert.equal(validateEquipState(s).ok, true);
});

test('P1: 자칭 item_acquire receipt + made-up 아이템은 ok 불가 (unverified)', () => {
  serial = 0;
  const s = createEquipState().state;
  assert.equal(ACQUIRE_VERIFIED, false);
  const madeUp = item({ uid: 'uid-made', id: 'made_up_blade', atkBonus: 999 });
  const r = acquire(s, madeUp);
  assert.equal(r.ok, false);
  assert.equal(r.reason, UNVERIFIED_REASON);
  assert.equal(r.verified, false);
  assert.deepEqual([...r.unverified], [
    'item_catalog', 'host_issuance_ledger', 'host_consumption_ledger',
  ]);
  // 그럴듯한 정본풍 아이템·유품·물약도 카탈로그/원장 전에는 동일하게 차단.
  for (const it of [
    item({ uid: 'uid-a' }),
    item({ uid: 'uid-h', id: 'heirloom_rusty_sword', atkBonus: 18 }),
    item({
      uid: 'uid-p', id: 'red_potion', kind: 'potion_hp', atkBonus: 0,
      visualId: 'potion_red',
    }),
    item({
      uid: 'uid-r', id: 'copper_ring', kind: 'ring', atkBonus: 0,
      visualId: 'ring_copper',
    }),
  ]) {
    assert.equal(acquire(s, it).reason, UNVERIFIED_REASON);
  }
  // 차단된 acquire는 state를 바꾸지 않는다.
  assert.equal(validateEquipState(s).ok, true);
  assert.equal(s.consumedReceiptIds.length, 0);
  assert.equal(s.lastHostSerial, 0);
});

test('receipt 불일치/모호 종류/위조 스탯은 unverified 이전에 거부', () => {
  serial = 100;
  const s = createEquipState().state;
  assert.equal(acquire(s, item({ atkBonus: 99999999 })).reason, 'INVALID_ITEM_STATS');
  assert.equal(acquire(s, item({ kind: 'accessory' })).reason, 'AMBIGUOUS_ACCESSORY_KIND');
  assert.equal(acquire(s, item({ kind: 'potion' })).reason, 'AMBIGUOUS_POTION_KIND');
  assert.equal(stepEquip(s, { action: 'acquire', item: item() }).ok, false);
  serial += 1;
  assert.equal(stepEquip(s, {
    action: 'acquire', item: item(),
    hostReceipt: {
      id: 'receipt-x', kind: 'item_acquire', serial,
      uid: 'uid-1', itemId: 'iron_sword', atkBonus: 999, defBonus: 0,
    },
  }).reason, 'HOST_RECEIPT_MISMATCH');
  const dupInitial = item({
    uid: 'uid-cloth-2', id: 'cloth_pants', kind: 'pants', nameKo: '천 바지',
    atkBonus: 0, defBonus: 1, visualId: 'pants_cloth_pants',
  });
  assert.equal(acquire(s, dupInitial).reason, 'DUPLICATE_INITIAL_GRANT_ITEM');
});

test('초기 3종 unequip/swap만 동작, totals·visuals 동기', () => {
  const s = createEquipState().state;
  const r1 = stepEquip(s, { action: 'unequip', slot: 'pants' });
  assert.equal(r1.ok, true);
  assert.equal(r1.state.equipped.pants, null);
  assert.equal(r1.state.bag[0].id, 'cloth_pants');
  assert.equal(r1.state.totalDef, 3);
  assert.equal(r1.state.visuals.pants, null);
  assert.ok(r1.events.includes('SYNC_STATS_AND_VISUALS'));
  const r2 = stepEquip(r1.state, { action: 'swap_from_bag', bagIndex: 0 });
  assert.equal(r2.state.equipped.pants.id, 'cloth_pants');
  assert.equal(r2.state.totalDef, 4);
  assert.equal(stepEquip(r2.state, { action: 'unequip', slot: 'weapon' }).reason,
    'SLOT_ALREADY_EMPTY');
  assert.equal(stepEquip(r2.state, { action: 'unequip', slot: 'cape' }).reason,
    'UNKNOWN_SLOT');
  assert.equal(stepEquip(r2.state, { action: 'unequip', slot: '__proto__' }).reason,
    'UNKNOWN_SLOT');
});

test('위조 state: 초기 3종 외 아이템/receipt 원장 위조/bag:null 거부', () => {
  const s = createEquipState().state;
  assert.equal(validateEquipState({ ...s, bag: null }).ok, false);
  assert.equal(validateEquipState({ ...s, totalAtk: 999999 }).ok, false);
  // made-up 아이템을 직접 심고 자칭 receipt 원장까지 맞춘 state도 거부.
  const forged = {
    ...s,
    equipped: { ...s.equipped, weapon: item({ uid: 'uid-made' }) },
    totalAtk: 10,
    visuals: { ...s.visuals, weapon: 'weapon_iron_sword' },
    consumedReceiptIds: ['receipt-forged'],
    lastHostSerial: 1,
  };
  assert.equal(validateEquipState(forged).ok, false);
  assert.equal(stepEquip(forged, { action: 'unequip', slot: 'armor' }).ok, false);
  // 초기 아이템 스탯 위조도 거부.
  assert.equal(validateEquipState({
    ...s,
    equipped: { ...s.equipped, boots: { ...s.equipped.boots, defBonus: 99 } },
    totalDef: 102,
  }).ok, false);
});

test('getter/던지는 Proxy/revoked Proxy fail-closed', () => {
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
});
