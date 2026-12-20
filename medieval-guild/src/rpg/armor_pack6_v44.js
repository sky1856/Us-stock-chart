// armor_pack6_v44.js — PP2 4직업 투구·견갑·망토 방어구 팩6 8종 (MUSE).
//
// OO1 10칸 장착 확장 규격(equipment_slots_pack5)과 본편 직업 ID
// (warrior·mage·rogue·ranger)에 맞춘 신규 방어구 8종 데이터 +
// 3D 소켓 프리셋을 순수 데이터 + 순수 함수로 정의한다.
//
// - 순수 ES module: DOM 없음, Math.random 없음, 입력 -> 반환만 한다.
// - 기존 본편 파일과 import 의존이 없다. 슬롯/소켓/재질 이름은 문자열 참조다.
// - 장착 칸 매핑(OO1 10칸 기준): 투구=helm, 망토=cape(확장 칸),
//   견갑=chest 칸을 점유하는 흉갑 계열 파츠로 정의한다(OO1에 견갑 전용
//   칸이 없으므로 별도 칸을 만들지 않는다). 견갑은 L/R 견갑 소켓 양쪽에
//   부착하는 프리셋을 가진다.
// - 직업 ID는 본편 현행 ID만 받는다. 엔진/팩 ID archer 는 본편 ranger 로
//   명시 매핑표만 제공하고 입력으로는 거부한다(혼용 방지).
// - paladin(성기사)은 본편 현행 직업이 아닌 향후 직업으로 분리한다:
//   FUTURE_CLASS_IDS 에만 표기하고 아이템·장착 입력으로는 거부한다.
// - 오염 입력 fail-closed: null/배열/빈 슬롯(sparse)/접근자(getter)/
//   비유한 수치/오염 키(__proto__ 등)/허용 외 키/알 수 없는 직업·슬롯·
//   아이템/직업·슬롯 불일치/중복 장착은 예외 없이 거부한다.
//   검증은 descriptor 기반 스냅샷만 읽어 getter 를 호출하지 않는다.
// - 모바일 예산은 데스크톱을 넘을 수 없고 공통 상한도 있다.
// - 반환 객체는 깊은 복사 + 동결(freeze)되어 레지스트리를 오염시킬 수 없다.
// - 모든 숫자는 테스트 가설이다. 검증 범위는 데이터 정의뿐이며 로드/렌더/
//   장착 판정/실기기 성능은 미검증이다(VERIFICATION_LEVELS).
// - 발광은 아이템 자체 emissive 파라미터만 정의한다. 블룸은 엔진 담당.

export const VERIFICATION_LEVELS = Object.freeze([
  Object.freeze({
    id: 'data-definition', nameKo: '데이터 정의', verifiedByThisModule: true,
    note: '이 모듈 QA 범위: 직업/슬롯 매핑, 소켓 프리셋 정합, 예산 상한, 장착 조합 검증.',
  }),
  Object.freeze({
    id: 'load', nameKo: '로드', verifiedByThisModule: false,
    note: '본편/엔진이 이 데이터를 실제로 읽는지는 미검증.',
  }),
  Object.freeze({
    id: 'render', nameKo: '렌더', verifiedByThisModule: false,
    note: '소켓 부착 위치/방향과 실제 3D 화면 결과는 미검증.',
  }),
  Object.freeze({
    id: 'equip-judgment', nameKo: '장착 판정', verifiedByThisModule: false,
    note: '본편 장착/교체/재접속 실연동과 실기기 성능은 미검증.',
  }),
]);

// 본편 현행 직업 ID 4종(BODY_TO_COMPARE_CLASS 기준). 이 밖의 ID는 거부한다.
export const MAIN_CLASS_IDS = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);

// 향후 직업(본편 미구현). 현행 팩 범위 밖이라 입력으로는 거부한다.
export const FUTURE_CLASS_IDS = Object.freeze(['paladin']);

// 엔진/팩 ID -> 본편 현행 ID 명시 매핑(참조용). 입력 검증에서는 본편 ID만 허용.
export const PACK_TO_MAIN_CLASS_ID = Object.freeze({
  warrior: 'warrior', mage: 'mage', rogue: 'rogue', archer: 'ranger',
});
export const MAIN_TO_PACK_CLASS_ID = Object.freeze({
  warrior: 'warrior', mage: 'mage', rogue: 'rogue', ranger: 'archer',
});

// 방어구 종류 -> OO1 장착 칸 + 부착 소켓 규격.
// sockets: 엔진 공용 소켓 이름. cape 의 BackSocket 은 OO1 제안 소켓이다.
export const ARMOR_KINDS = Object.freeze({
  helm: Object.freeze({
    kind: 'helm', nameKo: '투구', equipSlot: 'helm',
    sockets: Object.freeze(['HelmetSocket']), socketProposed: false,
    statKeys: Object.freeze(['def', 'hp', 'xpPct']),
  }),
  pauldron: Object.freeze({
    kind: 'pauldron', nameKo: '견갑', equipSlot: 'chest',
    sockets: Object.freeze(['L_PauldronSocket', 'R_PauldronSocket']),
    socketProposed: false,
    statKeys: Object.freeze(['def', 'hp']),
  }),
  cape: Object.freeze({
    kind: 'cape', nameKo: '망토', equipSlot: 'cape',
    sockets: Object.freeze(['BackSocket']), socketProposed: true,
    statKeys: Object.freeze(['def', 'movePct', 'critDmgPct']),
  }),
});

export const RARITIES = Object.freeze(['rare', 'legendary']);
export const STD_CODES = Object.freeze([
  'STEEL_BLADE', 'DARK_IRON', 'GOLD_TRIM', 'WET_COBBLE',
  'ANCIENT_STONE', 'PINE_WOOD', 'RUNE_GLOW', 'MOSS',
]);
export const SMOOTH_TAGS = Object.freeze([
  'face', 'faceF', 'helmetDome', 'hood', 'pauldron', 'robe',
]);

// 공통 예산 상한(테스트 가설). 모바일은 데스크톱 이하 + 이 상한 이하.
export const ARMOR_LIMITS = Object.freeze({
  desktopTris: 6000, desktopVerts: 4000, desktopMeshes: 16,
  mobileTris: 3000, mobileVerts: 2000, mobileMeshes: 8,
  itemLvMax: 60, statMax: 500, emissiveMax: 1,
});

// 8종: 직업당 2종. 투구 3 · 견갑 2 · 망토 3.
// socketPreset: 소켓별 오프셋(m)/회전(deg)/스케일 프리셋(테스트 가설).
const ITEM_DEFS = [
  {
    id: 'helm_warrior_ashen', kind: 'helm', classId: 'warrior', rarity: 'legendary',
    nameKo: '잿빛 전쟁 투구', nameEn: 'Ashen War Helm', itemLv: 24,
    stats: { def: 14, hp: 40 },
    parts: [
      { partId: 'dome', stdCode: 'DARK_IRON', smoothTag: 'helmetDome', tris: 1800 },
      { partId: 'crest', stdCode: 'STEEL_BLADE', smoothTag: 'face', tris: 600 },
    ],
    socketPreset: [{ socket: 'HelmetSocket', offset: [0, 0.02, 0], rotationDeg: [0, 0, 0], scale: 1 }],
    budget: { desktop: { tris: 2400, verts: 1500, meshes: 4 }, mobile: { tris: 1200, verts: 800, meshes: 2 } },
    auraSource: 'helm_warrior_ashen', emissive: 0.35,
  },
  {
    id: 'pauldron_warrior_iron', kind: 'pauldron', classId: 'warrior', rarity: 'rare',
    nameKo: '흑철 견갑', nameEn: 'Black Iron Pauldrons', itemLv: 18,
    stats: { def: 10, hp: 25 },
    parts: [
      { partId: 'left_shell', stdCode: 'DARK_IRON', smoothTag: 'pauldron', tris: 900 },
      { partId: 'right_shell', stdCode: 'DARK_IRON', smoothTag: 'pauldron', tris: 900 },
    ],
    socketPreset: [
      { socket: 'L_PauldronSocket', offset: [0, 0.01, 0], rotationDeg: [0, 0, 4], scale: 1 },
      { socket: 'R_PauldronSocket', offset: [0, 0.01, 0], rotationDeg: [0, 0, -4], scale: 1 },
    ],
    budget: { desktop: { tris: 1800, verts: 1100, meshes: 4 }, mobile: { tris: 900, verts: 600, meshes: 2 } },
    auraSource: 'pauldron_warrior_iron', emissive: 0.1,
  },
  {
    id: 'pauldron_rogue_shadow', kind: 'pauldron', classId: 'rogue', rarity: 'legendary',
    nameKo: '그림자 도적 견갑', nameEn: 'Shadow Rogue Pauldrons', itemLv: 24,
    stats: { def: 11, hp: 35 },
    parts: [
      { partId: 'left_shell', stdCode: 'DARK_IRON', smoothTag: 'pauldron', tris: 1100 },
      { partId: 'right_shell', stdCode: 'DARK_IRON', smoothTag: 'pauldron', tris: 1100 },
      { partId: 'rune_inlay', stdCode: 'RUNE_GLOW', smoothTag: 'face', tris: 200 },
    ],
    socketPreset: [
      { socket: 'L_PauldronSocket', offset: [0, 0.015, 0], rotationDeg: [0, 0, 3], scale: 1.05 },
      { socket: 'R_PauldronSocket', offset: [0, 0.015, 0], rotationDeg: [0, 0, -3], scale: 1.05 },
    ],
    budget: { desktop: { tris: 2400, verts: 1400, meshes: 6 }, mobile: { tris: 1200, verts: 750, meshes: 3 } },
    auraSource: 'pauldron_rogue_shadow', emissive: 0.5,
  },
  {
    id: 'cape_rogue_night', kind: 'cape', classId: 'rogue', rarity: 'rare',
    nameKo: '밤그늘 망토', nameEn: 'Nightshade Cape', itemLv: 18,
    stats: { def: 6, movePct: 5 },
    parts: [
      { partId: 'cloth', stdCode: 'DARK_IRON', smoothTag: 'robe', tris: 1200 },
      { partId: 'clasp', stdCode: 'STEEL_BLADE', smoothTag: 'face', tris: 150 },
    ],
    socketPreset: [{ socket: 'BackSocket', offset: [0, -0.05, -0.06], rotationDeg: [6, 0, 0], scale: 1 }],
    budget: { desktop: { tris: 1350, verts: 900, meshes: 3 }, mobile: { tris: 700, verts: 500, meshes: 2 } },
    auraSource: 'cape_rogue_night', emissive: 0.2,
  },
  {
    id: 'helm_ranger_hood', kind: 'helm', classId: 'ranger', rarity: 'rare',
    nameKo: '숲지기 후드', nameEn: 'Forest Warden Hood', itemLv: 18,
    stats: { def: 8, xpPct: 3 },
    parts: [
      { partId: 'hood', stdCode: 'MOSS', smoothTag: 'hood', tris: 1000 },
      { partId: 'strap', stdCode: 'PINE_WOOD', smoothTag: 'faceF', tris: 200 },
    ],
    socketPreset: [{ socket: 'HelmetSocket', offset: [0, 0.01, -0.01], rotationDeg: [0, 0, 0], scale: 0.98 }],
    budget: { desktop: { tris: 1200, verts: 800, meshes: 3 }, mobile: { tris: 650, verts: 450, meshes: 2 } },
    auraSource: 'helm_ranger_hood', emissive: 0.08,
  },
  {
    id: 'cape_ranger_wind', kind: 'cape', classId: 'ranger', rarity: 'legendary',
    nameKo: '바람추적자 망토', nameEn: 'Windtracker Cape', itemLv: 24,
    stats: { def: 9, movePct: 6, critDmgPct: 6 },
    parts: [
      { partId: 'cloth', stdCode: 'MOSS', smoothTag: 'robe', tris: 1500 },
      { partId: 'feather_trim', stdCode: 'RUNE_GLOW', smoothTag: 'face', tris: 300 },
    ],
    socketPreset: [{ socket: 'BackSocket', offset: [0, -0.04, -0.07], rotationDeg: [8, 0, 0], scale: 1.02 }],
    budget: { desktop: { tris: 1800, verts: 1100, meshes: 4 }, mobile: { tris: 950, verts: 600, meshes: 2 } },
    auraSource: 'cape_ranger_wind', emissive: 0.4,
  },
  {
    id: 'helm_mage_circlet', kind: 'helm', classId: 'mage', rarity: 'legendary',
    nameKo: '아케인 서클릿', nameEn: 'Arcane Circlet', itemLv: 24,
    stats: { def: 7, hp: 30, xpPct: 5 },
    parts: [
      { partId: 'band', stdCode: 'GOLD_TRIM', smoothTag: 'helmetDome', tris: 700 },
      { partId: 'gem', stdCode: 'RUNE_GLOW', smoothTag: 'face', tris: 250 },
    ],
    socketPreset: [{ socket: 'HelmetSocket', offset: [0, 0.06, 0], rotationDeg: [0, 0, 0], scale: 0.95 }],
    budget: { desktop: { tris: 950, verts: 600, meshes: 3 }, mobile: { tris: 500, verts: 350, meshes: 2 } },
    auraSource: 'helm_mage_circlet', emissive: 0.65,
  },
  {
    id: 'cape_mage_abyss', kind: 'cape', classId: 'mage', rarity: 'rare',
    nameKo: '심연 로브 망토', nameEn: 'Abyss Robe Cape', itemLv: 18,
    stats: { def: 6, critDmgPct: 5 },
    parts: [
      { partId: 'cloth', stdCode: 'DARK_IRON', smoothTag: 'robe', tris: 1300 },
      { partId: 'rune_hem', stdCode: 'RUNE_GLOW', smoothTag: 'faceF', tris: 250 },
    ],
    socketPreset: [{ socket: 'BackSocket', offset: [0, -0.06, -0.06], rotationDeg: [5, 0, 0], scale: 1 }],
    budget: { desktop: { tris: 1550, verts: 1000, meshes: 3 }, mobile: { tris: 800, verts: 550, meshes: 2 } },
    auraSource: 'cape_mage_abyss', emissive: 0.45,
  },
];

// ---------- 내부 유틸 (descriptor 스냅샷: getter 호출 없음) ----------

const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

// 접근자 속성은 읽지 않고 undefined 로, 데이터 속성만 복사한다.
// 순환 참조는 null 로 끊는다. 배열 빈 슬롯은 undefined 로 남긴다.
function dataSnapshot(v, seen = new WeakMap()) {
  if (v === null || typeof v !== 'object') return v;
  if (seen.has(v)) return null;
  if (Array.isArray(v)) {
    const out = new Array(v.length);
    seen.set(v, out);
    for (let i = 0; i < v.length; i++) {
      let d;
      try { d = Object.getOwnPropertyDescriptor(v, i); } catch { return null; }
      out[i] = d && 'value' in d ? dataSnapshot(d.value, seen) : undefined;
    }
    return out;
  }
  const out = {};
  seen.set(v, out);
  let keys;
  try { keys = Object.keys(v); } catch { return null; }
  for (const k of keys) {
    let d;
    try { d = Object.getOwnPropertyDescriptor(v, k); } catch { return null; }
    Object.defineProperty(out, k, {
      value: d && 'value' in d ? dataSnapshot(d.value, seen) : undefined,
      enumerable: true, writable: true, configurable: true,
    });
  }
  return out;
}

function deepFreeze(v) {
  if (v !== null && typeof v === 'object') {
    for (const k of Object.keys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
}

function cloneFrozen(v) {
  return deepFreeze(dataSnapshot(v));
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function isFiniteIn(v, min, max) {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

function isIntIn(v, min, max) {
  return Number.isInteger(v) && v >= min && v <= max;
}

function checkKeys(obj, allowed, prefix, errors) {
  for (const k of Object.keys(obj)) {
    if (BAD_KEYS.has(k)) errors.push(`${prefix}:bad-key:${k}`);
    else if (!allowed.includes(k)) errors.push(`${prefix}:unknown-key:${k}`);
  }
}

function validateVec3(v, prefix, errors, absMax) {
  if (!Array.isArray(v) || v.length !== 3) { errors.push(`${prefix}:not-vec3`); return; }
  for (let i = 0; i < 3; i++) {
    if (!isFiniteIn(v[i], -absMax, absMax)) errors.push(`${prefix}:bad-component-${i}`);
  }
}

const ITEM_KEYS = [
  'id', 'kind', 'classId', 'rarity', 'nameKo', 'nameEn', 'itemLv',
  'stats', 'parts', 'socketPreset', 'budget', 'auraSource', 'emissive',
];

// 아이템 1종 검증. 입력은 스냅샷으로만 읽는다. 반환 {ok, errors}.
export function validateItem(raw) {
  const errors = [];
  const item = dataSnapshot(raw);
  if (!isPlainObject(item)) return { ok: false, errors: ['item:not-plain-object'] };
  checkKeys(item, ITEM_KEYS, 'item', errors);

  if (!isNonEmptyString(item.id)) errors.push('id:invalid');
  const kindDef = typeof item.kind === 'string' && Object.hasOwn(ARMOR_KINDS, item.kind)
    ? ARMOR_KINDS[item.kind] : null;
  if (!kindDef) errors.push('kind:unknown');
  if (item.classId === 'archer') errors.push('classId:archer-is-pack-id-use-ranger');
  else if (FUTURE_CLASS_IDS.includes(item.classId)) errors.push('classId:future-class-not-in-current-pack');
  else if (!MAIN_CLASS_IDS.includes(item.classId)) errors.push('classId:unknown');
  if (!RARITIES.includes(item.rarity)) errors.push('rarity:unknown');
  if (!isNonEmptyString(item.nameKo)) errors.push('nameKo:invalid');
  if (!isNonEmptyString(item.nameEn)) errors.push('nameEn:invalid');
  if (!isIntIn(item.itemLv, 1, ARMOR_LIMITS.itemLvMax)) errors.push('itemLv:invalid');
  if (!isNonEmptyString(item.auraSource)) errors.push('auraSource:invalid');
  if (!isFiniteIn(item.emissive, 0, ARMOR_LIMITS.emissiveMax)) errors.push('emissive:invalid');

  // 스탯: 종류별 허용 키만, 유한·상한 내.
  if (!isPlainObject(item.stats) || Object.keys(item.stats).length === 0) {
    errors.push('stats:invalid');
  } else {
    for (const k of Object.keys(item.stats)) {
      if (BAD_KEYS.has(k)) errors.push(`stats:bad-key:${k}`);
      else if (kindDef && !kindDef.statKeys.includes(k)) errors.push(`stats:not-allowed-for-kind:${k}`);
      else if (!isFiniteIn(item.stats[k], 0, ARMOR_LIMITS.statMax)) errors.push(`stats:bad-value:${k}`);
    }
  }

  // 파츠: 밀집 배열, 중복 partId 금지, tris 합 = desktop tris.
  let partsTris = 0;
  if (!Array.isArray(item.parts) || item.parts.length === 0) {
    errors.push('parts:invalid');
  } else {
    const seenParts = new Set();
    for (let i = 0; i < item.parts.length; i++) {
      const p = item.parts[i];
      if (!isPlainObject(p)) { errors.push(`parts:bad-entry-${i}`); continue; }
      checkKeys(p, ['partId', 'stdCode', 'smoothTag', 'tris'], `parts[${i}]`, errors);
      if (!isNonEmptyString(p.partId)) errors.push(`parts[${i}]:partId-invalid`);
      else if (seenParts.has(p.partId)) errors.push(`parts:duplicate:${p.partId}`);
      else seenParts.add(p.partId);
      if (!STD_CODES.includes(p.stdCode)) errors.push(`parts[${i}]:stdCode-unknown`);
      if (!SMOOTH_TAGS.includes(p.smoothTag)) errors.push(`parts[${i}]:smoothTag-unknown`);
      if (!isIntIn(p.tris, 1, ARMOR_LIMITS.desktopTris)) errors.push(`parts[${i}]:tris-invalid`);
      else partsTris += p.tris;
    }
  }

  // 소켓 프리셋: 종류 규격 소켓과 정확히 일치(순서 무관, 중복 금지).
  if (!Array.isArray(item.socketPreset) || item.socketPreset.length === 0) {
    errors.push('socketPreset:invalid');
  } else {
    const got = [];
    for (let i = 0; i < item.socketPreset.length; i++) {
      const s = item.socketPreset[i];
      if (!isPlainObject(s)) { errors.push(`socketPreset:bad-entry-${i}`); continue; }
      checkKeys(s, ['socket', 'offset', 'rotationDeg', 'scale'], `socketPreset[${i}]`, errors);
      if (!isNonEmptyString(s.socket)) errors.push(`socketPreset[${i}]:socket-invalid`);
      else got.push(s.socket);
      validateVec3(s.offset, `socketPreset[${i}].offset`, errors, 1);
      validateVec3(s.rotationDeg, `socketPreset[${i}].rotationDeg`, errors, 180);
      if (!isFiniteIn(s.scale, 0.5, 2)) errors.push(`socketPreset[${i}]:scale-invalid`);
    }
    if (kindDef) {
      const want = [...kindDef.sockets].sort();
      const have = [...got].sort();
      if (want.length !== have.length || want.some((w, i) => w !== have[i])) {
        errors.push('socketPreset:socket-mismatch-for-kind');
      }
    }
  }

  // 예산: 상한 + 모바일<=데스크톱 + 파츠 합 일치.
  const b = item.budget;
  if (!isPlainObject(b) || !isPlainObject(b.desktop) || !isPlainObject(b.mobile)) {
    errors.push('budget:invalid');
  } else {
    checkKeys(b, ['desktop', 'mobile'], 'budget', errors);
    for (const tier of ['desktop', 'mobile']) {
      checkKeys(b[tier], ['tris', 'verts', 'meshes'], `budget.${tier}`, errors);
      const cap = tier === 'desktop'
        ? { tris: ARMOR_LIMITS.desktopTris, verts: ARMOR_LIMITS.desktopVerts, meshes: ARMOR_LIMITS.desktopMeshes }
        : { tris: ARMOR_LIMITS.mobileTris, verts: ARMOR_LIMITS.mobileVerts, meshes: ARMOR_LIMITS.mobileMeshes };
      for (const k of ['tris', 'verts', 'meshes']) {
        if (!isIntIn(b[tier][k], 1, cap[k])) errors.push(`budget.${tier}.${k}:over-cap-or-invalid`);
      }
    }
    for (const k of ['tris', 'verts', 'meshes']) {
      if (Number.isInteger(b.desktop[k]) && Number.isInteger(b.mobile[k])
        && b.mobile[k] > b.desktop[k]) errors.push(`budget:mobile-over-desktop:${k}`);
    }
    if (partsTris > 0 && Number.isInteger(b.desktop.tris) && partsTris !== b.desktop.tris) {
      errors.push('budget:parts-tris-mismatch');
    }
  }

  return { ok: errors.length === 0, errors };
}

// 카탈로그 검증: 중복 id/auraSource, 직업당 2종·총 8종 구성까지 본다.
export function validateCatalog(raw) {
  const errors = [];
  const list = dataSnapshot(raw);
  if (!Array.isArray(list)) return { ok: false, errors: ['catalog:not-array'] };
  const ids = new Set();
  const auras = new Set();
  const perClass = new Map(MAIN_CLASS_IDS.map((c) => [c, 0]));
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!isPlainObject(item)) { errors.push(`catalog:bad-entry-${i}`); continue; }
    const r = validateItem(item);
    for (const e of r.errors) errors.push(`catalog[${i}]:${e}`);
    if (isNonEmptyString(item.id)) {
      if (ids.has(item.id)) errors.push(`catalog:duplicate-id:${item.id}`);
      ids.add(item.id);
    }
    if (isNonEmptyString(item.auraSource)) {
      if (auras.has(item.auraSource)) errors.push(`catalog:duplicate-aura:${item.auraSource}`);
      auras.add(item.auraSource);
    }
    if (perClass.has(item.classId)) perClass.set(item.classId, perClass.get(item.classId) + 1);
  }
  if (list.length !== 8) errors.push(`catalog:count-not-8:${list.length}`);
  for (const [c, n] of perClass) if (n !== 2) errors.push(`catalog:class-count:${c}:${n}`);
  return { ok: errors.length === 0, errors };
}

const BY_ID = new Map(ITEM_DEFS.map((d) => [d.id, d]));

export function listArmorPack6() {
  return cloneFrozen(ITEM_DEFS);
}

export function getArmorItem(id) {
  if (!isNonEmptyString(id) || !BY_ID.has(id)) return null;
  return cloneFrozen(BY_ID.get(id));
}

export function listByClass(classId) {
  if (!MAIN_CLASS_IDS.includes(classId)) return null;
  return cloneFrozen(ITEM_DEFS.filter((d) => d.classId === classId));
}

// 장착 조합 검증: 본편 직업 ID + 아이템 id 배열.
// 같은 장착 칸(OO1) 중복, 직업 불일치, 중복 아이템, sparse 거부.
export function validateLoadout(rawClassId, rawItemIds) {
  const errors = [];
  const classId = dataSnapshot(rawClassId);
  const itemIds = dataSnapshot(rawItemIds);
  if (classId === 'archer') errors.push('classId:archer-is-pack-id-use-ranger');
  else if (FUTURE_CLASS_IDS.includes(classId)) errors.push('classId:future-class-not-in-current-pack');
  else if (!MAIN_CLASS_IDS.includes(classId)) errors.push('classId:unknown');
  if (!Array.isArray(itemIds)) {
    errors.push('itemIds:not-array');
    return { ok: false, errors };
  }
  const seenIds = new Set();
  const seenSlots = new Set();
  const equipped = [];
  for (let i = 0; i < itemIds.length; i++) {
    const id = itemIds[i];
    if (!isNonEmptyString(id)) { errors.push(`itemIds:bad-entry-${i}`); continue; }
    if (seenIds.has(id)) { errors.push(`loadout:duplicate-item:${id}`); continue; }
    seenIds.add(id);
    const def = BY_ID.get(id);
    if (!def) { errors.push(`loadout:unknown-item:${id}`); continue; }
    if (MAIN_CLASS_IDS.includes(classId) && def.classId !== classId) {
      errors.push(`loadout:class-mismatch:${id}`);
      continue;
    }
    const slot = ARMOR_KINDS[def.kind].equipSlot;
    if (seenSlots.has(slot)) { errors.push(`loadout:slot-conflict:${slot}`); continue; }
    seenSlots.add(slot);
    equipped.push({ itemId: id, kind: def.kind, equipSlot: slot });
  }
  return { ok: errors.length === 0, errors, equipped: cloneFrozen(equipped) };
}

// 장착 계획: 검증 통과 시 소켓 프리셋까지 포함한 계획, 아니면 null.
export function planEquip(rawClassId, rawItemIds) {
  const v = validateLoadout(rawClassId, rawItemIds);
  if (!v.ok) return null;
  const plan = v.equipped.map((e) => {
    const def = BY_ID.get(e.itemId);
    return {
      itemId: e.itemId, kind: e.kind, equipSlot: e.equipSlot,
      socketPreset: dataSnapshot(def.socketPreset),
      socketProposed: ARMOR_KINDS[def.kind].socketProposed,
    };
  });
  return cloneFrozen({ classId: rawClassId, plan });
}
