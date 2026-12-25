// UU1 — 적 AI 전술·군중 회피 파라미터 팩 (DARK ENGINE AI 모듈 연결용 순수 데이터)
// 근접/원거리/돌진/소환/보스 유형별 적정 교전 거리·포위 슬롯 각도·군중 회피
// 반경·어그로 이탈(리시) 거리 규격. 순수 ES module: DOM/Math.random 없음,
// 입력→반환만 수행하고 오염 입력은 fail-closed로 거부한다.
// 숫자는 테스트 가설이며 실제 AI 판정·밸런스·실기기는 미검증이다.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});

export const TACTICS_VERSION = 'uu1-v1';
export const ARCHETYPES = Object.freeze(['melee', 'ranged', 'charger', 'summoner', 'boss']);
const ARCHETYPE_SET = new Set(ARCHETYPES);
export const AGGRO_STATES = Object.freeze(['idle', 'alert', 'combat', 'returning']);
const AGGRO_STATE_SET = new Set(AGGRO_STATES);

// 유형별 허용 구간(상한·하한). 카탈로그 값이 이 구간을 벗어나면 거부한다.
export const ARCHETYPE_LIMITS = Object.freeze({
  melee: Object.freeze({ preferredMinM: 0.8, preferredMaxM: 3, slotCountMax: 12, maxAttackersMax: 4, kite: false }),
  ranged: Object.freeze({ preferredMinM: 5, preferredMaxM: 16, slotCountMax: 10, maxAttackersMax: 6, kite: true }),
  charger: Object.freeze({ preferredMinM: 3.5, preferredMaxM: 10, slotCountMax: 8, maxAttackersMax: 2, kite: false }),
  summoner: Object.freeze({ preferredMinM: 6, preferredMaxM: 18, slotCountMax: 8, maxAttackersMax: 2, kite: true }),
  boss: Object.freeze({ preferredMinM: 1.5, preferredMaxM: 8, slotCountMax: 8, maxAttackersMax: 1, kite: false }),
});

export const TACTICS_CAPS = Object.freeze({
  rangeM: 40,
  radiusM: 40,
  slotCount: 16,
  maxNeighbors: 12,
  cooldownMs: 30000,
  turnRateDegPerSec: 720,
});

function slotAngles(count, offsetDeg) {
  return Array.from({ length: count }, (_, i) => (offsetDeg + (360 / count) * i) % 360);
}

const RAW_PROFILES = [
  {
    id: 'tactics_melee', archetype: 'melee', nameKo: '근접',
    optimalRangeM: { min: 1.2, preferred: 1.6, max: 2.2 },
    retreatBelowM: 0,
    surround: { slotCount: 8, slotAnglesDeg: slotAngles(8, 0), slotRadiusM: 1.6, maxAttackersSimultaneous: 3 },
    separation: { crowdAvoidRadiusM: 0.9, personalSpaceM: 0.55, maxNeighbors: 6, separationWeight: 0.8 },
    aggro: { aggroRadiusM: 12, deaggroRadiusM: 18, leashRadiusM: 26 },
    movement: { repositionCooldownMs: 600, turnRateDegPerSec: 360 },
  },
  {
    id: 'tactics_ranged', archetype: 'ranged', nameKo: '원거리',
    optimalRangeM: { min: 7, preferred: 9, max: 12 },
    retreatBelowM: 5,
    surround: { slotCount: 6, slotAnglesDeg: slotAngles(6, 30), slotRadiusM: 9, maxAttackersSimultaneous: 4 },
    separation: { crowdAvoidRadiusM: 1.6, personalSpaceM: 1.0, maxNeighbors: 6, separationWeight: 0.7 },
    aggro: { aggroRadiusM: 16, deaggroRadiusM: 24, leashRadiusM: 34 },
    movement: { repositionCooldownMs: 1200, turnRateDegPerSec: 240 },
  },
  {
    id: 'tactics_charger', archetype: 'charger', nameKo: '돌진',
    optimalRangeM: { min: 4.5, preferred: 6, max: 8 },
    retreatBelowM: 0,
    surround: { slotCount: 4, slotAnglesDeg: slotAngles(4, 45), slotRadiusM: 6, maxAttackersSimultaneous: 1 },
    separation: { crowdAvoidRadiusM: 1.4, personalSpaceM: 0.8, maxNeighbors: 4, separationWeight: 0.9 },
    aggro: { aggroRadiusM: 14, deaggroRadiusM: 21, leashRadiusM: 30 },
    movement: { repositionCooldownMs: 1800, turnRateDegPerSec: 200 },
  },
  {
    id: 'tactics_summoner', archetype: 'summoner', nameKo: '소환',
    optimalRangeM: { min: 8, preferred: 10.5, max: 14 },
    retreatBelowM: 6,
    surround: { slotCount: 5, slotAnglesDeg: slotAngles(5, 18), slotRadiusM: 10.5, maxAttackersSimultaneous: 1 },
    separation: { crowdAvoidRadiusM: 2.0, personalSpaceM: 1.2, maxNeighbors: 8, separationWeight: 0.75 },
    aggro: { aggroRadiusM: 18, deaggroRadiusM: 27, leashRadiusM: 38 },
    movement: { repositionCooldownMs: 2000, turnRateDegPerSec: 180 },
  },
  {
    id: 'tactics_boss', archetype: 'boss', nameKo: '보스',
    optimalRangeM: { min: 2.5, preferred: 3.5, max: 5 },
    retreatBelowM: 0,
    surround: { slotCount: 4, slotAnglesDeg: slotAngles(4, 0), slotRadiusM: 3.5, maxAttackersSimultaneous: 1 },
    separation: { crowdAvoidRadiusM: 2.4, personalSpaceM: 1.6, maxNeighbors: 10, separationWeight: 0.5 },
    aggro: { aggroRadiusM: 22, deaggroRadiusM: 32, leashRadiusM: 45 },
    movement: { repositionCooldownMs: 900, turnRateDegPerSec: 150 },
  },
];

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}

export const ENEMY_AI_TACTICS = deepFreeze({
  version: TACTICS_VERSION,
  profiles: RAW_PROFILES,
});

// --- 오염 입력 스냅샷: 접근자(getter)는 실행하지 않고 거부, sparse 배열 거부 ---
function snapshot(value, path, errors, depth = 0) {
  if (depth > 8) { errors.push(`${path}:too-deep`); return undefined; }
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return value;
  if (Array.isArray(value)) {
    if (value.length > 64) { errors.push(`${path}:too-long`); return undefined; }
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const desc = Object.getOwnPropertyDescriptor(value, String(i));
      if (!desc) { errors.push(`${path}[${i}]:sparse`); return undefined; }
      if (!('value' in desc)) { errors.push(`${path}[${i}]:accessor`); return undefined; }
      out.push(snapshot(desc.value, `${path}[${i}]`, errors, depth + 1));
    }
    return out;
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) { errors.push(`${path}:not-plain-object`); return undefined; }
    if (Object.getOwnPropertySymbols(value).length > 0) { errors.push(`${path}:symbol-key`); return undefined; }
    const out = {};
    for (const key of Object.keys(value)) {
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc || !('value' in desc)) { errors.push(`${path}.${key}:accessor`); return undefined; }
      out[key] = snapshot(desc.value, `${path}.${key}`, errors, depth + 1);
    }
    return out;
  }
  errors.push(`${path}:unsupported-type`);
  return undefined;
}

function exactKeys(obj, keys, path, errors) {
  const actual = Object.keys(obj).sort();
  const expected = [...keys].sort();
  if (actual.length !== expected.length || actual.some((k, i) => k !== expected[i])) {
    errors.push(`${path}:keys-mismatch`);
    return false;
  }
  return true;
}

function isPlainObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

function numIn(v, min, max, path, errors, { exclusiveMin = false } = {}) {
  if (typeof v !== 'number' || !Number.isFinite(v)) { errors.push(`${path}:not-finite-number`); return false; }
  if (exclusiveMin ? v <= min : v < min) { errors.push(`${path}:below-min`); return false; }
  if (v > max) { errors.push(`${path}:above-cap`); return false; }
  return true;
}

function intIn(v, min, max, path, errors) {
  if (!Number.isInteger(v)) { errors.push(`${path}:not-integer`); return false; }
  if (v < min || v > max) { errors.push(`${path}:out-of-range`); return false; }
  return true;
}

const PROFILE_KEYS = ['id', 'archetype', 'nameKo', 'optimalRangeM', 'retreatBelowM', 'surround', 'separation', 'aggro', 'movement'];

export function validateProfile(input) {
  const errors = [];
  const p = snapshot(input, 'profile', errors);
  if (errors.length) return { ok: false, errors };
  if (!isPlainObject(p)) return { ok: false, errors: ['profile:not-object'] };
  if (!exactKeys(p, PROFILE_KEYS, 'profile', errors)) return { ok: false, errors };

  if (typeof p.id !== 'string' || !/^tactics_[a-z_]+$/.test(p.id)) errors.push('profile.id:invalid');
  if (typeof p.archetype !== 'string' || !ARCHETYPE_SET.has(p.archetype)) errors.push('profile.archetype:unregistered');
  if (typeof p.nameKo !== 'string' || p.nameKo.trim().length === 0) errors.push('profile.nameKo:invalid');
  if (errors.length) return { ok: false, errors };

  const limits = ARCHETYPE_LIMITS[p.archetype];
  if (p.id !== `tactics_${p.archetype}`) errors.push('profile.id:archetype-mismatch');

  // 적정 교전 거리
  const r = p.optimalRangeM;
  if (!isPlainObject(r) || !exactKeys(r, ['min', 'preferred', 'max'], 'optimalRangeM', errors)) {
    errors.push('optimalRangeM:invalid');
  } else {
    numIn(r.min, 0, TACTICS_CAPS.rangeM, 'optimalRangeM.min', errors, { exclusiveMin: true });
    numIn(r.preferred, limits.preferredMinM, limits.preferredMaxM, 'optimalRangeM.preferred', errors);
    numIn(r.max, 0, TACTICS_CAPS.rangeM, 'optimalRangeM.max', errors, { exclusiveMin: true });
    if (Number.isFinite(r.min) && Number.isFinite(r.preferred) && Number.isFinite(r.max)
        && !(r.min <= r.preferred && r.preferred <= r.max && r.min < r.max)) {
      errors.push('optimalRangeM:order');
    }
  }

  // 카이팅(후퇴) 거리: 원거리/소환만 양수이고 적정 최소 거리보다 작아야 한다.
  numIn(p.retreatBelowM, 0, TACTICS_CAPS.rangeM, 'retreatBelowM', errors);
  if (Number.isFinite(p.retreatBelowM) && isPlainObject(r) && Number.isFinite(r.min)) {
    if (limits.kite) {
      if (!(p.retreatBelowM > 0 && p.retreatBelowM < r.min)) errors.push('retreatBelowM:kite-range');
    } else if (p.retreatBelowM !== 0) {
      errors.push('retreatBelowM:must-be-zero');
    }
  }

  // 포위 슬롯
  const s = p.surround;
  if (!isPlainObject(s) || !exactKeys(s, ['slotCount', 'slotAnglesDeg', 'slotRadiusM', 'maxAttackersSimultaneous'], 'surround', errors)) {
    errors.push('surround:invalid');
  } else {
    intIn(s.slotCount, 1, Math.min(TACTICS_CAPS.slotCount, limits.slotCountMax), 'surround.slotCount', errors);
    numIn(s.slotRadiusM, 0, TACTICS_CAPS.radiusM, 'surround.slotRadiusM', errors, { exclusiveMin: true });
    intIn(s.maxAttackersSimultaneous, 1, limits.maxAttackersMax, 'surround.maxAttackersSimultaneous', errors);
    if (Number.isInteger(s.slotCount) && Number.isInteger(s.maxAttackersSimultaneous)
        && s.maxAttackersSimultaneous > s.slotCount) errors.push('surround:attackers-exceed-slots');
    // 슬롯 반경은 적정 거리 구간 안에 있어야 한다(선호 거리와 일치 권장, 구간 내 허용).
    if (isPlainObject(r) && Number.isFinite(s.slotRadiusM) && Number.isFinite(r.min) && Number.isFinite(r.max)
        && (s.slotRadiusM < r.min || s.slotRadiusM > r.max)) errors.push('surround.slotRadiusM:outside-optimal-range');
    if (!Array.isArray(s.slotAnglesDeg)) {
      errors.push('surround.slotAnglesDeg:not-array');
    } else {
      if (Number.isInteger(s.slotCount) && s.slotAnglesDeg.length !== s.slotCount) {
        errors.push('surround.slotAnglesDeg:count-mismatch');
      }
      const seen = new Set();
      let prev = -Infinity;
      s.slotAnglesDeg.forEach((a, i) => {
        if (typeof a !== 'number' || !Number.isFinite(a) || a < 0 || a >= 360) {
          errors.push(`surround.slotAnglesDeg[${i}]:out-of-range`);
          return;
        }
        const key = Math.round(a * 1000);
        if (seen.has(key)) errors.push(`surround.slotAnglesDeg[${i}]:duplicate`);
        seen.add(key);
        if (a <= prev) errors.push(`surround.slotAnglesDeg[${i}]:not-ascending`);
        prev = a;
      });
      // 균등 간격: 인접 간격(원형 포함)이 360/slotCount와 허용 오차 내 일치.
      if (s.slotAnglesDeg.length > 1 && s.slotAnglesDeg.every((a) => Number.isFinite(a))) {
        const step = 360 / s.slotAnglesDeg.length;
        for (let i = 0; i < s.slotAnglesDeg.length; i++) {
          const cur = s.slotAnglesDeg[i];
          const next = s.slotAnglesDeg[(i + 1) % s.slotAnglesDeg.length];
          const gap = (next - cur + 360) % 360;
          if (Math.abs(gap - step) > 0.01) { errors.push('surround.slotAnglesDeg:uneven-spacing'); break; }
        }
      }
    }
  }

  // 군중 회피
  const sep = p.separation;
  if (!isPlainObject(sep) || !exactKeys(sep, ['crowdAvoidRadiusM', 'personalSpaceM', 'maxNeighbors', 'separationWeight'], 'separation', errors)) {
    errors.push('separation:invalid');
  } else {
    numIn(sep.crowdAvoidRadiusM, 0, TACTICS_CAPS.radiusM, 'separation.crowdAvoidRadiusM', errors, { exclusiveMin: true });
    numIn(sep.personalSpaceM, 0, TACTICS_CAPS.radiusM, 'separation.personalSpaceM', errors, { exclusiveMin: true });
    intIn(sep.maxNeighbors, 1, TACTICS_CAPS.maxNeighbors, 'separation.maxNeighbors', errors);
    numIn(sep.separationWeight, 0, 1, 'separation.separationWeight', errors, { exclusiveMin: true });
    if (Number.isFinite(sep.crowdAvoidRadiusM) && Number.isFinite(sep.personalSpaceM)
        && sep.personalSpaceM > sep.crowdAvoidRadiusM) errors.push('separation:personal-exceeds-crowd');
    // 회피 반경이 슬롯 간격(현 길이)보다 크면 슬롯끼리 영원히 밀어낸다.
    if (isPlainObject(s) && Number.isFinite(sep.crowdAvoidRadiusM) && Number.isFinite(s.slotRadiusM)
        && Number.isInteger(s.slotCount) && s.slotCount > 1) {
      const chord = 2 * s.slotRadiusM * Math.sin(Math.PI / s.slotCount);
      if (sep.crowdAvoidRadiusM > chord) errors.push('separation:crowd-exceeds-slot-spacing');
    }
  }

  // 어그로/이탈/리시: aggro < deaggro < leash 엄격 순서.
  const ag = p.aggro;
  if (!isPlainObject(ag) || !exactKeys(ag, ['aggroRadiusM', 'deaggroRadiusM', 'leashRadiusM'], 'aggro', errors)) {
    errors.push('aggro:invalid');
  } else {
    numIn(ag.aggroRadiusM, 0, TACTICS_CAPS.radiusM, 'aggro.aggroRadiusM', errors, { exclusiveMin: true });
    numIn(ag.deaggroRadiusM, 0, TACTICS_CAPS.radiusM + 20, 'aggro.deaggroRadiusM', errors, { exclusiveMin: true });
    numIn(ag.leashRadiusM, 0, TACTICS_CAPS.radiusM + 20, 'aggro.leashRadiusM', errors, { exclusiveMin: true });
    if ([ag.aggroRadiusM, ag.deaggroRadiusM, ag.leashRadiusM].every(Number.isFinite)
        && !(ag.aggroRadiusM < ag.deaggroRadiusM && ag.deaggroRadiusM < ag.leashRadiusM)) {
      errors.push('aggro:order');
    }
    // 어그로 반경은 적정 최대 교전 거리보다 커야 접근이 성립한다.
    if (isPlainObject(r) && Number.isFinite(ag.aggroRadiusM) && Number.isFinite(r.max)
        && ag.aggroRadiusM <= r.max) errors.push('aggro:not-beyond-optimal-max');
  }

  const mv = p.movement;
  if (!isPlainObject(mv) || !exactKeys(mv, ['repositionCooldownMs', 'turnRateDegPerSec'], 'movement', errors)) {
    errors.push('movement:invalid');
  } else {
    intIn(mv.repositionCooldownMs, 0, TACTICS_CAPS.cooldownMs, 'movement.repositionCooldownMs', errors);
    numIn(mv.turnRateDegPerSec, 0, TACTICS_CAPS.turnRateDegPerSec, 'movement.turnRateDegPerSec', errors, { exclusiveMin: true });
  }

  return errors.length ? { ok: false, errors } : { ok: true, profile: deepFreeze(p) };
}

export function validateCatalog(input = ENEMY_AI_TACTICS) {
  const errors = [];
  const cat = snapshot(input, 'catalog', errors);
  if (errors.length) return { ok: false, errors };
  if (!isPlainObject(cat)) return { ok: false, errors: ['catalog:not-object'] };
  if (!exactKeys(cat, ['version', 'profiles'], 'catalog', errors)) return { ok: false, errors };
  if (cat.version !== TACTICS_VERSION) errors.push('catalog.version:unregistered');
  if (!Array.isArray(cat.profiles)) return { ok: false, errors: [...errors, 'catalog.profiles:not-array'] };
  if (cat.profiles.length !== ARCHETYPES.length) errors.push('catalog.profiles:count-mismatch');

  const seenArchetypes = new Set();
  const seenIds = new Set();
  const profiles = [];
  cat.profiles.forEach((raw, i) => {
    const res = validateProfile(raw);
    if (!res.ok) {
      errors.push(...res.errors.map((e) => `profiles[${i}].${e}`));
      return;
    }
    if (seenArchetypes.has(res.profile.archetype)) errors.push(`profiles[${i}]:duplicate-archetype`);
    if (seenIds.has(res.profile.id)) errors.push(`profiles[${i}]:duplicate-id`);
    seenArchetypes.add(res.profile.archetype);
    seenIds.add(res.profile.id);
    profiles.push(res.profile);
  });
  for (const a of ARCHETYPES) {
    if (!seenArchetypes.has(a)) errors.push(`catalog:missing-archetype:${a}`);
  }

  // 유형 간 순서: 근접 선호 거리 < 돌진 < 원거리, 소환이 가장 멀다.
  const byArchetype = Object.fromEntries(profiles.map((p) => [p.archetype, p]));
  if (byArchetype.melee && byArchetype.charger && byArchetype.ranged && byArchetype.summoner) {
    const m = byArchetype.melee.optimalRangeM.preferred;
    const c = byArchetype.charger.optimalRangeM.preferred;
    const r = byArchetype.ranged.optimalRangeM.preferred;
    const su = byArchetype.summoner.optimalRangeM.preferred;
    if (!(m < c && c < r && r < su)) errors.push('catalog:preferred-range-order');
  }

  return errors.length ? { ok: false, errors } : { ok: true, catalog: deepFreeze({ version: cat.version, profiles }) };
}

export function getProfile(archetype) {
  if (typeof archetype !== 'string' || !ARCHETYPE_SET.has(archetype)) {
    return { ok: false, errors: ['archetype:unregistered'] };
  }
  const profile = ENEMY_AI_TACTICS.profiles.find((p) => p.archetype === archetype);
  return { ok: true, profile };
}

export function listProfiles() {
  return { ok: true, archetypes: [...ARCHETYPES], profiles: ENEMY_AI_TACTICS.profiles };
}

function angularDiff(a, b) {
  const d = Math.abs(((a - b) % 360 + 360) % 360);
  return d > 180 ? 360 - d : d;
}

// 빈 포위 슬롯 중 선호 각도에 가장 가까운 슬롯을 결정론으로 고른다.
export function planSurroundSlot(archetype, occupiedSlotIndexes, preferredAngleDeg) {
  const got = getProfile(archetype);
  if (!got.ok) return got;
  const errors = [];
  const occupied = snapshot(occupiedSlotIndexes, 'occupiedSlotIndexes', errors);
  if (errors.length) return { ok: false, errors };
  if (!Array.isArray(occupied)) return { ok: false, errors: ['occupiedSlotIndexes:not-array'] };
  if (typeof preferredAngleDeg !== 'number' || !Number.isFinite(preferredAngleDeg)) {
    return { ok: false, errors: ['preferredAngleDeg:not-finite-number'] };
  }
  const { slotCount, slotAnglesDeg, slotRadiusM } = got.profile.surround;
  const taken = new Set();
  for (const idx of occupied) {
    if (!Number.isInteger(idx) || idx < 0 || idx >= slotCount) {
      return { ok: false, errors: ['occupiedSlotIndexes:index-out-of-range'] };
    }
    if (taken.has(idx)) return { ok: false, errors: ['occupiedSlotIndexes:duplicate'] };
    taken.add(idx);
  }
  const preferred = ((preferredAngleDeg % 360) + 360) % 360;
  let best = -1;
  let bestDiff = Infinity;
  for (let i = 0; i < slotCount; i++) {
    if (taken.has(i)) continue;
    const diff = angularDiff(slotAnglesDeg[i], preferred);
    if (diff < bestDiff - 1e-9) { bestDiff = diff; best = i; }
  }
  if (best < 0) return { ok: false, errors: ['surround:slots-full'] };
  return {
    ok: true,
    archetype,
    slotIndex: best,
    slotAngleDeg: slotAnglesDeg[best],
    slotRadiusM,
    angularDiffDeg: Math.round(bestDiff * 1000) / 1000,
  };
}

// count마리를 슬롯에 최대한 균등하게 흩어 배정한다(시작 각도에서 가장 가까운 슬롯부터 회전).
export function assignSurroundSlots(archetype, count, startAngleDeg = 0) {
  const got = getProfile(archetype);
  if (!got.ok) return got;
  if (!Number.isInteger(count) || count < 1) return { ok: false, errors: ['count:not-positive-integer'] };
  if (typeof startAngleDeg !== 'number' || !Number.isFinite(startAngleDeg)) {
    return { ok: false, errors: ['startAngleDeg:not-finite-number'] };
  }
  const { slotCount, slotAnglesDeg, slotRadiusM } = got.profile.surround;
  if (count > slotCount) return { ok: false, errors: ['surround:count-exceeds-slots'] };
  const start = ((startAngleDeg % 360) + 360) % 360;
  let base = 0;
  let bestDiff = Infinity;
  slotAnglesDeg.forEach((a, i) => {
    const diff = angularDiff(a, start);
    if (diff < bestDiff - 1e-9) { bestDiff = diff; base = i; }
  });
  const assignments = [];
  const used = new Set();
  for (let i = 0; i < count; i++) {
    let idx = (base + Math.floor((i * slotCount) / count)) % slotCount;
    while (used.has(idx)) idx = (idx + 1) % slotCount;
    used.add(idx);
    assignments.push({ slotIndex: idx, slotAngleDeg: slotAnglesDeg[idx], slotRadiusM });
  }
  return { ok: true, archetype, assignments };
}

// 어그로 상태 전이 계획. 리시(집에서 너무 멀어짐)가 최우선으로 복귀를 강제한다.
export function planAggroTransition(archetype, state, distanceToTargetM, distanceFromHomeM) {
  const got = getProfile(archetype);
  if (!got.ok) return got;
  if (typeof state !== 'string' || !AGGRO_STATE_SET.has(state)) {
    return { ok: false, errors: ['state:unregistered'] };
  }
  for (const [name, v] of [['distanceToTargetM', distanceToTargetM], ['distanceFromHomeM', distanceFromHomeM]]) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1000) {
      return { ok: false, errors: [`${name}:invalid`] };
    }
  }
  const { aggroRadiusM, deaggroRadiusM, leashRadiusM } = got.profile.aggro;
  let nextState;
  let reason;
  if (distanceFromHomeM > leashRadiusM) {
    nextState = 'returning'; reason = 'leash-exceeded';
  } else if (state === 'returning') {
    if (distanceFromHomeM <= 0.5) { nextState = 'idle'; reason = 'arrived-home'; }
    else if (distanceToTargetM <= aggroRadiusM) { nextState = 'combat'; reason = 're-aggro-while-returning'; }
    else { nextState = 'returning'; reason = 'still-returning'; }
  } else if (distanceToTargetM <= aggroRadiusM) {
    nextState = 'combat'; reason = 'target-in-aggro-radius';
  } else if (state === 'combat' && distanceToTargetM <= deaggroRadiusM) {
    nextState = 'combat'; reason = 'target-within-deaggro-radius';
  } else if (state === 'combat' || state === 'alert') {
    nextState = 'returning'; reason = 'target-escaped-deaggro-radius';
  } else {
    nextState = 'idle'; reason = 'no-target-in-range';
  }
  return { ok: true, archetype, state, nextState, reason };
}
