import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MODULE_VERSION,
  MODULE_META,
  CANONICAL_CLASSES,
  CANONICAL_EQUIPMENT_SLOTS,
  CANONICAL_CONSUMABLE_SLOTS,
  CANONICAL_SLOT_MAP,
  DUAL_WIELD_ALLOWED_CLASSES,
  WEAPON_CATEGORIES,
  CANONICAL_ITEM_ADAPTERS,
  createWeaponPairingState,
  equipItem,
  unequipSlot,
  getPairingStatus,
  isAccessorySlot,
  isAccessory3dAttached,
  getWeaponCategorySpec,
  adaptCanonicalGameItem,
} from '../ai_weapon_pairing_rules_v1.js';

function forgedItem(id, category, slot, uid = null) {
  return { id, uid, category, slot, verified: false };
}

test('meta/version/classes: v1.1.0, unverified, unapplied, host unconnected, no assassin', () => {
  assert.equal(MODULE_VERSION, '1.1.0');
  assert.equal(MODULE_META.version, '1.1.0');
  assert.equal(MODULE_META.verified, false);
  assert.equal(MODULE_META.applied, false);
  assert.equal(MODULE_META.hostConnected, false);
  assert.equal(MODULE_META.hostIntegration, 'unconnected');
  assert.deepEqual([...CANONICAL_CLASSES], ['warrior', 'mage', 'rogue', 'ranger']);
  assert.deepEqual([...DUAL_WIELD_ALLOWED_CLASSES], ['rogue']);

  const s = createWeaponPairingState({ classId: 'ranger' });
  assert.equal(s.ok, true);
  assert.equal(s.version, '1.1.0');
  assert.equal(s.verified, false);
  assert.equal(s.applied, false);
  assert.equal(s.meta.hostConnected, false);
});

test('canonical 12+2 slot map: managed subset explicit, unmanaged slots fail closed', () => {
  assert.deepEqual([...CANONICAL_EQUIPMENT_SLOTS], [
    'helm', 'cloak', 'armor', 'pants', 'gloves', 'boots',
    'weapon', 'offhand', 'belt', 'amulet', 'ring1', 'ring2',
  ]);
  assert.deepEqual([...CANONICAL_CONSUMABLE_SLOTS], ['potion_hp', 'potion_mp']);
  for (const slot of ['weapon', 'offhand', 'ring1', 'ring2', 'amulet', 'belt']) {
    assert.equal(CANONICAL_SLOT_MAP[slot].managedByModule, true, slot);
  }
  for (const slot of ['helm', 'cloak', 'armor', 'pants', 'gloves', 'boots', 'potion_hp', 'potion_mp']) {
    assert.equal(CANONICAL_SLOT_MAP[slot].managedByModule, false, slot);
  }

  const s = createWeaponPairingState({ classId: 'warrior' });
  for (const slot of ['helm', 'potion_hp', 'potion_mp']) {
    const r = equipItem(s, { id: 'x1', category: 'helm', slot });
    assert.equal(r.ok, false, slot);
    assert.equal(r.reason, 'UNMANAGED_CANONICAL_SLOT', slot);
    assert.equal(unequipSlot(s, slot).reason, 'UNMANAGED_CANONICAL_SLOT', slot);
  }
  assert.equal(equipItem(s, { id: 'x1', category: 'ring', slot: 'earring' }).reason, 'UNKNOWN_SLOT');
  assert.equal(unequipSlot(s, 'earring').reason, 'UNKNOWN_SLOT');

  // Accessory 3D policy unchanged: accessories false, everything else null.
  for (const slot of ['ring1', 'ring2', 'amulet', 'belt']) {
    assert.equal(isAccessorySlot(slot), true);
    assert.equal(isAccessory3dAttached(slot), false);
  }
  for (const slot of ['helm', 'weapon', 'bogus', '', null, 42]) {
    assert.equal(isAccessory3dAttached(slot), null);
  }
});

test('create state: no silent defaults, assassin/getter/proxy/array rejected', () => {
  assert.equal(createWeaponPairingState().ok, false);
  assert.equal(createWeaponPairingState({}).ok, false);
  assert.equal(createWeaponPairingState({ classId: 'assassin' }).reason, 'NON_CANONICAL_CLASS');
  assert.equal(createWeaponPairingState({ classId: 'paladin' }).ok, false);
  assert.equal(createWeaponPairingState({ classId: 42 }).ok, false);
  assert.equal(createWeaponPairingState({ classId: 'warrior', extra: 1 }).ok, false);
  assert.equal(createWeaponPairingState(null).ok, false);
  assert.equal(createWeaponPairingState(['warrior']).ok, false);

  let getterCalled = false;
  const withGetter = {};
  Object.defineProperty(withGetter, 'classId', {
    enumerable: true,
    get() { getterCalled = true; return 'warrior'; },
  });
  assert.equal(createWeaponPairingState(withGetter).reason, 'ACCESSOR_PROPERTY_FORBIDDEN');
  assert.equal(getterCalled, false);

  const hostile = new Proxy({}, {
    getPrototypeOf() { throw new Error('trap'); },
  });
  assert.equal(createWeaponPairingState(hostile).ok, false);
});

test('identity ledger: same id/UID cannot occupy ring1+ring2 or move; receipts name returns', () => {
  let s = createWeaponPairingState({ classId: 'warrior' });
  const r1 = equipItem(s, { id: 'ring-a', uid: 'uid-1', category: 'ring', slot: 'ring1', verified: true, ownershipVerified: true });
  assert.equal(r1.ok, true);
  // Self-claimed ownership is never trusted.
  assert.equal(r1.verified, false);
  assert.equal(r1.ownershipVerified, false);
  assert.equal(r1.state.slots.ring1.verified, false);
  assert.deepEqual(r1.returnedItems, []);
  s = r1.state;

  // Same id into ring2 (a move) is rejected.
  const move = equipItem(s, { id: 'ring-a', uid: 'uid-9', category: 'ring', slot: 'ring2' });
  assert.equal(move.ok, false);
  assert.equal(move.reason, 'DUPLICATE_ITEM_IDENTITY');
  assert.equal(move.duplicateSlot, 'ring1');
  assert.equal(move.state.slots.ring2, null);

  // Same UID under a different id is rejected too.
  const dupUid = equipItem(s, { id: 'ring-b', uid: 'uid-1', category: 'ring', slot: 'ring2' });
  assert.equal(dupUid.ok, false);
  assert.equal(dupUid.reason, 'DUPLICATE_ITEM_IDENTITY');
  assert.equal(dupUid.duplicateIdentityType, 'uid');

  // Re-equipping into its own slot is also a duplicate, not a move.
  assert.equal(equipItem(s, { id: 'ring-a', category: 'ring', slot: 'ring1' }).ok, false);

  // A distinct ring replaces ring1 and the receipt returns the old one.
  const replaced = equipItem(s, { id: 'ring-c', uid: 'uid-3', category: 'ring', slot: 'ring1' });
  assert.equal(replaced.ok, true);
  assert.equal(replaced.returnedItems.length, 1);
  assert.equal(replaced.returnedItems[0].id, 'ring-a');
  assert.equal(replaced.receipt.returnedItems[0].uid, 'uid-1');
  assert.equal(replaced.receipt.ownershipVerified, false);
  s = replaced.state;

  // Unequip returns the removed item in the receipt.
  const un = unequipSlot(s, 'ring1');
  assert.equal(un.ok, true);
  assert.equal(un.removedItem.id, 'ring-c');
  assert.equal(un.receipt.returnedItems[0].id, 'ring-c');
  assert.equal(un.state.slots.ring1, null);
});

test('spellbook: empty main rejected, wand removal returns wand + spellbook', () => {
  let s = createWeaponPairingState({ classId: 'mage' });
  const orphan = equipItem(s, { id: 'book1', category: 'spellbook', slot: 'offhand' });
  assert.equal(orphan.ok, false);
  assert.equal(orphan.reason, 'SPELLBOOK_REQUIRES_WAND');

  s = equipItem(s, { id: 'wand1', category: 'wand', slot: 'weapon' }).state;
  const book = equipItem(s, { id: 'book1', category: 'spellbook', slot: 'offhand' });
  assert.equal(book.ok, true);
  s = book.state;
  assert.equal(getPairingStatus(s).pairingType, 'wand_spellbook_set');

  const un = unequipSlot(s, 'weapon');
  assert.equal(un.ok, true);
  assert.equal(un.state.slots.weapon, null);
  assert.equal(un.state.slots.offhand, null);
  assert.deepEqual(un.returnedItems.map((i) => i.id), ['wand1', 'book1']);
  assert.deepEqual([...un.autoClearedSlots], ['offhand']);

  // Replacing the wand with a sword also returns wand + spellbook.
  const swapped = equipItem(s, { id: 'sw1', category: 'one_hand_sword', slot: 'weapon' });
  assert.equal(swapped.ok, true);
  assert.equal(swapped.state.slots.offhand, null);
  assert.deepEqual(swapped.receipt.returnedItems.map((i) => i.id), ['wand1', 'book1']);
});

test('e_grimoire canonical mapping: main-hand grimoire, generic spellbook stays offhand-only', () => {
  assert.equal(CANONICAL_ITEM_ADAPTERS.e_grimoire.canonicalSlot, 'weapon');
  assert.equal(CANONICAL_ITEM_ADAPTERS.e_grimoire.moduleCategory, 'spellbook');
  assert.equal(CANONICAL_ITEM_ADAPTERS.e_grimoire.requiresWand, false);
  assert.equal(WEAPON_CATEGORIES.spellbook.offhandOnly, true);
  assert.deepEqual([...WEAPON_CATEGORIES.spellbook.allowedSlots], ['offhand']);

  const adapted = adaptCanonicalGameItem({ id: 'e_grimoire', slot: 'weapon', uid: 'uid-g' });
  assert.equal(adapted.ok, true);
  assert.equal(adapted.item.category, 'spellbook');
  assert.equal(adapted.item.slot, 'weapon');
  assert.equal(adapted.verified, false);
  assert.equal(adaptCanonicalGameItem({ id: 'e_grimoire', slot: 'offhand' }).reason, 'CANONICAL_SLOT_MISMATCH');
  assert.equal(adaptCanonicalGameItem({ id: 'unknown-item', slot: 'weapon' }).ok, false);

  let s = createWeaponPairingState({ classId: 'mage' });
  const grim = equipItem(s, adapted.item);
  assert.equal(grim.ok, true);
  s = grim.state;
  assert.equal(getPairingStatus(s).pairingType, 'grimoire_mainhand');

  // A generic spellbook still cannot take the weapon slot, and the
  // canonical grimoire cannot be forced into the offhand.
  const fresh = createWeaponPairingState({ classId: 'mage' });
  assert.equal(equipItem(fresh, { id: 'book1', category: 'spellbook', slot: 'weapon' }).reason, 'SPELLBOOK_OFFHAND_ONLY');
  assert.equal(equipItem(fresh, { id: 'e_grimoire', category: 'spellbook', slot: 'offhand' }).reason, 'CANONICAL_SLOT_MISMATCH');
});

test('single dagger: wpn-dagger category, main-hand only, offhand dagger forbidden', () => {
  assert.equal(WEAPON_CATEGORIES.single_dagger.canonicalItemId, 'wpn-dagger');
  assert.equal(WEAPON_CATEGORIES.single_dagger.heirloomClass, 'rogue');
  assert.equal(WEAPON_CATEGORIES.single_dagger.offhandAllowed, false);
  assert.equal(getWeaponCategorySpec('dagger').id, 'single_dagger');

  const adapted = adaptCanonicalGameItem({ id: 'wpn-dagger', slot: 'weapon' });
  assert.equal(adapted.ok, true);
  assert.equal(adapted.item.category, 'single_dagger');

  let s = createWeaponPairingState({ classId: 'rogue' });
  const dagger = equipItem(s, adapted.item);
  assert.equal(dagger.ok, true);
  s = dagger.state;
  assert.equal(getPairingStatus(s).pairingType, 'single_dagger_only');
  assert.equal(equipItem(s, { id: 'd2', category: 'single_dagger', slot: 'offhand' }).reason, 'SINGLE_DAGGER_OFFHAND_FORBIDDEN');
  assert.equal(equipItem(s, { id: 'd3', category: 'dagger', slot: 'offhand' }).reason, 'SINGLE_DAGGER_OFFHAND_FORBIDDEN');

  const withShield = equipItem(s, { id: 'sh1', category: 'shield', slot: 'offhand' });
  assert.equal(withShield.ok, true);
  assert.equal(getPairingStatus(withShield.state).pairingType, 'dagger_and_shield');
});

test('auto-clear receipts: two-hand and dual wield return replaced weapon + offhand', () => {
  let s = createWeaponPairingState({ classId: 'warrior' });
  s = equipItem(s, { id: 'sw1', category: 'one_hand_sword', slot: 'weapon' }).state;
  s = equipItem(s, { id: 'sh1', category: 'shield', slot: 'offhand' }).state;
  const twoHand = equipItem(s, { id: 'gs1', category: 'two_hand_greatsword', slot: 'weapon' });
  assert.equal(twoHand.ok, true);
  assert.equal(twoHand.offhandLocked, true);
  assert.deepEqual(twoHand.returnedItems.map((i) => i.id), ['sw1', 'sh1']);
  assert.equal(equipItem(twoHand.state, { id: 'sh2', category: 'shield', slot: 'offhand' }).reason, 'OFFHAND_LOCKED');

  let rogue = createWeaponPairingState({ classId: 'rogue' });
  rogue = equipItem(rogue, { id: 'wpn-dagger', category: 'single_dagger', slot: 'weapon' }).state;
  rogue = equipItem(rogue, { id: 'sh1', category: 'shield', slot: 'offhand' }).state;
  const dual = equipItem(rogue, { id: 'ds1', category: 'dual_swords', slot: 'weapon' });
  assert.equal(dual.ok, true);
  assert.deepEqual(dual.receipt.returnedItems.map((i) => i.id), ['wpn-dagger', 'sh1']);

  // Dual wield stays rogue-only for every other canonical class.
  for (const classId of ['warrior', 'mage', 'ranger']) {
    const st = createWeaponPairingState({ classId });
    assert.equal(equipItem(st, { id: 'ds1', category: 'dual_swords', slot: 'weapon' }).reason, 'DUAL_WIELD_CLASS_RESTRICTED');
    assert.equal(equipItem(st, { id: 'dd1', category: 'dual_daggers', slot: 'weapon' }).reason, 'DUAL_WIELD_CLASS_RESTRICTED');
  }
});

test('forged saved state is re-derived and rejected', () => {
  const warrior = createWeaponPairingState({ classId: 'warrior' });
  const rogue = createWeaponPairingState({ classId: 'rogue' });
  const mage = createWeaponPairingState({ classId: 'mage' });

  // Two-hand weapon with offhandLocked:false (derived value not trusted).
  const forgedLock = {
    ...warrior,
    slots: { ...warrior.slots, weapon: forgedItem('gs1', 'two_hand_greatsword', 'weapon') },
    offhandLocked: false,
    offhandLockReason: null,
  };
  assert.equal(getPairingStatus(forgedLock).reason, 'DERIVED_STATE_MISMATCH');
  assert.equal(equipItem(forgedLock, { id: 'sh1', category: 'shield', slot: 'offhand' }).ok, false);

  // Warrior holding dual swords.
  const forgedDual = {
    ...warrior,
    slots: { ...warrior.slots, weapon: forgedItem('ds1', 'dual_swords', 'weapon') },
    offhandLocked: true,
    offhandLockReason: 'DUAL_WIELD_OCCUPIES_BOTH_HANDS',
  };
  assert.equal(getPairingStatus(forgedDual).reason, 'DUAL_WIELD_CLASS_RESTRICTED');

  // Shield in the weapon slot / one-hand sword in the offhand slot.
  const shieldMain = {
    ...warrior,
    slots: { ...warrior.slots, weapon: forgedItem('sh1', 'shield', 'weapon') },
  };
  assert.equal(getPairingStatus(shieldMain).reason, 'INVALID_SLOT_FOR_CATEGORY');
  const swordOff = {
    ...warrior,
    slots: {
      ...warrior.slots,
      weapon: forgedItem('sw1', 'one_hand_sword', 'weapon'),
      offhand: forgedItem('sw2', 'one_hand_sword', 'offhand'),
    },
  };
  assert.equal(getPairingStatus(swordOff).reason, 'DUAL_ONE_HAND_SWORD_FORBIDDEN');

  // Assassin class, old version, forged verification, unmanaged slot,
  // duplicate rings, orphaned spellbook, dagger in offhand.
  assert.equal(getPairingStatus({ ...rogue, classId: 'assassin' }).reason, 'NON_CANONICAL_CLASS');
  assert.equal(getPairingStatus({ ...warrior, version: '1.0.0' }).reason, 'VERSION_MISMATCH');
  assert.equal(getPairingStatus({ ...warrior, verified: true }).ok, false);
  assert.equal(getPairingStatus({ ...warrior, meta: { ...warrior.meta, verified: true } }).ok, false);
  assert.equal(
    getPairingStatus({ ...warrior, slots: { ...warrior.slots, helm: null } }).reason,
    'UNMANAGED_CANONICAL_SLOT',
  );
  const dupRings = {
    ...warrior,
    slots: {
      ...warrior.slots,
      ring1: forgedItem('ring-a', 'ring', 'ring1', 'uid-1'),
      ring2: forgedItem('ring-a', 'ring', 'ring2', 'uid-2'),
    },
  };
  assert.equal(getPairingStatus(dupRings).reason, 'DUPLICATE_ITEM_IDENTITY');
  const orphanBook = {
    ...mage,
    slots: { ...mage.slots, offhand: forgedItem('book1', 'spellbook', 'offhand') },
  };
  assert.equal(getPairingStatus(orphanBook).reason, 'SPELLBOOK_REQUIRES_WAND');
  const daggerOff = {
    ...rogue,
    slots: {
      ...rogue.slots,
      weapon: forgedItem('wpn-dagger', 'single_dagger', 'weapon'),
      offhand: forgedItem('d2', 'single_dagger', 'offhand'),
    },
  };
  assert.equal(getPairingStatus(daggerOff).reason, 'SINGLE_DAGGER_OFFHAND_FORBIDDEN');
});

test('hostile inputs fail closed without throwing: proxy, revoked proxy, arrays, getters', () => {
  const s = createWeaponPairingState({ classId: 'warrior' });
  const item = { id: 'sw1', category: 'one_hand_sword', slot: 'weapon' };

  const hostile = new Proxy({}, {
    getPrototypeOf() { throw new Error('trap'); },
  });
  assert.equal(equipItem(s, hostile).ok, false);
  assert.equal(equipItem(hostile, item).ok, false);
  assert.equal(unequipSlot(s, hostile).ok, false);
  assert.equal(getPairingStatus(hostile).ok, false);
  assert.equal(adaptCanonicalGameItem(hostile).ok, false);
  assert.equal(isAccessory3dAttached(hostile), null);
  assert.equal(getWeaponCategorySpec(hostile), null);

  const revocable = Proxy.revocable({}, {});
  revocable.revoke();
  assert.equal(equipItem(s, revocable.proxy).ok, false);
  assert.equal(getPairingStatus(revocable.proxy).ok, false);
  assert.equal(createWeaponPairingState(revocable.proxy).ok, false);

  // Array inputs are snapshotted via own data descriptors: holes, custom
  // iterators, and element getters are rejected without being invoked.
  assert.equal(equipItem(s, ['sw1']).ok, false);
  assert.equal(equipItem(s, new Array(2)).reason, 'ARRAY_HOLE_FORBIDDEN');
  let iteratorCalled = false;
  const customIterator = ['sw1'];
  Object.defineProperty(customIterator, Symbol.iterator, {
    value: function* gen() { iteratorCalled = true; yield 'evil'; },
  });
  assert.equal(equipItem(s, customIterator).ok, false);
  assert.equal(iteratorCalled, false);
  let elementGetterCalled = false;
  const getterArray = [];
  Object.defineProperty(getterArray, '0', {
    enumerable: true,
    get() { elementGetterCalled = true; return 'evil'; },
  });
  getterArray.length = 1;
  assert.equal(equipItem(s, getterArray).reason, 'ACCESSOR_PROPERTY_FORBIDDEN');
  assert.equal(elementGetterCalled, false);
  assert.equal(getPairingStatus(['warrior']).ok, false);
  assert.equal(unequipSlot(s, ['ring1']).ok, false);

  let itemGetterCalled = false;
  const getterItem = { category: 'one_hand_sword', slot: 'weapon' };
  Object.defineProperty(getterItem, 'id', {
    enumerable: true,
    get() { itemGetterCalled = true; return 'evil'; },
  });
  assert.equal(equipItem(s, getterItem).reason, 'ACCESSOR_PROPERTY_FORBIDDEN');
  assert.equal(itemGetterCalled, false);

  // Missing fields are rejected, never silently defaulted.
  assert.equal(equipItem(s, { id: 'sw1', category: 'one_hand_sword' }).ok, false);
  assert.equal(equipItem(s, { category: 'one_hand_sword', slot: 'weapon' }).ok, false);
  assert.equal(equipItem(s, { id: 'sw1', slot: 'weapon' }).ok, false);
});
