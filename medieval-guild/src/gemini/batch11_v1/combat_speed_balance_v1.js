/**
 * Dark Salt — Batch 11
 * combat_speed_balance_v1.js
 *
 * 이동·공격 속도 통합 밸런스 계산기 (정본 수치 준수 · 순수 ESM · 의존성 0 · import 0)
 * - 도보 기본 4.20 m/s (100%) · 신발 이산 등급 +0/4/7/10/13/15/16/18/20% ·
 *   벌꿀 빵 +10% · 도보 상한 135% (5.67 m/s)
 * - 군마 정본식: 1.75 × (1 + (신발 + 벌꿀빵) × 0.5) (신발·빵은 비율),
 *   질주 시 그 배율 × 1.20, 상한 210% (8.82 m/s)
 * - 무기별 정본 기본 공속 쿨타임 · 장갑 이산 등급 +0/4/8/12/14/16/18/22% ·
 *   공속 상한 165% · 최소 쿨타임 0.24s
 * - 동결(frozen)은 본편 정본에 없어 제거함: `frozen: true`는 조용히 무시하지 않고
 *   `FROZEN_NOT_CANONICAL`로 거부한다 (`frozen: false`/생략은 허용).
 *   음수 modifier 자체는 호스트 입력으로 유지하되 하한(도보 25%·공속 35%)으로 클램프한다.
 * - 동일 modifier id 중복은 거부한다 (이중 가산 방지 · 만료분 포함 · 단일 기여만 허용).
 * - own data descriptor & 배열 인덱스 descriptor 검증, getter/Proxy(해지된 Proxy 포함)/
 *   타입 강제변환 차단, Math.random 미사용
 */

export const MODULE_VERSION = '1.1.0';
export const BASE_WALK_MPS = 4.20;
export const WALK_SPEED_CAP_PCT = 135; // 5.67 m/s
export const WARHORSE_BASE_PCT = 175;  // 7.35 m/s (보너스 0 기준)
export const MOUNT_SPRINT_CAP_PCT = 210; // 8.82 m/s
export const MOUNT_EQUIPMENT_BONUS_FACTOR = 0.5; // 탑승 시 신발+벌꿀빵 보너스 반영 비율
export const MOUNT_SPRINT_MULTIPLIER = 1.20; // 질주 = 탑승 배율 × 1.20 (이후 210% 캡)
export const MOVE_SPEED_MIN_PCT = 25;  // 음수 modifier 하한 (완전 0 방지 · 동결 규칙 아님)
export const ATTACK_SPEED_CAP_PCT = 165;
export const ATTACK_SPEED_MIN_PCT = 35; // 음수 modifier 하한 (동결 규칙 아님)
export const MIN_COOLDOWN_SEC = 0.24; // 정본 최소 쿨타임
export const BOOTS_BONUS_MIN_PCT = 4;
export const BOOTS_BONUS_MAX_PCT = 20;
export const GLOVES_BONUS_MIN_PCT = 0;
export const GLOVES_BONUS_MAX_PCT = 22;
export const HONEY_BREAD_BONUS_PCT = 10;
export const MAX_BUFF_COUNT = 32;
export const MAX_TIME_MS = 1_000_000_000_000;

// 정본 이산 등급표 (연속값 거부). 0 = 미착용.
export const BOOTS_BONUS_TIERS_PCT = Object.freeze([0, 4, 7, 10, 13, 15, 16, 18, 20]);
export const GLOVES_BONUS_TIERS_PCT = Object.freeze([0, 4, 8, 12, 14, 16, 18, 22]);

// 정본 무기만 허용 (sword/mace/spear 등 비정본 id 거부).
export const WEAPON_BASE_COOLDOWNS_SEC = Object.freeze({
  dagger: 0.42,
  twin_dagger: 0.42,
  one_hand_sword: 0.58,
  bow: 0.65,
  wand: 0.68,
  staff: 0.68,
  greatsword: 0.95,
  warhammer: 0.95,
});

const FAIL = (error, detail = null) => Object.freeze({ ok: false, error, detail });

function safeIsPlainObject(value) {
  // 해지된(revoked) Proxy는 Array.isArray·getPrototypeOf 모두 throw하므로
  // 전체를 try로 감싸 fail-closed 한다.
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

function snapshotBuffArray(arr) {
  try {
    if (!Array.isArray(arr)) return { ok: false, error: 'INVALID_BUFF_ARRAY' };
    if (Object.getOwnPropertyDescriptor(arr, Symbol.iterator)) return { ok: false, error: 'CUSTOM_ITERATOR_FORBIDDEN' };
    const lenDesc = Object.getOwnPropertyDescriptor(arr, 'length');
    if (!lenDesc || 'get' in lenDesc || 'set' in lenDesc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    const len = lenDesc.value;
    if (!isStrictNonNegInt(len, MAX_BUFF_COUNT)) return { ok: false, error: 'BUFF_ARRAY_LENGTH_INVALID' };
    const out = [];
    const seenIds = new Set();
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
      // 동일 id 중복 거부: 만료 여부와 무관하게 한 id는 한 번만 기여할 수 있다.
      if (seenIds.has(idR.value)) return { ok: false, error: 'DUPLICATE_MODIFIER_ID', detail: idR.value };
      seenIds.add(idR.value);
      out.push({ id: idR.value, pct: pctR.value, expiresAtMs: expR.value });
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
  }
}

// 동결은 정본에 없어 제거됐다. true를 조용히 무시하면 호출자가 감속을 기대한 채
// 전속 결과를 받으므로 명시적으로 거부한다.
function checkFrozenRemoved(frozenR) {
  if (!frozenR.exists) return null;
  if (typeof frozenR.value !== 'boolean') return FAIL('INVALID_FROZEN_FLAG');
  if (frozenR.value) return FAIL('FROZEN_NOT_CANONICAL');
  return null;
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
  if (!isStrictFiniteNumber(bootsBonusPct, 0, BOOTS_BONUS_MAX_PCT)
    || !BOOTS_BONUS_TIERS_PCT.includes(bootsBonusPct)) {
    return FAIL('INVALID_BOOTS_BONUS');
  }

  const honeyBreadActive = breadR.exists ? breadR.value : false;
  if (typeof honeyBreadActive !== 'boolean') return FAIL('INVALID_HONEY_BREAD_FLAG');

  const mounted = mountedR.exists ? mountedR.value : false;
  if (typeof mounted !== 'boolean') return FAIL('INVALID_MOUNTED_FLAG');

  const sprinting = sprintR.exists ? sprintR.value : false;
  if (typeof sprinting !== 'boolean') return FAIL('INVALID_SPRINT_FLAG');

  const frozenFail = checkFrozenRemoved(frozenR);
  if (frozenFail) return frozenFail;

  let modifiers = [];
  if (buffsR.exists) {
    const snap = snapshotBuffArray(buffsR.value);
    if (!snap.ok) return FAIL(snap.error, snap.detail ?? null);
    modifiers = snap.value;
  }

  const activeModifiers = modifiers.filter((m) => m.expiresAtMs > nowMs);
  const expiredModifierIds = modifiers.filter((m) => m.expiresAtMs <= nowMs).map((m) => m.id);
  const modSumPct = activeModifiers.reduce((acc, m) => acc + m.pct, 0);
  const breadPct = honeyBreadActive ? HONEY_BREAD_BONUS_PCT : 0;

  if (mounted) {
    // 정본: 1.75 × (1 + (신발 + 벌꿀빵) × 0.5), 질주 ×1.20, 캡 210%.
    // modifier는 그 위에 %p 가산으로 유지한다.
    const equipmentBonusRatio = (bootsBonusPct + breadPct) / 100;
    const mountPct = WARHORSE_BASE_PCT * (1 + equipmentBonusRatio * MOUNT_EQUIPMENT_BONUS_FACTOR);
    const rawPct = (sprinting ? mountPct * MOUNT_SPRINT_MULTIPLIER : mountPct) + modSumPct;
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

  const rawPct = 100 + bootsBonusPct + breadPct + modSumPct;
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
  if (!isStrictFiniteNumber(glovesBonusPct, GLOVES_BONUS_MIN_PCT, GLOVES_BONUS_MAX_PCT)
    || !GLOVES_BONUS_TIERS_PCT.includes(glovesBonusPct)) {
    return FAIL('INVALID_GLOVES_BONUS');
  }

  const nowMs = nowR.exists ? nowR.value : 0;
  if (!isStrictNonNegInt(nowMs, MAX_TIME_MS)) return FAIL('INVALID_NOW_MS');

  const frozenFail = checkFrozenRemoved(frozenR);
  if (frozenFail) return frozenFail;

  let modifiers = [];
  if (buffsR.exists) {
    const snap = snapshotBuffArray(buffsR.value);
    if (!snap.ok) return FAIL(snap.error, snap.detail ?? null);
    modifiers = snap.value;
  }

  const activeModifiers = modifiers.filter((m) => m.expiresAtMs > nowMs);
  const expiredModifierIds = modifiers.filter((m) => m.expiresAtMs <= nowMs).map((m) => m.id);
  const modSumPct = activeModifiers.reduce((acc, m) => acc + m.pct, 0);

  const rawPct = 100 + glovesBonusPct + modSumPct;
  const clampedPct = Math.max(ATTACK_SPEED_MIN_PCT, Math.min(ATTACK_SPEED_CAP_PCT, rawPct));
  // 정본 최소 쿨타임 0.24s (현 정본 무기·165% 캡에서는 최속 0.42/1.65≈0.2545s라
  // 하한이 실제로 닿지 않지만, 캡·무기가 바뀌어도 깨지지 않게 방어적으로 적용).
  const cooldownSec = Number(Math.max(MIN_COOLDOWN_SEC, baseCooldownSec / (clampedPct / 100)).toFixed(4));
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
