export const MODULE_ID = 'ai_monster_fsm_adapter_v1';
export const VERSION = '1.0.0';

const GAME_TO_CANONICAL = Object.create(null);
GAME_TO_CANONICAL.dog = 'wild_dog';
GAME_TO_CANONICAL.slime = 'ash_slime';
GAME_TO_CANONICAL.bandit = 'field_bandit';
GAME_TO_CANONICAL.scout_captain = 'scout_captain';
GAME_TO_CANONICAL.wild_dog = 'wild_dog';
GAME_TO_CANONICAL.ash_slime = 'ash_slime';
GAME_TO_CANONICAL.field_bandit = 'field_bandit';

const CANONICAL_TO_GAME = Object.create(null);
CANONICAL_TO_GAME.wild_dog = 'dog';
CANONICAL_TO_GAME.ash_slime = 'slime';
CANONICAL_TO_GAME.field_bandit = 'bandit';
CANONICAL_TO_GAME.scout_captain = 'scout_captain';

const KEY_MAPPINGS = Object.freeze([
  Object.freeze({ gameKey: 'dog', canonicalId: 'wild_dog', labelKo: '들개', isBoss: false }),
  Object.freeze({ gameKey: 'slime', canonicalId: 'ash_slime', labelKo: '잿빛 슬라임', isBoss: false }),
  Object.freeze({ gameKey: 'bandit', canonicalId: 'field_bandit', labelKo: '들판 도적', isBoss: false }),
  Object.freeze({ gameKey: 'scout_captain', canonicalId: 'scout_captain', labelKo: '소형 적 정찰대장', isBoss: true }),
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

export function listMonsterKeyMappings() {
  return KEY_MAPPINGS;
}

export function toCanonicalMonsterId(gameKey) {
  if (typeof gameKey !== 'string') return { ok: false, reason: 'INVALID_KEY_TYPE' };
  if (!Object.prototype.hasOwnProperty.call(GAME_TO_CANONICAL, gameKey)) {
    return deepFreeze({ ok: false, reason: 'UNKNOWN_MONSTER_KEY' });
  }
  return deepFreeze({
    ok: true,
    gameKey: CANONICAL_TO_GAME[GAME_TO_CANONICAL[gameKey]],
    canonicalId: GAME_TO_CANONICAL[gameKey],
  });
}

export function toGameMonsterKey(canonicalId) {
  if (typeof canonicalId !== 'string') return { ok: false, reason: 'INVALID_ID_TYPE' };
  if (!Object.prototype.hasOwnProperty.call(CANONICAL_TO_GAME, canonicalId)) {
    return deepFreeze({ ok: false, reason: 'UNKNOWN_CANONICAL_ID' });
  }
  return deepFreeze({
    ok: true,
    canonicalId,
    gameKey: CANONICAL_TO_GAME[canonicalId],
  });
}

export function adaptMonsterSpawnInput(raw) {
  if (!raw || typeof raw !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rType = readOwnValue(raw, 'type');
  const rKey = readOwnValue(raw, 'gameKey');
  const rId = readOwnValue(raw, 'monsterId');
  const rSpawnX = readOwnValue(raw, 'x');
  const rSpawnY = readOwnValue(raw, 'y');
  const rSeed = readOwnValue(raw, 'seed');
  if (!rType.ok || !rKey.ok || !rId.ok || !rSpawnX.ok || !rSpawnY.ok || !rSeed.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }

  const candidateKey = rKey.exists ? rKey.value : (rType.exists ? rType.value : rId.value);
  const resolved = toCanonicalMonsterId(candidateKey);
  if (!resolved.ok) return resolved;

  const x = rSpawnX.exists ? rSpawnX.value : 0;
  const y = rSpawnY.exists ? rSpawnY.value : 0;
  if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)) {
    return deepFreeze({ ok: false, reason: 'INVALID_COORDS' });
  }

  const seed = rSeed.exists ? rSeed.value : 1001;
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return deepFreeze({ ok: false, reason: 'INVALID_SEED' });
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    fsmSpawn: {
      monsterId: resolved.canonicalId,
      gameKey: resolved.gameKey,
      homeX: Number(x.toFixed(3)),
      homeY: Number(y.toFixed(3)),
      seed,
    },
  });
}

export function adaptMonsterSnapshotToGame(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_SNAPSHOT' });
  }
  const rMonsterId = readOwnValue(snapshot, 'monsterId');
  const rState = readOwnValue(snapshot, 'state');
  const rHp = readOwnValue(snapshot, 'hp');
  if (!rMonsterId.ok || !rState.ok || !rHp.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  const mapped = toGameMonsterKey(rMonsterId.value);
  if (!mapped.ok) return mapped;
  if (typeof rState.value !== 'string') return deepFreeze({ ok: false, reason: 'INVALID_STATE' });
  if (typeof rHp.value !== 'number' || !Number.isFinite(rHp.value) || rHp.value < 0) {
    return deepFreeze({ ok: false, reason: 'INVALID_HP' });
  }
  return deepFreeze({
    ok: true,
    gameEntity: {
      type: mapped.gameKey,
      canonicalId: mapped.canonicalId,
      fsmState: rState.value,
      hp: rHp.value,
    },
  });
}
