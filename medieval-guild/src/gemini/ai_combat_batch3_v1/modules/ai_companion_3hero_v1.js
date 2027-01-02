export const MODULE_ID = 'ai_companion_3hero_v1';
export const VERSION = '1.0.0';

export const CLASS_ORDER = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
export const MAX_COMPANIONS = 3;
export const HEAL_TRIGGER_RATIO = 0.55;
export const RETREAT_HP_RATIO = 0.25;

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

function snapshotParty(raw) {
  if (!Array.isArray(raw)) return { ok: false, reason: 'INVALID_PARTY_ARRAY' };
  let len;
  try {
    len = raw.length;
  } catch {
    return { ok: false, reason: 'PROXY_TRAP_ERROR' };
  }
  if (len === 0 || len > MAX_COMPANIONS) {
    return { ok: false, reason: len === 0 ? 'EMPTY_COMPANIONS' : 'COMPANION_CAP_EXCEEDED' };
  }
  const seen = Object.create(null);
  const seenIds = Object.create(null);
  const items = [];
  for (let i = 0; i < len; i += 1) {
    let desc;
    try {
      desc = Object.getOwnPropertyDescriptor(raw, String(i));
    } catch {
      return { ok: false, reason: 'PROXY_TRAP_ERROR' };
    }
    if (!desc || typeof desc.get === 'function' || typeof desc.set === 'function') {
      return { ok: false, reason: 'SPARSE_OR_ACCESSOR_COMPANION' };
    }
    const c = desc.value;
    if (!c || typeof c !== 'object') return { ok: false, reason: 'INVALID_COMPANION_ITEM' };
    const rId = readOwnValue(c, 'id');
    const rRole = readOwnValue(c, 'role');
    const rHp = readOwnValue(c, 'hp');
    const rMaxHp = readOwnValue(c, 'maxHp');
    if (!rId.ok || !rRole.ok || !rHp.ok || !rMaxHp.ok) {
      return { ok: false, reason: 'ACCESSOR_FORBIDDEN' };
    }
    if (typeof rId.value !== 'string' || !rId.value) return { ok: false, reason: 'INVALID_COMPANION_ID' };
    if (typeof rRole.value !== 'string' || CLASS_ORDER.indexOf(rRole.value) === -1) {
      return { ok: false, reason: 'INVALID_ROLE' };
    }
    if (seenIds[rId.value]) return { ok: false, reason: 'DUPLICATE_COMPANION_ID' };
    seenIds[rId.value] = true;
    if (seen[rRole.value]) return { ok: false, reason: 'DUPLICATE_COMPANION_ROLE' };
    seen[rRole.value] = true;
    if (typeof rHp.value !== 'number' || !Number.isFinite(rHp.value) || rHp.value < 0) {
      return { ok: false, reason: 'INVALID_HP' };
    }
    if (typeof rMaxHp.value !== 'number' || !Number.isFinite(rMaxHp.value) || rMaxHp.value <= 0) {
      return { ok: false, reason: 'INVALID_MAX_HP' };
    }
    items.push({
      id: rId.value,
      role: rRole.value,
      hp: Math.min(rHp.value, rMaxHp.value),
      maxHp: rMaxHp.value,
      hpRatio: Math.min(rHp.value, rMaxHp.value) / rMaxHp.value,
    });
  }
  return { ok: true, items, rolesUsed: seen };
}

export function planCompanionActions(input) {
  if (!input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rHeroRole = readOwnValue(input, 'heroRole');
  const rHeroHpRatio = readOwnValue(input, 'heroHpRatio');
  const rTargetId = readOwnValue(input, 'focusTargetId');
  const rCompanions = readOwnValue(input, 'companions');
  if (!rHeroRole.ok || !rHeroHpRatio.ok || !rTargetId.ok || !rCompanions.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  if (typeof rHeroRole.value !== 'string' || CLASS_ORDER.indexOf(rHeroRole.value) === -1) {
    return deepFreeze({ ok: false, reason: 'INVALID_HERO_ROLE' });
  }
  const heroHpRatio = rHeroHpRatio.exists ? rHeroHpRatio.value : 1.0;
  if (typeof heroHpRatio !== 'number' || !Number.isFinite(heroHpRatio) || heroHpRatio < 0 || heroHpRatio > 1) {
    return deepFreeze({ ok: false, reason: 'INVALID_HERO_HP_RATIO' });
  }
  const snap = snapshotParty(rCompanions.value);
  if (!snap.ok) return deepFreeze(snap);
  if (snap.rolesUsed[rHeroRole.value]) {
    return deepFreeze({ ok: false, reason: 'DUPLICATE_HERO_ROLE' });
  }

  if (rTargetId.exists && (typeof rTargetId.value !== 'string' || !rTargetId.value)) return deepFreeze({ ok: false, reason: 'INVALID_FOCUS_TARGET' });
  const focusTargetId = rTargetId.exists ? rTargetId.value : null;
  // 살아있는 적 타깃 증명: focus는 동료/영웅 자신이 아니어야 하고, 호스트가 focusTargetAlive=true로 증명해야 한다.
  const rAlive = readOwnValue(input, 'focusTargetAlive');
  if (!rAlive.ok) return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  if (focusTargetId && (focusTargetId === 'hero' || snap.items.some((c) => c.id === focusTargetId))) return deepFreeze({ ok: false, reason: 'SELF_TARGET_FORBIDDEN' });
  if (focusTargetId && rAlive.value !== true) return deepFreeze({ ok: false, reason: 'FOCUS_TARGET_NOT_PROVEN_ALIVE' });
  const actions = [];

  for (let i = 0; i < snap.items.length; i += 1) {
    const c = snap.items[i];
    if (c.hp <= 0) {
      actions.push({ companionId: c.id, role: c.role, action: 'DOWN', targetId: null, aggroWeight: 0 });
      continue;
    }
    if (c.hpRatio <= RETREAT_HP_RATIO) {
      actions.push({ companionId: c.id, role: c.role, action: 'RETREAT', targetId: null, aggroWeight: 0.2 });
      continue;
    }
    if (c.role === 'mage' && heroHpRatio > 0 && heroHpRatio <= HEAL_TRIGGER_RATIO) {
      actions.push({ companionId: c.id, role: c.role, action: 'HEAL_HERO', targetId: 'hero', aggroWeight: 0.6 });
      continue;
    }
    if (c.role === 'warrior') {
      actions.push({
        companionId: c.id,
        role: c.role,
        action: focusTargetId ? 'TAUNT_ENGAGE' : 'GUARD_HERO',
        targetId: focusTargetId || 'hero',
        aggroWeight: 2.0,
      });
    } else if (c.role === 'rogue') {
      actions.push({
        companionId: c.id,
        role: c.role,
        action: focusTargetId ? 'FLANK_STRIKE' : 'SHADOW_FOLLOW',
        targetId: focusTargetId || 'hero',
        aggroWeight: 0.9,
      });
    } else if (c.role === 'ranger') {
      actions.push({
        companionId: c.id,
        role: c.role,
        action: focusTargetId ? 'VOLLEY_SUPPORT' : 'SCOUT_FOLLOW',
        targetId: focusTargetId || 'hero',
        aggroWeight: 0.8,
      });
    } else {
      actions.push({
        companionId: c.id,
        role: c.role,
        action: focusTargetId ? 'ARCANE_BOLT' : 'GUARD_HERO',
        targetId: focusTargetId || 'hero',
        aggroWeight: 0.7,
      });
    }
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    heroRole: rHeroRole.value,
    uniqueRoleCount: snap.items.length + 1,
    actions,
  });
}

export const CANONICAL = deepFreeze({ classOrder: CLASS_ORDER, partyRef: '#724', actionMap: { TAUNT_ENGAGE:'ENGAGE', FLANK_STRIKE:'FLANK', HEAL_HERO:'HEAL', RETREAT:'RETREAT', DOWN:'DOWN' } });
