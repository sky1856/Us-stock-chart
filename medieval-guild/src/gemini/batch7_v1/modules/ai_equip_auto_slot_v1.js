export const MODULE_ID = 'ai_equip_auto_slot_v1';
export const VERSION = '1.0.0';

export const EQUIP_SLOTS = Object.freeze(['armor', 'cloak', 'weapon', 'shield', 'helm', 'accessory']);

export const DEFAULT_CLOTH_TUNIC = Object.freeze({
  id: 'cloth_tunic',
  slot: 'armor',
  nameKo: '천옷',
  defBonus: 2,
  atkBonus: 0,
  visualId: 'armor_cloth_tunic',
});

function readOwnValue(obj, key) {
  if (obj === null || typeof obj !== 'object') return { ok: false, reason: 'INVALID_OBJECT' };
  let desc;
  try {
    desc = Object.getOwnPropertyDescriptor(obj, key);
  } catch {
    return { ok: false, reason: 'PROXY_TRAP_ERROR' };
  }
  if (!desc) return { ok: true, exists: false, value: undefined };
  if (typeof desc.get === 'function' || typeof desc.set === 'function') {
    return { ok: false, reason: 'ACCESSOR_FORBIDDEN' };
  }
  return { ok: true, exists: true, value: desc.value };
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
  return value;
}

function computeTotals(equipped) {
  let totalAtk = 0;
  let totalDef = 0;
  const visuals = {};
  for (let i = 0; i < EQUIP_SLOTS.length; i += 1) {
    const slot = EQUIP_SLOTS[i];
    const item = equipped[slot];
    if (item) {
      totalAtk += item.atkBonus || 0;
      totalDef += item.defBonus || 0;
      visuals[slot] = item.visualId || item.id;
    } else {
      visuals[slot] = null;
    }
  }
  return { totalAtk, totalDef, visuals };
}

function cloneEquipped(equipped) {
  const out = {};
  for (let i = 0; i < EQUIP_SLOTS.length; i += 1) {
    const slot = EQUIP_SLOTS[i];
    out[slot] = equipped[slot] ? { ...equipped[slot] } : null;
  }
  return out;
}

function validateItem(rawItem) {
  if (!rawItem || typeof rawItem !== 'object') return { ok: false, reason: 'INVALID_ITEM' };
  const rId = readOwnValue(rawItem, 'id');
  const rSlot = readOwnValue(rawItem, 'slot');
  const rName = readOwnValue(rawItem, 'nameKo');
  const rAtk = readOwnValue(rawItem, 'atkBonus');
  const rDef = readOwnValue(rawItem, 'defBonus');
  const rVis = readOwnValue(rawItem, 'visualId');
  if (!rId.ok || !rSlot.ok || !rName.ok || !rAtk.ok || !rDef.ok || !rVis.ok) {
    return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
  }
  if (typeof rId.value !== 'string' || !rId.value) return { ok: false, reason: 'INVALID_ITEM_ID' };
  if (typeof rSlot.value !== 'string' || EQUIP_SLOTS.indexOf(rSlot.value) === -1) {
    return { ok: false, reason: 'UNKNOWN_SLOT' };
  }
  const atkBonus = rAtk.exists ? rAtk.value : 0;
  const defBonus = rDef.exists ? rDef.value : 0;
  if (!Number.isFinite(atkBonus) || atkBonus < 0 || !Number.isFinite(defBonus) || defBonus < 0) {
    return { ok: false, reason: 'INVALID_ITEM_STATS' };
  }
  return {
    ok: true,
    item: {
      id: rId.value,
      slot: rSlot.value,
      nameKo: typeof rName.value === 'string' ? rName.value : rId.value,
      atkBonus,
      defBonus,
      visualId: typeof rVis.value === 'string' && rVis.value ? rVis.value : rId.value,
    },
  };
}

export function createEquipState() {
  const equipped = {
    armor: { ...DEFAULT_CLOTH_TUNIC },
    cloak: null,
    weapon: null,
    shield: null,
    helm: null,
    accessory: null,
  };
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      equipped,
      bag: [],
      ...computeTotals(equipped),
    },
  });
}

export function stepEquip(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rAction = readOwnValue(input, 'action');
  const rItem = readOwnValue(input, 'item');
  const rSlot = readOwnValue(input, 'slot');
  const rBagIdx = readOwnValue(input, 'bagIndex');
  if (!rAction.ok || !rItem.ok || !rSlot.ok || !rBagIdx.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }

  const action = rAction.value;
  const equipped = cloneEquipped(state.equipped);
  const bag = state.bag.map((b) => ({ ...b }));
  const events = [];

  if (action === 'acquire') {
    const parsed = validateItem(rItem.value);
    if (!parsed.ok) return deepFreeze({ ok: false, reason: parsed.reason });
    const item = parsed.item;
    if (equipped[item.slot] === null) {
      equipped[item.slot] = item;
      events.push(`AUTO_EQUIPPED:${item.slot}:${item.id}`);
    } else {
      bag.push(item);
      events.push(`STORED_IN_BAG:${item.id}`);
    }
  } else if (action === 'swap_from_bag') {
    const idx = rBagIdx.value;
    if (!Number.isInteger(idx) || idx < 0 || idx >= bag.length) {
      return deepFreeze({ ok: false, reason: 'INVALID_BAG_INDEX' });
    }
    const incoming = bag[idx];
    const previous = equipped[incoming.slot];
    equipped[incoming.slot] = incoming;
    if (previous) {
      bag[idx] = previous;
      events.push(`SWAPPED:${incoming.slot}:${incoming.id}:${previous.id}`);
    } else {
      bag.splice(idx, 1);
      events.push(`EQUIPPED:${incoming.slot}:${incoming.id}`);
    }
  } else if (action === 'unequip') {
    const slot = rSlot.value;
    if (typeof slot !== 'string' || EQUIP_SLOTS.indexOf(slot) === -1) {
      return deepFreeze({ ok: false, reason: 'UNKNOWN_SLOT' });
    }
    if (!equipped[slot]) {
      return deepFreeze({ ok: false, reason: 'SLOT_ALREADY_EMPTY' });
    }
    const removed = equipped[slot];
    equipped[slot] = null;
    bag.push(removed);
    events.push(`UNEQUIPPED:${slot}:${removed.id}`);
  } else {
    return deepFreeze({ ok: false, reason: 'INVALID_ACTION' });
  }

  events.push('SYNC_STATS_AND_VISUALS');
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    state: {
      equipped,
      bag,
      ...computeTotals(equipped),
    },
  });
}
