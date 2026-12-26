import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MODULE_DIR = path.resolve(__dirname, '..');

import {
  createWeaponPairingState,
  equipItem,
  unequipSlot,
  getPairingStatus,
  isAccessory3dAttached,
} from '../ai_weapon_pairing_rules_v1.js';

import {
  createMercenarySquadState,
  hireMercenary,
  deployMercenary,
  dismissMercenary,
  evaluatePartySynergies,
  chargeUpkeepCycle,
} from '../ai_mercenary_squad_v1.js';

import {
  resolveGlbAttachments,
  listAllPairCategories,
} from '../ai_glb_pair_slot_map_v1.js';

import {
  createCraftingLedgerState,
  recordCargoDelta,
  craftTool,
  serializeLedger,
  deserializeLedger,
} from '../ai_act2_crafting_ledger_v1.js';

import {
  selectLodForAsset,
  evaluateSceneBudget,
} from '../ai_glb_lod_policy_v1.js';

const MODULE_FILES = [
  'ai_weapon_pairing_rules_v1.js',
  'ai_mercenary_squad_v1.js',
  'ai_glb_pair_slot_map_v1.js',
  'ai_act2_crafting_ledger_v1.js',
  'ai_glb_lod_policy_v1.js',
];

test('static purity audit: 0 imports, 0 Math.random, 0 external URLs, 0 require', () => {
  for (const file of MODULE_FILES) {
    const content = fs.readFileSync(path.join(MODULE_DIR, file), 'utf8');
    assert.equal(/\bimport\s+/.test(content), false, `${file} contains import`);
    assert.equal(/\brequire\s*\(/.test(content), false, `${file} contains require()`);
    assert.equal(/\bMath\.random\b/.test(content), false, `${file} contains Math.random`);
    assert.equal(/https?:\/\//i.test(content), false, `${file} contains external URL`);
  }
});

test('weapon pairing: 1h sword + shield allowed, dual 1h sword forbidden', () => {
  let s = createWeaponPairingState({ classId: 'warrior' });
  const r1 = equipItem(s, { id: 'sw1', category: 'one_hand_sword', slot: 'weapon' });
  assert.equal(r1.ok, true);
  s = r1.state;

  const rBad = equipItem(s, { id: 'sw2', category: 'one_hand_sword', slot: 'offhand' });
  assert.equal(rBad.ok, false);
  assert.equal(rBad.reason, 'DUAL_ONE_HAND_SWORD_FORBIDDEN');

  const r2 = equipItem(s, { id: 'sh1', category: 'shield', slot: 'offhand' });
  assert.equal(r2.ok, true);
  s = r2.state;
  assert.equal(getPairingStatus(s).pairingType, 'sword_and_shield');
});

test('weapon pairing: 2h weapon locks & clears offhand, dual wield rogue/assassin only', () => {
  let s = createWeaponPairingState({ classId: 'warrior' });
  s = equipItem(s, { id: 'sh1', category: 'shield', slot: 'offhand' }).state;
  const r2h = equipItem(s, { id: 'gs1', category: 'two_hand_greatsword', slot: 'weapon' });
  assert.equal(r2h.ok, true);
  assert.equal(r2h.offhandLocked, true);
  assert.equal(r2h.state.slots.offhand, null);

  const rOffLocked = equipItem(r2h.state, { id: 'sh2', category: 'shield', slot: 'offhand' });
  assert.equal(rOffLocked.ok, false);
  assert.equal(rOffLocked.reason, 'OFFHAND_LOCKED');

  const rDualWarrior = equipItem(s, { id: 'ds1', category: 'dual_swords', slot: 'weapon' });
  assert.equal(rDualWarrior.ok, false);
  assert.equal(rDualWarrior.reason, 'DUAL_WIELD_CLASS_RESTRICTED');

  let rState = createWeaponPairingState({ classId: 'rogue' });
  const rDualRogue = equipItem(rState, { id: 'ds1', category: 'dual_swords', slot: 'weapon' });
  assert.equal(rDualRogue.ok, true);
  assert.equal(rDualRogue.iconMode, 'crossed');
  assert.equal(rDualRogue.meshMode, 'single-clone');
  assert.equal(rDualRogue.occupiesBothHands, true);
});

test('weapon pairing: wand + spellbook set & accessory 3d visual false fail-closed', () => {
  let s = createWeaponPairingState({ classId: 'mage' });
  s = equipItem(s, { id: 'w1', category: 'wand', slot: 'weapon' }).state;
  const rSh = equipItem(s, { id: 'sh1', category: 'shield', slot: 'offhand' });
  assert.equal(rSh.ok, false);
  const rBook = equipItem(s, { id: 'b1', category: 'spellbook', slot: 'offhand' });
  assert.equal(rBook.ok, true);
  assert.equal(getPairingStatus(rBook.state).pairingType, 'wand_spellbook_set');

  for (const acc of ['ring1', 'ring2', 'amulet', 'belt']) {
    assert.equal(isAccessory3dAttached(acc), false);
  }
  assert.equal(isAccessory3dAttached('bogus'), null);
  assert.equal(isAccessory3dAttached(''), null);

  const accEquip = equipItem(rBook.state, { id: 'rg1', category: 'ring', slot: 'ring1' });
  assert.equal(accEquip.ok, true);
  assert.equal(accEquip.attach3dVisual, false);
  const un = unequipSlot(accEquip.state, 'ring1');
  assert.equal(un.ok, true);
  assert.equal(un.state.slots.ring1, null);
});

test('weapon pairing: getter/accessor fail-closed', () => {
  const s = createWeaponPairingState({ classId: 'warrior' });
  const badItem = {};
  let called = false;
  Object.defineProperty(badItem, 'id', {
    get() {
      called = true;
      return 'evil';
    },
    enumerable: true,
  });
  const res = equipItem(s, badItem);
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'ACCESSOR_PROPERTY_FORBIDDEN');
  assert.equal(called, false);
});

test('mercenary squad: hire, max 3 deploy, synergy, faceCovered default, upkeep dedup', () => {
  let s = createMercenarySquadState({ gold: 1000 });
  const h1 = hireMercenary(s, { id: 'm1', typeId: 'shield_warrior', txId: 'tx_h1' });
  assert.equal(h1.ok, true);
  assert.equal(h1.faceCovered, true);
  s = h1.state;
  assert.equal(hireMercenary(s, { id: 'm1b', typeId: 'shield_warrior', txId: 'tx_h1' }).reason, 'DUPLICATE_TX_ID');

  s = hireMercenary(s, { id: 'm2', typeId: 'healing_priest', txId: 'tx_h2' }).state;
  s = hireMercenary(s, { id: 'm3', typeId: 'longbow_archer', txId: 'tx_h3' }).state;
  // v1.1.0 (DOT 8090861929): 고용 자체도 최대 3명 — 4번째 고용 거부, tx 미소비.
  assert.equal(hireMercenary(s, { id: 'm4', typeId: 'fire_mage', txId: 'tx_h4' }).reason, 'HIRED_CAPACITY_FULL');

  s = deployMercenary(s, 'm1').state;
  s = deployMercenary(s, 'm2').state;
  s = deployMercenary(s, 'm3').state;
  assert.equal(deployMercenary(s, 'm4').reason, 'MERCENARY_NOT_HIRED');

  const syn = evaluatePartySynergies(s);
  assert.equal(syn.ok, true);
  assert.equal(syn.synergies.some((x) => x.id === 'frontline_bastion'), true);
  assert.equal(syn.synergies.some((x) => x.id === 'balanced_trio'), true);

  const pay1 = chargeUpkeepCycle(s, 'tx_up1');
  assert.equal(pay1.ok, true);
  assert.equal(pay1.discountPct, 10);
  assert.equal(chargeUpkeepCycle(pay1.state, 'tx_up1').reason, 'DUPLICATE_TX_ID');

  const dis = dismissMercenary(pay1.state, 'm3');
  assert.equal(dis.ok, true);
  assert.equal(dis.state.deployedIds.length, 2);
});

test('glb pair slot map: gloves/boots x-cut, dual_swords/daggers single-clone, single none', () => {
  assert.equal(listAllPairCategories().length >= 8, true);
  const g = resolveGlbAttachments({ category: 'gloves', sourceMeshId: 'iron_glove.glb' });
  assert.equal(g.ok, true);
  assert.equal(g.splitMode, 'x-cut');
  assert.equal(g.attachments.length, 2);

  const b = resolveGlbAttachments({ category: 'boots', sourceMeshId: 'leather_boot.glb' });
  assert.equal(b.ok, true);
  assert.equal(b.splitMode, 'x-cut');

  const ds = resolveGlbAttachments({ category: 'dual_swords', sourceMeshId: 'twin_blade.glb' });
  assert.equal(ds.ok, true);
  assert.equal(ds.splitMode, 'single-clone');
  assert.equal(ds.attachments[1].cloneFromSource, true);

  const hm = resolveGlbAttachments({ category: 'helm', sourceMeshId: 'knight_helm.glb' });
  assert.equal(hm.ok, true);
  assert.equal(hm.splitMode, 'none');

  assert.equal(resolveGlbAttachments({ category: 'unknown', sourceMeshId: 'x.glb' }).ok, false);
});

test('act2 crafting ledger: cargo delta, craft tool, insufficient material, dup tx, round-trip', () => {
  let s = createCraftingLedgerState({ gold: 200, cargo: { wood: 1, iron_ingot: 3 } });
  const failCraft = craftTool(s, { txId: 'tx_c1', toolId: 'pickaxe' });
  assert.equal(failCraft.ok, false);
  assert.equal(failCraft.reason, 'INSUFFICIENT_MATERIAL');
  assert.equal(failCraft.missingMaterial, 'wood');

  const addWood = recordCargoDelta(s, { txId: 'tx_in1', cargoId: 'wood', quantity: 5, direction: 'in' });
  assert.equal(addWood.ok, true);
  s = addWood.state;
  assert.equal(recordCargoDelta(s, { txId: 'tx_in1', cargoId: 'wood', quantity: 5, direction: 'in' }).reason, 'DUPLICATE_TX_ID');

  const okCraft = craftTool(s, { txId: 'tx_c2', toolId: 'pickaxe' });
  assert.equal(okCraft.ok, true);
  assert.equal(okCraft.state.tools.pickaxe, 1);
  assert.equal(craftTool(okCraft.state, { txId: 'tx_c2', toolId: 'pickaxe' }).reason, 'DUPLICATE_TX_ID');

  const ser = serializeLedger(okCraft.state);
  assert.equal(ser.ok, true);
  const deser = deserializeLedger(ser.payload);
  assert.equal(deser.ok, true);
  assert.deepEqual(deser.state, okCraft.state);
});

test('glb lod policy: act1 2k original, act2 armor lightweight, accessories 0 tris', () => {
  const a1 = selectLodForAsset({ sceneId: 'act1_small', assetCategory: 'armor', distanceMeters: 5 });
  assert.equal(a1.ok, true);
  assert.equal(a1.lodLevel, 'LOD0_ORIGINAL');
  assert.equal(a1.textureTier, '2k_original');

  const a2 = selectLodForAsset({ sceneId: 'act2_siege', assetCategory: 'armor', distanceMeters: 5 });
  assert.equal(a2.ok, true);
  assert.equal(a2.lodLevel, 'LOD2_LIGHTWEIGHT');
  assert.equal(a2.triangles < a1.triangles, true);

  for (const acc of ['ring1', 'ring2', 'amulet', 'belt']) {
    const r = selectLodForAsset({ sceneId: 'act2_siege', slotId: acc });
    assert.equal(r.ok, true);
    assert.equal(r.triangles, 0);
    assert.equal(r.attach3dVisual, false);
  }

  const budget = evaluateSceneBudget('act2_siege', [
    { assetCategory: 'armor', distanceMeters: 5 },
    { assetCategory: 'weapon', distanceMeters: 5 },
    { slotId: 'ring1' },
    { slotId: 'amulet' },
  ]);
  assert.equal(budget.ok, true);
  // v1.1.0 (DOT 8090861929): 추정 tris만으로 예산 확정 금지 — 실측 없으면 null.
  assert.equal(budget.withinBudget, null);
  assert.equal(budget.estimatedWithinBudget, true);
  assert.equal(budget.totalTris, 4200 + 3200);
});
