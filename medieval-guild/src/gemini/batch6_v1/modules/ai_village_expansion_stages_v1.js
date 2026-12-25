export const MODULE_ID = 'ai_village_expansion_stages_v1';
export const VERSION = '1.0.0';

export const RESTORATION_ITEMS = Object.freeze(['well', 'hearth', 'inn', 'palisade_watchtower', 'campfire']);

export const EXPANSION_TIERS = Object.freeze([
  Object.freeze({ id: 'palisade', labelKo: '목책', radius: 18, requiredRestored: 0 }),
  Object.freeze({ id: 'reinforced_outpost', labelKo: '보강 주둔지', radius: 24, requiredRestored: 3 }),
  Object.freeze({ id: 'stone_wall', labelKo: '석조 성벽', radius: 32, requiredRestored: 5 }),
  Object.freeze({ id: 'grand_citadel', labelKo: '대성채', radius: 42, requiredRestored: 5 }),
]);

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

export function createVillageExpansionState() {
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      restored: [],
      tierIndex: 0,
      tierId: EXPANSION_TIERS[0].id,
      fenceRadius: EXPANSION_TIERS[0].radius,
    },
  });
}

export function stepVillageExpansion(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rAction = readOwnValue(input, 'action');
  const rItem = readOwnValue(input, 'itemId');
  const rCitadel = readOwnValue(input, 'citadelCharter');
  if (!rAction.ok || !rItem.ok || !rCitadel.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }

  const action = rAction.value;
  const restored = state.restored.slice();
  let tierIndex = state.tierIndex;
  const events = [];

  if (action === 'restore') {
    if (typeof rItem.value !== 'string' || RESTORATION_ITEMS.indexOf(rItem.value) === -1) {
      return deepFreeze({ ok: false, reason: 'UNKNOWN_RESTORATION_ITEM' });
    }
    if (restored.indexOf(rItem.value) !== -1) {
      return deepFreeze({ ok: false, reason: 'ALREADY_RESTORED' });
    }
    restored.push(rItem.value);
    events.push(`RESTORED:${rItem.value}`);
  } else if (action === 'upgrade_tier') {
    if (tierIndex >= EXPANSION_TIERS.length - 1) {
      return deepFreeze({ ok: false, reason: 'ALREADY_MAX_TIER' });
    }
    const nextTier = EXPANSION_TIERS[tierIndex + 1];
    if (restored.length < nextTier.requiredRestored) {
      return deepFreeze({ ok: false, reason: 'RESTORATION_INCOMPLETE' });
    }
    if (nextTier.id === 'grand_citadel' && rCitadel.value !== true) {
      return deepFreeze({ ok: false, reason: 'CITADEL_CHARTER_REQUIRED' });
    }
    tierIndex += 1;
    events.push(`TIER_UP:${nextTier.id}`);
  } else {
    return deepFreeze({ ok: false, reason: 'INVALID_ACTION' });
  }

  const tier = EXPANSION_TIERS[tierIndex];
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    state: {
      restored,
      tierIndex,
      tierId: tier.id,
      fenceRadius: tier.radius,
    },
  });
}
