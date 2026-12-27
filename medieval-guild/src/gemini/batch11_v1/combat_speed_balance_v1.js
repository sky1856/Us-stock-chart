/**
 * Dark Salt — Batch 11
 * combat_speed_balance_v1.js
 *
 * 이동·공격 속도 통합 밸런스 계산기 (정본 수치 준수 · 순수 ESM · 의존성 0 · import 0)
 * - 도보 기본 4.20 m/s (100%) · 신발 +4~20% · 벌꿀 빵 +10% · 도보 상한 135% (5.67 m/s)
 * - 군마 기본 175% (7.35 m/s) / 질주 상한 210% (8.82 m/s)
 * - 무기별 기본 공속 쿨타임 · 장갑 +0~22% · 공속 상한 165% · 동결/감속 디버프 하한 및 버프 만료 복구
 * - own data descriptor & 배열 인덱스 descriptor 검증, getter/Proxy/타입 강제변환 차단, Math.random 미사용
 */

export const MODULE_VERSION = '1.0.0';
export const BASE_WALK_MPS = 4.20;
export const WALK_SPEED_CAP_PCT = 135; // 5.67 m/s
export const WARHORSE_BASE_PCT = 175;  // 7.35 m/s
export const MOUNT_SPRINT_CAP_PCT = 210; // 8.82 m/s
export const MOVE_SPEED_MIN_PCT = 25;  // 동결/감속 하한 (완전 0 방지)
export const ATTACK_SPEED_CAP_PCT = 165;
export const ATTACK_SPEED_MIN_PCT = 35;
export const BOOTS_BONUS_MIN_PCT = 4;
export const BOOTS_BONUS_MAX_PCT = 20;
export const GLOVES_BONUS_MIN_PCT = 0;
export const GLOVES_BONUS_MAX_PCT = 22;
export const HONEY_BREAD_BONUS_PCT = 10;
export const MAX_BUFF_COUNT = 32;
export const MAX_TIME_MS = 1_000_000_000_000;

export const WEAPON_BASE_COOLDOWNS_SEC = Object.freeze({
  dagger: 0.48,
  sword: 0.68,
  mace: 0.85,
  spear: 0.80,
  greatsword: 1.15,
  bow: 0.90,
  wand: 0.72,
  staff: 1.05,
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

function snapshotBuffArray(arr) {
  try {
    if (!Array.isArray(arr)) return { ok: false, error: 'INVALID_BUFF_ARRAY' };
    if (Object.getOwnPropertyDescriptor(arr, Symbol.iterator)) return { ok: false, error: 'CUSTOM_ITERATOR_FORBIDDEN' };
    const lenDesc = Object.getOwnPropertyDescriptor(arr, 'length');
    if (!lenDesc || 'get' in lenDesc || 'set' in lenDesc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    const len = lenDesc.value;
    if (!isStrictNonNegInt(len, MAX_BUFF_COUNT)) return { ok: false, error: 'BUFF_ARRAY_LENGTH_INVALID' };
    const out = [];
    for (let i = 0; i < len; i++) {
      const elemDesc = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!elemDesc) return { ok: false, error: 'SPARSE_ARRAY_FORBIDDEN' };
      if ('get' in elemDesc || 'set' in elemDesc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
      const item = elemDesc.value;
      if (!safeIsPlainObject(item)) return { ok: false, error: 'INVALID_BUFF_ITEM' };
      const idR = safeReadOwnData(item, 'id');
      const pctR = safeReadOwnData(item, 'pct');
      const expR = safeReadOwnData(item, 'expiresAtMs');
      if (!idR.ok) return idR;
      if (!pctR.ok) return pctR;
      if (!expR.ok) return expR;
      if (!idR.exists || !isStrictString(idR.value)) return { ok: false, error: 'INVALID_BUFF_ID' };
      if (!pctR.exists || !isStrictFiniteNumber(pctR.value, -95, 100)) return { ok: false, error: 'INVALID_BUFF_PCT' };
      if (!expR.exists || !isStrictNonNegInt(expR.value, MAX_TIME_MS)) return { ok: false, error: 'INVALID_BUFF_EXPIRY' };
      out.push({ id: idR.value, pct: pctR.value, expiresAtMs: expR.value });
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
  }
}

export function computeMovementSpeed(rawInput) {
  if (!safeIsPlainObject(rawInput)) return FAIL('INVALID_INPUT');
  const nowR = safeReadOwnData(rawInput, 'nowMs');
  const bootsR = safeReadOwnData(rawInput, 'bootsBonusPct');
  const breadR = safeReadOwnData(rawInput, 'honeyBreadActive');
  const mountedR = safeReadOwnData(rawInput, 'mounted');
  const sprintR = safeReadOwnData(rawInput, 'sprinting');
  const frozenR = safeReadOwnData(rawInput, 'frozen');
  const buffsR = safeReadOwnData(rawInput, 'modifiers');
  for (const r of [nowR, bootsR, breadR, mountedR, sprintR, frozenR, buffsR]) {
    if (!r.ok) return FAIL(r.error);
  }

  const nowMs = nowR.exists ? nowR.value : 0;
  if (!isStrictNonNegInt(nowMs, MAX_TIME_MS)) return FAIL('INVALID_NOW_MS');

  const bootsBonusPct = bootsR.exists ? bootsR.value : 0;
  if (!isStrictFiniteNumber(bootsBonusPct, 0, BOOTS_BONUS_MAX_PCT)) return FAIL('INVALID_BOOTS_BONUS');
  if (bootsBonusPct > 0 && bootsBonusPct < BOOTS_BONUS_MIN_PCT) return FAIL('BOOTS_BONUS_OUT_OF_RANGE');

  const honeyBreadActive = breadR.exists ? breadR.value : false;
  if (typeof honeyBreadActive !== 'boolean') return FAIL('INVALID_HONEY_BREAD_FLAG');

  const mounted = mountedR.exists ? mountedR.value : false;
  if (typeof mounted !== 'boolean') return FAIL('INVALID_MOUNTED_FLAG');

  const sprinting = sprintR.exists ? sprintR.value : false;
  if (typeof sprinting !== 'boolean') return FAIL('INVALID_SPRINT_FLAG');

  const frozen = frozenR.exists ? frozenR.value : false;
  if (typeof frozen !== 'boolean') return FAIL('INVALID_FROZEN_FLAG');

  let modifiers = [];
  if (buffsR.exists) {
    const snap = snapshotBuffArray(buffsR.value);
    if (!snap.ok) return FAIL(snap.error);
    modifiers = snap.value;
  }

  const activeModifiers = modifiers.filter((m) => m.expiresAtMs > nowMs);
  const expiredModifierIds = modifiers.filter((m) => m.expiresAtMs <= nowMs).map((m) => m.id);
  const modSumPct = activeModifiers.reduce((acc, m) => acc + m.pct, 0);

  if (mounted) {
    const baseMountPct = sprinting ? MOUNT_SPRINT_CAP_PCT : WARHORSE_BASE_PCT;
    const rawPct = baseMountPct + modSumPct + (frozen ? -55 : 0);
    const clampedPct = Math.max(MOVE_SPEED_MIN_PCT, Math.min(MOUNT_SPRINT_CAP_PCT, rawPct));
    const speedMps = Number((BASE_WALK_MPS * (clampedPct / 100)).toFixed(2));
    return Object.freeze({
      ok: true,
      mode: sprinting ? 'mount_sprint' : 'mount',
      speedPct: Number(clampedPct.toFixed(2)),
      rawSpeedPct: Number(rawPct.toFixed(2)),
      speedMps,
      capPct: MOUNT_SPRINT_CAP_PCT,
      floorPct: MOVE_SPEED_MIN_PCT,
      activeModifierIds: Object.freeze(activeModifiers.map((m) => m.id)),
      expiredModifierIds: Object.freeze(expiredModifierIds),
    });
  }

  const breadPct = honeyBreadActive ? HONEY_BREAD_BONUS_PCT : 0;
  const freezePct = frozen ? -55 : 0;
  const rawPct = 100 + bootsBonusPct + breadPct + modSumPct + freezePct;
  const clampedPct = Math.max(MOVE_SPEED_MIN_PCT, Math.min(WALK_SPEED_CAP_PCT, rawPct));
  const speedMps = Number((BASE_WALK_MPS * (clampedPct / 100)).toFixed(2));

  return Object.freeze({
    ok: true,
    mode: 'walk',
    speedPct: Number(clampedPct.toFixed(2)),
    rawSpeedPct: Number(rawPct.toFixed(2)),
    speedMps,
    capPct: WALK_SPEED_CAP_PCT,
    floorPct: MOVE_SPEED_MIN_PCT,
    activeModifierIds: Object.freeze(activeModifiers.map((m) => m.id)),
    expiredModifierIds: Object.freeze(expiredModifierIds),
  });
}

export function computeAttackSpeed(rawInput) {
  if (!safeIsPlainObject(rawInput)) return FAIL('INVALID_INPUT');
  const weaponR = safeReadOwnData(rawInput, 'weaponType');
  const glovesR = safeReadOwnData(rawInput, 'glovesBonusPct');
  const nowR = safeReadOwnData(rawInput, 'nowMs');
  const frozenR = safeReadOwnData(rawInput, 'frozen');
  const buffsR = safeReadOwnData(rawInput, 'modifiers');
  for (const r of [weaponR, glovesR, nowR, frozenR, buffsR]) {
    if (!r.ok) return FAIL(r.error);
  }

  if (!weaponR.exists || !isStrictString(weaponR.value)) return FAIL('INVALID_WEAPON_TYPE');
  if (!Object.prototype.hasOwnProperty.call(WEAPON_BASE_COOLDOWNS_SEC, weaponR.value)) {
    return FAIL('UNKNOWN_WEAPON_TYPE', weaponR.value);
  }
  const weaponType = weaponR.value;
  const baseCooldownSec = WEAPON_BASE_COOLDOWNS_SEC[weaponType];

  const glovesBonusPct = glovesR.exists ? glovesR.value : 0;
  if (!isStrictFiniteNumber(glovesBonusPct, GLOVES_BONUS_MIN_PCT, GLOVES_BONUS_MAX_PCT)) {
    return FAIL('INVALID_GLOVES_BONUS');
  }

  const nowMs = nowR.exists ? nowR.value : 0;
  if (!isStrictNonNegInt(nowMs, MAX_TIME_MS)) return FAIL('INVALID_NOW_MS');

  const frozen = frozenR.exists ? frozenR.value : false;
  if (typeof frozen !== 'boolean') return FAIL('INVALID_FROZEN_FLAG');

  let modifiers = [];
  if (buffsR.exists) {
    const snap = snapshotBuffArray(buffsR.value);
    if (!snap.ok) return FAIL(snap.error);
    modifiers = snap.value;
  }

  const activeModifiers = modifiers.filter((m) => m.expiresAtMs > nowMs);
  const expiredModifierIds = modifiers.filter((m) => m.expiresAtMs <= nowMs).map((m) => m.id);
  const modSumPct = activeModifiers.reduce((acc, m) => acc + m.pct, 0);
  const freezePct = frozen ? -40 : 0;

  const rawPct = 100 + glovesBonusPct + modSumPct + freezePct;
  const clampedPct = Math.max(ATTACK_SPEED_MIN_PCT, Math.min(ATTACK_SPEED_CAP_PCT, rawPct));
  const cooldownSec = Number((baseCooldownSec / (clampedPct / 100)).toFixed(4));
  const attacksPerSec = Number((1 / cooldownSec).toFixed(3));

  return Object.freeze({
    ok: true,
    weaponType,
    baseCooldownSec,
    attackSpeedPct: Number(clampedPct.toFixed(2)),
    rawAttackSpeedPct: Number(rawPct.toFixed(2)),
    cooldownSec,
    attacksPerSec,
    capPct: ATTACK_SPEED_CAP_PCT,
    floorPct: ATTACK_SPEED_MIN_PCT,
    activeModifierIds: Object.freeze(activeModifiers.map((m) => m.id)),
    expiredModifierIds: Object.freeze(expiredModifierIds),
  });
}
