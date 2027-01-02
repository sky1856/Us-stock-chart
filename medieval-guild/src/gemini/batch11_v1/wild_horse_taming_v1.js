/**
 * Dark Salt — Batch 11
 * wild_horse_taming_v1.js
 *
 * 무안장 야생마 길들이기 & 안장/마갑 분리 장착 상태 머신 (순수 ESM · 의존성 0 · import 0)
 * - 필드 발견(spotted) -> 접근/진정(calming) -> 길들이기 성공/실패(tamed | fled) -> 마구간 등록(stabled)
 * - 가죽 안장(saddle_leather) / 기사 안장(saddle_knight) / 마갑(barding_iron, barding_knight) 분리 장착·교체
 * - mount_system.js 정본 매핑: 도보 기본 4.20 m/s · 군마 기본 175% (7.35 m/s) · 질주 = 탑승 배율 x1.20 · 상한 210% (8.82 m/s)
 * - own data descriptor 검증, getter/Proxy(revoked 포함)/타입 강제변환(toString 등) 차단, 시드 기반 결정론적 난수(Math.random 미사용)
 * - 소유(horseUid)/장비(saddleId·bardingId 카탈로그 id)는 호스트가 실소유·장비 인스턴스 UID를 검증하기 전까지
 *   verified=false · applied=false 인 후보(candidate)일 뿐이며, 이 모듈만으로 소유/장착이 확정되지 않는다.
 *
 * v1.1.0 (닷 반례 보완): revoked Proxy 전 공개 경계·중첩 fail-closed, archetypeId 등 id 문자열 선검증
 * (객체 toString 실행/저장 금지), calmSteps 상한 20 고착 방지, stabled 양방향 일관성,
 * mount_system 정본 속도식(군마 175 캡 · 질주 x1.20 · 210 캡) 및 소유/장비 후보 경계 명시.
 */

export const MODULE_VERSION = '1.1.0';
export const BASE_WALK_MPS = 4.20;
export const WARHORSE_SPEED_MULT = 1.75; // 175% = 7.35 m/s
export const WARHORSE_BASE_PCT = 175; // mount_system 정본 군마 기본
export const MOUNT_SPRINT_MULT = 1.20; // mount_system 정본 질주 배율 (탑승 배율 x1.20)
export const MOUNT_SPRINT_CAP_MULT = 2.10; // 210% = 8.82 m/s
export const MOUNT_SPRINT_CAP_PCT = 210;
export const MAX_CALM_STEPS = 20;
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

/**
 * mount_system.js 정본과의 명시 매핑 (후보 경계).
 * - 속도: 아키타입 후보 변형 속도(165/175/180)는 정본 군마 175%를 넘지 못하게 캡하고,
 *   택(안장/마갑) 속도 보너스는 그 위에 더하며, 질주는 +20%p 가산이 아니라 탑승 배율 x1.20,
 *   절대 상한은 210%(8.82 m/s)다.
 * - 소유: state.horseUid 는 후보 마운트 UID 주장일 뿐 실소유 증명이 아니다.
 * - 장비: state.saddleId/bardingId 는 카탈로그 id일 뿐 장비 인스턴스 UID가 아니며,
 *   mount_system 의 barding:boolean 등으로의 반영은 호스트가 인스턴스 UID를 검증한 뒤에만 가능하다.
 * 따라서 모든 결과는 verified=false · applied=false · candidateOnly=true 이다.
 */
export const MOUNT_SYSTEM_MAPPING = Object.freeze({
  sourceModule: 'mount_system.js',
  candidateOnly: true,
  verified: false,
  applied: false,
  requiresHostVerification: true,
  requiresHostCas: true,
  speed: Object.freeze({
    baseWalkMps: BASE_WALK_MPS,
    warhorseBasePct: WARHORSE_BASE_PCT,
    warhorseMult: WARHORSE_SPEED_MULT,
    sprintMult: MOUNT_SPRINT_MULT,
    sprintCapPct: MOUNT_SPRINT_CAP_PCT,
    sprintCapMps: 8.82,
    formula: 'min(210, (min(175, archetypeBaseSpeedPct) + tackSpeedBonusPct) * (sprinting ? 1.20 : 1) + (sprinting ? tackSprintBonusPct : 0))',
  }),
  archetypes: Object.freeze({
    plains_bay: Object.freeze({ candidateVariantPct: 165, canonicalBasePct: WARHORSE_BASE_PCT }),
    ash_warhorse: Object.freeze({ candidateVariantPct: 175, canonicalBasePct: WARHORSE_BASE_PCT }),
    ridge_stallion: Object.freeze({ candidateVariantPct: 180, canonicalBasePct: WARHORSE_BASE_PCT }),
  }),
  ownership: Object.freeze({
    stateField: 'horseUid',
    role: 'candidate_mount_uid_claim',
    verified: false,
    applied: false,
    hostMustVerifyOwnership: true,
  }),
  equipment: Object.freeze({
    saddle: Object.freeze({
      stateField: 'saddleId',
      catalogIds: Object.freeze(['saddle_leather', 'saddle_knight']),
      catalogIdOnly: true,
      instanceUid: null,
      instanceUidVerified: false,
      verified: false,
      applied: false,
      hostMustVerifyEquipmentUid: true,
    }),
    barding: Object.freeze({
      stateField: 'bardingId',
      catalogIds: Object.freeze(['barding_iron', 'barding_knight']),
      mountSystemField: 'barding',
      mountSystemType: 'boolean',
      catalogIdOnly: true,
      instanceUid: null,
      instanceUidVerified: false,
      verified: false,
      applied: false,
      hostMustVerifyEquipmentUid: true,
    }),
  }),
});

const FAIL = (error, detail = null) => Object.freeze({
  ok: false,
  error,
  detail,
  applied: false,
  verified: false,
  candidateOnly: true,
  requiresHostVerification: true,
  requiresHostCas: true,
});

function safeIsPlainObject(value) {
  // Array.isArray 도 try 안에서: revoked Proxy 에서는 IsArray 자체가 TypeError 를 던진다.
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function ownershipCandidate(horseUid, stableId = null) {
  return Object.freeze({
    horseUid,
    stableId,
    verified: false,
    applied: false,
    candidateOnly: true,
    requiresHostVerification: true,
    hostMustVerifyOwnership: true,
  });
}

function equipmentCandidate(slot, catalogId) {
  return Object.freeze({
    slot,
    catalogId,
    instanceUid: null,
    instanceUidVerified: false,
    verified: false,
    applied: false,
    candidateOnly: true,
    requiresHostVerification: true,
    hostMustVerifyEquipmentUid: true,
  });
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
  // id 는 문자열 선검증 후에만 조회한다 — 객체/Symbol 의 toString·Symbol.toPrimitive 실행 금지.
  if (!isStrictString(s.archetypeId, 64) || !Object.prototype.hasOwnProperty.call(WILD_HORSE_ARCHETYPES, s.archetypeId)) return { ok: false, error: 'UNKNOWN_ARCHETYPE' };
  if (!isStrictString(s.status, 32) || !HORSE_STATES.includes(s.status)) return { ok: false, error: 'INVALID_STATUS' };
  if (!isStrictNonNegInt(s.calmSteps, MAX_CALM_STEPS) || !isStrictNonNegInt(s.calmNeeded, MAX_CALM_STEPS) || s.calmNeeded < 1) return { ok: false, error: 'INVALID_CALM_COUNT' };
  if (!isStrictFiniteNumber(s.temper, 0, 100)) return { ok: false, error: 'INVALID_TEMPER' };
  if (!isStrictNonNegInt(s.attempts, 20) || !isStrictNonNegInt(s.maxAttempts, 20) || s.maxAttempts < 1 || s.attempts > s.maxAttempts) return { ok: false, error: 'INVALID_ATTEMPTS' };
  if (!isStrictNonNegInt(s.seed, 0xffffffff)) return { ok: false, error: 'INVALID_SEED' };
  if (typeof s.stabled !== 'boolean') return { ok: false, error: 'INVALID_STABLED_FLAG' };
  if (s.stableId !== null && !isStrictString(s.stableId)) return { ok: false, error: 'INVALID_STABLE_ID' };
  // HR-01: status/stabled/stableId 양방향 일관성 (한쪽만 stabled 인 위조·복원 상태 거부)
  if ((s.status === 'stabled') !== s.stabled) return { ok: false, error: 'STATE_INCONSISTENT_STABLED' };
  if (s.stabled && s.stableId === null) return { ok: false, error: 'STATE_INCONSISTENT_STABLED' };
  if (!s.stabled && s.stableId !== null) return { ok: false, error: 'STATE_INCONSISTENT_STABLED' };
  if (s.saddleId !== null) {
    if (!isStrictString(s.saddleId, 64)) return { ok: false, error: 'INVALID_SADDLE_ID' };
    const t = TACK_CATALOG[s.saddleId];
    if (!t || t.slot !== 'saddle') return { ok: false, error: 'INVALID_SADDLE_ID' };
  }
  if (s.bardingId !== null) {
    if (!isStrictString(s.bardingId, 64)) return { ok: false, error: 'INVALID_BARDING_ID' };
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

// 성공 상태는 반환 전에 자체 validate 를 다시 통과해야 한다 —
// 자기 소비 함수가 거부하는 상태(calm 21 등)를 성공으로 내보내지 않는다.
function okState(next, extra = {}) {
  const state = freezeState(next);
  const v = validateAndReadState(state);
  if (!v.ok) return FAIL(v.error);
  return Object.freeze({
    ok: true,
    state,
    ...extra,
    applied: false,
    verified: false,
    candidateOnly: true,
    requiresHostVerification: true,
    requiresHostCas: true,
  });
}

function createWildHorseStateInternal(input) {
  const r = readTxPayload(input, ['horseUid', 'archetypeId', 'seed', 'timeMs']);
  if (!r.ok) return FAIL(r.error);
  const { horseUid, archetypeId, seed, timeMs } = r.value;
  if (!isStrictString(horseUid)) return FAIL('INVALID_HORSE_UID');
  // 문자열 선검증: 객체 archetypeId 의 toString/Symbol.toPrimitive 를 실행하거나 저장하지 않는다.
  if (!isStrictString(archetypeId, 64) || !Object.prototype.hasOwnProperty.call(WILD_HORSE_ARCHETYPES, archetypeId)) return FAIL('UNKNOWN_ARCHETYPE');
  if (!isStrictNonNegInt(seed, 0xffffffff)) return FAIL('INVALID_SEED');
  if (!isStrictNonNegInt(timeMs, MAX_TIME_MS)) return FAIL('INVALID_TIME');
  const arch = WILD_HORSE_ARCHETYPES[archetypeId];
  return okState({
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
  }, { ownershipCandidate: ownershipCandidate(horseUid), mountSystemMapping: MOUNT_SYSTEM_MAPPING });
}

// 공개 경계 fail-closed: revoked Proxy 등 어떤 입력에서도 예외가 새지 않는다.
export function createWildHorseState(input) {
  try {
    return createWildHorseStateInternal(input);
  } catch {
    return FAIL('PROXY_OR_TRAP_ERROR');
  }
}

function computeMountSpeedInternal(rawState, opts = {}) {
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

  const boundary = {
    horseUid: s.horseUid,
    ownershipCandidate: ownershipCandidate(s.horseUid, s.stableId),
    equipmentCandidates: Object.freeze({
      saddle: equipmentCandidate('saddle', s.saddleId),
      barding: equipmentCandidate('barding', s.bardingId),
    }),
    mountSystemMapping: MOUNT_SYSTEM_MAPPING,
    applied: false,
    verified: false,
    candidateOnly: true,
    requiresHostVerification: true,
    requiresHostCas: true,
  };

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
      ...boundary,
    });
  }

  // mount_system 정본: 아키타입 후보 속도는 군마 175% 캡, 택 보너스는 그 위에 반영(HR-03),
  // 질주는 +20%p 가산이 아니라 탑승 배율 x1.20(HR-04), 절대 상한 210%.
  const archetypeBaseSpeedPct = arch.baseSpeedPct;
  const cappedArchetypeBasePct = Math.min(WARHORSE_BASE_PCT, archetypeBaseSpeedPct);
  let tackSpeedBonusPct = 0;
  let tackSprintBonusPct = 0;
  let staminaBonus = 0;
  let armor = 0;
  for (const tack of [saddle, barding]) {
    if (!tack) continue;
    tackSpeedBonusPct += tack.speedBonusPct;
    tackSprintBonusPct += tack.sprintBonusPct;
    staminaBonus += tack.staminaBonus;
    armor += tack.armor;
  }
  const ridingBasePct = cappedArchetypeBasePct + tackSpeedBonusPct;
  const rawTotalPct = sprinting
    ? ridingBasePct * MOUNT_SPRINT_MULT + tackSprintBonusPct
    : ridingBasePct;
  const clampedPct = Math.max(100, Math.min(MOUNT_SPRINT_CAP_PCT, rawTotalPct));
  const speedMps = Number((BASE_WALK_MPS * (clampedPct / 100)).toFixed(2));

  return Object.freeze({
    ok: true,
    mountable: true,
    sprinting,
    speedPct: Number(clampedPct.toFixed(2)),
    rawSpeedPct: Number(rawTotalPct.toFixed(2)),
    speedMps,
    armor,
    staminaBonus,
    saddleId: s.saddleId,
    bardingId: s.bardingId,
    canonicalBasePct: WARHORSE_BASE_PCT,
    archetypeBaseSpeedPct,
    cappedArchetypeBasePct,
    tackSpeedBonusPct,
    tackSprintBonusPct: sprinting ? tackSprintBonusPct : 0,
    sprintMult: sprinting ? MOUNT_SPRINT_MULT : 1,
    capPct: MOUNT_SPRINT_CAP_PCT,
    ...boundary,
  });
}

export function computeMountSpeed(rawState, opts = {}) {
  try {
    return computeMountSpeedInternal(rawState, opts);
  } catch {
    return FAIL('PROXY_OR_TRAP_ERROR');
  }
}

function stepWildHorseTamingInternal(rawState, input) {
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
    return okState(next, { event: 'HORSE_APPROACHED' });
  }

  if (action === 'calm') {
    if (s.status !== 'approaching' && s.status !== 'calmed') return FAIL('INVALID_TRANSITION', `${s.status}->calm`);
    // HR-02: 상한(20)에서 더 진정시키면 validate 가 거부하는 21 상태가 되어 고착된다 — tx 미소비로 거부.
    if (s.calmSteps >= MAX_CALM_STEPS) return FAIL('CALM_LIMIT_EXCEEDED', s.calmSteps);
    const calmSteps = s.calmSteps + 1;
    const temper = Math.max(10, s.temper - 18);
    next.calmSteps = calmSteps;
    next.temper = temper;
    next.status = calmSteps >= s.calmNeeded ? 'calmed' : 'approaching';
    return okState(next, { event: next.status === 'calmed' ? 'HORSE_CALMED' : 'HORSE_SOOTHED' });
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
      return okState(next, {
        event: 'HORSE_TAMED',
        roll: Number(roll.toFixed(2)),
        threshold: Number(threshold.toFixed(2)),
        ownershipCandidate: ownershipCandidate(s.horseUid, s.stableId),
      });
    }
    if (next.attempts >= s.maxAttempts) {
      next.status = 'fled';
      return okState(next, {
        event: 'HORSE_FLED',
        roll: Number(roll.toFixed(2)),
        threshold: Number(threshold.toFixed(2)),
        ownershipCandidate: ownershipCandidate(s.horseUid, s.stableId),
      });
    }
    next.temper = Math.min(100, s.temper + 15);
    return okState(next, {
      event: 'TAME_FAILED_RETRY',
      roll: Number(roll.toFixed(2)),
      threshold: Number(threshold.toFixed(2)),
      ownershipCandidate: ownershipCandidate(s.horseUid, s.stableId),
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
    return okState(next, { event: 'HORSE_STABLED', ownershipCandidate: ownershipCandidate(s.horseUid, stableRead.value), mountSystemMapping: MOUNT_SYSTEM_MAPPING });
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
    return okState(next, {
      event: 'TACK_EQUIPPED',
      slot: tack.slot,
      equippedTackId: tack.id,
      returnedTackId,
      ownershipCandidate: ownershipCandidate(s.horseUid, s.stableId),
      equipmentCandidate: equipmentCandidate(tack.slot, tack.id),
      returnedEquipmentCandidate: returnedTackId ? equipmentCandidate(tack.slot, returnedTackId) : null,
      mountSystemMapping: MOUNT_SYSTEM_MAPPING,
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
    return okState(next, {
      event: 'TACK_UNEQUIPPED',
      slot,
      returnedTackId: prev,
      ownershipCandidate: ownershipCandidate(s.horseUid, s.stableId),
      equipmentCandidate: equipmentCandidate(slot, prev),
      mountSystemMapping: MOUNT_SYSTEM_MAPPING,
    });
  }

  return FAIL('UNKNOWN_ACTION', action);
}

export function stepWildHorseTaming(rawState, input) {
  try {
    return stepWildHorseTamingInternal(rawState, input);
  } catch {
    return FAIL('PROXY_OR_TRAP_ERROR');
  }
}
