// VV2 — 4직업·스킬별 무기 궤적(Trail) 색상/길이 · 바닥 데칼 6종 ·
// 카메라 셰이크/비네팅 강도 테이블 (순수 데이터/검증, DOM 없음)
// engine v4.7 확장 방향(물기 궤적/데칼)에 맞춰, 스킬마다 궤적 색상·길이·
// 폭·수명·페이드 곡선과 연결 데칼, 타격 시 셰이크/비네팅 강도를
// 정본으로 제공한다. 직업 id는 본편 기준 warrior/ranger/mage/rogue이며
// archer/assassin/paladin 같은 별칭·향후 직업은 등록 목록에 없어 거부된다.
// 데칼은 검흔/화상/빙결/독/균열/신성 6종으로 고정한다.
// 숫자(길이/수명/강도/반경)는 테스트 가설이며 실제 렌더·판정·실기기
// 성능은 미검증이다.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'catalog/validation/trail-decal-camera plan logic only',
  integration: 'not verified: engine v4.7 trail/decal/camera wiring, real render',
  device: 'not verified: real iPhone Safari render/performance',
});

export const CLASS_IDS = Object.freeze(['warrior', 'ranger', 'mage', 'rogue']);
export const DECAL_KINDS = Object.freeze([
  'slash_mark', 'burn', 'frost', 'poison', 'crack', 'holy',
]);
export const FADE_CURVES = Object.freeze(['linear', 'ease_out', 'ease_in_out']);
export const SURFACE_KINDS = Object.freeze(['stone', 'wood', 'soil', 'snow', 'metal']);
export const SHAKE_TIERS = Object.freeze(['light', 'medium', 'heavy', 'ultimate']);

// 표면별 데칼 불투명도 배율 (테스트 가설). 미등록 표면은 거부한다.
export const SURFACE_OPACITY_SCALE = Object.freeze({
  stone: 1.0, wood: 0.9, soil: 0.75, snow: 0.85, metal: 0.95,
});

// 셰이크 티어별 강도 상한. 스킬 값이 티어 상한을 넘으면 거부한다.
export const SHAKE_TIER_CAPS = Object.freeze({
  light: Object.freeze({ shakeAmpM: 0.02, vignetteIntensity: 0.15 }),
  medium: Object.freeze({ shakeAmpM: 0.045, vignetteIntensity: 0.3 }),
  heavy: Object.freeze({ shakeAmpM: 0.08, vignetteIntensity: 0.45 }),
  ultimate: Object.freeze({ shakeAmpM: 0.12, vignetteIntensity: 0.6 }),
});

export const TRAIL_LIMITS = Object.freeze({
  lengthM: Object.freeze({ min: 0.3, max: 3.5 }),
  widthM: Object.freeze({ min: 0.03, max: 0.6 }),
  lifetimeSec: Object.freeze({ min: 0.08, max: 1.2 }),
  opacity: Object.freeze({ min: 0.1, max: 1.0 }),
  segmentsDesktop: Object.freeze({ min: 4, max: 64 }),
  segmentsMobile: Object.freeze({ min: 2, max: 32 }),
  shakeAmpM: Object.freeze({ min: 0, max: 0.12 }),
  shakeFreqHz: Object.freeze({ min: 4, max: 30 }),
  shakeDurSec: Object.freeze({ min: 0.05, max: 0.8 }),
  vignetteIntensity: Object.freeze({ min: 0, max: 0.6 }),
  intensityScale: Object.freeze({ min: 0.5, max: 1.5 }),
});

export const DECAL_LIMITS = Object.freeze({
  radiusM: Object.freeze({ min: 0.15, max: 2.5 }),
  lifetimeSec: Object.freeze({ min: 1, max: 30 }),
  opacity: Object.freeze({ min: 0.1, max: 0.95 }),
  maxConcurrent: Object.freeze({ min: 4, max: 64 }),
});

// 직업별 기대 스킬 구성 고정 (UU2 타이밍 규격과 같은 스킬 id).
export const EXPECTED_SKILLS = Object.freeze({
  warrior: Object.freeze(['warrior_slash_basic', 'warrior_shield_bash', 'warrior_whirlwind']),
  ranger: Object.freeze(['ranger_quick_shot', 'ranger_piercing_shot', 'ranger_arrow_rain']),
  mage: Object.freeze(['mage_arcane_bolt', 'mage_frost_nova', 'mage_meteor']),
  rogue: Object.freeze(['rogue_dagger_strike', 'rogue_shadow_strike', 'rogue_fan_of_knives']),
});

const ID_RE = /^[a-z][a-z0-9_]*$/;
const NAME_KO_RE = /^[가-힣][가-힣 ]*$/;
const COLOR_RE = /^#[0-9a-f]{6}$/;

function decal(kind, nameKo, colorHex, radiusM, lifetimeSec, opacity, fadeCurve, maxConcurrent) {
  return Object.freeze({ kind, nameKo, colorHex, radiusM, lifetimeSec, opacity, fadeCurve, maxConcurrent });
}

export const GROUND_DECALS = Object.freeze([
  decal('slash_mark', '검흔', '#2b2b33', 0.55, 8, 0.7, 'linear', 48),
  decal('burn', '화상', '#1a0f08', 0.9, 12, 0.85, 'ease_out', 32),
  decal('frost', '빙결', '#bfe8ff', 1.1, 10, 0.75, 'ease_in_out', 32),
  decal('poison', '독', '#4d7c1e', 0.8, 14, 0.8, 'linear', 24),
  decal('crack', '균열', '#14100c', 1.4, 20, 0.9, 'ease_out', 16),
  decal('holy', '신성', '#ffe9a8', 1.2, 6, 0.65, 'ease_in_out', 24),
]);

function skill(id, nameKo, trail, decalKind, camera) {
  return Object.freeze({
    id, nameKo,
    trail: Object.freeze({ ...trail }),
    decalKind,
    camera: Object.freeze({ ...camera }),
  });
}
function trail(colorHex, lengthM, widthM, lifetimeSec, opacity, fadeCurve, segmentsDesktop, segmentsMobile) {
  return { colorHex, lengthM, widthM, lifetimeSec, opacity, fadeCurve, segmentsDesktop, segmentsMobile };
}
function camera(shakeTier, shakeAmpM, shakeFreqHz, shakeDurSec, vignetteIntensity, vignetteColorHex) {
  return { shakeTier, shakeAmpM, shakeFreqHz, shakeDurSec, vignetteIntensity, vignetteColorHex };
}

export const WEAPON_TRAILS = Object.freeze([
  Object.freeze({
    classId: 'warrior', nameKo: '전사',
    skills: Object.freeze([
      skill('warrior_slash_basic', '베기',
        trail('#d9e6ff', 1.4, 0.16, 0.22, 0.85, 'ease_out', 24, 12),
        'slash_mark', camera('light', 0.015, 18, 0.12, 0.08, '#10141f')),
      skill('warrior_shield_bash', '방패 치기',
        trail('#ffd9a0', 0.8, 0.3, 0.18, 0.8, 'linear', 16, 8),
        'crack', camera('medium', 0.04, 14, 0.2, 0.18, '#1a1208')),
      skill('warrior_whirlwind', '회전 베기',
        trail('#a8c8ff', 2.2, 0.24, 0.45, 0.9, 'ease_in_out', 48, 24),
        'slash_mark', camera('heavy', 0.07, 12, 0.4, 0.35, '#0c1220')),
    ]),
  }),
  Object.freeze({
    classId: 'ranger', nameKo: '궁수',
    skills: Object.freeze([
      skill('ranger_quick_shot', '빠른 사격',
        trail('#c8ffd9', 1.8, 0.05, 0.16, 0.8, 'linear', 20, 10),
        'slash_mark', camera('light', 0.01, 20, 0.08, 0.05, '#0a1a10')),
      skill('ranger_piercing_shot', '관통 사격',
        trail('#7dffb0', 2.6, 0.07, 0.28, 0.9, 'ease_out', 32, 16),
        'crack', camera('medium', 0.035, 16, 0.18, 0.15, '#0a1a10')),
      skill('ranger_arrow_rain', '화살 비',
        trail('#a0e8ff', 2.0, 0.1, 0.4, 0.75, 'ease_in_out', 40, 20),
        'poison', camera('heavy', 0.06, 10, 0.45, 0.3, '#08141c')),
    ]),
  }),
  Object.freeze({
    classId: 'mage', nameKo: '마법사',
    skills: Object.freeze([
      skill('mage_arcane_bolt', '비전 화살',
        trail('#c89aff', 1.6, 0.12, 0.3, 0.9, 'ease_out', 28, 14),
        'holy', camera('light', 0.012, 18, 0.1, 0.1, '#160c24')),
      skill('mage_frost_nova', '서리 폭발',
        trail('#9ae2ff', 2.4, 0.35, 0.55, 0.85, 'ease_in_out', 48, 24),
        'frost', camera('heavy', 0.065, 11, 0.35, 0.38, '#0a1c28')),
      skill('mage_meteor', '운석 낙하',
        trail('#ff9a5c', 3.2, 0.45, 0.8, 0.95, 'ease_out', 64, 32),
        'burn', camera('ultimate', 0.11, 8, 0.7, 0.55, '#241008')),
    ]),
  }),
  Object.freeze({
    classId: 'rogue', nameKo: '암살자',
    skills: Object.freeze([
      skill('rogue_dagger_strike', '단검 찌르기',
        trail('#b8ffb8', 0.9, 0.08, 0.14, 0.85, 'linear', 16, 8),
        'poison', camera('light', 0.01, 22, 0.08, 0.06, '#0c1a0c')),
      skill('rogue_shadow_strike', '그림자 일격',
        trail('#8a7dff', 1.5, 0.14, 0.32, 0.9, 'ease_in_out', 28, 14),
        'slash_mark', camera('medium', 0.038, 15, 0.2, 0.22, '#100c24')),
      skill('rogue_fan_of_knives', '칼날 부채',
        trail('#d0ffd0', 1.9, 0.2, 0.38, 0.8, 'ease_out', 40, 20),
        'poison', camera('heavy', 0.055, 13, 0.32, 0.28, '#0c1a0c')),
    ]),
  }),
]);

const CLASS_KEYS = Object.freeze(['classId', 'nameKo', 'skills']);
const SKILL_KEYS = Object.freeze(['id', 'nameKo', 'trail', 'decalKind', 'camera']);
const TRAIL_KEYS = Object.freeze([
  'colorHex', 'lengthM', 'widthM', 'lifetimeSec', 'opacity',
  'fadeCurve', 'segmentsDesktop', 'segmentsMobile',
]);
const CAMERA_KEYS = Object.freeze([
  'shakeTier', 'shakeAmpM', 'shakeFreqHz', 'shakeDurSec',
  'vignetteIntensity', 'vignetteColorHex',
]);
const DECAL_KEYS = Object.freeze([
  'kind', 'nameKo', 'colorHex', 'radiusM', 'lifetimeSec', 'opacity',
  'fadeCurve', 'maxConcurrent',
]);

// descriptor 기반 깊은 스냅샷: 던지는 getter/접근자·sparse·순환·클래스
// 인스턴스를 실행 없이 거부한다(fail-closed).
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

function checkRange(value, limit, label, errors, integer = false) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    errors.push(`${label}:not-finite-number`);
    return false;
  }
  if (integer && !Number.isInteger(value)) {
    errors.push(`${label}:not-integer`);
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

function checkColor(value, label, errors) {
  if (typeof value !== 'string' || !COLOR_RE.test(value)) {
    errors.push(`${label}:bad-color-hex`);
  }
}

export function validateTrail(input) {
  const errors = [];
  const t = snapshot(input);
  if (t === undefined || !exactKeys(t, TRAIL_KEYS, 'trail', errors)) {
    if (t === undefined) errors.push('trail:not-plain-object');
    return { ok: false, errors };
  }
  checkColor(t.colorHex, 'trail.colorHex', errors);
  checkRange(t.lengthM, TRAIL_LIMITS.lengthM, 'lengthM', errors);
  checkRange(t.widthM, TRAIL_LIMITS.widthM, 'widthM', errors);
  checkRange(t.lifetimeSec, TRAIL_LIMITS.lifetimeSec, 'lifetimeSec', errors);
  checkRange(t.opacity, TRAIL_LIMITS.opacity, 'opacity', errors);
  if (!FADE_CURVES.includes(t.fadeCurve)) errors.push('fadeCurve:unregistered');
  const deskOk = checkRange(t.segmentsDesktop, TRAIL_LIMITS.segmentsDesktop, 'segmentsDesktop', errors, true);
  const mobOk = checkRange(t.segmentsMobile, TRAIL_LIMITS.segmentsMobile, 'segmentsMobile', errors, true);
  if (deskOk && mobOk && t.segmentsMobile > t.segmentsDesktop) {
    errors.push('segmentsMobile:exceeds-desktop');
  }
  return { ok: errors.length === 0, errors };
}

export function validateCamera(input) {
  const errors = [];
  const c = snapshot(input);
  if (c === undefined || !exactKeys(c, CAMERA_KEYS, 'camera', errors)) {
    if (c === undefined) errors.push('camera:not-plain-object');
    return { ok: false, errors };
  }
  const tierOk = SHAKE_TIERS.includes(c.shakeTier);
  if (!tierOk) errors.push('shakeTier:unregistered');
  const ampOk = checkRange(c.shakeAmpM, TRAIL_LIMITS.shakeAmpM, 'shakeAmpM', errors);
  checkRange(c.shakeFreqHz, TRAIL_LIMITS.shakeFreqHz, 'shakeFreqHz', errors);
  checkRange(c.shakeDurSec, TRAIL_LIMITS.shakeDurSec, 'shakeDurSec', errors);
  const vigOk = checkRange(c.vignetteIntensity, TRAIL_LIMITS.vignetteIntensity, 'vignetteIntensity', errors);
  checkColor(c.vignetteColorHex, 'vignetteColorHex', errors);
  if (tierOk && ampOk && c.shakeAmpM > SHAKE_TIER_CAPS[c.shakeTier].shakeAmpM) {
    errors.push('shakeAmpM:exceeds-tier-cap');
  }
  if (tierOk && vigOk && c.vignetteIntensity > SHAKE_TIER_CAPS[c.shakeTier].vignetteIntensity) {
    errors.push('vignetteIntensity:exceeds-tier-cap');
  }
  // 셰이크 진폭이 0이면 지속시간·주파수가 의미를 잃으므로 함께 거부한다.
  if (ampOk && c.shakeAmpM === 0) errors.push('shakeAmpM:zero');
  return { ok: errors.length === 0, errors };
}

export function validateDecal(input) {
  const errors = [];
  const d = snapshot(input);
  if (d === undefined || !exactKeys(d, DECAL_KEYS, 'decal', errors)) {
    if (d === undefined) errors.push('decal:not-plain-object');
    return { ok: false, errors };
  }
  if (!DECAL_KINDS.includes(d.kind)) errors.push('decal.kind:unregistered');
  checkNameKo(d.nameKo, 'decal.nameKo', errors);
  checkColor(d.colorHex, 'decal.colorHex', errors);
  checkRange(d.radiusM, DECAL_LIMITS.radiusM, 'radiusM', errors);
  checkRange(d.lifetimeSec, DECAL_LIMITS.lifetimeSec, 'lifetimeSec', errors);
  checkRange(d.opacity, DECAL_LIMITS.opacity, 'opacity', errors);
  if (!FADE_CURVES.includes(d.fadeCurve)) errors.push('fadeCurve:unregistered');
  checkRange(d.maxConcurrent, DECAL_LIMITS.maxConcurrent, 'maxConcurrent', errors, true);
  return { ok: errors.length === 0, errors };
}

export function validateDecalCatalog(input = GROUND_DECALS) {
  const errors = [];
  const catalog = snapshot(input);
  if (catalog === undefined || !Array.isArray(catalog)) {
    return { ok: false, errors: ['decalCatalog:not-array'] };
  }
  if (catalog.length === 0) errors.push('decalCatalog:empty');
  const kinds = new Set();
  catalog.forEach((d, i) => {
    validateDecal(d).errors.forEach((e) => errors.push(`[${i}]${e}`));
    if (d && typeof d.kind === 'string') {
      if (kinds.has(d.kind)) errors.push(`decalCatalog:duplicate-kind:${d.kind}`);
      kinds.add(d.kind);
    }
  });
  for (const k of DECAL_KINDS) {
    if (!kinds.has(k)) errors.push(`decalCatalog:missing-kind:${k}`);
  }
  if (kinds.size !== DECAL_KINDS.length) errors.push('decalCatalog:kind-count-mismatch');
  return { ok: errors.length === 0, errors, decalCount: kinds.size };
}

export function validateSkill(input, classId) {
  const errors = [];
  const s = snapshot(input);
  if (s === undefined || !exactKeys(s, SKILL_KEYS, 'skill', errors)) {
    if (s === undefined) errors.push('skill:not-plain-object');
    return { ok: false, errors };
  }
  if (typeof s.id !== 'string' || !ID_RE.test(s.id)) errors.push('skill.id:bad');
  else if (typeof classId === 'string' && !s.id.startsWith(`${classId}_`)) {
    errors.push('skill.id:class-prefix-mismatch');
  }
  checkNameKo(s.nameKo, 'skill.nameKo', errors);
  validateTrail(s.trail).errors.forEach((e) => errors.push(`trail.${e}`));
  if (!DECAL_KINDS.includes(s.decalKind)) errors.push('decalKind:unregistered');
  validateCamera(s.camera).errors.forEach((e) => errors.push(`camera.${e}`));
  return { ok: errors.length === 0, errors };
}

export function validateCatalog(input = WEAPON_TRAILS) {
  const errors = [];
  const catalog = snapshot(input);
  if (catalog === undefined || !Array.isArray(catalog)) {
    return { ok: false, errors: ['catalog:not-array'] };
  }
  if (catalog.length === 0) errors.push('catalog:empty');
  const classIds = new Set();
  const skillIds = new Set();
  const decalKindsUsed = new Set();
  let skillCount = 0;
  catalog.forEach((entry, i) => {
    if (!exactKeys(entry, CLASS_KEYS, `[${i}]class`, errors)) return;
    const registered = typeof entry.classId === 'string'
      && Object.prototype.hasOwnProperty.call(EXPECTED_SKILLS, entry.classId);
    if (!registered) {
      errors.push(`[${i}]classId:unregistered`);
    } else {
      if (classIds.has(entry.classId)) errors.push(`catalog:duplicate-class:${entry.classId}`);
      classIds.add(entry.classId);
      if (!Array.isArray(entry.skills)) {
        errors.push(`[${i}]skills:not-array`);
      } else {
        const ids = entry.skills.map((x) => (x && typeof x === 'object' ? x.id : null));
        const expected = EXPECTED_SKILLS[entry.classId];
        const sameSet = ids.length === expected.length
          && expected.every((id) => ids.includes(id))
          && new Set(ids).size === ids.length;
        if (!sameSet) errors.push(`[${i}]skills:composition-mismatch`);
      }
    }
    checkNameKo(entry.nameKo, `[${i}]nameKo`, errors);
    if (Array.isArray(entry.skills)) {
      entry.skills.forEach((s, j) => {
        skillCount++;
        validateSkill(s, registered ? entry.classId : undefined)
          .errors.forEach((e) => errors.push(`[${i}].skills[${j}].${e}`));
        if (s && typeof s.id === 'string') {
          if (skillIds.has(s.id)) errors.push(`catalog:duplicate-skill:${s.id}`);
          skillIds.add(s.id);
        }
        if (s && typeof s.decalKind === 'string') decalKindsUsed.add(s.decalKind);
      });
    }
  });
  for (const id of CLASS_IDS) {
    if (!classIds.has(id)) errors.push(`catalog:missing-class:${id}`);
  }
  if (classIds.size !== CLASS_IDS.length) errors.push('catalog:class-count-mismatch');
  // 데칼 6종이 스킬 연결에서 전부 쓰여야 카탈로그가 고아 데칼을 만들지 않는다.
  for (const k of DECAL_KINDS) {
    if (!decalKindsUsed.has(k)) errors.push(`catalog:decal-kind-unused:${k}`);
  }
  const decalResult = validateDecalCatalog();
  decalResult.errors.forEach((e) => errors.push(e));
  return {
    ok: errors.length === 0, errors,
    classCount: classIds.size, skillCount, decalCount: decalResult.decalCount,
  };
}

export function getClass(classId) {
  if (typeof classId !== 'string') return null;
  return WEAPON_TRAILS.find((c) => c.classId === classId) || null;
}

export function getSkill(classId, skillId) {
  const c = getClass(classId);
  if (!c || typeof skillId !== 'string') return null;
  return c.skills.find((s) => s.id === skillId) || null;
}

export function getDecal(kind) {
  if (typeof kind !== 'string') return null;
  return GROUND_DECALS.find((d) => d.kind === kind) || null;
}

export function listSkillsByDecal(kind) {
  if (!DECAL_KINDS.includes(kind)) return null;
  const out = [];
  for (const c of WEAPON_TRAILS) {
    for (const s of c.skills) {
      if (s.decalKind === kind) out.push({ classId: c.classId, skillId: s.id });
    }
  }
  return out;
}

function fadeFactor(curve, ratio) {
  const r = Math.min(1, Math.max(0, ratio));
  if (curve === 'linear') return 1 - r;
  if (curve === 'ease_out') return (1 - r) * (1 - r);
  // ease_in_out: 앞뒤 완만, 중간 급격 (smoothstep 여집합)
  return 1 - (r * r * (3 - 2 * r));
}

// 타격 연출 계획: 강도 배율·모션 감소 옵션을 적용한 궤적/데칼/카메라 값.
// 배율 적용 후에도 티어 상한·전역 상한을 넘지 않도록 클램프하고,
// reducedMotion이면 셰이크·비네팅을 0으로 끈다(접근성).
export function planSkillFx(classId, skillId, options = {}) {
  const opts = snapshot(options);
  if (opts === undefined || !opts || typeof opts !== 'object' || Array.isArray(opts)) {
    return { ok: false, errors: ['options:not-plain-object'] };
  }
  const errors = [];
  for (const k of Object.keys(opts)) {
    if (!['intensityScale', 'reducedMotion', 'surface'].includes(k)) {
      errors.push(`options:unknown-key:${k}`);
    }
  }
  const scale = opts.intensityScale === undefined ? 1 : opts.intensityScale;
  if (typeof scale !== 'number' || !Number.isFinite(scale)
      || scale < TRAIL_LIMITS.intensityScale.min || scale > TRAIL_LIMITS.intensityScale.max) {
    errors.push('intensityScale:out-of-range');
  }
  const reducedMotion = opts.reducedMotion === undefined ? false : opts.reducedMotion;
  if (typeof reducedMotion !== 'boolean') errors.push('reducedMotion:not-boolean');
  const surface = opts.surface === undefined ? 'stone' : opts.surface;
  if (!SURFACE_KINDS.includes(surface)) errors.push('surface:unregistered');
  if (errors.length > 0) return { ok: false, errors };

  const entry = getClass(classId);
  if (!entry) return { ok: false, errors: ['classId:unregistered'] };
  const s = getSkill(classId, skillId);
  if (!s) return { ok: false, errors: ['skillId:unregistered-for-class'] };
  const decalSpec = getDecal(s.decalKind);
  const tierCap = SHAKE_TIER_CAPS[s.camera.shakeTier];
  const clamp = (v, max) => Math.min(v, max);
  return {
    ok: true,
    classId, skillId,
    trail: {
      ...s.trail,
      lengthM: clamp(s.trail.lengthM * scale, TRAIL_LIMITS.lengthM.max),
      opacity: clamp(s.trail.opacity * scale, TRAIL_LIMITS.opacity.max),
    },
    decal: {
      ...decalSpec,
      surface,
      opacity: clamp(
        decalSpec.opacity * SURFACE_OPACITY_SCALE[surface] * scale,
        DECAL_LIMITS.opacity.max,
      ),
    },
    camera: reducedMotion
      ? { ...s.camera, shakeAmpM: 0, vignetteIntensity: 0, reducedMotion: true }
      : {
        ...s.camera,
        shakeAmpM: clamp(s.camera.shakeAmpM * scale, Math.min(tierCap.shakeAmpM, TRAIL_LIMITS.shakeAmpM.max)),
        vignetteIntensity: clamp(
          s.camera.vignetteIntensity * scale,
          Math.min(tierCap.vignetteIntensity, TRAIL_LIMITS.vignetteIntensity.max),
        ),
        reducedMotion: false,
      },
  };
}

// 경과 시간 기준 궤적 잔상 불투명도. 수명 밖은 0, 음수/비유한은 거부.
export function sampleTrailOpacity(classId, skillId, elapsedSec) {
  const s = getSkill(classId, skillId);
  if (!s) return { ok: false, errors: ['skillId:unregistered-for-class'] };
  if (typeof elapsedSec !== 'number' || !Number.isFinite(elapsedSec) || elapsedSec < 0) {
    return { ok: false, errors: ['elapsedSec:bad'] };
  }
  const ratio = elapsedSec / s.trail.lifetimeSec;
  return {
    ok: true,
    opacity: ratio >= 1 ? 0 : s.trail.opacity * fadeFactor(s.trail.fadeCurve, ratio),
    alive: ratio < 1,
  };
}

// 경과 시간 기준 데칼 불투명도(표면 배율 포함).
export function sampleDecalOpacity(kind, elapsedSec, surface = 'stone') {
  const d = getDecal(kind);
  if (!d) return { ok: false, errors: ['decalKind:unregistered'] };
  if (!SURFACE_KINDS.includes(surface)) return { ok: false, errors: ['surface:unregistered'] };
  if (typeof elapsedSec !== 'number' || !Number.isFinite(elapsedSec) || elapsedSec < 0) {
    return { ok: false, errors: ['elapsedSec:bad'] };
  }
  const ratio = elapsedSec / d.lifetimeSec;
  return {
    ok: true,
    opacity: ratio >= 1
      ? 0
      : d.opacity * SURFACE_OPACITY_SCALE[surface] * fadeFactor(d.fadeCurve, ratio),
    alive: ratio < 1,
  };
}
