// medieval-guild/src/rpg/projectile_skills.js
// Q 블록: 4직업 12종 투사체·스킬 데이터 + 판정 엔진 (순수 함수, ES module).
//
// 경계 (닷 검수 기준):
//  1. 발사 한 번(castId)당 마나·쿨타임은 정확히 한 번만 소비된다.
//     같은 castId 재전송, 저장/재로드(JSON) 후 재전송에도 재소비·투사체 재생성이 없다.
//  2. 같은 투사체는 같은 적을 중복 타격하지 않는다. hit ledger를 상태에 보존해
//     JSON 재로드 후에도 차단한다. 폭발 피해도 같은 원장을 공유한다.
//     프레임 갱신도 멱등이다: 상태의 lastStepAtMs(누적 프레임 시각 워터마크)보다
//     같거나 과거인 nowMs 프레임은 중복/역순으로 차단하고, 겹치는 구간은
//     한 번만 증분 계산한다. 원장 조회는 직접 보유한(own) 키만 본다 —
//     toString/constructor/__proto__ 같은 프로토타입 키를 처리 완료로 오인하지 않는다.
//  3. 상태이상 틱 정산은 O 모듈 한 곳이 담당한다. Q는 상태이상 적용 descriptor
//     (종류/지속/틱 피해 규격/source·projectile·cast ID)만 반환하고 틱을 직접 정산하지 않는다.
//  4. 3D(Three.js 투사체 풀)는 이 모듈이 반환한 좌표/벡터/이벤트를 그리기만 한다.
//     판정(명중/관통/폭발/만료)은 전부 여기서 결정한다.
//
// 수치 주의: 아래 모든 수치는 테스트 가설(hypothesis)이다. 밸런스 확정값이 아니며,
// 실측/플레이테스트 후 조정 대상이다. 단위: 거리=월드 유닛, 속도=유닛/초, 시간=ms.
//
// 결정론: 부채꼴 각도/방향 벡터는 결정론으로 계산한다. jitter가 있는 스킬만
// 선택적 rng를 받으며, rng가 없으면 jitter=0으로 결정론 동작한다.
// rng는 함수형 rng()와 { next() } 객체 양쪽을 지원한다. 무효 rng(NaN/범위 밖/타입 오류)는
// 발사를 원자적으로 거부한다(마나·쿨타임·원장 무변경, 대체 지급 없음).
//
// 실패 규약: 모든 공개 함수는 예외를 던지지 않고 { ok:false, error, state }를 반환한다.
// 실패 시 반환 state는 입력과 깊은 동등(deep-equal)하며 입력 객체는 절대 변경하지 않는다.
// 성공 시 소비와 투사체 생성이 한 상태로 원자 반환된다.

export const PROJECTILE_SKILLS_VERSION = 1;

export const CLASS_IDS = Object.freeze(['warrior', 'fire_mage', 'shadow_assassin', 'archer']);

export const CLASS_NAMES_KO = Object.freeze({
  warrior: '전사',
  fire_mage: '화염 마법사',
  shadow_assassin: '그림자 암살자',
  archer: '궁수',
});

// Q가 발급할 수 있는 상태이상 종류. 틱 정산 자체는 O 모듈 담당.
export const STATUS_TYPES = Object.freeze(['burn', 'poison', 'bleed', 'freeze']);

// ---------------------------------------------------------------------------
// 스킬 데이터 (12종 = 4직업 x 3). 모든 수치는 테스트 가설이다.
// pierce: 첫 명중 이후 추가로 관통해 맞힐 수 있는 적 수 (총 명중 상한 = pierce + 1).
// fanCount/fanSpreadDeg: 부채꼴 멀티샷 개수와 전체 벌어짐 각도(도).
// explosionRadius 0이면 폭발 없음. 폭발은 마지막 명중 지점 또는 사거리 만료 지점에서 발생.
// status: null이면 상태이상 없음. 있으면 적용 descriptor 규격(틱 정산은 O 모듈).
// ---------------------------------------------------------------------------
function skill(def) {
  return Object.freeze({
    ...def,
    status: def.status ? Object.freeze({ ...def.status }) : null,
  });
}

export const SKILLS = Object.freeze([
  // --- 전사 ---
  skill({
    id: 'warrior_throwing_axe', classId: 'warrior', nameKo: '투척 도끼', visualKey: 'axe_spin',
    range: 18, speed: 22, pierce: 1, fanCount: 1, fanSpreadDeg: 0, jitterDeg: 0,
    explosionRadius: 0, explosionDamage: 0, damage: 34, manaCost: 10, cooldownMs: 2500,
    projectileRadius: 0.25,
    status: { type: 'bleed', durationMs: 4000, tickIntervalMs: 1000, tickDamage: 4, maxStacks: 3 },
  }),
  skill({
    id: 'warrior_crescent_wave', classId: 'warrior', nameKo: '검기 파동', visualKey: 'crescent_wave',
    range: 14, speed: 18, pierce: 3, fanCount: 1, fanSpreadDeg: 0, jitterDeg: 0,
    explosionRadius: 0, explosionDamage: 0, damage: 26, manaCost: 18, cooldownMs: 6000,
    projectileRadius: 0.45, status: null,
  }),
  skill({
    id: 'warrior_dagger_fan', classId: 'warrior', nameKo: '단검 부채', visualKey: 'dagger',
    range: 12, speed: 26, pierce: 0, fanCount: 5, fanSpreadDeg: 40, jitterDeg: 0,
    explosionRadius: 0, explosionDamage: 0, damage: 16, manaCost: 14, cooldownMs: 4000,
    projectileRadius: 0.15,
    status: { type: 'bleed', durationMs: 3000, tickIntervalMs: 1000, tickDamage: 3, maxStacks: 5 },
  }),
  // --- 화염 마법사 ---
  skill({
    id: 'fire_mage_fireball', classId: 'fire_mage', nameKo: '화염구', visualKey: 'fireball',
    range: 24, speed: 20, pierce: 0, fanCount: 1, fanSpreadDeg: 0, jitterDeg: 0,
    explosionRadius: 3.5, explosionDamage: 30, damage: 42, manaCost: 22, cooldownMs: 3500,
    projectileRadius: 0.35,
    status: { type: 'burn', durationMs: 5000, tickIntervalMs: 1000, tickDamage: 6, maxStacks: 3 },
  }),
  skill({
    id: 'fire_mage_flame_lances', classId: 'fire_mage', nameKo: '화염 창', visualKey: 'flame_lance',
    range: 22, speed: 30, pierce: 1, fanCount: 3, fanSpreadDeg: 18, jitterDeg: 0,
    explosionRadius: 0, explosionDamage: 0, damage: 28, manaCost: 26, cooldownMs: 7000,
    projectileRadius: 0.2,
    status: { type: 'burn', durationMs: 4000, tickIntervalMs: 1000, tickDamage: 5, maxStacks: 3 },
  }),
  skill({
    id: 'fire_mage_meteor_shard', classId: 'fire_mage', nameKo: '유성 파편', visualKey: 'meteor_shard',
    range: 28, speed: 16, pierce: 0, fanCount: 1, fanSpreadDeg: 0, jitterDeg: 3,
    explosionRadius: 5, explosionDamage: 55, damage: 60, manaCost: 45, cooldownMs: 12000,
    projectileRadius: 0.5,
    status: { type: 'burn', durationMs: 6000, tickIntervalMs: 1000, tickDamage: 9, maxStacks: 2 },
  }),
  // --- 그림자 암살자 ---
  skill({
    id: 'shadow_poison_dart', classId: 'shadow_assassin', nameKo: '독침', visualKey: 'poison_dart',
    range: 16, speed: 32, pierce: 0, fanCount: 1, fanSpreadDeg: 0, jitterDeg: 0,
    explosionRadius: 0, explosionDamage: 0, damage: 18, manaCost: 8, cooldownMs: 1800,
    projectileRadius: 0.1,
    status: { type: 'poison', durationMs: 6000, tickIntervalMs: 1000, tickDamage: 5, maxStacks: 5 },
  }),
  skill({
    id: 'shadow_fan_blades', classId: 'shadow_assassin', nameKo: '그림자 부채칼', visualKey: 'shadow_blade',
    range: 10, speed: 28, pierce: 0, fanCount: 7, fanSpreadDeg: 60, jitterDeg: 0,
    explosionRadius: 0, explosionDamage: 0, damage: 14, manaCost: 20, cooldownMs: 6500,
    projectileRadius: 0.15,
    status: { type: 'bleed', durationMs: 3000, tickIntervalMs: 500, tickDamage: 2, maxStacks: 7 },
  }),
  skill({
    id: 'shadow_venom_piercer', classId: 'shadow_assassin', nameKo: '관통 독창', visualKey: 'venom_spear',
    range: 20, speed: 36, pierce: 4, fanCount: 1, fanSpreadDeg: 0, jitterDeg: 0,
    explosionRadius: 0, explosionDamage: 0, damage: 30, manaCost: 24, cooldownMs: 8000,
    projectileRadius: 0.18,
    status: { type: 'poison', durationMs: 8000, tickIntervalMs: 1000, tickDamage: 7, maxStacks: 3 },
  }),
  // --- 궁수 ---
  skill({
    id: 'archer_piercing_arrow', classId: 'archer', nameKo: '관통 화살', visualKey: 'arrow_piercing',
    range: 30, speed: 40, pierce: 5, fanCount: 1, fanSpreadDeg: 0, jitterDeg: 0,
    explosionRadius: 0, explosionDamage: 0, damage: 32, manaCost: 12, cooldownMs: 3000,
    projectileRadius: 0.12, status: null,
  }),
  skill({
    id: 'archer_multishot', classId: 'archer', nameKo: '다중 사격', visualKey: 'arrow',
    range: 26, speed: 38, pierce: 0, fanCount: 5, fanSpreadDeg: 36, jitterDeg: 1,
    explosionRadius: 0, explosionDamage: 0, damage: 22, manaCost: 18, cooldownMs: 5500,
    projectileRadius: 0.12, status: null,
  }),
  skill({
    id: 'archer_frost_arrow', classId: 'archer', nameKo: '빙결 화살', visualKey: 'arrow_frost',
    range: 26, speed: 34, pierce: 1, fanCount: 1, fanSpreadDeg: 0, jitterDeg: 0,
    explosionRadius: 1.5, explosionDamage: 12, damage: 26, manaCost: 20, cooldownMs: 9000,
    projectileRadius: 0.15,
    status: { type: 'freeze', durationMs: 2500, tickIntervalMs: 500, tickDamage: 0, maxStacks: 1 },
  }),
]);

export const SKILL_BY_ID = Object.freeze(Object.fromEntries(SKILLS.map((s) => [s.id, s])));

export function getSkill(skillId) {
  return typeof skillId === 'string' && Object.hasOwn(SKILL_BY_ID, skillId)
    ? SKILL_BY_ID[skillId]
    : null;
}

export function listSkills(classId) {
  if (classId === undefined) return SKILLS.slice();
  return SKILLS.filter((s) => s.classId === classId);
}

// ---------------------------------------------------------------------------
// 벡터 유틸 (3D 풀 친화: {x,y,z} 평범한 객체만 사용)
// ---------------------------------------------------------------------------
function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function isVec3(v) {
  return (
    v !== null && typeof v === 'object' && !Array.isArray(v) &&
    isFiniteNumber(v.x) && isFiniteNumber(v.y) && isFiniteNumber(v.z)
  );
}

export function normalizeVector(v) {
  if (!isVec3(v)) return null;
  const len = Math.hypot(v.x, v.y, v.z);
  if (!(len > 1e-9)) return null;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

// Rodrigues 회전. axis는 정규화되어 있다고 가정하지 않고 내부에서 정규화한다.
export function rotateAroundAxis(v, axis, angleDeg) {
  const dir = normalizeVector(v);
  const ax = normalizeVector(axis);
  if (!dir || !ax || !isFiniteNumber(angleDeg)) return null;
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dot = ax.x * dir.x + ax.y * dir.y + ax.z * dir.z;
  const cross = {
    x: ax.y * dir.z - ax.z * dir.y,
    y: ax.z * dir.x - ax.x * dir.z,
    z: ax.x * dir.y - ax.y * dir.x,
  };
  return normalizeVector({
    x: dir.x * cos + cross.x * sin + ax.x * dot * (1 - cos),
    y: dir.y * cos + cross.y * sin + ax.y * dot * (1 - cos),
    z: dir.z * cos + cross.z * sin + ax.z * dot * (1 - cos),
  });
}

// 부채꼴 각도 목록(도). count=1이면 [0]. 전체 spread를 양끝 포함 균등 분할.
export function fanAnglesDeg(count, spreadDeg) {
  if (!Number.isInteger(count) || count < 1 || count > 64) return null;
  if (!isFiniteNumber(spreadDeg) || spreadDeg < 0 || spreadDeg > 360) return null;
  if (count === 1) return [0];
  const angles = [];
  for (let i = 0; i < count; i += 1) {
    angles.push(-spreadDeg / 2 + (spreadDeg * i) / (count - 1));
  }
  return angles;
}

// 부채꼴 방향 벡터 목록. 기본 회전축은 월드 Y(수직). 방향이 수직에 가까우면
// 부채가 뭉개지므로 X축으로 회전한다(결정론 규칙).
export function computeFanDirections(direction, count, spreadDeg) {
  const dir = normalizeVector(direction);
  const angles = fanAnglesDeg(count, spreadDeg);
  if (!dir || !angles) return null;
  const axis = Math.abs(dir.y) > 0.999 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
  const out = [];
  for (const angle of angles) {
    const rotated = rotateAroundAxis(dir, axis, angle);
    if (!rotated) return null;
    out.push(rotated);
  }
  return out;
}

// ---------------------------------------------------------------------------
// 상태 (JSON 직렬화 가능해야 한다 — 저장/재로드 후 멱등성의 전제)
// {
//   version, mana,
//   cooldownReadyAt: { [skillId]: ms },
//   castLedger: { [castId]: { skillId, atMs, projectileIds: [] } },
//   hitLedger: { [projectileId]: { [enemyId]: true } },
//   projectiles: { [projectileId]: {...살아있는 투사체...} },
//   lastStepAtMs: ms | null,  // 마지막으로 처리한 프레임의 누적 시각(워터마크)
// }
// lastStepAtMs 도입 전 저장본(필드 없음)도 유효한 레거시 상태로 받아들이고
// importState가 null로 정규화한다. 워터마크가 없는 동안은 중복 프레임 판정을
// 할 수 없으므로, 첫 step 이후부터 보장된다.
// 원장(cast/hit)은 의도적으로 영구 보존한다. 정리(prune)는 호출자 정책이며,
// 정리하면 그만큼 멱등성 보장 구간이 줄어든다는 점을 호출자가 인지해야 한다.
// ---------------------------------------------------------------------------
const STATE_KEYS = ['version', 'mana', 'cooldownReadyAt', 'castLedger', 'hitLedger', 'projectiles'];
const STATE_OPTIONAL_KEYS = ['lastStepAtMs'];

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function isNonEmptyString(v, maxLen = 128) {
  return typeof v === 'string' && v.length > 0 && v.length <= maxLen;
}

// 원장 키는 호출자가 정하는 임의 문자열이다. 조회는 own 키만 보고,
// 기록은 __proto__ 같은 키도 프로토타입을 건드리지 않고 own 속성으로 남긴다.
function hasOwn(obj, key) {
  return Object.hasOwn(obj, key);
}

function setOwn(obj, key, value) {
  Object.defineProperty(obj, key, {
    value, writable: true, enumerable: true, configurable: true,
  });
  return value;
}

function isValidProjectileRecord(p) {
  if (!isPlainObject(p)) return false;
  if (!isNonEmptyString(p.projectileId) || !isNonEmptyString(p.castId)) return false;
  if (!getSkill(p.skillId)) return false;
  if (!isVec3(p.origin) || !isVec3(p.position)) return false;
  if (!normalizeVector(p.direction)) return false;
  for (const k of ['speed', 'range', 'traveled', 'spawnAtMs']) {
    if (!isFiniteNumber(p[k]) || p[k] < 0) return false;
  }
  if (p.speed <= 0 || p.range <= 0 || p.traveled > p.range + 1e-9) return false;
  if (!Number.isInteger(p.hitsRemaining) || p.hitsRemaining < 0) return false;
  return true;
}

export function validateState(state) {
  if (!isPlainObject(state)) return false;
  const keys = Object.keys(state);
  const allowedKeys = new Set([...STATE_KEYS, ...STATE_OPTIONAL_KEYS]);
  if (!STATE_KEYS.every((k) => Object.hasOwn(state, k)) ||
      !keys.every((k) => allowedKeys.has(k))) {
    return false;
  }
  if (Object.hasOwn(state, 'lastStepAtMs') && state.lastStepAtMs !== null &&
      (!isFiniteNumber(state.lastStepAtMs) || state.lastStepAtMs < 0)) {
    return false;
  }
  if (state.version !== PROJECTILE_SKILLS_VERSION) return false;
  if (!isFiniteNumber(state.mana) || state.mana < 0) return false;
  if (!isPlainObject(state.cooldownReadyAt)) return false;
  for (const [skillId, readyAt] of Object.entries(state.cooldownReadyAt)) {
    if (!getSkill(skillId) || !isFiniteNumber(readyAt) || readyAt < 0) return false;
  }
  if (!isPlainObject(state.castLedger)) return false;
  for (const [castId, entry] of Object.entries(state.castLedger)) {
    if (!isNonEmptyString(castId) || !isPlainObject(entry)) return false;
    if (!getSkill(entry.skillId)) return false;
    if (!isFiniteNumber(entry.atMs) || entry.atMs < 0) return false;
    if (!Array.isArray(entry.projectileIds)) return false;
    if (!entry.projectileIds.every((id) => isNonEmptyString(id))) return false;
    if (new Set(entry.projectileIds).size !== entry.projectileIds.length) return false;
  }
  if (!isPlainObject(state.hitLedger)) return false;
  for (const [projectileId, hits] of Object.entries(state.hitLedger)) {
    if (!isNonEmptyString(projectileId) || !isPlainObject(hits)) return false;
    for (const [enemyId, flag] of Object.entries(hits)) {
      if (!isNonEmptyString(enemyId) || flag !== true) return false;
    }
  }
  if (!isPlainObject(state.projectiles)) return false;
  for (const [projectileId, p] of Object.entries(state.projectiles)) {
    if (!isValidProjectileRecord(p) || p.projectileId !== projectileId) return false;
  }
  return true;
}

function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}

export function createState(options = {}) {
  if (!isPlainObject(options)) return { ok: false, error: 'invalid_options', state: null };
  const mana = options.mana === undefined ? 100 : options.mana;
  if (!isFiniteNumber(mana) || mana < 0) {
    return { ok: false, error: 'invalid_mana', state: null };
  }
  const state = {
    version: PROJECTILE_SKILLS_VERSION,
    mana,
    cooldownReadyAt: {},
    castLedger: {},
    hitLedger: {},
    projectiles: {},
    lastStepAtMs: null,
  };
  return { ok: true, state };
}

export function exportState(state) {
  if (!validateState(state)) return { ok: false, error: 'invalid_state', json: null };
  return { ok: true, json: JSON.stringify(state) };
}

export function importState(json) {
  if (typeof json !== 'string') return { ok: false, error: 'invalid_json', state: null };
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, error: 'invalid_json', state: null };
  }
  if (!validateState(parsed)) return { ok: false, error: 'invalid_state', state: null };
  // 레거시 저장본 정규화: 워터마크 필드가 없으면 null로 채운다.
  if (!Object.hasOwn(parsed, 'lastStepAtMs')) parsed.lastStepAtMs = null;
  return { ok: true, state: parsed };
}

export function cooldownRemainingMs(state, skillId, nowMs) {
  if (!validateState(state) || !getSkill(skillId) || !isFiniteNumber(nowMs) || nowMs < 0) {
    return null;
  }
  const readyAt = hasOwn(state.cooldownReadyAt, skillId) ? state.cooldownReadyAt[skillId] : 0;
  return Math.max(0, readyAt - nowMs);
}

// 마나 회복/지급은 호출자(게임 루프) 몫이지만, 오염 입력 방지를 위해 헬퍼를 제공한다.
export function addMana(state, amount) {
  if (!validateState(state)) return { ok: false, error: 'invalid_state', state: null };
  if (!isFiniteNumber(amount) || amount < 0) {
    return { ok: false, error: 'invalid_amount', state: cloneState(state) };
  }
  const next = cloneState(state);
  if (!hasOwn(next, 'lastStepAtMs')) next.lastStepAtMs = null;
  next.mana += amount;
  return { ok: true, state: next };
}

// ---------------------------------------------------------------------------
// 발사
// castSkill(state, { castId, skillId, origin, direction, nowMs, rng? })
// 성공: { ok:true, duplicate:false, state, projectiles:[spawn descriptor...],
//         manaSpent, cooldownUntilMs }
// 중복 castId: { ok:true, duplicate:true, conflict, state(무변경), projectiles:[],
//         manaSpent:0, cooldownUntilMs: 기존 쿨타임 만료 시각 또는 null }
// 실패: { ok:false, error, state(무변경) } — 마나·쿨타임·원장 무변경.
// spawn descriptor는 3D 풀이 바로 쓸 수 있는 형태다:
// { projectileId, castId, skillId, classId, visualKey, origin, direction(정규화),
//   velocity(방향*탄속), speed, range, maxDistance, lifetimeMs, pierce,
//   explosionRadius, damage, status(규격 또는 null), spawnAtMs, expiresAtMs }
// ---------------------------------------------------------------------------
function drawRng(rng) {
  // 반환: [0,1) 유한수 또는 null(무효)
  let value;
  try {
    value = typeof rng === 'function' ? rng() : rng.next();
  } catch {
    return null;
  }
  if (!isFiniteNumber(value) || value < 0 || value >= 1) return null;
  return value;
}

export function castSkill(state, request) {
  if (!validateState(state)) return { ok: false, error: 'invalid_state', state: null };
  const unchanged = () => cloneState(state);
  if (!isPlainObject(request)) return { ok: false, error: 'invalid_request', state: unchanged() };

  const { castId, skillId, origin, direction, nowMs, rng } = request;
  if (!isNonEmptyString(castId)) return { ok: false, error: 'invalid_cast_id', state: unchanged() };

  // 멱등성: 이미 처리한 castId는 어떤 재전송이 와도 재소비/재생성하지 않는다.
  // (skillId가 달라도 마찬가지 — conflict로만 표시한다.)
  const prior = hasOwn(state.castLedger, castId) ? state.castLedger[castId] : null;
  if (prior) {
    return {
      ok: true,
      duplicate: true,
      conflict: prior.skillId !== skillId,
      state: unchanged(),
      projectiles: [],
      manaSpent: 0,
      cooldownUntilMs: hasOwn(state.cooldownReadyAt, prior.skillId)
        ? state.cooldownReadyAt[prior.skillId] : null,
    };
  }

  const def = getSkill(skillId);
  if (!def) return { ok: false, error: 'unknown_skill', state: unchanged() };
  if (!isVec3(origin)) return { ok: false, error: 'invalid_origin', state: unchanged() };
  const dir = normalizeVector(direction);
  if (!dir) return { ok: false, error: 'invalid_direction', state: unchanged() };
  if (!isFiniteNumber(nowMs) || nowMs < 0) {
    return { ok: false, error: 'invalid_now', state: unchanged() };
  }
  if (rng !== undefined && typeof rng !== 'function' &&
      !(isPlainObject(rng) && typeof rng.next === 'function')) {
    return { ok: false, error: 'invalid_rng', state: unchanged() };
  }

  const readyAt = hasOwn(state.cooldownReadyAt, skillId) ? state.cooldownReadyAt[skillId] : 0;
  if (nowMs < readyAt) {
    return {
      ok: false, error: 'cooldown', state: unchanged(),
      cooldownRemainingMs: readyAt - nowMs, cooldownUntilMs: readyAt,
    };
  }
  if (state.mana < def.manaCost) {
    return {
      ok: false, error: 'insufficient_mana', state: unchanged(),
      mana: state.mana, manaCost: def.manaCost,
    };
  }

  // 방향 확정 (jitter 포함). rng 무효면 소비 전에 원자 거부한다.
  const fanDirs = computeFanDirections(dir, def.fanCount, def.fanSpreadDeg);
  if (!fanDirs) return { ok: false, error: 'invalid_direction', state: unchanged() };
  const axis = Math.abs(dir.y) > 0.999 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
  const finalDirs = [];
  for (const fanDir of fanDirs) {
    if (def.jitterDeg > 0 && rng !== undefined) {
      const draw = drawRng(rng);
      if (draw === null) return { ok: false, error: 'invalid_rng', state: unchanged() };
      const jittered = rotateAroundAxis(fanDir, axis, (draw * 2 - 1) * def.jitterDeg);
      if (!jittered) return { ok: false, error: 'invalid_rng', state: unchanged() };
      finalDirs.push(jittered);
    } else {
      finalDirs.push(fanDir);
    }
  }

  // 여기부터 성공 확정: 소비 + 생성 + 원장을 한 상태로 원자 반환.
  const next = cloneState(state);
  if (!hasOwn(next, 'lastStepAtMs')) next.lastStepAtMs = null;
  next.mana -= def.manaCost;
  const cooldownUntilMs = nowMs + def.cooldownMs;
  next.cooldownReadyAt[skillId] = cooldownUntilMs;

  const lifetimeMs = (def.range / def.speed) * 1000;
  const descriptors = finalDirs.map((d, i) => {
    const projectileId = `${castId}#${i}`;
    const descriptor = {
      projectileId,
      castId,
      skillId: def.id,
      classId: def.classId,
      visualKey: def.visualKey,
      origin: { x: origin.x, y: origin.y, z: origin.z },
      direction: { x: d.x, y: d.y, z: d.z },
      velocity: { x: d.x * def.speed, y: d.y * def.speed, z: d.z * def.speed },
      speed: def.speed,
      range: def.range,
      maxDistance: def.range,
      lifetimeMs,
      pierce: def.pierce,
      explosionRadius: def.explosionRadius,
      damage: def.damage,
      status: def.status ? { ...def.status } : null,
      spawnAtMs: nowMs,
      expiresAtMs: nowMs + lifetimeMs,
    };
    setOwn(next.projectiles, projectileId, {
      projectileId,
      castId,
      skillId: def.id,
      origin: { ...descriptor.origin },
      position: { ...descriptor.origin },
      direction: { ...descriptor.direction },
      speed: def.speed,
      range: def.range,
      traveled: 0,
      hitsRemaining: def.pierce + 1,
      spawnAtMs: nowMs,
    });
    setOwn(next.hitLedger, projectileId, {});
    return descriptor;
  });
  setOwn(next.castLedger, castId, {
    skillId: def.id,
    atMs: nowMs,
    projectileIds: descriptors.map((d) => d.projectileId),
  });

  return {
    ok: true,
    duplicate: false,
    conflict: false,
    state: next,
    projectiles: descriptors,
    manaSpent: def.manaCost,
    cooldownUntilMs,
  };
}

// ---------------------------------------------------------------------------
// 진행/판정
// stepProjectiles(state, { dtMs, nowMs, enemies: [{ id, position, radius? }] })
// nowMs는 누적 프레임 시각(프레임 종료 시각)이다. 상태의 lastStepAtMs 워터마크와
// 비교해 같은/과거 시각 프레임은 중복·역순으로 차단하고(duplicate:true, 무변경),
// 겹치는 구간은 한 번만 증분 계산한다(effectiveDtMs = min(dtMs, nowMs-lastStepAtMs)).
// dtMs가 프레임 델타 상한(일시정지 등)인 경우에도 min이라 dtMs를 넘지 않는다.
// 성공: { ok:true, duplicate, effectiveDtMs, lastStepAtMs, state, events, statusApplications }
//   events: {type:'hit', projectileId, castId, skillId, enemyId, damage, position}
//           {type:'explosion', projectileId, castId, skillId, center, radius,
//            targets:[{enemyId, damage}]}
//           {type:'expired', projectileId, castId, skillId, position}
//   statusApplications: O 모듈에 넘길 적용 descriptor 목록 (틱 정산은 O 담당):
//           { type, durationMs, tickIntervalMs, tickDamage, maxStacks,
//             sourceSkillId, sourceProjectileId, sourceCastId, targetId, appliedAtMs }
// 규칙:
//  - 선분-구 충돌. 한 스텝 안에서는 진행 방향 순서(t 오름차순, 동률이면 enemyId 순)로 명중.
//  - 총 명중 상한 pierce+1. 상한 소진 시 그 지점에서 소멸(+폭발).
//  - 사거리 도달 시 만료 지점에서 소멸(+폭발). 폭발 대상은 반경 내 적 중
//    이 투사체가 아직 맞히지 않은 적만 (hit ledger 공유, 직접 명중 적 이중 피해 없음).
//  - dtMs=0은 이동 없는 성공이지만 워터마크는 그 프레임 시각까지 전진한다.
//    음수/NaN, 오염된 적 목록은 전체 원자 거부(중복 프레임이어도 마찬가지).
// ---------------------------------------------------------------------------
function validateEnemies(enemies) {
  if (!Array.isArray(enemies)) return null;
  const seen = new Set();
  const out = [];
  for (const e of enemies) {
    if (!isPlainObject(e) || !isNonEmptyString(e.id) || !isVec3(e.position)) return null;
    if (seen.has(e.id)) return null;
    seen.add(e.id);
    const radius = e.radius === undefined ? 0.5 : e.radius;
    if (!isFiniteNumber(radius) || radius <= 0 || radius > 10) return null;
    out.push({ id: e.id, position: { x: e.position.x, y: e.position.y, z: e.position.z }, radius });
  }
  return out;
}

function segmentSphereHit(from, to, center, radiusSum) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const lenSq = dx * dx + dy * dy + dz * dz;
  let t = 0;
  if (lenSq > 0) {
    t = ((center.x - from.x) * dx + (center.y - from.y) * dy + (center.z - from.z) * dz) / lenSq;
    t = Math.min(1, Math.max(0, t));
  }
  const px = from.x + dx * t;
  const py = from.y + dy * t;
  const pz = from.z + dz * t;
  const dist = Math.hypot(center.x - px, center.y - py, center.z - pz);
  return dist <= radiusSum ? { t, point: { x: px, y: py, z: pz } } : null;
}

function statusDescriptor(def, projectile, targetId, nowMs) {
  if (!def.status) return null;
  return {
    type: def.status.type,
    durationMs: def.status.durationMs,
    tickIntervalMs: def.status.tickIntervalMs,
    tickDamage: def.status.tickDamage,
    maxStacks: def.status.maxStacks,
    sourceSkillId: def.id,
    sourceProjectileId: projectile.projectileId,
    sourceCastId: projectile.castId,
    targetId,
    appliedAtMs: nowMs,
  };
}

export function stepProjectiles(state, request) {
  if (!validateState(state)) return { ok: false, error: 'invalid_state', state: null };
  const unchanged = () => cloneState(state);
  if (!isPlainObject(request)) return { ok: false, error: 'invalid_request', state: unchanged() };
  const { dtMs, nowMs } = request;
  if (!isFiniteNumber(dtMs) || dtMs < 0) {
    return { ok: false, error: 'invalid_dt', state: unchanged() };
  }
  if (!isFiniteNumber(nowMs) || nowMs < 0) {
    return { ok: false, error: 'invalid_now', state: unchanged() };
  }
  const enemies = validateEnemies(request.enemies === undefined ? [] : request.enemies);
  if (!enemies) return { ok: false, error: 'invalid_enemies', state: unchanged() };

  const lastStepAtMs = hasOwn(state, 'lastStepAtMs') ? state.lastStepAtMs : null;
  if (lastStepAtMs !== null && nowMs <= lastStepAtMs) {
    // 중복/역순 프레임 재전달: 저장·재로드 후에도 이동·명중·상태이상을 재발행하지 않는다.
    return {
      ok: true, duplicate: true, stale: nowMs < lastStepAtMs,
      effectiveDtMs: 0, lastStepAtMs,
      state: unchanged(), events: [], statusApplications: [],
    };
  }
  const effectiveDtMs = lastStepAtMs === null
    ? dtMs
    : Math.min(dtMs, nowMs - lastStepAtMs);

  const next = cloneState(state);
  next.lastStepAtMs = nowMs;
  const events = [];
  const statusApplications = [];
  if (effectiveDtMs === 0) {
    return {
      ok: true, duplicate: false, stale: false, effectiveDtMs, lastStepAtMs: nowMs,
      state: next, events, statusApplications,
    };
  }

  // 결정론: projectileId 사전순으로 처리한다.
  const ids = Object.keys(next.projectiles).sort();
  for (const projectileId of ids) {
    const p = next.projectiles[projectileId];
    if (!p) continue;
    const def = getSkill(p.skillId);
    const ledger = hasOwn(next.hitLedger, projectileId)
      ? next.hitLedger[projectileId]
      : setOwn(next.hitLedger, projectileId, {});

    const remaining = p.range - p.traveled;
    const stepDist = Math.min((p.speed * effectiveDtMs) / 1000, remaining);
    const from = { ...p.position };
    const to = {
      x: from.x + p.direction.x * stepDist,
      y: from.y + p.direction.y * stepDist,
      z: from.z + p.direction.z * stepDist,
    };
    const reachesRangeEnd = stepDist >= remaining - 1e-12;

    // 후보 명중 수집 (이미 맞힌 적은 원장으로 차단)
    const candidates = [];
    for (const enemy of enemies) {
      if (hasOwn(ledger, enemy.id) && ledger[enemy.id] === true) continue;
      const hit = segmentSphereHit(from, to, enemy.position, enemy.radius + def.projectileRadius);
      if (hit) candidates.push({ enemy, t: hit.t, point: hit.point });
    }
    candidates.sort((a, b) => (a.t - b.t) || (a.enemy.id < b.enemy.id ? -1 : 1));

    let dead = false;
    let deathPoint = null;
    for (const cand of candidates) {
      if (p.hitsRemaining <= 0) break;
      setOwn(ledger, cand.enemy.id, true);
      p.hitsRemaining -= 1;
      events.push({
        type: 'hit',
        projectileId,
        castId: p.castId,
        skillId: def.id,
        enemyId: cand.enemy.id,
        damage: def.damage,
        position: { ...cand.point },
      });
      const sd = statusDescriptor(def, p, cand.enemy.id, nowMs);
      if (sd) statusApplications.push(sd);
      if (p.hitsRemaining === 0) {
        dead = true;
        deathPoint = cand.point;
        break;
      }
    }

    if (!dead && reachesRangeEnd) {
      dead = true;
      deathPoint = to;
      events.push({
        type: 'expired',
        projectileId,
        castId: p.castId,
        skillId: def.id,
        position: { ...to },
      });
    }

    if (dead) {
      if (def.explosionRadius > 0) {
        const targets = [];
        for (const enemy of enemies) {
          if (hasOwn(ledger, enemy.id) && ledger[enemy.id] === true) continue;
          const dist = Math.hypot(
            enemy.position.x - deathPoint.x,
            enemy.position.y - deathPoint.y,
            enemy.position.z - deathPoint.z,
          );
          if (dist <= def.explosionRadius + enemy.radius) {
            targets.push({ enemy, dist });
          }
        }
        targets.sort((a, b) => (a.dist - b.dist) || (a.enemy.id < b.enemy.id ? -1 : 1));
        const targetList = [];
        for (const { enemy } of targets) {
          setOwn(ledger, enemy.id, true);
          targetList.push({ enemyId: enemy.id, damage: def.explosionDamage });
          const sd = statusDescriptor(def, p, enemy.id, nowMs);
          if (sd) statusApplications.push(sd);
        }
        events.push({
          type: 'explosion',
          projectileId,
          castId: p.castId,
          skillId: def.id,
          center: { ...deathPoint },
          radius: def.explosionRadius,
          targets: targetList,
        });
      }
      delete next.projectiles[projectileId];
      // hitLedger는 보존한다 (재로드 후에도 중복 타격 차단).
    } else {
      p.position = to;
      p.traveled += stepDist;
    }
  }

  return {
    ok: true, duplicate: false, stale: false, effectiveDtMs, lastStepAtMs: nowMs,
    state: next, events, statusApplications,
  };
}

// 살아있는 투사체 스냅샷 (3D 풀 동기화용 읽기 전용 복사본).
export function listLiveProjectiles(state) {
  if (!validateState(state)) return null;
  return Object.keys(state.projectiles).sort().map((id) => {
    const p = state.projectiles[id];
    const def = getSkill(p.skillId);
    return {
      projectileId: p.projectileId,
      castId: p.castId,
      skillId: p.skillId,
      classId: def.classId,
      visualKey: def.visualKey,
      position: { ...p.position },
      direction: { ...p.direction },
      velocity: {
        x: p.direction.x * p.speed,
        y: p.direction.y * p.speed,
        z: p.direction.z * p.speed,
      },
      speed: p.speed,
      traveled: p.traveled,
      remainingDistance: p.range - p.traveled,
      hitsRemaining: p.hitsRemaining,
      spawnAtMs: p.spawnAtMs,
    };
  });
}
