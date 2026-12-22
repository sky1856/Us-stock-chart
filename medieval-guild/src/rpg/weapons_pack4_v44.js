// QQ2 — 2막 항구·심해 테마 전설·신화 무기 팩4 8종 (데이터 + 3D 소켓 프리셋)
// MM1 소켓 규칙 준수 + 본편 4직업(warrior/mage/rogue/ranger) 매핑.
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며
// 실제 로드/렌더/판정/실기기 성능은 검증되지 않았다.

export const VERIFICATION_LEVELS = Object.freeze({
  dataDefinition: 'verified-by-unit-qa',
  load: 'unverified',
  render: 'unverified',
  judgement: 'unverified',
  realDevice: 'unverified',
});

export const JOB_IDS = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
// 본편 직업 id만 허용한다. archer/assassin/paladin 등 팩·엔진 별칭은 거부.
export const REJECTED_JOB_ALIASES = Object.freeze(['archer', 'assassin', 'paladin']);
export const GRADES = Object.freeze(['legendary', 'mythic']);
export const THEMES = Object.freeze(['harbor', 'deep_sea']);
export const STD_CODES = Object.freeze([
  'STEEL_BLADE', 'DARK_IRON', 'GOLD_TRIM', 'WET_COBBLE',
  'ANCIENT_STONE', 'PINE_WOOD', 'RUNE_GLOW', 'MOSS',
]);
export const SOCKETS = Object.freeze([
  'R_SwordSocket', 'L_ShieldSocket', 'HelmetSocket',
  'L_PauldronSocket', 'R_PauldronSocket',
]);
export const WEAPON_TYPES = Object.freeze([
  'saber', 'trident', 'staff', 'wand', 'twin_daggers', 'dagger', 'longbow', 'crossbow',
]);
export const SMOOTH_TAGS = Object.freeze([
  'bladeEdge', 'pauldron', 'helmetDome', 'kitPine', 'kitMoss', 'kitRock',
]);
export const AURA_ELEMENTS = Object.freeze(['storm', 'tide', 'abyss', 'coral', 'none']);

// MM1 방식 타입별 손/소켓 규칙. 한손은 보조 소켓 없음, 쌍단검만 양손 소켓 필수.
export const WEAPON_TYPE_RULES = Object.freeze({
  saber: Object.freeze({ hands: 1, socket: 'R_SwordSocket', secondarySocket: null, jobs: Object.freeze(['warrior']) }),
  trident: Object.freeze({ hands: 2, socket: 'R_SwordSocket', secondarySocket: null, jobs: Object.freeze(['warrior']) }),
  staff: Object.freeze({ hands: 2, socket: 'R_SwordSocket', secondarySocket: null, jobs: Object.freeze(['mage']) }),
  wand: Object.freeze({ hands: 1, socket: 'R_SwordSocket', secondarySocket: null, jobs: Object.freeze(['mage']) }),
  twin_daggers: Object.freeze({ hands: 2, socket: 'R_SwordSocket', secondarySocket: 'L_ShieldSocket', jobs: Object.freeze(['rogue']) }),
  dagger: Object.freeze({ hands: 1, socket: 'R_SwordSocket', secondarySocket: null, jobs: Object.freeze(['rogue']) }),
  longbow: Object.freeze({ hands: 2, socket: 'L_ShieldSocket', secondarySocket: null, jobs: Object.freeze(['ranger']) }),
  crossbow: Object.freeze({ hands: 2, socket: 'R_SwordSocket', secondarySocket: null, jobs: Object.freeze(['ranger']) }),
});

export const LIMITS = Object.freeze({
  desktopTris: 6000, mobileTris: 3000,
  desktopVerts: 4500, mobileVerts: 2250,
  desktopMeshes: 12, mobileMeshes: 12,
  dps: 300, atkSpeed: 3, rangeM: 30, critPct: 40,
  lengthM: 3, offsetM: 1, rotationDeg: 360, scaleMin: 0.1, scaleMax: 3,
});

const part = (id, stdCode, tris, smoothTag) => Object.freeze({ id, stdCode, tris, smoothTag });
const preset = (socket, x, y, z, rx, ry, rz, scale) => Object.freeze({
  socket,
  offset: Object.freeze({ x, y, z }),
  rotationDeg: Object.freeze({ x: rx, y: ry, z: rz }),
  scale,
});
const weapon = (w) => Object.freeze({
  ...w,
  jobs: Object.freeze(w.jobs),
  parts: Object.freeze(w.parts),
  lod: Object.freeze(w.lod),
  stats: Object.freeze(w.stats),
  aura: Object.freeze(w.aura),
  grip: Object.freeze(w.grip),
});

export const WEAPONS_PACK4 = Object.freeze([
  weapon({
    id: 'pirate_captain_saber', nameKo: '해적선장 사브르', nameEn: "Pirate Captain's Saber",
    type: 'saber', grade: 'legendary', theme: 'harbor', jobs: ['warrior'],
    hands: 1, socket: 'R_SwordSocket', secondarySocket: null,
    socketPreset: preset('R_SwordSocket', 0, 0.02, 0, 0, 0, -8, 1),
    secondarySocketPreset: null,
    parts: [part('curved_blade', 'STEEL_BLADE', 1500, 'bladeEdge'), part('basket_guard', 'GOLD_TRIM', 620, 'pauldron'),
      part('grip', 'PINE_WOOD', 260, 'kitPine'), part('pommel', 'GOLD_TRIM', 220, 'helmetDome'),
      part('salt_rune', 'RUNE_GLOW', 200, null)],
    lod: { desktopTris: 2800, mobileTris: 1400, desktopVerts: 2100, mobileVerts: 1050, desktopMeshes: 5, mobileMeshes: 5 },
    stats: { dps: 152, atkSpeed: 1.25, rangeM: 1.9, critPct: 18 },
    aura: { element: 'storm', color: '#ffd166' },
    grip: { originY: 0, lengthM: 1.05 },
  }),
  weapon({
    id: 'storm_trident', nameKo: '폭풍 삼지창', nameEn: 'Storm Trident',
    type: 'trident', grade: 'mythic', theme: 'deep_sea', jobs: ['warrior'],
    hands: 2, socket: 'R_SwordSocket', secondarySocket: null,
    socketPreset: preset('R_SwordSocket', 0, 0.05, 0, 0, 0, 4, 1),
    secondarySocketPreset: null,
    parts: [part('prongs', 'STEEL_BLADE', 1700, 'bladeEdge'), part('storm_core', 'RUNE_GLOW', 700, 'helmetDome'),
      part('shaft', 'ANCIENT_STONE', 800, 'kitRock'), part('bands', 'GOLD_TRIM', 400, null),
      part('butt_cap', 'DARK_IRON', 300, null)],
    lod: { desktopTris: 3900, mobileTris: 1950, desktopVerts: 2925, mobileVerts: 1462, desktopMeshes: 5, mobileMeshes: 5 },
    stats: { dps: 178, atkSpeed: 0.82, rangeM: 3.0, critPct: 12 },
    aura: { element: 'storm', color: '#7ad7ff' },
    grip: { originY: 0, lengthM: 2.35 },
  }),
  weapon({
    id: 'abyss_staff', nameKo: '심해 지팡이', nameEn: 'Abyss Staff',
    type: 'staff', grade: 'mythic', theme: 'deep_sea', jobs: ['mage'],
    hands: 2, socket: 'R_SwordSocket', secondarySocket: null,
    socketPreset: preset('R_SwordSocket', 0, 0.04, 0, 0, 0, 3, 1),
    secondarySocketPreset: null,
    parts: [part('shaft', 'ANCIENT_STONE', 850, 'kitRock'), part('abyss_orb', 'RUNE_GLOW', 1050, 'helmetDome'),
      part('coral_prongs', 'MOSS', 650, 'kitMoss'), part('rune_bands', 'GOLD_TRIM', 400, null),
      part('base_cap', 'DARK_IRON', 250, null)],
    lod: { desktopTris: 3200, mobileTris: 1600, desktopVerts: 2400, mobileVerts: 1200, desktopMeshes: 5, mobileMeshes: 5 },
    stats: { dps: 172, atkSpeed: 0.9, rangeM: 14, critPct: 15 },
    aura: { element: 'abyss', color: '#4361ee' },
    grip: { originY: 0, lengthM: 1.92 },
  }),
  weapon({
    id: 'tide_crystal_wand', nameKo: '조수 수정봉', nameEn: 'Tide Crystal Wand',
    type: 'wand', grade: 'legendary', theme: 'harbor', jobs: ['mage'],
    hands: 1, socket: 'R_SwordSocket', secondarySocket: null,
    socketPreset: preset('R_SwordSocket', 0, 0.01, 0, 0, 0, -5, 1),
    secondarySocketPreset: null,
    parts: [part('rod', 'PINE_WOOD', 420, 'kitPine'), part('tide_crystal', 'RUNE_GLOW', 680, 'helmetDome'),
      part('cage', 'GOLD_TRIM', 380, null), part('grip_wrap', 'MOSS', 180, 'kitMoss'),
      part('tip_cap', 'GOLD_TRIM', 140, null)],
    lod: { desktopTris: 1800, mobileTris: 900, desktopVerts: 1350, mobileVerts: 675, desktopMeshes: 5, mobileMeshes: 5 },
    stats: { dps: 138, atkSpeed: 1.35, rangeM: 12, critPct: 16 },
    aura: { element: 'tide', color: '#4cc9f0' },
    grip: { originY: 0, lengthM: 0.46 },
  }),
  weapon({
    id: 'coral_twin_daggers', nameKo: '산호 쌍단검', nameEn: 'Coral Twin Daggers',
    type: 'twin_daggers', grade: 'mythic', theme: 'deep_sea', jobs: ['rogue'],
    hands: 2, socket: 'R_SwordSocket', secondarySocket: 'L_ShieldSocket',
    socketPreset: preset('R_SwordSocket', 0, 0.01, 0, 0, 0, -10, 1),
    secondarySocketPreset: preset('L_ShieldSocket', 0, 0.01, 0, 0, 0, 10, 1),
    parts: [part('blade_r', 'STEEL_BLADE', 750, 'bladeEdge'), part('blade_l', 'STEEL_BLADE', 750, 'bladeEdge'),
      part('coral_guards', 'MOSS', 420, 'kitMoss'), part('grips', 'PINE_WOOD', 260, 'kitPine'),
      part('rune_etch', 'RUNE_GLOW', 220, null)],
    lod: { desktopTris: 2400, mobileTris: 1200, desktopVerts: 1800, mobileVerts: 900, desktopMeshes: 5, mobileMeshes: 5 },
    stats: { dps: 168, atkSpeed: 1.9, rangeM: 1.6, critPct: 28 },
    aura: { element: 'coral', color: '#ff7b7b' },
    grip: { originY: 0, lengthM: 0.5 },
  }),
  weapon({
    id: 'harpoon_dagger', nameKo: '작살 단검', nameEn: 'Harpoon Dagger',
    type: 'dagger', grade: 'legendary', theme: 'harbor', jobs: ['rogue'],
    hands: 1, socket: 'R_SwordSocket', secondarySocket: null,
    socketPreset: preset('R_SwordSocket', 0, 0.01, 0, 0, 0, -12, 1),
    secondarySocketPreset: null,
    parts: [part('barbed_blade', 'STEEL_BLADE', 800, 'bladeEdge'), part('guard', 'DARK_IRON', 300, null),
      part('grip', 'PINE_WOOD', 220, 'kitPine'), part('rope_loop', 'MOSS', 180, 'kitMoss'),
      part('pommel', 'GOLD_TRIM', 100, 'helmetDome')],
    lod: { desktopTris: 1600, mobileTris: 800, desktopVerts: 1200, mobileVerts: 600, desktopMeshes: 5, mobileMeshes: 5 },
    stats: { dps: 144, atkSpeed: 1.65, rangeM: 1.5, critPct: 24 },
    aura: { element: 'none', color: '#c8ccd4' },
    grip: { originY: 0, lengthM: 0.44 },
  }),
  weapon({
    id: 'sea_hunting_longbow', nameKo: '바다사냥꾼 장궁', nameEn: 'Sea Hunter Longbow',
    type: 'longbow', grade: 'mythic', theme: 'deep_sea', jobs: ['ranger'],
    hands: 2, socket: 'L_ShieldSocket', secondarySocket: null,
    socketPreset: preset('L_ShieldSocket', 0, 0.03, 0, 0, 0, 6, 1),
    secondarySocketPreset: null,
    parts: [part('limbs', 'PINE_WOOD', 1700, 'kitPine'), part('string', 'ANCIENT_STONE', 140, null),
      part('grip_wrap', 'MOSS', 320, 'kitMoss'), part('coral_tips', 'GOLD_TRIM', 440, 'helmetDome'),
      part('rune_inlay', 'RUNE_GLOW', 300, null)],
    lod: { desktopTris: 2900, mobileTris: 1450, desktopVerts: 2175, mobileVerts: 1087, desktopMeshes: 5, mobileMeshes: 5 },
    stats: { dps: 164, atkSpeed: 1.08, rangeM: 19, critPct: 22 },
    aura: { element: 'tide', color: '#80ffdb' },
    grip: { originY: 0, lengthM: 1.82 },
  }),
  weapon({
    id: 'reef_crossbow', nameKo: '암초 석궁', nameEn: 'Reef Crossbow',
    type: 'crossbow', grade: 'legendary', theme: 'harbor', jobs: ['ranger'],
    hands: 2, socket: 'R_SwordSocket', secondarySocket: null,
    socketPreset: preset('R_SwordSocket', 0, 0.02, 0, 0, 0, -3, 1),
    secondarySocketPreset: null,
    parts: [part('prod', 'DARK_IRON', 1100, null), part('stock', 'PINE_WOOD', 900, 'kitPine'),
      part('string', 'ANCIENT_STONE', 140, null), part('trigger', 'STEEL_BLADE', 280, null),
      part('bolt_rail', 'STEEL_BLADE', 580, 'bladeEdge')],
    lod: { desktopTris: 3000, mobileTris: 1500, desktopVerts: 2250, mobileVerts: 1125, desktopMeshes: 5, mobileMeshes: 5 },
    stats: { dps: 158, atkSpeed: 0.68, rangeM: 16, critPct: 20 },
    aura: { element: 'none', color: '#c8ccd4' },
    grip: { originY: 0, lengthM: 0.95 },
  }),
]);

export const REQUIRED_WEAPON_IDS = Object.freeze(WEAPONS_PACK4.map((w) => w.id));

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const TOP_KEYS = new Set(['id', 'nameKo', 'nameEn', 'type', 'grade', 'theme', 'jobs', 'hands',
  'socket', 'secondarySocket', 'socketPreset', 'secondarySocketPreset', 'parts', 'lod', 'stats', 'aura', 'grip']);

// 접근자(getter)를 실행하지 않고 데이터 디스크립터만으로 깊은 스냅샷을 만든다.
// sparse 배열, 접근자 슬롯, 비평면 객체, 순환 참조는 null(fail-closed).
function snapshot(value, seen = new Set(), depth = 0) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return value;
  if (typeof value !== 'object' || depth > 8 || seen.has(value)) return null;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const lenDesc = Object.getOwnPropertyDescriptor(value, 'length');
      if (!lenDesc || !('value' in lenDesc) || !Number.isInteger(lenDesc.value) || lenDesc.value < 0 || lenDesc.value > 1000) return null;
      const out = [];
      for (let i = 0; i < lenDesc.value; i += 1) {
        const d = Object.getOwnPropertyDescriptor(value, String(i));
        if (!d || !('value' in d)) return null; // sparse/접근자 거부
        const v = snapshot(d.value, seen, depth + 1);
        if (v === null && d.value !== null) return null;
        out.push(v);
      }
      // 인덱스 외 추가 키 거부
      for (const k of Object.keys(value)) {
        if (!/^(0|[1-9]\d*)$/.test(k) || Number(k) >= lenDesc.value) return null;
      }
      return out;
    }
    if (Object.getPrototypeOf(value) !== Object.prototype) return null;
    const out = {};
    for (const k of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(k)) return null;
      const d = Object.getOwnPropertyDescriptor(value, k);
      if (!d || !('value' in d)) return null; // getter 거부(실행 안 함)
      const v = snapshot(d.value, seen, depth + 1);
      if (v === null && d.value !== null) return null;
      out[k] = v;
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

const isPlain = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isSafeId = (v) => typeof v === 'string' && /^[a-z][a-z0-9_]*$/.test(v) && !FORBIDDEN_KEYS.has(v);
const isName = (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 80;
const isBounded = (v, max, minExclusive = 0) =>
  typeof v === 'number' && Number.isFinite(v) && v > minExclusive && v <= max;
const isIntBounded = (v, max) => isBounded(v, max) && Number.isInteger(v);

function checkKeys(obj, allowed, label, errors) {
  for (const k of Object.keys(obj)) if (!allowed.has(k)) errors.push(`${label}:unknown-key:${k}`);
  for (const k of allowed) if (!(k in obj)) errors.push(`${label}:missing-key:${k}`);
}

function validatePreset(p, expectedSocket, label, errors) {
  if (expectedSocket === null) {
    if (p !== null) errors.push(`${label}:must-be-null`);
    return;
  }
  if (!isPlain(p)) { errors.push(`${label}:not-plain-object`); return; }
  checkKeys(p, new Set(['socket', 'offset', 'rotationDeg', 'scale']), label, errors);
  if (p.socket !== expectedSocket || !SOCKETS.includes(p.socket)) errors.push(`${label}.socket:mismatch`);
  for (const field of ['offset', 'rotationDeg']) {
    const v = p[field];
    if (!isPlain(v)) { errors.push(`${label}.${field}:not-plain-object`); continue; }
    checkKeys(v, new Set(['x', 'y', 'z']), `${label}.${field}`, errors);
    const max = field === 'offset' ? LIMITS.offsetM : LIMITS.rotationDeg;
    for (const axis of ['x', 'y', 'z']) {
      if (typeof v[axis] !== 'number' || !Number.isFinite(v[axis]) || Math.abs(v[axis]) > max) {
        errors.push(`${label}.${field}.${axis}:invalid`);
      }
    }
  }
  if (typeof p.scale !== 'number' || !Number.isFinite(p.scale)
    || p.scale < LIMITS.scaleMin || p.scale > LIMITS.scaleMax) errors.push(`${label}.scale:invalid`);
}

export function validateWeapon(input) {
  const w = snapshot(input);
  if (!isPlain(w)) return { ok: false, errors: ['weapon:not-plain-object-or-accessor'] };
  const errors = [];
  checkKeys(w, TOP_KEYS, 'weapon', errors);
  if (!isSafeId(w.id)) errors.push('id:invalid');
  if (!isName(w.nameKo)) errors.push('nameKo:invalid');
  if (!isName(w.nameEn)) errors.push('nameEn:invalid');
  if (!WEAPON_TYPES.includes(w.type)) errors.push('type:unregistered');
  if (!GRADES.includes(w.grade)) errors.push('grade:invalid');
  if (!THEMES.includes(w.theme)) errors.push('theme:unregistered');
  if (w.hands !== 1 && w.hands !== 2) errors.push('hands:invalid');
  if (!SOCKETS.includes(w.socket)) errors.push('socket:unknown');
  if (w.secondarySocket !== null && !SOCKETS.includes(w.secondarySocket)) errors.push('secondarySocket:unknown');
  if (w.secondarySocket !== null && w.secondarySocket === w.socket) errors.push('secondarySocket:duplicate');

  // 직업: 본편 4직업만, 타입 규칙과 정확히 일치
  if (!Array.isArray(w.jobs) || w.jobs.length === 0) errors.push('jobs:not-nonempty-array');
  else {
    const seen = new Set();
    for (const j of w.jobs) {
      if (!JOB_IDS.includes(j)) errors.push(`jobs:unregistered:${String(j)}`);
      if (seen.has(j)) errors.push('jobs:duplicate');
      seen.add(j);
    }
  }
  if (WEAPON_TYPES.includes(w.type)) {
    const rule = WEAPON_TYPE_RULES[w.type];
    if (w.hands !== rule.hands) errors.push('hands:type-mismatch');
    if (w.socket !== rule.socket) errors.push('socket:type-mismatch');
    if (w.secondarySocket !== rule.secondarySocket) errors.push('secondarySocket:type-mismatch');
    if (Array.isArray(w.jobs)
      && (w.jobs.length !== rule.jobs.length || w.jobs.some((j, i) => j !== rule.jobs[i]))) {
      errors.push('jobs:type-mismatch');
    }
    validatePreset(w.socketPreset, rule.socket, 'socketPreset', errors);
    validatePreset(w.secondarySocketPreset, rule.secondarySocket, 'secondarySocketPreset', errors);
  }

  if (!Array.isArray(w.parts) || w.parts.length === 0 || w.parts.length > LIMITS.desktopMeshes) {
    errors.push('parts:not-nonempty-array');
  } else {
    const seen = new Set();
    w.parts.forEach((p, i) => {
      if (!isPlain(p)) { errors.push(`parts[${i}]:not-plain-object`); return; }
      checkKeys(p, new Set(['id', 'stdCode', 'tris', 'smoothTag']), `parts[${i}]`, errors);
      if (!isSafeId(p.id)) errors.push(`parts[${i}].id:invalid`);
      else if (seen.has(p.id)) errors.push(`parts[${i}].id:duplicate`);
      else seen.add(p.id);
      if (!STD_CODES.includes(p.stdCode)) errors.push(`parts[${i}].stdCode:unknown`);
      if (!isIntBounded(p.tris, LIMITS.desktopTris)) errors.push(`parts[${i}].tris:invalid`);
      if (p.smoothTag !== null && !SMOOTH_TAGS.includes(p.smoothTag)) errors.push(`parts[${i}].smoothTag:unregistered`);
    });
  }

  if (!isPlain(w.lod)) errors.push('lod:not-plain-object');
  else {
    checkKeys(w.lod, new Set(['desktopTris', 'mobileTris', 'desktopVerts', 'mobileVerts', 'desktopMeshes', 'mobileMeshes']), 'lod', errors);
    for (const k of ['desktopTris', 'mobileTris', 'desktopVerts', 'mobileVerts', 'desktopMeshes', 'mobileMeshes']) {
      if (!isIntBounded(w.lod[k], LIMITS[k])) errors.push(`lod.${k}:invalid-or-over-cap`);
    }
    for (const [m, d] of [['mobileTris', 'desktopTris'], ['mobileVerts', 'desktopVerts'], ['mobileMeshes', 'desktopMeshes']]) {
      if (Number.isFinite(w.lod[m]) && Number.isFinite(w.lod[d]) && w.lod[m] > w.lod[d]) {
        errors.push(`lod:${m}-exceeds-${d}`);
      }
    }
    if (Array.isArray(w.parts) && w.parts.every(isPlain) && isIntBounded(w.lod.desktopTris, LIMITS.desktopTris)) {
      const sum = w.parts.reduce((a, p) => a + (isIntBounded(p.tris, LIMITS.desktopTris) ? p.tris : 0), 0);
      if (sum !== w.lod.desktopTris) errors.push('lod:desktop-tris-mismatch-parts-sum');
    }
    if (Array.isArray(w.parts) && isIntBounded(w.lod.desktopMeshes, LIMITS.desktopMeshes)
      && w.lod.desktopMeshes !== w.parts.length) errors.push('lod:desktop-meshes-mismatch-parts');
  }

  if (!isPlain(w.stats)) errors.push('stats:not-plain-object');
  else {
    checkKeys(w.stats, new Set(['dps', 'atkSpeed', 'rangeM', 'critPct']), 'stats', errors);
    for (const k of ['dps', 'atkSpeed', 'rangeM', 'critPct']) {
      if (!isBounded(w.stats[k], LIMITS[k])) errors.push(`stats.${k}:invalid-or-over-cap`);
    }
  }

  if (!isPlain(w.aura)) errors.push('aura:not-plain-object');
  else {
    checkKeys(w.aura, new Set(['element', 'color']), 'aura', errors);
    if (!AURA_ELEMENTS.includes(w.aura.element)) errors.push('aura.element:unregistered');
    if (typeof w.aura.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(w.aura.color)) errors.push('aura.color:invalid');
  }

  if (!isPlain(w.grip)) errors.push('grip:not-plain-object');
  else {
    checkKeys(w.grip, new Set(['originY', 'lengthM']), 'grip', errors);
    if (w.grip.originY !== 0) errors.push('grip.originY:not-zero');
    if (!isBounded(w.grip.lengthM, LIMITS.lengthM)) errors.push('grip.lengthM:invalid-or-over-cap');
  }
  return { ok: errors.length === 0, errors };
}

export function validatePack(input) {
  const pack = snapshot(input);
  if (!Array.isArray(pack)) return { ok: false, errors: ['pack:not-array-or-accessor'] };
  const errors = [];
  if (pack.length !== REQUIRED_WEAPON_IDS.length) errors.push('pack:must-have-8');
  const ids = new Set(); const types = new Set();
  const jobCount = { warrior: 0, mage: 0, rogue: 0, ranger: 0 };
  const gradeCount = { legendary: 0, mythic: 0 };
  pack.forEach((w, i) => {
    if (!isPlain(w)) { errors.push(`pack[${i}]:not-plain-object`); return; }
    const r = validateWeapon(w);
    for (const e of r.errors) errors.push(`pack[${i}].${e}`);
    if (isSafeId(w.id)) {
      if (ids.has(w.id)) errors.push(`pack[${i}].id:duplicate`);
      ids.add(w.id);
      if (!REQUIRED_WEAPON_IDS.includes(w.id)) errors.push(`pack[${i}].id:unregistered`);
    }
    if (WEAPON_TYPES.includes(w.type)) {
      if (types.has(w.type)) errors.push(`pack[${i}].type:duplicate`);
      types.add(w.type);
    }
    if (Array.isArray(w.jobs)) for (const j of w.jobs) if (j in jobCount) jobCount[j] += 1;
    if (w.grade in gradeCount) gradeCount[w.grade] += 1;
  });
  for (const id of REQUIRED_WEAPON_IDS) if (!ids.has(id)) errors.push(`pack:missing-required:${id}`);
  for (const j of JOB_IDS) if (jobCount[j] !== 2) errors.push(`pack:job-count:${j}`);
  for (const g of GRADES) if (gradeCount[g] !== 4) errors.push(`pack:grade-count:${g}`);
  return { ok: errors.length === 0, errors };
}

export function getWeapon(id) {
  if (!isSafeId(id)) return null;
  return WEAPONS_PACK4.find((w) => w.id === id) ?? null;
}

export function listWeapons(job) {
  if (job === undefined) return WEAPONS_PACK4;
  if (!JOB_IDS.includes(job)) return Object.freeze([]);
  return Object.freeze(WEAPONS_PACK4.filter((w) => w.jobs.includes(job)));
}

// 장착 계획만 반환(실제 장착/렌더 아님). 직업 불일치·오염 입력은 null.
export function planEquip(id, job) {
  const w = getWeapon(id);
  if (!w) return null;
  if (job !== undefined && (!JOB_IDS.includes(job) || !w.jobs.includes(job))) return null;
  if (!validateWeapon(w).ok) return null;
  return Object.freeze({
    weaponId: w.id,
    grade: w.grade,
    theme: w.theme,
    jobs: w.jobs,
    hands: w.hands,
    sockets: Object.freeze(w.secondarySocket ? [w.socket, w.secondarySocket] : [w.socket]),
    socketPreset: w.socketPreset,
    secondarySocketPreset: w.secondarySocketPreset,
    blocksShield: w.hands === 2,
    verification: VERIFICATION_LEVELS,
  });
}
