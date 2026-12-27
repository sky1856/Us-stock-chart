/**
 * Dark Salt — Batch 11
 * wild_horse_taming_v1.js
 *
 * 무안장 야생마 길들이기 & 안장/마갑 분리 장착 상태 머신 (순수 ESM · 의존성 0 · import 0)
 * - 필드 발견(spotted) -> 접근/진정(calming) -> 길들이기 성공/실패(tamed | fled) -> 마구간 등록(stabled)
 * - 가죽 안장(saddle_leather) / 기사 안장(saddle_knight) / 마갑(barding_iron, barding_knight) 분리 장착·교체
 * - 도보 기본 4.20 m/s 기준 군마 175% (7.35 m/s) / 질주 상한 210% (8.82 m/s)
 * - own data descriptor 검증, getter/Proxy/타입 강제변환 차단, 시드 기반 결정론적 난수(Math.random 미사용)
 */

export const MODULE_VERSION = '1.0.0';
export const BASE_WALK_MPS = 4.20;
export const WARHORSE_SPEED_MULT = 1.75; // 175% = 7.35 m/s
export const MOUNT_SPRINT_CAP_MULT = 2.10; // 210% = 8.82 m/s
export const MAX_REVISION = 1_000_000_000;
export const MAX_TIME_MS = 1_000_000_000_000;
export const MAX_CONSUMED_TX = 2048;

export const HORSE_STATES = Object.freeze([
  'wild_spotted',
  'approaching',
  'calmed',
  'tamed',
  'fled',
  'stabled',
]);

export const TACK_CATALOG = Object.freeze({
  saddle_leather: Object.freeze({
    id: 'saddle_leather',
    slot: 'saddle',
    nameKo: '가죽 안장',
    speedBonusPct: 0,
    sprintBonusPct: 10,
    staminaBonus: 15,
    armor: 0,
  }),
  saddle_knight: Object.freeze({
    id: 'saddle_knight',
    slot: 'saddle',
    nameKo: '기사 안장',
    speedBonusPct: 8,
    sprintBonusPct: 25,
    staminaBonus: 35,
    armor: 12,
  }),
  barding_iron: Object.freeze({
    id: 'barding_iron',
    slot: 'barding',
    nameKo: '철제 마갑',
    speedBonusPct: -3,
    sprintBonusPct: 0,
    staminaBonus: 0,
    armor: 45,
  }),
  barding_knight: Object.freeze({
    id: 'barding_knight',
    slot: 'barding',
    nameKo: '기사단 마갑',
    speedBonusPct: 2,
    sprintBonusPct: 10,
    staminaBonus: 10,
    armor: 70,
  }),
});

export const WILD_HORSE_ARCHETYPES = Object.freeze({
  plains_bay: Object.freeze({ id: 'plains_bay', nameKo: '평원 갈색 야생마', baseCalmNeeded: 2, tameChancePct: 65, baseSpeedPct: 165 }),
  ash_warhorse: Object.freeze({ id: 'ash_warhorse', nameKo: '잿빛 군마', baseCalmNeeded: 3, tameChancePct: 50, baseSpeedPct: 175 }),
  ridge_stallion: Object.freeze({ id: 'ridge_stallion', nameKo: '능선 흑마', baseCalmNeeded: 4, tameChancePct: 40, baseSpeedPct: 180 }),
});

const FAIL = (error, detail = null) => Object.freeze({
  ok: false,
  error,
  detail,
  applied: false,
  verified: false,
  requiresHostCas: true,
});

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

function safeOwnKeys(obj) {
  try {
    return { ok: true, keys: Object.keys(obj) };
  } catch {
    return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
  }
}

function isStrictString(v, maxLen = 128) {
  return typeof v === 'string' && v.length > 0 && v.length <= maxLen && v.trim() === v;
}

function isStrictNonNegInt(v, max = MAX_REVISION) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= max;
}

function isStrictFiniteNumber(v, min = -Infinity, max = Infinity) {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

function snapshotStringArray(arr, maxLen = MAX_CONSUMED_TX) {
  try {
    if (!Array.isArray(arr)) return { ok: false, error: 'INVALID_ARRAY' };
    const ownIter = Object.getOwnPropertyDescriptor(arr, Symbol.iterator);
    if (ownIter) return { ok: false, error: 'CUSTOM_ITERATOR_FORBIDDEN' };
    const lenDesc = Object.getOwnPropertyDescriptor(arr, 'length');
    if (!lenDesc || 'get' in lenDesc || 'set' in lenDesc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    const len = lenDesc.value;
    if (!isStrictNonNegInt(len, maxLen)) return { ok: false, error: 'ARRAY_LENGTH_INVALID' };
    const out = [];
    const seen = new Set();
    for (let i = 0; i < len; i++) {
      const desc = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!desc) return { ok: false, error: 'SPARSE_ARRAY_FORBIDDEN' };
      if ('get' in desc || 'set' in desc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
      if (!isStrictString(desc.value)) return { ok: false, error: 'INVALID_ARRAY_ELEMENT' };
      if (seen.has(desc.value)) return { ok: false, error: 'DUPLICATE_TX_ID' };
      seen.add(desc.value);
      out.push(desc.value);
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
  }
}

function seededUnit(seed, salt) {
  let h = (seed ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 0x100000000;
}

function freezeState(s) {
  return Object.freeze({
    version: MODULE_VERSION,
    horseUid: s.horseUid,
    archetypeId: s.archetypeId,
    status: s.status,
    calmSteps: s.calmSteps,
    calmNeeded: s.calmNeeded,
    temper: s.temper,
    attempts: s.attempts,
    maxAttempts: s.maxAttempts,
    seed: s.seed,
    stabled: s.stabled,
    stableId: s.stableId,
    saddleId: s.saddleId,
    bardingId: s.bardingId,
    revision: s.revision,
    lastTimeMs: s.lastTimeMs,
    consumedTxIds: Object.freeze([...s.consumedTxIds]),
  });
}

function validateAndReadState(raw) {
  if (!safeIsPlainObject(raw)) return { ok: false, error: 'INVALID_STATE' };
  const keys = [
    'version', 'horseUid', 'archetypeId', 'status', 'calmSteps', 'calmNeeded',
    'temper', 'attempts', 'maxAttempts', 'seed', 'stabled', 'stableId',
    'saddleId', 'bardingId', 'revision', 'lastTimeMs', 'consumedTxIds',
  ];
  const ownCheck = safeOwnKeys(raw);
  if (!ownCheck.ok) return ownCheck;
  const s = {};
  for (const k of keys) {
    const r = safeReadOwnData(raw, k);
    if (!r.ok) return r;
    if (!r.exists) return { ok: false, error: `MISSING_FIELD_${k}` };
    s[k] = r.value;
  }
  if (s.version !== MODULE_VERSION) return { ok: false, error: 'INVALID_VERSION' };
  if (!isStrictString(s.horseUid)) return { ok: false, error: 'INVALID_HORSE_UID' };
  if (!Object.prototype.hasOwnProperty.call(WILD_HORSE_ARCHETYPES, s.archetypeId)) return { ok: false, error: 'UNKNOWN_ARCHETYPE' };
  if (!HORSE_STATES.includes(s.status)) return { ok: false, error: 'INVALID_STATUS' };
  if (!isStrictNonNegInt(s.calmSteps, 20) || !isStrictNonNegInt(s.calmNeeded, 20) || s.calmNeeded < 1) return { ok: false, error: 'INVALID_CALM_COUNT' };
  if (!isStrictFiniteNumber(s.temper, 0, 100)) return { ok: false, error: 'INVALID_TEMPER' };
  if (!isStrictNonNegInt(s.attempts, 20) || !isStrictNonNegInt(s.maxAttempts, 20) || s.maxAttempts < 1) return { ok: false, error: 'INVALID_ATTEMPTS' };
  if (!isStrictNonNegInt(s.seed, 0xffffffff)) return { ok: false, error: 'INVALID_SEED' };
  if (typeof s.stabled !== 'boolean') return { ok: false, error: 'INVALID_STABLED_FLAG' };
  if (s.stableId !== null && !isStrictString(s.stableId)) return { ok: false, error: 'INVALID_STABLE_ID' };
  if (s.stabled && (s.status !== 'stabled' || s.stableId === null)) return { ok: false, error: 'STATE_INCONSISTENT_STABLED' };
  if (s.saddleId !== null) {
    const t = TACK_CATALOG[s.saddleId];
    if (!t || t.slot !== 'saddle') return { ok: false, error: 'INVALID_SADDLE_ID' };
  }
  if (s.bardingId !== null) {
    const t = TACK_CATALOG[s.bardingId];
    if (!t || t.slot !== 'barding') return { ok: false, error: 'INVALID_BARDING_ID' };
  }
  // 야생 상태에서는 안장/마갑이 장착되어 있을 수 없음
  if ((s.status === 'wild_spotted' || s.status === 'approaching' || s.status === 'calmed' || s.status === 'fled') &&
      (s.saddleId !== null || s.bardingId !== null)) {
    return { ok: false, error: 'WILD_HORSE_CANNOT_HAVE_TACK' };
  }
  if (!isStrictNonNegInt(s.revision, MAX_REVISION)) return { ok: false, error: 'INVALID_REVISION' };
  if (!isStrictNonNegInt(s.lastTimeMs, MAX_TIME_MS)) return { ok: false, error: 'INVALID_TIME' };
  const txSnap = snapshotStringArray(s.consumedTxIds);
  if (!txSnap.ok) return txSnap;
  s.consumedTxIds = txSnap.value;
  return { ok: true, state: s };
}

function readTxPayload(input, requiredFields) {
  if (!safeIsPlainObject(input)) return { ok: false, error: 'INVALID_INPUT' };
  const out = {};
  for (const field of requiredFields) {
    const r = safeReadOwnData(input, field);
    if (!r.ok) return r;
    if (!r.exists) return { ok: false, error: `MISSING_FIELD_${field}` };
    out[field] = r.value;
  }
  return { ok: true, value: out };
}

export function createWildHorseState(input) {
  const r = readTxPayload(input, ['horseUid', 'archetypeId', 'seed', 'timeMs']);
  if (!r.ok) return FAIL(r.error);
  const { horseUid, archetypeId, seed, timeMs } = r.value;
  if (!isStrictString(horseUid)) return FAIL('INVALID_HORSE_UID');
  if (!Object.prototype.hasOwnProperty.call(WILD_HORSE_ARCHETYPES, archetypeId)) return FAIL('UNKNOWN_ARCHETYPE');
  if (!isStrictNonNegInt(seed, 0xffffffff)) return FAIL('INVALID_SEED');
  if (!isStrictNonNegInt(timeMs, MAX_TIME_MS)) return FAIL('INVALID_TIME');
  const arch = WILD_HORSE_ARCHETYPES[archetypeId];
  const state = freezeState({
    horseUid,
    archetypeId,
    status: 'wild_spotted',
    calmSteps: 0,
    calmNeeded: arch.baseCalmNeeded,
    temper: 70,
    attempts: 0,
    maxAttempts: 3,
    seed,
    stabled: false,
    stableId: null,
    saddleId: null,
    bardingId: null,
    revision: 0,
    lastTimeMs: timeMs,
    consumedTxIds: [],
  });
  return Object.freeze({ ok: true, state, applied: false, verified: false, requiresHostCas: true });
}

export function computeMountSpeed(rawState, opts = {}) {
  const vs = validateAndReadState(rawState);
  if (!vs.ok) return FAIL(vs.error);
  if (!safeIsPlainObject(opts)) return FAIL('INVALID_OPTIONS');
  const sprintingRead = safeReadOwnData(opts, 'sprinting');
  if (!sprintingRead.ok) return FAIL(sprintingRead.error);
  const sprinting = sprintingRead.exists ? sprintingRead.value : false;
  if (typeof sprinting !== 'boolean') return FAIL('INVALID_SPRINT_FLAG');

  const s = vs.state;
  const arch = WILD_HORSE_ARCHETYPES[s.archetypeId];
  const saddle = s.saddleId ? TACK_CATALOG[s.saddleId] : null;
  const barding = s.bardingId ? TACK_CATALOG[s.bardingId] : null;

  const canRide = s.status === 'tamed' || s.status === 'stabled';
  if (!canRide) {
    return Object.freeze({
      ok: true,
      mountable: false,
      speedPct: 0,
      speedMps: 0,
      armor: 0,
      staminaBonus: 0,
      saddleId: s.saddleId,
      bardingId: s.bardingId,
      applied: false,
      verified: false,
    });
  }

  let speedPct = arch.baseSpeedPct;
  let sprintPct = sprinting ? 20 : 0;
  let staminaBonus = 0;
  let armor = 0;

  if (saddle) {
    speedPct += saddle.speedBonusPct;
    if (sprinting) sprintPct += saddle.sprintBonusPct;
    staminaBonus += saddle.staminaBonus;
    armor += saddle.armor;
  }
  if (barding) {
    speedPct += barding.speedBonusPct;
    if (sprinting) sprintPct += barding.sprintBonusPct;
    staminaBonus += barding.staminaBonus;
    armor += barding.armor;
  }

  const maxPct = Math.round(MOUNT_SPRINT_CAP_MULT * 100); // 210%
  const baseCapPct = Math.round(WARHORSE_SPEED_MULT * 100); // 175% (비질주 기본 상한)
  const effectiveCap = sprinting ? maxPct : Math.max(baseCapPct, arch.baseSpeedPct);
  const rawTotalPct = speedPct + sprintPct;
  const clampedPct = Math.max(100, Math.min(effectiveCap, rawTotalPct));
  const speedMps = Number((BASE_WALK_MPS * (clampedPct / 100)).toFixed(2));

  return Object.freeze({
    ok: true,
    mountable: true,
    sprinting,
    speedPct: clampedPct,
    rawSpeedPct: rawTotalPct,
    speedMps,
    armor,
    staminaBonus,
    saddleId: s.saddleId,
    bardingId: s.bardingId,
    applied: false,
    verified: false,
  });
}

export function stepWildHorseTaming(rawState, input) {
  const vs = validateAndReadState(rawState);
  if (!vs.ok) return FAIL(vs.error);
  const r = readTxPayload(input, ['action', 'txId', 'timeMs']);
  if (!r.ok) return FAIL(r.error);
  const { action, txId, timeMs } = r.value;
  if (!isStrictString(action, 32)) return FAIL('INVALID_ACTION');
  if (!isStrictString(txId)) return FAIL('INVALID_TX_ID');
  if (!isStrictNonNegInt(timeMs, MAX_TIME_MS)) return FAIL('INVALID_TIME');

  const s = vs.state;
  if (timeMs < s.lastTimeMs) return FAIL('TIME_REGRESSION');
  if (s.consumedTxIds.includes(txId)) return FAIL('DUPLICATE_TX_ID');
  if (s.consumedTxIds.length >= MAX_CONSUMED_TX) return FAIL('TX_LEDGER_FULL');
  if (s.revision >= MAX_REVISION) return FAIL('REVISION_EXHAUSTED');

  const next = { ...s, consumedTxIds: [...s.consumedTxIds, txId], revision: s.revision + 1, lastTimeMs: timeMs };

  if (action === 'approach') {
    if (s.status !== 'wild_spotted') return FAIL('INVALID_TRANSITION', `${s.status}->approach`);
    const stealthRead = safeReadOwnData(input, 'crouched');
    if (!stealthRead.ok) return FAIL(stealthRead.error);
    const crouched = stealthRead.exists ? stealthRead.value : false;
    if (typeof crouched !== 'boolean') return FAIL('INVALID_CROUCHED_FLAG');
    next.status = 'approaching';
    next.temper = Math.max(0, Math.min(100, s.temper + (crouched ? -10 : 12)));
    return Object.freeze({ ok: true, state: freezeState(next), event: 'HORSE_APPROACHED', applied: false, verified: false, requiresHostCas: true });
  }

  if (action === 'calm') {
    if (s.status !== 'approaching' && s.status !== 'calmed') return FAIL('INVALID_TRANSITION', `${s.status}->calm`);
    const calmSteps = s.calmSteps + 1;
    const temper = Math.max(10, s.temper - 18);
    next.calmSteps = calmSteps;
    next.temper = temper;
    next.status = calmSteps >= s.calmNeeded ? 'calmed' : 'approaching';
    return Object.freeze({ ok: true, state: freezeState(next), event: next.status === 'calmed' ? 'HORSE_CALMED' : 'HORSE_SOOTHED', applied: false, verified: false, requiresHostCas: true });
  }

  if (action === 'attempt_tame') {
    if (s.status !== 'calmed') return FAIL('HORSE_NOT_CALMED', s.status);
    if (s.attempts >= s.maxAttempts) return FAIL('MAX_ATTEMPTS_EXCEEDED');
    const arch = WILD_HORSE_ARCHETYPES[s.archetypeId];
    const roll = seededUnit(s.seed, s.attempts + s.revision) * 100;
    const calmBonus = Math.max(0, (s.calmSteps - s.calmNeeded) * 8);
    const temperPenalty = Math.max(0, (s.temper - 30) * 0.5);
    const threshold = Math.max(5, Math.min(95, arch.tameChancePct + calmBonus - temperPenalty));
    next.attempts = s.attempts + 1;
    if (roll < threshold) {
      next.status = 'tamed';
      next.temper = 15;
      return Object.freeze({
        ok: true,
        state: freezeState(next),
        event: 'HORSE_TAMED',
        roll: Number(roll.toFixed(2)),
        threshold: Number(threshold.toFixed(2)),
        applied: false,
        verified: false,
        requiresHostCas: true,
      });
    }
    if (next.attempts >= s.maxAttempts) {
      next.status = 'fled';
      return Object.freeze({
        ok: true,
        state: freezeState(next),
        event: 'HORSE_FLED',
        roll: Number(roll.toFixed(2)),
        threshold: Number(threshold.toFixed(2)),
        applied: false,
        verified: false,
        requiresHostCas: true,
      });
    }
    next.temper = Math.min(100, s.temper + 15);
    return Object.freeze({
      ok: true,
      state: freezeState(next),
      event: 'TAME_FAILED_RETRY',
      roll: Number(roll.toFixed(2)),
      threshold: Number(threshold.toFixed(2)),
      applied: false,
      verified: false,
      requiresHostCas: true,
    });
  }

  if (action === 'register_stable') {
    if (s.status !== 'tamed') return FAIL('ONLY_TAMED_CAN_STABLE', s.status);
    const stableRead = safeReadOwnData(input, 'stableId');
    if (!stableRead.ok) return FAIL(stableRead.error);
    if (!stableRead.exists || !isStrictString(stableRead.value)) return FAIL('INVALID_STABLE_ID');
    next.status = 'stabled';
    next.stabled = true;
    next.stableId = stableRead.value;
    return Object.freeze({ ok: true, state: freezeState(next), event: 'HORSE_STABLED', applied: false, verified: false, requiresHostCas: true });
  }

  if (action === 'equip_tack') {
    if (s.status !== 'tamed' && s.status !== 'stabled') return FAIL('CANNOT_EQUIP_WILD_HORSE', s.status);
    const tackRead = safeReadOwnData(input, 'tackId');
    if (!tackRead.ok) return FAIL(tackRead.error);
    if (!tackRead.exists || !isStrictString(tackRead.value)) return FAIL('INVALID_TACK_ID');
    if (!Object.prototype.hasOwnProperty.call(TACK_CATALOG, tackRead.value)) return FAIL('UNKNOWN_TACK_ID');
    const tack = TACK_CATALOG[tackRead.value];
    let returnedTackId = null;
    if (tack.slot === 'saddle') {
      if (s.saddleId === tack.id) return FAIL('TACK_ALREADY_EQUIPPED', tack.id);
      returnedTackId = s.saddleId;
      next.saddleId = tack.id;
    } else {
      if (s.bardingId === tack.id) return FAIL('TACK_ALREADY_EQUIPPED', tack.id);
      returnedTackId = s.bardingId;
      next.bardingId = tack.id;
    }
    return Object.freeze({
      ok: true,
      state: freezeState(next),
      event: 'TACK_EQUIPPED',
      slot: tack.slot,
      equippedTackId: tack.id,
      returnedTackId,
      applied: false,
      verified: false,
      requiresHostCas: true,
    });
  }

  if (action === 'unequip_tack') {
    if (s.status !== 'tamed' && s.status !== 'stabled') return FAIL('CANNOT_UNEQUIP_WILD_HORSE', s.status);
    const slotRead = safeReadOwnData(input, 'slot');
    if (!slotRead.ok) return FAIL(slotRead.error);
    if (!slotRead.exists || (slotRead.value !== 'saddle' && slotRead.value !== 'barding')) return FAIL('INVALID_TACK_SLOT');
    const slot = slotRead.value;
    const prev = slot === 'saddle' ? s.saddleId : s.bardingId;
    if (prev === null) return FAIL('SLOT_ALREADY_EMPTY', slot);
    if (slot === 'saddle') next.saddleId = null;
    else next.bardingId = null;
    return Object.freeze({
      ok: true,
      state: freezeState(next),
      event: 'TACK_UNEQUIPPED',
      slot,
      returnedTackId: prev,
      applied: false,
      verified: false,
      requiresHostCas: true,
    });
  }

  return FAIL('UNKNOWN_ACTION', action);
}
