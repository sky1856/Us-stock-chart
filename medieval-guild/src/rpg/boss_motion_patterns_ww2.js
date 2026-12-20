// WW2 — 정예·보스 전용 동작 & 패턴 타이밍 데이터 (순수 데이터/검증, DOM 없음)
// 포효·내려찍기·회전 베기·2페이즈 전환을 초(second) 단위 정본으로 제공한다.
// 판정은 프레임 수가 아니라 경과 시간 기준이며, 2페이즈에서 빨라져도
// 예고(telegraph)와 선딜(windup)의 공정성 하한은 깨지지 않는다.
// 숫자(타이밍/범위/배율/쿨다운)는 테스트 가설이며 실제 클립·렌더·판정·
// 밸런스·실기기 성능은 미검증이다.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'catalog/validation/pattern-timing-plan logic only',
  integration: 'not verified: ANIMATION/combat wiring, real clip lengths, hit judgment',
  device: 'not verified: real iPhone Safari render/performance',
});

export const ENTITY_KINDS = Object.freeze(['elite', 'boss']);
export const PATTERN_KINDS = Object.freeze(['roar', 'slam', 'spin_slash', 'phase_transition']);
export const PHASES = Object.freeze([1, 2]);

// 개체별 기대 구성 고정: 교체/누락/추가 거부. 보스 id는 본편 막 보스 기준.
export const EXPECTED_ENTITIES = Object.freeze({
  bloodbound_brute: Object.freeze({ kind: 'elite' }),
  catacomb_warden: Object.freeze({ kind: 'elite' }),
  harbor_watchman: Object.freeze({ kind: 'elite' }),
  blood_lord: Object.freeze({ kind: 'boss' }),
  fallen_archbishop: Object.freeze({ kind: 'boss' }),
  abyss_avatar: Object.freeze({ kind: 'boss' }),
});
export const ENTITY_IDS = Object.freeze(Object.keys(EXPECTED_ENTITIES));

export const PATTERN_LIMITS = Object.freeze({
  windupSec: Object.freeze({ min: 0.35, max: 1.6 }),
  activeSec: Object.freeze({ min: 0.15, max: 1.8 }),
  recoverySec: Object.freeze({ min: 0.3, max: 2.2 }),
  totalSec: Object.freeze({ min: 0.9, max: 4.5 }),
  telegraphSec: Object.freeze({ min: 0.3, max: 1.6 }),
  cooldownSec: Object.freeze({ min: 3, max: 30 }),
  rangeM: Object.freeze({ min: 1.5, max: 14 }),
  arcDeg: Object.freeze({ min: 30, max: 360 }),
  damageMultiplier: Object.freeze({ min: 0, max: 3.2 }),
  cameraShake: Object.freeze({ min: 0, max: 1 }),
  moveSpeedMultiplierDuring: Object.freeze({ min: 0, max: 1 }),
  phase2ThresholdHpRatio: Object.freeze({ min: 0.3, max: 0.7 }),
  phase2CooldownMultiplier: Object.freeze({ min: 0.65, max: 0.95 }),
  phase2WindupMultiplier: Object.freeze({ min: 0.8, max: 1 }),
  hpRatio: Object.freeze({ min: 0, max: 1 }),
  // 2페이즈 가속 후에도 지켜야 하는 공정성 하한
  phase2WindupFloorSec: 0.4,
  phase2TelegraphFloorSec: 0.35,
  maxTransitionInvulnerableSec: 3.2,
});

// 종류별 규격: 피해/각도/슈퍼아머/중단 가능 여부를 종류와 대조한다.
export const PATTERN_KIND_RULES = Object.freeze({
  roar: Object.freeze({ damaging: false, arcDeg: Object.freeze({ min: 270, max: 360 }), superArmor: true, interruptible: false }),
  slam: Object.freeze({ damaging: true, arcDeg: Object.freeze({ min: 60, max: 200 }), superArmor: true, interruptible: false }),
  spin_slash: Object.freeze({ damaging: true, arcDeg: Object.freeze({ min: 270, max: 360 }), superArmor: false, interruptible: true }),
  phase_transition: Object.freeze({ damaging: false, arcDeg: Object.freeze({ min: 270, max: 360 }), superArmor: true, interruptible: false }),
});

const ID_RE = /^[a-z][a-z0-9_]*$/;
const NAME_KO_RE = /^[가-힣][가-힣 ]*$/;

function pattern(entityId, kind, nameKo, timing, opts) {
  return Object.freeze({
    id: `${entityId}_${kind}`,
    kind,
    nameKo,
    phases: Object.freeze(kind === 'phase_transition' ? ['transition'] : [1, 2]),
    timing: Object.freeze({ ...timing }),
    telegraphSec: opts.telegraphSec,
    cooldownSec: opts.cooldownSec,
    rangeM: opts.rangeM,
    arcDeg: opts.arcDeg,
    damageMultiplier: opts.damageMultiplier,
    superArmor: opts.superArmor,
    interruptible: opts.interruptible,
    moveSpeedMultiplierDuring: opts.moveSpeedMultiplierDuring,
    cameraShake: opts.cameraShake,
    cueId: `${entityId}_${kind}_cue`,
  });
}

function entity(id, kind, nameKo, threshold, cdMul, windupMul, specs) {
  return Object.freeze({
    id, kind, nameKo,
    phase2ThresholdHpRatio: threshold,
    phase2CooldownMultiplier: cdMul,
    phase2WindupMultiplier: windupMul,
    transitionPatternId: `${id}_phase_transition`,
    patterns: Object.freeze(specs.map(([k, n, t, o]) => pattern(id, k, n, t, o))),
  });
}

// 공통 옵션 단축: [telegraph, cooldown, range, arc, damage, superArmor, interruptible, moveMul, shake]
function opt(a) {
  return {
    telegraphSec: a[0], cooldownSec: a[1], rangeM: a[2], arcDeg: a[3],
    damageMultiplier: a[4], superArmor: a[5], interruptible: a[6],
    moveSpeedMultiplierDuring: a[7], cameraShake: a[8],
  };
}

export const BOSS_MOTION_PATTERNS = Object.freeze([
  entity('bloodbound_brute', 'elite', '피투성이 거한', 0.5, 0.85, 0.9, [
    ['roar', '피의 포효', { windupSec: 0.55, activeSec: 0.7, recoverySec: 0.6 }, opt([0.5, 18, 7, 360, 0, true, false, 0, 0.45])],
    ['slam', '육중한 내려찍기', { windupSec: 0.8, activeSec: 0.3, recoverySec: 0.9 }, opt([0.75, 9, 3.4, 120, 1.9, true, false, 0, 0.7])],
    ['spin_slash', '사슬 회전 베기', { windupSec: 0.6, activeSec: 1.1, recoverySec: 0.7 }, opt([0.55, 12, 3.8, 360, 1.4, false, true, 0.35, 0.35])],
    ['phase_transition', '광폭화', { windupSec: 0.7, activeSec: 0.8, recoverySec: 0.7 }, opt([0.65, 30, 6, 360, 0, true, false, 0, 0.6])],
  ]),
  entity('catacomb_warden', 'elite', '카타콤 파수꾼', 0.45, 0.85, 0.9, [
    ['roar', '묘지 포효', { windupSec: 0.6, activeSec: 0.75, recoverySec: 0.65 }, opt([0.55, 18, 7.5, 360, 0, true, false, 0, 0.4])],
    ['slam', '석관 내려찍기', { windupSec: 0.9, activeSec: 0.32, recoverySec: 1.0 }, opt([0.85, 10, 3.6, 110, 2.0, true, false, 0, 0.75])],
    ['spin_slash', '낫 회전 베기', { windupSec: 0.65, activeSec: 1.2, recoverySec: 0.75 }, opt([0.6, 13, 4.0, 360, 1.45, false, true, 0.3, 0.3])],
    ['phase_transition', '망령 각성', { windupSec: 0.75, activeSec: 0.85, recoverySec: 0.7 }, opt([0.7, 30, 6.5, 360, 0, true, false, 0, 0.55])],
  ]),
  entity('harbor_watchman', 'elite', '항구의 파수꾼', 0.5, 0.8, 0.88, [
    ['roar', '뱃고동 포효', { windupSec: 0.55, activeSec: 0.65, recoverySec: 0.6 }, opt([0.5, 17, 8, 360, 0, true, false, 0, 0.4])],
    ['slam', '닻 내려찍기', { windupSec: 0.85, activeSec: 0.3, recoverySec: 0.95 }, opt([0.8, 9.5, 3.8, 130, 1.95, true, false, 0, 0.72])],
    ['spin_slash', '작살 회전 베기', { windupSec: 0.58, activeSec: 1.05, recoverySec: 0.68 }, opt([0.52, 11.5, 4.2, 360, 1.35, false, true, 0.4, 0.32])],
    ['phase_transition', '폭풍 각성', { windupSec: 0.7, activeSec: 0.8, recoverySec: 0.72 }, opt([0.65, 30, 7, 360, 0, true, false, 0, 0.58])],
  ]),
  entity('blood_lord', 'boss', '피의 군주', 0.5, 0.75, 0.85, [
    ['roar', '군주의 포효', { windupSec: 0.7, activeSec: 0.9, recoverySec: 0.8 }, opt([0.65, 20, 10, 360, 0, true, false, 0, 0.65])],
    ['slam', '피의 내려찍기', { windupSec: 1.0, activeSec: 0.35, recoverySec: 1.1 }, opt([0.95, 8, 4.6, 140, 2.6, true, false, 0, 0.9])],
    ['spin_slash', '혈검 회전 베기', { windupSec: 0.75, activeSec: 1.5, recoverySec: 0.9 }, opt([0.7, 11, 5.0, 360, 1.9, false, true, 0.45, 0.5])],
    ['phase_transition', '피의 각성', { windupSec: 0.9, activeSec: 1.1, recoverySec: 0.9 }, opt([0.85, 30, 9, 360, 0, true, false, 0, 0.85])],
  ]),
  entity('fallen_archbishop', 'boss', '타락한 대주교', 0.45, 0.75, 0.85, [
    ['roar', '심판의 포효', { windupSec: 0.75, activeSec: 0.95, recoverySec: 0.85 }, opt([0.7, 20, 10.5, 360, 0, true, false, 0, 0.62])],
    ['slam', '성물 내려찍기', { windupSec: 1.05, activeSec: 0.38, recoverySec: 1.15 }, opt([1.0, 8.5, 4.8, 135, 2.7, true, false, 0, 0.92])],
    ['spin_slash', '성화 회전 베기', { windupSec: 0.8, activeSec: 1.55, recoverySec: 0.95 }, opt([0.75, 11.5, 5.2, 360, 1.95, false, true, 0.42, 0.48])],
    ['phase_transition', '타락 각성', { windupSec: 0.95, activeSec: 1.15, recoverySec: 0.95 }, opt([0.9, 30, 9.5, 360, 0, true, false, 0, 0.88])],
  ]),
  entity('abyss_avatar', 'boss', '심연의 화신', 0.4, 0.7, 0.82, [
    ['roar', '심연의 포효', { windupSec: 0.8, activeSec: 1.0, recoverySec: 0.9 }, opt([0.75, 19, 12, 360, 0, true, false, 0, 0.75])],
    ['slam', '심연 내려찍기', { windupSec: 1.1, activeSec: 0.4, recoverySec: 1.2 }, opt([1.05, 7.5, 5.4, 150, 3.0, true, false, 0, 1.0])],
    ['spin_slash', '공허 회전 베기', { windupSec: 0.85, activeSec: 1.65, recoverySec: 1.0 }, opt([0.8, 10.5, 5.8, 360, 2.1, false, true, 0.5, 0.55])],
    ['phase_transition', '심연 개화', { windupSec: 1.0, activeSec: 1.25, recoverySec: 0.9 }, opt([0.95, 30, 11, 360, 0, true, false, 0, 0.95])],
  ]),
]);

const ENTITY_KEYS = Object.freeze([
  'id', 'kind', 'nameKo', 'phase2ThresholdHpRatio', 'phase2CooldownMultiplier',
  'phase2WindupMultiplier', 'transitionPatternId', 'patterns',
]);
const PATTERN_KEYS = Object.freeze([
  'id', 'kind', 'nameKo', 'phases', 'timing', 'telegraphSec', 'cooldownSec',
  'rangeM', 'arcDeg', 'damageMultiplier', 'superArmor', 'interruptible',
  'moveSpeedMultiplierDuring', 'cameraShake', 'cueId',
]);
const TIMING_KEYS = Object.freeze(['windupSec', 'activeSec', 'recoverySec']);

// descriptor 기반 깊은 스냅샷: 던지는 getter/접근자·sparse·순환·클래스 인스턴스를
// 실행 없이 거부한다(fail-closed).
function snapshot(value, seen = new Set()) {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return undefined;
  seen.add(value);
  let out;
  if (Array.isArray(value)) {
    out = [];
    for (let i = 0; i < value.length; i++) {
      if (!(i in value)) return undefined;
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d || !('value' in d)) return undefined;
      const v = snapshot(d.value, seen);
      if (v === undefined && d.value !== undefined) return undefined;
      out.push(v);
    }
    for (const k of Object.keys(value)) {
      if (!/^(0|[1-9][0-9]*)$/.test(k) || Number(k) >= value.length) return undefined;
    }
  } else {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return undefined;
    out = {};
    for (const k of Object.keys(value)) {
      const d = Object.getOwnPropertyDescriptor(value, k);
      if (!d || !('value' in d)) return undefined;
      const v = snapshot(d.value, seen);
      if (v === undefined && d.value !== undefined) return undefined;
      out[k] = v;
    }
  }
  seen.delete(value);
  return out;
}

function exactKeys(obj, keys, label, errors) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    errors.push(`${label}:not-plain-object`);
    return false;
  }
  for (const k of Object.keys(obj)) if (!keys.includes(k)) errors.push(`${label}:unknown-key:${k}`);
  for (const k of keys) if (!(k in obj)) errors.push(`${label}:missing:${k}`);
  return true;
}

function checkRange(value, limit, label, errors) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    errors.push(`${label}:not-finite-number`);
    return false;
  }
  if (value < limit.min || value > limit.max) {
    errors.push(`${label}:out-of-range`);
    return false;
  }
  return true;
}

function checkNameKo(value, label, errors) {
  if (typeof value !== 'string' || !NAME_KO_RE.test(value) || value !== value.trim()) {
    errors.push(`${label}:bad-korean-name`);
  }
}

export function patternTotalSec(p) {
  return p.timing.windupSec + p.timing.activeSec + p.timing.recoverySec;
}

export function validatePattern(input) {
  const errors = [];
  const p = snapshot(input);
  if (p === undefined || !exactKeys(p, PATTERN_KEYS, 'pattern', errors)) {
    if (p === undefined) errors.push('pattern:not-plain-object');
    return { ok: false, errors };
  }
  if (typeof p.id !== 'string' || !ID_RE.test(p.id)) errors.push('pattern.id:bad');
  const kindOk = PATTERN_KINDS.includes(p.kind);
  if (!kindOk) errors.push('pattern.kind:unregistered');
  checkNameKo(p.nameKo, 'pattern.nameKo', errors);

  // phases는 종류와 정확히 대조: 전환은 ['transition'], 나머지는 [1,2]
  const expectedPhases = p.kind === 'phase_transition' ? ['transition'] : [1, 2];
  if (!Array.isArray(p.phases) || p.phases.length !== expectedPhases.length
      || !expectedPhases.every((v, i) => p.phases[i] === v)) {
    errors.push('pattern.phases:mismatch');
  }

  let timingOk = false;
  if (exactKeys(p.timing, TIMING_KEYS, 'timing', errors)) {
    const w = checkRange(p.timing.windupSec, PATTERN_LIMITS.windupSec, 'timing.windupSec', errors);
    const a = checkRange(p.timing.activeSec, PATTERN_LIMITS.activeSec, 'timing.activeSec', errors);
    const r = checkRange(p.timing.recoverySec, PATTERN_LIMITS.recoverySec, 'timing.recoverySec', errors);
    timingOk = w && a && r;
    if (timingOk) checkRange(patternTotalSec(p), PATTERN_LIMITS.totalSec, 'timing.totalSec', errors);
  }

  const teleOk = checkRange(p.telegraphSec, PATTERN_LIMITS.telegraphSec, 'telegraphSec', errors);
  // 예고는 선딜 안에 끝나야 한다(활성 구간 시작 전에 경고 완료)
  if (teleOk && timingOk && p.telegraphSec > p.timing.windupSec) {
    errors.push('telegraphSec:after-windup');
  }
  checkRange(p.cooldownSec, PATTERN_LIMITS.cooldownSec, 'cooldownSec', errors);
  if (timingOk && typeof p.cooldownSec === 'number' && Number.isFinite(p.cooldownSec)
      && p.cooldownSec < patternTotalSec(p)) {
    errors.push('cooldownSec:shorter-than-pattern');
  }
  checkRange(p.rangeM, PATTERN_LIMITS.rangeM, 'rangeM', errors);
  checkRange(p.arcDeg, PATTERN_LIMITS.arcDeg, 'arcDeg', errors);
  checkRange(p.damageMultiplier, PATTERN_LIMITS.damageMultiplier, 'damageMultiplier', errors);
  checkRange(p.cameraShake, PATTERN_LIMITS.cameraShake, 'cameraShake', errors);
  checkRange(p.moveSpeedMultiplierDuring, PATTERN_LIMITS.moveSpeedMultiplierDuring, 'moveSpeedMultiplierDuring', errors);
  if (typeof p.superArmor !== 'boolean') errors.push('superArmor:not-boolean');
  if (typeof p.interruptible !== 'boolean') errors.push('interruptible:not-boolean');
  if (typeof p.cueId !== 'string' || !ID_RE.test(p.cueId)) errors.push('cueId:bad');

  if (kindOk) {
    const rule = PATTERN_KIND_RULES[p.kind];
    if (typeof p.damageMultiplier === 'number' && Number.isFinite(p.damageMultiplier)) {
      if (rule.damaging && p.damageMultiplier <= 0) errors.push('damageMultiplier:damaging-kind-needs-positive');
      if (!rule.damaging && p.damageMultiplier !== 0) errors.push('damageMultiplier:non-damaging-kind-must-be-zero');
    }
    if (typeof p.arcDeg === 'number' && Number.isFinite(p.arcDeg)
        && (p.arcDeg < rule.arcDeg.min || p.arcDeg > rule.arcDeg.max)) {
      errors.push('arcDeg:outside-kind-rule');
    }
    if (p.superArmor !== rule.superArmor) errors.push('superArmor:kind-rule-mismatch');
    if (p.interruptible !== rule.interruptible) errors.push('interruptible:kind-rule-mismatch');
    // 전환 무적 구간(전체 길이) 상한: 무한 무적 방지
    if (p.kind === 'phase_transition' && timingOk
        && patternTotalSec(p) > PATTERN_LIMITS.maxTransitionInvulnerableSec) {
      errors.push('phase_transition:invulnerable-too-long');
    }
  }
  return { ok: errors.length === 0, errors };
}

export function validateEntity(input) {
  const errors = [];
  const e = snapshot(input);
  if (e === undefined || !exactKeys(e, ENTITY_KEYS, 'entity', errors)) {
    if (e === undefined) errors.push('entity:not-plain-object');
    return { ok: false, errors };
  }
  const registered = typeof e.id === 'string'
    && Object.prototype.hasOwnProperty.call(EXPECTED_ENTITIES, e.id);
  if (!registered) errors.push('entity.id:unregistered');
  else if (e.kind !== EXPECTED_ENTITIES[e.id].kind) errors.push('entity.kind:mismatch');
  if (!ENTITY_KINDS.includes(e.kind)) errors.push('entity.kind:unregistered');
  checkNameKo(e.nameKo, 'entity.nameKo', errors);
  checkRange(e.phase2ThresholdHpRatio, PATTERN_LIMITS.phase2ThresholdHpRatio, 'phase2ThresholdHpRatio', errors);
  checkRange(e.phase2CooldownMultiplier, PATTERN_LIMITS.phase2CooldownMultiplier, 'phase2CooldownMultiplier', errors);
  const windupMulOk = checkRange(e.phase2WindupMultiplier, PATTERN_LIMITS.phase2WindupMultiplier, 'phase2WindupMultiplier', errors);
  if (registered && e.transitionPatternId !== `${e.id}_phase_transition`) {
    errors.push('transitionPatternId:mismatch');
  }

  if (!Array.isArray(e.patterns)) {
    errors.push('patterns:not-array');
  } else {
    // 4종 종류가 정확히 1개씩
    const kinds = e.patterns.map((x) => (x && typeof x === 'object' ? x.kind : null));
    const compositionOk = kinds.length === PATTERN_KINDS.length
      && PATTERN_KINDS.every((k) => kinds.filter((x) => x === k).length === 1);
    if (!compositionOk) errors.push('patterns:composition-mismatch');
    e.patterns.forEach((p, i) => {
      validatePattern(p).errors.forEach((err) => errors.push(`patterns[${i}].${err}`));
      if (registered && p && typeof p.id === 'string' && p.id !== `${e.id}_${p.kind}`) {
        errors.push(`patterns[${i}].id:entity-kind-mismatch`);
      }
      // 2페이즈 가속 후 공정성 하한: 선딜·예고가 하한 아래로 내려가면 거부
      if (windupMulOk && p && p.timing && typeof p.timing.windupSec === 'number'
          && Number.isFinite(p.timing.windupSec) && p.kind !== 'phase_transition') {
        if (p.timing.windupSec * e.phase2WindupMultiplier < PATTERN_LIMITS.phase2WindupFloorSec) {
          errors.push(`patterns[${i}].phase2-windup-below-floor`);
        }
        if (typeof p.telegraphSec === 'number' && Number.isFinite(p.telegraphSec)
            && p.telegraphSec * e.phase2WindupMultiplier < PATTERN_LIMITS.phase2TelegraphFloorSec) {
          errors.push(`patterns[${i}].phase2-telegraph-below-floor`);
        }
      }
    });
  }
  return { ok: errors.length === 0, errors };
}

export function validateCatalog(input = BOSS_MOTION_PATTERNS) {
  const errors = [];
  const catalog = snapshot(input);
  if (catalog === undefined || !Array.isArray(catalog)) {
    return { ok: false, errors: ['catalog:not-array'] };
  }
  if (catalog.length === 0) errors.push('catalog:empty');
  const entityIds = new Set();
  const patternIds = new Set();
  const cueIds = new Set();
  let patternCount = 0;
  catalog.forEach((e, i) => {
    validateEntity(e).errors.forEach((err) => errors.push(`[${i}]${err}`));
    if (!e || typeof e !== 'object') return;
    if (typeof e.id === 'string') {
      if (entityIds.has(e.id)) errors.push(`catalog:duplicate-entity:${e.id}`);
      entityIds.add(e.id);
    }
    if (Array.isArray(e.patterns)) {
      e.patterns.forEach((p) => {
        patternCount++;
        if (p && typeof p.id === 'string') {
          if (patternIds.has(p.id)) errors.push(`catalog:duplicate-pattern:${p.id}`);
          patternIds.add(p.id);
        }
        if (p && typeof p.cueId === 'string') {
          if (cueIds.has(p.cueId)) errors.push(`catalog:duplicate-cue:${p.cueId}`);
          cueIds.add(p.cueId);
        }
      });
    }
  });
  for (const id of ENTITY_IDS) {
    if (!entityIds.has(id)) errors.push(`catalog:missing-entity:${id}`);
  }
  if (entityIds.size !== ENTITY_IDS.length) errors.push('catalog:entity-count-mismatch');
  return { ok: errors.length === 0, errors, entityCount: entityIds.size, patternCount };
}

export function getEntity(entityId) {
  if (typeof entityId !== 'string') return null;
  return BOSS_MOTION_PATTERNS.find((e) => e.id === entityId) || null;
}

export function listEntities(kind) {
  if (kind === undefined) return [...BOSS_MOTION_PATTERNS];
  if (!ENTITY_KINDS.includes(kind)) return null;
  return BOSS_MOTION_PATTERNS.filter((e) => e.kind === kind);
}

export function getPattern(entityId, patternId) {
  const e = getEntity(entityId);
  if (!e || typeof patternId !== 'string') return null;
  return e.patterns.find((p) => p.id === patternId) || null;
}

export function getPatternByKind(entityId, kind) {
  const e = getEntity(entityId);
  if (!e || !PATTERN_KINDS.includes(kind)) return null;
  return e.patterns.find((p) => p.kind === kind) || null;
}

// 페이즈 적용 타이밍 계획. 2페이즈는 선딜/예고/쿨다운만 배율 적용하고
// 활성·후딜은 그대로 둬 판정 구간 길이가 페이즈로 변하지 않게 한다.
export function planPattern(entityId, patternId, phase = 1) {
  const e = getEntity(entityId);
  if (!e) return { ok: false, errors: ['entityId:unregistered'] };
  const p = getPattern(entityId, patternId);
  if (!p) return { ok: false, errors: ['patternId:unregistered-for-entity'] };
  if (p.kind === 'phase_transition') {
    if (phase !== 'transition') return { ok: false, errors: ['phase:transition-pattern-needs-transition'] };
  } else if (!PHASES.includes(phase)) {
    return { ok: false, errors: ['phase:unregistered'] };
  }
  const windupMul = phase === 2 ? e.phase2WindupMultiplier : 1;
  const cooldownMul = phase === 2 ? e.phase2CooldownMultiplier : 1;
  const windupSec = p.timing.windupSec * windupMul;
  const activeSec = p.timing.activeSec;
  const recoverySec = p.timing.recoverySec;
  return {
    ok: true,
    entityId: e.id,
    patternId: p.id,
    kind: p.kind,
    phase,
    windupSec,
    activeSec,
    recoverySec,
    totalSec: windupSec + activeSec + recoverySec,
    telegraphSec: p.telegraphSec * windupMul,
    hitWindowSec: [windupSec, windupSec + activeSec],
    cooldownSec: p.cooldownSec * cooldownMul,
    rangeM: p.rangeM,
    arcDeg: p.arcDeg,
    damageMultiplier: p.damageMultiplier,
    superArmor: p.superArmor,
    interruptible: p.interruptible,
    moveSpeedMultiplierDuring: p.moveSpeedMultiplierDuring,
    cameraShake: p.cameraShake,
    cueId: p.cueId,
    judgmentBasis: 'seconds-not-frames',
  };
}

// 경과 시간 기준 단계 판정: [windup, windup+active) 반개구간이 활성.
export function samplePatternPhase(entityId, patternId, elapsedSec, phase = 1) {
  const plan = planPattern(entityId, patternId, phase);
  if (!plan.ok) return plan;
  if (typeof elapsedSec !== 'number' || !Number.isFinite(elapsedSec) || elapsedSec < 0) {
    return { ok: false, errors: ['elapsedSec:bad'] };
  }
  let stage;
  if (elapsedSec < plan.windupSec) stage = 'windup';
  else if (elapsedSec < plan.windupSec + plan.activeSec) stage = 'active';
  else if (elapsedSec < plan.totalSec) stage = 'recovery';
  else stage = 'done';
  return { ok: true, stage, isHitActive: stage === 'active' && plan.damageMultiplier > 0, plan };
}

// 2페이즈 전환 계획: 임계 이하에서 정확히 1회만. 이미 전환했으면 재발동 없음.
// 전환과 영수증 저장은 원자적으로 함께 해야 재접속 뒤 중복 전환이 없다.
export function planPhaseTransition(entityId, hpRatio, alreadyTransitioned = false) {
  const e = getEntity(entityId);
  if (!e) return { ok: false, errors: ['entityId:unregistered'] };
  if (typeof hpRatio !== 'number' || !Number.isFinite(hpRatio)
      || hpRatio < PATTERN_LIMITS.hpRatio.min || hpRatio > PATTERN_LIMITS.hpRatio.max) {
    return { ok: false, errors: ['hpRatio:out-of-range'] };
  }
  if (typeof alreadyTransitioned !== 'boolean') {
    return { ok: false, errors: ['alreadyTransitioned:not-boolean'] };
  }
  if (alreadyTransitioned) {
    return { ok: true, entityId: e.id, ready: false, reason: 'already-transitioned', phase: 2 };
  }
  if (hpRatio > e.phase2ThresholdHpRatio) {
    return { ok: true, entityId: e.id, ready: false, reason: 'above-threshold', phase: 1, thresholdHpRatio: e.phase2ThresholdHpRatio };
  }
  const plan = planPattern(entityId, e.transitionPatternId, 'transition');
  return {
    ok: true,
    entityId: e.id,
    ready: true,
    reason: 'threshold-reached',
    fromPhase: 1,
    toPhase: 2,
    thresholdHpRatio: e.phase2ThresholdHpRatio,
    invulnerableSec: plan.totalSec,
    transitionPlan: plan,
    onceOnly: true,
    idempotencyKey: `${e.id}:phase2-transition`,
    atomicSaveWith: ['phase', 'transitionReceiptId'],
  };
}

// 결정론 로테이션: 포효(오프너) → 내려찍기 → 회전 베기 → 내려찍기 …
// 쿨다운은 패턴 시작 기준이며, 다음 시작은 이전 종료와 쿨다운 중 늦은 쪽이다.
export function planRotation(entityId, phase = 1) {
  const e = getEntity(entityId);
  if (!e) return { ok: false, errors: ['entityId:unregistered'] };
  if (!PHASES.includes(phase)) return { ok: false, errors: ['phase:unregistered'] };
  const order = ['roar', 'slam', 'spin_slash', 'slam', 'spin_slash'];
  const lastStartByKind = new Map();
  let cursor = 0;
  const steps = order.map((kind) => {
    const p = getPatternByKind(entityId, kind);
    const plan = planPattern(entityId, p.id, phase);
    let startSec = cursor;
    if (lastStartByKind.has(kind)) {
      startSec = Math.max(startSec, lastStartByKind.get(kind) + plan.cooldownSec);
    }
    lastStartByKind.set(kind, startSec);
    cursor = startSec + plan.totalSec;
    return { kind, patternId: p.id, startSec, endSec: cursor, cooldownSec: plan.cooldownSec };
  });
  return { ok: true, entityId: e.id, phase, steps, cycleSec: cursor };
}
