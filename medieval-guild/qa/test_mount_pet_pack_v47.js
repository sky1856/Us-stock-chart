import assert from 'node:assert';
import { CATALOG, MOUNTS, PETS, validateEntry, validateCatalog, getEntry, listEntries, planCollect, planMount, planPetEquip } from '../src/rpg/mount_pet_pack_v47.js';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
t('catalog', () => { assert.equal(validateCatalog().ok, true); assert.equal(MOUNTS.length, 12); assert.equal(PETS.length, 12); assert.equal(CATALOG.length, 24); });
t('named mounts', () => { for (const id of ['mount_warhorse', 'mount_silver_wolf', 'mount_frost_hawk']) assert.ok(getEntry(id)); });
t('list', () => { assert.equal(listEntries('pet').length, 12); assert.equal(listEntries('constructor').length, 0); assert.equal(getEntry('constructor'), null); });
t('grade caps', () => {
  const m = { ...MOUNTS[0], speedPct: 21 }; assert.equal(validateEntry(m).ok, false);
  const p = { ...PETS[0], bonus: { stat: 'attack', bonusPct: 2 } }; assert.equal(validateEntry(p).ok, false);
  const p2 = { ...PETS[0], speedPct: 10 }; assert.equal(validateEntry(p2).ok, false);
});
t('huge/mobile', () => {
  assert.equal(validateEntry({ ...MOUNTS[0], priceSilver: 1e250 }).ok, false);
  assert.equal(validateEntry({ ...MOUNTS[0], render: { trisDesktop: 100, trisMobile: 500, meshes: 3 } }).ok, false);
  assert.equal(validateEntry({ ...MOUNTS[0], nameKo: 123 }).ok, false);
  assert.equal(validateEntry({ ...MOUNTS[0], source: 'constructor' }).ok, false);
});
t('getter not called', () => {
  let calls = 0; const evil = { ...MOUNTS[0] };
  Object.defineProperty(evil, 'id', { enumerable: true, get() { calls++; throw new Error('x'); } });
  assert.equal(validateEntry(evil).ok, false); assert.equal(calls, 0);
  let c2 = 0; const inp = { entryId: 'mount_warhorse', level: 30, ownedIds: [], claimedReceiptIds: [] };
  Object.defineProperty(inp, 'receiptId', { enumerable: true, get() { c2++; throw new Error('x'); } });
  assert.equal(planCollect(inp).ok, false); assert.equal(c2, 0);
});
t('sparse/dup', () => {
  const sparse = []; sparse[1] = 'mount_warhorse';
  assert.equal(planCollect({ entryId: 'mount_warhorse', level: 30, ownedIds: sparse, receiptId: 'rcpt_1', claimedReceiptIds: [] }).ok, false);
  assert.equal(validateCatalog([MOUNTS[0], MOUNTS[0]]).ok, false);
});
t('collect', () => {
  const base = { entryId: 'mount_silver_wolf', level: 22, ownedIds: [], receiptId: 'rcpt_wolf_1', claimedReceiptIds: [] };
  const r = planCollect(base); assert.equal(r.granted, true); assert.equal(r.atomicSaveRequired, true);
  assert.equal(planCollect({ ...base, claimedReceiptIds: ['rcpt_wolf_1'] }).granted, false);
  assert.equal(planCollect({ ...base, ownedIds: ['mount_silver_wolf'] }).granted, false);
  assert.equal(planCollect({ ...base, level: 21 }).ok, false);
  assert.equal(planCollect({ ...base, entryId: 'mount_nope' }).ok, false);
});
t('mount plan', () => {
  const base = { mountId: 'mount_warhorse', ownedIds: ['mount_warhorse'], zoneId: 'blood_wasteland', inCombat: false, baseSpeed: 10 };
  const r = planMount(base); assert.equal(r.ok, true); assert.equal(r.finalSpeed, 14.5);
  assert.equal(planMount({ ...base, zoneId: 'catacombs' }).ok, false);
  assert.equal(planMount({ ...base, inCombat: true }).ok, false);
  assert.equal(planMount({ ...base, ownedIds: [] }).ok, false);
  assert.equal(planMount({ ...base, mountId: 'pet_town_cat', ownedIds: ['pet_town_cat'] }).ok, false);
  assert.equal(planMount({ ...base, baseSpeed: Number.MAX_VALUE }).ok, false);
  const fast = planMount({ mountId: 'mount_abyss_steed', ownedIds: ['mount_abyss_steed'], zoneId: 'snow_highlands', inCombat: false, baseSpeed: 20 });
  assert.equal(fast.finalSpeed, 30);
});
t('pet equip', () => {
  const base = { petId: 'pet_forest_fox', ownedIds: ['pet_forest_fox', 'pet_town_cat'], activePetId: 'pet_town_cat' };
  const r = planPetEquip(base); assert.equal(r.ok, true); assert.equal(r.replacedPetId, 'pet_town_cat'); assert.equal(r.bonus.bonusPct, 3);
  assert.equal(planPetEquip({ ...base, activePetId: 'pet_abyss_imp' }).ok, false);
  assert.equal(planPetEquip({ ...base, petId: 'mount_warhorse' }).ok, false);
  assert.equal(planPetEquip({ ...base, activePetId: null }).ok, true);
});
console.log(`PASS ${n}/${n}`);
