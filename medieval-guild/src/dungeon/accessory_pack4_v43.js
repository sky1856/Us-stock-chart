// accessory_pack4_v43.js — NN1 희귀·전설 장신구(반지·목걸이·아티팩트) 팩4 8종 (MUSE).
//
// 다크초코 3D 엔진 v4.3 규격(STD 재질 코드, 소켓 오라/보석 발광)에 맞춰
// 장착칸 확장용 장신구 8종을 결정론적 순수 데이터로 정의한다.
//
// - 순수 ES module: DOM 없음, Math.random 없음, 입력 -> 반환만 한다.
// - 기준 소스 medieval-guild/tools/darkchoco-v4/ 는 대조만 했고 수정하지 않았다.
//   재질 코드·소켓·스무딩 태그는 이름 문자열 참조이며 파일 간 import 의존이 없다.
// - 알 수 없는 id/오염 입력은 fail-closed(null 또는 ok:false + 오류 목록).
//   sparse 배열(빈 슬롯), null 파츠, 비배열 태그, 비유한 수치, 오염 키
//   (__proto__ 등), 허용 외 키를 모두 거부한다.
// - 오라 중복 가산 차단: 같은 아이템 중복 장착, 같은 aura.source 중복,
//   같은 장착칸 초과(반지 2/목걸이 1/아티팩트 1)는 합산하지 않고 거부한다.
// - 반환 객체는 깊은 복사 + 동결(freeze)되어 레지스트리를 오염시킬 수 없다.
// - 모든 숫자는 테스트 가설이다. 검증 범위는 데이터 정의뿐이며 로드/렌더/
//   장착 판정은 미검증이다(VERIFICATION_LEVELS 참조).
// - 발광은 아이템 자체 emissive 파라미터만 정의한다. 블룸은 엔진 VFX.Bloom 담당.

export const VERIFICATION_LEVELS = Object.freeze([
  Object.freeze({
    id: 'data-definition', nameKo: '데이터 정의', verifiedByThisModule: true,
    note: '이 모듈 QA 범위: 재질 코드/소켓 참조, 오라 중복 차단, LOD 예산, 정합성.',
  }),
  Object.freeze({
    id: 'load', nameKo: '로드', verifiedByThisModule: false,
    note: '엔진이 이 데이터를 실제로 읽어 지오메트리를 만드는지는 미검증.',
  }),
  Object.freeze({
    id: 'render', nameKo: '렌더', verifiedByThisModule: false,
    note: '실제 3D 렌더, 보석 발광/오라의 화면 결과는 미검증.',
  }),
  Object.freeze({
    id: 'equip-judgment', nameKo: '장착 판정', verifiedByThisModule: false,
    note: '본편 장착칸 확장·교체·재접속 화면과의 일치는 미검증.',
  }),
]);

export const ACCESSORY_CATEGORIES = Object.freeze(['ring', 'necklace', 'artifact']);
export const ACCESSORY_RARITIES = Object.freeze(['rare', 'legendary']);

// 장착칸 확장 가설: 반지 2칸, 목걸이 1칸, 아티팩트(부적) 1칸.
export const EQUIP_SLOTS = Object.freeze({
  ring: Object.freeze(['ring_left', 'ring_right']),
  necklace: Object.freeze(['necklace']),
  artifact: Object.freeze(['artifact']),
});
export const MAX_EQUIPPED = 4;

// 오라가 붙는 캐릭터 소켓 참조(v4.3 공용 소켓 이름 대조, 문자열 참조만).
export const AURA_SOCKETS = Object.freeze({
  ring: 'R_SwordSocket',
  necklace: 'HelmetSocket',
  artifact: 'L_ShieldSocket',
});

// v4.3 STD 재질 코드 8종 중 이 팩이 쓰는 코드: 금속 이방성 3종 + 발광 1종.
export const STD_MATERIAL_CODES = Object.freeze([
  'STEEL_BLADE', 'DARK_IRON', 'GOLD_TRIM', 'RUNE_GLOW',
]);
export const ANISOTROPIC_PROFILES = Object.freeze({
  STEEL_BLADE: Object.freeze({ aniso: 1.25, pow: 46, rim: 0.75 }),
  DARK_IRON: Object.freeze({ aniso: 0.78, pow: 36, rim: 0.50 }),
  GOLD_TRIM: Object.freeze({ aniso: 1.00, pow: 42, rim: 0.60 }),
});
export const ANISOTROPIC_METAL_CODES = Object.freeze(Object.keys(ANISOTROPIC_PROFILES));

// v4.3 스무딩 태그(20_geom.js SMOOTH 대조). 신규 태그는 만들지 않는다.
export const SMOOTHING_TAGS = Object.freeze([
  'face', 'faceF', 'helmetDome', 'hood', 'pauldron',
  'robe', 'kitRock', 'kitMoss', 'kitPine',
]);

export const ACCESSORY_LIMITS = Object.freeze({
  catalogSize: 8,
  minParts: 2,
  maxParts: 6,
  dimensionM: Object.freeze([0.01, 0.6]),
  tris: Object.freeze([30, 4000]),
  mobileRatioMax: 0.65,
  glowIntensity: Object.freeze([0, 3]),
  glowPulseHz: Object.freeze([0, 4]),
  auraRadiusM: Object.freeze([0.05, 1.2]),
  auraIntensity: Object.freeze([0, 2]),
  totalAuraIntensityMax: 3.0,
});

const ID_RE = /^[a-z][a-z0-9_]*$/;
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const POLLUTED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ENTRY_KEYS = new Set([
  'id', 'nameKo', 'nameEn', 'category', 'rarity', 'equipSlots', 'auraSocket',
  'parts', 'gemGlow', 'aura', 'dimensionsM', 'lod', 'dispose',
]);
const PART_KEYS = new Set(['slot', 'stdCode', 'smoothingTag', 'anisotropic']);
const GLOW_KEYS = new Set(['color', 'intensity', 'pulseHz', 'bloomOwner']);
const AURA_KEYS = new Set(['source', 'radiusM', 'intensity', 'stacking']);
const DIM_KEYS = new Set(['w', 'h', 'd']);
const LOD_KEYS = new Set(['lod0', 'lod1', 'mobile']);
const BUDGET_KEYS = new Set(['tris', 'verts', 'meshes']);
const DISPOSE_KEYS = new Set([
  'ownership', 'releaseInstanceOwnedOnce', 'preserveSharedPbrCache',
  'releaseGeometry', 'releaseMaterial', 'releaseTextures',
]);

const DISPOSE = Object.freeze({
  ownership: 'instance',
  releaseInstanceOwnedOnce: true,
  preserveSharedPbrCache: true,
  releaseGeometry: true,
  releaseMaterial: true,
  releaseTextures: true,
});

function part(slot, stdCode, smoothingTag) {
  return Object.freeze({
    slot, stdCode, smoothingTag,
    anisotropic: ANISOTROPIC_METAL_CODES.includes(stdCode),
  });
}
function lod(l0, l1, mob) {
  const b = (a) => Object.freeze({ tris: a[0], verts: a[1], meshes: a[2] });
  return Object.freeze({ lod0: b(l0), lod1: b(l1), mobile: b(mob) });
}
function entry(e) {
  return Object.freeze({
    ...e,
    equipSlots: Object.freeze([...e.equipSlots]),
    parts: Object.freeze([...e.parts]),
    gemGlow: Object.freeze({ ...e.gemGlow, bloomOwner: 'engine-vfx-bloom' }),
    aura: Object.freeze({ ...e.aura, stacking: 'unique-source' }),
    dimensionsM: Object.freeze({ ...e.dimensionsM }),
    dispose: DISPOSE,
  });
}

export const ACCESSORIES = Object.freeze([
  entry({
    id: 'ring_ember_signet', nameKo: '잿불 인장 반지', nameEn: 'Ember Signet Ring',
    category: 'ring', rarity: 'rare', equipSlots: EQUIP_SLOTS.ring,
    auraSocket: AURA_SOCKETS.ring,
    parts: [part('band', 'DARK_IRON', null), part('gem', 'RUNE_GLOW', 'faceF'),
      part('bezel', 'GOLD_TRIM', null)],
    gemGlow: { color: '#ff7a2a', intensity: 1.2, pulseHz: 0.8 },
    aura: { source: 'ember', radiusM: 0.22, intensity: 0.5 },
    dimensionsM: { w: 0.03, h: 0.035, d: 0.03 },
    lod: lod([900, 620, 3], [520, 380, 3], [380, 280, 2]),
  }),
  entry({
    id: 'ring_frostbite_band', nameKo: '서리물림 밴드', nameEn: 'Frostbite Band',
    category: 'ring', rarity: 'rare', equipSlots: EQUIP_SLOTS.ring,
    auraSocket: AURA_SOCKETS.ring,
    parts: [part('band', 'STEEL_BLADE', null), part('gem', 'RUNE_GLOW', 'faceF')],
    gemGlow: { color: '#7fd4ff', intensity: 1.0, pulseHz: 0.5 },
    aura: { source: 'frost', radiusM: 0.2, intensity: 0.45 },
    dimensionsM: { w: 0.028, h: 0.03, d: 0.028 },
    lod: lod([760, 520, 2], [440, 320, 2], [320, 240, 2]),
  }),
  entry({
    id: 'ring_void_crown', nameKo: '공허의 왕관 반지', nameEn: 'Void Crown Ring',
    category: 'ring', rarity: 'legendary', equipSlots: EQUIP_SLOTS.ring,
    auraSocket: AURA_SOCKETS.ring,
    parts: [part('band', 'DARK_IRON', null), part('crown', 'GOLD_TRIM', 'pauldron'),
      part('gem', 'RUNE_GLOW', 'faceF'), part('prongs', 'STEEL_BLADE', null)],
    gemGlow: { color: '#9a5cff', intensity: 1.8, pulseHz: 1.1 },
    aura: { source: 'void', radiusM: 0.3, intensity: 0.8 },
    dimensionsM: { w: 0.034, h: 0.045, d: 0.034 },
    lod: lod([1500, 980, 4], [860, 600, 4], [620, 440, 3]),
  }),
  entry({
    id: 'necklace_salt_pendant', nameKo: '소금 결정 목걸이', nameEn: 'Salt Crystal Pendant',
    category: 'necklace', rarity: 'rare', equipSlots: EQUIP_SLOTS.necklace,
    auraSocket: AURA_SOCKETS.necklace,
    parts: [part('chain', 'STEEL_BLADE', null), part('pendant', 'RUNE_GLOW', 'faceF'),
      part('clasp', 'GOLD_TRIM', null)],
    gemGlow: { color: '#f2ead8', intensity: 0.7, pulseHz: 0.4 },
    aura: { source: 'salt-ward', radiusM: 0.35, intensity: 0.4 },
    dimensionsM: { w: 0.12, h: 0.2, d: 0.03 },
    lod: lod([1100, 740, 3], [640, 450, 3], [460, 330, 2]),
  }),
  entry({
    id: 'necklace_abyss_pearl', nameKo: '심연 진주 목걸이', nameEn: 'Abyss Pearl Necklace',
    category: 'necklace', rarity: 'legendary', equipSlots: EQUIP_SLOTS.necklace,
    auraSocket: AURA_SOCKETS.necklace,
    parts: [part('chain', 'DARK_IRON', null), part('pearl', 'RUNE_GLOW', 'faceF'),
      part('setting', 'GOLD_TRIM', 'helmetDome'), part('tassels', 'STEEL_BLADE', null)],
    gemGlow: { color: '#3ae0c8', intensity: 1.6, pulseHz: 0.9 },
    aura: { source: 'abyss', radiusM: 0.42, intensity: 0.75 },
    dimensionsM: { w: 0.14, h: 0.24, d: 0.04 },
    lod: lod([1700, 1120, 4], [980, 680, 4], [700, 500, 3]),
  }),
  entry({
    id: 'necklace_thorn_rosary', nameKo: '가시 묵주', nameEn: 'Thorn Rosary',
    category: 'necklace', rarity: 'rare', equipSlots: EQUIP_SLOTS.necklace,
    auraSocket: AURA_SOCKETS.necklace,
    parts: [part('beads', 'DARK_IRON', 'kitRock'), part('cross', 'GOLD_TRIM', null),
      part('gem', 'RUNE_GLOW', 'faceF')],
    gemGlow: { color: '#ff4a5e', intensity: 0.9, pulseHz: 0.6 },
    aura: { source: 'thorn', radiusM: 0.32, intensity: 0.42 },
    dimensionsM: { w: 0.13, h: 0.26, d: 0.03 },
    lod: lod([1250, 830, 3], [720, 500, 3], [520, 370, 2]),
  }),
  entry({
    id: 'artifact_salt_heart', nameKo: '소금 심장 아티팩트', nameEn: 'Salt Heart Artifact',
    category: 'artifact', rarity: 'legendary', equipSlots: EQUIP_SLOTS.artifact,
    auraSocket: AURA_SOCKETS.artifact,
    parts: [part('core', 'RUNE_GLOW', 'faceF'), part('cage', 'GOLD_TRIM', 'pauldron'),
      part('base', 'DARK_IRON', null), part('runes', 'RUNE_GLOW', null)],
    gemGlow: { color: '#ffd76a', intensity: 2.0, pulseHz: 1.3 },
    aura: { source: 'salt-heart', radiusM: 0.5, intensity: 0.9 },
    dimensionsM: { w: 0.09, h: 0.13, d: 0.09 },
    lod: lod([1900, 1240, 4], [1080, 740, 4], [780, 540, 3]),
  }),
  entry({
    id: 'artifact_grave_lantern_charm', nameKo: '묘지 등불 부적', nameEn: 'Grave Lantern Charm',
    category: 'artifact', rarity: 'rare', equipSlots: EQUIP_SLOTS.artifact,
    auraSocket: AURA_SOCKETS.artifact,
    parts: [part('frame', 'DARK_IRON', null), part('flame', 'RUNE_GLOW', 'faceF'),
      part('handle', 'STEEL_BLADE', null)],
    gemGlow: { color: '#8affc1', intensity: 1.1, pulseHz: 1.6 },
    aura: { source: 'grave-light', radiusM: 0.45, intensity: 0.55 },
    dimensionsM: { w: 0.07, h: 0.12, d: 0.07 },
    lod: lod([1050, 700, 3], [600, 420, 3], [430, 310, 2]),
  }),
]);

const BY_ID = new Map(ACCESSORIES.map((a) => [a.id, a]));

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
function isFiniteNumber(v) { return typeof v === 'number' && Number.isFinite(v); }
function inRange(v, [lo, hi]) { return isFiniteNumber(v) && v >= lo && v <= hi; }
function deepFreezeCopy(v) {
  if (Array.isArray(v)) return Object.freeze(v.map(deepFreezeCopy));
  if (isPlainObject(v)) {
    const out = {};
    for (const k of Object.keys(v)) out[k] = deepFreezeCopy(v[k]);
    return Object.freeze(out);
  }
  return v;
}
// sparse 배열 거부: 인덱스 루프로 빈 슬롯을 잡는다(forEach는 건너뜀).
function denseArrayErrors(v, label) {
  if (!Array.isArray(v)) return [`${label}:not-array`];
  const errors = [];
  for (let i = 0; i < v.length; i++) {
    if (!(i in v)) errors.push(`${label}:sparse-slot-${i}`);
  }
  return errors;
}
function keyErrors(obj, allowed, label) {
  const errors = [];
  for (const k of Object.keys(obj)) {
    if (POLLUTED_KEYS.has(k)) errors.push(`${label}:polluted-key-${k}`);
    else if (!allowed.has(k)) errors.push(`${label}:unknown-key-${k}`);
  }
  for (const k of allowed) {
    if (!(k in obj)) errors.push(`${label}:missing-key-${k}`);
  }
  return errors;
}

export function validateAccessory(candidate) {
  const errors = [];
  if (!isPlainObject(candidate)) return { ok: false, errors: ['entry:not-plain-object'] };
  errors.push(...keyErrors(candidate, ENTRY_KEYS, 'entry'));
  const c = candidate;
  if (typeof c.id !== 'string' || !ID_RE.test(c.id)) errors.push('id:invalid');
  if (typeof c.nameKo !== 'string' || c.nameKo.length === 0) errors.push('nameKo:invalid');
  if (typeof c.nameEn !== 'string' || c.nameEn.length === 0) errors.push('nameEn:invalid');
  if (!ACCESSORY_CATEGORIES.includes(c.category)) errors.push('category:invalid');
  if (!ACCESSORY_RARITIES.includes(c.rarity)) errors.push('rarity:invalid');

  if (ACCESSORY_CATEGORIES.includes(c.category)) {
    errors.push(...denseArrayErrors(c.equipSlots, 'equipSlots'));
    if (Array.isArray(c.equipSlots)) {
      const want = EQUIP_SLOTS[c.category];
      const same = c.equipSlots.length === want.length
        && c.equipSlots.every((s, i) => s === want[i]);
      if (!same) errors.push('equipSlots:mismatch-category');
    }
    if (c.auraSocket !== AURA_SOCKETS[c.category]) errors.push('auraSocket:mismatch-category');
  }

  errors.push(...denseArrayErrors(c.parts, 'parts'));
  if (Array.isArray(c.parts)) {
    if (c.parts.length < ACCESSORY_LIMITS.minParts
      || c.parts.length > ACCESSORY_LIMITS.maxParts) errors.push('parts:count-out-of-range');
    const slots = new Set();
    let hasGlowPart = false;
    for (let i = 0; i < c.parts.length; i++) {
      const p = c.parts[i];
      if (!isPlainObject(p)) { errors.push(`part-${i}:not-plain-object`); continue; }
      errors.push(...keyErrors(p, PART_KEYS, `part-${i}`));
      if (typeof p.slot !== 'string' || !ID_RE.test(p.slot)) errors.push(`part-${i}:slot-invalid`);
      else if (slots.has(p.slot)) errors.push(`part-${i}:duplicate-slot`);
      else slots.add(p.slot);
      if (!STD_MATERIAL_CODES.includes(p.stdCode)) errors.push(`part-${i}:stdCode-invalid`);
      if (p.smoothingTag !== null && !SMOOTHING_TAGS.includes(p.smoothingTag)) {
        errors.push(`part-${i}:smoothingTag-invalid`);
      }
      const wantAniso = ANISOTROPIC_METAL_CODES.includes(p.stdCode);
      if (p.anisotropic !== wantAniso) errors.push(`part-${i}:anisotropic-mismatch`);
      if (p.stdCode === 'RUNE_GLOW') hasGlowPart = true;
    }
    if (!hasGlowPart) errors.push('parts:no-rune-glow-gem');
  }

  if (!isPlainObject(c.gemGlow)) errors.push('gemGlow:not-plain-object');
  else {
    errors.push(...keyErrors(c.gemGlow, GLOW_KEYS, 'gemGlow'));
    if (typeof c.gemGlow.color !== 'string' || !HEX_RE.test(c.gemGlow.color)) {
      errors.push('gemGlow:color-invalid');
    }
    if (!inRange(c.gemGlow.intensity, ACCESSORY_LIMITS.glowIntensity)) {
      errors.push('gemGlow:intensity-out-of-range');
    }
    if (!inRange(c.gemGlow.pulseHz, ACCESSORY_LIMITS.glowPulseHz)) {
      errors.push('gemGlow:pulseHz-out-of-range');
    }
    if (c.gemGlow.bloomOwner !== 'engine-vfx-bloom') errors.push('gemGlow:bloomOwner-invalid');
  }

  if (!isPlainObject(c.aura)) errors.push('aura:not-plain-object');
  else {
    errors.push(...keyErrors(c.aura, AURA_KEYS, 'aura'));
    if (typeof c.aura.source !== 'string' || !/^[a-z][a-z0-9-]*$/.test(c.aura.source)) {
      errors.push('aura:source-invalid');
    }
    if (!inRange(c.aura.radiusM, ACCESSORY_LIMITS.auraRadiusM)) {
      errors.push('aura:radiusM-out-of-range');
    }
    if (!inRange(c.aura.intensity, ACCESSORY_LIMITS.auraIntensity)) {
      errors.push('aura:intensity-out-of-range');
    }
    if (c.aura.stacking !== 'unique-source') errors.push('aura:stacking-invalid');
  }

  if (!isPlainObject(c.dimensionsM)) errors.push('dimensionsM:not-plain-object');
  else {
    errors.push(...keyErrors(c.dimensionsM, DIM_KEYS, 'dimensionsM'));
    for (const k of DIM_KEYS) {
      if (!inRange(c.dimensionsM[k], ACCESSORY_LIMITS.dimensionM)) {
        errors.push(`dimensionsM:${k}-out-of-range`);
      }
    }
  }

  if (!isPlainObject(c.lod)) errors.push('lod:not-plain-object');
  else {
    errors.push(...keyErrors(c.lod, LOD_KEYS, 'lod'));
    const budgets = {};
    for (const level of LOD_KEYS) {
      const b = c.lod[level];
      if (!isPlainObject(b)) { errors.push(`lod.${level}:not-plain-object`); continue; }
      errors.push(...keyErrors(b, BUDGET_KEYS, `lod.${level}`));
      for (const k of BUDGET_KEYS) {
        if (!Number.isInteger(b[k]) || b[k] <= 0) errors.push(`lod.${level}:${k}-invalid`);
      }
      if (Number.isInteger(b.tris) && !inRange(b.tris, ACCESSORY_LIMITS.tris)) {
        errors.push(`lod.${level}:tris-out-of-range`);
      }
      budgets[level] = b;
    }
    if (budgets.lod0 && budgets.lod1 && budgets.mobile) {
      for (const k of BUDGET_KEYS) {
        if (!(budgets.mobile[k] <= budgets.lod1[k] && budgets.lod1[k] <= budgets.lod0[k])) {
          errors.push(`lod:${k}-not-monotonic`);
        }
        // meshes는 소수 카운트라 비율 대신 단조성만 검사한다.
        if (k !== 'meshes' && isFiniteNumber(budgets.mobile[k]) && isFiniteNumber(budgets.lod0[k])
          && budgets.lod0[k] > 0
          && budgets.mobile[k] / budgets.lod0[k] > ACCESSORY_LIMITS.mobileRatioMax) {
          errors.push(`lod:mobile-${k}-ratio-too-high`);
        }
      }
    }
  }

  if (!isPlainObject(c.dispose)) errors.push('dispose:not-plain-object');
  else {
    errors.push(...keyErrors(c.dispose, DISPOSE_KEYS, 'dispose'));
    for (const k of DISPOSE_KEYS) {
      if (c.dispose[k] !== DISPOSE[k]) errors.push(`dispose:${k}-mismatch`);
    }
  }

  return { ok: errors.length === 0, errors };
}

// 접근자(getter) 속성은 읽지 않는다: 정상 데이터 속성만 복사한 스냅샷으로
// 검증·집계해, 던지는 getter가 예외로 전파되지 않고 값 없음(invalid)으로
// fail-closed 처리되게 한다. 집계도 원본을 다시 읽지 않고 스냅샷만 본다.
function dataSnapshot(v, seen = new WeakMap()) {
  if (Array.isArray(v)) {
    if (seen.has(v)) return seen.get(v);
    const out = new Array(v.length);
    seen.set(v, out);
    for (let i = 0; i < v.length; i++) {
      const d = Object.getOwnPropertyDescriptor(v, i);
      if (d && 'value' in d) out[i] = dataSnapshot(d.value, seen);
      else if (d) out[i] = undefined; // 접근자 슬롯: 읽지 않고 무효 값으로
    }
    return out;
  }
  if (!isPlainObject(v)) return v;
  if (seen.has(v)) return seen.get(v);
  const out = {};
  seen.set(v, out);
  for (const k of Object.keys(v)) {
    const d = Object.getOwnPropertyDescriptor(v, k);
    out[k] = d && 'value' in d ? dataSnapshot(d.value, seen) : undefined;
  }
  return out;
}

export function validateCatalog(entries) {
  const errors = [...denseArrayErrors(entries, 'catalog')];
  if (!Array.isArray(entries)) return { ok: false, errors };
  if (entries.length !== ACCESSORY_LIMITS.catalogSize) errors.push('catalog:size-mismatch');
  const ids = new Set(); const sources = new Set();
  const counts = { ring: 0, necklace: 0, artifact: 0 };
  for (let i = 0; i < entries.length; i++) {
    const d = Object.getOwnPropertyDescriptor(entries, i);
    if (d && !('value' in d)) errors.push(`catalog:accessor-entry-${i}`);
    const e = dataSnapshot(d && 'value' in d ? d.value : undefined);
    const v = validateAccessory(e);
    for (const err of v.errors) errors.push(`entry-${i}:${err}`);
    if (!isPlainObject(e)) continue;
    if (typeof e.id === 'string') {
      if (ids.has(e.id)) errors.push(`catalog:duplicate-id-${e.id}`);
      ids.add(e.id);
    }
    if (isPlainObject(e.aura) && typeof e.aura.source === 'string') {
      if (sources.has(e.aura.source)) errors.push(`catalog:duplicate-aura-source-${e.aura.source}`);
      sources.add(e.aura.source);
    }
    if (e.category in counts) counts[e.category]++;
  }
  if (counts.ring < 2 || counts.necklace < 2 || counts.artifact < 1) {
    errors.push('catalog:category-coverage');
  }
  return { ok: errors.length === 0, errors };
}

export function getAccessory(id) {
  if (typeof id !== 'string' || !BY_ID.has(id)) return null;
  return deepFreezeCopy(BY_ID.get(id));
}

export function listAccessories(filter) {
  if (filter === undefined) return deepFreezeCopy(ACCESSORIES);
  if (!isPlainObject(filter)) return null;
  const allowed = new Set(['category', 'rarity']);
  for (const k of Object.keys(filter)) {
    if (!allowed.has(k) || POLLUTED_KEYS.has(k)) return null;
  }
  if ('category' in filter && !ACCESSORY_CATEGORIES.includes(filter.category)) return null;
  if ('rarity' in filter && !ACCESSORY_RARITIES.includes(filter.rarity)) return null;
  return deepFreezeCopy(ACCESSORIES.filter((a) =>
    (!('category' in filter) || a.category === filter.category)
    && (!('rarity' in filter) || a.rarity === filter.rarity)));
}

// 장착 조합 오라 합산. 중복 가산은 차단(fail-closed)하고 합산하지 않는다.
export function composeAura(equippedIds) {
  const errors = [...denseArrayErrors(equippedIds, 'equipped')];
  if (!Array.isArray(equippedIds)) return { ok: false, errors, totalIntensity: 0, sources: [] };
  if (equippedIds.length > MAX_EQUIPPED) errors.push('equipped:too-many');
  const seenIds = new Set(); const seenSources = new Set();
  const perCategory = { ring: 0, necklace: 0, artifact: 0 };
  let total = 0;
  const sources = [];
  for (let i = 0; i < equippedIds.length; i++) {
    const id = equippedIds[i];
    if (typeof id !== 'string' || !BY_ID.has(id)) { errors.push(`equipped-${i}:unknown-id`); continue; }
    if (seenIds.has(id)) { errors.push(`equipped-${i}:duplicate-id`); continue; }
    seenIds.add(id);
    const item = BY_ID.get(id);
    if (seenSources.has(item.aura.source)) {
      errors.push(`equipped-${i}:duplicate-aura-source`); continue;
    }
    seenSources.add(item.aura.source);
    perCategory[item.category]++;
    if (perCategory[item.category] > EQUIP_SLOTS[item.category].length) {
      errors.push(`equipped-${i}:slot-overflow-${item.category}`); continue;
    }
    total += item.aura.intensity;
    sources.push(item.aura.source);
  }
  if (!Number.isFinite(total) || total > ACCESSORY_LIMITS.totalAuraIntensityMax) {
    errors.push('equipped:total-intensity-over-cap');
  }
  if (errors.length > 0) return { ok: false, errors, totalIntensity: 0, sources: [] };
  return {
    ok: true, errors: [],
    totalIntensity: Math.round(total * 1e6) / 1e6,
    sources: Object.freeze(sources),
  };
}

// 결정론 보석 발광 샘플. 비유한 입력/결과는 null(fail-closed).
export function sampleGemGlow(id, tSec) {
  if (typeof id !== 'string' || !BY_ID.has(id)) return null;
  if (!isFiniteNumber(tSec) || tSec < 0) return null;
  const g = BY_ID.get(id).gemGlow;
  const phase = 2 * Math.PI * g.pulseHz * tSec;
  if (!Number.isFinite(phase)) return null;
  const intensity = g.intensity * (0.85 + 0.15 * Math.sin(phase));
  if (!Number.isFinite(intensity)) return null;
  return Object.freeze({ color: g.color, intensity, bloomOwner: g.bloomOwner });
}

// dispose 계획: 인스턴스 소유분만 1회 해제, 공유 PBR 캐시 보존. 중복 id 거부.
export function disposePlan(ids) {
  const errors = [...denseArrayErrors(ids, 'dispose')];
  if (!Array.isArray(ids)) return { ok: false, errors, release: [], preserveSharedPbrCache: true };
  const seen = new Set(); const release = [];
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    if (typeof id !== 'string' || !BY_ID.has(id)) { errors.push(`dispose-${i}:unknown-id`); continue; }
    if (seen.has(id)) { errors.push(`dispose-${i}:duplicate-id`); continue; }
    seen.add(id); release.push(id);
  }
  if (errors.length > 0) {
    return { ok: false, errors, release: [], preserveSharedPbrCache: true };
  }
  return {
    ok: true, errors: [], release: Object.freeze(release),
    preserveSharedPbrCache: true, releaseInstanceOwnedOnce: true,
  };
}
