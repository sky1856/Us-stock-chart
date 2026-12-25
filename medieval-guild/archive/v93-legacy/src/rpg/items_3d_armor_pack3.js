// items_3d_armor_pack3.js — MM2: 《다크 솔트》 방어구 팩 3 (MUSE)
// 신규 방어구·투구·망토 8종(판금·사슬·가죽·비술 로브 각 2종) 데이터 +
// v4.3 STD 재질 코드 연동 3D 파츠 정의만 제공한다.
// 순수 ES module: DOM·난수·타이머·네트워크 없음, 결정론 동작.
// 재질은 v4.3 STD 코드 문자열로만 참조한다. PBR 수치는 복제하지 않으며
// 입력에 섞이면 검증기가 거부한다(단일 출처 = 엔진 STD).
// mm3_* 가 아닌 mm2_* id 는 본편/뷰어 실제 등록 id 가 아니므로 전 품목
// preview:true, mainVerified:false 다. 실제 로드/렌더/장착/판정 미검증.
// 모든 숫자는 테스트 가설이다.

export const PACK_ID = 'mm2_armor_pack3';
export const ENGINE_VERSION = '4.3';
export const VERIFICATION_LEVELS = Object.freeze({
  dataDefinitionChecked: true, assetPresentAtBase: false,
  loadVerified: false, equipVerified: false,
  judgementVerified: false, renderVerified: false,
});
export const NUMBERS_ARE_HYPOTHESES = true;

// v4.3 STD 재질 코드 8종 — 문자열 참조만 허용.
export const STD_CODES = Object.freeze([
  'STEEL_BLADE', 'DARK_IRON', 'GOLD_TRIM', 'WET_COBBLE',
  'ANCIENT_STONE', 'PINE_WOOD', 'RUNE_GLOW', 'MOSS',
]);
// 가죽/천 전용 STD 코드가 없어 프록시로 표기한다(실제 재질 아님).
export const MATERIAL_PROXY_NOTE = 'leather_cloth_use_proxy_std_code_until_dedicated_code';

export const CATEGORIES = Object.freeze(['chest', 'helmet', 'cloak']);
export const MATERIAL_CLASSES = Object.freeze(['plate', 'chain', 'leather', 'arcane_robe']);
// 카테고리 → 허용 앵커. 투구만 엔진 5소켓 중 HelmetSocket 을 쓰고,
// 흉갑/망토는 소켓이 없어 관절 앵커 프리뷰로만 표기한다(fail-closed).
export const CATEGORY_ANCHORS = Object.freeze({
  chest: Object.freeze({ socket: null, anchorJoint: 'Chest', scope: 'joint_anchor_preview' }),
  helmet: Object.freeze({ socket: 'HelmetSocket', anchorJoint: 'Head', scope: 'engine_socket' }),
  cloak: Object.freeze({ socket: null, anchorJoint: 'Back', scope: 'joint_anchor_preview' }),
});
export const SMOOTH_TAGS = Object.freeze([
  'helmetDome', 'hood', 'pauldron', 'robe', 'face', 'faceF',
]);
export const TRIANGLE_BUDGETS = Object.freeze({
  chest: 2600, helmet: 1800, cloak: 1600, packTotal: 16000,
});
export const GLOW_DEDUPE_POLICY = Object.freeze({
  sourceTagRequired: true, sourceTagPattern: 'mm2:<item_id>:glow',
  duplicateSelection: 'count_once', sharedTagAcrossItems: 'reject',
});

// 파츠: [이름, STD코드, tris, 스무딩태그|null, 발광여부]
function item(id, nameKo, nameEn, category, materialClass, grade, parts, mobileRatio) {
  const desktopTris = parts.reduce((n, p) => n + p[2], 0);
  const glow = parts.some((p) => p[4]);
  return Object.freeze({
    id, nameKo, nameEn, category, materialClass, grade,
    socket: CATEGORY_ANCHORS[category].socket,
    anchorJoint: CATEGORY_ANCHORS[category].anchorJoint,
    scope: CATEGORY_ANCHORS[category].scope,
    preview: true, mainVerified: false, renderVerified: false,
    floorOrigin: Object.freeze({ minY: 0, previewOrigin: 'floor_center' }),
    desktopTris, mobileTris: Math.floor(desktopTris * mobileRatio),
    glowSourceTag: glow ? `mm2:${id}:glow` : null,
    parts: Object.freeze(parts.map(([name, stdCode, tris, smoothTag, isGlow]) => Object.freeze({
      name, stdCode, tris, smoothTag, glow: isGlow === true,
      anisotropic: stdCode === 'STEEL_BLADE' || stdCode === 'DARK_IRON' || stdCode === 'GOLD_TRIM',
    }))),
  });
}

export const ITEMS = Object.freeze([
  item('mm2_azgorath_plate_chest', '아즈고라스 판금 흉갑', 'Azgorath Plate Cuirass', 'chest', 'plate', 'legendary', [
    ['cuirass_shell', 'STEEL_BLADE', 1200, null, false],
    ['gold_trim_rim', 'GOLD_TRIM', 320, null, false],
    ['pauldron_left', 'DARK_IRON', 420, 'pauldron', false],
    ['pauldron_right', 'DARK_IRON', 420, 'pauldron', false],
    ['core_rune', 'RUNE_GLOW', 120, null, true],
  ], 0.55),
  item('mm2_abyss_knight_helm', '심연 기사 투구', 'Abyss Knight Helm', 'helmet', 'plate', 'epic', [
    ['helm_dome', 'DARK_IRON', 760, 'helmetDome', false],
    ['visor_slit', 'STEEL_BLADE', 180, 'faceF', false],
    ['horn_left', 'ANCIENT_STONE', 220, null, false],
    ['horn_right', 'ANCIENT_STONE', 220, null, false],
    ['eye_rune', 'RUNE_GLOW', 80, null, true],
  ], 0.6),
  item('mm2_silver_chainmail', '은사슬 갑옷', 'Silver Chainmail', 'chest', 'chain', 'rare', [
    ['mail_torso', 'STEEL_BLADE', 980, 'robe', false],
    ['mail_sleeves', 'STEEL_BLADE', 520, null, false],
    ['leather_belt_proxy', 'PINE_WOOD', 160, null, false],
    ['clasp', 'GOLD_TRIM', 90, null, false],
  ], 0.5),
  item('mm2_chain_coif', '사슬 두건', 'Chain Coif', 'helmet', 'chain', 'rare', [
    ['coif_hood', 'DARK_IRON', 640, 'hood', false],
    ['face_opening_rim', 'STEEL_BLADE', 140, 'face', false],
    ['shoulder_drape', 'DARK_IRON', 380, 'robe', false],
  ], 0.55),
  item('mm2_shadow_leather_armor', '그림자 가죽 갑옷', 'Shadow Leather Armor', 'chest', 'leather', 'epic', [
    ['leather_torso_proxy', 'PINE_WOOD', 720, 'robe', false],
    ['studded_straps', 'DARK_IRON', 260, null, false],
    ['moss_camo_patch', 'MOSS', 180, null, false],
    ['buckles', 'GOLD_TRIM', 110, null, false],
  ], 0.55),
  item('mm2_night_raven_cloak', '밤까마귀 망토', 'Night Raven Cloak', 'cloak', 'leather', 'epic', [
    ['cloak_cloth_proxy', 'PINE_WOOD', 860, 'robe', false],
    ['feather_collar', 'MOSS', 300, 'hood', false],
    ['raven_clasp', 'DARK_IRON', 120, null, false],
  ], 0.5),
  item('mm2_arcane_robe', '비술 로브', 'Arcane Robe', 'chest', 'arcane_robe', 'legendary', [
    ['robe_body_proxy', 'WET_COBBLE', 900, 'robe', false],
    ['rune_hem', 'RUNE_GLOW', 240, null, true],
    ['gold_sash', 'GOLD_TRIM', 180, null, false],
    ['shoulder_mantle', 'ANCIENT_STONE', 340, 'pauldron', false],
  ], 0.55),
  item('mm2_rune_cloak', '룬 망토', 'Rune Cloak', 'cloak', 'arcane_robe', 'legendary', [
    ['cloak_body_proxy', 'WET_COBBLE', 820, 'robe', false],
    ['rune_circle', 'RUNE_GLOW', 260, null, true],
    ['hood_rim', 'GOLD_TRIM', 150, 'hood', false],
  ], 0.5),
]);

// ------------------------------------------------------------ 검증 (fail-closed)
const POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const FORBIDDEN_PBR_KEYS = new Set(['roughness', 'metalness', 'wetMask', 'aoStrength', 'rimPower', 'pbr']);
const ID_PATTERN = /^mm2_[a-z][a-z0-9_]{2,60}$/;
const ITEM_KEYS = new Set(['id', 'nameKo', 'nameEn', 'category', 'materialClass', 'grade', 'socket',
  'anchorJoint', 'scope', 'preview', 'mainVerified', 'renderVerified', 'floorOrigin',
  'desktopTris', 'mobileTris', 'glowSourceTag', 'parts']);
const PART_KEYS = new Set(['name', 'stdCode', 'tris', 'smoothTag', 'glow', 'anisotropic']);

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  try { const p = Object.getPrototypeOf(v); return p === Object.prototype || p === null; }
  catch { return false; }
}
// 오염/접근자/심볼/비열거 키가 있으면 null.
function plainEntries(v) {
  if (!isPlainObject(v)) return null;
  try {
    if (Object.getOwnPropertySymbols(v).length > 0) return null;
    const names = Object.getOwnPropertyNames(v);
    if (names.length !== Object.keys(v).length) return null;
    const map = new Map();
    for (const k of names) {
      if (POLLUTION_KEYS.has(k) || FORBIDDEN_PBR_KEYS.has(k)) return null;
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !('value' in d)) return null;
      map.set(k, d.value);
    }
    return map;
  } catch { return null; }
}
function isDenseArray(v) {
  return denseArrayValues(v) !== null;
}
// 접근자 원소는 읽지 않는다(getter 미호출). 희소/접근자/오염이면 null.
function denseArrayValues(v) {
  if (!Array.isArray(v)) return null;
  try {
    if (Object.getOwnPropertySymbols(v).length > 0) return null;
    const out = [];
    for (let i = 0; i < v.length; i += 1) {
      const d = Object.getOwnPropertyDescriptor(v, String(i));
      if (!d || !('value' in d)) return null;
      out.push(d.value);
    }
    return out;
  } catch { return null; }
}
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);

export function validateItem(def) {
  const errors = [];
  const e = plainEntries(def);
  if (!e) return { ok: false, errors: ['item:not-plain-object-or-polluted'] };
  for (const k of e.keys()) if (!ITEM_KEYS.has(k)) errors.push(`item:unknown-key:${k}`);
  const id = e.get('id');
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) errors.push('item:bad-id');
  if (typeof e.get('nameKo') !== 'string' || !e.get('nameKo')) errors.push('item:bad-nameKo');
  if (typeof e.get('nameEn') !== 'string' || !e.get('nameEn')) errors.push('item:bad-nameEn');
  const category = e.get('category');
  if (!CATEGORIES.includes(category)) errors.push('item:bad-category');
  if (!MATERIAL_CLASSES.includes(e.get('materialClass'))) errors.push('item:bad-materialClass');
  if (CATEGORIES.includes(category)) {
    const anchor = CATEGORY_ANCHORS[category];
    if (e.get('socket') !== anchor.socket) errors.push('item:socket-mismatch');
    if (e.get('anchorJoint') !== anchor.anchorJoint) errors.push('item:anchor-mismatch');
    if (e.get('scope') !== anchor.scope) errors.push('item:scope-mismatch');
  }
  if (e.get('preview') !== true || e.get('mainVerified') !== false || e.get('renderVerified') !== false) {
    errors.push('item:preview-flags-required');
  }
  const fo = plainEntries(e.get('floorOrigin'));
  if (!fo || fo.get('minY') !== 0 || fo.get('previewOrigin') !== 'floor_center') errors.push('item:bad-floorOrigin');
  const desktop = e.get('desktopTris'); const mobile = e.get('mobileTris');
  if (!isFiniteNum(desktop) || desktop <= 0 || !Number.isInteger(desktop)) errors.push('item:bad-desktopTris');
  if (!isFiniteNum(mobile) || mobile <= 0 || !Number.isInteger(mobile)) errors.push('item:bad-mobileTris');
  if (isFiniteNum(desktop) && isFiniteNum(mobile) && mobile > desktop) errors.push('item:mobile-exceeds-desktop');
  if (CATEGORIES.includes(category) && isFiniteNum(desktop) && desktop > TRIANGLE_BUDGETS[category]) {
    errors.push('item:over-category-budget');
  }
  const partValues = denseArrayValues(e.get('parts'));
  let partsTris = 0; let hasGlow = false;
  if (!partValues || partValues.length === 0) {
    errors.push('item:parts-not-dense-nonempty-array');
  } else {
    const seenNames = new Set();
    for (const part of partValues) {
      const pe = plainEntries(part);
      if (!pe) { errors.push('part:not-plain-object-or-polluted'); continue; }
      for (const k of pe.keys()) if (!PART_KEYS.has(k)) errors.push(`part:unknown-key:${k}`);
      const name = pe.get('name');
      if (typeof name !== 'string' || !name || seenNames.has(name)) errors.push('part:bad-or-duplicate-name');
      seenNames.add(name);
      if (!STD_CODES.includes(pe.get('stdCode'))) errors.push('part:unknown-stdCode');
      const tris = pe.get('tris');
      if (!isFiniteNum(tris) || tris <= 0 || !Number.isInteger(tris)) errors.push('part:bad-tris');
      else partsTris += tris;
      const tag = pe.get('smoothTag');
      if (tag !== null && !SMOOTH_TAGS.includes(tag)) errors.push('part:unknown-smoothTag');
      if (typeof pe.get('glow') !== 'boolean') errors.push('part:bad-glow');
      if (pe.get('glow') === true) {
        hasGlow = true;
        if (pe.get('stdCode') !== 'RUNE_GLOW') errors.push('part:glow-must-be-rune-glow');
      }
      const metal = ['STEEL_BLADE', 'DARK_IRON', 'GOLD_TRIM'].includes(pe.get('stdCode'));
      if (pe.get('anisotropic') !== metal) errors.push('part:anisotropic-mismatch');
    }
  }
  if (isFiniteNum(desktop) && partsTris > 0 && partsTris !== desktop) errors.push('item:parts-tris-sum-mismatch');
  const tag = e.get('glowSourceTag');
  // 유효한 문자열 ID일 때만 발광 키를 만든다(Symbol 등 비문자열 id 예외 방지).
  const idValid = typeof id === 'string' && ID_PATTERN.test(id);
  if (hasGlow && (!idValid || tag !== `mm2:${id}:glow`)) errors.push('item:glow-tag-required');
  if (!hasGlow && tag !== null) errors.push('item:glow-tag-without-glow');
  return { ok: errors.length === 0, errors };
}

export function validatePack(items = ITEMS) {
  const errors = [];
  const itemValues = denseArrayValues(items);
  if (!itemValues || itemValues.length === 0) {
    return { ok: false, errors: ['pack:not-dense-nonempty-array'], totalDesktopTris: 0, totalMobileTris: 0 };
  }
  const ids = new Set(); const tags = new Set();
  let totalDesktopTris = 0; let totalMobileTris = 0;
  for (const def of itemValues) {
    const r = validateItem(def);
    if (!r.ok) errors.push(...r.errors);
    // 거부된(접근자 포함) 항목은 속성을 다시 읽지 않는다.
    // 값은 descriptor 기반 plainEntries 맵에서만 가져온다(getter 미호출).
    const e = plainEntries(def);
    if (!e) continue;
    const id = e.get('id');
    if (typeof id === 'string') {
      if (ids.has(id)) errors.push('pack:duplicate-id');
      ids.add(id);
    }
    const glowTag = e.get('glowSourceTag');
    if (typeof glowTag === 'string') {
      if (tags.has(glowTag)) errors.push('pack:duplicate-glow-tag');
      tags.add(glowTag);
    }
    if (isFiniteNum(e.get('desktopTris'))) totalDesktopTris += e.get('desktopTris');
    if (isFiniteNum(e.get('mobileTris'))) totalMobileTris += e.get('mobileTris');
  }
  if (totalDesktopTris > TRIANGLE_BUDGETS.packTotal) errors.push('pack:over-total-budget');
  if (totalMobileTris > totalDesktopTris) errors.push('pack:mobile-exceeds-desktop');
  return { ok: errors.length === 0, errors, totalDesktopTris, totalMobileTris };
}

export function listItems() {
  return { ok: true, packId: PACK_ID, items: ITEMS, verification: VERIFICATION_LEVELS };
}
export function resolveItem(id) {
  if (typeof id !== 'string' || POLLUTION_KEYS.has(id)) return { ok: false, errors: ['resolve:bad-id'] };
  const found = ITEMS.find((i) => i.id === id);
  return found ? { ok: true, item: found } : { ok: false, errors: ['resolve:unknown-id'] };
}
export function collectGlowSources(ids) {
  const idValues = denseArrayValues(ids);
  if (!idValues) return { ok: false, errors: ['glow:ids-not-dense-array'], sources: [] };
  const sources = new Set();
  for (const id of idValues) {
    const r = resolveItem(id);
    if (!r.ok) return { ok: false, errors: r.errors, sources: [] };
    if (r.item.glowSourceTag) sources.add(r.item.glowSourceTag);
  }
  return { ok: true, sources: [...sources] };
}
export function packSummary() {
  const v = validatePack();
  return {
    ok: v.ok, packId: PACK_ID, count: ITEMS.length,
    totalDesktopTris: v.totalDesktopTris, totalMobileTris: v.totalMobileTris,
    renderVerified: false, verification: VERIFICATION_LEVELS,
    numbersAreHypotheses: NUMBERS_ARE_HYPOTHESES,
  };
}
