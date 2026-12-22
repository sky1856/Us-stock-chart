// RR3 — 1막 영웅·동료 4직업 3D 투구·견갑·망토 실루엣 확장 파츠 (v4.4 규격 제안)
// 순수 ES module: DOM 없음, Math.random 없음, 입력→반환만. 오염 입력은 fail-closed 거부.
// 숫자는 전부 테스트 가설이며 본편 통합·실렌더·장착 판정·실기기 성능은 미검증이다.
// 소켓 이름은 제안 표기다: 본편 실제 소켓명과 대조해 매핑해야 하며, 이 모듈만으로
// 장착이 된다고 주장하지 않는다. 망토는 확장 칸(cape) 제안이며 저장 슬롯이 아니다.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'catalog-and-validation-tests-only',
  integration: 'not-verified-main-game-socket-names-need-mapping',
  render: 'not-verified-no-real-load-or-render',
  device: 'not-verified-no-real-device',
});

// 본편 현행 4직업. archer/assassin/paladin 등 별칭·향후 직업은 거부한다.
export const CLASS_IDS = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
export const PART_KINDS = Object.freeze(['helm', 'pauldron', 'cape']);
export const GRADES = Object.freeze(['common', 'rare', 'epic', 'legendary']);

// 등급별 스킨 태그 허용 목록. 전설 오라 태그는 legendary 에서만 허용한다.
export const GRADE_SKIN_TAGS = Object.freeze({
  common: Object.freeze(['skin_matte', 'skin_worn']),
  rare: Object.freeze(['skin_polished', 'skin_enamel']),
  epic: Object.freeze(['skin_rune_etched', 'skin_gilded']),
  legendary: Object.freeze(['skin_radiant', 'skin_void_touched']),
});
export const AURA_TAGS = Object.freeze([
  'aura_ember_crown', 'aura_star_mantle', 'aura_shadow_plume', 'aura_gale_wings',
]);

// 파츠 종류별 장착 칸·소켓 제안. 견갑은 chest 칸 점유 + 좌/우 소켓, 망토는 cape 확장 칸.
export const KIND_SOCKETS = Object.freeze({
  helm: Object.freeze({ slot: 'helm', sockets: Object.freeze(['HeadSocket']), proposed: true }),
  pauldron: Object.freeze({ slot: 'chest', sockets: Object.freeze(['ShoulderSocketL', 'ShoulderSocketR']), proposed: true }),
  cape: Object.freeze({ slot: 'cape', sockets: Object.freeze(['BackSocket']), proposed: true, expansionSlot: true, persist: false }),
});

// 위에서 봐도 구분되는 실루엣 외곽 종류. 직업 간 같은 종류 파츠끼리 외곽이 겹치면 거부한다.
export const OUTLINE_KINDS = Object.freeze({
  helm: Object.freeze(['horns', 'feather_plume', 'crown', 'hood_peak']),
  pauldron: Object.freeze(['spikes', 'wing_fins', 'layered_scales', 'leaf_plates']),
  cape: Object.freeze(['split_tail', 'long_train', 'short_cloak', 'quiver_cut']),
});

// 기존 스무딩 태그와 신규 제안 태그를 구분한다. 미등록 태그는 거부한다.
export const EXISTING_SMOOTHING_TAGS = Object.freeze(['smooth_armor', 'smooth_cloth']);
export const PROPOSED_SMOOTHING_TAGS = Object.freeze(['smooth_silhouette_rim']);
export const STD_CODE_PATTERN = /^STD_[A-Z]+_[A-Z0-9_]+$/;

// 실제 규모 상한(테스트 가설). 모바일은 전 축 desktop 이하 + 절대 상한 이하.
export const PART_LIMITS = Object.freeze({
  nearTris: 6000, nearVerts: 4500, nearMeshes: 8,
  mobileTris: 2500, mobileVerts: 2000, mobileMeshes: 4,
  widthM: 1.6, depthM: 1.6, heightM: 1.2,
  offsetM: 0.6, scaleMin: 0.5, scaleMax: 1.5,
});

const CLASS_SET = new Set(CLASS_IDS);
const KIND_SET = new Set(PART_KINDS);
const GRADE_SET = new Set(GRADES);
const AURA_SET = new Set(AURA_TAGS);
const SMOOTHING_SET = new Set([...EXISTING_SMOOTHING_TAGS, ...PROPOSED_SMOOTHING_TAGS]);

function part(id, classId, kind, name, grade, outline, skinTag, auraTag, stdCode, smoothingTag, silhouette, preset, lod) {
  return Object.freeze({
    id, classId, kind, name, grade, outline, skinTag, auraTag, stdCode, smoothingTag,
    silhouette: Object.freeze(silhouette),
    socketPreset: Object.freeze({
      offset: Object.freeze(preset.offset),
      rotationDeg: Object.freeze(preset.rotationDeg),
      scale: preset.scale,
    }),
    lod: Object.freeze({
      near: Object.freeze(lod.near), mid: Object.freeze(lod.mid),
      far: Object.freeze(lod.far), mobile: Object.freeze(lod.mobile),
    }),
  });
}

// 직업당 투구·견갑·망토 1종씩 총 12종. 전설 4종(직업당 1종)만 오라 태그를 가진다.
export const HERO_SILHOUETTE_PARTS = Object.freeze([
  part('helm_warrior_horns', 'warrior', 'helm', '황소뿔 투구', 'legendary', 'horns',
    'skin_radiant', 'aura_ember_crown', 'STD_HELM_HORNS', 'smooth_armor',
    { widthM: 0.72, depthM: 0.42, heightM: 0.48 },
    { offset: [0, 0.04, 0], rotationDeg: [0, 0, 0], scale: 1 },
    { near: { tris: 3200, verts: 2400, meshes: 4 }, mid: { tris: 1600, verts: 1200, meshes: 3 }, far: { tris: 700, verts: 520, meshes: 2 }, mobile: { tris: 1400, verts: 1050, meshes: 3 } }),
  part('pauldron_warrior_spikes', 'warrior', 'pauldron', '가시 견갑', 'epic', 'spikes',
    'skin_gilded', null, 'STD_PAULDRON_SPIKES', 'smooth_armor',
    { widthM: 0.95, depthM: 0.5, heightM: 0.42 },
    { offset: [0, 0.02, 0], rotationDeg: [0, 0, 6], scale: 1.05 },
    { near: { tris: 2800, verts: 2100, meshes: 6 }, mid: { tris: 1400, verts: 1050, meshes: 4 }, far: { tris: 600, verts: 450, meshes: 2 }, mobile: { tris: 1200, verts: 900, meshes: 4 } }),
  part('cape_warrior_split', 'warrior', 'cape', '갈라진 전장 망토', 'rare', 'split_tail',
    'skin_enamel', null, 'STD_CAPE_SPLIT', 'smooth_cloth',
    { widthM: 0.8, depthM: 0.55, heightM: 1.1 },
    { offset: [0, -0.05, -0.14], rotationDeg: [8, 0, 0], scale: 1 },
    { near: { tris: 2200, verts: 1700, meshes: 3 }, mid: { tris: 1100, verts: 850, meshes: 2 }, far: { tris: 500, verts: 380, meshes: 1 }, mobile: { tris: 950, verts: 720, meshes: 2 } }),

  part('helm_mage_crown', 'mage', 'helm', '별빛 왕관', 'legendary', 'crown',
    'skin_void_touched', 'aura_star_mantle', 'STD_HELM_CROWN', 'smooth_silhouette_rim',
    { widthM: 0.46, depthM: 0.46, heightM: 0.4 },
    { offset: [0, 0.09, 0], rotationDeg: [0, 0, 0], scale: 0.95 },
    { near: { tris: 2600, verts: 1950, meshes: 5 }, mid: { tris: 1300, verts: 980, meshes: 3 }, far: { tris: 550, verts: 420, meshes: 2 }, mobile: { tris: 1100, verts: 830, meshes: 3 } }),
  part('pauldron_mage_wingfins', 'mage', 'pauldron', '날개 지느러미 견갑', 'epic', 'wing_fins',
    'skin_rune_etched', null, 'STD_PAULDRON_WINGFINS', 'smooth_silhouette_rim',
    { widthM: 1.1, depthM: 0.44, heightM: 0.55 },
    { offset: [0, 0.05, -0.03], rotationDeg: [0, 0, -10], scale: 1.1 },
    { near: { tris: 3400, verts: 2550, meshes: 6 }, mid: { tris: 1700, verts: 1280, meshes: 4 }, far: { tris: 750, verts: 560, meshes: 2 }, mobile: { tris: 1450, verts: 1090, meshes: 4 } }),
  part('cape_mage_train', 'mage', 'cape', '긴 자락 망토', 'rare', 'long_train',
    'skin_polished', null, 'STD_CAPE_TRAIN', 'smooth_cloth',
    { widthM: 0.7, depthM: 0.9, heightM: 1.15 },
    { offset: [0, -0.04, -0.16], rotationDeg: [10, 0, 0], scale: 1.05 },
    { near: { tris: 2400, verts: 1850, meshes: 3 }, mid: { tris: 1200, verts: 920, meshes: 2 }, far: { tris: 520, verts: 400, meshes: 1 }, mobile: { tris: 1020, verts: 780, meshes: 2 } }),

  part('helm_rogue_hoodpeak', 'rogue', 'helm', '뾰족 후드', 'epic', 'hood_peak',
    'skin_rune_etched', null, 'STD_HELM_HOODPEAK', 'smooth_cloth',
    { widthM: 0.4, depthM: 0.58, heightM: 0.44 },
    { offset: [0, 0.03, -0.02], rotationDeg: [-4, 0, 0], scale: 1 },
    { near: { tris: 1900, verts: 1450, meshes: 3 }, mid: { tris: 950, verts: 720, meshes: 2 }, far: { tris: 420, verts: 320, meshes: 1 }, mobile: { tris: 820, verts: 620, meshes: 2 } }),
  part('pauldron_rogue_scales', 'rogue', 'pauldron', '겹비늘 견갑', 'rare', 'layered_scales',
    'skin_enamel', null, 'STD_PAULDRON_SCALES', 'smooth_armor',
    { widthM: 0.78, depthM: 0.46, heightM: 0.3 },
    { offset: [0, 0.01, 0], rotationDeg: [0, 0, 4], scale: 0.95 },
    { near: { tris: 2100, verts: 1580, meshes: 6 }, mid: { tris: 1050, verts: 790, meshes: 4 }, far: { tris: 460, verts: 350, meshes: 2 }, mobile: { tris: 900, verts: 680, meshes: 4 } }),
  part('cape_rogue_short', 'rogue', 'cape', '짧은 그림자 망토', 'legendary', 'short_cloak',
    'skin_void_touched', 'aura_shadow_plume', 'STD_CAPE_SHORT', 'smooth_cloth',
    { widthM: 0.62, depthM: 0.38, heightM: 0.7 },
    { offset: [0, -0.02, -0.12], rotationDeg: [6, 0, 0], scale: 0.9 },
    { near: { tris: 1700, verts: 1300, meshes: 2 }, mid: { tris: 850, verts: 650, meshes: 2 }, far: { tris: 380, verts: 290, meshes: 1 }, mobile: { tris: 730, verts: 560, meshes: 2 } }),

  part('helm_ranger_plume', 'ranger', 'helm', '깃털 투구', 'epic', 'feather_plume',
    'skin_gilded', null, 'STD_HELM_PLUME', 'smooth_silhouette_rim',
    { widthM: 0.38, depthM: 0.66, heightM: 0.52 },
    { offset: [0, 0.06, -0.04], rotationDeg: [-8, 0, 0], scale: 1 },
    { near: { tris: 2000, verts: 1520, meshes: 4 }, mid: { tris: 1000, verts: 760, meshes: 3 }, far: { tris: 440, verts: 340, meshes: 2 }, mobile: { tris: 860, verts: 650, meshes: 3 } }),
  part('pauldron_ranger_leaf', 'ranger', 'pauldron', '잎사귀 견갑', 'rare', 'leaf_plates',
    'skin_polished', null, 'STD_PAULDRON_LEAF', 'smooth_armor',
    { widthM: 0.84, depthM: 0.52, heightM: 0.34 },
    { offset: [0, 0.02, 0], rotationDeg: [0, 0, -5], scale: 1 },
    { near: { tris: 2300, verts: 1740, meshes: 6 }, mid: { tris: 1150, verts: 870, meshes: 4 }, far: { tris: 500, verts: 380, meshes: 2 }, mobile: { tris: 980, verts: 740, meshes: 4 } }),
  part('cape_ranger_quivercut', 'ranger', 'cape', '화살통 절개 망토', 'legendary', 'quiver_cut',
    'skin_radiant', 'aura_gale_wings', 'STD_CAPE_QUIVERCUT', 'smooth_cloth',
    { widthM: 0.66, depthM: 0.48, heightM: 0.95 },
    { offset: [0.04, -0.03, -0.13], rotationDeg: [7, 0, 3], scale: 1 },
    { near: { tris: 2100, verts: 1600, meshes: 3 }, mid: { tris: 1050, verts: 800, meshes: 2 }, far: { tris: 470, verts: 360, meshes: 1 }, mobile: { tris: 900, verts: 690, meshes: 2 } }),
]);

// --- fail-closed 스냅샷: 접근자(getter) 속성은 실행하지 않고 거부한다 ---
function snapshotObject(value, errors, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    errors.push(`${label}:not-object`);
    return null;
  }
  const out = {};
  for (const key of Object.keys(value)) {
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (!desc || !('value' in desc)) { errors.push(`${label}:accessor:${key}`); return null; }
    out[key] = desc.value;
  }
  return out;
}

function snapshotArray(value, errors, label) {
  if (!Array.isArray(value)) { errors.push(`${label}:not-array`); return null; }
  const out = [];
  for (let i = 0; i < value.length; i += 1) {
    const desc = Object.getOwnPropertyDescriptor(value, String(i));
    if (!desc) { errors.push(`${label}:sparse:${i}`); return null; }
    if (!('value' in desc)) { errors.push(`${label}:accessor:${i}`); return null; }
    out.push(desc.value);
  }
  return out;
}

function isFiniteNumber(v) { return typeof v === 'number' && Number.isFinite(v); }
function isNonEmptyString(v) { return typeof v === 'string' && v.trim().length > 0; }

function validateLodTier(tier, errors, label) {
  const t = snapshotObject(tier, errors, label);
  if (!t) return null;
  for (const axis of ['tris', 'verts', 'meshes']) {
    if (!Number.isInteger(t[axis]) || t[axis] <= 0) errors.push(`${label}:${axis}-invalid`);
  }
  return t;
}

export function validatePart(input) {
  const errors = [];
  const p = snapshotObject(input, errors, 'part');
  if (!p) return { ok: false, errors };

  if (!isNonEmptyString(p.id) || !/^[a-z][a-z0-9_]*$/.test(p.id)) errors.push('id:invalid');
  if (!CLASS_SET.has(p.classId)) errors.push('classId:unregistered');
  if (!KIND_SET.has(p.kind)) errors.push('kind:unregistered');
  if (!isNonEmptyString(p.name)) errors.push('name:invalid');
  if (!GRADE_SET.has(p.grade)) errors.push('grade:unregistered');

  if (KIND_SET.has(p.kind) && !OUTLINE_KINDS[p.kind].includes(p.outline)) {
    errors.push('outline:unregistered-for-kind');
  }
  if (GRADE_SET.has(p.grade) && !GRADE_SKIN_TAGS[p.grade].includes(p.skinTag)) {
    errors.push('skinTag:not-allowed-for-grade');
  }
  if (p.grade === 'legendary') {
    if (!AURA_SET.has(p.auraTag)) errors.push('auraTag:legendary-requires-registered-aura');
  } else if (p.auraTag !== null && p.auraTag !== undefined) {
    errors.push('auraTag:only-legendary');
  }
  if (!isNonEmptyString(p.stdCode) || !STD_CODE_PATTERN.test(p.stdCode)) errors.push('stdCode:invalid');
  if (!SMOOTHING_SET.has(p.smoothingTag)) errors.push('smoothingTag:unregistered');

  const sil = snapshotObject(p.silhouette, errors, 'silhouette');
  if (sil) {
    for (const [axis, cap] of [['widthM', PART_LIMITS.widthM], ['depthM', PART_LIMITS.depthM], ['heightM', PART_LIMITS.heightM]]) {
      if (!isFiniteNumber(sil[axis]) || sil[axis] <= 0 || sil[axis] > cap) errors.push(`silhouette:${axis}-out-of-range`);
    }
  }

  const preset = snapshotObject(p.socketPreset, errors, 'socketPreset');
  if (preset) {
    const offset = snapshotArray(preset.offset, errors, 'socketPreset.offset');
    const rotation = snapshotArray(preset.rotationDeg, errors, 'socketPreset.rotationDeg');
    if (offset && (offset.length !== 3 || offset.some((v) => !isFiniteNumber(v) || Math.abs(v) > PART_LIMITS.offsetM))) {
      errors.push('socketPreset:offset-out-of-range');
    }
    if (rotation && (rotation.length !== 3 || rotation.some((v) => !isFiniteNumber(v) || Math.abs(v) > 180))) {
      errors.push('socketPreset:rotation-out-of-range');
    }
    if (!isFiniteNumber(preset.scale) || preset.scale < PART_LIMITS.scaleMin || preset.scale > PART_LIMITS.scaleMax) {
      errors.push('socketPreset:scale-out-of-range');
    }
  }

  const lod = snapshotObject(p.lod, errors, 'lod');
  if (lod) {
    const tiers = {};
    for (const name of ['near', 'mid', 'far', 'mobile']) tiers[name] = validateLodTier(lod[name], errors, `lod.${name}`);
    if (tiers.near && tiers.mid && tiers.far && tiers.mobile) {
      for (const axis of ['tris', 'verts', 'meshes']) {
        if (!(tiers.near[axis] >= tiers.mid[axis] && tiers.mid[axis] >= tiers.far[axis])) {
          errors.push(`lod:not-monotonic:${axis}`);
        }
        if (tiers.mobile[axis] > tiers.near[axis]) errors.push(`lod:mobile-exceeds-desktop:${axis}`);
      }
      if (tiers.near.tris > PART_LIMITS.nearTris) errors.push('lod:near-tris-over-cap');
      if (tiers.near.verts > PART_LIMITS.nearVerts) errors.push('lod:near-verts-over-cap');
      if (tiers.near.meshes > PART_LIMITS.nearMeshes) errors.push('lod:near-meshes-over-cap');
      if (tiers.mobile.tris > PART_LIMITS.mobileTris) errors.push('lod:mobile-tris-over-cap');
      if (tiers.mobile.verts > PART_LIMITS.mobileVerts) errors.push('lod:mobile-verts-over-cap');
      if (tiers.mobile.meshes > PART_LIMITS.mobileMeshes) errors.push('lod:mobile-meshes-over-cap');
    }
  }

  return { ok: errors.length === 0, errors };
}

export function validateCatalog(input = HERO_SILHOUETTE_PARTS) {
  const errors = [];
  const parts = snapshotArray(input, errors, 'catalog');
  if (!parts) return { ok: false, errors };
  if (parts.length === 0) errors.push('catalog:empty');

  const ids = new Set();
  const auraTags = new Set();
  const outlineByKind = { helm: new Set(), pauldron: new Set(), cape: new Set() };
  const coverage = new Map(); // classId -> Set(kind)

  for (const raw of parts) {
    const result = validatePart(raw);
    if (!result.ok) { errors.push(...result.errors); continue; }
    if (ids.has(raw.id)) errors.push(`catalog:duplicate-id:${raw.id}`);
    ids.add(raw.id);
    if (raw.auraTag) {
      if (auraTags.has(raw.auraTag)) errors.push(`catalog:duplicate-aura:${raw.auraTag}`);
      auraTags.add(raw.auraTag);
    }
    if (outlineByKind[raw.kind].has(raw.outline)) {
      errors.push(`catalog:outline-not-distinct-from-top:${raw.kind}:${raw.outline}`);
    }
    outlineByKind[raw.kind].add(raw.outline);
    if (!coverage.has(raw.classId)) coverage.set(raw.classId, new Set());
    if (coverage.get(raw.classId).has(raw.kind)) errors.push(`catalog:duplicate-kind:${raw.classId}:${raw.kind}`);
    coverage.get(raw.classId).add(raw.kind);
  }

  for (const classId of CLASS_IDS) {
    for (const kind of PART_KINDS) {
      if (!coverage.get(classId)?.has(kind)) errors.push(`catalog:missing:${classId}:${kind}`);
    }
  }
  return { ok: errors.length === 0, errors };
}

export function getPart(id) {
  if (!isNonEmptyString(id)) return null;
  return HERO_SILHOUETTE_PARTS.find((p) => p.id === id) ?? null;
}

export function listParts(filter = {}) {
  const errors = [];
  const f = snapshotObject(filter, errors, 'filter');
  if (!f) return { ok: false, errors, parts: [] };
  if (f.classId !== undefined && !CLASS_SET.has(f.classId)) errors.push('filter:classId-unregistered');
  if (f.kind !== undefined && !KIND_SET.has(f.kind)) errors.push('filter:kind-unregistered');
  if (f.grade !== undefined && !GRADE_SET.has(f.grade)) errors.push('filter:grade-unregistered');
  if (errors.length) return { ok: false, errors, parts: [] };
  const parts = HERO_SILHOUETTE_PARTS.filter((p) =>
    (f.classId === undefined || p.classId === f.classId) &&
    (f.kind === undefined || p.kind === f.kind) &&
    (f.grade === undefined || p.grade === f.grade));
  return { ok: true, errors: [], parts };
}

// 장착 계획(순수 함수): 직업 일치, 종류당 1개, 전설 오라 최대 1개.
// 실제 장착·저장·렌더는 본편 통합에서 검증해야 하며 여기서 수행하지 않는다.
export function planEquip(classId, partIds) {
  const errors = [];
  if (!CLASS_SET.has(classId)) errors.push('classId:unregistered');
  const ids = snapshotArray(partIds, errors, 'partIds');
  if (!ids) return { ok: false, errors, plan: [] };
  if (ids.length === 0) errors.push('partIds:empty');

  const seenKinds = new Set();
  const plan = [];
  let auraCount = 0;
  for (const id of ids) {
    const found = getPart(id);
    if (!found) { errors.push(`partIds:unregistered:${String(id)}`); continue; }
    if (found.classId !== classId) errors.push(`partIds:class-mismatch:${id}`);
    if (seenKinds.has(found.kind)) errors.push(`partIds:duplicate-kind:${found.kind}`);
    seenKinds.add(found.kind);
    if (found.auraTag) auraCount += 1;
    const socket = KIND_SOCKETS[found.kind];
    plan.push(Object.freeze({
      partId: found.id, kind: found.kind, slot: socket.slot,
      sockets: socket.sockets, socketPreset: found.socketPreset,
      skinTag: found.skinTag, auraTag: found.auraTag,
      expansionSlot: socket.expansionSlot === true,
      persist: socket.persist !== false,
    }));
  }
  if (auraCount > 1) errors.push('plan:multiple-legendary-auras');
  return { ok: errors.length === 0, errors, plan: errors.length === 0 ? plan : [] };
}
