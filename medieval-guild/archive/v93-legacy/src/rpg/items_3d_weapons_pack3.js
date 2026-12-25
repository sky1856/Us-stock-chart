// MM1 — 희귀·전설 무기 8종 팩 3 (아이템 데이터 + 3D 소켓 외형 정의)
// 순수 ES module. DOM/Math.random 없음. 숫자는 전부 테스트 가설이며
// 실제 로드/렌더/판정/실기기 성능은 검증되지 않았다.

export const VERIFICATION_LEVELS = Object.freeze({
  dataDefinition: 'verified-by-unit-qa',
  load: 'unverified',
  render: 'unverified',
  judgement: 'unverified',
  realDevice: 'unverified',
});

export const STD_CODES = Object.freeze([
  'STEEL_BLADE', 'DARK_IRON', 'GOLD_TRIM', 'WET_COBBLE',
  'ANCIENT_STONE', 'PINE_WOOD', 'RUNE_GLOW', 'MOSS',
]);

export const SOCKETS = Object.freeze([
  'R_SwordSocket', 'L_ShieldSocket', 'HelmetSocket',
  'L_PauldronSocket', 'R_PauldronSocket',
]);

export const GRADES = Object.freeze(['rare', 'legendary']);

// 공통 무기 타입·스무딩 태그 목록 (미등록 값은 검증 거부)
export const WEAPON_TYPES = Object.freeze([
  'greatsword', 'halberd', 'longbow', 'crossbow',
  'staff', 'twin_daggers', 'warhammer', 'wand',
]);
export const SMOOTH_TAGS = Object.freeze([
  'bladeEdge', 'pauldron', 'helmetDome', 'kitPine', 'kitMoss', 'kitRock',
]);
// 타입별 손/소켓 조합: 한손은 보조 소켓 없음, 쌍단검만 양손 소켓 필수
export const WEAPON_TYPE_RULES = Object.freeze({
  greatsword: Object.freeze({ hands: 2, socket: 'R_SwordSocket', secondarySocket: null }),
  halberd: Object.freeze({ hands: 2, socket: 'R_SwordSocket', secondarySocket: null }),
  longbow: Object.freeze({ hands: 2, socket: 'L_ShieldSocket', secondarySocket: null }),
  crossbow: Object.freeze({ hands: 2, socket: 'R_SwordSocket', secondarySocket: null }),
  staff: Object.freeze({ hands: 2, socket: 'R_SwordSocket', secondarySocket: null }),
  twin_daggers: Object.freeze({ hands: 2, socket: 'R_SwordSocket', secondarySocket: 'L_ShieldSocket' }),
  warhammer: Object.freeze({ hands: 1, socket: 'R_SwordSocket', secondarySocket: null }),
  wand: Object.freeze({ hands: 1, socket: 'R_SwordSocket', secondarySocket: null }),
});
export const ELEMENTS = Object.freeze(['warrior', 'archer', 'mage', 'assassin', 'none']);

const part = (id, stdCode, tris, smoothTag) =>
  Object.freeze({ id, stdCode, tris, smoothTag });

const weapon = (w) => Object.freeze({
  ...w,
  parts: Object.freeze(w.parts),
  lod: Object.freeze(w.lod),
  stats: Object.freeze(w.stats),
  aura: Object.freeze(w.aura),
  grip: Object.freeze(w.grip),
});

export const WEAPONS_PACK3 = Object.freeze([
  weapon({
    id: 'abyss_greatsword', nameKo: '심연 대검', nameEn: 'Abyss Greatsword',
    type: 'greatsword', grade: 'legendary', hands: 2, socket: 'R_SwordSocket',
    secondarySocket: null,
    parts: [part('blade', 'DARK_IRON', 2400, 'bladeEdge'), part('fuller_rune', 'RUNE_GLOW', 320, null),
      part('crossguard', 'GOLD_TRIM', 480, 'pauldron'), part('grip', 'PINE_WOOD', 260, null),
      part('pommel', 'GOLD_TRIM', 240, 'helmetDome')],
    lod: { desktopTris: 3700, mobileTris: 1850 },
    stats: { dps: 148, atkSpeed: 0.72, rangeM: 2.4 },
    aura: { element: 'warrior', color: '#ff7a2a' },
    grip: { originY: 0, lengthM: 1.62 },
  }),
  weapon({
    id: 'warden_halberd', nameKo: '수호자 할버드', nameEn: 'Warden Halberd',
    type: 'halberd', grade: 'rare', hands: 2, socket: 'R_SwordSocket',
    secondarySocket: null,
    parts: [part('axe_head', 'STEEL_BLADE', 1500, 'bladeEdge'), part('spear_tip', 'STEEL_BLADE', 420, null),
      part('shaft', 'PINE_WOOD', 700, 'kitPine'), part('collar', 'DARK_IRON', 300, null),
      part('butt_spike', 'DARK_IRON', 280, null)],
    lod: { desktopTris: 3200, mobileTris: 1600 },
    stats: { dps: 121, atkSpeed: 0.85, rangeM: 2.9 },
    aura: { element: 'none', color: '#c8ccd4' },
    grip: { originY: 0, lengthM: 2.25 },
  }),
  weapon({
    id: 'gale_longbow', nameKo: '질풍 장궁', nameEn: 'Gale Longbow',
    type: 'longbow', grade: 'legendary', hands: 2, socket: 'L_ShieldSocket',
    secondarySocket: null,
    parts: [part('limbs', 'PINE_WOOD', 1800, 'kitPine'), part('string', 'ANCIENT_STONE', 120, null),
      part('grip_wrap', 'MOSS', 300, 'kitMoss'), part('tips', 'GOLD_TRIM', 360, 'helmetDome'),
      part('rune_inlay', 'RUNE_GLOW', 220, null)],
    lod: { desktopTris: 2800, mobileTris: 1400 },
    stats: { dps: 132, atkSpeed: 1.05, rangeM: 18 },
    aura: { element: 'archer', color: '#7ad7ff' },
    grip: { originY: 0, lengthM: 1.78 },
  }),
  weapon({
    id: 'siege_crossbow', nameKo: '공성 석궁', nameEn: 'Siege Crossbow',
    type: 'crossbow', grade: 'rare', hands: 2, socket: 'R_SwordSocket',
    secondarySocket: null,
    parts: [part('prod', 'DARK_IRON', 1100, null), part('stock', 'PINE_WOOD', 900, 'kitPine'),
      part('string', 'ANCIENT_STONE', 140, null), part('trigger', 'STEEL_BLADE', 260, null),
      part('bolt_rail', 'STEEL_BLADE', 500, 'bladeEdge')],
    lod: { desktopTris: 2900, mobileTris: 1450 },
    stats: { dps: 126, atkSpeed: 0.62, rangeM: 15 },
    aura: { element: 'none', color: '#c8ccd4' },
    grip: { originY: 0, lengthM: 0.92 },
  }),
  weapon({
    id: 'rune_staff_azgorath', nameKo: '아즈고라스 룬 스태프', nameEn: 'Rune Staff of Azgorath',
    type: 'staff', grade: 'legendary', hands: 2, socket: 'R_SwordSocket',
    secondarySocket: null,
    parts: [part('shaft', 'ANCIENT_STONE', 800, 'kitRock'), part('orb', 'RUNE_GLOW', 960, 'helmetDome'),
      part('claw_prongs', 'DARK_IRON', 720, null), part('rune_bands', 'GOLD_TRIM', 420, null),
      part('base_cap', 'DARK_IRON', 200, null)],
    lod: { desktopTris: 3100, mobileTris: 1550 },
    stats: { dps: 141, atkSpeed: 0.9, rangeM: 13 },
    aura: { element: 'mage', color: '#b78bff' },
    grip: { originY: 0, lengthM: 1.86 },
  }),
  weapon({
    id: 'twin_daggers_umbra', nameKo: '그림자 쌍단검', nameEn: 'Umbra Twin Daggers',
    type: 'twin_daggers', grade: 'legendary', hands: 2, socket: 'R_SwordSocket',
    secondarySocket: 'L_ShieldSocket',
    parts: [part('blade_r', 'STEEL_BLADE', 700, 'bladeEdge'), part('blade_l', 'STEEL_BLADE', 700, 'bladeEdge'),
      part('guards', 'DARK_IRON', 320, null), part('grips', 'PINE_WOOD', 240, null),
      part('rune_etch', 'RUNE_GLOW', 140, null)],
    lod: { desktopTris: 2100, mobileTris: 1050 },
    stats: { dps: 138, atkSpeed: 1.85, rangeM: 1.5 },
    aura: { element: 'assassin', color: '#5a3d99' },
    grip: { originY: 0, lengthM: 0.46 },
  }),
  weapon({
    id: 'oath_warhammer', nameKo: '맹세의 전투망치', nameEn: 'Oath Warhammer',
    type: 'warhammer', grade: 'rare', hands: 1, socket: 'R_SwordSocket',
    secondarySocket: null,
    parts: [part('head', 'DARK_IRON', 1300, 'kitRock'), part('face_plate', 'STEEL_BLADE', 480, null),
      part('haft', 'PINE_WOOD', 520, 'kitPine'), part('bands', 'GOLD_TRIM', 300, null),
      part('pommel', 'ANCIENT_STONE', 200, 'kitRock')],
    lod: { desktopTris: 2800, mobileTris: 1400 },
    stats: { dps: 117, atkSpeed: 0.95, rangeM: 1.8 },
    aura: { element: 'warrior', color: '#ffb02a' },
    grip: { originY: 0, lengthM: 0.88 },
  }),
  weapon({
    id: 'starfall_wand', nameKo: '별똥 마법봉', nameEn: 'Starfall Wand',
    type: 'wand', grade: 'rare', hands: 1, socket: 'R_SwordSocket',
    secondarySocket: null,
    parts: [part('rod', 'PINE_WOOD', 420, 'kitPine'), part('crystal', 'RUNE_GLOW', 640, 'helmetDome'),
      part('cage', 'GOLD_TRIM', 380, null), part('grip_wrap', 'MOSS', 180, 'kitMoss'),
      part('tip_cap', 'GOLD_TRIM', 80, null)],
    lod: { desktopTris: 1700, mobileTris: 850 },
    stats: { dps: 109, atkSpeed: 1.3, rangeM: 11 },
    aura: { element: 'mage', color: '#8bd3ff' },
    grip: { originY: 0, lengthM: 0.42 },
  }),
]);

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const isPlain = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
  && Object.getPrototypeOf(v) === Object.prototype;
const isFinitePositive = (v, max = 1e7) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= max;
const isSafeId = (v) => typeof v === 'string' && v.length > 0 && !FORBIDDEN_KEYS.has(v);

export function validateWeapon(w) {
  const errors = [];
  if (!isPlain(w)) return { ok: false, errors: ['weapon:not-plain-object'] };
  if (!isSafeId(w.id)) errors.push('id:invalid');
  if (typeof w.nameKo !== 'string' || !w.nameKo) errors.push('nameKo:invalid');
  if (typeof w.nameEn !== 'string' || !w.nameEn) errors.push('nameEn:invalid');
  if (!WEAPON_TYPES.includes(w.type)) errors.push('type:unregistered');
  if (!GRADES.includes(w.grade)) errors.push('grade:invalid');
  if (w.hands !== 1 && w.hands !== 2) errors.push('hands:invalid');
  if (!SOCKETS.includes(w.socket)) errors.push('socket:unknown');
  if (w.secondarySocket !== null && w.secondarySocket !== undefined) {
    if (!SOCKETS.includes(w.secondarySocket)) errors.push('secondarySocket:unknown');
    if (w.secondarySocket === w.socket) errors.push('secondarySocket:duplicate');
  }
  // 손/소켓 조합 검사 (타입 규칙과 정확히 일치해야 함)
  if (WEAPON_TYPES.includes(w.type)) {
    const rule = WEAPON_TYPE_RULES[w.type];
    if (w.hands !== rule.hands) errors.push('hands:type-mismatch');
    if (w.socket !== rule.socket) errors.push('socket:type-mismatch');
    const secondary = w.secondarySocket === undefined ? null : w.secondarySocket;
    if (secondary !== rule.secondarySocket) errors.push('secondarySocket:type-mismatch');
  }
  if (!Array.isArray(w.parts) || w.parts.length === 0) {
    errors.push('parts:not-nonempty-array');
  } else {
    const seen = new Set();
    for (let i = 0; i < w.parts.length; i += 1) {
      const p = w.parts[i]; // 인덱스 순회: sparse 빈 슬롯도 거부
      if (!isPlain(p)) { errors.push(`parts[${i}]:not-plain-object`); continue; }
      if (!isSafeId(p.id)) errors.push(`parts[${i}].id:invalid`);
      else if (seen.has(p.id)) errors.push(`parts[${i}].id:duplicate`);
      else seen.add(p.id);
      if (!STD_CODES.includes(p.stdCode)) errors.push(`parts[${i}].stdCode:unknown`);
      if (!isFinitePositive(p.tris) || !Number.isInteger(p.tris)) errors.push(`parts[${i}].tris:invalid`);
      if (p.smoothTag !== null && p.smoothTag !== undefined
        && !SMOOTH_TAGS.includes(p.smoothTag)) errors.push(`parts[${i}].smoothTag:unregistered`);
    }
  }
  if (!isPlain(w.lod)) errors.push('lod:not-plain-object');
  else {
    if (!isFinitePositive(w.lod.desktopTris)) errors.push('lod.desktopTris:invalid');
    if (!isFinitePositive(w.lod.mobileTris)) errors.push('lod.mobileTris:invalid');
    if (isFinitePositive(w.lod.desktopTris) && isFinitePositive(w.lod.mobileTris)
      && w.lod.mobileTris > w.lod.desktopTris) errors.push('lod:mobile-exceeds-desktop');
    if (Array.isArray(w.parts) && w.parts.every(isPlain)
      && isFinitePositive(w.lod.desktopTris)) {
      const sum = w.parts.reduce((a, p) => a + (isFinitePositive(p.tris) ? p.tris : 0), 0);
      if (sum !== w.lod.desktopTris) errors.push('lod:desktop-tris-mismatch-parts-sum');
    }
  }
  if (!isPlain(w.stats)) errors.push('stats:not-plain-object');
  else {
    for (const k of ['dps', 'atkSpeed', 'rangeM']) {
      if (!isFinitePositive(w.stats[k])) errors.push(`stats.${k}:invalid`);
    }
  }
  if (!isPlain(w.aura)) errors.push('aura:not-plain-object');
  else {
    if (!ELEMENTS.includes(w.aura.element)) errors.push('aura.element:invalid');
    if (typeof w.aura.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(w.aura.color)) errors.push('aura.color:invalid');
  }
  if (!isPlain(w.grip)) errors.push('grip:not-plain-object');
  else {
    if (w.grip.originY !== 0) errors.push('grip.originY:not-zero');
    if (!isFinitePositive(w.grip.lengthM)) errors.push('grip.lengthM:invalid');
  }
  return { ok: errors.length === 0, errors };
}

export function validatePack(pack) {
  if (!Array.isArray(pack)) return { ok: false, errors: ['pack:not-array'] };
  const errors = [];
  const seen = new Set();
  for (let i = 0; i < pack.length; i += 1) {
    const w = pack[i];
    if (!isPlain(w)) { errors.push(`pack[${i}]:not-plain-object`); continue; }
    const r = validateWeapon(w);
    for (const e of r.errors) errors.push(`pack[${i}].${e}`);
    if (isSafeId(w.id)) {
      if (seen.has(w.id)) errors.push(`pack[${i}].id:duplicate`);
      else seen.add(w.id);
    }
  }
  return { ok: errors.length === 0, errors };
}

export function getWeapon(id) {
  if (!isSafeId(id)) return null;
  return WEAPONS_PACK3.find((w) => w.id === id) ?? null;
}

// 장착 계획만 반환(실제 장착/렌더 아님). 오염 입력은 null fail-closed.
export function planEquip(id) {
  const w = getWeapon(id);
  if (!w) return null;
  const check = validateWeapon(w);
  if (!check.ok) return null;
  return Object.freeze({
    weaponId: w.id,
    grade: w.grade,
    hands: w.hands,
    sockets: Object.freeze(w.secondarySocket ? [w.socket, w.secondarySocket] : [w.socket]),
    blocksShield: w.hands === 2,
    verification: VERIFICATION_LEVELS,
  });
}
