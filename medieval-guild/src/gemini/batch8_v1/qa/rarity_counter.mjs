// rarity_counter.mjs — DOT P1 counterexamples for ai_rarity_8tier_set_v1.js v1.1.0
// Local only. Run: node qa/rarity_counter.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MODULE_VERSION, RARITY_TIERS, VALID_EQUIP_SLOTS, POTION_SLOTS, SHARED_EQUIP_SPEC,
  CANONICAL_SET_PIECE_REGISTRY, HOST_INTEGRATION,
  getRarityTier, getGlassToken, isAccessory3dAttached, evaluateEquippedSets,
} from '../ai_rarity_8tier_set_v1.js';

const piece = (slot, uid) => {
  const def = Object.values(CANONICAL_SET_PIECE_REGISTRY).find((p) => p.slot === slot);
  return {
    uid, itemId: def.itemId, slot, rarityId: 'set',
    setId: def.setId, setPieceId: def.setPieceId,
  };
};
const ownedOf = (...items) => items.map(({
  uid, itemId, slot, rarityId, setId, setPieceId,
}) => ({ uid, itemId, slot, rarityId, setId, setPieceId }));
const zeroBonuses = (r) => {
  assert.equal(r.ok, false);
  assert.equal(r.bonuses.defBonus, 0);
  assert.equal(r.bonuses.maxHpPct, 0);
  assert.deepEqual(r.activeTierIds, []);
};

test('v1.1.0: 8 colours kept, epic canonical, heroic lookup-only alias', () => {
  assert.equal(MODULE_VERSION, '1.1.0');
  assert.deepEqual(RARITY_TIERS.map((t) => [t.id, t.hex]), [
    ['common', '#6B6B6B'], ['uncommon', '#C29B61'], ['rare', '#3B82F6'],
    ['epic', '#A855F7'], ['set', '#10D97E'], ['legendary', '#F5C542'],
    ['unique', '#FF6D1A'], ['mythic', '#E53935'],
  ]);
  assert.equal(getRarityTier('epic').tier.labelKo, '영웅');
  const alias = getRarityTier('heroic');
  assert.equal(alias.ok, true);
  assert.equal(alias.canonicalId, 'epic');
  assert.equal(alias.aliasUsed, 'heroic');
  assert.equal(getGlassToken('epic').hex, '#A855F7');
  assert.equal(getRarityTier('epic_fake').ok, false);
  assert.equal(HOST_INTEGRATION.verified, false);
});

test('slot contract: main 12 equipment + 2 potion, legacy/unknown fail closed', () => {
  assert.deepEqual([...VALID_EQUIP_SLOTS], [
    'helm', 'cape', 'armor', 'pants', 'gloves', 'boots',
    'weapon', 'offhand', 'belt', 'amulet', 'ring1', 'ring2',
  ]);
  assert.deepEqual([...POTION_SLOTS], ['potion_hp', 'potion_mp']);
  assert.equal(SHARED_EQUIP_SPEC.equipmentCount, 12);
  assert.equal(SHARED_EQUIP_SPEC.potionCount, 2);
  for (const slot of ['head', 'chest', 'hands', 'mainhand', 'shoulders', 'cloak', 'bogus', '']) {
    const r = evaluateEquippedSets({ [slot]: { uid: 'u1', itemId: 'x', rarityId: 'common' } });
    assert.equal(r.reason, 'UNKNOWN_SLOT', slot);
    zeroBonuses(r);
    assert.equal(isAccessory3dAttached(slot).ok, false, slot);
    assert.equal(isAccessory3dAttached(slot).attach3dVisual, false, slot);
  }
  assert.equal(evaluateEquippedSets({ potion_hp: null }).reason, 'POTION_SLOT_NOT_EQUIPMENT');
  assert.equal(isAccessory3dAttached('cape').attach3dVisual, true);
  assert.equal(isAccessory3dAttached('ring2').attach3dVisual, false);
  assert.equal(isAccessory3dAttached('potion_mp').attach3dVisual, false);
});

test('P1: common head/chest self-claimed setId gets no def+24 / HP+6%', () => {
  // Exact DOT counterexample shape (legacy slots + common rarity + setId claim).
  zeroBonuses(evaluateEquippedSets({
    head: { uid: 'u1', itemId: 'cloth_cap', rarityId: 'common', setId: 'arden_guardian', setPieceId: 'x' },
    chest: { uid: 'u2', itemId: 'cloth_tunic', rarityId: 'common', setId: 'arden_guardian', setPieceId: 'y' },
  }));
  // Same attack on canonical slots with arbitrary itemIds.
  const arbitrary = evaluateEquippedSets({
    helm: { uid: 'u1', itemId: 'cloth_cap', slot: 'helm', rarityId: 'common', setId: 'arden_guardian', setPieceId: 'arden_guardian_helm_piece' },
    armor: { uid: 'u2', itemId: 'cloth_tunic', slot: 'armor', rarityId: 'common', setId: 'arden_guardian', setPieceId: 'arden_guardian_armor_piece' },
  });
  assert.equal(arbitrary.reason, 'ARBITRARY_SET_PIECE_BLOCKED');
  zeroBonuses(arbitrary);
  // Canonical itemIds but downgraded to common rarity.
  const downgraded = evaluateEquippedSets({
    helm: { ...piece('helm', 'u1'), rarityId: 'common' },
    armor: { ...piece('armor', 'u2'), rarityId: 'common' },
  });
  assert.equal(downgraded.reason, 'SET_PIECE_RARITY_MISMATCH');
  zeroBonuses(downgraded);
  // Canonical pieces, correct claims, but no owned-instance snapshot at all.
  const noOwned = evaluateEquippedSets({
    helm: piece('helm', 'u1'), armor: piece('armor', 'u2'),
  });
  assert.equal(noOwned.reason, 'OWNED_INSTANCE_REGISTRY_REQUIRED');
  zeroBonuses(noOwned);
});

test('owned instance must match uid/itemId/slot/rarity/set piece field-for-field', () => {
  const helm = piece('helm', 'u1');
  const armor = piece('armor', 'u2');
  const equipped = { helm, armor };
  assert.equal(
    evaluateEquippedSets(equipped, { ownedInstances: ownedOf(helm) }).reason,
    'OWNED_INSTANCE_NOT_FOUND',
  );
  for (const mutate of [
    (o) => { o[0].itemId = 'arden_guardian_cape'; },
    (o) => { o[0].slot = 'cape'; },
    (o) => { o[0].rarityId = 'common'; },
    (o) => { o[0].setPieceId = 'arden_guardian_cape_piece'; },
    (o) => { o[0].setId = null; o[0].setPieceId = null; },
  ]) {
    const owned = ownedOf(helm, armor);
    mutate(owned);
    const r = evaluateEquippedSets(equipped, { ownedInstances: owned });
    assert.equal(r.ok, false);
    zeroBonuses(r);
  }
  // Matching snapshot: 2pc lights, but stays unverified (host not connected).
  const ok = evaluateEquippedSets(equipped, { ownedInstances: ownedOf(helm, armor) });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.activeTierIds, ['arden_2pc']);
  assert.equal(ok.bonuses.defBonus, 24);
  assert.equal(ok.bonuses.maxHpPct, 0.06);
  assert.equal(ok.verified, false);
  assert.equal(ok.hostVerified, false);
  assert.equal(ok.ownershipSource, 'caller_supplied_snapshot_unverified');
});

test('6 canonical pieces: cumulative bonuses, newly lit/deactivated', () => {
  const slots = ['helm', 'armor', 'pants', 'gloves', 'boots', 'cape'];
  const items = slots.map((s, i) => piece(s, `u${i + 1}`));
  const equipped = Object.fromEntries(items.map((it) => [it.slot, it]));
  const r6 = evaluateEquippedSets(equipped, {
    ownedInstances: ownedOf(...items),
    previousActiveTierIds: ['arden_2pc'],
  });
  assert.equal(r6.ok, true);
  assert.deepEqual(r6.activeTierIds, ['arden_2pc', 'arden_4pc', 'arden_6pc']);
  assert.deepEqual(r6.newlyLit, ['arden_4pc', 'arden_6pc']);
  assert.equal(r6.bonuses.defBonus, 136);
  assert.equal(r6.bonuses.atkBonus, 35);
  assert.equal(r6.bonuses.maxHpPct, 0.21);
  const back = evaluateEquippedSets(
    { helm: items[0] },
    { ownedInstances: ownedOf(items[0]), previousActiveTierIds: r6.activeTierIds },
  );
  assert.deepEqual(back.activeTierIds, []);
  assert.deepEqual([...back.newlyDeactivated].sort(), ['arden_2pc', 'arden_4pc', 'arden_6pc']);
  assert.equal(evaluateEquippedSets({}, {}).ok, true);
  assert.equal(evaluateEquippedSets({ helm: null }).bonuses.defBonus, 0);
});

test('duplicates blocked: uid, same set piece, duplicate owned uid/piece', () => {
  const helm = piece('helm', 'dup');
  const armor = piece('armor', 'dup');
  assert.equal(
    evaluateEquippedSets({ helm, armor }, { ownedInstances: ownedOf(helm) }).reason,
    'DUPLICATE_ITEM_UID',
  );
  // Same canonical piece claimed in a second slot under a fresh uid.
  const helm2 = piece('helm', 'u9');
  const r = evaluateEquippedSets(
    { helm: piece('helm', 'u1'), armor: { ...helm2, slot: 'armor' } },
    { ownedInstances: ownedOf(piece('helm', 'u1'), helm2) },
  );
  assert.equal(r.ok, false);
  zeroBonuses(r);
  // Owned snapshot itself carrying the same piece / uid twice.
  assert.equal(
    evaluateEquippedSets({ helm: piece('helm', 'u1') }, {
      ownedInstances: ownedOf(piece('helm', 'u1'), piece('helm', 'u2')),
    }).reason,
    'DUPLICATE_SET_PIECE',
  );
  assert.equal(
    evaluateEquippedSets({ helm: piece('helm', 'u1') }, {
      ownedInstances: ownedOf(piece('helm', 'u1'), piece('armor', 'u1')),
    }).reason,
    'DUPLICATE_OWNED_UID',
  );
});

test('arbitrary set claims, disguised pieces, accessory mismatch blocked', () => {
  const cases = [
    // set rarity without a canonical piece
    [{ weapon: { uid: 'u1', itemId: 'made_up_blade', slot: 'weapon', rarityId: 'set' } },
      'SET_RARITY_WITHOUT_CANONICAL_PIECE'],
    // canonical piece disguised as non-set
    [{ helm: { uid: 'u1', itemId: 'arden_guardian_helm', slot: 'helm', rarityId: 'set' } },
      'SET_PIECE_CLAIM_MISMATCH'],
    // unknown set id
    [{ helm: { uid: 'u1', itemId: 'x', slot: 'helm', rarityId: 'set', setId: 'fake_set', setPieceId: 'p' } },
      'UNKNOWN_SET_ID'],
    // set claim on a ring
    [{ ring1: { uid: 'u1', itemId: 'x', slot: 'ring1', rarityId: 'set', setId: 'arden_guardian', setPieceId: 'p', accessoryKind: 'ring' } },
      'ARBITRARY_SET_PIECE_BLOCKED'],
    // amulet kind in ring slot (amulet != ring)
    [{ ring1: { uid: 'u1', itemId: 'x', slot: 'ring1', rarityId: 'rare', accessoryKind: 'amulet' } },
      'ACCESSORY_SLOT_MISMATCH'],
    // heroic is not a canonical record rarity; records must say epic
    [{ weapon: { uid: 'u1', itemId: 'x', slot: 'weapon', rarityId: 'heroic' } },
      'UNKNOWN_RARITY_ID'],
    // unknown extra field / missing itemId
    [{ weapon: { uid: 'u1', itemId: 'x', slot: 'weapon', rarityId: 'epic', atkBonus: 1000 } },
      'UNKNOWN_ITEM_FIELD'],
    [{ weapon: { uid: 'u1', slot: 'weapon', rarityId: 'epic' } }, 'MISSING_ITEM_ID'],
  ];
  for (const [equipped, reason] of cases) {
    const r = evaluateEquippedSets(equipped, { ownedInstances: [] });
    assert.equal(r.reason, reason, JSON.stringify(equipped));
    zeroBonuses(r);
  }
  // Legit non-set epic weapon with matching owned record: ok, no set bonus.
  const sword = { uid: 'u1', itemId: 'knight_blade', slot: 'weapon', rarityId: 'epic' };
  const ok = evaluateEquippedSets({ weapon: sword }, { ownedInstances: ownedOf(sword) });
  assert.equal(ok.ok, true);
  assert.equal(ok.bonuses.defBonus, 0);
});

test('getter / Proxy / revoked / symbol / proto inputs fail closed, getters never run', () => {
  let getterCalls = 0;
  const withGetter = {};
  Object.defineProperty(withGetter, 'helm', {
    enumerable: true,
    get() { getterCalls += 1; return piece('helm', 'u1'); },
  });
  assert.equal(evaluateEquippedSets(withGetter).reason, 'ACCESSOR_NOT_ALLOWED');

  const itemGetter = { helm: { uid: 'u1', itemId: 'x', slot: 'helm' } };
  Object.defineProperty(itemGetter.helm, 'rarityId', {
    enumerable: true,
    get() { getterCalls += 1; return 'set'; },
  });
  assert.equal(evaluateEquippedSets(itemGetter).reason, 'ACCESSOR_NOT_ALLOWED');

  const optionsGetter = {};
  Object.defineProperty(optionsGetter, 'ownedInstances', {
    enumerable: true,
    get() { getterCalls += 1; return []; },
  });
  assert.equal(evaluateEquippedSets({}, optionsGetter).ok, false);
  assert.equal(getterCalls, 0);

  const throwing = new Proxy({}, {
    getPrototypeOf() { throw new Error('trap'); },
    ownKeys() { throw new Error('trap'); },
  });
  assert.equal(evaluateEquippedSets(throwing).ok, false);
  assert.equal(evaluateEquippedSets({ helm: throwing }).ok, false);
  assert.equal(evaluateEquippedSets({}, { ownedInstances: throwing }).ok, false);

  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.equal(evaluateEquippedSets(proxy).ok, false);
  assert.equal(evaluateEquippedSets({ helm: proxy }).ok, false);

  const symbolKeyed = { [Symbol('helm')]: piece('helm', 'u1') };
  assert.equal(evaluateEquippedSets(symbolKeyed).reason, 'SYMBOL_KEY_NOT_ALLOWED');

  const protoKeyed = JSON.parse('{"__proto__":{"uid":"u1"}}');
  assert.equal(evaluateEquippedSets(protoKeyed).ok, false);
  assert.equal({}.uid, undefined);

  // Sparse / accessor owned arrays and unknown previous tiers.
  assert.equal(evaluateEquippedSets({}, { ownedInstances: new Array(2) }).ok, false);
  assert.equal(
    evaluateEquippedSets({}, { previousActiveTierIds: ['arden_99pc'] }).reason,
    'UNKNOWN_PREVIOUS_TIER_ID',
  );
  assert.equal(evaluateEquippedSets(null).ok, false);
  assert.equal(evaluateEquippedSets([], {}).ok, false);
  assert.equal(evaluateEquippedSets({}, null).ok, false);
});

test('inputs not mutated, outputs frozen', () => {
  const helm = piece('helm', 'u1');
  const armor = piece('armor', 'u2');
  const equipped = { helm, armor };
  const owned = ownedOf(helm, armor);
  const before = JSON.stringify({ equipped, owned });
  const r = evaluateEquippedSets(equipped, { ownedInstances: owned });
  assert.equal(JSON.stringify({ equipped, owned }), before);
  assert.equal(Object.isFrozen(r), true);
  assert.equal(Object.isFrozen(r.bonuses), true);
  assert.equal(Object.isFrozen(CANONICAL_SET_PIECE_REGISTRY.arden_guardian_helm), true);
});
