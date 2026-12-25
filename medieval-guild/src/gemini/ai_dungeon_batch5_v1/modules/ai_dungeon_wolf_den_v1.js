export const MODULE_ID = 'ai_dungeon_wolf_den_v1';
export const VERSION = '1.0.0';

export const ZONES = Object.freeze(['entrance_safe', 'curved_stream_fork', 'boss_hall']);
export const BOSS_ID = 'ash_fang';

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

export function createWolfDenState(bossMaxHp = 1200) {
  if (!Number.isFinite(bossMaxHp) || bossMaxHp <= 0) {
    return deepFreeze({ ok: false, reason: 'INVALID_BOSS_HP' });
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    state: {
      dungeonId: 'wolf_den',
      zoneIndex: 0,
      zone: ZONES[0],
      forkCleared: false,
      bossId: BOSS_ID,
      bossHp: bossMaxHp,
      bossMaxHp,
      telegraphActive: false,
      cleared: false,
      chestClaimed: false,
      returnPortalOpen: false,
    },
  });
}

export function stepWolfDen(state, input) {
  if (!state || typeof state !== 'object' || !input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rAction = readOwnValue(input, 'action');
  const rDamage = readOwnValue(input, 'damage');
  if (!rAction.ok || !rDamage.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  const action = rAction.value;
  const events = [];
  let zoneIndex = state.zoneIndex;
  let forkCleared = state.forkCleared;
  let bossHp = state.bossHp;
  let telegraphActive = state.telegraphActive;
  let cleared = state.cleared;
  let chestClaimed = state.chestClaimed;
  let returnPortalOpen = state.returnPortalOpen;

  if (action === 'enter_fork' && zoneIndex === 0) {
    zoneIndex = 1;
    events.push('ZONE_CURVED_STREAM_FORK');
  } else if (action === 'clear_fork' && zoneIndex === 1) {
    forkCleared = true;
    events.push('FORK_CLEARED');
  } else if (action === 'enter_boss' && zoneIndex === 1 && forkCleared) {
    zoneIndex = 2;
    events.push('ZONE_BOSS_HALL');
  } else if (action === 'boss_telegraph' && zoneIndex === 2 && !cleared) {
    telegraphActive = true;
    events.push('ASH_FANG_RED_TELEGRAPH');
  } else if (action === 'boss_damage' && zoneIndex === 2 && !cleared) {
    const dmg = rDamage.value;
    if (typeof dmg !== 'number' || !Number.isFinite(dmg) || dmg < 0) {
      return deepFreeze({ ok: false, reason: 'INVALID_DAMAGE' });
    }
    bossHp = Math.max(0, bossHp - dmg);
    telegraphActive = false;
    events.push('ASH_FANG_HIT');
    if (bossHp === 0) {
      cleared = true;
      returnPortalOpen = true;
      events.push('WOLF_DEN_CLEARED');
      events.push('RETURN_PORTAL_OPENED');
    }
  } else if (action === 'claim_chest') {
    if (!cleared) return deepFreeze({ ok: false, reason: 'NOT_CLEARED' });
    if (chestClaimed) return deepFreeze({ ok: false, reason: 'CHEST_ALREADY_CLAIMED' });
    chestClaimed = true;
    events.push('TREASURE_CHEST_CLAIMED');
  } else {
    return deepFreeze({ ok: false, reason: 'INVALID_TRANSITION' });
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    events,
    state: {
      dungeonId: state.dungeonId,
      zoneIndex,
      zone: ZONES[zoneIndex],
      forkCleared,
      bossId: state.bossId,
      bossHp,
      bossMaxHp: state.bossMaxHp,
      telegraphActive,
      cleared,
      chestClaimed,
      returnPortalOpen,
    },
  });
}
