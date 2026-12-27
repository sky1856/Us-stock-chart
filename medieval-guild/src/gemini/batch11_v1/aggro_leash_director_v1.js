/**
 * Dark Salt — Batch 11
 * aggro_leash_director_v1.js
 *
 * 선공/비선공 & 몰림 방지 AI 디렉터 (순수 ESM · 의존성 0 · import 0)
 * - 비선공(들쥐 field_rat · 잿빛 슬라임 ash_slime) vs 선공(어린 늑대 young_wolf · 고블린 goblin · 정찰대장 scout_captain · 던전 몹/보스)
 * - 동시 추적 상한: 필드 2마리 · 보스 부하 포함 3마리 · 던전 3~4마리 (기본 3, 허용 최대 4)
 * - 리쉬 거리 12~14m (초과 시 즉시 복귀 leash_reset)
 * - 공격 시차 0.4~0.7s (동시 타격 스파이크 방지)
 * - 마을 목책/야영지 안전지대 진입 시 즉시 어그로 해제
 * - own data descriptor & 배열 인덱스 descriptor 검증, getter/Proxy/타입 강제변환 차단, 시드 기반 시차 계산
 */

export const MODULE_VERSION = '1.0.0';
export const DEFAULT_LEASH_M = 13;
export const LEASH_MIN_M = 12;
export const LEASH_MAX_M = 14;
export const STAGGER_MIN_MS = 400;
export const STAGGER_MAX_MS = 700;
export const MAX_ENEMIES_SNAPSHOT = 64;
export const MAX_TIME_MS = 1_000_000_000_000;

export const ENCOUNTER_CAPS = Object.freeze({
  field: 2,
  boss_with_adds: 3,
  dungeon: 3,
  dungeon_hard: 4,
});

export const ENEMY_AGGRO_PROFILES = Object.freeze({
  field_rat: Object.freeze({ id: 'field_rat', nameKo: '들쥐', aggressive: false, aggroRangeM: 0, isBoss: false }),
  ash_slime: Object.freeze({ id: 'ash_slime', nameKo: '잿빛 슬라임', aggressive: false, aggroRangeM: 0, isBoss: false }),
  young_wolf: Object.freeze({ id: 'young_wolf', nameKo: '어린 늑대', aggressive: true, aggroRangeM: 7.5, isBoss: false }),
  goblin: Object.freeze({ id: 'goblin', nameKo: '고블린', aggressive: true, aggroRangeM: 8.5, isBoss: false }),
  scout_captain: Object.freeze({ id: 'scout_captain', nameKo: '정찰대장', aggressive: true, aggroRangeM: 10.0, isBoss: false }),
  dungeon_skeleton: Object.freeze({ id: 'dungeon_skeleton', nameKo: '던전 해골병', aggressive: true, aggroRangeM: 9.0, isBoss: false }),
  dungeon_boss: Object.freeze({ id: 'dungeon_boss', nameKo: '던전 보스', aggressive: true, aggroRangeM: 11.5, isBoss: true }),
});

const FAIL = (error, detail = null) => Object.freeze({ ok: false, error, detail });

function safeIsPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function safeReadOwnData(obj, key) {
  if (obj === null || typeof obj !== 'object') return { ok: false, error: 'INVALID_OBJECT' };
  try {
    const desc = Object.getOwnPropertyDescriptor(obj, key);
    if (!desc) return { ok: true, exists: false, value: undefined };
    if ('get' in desc || 'set' in desc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    return { ok: true, exists: true, value: desc.value };
  } catch {
    return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
  }
}

function isStrictString(v, maxLen = 64) {
  return typeof v === 'string' && v.length > 0 && v.length <= maxLen && v.trim() === v;
}

function isStrictFiniteNumber(v, min = -Infinity, max = Infinity) {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

function isStrictNonNegInt(v, max = MAX_TIME_MS) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= max;
}

function seededStaggerMs(seed, slotIndex) {
  let h = (seed ^ Math.imul(slotIndex + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  const u = h / 0x100000000;
  return Math.round(STAGGER_MIN_MS + u * (STAGGER_MAX_MS - STAGGER_MIN_MS));
}

function snapshotEnemyArray(arr) {
  try {
    if (!Array.isArray(arr)) return { ok: false, error: 'INVALID_ENEMIES_ARRAY' };
    if (Object.getOwnPropertyDescriptor(arr, Symbol.iterator)) return { ok: false, error: 'CUSTOM_ITERATOR_FORBIDDEN' };
    const lenDesc = Object.getOwnPropertyDescriptor(arr, 'length');
    if (!lenDesc || 'get' in lenDesc || 'set' in lenDesc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    const len = lenDesc.value;
    if (!isStrictNonNegInt(len, MAX_ENEMIES_SNAPSHOT)) return { ok: false, error: 'ENEMIES_LENGTH_INVALID' };

    const out = [];
    const seenIds = new Set();
    for (let i = 0; i < len; i++) {
      const elemDesc = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!elemDesc) return { ok: false, error: 'SPARSE_ARRAY_FORBIDDEN' };
      if ('get' in elemDesc || 'set' in elemDesc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
      const item = elemDesc.value;
      if (!safeIsPlainObject(item)) return { ok: false, error: 'INVALID_ENEMY_ITEM' };

      const idR = safeReadOwnData(item, 'entityId');
      const archR = safeReadOwnData(item, 'archetypeId');
      const distPlayerR = safeReadOwnData(item, 'distToPlayerM');
      const distHomeR = safeReadOwnData(item, 'distFromHomeM');
      const provokedR = safeReadOwnData(item, 'provoked');
      const aliveR = safeReadOwnData(item, 'alive');
      for (const r of [idR, archR, distPlayerR, distHomeR, provokedR, aliveR]) {
        if (!r.ok) return r;
      }

      if (!idR.exists || !isStrictString(idR.value)) return { ok: false, error: 'INVALID_ENTITY_ID' };
      if (seenIds.has(idR.value)) return { ok: false, error: 'DUPLICATE_ENTITY_ID' };
      seenIds.add(idR.value);

      if (!archR.exists || !isStrictString(archR.value) || !Object.prototype.hasOwnProperty.call(ENEMY_AGGRO_PROFILES, archR.value)) {
        return { ok: false, error: 'UNKNOWN_ENEMY_ARCHETYPE' };
      }
      if (!distPlayerR.exists || !isStrictFiniteNumber(distPlayerR.value, 0, 1000)) {
        return { ok: false, error: 'INVALID_DIST_TO_PLAYER' };
      }
      if (!distHomeR.exists || !isStrictFiniteNumber(distHomeR.value, 0, 1000)) {
        return { ok: false, error: 'INVALID_DIST_FROM_HOME' };
      }
      const provoked = provokedR.exists ? provokedR.value : false;
      const alive = aliveR.exists ? aliveR.value : true;
      if (typeof provoked !== 'boolean') return { ok: false, error: 'INVALID_PROVOKED_FLAG' };
      if (typeof alive !== 'boolean') return { ok: false, error: 'INVALID_ALIVE_FLAG' };

      out.push({
        entityId: idR.value,
        archetypeId: archR.value,
        distToPlayerM: distPlayerR.value,
        distFromHomeM: distHomeR.value,
        provoked,
        alive,
      });
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
  }
}

export function evaluateAggroDirector(rawInput) {
  if (!safeIsPlainObject(rawInput)) return FAIL('INVALID_INPUT');
  const zoneR = safeReadOwnData(rawInput, 'encounterType');
  const safeZoneR = safeReadOwnData(rawInput, 'inSafeZone');
  const leashR = safeReadOwnData(rawInput, 'leashDistanceM');
  const nowR = safeReadOwnData(rawInput, 'nowMs');
  const seedR = safeReadOwnData(rawInput, 'seed');
  const enemiesR = safeReadOwnData(rawInput, 'enemies');
  for (const r of [zoneR, safeZoneR, leashR, nowR, seedR, enemiesR]) {
    if (!r.ok) return FAIL(r.error);
  }

  if (!zoneR.exists || !isStrictString(zoneR.value) || !Object.prototype.hasOwnProperty.call(ENCOUNTER_CAPS, zoneR.value)) {
    return FAIL('INVALID_ENCOUNTER_TYPE');
  }
  const encounterType = zoneR.value;
  const maxActiveChasers = ENCOUNTER_CAPS[encounterType];

  const inSafeZone = safeZoneR.exists ? safeZoneR.value : false;
  if (typeof inSafeZone !== 'boolean') return FAIL('INVALID_SAFE_ZONE_FLAG');

  const leashDistanceM = leashR.exists ? leashR.value : DEFAULT_LEASH_M;
  if (!isStrictFiniteNumber(leashDistanceM, LEASH_MIN_M, LEASH_MAX_M)) {
    return FAIL('INVALID_LEASH_DISTANCE');
  }

  const nowMs = nowR.exists ? nowR.value : 0;
  if (!isStrictNonNegInt(nowMs, MAX_TIME_MS)) return FAIL('INVALID_NOW_MS');

  const seed = seedR.exists ? seedR.value : 1337;
  if (!isStrictNonNegInt(seed, 0xffffffff)) return FAIL('INVALID_SEED');

  if (!enemiesR.exists) return FAIL('MISSING_ENEMIES');
  const enemiesSnap = snapshotEnemyArray(enemiesR.value);
  if (!enemiesSnap.ok) return FAIL(enemiesSnap.error);
  const enemies = enemiesSnap.value;

  // 안전지대(마을 목책/야영지) 즉시 어그로 해제
  if (inSafeZone) {
    const decisions = enemies.map((e) => Object.freeze({
      entityId: e.entityId,
      archetypeId: e.archetypeId,
      state: e.alive ? 'leash_reset' : 'dead',
      reason: e.alive ? 'SAFE_ZONE_RELEASE' : 'DEAD',
      attackAtMs: null,
    }));
    return Object.freeze({
      ok: true,
      encounterType,
      inSafeZone: true,
      leashDistanceM,
      maxActiveChasers,
      activeChasers: Object.freeze([]),
      queuedWaiters: Object.freeze([]),
      leashResetIds: Object.freeze(enemies.filter((e) => e.alive).map((e) => e.entityId)),
      decisions: Object.freeze(decisions),
    });
  }

  const candidates = [];
  const passiveOrReset = new Map();

  for (const e of enemies) {
    const profile = ENEMY_AGGRO_PROFILES[e.archetypeId];
    if (!e.alive) {
      passiveOrReset.set(e.entityId, { state: 'dead', reason: 'DEAD' });
      continue;
    }
    if (e.distFromHomeM > leashDistanceM) {
      passiveOrReset.set(e.entityId, { state: 'leash_reset', reason: 'EXCEEDED_LEASH' });
      continue;
    }
    const wantsAggro = e.provoked || (profile.aggressive && e.distToPlayerM <= profile.aggroRangeM);
    if (!wantsAggro) {
      passiveOrReset.set(e.entityId, {
        state: 'idle',
        reason: profile.aggressive ? 'OUT_OF_AGGRO_RANGE' : 'PASSIVE_NEUTRAL',
      });
      continue;
    }
    candidates.push({ ...e, isBoss: profile.isBoss });
  }

  // 보스 우선, 그 다음 플레이어와 가까운 순으로 추적 슬롯 배정
  candidates.sort((a, b) => {
    if (a.isBoss !== b.isBoss) return a.isBoss ? -1 : 1;
    if (a.distToPlayerM !== b.distToPlayerM) return a.distToPlayerM - b.distToPlayerM;
    return a.entityId.localeCompare(b.entityId);
  });

  const activeChasers = [];
  const queuedWaiters = [];
  const scheduled = new Map();
  let cumulativeDelayMs = 0;

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (activeChasers.length < maxActiveChasers) {
      if (i > 0) {
        cumulativeDelayMs += seededStaggerMs(seed, i);
      }
      const attackAtMs = nowMs + cumulativeDelayMs;
      activeChasers.push(c.entityId);
      scheduled.set(c.entityId, {
        state: 'chase_attack',
        reason: c.provoked ? 'PROVOKED_ACTIVE' : 'AGGRO_ACTIVE',
        attackAtMs,
        staggerOffsetMs: cumulativeDelayMs,
      });
    } else {
      queuedWaiters.push(c.entityId);
      scheduled.set(c.entityId, {
        state: 'circle_wait',
        reason: 'CHASE_CAP_REACHED',
        attackAtMs: null,
        staggerOffsetMs: null,
      });
    }
  }

  const decisions = enemies.map((e) => {
    if (passiveOrReset.has(e.entityId)) {
      const p = passiveOrReset.get(e.entityId);
      return Object.freeze({
        entityId: e.entityId,
        archetypeId: e.archetypeId,
        state: p.state,
        reason: p.reason,
        attackAtMs: null,
        staggerOffsetMs: null,
      });
    }
    const s = scheduled.get(e.entityId);
    return Object.freeze({
      entityId: e.entityId,
      archetypeId: e.archetypeId,
      state: s.state,
      reason: s.reason,
      attackAtMs: s.attackAtMs,
      staggerOffsetMs: s.staggerOffsetMs,
    });
  });

  return Object.freeze({
    ok: true,
    encounterType,
    inSafeZone: false,
    leashDistanceM,
    maxActiveChasers,
    activeChasers: Object.freeze(activeChasers),
    queuedWaiters: Object.freeze(queuedWaiters),
    leashResetIds: Object.freeze(
      decisions.filter((d) => d.state === 'leash_reset').map((d) => d.entityId)
    ),
    decisions: Object.freeze(decisions),
  });
}
