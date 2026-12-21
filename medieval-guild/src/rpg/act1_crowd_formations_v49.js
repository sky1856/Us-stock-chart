// act1_crowd_formations_v49.js — III7 몬스터·동료 군집 대형 프리셋 (순수 ES module)
// 포위 · 원거리 산개 · 보스 호위 대형의 RVO 목표/반발 프리셋과 순수 계획 함수.
// DOM / Math.random / 타이머 / 네트워크 없음. 본편(index.html, dungeon3d.js, town_v45.js) 미연동.
//
// 숫자(반경·간격·가중치·속도)는 전부 "테스트 가설"이다. 실제 RVO/이동/밸런스로
// 검증된 값이 아니며, 본편 통합 시 실측으로 조정해야 한다.

export const VERIFICATION_LEVELS = Object.freeze({
  moduleQa: 'verified-by-node-qa',
  mainIntegration: 'unverified',
  realRvoMovement: 'unverified',
  realDevice: 'unverified',
});

export const NUMERIC_HYPOTHESIS_NOTE =
  '모든 반경·간격·반발 가중치·최대 속도는 테스트 가설이며 실제 RVO/이동/밸런스 검증 전이다.';

export const CROWD_FORMATION_LIMITS = Object.freeze({
  maxFormations: 32,
  maxSlotsPerFormation: 64,
  maxMembersPerPlan: 64,
  maxAgentsPerRepulsionPlan: 128,
  maxRadius: 50,
  maxMinSpacing: 20,
  maxNeighborRadius: 50,
  maxRepulsionWeight: 10,
  maxSpeed: 20,
  maxCoordinateAbs: 10000,
  maxBodyRadius: 5,
});

const TWO_PI = Math.PI * 2;
const EPS = 1e-9;
const ID_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;
// 한글 이름만 허용: 숫자·영어 문자 포함 시 거부한다.
const NAME_KO_PATTERN = /^[가-힣][가-힣· ]{0,30}[가-힣]$|^[가-힣]$/;
const FORBIDDEN_KEYS = new Set([
  '__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty',
]);
const ROLES = new Set(['monster', 'companion']);
const CENTER_KINDS = new Set(['target', 'ally', 'boss']);
// 보스 호위의 중심은 정본 blood_lord 로 고정한다(다른 보스 id 로의 임의 매핑 금지).
export const BOSS_ESCORT_CENTER_ID = 'blood_lord';

const FORMATION_KEYS = new Set([
  'id', 'nameKo', 'role', 'centerKind', 'centerId', 'slots',
  'minSpacing', 'neighborRadius', 'repulsionWeight', 'maxSpeed', 'maxMembers',
]);
const SLOT_KEYS = new Set(['slotId', 'angleRad', 'radius']);
const MEMBER_KEYS = new Set(['id', 'role', 'alive']);
const AGENT_KEYS = new Set(['id', 'x', 'z', 'alive', 'bodyRadius']);
const CENTER_KEYS = new Set(['x', 'z']);
const ASSIGNMENT_KEYS = new Set(['memberId', 'slotId', 'slotIndex']);

// ---------------------------------------------------------------------------
// descriptor 스냅샷 (fail-closed)
// 입력 객체의 getter 를 절대 실행하지 않는다. accessor descriptor, sparse 배열,
// 프로토타입 오염 키, 허용 외 키, 비열거 속성은 전부 거부한다.
// ---------------------------------------------------------------------------

function isPlainRecord(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function snapshotRecord(input, allowedKeys, label, errors) {
  let descriptors;
  try {
    if (!isPlainRecord(input)) {
      errors.push(`${label}:not-plain-object`);
      return null;
    }
    descriptors = Object.getOwnPropertyDescriptors(input);
  } catch {
    errors.push(`${label}:descriptor-read-failed`);
    return null;
  }
  const out = Object.create(null);
  for (const key of Reflect.ownKeys(descriptors)) {
    if (typeof key !== 'string') {
      errors.push(`${label}:symbol-key`);
      return null;
    }
    if (FORBIDDEN_KEYS.has(key)) {
      errors.push(`${label}:forbidden-key:${key}`);
      return null;
    }
    if (!allowedKeys.has(key)) {
      errors.push(`${label}:unknown-key:${key}`);
      return null;
    }
    const desc = descriptors[key];
    if (!('value' in desc)) {
      // getter/setter 는 실행하지 않고 거부한다.
      errors.push(`${label}:accessor-not-allowed:${key}`);
      return null;
    }
    if (!desc.enumerable) {
      errors.push(`${label}:non-enumerable:${key}`);
      return null;
    }
    out[key] = desc.value;
  }
  return out;
}

function snapshotArray(input, maxLength, label, errors) {
  let descriptors;
  try {
    if (!Array.isArray(input) || Object.getPrototypeOf(input) !== Array.prototype) {
      errors.push(`${label}:not-array`);
      return null;
    }
    descriptors = Object.getOwnPropertyDescriptors(input);
  } catch {
    errors.push(`${label}:descriptor-read-failed`);
    return null;
  }
  const lengthDesc = descriptors.length;
  if (!lengthDesc || !('value' in lengthDesc) || !Number.isInteger(lengthDesc.value)
      || lengthDesc.value < 0 || lengthDesc.value > maxLength) {
    errors.push(`${label}:bad-length`);
    return null;
  }
  const length = lengthDesc.value;
  const out = new Array(length);
  for (const key of Reflect.ownKeys(descriptors)) {
    if (key === 'length') continue;
    if (typeof key !== 'string' || !/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= length) {
      errors.push(`${label}:extra-key:${String(key)}`);
      return null;
    }
    const desc = descriptors[key];
    if (!('value' in desc)) {
      errors.push(`${label}:accessor-not-allowed:${key}`);
      return null;
    }
    if (!desc.enumerable) {
      errors.push(`${label}:non-enumerable:${key}`);
      return null;
    }
    out[Number(key)] = desc.value;
  }
  for (let i = 0; i < length; i += 1) {
    if (!(i in out)) {
      errors.push(`${label}:sparse:${i}`);
      return null;
    }
  }
  return out;
}

function checkId(value, label, errors) {
  if (typeof value !== 'string' || !ID_PATTERN.test(value) || FORBIDDEN_KEYS.has(value)) {
    errors.push(`${label}:bad-id`);
    return false;
  }
  return true;
}

function checkFiniteIn(value, min, max, label, errors, { minExclusive = false } = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value)
      || (minExclusive ? value <= min : value < min) || value > max) {
    errors.push(`${label}:out-of-range`);
    return false;
  }
  return true;
}

function requireKeys(record, keys, label, errors) {
  let ok = true;
  for (const key of keys) {
    if (!(key in record)) {
      errors.push(`${label}:missing:${key}`);
      ok = false;
    }
  }
  return ok;
}

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

function fail(errors) {
  const err = new TypeError(`crowd-formations: ${errors.join(', ')}`);
  err.code = errors[0];
  err.errors = Object.freeze([...errors]);
  throw err;
}

// ---------------------------------------------------------------------------
// 프리셋 (숫자는 테스트 가설)
// 슬롯 각도는 0 rad = 중심 기준 +x 방향, 반시계 방향으로 증가한다.
// ---------------------------------------------------------------------------

function ringSlots(prefix, count, radius, startAngleRad = 0) {
  const slots = [];
  for (let i = 0; i < count; i += 1) {
    slots.push({
      slotId: `${prefix}_${i}`,
      angleRad: (startAngleRad + (TWO_PI * i) / count) % TWO_PI,
      radius,
    });
  }
  return slots;
}

export const CROWD_FORMATIONS = deepFreeze([
  {
    id: 'encircle_target',
    nameKo: '포위 대형',
    role: 'monster',
    centerKind: 'target',
    centerId: null,
    slots: ringSlots('encircle', 8, 2.2),
    minSpacing: 1.2,
    neighborRadius: 2.5,
    repulsionWeight: 3.0,
    maxSpeed: 3.2,
    maxMembers: 8,
  },
  {
    id: 'ranged_scatter_monsters',
    nameKo: '몬스터 원거리 산개',
    role: 'monster',
    centerKind: 'target',
    centerId: null,
    slots: ringSlots('ranged_monster', 8, 6.0, Math.PI / 8),
    minSpacing: 2.4,
    neighborRadius: 4.0,
    repulsionWeight: 2.0,
    maxSpeed: 2.6,
    maxMembers: 8,
  },
  {
    id: 'ranged_scatter_companions',
    nameKo: '동료 원거리 산개',
    role: 'companion',
    centerKind: 'ally',
    centerId: null,
    slots: ringSlots('ranged_companion', 6, 5.0, Math.PI / 6),
    minSpacing: 2.2,
    neighborRadius: 3.5,
    repulsionWeight: 2.4,
    maxSpeed: 3.6,
    maxMembers: 6,
  },
  {
    id: 'boss_escort_blood_lord',
    nameKo: '보스 호위 대형',
    role: 'monster',
    centerKind: 'boss',
    // 정본 보스 id. azgorath 등 다른 이름으로 바꾸지 않는다.
    centerId: BOSS_ESCORT_CENTER_ID,
    slots: ringSlots('escort', 6, 3.0),
    minSpacing: 1.6,
    neighborRadius: 3.0,
    repulsionWeight: 3.6,
    maxSpeed: 3.0,
    maxMembers: 6,
  },
]);

// ---------------------------------------------------------------------------
// 검증
// ---------------------------------------------------------------------------

export function validateCrowdFormation(input) {
  const errors = [];
  const rec = snapshotRecord(input, FORMATION_KEYS, 'formation', errors);
  if (!rec) return Object.freeze({ ok: false, errors: Object.freeze(errors) });
  if (!requireKeys(rec, [...FORMATION_KEYS], 'formation', errors)) {
    return Object.freeze({ ok: false, errors: Object.freeze(errors) });
  }

  checkId(rec.id, 'formation.id', errors);
  if (typeof rec.nameKo !== 'string' || !NAME_KO_PATTERN.test(rec.nameKo)) {
    errors.push('formation.nameKo:must-be-korean-without-digits-or-latin');
  }
  if (!ROLES.has(rec.role)) errors.push('formation.role:bad-role');
  if (!CENTER_KINDS.has(rec.centerKind)) errors.push('formation.centerKind:bad-center-kind');
  if (rec.centerKind === 'boss') {
    if (rec.centerId !== BOSS_ESCORT_CENTER_ID) {
      errors.push('formation.centerId:boss-center-must-be-blood_lord');
    }
  } else if (rec.centerId !== null) {
    errors.push('formation.centerId:must-be-null-unless-boss');
  }

  checkFiniteIn(rec.minSpacing, 0, CROWD_FORMATION_LIMITS.maxMinSpacing,
    'formation.minSpacing', errors, { minExclusive: true });
  checkFiniteIn(rec.neighborRadius, 0, CROWD_FORMATION_LIMITS.maxNeighborRadius,
    'formation.neighborRadius', errors, { minExclusive: true });
  if (Number.isFinite(rec.minSpacing) && Number.isFinite(rec.neighborRadius)
      && rec.neighborRadius < rec.minSpacing) {
    errors.push('formation.neighborRadius:below-min-spacing');
  }
  checkFiniteIn(rec.repulsionWeight, 0, CROWD_FORMATION_LIMITS.maxRepulsionWeight,
    'formation.repulsionWeight', errors, { minExclusive: true });
  checkFiniteIn(rec.maxSpeed, 0, CROWD_FORMATION_LIMITS.maxSpeed,
    'formation.maxSpeed', errors, { minExclusive: true });
  if (!Number.isInteger(rec.maxMembers) || rec.maxMembers < 1
      || rec.maxMembers > CROWD_FORMATION_LIMITS.maxSlotsPerFormation) {
    errors.push('formation.maxMembers:out-of-range');
  }

  const slots = snapshotArray(rec.slots, CROWD_FORMATION_LIMITS.maxSlotsPerFormation,
    'formation.slots', errors);
  if (slots) {
    if (slots.length < 1) errors.push('formation.slots:empty');
    if (Number.isInteger(rec.maxMembers) && rec.maxMembers !== slots.length) {
      errors.push('formation.maxMembers:must-equal-slot-count');
    }
    const seenSlotIds = new Set();
    const points = [];
    slots.forEach((rawSlot, index) => {
      const slot = snapshotRecord(rawSlot, SLOT_KEYS, `formation.slots[${index}]`, errors);
      if (!slot) return;
      if (!requireKeys(slot, [...SLOT_KEYS], `formation.slots[${index}]`, errors)) return;
      if (checkId(slot.slotId, `formation.slots[${index}].slotId`, errors)) {
        if (seenSlotIds.has(slot.slotId)) {
          errors.push(`formation.slots:duplicate-slot-id:${slot.slotId}`);
        }
        seenSlotIds.add(slot.slotId);
      }
      const angleOk = checkFiniteIn(slot.angleRad, 0, TWO_PI - EPS,
        `formation.slots[${index}].angleRad`, errors);
      const radiusOk = checkFiniteIn(slot.radius, 0, CROWD_FORMATION_LIMITS.maxRadius,
        `formation.slots[${index}].radius`, errors, { minExclusive: true });
      if (angleOk && radiusOk) {
        for (const prev of points) {
          const dAngle = Math.abs(prev.angleRad - slot.angleRad);
          if (Math.min(dAngle, TWO_PI - dAngle) < 1e-6
              && Math.abs(prev.radius - slot.radius) < 1e-6) {
            errors.push('formation.slots:duplicate-slot-position');
            break;
          }
        }
        points.push({
          angleRad: slot.angleRad,
          x: Math.cos(slot.angleRad) * slot.radius,
          z: Math.sin(slot.angleRad) * slot.radius,
        });
      }
    });
    // 인접 슬롯(각도순, wrap 포함) 간격이 최소 간격 가설을 지켜야 한다.
    if (points.length > 1 && Number.isFinite(rec.minSpacing)) {
      const sorted = [...points].sort((a, b) => a.angleRad - b.angleRad);
      for (let i = 0; i < sorted.length; i += 1) {
        const a = sorted[i];
        const b = sorted[(i + 1) % sorted.length];
        const dist = Math.hypot(a.x - b.x, a.z - b.z);
        if (dist + 1e-9 < rec.minSpacing) {
          errors.push('formation.slots:adjacent-spacing-below-min-spacing');
          break;
        }
      }
    }
  }

  return Object.freeze({ ok: errors.length === 0, errors: Object.freeze(errors) });
}

export function validateCrowdFormations(input) {
  const errors = [];
  const list = snapshotArray(input, CROWD_FORMATION_LIMITS.maxFormations, 'formations', errors);
  if (!list) return Object.freeze({ ok: false, errors: Object.freeze(errors) });
  if (list.length < 1) errors.push('formations:empty');
  const seenIds = new Set();
  list.forEach((formation, index) => {
    const result = validateCrowdFormation(formation);
    for (const e of result.errors) errors.push(`formations[${index}]:${e}`);
    // id 중복은 getter 를 실행하지 않는 스냅샷으로만 확인한다.
    const snapErrors = [];
    const rec = snapshotRecord(formation, FORMATION_KEYS, `formations[${index}]`, snapErrors);
    if (rec && typeof rec.id === 'string') {
      if (seenIds.has(rec.id)) errors.push(`formations:duplicate-id:${rec.id}`);
      seenIds.add(rec.id);
    }
  });
  return Object.freeze({ ok: errors.length === 0, errors: Object.freeze(errors) });
}

// ---------------------------------------------------------------------------
// 조회
// ---------------------------------------------------------------------------

export function getCrowdFormation(id) {
  const errors = [];
  if (!checkId(id, 'formationId', errors)) fail(errors);
  const found = CROWD_FORMATIONS.find((f) => f.id === id);
  if (!found) fail([`formationId:unknown:${id}`]);
  return found;
}

export function listCrowdFormations(role) {
  if (role !== undefined && !ROLES.has(role)) fail(['role:bad-role']);
  const list = role === undefined
    ? [...CROWD_FORMATIONS]
    : CROWD_FORMATIONS.filter((f) => f.role === role);
  return Object.freeze(list);
}

// id 문자열 또는 검증된 대형 객체를 받아 동결된 대형 스냅샷을 돌려준다.
function resolveFormation(formationOrId) {
  if (typeof formationOrId === 'string') return getCrowdFormation(formationOrId);
  const result = validateCrowdFormation(formationOrId);
  if (!result.ok) fail([...result.errors]);
  // 검증 통과 후에도 원본 참조를 쓰지 않고 descriptor 스냅샷으로 복사한다.
  const errors = [];
  const rec = snapshotRecord(formationOrId, FORMATION_KEYS, 'formation', errors);
  const slots = snapshotArray(rec.slots, CROWD_FORMATION_LIMITS.maxSlotsPerFormation,
    'formation.slots', errors).map((raw) => {
    const slot = snapshotRecord(raw, SLOT_KEYS, 'slot', errors);
    return { slotId: slot.slotId, angleRad: slot.angleRad, radius: slot.radius };
  });
  if (errors.length > 0) fail(errors);
  return deepFreeze({
    id: rec.id, nameKo: rec.nameKo, role: rec.role,
    centerKind: rec.centerKind, centerId: rec.centerId, slots,
    minSpacing: rec.minSpacing, neighborRadius: rec.neighborRadius,
    repulsionWeight: rec.repulsionWeight, maxSpeed: rec.maxSpeed,
    maxMembers: rec.maxMembers,
  });
}

// ---------------------------------------------------------------------------
// 슬롯 배정 계획 (결정론)
// 인원수 n 에 대해 슬롯을 원형으로 균등 선택한다: index = floor(i * slotCount / n).
// ---------------------------------------------------------------------------

export function planSlotAssignments(formationOrId, count) {
  const formation = resolveFormation(formationOrId);
  if (!Number.isInteger(count) || count < 1) {
    fail(['count:must-be-positive-integer']);
  }
  if (count > formation.maxMembers
      || count > CROWD_FORMATION_LIMITS.maxMembersPerPlan) {
    fail(['count:exceeds-max-members']);
  }
  const slotCount = formation.slots.length;
  const plan = [];
  for (let i = 0; i < count; i += 1) {
    const slotIndex = Math.floor((i * slotCount) / count);
    plan.push(Object.freeze({ slotIndex, slotId: formation.slots[slotIndex].slotId }));
  }
  return Object.freeze(plan);
}

// 멤버 목록 → 슬롯 배정. 사망(alive === false) 멤버는 제외하고,
// 나머지는 id 사전순(코드포인트)으로 정렬해 동점·입력 순서와 무관하게 결정론으로 배정한다.
// 살아 있는 멤버가 0명이면 빈 계획을 돌려준다(전멸 상태는 유효한 게임 상태).
export function assignMembersToSlots(formationOrId, members) {
  const formation = resolveFormation(formationOrId);
  const errors = [];
  const list = snapshotArray(members, CROWD_FORMATION_LIMITS.maxMembersPerPlan,
    'members', errors);
  if (!list) fail(errors);
  if (list.length < 1) fail(['members:empty']);

  const seen = new Set();
  const alive = [];
  list.forEach((raw, index) => {
    const member = snapshotRecord(raw, MEMBER_KEYS, `members[${index}]`, errors);
    if (!member) return;
    if (!requireKeys(member, ['id'], `members[${index}]`, errors)) return;
    if (!checkId(member.id, `members[${index}].id`, errors)) return;
    if (seen.has(member.id)) {
      errors.push(`members:duplicate-id:${member.id}`);
      return;
    }
    seen.add(member.id);
    if ('role' in member && member.role !== formation.role) {
      errors.push(`members[${index}].role:role-mismatch`);
      return;
    }
    if ('alive' in member && typeof member.alive !== 'boolean') {
      errors.push(`members[${index}].alive:must-be-boolean`);
      return;
    }
    if (member.alive !== false) alive.push(member.id);
  });
  if (errors.length > 0) fail(errors);
  if (alive.length === 0) return Object.freeze([]);
  if (alive.length > formation.maxMembers) fail(['members:exceeds-max-members']);

  alive.sort(); // 코드포인트 사전순 — 동점 결정론
  const plan = planSlotAssignments(formation, alive.length);
  return Object.freeze(alive.map((memberId, i) => Object.freeze({
    memberId,
    slotIndex: plan[i].slotIndex,
    slotId: plan[i].slotId,
  })));
}

// ---------------------------------------------------------------------------
// 목표 위치 계산
// ---------------------------------------------------------------------------

function snapshotCenter(center, errors) {
  const rec = snapshotRecord(center, CENTER_KEYS, 'center', errors);
  if (!rec) return null;
  if (!requireKeys(rec, ['x', 'z'], 'center', errors)) return null;
  checkFiniteIn(rec.x, -CROWD_FORMATION_LIMITS.maxCoordinateAbs,
    CROWD_FORMATION_LIMITS.maxCoordinateAbs, 'center.x', errors);
  checkFiniteIn(rec.z, -CROWD_FORMATION_LIMITS.maxCoordinateAbs,
    CROWD_FORMATION_LIMITS.maxCoordinateAbs, 'center.z', errors);
  return errors.length === 0 ? rec : null;
}

export function computeSlotTarget(formationOrId, slotIndex, center, facingAngleRad = 0) {
  const formation = resolveFormation(formationOrId);
  const errors = [];
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= formation.slots.length) {
    errors.push('slotIndex:out-of-range');
  }
  const c = snapshotCenter(center, errors);
  if (typeof facingAngleRad !== 'number' || !Number.isFinite(facingAngleRad)
      || Math.abs(facingAngleRad) > CROWD_FORMATION_LIMITS.maxCoordinateAbs) {
    errors.push('facingAngleRad:out-of-range');
  }
  if (errors.length > 0) fail(errors);
  const slot = formation.slots[slotIndex];
  const angle = slot.angleRad + facingAngleRad;
  return Object.freeze({
    slotIndex,
    slotId: slot.slotId,
    x: c.x + Math.cos(angle) * slot.radius,
    z: c.z + Math.sin(angle) * slot.radius,
  });
}

// 배정 계획(assignMembersToSlots 결과 또는 planSlotAssignments 결과) → 목표 위치 목록.
export function computeTargetPositions(formationOrId, assignments, center, facingAngleRad = 0) {
  const formation = resolveFormation(formationOrId);
  const errors = [];
  const list = snapshotArray(assignments, CROWD_FORMATION_LIMITS.maxMembersPerPlan,
    'assignments', errors);
  if (!list) fail(errors);
  if (list.length < 1) fail(['assignments:empty']);
  const seenSlots = new Set();
  const seenMembers = new Set();
  const targets = list.map((raw, index) => {
    const rec = snapshotRecord(raw, ASSIGNMENT_KEYS, `assignments[${index}]`, errors);
    if (!rec) return null;
    if (!requireKeys(rec, ['slotIndex', 'slotId'], `assignments[${index}]`, errors)) return null;
    if (!Number.isInteger(rec.slotIndex) || rec.slotIndex < 0
        || rec.slotIndex >= formation.slots.length) {
      errors.push(`assignments[${index}].slotIndex:out-of-range`);
      return null;
    }
    if (formation.slots[rec.slotIndex].slotId !== rec.slotId) {
      errors.push(`assignments[${index}].slotId:slot-mismatch`);
      return null;
    }
    if (seenSlots.has(rec.slotIndex)) {
      errors.push(`assignments:duplicate-slot:${rec.slotIndex}`);
      return null;
    }
    seenSlots.add(rec.slotIndex);
    let memberId = null;
    if ('memberId' in rec) {
      if (!checkId(rec.memberId, `assignments[${index}].memberId`, errors)) return null;
      if (seenMembers.has(rec.memberId)) {
        errors.push(`assignments:duplicate-member:${rec.memberId}`);
        return null;
      }
      seenMembers.add(rec.memberId);
      memberId = rec.memberId;
    }
    const target = computeSlotTarget(formation, rec.slotIndex, center, facingAngleRad);
    return Object.freeze({ memberId, ...target });
  });
  if (errors.length > 0) fail(errors);
  return Object.freeze(targets);
}

// ---------------------------------------------------------------------------
// RVO 반발 벡터 계획
// - 사망 에이전트는 출력과 이웃 계산 모두에서 제외한다.
// - 이웃 반경(neighborRadius, 몸 반경 합이 더 크면 그 값) 안에서
//   반발 크기 = repulsionWeight * (1 - dist / influenceRadius) 로 멀어지는 방향을 만든다.
// - 겹침(dist < minSpacing 또는 몸 반경 합)은 overlappingNeighborIds 로 표시한다.
// - 완전 겹침(dist = 0)은 id 사전순 순번 각도로 분리 방향을 결정론으로 정한다.
// - 합산 벡터 크기는 maxSpeed 로 캡한다. 입력 순서와 무관하게 id 순으로 합산·출력한다.
// ---------------------------------------------------------------------------

export function planRepulsionVectors(formationOrId, agents) {
  const formation = resolveFormation(formationOrId);
  const errors = [];
  const list = snapshotArray(agents, CROWD_FORMATION_LIMITS.maxAgentsPerRepulsionPlan,
    'agents', errors);
  if (!list) fail(errors);
  if (list.length < 1) fail(['agents:empty']);

  const seen = new Set();
  const alive = [];
  list.forEach((raw, index) => {
    const agent = snapshotRecord(raw, AGENT_KEYS, `agents[${index}]`, errors);
    if (!agent) return;
    if (!requireKeys(agent, ['id', 'x', 'z'], `agents[${index}]`, errors)) return;
    if (!checkId(agent.id, `agents[${index}].id`, errors)) return;
    if (seen.has(agent.id)) {
      errors.push(`agents:duplicate-id:${agent.id}`);
      return;
    }
    seen.add(agent.id);
    checkFiniteIn(agent.x, -CROWD_FORMATION_LIMITS.maxCoordinateAbs,
      CROWD_FORMATION_LIMITS.maxCoordinateAbs, `agents[${index}].x`, errors);
    checkFiniteIn(agent.z, -CROWD_FORMATION_LIMITS.maxCoordinateAbs,
      CROWD_FORMATION_LIMITS.maxCoordinateAbs, `agents[${index}].z`, errors);
    let bodyRadius = 0.4;
    if ('bodyRadius' in agent) {
      if (checkFiniteIn(agent.bodyRadius, 0, CROWD_FORMATION_LIMITS.maxBodyRadius,
        `agents[${index}].bodyRadius`, errors, { minExclusive: true })) {
        bodyRadius = agent.bodyRadius;
      }
    }
    if ('alive' in agent && typeof agent.alive !== 'boolean') {
      errors.push(`agents[${index}].alive:must-be-boolean`);
      return;
    }
    if (agent.alive !== false) {
      alive.push({ id: agent.id, x: agent.x, z: agent.z, bodyRadius });
    }
  });
  if (errors.length > 0) fail(errors);
  if (alive.length === 0) return Object.freeze([]);

  alive.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  // 완전 겹침 그룹 내 순번(id 순) — 분리 방향 각도의 결정론 근거.
  const coincidentRank = new Map();
  const coincidentSize = new Map();
  for (const agent of alive) {
    const key = `${agent.x}|${agent.z}`;
    const rank = coincidentSize.get(key) || 0;
    coincidentRank.set(agent.id, rank);
    coincidentSize.set(key, rank + 1);
  }

  const results = alive.map((self) => {
    let vx = 0;
    let vz = 0;
    const neighborIds = [];
    const overlappingNeighborIds = [];
    for (const other of alive) {
      if (other.id === self.id) continue;
      const dx = self.x - other.x;
      const dz = self.z - other.z;
      const dist = Math.hypot(dx, dz);
      const desiredSeparation = Math.max(
        formation.minSpacing, self.bodyRadius + other.bodyRadius);
      const influenceRadius = Math.max(formation.neighborRadius, desiredSeparation);
      if (dist >= influenceRadius) continue;
      neighborIds.push(other.id);
      if (dist < desiredSeparation) overlappingNeighborIds.push(other.id);
      const strength = formation.repulsionWeight * (1 - dist / influenceRadius);
      let ux;
      let uz;
      if (dist > EPS) {
        ux = dx / dist;
        uz = dz / dist;
      } else {
        // 같은 위치: id 순번 각도로 흩어지게 한다(동점 결정론).
        const groupSize = Math.max(2, coincidentSize.get(`${self.x}|${self.z}`) || 2);
        const theta = (TWO_PI * coincidentRank.get(self.id)) / groupSize;
        ux = Math.cos(theta);
        uz = Math.sin(theta);
      }
      vx += ux * strength;
      vz += uz * strength;
    }
    let magnitude = Math.hypot(vx, vz);
    if (magnitude > formation.maxSpeed) {
      const scale = formation.maxSpeed / magnitude;
      vx *= scale;
      vz *= scale;
      magnitude = formation.maxSpeed;
    }
    return Object.freeze({
      id: self.id,
      vx,
      vz,
      magnitude,
      neighborIds: Object.freeze(neighborIds),
      overlappingNeighborIds: Object.freeze(overlappingNeighborIds),
    });
  });
  return Object.freeze(results);
}
