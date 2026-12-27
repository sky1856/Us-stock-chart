/**
 * Dark Salt — Batch 11
 * aggro_leash_director_v1.js
 *
 * 선공/비선공 & 몰림 방지 AI 디렉터 (순수 ESM · 의존성 0 · import 0)
 * - 비선공(들쥐 field_mouse · 잿빛 슬라임 ash_slime) vs 선공(어린 늑대 young_wolf · 떠돌이 고블린 goblin ·
 *   정찰대장 scout_captain(field_boss) · 던전 정예 dungeon_elite · 던전 보스 dungeon_boss)
 * - 인식 반경 정본: young_wolf 8.5m · goblin 9m · scout_captain 11m · dungeon_boss 11m (dungeon_elite 9m 유지)
 * - 동시 추적 상한: 필드 2마리 · 보스 부하 포함 3마리 · 던전 기본 4마리
 *   (field 라도 보스(field_boss 포함) 후보가 있으면 보스전 상한 3 적용)
 * - 리쉬는 프로필별 정본 12/12/12/13/14/13/14m (프로필 선언 순서) — 전역 leashDistanceM 입력은
 *   하위호환 검증만 하고 판정에는 쓰지 않는다(leashMode: 'per_profile').
 * - provoked 도 인식/리쉬/안전지대를 우회하지 못한다: 피격 인지 범위는 프로필 리쉬 반경까지만
 *   (distToPlayerM > leashRadiusM 이면 추적 없음 — dist 1000m provoked 추적·즉시 공격 금지),
 *   distFromHomeM > leashRadiusM 이면 leash_reset, 안전지대면 즉시 해제.
 * - 공격 시차는 슬롯 균등 분배: 1마리 [400] · 2마리 [400,700] · 3마리 [400,550,700] ·
 *   4마리 [400,500,600,700]ms (첫 공격도 now+400ms, seed 무관 결정적)
 * - own data descriptor & 배열 인덱스 descriptor 검증, getter/Proxy(revoked 포함)/타입 강제변환 차단
 */

export const MODULE_VERSION = '1.1.0';
// 하위호환 상수(판정에는 프로필별 leashRadiusM 사용). 범위 12~14m 는 프로필 리쉬 최소/최대와 일치.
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
  dungeon: 4,
  dungeon_hard: 4,
});

// 프로필 선언 순서 = 리쉬 정본 12/12/12/13/14/13/14
export const ENEMY_AGGRO_PROFILES = Object.freeze({
  field_mouse: Object.freeze({ id: 'field_mouse', nameKo: '들쥐', aggressive: false, aggroRangeM: 0, leashRadiusM: 12, group: 'field', isBoss: false }),
  ash_slime: Object.freeze({ id: 'ash_slime', nameKo: '잿빛 슬라임', aggressive: false, aggroRangeM: 0, leashRadiusM: 12, group: 'field', isBoss: false }),
  young_wolf: Object.freeze({ id: 'young_wolf', nameKo: '어린 늑대', aggressive: true, aggroRangeM: 8.5, leashRadiusM: 12, group: 'field', isBoss: false }),
  goblin: Object.freeze({ id: 'goblin', nameKo: '떠돌이 고블린', aggressive: true, aggroRangeM: 9.0, leashRadiusM: 13, group: 'field', isBoss: false }),
  scout_captain: Object.freeze({ id: 'scout_captain', nameKo: '정찰대장', aggressive: true, aggroRangeM: 11.0, leashRadiusM: 14, group: 'field_boss', isBoss: true }),
  dungeon_elite: Object.freeze({ id: 'dungeon_elite', nameKo: '던전 정예', aggressive: true, aggroRangeM: 9.0, leashRadiusM: 13, group: 'dungeon', isBoss: false }),
  dungeon_boss: Object.freeze({ id: 'dungeon_boss', nameKo: '던전 보스', aggressive: true, aggroRangeM: 11.0, leashRadiusM: 14, group: 'dungeon_boss', isBoss: true }),
});

const FAIL = (error, detail = null) => Object.freeze({ ok: false, error, detail });

function safeIsPlainObject(value) {
  // revoked Proxy 는 Array.isArray / getPrototypeOf 모두 throw 하므로 전부 try 안에서 검사한다.
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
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

// 슬롯 균등 분배: 첫 슬롯 +400ms, 마지막 슬롯 +700ms, 사이 균등 간격.
function staggerOffsetMs(slotIndex, activeCount) {
  if (activeCount <= 1) return STAGGER_MIN_MS;
  return Math.round(
    STAGGER_MIN_MS + (slotIndex * (STAGGER_MAX_MS - STAGGER_MIN_MS)) / (activeCount - 1),
  );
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
  const baseEncounterCap = ENCOUNTER_CAPS[encounterType];

  const inSafeZone = safeZoneR.exists ? safeZoneR.value : false;
  if (typeof inSafeZone !== 'boolean') return FAIL('INVALID_SAFE_ZONE_FLAG');

  // 하위호환: 전역 leashDistanceM 은 범위 검증·에코만 하고 판정에는 프로필별 leashRadiusM 을 쓴다.
  const leashDistanceM = leashR.exists ? leashR.value : DEFAULT_LEASH_M;
  if (!isStrictFiniteNumber(leashDistanceM, LEASH_MIN_M, LEASH_MAX_M)) {
    return FAIL('INVALID_LEASH_DISTANCE');
  }

  const nowMs = nowR.exists ? nowR.value : 0;
  if (!isStrictNonNegInt(nowMs, MAX_TIME_MS)) return FAIL('INVALID_NOW_MS');

  // 하위호환 검증만 유지 — 시차는 슬롯 균등 분배로 seed 무관 결정적이다.
  const seed = seedR.exists ? seedR.value : 1337;
  if (!isStrictNonNegInt(seed, 0xffffffff)) return FAIL('INVALID_SEED');

  if (!enemiesR.exists) return FAIL('MISSING_ENEMIES');
  const enemiesSnap = snapshotEnemyArray(enemiesR.value);
  if (!enemiesSnap.ok) return FAIL(enemiesSnap.error);
  const enemies = enemiesSnap.value;

  const profileOf = (e) => ENEMY_AGGRO_PROFILES[e.archetypeId];
  const decisionBase = (e) => {
    const profile = profileOf(e);
    return {
      entityId: e.entityId,
      archetypeId: e.archetypeId,
      group: profile.group,
      isBoss: profile.isBoss,
      aggroRangeM: profile.aggroRangeM,
      leashRadiusM: profile.leashRadiusM,
    };
  };

  // 안전지대(마을 목책/야영지) 즉시 어그로 해제 — provoked·보스도 예외 없음
  if (inSafeZone) {
    const decisions = enemies.map((e) => Object.freeze({
      ...decisionBase(e),
      state: e.alive ? 'leash_reset' : 'dead',
      reason: e.alive ? 'SAFE_ZONE_RELEASE' : 'DEAD',
      attackAtMs: null,
      staggerOffsetMs: null,
    }));
    return Object.freeze({
      ok: true,
      encounterType,
      inSafeZone: true,
      leashDistanceM,
      leashMode: 'per_profile',
      baseEncounterCap,
      maxActiveChasers: baseEncounterCap,
      bossEncounterApplied: false,
      activeChasers: Object.freeze([]),
      queuedWaiters: Object.freeze([]),
      leashResetIds: Object.freeze(enemies.filter((e) => e.alive).map((e) => e.entityId)),
      decisions: Object.freeze(decisions),
    });
  }

  const candidates = [];
  const passiveOrReset = new Map();

  for (const e of enemies) {
    const profile = profileOf(e);
    if (!e.alive) {
      passiveOrReset.set(e.entityId, { state: 'dead', reason: 'DEAD' });
      continue;
    }
    // 프로필별 리쉬 — provoked 도 우회 불가
    if (e.distFromHomeM > profile.leashRadiusM) {
      passiveOrReset.set(e.entityId, { state: 'leash_reset', reason: 'EXCEEDED_LEASH' });
      continue;
    }
    // 인식 반경 정본: 선공 개시는 aggroRangeM 이내, provoked 피격 인지는 리쉬 반경 이내까지만.
    // (distToPlayerM 1000m provoked 가 추적·즉시 공격으로 이어지지 않는다)
    const wantsAggro = e.provoked
      ? e.distToPlayerM <= profile.leashRadiusM
      : profile.aggressive && e.distToPlayerM <= profile.aggroRangeM;
    if (!wantsAggro) {
      passiveOrReset.set(e.entityId, {
        state: 'idle',
        reason: e.provoked
          ? 'PROVOKED_OUT_OF_RANGE'
          : profile.aggressive
            ? 'OUT_OF_AGGRO_RANGE'
            : 'PASSIVE_NEUTRAL',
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

  // scout_captain(field_boss) 등 보스 후보가 있으면 field 라도 보스전 상한 3 적용
  const bossEncounterApplied = candidates.some((c) => c.isBoss);
  const maxActiveChasers = bossEncounterApplied
    ? Math.max(baseEncounterCap, ENCOUNTER_CAPS.boss_with_adds)
    : baseEncounterCap;

  const active = candidates.slice(0, maxActiveChasers);
  const queued = candidates.slice(maxActiveChasers);
  const scheduled = new Map();

  active.forEach((c, slotIndex) => {
    const offsetMs = staggerOffsetMs(slotIndex, active.length);
    scheduled.set(c.entityId, {
      state: 'chase_attack',
      reason: c.provoked ? 'PROVOKED_ACTIVE' : 'AGGRO_ACTIVE',
      attackAtMs: nowMs + offsetMs,
      staggerOffsetMs: offsetMs,
    });
  });
  for (const c of queued) {
    scheduled.set(c.entityId, {
      state: 'circle_wait',
      reason: 'CHASE_CAP_REACHED',
      attackAtMs: null,
      staggerOffsetMs: null,
    });
  }

  const decisions = enemies.map((e) => {
    if (passiveOrReset.has(e.entityId)) {
      const p = passiveOrReset.get(e.entityId);
      return Object.freeze({
        ...decisionBase(e),
        state: p.state,
        reason: p.reason,
        attackAtMs: null,
        staggerOffsetMs: null,
      });
    }
    const s = scheduled.get(e.entityId);
    return Object.freeze({
      ...decisionBase(e),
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
    leashMode: 'per_profile',
    baseEncounterCap,
    maxActiveChasers,
    bossEncounterApplied,
    activeChasers: Object.freeze(active.map((c) => c.entityId)),
    queuedWaiters: Object.freeze(queued.map((c) => c.entityId)),
    leashResetIds: Object.freeze(
      decisions.filter((d) => d.state === 'leash_reset').map((d) => d.entityId)
    ),
    decisions: Object.freeze(decisions),
  });
}
