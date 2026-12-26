import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEquipState, stepEquip } from '../modules/ai_equip_auto_slot_v1.js';

test('Starts with cloth tunic only, auto-equips empty slot, stores in bag when occupied', () => {
  let s = createEquipState().state;
  assert.equal(s.equipped.armor.id, 'cloth_tunic');
  assert.equal(s.equipped.weapon, null);
  assert.equal(s.equipped.cloak, null);

  const r1 = stepEquip(s, { action: 'acquire', item: { id: 'fathers_heirloom', slot: 'weapon', atkBonus: 18, defBonus: 0 } });
  assert.equal(r1.ok, true);
  assert.equal(r1.state.equipped.weapon.id, 'fathers_heirloom');
  assert.equal(r1.state.totalAtk, 18);
  assert.ok(r1.events.includes('SYNC_STATS_AND_VISUALS'));

  const r2 = stepEquip(r1.state, { action: 'acquire', item: { id: 'leather_jerkin', slot: 'armor', atkBonus: 0, defBonus: 8 } });
  assert.equal(r2.state.equipped.armor.id, 'cloth_tunic');
  assert.equal(r2.state.bag.length, 1);

  const r3 = stepEquip(r2.state, { action: 'swap_from_bag', bagIndex: 0 });
  assert.equal(r3.state.equipped.armor.id, 'leather_jerkin');
  assert.equal(r3.state.bag[0].id, 'cloth_tunic');
});

test('Fails closed on getter and throwing Proxy inputs', () => {
  const s = createEquipState().state;
  const bad = {};
  Object.defineProperty(bad, 'action', { get() { throw new Error('boom'); } });
  assert.equal(stepEquip(s, bad).ok, false);
  const proxy = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(stepEquip(s, proxy).ok, false);
});
