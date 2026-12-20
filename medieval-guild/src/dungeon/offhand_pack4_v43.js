// offhand_pack4_v43.js — NN2: 《다크 솔트》 4직업 보조무기·방패 팩 4 (MUSE)
// 전사·성기사 방패, 궁수 마법 화살통, 마법사 아케인 오브·마도서 8종 데이터 +
// 손/소켓 조합 검증만 제공한다. 순수 ES module: DOM·난수·타이머·네트워크 없음.
// 재질은 v4.3 STD 코드 문자열 참조만. PBR 수치 복제 금지(입력 시 거부).
// nn2_* id 는 본편/뷰어 실제 등록 id 가 아니므로 전 품목 preview:true,
// mainVerified:false. 실제 로드/렌더/장착/판정 미검증. 숫자는 테스트 가설.

export const PACK_ID = 'nn2_offhand_pack4';
export const ENGINE_VERSION = '4.3';
export const VERIFICATION_LEVELS = Object.freeze({
  dataDefinitionChecked: true, assetPresentAtBase: false,
  loadVerified: false, equipVerified: false,
  judgementVerified: false, renderVerified: false,
});
export const NUMBERS_ARE_HYPOTHESES = true;

export const STD_CODES = Object.freeze([
  'STEEL_BLADE', 'DARK_IRON', 'GOLD_TRIM', 'WET_COBBLE',
  'ANCIENT_STONE', 'PINE_WOOD', 'RUNE_GLOW', 'MOSS',
]);
export const CLASSES = Object.freeze(['warrior', 'paladin', 'archer', 'mage']);
export const CATEGORIES = Object.freeze(['shield', 'quiver', 'orb', 'tome']);
export const GRADES = Object.freeze(['rare', 'epic', 'legendary']);

// 카테고리 → 직업·손·소켓 규약. 방패만 엔진 L_ShieldSocket 을 쓰고,
// 오브/마도서는 왼손 관절 앵커 프리뷰, 화살통은 등 앵커(손 점유 없음).
export const CATEGORY_RULES = Object.freeze({
  shield: Object.freeze({ classes: Object.freeze(['warrior', 'paladin']), hand: 'left', socket: 'L_ShieldSocket', anchorJoint: 'LeftHand', scope: 'engine_socket', occupiesHand: true }),
  quiver: Object.freeze({ classes: Object.freeze(['archer']), hand: 'back', socket: null, anchorJoint: 'Back', scope: 'joint_anchor_preview', occupiesHand: false }),
  orb: Object.freeze({ classes: Object.freeze(['mage']), hand: 'left', socket: null, anchorJoint: 'LeftHand', scope: 'joint_anchor_preview', occupiesHand: true }),
  tome: Object.freeze({ classes: Object.freeze(['mage']), hand: 'left', socket: null, anchorJoint: 'LeftHand', scope: 'joint_anchor_preview', occupiesHand: true }),
});
export const SMOOTH_TAGS = Object.freeze(['pauldron', 'hood', 'robe', 'face', 'faceF', 'helmetDome']);
export const TRIANGLE_BUDGETS = Object.freeze({ shield: 2200, quiver: 1400, orb: 1200, tome: 1400, packTotal: 14000 });
export const GLOW_DEDUPE_POLICY = Object.freeze({
  sourceTagRequired: true, sourceTagPattern: 'nn2:<item_id>:glow',
  duplicateSelection: 'count_once', sharedTagAcrossItems: 'reject',
});
// 주무기 손 규약: 양손 주무기는 손 점유 보조무기(방패/오브/마도서)와 공존 불가.
// 화살통은 등 슬롯이라 양손 활과 공존 가능.
export const MAIN_HAND_KINDS = Object.freeze(['one_handed', 'two_handed', 'bow_two_handed', 'none']);

function item(id, nameKo, nameEn, category, classId, grade, parts, mobileRatio) {
  const rule = CATEGORY_RULES[category];
  const desktopTris = parts.reduce((n, p) => n + p[2], 0);
  const glow = parts.some((p) => p[4]);
  return Object.freeze({
    id, nameKo, nameEn, category, classId, grade,
    hand: rule.hand, socket: rule.socket, anchorJoint: rule.anchorJoint,
    scope: rule.scope, occupiesHand: rule.occupiesHand,
    preview: true, mainVerified: false, renderVerified: false,
    floorOrigin: Object.freeze({ minY: 0, previewOrigin: 'floor_center' }),
    desktopTris, mobileTris: Math.floor(desktopTris * mobileRatio),
    glowSourceTag: glow ? `nn2:${id}:glow` : null,
    parts: Object.freeze(parts.map(([name, stdCode, tris, smoothTag, isGlow]) => Object.freeze({
      name, stdCode, tris, smoothTag, glow: isGlow === true,
      anisotropic: stdCode === 'STEEL_BLADE' || stdCode === 'DARK_IRON' || stdCode === 'GOLD_TRIM',
    }))),
  });
}

export const ITEMS = Object.freeze([
  item('nn2_azgorath_war_shield', '아즈고라스 전쟁 방패', 'Azgorath War Shield', 'shield', 'warrior', 'legendary', [
    ['shield_face', 'DARK_IRON', 980, 'pauldron', false],
    ['steel_rim', 'STEEL_BLADE', 340, null, false],
    ['boss_spike', 'STEEL_BLADE', 220, null, false],
    ['core_rune', 'RUNE_GLOW', 110, null, true],
  ], 0.55),
  item('nn2_bulwark_of_abyss', '심연의 방벽', 'Bulwark of the Abyss', 'shield', 'warrior', 'epic', [
    ['tower_face', 'DARK_IRON', 1050, 'pauldron', false],
    ['stone_inlay', 'ANCIENT_STONE', 300, null, false],
    ['moss_edge', 'MOSS', 140, null, false],
  ], 0.5),
  item('nn2_dawn_paladin_shield', '새벽 성기사 방패', 'Dawn Paladin Shield', 'shield', 'paladin', 'legendary', [
    ['kite_face', 'STEEL_BLADE', 920, 'pauldron', false],
    ['gold_cross_trim', 'GOLD_TRIM', 360, null, false],
    ['dawn_rune', 'RUNE_GLOW', 130, null, true],
  ], 0.55),
  item('nn2_salt_oath_shield', '소금 맹세 방패', 'Salt Oath Shield', 'shield', 'paladin', 'epic', [
    ['round_face', 'STEEL_BLADE', 780, 'pauldron', false],
    ['salt_crust_rim', 'ANCIENT_STONE', 260, null, false],
    ['oath_band', 'GOLD_TRIM', 150, null, false],
  ], 0.55),
  item('nn2_frost_arrow_quiver', '서리 화살통', 'Frost Arrow Quiver', 'quiver', 'archer', 'epic', [
    ['quiver_body_proxy', 'PINE_WOOD', 620, 'robe', false],
    ['frost_arrow_shafts', 'STEEL_BLADE', 280, null, false],
    ['frost_rune_band', 'RUNE_GLOW', 90, null, true],
  ], 0.5),
  item('nn2_thornwood_quiver', '가시나무 화살통', 'Thornwood Quiver', 'quiver', 'archer', 'rare', [
    ['quiver_body_proxy', 'PINE_WOOD', 580, 'robe', false],
    ['thorn_studs', 'DARK_IRON', 160, null, false],
    ['moss_strap', 'MOSS', 120, null, false],
  ], 0.5),
  item('nn2_arcane_orb', '아케인 오브', 'Arcane Orb', 'orb', 'mage', 'legendary', [
    ['orb_core', 'RUNE_GLOW', 420, 'helmetDome', true],
    ['gold_orbit_ring', 'GOLD_TRIM', 300, null, false],
    ['dark_claw_mount', 'DARK_IRON', 240, null, false],
  ], 0.6),
  item('nn2_grimoire_of_salt', '소금의 마도서', 'Grimoire of Salt', 'tome', 'mage', 'epic', [
    ['tome_cover_proxy', 'WET_COBBLE', 560, 'robe', false],
    ['gold_corner_caps', 'GOLD_TRIM', 180, null, false],
    ['page_rune_glow', 'RUNE_GLOW', 140, null, true],
    ['chain_clasp', 'DARK_IRON', 110, null, false],
  ], 0.55),
]);

// ------------------------------------------------------------ 검증 (fail-closed)
const POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const FORBIDDEN_PBR_KEYS = new Set(['roughness', 'metalness', 'wetMask', 'aoStrength', 'rimPower', 'pbr']);
const ITEM_KEYS = new Set(['id', 'nameKo', 'nameEn', 'category', 'classId', 'grade', 'hand', 'socket',
  'anchorJoint', 'scope', 'occupiesHand', 'preview', 'mainVerified', 'renderVerified',
  'floorOrigin', 'desktopTris', 'mobileTris', 'glowSourceTag', 'parts']);
const PART_KEYS = new Set(['name', 'stdCode', 'tris', 'smoothTag', 'glow', 'anisotropic']);

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
function isDenseArray(v) {
  if (!Array.isArray(v)) return false;
  for (let i = 0; i < v.length; i += 1) if (!(i in v)) return false;
  return true;
}
function scanKeys(obj, allowed, errors, label) {
  for (const k of Object.keys(obj)) {
    if (POLLUTION_KEYS.has(k)) errors.push(`${label}:pollution-key:${k}`);
    else if (FORBIDDEN_PBR_KEYS.has(k)) errors.push(`${label}:pbr-key:${k}`);
    else if (!allowed.has(k)) errors.push(`${label}:unknown-key:${k}`);
  }
  if (Object.getOwnPropertySymbols(obj).length > 0) errors.push(`${label}:symbol-key`);
}
const isPosInt = (v) => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
const isNonEmptyStr = (v) => typeof v === 'string' && v.length > 0 && v.trim() === v;

export function validateItem(raw) {
  const errors = [];
  if (!isPlainObject(raw)) return { ok: false, errors: ['item:not-plain-object'] };
  scanKeys(raw, ITEM_KEYS, errors, 'item');
  if (!isNonEmptyStr(raw.id) || !/^nn2_[a-z0-9_]+$/.test(raw.id)) errors.push('item:bad-id');
  if (!isNonEmptyStr(raw.nameKo)) errors.push('item:bad-nameKo');
  if (!isNonEmptyStr(raw.nameEn)) errors.push('item:bad-nameEn');
  if (!CATEGORIES.includes(raw.category)) errors.push('item:bad-category');
  if (!CLASSES.includes(raw.classId)) errors.push('item:bad-class');
  if (!GRADES.includes(raw.grade)) errors.push('item:bad-grade');
  const rule = CATEGORY_RULES[raw.category];
  if (rule) {
    if (!rule.classes.includes(raw.classId)) errors.push('item:class-category-mismatch');
    if (raw.hand !== rule.hand) errors.push('item:hand-mismatch');
    if (raw.socket !== rule.socket) errors.push('item:socket-mismatch');
    if (raw.anchorJoint !== rule.anchorJoint) errors.push('item:anchor-mismatch');
    if (raw.scope !== rule.scope) errors.push('item:scope-mismatch');
    if (raw.occupiesHand !== rule.occupiesHand) errors.push('item:occupiesHand-mismatch');
  }
  if (raw.preview !== true) errors.push('item:preview-must-be-true');
  if (raw.mainVerified !== false) errors.push('item:mainVerified-must-be-false');
  if (raw.renderVerified !== false) errors.push('item:renderVerified-must-be-false');
  if (!isPlainObject(raw.floorOrigin) || raw.floorOrigin.minY !== 0
    || raw.floorOrigin.previewOrigin !== 'floor_center'
    || Object.keys(raw.floorOrigin).length !== 2) errors.push('item:bad-floorOrigin');
  if (!isPosInt(raw.desktopTris)) errors.push('item:bad-desktopTris');
  if (!isPosInt(raw.mobileTris)) errors.push('item:bad-mobileTris');
  if (isPosInt(raw.desktopTris) && isPosInt(raw.mobileTris) && raw.mobileTris > raw.desktopTris) {
    errors.push('item:mobile-gt-desktop');
  }
  if (rule && isPosInt(raw.desktopTris) && raw.desktopTris > TRIANGLE_BUDGETS[raw.category]) {
    errors.push('item:over-category-budget');
  }
  let partsTris = 0; let hasGlow = false;
  if (!isDenseArray(raw.parts) || raw.parts.length === 0) {
    errors.push('item:bad-parts');
  } else {
    const names = new Set();
    for (let i = 0; i < raw.parts.length; i += 1) {
      const p = raw.parts[i];
      if (!isPlainObject(p)) { errors.push(`part[${i}]:not-plain-object`); continue; }
      scanKeys(p, PART_KEYS, errors, `part[${i}]`);
      if (!isNonEmptyStr(p.name)) errors.push(`part[${i}]:bad-name`);
      else if (names.has(p.name)) errors.push(`part[${i}]:duplicate-name`);
      else names.add(p.name);
      if (!STD_CODES.includes(p.stdCode)) errors.push(`part[${i}]:bad-stdCode`);
      if (!isPosInt(p.tris)) errors.push(`part[${i}]:bad-tris`);
      else partsTris += p.tris;
      if (!(p.smoothTag === null || SMOOTH_TAGS.includes(p.smoothTag))) errors.push(`part[${i}]:bad-smoothTag`);
      if (typeof p.glow !== 'boolean') errors.push(`part[${i}]:bad-glow`);
      if (p.glow === true) {
        hasGlow = true;
        if (p.stdCode !== 'RUNE_GLOW') errors.push(`part[${i}]:glow-not-rune-glow`);
      }
      const expectAniso = p.stdCode === 'STEEL_BLADE' || p.stdCode === 'DARK_IRON' || p.stdCode === 'GOLD_TRIM';
      if (p.anisotropic !== expectAniso) errors.push(`part[${i}]:anisotropic-mismatch`);
    }
    if (!Number.isSafeInteger(partsTris)) errors.push('item:tris-overflow');
    else if (isPosInt(raw.desktopTris) && partsTris !== raw.desktopTris) errors.push('item:tris-sum-mismatch');
  }
  const expectTag = hasGlow && isNonEmptyStr(raw.id) ? `nn2:${raw.id}:glow` : null;
  if (raw.glowSourceTag !== expectTag) errors.push('item:glow-tag-mismatch');
  return { ok: errors.length === 0, errors };
}

export function validatePack(raw = ITEMS) {
  const errors = [];
  if (!isDenseArray(raw)) return { ok: false, errors: ['pack:not-dense-array'] };
  if (raw.length !== 8) errors.push('pack:must-be-8');
  const ids = new Set(); const glowTags = new Set(); let total = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const r = validateItem(raw[i]);
    if (!r.ok) errors.push(...r.errors.map((e) => `pack[${i}]:${e}`));
    if (isPlainObject(raw[i])) {
      if (ids.has(raw[i].id)) errors.push(`pack[${i}]:duplicate-id`);
      ids.add(raw[i].id);
      if (raw[i].glowSourceTag) {
        if (glowTags.has(raw[i].glowSourceTag)) errors.push(`pack[${i}]:shared-glow-tag`);
        glowTags.add(raw[i].glowSourceTag);
      }
      if (isPosInt(raw[i].desktopTris)) total += raw[i].desktopTris;
    }
  }
  for (const c of CLASSES) {
    if (raw.filter((x) => isPlainObject(x) && x.classId === c).length !== 2) errors.push(`pack:class-${c}-must-be-2`);
  }
  if (!Number.isSafeInteger(total) || total > TRIANGLE_BUDGETS.packTotal) errors.push('pack:over-total-budget');
  return { ok: errors.length === 0, errors };
}

export function listItems() {
  const v = validatePack();
  return v.ok ? { ok: true, items: ITEMS } : { ok: false, errors: v.errors, items: [] };
}
export function resolveItem(id) {
  if (!isNonEmptyStr(id) || POLLUTION_KEYS.has(id)) return { ok: false, errors: ['resolve:bad-id'], item: null };
  const found = ITEMS.find((x) => x.id === id);
  return found ? { ok: true, item: found } : { ok: false, errors: ['resolve:unknown-id'], item: null };
}
export function collectGlowSources(ids) {
  if (!isDenseArray(ids)) return { ok: false, errors: ['glow:not-dense-array'], sources: [] };
  const seen = new Set(); const sources = [];
  for (const id of ids) {
    const r = resolveItem(id);
    if (!r.ok) return { ok: false, errors: r.errors, sources: [] };
    if (r.item.glowSourceTag && !seen.has(r.item.glowSourceTag)) {
      seen.add(r.item.glowSourceTag); sources.push(r.item.glowSourceTag);
    }
  }
  return { ok: true, sources };
}

// 손/소켓 조합 검증: { classId, mainHandKind, offhandIds[] }
// - 직업 불일치, 손 점유 보조무기 2개 이상, 양손 주무기+손 점유 보조무기,
//   중복 선택, 알 수 없는 id, sparse/비배열, 오염 키는 전부 거부.
// - 화살통(등)은 양손 활과 공존 가능하나 궁수 전용.
export function validateCombo(raw) {
  const errors = [];
  if (!isPlainObject(raw)) return { ok: false, errors: ['combo:not-plain-object'] };
  scanKeys(raw, new Set(['classId', 'mainHandKind', 'offhandIds']), errors, 'combo');
  if (!CLASSES.includes(raw.classId)) errors.push('combo:bad-class');
  if (!MAIN_HAND_KINDS.includes(raw.mainHandKind)) errors.push('combo:bad-mainHandKind');
  if (!isDenseArray(raw.offhandIds)) {
    errors.push('combo:offhandIds-not-dense-array');
    return { ok: false, errors };
  }
  const seen = new Set(); let handOccupied = 0; const sockets = new Set();
  for (const id of raw.offhandIds) {
    if (seen.has(id)) { errors.push('combo:duplicate-offhand'); continue; }
    seen.add(id);
    const r = resolveItem(id);
    if (!r.ok) { errors.push('combo:unknown-offhand'); continue; }
    if (CLASSES.includes(raw.classId) && r.item.classId !== raw.classId) errors.push('combo:class-mismatch');
    if (r.item.occupiesHand) handOccupied += 1;
    if (r.item.socket) {
      if (sockets.has(r.item.socket)) errors.push('combo:socket-conflict');
      sockets.add(r.item.socket);
    }
  }
  if (handOccupied > 1) errors.push('combo:two-hand-offhands');
  const twoHanded = raw.mainHandKind === 'two_handed' || raw.mainHandKind === 'bow_two_handed';
  if (twoHanded && handOccupied > 0) errors.push('combo:two-handed-main-blocks-offhand');
  return { ok: errors.length === 0, errors };
}

export function packSummary() {
  const v = validatePack();
  return {
    ok: v.ok, packId: PACK_ID, count: ITEMS.length,
    desktopTris: ITEMS.reduce((n, x) => n + x.desktopTris, 0),
    mobileTris: ITEMS.reduce((n, x) => n + x.mobileTris, 0),
    renderVerified: false, mainVerified: false,
    verificationLevels: VERIFICATION_LEVELS,
  };
}
