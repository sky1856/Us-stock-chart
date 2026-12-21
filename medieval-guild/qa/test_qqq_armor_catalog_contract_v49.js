// QQQ5 계약 QA (Node). 모듈 QA일 뿐 본편 통합·실기기 검증 아님.
import assert from 'node:assert/strict';
import {
  VERIFICATION_LEVELS, CLASSES, REJECTED_CLASSES, GRADES, SLOT_CONTRACTS,
  ARMOR_ITEM_TOTAL, EXPECTED_MODULES, EXPECTED_WEAPONS, EXPECTED_BAG_SYNC,
  validateQqqManifest, validateArmorCatalog, validateWeaponPackMapping,
  validateBagSyncMapping, planEquipMapping, planQqqContract, planQqqGate,
} from '../src/rpg/qqq_armor_catalog_contract_v49.js';

let n = 0;
const t = (name, fn) => { fn(); n += 1; };
const clone = (v) => JSON.parse(JSON.stringify(v));

const manifest = () => EXPECTED_MODULES.map((x) => ({ ...x }));
const armorItems = () => {
  const out = [];
  for (const slot of ['helm', 'armor', 'shield', 'gloves', 'boots']) {
    const c = SLOT_CONTRACTS[slot];
    for (let i = 1; i <= c.count; i++) {
      out.push({
        id: `${slot}_item_${i}`, moduleId: c.moduleId, slot,
        sockets: [...c.sockets], grade: 'rare', classes: [...CLASSES],
        defense: 50, cosmeticOnly: false,
      });
    }
  }
  return out;
};
const weapons = () => EXPECTED_WEAPONS.map((w) => ({
  id: w.id, slot: 'weapon', hands: w.hands, socketPolicy: w.socketPolicy,
  suppressShield: w.suppressShield, sockets: [...w.sockets], classes: [...CLASSES],
}));
const bagSync = () => clone(EXPECTED_BAG_SYNC);
const contract = () => ({ manifest: manifest(), armorItems: armorItems(), weapons: weapons(), bagSync: bagSync() });

// --- 기대값 자체 ---
t('verification levels separated', () => assert.deepEqual({ ...VERIFICATION_LEVELS },
  { module: 'module-qa', integration: 'unverified', device: 'unverified' }));
t('four classes only', () => assert.deepEqual([...CLASSES], ['warrior', 'mage', 'rogue', 'ranger']));
t('archer paladin rejected list', () => assert.deepEqual([...REJECTED_CLASSES], ['archer', 'paladin']));
t('slot counts 6/6/6/4/4', () => assert.deepEqual(
  ['helm', 'armor', 'shield', 'gloves', 'boots'].map((s) => SLOT_CONTRACTS[s].count), [6, 6, 6, 4, 4]));
t('armor total 26', () => assert.equal(ARMOR_ITEM_TOTAL, 26));
t('cape cosmetic no saved slot', () => {
  assert.equal(SLOT_CONTRACTS.cape.cosmeticOnly, true);
  assert.equal(SLOT_CONTRACTS.cape.savedSlot, false);
  assert.equal(SLOT_CONTRACTS.cape.count, 0);
});
t('grade orders ascending caps ascending', () => {
  for (let i = 1; i < GRADES.length; i++) {
    assert.ok(GRADES[i].order > GRADES[i - 1].order);
    assert.ok(GRADES[i].defenseCap > GRADES[i - 1].defenseCap);
  }
});
t('slot sockets disjoint across armor slots', () => {
  const seen = new Set();
  for (const s of ['helm', 'armor', 'shield', 'gloves', 'boots', 'weapon', 'cape']) {
    for (const sock of SLOT_CONTRACTS[s].sockets) {
      assert.ok(!seen.has(sock), sock); seen.add(sock);
    }
  }
});
t('expected modules six with weapons pack and OOO4 files', () => {
  assert.equal(EXPECTED_MODULES.length, 6);
  assert.equal(EXPECTED_MODULES[4].file, 'items_3d_weapons_pack2.js');
  assert.equal(EXPECTED_MODULES[5].file, 'bag_field_3d_equip_sync_v49.js');
});

// --- 매니페스트 ---
t('manifest ok', () => assert.equal(validateQqqManifest(manifest()).ok, true));
t('manifest tampered filename rejected', () => {
  const m = manifest(); m[0].file = 'helmets.js';
  assert.equal(validateQqqManifest(m).reason, 'manifest-tampered');
});
t('manifest tampered count rejected', () => {
  const m = manifest(); m[3].count = 4;
  assert.equal(validateQqqManifest(m).ok, false);
});
t('manifest reordered rejected', () => {
  const m = manifest(); [m[0], m[1]] = [m[1], m[0]];
  assert.equal(validateQqqManifest(m).ok, false);
});
t('manifest missing module rejected', () => assert.equal(validateQqqManifest(manifest().slice(0, 5)).ok, false));
t('manifest extra module rejected', () => {
  const m = manifest(); m.push({ id: 'QQQ9', file: 'x.js', category: 'helm', count: 1 });
  assert.equal(validateQqqManifest(m).ok, false);
});
t('manifest extra key rejected', () => {
  const m = manifest(); m[0].note = 'hi';
  assert.equal(validateQqqManifest(m).ok, false);
});
t('manifest sparse rejected', () => assert.equal(validateQqqManifest(new Array(6)).ok, false));

// --- 카탈로그 ---
t('catalog ok counts', () => {
  const r = validateArmorCatalog(armorItems());
  assert.equal(r.ok, true); assert.equal(r.total, 26);
  assert.deepEqual({ ...r.counts }, { helm: 6, armor: 6, shield: 6, gloves: 4, boots: 4 });
});
t('catalog short rejected', () => assert.equal(validateArmorCatalog(armorItems().slice(0, 25)).ok, false));
t('catalog slot count skew rejected', () => {
  const c = armorItems(); c[0] = { ...c[0], id: 'boots_item_9', slot: 'boots', moduleId: 'QQQ4', sockets: [...SLOT_CONTRACTS.boots.sockets] };
  assert.equal(validateArmorCatalog(c).reason, 'slot-count');
});
t('duplicate item id rejected', () => {
  const c = armorItems(); c[1].id = c[0].id;
  assert.equal(validateArmorCatalog(c).reason, 'duplicate-item');
});
t('wrong module for slot rejected', () => {
  const c = armorItems(); c[0].moduleId = 'QQQ2';
  assert.equal(validateArmorCatalog(c).reason, 'module-mismatch');
});
t('socket mismatch rejected', () => {
  const c = armorItems(); c[0].sockets = ['L_ShieldSocket'];
  assert.equal(validateArmorCatalog(c).reason, 'socket-mismatch');
});
t('duplicate socket in item rejected', () => {
  const c = armorItems();
  const armor = c.find((x) => x.slot === 'armor');
  armor.sockets = ['L_PauldronSocket', 'L_PauldronSocket'];
  assert.equal(validateArmorCatalog(c).reason, 'duplicate-socket');
});
t('cape in catalog rejected', () => {
  const c = armorItems();
  c[0] = { id: 'cape_item_1', moduleId: 'QQQ1', slot: 'cape', sockets: ['CapeSocket'], grade: 'rare', classes: [...CLASSES], defense: 0, cosmeticOnly: true };
  assert.equal(validateArmorCatalog(c).reason, 'cape-in-catalog');
});
t('armor cosmeticOnly rejected', () => {
  const c = armorItems(); c[0].cosmeticOnly = true;
  assert.equal(validateArmorCatalog(c).reason, 'armor-cosmetic-only');
});
t('unknown grade rejected', () => {
  const c = armorItems(); c[0].grade = 'mythic';
  assert.equal(validateArmorCatalog(c).reason, 'grade-unknown');
});
t('defense over grade cap rejected', () => {
  const c = armorItems(); c[0].grade = 'common'; c[0].defense = 21;
  assert.equal(validateArmorCatalog(c).reason, 'defense-out-of-range');
});
t('huge defense rejected', () => {
  const c = armorItems(); c[0].defense = 1e12;
  assert.equal(validateArmorCatalog(c).ok, false);
});
t('negative defense rejected', () => {
  const c = armorItems(); c[0].defense = -1;
  assert.equal(validateArmorCatalog(c).ok, false);
});
t('archer in classes rejected', () => {
  const c = armorItems(); c[0].classes = ['archer'];
  assert.equal(validateArmorCatalog(c).reason, 'class-rejected');
});
t('paladin in classes rejected', () => {
  const c = armorItems(); c[0].classes = ['warrior', 'paladin'];
  assert.equal(validateArmorCatalog(c).reason, 'class-rejected');
});
t('duplicate class rejected', () => {
  const c = armorItems(); c[0].classes = ['warrior', 'warrior'];
  assert.equal(validateArmorCatalog(c).reason, 'duplicate-class');
});
t('empty classes rejected', () => {
  const c = armorItems(); c[0].classes = [];
  assert.equal(validateArmorCatalog(c).ok, false);
});
t('bad item id rejected', () => {
  const c = armorItems(); c[0].id = 'Helm Item!';
  assert.equal(validateArmorCatalog(c).reason, 'item-id');
});

// --- 무기팩 매핑 ---
t('weapons ok', () => {
  const r = validateWeaponPackMapping(weapons());
  assert.equal(r.ok, true); assert.equal(r.total, 6);
});
t('weapons order independent', () => assert.equal(validateWeaponPackMapping(weapons().reverse()).ok, true));
t('weapon tampered policy rejected', () => {
  const w = weapons(); w[0].socketPolicy = 'single_hand_main';
  assert.equal(validateWeaponPackMapping(w).reason, 'weapon-tampered');
});
t('weapon suppressShield tamper rejected', () => {
  const w = weapons(); w.find((x) => x.id === 'blood_pact_twin_swords').suppressShield = false;
  assert.equal(validateWeaponPackMapping(w).ok, false);
});
t('twin swords missing offhand socket rejected', () => {
  const w = weapons(); w.find((x) => x.id === 'blood_pact_twin_swords').sockets = ['R_SwordSocket'];
  assert.equal(validateWeaponPackMapping(w).ok, false);
});
t('duplicate weapon rejected', () => {
  const w = weapons(); w[1] = { ...w[0] };
  assert.equal(validateWeaponPackMapping(w).reason, 'duplicate-weapon');
});
t('unknown weapon rejected', () => {
  const w = weapons(); w[0].id = 'unknown_blade';
  assert.equal(validateWeaponPackMapping(w).reason, 'weapon-missing');
});
t('weapon archer class rejected', () => {
  const w = weapons(); w[0].classes = ['archer'];
  assert.equal(validateWeaponPackMapping(w).reason, 'class-rejected');
});

// --- OOO4 가방 동기화 ---
t('bag sync ok', () => assert.equal(validateBagSyncMapping(bagSync()).ok, true));
t('bag sync cape saved slot tamper rejected', () => {
  const b = bagSync(); b.capeSavedSlot = true;
  assert.equal(validateBagSyncMapping(b).reason, 'bag-sync-tampered');
});
t('bag sync missing target rejected', () => {
  const b = bagSync(); b.syncTargets = ['bag3d', 'town3d'];
  assert.equal(validateBagSyncMapping(b).ok, false);
});
t('bag sync slot tamper rejected', () => {
  const b = bagSync(); b.slots = [...b.slots, 'cape'];
  assert.equal(validateBagSyncMapping(b).ok, false);
});
t('bag sync atomic save tamper rejected', () => {
  const b = bagSync(); b.atomicSave = ['equipped'];
  assert.equal(validateBagSyncMapping(b).ok, false);
});

// --- 단일 장착 매핑 ---
const equip = (over = {}) => ({
  itemId: 'helm_item_1', slot: 'helm', sockets: ['HelmetSocket'],
  classId: 'warrior', classes: [...CLASSES], cosmeticOnly: false, defense: 50, ...over,
});
t('equip helm ok saved slot sync targets', () => {
  const r = planEquipMapping(equip());
  assert.equal(r.ok, true); assert.equal(r.savedSlot, true);
  assert.deepEqual([...r.syncTargets], ['bag3d', 'town3d', 'field3d']);
});
for (const classId of CLASSES) {
  t(`equip allowed class ${classId}`, () => assert.equal(planEquipMapping(equip({ classId })).ok, true));
}
t('equip archer rejected', () => assert.equal(planEquipMapping(equip({ classId: 'archer' })).reason, 'class-rejected'));
t('equip paladin rejected', () => assert.equal(planEquipMapping(equip({ classId: 'paladin' })).reason, 'class-rejected'));
t('equip class not allowed rejected', () => assert.equal(
  planEquipMapping(equip({ classId: 'mage', classes: ['warrior'] })).reason, 'class-not-allowed'));
t('equip cape cosmetic only ok no saved slot', () => {
  const r = planEquipMapping(equip({
    itemId: 'cape_item_1', slot: 'cape', sockets: ['CapeSocket'], cosmeticOnly: true, defense: 0,
  }));
  assert.equal(r.ok, true); assert.equal(r.cosmeticOnly, true); assert.equal(r.savedSlot, false);
});
t('equip cape with defense rejected', () => assert.equal(planEquipMapping(equip({
  itemId: 'cape_item_1', slot: 'cape', sockets: ['CapeSocket'], cosmeticOnly: true, defense: 10,
})).reason, 'cape-not-cosmetic-only'));
t('equip wrong socket rejected', () => assert.equal(
  planEquipMapping(equip({ sockets: ['L_ShieldSocket'] })).reason, 'socket-mismatch'));
t('equip huge defense rejected', () => assert.equal(
  planEquipMapping(equip({ defense: Number.MAX_SAFE_INTEGER })).ok, false));

// --- 통합 계약 ---
t('full contract ok', () => {
  const r = planQqqContract(contract());
  assert.equal(r.ok, true);
  assert.equal(r.armorTotal, 26); assert.equal(r.weaponTotal, 6); assert.equal(r.moduleCount, 6);
  assert.equal(r.verification.integration, 'unverified');
  assert.equal(r.verification.device, 'unverified');
});
t('full contract global duplicate id rejected', () => {
  const c = contract(); c.armorItems[0].id = 'hellfire_axe';
  assert.equal(planQqqContract(c).reason, 'duplicate-item-global');
});
t('full contract extra key rejected', () => {
  const c = contract(); c.extra = 1;
  assert.equal(planQqqContract(c).reason, 'input-shape');
});
t('full contract input not mutated', () => {
  const c = contract(); const before = JSON.stringify(c);
  planQqqContract(c);
  assert.equal(JSON.stringify(c), before);
});

// --- 오염 입력 fail-closed ---
t('getter not invoked', () => {
  let calls = 0; const o = {};
  Object.defineProperty(o, 'manifest', { enumerable: true, get() { calls += 1; throw new Error('x'); } });
  assert.equal(planQqqContract(o).ok, false); assert.equal(calls, 0);
});
t('prototype key rejected', () => {
  const c = contract();
  c.armorItems[0] = JSON.parse('{"__proto__":{"polluted":true}}');
  assert.equal(planQqqContract(c).ok, false);
  assert.equal({}.polluted, undefined);
});
t('constructor key rejected', () => {
  const b = bagSync(); b.constructor = 'x';
  assert.equal(validateBagSyncMapping(b).ok, false);
});
t('sparse armor array rejected', () => {
  const c = armorItems(); delete c[3];
  assert.equal(validateArmorCatalog(c).ok, false);
});
t('symbol key rejected', () => {
  const b = bagSync(); b[Symbol('s')] = 1;
  assert.equal(validateBagSyncMapping(b).ok, false);
});
t('non-enumerable extra key rejected', () => {
  const b = bagSync();
  Object.defineProperty(b, 'hidden', { enumerable: false, value: 1 });
  assert.equal(validateBagSyncMapping(b).ok, false);
});
t('class instance rejected', () => {
  class Fake {}
  assert.equal(validateBagSyncMapping(new Fake()).ok, false);
});
t('cycle rejected', () => {
  const b = bagSync(); b.self = b;
  assert.equal(validateBagSyncMapping(b).ok, false);
});
t('NaN rejected', () => {
  const c = armorItems(); c[0].defense = NaN;
  assert.equal(validateArmorCatalog(c).ok, false);
});
t('Infinity rejected', () => {
  const c = armorItems(); c[0].defense = Infinity;
  assert.equal(validateArmorCatalog(c).ok, false);
});
t('null and primitives rejected', () => {
  assert.equal(planQqqContract(null).ok, false);
  assert.equal(validateArmorCatalog('x').ok, false);
  assert.equal(validateQqqManifest(undefined).ok, false);
});

// --- 게이트 분리 ---
t('gate module only not release', () => {
  const r = planQqqGate({ moduleQaPassed: true, integrationVerified: false, deviceVerified: false });
  assert.equal(r.moduleReady, true);
  assert.equal(r.integrationReady, false);
  assert.equal(r.releaseReady, false);
});
t('gate integration without device not release', () => {
  const r = planQqqGate({ moduleQaPassed: true, integrationVerified: true, deviceVerified: false });
  assert.equal(r.integrationReady, true); assert.equal(r.releaseReady, false);
});
t('gate device alone does not pass', () => {
  const r = planQqqGate({ moduleQaPassed: false, integrationVerified: true, deviceVerified: true });
  assert.equal(r.moduleReady, false); assert.equal(r.releaseReady, false);
});
t('gate all verified release ready', () => assert.equal(
  planQqqGate({ moduleQaPassed: true, integrationVerified: true, deviceVerified: true }).releaseReady, true));
t('gate non-boolean rejected', () => assert.equal(
  planQqqGate({ moduleQaPassed: 'yes', integrationVerified: true, deviceVerified: true }).ok, false));

console.log(`PASS ${n}`);
