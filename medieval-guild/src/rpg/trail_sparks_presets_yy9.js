// YY9 — 4직업 스킬별 무기 궤적·타격 스파크·바닥 데칼 매핑 확장팩 (독립 신규 모듈)
// 순수 ES module: DOM 없음, Math.random 없음, 오염 입력 fail-closed(descriptor 스냅샷, getter 미실행).
// 숫자는 전부 테스트 가설이며 본편 통합·실렌더·실기기 성능은 미검증이다.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'not-verified',
  render: 'not-verified',
  device: 'not-verified',
});

export const CLASS_IDS = Object.freeze(['warrior', 'ranger', 'mage', 'rogue']);
export const ELEMENT_IDS = Object.freeze([
  'physical', 'fire', 'frost', 'lightning', 'poison', 'holy', 'shadow', 'arcane',
]);
export const FADE_CURVES = Object.freeze(['linear', 'easeOut', 'easeInOut']);
export const SHAKE_TIERS = Object.freeze(['none', 'light', 'medium', 'heavy', 'ultimate']);
export const SURFACE_IDS = Object.freeze(['stone', 'dirt', 'wood', 'snow', 'water', 'metal']);

// 표면별 데칼 배율(수명·불투명도). 물 위에서는 데칼이 거의 남지 않는다.
export const SURFACE_DECAL_SCALE = Object.freeze({
  stone: Object.freeze({ life: 1, opacity: 1 }),
  dirt: Object.freeze({ life: 0.8, opacity: 0.85 }),
  wood: Object.freeze({ life: 0.9, opacity: 0.9 }),
  snow: Object.freeze({ life: 0.6, opacity: 0.7 }),
  water: Object.freeze({ life: 0.15, opacity: 0.25 }),
  metal: Object.freeze({ life: 1, opacity: 0.95 }),
});

// 바닥 데칼 등록 목록: 속성(element)이 스킬 속성과 일치해야 매핑할 수 있다.
export const DECAL_REGISTRY = Object.freeze({
  slash_mark: Object.freeze({ labelKo: '검흔', element: 'physical', radiusM: 1.2, lifeSec: 4, opacity: 0.55, maxConcurrent: 24 }),
  crack: Object.freeze({ labelKo: '균열', element: 'physical', radiusM: 2.2, lifeSec: 6, opacity: 0.7, maxConcurrent: 12 }),
  scorch: Object.freeze({ labelKo: '그을음', element: 'fire', radiusM: 1.8, lifeSec: 5, opacity: 0.75, maxConcurrent: 16 }),
  frost_patch: Object.freeze({ labelKo: '서리 자국', element: 'frost', radiusM: 1.6, lifeSec: 4.5, opacity: 0.65, maxConcurrent: 16 }),
  lightning_scar: Object.freeze({ labelKo: '번개 자국', element: 'lightning', radiusM: 1.4, lifeSec: 3.5, opacity: 0.7, maxConcurrent: 16 }),
  poison_pool: Object.freeze({ labelKo: '독 웅덩이', element: 'poison', radiusM: 1.5, lifeSec: 5, opacity: 0.7, maxConcurrent: 12 }),
  holy_seal: Object.freeze({ labelKo: '신성 인장', element: 'holy', radiusM: 2.0, lifeSec: 4, opacity: 0.8, maxConcurrent: 8 }),
  shadow_stain: Object.freeze({ labelKo: '그림자 얼룩', element: 'shadow', radiusM: 1.3, lifeSec: 4, opacity: 0.6, maxConcurrent: 16 }),
  arcane_rune: Object.freeze({ labelKo: '비전 룬', element: 'arcane', radiusM: 1.7, lifeSec: 4.5, opacity: 0.75, maxConcurrent: 12 }),
});

export const LIMITS = Object.freeze({
  trailLengthM: 6, trailWidthM: 1.2, trailLifeSec: 2, ribbonCount: 4,
  segmentsDesktop: 64, segmentsMobile: 32,
  sparkCountDesktop: 120, sparkCountMobile: 60,
  sparkSpeedMps: 14, sparkLifeSec: 1.5, sparkSizeM: 0.12, sparkSpreadDeg: 180,
  decalRadiusM: 4, decalLifeSec: 10, intensity: 1.5,
  skillsPerClass: 4,
});

const HEX = /^#[0-9a-fA-F]{6}$/;
const HANGUL = /[가-힣]/;
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// descriptor만 읽는 스냅샷: 접근자(getter)는 실행하지 않고 거부 표시를 남긴다.
function snapshot(value, depth = 0) {
  if (value === null || typeof value !== 'object') return value;
  if (depth > 6) return { __invalid: 'too-deep' };
  if (Array.isArray(value)) {
    const out = new Array(value.length);
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d) return { __invalid: 'sparse-array' };
      if (!has(d, 'value')) return { __invalid: 'accessor' };
      out[i] = snapshot(d.value, depth + 1);
    }
    return out;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return { __invalid: 'non-plain-object' };
  const out = {};
  for (const key of Object.getOwnPropertyNames(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !has(d, 'value')) return { __invalid: 'accessor' };
    out[key] = snapshot(d.value, depth + 1);
  }
  return out;
}
const isInvalid = (v) => v !== null && typeof v === 'object' && has(v, '__invalid');
function containsInvalid(v) {
  if (isInvalid(v)) return true;
  if (Array.isArray(v)) return v.some(containsInvalid);
  if (v !== null && typeof v === 'object') return Object.values(v).some(containsInvalid);
  return false;
}
const isNum = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

function entry(id, classId, skillId, labelKo, element, trail, sparks, decalId, shakeTier) {
  return Object.freeze({
    id, classId, skillId, labelKo, element,
    trail: Object.freeze(trail), sparks: Object.freeze(sparks), decalId, shakeTier,
  });
}
const tr = (color, lengthM, widthM, lifeSec, fadeCurve, segD, segM, ribbonCount = 1) =>
  ({ color, lengthM, widthM, lifeSec, fadeCurve, segmentsDesktop: segD, segmentsMobile: segM, ribbonCount });
const sp = (color, countD, countM, speedMps, gravity, lifeSec, sizeM, spreadDeg) =>
  ({ color, countDesktop: countD, countMobile: countM, speedMps, gravity, lifeSec, sizeM, spreadDeg });

// 4직업 × 스킬 4종 = 16종. VV2(직업당 3종) 대비 궁극기·보조 스킬까지 확장.
export const TRAIL_SPARK_CATALOG = Object.freeze([
  entry('yy9_warrior_slash', 'warrior', 'slash', '베기 궤적', 'physical',
    tr('#dfe8ff', 2.4, 0.35, 0.28, 'easeOut', 32, 16), sp('#ffffff', 36, 18, 6, 9.8, 0.4, 0.03, 70), 'slash_mark', 'light'),
  entry('yy9_warrior_whirlwind', 'warrior', 'whirlwind', '회전 베기 궤적', 'physical',
    tr('#cfe0ff', 3.2, 0.5, 0.4, 'linear', 48, 24, 2), sp('#e8f0ff', 60, 30, 8, 9.8, 0.5, 0.035, 180), 'slash_mark', 'medium'),
  entry('yy9_warrior_shield_bash', 'warrior', 'shield_bash', '방패 강타 스파크', 'physical',
    tr('#ffe9b0', 1.4, 0.6, 0.22, 'easeOut', 20, 10), sp('#ffd76a', 48, 24, 7, 9.8, 0.45, 0.04, 90), 'crack', 'medium'),
  entry('yy9_warrior_earthshatter', 'warrior', 'earthshatter', '대지 분쇄 궤적', 'physical',
    tr('#ffb35c', 4.5, 0.9, 0.7, 'easeInOut', 64, 32, 2), sp('#ff9a3c', 110, 55, 10, 12, 0.8, 0.06, 120), 'crack', 'ultimate'),

  entry('yy9_ranger_piercing_shot', 'ranger', 'piercing_shot', '관통 사격 궤적', 'physical',
    tr('#b8ffd0', 5.0, 0.12, 0.3, 'linear', 40, 20), sp('#d6ffe2', 24, 12, 9, 4, 0.35, 0.025, 40), 'slash_mark', 'light'),
  entry('yy9_ranger_frost_arrow', 'ranger', 'frost_arrow', '서리 화살 궤적', 'frost',
    tr('#9fdcff', 4.6, 0.16, 0.45, 'easeOut', 40, 20), sp('#c9f1ff', 40, 20, 6, 5, 0.6, 0.03, 60), 'frost_patch', 'light'),
  entry('yy9_ranger_poison_trap', 'ranger', 'poison_trap', '독 덫 스파크', 'poison',
    tr('#9be15d', 1.8, 0.4, 0.5, 'easeInOut', 24, 12), sp('#b6f07a', 44, 22, 4, 6, 0.7, 0.035, 100), 'poison_pool', 'none'),
  entry('yy9_ranger_arrow_rain', 'ranger', 'arrow_rain', '화살 비 궤적', 'physical',
    tr('#e6ffb8', 5.5, 0.2, 0.6, 'linear', 56, 28, 4), sp('#f2ffd0', 90, 45, 11, 14, 0.6, 0.03, 50), 'slash_mark', 'heavy'),

  entry('yy9_mage_fireball', 'mage', 'fireball', '화염구 궤적', 'fire',
    tr('#ff7a2f', 3.6, 0.45, 0.5, 'easeOut', 44, 22, 2), sp('#ffb03a', 70, 35, 7, 3, 0.7, 0.05, 90), 'scorch', 'medium'),
  entry('yy9_mage_frost_nova', 'mage', 'frost_nova', '서리 폭발 궤적', 'frost',
    tr('#7fd4ff', 3.4, 0.55, 0.55, 'easeInOut', 48, 24, 2), sp('#d9f6ff', 80, 40, 8, 5, 0.75, 0.045, 180), 'frost_patch', 'medium'),
  entry('yy9_mage_chain_lightning', 'mage', 'chain_lightning', '연쇄 번개 궤적', 'lightning',
    tr('#ffe94d', 5.2, 0.14, 0.25, 'linear', 64, 32, 3), sp('#fff6a3', 56, 28, 12, 2, 0.35, 0.03, 80), 'lightning_scar', 'light'),
  entry('yy9_mage_arcane_meteor', 'mage', 'arcane_meteor', '비전 운석 궤적', 'arcane',
    tr('#c07dff', 5.8, 0.8, 0.9, 'easeInOut', 64, 32, 2), sp('#e0b3ff', 115, 58, 10, 10, 1.0, 0.07, 130), 'arcane_rune', 'ultimate'),

  entry('yy9_rogue_backstab', 'rogue', 'backstab', '기습 찌르기 궤적', 'shadow',
    tr('#8a6cff', 1.9, 0.22, 0.24, 'easeOut', 28, 14), sp('#b9a5ff', 30, 15, 7, 6, 0.4, 0.03, 55), 'shadow_stain', 'light'),
  entry('yy9_rogue_poison_blade', 'rogue', 'poison_blade', '독 칼날 궤적', 'poison',
    tr('#7ee06a', 2.2, 0.28, 0.35, 'easeOut', 32, 16, 2), sp('#a8f58e', 38, 19, 6, 7, 0.5, 0.03, 75), 'poison_pool', 'light'),
  entry('yy9_rogue_fan_of_knives', 'rogue', 'fan_of_knives', '칼날 부채 궤적', 'physical',
    tr('#e8e8f2', 3.0, 0.3, 0.38, 'linear', 48, 24, 4), sp('#ffffff', 66, 33, 9, 9.8, 0.45, 0.028, 180), 'slash_mark', 'medium'),
  entry('yy9_rogue_shadow_dance', 'rogue', 'shadow_dance', '그림자 춤 궤적', 'shadow',
    tr('#5c3dff', 3.8, 0.42, 0.65, 'easeInOut', 56, 28, 3), sp('#9d85ff', 95, 48, 10, 5, 0.8, 0.045, 160), 'shadow_stain', 'heavy'),
]);

export function validateEntry(raw) {
  const e = snapshot(raw);
  const errors = [];
  if (containsInvalid(e) || e === null || typeof e !== 'object' || Array.isArray(e)) {
    return { ok: false, errors: ['entry:invalid'] };
  }
  if (typeof e.id !== 'string' || !/^yy9_[a-z_]+$/.test(e.id)) errors.push('id:format');
  if (!CLASS_IDS.includes(e.classId)) errors.push('classId:unregistered');
  if (typeof e.skillId !== 'string' || !/^[a-z_]+$/.test(e.skillId)) errors.push('skillId:format');
  if (typeof e.labelKo !== 'string' || !HANGUL.test(e.labelKo)) errors.push('labelKo:hangul-required');
  if (!ELEMENT_IDS.includes(e.element)) errors.push('element:unregistered');
  if (!SHAKE_TIERS.includes(e.shakeTier)) errors.push('shakeTier:unregistered');

  const t = e.trail;
  if (t === null || typeof t !== 'object' || Array.isArray(t)) errors.push('trail:invalid');
  else {
    if (typeof t.color !== 'string' || !HEX.test(t.color)) errors.push('trail.color:hex');
    if (!isNum(t.lengthM, 0.1, LIMITS.trailLengthM)) errors.push('trail.lengthM:range');
    if (!isNum(t.widthM, 0.02, LIMITS.trailWidthM)) errors.push('trail.widthM:range');
    if (!isNum(t.lifeSec, 0.05, LIMITS.trailLifeSec)) errors.push('trail.lifeSec:range');
    if (!FADE_CURVES.includes(t.fadeCurve)) errors.push('trail.fadeCurve:unregistered');
    if (!isInt(t.segmentsDesktop, 4, LIMITS.segmentsDesktop)) errors.push('trail.segmentsDesktop:range');
    if (!isInt(t.segmentsMobile, 4, LIMITS.segmentsMobile)) errors.push('trail.segmentsMobile:range');
    if (Number.isInteger(t.segmentsDesktop) && Number.isInteger(t.segmentsMobile)
      && t.segmentsMobile > t.segmentsDesktop) errors.push('trail.segments:mobile>desktop');
    if (!isInt(t.ribbonCount, 1, LIMITS.ribbonCount)) errors.push('trail.ribbonCount:range');
  }

  const s = e.sparks;
  if (s === null || typeof s !== 'object' || Array.isArray(s)) errors.push('sparks:invalid');
  else {
    if (typeof s.color !== 'string' || !HEX.test(s.color)) errors.push('sparks.color:hex');
    if (!isInt(s.countDesktop, 1, LIMITS.sparkCountDesktop)) errors.push('sparks.countDesktop:range');
    if (!isInt(s.countMobile, 1, LIMITS.sparkCountMobile)) errors.push('sparks.countMobile:range');
    if (Number.isInteger(s.countDesktop) && Number.isInteger(s.countMobile)
      && s.countMobile > s.countDesktop) errors.push('sparks.count:mobile>desktop');
    if (!isNum(s.speedMps, 0.5, LIMITS.sparkSpeedMps)) errors.push('sparks.speedMps:range');
    if (!isNum(s.gravity, 0, 20)) errors.push('sparks.gravity:range');
    if (!isNum(s.lifeSec, 0.05, LIMITS.sparkLifeSec)) errors.push('sparks.lifeSec:range');
    if (!isNum(s.sizeM, 0.005, LIMITS.sparkSizeM)) errors.push('sparks.sizeM:range');
    if (!isNum(s.spreadDeg, 5, LIMITS.sparkSpreadDeg)) errors.push('sparks.spreadDeg:range');
  }

  if (typeof e.decalId !== 'string' || !has(DECAL_REGISTRY, e.decalId)) {
    errors.push('decalId:unregistered');
  } else if (ELEMENT_IDS.includes(e.element) && DECAL_REGISTRY[e.decalId].element !== e.element) {
    errors.push('decalId:element-mismatch');
  }
  // 궁극기 티어는 스파크·궤적 규모가 그에 걸맞아야 한다(표기만 궁극기인 경우 거부).
  if (e.shakeTier === 'ultimate' && s && Number.isInteger(s.countDesktop) && s.countDesktop < 80) {
    errors.push('shakeTier:ultimate-scale');
  }
  return { ok: errors.length === 0, errors };
}

export function validateCatalog(raw = TRAIL_SPARK_CATALOG) {
  const list = snapshot(raw);
  const errors = [];
  if (containsInvalid(list) || !Array.isArray(list)) return { ok: false, errors: ['catalog:invalid'] };
  if (list.length === 0) errors.push('catalog:empty');
  const ids = new Set();
  const perClass = new Map(CLASS_IDS.map((c) => [c, 0]));
  const classSkill = new Set();
  for (const e of list) {
    const r = validateEntry(e);
    if (!r.ok) errors.push(...r.errors.map((x) => `${e && e.id ? e.id : '?'}:${x}`));
    if (e && typeof e.id === 'string') {
      if (ids.has(e.id)) errors.push(`id:duplicate:${e.id}`);
      ids.add(e.id);
    }
    if (e && perClass.has(e.classId)) {
      perClass.set(e.classId, perClass.get(e.classId) + 1);
      const key = `${e.classId}:${e.skillId}`;
      if (classSkill.has(key)) errors.push(`classSkill:duplicate:${key}`);
      classSkill.add(key);
    }
  }
  for (const [c, n] of perClass) {
    if (n !== LIMITS.skillsPerClass) errors.push(`class:${c}:count-${n}`);
  }
  return { ok: errors.length === 0, errors, count: list.length };
}

export function getEntry(classId, skillId) {
  if (!CLASS_IDS.includes(classId) || typeof skillId !== 'string') return null;
  return TRAIL_SPARK_CATALOG.find((e) => e.classId === classId && e.skillId === skillId) ?? null;
}

export function listEntries(classId) {
  if (classId === undefined) return [...TRAIL_SPARK_CATALOG];
  if (!CLASS_IDS.includes(classId)) return null;
  return TRAIL_SPARK_CATALOG.filter((e) => e.classId === classId);
}

// 페이드 곡선 샘플: t∈[0,1] 진행률 → 불투명도 배율 [0,1]. 범위 밖은 거부(null).
export function sampleFadeOpacity(fadeCurve, t) {
  if (!FADE_CURVES.includes(fadeCurve) || !isNum(t, 0, 1)) return null;
  if (fadeCurve === 'linear') return 1 - t;
  if (fadeCurve === 'easeOut') return (1 - t) * (1 - t);
  return 0.5 * (1 + Math.cos(Math.PI * t)); // easeInOut
}

// 스킬 FX 계획: 강도 배율 클램프, 모바일 개수 적용, 표면별 데칼 배율, reducedMotion 시 흔들림 제거.
export function planSkillFx(classId, skillId, rawOptions = {}) {
  const options = snapshot(rawOptions);
  if (containsInvalid(options) || options === null || typeof options !== 'object' || Array.isArray(options)) {
    return { ok: false, errors: ['options:invalid'] };
  }
  const e = getEntry(classId, skillId);
  if (!e) return { ok: false, errors: ['entry:not-found'] };
  const errors = [];
  const intensity = options.intensity === undefined ? 1 : options.intensity;
  if (!isNum(intensity, 0.1, LIMITS.intensity)) errors.push('intensity:range');
  const surface = options.surface === undefined ? 'stone' : options.surface;
  if (!SURFACE_IDS.includes(surface)) errors.push('surface:unregistered');
  const mobile = options.mobile === undefined ? false : options.mobile;
  if (typeof mobile !== 'boolean') errors.push('mobile:boolean');
  const reducedMotion = options.reducedMotion === undefined ? false : options.reducedMotion;
  if (typeof reducedMotion !== 'boolean') errors.push('reducedMotion:boolean');
  if (errors.length) return { ok: false, errors };

  const decal = DECAL_REGISTRY[e.decalId];
  const scale = SURFACE_DECAL_SCALE[surface];
  const sparkCount = Math.min(
    mobile ? LIMITS.sparkCountMobile : LIMITS.sparkCountDesktop,
    Math.round((mobile ? e.sparks.countMobile : e.sparks.countDesktop) * intensity),
  );
  return {
    ok: true,
    id: e.id, classId: e.classId, skillId: e.skillId, labelKo: e.labelKo, element: e.element,
    trail: {
      color: e.trail.color,
      lengthM: e.trail.lengthM * intensity,
      widthM: Math.min(LIMITS.trailWidthM, e.trail.widthM * intensity),
      lifeSec: e.trail.lifeSec,
      fadeCurve: e.trail.fadeCurve,
      segments: mobile ? e.trail.segmentsMobile : e.trail.segmentsDesktop,
      ribbonCount: e.trail.ribbonCount,
    },
    sparks: {
      color: e.sparks.color, count: sparkCount,
      speedMps: e.sparks.speedMps, gravity: e.sparks.gravity,
      lifeSec: e.sparks.lifeSec, sizeM: e.sparks.sizeM, spreadDeg: e.sparks.spreadDeg,
    },
    decal: {
      id: e.decalId, labelKo: decal.labelKo, surface,
      radiusM: Math.min(LIMITS.decalRadiusM, decal.radiusM * intensity),
      lifeSec: decal.lifeSec * scale.life,
      opacity: decal.opacity * scale.opacity,
      maxConcurrent: decal.maxConcurrent,
    },
    shakeTier: reducedMotion ? 'none' : e.shakeTier,
    verification: VERIFICATION_LEVELS,
  };
}
